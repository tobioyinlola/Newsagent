# ruff: noqa: F811
"""Support: customers and visitors write in, the team sees and answers them, and everyone is told by email."""

import re

from sqlalchemy import select

from app.integrations import registry
from app.models import StaffMember, SupportTicket, User
from tests.conftest import OPS, OWNER
from tests.test_case_studies import PNG


def mails(to=None, containing=""):
    return [m for m in registry.get_email().sent if (to is None or m["to"].lower() == to.lower()) and containing in m["subject"]]


async def test_a_customer_writes_in_and_the_team_is_told(client, workspace):
    r = await client.post("/v1/support/tickets", headers=OWNER, json={"subject": "My video is stuck", "category": "video", "message": "It has been rendering for two hours."})
    assert r.status_code == 200, r.text
    t = r.json()["ticket"]
    assert t["code"] == "CF-1001" and t["status"] == "open" and r.json()["messages"][0]["body"].startswith("It has been")
    assert mails("owner@acme.test", "We’ve got your request")  # they get a receipt
    assert mails("ops@example.com", "New support request")  # the team is told
    mine = (await client.get("/v1/support/tickets", headers=OWNER)).json()
    assert [x["subject"] for x in mine["items"]] == ["My video is stuck"] and mine["total"] == 1


async def test_the_team_sees_it_replies_and_the_customer_is_emailed_and_sees_it(client, workspace):
    t = (await client.post("/v1/support/tickets", headers=OWNER, json={"subject": "Billing question", "category": "billing", "message": "Was I charged twice?"})).json()["ticket"]
    inbox = (await client.get("/v1/admin/support/tickets?status=open", headers=OPS)).json()
    assert [x["id"] for x in inbox["items"]] == [t["id"]] and inbox["items"][0]["needs_reply"] is True
    full = (await client.get(f"/v1/admin/support/tickets/{t['id']}", headers=OPS)).json()
    assert full["customer"]["name"] == "Acme" and full["messages"][0]["kind"] == "customer"
    note = await client.post(f"/v1/admin/support/tickets/{t['id']}/messages", headers=OPS, json={"message": "Checking the ledger, looks like a duplicate.", "internal": True})
    assert note.status_code == 200 and not mails("owner@acme.test", "Re: [CF-1001]")  # a team note is never emailed
    assert all("duplicate" not in m["body"] for m in (await client.get(f"/v1/support/tickets/{t['id']}", headers=OWNER)).json()["messages"])
    rep = await client.post(f"/v1/admin/support/tickets/{t['id']}/messages", headers=OPS, json={"message": "You were not charged twice. Sorry for the worry."})
    assert rep.status_code == 200 and rep.json()["ticket"]["status"] == "pending" and rep.json()["ticket"]["assignee"] == "ops@example.com"
    assert mails("owner@acme.test", "Re: [CF-1001]")
    assert (await client.get("/v1/support/unread", headers=OWNER)).json()["unread"] == 1
    seen = (await client.get(f"/v1/support/tickets/{t['id']}", headers=OWNER)).json()
    assert [m["kind"] for m in seen["messages"]] == ["customer", "staff"] and (await client.get("/v1/support/unread", headers=OWNER)).json()["unread"] == 0
    back = await client.post(f"/v1/support/tickets/{t['id']}/messages", headers=OWNER, json={"message": "Thank you!"})
    assert back.json()["ticket"]["status"] == "open"  # their answer puts it back in the team's queue
    solved = await client.patch(f"/v1/admin/support/tickets/{t['id']}", headers=OPS, json={"status": "solved"})
    assert solved.json()["ticket"]["status"] == "solved"
    summary = (await client.get("/v1/admin/support/summary", headers=OPS)).json()
    assert summary["solved"] == 1 and summary["open"] == 0


async def test_customers_only_see_their_own_requests_and_customers_cannot_use_the_inbox(client, workspace, maker):
    t = (await client.post("/v1/support/tickets", headers=OWNER, json={"subject": "Private matter", "message": "Details here."})).json()["ticket"]
    async with maker() as s:
        from app.models import Workspace

        other = Workspace(name="Other Co")
        s.add(other)
        await s.flush()
        s.add(User(email="other@acme.test", workspace_id=other.id))
        await s.commit()
    stranger = {"Authorization": "Bearer dev:other@acme.test"}
    assert (await client.get(f"/v1/support/tickets/{t['id']}", headers=stranger)).status_code == 404
    assert (await client.post(f"/v1/support/tickets/{t['id']}/messages", headers=stranger, json={"message": "hi"})).status_code == 404
    assert (await client.get("/v1/support/tickets", headers=stranger)).json()["total"] == 0
    assert (await client.get("/v1/admin/support/tickets", headers=OWNER)).status_code == 403
    assert (await client.get("/v1/admin/support/tickets")).status_code == 401


