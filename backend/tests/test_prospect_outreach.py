# ruff: noqa: F811
"""Outreach to prospects: contacts typed or uploaded, templates with merge fields, and a campaign that sends from the connected Gmail."""

from datetime import timedelta

from sqlalchemy import select

from app.models import OutreachOptout, Prospect, ProspectSend
from app.models.base import utcnow
from app.services import outreach_inbound
from app.services import prospect_outreach as svc
from tests.conftest import OPS
from tests.test_outreach_gmail import ADDR, FakeGmailSmtp, _connect, google, no_route  # noqa: F401

P = "/v1/admin/prospect-outreach"
COPY = {"name": "Intro", "subject": "An idea for {{company}}", "body": "Hi {{first_name|there}},\n\nWe could put {{company}} in the news.\n\nBest,\n{{sender_name}}"}


async def _ready(client):
    """A connected mailbox and the company's postal address: everything a campaign needs."""
    assert (await _connect(client)).status_code == 200
    cfg = (await client.get("/v1/admin/outreach/config", headers=OPS)).json()
    cfg_in = {k: v for k, v in cfg.items() if k in {"templates", "default_template", "sender_name", "sender_title", "footer_address", "style", "copy_team", "copy_emails", "mode", "daily_cap", "reply_delay_minutes", "new_gap_minutes", "new_daily_cap", "send_cap_per_day", "ai_turn_limit", "paused", "auto_outreach", "policy"}}
    cfg_in["footer_address"] = "1 Main Street, Lagos"
    r = await client.put("/v1/admin/outreach/config", headers=OPS, json=cfg_in)
    assert r.status_code == 200, r.text


async def _contacts(client, rows, list_name="Press list"):
    r = await client.post(f"{P}/contacts", headers=OPS, json={"list_name": list_name, "contacts": rows})
    assert r.status_code == 200, r.text
    return r.json()


async def test_contacts_can_be_typed_or_uploaded_and_bad_rows_are_explained(client, maker, workspace):
    out = await _contacts(client, [{"email": "Ada@Acme.io", "name": "Ada Lovelace", "company": "Acme", "city": "Lagos"}, {"email": "nope"}, {"email": "careers@bolt.io"}, {"email": "ada@acme.io"}])
    assert (out["added"], out["invalid"], out["unusable"], out["already_had"]) == (1, 1, 1, 1)
    assert any("nope" in x for x in out["problems"])
    csv = "Full Name,E-mail,Company Name,Job title,Location\nJo Bell,jo@cedar.ai,Cedar,CEO,Accra\nBen Ray,ben@cedar.ai,Cedar,CTO,Accra\n"
    up = await client.post(f"{P}/contacts/upload?list_name=Africa%20news", headers={**OPS, "Content-Type": "text/csv"}, content=csv.encode())
    assert up.status_code == 200 and up.json()["added"] == 2  # two people at one company are kept apart
    async with maker() as s:
        rows = {p.email: p for p in (await s.execute(select(Prospect))).scalars()}
    assert rows["ada@acme.io"].status == "ready" and rows["ada@acme.io"].email_source == "Provided by the team" and rows["ada@acme.io"].source == "Press list"
    assert rows["jo@cedar.ai"].contact_title == "CEO" and rows["jo@cedar.ai"].city == "Accra" and rows["jo@cedar.ai"].source == "Africa news"
    lists = (await client.get(f"{P}/lists", headers=OPS)).json()["items"]
    assert {(x["name"], x["ready"]) for x in lists} == {("Press list", 1), ("Africa news", 2)}
    assert (await client.post(f"{P}/contacts/upload", headers={**OPS, "Content-Type": "text/csv"}, content=b"name,company\nA,B\n")).status_code == 422  # no email column


