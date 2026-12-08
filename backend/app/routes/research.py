"""Back office: research that finds outlets and the contacts they publish, held for review before anything becomes a contact."""

from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import Principal, require
from app.config import get_settings
from app.db import get_session
from app.models import ResearchFinding, ResearchRun, ResearchWatch
from app.models.base import utcnow
from app.services import paging
from app.services import research as svc
from app.services.audit import audit
from app.services.ratelimit import limit

router = APIRouter(prefix="/v1/admin/prospect-outreach/research", tags=["research"])
VIEW, MANAGE = "marketing.view", "marketing.manage"


def rcard(r: ResearchRun, pending: int = 0, found: int = 0) -> dict:
    return {
        "id": r.id, "name": r.name, "mode": r.mode, "seeds": r.seeds, "country": r.country, "max_sites": r.max_sites, "list_name": r.list_name,
        "status": r.status, "error": r.error, "sites_total": r.sites_total, "sites_done": r.sites_done, "sites_blocked": r.sites_blocked,
        "articles_read": r.articles_read, "companies_found": r.companies_found, "days": (r.options or {}).get("days", 30), "auto": bool((r.options or {}).get("auto")), "watch": (r.options or {}).get("watch", ""),
        "created_by": r.created_by, "created_at": r.created_at, "finished_at": r.finished_at, "pending": pending, "found": found,
    }  # fmt: skip


def fcard(f: ResearchFinding) -> dict:
    return {
        "id": f.id, "domain": f.domain, "outlet": f.outlet, "website": f.website, "country": f.country, "city": f.city, "email": f.email,
        "email_kind": f.email_kind, "contact_name": f.contact_name, "contact_title": f.contact_title, "email_source": f.email_source,
        "name_source": f.name_source, "evidence": f.evidence, "note": f.note, "status": f.status, "article_url": f.article_url,
        "article_title": f.article_title, "one_liner": f.one_liner, "announced": f.announced,
    }  # fmt: skip


async def _counts(db: AsyncSession, rid: str) -> tuple[int, int]:
    rows = dict(
        (
            await db.execute(
                select(ResearchFinding.status, func.count())
                .where(
                    ResearchFinding.run_id == rid,
                    ResearchFinding.email.is_not(None)
                    | (ResearchFinding.contact_name != "")
                    | (ResearchFinding.note == "No published contact found"),
                )
                .group_by(ResearchFinding.status)
            )
        ).all()
    )
    return int(rows.get("pending", 0)), int(sum(rows.values()))


@router.get("/readiness")
async def readiness(p: Principal = Depends(require(VIEW))) -> dict:
    return {
        "search_available": bool(get_settings().research_search_api_key),
        "user_agent": svc.UA,
        "max_sites": 100,
        "pages_per_site": svc.PAGES_PER_SITE,
        "articles_per_platform": svc.ARTICLES_PER_PLATFORM,
    }


class RunIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    mode: Literal["sites", "directory", "search", "coverage"]
    seeds: list[str] = Field(min_length=1, max_length=500)  # websites, one directory page, or the search words
    country: str = Field(default="", max_length=100)
    max_sites: int = Field(default=25, ge=1, le=100)
    list_name: str = Field(default="", max_length=200)
    days: int = Field(default=30, ge=1, le=365)  # coverage: how far back to read a platform's articles
    auto: bool = False  # add findings with a published email to the list without review


def _check(body: "RunIn") -> None:
    if body.mode == "directory" and not svc.normalise_site(body.seeds[0]):
        raise HTTPException(
            422, "Give the address of a page that lists outlets, for example https://example.com/top-news-blogs."
        )
    if body.mode == "search" and not get_settings().research_search_api_key:
        raise HTTPException(
            409,
            "Search is not set up. Add a Brave Search API key (RESEARCH_SEARCH_API_KEY) on the server, or start from websites or a directory page.",
        )
    if body.mode == "coverage" and not any(svc.normalise_page(x) for x in body.seeds):
        raise HTTPException(
            422,
            "Give the address of a tech platform, or of its startups or news section, for example https://techcabal.com.",
        )
    if body.mode == "sites" and not svc.sites_from(body.seeds, 1):
        raise HTTPException(422, "None of those look like an outlet's website.")


