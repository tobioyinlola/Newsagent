"""The newsletter. Everyone who signs up is added, and visitors can subscribe on the website with a name and an email.
The list lives here and in a Resend segment ("Newsletter"); each issue goes out as one Resend Broadcast to that segment, so Resend
sends it, adds the unsubscribe link and keeps the sending reputation."""

import logging
import secrets
from datetime import UTC, datetime
from html import escape
from typing import Any

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.integrations import registry
from app.models import MarketingPref, MarketingSuppression, NewsletterIssue, NewsletterSubscriber, SystemSetting, User
from app.models.base import utcnow
from app.services import email_templates as templates

log = logging.getLogger("newsletter")
RESEND_UNSUBSCRIBE = "{{{RESEND_UNSUBSCRIBE_URL}}}"
UNSUB_PLACEHOLDER = "{{unsubscribe}}"
SYNC_BATCH = 100
# Who a subscriber says they are, as the sign-up form offers it. The key is what is stored; the label is what people see.
WHO = {
    "founder": "Startup Founders",
    "smb": "Small and Medium-Sized Business Owners",
    "growing": "Growing Businesses",
    "established": "Established Companies",
    "executive": "Executives and Business Leaders",
    "accelerator": "Accelerators and Business Organisations",
}


def clean_email(raw: str) -> str:
    email = (raw or "").strip().lower()
    if len(email) > 320 or "@" not in email or email.startswith("@") or email.endswith("@") or " " in email:
        raise HTTPException(422, "Please enter a valid email address.")
    local, _, domain = email.rpartition("@")
    if not local or "." not in domain:
        raise HTTPException(422, "Please enter a valid email address.")
    return email


def clean_name(raw: str) -> str:
    return " ".join((raw or "").split())[:200]


def _link(path: str, token: str) -> str:
    return f"{get_settings().app_base_url.rstrip('/')}/v1/newsletter/{path}/{token}"


async def _blocked(db: AsyncSession, email: str) -> bool:
    return await db.get(MarketingSuppression, email) is not None  # bounced for good or marked us as spam


async def add_account(db: AsyncSession, user: User, name: str = "") -> None:
    """A new account joins the newsletter at once (their email was already confirmed by the sign-up code). Someone who had already
    unsubscribed is left alone, and so is anyone who opted out of marketing email."""
    email = user.email.strip().lower()
    pref = await db.get(MarketingPref, user.id)
    if (pref is not None and pref.opted_out_at is not None) or await _blocked(db, email):
        return
    row = (await db.execute(select(NewsletterSubscriber).where(NewsletterSubscriber.email == email))).scalar_one_or_none()
    now = utcnow()
    if row is None:
        db.add(
            NewsletterSubscriber(
                email=email, name=clean_name(name), user_id=user.id, source="signup", status="subscribed",
                token=secrets.token_urlsafe(32), confirmed_at=now,
            )
        )  # fmt: skip
    elif row.status == "pending":
        row.status, row.confirmed_at, row.user_id = "subscribed", now, user.id


async def add_existing_customers(db: AsyncSession, by: str) -> dict:
    """A button for the team: put every customer who is not already listed, and has not opted out of marketing email, on the list."""
    rows = (
        await db.execute(
            select(User.id, User.email)
            .outerjoin(MarketingPref, MarketingPref.user_id == User.id)
            .where(User.role == "owner", MarketingPref.opted_out_at.is_(None))  # customers; the team (role "staff") is not added
        )
    ).all()
    have = set((await db.execute(select(NewsletterSubscriber.email))).scalars())
    blocked = set((await db.execute(select(MarketingSuppression.email))).scalars())
    added = 0
    for uid, email in rows:
        e = (email or "").strip().lower()
        if not e or "@" not in e or e in have or e in blocked:
            continue
        db.add(
            NewsletterSubscriber(
                email=e, user_id=uid, source="customers", status="subscribed", token=secrets.token_urlsafe(32), confirmed_at=utcnow()
            )
        )
        have.add(e)
        added += 1
    return {"added": added, "by": by}


async def subscribe_public(db: AsyncSession, name: str, raw_email: str, who: str = "") -> tuple[NewsletterSubscriber | None, bool]:
    """A visitor asks to join. Returns (row, should_send_confirmation). They are only added once they click the link we email,
    so nobody can sign up someone else's address."""
    email = clean_email(raw_email)
    who = who if who in WHO else ""
    if await _blocked(db, email):
        return None, False
    row = (await db.execute(select(NewsletterSubscriber).where(NewsletterSubscriber.email == email))).scalar_one_or_none()
    now = utcnow()
    if row is None:
        row = NewsletterSubscriber(email=email, name=clean_name(name), source="website", status="pending", who=who, token=secrets.token_urlsafe(32))
        db.add(row)
        await db.flush()
        return row, True
    if who and not row.who:
        row.who = who
    if row.status == "subscribed":
        return row, False  # already on the list: say nothing different, so addresses can't be probed
    if clean_name(name) and not row.name:
        row.name = clean_name(name)
    sent = row.confirm_sent_at
    if sent is not None and sent.tzinfo is None:
        sent = sent.replace(tzinfo=UTC)  # some databases hand times back without a zone
    if sent is not None and (now - sent).total_seconds() < 300:
        return row, False  # one confirmation email every five minutes is plenty
    row.status = "pending"
    return row, True