async def test_templates_check_their_merge_fields_and_preview_with_a_real_contact(client, maker, workspace):
    bad = await client.post(f"{P}/templates", headers=OPS, json={**COPY, "body": "Hi {{nickname}}"})
    assert bad.status_code == 422 and "nickname" in bad.text
    ok = await client.post(f"{P}/templates", headers=OPS, json=COPY)
    assert ok.status_code == 200
    assert (await client.post(f"{P}/templates", headers=OPS, json=COPY)).status_code == 409  # the name is taken
    tid = ok.json()["id"]
    edited = await client.put(f"{P}/templates/{tid}", headers=OPS, json={**COPY, "subject": "New idea for {{company}}"})
    assert edited.json()["subject"] == "New idea for {{company}}"
    await _contacts(client, [{"email": "ada@acme.io", "name": "Ada Lovelace", "company": "Acme"}, {"email": "x@nobody.io", "company": "NoName"}])
    async with maker() as s:
        ada = (await s.execute(select(Prospect).where(Prospect.email == "ada@acme.io"))).scalar_one()
        anon = (await s.execute(select(Prospect).where(Prospect.email == "x@nobody.io"))).scalar_one()
    seen = (await client.post(f"{P}/preview", headers=OPS, json={"subject": COPY["subject"], "body": COPY["body"], "prospect_id": ada.id})).json()
    assert seen["subject"] == "An idea for Acme" and seen["body"].startswith("Hi Ada,") and "reply STOP" in seen["body"]
    blank = (await client.post(f"{P}/preview", headers=OPS, json={"subject": COPY["subject"], "body": COPY["body"], "prospect_id": anon.id})).json()
    assert blank["body"].startswith("Hi there,")  # nobody is greeted with "Hi ,"
    drafted = await client.post(f"{P}/templates/draft", headers=OPS, json={"brief": "Offer startups a news video and press distribution"})
    assert drafted.status_code == 200 and drafted.json()["subject"] and "{{first_name|there}}" in drafted.json()["body"]
    assert (await client.delete(f"{P}/templates/{tid}", headers=OPS)).status_code == 200


async def test_a_campaign_will_not_start_without_a_mailbox_and_a_postal_address(client, workspace, no_route):
    await _contacts(client, [{"email": "ada@acme.io", "company": "Acme"}])
    c = (await client.post(f"{P}/campaigns", headers=OPS, json={"name": "First", "subject": COPY["subject"], "body": COPY["body"]})).json()
    r = await client.post(f"{P}/campaigns/{c['id']}/start", headers=OPS)
    assert r.status_code == 409 and "Gmail" in r.json()["detail"]
    assert (await client.get(f"{P}/readiness", headers=OPS)).json()["blocker"]
    assert (await client.post(f"{P}/campaigns", headers=OPS, json={"name": "Bad", "subject": "Hi", "body": "{{who}}"})).status_code == 422


async def test_a_running_campaign_sends_a_few_at_a_time_through_gmail_and_picks_up_new_contacts(client, maker, workspace, no_route, google):
    await _ready(client)
    await _contacts(client, [{"email": "ada@acme.io", "name": "Ada Lovelace", "company": "Acme"}, {"email": "jo@cedar.ai", "name": "Jo Bell", "company": "Cedar"}, {"email": "ben@other.io", "company": "Other"}], "Press list")
    t = (await client.post(f"{P}/templates", headers=OPS, json=COPY)).json()
    c = (await client.post(f"{P}/campaigns", headers=OPS, json={"name": "Press", "template_id": t["id"], "source": "Press list", "daily_cap": 2, "gap_minutes": 5})).json()
    assert c["waiting"] == 3 and c["status"] == "draft"
    assert (await client.post(f"{P}/campaigns/{c['id']}/start", headers=OPS)).json()["status"] == "running"
    assert await svc.deliver_due() == 1  # one email a turn
    first = FakeGmailSmtp.sent[-1]
    assert first["to"] == "ada@acme.io" and first["subject"] == "An idea for Acme" and first["text"].startswith("Hi Ada,")
    assert "reply STOP" in first["text"] and "1 Main Street, Lagos" in first["text"]  # the way to stop and the postal address
    assert first["reply_to"].startswith("outreach.cf+") and "<mailto:" in first["headers"]["List-Unsubscribe"]
    assert await svc.deliver_due() == 0  # the gap has not passed
    async with maker() as s:  # time passes
        for x in (await s.execute(select(ProspectSend))).scalars():
            x.sent_at = utcnow() - timedelta(minutes=30)
        await s.commit()
    assert await svc.deliver_due() == 1
    async with maker() as s:  # the daily cap of 2 is reached
        for x in (await s.execute(select(ProspectSend))).scalars():
            x.sent_at = utcnow() - timedelta(minutes=30)
        await s.commit()
    assert await svc.deliver_due() == 0
    state = (await client.get(f"{P}/campaigns/{c['id']}", headers=OPS)).json()
    assert state["campaign"]["sent"] == 2 and state["campaign"]["waiting"] == 1 and state["campaign"]["sent_today"] == 2
    async with maker() as s:
        assert {p.company: p.status for p in (await s.execute(select(Prospect))).scalars()} == {"Acme": "contacted", "Cedar": "contacted", "Other": "ready"}
    # a contact added while it runs is picked up too, and nobody is ever written to twice
    await _contacts(client, [{"email": "new@late.io", "company": "Late"}], "Press list")
    assert (await client.get(f"{P}/campaigns/{c['id']}", headers=OPS)).json()["campaign"]["waiting"] == 2
    assert (await client.post(f"{P}/campaigns/{c['id']}/pause", headers=OPS)).json()["status"] == "paused"
    assert await svc.deliver_due() == 0
    assert (await client.post(f"{P}/campaigns/{c['id']}/stop", headers=OPS)).json()["status"] == "stopped"