@router.post("/runs", dependencies=[Depends(limit("research-run", 10, 60))])
async def create_run(
    body: RunIn, p: Principal = Depends(require(MANAGE)), db: AsyncSession = Depends(get_session)
) -> dict:
    _check(body)
    try:
        run = await svc.create_run(
            db,
            p.user.email,
            name=body.name,
            mode=body.mode,
            seeds=body.seeds if body.mode != "directory" else [body.seeds[0].strip()],
            country=body.country,
            max_sites=body.max_sites,
            list_name=body.list_name,
            days=body.days,
            auto=body.auto,
        )
    except ValueError as e:
        raise HTTPException(409, str(e)) from e
    audit(
        db, p.user.email, "research.started", target_type="research_run", target_id=run.id, detail={"mode": body.mode}
    )
    await db.commit()
    return rcard(run)


@router.get("/runs")
async def runs(p: Principal = Depends(require(VIEW)), db: AsyncSession = Depends(get_session)) -> dict:
    rows = (await db.execute(select(ResearchRun).order_by(ResearchRun.created_at.desc()).limit(50))).scalars().all()
    out = []
    for r in rows:
        pending, found = await _counts(db, r.id)
        out.append(rcard(r, pending, found))
    return {"items": out}


async def _run(db: AsyncSession, rid: str) -> ResearchRun:
    r = await db.get(ResearchRun, rid)
    if r is None:
        raise HTTPException(404, "Research not found.")
    return r


@router.get("/runs/{rid}")
async def run_detail(
    rid: str,
    status: str = "pending",
    q: str = "",
    pg: paging.Page = Depends(paging.page(25, 100)),
    p: Principal = Depends(require(VIEW)),
    db: AsyncSession = Depends(get_session),
) -> dict:
    r = await _run(db, rid)
    base = select(ResearchFinding).where(ResearchFinding.run_id == rid)
    if status:
        base = base.where(ResearchFinding.status == status)
    if q.strip():
        like = f"%{q.strip().lower()}%"
        base = base.where(
            or_(
                ResearchFinding.outlet.ilike(like),
                ResearchFinding.domain.ilike(like),
                ResearchFinding.email.ilike(like),
                ResearchFinding.contact_name.ilike(like),
            )
        )
    total = await paging.count(db, base)
    rows = (
        (
            await db.execute(
                paging.window(base.order_by(ResearchFinding.domain, ResearchFinding.email, ResearchFinding.id), pg)
            )
        )
        .scalars()
        .all()
    )
    pending, found = await _counts(db, rid)
    return {"run": rcard(r, pending, found), "items": [fcard(f) for f in rows], **paging.meta(pg, total)}


@router.post("/runs/{rid}/cancel")
async def cancel(rid: str, p: Principal = Depends(require(MANAGE)), db: AsyncSession = Depends(get_session)) -> dict:
    r = await _run(db, rid)
    if r.status in ("queued", "running"):
        r.status, r.finished_at = "cancelled", utcnow()
        audit(db, p.user.email, "research.cancelled", target_type="research_run", target_id=rid)
        await db.commit()
    pending, found = await _counts(db, rid)
    return rcard(r, pending, found)


class PickIn(BaseModel):
    ids: list[str] | None = Field(default=None, max_length=2000)  # None = every finding still waiting for review


@router.post("/runs/{rid}/approve")
async def approve(
    rid: str, body: PickIn, p: Principal = Depends(require(MANAGE)), db: AsyncSession = Depends(get_session)
) -> dict:
    """Approved findings become contacts in the run's list (never emailed by this). Returns how many were added."""
    r = await _run(db, rid)
    out = await svc.approve(db, r, body.ids, p.user.email)
    audit(db, p.user.email, "research.approved", target_type="research_run", target_id=rid, detail=out)
    await db.commit()
    return {**out, "list_name": r.list_name}


