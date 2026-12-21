# ruff: noqa: F811
"""The prospecting agent: one switch and one line, then it researches, sorts contacts by region and starts writing, within the usual safeguards."""

from sqlalchemy import select

from app.models import Prospect, ProspectCampaign, ResearchWatch
from app.services import prospect_agent as agent
from app.services import prospects as plist
from tests.conftest import OPS
from tests.test_outreach_gmail import google, no_route  # noqa: F401
from tests.test_prospect_outreach import _contacts, _ready

A = "/v1/admin/prospect-outreach/agent"


def test_countries_sort_into_regions():
    assert [
        plist.region_for_country(c)
        for c in ("Nigeria", "United States", "Canada", "United Kingdom", "Germany", "UAE", "Japan", "")
    ] == ["africa", "us", "ca", "uk", "eu", "mena", "other", ""]


async def test_it_does_nothing_until_switched_on(client, maker, workspace):
    s = (await client.get(A, headers=OPS)).json()
    assert s["enabled"] is False and s["watching"] == 0
    assert (await agent.tick()) == {"on": False}
    async with maker() as db:
        assert (await db.execute(select(ResearchWatch))).first() is None


async def test_switching_on_watches_every_outlet_we_publish_to_and_extra_sites(client, maker, workspace, no_route):
    r = await client.put(
        A, headers=OPS, json={"enabled": True, "pitch": "", "extra_sites": ["https://startups.example"]}
    )
    assert r.status_code == 200, r.text
    s = r.json()
    assert s["enabled"] is True and s["watching"] == s["places"] and s["places"] > 20
    assert s["blocker"]  # no mailbox yet: it researches, it does not write
    async with maker() as db:
        names = {w.name: w for w in (await db.execute(select(ResearchWatch))).scalars()}
    w = names["Auto · Techpoint Africa"]
    assert (
        w.mode == "coverage"
        and w.auto_approve
        and w.enabled
        and w.list_name == "Techpoint Africa"
        and w.country == "Nigeria"
    )
    assert "Auto · startups.example" in names
    assert await agent.tick() == {"on": True, "watches_added": 0, "waiting_for": s["blocker"]}  # nothing doubled
    off = (await client.put(A, headers=OPS, json={"enabled": False})).json()
    assert off["watching"] == 0


async def test_contacts_it_found_are_written_to_by_region_with_no_further_input(
    client, maker, workspace, no_route, google
):
    await _ready(client)
    await _contacts(
        client,
        [
            {"email": "ada@acme.ng", "company": "Acme", "country": "Nigeria"},
            {"email": "jo@cedar.ca", "company": "Cedar", "country": "Canada"},
        ],
        "Techpoint Africa",
    )
    async with maker() as db:  # as research would have filed them
        for p in (await db.execute(select(Prospect))).scalars():
            p.region = plist.region_for_country(p.country)
        await db.commit()
    s = (
        await client.put(
            A,
            headers=OPS,
            json={"enabled": True, "pitch": "We get startups into the news.", "regions": ["africa", "ca"]},
        )
    ).json()
    assert {c["name"]: c["status"] for c in s["campaigns"]} == {
        "Autopilot · Africa": "running",
        "Autopilot · Canada": "running",
    }
    async with maker() as db:
        africa = (
            await db.execute(select(ProspectCampaign).where(ProspectCampaign.name == "Autopilot · Africa"))
        ).scalar_one()
    assert (
        africa.audience == {"region": "africa"}
        and africa.personalise
        and "{{personal_line}}" in africa.body
        and africa.created_by == agent.BY
    )
    assert (await client.get(A, headers=OPS)).json()["campaigns"][0]["waiting"] == 1
    cid = next(c["id"] for c in s["campaigns"] if c["name"].endswith("Africa"))
    ok = await client.put(
        f"{A}/emails/{cid}",
        headers=OPS,
        json={
            "subject": "Hello {{company}}",
            "body": "Hi {{first_name|there}},\n\n{{personal_line}}\n\nWe help.\n\n{{sender_name}}",
        },
    )
    assert (
        ok.status_code == 200
        and next(c for c in ok.json()["campaigns"] if c["id"] == cid)["subject"] == "Hello {{company}}"
    )
    assert (
        await client.put(f"{A}/emails/{cid}", headers=OPS, json={"subject": "Hi", "body": "No personal line {{who}}"})
    ).status_code == 422
    off = (await client.put(A, headers=OPS, json={"enabled": False})).json()
    assert {c["status"] for c in off["campaigns"]} == {"paused"}  # switching off stops every email