async def test_a_reply_is_kept_and_stop_ends_all_contact(client, maker, workspace, no_route, google):
    await _ready(client)
    await _contacts(client, [{"email": "ada@acme.io", "company": "Acme"}, {"email": "jo@cedar.ai", "company": "Cedar"}])
    c = (await client.post(f"{P}/campaigns", headers=OPS, json={"name": "Press", "subject": COPY["subject"], "body": COPY["body"], "gap_minutes": 1})).json()
    await client.post(f"{P}/campaigns/{c['id']}/start", headers=OPS)
    await svc.deliver_due()
    async with maker() as s:
        send = (await s.execute(select(ProspectSend))).scalar_one()
        token, who = send.reply_token, send.email
    async with maker() as s:
        mail = outreach_inbound.InboundMail(to=[f"outreach.cf+{token}@gmail.com"], sender=who, subject="Re: An idea", text="Interesting, tell me more.", message_id="<r1@x>")
        assert (await outreach_inbound.receive(s, mail))["result"] == "prospect_reply"
        await s.commit()
    state = (await client.get(f"{P}/campaigns/{c['id']}", headers=OPS)).json()
    assert state["campaign"]["replied"] == 1 and state["items"][0]["reply"].startswith("Interesting")
    async with maker() as s:
        assert (await s.execute(select(Prospect.status).where(Prospect.email == who))).scalar_one() == "replied"
        mail = outreach_inbound.InboundMail(to=[f"outreach.cf+{token}@gmail.com"], sender=who, subject="Re: An idea", text="STOP", message_id="<r2@x>")
        assert (await outreach_inbound.receive(s, mail))["result"] == "prospect_stop"
        await s.commit()
    async with maker() as s:
        assert await s.get(OutreachOptout, who) is not None
        assert (await s.execute(select(Prospect.status).where(Prospect.email == who))).scalar_one() == "do_not_contact"
    again = await _contacts(client, [{"email": who, "company": "Again"}])
    assert again["already_had"] == 1  # and they can never be added back


async def test_only_the_marketing_team_can_use_it(client, workspace):
    for method, url in (("get", f"{P}/templates"), ("get", f"{P}/campaigns"), ("post", f"{P}/templates/draft")):
        r = await getattr(client, method)(url, headers={})
        assert r.status_code in (401, 403)
    assert (await client.post(f"{P}/contacts", headers=OPS, json={"contacts": []})).status_code == 422


