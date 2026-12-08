"""Research: reading outlets' public pages, keeping only what they publish, with its source, and holding it for review."""

import pytest
from sqlalchemy import select

from app.integrations.llm.mock import MockScriptLLM
from app.models import MarketingSuppression, Prospect, ResearchFinding
from app.models.base import utcnow
from app.services import research as svc
from tests.conftest import OPS

R = "/v1/admin/prospect-outreach/research"
HOME = '<html><head><title>Daily Tech | News from Lagos</title><meta property="og:site_name" content="Daily Tech"></head><body><a href="/contact-us">Contact</a> <a href="/about">About us</a> <a href="https://twitter.com/dailytech">Twitter</a></body></html>'
CONTACT = """<html><body><p>Tips? Write to news@dailytech.example</p><a href="mailto:ads@dailytech.example?subject=Ads">Advertise</a>
<p>General: info@dailytech.example</p><p>Jobs: careers@dailytech.example</p><img src="logo@2x.png"><p>error id abc@sentry.io</p><p>Partner: sales@otherco.com</p></body></html>"""
ABOUT = "<html><body><h2>Our team</h2><p>Ada Okafor - Editor in Chief. Reach her at ada@dailytech.example</p><p>Bob Real runs the weekend desk.</p></body></html>"
SITE = {
    "https://dailytech.example/": HOME,
    "https://dailytech.example/contact-us": CONTACT,
    "https://dailytech.example/about": ABOUT,
}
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
        return (
            {
                "outlet": "Daily Tech",
                "country": "Nigeria",
                "city": "Lagos",
                "people": [
                    {"name": "Ada Okafor", "title": "Editor in Chief", "email": "ada@dailytech.example", "url": about},
                    {
                        "name": "Bob Real",
                        "title": "Chief Wizard",
                        "email": "bob@guessed.example",
                        "url": about,
                    },  # the title and the email are not on the page
                    {"name": "Invented Person", "title": "CEO", "email": "", "url": about},  # not on the page at all
                ],
            }
            if "dailytech" in site
            else {"people": []}
        )

    monkeypatch.setattr(MockScriptLLM, "extract_contacts", extract)


async def _tick_until_done(client, rid, n=6):
    for _ in range(n):
        await svc.tick(fetcher=fake_fetch)
        if (await client.get(f"{R}/runs/{rid}", headers=OPS)).json()["run"]["status"] in (
            "done",
            "failed",
            "cancelled",
        ):
            break
    return (await client.get(f"{R}/runs/{rid}?status=", headers=OPS)).json()


async def test_it_keeps_only_what_the_pages_say_and_where_each_thing_was_found(client, maker, workspace, people):
    r = await client.post(
        f"{R}/runs",
        headers=OPS,
        json={
            "name": "Nigeria tech",
            "mode": "sites",
            "seeds": ["dailytech.example", "facebook.com", "https://blocked.example"],
            "country": "Nigeria",
        },
    )
    assert r.status_code == 200, r.text
    got = await _tick_until_done(client, r.json()["id"])
    assert (
        got["run"]["status"] == "done" and got["run"]["sites_total"] == 2 and got["run"]["sites_blocked"] == 1
    )  # facebook is never an outlet
    by_email = {f["email"]: f for f in got["items"] if f["domain"] == "dailytech.example" and f["email"]}
    assert set(by_email) == {
        "ada@dailytech.example",
        "news@dailytech.example",
        "ads@dailytech.example",
        "info@dailytech.example",
    }  # no careers@, image, sentry or other company
    ada = by_email["ada@dailytech.example"]
    assert (ada["contact_name"], ada["contact_title"], ada["outlet"], ada["city"]) == (
        "Ada Okafor",
        "Editor in Chief",
        "Daily Tech",
        "Lagos",
    )
    assert (
        ada["email_source"] == "https://dailytech.example/about" and "Ada Okafor" in ada["evidence"]
    )  # the words on the page
    assert (
        by_email["news@dailytech.example"]["email_source"] == "https://dailytech.example/contact-us"
        and by_email["news@dailytech.example"]["contact_name"] == ""
    )
    names = {f["contact_name"] for f in got["items"]}
    assert "Invented Person" not in names and "Bob Real" in names  # a name the page does not carry is dropped
    bob = next(f for f in got["items"] if f["contact_name"] == "Bob Real")
    assert bob["email"] is None and bob["contact_title"] == ""  # a title or email the page does not carry is dropped
    assert any(
        f["domain"] == "blocked.example" and f["status"] == "rejected" and "404" in f["note"] for f in got["items"]
    )  # an unreadable site is explained, not hidden
    async with maker() as s:
        assert (await s.execute(select(Prospect))).first() is None  # nothing is a contact until a person approves it


