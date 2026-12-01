"""The Uganda contacts rollout adds the outlets and contacts without overwriting anything the team already set."""

import importlib.util
from datetime import UTC, datetime
from pathlib import Path
from unittest.mock import patch

import sqlalchemy as sa

from app.routes.distribution import OUTLETS
from app.services.distribution_catalog import OutletConfig


def load():
    path = Path(__file__).parents[1] / "alembic/versions/0061_uganda_contacts.py"
    spec = importlib.util.spec_from_file_location("uganda_contacts_migration", path)
    migration = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(migration)
    return migration


def table():
    engine = sa.create_engine("sqlite://")
    metadata = sa.MetaData()
    settings = sa.Table("system_settings", metadata, sa.Column("key", sa.String, primary_key=True), sa.Column("value", sa.JSON), sa.Column("updated_by", sa.String), sa.Column("updated_at", sa.DateTime))
    metadata.create_all(engine)
    return engine, settings


def test_the_outlets_exist_in_the_catalogue_filed_as_ugandan_and_every_contact_has_one():
    m = load()
    assert set(m.CONTACTS) == {str(i) for i in range(105, 133)}
    for oid in m.CONTACTS:
        o = OUTLETS[oid]
        assert o["country"] == ("United States" if oid == "132" else "Uganda")
        assert o["category"] == ("US News Channels" if oid == "132" else "Uganda News Channels")
    assert OUTLETS["105"]["name"] == "Capital FM" and OUTLETS["132"]["name"] == "The Wall Street Journal"
    assert OUTLETS["110"]["topic"] == "Technology"  # Tech Jaja


def test_every_contact_passes_the_checks_the_back_office_applies():
    for oid, contact in load().CONTACTS.items():
        cfg = OutletConfig.model_validate({"credits": OUTLETS[oid]["credits"], **contact})
        assert len(cfg.cc_emails) == len(contact.get("cc_emails", []))  # no repeats were dropped
        assert not cfg.direct_access  # automatic outreach stays off


def test_same_publication_rows_are_one_outlet_with_the_other_people_copied():
    got = load().CONTACTS
    assert got["117"]["cc_emails"] == ["piuskatunzi@gmail.com"] and got["126"]["cc_emails"] == ["hmukiibi@newvision.co.ug"]
    assert got["128"]["contact_name"] == "Andrew Mwenda" and "ronny.musoke@gmail.com" in got["128"]["cc_emails"]
    assert got["130"]["cc_emails"] == ["walyabusa@yahoo.com"]
    assert "contact_email" not in got["110"] and "contact_email" not in got["113"]  # Tech Jaja and Life TV have no email yet


def test_added_once_and_never_overwrites_the_teams_own_choice():
    migration = load()
    engine, settings = table()
    with engine.begin() as db, patch.object(migration.op, "get_bind", return_value=db):
        mine = {"team_emails": ["sales@example.com"], "outlets": {"105": {"contact_email": "set.by.team@capitalfm.example.com", "contact_name": "Set by the team"}, "5": {"credits": "9"}}}
        db.execute(settings.insert().values(key=migration.KEY, value=mine, updated_at=datetime.now(UTC)))
        migration.upgrade()
        got = db.execute(sa.select(settings.c.value).where(settings.c.key == migration.KEY)).scalar_one()
        assert got["team_emails"] == ["sales@example.com"] and got["outlets"]["5"] == {"credits": "9"}
        assert got["outlets"]["105"]["contact_email"] == "set.by.team@capitalfm.example.com"
        assert got["outlets"]["106"]["contact_email"] == "badrubaxterbillz@gmail.com" and got["outlets"]["106"]["accepts_logo"] is False
        assert len([k for k in got["outlets"] if k not in ("5", "105")]) == 27
        migration.upgrade()
        assert db.execute(sa.select(settings.c.value).where(settings.c.key == migration.KEY)).scalar_one() == got
    engine.dispose()
