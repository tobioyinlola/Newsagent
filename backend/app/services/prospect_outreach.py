"""Outreach to prospects: templates with merge fields, contacts added by typing or CSV, and a campaign that sends from the connected Gmail a few at a
time.

Rules in code, not left to the writer of the email:
  * Only contacts that are `ready` are written to, once per campaign, and never anyone who asked us to stop or is on the do-not-email list.
  * Every email carries a way to stop (reply STOP) and the company's postal address. A campaign will not start without them.
  * A campaign sends at most `daily_cap` a day, `gap_minutes` apart, and never more than the mailbox-wide daily limit.
  * A reply is matched to its email by the secret in the reply address; STOP ends all contact with that person."""

import asyncio
import csv
import io
import logging
import re
import secrets
import smtplib
from datetime import UTC, timedelta

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import MarketingSuppression, OutreachOptout, Prospect, ProspectCampaign, ProspectSend
from app.models.base import utcnow
from app.services import outreach, outreach_gmail
from app.services import prospects as prospect_list

log = logging.getLogger("prospect.outreach")
TAG = re.compile(r"\{\{\s*([A-Za-z_]+)\s*(?:\|([^{}]*))?\}\}")
# key -> (label, example, what an empty value becomes when the copy gives no fallback)
TAGS: dict[str, tuple[str, str, str]] = {
    "first_name": ("Contact's first name", "Ada", "there"),
    "name": ("Contact's full name", "Ada Lovelace", "there"),
    "company": ("Company name", "Acme Foods", "your company"),
    "website": ("Company website", "acmefoods.com", ""),
    "city": ("City", "Lagos", ""),
    "country": ("Country", "Nigeria", ""),
    "sector": ("Sector", "Fintech", ""),
    "one_liner": ("What the company does", "Payments for small farms", ""),
    "personal_line": ("A personal line the agent writes for each contact (campaigns with personalisation on)", "I liked what Acme Foods is doing to make payments simpler for small farms.", ""),
    "sender_name": ("Your name (from the outreach settings)", "The Cover Founder team", ""),
    "sender_title": ("Your title (from the outreach settings)", "Partnerships", ""),
}
MAX_CONTACTS_PER_UPLOAD = 20000


class Invalid(ValueError):
    """Shown to the operator as is."""


def check_copy(subject: str, body: str, *, personalised: bool = False) -> None:
    if personalised and "{{personal_line" not in body:
        raise Invalid("Add {{personal_line}} to the email, where the agent's personal line for each person should go (usually after the greeting).")
    if "\n" in subject or "\r" in subject:
        raise Invalid("The subject must be one line.")
    for what, text in (("subject", subject), ("email", body)):
        for m in TAG.finditer(text):
            if m.group(1) not in TAGS:
                raise Invalid(f"Unknown merge field {{{{{m.group(1)}}}}} in the {what}. Use only: " + ", ".join(f"{{{{{k}}}}}" for k in TAGS))
        if re.sub(TAG, "", text).count("{{") or re.sub(TAG, "", text).count("}}"):
            raise Invalid(f"A merge field in the {what} is not closed properly. Write it like {{{{first_name}}}} or {{{{first_name|there}}}}.")


def fill(text: str, values: dict[str, str]) -> str:
    def one(m: re.Match) -> str:
        v = (values.get(m.group(1)) or "").strip()
        return v if v else (m.group(2) if m.group(2) is not None else TAGS.get(m.group(1), ("", "", ""))[2]).strip()

    return re.sub(r"[ \t]{2,}", " ", TAG.sub(one, text)).strip()


def sample_values() -> dict[str, str]:
    return {k: v[1] for k, v in TAGS.items()}


def values_for(p: Prospect, cfg: outreach.OutreachConfig) -> dict[str, str]:
    name = (p.contact_name or "").strip()
    return {
        "first_name": name.split()[0] if name else "", "name": name, "company": p.company, "website": (p.website or p.domain or "").strip(), "city": p.city, "country": p.country,
        "sector": p.sector, "one_liner": p.one_liner, "personal_line": "", "sender_name": cfg.sender_name, "sender_title": cfg.sender_title,
    }  # fmt: skip


def compose(subject: str, body: str, values: dict[str, str], cfg: outreach.OutreachConfig) -> tuple[str, str]:
    subj = " ".join(fill(subject, values).split())[:300]
    text = re.sub(r"\n{3,}", "\n\n", fill(body, values))  # an empty personal line leaves no gap
    return subj, text.rstrip() + "\n\n--\n" + outreach.footer(cfg)


