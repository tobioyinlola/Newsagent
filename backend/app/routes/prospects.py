"""Prospects: the list of startups and companies we may reach out to. Loaded from a CSV, cleaned, and kept with a source for every detail."""

import csv
import io
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import Principal, require
from app.db import get_session
from app.models import Prospect
from app.services import paging
from app.services import prospects as svc
from app.services.audit import audit

router = APIRouter(tags=["prospects"])
VIEW, MANAGE = "marketing.view", "marketing.manage"
MAX_BYTES = 8 * 1024 * 1024


def card(p: Prospect) -> dict:
    return {
        "id": p.id, "company": p.company, "website": p.website, "domain": p.domain, "one_liner": p.one_liner, "sector": p.sector, "region": p.region,
        "country": p.country, "city": p.city, "source": p.source, "batch": p.batch, "source_page": p.source_page, "contact_name": p.contact_name,
        "contact_title": p.contact_title, "email": p.email, "email_kind": p.email_kind, "email_source": p.email_source, "mail_server_ok": p.mail_server_ok,
        "status": p.status, "excluded_reason": p.excluded_reason, "flags": p.flags or [], "sources": p.sources or {}, "notes": p.notes,
        "updated_by": p.updated_by,
    }  # fmt: skip


def _filtered(status: str, region: str, source: str, kind: str, q: str, has_email: bool | None):
    base = select(Prospect)
    if status:
        base = base.where(Prospect.status == status)
    if region:
        base = base.where(Prospect.region == region)
    if source:
        base = base.where(Prospect.source == source)
    if kind:
        base = base.where(Prospect.email_kind == kind)
    if has_email is not None:
        base = base.where(Prospect.email.is_not(None) if has_email else Prospect.email.is_(None))
    if q.strip():
        like = f"%{q.strip().lower()}%"
        base = base.where(or_(Prospect.company.ilike(like), Prospect.domain.ilike(like), Prospect.email.ilike(like), Prospect.contact_name.ilike(like)))
    return base


@router.post("/v1/admin/prospects/import")
async def import_prospects(request: Request, p: Principal = Depends(require(MANAGE)), db: AsyncSession = Depends(get_session)) -> dict:
    """Body: the CSV itself (text/csv). Columns used: startup, website, domain, accelerator, batch, region, country, status, email, contact_name,
    contact_title, contact_kind, email_source_page, mail_server_ok, directory_page, one_liner, sector."""
    raw = await request.body()
    if not raw:
        raise HTTPException(422, "The file is empty.")
    if len(raw) > MAX_BYTES:
        raise HTTPException(413, "The file is too big. Split it into parts under 8 MB.")
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise HTTPException(422, "The file must be saved as UTF-8 text (CSV).") from None
    head = text.splitlines()[0].lower() if text.strip() else ""
    if "domain" not in head and "website" not in head:
        raise HTTPException(422, "The first row must be column names, including website or domain.")
    result = await svc.import_csv(db, text, p.user.email)
    audit(db, p.user.email, "prospects.import", target_type="prospects", target_id="import", detail={k: v for k, v in result.items() if k != "by_status"})
    await db.commit()
    return result


@router.get("/v1/admin/prospects/summary")
async def summary(p: Principal = Depends(require(VIEW)), db: AsyncSession = Depends(get_session)) -> dict:
    async def group(col):
        return {k or "": n for k, n in (await db.execute(select(col, func.count()).group_by(col))).all()}

    return {
        "total": (await db.execute(select(func.count()).select_from(Prospect))).scalar_one(),
        "by_status": await group(Prospect.status), "by_region": await group(Prospect.region), "by_source": await group(Prospect.source),
        "by_email_kind": await group(Prospect.email_kind),
    }  # fmt: skip


@router.get("/v1/admin/prospects")
async def list_prospects(
    status: str = "", region: str = "", source: str = "", kind: str = "", q: str = "", has_email: bool | None = None,
    pg: paging.Page = Depends(paging.page(25, 100)), p: Principal = Depends(require(VIEW)), db: AsyncSession = Depends(get_session),
) -> dict:  # fmt: skip
    base = _filtered(status, region, source, kind, q, has_email)
    total = await paging.count(db, base)
    rows = (await db.execute(paging.window(base.order_by(Prospect.company, Prospect.id), pg))).scalars().all()
    return {"items": [card(r) for r in rows], "total": total, "limit": pg.limit, "offset": pg.offset}


@router.get("/v1/admin/prospects/export.csv")
async def export_prospects(
    status: str = "ready", region: str = "", source: str = "", kind: str = "", q: str = "", has_email: bool | None = None,
    p: Principal = Depends(require(VIEW)), db: AsyncSession = Depends(get_session),
) -> Response:  # fmt: skip
    rows = (await db.execute(_filtered(status, region, source, kind, q, has_email).order_by(Prospect.company).limit(50_000))).scalars().all()
    out = io.StringIO()
    w = csv.writer(out)
    cols = ["company", "website", "domain", "region", "country", "city", "source", "batch", "source_page", "contact_name", "contact_title", "email",
            "email_kind", "email_source", "mail_server_ok", "status", "excluded_reason", "notes"]  # fmt: skip
    w.writerow(cols)
    for r in rows:
        w.writerow([getattr(r, c) if getattr(r, c) is not None else "" for c in cols])
    return Response(out.getvalue(), media_type="text/csv", headers={"Content-Disposition": 'attachment; filename="prospects.csv"'})


class PatchIn(BaseModel):
    contact_name: str | None = Field(default=None, max_length=200)
    contact_title: str | None = Field(default=None, max_length=200)
    city: str | None = Field(default=None, max_length=100)
    country: str | None = Field(default=None, max_length=100)
    email: str | None = Field(default=None, max_length=320)  # "" removes it
    email_source: str | None = Field(default=None, max_length=600)  # the page where it is published
    notes: str | None = Field(default=None, max_length=5000)
    status: Literal["ready", "needs_contact", "excluded", "contacted", "replied", "signed_up", "do_not_contact"] | None = None


@router.patch("/v1/admin/prospects/{pid}")
async def patch_prospect(pid: str, body: PatchIn, p: Principal = Depends(require(MANAGE)), db: AsyncSession = Depends(get_session)) -> dict:
    row = await db.get(Prospect, pid)
    if row is None:
        raise HTTPException(404, "Prospect not found")
    data = body.model_dump(exclude_unset=True)
    if "email" in data:
        email = (data.pop("email") or "").strip().lower()
        if email and not svc.EMAIL.match(email):
            raise HTTPException(422, "That is not an email address.")
        if email and (await db.execute(select(Prospect.id).where(Prospect.email == email, Prospect.id != pid))).first():
            raise HTTPException(409, "Another prospect already has that address.")
        if email and not (data.get("email_source") or row.email_source):
            raise HTTPException(422, "Say which page the address is published on (email_source), so every address has a reference.")
        row.email, row.email_kind = email or None, svc.classify(email) if email else ""
        if email:
            row.sources = {**(row.sources or {}), "email": data.get("email_source") or row.email_source}
        elif row.status == "ready":
            row.status = "needs_contact"
    for k, v in data.items():
        setattr(row, k, v)
    if "status" not in data and row.status == "needs_contact" and row.email and row.email_kind != "unusable":
        row.status = "ready"  # a usable address was just added
    row.updated_by = p.user.email
    audit(db, p.user.email, "prospects.update", target_type="prospect", target_id=pid, detail={k: v for k, v in body.model_dump(exclude_unset=True).items() if k != "notes"})
    await db.commit()
    return card(row)
