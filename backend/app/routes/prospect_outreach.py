"""Back office: email templates, adding contacts, and campaigns that send to prospects from the connected Gmail."""

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import Principal, require
from app.db import get_session
from app.models import Prospect, ProspectCampaign, ProspectSend, ProspectTemplate
from app.models.base import utcnow
from app.routes.prospects import card as prospect_card
from app.services import outreach, outreach_gmail, paging
from app.services import prospect_outreach as svc
from app.services.audit import audit
from app.services.ratelimit import limit

router = APIRouter(prefix="/v1/admin/prospect-outreach", tags=["prospect-outreach"])
VIEW, MANAGE = "marketing.view", "marketing.manage"


def _bad(e: Exception) -> HTTPException:
    return HTTPException(422, str(e))


# ---------- what is ready ----------
@router.get("/readiness")
async def readiness(p: Principal = Depends(require(VIEW)), db: AsyncSession = Depends(get_session)) -> dict:
    """What must be in place before a campaign can run, and the merge fields the copy may use."""
    cfg = await outreach.get_config(db)
    box = await outreach_gmail.address(db)
    mailbox_ready = await outreach_gmail.ready(db)
    return {
        "mailbox": box or "",
        "mailbox_ready": mailbox_ready,
        "outreach_on": outreach.enabled(),
        "postal_address_set": bool(cfg.footer_address.strip()),
        "paused": cfg.paused,
        "daily_limit": cfg.send_cap_per_day,
        "sent_today": await svc.sent_today(db),
        "blocker": svc.problems_before_start(cfg, mailbox_ready),
        "sender_name": cfg.sender_name,
        "sender_title": cfg.sender_title,
        "tags": [{"key": k, "label": v[0], "example": v[1]} for k, v in svc.TAGS.items()],
    }


# ---------- templates ----------
class TemplateIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    subject: str = Field(min_length=1, max_length=250)
    body: str = Field(min_length=1, max_length=8000)


def tcard(t: ProspectTemplate) -> dict:
    return {"id": t.id, "name": t.name, "subject": t.subject, "body": t.body, "created_by": t.created_by, "updated_at": t.updated_at}


@router.get("/templates")
async def templates(p: Principal = Depends(require(VIEW)), db: AsyncSession = Depends(get_session)) -> dict:
    rows = (await db.execute(select(ProspectTemplate).order_by(ProspectTemplate.name))).scalars().all()
    return {"items": [tcard(t) for t in rows]}


@router.post("/templates")
async def create_template(body: TemplateIn, p: Principal = Depends(require(MANAGE)), db: AsyncSession = Depends(get_session)) -> dict:
    try:
        svc.check_copy(body.subject, body.body)
    except svc.Invalid as e:
        raise _bad(e) from e
    if (await db.execute(select(ProspectTemplate.id).where(ProspectTemplate.name == body.name.strip()))).first():
        raise HTTPException(409, "A template with this name already exists.")
    t = ProspectTemplate(name=body.name.strip(), subject=body.subject.strip(), body=body.body.strip(), created_by=p.user.email)
    db.add(t)
    audit(db, p.user.email, "prospect_template.created", target_type="prospect_template", target_id=t.id)
    await db.commit()
    return tcard(t)


@router.put("/templates/{tid}")
async def update_template(
    tid: str, body: TemplateIn, p: Principal = Depends(require(MANAGE)), db: AsyncSession = Depends(get_session)
) -> dict:
    t = await db.get(ProspectTemplate, tid)
    if t is None:
        raise HTTPException(404, "Template not found.")
    try:
        svc.check_copy(body.subject, body.body)
    except svc.Invalid as e:
        raise _bad(e) from e
    clash = (await db.execute(select(ProspectTemplate.id).where(ProspectTemplate.name == body.name.strip(), ProspectTemplate.id != tid))).first()
    if clash:
        raise HTTPException(409, "A template with this name already exists.")
    t.name, t.subject, t.body = body.name.strip(), body.subject.strip(), body.body.strip()
    audit(db, p.user.email, "prospect_template.updated", target_type="prospect_template", target_id=t.id)
    await db.commit()
    return tcard(t)  # campaigns already made keep the words they were made with


