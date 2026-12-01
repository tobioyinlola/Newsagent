"""The Nigeria contacts rollout: sixteen existing outlets only ever gain people, twelve new outlets are added."""

import importlib.util
from datetime import UTC, datetime
from pathlib import Path
from unittest.mock import patch

import sqlalchemy as sa

from app.routes.distribution import OUTLETS
from app.services.distribution_catalog import OutletConfig


def load():
    path = Path(__file__).parents[1] / "alembic/versions/0064_nigeria_contacts.py"
    spec = importlib.util.spec_from_file_location("nigeria_contacts_migration", path)
    migration = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(migration)
    return migration


def table():
    engine = sa.create_engine("sqlite://")
    metadata = sa.MetaData()
    settings = sa.Table("system_settings", metadata, sa.Column("key", sa.String, primary_key=True), sa.Column("value", sa.JSON), sa.Column("updated_by", sa.String), sa.Column("updated_at", sa.DateTime))
    metadata.create_all(engine)
    return engine, settings


def test_existing_outlets_are_the_right_ones_and_new_ones_are_filed_as_nigerian():
    m = load()
    names = {oid: OUTLETS[oid]["name"] for oid in m.EXISTING}
    assert names == {"2": "Techpoint Africa", "35": "Premium Times", "5": "Tech Cabal", "4": "Tech Next", "6": "Techeconomy", "32": "Daily Post", "33": "Business Day", "30": "Punch", "24": "Sun", "52": "The Daily Times", "27": "Vanguard", "49": "Leadership Newspaper", "29": "The Guardian", "31": "Daily Trust", "25": "New Telegraph", "36": "The Nation"}
    assert sorted(m.NEW, key=int) == [str(i) for i in range(160, 172)]
    assert all(OUTLETS[o]["country"] == "Nigeria" and OUTLETS[o]["category"] == "Nigeria News Channels" for o in m.NEW)
    assert OUTLETS["170"]["name"] == "Disrupt Africa" and OUTLETS["170"]["topic"] == "Technology" and OUTLETS["167"]["topic"] == "General News"


def test_every_contact_passes_the_checks_the_back_office_applies():
    for oid, contact in load().CONTACTS.items():
        cfg = OutletConfig.model_validate({"credits": OUTLETS[oid]["credits"], **contact})
        assert len(cfg.cc_emails) == len(contact.get("cc_emails", [])) and not cfg.direct_access


def test_existing_outlets_only_gain_people_and_new_ones_are_filled_once():
    migration = load()
    engine, settings = table()
    with engine.begin() as db, patch.object(migration.op, "get_bind", return_value=db):
        mine = {"team_emails": ["sales@example.com"], "outlets": {
            "30": {"credits": "130", "contact_email": "desk@punch.example.com", "contact_name": "Desk", "cc_emails": ["adekunlerasak@ymail.com"], "accepts_logo": True},
            "165": {"contact_email": "set.by.team@thecable.example.com", "contact_name": "Set by the team"},
        }}
        db.execute(settings.insert().values(key=migration.KEY, value=mine, updated_at=datetime.now(UTC)))
        migration.upgrade()
        got = db.execute(sa.select(settings.c.value).where(settings.c.key == migration.KEY)).scalar_one()["outlets"]
        punch = got["30"]  # nothing replaced; the address the team already copied is not repeated
        assert punch["contact_email"] == "desk@punch.example.com" and punch["credits"] == "130" and punch["accepts_logo"] is True and punch["cc_emails"] == ["adekunlerasak@ymail.com"]
        cabal = got["5"]  # no settings before: Victor is the main contact, the others are copied, nothing is promised about pictures
        assert cabal["contact_email"] == "victor.ekwealor.jnr@gmail.com" and cabal["cc_emails"] == ["banjo.noah@yahoo.com", "kenn@bigcabal.com"]
        assert cabal["accepts_logo"] is False and "credits" not in cabal  # no price or other setting is touched
        assert got["165"]["contact_email"] == "set.by.team@thecable.example.com"  # the team's choice stays
        assert got["166"]["contact_email"] == "ridadeola@gmail.com" and got["166"]["accepts_images"] is False
        assert got["2"]["cc_emails"] == ["bovkolawole@gmail.com", "chimgozirim@techpoint.africa"] and got["4"]["cc_emails"] == ["david@technext.ng"]
        assert "contact_email" not in got["162"] and got["162"]["contact_name"] == "Ugo Onwuaso"
        migration.upgrade()
        assert db.execute(sa.select(settings.c.value).where(settings.c.key == migration.KEY)).scalar_one()["outlets"] == got  # safe to run again
    engine.dispose()