async def test_approving_makes_contacts_with_their_sources_and_respects_the_do_not_email_list(
    client, maker, workspace, people
):
    async with maker() as s:
        s.add_all(
            [
                MarketingSuppression(email="ads@dailytech.example", reason="asked"),
                Prospect(
                    key="old|old",
                    company="Old",
                    domain="old.example",
                    email="info@dailytech.example",
                    email_kind="general",
                    status="ready",
                ),
            ]
        )
        await s.commit()
    rid = (
        await client.post(
            f"{R}/runs", headers=OPS, json={"name": "Nigeria tech", "mode": "sites", "seeds": ["dailytech.example"]}
        )
    ).json()["id"]
    await _tick_until_done(client, rid)
    out = (await client.post(f"{R}/runs/{rid}/approve", headers=OPS, json={})).json()
    assert (
        out["list_name"] == "Nigeria tech" and out["blocked"] == 1 and out["already_had"] == 1
    )  # ads@ asked us not to write; info@ is already ours
    async with maker() as s:
        rows = {
            p.email or p.contact_name: p
            for p in (await s.execute(select(Prospect).where(Prospect.source == "Nigeria tech"))).scalars()
        }
    ada = rows["ada@dailytech.example"]
    assert (
        ada.status == "ready"
        and ada.contact_name == "Ada Okafor"
        and ada.email_source == "https://dailytech.example/about"
        and ada.sources["research_run"] == rid
    )
    assert (
        rows["news@dailytech.example"].email_kind == "role"
        and rows["Bob Real"].status == "needs_contact"
        and rows["Bob Real"].email is None
    )
    assert (await client.post(f"{R}/runs/{rid}/approve", headers=OPS, json={})).json()["approved"] == 0  # once only
    assert (await client.get(f"{R}/runs/{rid}", headers=OPS)).json()["run"]["pending"] == 0


async def test_rejecting_keeps_findings_out_and_a_directory_page_is_followed_to_the_outlets(
    client, maker, workspace, people
):
    rid = (
        await client.post(
            f"{R}/runs",
            headers=OPS,
            json={"name": "Directory", "mode": "directory", "seeds": ["https://dir.example/top"]},
        )
    ).json()["id"]
    got = await _tick_until_done(client, rid)
    assert (
        got["run"]["sites_total"] == 3
    )  # dailytech, blocked, directory.example (facebook is skipped; the directory's own site is skipped by host)
    one = next(f for f in got["items"] if f["email"] == "news@dailytech.example")
    assert (await client.post(f"{R}/runs/{rid}/reject", headers=OPS, json={"ids": [one["id"]]})).json() == {
        "rejected": 1
    }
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
    ids = [
        (await client.post(f"{R}/runs", headers=OPS, json={"name": f"R{i}", "mode": "sites", "seeds": ["a.example"]}))
        for i in range(4)
    ]
    assert [x.status_code for x in ids] == [200, 200, 200, 409]
    assert (await client.post(f"{R}/runs/{ids[0].json()['id']}/cancel", headers=OPS)).json()["status"] == "cancelled"
    assert (
        await client.post(f"{R}/runs", headers=OPS, json={"name": "R5", "mode": "sites", "seeds": ["a.example"]})
    ).status_code == 200
    assert (
        await client.post(f"{R}/runs", headers=OPS, json={"name": "Bad", "mode": "sites", "seeds": ["facebook.com"]})
    ).status_code in (409, 422)


async def _urls(offset):
    return ["https://a.example/x", "https://www.b.example", "https://facebook.com/y"] if offset == 0 else []


async def test_it_will_not_read_private_addresses_or_sites_that_say_keep_out(monkeypatch):
    for bad in (
        "http://127.0.0.1/",
        "http://localhost/",
        "http://169.254.169.254/latest/meta-data/",
        "http://10.0.0.5/",
    ):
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


# ---------- from a tech platform to the companies it announces ----------
from datetime import UTC, datetime, timedelta  # noqa: E402
from email.utils import format_datetime  # noqa: E402

PLAT = "https://techplat.example"
ART_A = f"{PLAT}/2026/12/farmly-raises-seed-round-for-farm-payments"
ART_B = f"{PLAT}/2026/09/old-company-raises-a-round-long-ago-news"
ART_C = f"{PLAT}/2026/12/nosite-labs-launches-a-new-logistics-product"


def _feed():
    def item(url, title, days):
        return f"<item><title><![CDATA[{title}]]></title><link>{url}</link><pubDate>{format_datetime(datetime.now(UTC) - timedelta(days=days))}</pubDate></item>"

    return f"<rss><channel>{item(ART_A, 'Farmly raises seed round', 2)}{item(ART_B, 'Old company raises', 60)}{item(ART_C, 'NoSite Labs launches', 3)}</channel></rss>"