@router.delete("/templates/{tid}")
async def delete_template(tid: str, p: Principal = Depends(require(MANAGE)), db: AsyncSession = Depends(get_session)) -> dict:
    t = await db.get(ProspectTemplate, tid)
    if t is None:
        raise HTTPException(404, "Template not found.")
    await db.delete(t)
    audit(db, p.user.email, "prospect_template.deleted", target_type="prospect_template", target_id=tid)
    await db.commit()
    return {"ok": True}


class BriefIn(BaseModel):
    brief: str = Field(min_length=10, max_length=1500)


@router.post("/templates/draft", dependencies=[Depends(limit("prospect-draft", 20, 60))])
async def draft_template(body: BriefIn, p: Principal = Depends(require(MANAGE)), db: AsyncSession = Depends(get_session)) -> dict:
    """The agent writes the first version from a short brief (who it is for, what we offer, the ask). The team edits it before saving."""
    try:
        return await svc.draft(body.brief, await outreach.get_config(db))
    except svc.Invalid as e:
        raise _bad(e) from e


class CopyIn(BaseModel):
    subject: str = Field(min_length=1, max_length=250)
    body: str = Field(min_length=1, max_length=8000)
    prospect_id: str | None = None


@router.post("/preview")
async def preview(body: CopyIn, p: Principal = Depends(require(VIEW)), db: AsyncSession = Depends(get_session)) -> dict:
    """The email exactly as one contact (or a sample person) would get it, with the footer."""
    try:
        svc.check_copy(body.subject, body.body)
    except svc.Invalid as e:
        raise _bad(e) from e
    cfg = await outreach.get_config(db)
    pr = await db.get(Prospect, body.prospect_id) if body.prospect_id else None
    values = svc.values_for(pr, cfg) if pr else {**svc.sample_values(), "sender_name": cfg.sender_name, "sender_title": cfg.sender_title}
    subject, text = svc.compose(body.subject, body.body, values, cfg)
    return {"subject": subject, "body": text, "to": pr.email if pr else "", "sample": pr is None}


class PersonalIn(BaseModel):
    brief: str = Field(default="", max_length=600)
    prospect_id: str | None = None


@router.post("/personal-preview", dependencies=[Depends(limit("prospect-personal", 30, 60))])
async def personal_preview(body: PersonalIn, p: Principal = Depends(require(MANAGE)), db: AsyncSession = Depends(get_session)) -> dict:
    """What the agent would write for one contact (the next ready one when none is named), so the team can judge it before a campaign runs."""
    pr = await db.get(Prospect, body.prospect_id) if body.prospect_id else None
    if pr is None:  # prefer someone the agent has something real on, so the team sees what it can do
        known = (Prospect.one_liner != "") | (Prospect.sector != "") | (Prospect.notes != "")
        ready = select(Prospect).where(Prospect.status == "ready")
        pr = (await db.execute(ready.where(known).order_by(Prospect.created_at.desc()).limit(1))).scalar_one_or_none()
        pr = pr or (await db.execute(ready.order_by(Prospect.created_at.desc()).limit(1))).scalar_one_or_none()
    if pr is None:
        raise HTTPException(404, "There are no ready contacts to try it on. Add a contact first.")
    line = await svc.personal_line(pr, body.brief)
    return {"contact": pr.contact_name or pr.company, "company": pr.company, "line": line, "facts_used": {k: v for k, v in svc.facts_for(pr).items() if v}, "nothing_to_say": not svc.enough_to_say(pr)}


