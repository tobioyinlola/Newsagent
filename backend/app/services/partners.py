"""Partner referral codes: find a code, credit a new business to it, and measure what each code has brought in."""

import re

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Checkout, DistributionRequest, PartnerCode, PartnerSignup, Project, User
from app.services.audit import audit

CODE_RE = re.compile(r"[a-z0-9][a-z0-9_-]{2,23}")


def normalise(code: str | None) -> str:
    return (code or "").strip().lower()


async def resolve(db: AsyncSession, code: str | None) -> PartnerCode | None:
    c = normalise(code)
    if not CODE_RE.fullmatch(c):
        return None
    return (
        await db.execute(select(PartnerCode).where(PartnerCode.code == c, PartnerCode.status == "active"))
    ).scalar_one_or_none()


async def attribute(db: AsyncSession, code: str | None, user: User) -> bool:
    """A new, verified business signed up with this code. Joins the caller's transaction. Never blocks the signup."""
    partner = await resolve(db, code)
    if partner is None or partner.email and partner.email.lower() == user.email.lower():
        return False  # unknown or paused code, or a partner signing themselves up
    if (await db.execute(select(PartnerSignup.id).where(PartnerSignup.workspace_id == user.workspace_id))).first():
        return False
    db.add(PartnerSignup(partner_code_id=partner.id, workspace_id=user.workspace_id))
    audit(
        db, "referral-service", "partner_code.signup", target_type="partner_code", target_id=partner.id,
        detail={"workspace_id": user.workspace_id},
    )  # fmt: skip
    await db.flush()
    return True


async def stats(db: AsyncSession, ids: list[str]) -> dict[str, dict]:
    """Per code: businesses signed up, how many of them have bought credits, and what they have bought (paid checkouts only)."""
    out = {
        i: {"signups": 0, "buyers": 0, "credits_bought": "0", "revenue_usd": "0", "videos": 0, "distributions": 0}
        for i in ids
    }
    if not ids:
        return out
    for pid, n in (
        await db.execute(
            select(PartnerSignup.partner_code_id, func.count(PartnerSignup.id))
            .where(PartnerSignup.partner_code_id.in_(ids))
            .group_by(PartnerSignup.partner_code_id)
        )
    ).all():
        out[pid]["signups"] = n
    rows = (
        await db.execute(
            select(
                PartnerSignup.partner_code_id,
                func.count(func.distinct(Checkout.workspace_id)),
                func.coalesce(func.sum(Checkout.credits), 0),
                func.coalesce(func.sum(Checkout.amount_usd), 0),
            )
            .join(Checkout, Checkout.workspace_id == PartnerSignup.workspace_id)
            .where(PartnerSignup.partner_code_id.in_(ids), Checkout.status == "paid")
            .group_by(PartnerSignup.partner_code_id)
        )
    ).all()
    for pid, buyers, credits, usd in rows:
        out[pid].update(buyers=buyers, credits_bought=str(credits), revenue_usd=str(usd))
    # videos finished and distribution requests submitted by the businesses that signed up with each code
    for key, model, done in (
        ("videos", Project, Project.completed_at),
        ("distributions", DistributionRequest, DistributionRequest.submitted_at),
    ):
        for pid, n in (
            await db.execute(
                select(PartnerSignup.partner_code_id, func.count(model.id))
                .join(model, model.workspace_id == PartnerSignup.workspace_id)
                .where(PartnerSignup.partner_code_id.in_(ids), done.is_not(None))
                .group_by(PartnerSignup.partner_code_id)
            )
        ).all():
            out[pid][key] = n
    return out
