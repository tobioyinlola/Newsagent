"""Support: customers and visitors write to the team; the team answers from the back office."""

import logging
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import ColumnElement, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import Principal, current_principal, require
from app.db import get_session
from app.integrations import registry
from app.integrations.storage.base import ObjectTooLarge
from app.models import SupportAttachment, SupportMessage, SupportTicket, SystemSetting, Workspace
from app.models.base import new_id, utcnow
from app.services import paging, uploads
from app.services import support as svc
from app.services.audit import audit
from app.services.ratelimit import limit

log = logging.getLogger("support")
router = APIRouter(tags=["support"])
MANAGE = "support.manage"


class UploadIn(BaseModel):
    filename: str = Field(min_length=1, max_length=200)
    content_type: Literal["image/png", "image/jpeg"]
    size_bytes: int = Field(gt=0, le=5 * 1024 * 1024)


class ConfirmIn(BaseModel):
    id: str = Field(pattern=r"^[a-f0-9]{32}$")


class NewTicketIn(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    subject: str = Field(min_length=3, max_length=200)
    category: str = "other"
    message: str = Field(min_length=3, max_length=5000)
    attachments: list[str] = Field(default_factory=list, max_length=4)


class ReplyIn(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    message: str = Field(min_length=1, max_length=5000)
    attachments: list[str] = Field(default_factory=list, max_length=4)
    internal: bool = False  # staff only: a note the customer never sees


class GuestIn(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    name: str = Field(default="", max_length=200)
    email: str = Field(max_length=320)
    subject: str = Field(min_length=3, max_length=200)
    message: str = Field(min_length=3, max_length=5000)
    website: str = Field(default="", max_length=200)  # a field people never see; a bot fills it in


# ---------- pictures ----------
async def _upload_start(body: UploadIn, who: str, db: AsyncSession) -> dict:
    aid = new_id()
    key = f"support/{aid}/upload.{'png' if body.content_type == 'image/png' else 'jpg'}"
    db.add(SupportAttachment(id=aid, uploader=who.lower(), key=key, filename=body.filename, content_type=body.content_type, size_bytes=body.size_bytes))
    await db.commit()
    return {"id": aid, "upload_url": registry.get_storage().presign_put(key, 600)}


async def _upload_confirm(aid: str, who: str, db: AsyncSession) -> dict:
    a = await db.get(SupportAttachment, aid)
    if a is None or a.uploader != who.lower() or a.status == "rejected":
        raise HTTPException(404, "Picture not found.")
    if a.status == "clean":
        return {"id": a.id}
    storage = registry.get_storage()
    try:
        content = await storage.get(a.key, 5 * 1024 * 1024)
        if len(content) != a.size_bytes:
            raise uploads.InvalidUpload("File size does not match the declared upload")
        uploads.validate_content(a.content_type, content)
    except (ObjectTooLarge, uploads.InvalidUpload) as error:
        a.status = "rejected"
        await storage.delete(a.key)
        await db.commit()
        raise HTTPException(422, str(error)) from None
    except Exception:
        raise HTTPException(422, "The picture wasn't received. Please upload it again.") from None
    try:
        scan = await registry.get_scanner().scan(content)
    except Exception:
        raise HTTPException(503, "We couldn't scan this picture. Please retry.") from None
    if not scan.clean:
        a.status = "rejected"
        await storage.delete(a.key)
        await db.commit()
        raise HTTPException(422, "This picture was blocked by the security scan.")
    verified = a.key.replace("/upload.", "/verified.")
    await storage.put(verified, content, a.content_type)
    original = a.key
    a.key, a.status = verified, "clean"
    await db.commit()
    await storage.delete(original)
    return {"id": a.id}


@router.post("/v1/support/attachments", dependencies=[Depends(limit("support-upload", 30, 600))])
async def upload_start(body: UploadIn, p: Principal = Depends(current_principal), db: AsyncSession = Depends(get_session)) -> dict:
    return await _upload_start(body, p.user.email, db)


@router.post("/v1/support/attachments/confirm")
async def upload_confirm(body: ConfirmIn, p: Principal = Depends(current_principal), db: AsyncSession = Depends(get_session)) -> dict:
    return await _upload_confirm(body.id, p.user.email, db)


@router.post("/v1/admin/support/attachments", dependencies=[Depends(limit("support-upload", 60, 600))])
async def admin_upload_start(body: UploadIn, p: Principal = Depends(require(MANAGE)), db: AsyncSession = Depends(get_session)) -> dict:
    return await _upload_start(body, p.user.email, db)


@router.post("/v1/admin/support/attachments/confirm")
async def admin_upload_confirm(body: ConfirmIn, p: Principal = Depends(require(MANAGE)), db: AsyncSession = Depends(get_session)) -> dict:
    return await _upload_confirm(body.id, p.user.email, db)


# ---------- the thread ----------
async def _thread(db: AsyncSession, t: SupportTicket, *, staff: bool) -> dict:
    storage = registry.get_storage()
    q = select(SupportMessage).where(SupportMessage.ticket_id == t.id)
    if not staff:
        q = q.where(SupportMessage.internal.is_(False))
    msgs = (await db.execute(q.order_by(SupportMessage.created_at, SupportMessage.id))).scalars().all()
    files = (await db.execute(select(SupportAttachment).where(SupportAttachment.ticket_id == t.id, SupportAttachment.status == "clean"))).scalars().all()
    by: dict[str, list] = {}
    for f in files:
        by.setdefault(f.message_id or "", []).append({"id": f.id, "filename": f.filename, "url": storage.presign_get(f.key, 900)})
    return {
        "ticket": svc.card(t),
        "messages": [
            {"id": m.id, "kind": m.author_kind, "name": ("Cover Founder support" if (m.author_kind == "staff" and not staff) else m.author_name) or ("Cover Founder support" if m.author_kind == "staff" else ""), "body": m.body,
             "internal": m.internal, "created_at": m.created_at, "attachments": by.get(m.id, [])}
            for m in msgs
        ],
    }  # fmt: skip


async def _add_customer_message(db: AsyncSession, t: SupportTicket, body: ReplyIn, email: str, name: str) -> None:
    previous_was_customer = t.last_customer_at is not None and (t.last_staff_at is None or svc.utc(t.last_customer_at) >= svc.utc(t.last_staff_at))
    m = SupportMessage(ticket_id=t.id, author_kind="customer", author_email=email, author_name=name, body=body.message)
    db.add(m)
    await db.flush()
    await svc.attach(db, t, m, body.attachments, email)
    now = utcnow()
    t.last_message_at = t.last_customer_at = now
    if t.status != "open":
        t.status, t.solved_at = "open", None
    await db.commit()
    if not previous_was_customer:  # one alert when they answer, not one per line they type
        await svc.email_team(db, t, "Customer replied", body.message)


# ---------- customers ----------
def _mine(t: SupportTicket | None, p: Principal) -> SupportTicket:
    if t is None or t.workspace_id != p.workspace.id:
        raise HTTPException(404, "Request not found.")
    return t


@router.post("/v1/support/tickets", dependencies=[Depends(limit("support-new", 10, 3600))])
async def create(body: NewTicketIn, p: Principal = Depends(current_principal), db: AsyncSession = Depends(get_session)) -> dict:
    t = await svc.create_ticket(
        db, email=p.user.email, name=p.workspace.name, subject=body.subject, category=body.category, body=body.message,
        workspace_id=p.workspace.id, user_id=p.user.id, source="app", attachments=body.attachments,
    )  # fmt: skip
    await db.commit()
    await svc.email_received(t)
    await svc.email_team(db, t, "New support request", body.message)
    return await _thread(db, t, staff=False)


@router.get("/v1/support/tickets")
async def mine(
    status: str = "",
    pg: paging.Page = Depends(paging.page(20, 100)),
    p: Principal = Depends(current_principal),
    db: AsyncSession = Depends(get_session),
) -> dict:
    base = select(SupportTicket).where(SupportTicket.workspace_id == p.workspace.id)
    if status in ("open", "pending", "solved"):
        base = base.where(SupportTicket.status == status)
    total = await paging.count(db, base)
    rows = (await db.execute(paging.window(base.order_by(SupportTicket.last_message_at.desc(), SupportTicket.id), pg))).scalars().all()
    return {"items": [svc.card(t) for t in rows], **paging.meta(pg, total)}


@router.get("/v1/support/unread")
async def unread(p: Principal = Depends(current_principal), db: AsyncSession = Depends(get_session)) -> dict:
    n = (await db.execute(select(func.count()).select_from(SupportTicket).where(SupportTicket.workspace_id == p.workspace.id, SupportTicket.customer_unread.is_(True)))).scalar_one()
    return {"unread": n}


@router.get("/v1/support/tickets/{tid}")
async def one(tid: str, p: Principal = Depends(current_principal), db: AsyncSession = Depends(get_session)) -> dict:
    t = _mine(await db.get(SupportTicket, tid), p)
    if t.customer_unread:
        t.customer_unread = False
        await db.commit()
    return await _thread(db, t, staff=False)


@router.post("/v1/support/tickets/{tid}/messages", dependencies=[Depends(limit("support-reply", 40, 3600))])
async def reply(tid: str, body: ReplyIn, p: Principal = Depends(current_principal), db: AsyncSession = Depends(get_session)) -> dict:
    t = _mine(await db.get(SupportTicket, tid), p)
    await _add_customer_message(db, t, body, p.user.email, p.workspace.name)
    return await _thread(db, t, staff=False)


@router.post("/v1/support/tickets/{tid}/solve")
async def customer_solve(tid: str, p: Principal = Depends(current_principal), db: AsyncSession = Depends(get_session)) -> dict:
    t = _mine(await db.get(SupportTicket, tid), p)
    t.status, t.solved_at = "solved", utcnow()
    await db.commit()
    return await _thread(db, t, staff=False)


# ---------- visitors without an account ----------
@router.post("/v1/public/support", dependencies=[Depends(limit("support-guest", 5, 3600))])
async def guest_create(body: GuestIn, db: AsyncSession = Depends(get_session)) -> dict:
    ok = {"ok": True, "message": "Thanks. We’ve emailed you a link to your request, and our team will reply there."}
    if body.website.strip():
        return ok  # a bot: pretend it worked
    from app.services.newsletter import clean_email

    email = clean_email(body.email)
    t = await svc.create_ticket(db, email=email, name=body.name, subject=body.subject, category="other", body=body.message, workspace_id=None, user_id=None, source="website")
    await db.commit()
    await svc.email_received(t)
    await svc.email_team(db, t, "New support request (website)", body.message)
    return ok


async def _by_token(db: AsyncSession, token: str) -> SupportTicket:
    t = (await db.execute(select(SupportTicket).where(SupportTicket.token == token, SupportTicket.workspace_id.is_(None)))).scalar_one_or_none()
    if t is None:
        raise HTTPException(404, "Request not found.")
    return t


@router.get("/v1/public/support/t/{token}", dependencies=[Depends(limit("support-guest-read", 60, 600))])
async def guest_one(token: str, db: AsyncSession = Depends(get_session)) -> dict:
    t = await _by_token(db, token)
    if t.customer_unread:
        t.customer_unread = False
        await db.commit()
    return await _thread(db, t, staff=False)


@router.post("/v1/public/support/t/{token}/messages", dependencies=[Depends(limit("support-guest-reply", 20, 3600))])
async def guest_reply(token: str, body: ReplyIn, db: AsyncSession = Depends(get_session)) -> dict:
    t = await _by_token(db, token)
    body.attachments = []
    await _add_customer_message(db, t, body, t.requester_email, t.requester_name)
    return await _thread(db, t, staff=False)


# ---------- the team ----------
@router.get("/v1/admin/support/summary")
async def summary(p: Principal = Depends(require(MANAGE)), db: AsyncSession = Depends(get_session)) -> dict:
    async def n(*where) -> int:
        return (await db.execute(select(func.count()).select_from(SupportTicket).where(*where))).scalar_one()

    me = p.user.email.lower()
    return {
        "open": await n(SupportTicket.status == "open"), "pending": await n(SupportTicket.status == "pending"),
        "unassigned": await n(SupportTicket.status != "solved", SupportTicket.assignee.is_(None)),
        "mine": await n(SupportTicket.status != "solved", SupportTicket.assignee == me), "solved": await n(SupportTicket.status == "solved"),
    }  # fmt: skip


@router.get("/v1/admin/support/tickets")
async def admin_list(
    status: str = "",
    who: str = "",  # mine | unassigned
    category: str = "",
    q: str = "",
    pg: paging.Page = Depends(paging.page(25, 100)),
    p: Principal = Depends(require(MANAGE)),
    db: AsyncSession = Depends(get_session),
) -> dict:
    base = select(SupportTicket)
    if status in ("open", "pending", "solved"):
        base = base.where(SupportTicket.status == status)
    elif status == "active":
        base = base.where(SupportTicket.status != "solved")
    if who == "mine":
        base = base.where(SupportTicket.assignee == p.user.email.lower())
    elif who == "unassigned":
        base = base.where(SupportTicket.assignee.is_(None))
    if category in svc.CATEGORIES:
        base = base.where(SupportTicket.category == category)
    if q.strip():
        like = f"%{q.strip().lower()}%"
        digits = q.strip().upper().replace("CF-", "")
        cond: list[ColumnElement[bool]] = [SupportTicket.subject.ilike(like), SupportTicket.requester_email.like(like), SupportTicket.requester_name.ilike(like)]
        if digits.isdigit():
            cond.append(SupportTicket.number == int(digits))
        base = base.where(or_(*cond))
    total = await paging.count(db, base)
    rows = (await db.execute(paging.window(base.order_by(SupportTicket.last_message_at.desc(), SupportTicket.id), pg))).scalars().all()
    return {"items": [svc.card(t) for t in rows], **paging.meta(pg, total)}


async def _ticket(db: AsyncSession, tid: str) -> SupportTicket:
    t = await db.get(SupportTicket, tid)
    if t is None:
        raise HTTPException(404, "Request not found.")
    return t


@router.get("/v1/admin/support/tickets/{tid}")
async def admin_one(tid: str, p: Principal = Depends(require(MANAGE)), db: AsyncSession = Depends(get_session)) -> dict:
    t = await _ticket(db, tid)
    out = await _thread(db, t, staff=True)
    ws = await db.get(Workspace, t.workspace_id) if t.workspace_id else None
    out["customer"] = {"workspace_id": ws.id, "name": ws.name, "credits": str(ws.credit_balance), "country": ws.country, "since": ws.created_at} if ws else None
    return out


@router.post("/v1/admin/support/tickets/{tid}/messages", dependencies=[Depends(limit("support-staff-reply", 200, 3600))])
async def admin_reply(tid: str, body: ReplyIn, p: Principal = Depends(require(MANAGE)), db: AsyncSession = Depends(get_session)) -> dict:
    t = await _ticket(db, tid)
    name = p.user.email.split("@")[0].replace(".", " ").title()
    m = SupportMessage(ticket_id=t.id, author_kind="staff", author_email=p.user.email, author_name=name, body=body.message, internal=body.internal)
    db.add(m)
    await db.flush()
    await svc.attach(db, t, m, body.attachments, p.user.email)
    now = utcnow()
    t.last_message_at = now
    if t.assignee is None:
        t.assignee = p.user.email.lower()
    if not body.internal:
        t.last_staff_at, t.customer_unread = now, True
        if t.status == "open":
            t.status = "pending"
    audit(db, p.user.email, "support.reply" if not body.internal else "support.note", target_type="support_ticket", target_id=t.id)
    await db.commit()
    if not body.internal:
        await svc.email_reply(t, body.message)
    return await _thread(db, t, staff=True)


class PatchIn(BaseModel):
    status: Literal["open", "pending", "solved"] | None = None
    priority: Literal["normal", "high"] | None = None
    category: str | None = None
    assignee: str | None = Field(default=None, max_length=320)  # an email; "" takes it off whoever has it
    assign_to_me: bool = False


@router.patch("/v1/admin/support/tickets/{tid}")
async def admin_patch(tid: str, body: PatchIn, p: Principal = Depends(require(MANAGE)), db: AsyncSession = Depends(get_session)) -> dict:
    t = await _ticket(db, tid)
    if body.status:
        t.status = body.status
        t.solved_at = utcnow() if body.status == "solved" else None
    if body.priority:
        t.priority = body.priority
    if body.category in svc.CATEGORIES:
        t.category = body.category
    if body.assign_to_me:
        t.assignee = p.user.email.lower()
    elif body.assignee is not None:
        mail = body.assignee.strip().lower()
        if mail and mail not in await svc.staff_emails(db):
            raise HTTPException(422, "That person can't answer support requests.")
        t.assignee = mail or None
    audit(db, p.user.email, "support.update", target_type="support_ticket", target_id=t.id, detail=body.model_dump(exclude_none=True))
    await db.commit()
    return await _thread(db, t, staff=True)


class NotifyIn(BaseModel):
    emails: list[str] = Field(max_length=20)


@router.get("/v1/admin/support/notify")
async def notify_get(p: Principal = Depends(require(MANAGE)), db: AsyncSession = Depends(get_session)) -> dict:
    return {"emails": await svc.notify_emails(db), "owners": sorted(svc.rbac.owner_emails())}


@router.put("/v1/admin/support/notify")
async def notify_put(body: NotifyIn, p: Principal = Depends(require(MANAGE)), db: AsyncSession = Depends(get_session)) -> dict:
    emails = list(dict.fromkeys(e.strip().lower() for e in body.emails if e.strip()))
    for e in emails:
        if "@" not in e or " " in e or len(e) > 320:
            raise HTTPException(422, f"“{e}” is not an email address.")
    row = await db.get(SystemSetting, svc.NOTIFY_KEY)
    if row is None:
        db.add(SystemSetting(key=svc.NOTIFY_KEY, value={"emails": emails}, updated_by=p.user.email))
    else:
        row.value, row.updated_by, row.updated_at = {"emails": emails}, p.user.email, utcnow()
    audit(db, p.user.email, "support.notify", target_type="setting", target_id=svc.NOTIFY_KEY, detail={"emails": emails})
    await db.commit()
    return {"emails": emails, "owners": sorted(svc.rbac.owner_emails())}


@router.get("/v1/admin/support/agents")
async def agents(p: Principal = Depends(require(MANAGE)), db: AsyncSession = Depends(get_session)) -> dict:
    return {"items": await svc.staff_emails(db)}