@router.post("/test-send", dependencies=[Depends(limit("prospect-test", 10, 60))])
async def test_send(body: CopyIn, p: Principal = Depends(require(MANAGE)), db: AsyncSession = Depends(get_session)) -> dict:
    """Send the email, with sample details, to the signed-in person's own address, to see how it lands in a real inbox."""
    try:
        svc.check_copy(body.subject, body.body)
    except svc.Invalid as e:
        raise _bad(e) from e
    cfg = await outreach.get_config(db)
    subject, text = svc.compose(body.subject, body.body, {**svc.sample_values(), "sender_name": cfg.sender_name, "sender_title": cfg.sender_title}, cfg)
    try:
        mail = await outreach_gmail.provider(db)
        await mail.send(p.user.email, "[Test] " + subject, text, outreach.html_for(cfg, text))
    except Exception as e:  # noqa: BLE001
        raise HTTPException(502, "The test email could not be sent: " + type(e).__name__) from e
    return {"sent_to": p.user.email}


# ---------- contacts ----------
class ContactIn(BaseModel):
    email: str = Field(max_length=320)
    name: str = Field(default="", max_length=200)
    company: str = Field(default="", max_length=300)
    title: str = Field(default="", max_length=200)
    website: str = Field(default="", max_length=500)
    city: str = Field(default="", max_length=100)
    country: str = Field(default="", max_length=100)
    notes: str = Field(default="", max_length=1000)  # anything true and useful about them: the agent may use it for the personal line


class ContactsIn(BaseModel):
    list_name: str = Field(default="", max_length=200)
    contacts: list[ContactIn] = Field(min_length=1, max_length=500)


@router.post("/contacts")
async def add_typed(body: ContactsIn, p: Principal = Depends(require(MANAGE)), db: AsyncSession = Depends(get_session)) -> dict:
    """People typed in by the team. They are ready straight away, whether or not a campaign is already running."""
    out = await svc.add_contacts(db, [c.model_dump() for c in body.contacts], body.list_name, p.user.email)
    audit(db, p.user.email, "prospect_contacts.added", target_type="prospect", target_id="typed", detail={"added": out["added"]})
    await db.commit()
    return out


@router.post("/contacts/upload", dependencies=[Depends(limit("prospect-upload", 20, 60))])
async def upload(request: Request, list_name: str = "", p: Principal = Depends(require(MANAGE)), db: AsyncSession = Depends(get_session)) -> dict:
    """Body: a CSV with a header row. It needs an email column; name, company, title, website, city, country are used when there."""
    raw = await request.body()
    if not raw:
        raise HTTPException(422, "The file is empty.")
    if len(raw) > 4 * 1024 * 1024:
        raise HTTPException(413, "The file is too large (4 MB at most).")
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = raw.decode("latin-1")
    rows = svc.read_csv(text)
    if not rows or "email" not in rows[0]:
        raise HTTPException(422, "The first row must be a header that includes an email column.")
    out = await svc.add_contacts(db, rows, list_name, p.user.email)
    audit(db, p.user.email, "prospect_contacts.uploaded", target_type="prospect", target_id="csv", detail={"added": out["added"], "rows": out["rows"]})
    await db.commit()
    return out


@router.get("/lists")
async def lists(p: Principal = Depends(require(VIEW)), db: AsyncSession = Depends(get_session)) -> dict:
    """Every list contacts came in under, with how many are ready to be written to."""
    rows = (
        await db.execute(
            select(Prospect.source, func.count(), func.count().filter(Prospect.status == "ready"))
            .where(Prospect.source != "")
            .group_by(Prospect.source)
            .order_by(func.count().desc())
            .limit(500)
        )
    ).all()
    return {"items": [{"name": n, "contacts": int(t), "ready": int(r)} for n, t, r in rows]}


