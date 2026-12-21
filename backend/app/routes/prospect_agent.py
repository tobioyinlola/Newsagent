"""Back office: the prospecting agent. Switch it on with one line about what we offer; it does the rest."""

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import Principal, require
from app.db import get_session
from app.models import ProspectCampaign
from app.services import prospect_agent as svc
from app.services import prospect_outreach as po
from app.services import research
from app.services.audit import audit

router = APIRouter(prefix="/v1/admin/prospect-outreach/agent", tags=["prospect-agent"])
VIEW, MANAGE = "marketing.view", "marketing.manage"


@router.get("")
async def agent_status(p: Principal = Depends(require(VIEW)), db: AsyncSession = Depends(get_session)) -> dict:
    return await svc.status(db)


class AgentIn(BaseModel):
    enabled: bool
    pitch: str = Field(default="", max_length=600)
    regions: list[str] = Field(default_factory=list, max_length=7)
    extra_sites: list[str] = Field(default_factory=list, max_length=30)
    daily_per_region: int = Field(default=25, ge=1, le=200)
    own_copy: bool = False  # send my own email as written, filling in each person's details, with no AI writing
    subject: str = Field(default="", max_length=250)
    body: str = Field(default="", max_length=8000)
    followup_subject: str = Field(default="", max_length=250)
    followup_body: str = Field(default="", max_length=8000)
    followup_after_days: int = Field(default=4, ge=1, le=30)


@router.put("")
async def save_agent(
    body: AgentIn, p: Principal = Depends(require(MANAGE)), db: AsyncSession = Depends(get_session)
) -> dict:
    bad = [r for r in body.regions if r not in svc.REGIONS]
    if bad:
        raise HTTPException(422, "Unknown region: " + ", ".join(bad))
    sites = []
    for raw in body.extra_sites:
        if not raw.strip():
            continue
        s = research.normalise_site(raw)
        if not s:
            raise HTTPException(422, f"“{raw[:80]}” does not look like a website.")
        sites.append(s)
    try:
        if body.own_copy:
            if not body.subject.strip() or not body.body.strip():
                raise po.Invalid("Write the subject and the email, or switch off “Use my own email”.")
            po.check_copy(body.subject.strip(), body.body.strip())
        if body.followup_body.strip():
            po.check_copy(body.followup_subject.strip(), body.followup_body.strip())
    except po.Invalid as e:
        raise HTTPException(422, str(e)) from e
    cfg = svc.AgentConfig(
        enabled=body.enabled,
        own_copy=body.own_copy,
        subject=body.subject.strip(),
        body=body.body.strip(),
        followup_subject=body.followup_subject.strip(),
        followup_body=body.followup_body.strip(),
        followup_after_days=body.followup_after_days,
        pitch=body.pitch.strip(),
        regions=body.regions,
        extra_sites=sites,
        daily_per_region=body.daily_per_region,
    )
    await svc.save_config(db, p.user.email, cfg)
    if cfg.enabled:
        await svc._sync_watches(db, cfg)
        await svc._set_watches(db, True)
    else:  # switching off stops the research and every email it had scheduled
        await svc._set_watches(db, False)
        for c in (
            await db.execute(
                select(ProspectCampaign).where(
                    ProspectCampaign.created_by == svc.BY, ProspectCampaign.status == "running"
                )
            )
        ).scalars():
            c.status, c.paused_reason = "paused", "The agent is switched off."
    await db.commit()
    if cfg.enabled:
        await svc.tick()  # starts now rather than at the next round
    return await svc.status(db)


class EmailIn(BaseModel):
    subject: str = Field(min_length=1, max_length=250)
    body: str = Field(min_length=1, max_length=8000)
    followup_subject: str = Field(default="", max_length=250)  # blank = "Re: " and the first subject
    followup_body: str = Field(default="", max_length=8000)  # blank = no follow-up
    followup_after_days: int = Field(default=4, ge=1, le=30)


@router.put("/emails/{cid}")
async def edit_email(
    cid: str, body: EmailIn, p: Principal = Depends(require(MANAGE)), db: AsyncSession = Depends(get_session)
) -> dict:
    """Change what the agent writes to one region. Emails already sent keep their own words; the next ones use these."""
    c = await db.get(ProspectCampaign, cid)
    if c is None or c.created_by != svc.BY:
        raise HTTPException(404, "Not found.")
    try:
        po.check_copy(body.subject.strip(), body.body.strip(), personalised=c.personalise)
        if body.followup_body.strip():
            po.check_copy(body.followup_subject.strip(), body.followup_body.strip())
    except po.Invalid as e:
        raise HTTPException(422, str(e)) from e
    c.subject, c.body = body.subject.strip(), body.body.strip()
    c.followup_subject, c.followup_body, c.followup_after_days = (
        body.followup_subject.strip(),
        body.followup_body.strip(),
        body.followup_after_days,
    )
    audit(db, p.user.email, "prospect_agent.email_edited", target_type="prospect_campaign", target_id=cid)
    await db.commit()
    return await svc.status(db)
