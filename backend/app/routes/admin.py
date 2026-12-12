import secrets
from datetime import UTC, datetime, timedelta
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import Principal, require
from app.config import get_settings
from app.db import get_session
from app.models import Invite, Project, User, VendorBudget, Workspace
from app.schemas.api import (
    InviteCreate,
    InviteOut,
    ManualCreditsIn,
    VendorBudgetOut,
    VendorBudgetSet,
    WorkspaceAdminOut,
    WorkspacePatch,
)
from app.services import email_templates as templates
from app.services import ledger, paging, privacy, rbac, stories, wording
from app.services import state_machine as sm
from app.services.audit import audit
from app.services.notifications import send_email
from app.services.spend_guard import ensure_vendor_budget

router = APIRouter(prefix="/v1/admin", tags=["admin"])


@router.post("/invites", response_model=InviteOut)
async def create_invite(
    body: InviteCreate,
    request: Request,
    op: Principal = Depends(require("customers.manage")),
    session: AsyncSession = Depends(get_session),
) -> InviteOut:
    invite_hours = max(48, get_settings().invite_ttl_hours)
    if body.email.lower() in await rbac.team_emails(session):
        raise HTTPException(409, "Team emails cannot be invited as customers. Use a separate email address.")
    ws = Workspace(name=body.workspace_name, credit_balance=Decimal("0"), spend_cap=body.spend_cap)
    session.add(ws)
    await session.flush()
    if body.credits:
        await ledger.apply(
            session, ws, body.credits, "grant", description=f"Starting credits (invited by {op.user.email})"
        )
    inv = Invite(
        email=body.email.lower(),
        code=secrets.token_urlsafe(24),
        workspace_id=ws.id,
        expires_at=datetime.now(UTC) + timedelta(hours=invite_hours),
    )
    session.add(inv)
    audit(
        session,
        op.user.email,
        "invite.create",
        target_type="workspace",
        target_id=ws.id,
        detail={"email": inv.email, "credits": str(body.credits)},
        request=request,
    )
    await session.commit()
    subject, html, text = templates.invite(
        ws.name,
        f"{get_settings().app_base_url}/signup?code={inv.code}",
        14,
        f"{body.credits}" if body.credits else None,
    )
    emailed = await send_email(inv.email, subject, text, html)
    return InviteOut(code=inv.code, workspace_id=ws.id, expires_at=inv.expires_at, emailed=emailed)


@router.patch("/workspaces/{workspace_id}")
async def patch_workspace(
    workspace_id: str,
    body: WorkspacePatch,
    request: Request,
    op: Principal = Depends(require("customers.manage")),
    session: AsyncSession = Depends(get_session),
) -> dict:
    ws = await session.get(Workspace, workspace_id)
    if ws is None:
        raise HTTPException(404, "Workspace not found")
    changes = body.model_dump(exclude_none=True)
    target = changes.pop("credit_balance", None)
    if target is not None:  # a balance edit is an adjustment in the ledger, never a silent overwrite
        delta = Decimal(target) - ws.credit_balance
        if delta:
            await ledger.apply(session, ws, delta, "adjustment", description=f"Operator adjustment by {op.user.email}")
    for k, v in changes.items():
        setattr(ws, k, v)
    audit(
        session,
        op.user.email,
        "workspace.update",
        target_type="workspace",
        target_id=ws.id,
        detail={
            **{k: str(v) for k, v in changes.items()},
            **({"credit_balance": str(target)} if target is not None else {}),
        },
        request=request,
    )
    await session.commit()
    return {"ok": True}


@router.put("/vendor-budgets")
async def set_vendor_budget(
    body: VendorBudgetSet,
    request: Request,
    op: Principal = Depends(require("finance.manage")),
    session: AsyncSession = Depends(get_session),
) -> dict:
    await ensure_vendor_budget(session, body.vendor, body.limit)
    audit(
        session,
        op.user.email,
        "vendor_budget.set",
        target_type="vendor",
        target_id=body.vendor,
        detail={"limit": str(body.limit)},
        request=request,
    )
    await session.commit()
    return {"ok": True}


@router.get("/workspaces", response_model=list[WorkspaceAdminOut])
async def list_workspaces(
    response: Response,
    q: str = Query("", max_length=100, description="Part of the business name."),
    pg: paging.Page = Depends(paging.page(100, 200)),
    _: Principal = Depends(require("customers.view")),
    session: AsyncSession = Depends(get_session),
) -> list[Workspace]:
    query = select(Workspace)
    if q.strip():
        query = query.where(Workspace.name.ilike(f"%{q.strip()}%"))
    paging.send_total(response, await paging.count(session, query))
    rows = await session.execute(paging.window(query.order_by(Workspace.created_at.desc(), Workspace.id), pg))
    return list(rows.scalars().all())


