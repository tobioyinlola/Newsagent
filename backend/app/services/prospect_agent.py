"""The prospecting agent: switched on once, it keeps going on its own.

It watches the platforms we publish to (and any extra sites the team names), researches the startups they feature, keeps their contact details
and locations with sources, and writes to each region's contacts with an email it drafted from one line about what we offer.
Everything it does uses the same safe paths as by hand: only published emails, the do-not-email list, daily limits, a STOP line in every email."""

from __future__ import annotations

import logging

from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Prospect, ProspectCampaign, ResearchWatch, SystemSetting
from app.models.base import utcnow
from app.services import outreach, outreach_gmail, research
from app.services import prospect_outreach as po
from app.services.audit import audit

log = logging.getLogger(__name__)
KEY = "prospect_agent"
BY = "prospect agent"
WATCH_PREFIX = "Auto · "
CAMPAIGN_PREFIX = "Autopilot · "
LOOKBACK_DAYS = 180  # how far back the agent reads each platform: six months
REGIONS = {
    "us": "United States",
    "ca": "Canada",
    "uk": "United Kingdom",
    "eu": "Europe",
    "africa": "Africa",
    "mena": "Middle East",
    "other": "Elsewhere",
}
DEFAULT_PITCH = "Cover Founder gets your startup's news published across more than 100 media outlets in Africa, the US, Canada, the UK, Europe and the Middle East, from one place."

# The outlets we publish to that cover startups and business news: where the agent looks for companies. Name on the platform -> website.
OUTLET_SITES: dict[str, str] = {
    "Techpoint Africa": "https://techpoint.africa",
    "Tech Cabal": "https://techcabal.com",
    "Nairametrics": "https://nairametrics.com",
    "Techeconomy": "https://techeconomy.ng",
    "Business Day": "https://businessday.ng",
    "Premium Times": "https://www.premiumtimesng.com",
    "Punch": "https://punchng.com",
    "Vanguard": "https://www.vanguardngr.com",
    "ThisDay": "https://www.thisdaylive.com",
    "The Guardian": "https://guardian.ng",
    "Daily Trust": "https://dailytrust.com",
    "The Nation": "https://thenationonlineng.net",
    "Tribune": "https://tribuneonlineng.com",
    "TechBullion": "https://techbullion.com",
    "Business Outstanders": "https://businessoutstanders.com",
    "Big News Network": "https://www.bignewsnetwork.com",
    "Financial Post": "https://financialpost.com",
    "National Post": "https://nationalpost.com",
    "Toronto Star": "https://www.thestar.com",
    "Techround UK": "https://techround.co.uk",
    "Business Matters UK": "https://www.bmmagazine.co.uk",
    "London Loves Business": "https://www.londonlovesbusiness.com",
    "European Business Review": "https://www.europeanbusinessreview.com",
    "Gulf Business": "https://gulfbusiness.com",
    "Arabian Business": "https://www.arabianbusiness.com",
    "Gulf News": "https://gulfnews.com",
    "Forbes Middle East": "https://www.forbesmiddleeast.com",
}


FOLLOWUP_DAYS_DEFAULT = 4


class AgentConfig(BaseModel):
    enabled: bool = False
    pitch: str = Field(default="", max_length=600)  # one line on what we offer; blank = the built-in line
    regions: list[str] = Field(default_factory=list, max_length=7)  # blank = write to every region
    extra_sites: list[str] = Field(
        default_factory=list, max_length=30
    )  # more places to look, beyond the outlets we publish to
    daily_per_region: int = Field(default=25, ge=1, le=200)
    # The team's own wording. When on, the agent sends exactly this to every region, filling in each person's details, and never asks
    # an AI to write the email or a personal line.
    own_copy: bool = False
    subject: str = Field(default="", max_length=250)
    body: str = Field(default="", max_length=8000)
    followup_subject: str = Field(default="", max_length=250)
    followup_body: str = Field(default="", max_length=8000)
    followup_after_days: int = Field(default=FOLLOWUP_DAYS_DEFAULT, ge=1, le=30)


async def get_config(db: AsyncSession) -> AgentConfig:
    row = await db.get(SystemSetting, KEY)
    return AgentConfig.model_validate(row.value if row and row.value else {})


async def save_config(db: AsyncSession, actor: str, cfg: AgentConfig) -> None:
    row = await db.get(SystemSetting, KEY)
    value = cfg.model_dump(mode="json")
    if row is None:
        db.add(SystemSetting(key=KEY, value=value, updated_by=actor))
    else:
        row.value, row.updated_by, row.updated_at = value, actor, utcnow()
    audit(
        db,
        actor,
        "prospect_agent.configuration_changed",
        target_type="setting",
        target_id=KEY,
        detail={"enabled": cfg.enabled},
    )
    await db.commit()


