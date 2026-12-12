"""The newsletter: the public subscribe form and links, and the back office list and issues."""

import logging

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import HTMLResponse
from pydantic import BaseModel, Field
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import Principal, require
from app.db import get_session
from app.models import NewsletterIssue, NewsletterSubscriber
from app.services import newsletter as nl
from app.services import paging
from app.services.audit import audit
from app.services.ratelimit import limit

log = logging.getLogger("newsletter")
router = APIRouter(tags=["newsletter"])


# ---------- public ----------
class SubscribeIn(BaseModel):
    name: str = Field(default="", max_length=200)
    email: str = Field(max_length=320)
    who: str = Field(default="", max_length=12)  # one of the keys in nl.WHO; anything else is ignored
    website: str = Field(default="", max_length=200)  # a field people never see; a bot fills it in


@router.post("/v1/newsletter/subscribe", dependencies=[Depends(limit("newsletter-subscribe", 8, 600))])
async def subscribe(body: SubscribeIn, db: AsyncSession = Depends(get_session)) -> dict:
    """Always answers the same, so the form can't be used to find out who is on the list."""
    reply = {"ok": True, "message": "Almost done. Check your email and click the link to confirm your subscription."}
    if body.website.strip():
        return reply  # a bot: pretend it worked, do nothing
    row, send = await nl.subscribe_public(db, body.name, body.email, body.who)
    if row is not None and send:
        try:
            await nl.send_confirmation(db, row)
        except Exception:  # noqa: BLE001  the person can try again in a few minutes
            log.exception("newsletter confirmation email failed")
    await db.commit()
    return reply


@router.get("/v1/newsletter/confirm/{token}", include_in_schema=False, response_class=HTMLResponse)
async def confirm(token: str, db: AsyncSession = Depends(get_session)) -> HTMLResponse:
    row = await nl.confirm(db, token)
    if row is None:
        return HTMLResponse(nl.confirm_page("This link isn't valid", "It may be out of date. You can subscribe again from the Cover Founder website."), 404)
    await db.commit()
    try:
        await nl.sync(db, 5)  # put them in Resend now; anything missed is added before the next issue
    except Exception:  # noqa: BLE001
        log.exception("newsletter: could not reach Resend on confirm")
    return HTMLResponse(nl.confirm_page("You're subscribed", "Thank you. You'll get the Cover Founder newsletter. You can unsubscribe at any time from any issue."))


@router.get("/v1/newsletter/unsubscribe/{token}", include_in_schema=False, response_class=HTMLResponse)
@router.post("/v1/newsletter/unsubscribe/{token}", include_in_schema=False, response_class=HTMLResponse)
async def unsubscribe(token: str, db: AsyncSession = Depends(get_session)) -> HTMLResponse:
    row = await nl.unsubscribe(db, token)
    if row is None:
        return HTMLResponse(nl.confirm_page("This link isn't valid", "It may be out of date."), 404)
    await db.commit()
    try:
        await nl.sync(db, 5)
    except Exception:  # noqa: BLE001
        log.exception("newsletter: could not reach Resend on unsubscribe")
    return HTMLResponse(nl.confirm_page("You're unsubscribed", "You won't get the Cover Founder newsletter any more."))


# ---------- back office ----------
def _sub(r: NewsletterSubscriber) -> dict:
    return {
        "id": r.id, "email": r.email, "name": r.name, "source": r.source, "status": r.status, "who": r.who, "who_label": nl.WHO.get(r.who, ""),
        "joined_at": r.confirmed_at or r.created_at, "synced": r.resend_synced_at is not None,
    }  # fmt: skip


def _issue(i: NewsletterIssue) -> dict:
    return {
        "id": i.id, "subject": i.subject, "preheader": i.preheader, "body": i.body, "button_label": i.button_label,
        "button_url": i.button_url, "status": i.status, "audience": i.audience, "error": i.error,
        "sent_at": i.sent_at, "created_at": i.created_at, "created_by": i.created_by, "sent_by": i.sent_by,
    }  # fmt: skip


