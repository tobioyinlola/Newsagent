"""Latest Stories: a finished video's page is published automatically, shown to the public without the media contact, and
the owner can take it down."""

from sqlalchemy import select

from app.models import Project, Workspace
from app.pipeline.queue import get_queue
from app.services import stories
from tests.conftest import OPS, OWNER
from tests.test_guided_flow import interviewed
from tests.test_live_interview import state


async def finished_story(client):
    pid = await interviewed(client)
    await client.post(f"/v1/projects/{pid}/interview/merge", headers=OWNER)
    script = (await client.get(f"/v1/projects/{pid}/script", headers=OWNER)).json()
    body = {k: script[k] for k in ("segments", "ticker_lines", "lower_thirds", "interview_questions")}
    body["confirmed_claims"] = [c["text"] for c in script["claim_flags"]]
    await client.put(f"/v1/projects/{pid}/script", json=body, headers=OWNER)
    assert (await client.post(f"/v1/projects/{pid}/script/approve", json={}, headers=OWNER)).status_code == 200
    await get_queue().drain()
    assert await state(client, pid) == "final_ready"
    return pid


def test_slugs_are_readable_ascii_and_unique_per_project():
    s = stories.make_slug("Onyeka & Sons Ltd Raises $100 Million — Naïve Café!", "Onyeka", "abcdef123")
    assert s == "onyeka-sons-ltd-raises-100-million-naive-cafe-abcdef"
    assert stories.make_slug("", "", "123456789") == "story-123456"
    long = stories.make_slug("word " * 60, "x", "abcdef123")
    assert len(long) <= 70 + 7 and not long.startswith("-") and long.endswith("-abcdef")


async def test_a_finished_video_is_published_automatically_and_shown_publicly(client, workspace, maker):
    pid = await finished_story(client)
    pub = (await client.get(f"/v1/projects/{pid}/publication", headers=OWNER)).json()
    assert pub["published"] and pub["path"].startswith("/latest-stories/") and pub["slug"].endswith(pid[:6])

    cards = (await client.get("/v1/public/stories")).json()  # no sign-in
    assert [c["slug"] for c in cards] == [pub["slug"]]
    assert cards[0]["title"] and cards[0]["thumbnail_url"] and cards[0]["duration_s"] is not None

    page = (await client.get(f"/v1/public/stories/{pub['slug']}")).json()
    assert page["video_url"] and page["sections"] and page["about"] and page["disclosure"]
    assert "contact" not in page and "email" not in str(page).lower().replace(
        "e-mail", ""
    )  # the media contact is never public


async def test_the_owner_can_take_the_story_down_and_put_it_back(client, workspace):
    pid = await finished_story(client)
    slug = (await client.get(f"/v1/projects/{pid}/publication", headers=OWNER)).json()["slug"]
    assert (
        await client.delete(f"/v1/projects/{pid}/publication", headers=OWNER)
    ).status_code == 405  # customers can't take it down
    down = (await client.delete(f"/v1/admin/projects/{pid}/publication", headers=OPS)).json()
    assert down["published"] is False and down["slug"] == slug
    assert (await client.get("/v1/public/stories")).json() == []
    assert (await client.get(f"/v1/public/stories/{slug}")).status_code == 404
    again = (await client.post(f"/v1/admin/projects/{pid}/publication", headers=OPS)).json()
    assert again["published"] and again["slug"] == slug  # the same address as before
    assert (await client.get(f"/v1/public/stories/{slug}")).status_code == 200


async def test_a_suspended_or_sharing_disabled_workspace_is_never_shown(client, workspace, maker):
    pid = await finished_story(client)
    slug = (await client.get(f"/v1/projects/{pid}/publication", headers=OWNER)).json()["slug"]
    async with maker() as s:
        ws = await s.get(Workspace, workspace)
        ws.share_disabled = True
        await s.commit()
    assert (await client.get("/v1/public/stories")).json() == []
    assert (await client.get(f"/v1/public/stories/{slug}")).status_code == 404