def sources(cfg: AgentConfig) -> list[tuple[str, str, str]]:
    """(name, website, country) of every place the agent reads: outlets we publish to, then the extra sites."""
    from app.routes.distribution import OUTLETS

    out: list[tuple[str, str, str]] = []
    for o in OUTLETS.values():
        site = OUTLET_SITES.get(o["name"])
        if site:
            out.append((o["name"], site, o.get("country") or ""))
    seen = {s[1] for s in out}
    for raw in cfg.extra_sites:
        site = research.normalise_site(raw) if raw.strip() else ""
        if site and site not in seen:
            seen.add(site)
            out.append((research.host_of(site), site, ""))
    return out


async def _sync_watches(db: AsyncSession, cfg: AgentConfig) -> int:
    """One repeating research per place, created once, switched back on if the agent is on."""
    have = {
        w.name: w for w in (await db.execute(select(ResearchWatch).where(ResearchWatch.created_by == BY))).scalars()
    }
    made = 0
    for name, site, country in sources(cfg):
        wname = (WATCH_PREFIX + name)[:120]
        if wname in have:
            if have[wname].days != LOOKBACK_DAYS:
                have[wname].days = LOOKBACK_DAYS  # watches made earlier read only the last 30 days
            continue
        db.add(
            ResearchWatch(
                name=wname,
                mode="coverage",
                seeds=[site],
                country=country,
                max_sites=25,
                list_name=name[:200],
                days=LOOKBACK_DAYS,
                every_hours=24,
                auto_approve=True,
                enabled=True,
                created_by=BY,
            )
        )
        made += 1
    return made


async def _set_watches(db: AsyncSession, on: bool) -> None:
    for w in (await db.execute(select(ResearchWatch).where(ResearchWatch.created_by == BY))).scalars():
        w.enabled = on


def fallback_email(pitch: str) -> tuple[str, str]:
    return (
        "Getting {{company}} in front of more readers",
        "Hi {{first_name|there}},\n\n{{personal_line}}\n\n"
        + pitch.strip()
        + "\n\nIf it would help, just reply and we will send the details. If not, no problem at all.\n\n{{sender_name}}\n{{sender_title}}",
    )


FOLLOWUP_DAYS = 4
FOLLOWUP_BODY = (
    "Hi {{first_name|there}},\n\n"
    "One more thought on {{company}}. Most startups only get noticed when their news reaches an editor's inbox at the right time, and that is the part we take off your hands: "
    "a short news video of your announcement, plus your story sent to the outlets you choose.\n\n"
    "If {{company}} has a launch, funding round, hire or milestone coming up, it is a good moment to use it. I can send a quick overview and pricing, just reply \"yes\".\n\n"
    "If it is not a fit right now, no problem at all.\n\nBest regards,\n{{sender_name}}\n{{sender_title}}\nwww.coverfounder.com"
)
SUGGESTED = {
    "subject": "A quick idea for {{company}}",
    "body": (
        "Hi {{first_name|there}},\n\n"
        "I was reading about {{company}} ({{website|your website}}), and {{one_liner|what you are building looks really interesting}}. It deserves to be seen by more people.\n\n"
        "I am with Cover Founder (www.coverfounder.com). We help startups get noticed in the press, in two steps:\n\n"
        "1. We turn your announcement into a short, broadcast-style news video.\n"
        "2. We distribute your story to media outlets across Africa, the US, Canada, the UK, Europe and the Middle East, so you do not have to pitch editors one by one.\n\n"
        "Whether an outlet publishes is always its own call, so we never promise coverage. You choose the outlets, and you can see the price before you pay.\n\n"
        "Would it help if I sent a quick overview and pricing for {{company}}? Just reply \"yes\" and I will send it over.\n\nBest regards,\n{{sender_name}}\n{{sender_title}}"
    ),
    "followup_subject": "",
    "followup_body": FOLLOWUP_BODY,
}


async def _email_for(region: str, pitch: str, cfg: outreach.OutreachConfig) -> tuple[str, str]:
    brief = f"Introduce Cover Founder to a startup in {REGIONS.get(region, 'their region')} that was recently featured in the press. What we offer: {pitch} Keep it under 120 words, warm and specific, with one clear next step (reply to this email)."
    try:
        d = await po.draft(brief, cfg)
        d["body"] = (
            d["body"] if "{{personal_line" in d["body"] else d["body"].replace("\n\n", "\n\n{{personal_line}}\n\n", 1)
        )
        po.check_copy(d["subject"], d["body"], personalised=True)
        return d["subject"], d["body"]
    except Exception:  # noqa: BLE001  the agent not answering must never stop the campaign
        return fallback_email(pitch)


def use_own_copy(cfg: AgentConfig) -> bool:
    return cfg.own_copy and bool(cfg.subject.strip()) and bool(cfg.body.strip())


def _use_own_copy(c: ProspectCampaign, cfg: AgentConfig) -> None:
    """The team's words, with no AI writing: no personal line is asked for."""
    c.subject, c.body = cfg.subject.strip(), cfg.body.strip()
    c.followup_subject, c.followup_body = cfg.followup_subject.strip(), cfg.followup_body.strip()
    c.followup_after_days = cfg.followup_after_days
    c.personalise = False