@router.get("/v1/admin/newsletter/summary")
async def summary(p: Principal = Depends(require("marketing.view")), db: AsyncSession = Depends(get_session)) -> dict:
    return await nl.counts(db)


@router.get("/v1/admin/newsletter/subscribers")
async def subscribers(
    q: str = "",
    status: str = "",
    who: str = "",
    pg: paging.Page = Depends(paging.page(25, 200)),
    p: Principal = Depends(require("marketing.view")),
    db: AsyncSession = Depends(get_session),
) -> dict:
    base = select(NewsletterSubscriber)
    if status in {"subscribed", "pending", "unsubscribed"}:
        base = base.where(NewsletterSubscriber.status == status)
    if who in nl.WHO:
        base = base.where(NewsletterSubscriber.who == who)
    elif who == "none":
        base = base.where(NewsletterSubscriber.who == "")
    if q.strip():
        like = f"%{q.strip().lower()}%"
        base = base.where(or_(NewsletterSubscriber.email.like(like), NewsletterSubscriber.name.ilike(like)))
    total = await paging.count(db, base)
    rows = (await db.execute(paging.window(base.order_by(NewsletterSubscriber.created_at.desc(), NewsletterSubscriber.id), pg))).scalars()
    return {"items": [_sub(r) for r in rows], **paging.meta(pg, total)}


@router.post("/v1/admin/newsletter/add-customers")
async def add_customers(p: Principal = Depends(require("marketing.manage")), db: AsyncSession = Depends(get_session)) -> dict:
    out = await nl.add_existing_customers(db, p.user.email)
    audit(db, p.user.email, "newsletter.add_customers", target_type="newsletter", target_id="list", detail={"added": out["added"]})
    await db.commit()
    return out


class IssueIn(BaseModel):
    subject: str = Field(max_length=200)
    preheader: str = Field(default="", max_length=200)
    body: str = Field(default="", max_length=20000)
    button_label: str = Field(default="", max_length=60)
    button_url: str = Field(default="", max_length=500)


@router.get("/v1/admin/newsletter/issues")
async def issues(
    pg: paging.Page = Depends(paging.page(25, 100)),
    p: Principal = Depends(require("marketing.view")),
    db: AsyncSession = Depends(get_session),
) -> dict:
    base = select(NewsletterIssue)
    total = await paging.count(db, base)
    rows = (await db.execute(paging.window(base.order_by(NewsletterIssue.created_at.desc(), NewsletterIssue.id), pg))).scalars()
    return {"items": [_issue(i) for i in rows], **paging.meta(pg, total)}


def _check(body: IssueIn) -> None:
    if body.button_url and not (body.button_url.startswith("https://") or body.button_url.startswith("/")):
        raise HTTPException(422, "The button address must start with https:// or /.")


@router.post("/v1/admin/newsletter/issues")
async def create_issue(body: IssueIn, p: Principal = Depends(require("marketing.manage")), db: AsyncSession = Depends(get_session)) -> dict:
    _check(body)
    row = NewsletterIssue(**body.model_dump(), created_by=p.user.email)
    db.add(row)
    await db.commit()
    return _issue(row)


async def _draft(db: AsyncSession, issue_id: str) -> NewsletterIssue:
    row = await db.get(NewsletterIssue, issue_id)
    if row is None:
        raise HTTPException(404, "No such issue.")
    return row


@router.put("/v1/admin/newsletter/issues/{issue_id}")
async def update_issue(issue_id: str, body: IssueIn, p: Principal = Depends(require("marketing.manage")), db: AsyncSession = Depends(get_session)) -> dict:
    _check(body)
    row = await _draft(db, issue_id)
    if row.status in ("sending", "sent"):
        raise HTTPException(409, "A sent issue can't be changed.")
    for k, v in body.model_dump().items():
        setattr(row, k, v)
    if row.status == "failed":
        row.status = "draft"
    await db.commit()
    return _issue(row)