async def test_a_follow_up_goes_to_people_who_have_not_replied_once_and_in_the_same_thread(
    client, maker, workspace, no_route, google
):
    from datetime import timedelta

    from app.models import ProspectSend
    from app.models.base import utcnow
    from app.services import prospect_outreach as svc
    from tests.test_outreach_gmail import FakeGmailSmtp

    await _ready(client)
    await _contacts(
        client,
        [
            {"email": "ada@acme.ng", "company": "Acme", "country": "Nigeria"},
        ],
        "Techpoint Africa",
    )
    async with maker() as db:
        for p in (await db.execute(select(Prospect))).scalars():
            p.region = "africa"
        await db.commit()
    s = (await client.put(A, headers=OPS, json={"enabled": True, "pitch": "We help.", "regions": ["africa"]})).json()
    card = s["campaigns"][0]
    assert card["followup_body"] and card["followup_after_days"] == 4  # a follow-up is there from the start
    ok = await client.put(
        f"{A}/emails/{card['id']}",
        headers=OPS,
        json={
            "subject": "Hello {{company}}",
            "body": "Hi {{first_name|there}},\n\n{{personal_line}}\n\nWe help.",
            "followup_subject": "",
            "followup_body": "Hi {{first_name|there}}, any thoughts on this?",
            "followup_after_days": 3,
        },
    )
    assert ok.status_code == 200
    assert await svc.deliver_due() == 1
    async with maker() as db:  # time passes; Ada's turn is first, Jo is still waiting for a first email
        for x in (await db.execute(select(ProspectSend))).scalars():
            x.sent_at = utcnow() - timedelta(days=2)
        await db.commit()
    assert await svc.deliver_due() == 0  # only two days: not yet due, and nobody else is waiting
    async with maker() as db:
        for x in (await db.execute(select(ProspectSend))).scalars():
            x.sent_at = utcnow() - timedelta(days=4)
        await db.commit()
        for c in (await db.execute(select(ProspectCampaign))).scalars():
            c.gap_minutes = 1
        await db.commit()
    assert await svc.deliver_due() == 1
    follow = FakeGmailSmtp.sent[-1]
    assert (
        follow["to"] == "ada@acme.ng" and follow["subject"].startswith("Re: Hello") and "any thoughts" in follow["text"]
    )
    assert follow["headers"]["In-Reply-To"] == follow["headers"]["References"]  # in the same thread
    async with maker() as db:
        sends = list((await db.execute(select(ProspectSend))).scalars())
        assert len(sends) == 1 and sends[0].followup_sent_at is not None
        for x in sends:
            x.followup_sent_at = x.followup_sent_at - timedelta(minutes=30)
        await db.commit()
    await _contacts(client, [{"email": "jo@cedar.ng", "company": "Cedar", "country": "Nigeria"}], "Techpoint Africa")
    async with maker() as db:
        for p in (await db.execute(select(Prospect).where(Prospect.email == "jo@cedar.ng"))).scalars():
            p.region = "africa"
        await db.commit()
    n = len(FakeGmailSmtp.sent)
    await svc.deliver_due()  # Jo gets a first email; Ada is never followed up twice
    assert [m["to"] for m in FakeGmailSmtp.sent[n:]] == ["jo@cedar.ng"]
    off = await client.put(
        f"{A}/emails/{card['id']}",
        headers=OPS,
        json={
            "subject": "Hello {{company}}",
            "body": "Hi {{personal_line}}",
            "followup_body": "",
            "followup_after_days": 3,
        },
    )
    assert off.json()["campaigns"][0]["followup_body"] == ""


