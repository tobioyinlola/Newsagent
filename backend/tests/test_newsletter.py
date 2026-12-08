# ruff: noqa: F811
"""The newsletter: everyone who signs up joins, visitors subscribe with a name and email (and confirm it), issues go out as one
Resend Broadcast to a "Newsletter" segment, and people can leave."""

import re

import pytest
from sqlalchemy import select

from app.config import get_settings
from app.integrations import registry
from app.models import MarketingSuppression, NewsletterSubscriber
from tests.conftest import OPS
from tests.test_auth_flow import signup


async def subscriber(maker, email):
    async with maker() as s:
        return (await s.execute(select(NewsletterSubscriber).where(NewsletterSubscriber.email == email))).scalar_one_or_none()


def confirm_link(email):
    mails = [m for m in registry.get_email().sent if m["to"] == email and "Confirm" in m["subject"]]
    return re.search(r"/v1/newsletter/confirm/[\w-]+", mails[-1]["text"]).group(0)


async def test_a_new_account_joins_the_newsletter_at_once(client, workspace, maker):
    await signup(client, "founder@startup.example.com")
    row = await subscriber(maker, "founder@startup.example.com")
    assert row is not None and row.status == "subscribed" and row.source == "signup" and row.user_id


async def test_a_visitor_subscribes_with_a_name_and_confirms_by_email(client, workspace, maker):
    r = await client.post("/v1/newsletter/subscribe", json={"name": "Ada Obi", "email": "Ada@Example.com"})
    assert r.status_code == 200 and "confirm" in r.json()["message"].lower()
    row = await subscriber(maker, "ada@example.com")
    assert row.status == "pending" and row.name == "Ada Obi" and row.source == "website"  # not on the list until they click
    page = await client.get(confirm_link("ada@example.com"))
    assert page.status_code == 200 and "subscribed" in page.text.lower()
    row = await subscriber(maker, "ada@example.com")
    assert row.status == "subscribed" and row.confirmed_at
    assert any("ada@example.com" in members for members in registry.get_broadcast().segments.values())  # and in Resend


async def test_the_form_answers_the_same_for_anyone_and_ignores_bots(client, workspace, maker):
    a = await client.post("/v1/newsletter/subscribe", json={"name": "", "email": "same@example.com"})
    b = await client.post("/v1/newsletter/subscribe", json={"name": "", "email": "same@example.com"})
    assert a.json() == b.json()
    bot = await client.post("/v1/newsletter/subscribe", json={"name": "x", "email": "bot@example.com", "website": "http://spam"})
    assert bot.status_code == 200 and await subscriber(maker, "bot@example.com") is None
    assert (await client.post("/v1/newsletter/subscribe", json={"name": "x", "email": "not-an-email"})).status_code == 422


async def test_unsubscribing_takes_them_off_and_signing_up_does_not_bring_them_back(client, workspace, maker):
    await client.post("/v1/newsletter/subscribe", json={"name": "Bo", "email": "bo@example.com"})
    await client.get(confirm_link("bo@example.com"))
    row = await subscriber(maker, "bo@example.com")
    out = await client.get(f"/v1/newsletter/unsubscribe/{row.token}")
    assert out.status_code == 200 and "unsubscribed" in out.text.lower()
    assert (await subscriber(maker, "bo@example.com")).status == "unsubscribed"
    assert (await client.get("/v1/newsletter/unsubscribe/nope")).status_code == 404
    await signup(client, "bo@example.com")  # an account made later does not override their choice
    assert (await subscriber(maker, "bo@example.com")).status == "unsubscribed"


async def test_addresses_that_bounced_or_complained_are_not_added(client, workspace, maker):
    async with maker() as s:
        s.add(MarketingSuppression(email="bad@example.com", reason="spam complaint"))
        await s.commit()
    await client.post("/v1/newsletter/subscribe", json={"name": "", "email": "bad@example.com"})
    assert await subscriber(maker, "bad@example.com") is None


@pytest.fixture
def sending_on(monkeypatch):
    monkeypatch.setattr(get_settings(), "marketing_email", "on")


async def test_the_team_writes_tests_and_sends_an_issue_once(client, workspace, maker, sending_on):
    await signup(client, "a@startup.example.com")
    await client.post("/v1/newsletter/subscribe", json={"name": "Cy", "email": "cy@example.com"})
    await client.get(confirm_link("cy@example.com"))
    summary = (await client.get("/v1/admin/newsletter/summary", headers=OPS)).json()
    assert summary["subscribed"] == 2 and summary["sources"] == {"signup": 1, "website": 1}
    issue = (await client.post("/v1/admin/newsletter/issues", headers=OPS, json={"subject": "November news", "body": "Hello.\n\nWe launched.", "button_label": "Read", "button_url": "/latest-stories"})).json()
    t = await client.post(f"/v1/admin/newsletter/issues/{issue['id']}/test", headers=OPS)
    assert t.status_code == 200
    sent = await client.post(f"/v1/admin/newsletter/issues/{issue['id']}/send", headers=OPS)
    assert sent.status_code == 200 and sent.json()["status"] == "sent" and sent.json()["audience"] == 2
    bc = registry.get_broadcast().broadcasts[-1]
    assert bc["subject"] == "November news" and sorted(bc["to"]) == ["a@startup.example.com", "cy@example.com"]
    assert "RESEND_UNSUBSCRIBE_URL" in bc["html"] and "We launched." in bc["text"]
    again = await client.post(f"/v1/admin/newsletter/issues/{issue['id']}/send", headers=OPS)
    assert again.status_code == 409 and len(registry.get_broadcast().broadcasts) == 1  # never twice
    assert (await client.put(f"/v1/admin/newsletter/issues/{issue['id']}", headers=OPS, json={"subject": "x", "body": "y"})).status_code == 409