async def test_nobody_on_the_customer_side_can_change_a_story(client, workspace, maker):
    from app.models import User

    pid = await finished_story(client)
    async with maker() as s:
        ws = Workspace(name="Other")
        s.add(ws)
        await s.flush()
        s.add(User(email="other@example.com", workspace_id=ws.id))
        await s.commit()
    other = {"Authorization": "Bearer dev:other@example.com"}
    assert (await client.get(f"/v1/projects/{pid}/publication", headers=other)).status_code == 404
    for call in (client.post, client.delete):  # nobody on the customer side can change it
        assert (await call(f"/v1/projects/{pid}/publication", headers=other)).status_code == 405
    async with maker() as s:
        assert (await s.execute(select(Project).where(Project.id == pid))).scalar_one().published_at is not None


async def test_a_video_without_a_written_story_is_not_published(client, workspace, maker):
    from tests.helpers import make_final_ready

    pid = await make_final_ready(client)  # the original script-first flow has no press release
    pub = (await client.get(f"/v1/projects/{pid}/publication", headers=OWNER)).json()
    assert pub["published"] is False and pub["slug"] is None
    assert (await client.get("/v1/public/stories")).json() == []


async def test_link_previews_have_the_headline_summary_and_a_steady_cover_address(client, workspace):
    pid = await finished_story(client)
    slug = (await client.get(f"/v1/projects/{pid}/publication", headers=OWNER)).json()["slug"]
    card = (await client.get("/v1/public/stories")).json()[0]
    r = await client.get(f"/v1/public/stories/{slug}/preview")
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/html")
    assert f'property="og:url" content="http://localhost:5173/latest-stories/{slug}"' in r.text
    assert f'property="og:image" content="http://localhost:5173/v1/public/stories/{slug}/image"' in r.text
    assert 'name="twitter:card" content="summary_large_image"' in r.text
    for tag in (
        'property="og:image:width" content="1200"',
        'property="og:image:height" content="630"',
        'property="og:image:type" content="image/jpeg"',
        'property="og:image:alt"',
        'property="og:locale"',
        'name="description"',
        "article:published_time",
    ):
        assert tag in r.text, tag
    assert (
        await client.head(f"/v1/public/stories/{slug}/preview")
    ).status_code == 200  # some crawlers ask with HEAD first
    assert card["title"].replace("&", "&amp;").replace('"', "&quot;")[:20] in r.text
    img = await client.get(f"/v1/public/stories/{slug}/image")
    assert img.status_code == 302 and img.headers["location"]
    await client.delete(f"/v1/admin/projects/{pid}/publication", headers=OPS)  # taken down: no preview, no picture
    assert (await client.get(f"/v1/public/stories/{slug}/preview")).status_code == 404
    assert (await client.get(f"/v1/public/stories/{slug}/image")).status_code == 404


async def test_the_link_preview_picture_is_a_small_1200_by_630_jpeg(monkeypatch, tmp_path):
    import subprocess

    from app.routes import stories as routes

    src = tmp_path / "cover.png"  # a busy 1920x1080 picture, like a real cover
    subprocess.run(
        ["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "mandelbrot=size=1920x1080", "-frames:v", "1", str(src)],
        check=True,
    )
    data = src.read_bytes()
    assert len(data) > 300_000  # the original is too heavy for WhatsApp

    class Resp:
        content = data

        def raise_for_status(self):  # noqa: D401
            return None

    class Client:
        def __init__(self, *a, **k): ...
        async def __aenter__(self):
            return self

        async def __aexit__(self, *a):
            return None

        async def get(self, url):
            return Resp()

    monkeypatch.setattr(routes.httpx, "AsyncClient", Client)
    jpeg = await routes._social_jpeg("http://example.test/cover.png")
    assert jpeg is not None and jpeg[:2] == b"\xff\xd8" and len(jpeg) <= routes.SOCIAL_MAX_BYTES
    out = tmp_path / "out.jpg"
    out.write_bytes(jpeg)
    size = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "stream=width,height", "-of", "csv=p=0", str(out)],
        capture_output=True,
        text=True,
    ).stdout.strip()
    assert size == "1200,630"