# ---------- campaigns ----------
class CampaignIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    template_id: str | None = None
    subject: str = Field(default="", max_length=250)
    body: str = Field(default="", max_length=8000)
    source: str = Field(default="", max_length=200)
    region: str = Field(default="", max_length=20)
    daily_cap: int = Field(default=30, ge=1, le=500)
    gap_minutes: int = Field(default=5, ge=1, le=240)
    personalise: bool = False
    personal_brief: str = Field(default="", max_length=600)


async def ccard(db: AsyncSession, c: ProspectCampaign) -> dict:
    counts = dict((await db.execute(select(ProspectSend.status, func.count()).where(ProspectSend.campaign_id == c.id).group_by(ProspectSend.status))).all())
    replied = int(counts.get("replied", 0))
    stopped = int(counts.get("stopped", 0))
    return {
        "id": c.id, "name": c.name, "status": c.status, "paused_reason": c.paused_reason, "template_id": c.template_id, "subject": c.subject,
        "body": c.body, "source": (c.audience or {}).get("source", ""), "region": (c.audience or {}).get("region", ""), "daily_cap": c.daily_cap,
        "gap_minutes": c.gap_minutes, "personalise": c.personalise, "personal_brief": c.personal_brief, "started_at": c.started_at, "created_at": c.created_at, "created_by": c.created_by,
        "waiting": await svc.waiting(db, c), "sent": sum(int(v) for k, v in counts.items() if k not in ("failed", "skipped")),
        "replied": replied, "stopped": stopped, "failed": int(counts.get("failed", 0)), "sent_today": await svc.sent_today(db, c.id),
    }  # fmt: skip


async def _campaign(db: AsyncSession, cid: str) -> ProspectCampaign:
    c = await db.get(ProspectCampaign, cid)
    if c is None:
        raise HTTPException(404, "Campaign not found.")
    return c


@router.get("/campaigns")
async def campaigns(p: Principal = Depends(require(VIEW)), db: AsyncSession = Depends(get_session)) -> dict:
    rows = (await db.execute(select(ProspectCampaign).order_by(ProspectCampaign.created_at.desc()).limit(100))).scalars().all()
    return {"items": [await ccard(db, c) for c in rows]}


@router.post("/campaigns")
async def create_campaign(body: CampaignIn, p: Principal = Depends(require(MANAGE)), db: AsyncSession = Depends(get_session)) -> dict:
    subject, text, tid = body.subject.strip(), body.body.strip(), None
    if body.template_id:
        t = await db.get(ProspectTemplate, body.template_id)
        if t is None:
            raise HTTPException(404, "Template not found.")
        subject, text, tid = t.subject, t.body, t.id  # the words are copied, so editing the template later changes nothing already planned
    if not subject or not text:
        raise HTTPException(422, "Pick a template, or write the subject and the email.")
    try:
        svc.check_copy(subject, text, personalised=body.personalise)
    except svc.Invalid as e:
        raise _bad(e) from e
    c = ProspectCampaign(
        name=body.name.strip(), template_id=tid, subject=subject, body=text, daily_cap=body.daily_cap, gap_minutes=body.gap_minutes,
        personalise=body.personalise, personal_brief=body.personal_brief.strip(),
        audience={k: v for k, v in (("source", body.source.strip()), ("region", body.region.strip().lower())) if v}, created_by=p.user.email,
    )  # fmt: skip
    db.add(c)
    audit(db, p.user.email, "prospect_campaign.created", target_type="prospect_campaign", target_id=c.id)
    await db.commit()
    return await ccard(db, c)