async def draft(brief: str, cfg: outreach.OutreachConfig) -> dict:
    """The agent writes a template from a short brief: {subject, body}. Checked like copy a person wrote."""
    from app.integrations import registry

    tags = [f"{{{{{k}|{v[2]}}}}}" if v[2] else f"{{{{{k}}}}}" for k, v in TAGS.items() if k not in ("sender_name", "sender_title", "name", "personal_line")]
    try:
        raw = await registry.get_llm().draft_cold_email(brief, tags, "{{sender_name}}")
    except Exception:  # noqa: BLE001
        raise Invalid("The agent couldn't write a draft just now. Try again in a moment.") from None
    out = {"subject": " ".join(str(raw.get("subject", "")).split())[:200], "body": str(raw.get("body", "")).strip()[:6000]}
    if not out["subject"] or not out["body"]:
        raise Invalid("The agent's draft wasn't usable. Try again with a bit more detail in the brief.")
    try:
        check_copy(out["subject"], out["body"])
    except Invalid:
        # unknown fields from the writer: drop them rather than sending something broken
        out = {k: TAG.sub(lambda m: m.group(0) if m.group(1) in TAGS else "", v) for k, v in out.items()}
        check_copy(out["subject"], out["body"])
    return out


# ---------- one personal line per contact ----------
LINE_MAX = 240


def facts_for(p: Prospect) -> dict:
    """What the agent may know about a contact: only what is in our own list. Nothing is looked up."""
    return {"company": p.company, "what_they_do": p.one_liner, "sector": p.sector, "city": p.city, "country": p.country, "their_role": p.contact_title, "team_notes": p.notes}


def enough_to_say(p: Prospect) -> bool:
    """With only a name and a company there is nothing real to say, so the agent is not asked and the line stays empty."""
    return any((p.one_liner or "", p.sector or "", p.notes or ""))


def clean_line(raw: object) -> str:
    """The line as it may go out, or "" when it breaks a rule: one paragraph, short, no links or addresses, no numbers (nothing invented)."""
    t = " ".join(str(raw or "").split()).strip().strip('"')
    if not t or len(t) > LINE_MAX or re.search(r"https?:|www\.|@|\d|\{\{|\}\}|!", t):
        return ""
    return t


async def personal_line(p: Prospect, brief: str) -> str:
    from app.integrations import registry

    if not enough_to_say(p):
        return ""
    try:
        raw = await asyncio.wait_for(registry.get_llm().write_personal_line(facts_for(p), brief), timeout=40)
    except Exception:  # noqa: BLE001  the email still goes, just without the line
        log.warning("personal line failed", exc_info=True)
        return ""
    return clean_line(raw.get("line") if isinstance(raw, dict) else "")


# ---------- contacts: typed or from a CSV ----------
def _valid(email: str) -> bool:
    return bool(prospect_list.EMAIL.match(email))


