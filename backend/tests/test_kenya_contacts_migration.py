"""The Kenya contacts rollout adds outlets and contacts, and only ever adds to the two outlets that already existed."""

import importlib.util
from datetime import UTC, datetime
from pathlib import Path
from unittest.mock import patch

import sqlalchemy as sa

from app.routes.distribution import OUTLETS
from app.services.distribution_catalog import OutletConfig


def load():
    path = Path(__file__).parents[1] / "alembic/versions/0062_kenya_contacts.py"
    spec = importlib.util.spec_from_file_location("kenya_contacts_migration", path)
    migration = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(migration)
    return migration


def table():
    engine = sa.create_engine("sqlite://")
    metadata = sa.MetaData()
    settings = sa.Table("system_settings", metadata, sa.Column("key", sa.String, primary_key=True), sa.Column("value", sa.JSON), sa.Column("updated_by", sa.String), sa.Column("updated_at", sa.DateTime))
    metadata.create_all(engine)
    return engine, settings


def test_the_outlets_exist_and_are_filed_as_kenyan():
    m = load()
    new = [oid for oid in m.CONTACTS if oid not in m.EXISTING]
    assert sorted(new, key=int) == [str(i) for i in range(133, 148)]
    for oid in new:
        o = OUTLETS[oid]
        assert o["country"] == ("United States" if oid == "147" else "Kenya")
        assert o["category"] == ("US News Channels" if oid == "147" else "Kenya News Channels")
    assert OUTLETS["53"]["name"] == "Daily Nation" and OUTLETS["5"]["name"] == "Tech Cabal" and OUTLETS["137"]["name"] == "Citizen Digital"


def test_every_contact_passes_the_checks_the_back_office_applies():
    for oid, contact in load().CONTACTS.items():
        cfg = OutletConfig.model_validate({"credits": OUTLETS[oid]["credits"], **contact})
        assert len(cfg.cc_emails) == len(contact["cc_emails"]) and not cfg.direct_access


def test_new_outlets_are_filled_once_and_existing_ones_only_ever_gain_people():
    migration = load()
    engine, settings = table()
    with engine.begin() as db, patch.object(migration.op, "get_bind", return_value=db):
        mine = {"team_emails": ["sales@example.com"], "outlets": {
            "133": {"contact_email": "set.by.team@techmoran.example.com", "contact_name": "Set by the team"},
            "53": {"credits": "30", "contact_email": "desk@nation.example.com", "contact_name": "Desk", "cc_emails": ["aolingo@nation.co.ke"], "accepts_logo": True},
        }}
        db.execute(settings.insert().values(key=migration.KEY, value=mine, updated_at=datetime.now(UTC)))
        migration.upgrade()
        got = db.execute(sa.select(settings.c.value).where(settings.c.key == migration.KEY)).scalar_one()["outlets"]
        assert got["133"]["contact_email"] == "set.by.team@techmoran.example.com"  # the team's choice stays
        assert got["134"]["contact_email"] == "nickcanali@gmail.com" and got["134"]["accepts_images"] is False
        nation = got["53"]  # Daily Nation: nothing replaced, the others are added as copies
        assert nation["contact_email"] == "desk@nation.example.com" and nation["credits"] == "30" and nation["accepts_logo"] is True
        assert nation["cc_emails"] == ["aolingo@nation.co.ke", "nyesther99@gmail.com", "neviltuk@yahoo.com", "olingo9@gmail.com"]
        cabal = got["5"]  # Tech Cabal had no settings: the contact becomes the main one, with no promise about pictures
        assert cabal["contact_email"] == "kenn@bigcabal.com" and cabal["accepts_logo"] is False and cabal["accepts_images"] is False
        migration.upgrade()
        assert db.execute(sa.select(settings.c.value).where(settings.c.key == migration.KEY)).scalar_one()["outlets"] == got  # safe to run again
    engine.dispose()