PAGES = {
    f"{PLAT}/": f'<html><head><title>TechPlat</title><link rel="alternate" type="application/rss+xml" href="{PLAT}/feed"></head><body></body></html>',
    ART_A: '<html><head><title>Farmly raises seed round</title></head><body><p>Farmly, a payments startup for small farms, raised a seed round. Investor Capital led it.</p><a href="https://farmly.example/">Farmly</a> <a href="https://investor.example/">Investor Capital</a></body></html>',
    ART_C: "<html><head><title>NoSite Labs launches</title></head><body><p>NoSite Labs launched a logistics product for traders in Lagos.</p></body></html>",
    "https://farmly.example/": "<html><head><title>Farmly</title></head><body><a href='/contact'>Contact</a></body></html>",
    "https://farmly.example/contact": "<html><body><p>Founder Fiona Farm. Say hello: hello@farmly.example</p></body></html>",
}


async def plat_fetch(url):
    url = PLAT + "/" if url == PLAT else url
    if url not in PAGES:
        raise svc.Unreadable("The page answered 404.")
    return svc.parse_page(url, PAGES[url])


async def plat_feed(url):
    if url == f"{PLAT}/feed":
        return _feed()
    raise svc.Unreadable("The page answered 404.")


@pytest.fixture
def coverage(monkeypatch):
    async def companies(self, platform, title, text, links):
        if "Farmly" in title:
            return {
                "companies": [
                    {
                        "name": "Farmly",
                        "what": "Payments for small farms",
                        "event": "Raised a seed round",
                        "website": "https://farmly.example/",
                    },
                    {"name": "Ghost Corp", "what": "made up", "event": "", "website": ""},
                ]
            }
        if "NoSite" in title:
            return {
                "companies": [
                    {
                        "name": "NoSite Labs",
                        "what": "Logistics for traders",
                        "event": "Launched a product",
                        "website": "",
                    }
                ]
            }
        return {"companies": []}

    async def contacts(self, site, pages):
        return (
            {
                "outlet": "Farmly",
                "country": "Nigeria",
                "city": "",
                "people": [
                    {
                        "name": "Fiona Farm",
                        "title": "",
                        "email": "hello@farmly.example",
                        "url": "https://farmly.example/contact",
                    }
                ],
            }
            if "farmly" in site
            else {"people": []}
        )

    monkeypatch.setattr(MockScriptLLM, "extract_companies", companies)
    monkeypatch.setattr(MockScriptLLM, "extract_contacts", contacts)


async def _run_coverage(client, **extra):
    r = await client.post(
        f"{R}/runs",
        headers=OPS,
        json={"name": "Africa tech news", "mode": "coverage", "seeds": [PLAT], "days": 30, "max_sites": 10, **extra},
    )
    assert r.status_code == 200, r.text
    rid = r.json()["id"]
    for _ in range(12):
        await svc.tick(fetcher=plat_fetch, feeder=plat_feed)
        if (await client.get(f"{R}/runs/{rid}", headers=OPS)).json()["run"]["status"] in ("done", "failed"):
            break
    return rid, (await client.get(f"{R}/runs/{rid}?status=", headers=OPS)).json()


async def test_it_reads_a_platforms_recent_articles_and_researches_the_companies_they_announce(
    client, maker, workspace, coverage
):
    rid, got = await _run_coverage(client)
    run = got["run"]
    assert (
        run["status"] == "done" and run["articles_read"] == 2 and run["companies_found"] == 2
    )  # the 60-day-old article is out of range; a name the article never mentions is dropped
    farmly = [f for f in got["items"] if f["domain"] == "farmly.example"]
    mail = next(f for f in farmly if f["email"] == "hello@farmly.example")
    assert (mail["outlet"], mail["contact_name"], mail["article_url"], mail["article_title"]) == (
        "Farmly",
        "Fiona Farm",
        ART_A,
        "Farmly raises seed round",
    )
    assert (mail["one_liner"], mail["announced"]) == ("Payments for small farms", "Raised a seed round") and mail[
        "email_source"
    ] == "https://farmly.example/contact"
    lead = next(f for f in got["items"] if f["outlet"] == "NoSite Labs")
    assert (
        lead["domain"] == "" and "no website" in lead["note"].lower() and lead["article_url"] == ART_C
    )  # still a lead, never a guessed website
    assert not any("investor" in (f["domain"] or "") or f["outlet"] == "Ghost Corp" for f in got["items"])
    out = (await client.post(f"{R}/runs/{rid}/approve", headers=OPS, json={})).json()
    assert out["contacts_added"] == 2
    async with maker() as s:
        rows = {
            p.company: p
            for p in (await s.execute(select(Prospect).where(Prospect.source == "Africa tech news"))).scalars()
        }
    f = rows["Farmly"]
    assert (
        f.status == "ready"
        and f.one_liner == "Payments for small farms"
        and f.source_page == ART_A
        and f.sources["announcement"] == ART_A
    )
    assert (
        "Featured on techplat.example: Farmly raises seed round" in f.notes and f.contact_name == "Fiona Farm"
    )  # the personal line can now use what they announced
    assert rows["NoSite Labs"].status == "needs_contact" and rows["NoSite Labs"].email is None