async def send_confirmation(db: AsyncSession, row: NewsletterSubscriber) -> None:
    link = _link("confirm", row.token)
    who = row.name.split(" ")[0] if row.name else ""
    html, text = templates.render(
        "Confirm your subscription",
        f"Hi{' ' + who if who else ''},\n\nPlease confirm that you want the Cover Founder newsletter: news from the AI newsroom, stories from founders and tips for getting your announcement noticed.\n\nIf you didn't ask for this, ignore this email and you won't be added.",
        button=("Yes, subscribe me", link),
        footer="You are receiving this because this address was entered on coverfounder.com.",
    )
    await registry.get_email().send(row.email, "Confirm your Cover Founder newsletter subscription", text, html)
    row.confirm_sent_at = utcnow()


async def by_token(db: AsyncSession, token: str) -> NewsletterSubscriber | None:
    return (await db.execute(select(NewsletterSubscriber).where(NewsletterSubscriber.token == token))).scalar_one_or_none()


async def confirm(db: AsyncSession, token: str) -> NewsletterSubscriber | None:
    row = await by_token(db, token)
    if row is None:
        return None
    if row.status != "subscribed":
        row.status, row.confirmed_at, row.unsubscribed_at, row.resend_synced_at = "subscribed", utcnow(), None, None
    return row


async def unsubscribe(db: AsyncSession, token: str) -> NewsletterSubscriber | None:
    row = await by_token(db, token)
    if row is None:
        return None
    if row.status != "unsubscribed":
        row.status, row.unsubscribed_at = "unsubscribed", utcnow()
    return row


async def unsubscribe_emails(db: AsyncSession, emails: list[str]) -> int:
    """Resend tells us someone used the unsubscribe link in an issue."""
    n = 0
    for raw in emails:
        e = (raw or "").strip().lower()
        row = (await db.execute(select(NewsletterSubscriber).where(NewsletterSubscriber.email == e))).scalar_one_or_none()
        if row is not None and row.status != "unsubscribed":
            row.status, row.unsubscribed_at = "unsubscribed", utcnow()
            n += 1
    return n


# ---------- the Resend segment ----------
async def segment_id(db: AsyncSession) -> str:
    """The Resend segment that holds the newsletter list. Made on first use and remembered."""
    s = get_settings()
    if s.newsletter_segment_id:
        return s.newsletter_segment_id
    row = await db.get(SystemSetting, "newsletter")
    sid = str((row.value or {}).get("segment_id") or "") if row else ""
    if sid:
        return sid
    sid = await registry.get_broadcast().ensure_segment("Newsletter")
    if row is None:
        row = SystemSetting(key="newsletter", value={})
        db.add(row)
    row.value, row.updated_by, row.updated_at = {"segment_id": sid}, "system", utcnow()
    await db.commit()
    return sid


async def sync(db: AsyncSession, limit: int = SYNC_BATCH) -> dict:
    """Make the Resend segment match the list: add people who have joined, take out people who have left. A batch at a time;
    anything that fails is tried again on the next call."""
    prov = registry.get_broadcast()
    seg = await segment_id(db)
    adds = (
        await db.execute(
            select(NewsletterSubscriber)
            .where(NewsletterSubscriber.status == "subscribed", NewsletterSubscriber.resend_synced_at.is_(None))
            .limit(limit)
        )
    ).scalars().all()
    added = removed = failed = 0
    for r in adds:
        try:
            await prov.add_contact(r.email, r.name.split(" ")[0] if r.name else "", seg)
            r.resend_synced_at = utcnow()
            added += 1
        except Exception:  # noqa: BLE001
            log.exception("newsletter: could not add %s to Resend", r.id)
            failed += 1
    gone = (
        await db.execute(
            select(NewsletterSubscriber)
            .where(NewsletterSubscriber.status == "unsubscribed", NewsletterSubscriber.resend_synced_at.is_not(None))
            .limit(limit)
        )
    ).scalars().all()
    for r in gone:
        try:
            await prov.remove_contact(r.email, seg)
            r.resend_synced_at = None
            removed += 1
        except Exception:  # noqa: BLE001
            log.exception("newsletter: could not remove %s from Resend", r.id)
            failed += 1
    await db.commit()
    return {"added": added, "removed": removed, "failed": failed}


async def sync_all(db: AsyncSession) -> None:
    for _ in range(200):  # at most 20,000 people per call
        r = await sync(db)
        if not (r["added"] or r["removed"]):
            if r["failed"]:
                raise HTTPException(502, "Some people couldn't be added to Resend. Try again in a minute.")
            return


