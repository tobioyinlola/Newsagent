"""Prospects: a CSV is loaded, cleaned and kept with a source for every detail."""

from sqlalchemy import select

from app.models import MarketingSuppression, Prospect
from tests.conftest import OPS, OWNER

HEAD = "accelerator,batch,startup,website,domain,one_liner,sector,region,country,status,email,contact_name,contact_title,contact_kind,email_source_page,mail_server_ok,directory_page\n"
CSV = HEAD + "\n".join(
    [
        "Y Combinator,W24,Acme,https://acme.com,acme.com,Does things,Fintech,us,,researched,hello@acme.com,,,general,https://acme.com/contact,yes,https://yc.com/acme",
        "Y Combinator,W24,Bolt,https://www.bolt.io,www.bolt.io,,,us,,researched,careers@bolt.io,,,general,https://bolt.io/careers,yes,https://yc.com/bolt",
        "Techstars,S23,Cedar,https://cedar.ai,cedar.ai,,,uk,,researched,jane@cedar.ai,Jane Doe,Founder,person,https://cedar.ai/about,,https://techstars.com/cedar",
        "Techstars,S23,Dead Co,https://dead.co,dead.co,,,eu,,dead,info@dead.co,,,general,https://dead.co,,https://techstars.com/dead",
        "Antler,,NoMail,https://nomail.com,nomail.com,,,africa,Nigeria,researched,,,,,,,https://antler.co/nomail",
        "Antler,,Twin,https://twin.com,twin.com,,,us,,researched,hello@acme.com,,,general,https://twin.com,,https://antler.co/twin",
        "Antler,,Pending,https://pending.com,pending.com,,,us,,researched,sales@pending.com,,,general,https://pending.com,,https://antler.co/pending",
        "Antler,,Acme,https://acme.com,acme.com,,,us,,researched,,,,,,,https://antler.co/acme",
        ",,,,,,,,,,,,,,,,",
    ]
)
H = {**OPS, "Content-Type": "text/csv"}


async def load(client, text=CSV):
    return await client.post("/v1/admin/prospects/import", headers=H, content=text.encode())


async def rows(maker):
    async with maker() as s:
        return {p.company: p for p in (await s.execute(select(Prospect))).scalars()}


async def test_a_list_is_loaded_cleaned_and_keeps_its_sources(client, maker, workspace):
    async with maker() as s:
        s.add(MarketingSuppression(email="sales@pending.com", reason="complaint"))
        await s.commit()
    r = await load(client)
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["rows"] == 9 and out["created"] == 7 and out["updated"] == 1 and out["skipped"] == 1
    assert out["unusable_emails"] == 1 and out["duplicate_emails_dropped"] == 1
    p = await rows(maker)
    assert p["Acme"].status == "ready" and p["Acme"].email == "hello@acme.com" and p["Acme"].source == "Y Combinator"
    assert p["Acme"].source_page == "https://yc.com/acme" and p["Acme"].email_source == "https://acme.com/contact"  # where it was listed, where the address is published
    assert p["Acme"].sources["also_listed_in"] == [{"source": "Antler", "page": "https://antler.co/acme"}]  # on two lists: both references kept
    assert p["Bolt"].status == "needs_contact" and p["Bolt"].email_kind == "unusable" and p["Bolt"].domain == "bolt.io"  # careers@ is never contactable
    assert p["Cedar"].email_kind == "person" and p["Cedar"].contact_name == "Jane Doe" and p["Cedar"].sources["contact_name"] == "https://cedar.ai/about"
    assert p["Dead Co"].status == "excluded" and "no longer operating" in p["Dead Co"].excluded_reason
    assert p["NoMail"].status == "needs_contact" and p["NoMail"].email is None and p["NoMail"].region == "africa"
    assert p["Twin"].email is None and "duplicate_email_dropped" in p["Twin"].flags  # an address belongs to one company
    assert p["Pending"].status == "excluded" and "do-not-email" in p["Pending"].excluded_reason