@router.post("/runs/{rid}/reject")
async def reject(
    rid: str, body: PickIn, p: Principal = Depends(require(MANAGE)), db: AsyncSession = Depends(get_session)
) -> dict:
    await _run(db, rid)
    q = select(ResearchFinding).where(ResearchFinding.run_id == rid, ResearchFinding.status == "pending")
    if body.ids is not None:
        q = q.where(ResearchFinding.id.in_(body.ids))
    rows = list((await db.execute(q)).scalars())
    for f in rows:
        f.status = "rejected"
    audit(db, p.user.email, "research.rejected", target_type="research_run", target_id=rid, detail={"count": len(rows)})
    await db.commit()
    return {"rejected": len(rows)}


# ---------- research that repeats on its own ----------
class WatchIn(RunIn):
    every_hours: int = Field(default=24, ge=6, le=24 * 30)


def wcard(w: ResearchWatch) -> dict:
    return {
        "id": w.id, "name": w.name, "mode": w.mode, "seeds": w.seeds, "country": w.country, "max_sites": w.max_sites, "list_name": w.list_name or w.name,
        "days": w.days, "every_hours": w.every_hours, "auto_approve": w.auto_approve, "enabled": w.enabled, "last_run_at": w.last_run_at, "created_by": w.created_by,
    }  # fmt: skip


@router.get("/watches")
async def watches(p: Principal = Depends(require(VIEW)), db: AsyncSession = Depends(get_session)) -> dict:
    rows = (
        (await db.execute(select(ResearchWatch).order_by(ResearchWatch.created_at.desc()).limit(100))).scalars().all()
    )
    return {"items": [wcard(w) for w in rows]}


@router.post("/watches", dependencies=[Depends(limit("research-watch", 10, 60))])
async def create_watch(
    body: WatchIn, p: Principal = Depends(require(MANAGE)), db: AsyncSession = Depends(get_session)
) -> dict:
    """Keep researching these sources on a schedule. The first run starts now."""
    _check(body)
    seeds = body.seeds if body.mode != "directory" else [body.seeds[0].strip()]
    w = ResearchWatch(
        name=body.name.strip(),
        mode=body.mode,
        seeds=seeds,
        country=body.country.strip(),
        max_sites=body.max_sites,
        list_name=body.list_name.strip(),
        days=body.days,
        every_hours=body.every_hours,
        auto_approve=body.auto,
        created_by=p.user.email,
    )
    db.add(w)
    await db.flush()
    try:
        await svc.start_watch(db, w)
    except ValueError:
        pass  # too many runs going right now: the schedule starts it as soon as there is room
    audit(
        db,
        p.user.email,
        "research.watch_created",
        target_type="research_watch",
        target_id=w.id,
        detail={"every_hours": w.every_hours, "auto": w.auto_approve},
    )
    await db.commit()
    return wcard(w)


class WatchPatch(BaseModel):
    enabled: bool


@router.patch("/watches/{wid}")
async def patch_watch(
    wid: str, body: WatchPatch, p: Principal = Depends(require(MANAGE)), db: AsyncSession = Depends(get_session)
) -> dict:
    w = await db.get(ResearchWatch, wid)
    if w is None:
        raise HTTPException(404, "Not found.")
    w.enabled = body.enabled
    audit(
        db,
        p.user.email,
        "research.watch_paused" if not body.enabled else "research.watch_resumed",
        target_type="research_watch",
        target_id=wid,
    )
    await db.commit()
    return wcard(w)


@router.delete("/watches/{wid}")
async def delete_watch(
    wid: str, p: Principal = Depends(require(MANAGE)), db: AsyncSession = Depends(get_session)
) -> dict:
    w = await db.get(ResearchWatch, wid)
    if w is not None:
        await db.delete(w)
        audit(db, p.user.email, "research.watch_deleted", target_type="research_watch", target_id=wid)
        await db.commit()
    return {"deleted": True}
