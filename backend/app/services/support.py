"""Support requests: making them, answering them, and telling the right people by email."""

import logging
import secrets

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.integrations import registry
from app.models import StaffMember, SupportAttachment, SupportMessage, SupportTicket, SystemSetting
from app.models.base import utcnow
from app.services import email_templates as templates
from app.services import rbac

log = logging.getLogger("support")
CATEGORIES = ("billing", "video", "distribution", "account", "other")
FIRST_NUMBER = 1001


def utc(dt):
    """Some databases hand times back without a zone; compare them all as UTC."""
    from datetime import UTC

    return dt if dt is None or dt.tzinfo is not None else dt.replace(tzinfo=UTC)


def code(t: SupportTicket) -> str:
    return f"CF-{t.number}"


def _base() -> str:
    return get_settings().app_base_url.rstrip("/")


async def next_number(db: AsyncSession) -> int:
    top = (await db.execute(select(func.max(SupportTicket.number)))).scalar_one()
    return (top or FIRST_NUMBER - 1) + 1


async def attach(db: AsyncSession, ticket: SupportTicket, message: SupportMessage, ids: list[str], uploader: str) -> None:
    """Link screenshots the sender uploaded (and we checked) to their message. Only their own, only once."""
    for aid in ids[:4]:
        a = await db.get(SupportAttachment, aid)
        if a is None or a.uploader.lower() != uploader.lower() or a.status != "clean" or a.message_id is not None:
            raise HTTPException(422, "One of the pictures isn't ready. Please upload it again.")
        a.ticket_id, a.message_id = ticket.id, message.id


async def create_ticket(
    db: AsyncSession, *, email: str, name: str, subject: str, category: str, body: str, workspace_id: str | None,
    user_id: str | None, source: str, attachments: list[str] | None = None,
) -> SupportTicket:  # fmt: skip
    now = utcnow()
    for _ in range(5):
        t = SupportTicket(
            number=await next_number(db), token=secrets.token_urlsafe(32), workspace_id=workspace_id, user_id=user_id,
            requester_email=email.strip().lower(), requester_name=name.strip()[:200], subject=subject.strip()[:200],
            category=category if category in CATEGORIES else "other", source=source, last_message_at=now, last_customer_at=now,
        )  # fmt: skip
        db.add(t)
        try:
            await db.flush()
            break
        except IntegrityError:  # two requests took the same number at once
            await db.rollback()
    else:
        raise HTTPException(503, "We couldn't save your request just now. Please try again.")
    m = SupportMessage(ticket_id=t.id, author_kind="customer", author_email=t.requester_email, author_name=t.requester_name, body=body.strip())
    db.add(m)
    await db.flush()
    await attach(db, t, m, attachments or [], t.requester_email)
    return t


def thread_link_customer(t: SupportTicket) -> str:
    return f"{_base()}/support/{t.id}" if t.workspace_id else f"{_base()}/contact/t/{t.token}"


async def staff_emails(db: AsyncSession) -> list[str]:
    """Everyone who can answer support: the owners, and active team members whose role includes it."""
    out = set(rbac.owner_emails())
    rows = (await db.execute(select(StaffMember).where(StaffMember.status == "active"))).scalars()
    out |= {r.email.lower() for r in rows if "support.manage" in (r.permissions or [])}
    return sorted(out)


NOTIFY_KEY = "support_notify"
# Told about every new support request and customer reply, whoever it is assigned to, until the team saves its own list in the back office.
DEFAULT_NOTIFY = ("kro@coverfounder.com", "oa@coverfounder.com", "justus@coverfounder.com")


async def notify_emails(db: AsyncSession) -> list[str]:
    row = await db.get(SystemSetting, NOTIFY_KEY)
    if row is None or "emails" not in (row.value or {}):
        return list(DEFAULT_NOTIFY)
    return [e for e in row.value["emails"] if isinstance(e, str)]


async def _mail(to: str, subject: str, text: str, html: str) -> None:
    try:
        await registry.get_email().send(to, subject, text, html)
    except Exception:  # noqa: BLE001  a failed email must never lose or block the request
        log.exception("support email failed: %s", subject)


async def email_received(t: SupportTicket) -> None:
    html, text = templates.render(
        "We’ve got your request",
        f"Thanks for contacting Cover Founder. Your request {code(t)} is with our team and we’ll reply here and by email as soon as we can.\n\nSubject: {t.subject}",
        button=("View your request", thread_link_customer(t)),
        footer="You are receiving this because you contacted Cover Founder support.",
    )
    await _mail(t.requester_email, f"[{code(t)}] We’ve got your request", text, html)


async def email_team(db: AsyncSession, t: SupportTicket, headline: str, preview: str) -> None:
    to = list(dict.fromkeys([*([t.assignee] if t.assignee else await staff_emails(db)), *await notify_emails(db)]))
    link = f"{_base()}/admin/support?open={t.id}"
    html, text = templates.render(
        headline, f"{t.requester_name or t.requester_email} ({t.requester_email})\n\n{t.subject}\n\n{preview[:600]}",
        button=("Open in support", link), footer="You are receiving this because you can answer support requests.",
    )  # fmt: skip
    for e in to:
        await _mail(e, f"[{code(t)}] {headline}: {t.subject}"[:200], text, html)


async def email_reply(t: SupportTicket, body: str) -> None:
    html, text = templates.render(
        f"Reply to your request {code(t)}", body[:4000],
        button=("View and reply", thread_link_customer(t)),
        footer="You are receiving this because you contacted Cover Founder support. Reply from the link above.",
    )  # fmt: skip
    await _mail(t.requester_email, f"Re: [{code(t)}] {t.subject}"[:200], text, html)


def card(t: SupportTicket) -> dict:
    return {
        "id": t.id, "number": t.number, "code": code(t), "subject": t.subject, "category": t.category, "status": t.status,
        "priority": t.priority, "assignee": t.assignee, "requester_email": t.requester_email, "requester_name": t.requester_name,
        "source": t.source, "last_message_at": t.last_message_at, "created_at": t.created_at, "customer_unread": t.customer_unread,
        "needs_reply": t.status == "open" and (t.last_staff_at is None or bool(t.last_customer_at and utc(t.last_customer_at) > utc(t.last_staff_at))),
    }  # fmt: skip