@router.get("/vendor-budgets", response_model=list[VendorBudgetOut])
async def list_vendor_budgets(
    _: Principal = Depends(require("finance.view")), session: AsyncSession = Depends(get_session)
) -> list[VendorBudget]:
    rows = await session.execute(select(VendorBudget).order_by(VendorBudget.period.desc(), VendorBudget.vendor))
    return list(rows.scalars().all())


@router.post("/workspaces/{workspace_id}/credits")
async def add_credits(
    workspace_id: str,
    body: ManualCreditsIn,
    request: Request,
    op: Principal = Depends(require("customers.manage")),
    session: AsyncSession = Depends(get_session),
) -> dict:
    """Record an offline payment (bank transfer, invoice). `ref` makes a double submit harmless."""
    ws = await session.get(Workspace, workspace_id)
    if ws is None:
        raise HTTPException(404, "Workspace not found")
    tx = await ledger.apply(
        session,
        ws,
        body.credits,
        "purchase",
        ref=f"manual:{body.ref}",
        description=f"Manual purchase: {body.note or body.ref} (recorded by {op.user.email})",
    )
    if tx is None:
        return {"ok": True, "duplicate": True}
    audit(
        session,
        op.user.email,
        "credits.manual",
        target_type="workspace",
        target_id=ws.id,
        detail={"credits": str(body.credits), "ref": body.ref},
        request=request,
    )
    await session.commit()
    return {"ok": True, "duplicate": False, "balance": str(ws.credit_balance)}


class GrantIn(BaseModel):
    credits: Decimal = Field(gt=0, le=Decimal("1000000"), decimal_places=2)
    reason: str = Field(min_length=3, max_length=200)
    key: str = Field(min_length=8, max_length=64)  # made once per click, so a double click or a retry can never grant twice
    notify: bool = True  # email the business that credits were added (the reason stays internal)


@router.post("/workspaces/{workspace_id}/grant-credits")
async def grant_credits(
    workspace_id: str,
    body: GrantIn,
    request: Request,
    op: Principal = Depends(require("customers.manage")),
    session: AsyncSession = Depends(get_session),
) -> dict:
    """Give a business any number of free credits. Only the owner (the people in OPERATOR_EMAILS) may, and it is always recorded
    in the wallet history and the audit log with who did it and why."""
    if not op.is_owner:
        raise HTTPException(403, "Only the owner can grant credits.")
    ws = await session.get(Workspace, workspace_id)
    if ws is None:
        raise HTTPException(404, "Workspace not found")
    tx = await ledger.apply(
        session,
        ws,
        body.credits,
        "grant",
        ref=f"grant:{body.key}",
        description=f"Credits granted by {op.user.email}: {body.reason.strip()}",
    )
    if tx is None:
        return {"ok": True, "duplicate": True, "balance": str(ws.credit_balance)}
    audit(
        session,
        op.user.email,
        "credits.grant",
        target_type="workspace",
        target_id=ws.id,
        detail={"credits": str(body.credits), "reason": body.reason.strip()},
        request=request,
    )
    await session.commit()
    emailed = 0
    if body.notify:
        from app.services import notifications

        people = (await session.execute(select(User.email).where(User.workspace_id == ws.id, User.role == "owner"))).scalars().all()
        link = f"{get_settings().app_base_url.rstrip('/')}/dashboard"
        for to in people:
            sent = await notifications.send_email(
                to,
                f"We've added {body.credits:,.2f} credits to your account",
                f"Good news: {body.credits:,.2f} credits have been added to {ws.name}. Your balance is now {ws.credit_balance:,.2f} credits.\n\nUse them for your videos and for press distribution.",
                link=("Open Cover Founder", link),
            )
            emailed += 1 if sent else 0
    return {"ok": True, "duplicate": False, "balance": str(ws.credit_balance), "emailed": emailed}


async def _project(session: AsyncSession, project_id: str) -> Project:
    project = await session.get(Project, project_id)
    if project is None:
        raise HTTPException(404, "Video not found")
    return project


@router.delete("/projects/{project_id}")
async def delete_video(
    project_id: str,
    request: Request,
    op: Principal = Depends(require("content.manage")),
    session: AsyncSession = Depends(get_session),
) -> dict:
    """Delete a customer's video: its files and every record that belongs to it. Customers can't do this themselves."""
    project = await _project(session, project_id)
    if project.state in privacy.IN_FLIGHT:
        raise HTTPException(409, "This video is being made. Delete it once it finishes or fails.")
    detail = {"workspace": project.workspace_id, "state": project.state, "slug": project.story_slug}
    await privacy.purge_project(session, project)
    audit(
        session,
        op.user.email,
        "video.delete",
        target_type="project",
        target_id=project_id,
        detail=detail,
        request=request,
    )
    await session.commit()
    return {"ok": True}


