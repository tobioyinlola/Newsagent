"""Blog and knowledge-base articles: written in the back office (case studies side), shown on the public Resources page."""

from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import Principal, require
from app.db import get_session
from app.models import BlogPost
from app.models.base import new_id, utcnow
from app.services import paging
from app.services.audit import audit
from app.services.ratelimit import limit
from app.services.stories import slugify

router = APIRouter(tags=["blog-posts"])
MANAGE = "casestudies.manage"


class PostIn(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    title: str = Field(default="", max_length=200)
    excerpt: str = Field(default="", max_length=400)
    category: Literal["Blog", "Knowledge Base"] = "Blog"
    cover: Literal["green", "dark", "white"] = "green"
    body: str = Field(default="", max_length=30000)


def _mins(body: str) -> int:
    return max(1, round(len(body.split()) / 200))


def _card(r: BlogPost) -> dict:
    return {
        "slug": r.slug,
        "title": r.title,
        "excerpt": r.excerpt,
        "category": r.category,
        "cover": r.cover,
        "published_at": r.published_at,
        "mins": _mins(r.body),
    }


def _admin(r: BlogPost) -> dict:
    return {
        **_card(r),
        "id": r.id,
        "status": r.status,
        "body": r.body,
        "updated_by": r.updated_by,
        "created_at": r.created_at,
    }


async def _row(db: AsyncSession, id: str) -> BlogPost:
    row = await db.get(BlogPost, id)
    if row is None:
        raise HTTPException(404, "Article not found.")
    return row


@router.get("/v1/admin/blog-posts")
async def admin_list(
    q: str = "",
    pg: paging.Page = Depends(paging.page(20, 100)),
    p: Principal = Depends(require(MANAGE)),
    db: AsyncSession = Depends(get_session),
) -> dict:
    base = select(BlogPost)
    if q.strip():
        like = f"%{q.strip().lower()}%"
        base = base.where(or_(BlogPost.title.ilike(like), BlogPost.excerpt.ilike(like)))
    total = await paging.count(db, base)
    rows = (await db.execute(paging.window(base.order_by(BlogPost.created_at.desc(), BlogPost.id), pg))).scalars().all()
    return {
        "items": [
            {
                "id": r.id,
                "title": r.title,
                "category": r.category,
                "status": r.status,
                "slug": r.slug,
                "updated_by": r.updated_by,
            }
            for r in rows
        ],
        **paging.meta(pg, total),
    }


@router.post("/v1/admin/blog-posts")
async def admin_create(p: Principal = Depends(require(MANAGE)), db: AsyncSession = Depends(get_session)) -> dict:
    pid = new_id()
    row = BlogPost(id=pid, slug=f"draft-{pid[:10]}", created_by=p.user.email, updated_by=p.user.email)
    db.add(row)
    await db.commit()
    return _admin(row)


@router.get("/v1/admin/blog-posts/{id}")
async def admin_get(id: str, p: Principal = Depends(require(MANAGE)), db: AsyncSession = Depends(get_session)) -> dict:
    return _admin(await _row(db, id))


@router.put("/v1/admin/blog-posts/{id}")
async def admin_save(
    id: str, body: PostIn, p: Principal = Depends(require(MANAGE)), db: AsyncSession = Depends(get_session)
) -> dict:
    row = await _row(db, id)
    for k, v in body.model_dump().items():
        setattr(row, k, v)
    row.updated_by = p.user.email
    await db.commit()
    return _admin(row)


@router.post("/v1/admin/blog-posts/{id}/publish")
async def admin_publish(
    id: str, p: Principal = Depends(require(MANAGE)), db: AsyncSession = Depends(get_session)
) -> dict:
    row = await _row(db, id)
    missing = [
        n
        for n, v in (("a title", row.title), ("a short summary", row.excerpt), ("the article text", row.body))
        if not v.strip()
    ]
    if missing:
        raise HTTPException(422, "Before publishing, add " + ", ".join(missing) + ".")
    if row.slug.startswith("draft-") or row.published_at is None:
        base = slugify(row.title, 80) or "article"
        slug, n = base, 1
        while True:
            other = (await db.execute(select(BlogPost.id).where(BlogPost.slug == slug))).scalar_one_or_none()
            if other in (None, row.id):
                break
            n += 1
            slug = f"{base}-{n}"
        row.slug = slug
    row.status, row.updated_by = "published", p.user.email
    row.published_at = row.published_at or utcnow()
    audit(db, p.user.email, "blog_post.publish", target_type="blog_post", target_id=id)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(409, "Another article already uses this address. Change the title and try again.") from None
    return _admin(row)


@router.post("/v1/admin/blog-posts/{id}/unpublish")
async def admin_unpublish(
    id: str, p: Principal = Depends(require(MANAGE)), db: AsyncSession = Depends(get_session)
) -> dict:
    row = await _row(db, id)
    row.status, row.updated_by = "draft", p.user.email
    audit(db, p.user.email, "blog_post.unpublish", target_type="blog_post", target_id=id)
    await db.commit()
    return _admin(row)


@router.delete("/v1/admin/blog-posts/{id}")
async def admin_delete(
    id: str, p: Principal = Depends(require(MANAGE)), db: AsyncSession = Depends(get_session)
) -> dict:
    row = await _row(db, id)
    audit(db, p.user.email, "blog_post.delete", target_type="blog_post", target_id=id)
    await db.delete(row)
    await db.commit()
    return {"ok": True}


@router.get("/v1/public/blog-posts", dependencies=[Depends(limit("public-blog-posts", 120, 600))])
async def public_list(db: AsyncSession = Depends(get_session)) -> list[dict]:
    rows = (
        (
            await db.execute(
                select(BlogPost).where(BlogPost.status == "published").order_by(BlogPost.published_at.desc())
            )
        )
        .scalars()
        .all()
    )
    return [_card(r) for r in rows]


@router.get("/v1/public/blog-posts/{slug}", dependencies=[Depends(limit("public-blog-posts", 120, 600))])
async def public_one(slug: str, db: AsyncSession = Depends(get_session)) -> dict:
    row = (
        await db.execute(select(BlogPost).where(BlogPost.slug == slug, BlogPost.status == "published"))
    ).scalar_one_or_none()
    if row is None:
        raise HTTPException(404, "This article is not available.")
    return {**_card(row), "body": row.body}