async def test_a_visitor_without_an_account_gets_a_link_and_can_follow_the_conversation(client, workspace):
    r = await client.post("/v1/public/support", json={"name": "Visitor", "email": "visitor@example.com", "subject": "Before I sign up", "message": "Do you work in Kenya?"})
    assert r.status_code == 200 and r.json()["ok"]
    got = mails("visitor@example.com", "We’ve got your request")
    token = re.search(r"/contact/t/([\w-]+)", got[-1]["text"]).group(1)
    assert (await client.get(f"/v1/public/support/t/{token}")).json()["messages"][0]["body"] == "Do you work in Kenya?"
    ticket = (await client.get("/v1/admin/support/tickets?q=Before", headers=OPS)).json()["items"][0]
    await client.post(f"/v1/admin/support/tickets/{ticket['id']}/messages", headers=OPS, json={"message": "Yes, we do."})
    assert any(re.search(r"/contact/t/", m["text"]) for m in mails("visitor@example.com", "Re: [CF-1001]"))
    thread = (await client.post(f"/v1/public/support/t/{token}/messages", json={"message": "Great, thanks."})).json()
    assert [m["kind"] for m in thread["messages"]] == ["customer", "staff", "customer"]
    assert (await client.get("/v1/public/support/t/not-a-token")).status_code == 404
    bot = await client.post("/v1/public/support", json={"email": "bot@example.com", "subject": "Spam spam", "message": "buy now", "website": "http://x"})
    assert bot.status_code == 200 and not mails("bot@example.com")
    assert (await client.post("/v1/public/support", json={"email": "nope", "subject": "Hello there", "message": "hi there"})).status_code == 422


async def test_screenshots_are_checked_and_only_the_senders_own_can_be_attached(client, workspace):
    up = await client.post("/v1/support/attachments", headers=OWNER, json={"filename": "error.png", "content_type": "image/png", "size_bytes": len(PNG)})
    aid = up.json()["id"]
    await registry.get_storage().put(f"support/{aid}/upload.png", PNG, "image/png")
    assert (await client.post("/v1/support/attachments/confirm", headers=OWNER, json={"id": aid})).status_code == 200
    t = await client.post("/v1/support/tickets", headers=OWNER, json={"subject": "See the error", "message": "Screenshot attached.", "attachments": [aid]})
    assert t.status_code == 200 and t.json()["messages"][0]["attachments"][0]["filename"] == "error.png"
    staff_view = (await client.get(f"/v1/admin/support/tickets/{t.json()['ticket']['id']}", headers=OPS)).json()
    assert staff_view["messages"][0]["attachments"][0]["url"]
    reuse = await client.post("/v1/support/tickets", headers=OWNER, json={"subject": "Again please", "message": "Same one.", "attachments": [aid]})
    assert reuse.status_code == 422  # a picture belongs to one message
    bad = await client.post("/v1/support/attachments", headers=OWNER, json={"filename": "x.png", "content_type": "image/png", "size_bytes": 5})
    await registry.get_storage().put(f"support/{bad.json()['id']}/upload.png", b"nope!", "image/png")
    assert (await client.post("/v1/support/attachments/confirm", headers=OWNER, json={"id": bad.json()["id"]})).status_code == 422


async def test_assigning_and_the_support_roles(client, workspace, maker):
    t = (await client.post("/v1/support/tickets", headers=OWNER, json={"subject": "Assign me", "message": "Please."})).json()["ticket"]
    async with maker() as s:
        s.add(User(email="agent@example.com", workspace_id=workspace))
        s.add(StaffMember(email="agent@example.com", name="Ag", role="support", permissions=["support.manage"], status="active", workspace_id=workspace, invited_by="ops@example.com"))
        await s.commit()
    agent = {"Authorization": "Bearer dev:agent@example.com"}
    assert (await client.patch(f"/v1/admin/support/tickets/{t['id']}", headers=OPS, json={"assignee": "agent@example.com", "priority": "high"})).json()["ticket"]["assignee"] == "agent@example.com"
    assert (await client.patch(f"/v1/admin/support/tickets/{t['id']}", headers=OPS, json={"assignee": "owner@acme.test"})).status_code == 422  # a customer can't be given it
    assert (await client.get("/v1/admin/support/tickets?who=mine", headers=agent)).json()["total"] == 1
    assert "agent@example.com" in (await client.get("/v1/admin/support/agents", headers=OPS)).json()["items"]
    from app.services import rbac

    assert {"admin", "support", "marketing"} == {r.key for r in rbac.ROLES if "support.manage" in r.permissions}
    async with maker() as s:
        row = (await s.execute(select(SupportTicket))).scalars().first()
        assert row is not None


async def test_the_company_addresses_are_told_about_every_new_request_and_the_list_can_be_changed(client, workspace):
    await client.post("/v1/support/tickets", headers=OWNER, json={"subject": "First", "message": "Hello there."})
    for who in ("kro@coverfounder.com", "oa@coverfounder.com", "justus@coverfounder.com", "ops@example.com"):
        assert mails(who, "New support request"), who
    got = await client.put("/v1/admin/support/notify", headers=OPS, json={"emails": ["Only@coverfounder.com", "only@coverfounder.com"]})
    assert got.status_code == 200 and got.json()["emails"] == ["only@coverfounder.com"]
    assert (await client.put("/v1/admin/support/notify", headers=OPS, json={"emails": ["nope"]})).status_code == 422
    await client.post("/v1/support/tickets", headers=OWNER, json={"subject": "Second", "message": "Hello again."})
    assert mails("only@coverfounder.com", "Second") and not mails("kro@coverfounder.com", "Second")
    assert (await client.put("/v1/admin/support/notify", headers=OPS, json={"emails": []})).json()["emails"] == []