@router.delete("/projects/{project_id}/publication")
async def take_story_down(
    project_id: str,
    request: Request,
    op: Principal = Depends(require("content.manage")),
    session: AsyncSession = Depends(get_session),
) -> dict:
    """Take a story off Latest Stories (its page stops working). The video itself stays."""
    project = await _project(session, project_id)
    stories.unpublish(project)
    audit(session, op.user.email, "story.take_down", target_type="project", target_id=project_id, request=request)
    await session.commit()
    return {"published": False, "slug": project.story_slug}


@router.post("/projects/{project_id}/publication")
async def put_story_back(
    project_id: str,
    request: Request,
    op: Principal = Depends(require("content.manage")),
    session: AsyncSession = Depends(get_session),
) -> dict:
    project = await _project(session, project_id)
    if project.state != "final_ready":
        raise HTTPException(409, "A story can be published once the video is ready.")
    if not await stories.publish(session, project, force=True):
        raise HTTPException(409, "This story can't be published right now.")
    audit(session, op.user.email, "story.publish", target_type="project", target_id=project_id, request=request)
    await session.commit()
    return {"published": True, "slug": project.story_slug}


class PresenterIn(BaseModel):
    anchor_id: str | None = None  # a presenter to use; none: the default presenter


@router.post("/projects/{project_id}/presenter")
async def change_presenter(
    project_id: str,
    body: PresenterIn,
    request: Request,
    op: Principal = Depends(require("content.manage")),
    session: AsyncSession = Depends(get_session),
) -> dict:
    """Make a finished video again with a different presenter (the default one unless a look is named). The presenter's clips are
    made again (a vendor cost, never the customer's credits), the founder's recorded answers are never changed, and the previous
    video stays where it is until the new one is ready."""
    from app.pipeline.advance import advance
    from app.services import presenters

    project = await _project(session, project_id)
    if project.state != "final_ready":
        raise HTTPException(409, "A video can get a new presenter once it is finished.")
    new = await presenters.resolve(body.anchor_id)
    if new == project.anchor_id:
        raise HTTPException(409, "This video already has that presenter.")
    before = project.anchor_id
    project.anchor_id = new
    audit(
        session,
        op.user.email,
        "video.presenter",
        target_type="project",
        target_id=project_id,
        detail={"from": before, "to": new},
        request=request,
    )
    sm.transition(project, "rendering_anchor")
    project.revision_pending = False
    project.completed_at = None
    await session.commit()
    await advance(session, project_id)
    return {"ok": True, "presenter": new, "note": "The founder's recorded answers are never changed."}


class WordingIn(BaseModel):
    find: str = Field(min_length=1, max_length=100)
    replace: str = Field(min_length=1, max_length=100)
    apply: bool = False  # false: only say what would change
    rerender: bool = False  # true (with apply): make the video again so the new wording is in it


@router.post("/projects/{project_id}/wording")
async def correct_wording(
    project_id: str,
    body: WordingIn,
    request: Request,
    op: Principal = Depends(require("content.manage")),
    session: AsyncSession = Depends(get_session),
) -> dict:
    """Correct a name or phrase in a finished video: the story, the presenter's lines, the ticker and the lower thirds.
    The founder's recorded answers are never changed. Presenter clips whose words changed are made again (and paid for);
    everything else is reused. Without `apply` this only reports what would change."""
    project = await _project(session, project_id)
    if project.state != "final_ready":
        raise HTTPException(409, "Wording can be corrected once the video is finished.")
    if body.rerender and not body.apply:
        raise HTTPException(422, "Re-rendering needs the change to be applied.")
    try:
        report = await wording.correct(session, project, body.find, body.replace, apply=body.apply)
    except ValueError as e:
        raise HTTPException(422, str(e)) from None
    if report.applied:
        audit(
            session,
            op.user.email,
            "video.wording",
            target_type="project",
            target_id=project_id,
            detail={"find": body.find, "replace": body.replace, "found": report.found, "rerender": body.rerender},
            request=request,
        )
        if body.rerender:
            from app.pipeline.advance import advance

            sm.transition(project, "rendering_anchor")
            project.revision_pending = False
            project.completed_at = None
            report.rerendering = True
        else:
            project.revision_pending = (
                True  # the new words are saved; the video is made again when someone applies them
            )
    await session.commit()
    if report.rerendering:
        await advance(session, project_id)
    return {
        "found": report.found,
        "total": report.total,
        "kept": report.kept,
        "applied": report.applied,
        "rerendering": report.rerendering,
        "version": report.version,
        "note": "The founder's recorded answers are never changed."
        + (
            " Questions the presenter already asked are kept as they are."
            if report.kept.get("interview_questions")
            else ""
        ),
    }