async def add_contacts(db: AsyncSession, rows: list[dict], list_name: str, by: str) -> dict:
    """Add people the team already knows how to reach. Each row: email (required), name, company, title, website, city, country, sector, one_liner.
    Returns what happened to every row, so a typo is never silent."""
    list_name = (list_name or "").strip()[:200] or "Added by the team"
    suppressed, customers = await prospect_list._blocked(db)
    opted = {e.lower() for e in (await db.execute(select(OutreachOptout.email))).scalars()}
    taken = {e for e in (await db.execute(select(Prospect.email).where(Prospect.email.is_not(None)))).scalars() if e}
    keys = set((await db.execute(select(Prospect.key))).scalars())
    out: dict = {"rows": 0, "added": 0, "already_had": 0, "invalid": 0, "blocked": 0, "unusable": 0, "problems": []}
    for r in rows[:MAX_CONTACTS_PER_UPLOAD]:
        out["rows"] += 1
        email = str(r.get("email") or "").strip().lower()
        if not _valid(email):
            out["invalid"] += 1
            out["problems"].append(f"Row {out['rows']}: “{email[:60] or 'no email'}” is not a valid email address.")
            continue
        if email in taken:
            out["already_had"] += 1
            continue
        if email in suppressed or email in opted:
            out["blocked"] += 1
            continue
        kind = prospect_list.classify(email)
        if kind == "unusable":
            out["unusable"] += 1
            out["problems"].append(f"Row {out['rows']}: {email} is a careers, jobs or support type address, so it was left out.")
            continue
        website = str(r.get("website") or "").strip()
        domain = prospect_list.clean_domain(website) or email.split("@")[1]
        name = str(r.get("name") or r.get("contact_name") or "").strip()
        company = str(r.get("company") or r.get("startup") or "").strip() or (name if domain in prospect_list.FREE_MAIL else domain.split(".")[0].title())
        key = f"{domain}|{company.lower()}"[:400]
        if key in keys:  # a second person at the same company: keep them under their own key
            key = f"{key}|{email}"[:400]
        status, reason = prospect_list._status(True, email, kind, suppressed, customers, domain)
        db.add(Prospect(
            key=key, company=company[:300], website=website[:500], domain=domain[:253], one_liner=str(r.get("one_liner") or "").strip(),
            sector=str(r.get("sector") or "").strip()[:200], city=str(r.get("city") or "").strip()[:100],
            country=str(r.get("country") or "").strip()[:100], source=list_name, contact_name=name[:200], notes=str(r.get("notes") or r.get("about") or "").strip()[:1000],
            contact_title=str(r.get("title") or r.get("contact_title") or "").strip()[:200], email=email, email_kind=kind,
            email_source="Provided by the team", status=status, excluded_reason=reason, updated_by=by,
            sources={"email": "Provided by the team", "list": list_name},
        ))  # fmt: skip
        keys.add(key)
        taken.add(email)
        out["added"] += 1
    await db.flush()
    out["problems"] = out["problems"][:20]
    return out


def read_csv(text: str) -> list[dict]:
    """A CSV with a header row. The headers can be written many ways (Email, E-mail, Contact name, Full name, Company name...)."""
    reader = csv.DictReader(io.StringIO(text.lstrip("﻿"), newline=""))
    alias = {
        "e-mail": "email", "email address": "email", "mail": "email", "full name": "name", "contact name": "name", "contact": "name",
        "person": "name", "first name": "first", "last name": "last", "company name": "company", "organization": "company",
        "organisation": "company", "startup": "company", "about": "notes", "note": "notes", "description": "notes", "job title": "title", "role": "title", "position": "title", "url": "website",
        "domain": "website", "location": "city", "town": "city",
    }  # fmt: skip
    rows = []
    for raw in reader:
        r = {}
        for k, v in raw.items():
            if k is None:
                continue
            key = k.strip().lower()
            r[alias.get(key, key)] = (v or "").strip()
        if r.get("first") or r.get("last"):
            r["name"] = r.get("name") or f"{r.get('first', '')} {r.get('last', '')}".strip()
        rows.append(r)
    return rows


# ---------- sending ----------
async def audience_query(c: ProspectCampaign):
    q = select(Prospect).where(Prospect.status == "ready", Prospect.email.is_not(None), Prospect.email_kind != "unusable")
    a = c.audience or {}
    if a.get("source"):
        q = q.where(Prospect.source == a["source"])
    if a.get("region"):
        q = q.where(Prospect.region == a["region"])
    sent = select(ProspectSend.prospect_id).where(ProspectSend.campaign_id == c.id)
    return q.where(Prospect.id.not_in(sent))


async def waiting(db: AsyncSession, c: ProspectCampaign) -> int:
    q = await audience_query(c)
    return int((await db.execute(select(func.count()).select_from(q.subquery()))).scalar_one())


def _day():  # noqa: ANN202
    return utcnow().replace(hour=0, minute=0, second=0, microsecond=0)


async def sent_today(db: AsyncSession, campaign_id: str | None = None) -> int:
    """Every email that went out today, first emails and follow-ups alike (both count against the daily limits)."""
    q = select(func.count()).select_from(ProspectSend).where(ProspectSend.status != "failed", ProspectSend.sent_at >= _day())
    f = select(func.count()).select_from(ProspectSend).where(ProspectSend.followup_sent_at >= _day(), ProspectSend.followup_error == "")
    if campaign_id:
        q, f = q.where(ProspectSend.campaign_id == campaign_id), f.where(ProspectSend.campaign_id == campaign_id)
    return int((await db.execute(q)).scalar_one()) + int((await db.execute(f)).scalar_one())