async def test_it_reads_six_months_back_including_watches_made_before(client, maker, workspace, no_route):
    await client.put(A, headers=OPS, json={"enabled": True, "pitch": ""})
    async with maker() as db:
        ws = list((await db.execute(select(ResearchWatch))).scalars())
        assert ws and all(w.days == 180 for w in ws)
        ws[0].days = 30  # a watch made when the agent read only a month
        await db.commit()
    await agent.tick()
    async with maker() as db:
        assert all(w.days == 180 for w in (await db.execute(select(ResearchWatch))).scalars())


async def test_it_sends_the_teams_own_email_with_each_persons_details_and_never_asks_the_ai(
    client, maker, workspace, no_route, google, monkeypatch
):
    from app.integrations import registry

    llm = registry.get_llm()

    async def boom(*a, **k):
        raise AssertionError("the AI must not be asked to write anything")

    monkeypatch.setattr(llm, "draft_cold_email", boom, raising=False)
    monkeypatch.setattr(llm, "write_personal_line", boom, raising=False)
    await _ready(client)
    await _contacts(client, [{"email": "ada@acme.ng", "company": "Acme", "country": "Nigeria", "name": "Ada Obi"}], "Techpoint Africa")
    async with maker() as db:
        for p in (await db.execute(select(Prospect))).scalars():
            p.region = plist.region_for_country(p.country)
        await db.commit()
    copy = {
        "enabled": True,
        "own_copy": True,
        "subject": "{{company}}: coverage for {{city|your team}}",
        "body": "Hi {{first_name|there}},\n\nWe saw {{company}} ({{sector|your sector}}). Cover Founder gets you published.\n\n{{sender_name}}",
        "followup_body": "Hi {{first_name|there}}, any thoughts on this?\n\n{{sender_name}}",
    }
    assert (await client.put(A, headers=OPS, json={**copy, "body": ""})).status_code == 422  # own copy needs words
    assert (await client.put(A, headers=OPS, json={**copy, "body": "Hi {{nope}}"})).status_code == 422
    s = (await client.put(A, headers=OPS, json=copy)).json()
    assert s["own_copy"] is True and "company" in {m["key"] for m in s["merge_fields"]}
    async with maker() as db:
        c = (await db.execute(select(ProspectCampaign).where(ProspectCampaign.created_by == agent.BY))).scalars().first()
    assert c.personalise is False and c.subject == copy["subject"] and c.body == copy["body"]
    assert c.followup_body == copy["followup_body"]
    # changing the words later updates the campaign that already exists
    await client.put(A, headers=OPS, json={**copy, "subject": "A new subject for {{company}}"})
    async with maker() as db:
        c = (await db.execute(select(ProspectCampaign).where(ProspectCampaign.created_by == agent.BY))).scalars().first()
    assert c.subject == "A new subject for {{company}}"


async def test_the_company_website_can_go_in_the_email(client, maker, workspace):
    from app.services import prospect_outreach as po2

    assert "website" in po2.TAGS
    po2.check_copy("Hi", "I read about {{company}} ({{website|your site}}).")
    async with maker() as db:
        from app.models import Prospect as P

        p = P(key="acme.io|acme", company="Acme", website="https://acme.io", domain="acme.io", email="a@acme.io")
        assert po2.values_for(p, await po2.outreach.get_config(db))["website"] == "https://acme.io"


async def test_the_suggested_emails_are_valid_copy_and_offered_to_the_form(client, workspace):
    from app.services import prospect_outreach as po2

    s = (await client.get(A, headers=OPS)).json()["suggested"]
    po2.check_copy(s["subject"], s["body"])
    po2.check_copy(s["followup_subject"], s["followup_body"])
    assert "www.coverfounder.com" in s["followup_body"] and "{{website" in s["body"]