async def counts(db: AsyncSession) -> dict:
    rows = (await db.execute(select(NewsletterSubscriber.status, func.count()).group_by(NewsletterSubscriber.status))).all()
    out: dict[str, Any] = {"subscribed": 0, "pending": 0, "unsubscribed": 0}
    out.update({k: v for k, v in rows})
    srcs = (
        await db.execute(
            select(NewsletterSubscriber.source, func.count())
            .where(NewsletterSubscriber.status == "subscribed")
            .group_by(NewsletterSubscriber.source)
        )
    ).all()
    out["sources"] = {k: v for k, v in srcs}
    mix = dict(
        (await db.execute(select(NewsletterSubscriber.who, func.count()).where(NewsletterSubscriber.status == "subscribed").group_by(NewsletterSubscriber.who))).all()
    )
    out["who"] = [{"key": k, "label": v, "count": int(mix.get(k, 0))} for k, v in WHO.items()] + [{"key": "none", "label": "Didn’t say", "count": int(mix.get("", 0))}]
    out["contact_limit"] = get_settings().resend_contact_limit
    return out


# ---------- issues ----------
def render_issue(issue: NewsletterIssue, *, unsubscribe_link: str) -> tuple[str, str]:
    button = None
    if issue.button_label and issue.button_url:
        url = issue.button_url
        if url.startswith("/"):
            url = get_settings().app_base_url.rstrip("/") + url
        button = (issue.button_label, url)
    return templates.render(
        issue.subject,
        issue.body,
        button=button,
        preheader=issue.preheader,
        footer="You are receiving this because you subscribed to the Cover Founder newsletter or have a Cover Founder account.",
        footer_link=("Unsubscribe", unsubscribe_link),
    )


async def send_test(db: AsyncSession, issue: NewsletterIssue, to_email: str) -> None:
    html, text = render_issue(issue, unsubscribe_link=get_settings().app_base_url.rstrip("/") + "/v1/newsletter/unsubscribe/test")
    await registry.get_email().send(to_email, f"[Test] {issue.subject}", text, html)


async def send_issue(db: AsyncSession, issue: NewsletterIssue, by: str) -> NewsletterIssue:
    if issue.status in ("sending", "sent"):
        raise HTTPException(409, "This issue has already been sent.")
    if not issue.subject.strip() or not issue.body.strip():
        raise HTTPException(422, "Write a subject and a message first.")
    from app.services import marketing

    engine = marketing.engine_mode()
    if engine == "off":
        raise HTTPException(409, "Marketing email is switched off on the server, so nothing can be sent yet.")
    if (await marketing.get_config(db)).paused:
        raise HTTPException(409, "All marketing email is paused. Resume sending in Marketing first.")
    n = (await counts(db))["subscribed"]
    if n == 0:
        raise HTTPException(409, "Nobody is subscribed yet.")
    limit = get_settings().resend_contact_limit
    if n > limit:
        raise HTTPException(409, f"The list has {n:,} people but the Resend plan holds {limit:,}. Upgrade the plan before sending.")
    # claim it before anything leaves, so a second click or a retry can never send it twice
    issue.status, issue.sent_by, issue.error = "sending", by, ""
    await db.commit()
    if engine == "dry_run":  # test mode: everything is recorded, nothing leaves
        issue.status, issue.audience, issue.sent_at, issue.broadcast_id = "sent", n, utcnow(), "dry_run"
        await db.commit()
        return issue
    try:
        await sync_all(db)
        seg = await segment_id(db)
        html, text = render_issue(issue, unsubscribe_link=UNSUB_PLACEHOLDER)
        html, text = html.replace(UNSUB_PLACEHOLDER, RESEND_UNSUBSCRIBE), text.replace(UNSUB_PLACEHOLDER, RESEND_UNSUBSCRIBE)
        issue.broadcast_id = await registry.get_broadcast().send(seg, issue.subject[:120], issue.subject, html, text)
    except Exception as e:  # noqa: BLE001
        log.exception("newsletter issue %s could not be sent", issue.id)
        issue.status, issue.error = "failed", (e.detail if isinstance(e, HTTPException) else "Resend did not accept it.")[:300]
        await db.commit()
        raise HTTPException(502, "The issue was not sent: " + issue.error + " Check Broadcasts in Resend before trying again.") from e
    issue.status, issue.audience, issue.sent_at = "sent", n, utcnow()
    await db.commit()
    return issue


def confirm_page(title: str, message: str) -> str:
    return (
        f'<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
        f'<meta name="robots" content="noindex"><title>{escape(title)}</title></head>'
        f'<body style="font-family:system-ui,sans-serif;background:#f3f3ee;margin:0;padding:48px 16px"><main style="max-width:460px;margin:0 auto;background:#fff;'
        f'border:1px solid #ddd;border-radius:12px;padding:28px"><h1 style="margin:0 0 12px;font-size:22px">{escape(title)}</h1><p style="line-height:1.5">{escape(message)}</p>'
        f'<p><a href="{escape(get_settings().app_base_url)}">Back to Cover Founder</a></p></main></body></html>'
    )


_ = datetime  # kept for type checkers
