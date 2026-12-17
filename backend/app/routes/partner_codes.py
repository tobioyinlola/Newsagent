"""Partner referral codes: the team makes a code for a named person and sees what that person has brought in."""

import re
import secrets
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import Principal, require
from app.config import get_settings
from app.db import get_session
from app.models import Checkout, DistributionRequest, PartnerCode, PartnerSignup, Project, ReferralLink, User, Workspace
from app.models.base import new_id
from app.services import paging, partners
from app.services.audit import audit
from app.services.stories import slugify

router = APIRouter(tags=["partner-codes"])
MANAGE = "referrals.manage"


class CodeIn(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    person_name: str = Field(min_length=2, max_length=200)
    email: str = Field(default="", max_length=320)
    note: str = Field(default="", max_length=2000)
    code: str = Field(default="", max_length=24)  # empty: made from the person's name


class CodeEdit(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    person_name: str = Field(min_length=2, max_length=200)
    email: str = Field(default="", max_length=320)
    note: str = Field(default="", max_length=2000)
    status: Literal["active", "paused"] = "active"


def _link(code: str) -> str:
    return f"{get_settings().app_base_url.rstrip('/')}/signup?ref={code}"


def _row(r: PartnerCode, st: dict) -> dict:
    return {
        "id": r.id, "code": r.code, "link": _link(r.code), "person_name": r.person_name, "email": r.email, "note": r.note,
        "status": r.status, "created_by": r.created_by, "created_at": r.created_at, **st,
    }  # fmt: skip


def _check_email(email: str) -> None:
    if email and not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
        raise HTTPException(422, "Enter a valid email address, or leave it empty.")


async def _free(db: AsyncSession, code: str) -> bool:
    if (await db.execute(select(PartnerCode.id).where(PartnerCode.code == code))).first():
        return False
    # a customer's own link code is case-sensitive; never let a partner code be mistaken for one
    return not (await db.execute(select(ReferralLink.code).where(ReferralLink.code.ilike(code)))).first()


async def _make_code(db: AsyncSession, wanted: str, name: str) -> str:
    if wanted:
        code = partners.normalise(wanted)
        if not partners.CODE_RE.fullmatch(code):
            raise HTTPException(
                422, "A code uses 3 to 24 letters, numbers, hyphens or underscores, and starts with a letter or number."
            )
        if not await _free(db, code):
            raise HTTPException(409, "That code is already taken. Choose another.")
        return code
    base = slugify(name, 16).replace("-", "")[:16] or "partner"
    for _ in range(20):
        code = f"{base}{secrets.randbelow(900) + 100}"
        if partners.CODE_RE.fullmatch(code) and await _free(db, code):
            return code
    raise HTTPException(409, "Could not make a free code. Type one in.")


async def _get(db: AsyncSession, id: str) -> PartnerCode:
    row = await db.get(PartnerCode, id)
    if row is None:
        raise HTTPException(404, "Code not found.")
    return row


@router.get("/v1/admin/referral-codes")
async def admin_list(
    q: str = "",
    pg: paging.Page = Depends(paging.page(20, 100)),
    p: Principal = Depends(require(MANAGE)),
    db: AsyncSession = Depends(get_session),
) -> dict:
    base = select(PartnerCode)
    if q.strip():
        like = f"%{q.strip().lower()}%"
        base = base.where(
            or_(PartnerCode.person_name.ilike(like), PartnerCode.code.ilike(like), PartnerCode.email.ilike(like))
        )
    total = await paging.count(db, base)
    rows = (
        (await db.execute(paging.window(base.order_by(PartnerCode.created_at.desc(), PartnerCode.id), pg)))
        .scalars()
        .all()
    )
    st = await partners.stats(db, [r.id for r in rows])
    everyone = await partners.stats(db, list((await db.execute(select(PartnerCode.id))).scalars()))
    totals = {
        "signups": sum(v["signups"] for v in everyone.values()),
        "buyers": sum(v["buyers"] for v in everyone.values()),
        "credits_bought": str(sum(float(v["credits_bought"]) for v in everyone.values())),
        "videos": sum(v["videos"] for v in everyone.values()),
        "distributions": sum(v["distributions"] for v in everyone.values()),
    }
    return {"items": [_row(r, st[r.id]) for r in rows], "totals": totals, **paging.meta(pg, total)}


@router.post("/v1/admin/referral-codes")
async def admin_create(
    body: CodeIn, p: Principal = Depends(require(MANAGE)), db: AsyncSession = Depends(get_session)
) -> dict:
    _check_email(body.email)
    row = PartnerCode(
        id=new_id(), code=await _make_code(db, body.code, body.person_name), person_name=body.person_name,
        email=body.email.lower(), note=body.note, created_by=p.user.email,
    )  # fmt: skip
    db.add(row)
    audit(
        db, p.user.email, "partner_code.create", target_type="partner_code", target_id=row.id, detail={"code": row.code}
    )
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(409, "That code is already taken. Choose another.") from None
    return _row(row, (await partners.stats(db, [row.id]))[row.id])


@router.get("/v1/admin/referral-codes/{id}")
async def admin_get(id: str, p: Principal = Depends(require(MANAGE)), db: AsyncSession = Depends(get_session)) -> dict:
    row = await _get(db, id)
    signed = (
        await db.execute(
            select(PartnerSignup.created_at, Workspace.id, Workspace.name)
            .join(Workspace, Workspace.id == PartnerSignup.workspace_id)
            .where(PartnerSignup.partner_code_id == id)
            .order_by(PartnerSignup.created_at.desc())
            .limit(200)
        )
    ).all()
    bought: dict[str, str] = {}
    if signed:
        for wid, credits in (
            await db.execute(
                select(Checkout.workspace_id, func.sum(Checkout.credits))
                .where(Checkout.workspace_id.in_([s[1] for s in signed]), Checkout.status == "paid")
                .group_by(Checkout.workspace_id)
            )
        ).all():
            bought[wid] = str(credits)
    ids = [s[1] for s in signed]
    videos: dict[str, int] = {}
    dists: dict[str, int] = {}
    if ids:
        videos = dict(
            (
                await db.execute(
                    select(Project.workspace_id, func.count(Project.id))
                    .where(Project.workspace_id.in_(ids), Project.completed_at.is_not(None))
                    .group_by(Project.workspace_id)
                )
            ).all()
        )
        dists = dict(
            (
                await db.execute(
                    select(DistributionRequest.workspace_id, func.count(DistributionRequest.id))
                    .where(DistributionRequest.workspace_id.in_(ids), DistributionRequest.submitted_at.is_not(None))
                    .group_by(DistributionRequest.workspace_id)
                )
            ).all()
        )
    owners: dict[str, str] = {}
    if ids:  # the business's owner is the contact: the role "owner" on the workspace
        for wid, email in (
            await db.execute(
                select(User.workspace_id, User.email)
                .where(User.workspace_id.in_(ids))
                .order_by(User.role.desc(), User.id)
            )
        ).all():
            owners.setdefault(wid, email)
    return {
        **_row(row, (await partners.stats(db, [id]))[id]),
        "businesses": [
            {
                "name": n,
                "email": owners.get(wid, ""),
                "signed_up": at,
                "credits_bought": bought.get(wid, "0"),
                "videos": videos.get(wid, 0),
                "distributions": dists.get(wid, 0),
            }
            for at, wid, n in signed
        ],
    }


@router.put("/v1/admin/referral-codes/{id}")
async def admin_save(
    id: str, body: CodeEdit, p: Principal = Depends(require(MANAGE)), db: AsyncSession = Depends(get_session)
) -> dict:
    row = await _get(db, id)
    _check_email(body.email)
    row.person_name, row.email, row.note, row.status = body.person_name, body.email.lower(), body.note, body.status
    audit(
        db,
        p.user.email,
        "partner_code.update",
        target_type="partner_code",
        target_id=id,
        detail={"status": body.status},
    )
    await db.commit()
    return _row(row, (await partners.stats(db, [id]))[id])


@router.delete("/v1/admin/referral-codes/{id}")
async def admin_delete(
    id: str, p: Principal = Depends(require(MANAGE)), db: AsyncSession = Depends(get_session)
) -> dict:
    row = await _get(db, id)
    if (await db.execute(select(PartnerSignup.id).where(PartnerSignup.partner_code_id == id).limit(1))).first():
        raise HTTPException(409, "This code has signups, so it can't be deleted. Pause it instead.")
    audit(db, p.user.email, "partner_code.delete", target_type="partner_code", target_id=id, detail={"code": row.code})
    await db.delete(row)
    await db.commit()
    return {"ok": True}