async def test_the_sitemap_lists_public_pages_and_published_stories_only(client, workspace):
    r = await client.get("/v1/public/sitemap.xml")
    assert r.status_code == 200 and r.headers["content-type"].startswith("application/xml")
    assert "/press-distribution</loc>" in r.text and "/ai-newsroom</loc>" in r.text
    assert "/dashboard" not in r.text and "/login" not in r.text and "/admin" not in r.text

    pid = await finished_story(client)
    slug = (await client.get(f"/v1/projects/{pid}/publication", headers=OWNER)).json()["slug"]
    assert f"/latest-stories/{slug}</loc>" in (await client.get("/v1/public/sitemap.xml")).text

    await client.delete(f"/v1/admin/projects/{pid}/publication", headers=OPS)  # taken down: no longer offered to search engines
    assert slug not in (await client.get("/v1/public/sitemap.xml")).text


async def test_crawler_pages_carry_the_real_text_and_the_packages(client, maker):
    from tests.test_distribution_packages import add

    await add(maker, slug="open")
    home = await client.get("/v1/public/pages/home")
    assert home.status_code == 200 and "AI newsroom" in home.text and "<h1>" in home.text and 'rel="canonical"' in home.text
    dist = await client.get("/v1/public/pages/press-distribution")
    assert dist.status_code == 200 and "Ready-made media packages" in dist.text and "US$" in dist.text
    assert (await client.get("/v1/public/pages/dashboard")).status_code == 404


async def test_the_owner_can_switch_their_story_off_and_back_on_but_not_undo_a_team_takedown(client, workspace, maker):
    pid = await finished_story(client)
    first = (await client.get(f"/v1/projects/{pid}/publication", headers=OWNER)).json()
    slug, when = first["slug"], first["published_at"]
    off = (await client.put(f"/v1/projects/{pid}/publication", headers=OWNER, json={"published": False})).json()
    assert off["published"] is False and off["can_resume"] is True and off["slug"] == slug
    assert (await client.get("/v1/public/stories")).json() == []
    assert (await client.get(f"/v1/public/stories/{slug}")).status_code == 404
    assert "/latest-stories/" + slug not in (await client.get("/v1/public/sitemap.xml")).text
    on = (await client.put(f"/v1/projects/{pid}/publication", headers=OWNER, json={"published": True})).json()
    assert on["published"] is True and on["can_resume"] is False and on["slug"] == slug and on["published_at"] == when  # same address, same date
    assert (await client.get(f"/v1/public/stories/{slug}")).status_code == 200
    # switching off twice, or on twice, is harmless
    assert (await client.put(f"/v1/projects/{pid}/publication", headers=OWNER, json={"published": True})).json()["published"] is True
    await client.put(f"/v1/projects/{pid}/publication", headers=OWNER, json={"published": False})
    # the team takes it down: the owner can no longer put it back
    await client.delete(f"/v1/admin/projects/{pid}/publication", headers=OPS)
    blocked = await client.put(f"/v1/projects/{pid}/publication", headers=OWNER, json={"published": True})
    assert blocked.status_code == 409 and (await client.get(f"/v1/public/stories/{slug}")).status_code == 404
    assert (await client.get(f"/v1/projects/{pid}/publication", headers=OWNER)).json()["can_resume"] is False
    assert (await client.post(f"/v1/admin/projects/{pid}/publication", headers=OPS)).json()["published"] is True  # the team can
    # someone else's project is not theirs to touch
    async with maker() as s:
        from app.models import User, Workspace

        ws = Workspace(name="Other")
        s.add(ws)
        await s.flush()
        s.add(User(email="other@example.com", workspace_id=ws.id))
        await s.commit()
    other = {"Authorization": "Bearer dev:other@example.com"}
    assert (await client.put(f"/v1/projects/{pid}/publication", headers=other, json={"published": False})).status_code == 404