@router.put("/campaigns/{cid}")
async def update_campaign(
    cid: str, body: CampaignIn, p: Principal = Depends(require(MANAGE)), db: AsyncSession = Depends(get_session)
) -> dict:
    """Who, how fast and the name can change any time. The words only before anything has been sent."""
    c = await _campaign(db, cid)
    if c.status == "stopped":
        raise HTTPException(409, "This campaign has been stopped.")
    c.name, c.daily_cap, c.gap_minutes = body.name.strip(), body.daily_cap, body.gap_minutes
    c.personal_brief = body.personal_brief.strip()
    if body.personalise and not c.personalise:
        try:
            svc.check_copy(c.subject, c.body, personalised=True)
        except svc.Invalid as e:
            raise _bad(e) from e
    c.personalise = body.personalise
    c.audience = {k: v for k, v in (("source", body.source.strip()), ("region", body.region.strip().lower())) if v}
    sent = (await db.execute(select(func.count()).select_from(ProspectSend).where(ProspectSend.campaign_id == cid))).scalar_one()
    if (body.subject.strip() or body.body.strip()) and not sent:
        subject, text = body.subject.strip() or c.subject, body.body.strip() or c.body
        try:
            svc.check_copy(subject, text)
        except svc.Invalid as e:
            raise _bad(e) from e
        c.subject, c.body = subject, text
    audit(db, p.user.email, "prospect_campaign.updated", target_type="prospect_campaign", target_id=cid)
    await db.commit()
    return await ccard(db, c)


@router.post("/campaigns/{cid}/{action}")
async def campaign_action(
    cid: str, action: str, p: Principal = Depends(require(MANAGE)), db: AsyncSession = Depends(get_session)
) -> dict:
    c = await _campaign(db, cid)
    if action in ("start", "resume"):
        if c.status not in ("draft", "paused"):
            raise HTTPException(409, "This campaign is already " + c.status + ".")
        cfg = await outreach.get_config(db)
        why = svc.problems_before_start(cfg, await outreach_gmail.ready(db))
        if why:
            raise HTTPException(409, why)
        c.status, c.paused_reason = "running", ""
        c.started_at = c.started_at or utcnow()
    elif action == "pause":
        if c.status != "running":
            raise HTTPException(409, "Only a running campaign can be paused.")
        c.status = "paused"
    elif action == "stop":
        c.status = "stopped"  # final: nobody else is written to
    elif action == "retry-failed":
        await db.execute(delete(ProspectSend).where(ProspectSend.campaign_id == cid, ProspectSend.status == "failed"))
    else:
        raise HTTPException(404, "Unknown action.")
    audit(db, p.user.email, f"prospect_campaign.{action}", target_type="prospect_campaign", target_id=cid)
    await db.commit()
    return await ccard(db, c)


@router.get("/campaigns/{cid}")
async def campaign(
    cid: str, status: str = "", pg: paging.Page = Depends(paging.page(25, 100)), p: Principal = Depends(require(VIEW)), db: AsyncSession = Depends(get_session)
) -> dict:
    c = await _campaign(db, cid)
    q = select(ProspectSend, Prospect).join(Prospect, Prospect.id == ProspectSend.prospect_id).where(ProspectSend.campaign_id == cid)
    if status:
        q = q.where(ProspectSend.status == status)
    total = await paging.count(db, q)
    rows = (await db.execute(paging.window(q.order_by(ProspectSend.sent_at.desc()), pg))).all()
    items = [
        {
            "id": s.id, "email": s.email, "company": pr.company, "contact_name": pr.contact_name, "status": s.status, "subject": s.subject,
            "body": s.body, "personal_line": s.personal_line, "error": s.error, "reply": s.reply, "sent_at": s.sent_at, "replied_at": s.replied_at,
        }
        for s, pr in rows
    ]  # fmt: skip
    return {"campaign": await ccard(db, c), "items": items, **paging.meta(pg, total)}


@router.get("/campaigns/{cid}/next")
async def next_up(cid: str, p: Principal = Depends(require(VIEW)), db: AsyncSession = Depends(get_session)) -> dict:
    """The next few contacts who will be written to, so the team can see who is in line."""
    c = await _campaign(db, cid)
    q = (await svc.audience_query(c)).order_by(Prospect.created_at, Prospect.id).limit(10)
    return {"items": [prospect_card(x) for x in (await db.execute(q)).scalars()]}