async def test_the_personal_line_only_uses_what_we_know_and_is_cleaned(client, maker, workspace):
    for bad in ("See https://acme.io now", "Write to me at a@b.io", "They raised 5 million", "Great work!", "x" * 300, "{{company}}", "", None):
        assert svc.clean_line(bad) == ""
    assert svc.clean_line('  "I liked how Acme makes payments simpler for farms."  ') == "I liked how Acme makes payments simpler for farms."
    await _contacts(client, [{"email": "a@thin.io", "company": "Thin"}, {"email": "b@rich.io", "company": "Rich", "notes": "Runs a daily tech newsletter in Lagos"}])
    async with maker() as s:
        thin = (await s.execute(select(Prospect).where(Prospect.email == "a@thin.io"))).scalar_one()
        rich = (await s.execute(select(Prospect).where(Prospect.email == "b@rich.io"))).scalar_one()
    assert await svc.personal_line(thin, "angle") == ""  # a name and a company is nothing to go on: the agent is not even asked
    assert "newsletter" in await svc.personal_line(rich, "angle")
    seen = (await client.post(f"{P}/personal-preview", headers=OPS, json={"brief": "angle", "prospect_id": rich.id})).json()
    assert seen["line"] and seen["facts_used"]["team_notes"].startswith("Runs a daily") and seen["nothing_to_say"] is False
    assert (await client.post(f"{P}/personal-preview", headers=OPS, json={"prospect_id": thin.id})).json()["nothing_to_say"] is True


async def test_a_personalised_campaign_needs_the_field_and_puts_each_persons_line_in_their_email(client, maker, workspace, no_route, google, monkeypatch):
    await _ready(client)
    await _contacts(client, [{"email": "b@rich.io", "company": "Rich", "name": "Bo Rich", "notes": "Runs a daily tech newsletter"}, {"email": "a@thin.io", "company": "Thin", "name": "Al Thin"}])
    plain = {"name": "Warm", "subject": "Hello {{company}}", "body": "Hi {{first_name|there}},\n\nWe help.\n\nBest,\n{{sender_name}}"}
    no_field = await client.post(f"{P}/campaigns", headers=OPS, json={"name": "A", "subject": plain["subject"], "body": plain["body"], "personalise": True, "personal_brief": "news video"})
    assert no_field.status_code == 422 and "personal_line" in no_field.text
    body = plain["body"].replace("Hi {{first_name|there}},\n\n", "Hi {{first_name|there}},\n\n{{personal_line}}\n\n")
    c = (await client.post(f"{P}/campaigns", headers=OPS, json={"name": "B", "subject": plain["subject"], "body": body, "personalise": True, "personal_brief": "news video", "gap_minutes": 1})).json()
    assert c["personalise"] is True
    await client.post(f"{P}/campaigns/{c['id']}/start", headers=OPS)
    for _ in range(2):
        async with maker() as s:
            for x in (await s.execute(select(ProspectSend))).scalars():
                x.sent_at = utcnow() - timedelta(minutes=30)
            await s.commit()
        await svc.deliver_due()
    sent = {m["to"]: m["text"] for m in FakeGmailSmtp.sent}
    assert "newsletter" in sent["b@rich.io"].split("\n\n")[1]  # their own line, right after the greeting
    assert sent["a@thin.io"].startswith("Hi Al,\n\nWe help.")  # nothing real to say: no line and no gap
    state = (await client.get(f"{P}/campaigns/{c['id']}", headers=OPS)).json()
    assert {i["email"]: bool(i["personal_line"]) for i in state["items"]} == {"b@rich.io": True, "a@thin.io": False}

    async def boom(*a, **k):
        raise RuntimeError("model down")

    monkeypatch.setattr("app.integrations.llm.mock.MockScriptLLM.write_personal_line", boom)
    await _contacts(client, [{"email": "c@late.io", "company": "Late", "notes": "Makes things"}])
    async with maker() as s:
        for x in (await s.execute(select(ProspectSend))).scalars():
            x.sent_at = utcnow() - timedelta(minutes=30)
        await s.commit()
    assert await svc.deliver_due() == 1  # the agent failing never stops the email going out
    assert FakeGmailSmtp.sent[-1]["to"] == "c@late.io" and "{{" not in FakeGmailSmtp.sent[-1]["text"]