async def test_importing_again_adds_only_what_is_new_and_never_overwrites_the_team(client, maker, workspace):
    await load(client)
    first = await rows(maker)
    pid = first["NoMail"].id
    edit = await client.patch(f"/v1/admin/prospects/{pid}", headers=OPS, json={"email": "Ada@NoMail.com", "email_source": "https://nomail.com/contact", "contact_name": "Ada"})
    assert edit.status_code == 200 and edit.json()["status"] == "ready" and edit.json()["email"] == "ada@nomail.com"
    contacted = await client.patch(f"/v1/admin/prospects/{first['Acme'].id}", headers=OPS, json={"status": "contacted"})
    assert contacted.json()["status"] == "contacted"
    again = (await load(client, CSV + "\nTechstars,,Fresh,https://fresh.io,fresh.io,,,us,,researched,hi@fresh.io,,,general,https://fresh.io,,https://techstars.com/fresh")).json()
    assert again["created"] == 1 and again["updated"] == 0
    p = await rows(maker)
    assert p["NoMail"].email == "ada@nomail.com" and p["NoMail"].contact_name == "Ada" and p["NoMail"].status == "ready"  # the team's edit stands
    assert p["Acme"].status == "contacted"  # an import never moves a prospect that was already contacted
    assert len(p) == 8


async def test_every_address_needs_a_reference_and_a_valid_form(client, maker, workspace):
    await load(client)
    p = await rows(maker)
    bad = await client.patch(f"/v1/admin/prospects/{p['NoMail'].id}", headers=OPS, json={"email": "nonsense"})
    assert bad.status_code == 422
    nosrc = await client.patch(f"/v1/admin/prospects/{p['NoMail'].id}", headers=OPS, json={"email": "a@nomail.com"})
    assert nosrc.status_code == 422 and "page" in nosrc.json()["detail"]
    dup = await client.patch(f"/v1/admin/prospects/{p['NoMail'].id}", headers=OPS, json={"email": "hello@acme.com", "email_source": "https://x.com"})
    assert dup.status_code == 409
    removed = await client.patch(f"/v1/admin/prospects/{p['Acme'].id}", headers=OPS, json={"email": ""})
    assert removed.json()["email"] is None and removed.json()["status"] == "needs_contact"


async def test_listing_summary_export_and_who_may_use_them(client, maker, workspace):
    await load(client)
    s = (await client.get("/v1/admin/prospects/summary", headers=OPS)).json()
    assert s["total"] == 7 and s["by_status"]["ready"] == 3 and s["by_status"]["needs_contact"] == 3 and s["by_status"]["excluded"] == 1
    ready = (await client.get("/v1/admin/prospects?status=ready&limit=10", headers=OPS)).json()
    assert ready["total"] == 3 and {i["company"] for i in ready["items"]} == {"Acme", "Cedar", "Pending"}
    assert (await client.get("/v1/admin/prospects?q=cedar", headers=OPS)).json()["total"] == 1
    assert (await client.get("/v1/admin/prospects?region=africa", headers=OPS)).json()["items"][0]["company"] == "NoMail"
    csv_out = await client.get("/v1/admin/prospects/export.csv", headers=OPS)
    assert csv_out.status_code == 200 and "hello@acme.com" in csv_out.text and "careers@bolt.io" not in csv_out.text  # only the ready list by default
    assert "https://yc.com/acme" in csv_out.text  # every row keeps its source
    for call in (client.get("/v1/admin/prospects"), client.get("/v1/admin/prospects/summary")):
        assert (await call).status_code in (401, 403)
    assert (await client.get("/v1/admin/prospects", headers=OWNER)).status_code == 403  # a customer is not staff
    assert (await client.post("/v1/admin/prospects/import", headers={**OWNER, "Content-Type": "text/csv"}, content=b"x")).status_code == 403
    assert (await load(client, "")).status_code == 422
    assert (await load(client, "a,b\n1,2")).status_code == 422
