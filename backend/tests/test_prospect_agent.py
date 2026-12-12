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