def problems_before_start(cfg: outreach.OutreachConfig, mailbox_ready: bool) -> str:
    if not outreach.enabled():
        return "Outreach is switched off on the server (OUTREACH_AI), so replies and STOP requests would not be read. Switch it on first."
    if not mailbox_ready:
        return "Connect the Gmail mailbox first (outreach settings), so there is somewhere to send from and read replies at."
    if not cfg.footer_address.strip():
        return "Add the company's postal address in the outreach settings first. Every outreach email must carry it."
    return ""


async def _blocked_now(db: AsyncSession, email: str) -> bool:
    return (await db.get(OutreachOptout, email)) is not None or (
        await db.execute(select(MarketingSuppression.email).where(MarketingSuppression.email == email))
    ).first() is not None


async def _last_email(db: AsyncSession, campaign_id: str):  # noqa: ANN202
    a = (await db.execute(select(func.max(ProspectSend.sent_at)).where(ProspectSend.campaign_id == campaign_id))).scalar_one()
    b = (await db.execute(select(func.max(ProspectSend.followup_sent_at)).where(ProspectSend.campaign_id == campaign_id))).scalar_one()
    times = [t if t.tzinfo else t.replace(tzinfo=UTC) for t in (a, b) if t is not None]
    return max(times) if times else None


async def send_followup(db: AsyncSession, c: ProspectCampaign, cfg: outreach.OutreachConfig, *, now=None) -> str:
    """Send at most one follow-up for this campaign: to someone we emailed `followup_after_days` ago who has not replied or asked us to stop.
    Sent in the same thread, once per person. Returns sent | failed | idle | wait | cap | paused."""
    now = now or utcnow()
    if not c.followup_body.strip():
        return "idle"
    if await sent_today(db, c.id) >= c.daily_cap or await sent_today(db) >= cfg.send_cap_per_day:
        return "cap"
    last = await _last_email(db, c.id)
    if last is not None and now < last + timedelta(minutes=c.gap_minutes) + outreach._jitter(c.gap_minutes * 0.2):
        return "wait"
    due = now - timedelta(days=c.followup_after_days)
    q = (
        select(ProspectSend)
        .where(ProspectSend.campaign_id == c.id, ProspectSend.status == "sent", ProspectSend.followup_sent_at.is_(None), ProspectSend.sent_at <= due)
        .order_by(ProspectSend.sent_at)
        .limit(1)
    )
    send = (await db.execute(q)).scalar_one_or_none()
    if send is None:
        return "idle"
    p = await db.get(Prospect, send.prospect_id)
    if p is None or p.status != "contacted" or not p.email or await _blocked_now(db, send.email):
        send.followup_sent_at, send.followup_error = now, "Not sent: they have replied, asked to stop, or are blocked"
        await db.commit()
        return "idle"
    subject = " ".join(fill(c.followup_subject, values_for(p, cfg)).split())[:300] if c.followup_subject.strip() else "Re: " + re.sub(r"^(re:\s*)+", "", send.subject, flags=re.I)
    _, text = compose(subject, c.followup_body, values_for(p, cfg), cfg)
    box = await outreach_gmail.address(db)
    headers = {"Message-ID": outreach.new_message_id(box), "In-Reply-To": send.message_id, "References": send.message_id, "X-Auto-Response-Suppress": "OOF, AutoReply"}
    if box:
        headers["List-Unsubscribe"] = f"<mailto:{box}?subject=stop>"
    send.followup_sent_at, send.followup_subject, send.followup_body = now, subject, text
    try:
        mail = await outreach_gmail.provider(db)
        await mail.send(send.email, subject, text, outreach.html_for(cfg, text), reply_to=outreach.reply_address(send.reply_token, box), headers=headers)
    except smtplib.SMTPAuthenticationError:
        send.followup_sent_at = None
        c.status, c.paused_reason = "paused", "Gmail refused the sign-in. Connect the mailbox again, then resume."
        await db.commit()
        return "paused"
    except Exception as e:  # noqa: BLE001  one bad address must not stop the rest
        log.exception("prospect follow-up failed")
        send.followup_error = (type(e).__name__ + ": " + str(e))[:300]
        await db.commit()
        return "failed"
    await db.commit()
    return "sent"


