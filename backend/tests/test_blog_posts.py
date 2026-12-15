"""Articles written on the case studies side of the back office: drafts stay private, published ones reach the public."""

from tests.conftest import OPS


async def test_articles_are_drafted_published_and_taken_down(client, workspace):
    pid = (await client.post("/v1/admin/blog-posts", headers=OPS)).json()["id"]
    assert (await client.get("/v1/public/blog-posts")).json() == []
    early = await client.post(f"/v1/admin/blog-posts/{pid}/publish", headers=OPS)
    assert early.status_code == 422 and "a title" in early.json()["detail"]
    saved = await client.put(
        f"/v1/admin/blog-posts/{pid}",
        headers=OPS,
        json={
            "title": "How to pitch a journalist",
            "excerpt": "Short guide.",
            "category": "Knowledge Base",
            "cover": "dark",
            "body": "## Start\n\nHello there.\n\n- one\n- two",
        },
    )
    assert saved.status_code == 200, saved.text
    assert (await client.get("/v1/public/blog-posts/how-to-pitch-a-journalist")).status_code == 404
    pub = await client.post(f"/v1/admin/blog-posts/{pid}/publish", headers=OPS)
    assert pub.status_code == 200 and pub.json()["slug"] == "how-to-pitch-a-journalist"
    cards = (await client.get("/v1/public/blog-posts")).json()
    assert (
        [c["title"] for c in cards] == ["How to pitch a journalist"]
        and cards[0]["category"] == "Knowledge Base"
        and "body" not in cards[0]
    )
    assert (await client.get("/v1/public/blog-posts/how-to-pitch-a-journalist")).json()["body"].startswith("## Start")
    await client.post(f"/v1/admin/blog-posts/{pid}/unpublish", headers=OPS)
    assert (await client.get("/v1/public/blog-posts")).json() == []
    assert (await client.delete(f"/v1/admin/blog-posts/{pid}", headers=OPS)).json() == {"ok": True}


async def test_bad_values_are_refused_and_titles_that_clash_get_their_own_address(client, workspace):
    a = (await client.post("/v1/admin/blog-posts", headers=OPS)).json()["id"]
    b = (await client.post("/v1/admin/blog-posts", headers=OPS)).json()["id"]
    assert (
        await client.put(f"/v1/admin/blog-posts/{a}", headers=OPS, json={"title": "x", "category": "News"})
    ).status_code == 422
    for i in (a, b):
        await client.put(
            f"/v1/admin/blog-posts/{i}", headers=OPS, json={"title": "Same title", "excerpt": "e", "body": "text"}
        )
    s1 = (await client.post(f"/v1/admin/blog-posts/{a}/publish", headers=OPS)).json()["slug"]
    s2 = (await client.post(f"/v1/admin/blog-posts/{b}/publish", headers=OPS)).json()["slug"]
    assert s1 == "same-title" and s2 == "same-title-2"
    assert (await client.get("/v1/admin/blog-posts")).status_code in (401, 403)