async def test_companies_already_in_the_list_are_not_researched_again_and_the_cap_counts_new_ones(
    client, maker, workspace, coverage
):
    async with maker() as s:
        s.add(Prospect(key="farmly.example|farmly", company="Farmly", domain="farmly.example", status="needs_contact"))
        await s.commit()
    _, got = await _run_coverage(client, max_sites=1)
    assert got["run"]["companies_found"] == 1 and not any(
        f["domain"] == "farmly.example" for f in got["items"]
    )  # Farmly is already ours; the one new company is NoSite Labs


async def test_a_platform_without_a_feed_is_read_from_its_article_links_and_an_unreadable_one_is_explained(
    client, workspace, coverage
):
    page = svc.parse_page(
        PLAT + "/",
        f'<a href="{ART_A}">Farmly raises</a><a href="{PLAT}/category/startups">Startups</a><a href="{PLAT}/about">About</a><a href="https://other.example/some-long-slug-of-words-here">x</a>',
    )
    assert [r.url for r in svc.article_links(page)] == [ART_A]
    assert [r.title for r in svc.parse_feed(_feed())] == [
        "Farmly raises seed round",
        "Old company raises",
        "NoSite Labs launches",
    ]
    assert (
        svc.company_site(
            "Farmly", "techplat.example", [("https://farmly.co/x", "Farmly"), ("https://twitter.com/farmly", "")]
        )
        == "https://farmly.co"
    )  # from the article's own links, never guessed
    assert svc.company_site("Zzzz Corp", "techplat.example", [("https://farmly.co/x", "see this")]) == ""

    async def no_feed(url):
        raise svc.Unreadable("404")

    async def home_only(url):
        return (
            svc.parse_page(url, f'<a href="{ART_A}">Farmly raises</a>')
            if url == PLAT + "/"
            else svc.parse_page(url, "<p>x</p>")
        )

    assert [r.url for r in await svc.read_platform(PLAT + "/", days=30, fetcher=home_only, feeder=no_feed)] == [ART_A]
    with pytest.raises(svc.Unreadable, match="No recent articles"):
        await svc.read_platform(PLAT + "/", days=30, fetcher=plat_fetch, feeder=no_feed)


# ---------- automatic: repeat on a schedule, add what is certain ----------
async def test_an_automatic_run_adds_only_findings_with_a_published_email_and_the_schedule_repeats_it(
    client, maker, workspace, coverage
):
    r = await client.post(
        f"{R}/watches",
        headers=OPS,
        json={
            "name": "Africa tech news",
            "mode": "coverage",
            "seeds": [PLAT],
            "days": 30,
            "max_sites": 10,
            "every_hours": 24,
            "auto": True,
        },
    )
    assert r.status_code == 200, r.text
    wid = r.json()["id"]
    for _ in range(12):
        await svc.tick(fetcher=plat_fetch, feeder=plat_feed)
    runs = (await client.get(f"{R}/runs", headers=OPS)).json()["items"]
    assert len(runs) == 1 and runs[0]["status"] == "done" and runs[0]["auto"] is True and runs[0]["watch"] == wid
    async with maker() as s:
        rows = {
            p.company: p
            for p in (await s.execute(select(Prospect).where(Prospect.source == "Africa tech news"))).scalars()
        }
    assert (
        rows["Farmly"].status == "ready" and rows["Farmly"].email == "hello@farmly.example"
    )  # published on its own contact page
    assert "NoSite Labs" not in rows  # no address: left for a person, nothing invented
    assert await svc.autopilot() == 0  # not due again yet
    assert (await client.patch(f"{R}/watches/{wid}", headers=OPS, json={"enabled": False})).json()["enabled"] is False
    async with maker() as s:
        w = await s.get(svc.ResearchWatch, wid)
        w.last_run_at = utcnow() - timedelta(hours=30)
        w.enabled = True
        await s.commit()
    assert await svc.autopilot() == 1  # due: a fresh run starts by itself
    assert len((await client.get(f"{R}/runs", headers=OPS)).json()["items"]) == 2
    assert (await client.delete(f"{R}/watches/{wid}", headers=OPS)).json() == {"deleted": True}
    assert (await client.get(f"{R}/watches", headers=OPS)).json()["items"] == []


async def test_a_manual_run_still_waits_for_review(client, maker, workspace, coverage):
    _, got = await _run_coverage(client)
    assert got["run"]["auto"] is False and any(f["email"] for f in got["items"])
    async with maker() as s:
        assert not (await s.execute(select(Prospect).where(Prospect.source == "Africa tech news"))).scalars().all()