async def send_next(db: AsyncSession, c: ProspectCampaign, cfg: outreach.OutreachConfig, *, now=None) -> str:
    """Send at most one email for this campaign. Returns what happened: sent | failed | idle | wait | cap | paused."""
    now = now or utcnow()
    if await sent_today(db, c.id) >= c.daily_cap or await sent_today(db) >= cfg.send_cap_per_day:
        return "cap"
    last = await _last_email(db, c.id)
    if last is not None:
        last = last if last.tzinfo else last.replace(tzinfo=now.tzinfo)
        if now < last + timedelta(minutes=c.gap_minutes) + outreach._jitter(c.gap_minutes * 0.2):
            return "wait"
    q = (await audience_query(c)).order_by(Prospect.created_at, Prospect.id).limit(1)
    p = (await db.execute(q)).scalar_one_or_none()
    if p is None:
        return "idle"
    assert p.email
    box = await outreach_gmail.address(db)
    token = secrets.token_hex(10)
    send = ProspectSend(campaign_id=c.id, prospect_id=p.id, email=p.email, reply_token=token, sent_at=now)
    if await _blocked_now(db, p.email):
        p.status, p.excluded_reason = "do_not_contact", "On the do-not-email list"
        send.status, send.error = "skipped", "On the do-not-email list"
        db.add(send)
        await db.commit()
        return "failed"
    values = values_for(p, cfg)
    if c.personalise:
        send.personal_line = values["personal_line"] = await personal_line(p, c.personal_brief)
    send.subject, send.body = compose(c.subject, c.body, values, cfg)
    send.message_id = outreach.new_message_id(box)
    headers = {"Message-ID": send.message_id, "X-Auto-Response-Suppress": "OOF, AutoReply"}
    if box:
        headers["List-Unsubscribe"] = f"<mailto:{box}?subject=stop>"
    try:
        mail = await outreach_gmail.provider(db)
        await mail.send(
            p.email, send.subject, send.body, outreach.html_for(cfg, send.body), reply_to=outreach.reply_address(token, box), headers=headers
        )
    except smtplib.SMTPAuthenticationError:
        c.status, c.paused_reason = "paused", "Gmail refused the sign-in. Connect the mailbox again, then resume."
        await db.commit()
        return "paused"
    except Exception as e:  # noqa: BLE001  one bad address must not stop the rest
        log.exception("prospect email failed")
        send.status, send.error = "failed", (type(e).__name__ + ": " + str(e))[:300]
        db.add(send)
        await db.commit()
        return "failed"
    db.add(send)
    p.status = "contacted"
    await db.commit()
    return "sent"


async def deliver_due() -> int:
    """Run every minute: each running campaign sends one email if its turn has come. Returns how many went out."""
    from app.db import session_maker

    sent = 0
    async with session_maker()() as db:
        ids = list((await db.execute(select(ProspectCampaign.id).where(ProspectCampaign.status == "running"))).scalars())
        if not ids or not outreach.enabled():
            return 0
        cfg = await outreach.get_config(db)
        if cfg.paused or not await outreach_gmail.ready(db):
            return 0
    for cid in ids:
        async with session_maker()() as db:
            c = await db.get(ProspectCampaign, cid)
            if c is None or c.status != "running":
                continue
            if await send_followup(db, c, cfg) == "sent":  # people who are due a follow-up come first
                sent += 1
                continue
            sent += await send_next(db, c, cfg) == "sent"
    return sent


# ---------- replies ----------
async def receive_reply(db: AsyncSession, to: list[str], sender: str, text: str, wants_stop: bool) -> dict | None:
    """A reply to one of our emails to a prospect. Matched by the secret in the address it was sent to, else by who wrote."""
    from app.services.outreach_inbound import TOKEN_RE

    send = None
    for addr in to:
        t = TOKEN_RE.search(addr or "")
        if t:
            send = (await db.execute(select(ProspectSend).where(ProspectSend.reply_token == t.group(1).lower()))).scalar_one_or_none()
            if send:
                break
    if send is None and sender:
        send = (
            await db.execute(select(ProspectSend).where(ProspectSend.email == sender).order_by(ProspectSend.sent_at.desc()).limit(1))
        ).scalar_one_or_none()
    if send is None:
        return None
    p = await db.get(Prospect, send.prospect_id)
    send.reply, send.replied_at = text[:4000], utcnow()
    if wants_stop:
        send.status = "stopped"
        if await db.get(OutreachOptout, send.email) is None:
            db.add(OutreachOptout(email=send.email, reason="asked to stop by email"))
        if p:
            p.status, p.excluded_reason = "do_not_contact", "Asked to stop by email"
        return {"result": "prospect_stop", "send_id": send.id}
    if send.status == "sent":
        send.status = "replied"
    if p and p.status == "contacted":
        p.status = "replied"
    return {"result": "prospect_reply", "send_id": send.id}
