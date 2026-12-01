"""The inbox-friendly wording replaces only the built-in templates, never ones the team edited."""

import importlib.util
from datetime import UTC, datetime
from pathlib import Path
from unittest.mock import patch

import sqlalchemy as sa

from app.services import outreach


def load():
    path = Path(__file__).parents[1] / "alembic/versions/0065_outreach_inbox_wording.py"
    spec = importlib.util.spec_from_file_location("outreach_wording_migration", path)
    migration = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(migration)
    return migration


def table():
    engine = sa.create_engine("sqlite://")
    metadata = sa.MetaData()
    settings = sa.Table("system_settings", metadata, sa.Column("key", sa.String, primary_key=True), sa.Column("value", sa.JSON), sa.Column("updated_by", sa.String), sa.Column("updated_at", sa.DateTime))
    metadata.create_all(engine)
    return engine, settings


def test_the_new_wording_matches_the_built_in_templates():
    m = load()
    for t in outreach.DEFAULT_TEMPLATES:
        assert m.NEW[t["id"]] == (t["subject"], t["body"])
    assert "reply STOP" in outreach.FOOTER_OPT_OUT


def test_only_untouched_built_in_templates_are_replaced():
    m = load()
    engine, settings = table()
    with engine.begin() as db, patch.object(m.op, "get_bind", return_value=db):
        saved = {"sender_name": "Ada", "default_template": "intro", "templates": [
            {"id": "intro", "name": "Friendly introduction", "subject": m.OLD["intro"][0], "body": m.OLD["intro"][1]},
            {"id": "rates", "name": "Short rates enquiry", "subject": m.OLD["rates"][0], "body": m.OLD["rates"][1] + "\nP.S. ours"},  # the team added a line
            {"id": "mine", "name": "Mine", "subject": "Hello", "body": "Custom"},
        ]}
        db.execute(settings.insert().values(key=m.KEY, value=saved, updated_at=datetime.now(UTC)))
        m.upgrade()
        got = db.execute(sa.select(settings.c.value).where(settings.c.key == m.KEY)).scalar_one()
        by = {t["id"]: t for t in got["templates"]}
        assert (by["intro"]["subject"], by["intro"]["body"]) == m.NEW["intro"] and by["intro"]["name"] == "Friendly introduction"
        assert by["rates"]["body"].endswith("P.S. ours") and by["mine"]["body"] == "Custom"  # edited ones are untouched
        assert got["sender_name"] == "Ada" and got["default_template"] == "intro"
        m.upgrade()
        assert db.execute(sa.select(settings.c.value).where(settings.c.key == m.KEY)).scalar_one() == got  # safe to run again
    engine.dispose()


def test_nothing_saved_means_nothing_to_change():
    m = load()
    engine, settings = table()
    with engine.begin() as db, patch.object(m.op, "get_bind", return_value=db):
        m.upgrade()
        assert db.execute(sa.select(settings.c.value).where(settings.c.key == m.KEY)).first() is None
    engine.dispose()


# ---------- how the email looks ----------
def test_the_email_is_clean_business_html_with_a_signature_list_and_quiet_footer():
    cfg = outreach.OutreachConfig()
    values = {"contact_name": "Ada <b>", "outlet_name": "Techpoint Africa", "headline": "Acme & Sons <opens>", "summary": "s", "announcement": "a", "story": "Acme & Sons <opens>\n\nA second paragraph.", "assets": "", "reference": "r", "payment_summary": "", "sender_name": "Tolu", "sender_title": "Partnerships", "customer_name": "", "company_name": "Acme Foods"}
    _, _, text = outreach.render_template(cfg, "intro", values)
    html = outreach.to_html(text)
    assert "<ul" in html and html.count("<li") == 2  # the two things they are asked for are a list
    assert "<strong" in html and "Tolu" in html and "Partnerships, Cover Founder" in html  # a signature block
    assert "reply STOP" in html and "border-top" in html  # the opt-out line sits quietly at the bottom
    assert "<img" not in html and "<a " not in html and "<table" not in html and "<button" not in html  # nothing that looks like a mailing
    assert "&lt;b&gt;" in html and "<b>" not in html and "Acme &amp; Sons &lt;opens&gt;" in html  # everything typed is escaped


def test_the_plain_style_sends_no_html_at_all():
    assert outreach.html_for(outreach.OutreachConfig(style="plain"), "Hi\n\nBody") is None
    assert outreach.html_for(outreach.OutreachConfig(), "Hi\n\nBody")
