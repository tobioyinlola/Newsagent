"""Case studies: written and published from the back office, shown on the public site."""

import re
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import HTMLResponse, RedirectResponse
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import Principal, require
from app.config import get_settings
from app.db import get_session
from app.integrations import registry
from app.integrations.storage.base import ObjectTooLarge
from app.models import CaseStudy, CaseStudyImage
from app.models.base import new_id, utcnow
from app.services import paging, uploads
from app.services.audit import audit
from app.services.ratelimit import limit
from app.services.stories import slugify

router = APIRouter(tags=["case-studies"])
MANAGE = "casestudies.manage"
PREFIX = "/case-studies/"


class Result(BaseModel):
    value: str = Field(max_length=20)  # "3x", "40%", "$1.2M"
    label: str = Field(max_length=90)  # "more press coverage"


class GalleryItem(BaseModel):
    id: str = Field(pattern=r"^[a-f0-9]{32}$")
    caption: str = Field(default="", max_length=200)


class CaseIn(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    org_name: str = Field(default="", max_length=200)
    org_website: str = Field(default="", max_length=300)
    industry: str = Field(default="", max_length=80)
    country: str = Field(default="", max_length=80)
    title: str = Field(default="", max_length=200)
    summary: str = Field(default="", max_length=400)
    challenge: str = Field(default="", max_length=6000)
    solution: str = Field(default="", max_length=6000)
    outcome: str = Field(default="", max_length=6000)
    results: list[Result] = Field(default_factory=list, max_length=4)
    quote_text: str = Field(default="", max_length=1200)
    quote_name: str = Field(default="", max_length=120)
    quote_role: str = Field(default="", max_length=160)
    services: list[str] = Field(default_factory=list, max_length=6)
    video_url: str = Field(default="", max_length=500)
    featured: bool = False
    cover_image_id: str | None = Field(default=None, pattern=r"^[a-f0-9]{32}$")
    logo_image_id: str | None = Field(default=None, pattern=r"^[a-f0-9]{32}$")
    gallery: list[GalleryItem] = Field(default_factory=list, max_length=8)


class UploadIn(BaseModel):
    filename: str = Field(min_length=1, max_length=200)
    content_type: Literal["image/png", "image/jpeg"]
    size_bytes: int = Field(gt=0, le=5 * 1024 * 1024)


class ConfirmIn(BaseModel):
    image_id: str = Field(pattern=r"^[a-f0-9]{32}$")


def _https(url: str) -> bool:
    return not url or bool(re.match(r"^https://[^\s]+$", url))


def _image_url(row: CaseStudy, image_id: str | None) -> str | None:
    return f"/v1/public/case-studies/{row.slug}/images/{image_id}" if image_id else None


def _card(row: CaseStudy) -> dict:
    return {
        "slug": row.slug, "title": row.title, "org_name": row.org_name, "industry": row.industry, "country": row.country,
        "summary": row.summary, "featured": row.featured, "results": (row.results or [])[:3],
        "cover_url": _image_url(row, row.cover_image_id), "logo_url": _image_url(row, row.logo_image_id),
        "published_at": row.published_at,
    }  # fmt: skip


def _page(row: CaseStudy) -> dict:
    return {
        **_card(row),
        "org_website": row.org_website, "challenge": row.challenge, "solution": row.solution, "outcome": row.outcome,
        "quote": {"text": row.quote_text, "name": row.quote_name, "role": row.quote_role} if row.quote_text else None,
        "services": row.services or [], "video_url": row.video_url or None,
        "gallery": [{"url": _image_url(row, g["id"]), "caption": g.get("caption", "")} for g in (row.gallery or [])],
    }  # fmt: skip


async def _row(db: AsyncSession, id: str) -> CaseStudy:
    row = await db.get(CaseStudy, id)
    if row is None:
        raise HTTPException(404, "Case study not found.")
    return row


async def _clean_ids(db: AsyncSession, id: str, ids: list[str]) -> set[str]:
    if not ids:
        return set()
    rows = (
        await db.execute(select(CaseStudyImage.id).where(CaseStudyImage.case_study_id == id, CaseStudyImage.status == "clean", CaseStudyImage.id.in_(ids)))
    ).scalars()
    return set(rows)


async def _unique_slug(db: AsyncSession, base: str, keep: str) -> str:
    slug, n = base, 1
    while True:
        other = (await db.execute(select(CaseStudy.id).where(CaseStudy.slug == slug))).scalar_one_or_none()
        if other is None or other == keep:
            return slug
        n += 1
        slug = f"{base}-{n}"


# ---------- back office ----------
async def _admin(db: AsyncSession, row: CaseStudy) -> dict:
    storage = registry.get_storage()
    images = (await db.execute(select(CaseStudyImage).where(CaseStudyImage.case_study_id == row.id, CaseStudyImage.status == "clean"))).scalars().all()
    return {
        "id": row.id, "slug": row.slug, "status": row.status, "featured": row.featured, "org_name": row.org_name,
        "org_website": row.org_website, "industry": row.industry, "country": row.country, "title": row.title,
        "summary": row.summary, "challenge": row.challenge, "solution": row.solution, "outcome": row.outcome,
        "results": row.results or [], "quote_text": row.quote_text, "quote_name": row.quote_name, "quote_role": row.quote_role,
        "services": row.services or [], "video_url": row.video_url, "cover_image_id": row.cover_image_id,
        "logo_image_id": row.logo_image_id, "gallery": row.gallery or [], "published_at": row.published_at,
        "updated_by": row.updated_by, "created_at": row.created_at,
        "images": [{"id": i.id, "url": storage.presign_get(i.key, 900), "filename": i.filename} for i in images],
    }  # fmt: skip


@router.get("/v1/admin/case-studies")
async def admin_list(
    q: str = "",
    pg: paging.Page = Depends(paging.page(20, 100)),
    p: Principal = Depends(require(MANAGE)),
    db: AsyncSession = Depends(get_session),
) -> dict:
    base = select(CaseStudy)
    if q.strip():
        like = f"%{q.strip().lower()}%"
        base = base.where(or_(CaseStudy.title.ilike(like), CaseStudy.org_name.ilike(like)))
    total = await paging.count(db, base)
    rows = (await db.execute(paging.window(base.order_by(CaseStudy.created_at.desc(), CaseStudy.id), pg))).scalars().all()
    return {
        "items": [{"id": r.id, "title": r.title, "org_name": r.org_name, "status": r.status, "featured": r.featured, "slug": r.slug, "updated_by": r.updated_by, "published_at": r.published_at, "created_at": r.created_at} for r in rows],
        **paging.meta(pg, total),
    }  # fmt: skip


@router.post("/v1/admin/case-studies")
async def admin_create(p: Principal = Depends(require(MANAGE)), db: AsyncSession = Depends(get_session)) -> dict:
    cid = new_id()
    row = CaseStudy(id=cid, slug=f"draft-{cid[:10]}", created_by=p.user.email, updated_by=p.user.email, results=[], services=[], gallery=[])
    db.add(row)
    await db.commit()
    return await _admin(db, row)


@router.get("/v1/admin/case-studies/{id}")
async def admin_get(id: str, p: Principal = Depends(require(MANAGE)), db: AsyncSession = Depends(get_session)) -> dict:
    return await _admin(db, await _row(db, id))


@router.put("/v1/admin/case-studies/{id}")
async def admin_save(id: str, body: CaseIn, p: Principal = Depends(require(MANAGE)), db: AsyncSession = Depends(get_session)) -> dict:
    row = await _row(db, id)
    if not _https(body.video_url) or not _https(body.org_website):
        raise HTTPException(422, "Web addresses must start with https://")
    wanted = [i for i in [body.cover_image_id, body.logo_image_id, *[g.id for g in body.gallery]] if i]
    if set(wanted) != await _clean_ids(db, id, wanted):
        raise HTTPException(422, "One or more pictures have not been uploaded and checked for this case study.")
    for k, v in body.model_dump().items():
        setattr(row, k, [dict(x) for x in v] if k in ("results", "gallery") else v)
    row.services = [s.strip() for s in body.services if s.strip()]
    row.updated_by = p.user.email
    await db.commit()
    return await _admin(db, row)


@router.post("/v1/admin/case-studies/{id}/images", dependencies=[Depends(limit("case-study-upload", 60, 600))])
async def admin_upload(id: str, body: UploadIn, p: Principal = Depends(require(MANAGE)), db: AsyncSession = Depends(get_session)) -> dict:
    await _row(db, id)
    image_id = new_id()
    key = f"case-studies/{id}/{image_id}/upload.{'png' if body.content_type == 'image/png' else 'jpg'}"
    db.add(CaseStudyImage(id=image_id, case_study_id=id, key=key, filename=body.filename, content_type=body.content_type, size_bytes=body.size_bytes))
    await db.commit()
    return {"image_id": image_id, "upload_url": registry.get_storage().presign_put(key, 600)}


@router.post("/v1/admin/case-studies/{id}/images/confirm")
async def admin_confirm(id: str, body: ConfirmIn, p: Principal = Depends(require(MANAGE)), db: AsyncSession = Depends(get_session)) -> dict:
    await _row(db, id)
    image = (await db.execute(select(CaseStudyImage).where(CaseStudyImage.id == body.image_id, CaseStudyImage.case_study_id == id))).scalar_one_or_none()
    if image is None or image.status == "rejected":
        raise HTTPException(404, "Image not found")
    if image.status == "clean":
        return {"id": image.id}
    storage = registry.get_storage()
    try:
        content = await storage.get(image.key, 5 * 1024 * 1024)
        if len(content) != image.size_bytes:
            raise uploads.InvalidUpload("File size does not match the declared upload")
        uploads.validate_content(image.content_type, content)
    except (ObjectTooLarge, uploads.InvalidUpload) as error:
        image.status = "rejected"
        await storage.delete(image.key)
        await db.commit()
        raise HTTPException(422, str(error)) from None
    except Exception:
        raise HTTPException(422, "Image upload was not received. Please upload it again.") from None
    try:
        scan = await registry.get_scanner().scan(content)
    except Exception:
        raise HTTPException(503, "We couldn't scan this image. Please retry.") from None
    if not scan.clean:
        image.status = "rejected"
        await storage.delete(image.key)
        await db.commit()
        raise HTTPException(422, "This image was blocked by the security scan")
    verified = image.key.replace("/upload.", "/verified.")
    await storage.put(verified, content, image.content_type)
    original = image.key
    image.key, image.status = verified, "clean"
    audit(db, p.user.email, "case_study.image_uploaded", target_type="case_study", target_id=id)
    await db.commit()
    await storage.delete(original)
    return {"id": image.id}


def _missing(row: CaseStudy) -> list[str]:
    need = [
        (row.org_name, "organisation name"), (row.title, "title"), (row.summary, "summary"), (row.challenge, "the challenge"),
        (row.solution, "the solution"), (row.results, "at least one result"), (row.cover_image_id, "a cover picture"),
    ]  # fmt: skip
    return [label for value, label in need if not value]


@router.post("/v1/admin/case-studies/{id}/publish")
async def admin_publish(id: str, p: Principal = Depends(require(MANAGE)), db: AsyncSession = Depends(get_session)) -> dict:
    row = await _row(db, id)
    missing = _missing(row)
    if missing:
        raise HTTPException(422, "Before publishing, add: " + ", ".join(missing) + ".")
    if row.slug.startswith("draft-") or row.published_at is None:
        row.slug = await _unique_slug(db, slugify(row.title or row.org_name, 80) or "case-study", row.id)
    row.status, row.updated_by = "published", p.user.email
    row.published_at = row.published_at or utcnow()
    audit(db, p.user.email, "case_study.publish", target_type="case_study", target_id=id)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(409, "Another case study already uses this address. Change the title and try again.") from None
    return await _admin(db, row)


@router.post("/v1/admin/case-studies/{id}/unpublish")
async def admin_unpublish(id: str, p: Principal = Depends(require(MANAGE)), db: AsyncSession = Depends(get_session)) -> dict:
    row = await _row(db, id)
    row.status, row.updated_by = "draft", p.user.email
    audit(db, p.user.email, "case_study.unpublish", target_type="case_study", target_id=id)
    await db.commit()
    return await _admin(db, row)


@router.delete("/v1/admin/case-studies/{id}")
async def admin_delete(id: str, p: Principal = Depends(require(MANAGE)), db: AsyncSession = Depends(get_session)) -> dict:
    row = await _row(db, id)
    storage = registry.get_storage()
    for image in (await db.execute(select(CaseStudyImage).where(CaseStudyImage.case_study_id == id))).scalars():
        try:
            await storage.delete(image.key)
        except Exception:  # noqa: BLE001  a missing file must not stop the delete
            pass
    audit(db, p.user.email, "case_study.delete", target_type="case_study", target_id=id)
    await db.delete(row)
    await db.commit()
    return {"ok": True}


# ---------- public ----------
async def _live(db: AsyncSession, slug: str) -> CaseStudy:
    row = (await db.execute(select(CaseStudy).where(CaseStudy.slug == slug, CaseStudy.status == "published"))).scalar_one_or_none()
    if row is None:
        raise HTTPException(404, "This case study is not available.")
    return row


@router.get("/v1/public/case-studies", dependencies=[Depends(limit("public-case-studies", 120, 600))])
async def public_list(db: AsyncSession = Depends(get_session)) -> list[dict]:
    rows = (
        await db.execute(select(CaseStudy).where(CaseStudy.status == "published").order_by(CaseStudy.featured.desc(), CaseStudy.sort, CaseStudy.published_at.desc()))
    ).scalars().all()
    return [_card(r) for r in rows]


@router.get("/v1/public/case-studies/{slug}", dependencies=[Depends(limit("public-case-studies", 120, 600))])
async def public_one(slug: str, db: AsyncSession = Depends(get_session)) -> dict:
    row = await _live(db, slug)
    others = (
        await db.execute(select(CaseStudy).where(CaseStudy.status == "published", CaseStudy.id != row.id).order_by(CaseStudy.published_at.desc()).limit(3))
    ).scalars().all()
    return {**_page(row), "more": [_card(r) for r in others]}


@router.get("/v1/public/case-studies/{slug}/images/{image_id}", dependencies=[Depends(limit("public-case-studies", 300, 600))])
async def public_image(slug: str, image_id: str, db: AsyncSession = Depends(get_session)) -> RedirectResponse:
    """A steady address for a picture (the stored file's own link expires), so pages, search engines and link previews can keep it."""
    row = await _live(db, slug)
    allowed = {row.cover_image_id, row.logo_image_id, *[g["id"] for g in (row.gallery or [])]}
    image = await db.get(CaseStudyImage, image_id) if image_id in allowed else None
    if image is None or image.case_study_id != row.id or image.status != "clean":
        raise HTTPException(404, "No picture")
    url = registry.get_storage().presign_get(image.key, 3600)
    return RedirectResponse(url, status_code=302, headers={"Cache-Control": "public, max-age=1800"})


@router.get("/v1/public/case-studies/{slug}/preview", include_in_schema=False, response_class=HTMLResponse)
async def public_preview(slug: str, db: AsyncSession = Depends(get_session)) -> HTMLResponse:
    """What WhatsApp, LinkedIn, X and the others read to draw a link preview (the site serves this to those crawlers only)."""
    from app.routes.stories import _preview_html

    row = await _live(db, slug)
    base = get_settings().app_base_url.rstrip("/")
    return _preview_html(
        title=f"{row.title} | Cover Founder", desc=row.summary, url=f"{base}{PREFIX}{row.slug}",
        image=f"{base}{_image_url(row, row.cover_image_id)}" if row.cover_image_id else None, alt=row.title,
        published=row.published_at.isoformat() if row.published_at else None,
    )  # fmt: skip
