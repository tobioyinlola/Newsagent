"""Research: reading outlets' public pages, keeping only what they publish, with its source, and holding it for review."""

import pytest
from sqlalchemy import select

from app.integrations.llm.mock import MockScriptLLM
from app.models import MarketingSuppression, Prospect, ResearchFinding
from app.services import research as svc
from tests.conftest import OPS

R = "/v1/admin/prospect-outreach/research"
HOME = '<html><head><title>Daily Tech | News from Lagos</title><meta property="og:site_name" content="Daily Tech"></head><body><a href="/contact-us">Contact</a> <a href="/about">About us</a> <a href="https://twitter.com/dailytech">Twitter</a></body></html>'
CONTACT = """<html><body><p>Tips? Write to news@dailytech.example</p><a href="mailto:ads@dailytech.example?subject=Ads">Advertise</a>
<p>General: info@dailytech.example</p><p>Jobs: careers@dailytech.example</p><img src="logo@2x.png"><p>error id abc@sentry.io</p><p>Partner: sales@otherco.com</p></body></html>"""
ABOUT = "<html><body><h2>Our team</h2><p>Ada Okafor - Editor in Chief. Reach her at ada@dailytech.example</p><p>Bob Real runs the weekend desk.</p></body></html>"
SITE = {"https://dailytech.example/": HOME, "https://dailytech.example/contact-us": CONTACT, "https://dailytech.example/about": ABOUT}
DIRECTORY = '<html><body><a href="https://dailytech.example">Daily Tech</a><a href="https://facebook.com/x">FB</a><a href="https://blocked.example/">Blocked</a><a href="https://directory.example/page2">next</a></body></html>'


async def fake_fetch(url):
    pages = {**SITE, "https://dir.example/top": DIRECTORY}
    if url not in pages:
        raise svc.Unreadable("The page answered 404.")
    return svc.parse_page(url, pages[url])


@pytest.fixture
def people(monkeypatch):
    async def extract(self, site, pages):
        about = "https://dailytech.example/about"
        return {"outlet": "Daily Tech", "country": "Nigeria", "city": "Lagos", "people": [
            {"name": "Ada Okafor", "title": "Editor in Chief", "email": "ada@dailytech.example", "url": about},
            {"name": "Bob Real", "title": "Chief Wizard", "email": "bob@guessed.example", "url": about},  # the title and the email are not on the page
            {"name": "Invented Person", "title": "CEO", "email": "", "url": about},  # not on the page at all
        ]} if "dailytech" in site else {"people": []}

    monkeypatch.setattr(MockScriptLLM, "extract_contacts", extract)


async def _tick_until_done(client, rid, n=6):
    for _ in range(n):
        await svc.tick(fetcher=fake_fetch)
        if (await client.get(f"{R}/runs/{rid}", headers=OPS)).json()["run"]["status"] in ("done", "failed", "cancelled"):
            break
    return (await client.get(f"{R}/runs/{rid}?status=", headers=OPS)).json()


async def test_it_keeps_only_what_the_pages_say_and_where_each_thing_was_found(client, maker, workspace, people):
    r = await client.post(f"{R}/runs", headers=OPS, json={"name": "Nigeria tech", "mode": "sites", "seeds": ["dailytech.example", "facebook.com", "https://blocked.example"], "country": "Nigeria"})
    assert r.status_code == 200, r.text
    got = await _tick_until_done(client, r.json()["id"])
    assert got["run"]["status"] == "done" and got["run"]["sites_total"] == 2 and got["run"]["sites_blocked"] == 1  # facebook is never an outlet
    by_email = {f["email"]: f for f in got["items"] if f["domain"] == "dailytech.example" and f["email"]}
    assert set(by_email) == {"ada@dailytech.example", "news@dailytech.example", "ads@dailytech.example", "info@dailytech.example"}  # no careers@, image, sentry or other company
    ada = by_email["ada@dailytech.example"]
    assert (ada["contact_name"], ada["contact_title"], ada["outlet"], ada["city"]) == ("Ada Okafor", "Editor in Chief", "Daily Tech", "Lagos")
    assert ada["email_source"] == "https://dailytech.example/about" and "Ada Okafor" in ada["evidence"]  # the words on the page
    assert by_email["news@dailytech.example"]["email_source"] == "https://dailytech.example/contact-us" and by_email["news@dailytech.example"]["contact_name"] == ""
    names = {f["contact_name"] for f in got["items"]}
    assert "Invented Person" not in names and "Bob Real" in names  # a name the page does not carry is dropped
    bob = next(f for f in got["items"] if f["contact_name"] == "Bob Real")
    assert bob["email"] is None and bob["contact_title"] == ""  # a title or email the page does not carry is dropped
    assert any(f["domain"] == "blocked.example" and f["status"] == "rejected" and "404" in f["note"] for f in got["items"])  # an unreadable site is explained, not hidden
    async with maker() as s:
        assert (await s.execute(select(Prospect))).first() is None  # nothing is a contact until a person approves it