async def _sync_campaigns(db: AsyncSession, cfg: AgentConfig, ocfg: outreach.OutreachConfig) -> list[str]:
    """One running campaign per region that has contacts ready. New contacts that match are picked up by the campaign on their own."""
    pitch = cfg.pitch.strip() or DEFAULT_PITCH
    want = set(cfg.regions) or set(REGIONS)
    own = use_own_copy(cfg)
    counts = dict(
        (
            await db.execute(
                select(Prospect.region, func.count())
                .where(Prospect.status == "ready", Prospect.email.is_not(None))
                .group_by(Prospect.region)
            )
        ).all()
    )
    have = {
        c.audience.get("region"): c
        for c in (await db.execute(select(ProspectCampaign).where(ProspectCampaign.created_by == BY))).scalars()
        if c.audience
    }
    made: list[str] = []
    for region, label in REGIONS.items():
        c = have.get(region)
        if region not in want:
            if c is not None and c.status == "running":
                c.status, c.paused_reason = "paused", "This region is switched off for the agent."
            continue
        if c is None:
            if not counts.get(region):
                continue
            if own:
                subject, body = cfg.subject.strip(), cfg.body.strip()
            else:
                subject, body = await _email_for(region, pitch, ocfg)
            c = ProspectCampaign(
                name=CAMPAIGN_PREFIX + label, subject=subject, body=body, audience={"region": region}, daily_cap=cfg.daily_per_region, gap_minutes=5,
                personalise=not own, personal_brief="Mention one specific, true thing about what they do or the coverage they had.", status="running", started_at=utcnow(), created_by=BY, followup_body=FOLLOWUP_BODY, followup_after_days=FOLLOWUP_DAYS,
            )  # fmt: skip
            if own:
                _use_own_copy(c, cfg)
            db.add(c)
            made.append(label)
        else:
            c.daily_cap = cfg.daily_per_region
            if own:
                _use_own_copy(c, cfg)  # emails already sent keep their words; the next ones use these
            if c.status in ("paused",) and c.paused_reason in (
                "",
                "This region is switched off for the agent.",
                "The agent is switched off.",
            ):
                c.status, c.paused_reason = "running", ""
    return made


async def blockers(db: AsyncSession) -> str:
    ocfg = await outreach.get_config(db)
    return po.problems_before_start(ocfg, await outreach_gmail.ready(db))


async def tick() -> dict:
    """Run every so often. Does nothing while the agent is off. Returns a short account of what it did."""
    from app.db import session_maker

    async with session_maker()() as db:
        cfg = await get_config(db)
        if not cfg.enabled:
            return {"on": False}
        out: dict = {"on": True, "watches_added": await _sync_watches(db, cfg)}
        why = await blockers(db)
        if why:
            out["waiting_for"] = why  # researching carries on; writing waits until mail is ready
        else:
            out["campaigns_started"] = await _sync_campaigns(db, cfg, await outreach.get_config(db))
        await db.commit()
        return out


async def status(db: AsyncSession) -> dict:
    cfg = await get_config(db)
    watches = list((await db.execute(select(ResearchWatch).where(ResearchWatch.created_by == BY))).scalars())
    camps = list(
        (
            await db.execute(
                select(ProspectCampaign).where(ProspectCampaign.created_by == BY).order_by(ProspectCampaign.name)
            )
        ).scalars()
    )
    found = int(
        (
            await db.execute(
                select(func.count()).select_from(Prospect).where(Prospect.updated_by == "research autopilot")
            )
        ).scalar_one()
    )
    ready = int(
        (await db.execute(select(func.count()).select_from(Prospect).where(Prospect.status == "ready"))).scalar_one()
    )
    contacted = int(
        (
            await db.execute(
                select(func.count())
                .select_from(Prospect)
                .where(Prospect.status.in_(["contacted", "replied", "signed_up"]))
            )
        ).scalar_one()
    )
    return {
        "enabled": cfg.enabled, "pitch": cfg.pitch, "default_pitch": DEFAULT_PITCH, "regions": cfg.regions, "extra_sites": cfg.extra_sites, "daily_per_region": cfg.daily_per_region,
        "suggested": SUGGESTED, "own_copy": cfg.own_copy, "subject": cfg.subject, "body": cfg.body, "followup_subject": cfg.followup_subject, "followup_body": cfg.followup_body, "followup_after_days": cfg.followup_after_days,
        "merge_fields": [{"key": k, "label": v[0], "example": v[1]} for k, v in po.TAGS.items() if k not in ("personal_line",)],
        "all_regions": [{"key": k, "label": v} for k, v in REGIONS.items()],
        "places": len(sources(cfg)), "watching": sum(1 for w in watches if w.enabled), "found": found, "ready": ready, "contacted": contacted,
        "campaigns": [{"id": c.id, "personalise": c.personalise, "name": c.name, "subject": c.subject, "body": c.body, "followup_subject": c.followup_subject, "followup_body": c.followup_body, "followup_after_days": c.followup_after_days, "status": c.status, "sent_today": await po.sent_today(db, c.id), "waiting": await po.waiting(db, c)} for c in camps],
        "blocker": await blockers(db),
    }  # fmt: skip
