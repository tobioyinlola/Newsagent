# ruff: noqa: F811
"""Case studies: the team writes and publishes them, the public sees only published ones, and marketing has access."""

from app.integrations import registry
from app.models import StaffMember, User
from app.services import rbac
from tests.conftest import OPS

PNG = (
    b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x06\x00\x00\x00\x1f\x15\xc4\x89"
    b"\x00\x00\x00\rIDATx\x9cc\xf8\xff\xff?\x00\x05\xfe\x02\xfe\xa7\x9a\xa0\xa0\x00\x00\x00\x00IEND\xaeB`\x82"
)


async def upload(client, cid, name="cover.png"):
    r = await client.post(f"/v1/admin/case-studies/{cid}/images", headers=OPS, json={"filename": name, "content_type": "image/png", "size_bytes": len(PNG)})
    assert r.status_code == 200, r.text
    body = r.json()
    await registry.get_storage().put(f"case-studies/{cid}/{body['image_id']}/upload.png", PNG, "image/png")
    c = await client.post(f"/v1/admin/case-studies/{cid}/images/confirm", headers=OPS, json={"image_id": body["image_id"]})
    assert c.status_code == 200, c.text
    return body["image_id"]


FULL = {
    "org_name": "Acme Farms", "industry": "Agritech", "country": "Nigeria", "title": "Acme Farms raised its seed round in the news",
    "summary": "How Acme Farms turned one announcement into coverage across three countries.",
    "challenge": "Nobody knew the company existed.", "solution": "A ten minute AI interview, a news video and distribution.",
    "outcome": "Coverage in 12 outlets.", "results": [{"value": "12", "label": "outlets published the story"}, {"value": "3x", "label": "more site visitors"}],
    "quote_text": "It felt like having a newsroom.", "quote_name": "Ada Obi", "quote_role": "CEO", "services": ["AI interview", "News video"],
}


async def test_the_team_writes_publishes_and_the_public_sees_only_published(client, workspace):
    cid = (await client.post("/v1/admin/case-studies", headers=OPS)).json()["id"]
    assert (await client.get("/v1/public/case-studies")).json() == []
    early = await client.post(f"/v1/admin/case-studies/{cid}/publish", headers=OPS)
    assert early.status_code == 422 and "cover picture" in early.json()["detail"]  # incomplete: not published
    cover = await upload(client, cid)
    logo = await upload(client, cid, "logo.png")
    saved = await client.put(f"/v1/admin/case-studies/{cid}", headers=OPS, json={**FULL, "cover_image_id": cover, "logo_image_id": logo, "gallery": [{"id": cover, "caption": "On the farm"}]})
    assert saved.status_code == 200, saved.text
    pub = await client.post(f"/v1/admin/case-studies/{cid}/publish", headers=OPS)
    assert pub.status_code == 200 and pub.json()["slug"] == "acme-farms-raised-its-seed-round-in-the-news"
    cards = (await client.get("/v1/public/case-studies")).json()
    assert [c["title"] for c in cards] == [FULL["title"]] and cards[0]["results"][0]["value"] == "12" and cards[0]["cover_url"].endswith(cover)
    page = (await client.get(f"/v1/public/case-studies/{pub.json()['slug']}")).json()
    assert page["challenge"] and page["quote"]["name"] == "Ada Obi" and page["gallery"][0]["caption"] == "On the farm"
    img = await client.get(page["cover_url"], follow_redirects=False)
    assert img.status_code == 302
    assert FULL["summary"] in (await client.get(f"/v1/public/case-studies/{pub.json()['slug']}/preview")).text
    sitemap = (await client.get("/v1/public/sitemap.xml")).text
    assert "/case-studies/acme-farms-raised-its-seed-round-in-the-news</loc>" in sitemap and "/case-studies</loc>" in sitemap
    await client.post(f"/v1/admin/case-studies/{cid}/unpublish", headers=OPS)  # taken down: gone from the public
    assert (await client.get("/v1/public/case-studies")).json() == []
    assert (await client.get(f"/v1/public/case-studies/{pub.json()['slug']}")).status_code == 404


async def test_pictures_and_addresses_are_checked(client, workspace):
    cid = (await client.post("/v1/admin/case-studies", headers=OPS)).json()["id"]
    other = (await client.post("/v1/admin/case-studies", headers=OPS)).json()["id"]
    foreign = await upload(client, other)
    bad = await client.put(f"/v1/admin/case-studies/{cid}", headers=OPS, json={**FULL, "cover_image_id": foreign})
    assert bad.status_code == 422  # another case study's picture
    assert (await client.put(f"/v1/admin/case-studies/{cid}", headers=OPS, json={**FULL, "video_url": "javascript:alert(1)"})).status_code == 422
    assert (await client.put(f"/v1/admin/case-studies/{cid}", headers=OPS, json={**FULL, "results": [{"value": "1", "label": "x"}] * 5})).status_code == 422
    bad_png = await client.post(f"/v1/admin/case-studies/{cid}/images", headers=OPS, json={"filename": "x.png", "content_type": "image/png", "size_bytes": 5})
    await registry.get_storage().put(f"case-studies/{cid}/{bad_png.json()['image_id']}/upload.png", b"nope!", "image/png")
    assert (await client.post(f"/v1/admin/case-studies/{cid}/images/confirm", headers=OPS, json={"image_id": bad_png.json()["image_id"]})).status_code == 422


async def test_the_marketing_role_can_manage_case_studies_but_not_money_or_settings(client, workspace, maker):
    perms = rbac.ROLE_BY_KEY["marketing"].permissions
    assert {"casestudies.manage", "marketing.manage", "marketing.view"} <= perms
    assert not perms & {"finance.view", "finance.manage", "settings.manage", "team.manage", "audit.view", "customers.manage"}
    assert "casestudies.manage" in rbac.ROLE_BY_KEY["content"].permissions and "casestudies.manage" in rbac.ALL
    assert "casestudies.manage" not in rbac.ROLE_BY_KEY["support"].permissions
    async with maker() as s:
        s.add(User(email="mk@example.com", workspace_id=workspace))
        s.add(StaffMember(email="mk@example.com", name="Mo", role="marketing", permissions=sorted(perms), status="active", workspace_id=workspace, invited_by="ops@example.com"))
        await s.commit()
    support = rbac.ROLE_BY_KEY["support"].permissions
    async with maker() as s:
        s.add(User(email="sup@example.com", workspace_id=workspace))
        s.add(StaffMember(email="sup@example.com", name="Su", role="support", permissions=sorted(support), status="active", workspace_id=workspace, invited_by="ops@example.com"))
        await s.commit()
    assert (await client.get("/v1/admin/case-studies", headers={"Authorization": "Bearer dev:sup@example.com"})).status_code == 403  # support has no case-study access
    assert (await client.get("/v1/admin/case-studies", headers={"Authorization": "Bearer dev:mk@example.com"})).status_code == 200
    assert (await client.get("/v1/admin/case-studies", headers={"Authorization": "Bearer dev:owner@acme.test"})).status_code in (401, 403)


async def test_deleting_removes_it(client, workspace):
    cid = (await client.post("/v1/admin/case-studies", headers=OPS)).json()["id"]
    assert (await client.delete(f"/v1/admin/case-studies/{cid}", headers=OPS)).status_code == 200
    assert (await client.get(f"/v1/admin/case-studies/{cid}", headers=OPS)).status_code == 404