async def test_approving_makes_contacts_with_their_sources_and_respects_the_do_not_email_list(client, maker, workspace, people):
    async with maker() as s:
        s.add_all([MarketingSuppression(email="ads@dailytech.example", reason="asked"), Prospect(key="old|old", company="Old", domain="old.example", email="info@dailytech.example", email_kind="general", status="ready")])
        await s.commit()
    rid = (await client.post(f"{R}/runs", headers=OPS, json={"name": "Nigeria tech", "mode": "sites", "seeds": ["dailytech.example"]})).json()["id"]
    await _tick_until_done(client, rid)
    out = (await client.post(f"{R}/runs/{rid}/approve", headers=OPS, json={})).json()
    assert out["list_name"] == "Nigeria tech" and out["blocked"] == 1 and out["already_had"] == 1  # ads@ asked us not to write; info@ is already ours
    async with maker() as s:
        rows = {p.email or p.contact_name: p for p in (await s.execute(select(Prospect).where(Prospect.source == "Nigeria tech"))).scalars()}
    ada = rows["ada@dailytech.example"]
    assert ada.status == "ready" and ada.contact_name == "Ada Okafor" and ada.email_source == "https://dailytech.example/about" and ada.sources["research_run"] == rid
    assert rows["news@dailytech.example"].email_kind == "role" and rows["Bob Real"].status == "needs_contact" and rows["Bob Real"].email is None
    assert (await client.post(f"{R}/runs/{rid}/approve", headers=OPS, json={})).json()["approved"] == 0  # once only
    assert (await client.get(f"{R}/runs/{rid}", headers=OPS)).json()["run"]["pending"] == 0


async def test_rejecting_keeps_findings_out_and_a_directory_page_is_followed_to_the_outlets(client, maker, workspace, people):
    rid = (await client.post(f"{R}/runs", headers=OPS, json={"name": "Directory", "mode": "directory", "seeds": ["https://dir.example/top"]})).json()["id"]
    got = await _tick_until_done(client, rid)
    assert got["run"]["sites_total"] == 3  # dailytech, blocked, directory.example (facebook is skipped; the directory's own site is skipped by host)
    one = next(f for f in got["items"] if f["email"] == "news@dailytech.example")
    assert (await client.post(f"{R}/runs/{rid}/reject", headers=OPS, json={"ids": [one["id"]]})).json() == {"rejected": 1}
    await client.post(f"{R}/runs/{rid}/approve", headers=OPS, json={})
    async with maker() as s:
        assert "news@dailytech.example" not in {p.email for p in (await s.execute(select(Prospect))).scalars()}
        assert (await s.get(ResearchFinding, one["id"])).status == "rejected"


async def test_search_needs_a_key_and_the_number_of_active_researches_is_limited(client, maker, workspace, monkeypatch):
    assert (await client.get(f"{R}/readiness", headers=OPS)).json()["search_available"] is False
    refused = await client.post(f"{R}/runs", headers=OPS, json={"name": "S", "mode": "search", "seeds": ["tech blogs"]})
    assert refused.status_code == 409 and "Brave" in refused.text
    found = await svc.sites_from_search("tech blogs", "", 10, searcher=lambda q, off: _urls(off))
    assert found == ["https://a.example", "https://www.b.example"]
    ids = [(await client.post(f"{R}/runs", headers=OPS, json={"name": f"R{i}", "mode": "sites", "seeds": ["a.example"]})) for i in range(4)]
    assert [x.status_code for x in ids] == [200, 200, 200, 409]
    assert (await client.post(f"{R}/runs/{ids[0].json()['id']}/cancel", headers=OPS)).json()["status"] == "cancelled"
    assert (await client.post(f"{R}/runs", headers=OPS, json={"name": "R5", "mode": "sites", "seeds": ["a.example"]})).status_code == 200
    assert (await client.post(f"{R}/runs", headers=OPS, json={"name": "Bad", "mode": "sites", "seeds": ["facebook.com"]})).status_code in (409, 422)


async def _urls(offset):
    return ["https://a.example/x", "https://www.b.example", "https://facebook.com/y"] if offset == 0 else []


async def test_it_will_not_read_private_addresses_or_sites_that_say_keep_out(monkeypatch):
    for bad in ("http://127.0.0.1/", "http://localhost/", "http://169.254.169.254/latest/meta-data/", "http://10.0.0.5/"):
        with pytest.raises(svc.Unreadable):
            await svc.fetch(bad)
    import urllib.robotparser as rp

    async def closed(base):
        p = rp.RobotFileParser()
        p.parse(["User-agent: *", "Disallow: /"])
        return p

    async def never(url):
        raise AssertionError("must not fetch a site that disallows us")

    monkeypatch.setattr(svc, "robots_for", closed)
    monkeypatch.setattr(svc, "fetch", never)
    with pytest.raises(svc.Unreadable, match="robots"):
        await svc.read_site("https://closed.example")

    async def unknown(base):
        return None

    monkeypatch.setattr(svc, "robots_for", unknown)
    with pytest.raises(svc.Unreadable, match="left alone"):
        await svc.read_site("https://closed.example")


async def test_only_the_marketing_team_can_use_it(client, workspace):
    for method, url in (("get", f"{R}/runs"), ("post", f"{R}/runs")):
        assert (await getattr(client, method)(url, headers={})).status_code in (401, 403)