@router.delete("/v1/admin/newsletter/issues/{issue_id}")
async def delete_issue(issue_id: str, p: Principal = Depends(require("marketing.manage")), db: AsyncSession = Depends(get_session)) -> dict:
    row = await _draft(db, issue_id)
    if row.status in ("sending", "sent"):
        raise HTTPException(409, "A sent issue can't be deleted.")
    await db.delete(row)
    await db.commit()
    return {"ok": True}


@router.post("/v1/admin/newsletter/issues/{issue_id}/test")
async def test_issue(issue_id: str, p: Principal = Depends(require("marketing.manage")), db: AsyncSession = Depends(get_session)) -> dict:
    row = await _draft(db, issue_id)
    try:
        await nl.send_test(db, row, p.user.email)
    except Exception as e:  # noqa: BLE001
        raise HTTPException(502, "The test email could not be sent.") from e
    return {"ok": True, "sent_to": p.user.email}


@router.post("/v1/admin/newsletter/issues/{issue_id}/send", dependencies=[Depends(limit("newsletter-send", 6, 600))])
async def send_issue(issue_id: str, p: Principal = Depends(require("marketing.manage")), db: AsyncSession = Depends(get_session)) -> dict:
    row = await _draft(db, issue_id)
    row = await nl.send_issue(db, row, p.user.email)
    audit(db, p.user.email, "newsletter.send", target_type="newsletter_issue", target_id=row.id, detail={"audience": row.audience})
    await db.commit()
    return _issue(row)


@router.post("/v1/admin/newsletter/segment")
async def newsletter_segment(p: Principal = Depends(require("marketing.manage")), db: AsyncSession = Depends(get_session)) -> dict:
    """The segment "Newsletter subscribers" (made on first use), so a campaign or workflow can be sent to the list like to any other group.
    It reaches subscribers who have an account; visitors who only gave an email on the website get issues, not campaigns."""
    from app.models import MarketingSegment

    rules = {"match": "all", "conditions": [{"field": "on_newsletter", "op": "is", "value": True}]}
    seg = (await db.execute(select(MarketingSegment).where(MarketingSegment.name == "Newsletter subscribers", MarketingSegment.archived_at.is_(None)).limit(1))).scalar_one_or_none()
    if seg is None:
        seg = MarketingSegment(name="Newsletter subscribers", description="Everyone with an account who is subscribed to the newsletter.", rules=rules, created_by=p.user.email)
        db.add(seg)
        await db.commit()
    return {"id": seg.id, "name": seg.name}


class FromCopy(BaseModel):
    copy_id: str


@router.post("/v1/admin/newsletter/issues/from-copy")
async def issue_from_copy(body: FromCopy, p: Principal = Depends(require("marketing.manage")), db: AsyncSession = Depends(get_session)) -> dict:
    """A newsletter issue (a draft) from one of the emails written under Emails, so the same words can go to everyone on the newsletter,
    website visitors included. Personal tags can't be filled for people we have no account for, so each shows its fallback ("there")."""
    from app.models import MarketingCopy, MarketingCopyVersion
    from app.services import marketing_copy as mc

    copy = await db.get(MarketingCopy, body.copy_id)
    v = (await db.execute(select(MarketingCopyVersion).where(MarketingCopyVersion.copy_id == body.copy_id, MarketingCopyVersion.version == copy.current_version))).scalar_one_or_none() if copy else None
    if copy is None or v is None:
        raise HTTPException(404, "No such email.")
    f = mc.fields_for(v, {})
    button = f.get("button")
    row = NewsletterIssue(subject=f["subject"][:200], preheader=f["preheader"][:200], body=f["body"], button_label=(button[0] if button else "")[:60], button_url=(button[1] if button else "")[:500], created_by=p.user.email)
    db.add(row)
    await db.commit()
    return _issue(row)