async def test_sending_needs_a_message_and_someone_to_send_to(client, workspace, sending_on):
    issue = (await client.post("/v1/admin/newsletter/issues", headers=OPS, json={"subject": "Empty", "body": ""})).json()
    assert (await client.post(f"/v1/admin/newsletter/issues/{issue['id']}/send", headers=OPS)).status_code == 422
    issue = (await client.put(f"/v1/admin/newsletter/issues/{issue['id']}", headers=OPS, json={"subject": "Hi", "body": "Hello"})).json()
    assert (await client.post(f"/v1/admin/newsletter/issues/{issue['id']}/send", headers=OPS)).status_code == 409  # nobody yet


async def test_existing_customers_can_be_added_by_the_team(client, workspace, maker):
    await signup(client, "old@startup.example.com")
    async with maker() as s:
        row = (await s.execute(select(NewsletterSubscriber).where(NewsletterSubscriber.email == "old@startup.example.com"))).scalar_one()
        await s.delete(row)
        await s.commit()
    got = (await client.post("/v1/admin/newsletter/add-customers", headers=OPS)).json()
    assert got["added"] >= 1 and (await subscriber(maker, "old@startup.example.com")).source == "customers"
    assert (await client.post("/v1/admin/newsletter/add-customers", headers=OPS)).json()["added"] == 0  # safe to repeat


async def test_the_marketing_switch_still_governs_the_newsletter(client, workspace, monkeypatch):
    await signup(client, "sw@startup.example.com")
    issue = (await client.post("/v1/admin/newsletter/issues", headers=OPS, json={"subject": "Hi", "body": "Hello"})).json()
    monkeypatch.setattr(get_settings(), "marketing_email", "off")
    off = await client.post(f"/v1/admin/newsletter/issues/{issue['id']}/send", headers=OPS)
    assert off.status_code == 409 and "switched off" in off.json()["detail"]
    monkeypatch.setattr(get_settings(), "marketing_email", "dry_run")
    dry = await client.post(f"/v1/admin/newsletter/issues/{issue['id']}/send", headers=OPS)
    assert dry.status_code == 200 and dry.json()["status"] == "sent" and not registry.get_broadcast().broadcasts  # test mode: nothing leaves


async def test_the_newsletter_is_a_segment_so_campaigns_and_workflows_can_reach_it(client, maker, workspace):
    from app.models import User
    from app.services import marketing_segments as segs

    first = (await client.post("/v1/admin/newsletter/segment", headers=OPS)).json()
    assert first["name"] == "Newsletter subscribers" and (await client.post("/v1/admin/newsletter/segment", headers=OPS)).json()["id"] == first["id"]  # made once
    seg = (await client.get(f"/v1/admin/marketing/segments/{first['id']}", headers=OPS)).json()
    async with maker() as s:
        user = (await s.execute(select(User).where(User.role == "owner").limit(1))).scalar_one()
        assert not await segs.matches(s, segs.validate(seg["rules"]), user.id)
        s.add(NewsletterSubscriber(email=user.email, user_id=user.id, status="subscribed", token="t" * 40))
        await s.commit()
        assert await segs.matches(s, segs.validate(seg["rules"]), user.id)


async def test_one_written_email_can_go_to_everyone_on_the_newsletter_and_to_everyone_on_the_platform(client, workspace):
    seg = (await client.post("/v1/admin/marketing/segments/everyone", headers=OPS)).json()
    assert seg["name"] == "Everyone on the platform" and (await client.post("/v1/admin/marketing/segments/everyone", headers=OPS)).json()["id"] == seg["id"]
    copy = await client.post("/v1/admin/marketing/copies", headers=OPS, json={"name": "News", "category": "product", "subject": "Hi {{first_name|there}}", "preheader": "", "body": "Hello {{first_name|there}},\n\nBig news.", "button_label": "Read", "button_url": "/latest-stories"})
    assert copy.status_code in (200, 201), copy.text
    issue = (await client.post("/v1/admin/newsletter/issues/from-copy", headers=OPS, json={"copy_id": copy.json()["id"]})).json()
    assert issue["status"] == "draft" and issue["subject"] == "Hi there" and "Hello there," in issue["body"] and issue["button_label"] == "Read"
    assert (await client.post("/v1/admin/newsletter/issues/from-copy", headers=OPS, json={"copy_id": "nope"})).status_code == 404


async def test_a_visitor_says_who_they_are_and_the_team_sees_the_mix(client, workspace):
    for email, who in (("a@founder.example", "founder"), ("b@founder.example", "founder"), ("c@acc.example", "accelerator"), ("d@x.example", "not-a-thing"), ("e@x.example", "")):
        assert (await client.post("/v1/newsletter/subscribe", json={"name": "N", "email": email, "who": who})).status_code == 200
    rows = (await client.get("/v1/admin/newsletter/subscribers?limit=50&who=founder", headers=OPS)).json()
    assert rows["total"] == 2 and {r["who_label"] for r in rows["items"]} == {"Startup Founders"}
    assert (await client.get("/v1/admin/newsletter/subscribers?who=none", headers=OPS)).json()["total"] == 2  # an unknown value is not stored
    assert (await client.get("/v1/admin/newsletter/subscribers?who=accelerator", headers=OPS)).json()["total"] == 1
    mix = {m["key"]: m["count"] for m in (await client.get("/v1/admin/newsletter/summary", headers=OPS)).json()["who"]}
    assert set(mix) == {"founder", "smb", "growing", "established", "executive", "accelerator", "none"}  # counts are of confirmed subscribers: none have confirmed yet
