# ruff: noqa: F811
"""The owner can give any business any amount of free credits, and nobody else can."""

from decimal import Decimal

from sqlalchemy import select

from app.integrations import registry
from app.models import AuditLog, CreditTransaction, StaffMember, User, Workspace
from tests.conftest import OPS


async def balance(maker, workspace):
    async with maker() as s:
        return (await s.get(Workspace, workspace)).credit_balance


async def test_the_owner_grants_any_amount_once_and_it_is_recorded(client, workspace, maker):
    start = await balance(maker, workspace)
    body = {"credits": "250.5", "reason": "Launch partner", "key": "key-0000001"}
    r = await client.post(f"/v1/admin/workspaces/{workspace}/grant-credits", headers=OPS, json=body)
    assert r.status_code == 200 and r.json()["duplicate"] is False and Decimal(r.json()["balance"]) == start + Decimal("250.5")
    again = await client.post(f"/v1/admin/workspaces/{workspace}/grant-credits", headers=OPS, json=body)
    assert again.json()["duplicate"] is True and await balance(maker, workspace) == start + Decimal("250.5")  # a retry never grants twice
    async with maker() as s:
        tx = (await s.execute(select(CreditTransaction).where(CreditTransaction.ref == "grant:key-0000001"))).scalar_one()
        assert tx.kind == "grant" and "Launch partner" in tx.description and "ops@example.com" in tx.description
        log = (await s.execute(select(AuditLog).where(AuditLog.action == "credits.grant"))).scalars().all()
        assert len(log) == 1 and log[0].actor == "ops@example.com"


async def test_only_the_owner_can_and_the_input_is_checked(client, workspace, maker):
    async with maker() as s:
        s.add(User(email="manager@example.com", workspace_id=workspace))
        s.add(StaffMember(email="manager@example.com", name="Mgr", role="admin", permissions=["customers.manage"], status="active", workspace_id=workspace, invited_by="ops@example.com"))
        await s.commit()
    manager = {"Authorization": "Bearer dev:manager@example.com"}
    ok = {"credits": "10", "reason": "Gift", "key": "key-0000002"}
    assert (await client.post(f"/v1/admin/workspaces/{workspace}/grant-credits", headers=manager, json=ok)).status_code == 403  # team members can't
    assert (await client.post(f"/v1/admin/workspaces/{workspace}/grant-credits", headers={"Authorization": "Bearer dev:owner@acme.test"}, json=ok)).status_code == 403  # nor customers
    assert (await client.post(f"/v1/admin/workspaces/{workspace}/grant-credits", json=ok)).status_code == 401
    for bad in ({**ok, "credits": "0"}, {**ok, "credits": "-5"}, {**ok, "credits": "2000000"}, {**ok, "reason": "x"}, {**ok, "key": "short"}):
        assert (await client.post(f"/v1/admin/workspaces/{workspace}/grant-credits", headers=OPS, json=bad)).status_code == 422
    assert (await client.post("/v1/admin/workspaces/nope/grant-credits", headers=OPS, json=ok)).status_code == 404


async def test_the_business_is_emailed_unless_the_owner_says_not_to(client, workspace, maker):
    mails = lambda: [m for m in registry.get_email().sent if m["to"] == "owner@acme.test" and "credits to your account" in m["subject"]]  # noqa: E731
    r = await client.post(f"/v1/admin/workspaces/{workspace}/grant-credits", headers=OPS, json={"credits": "40", "reason": "Internal reason", "key": "key-0000010"})
    assert r.json()["emailed"] >= 1 and len(mails()) == 1
    assert "40.00 credits" in mails()[0]["text"] and "Internal reason" not in mails()[0]["text"]  # the reason stays internal
    await client.post(f"/v1/admin/workspaces/{workspace}/grant-credits", headers=OPS, json={"credits": "40", "reason": "Internal reason", "key": "key-0000010"})
    assert len(mails()) == 1  # a retry doesn't email twice
    quiet = await client.post(f"/v1/admin/workspaces/{workspace}/grant-credits", headers=OPS, json={"credits": "5", "reason": "Test account", "key": "key-0000011", "notify": False})
    assert quiet.json()["emailed"] == 0 and len(mails()) == 1
