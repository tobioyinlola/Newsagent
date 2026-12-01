"""The Ghana contacts rollout adds the outlets and contacts without overwriting anything the team already set."""

import importlib.util
from datetime import UTC, datetime
from pathlib import Path
from unittest.mock import patch

import sqlalchemy as sa

from app.routes.distribution import OUTLETS
from app.services.distribution_catalog import OutletConfig


def load():
    path = Path(__file__).parents[1] / "alembic/versions/0063_ghana_contacts.py"
    spec = importlib.util.spec_from_file_location("ghana_contacts_migration", path)
    migration = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(migration)
    return migration


def table():
    engine = sa.create_engine("sqlite://")
    metadata = sa.MetaData()
    settings = sa.Table("system_settings", metadata, sa.Column("key", sa.String, primary_key=True), sa.Column("value", sa.JSON), sa.Column("updated_by", sa.String), sa.Column("updated_at", sa.DateTime))
    metadata.create_all(engine)
    return engine, settings


def test_the_outlets_exist_filed_as_ghanaian_and_ghana_is_no_longer_unserved():
    m = load()
    assert set(m.CONTACTS) == {str(i) for i in range(148, 160)}
    assert all(OUTLETS[o]["country"] == "Ghana" and OUTLETS[o]["category"] == "Ghana News Channels" for o in m.CONTACTS)
    assert OUTLETS["148"]["name"] == "Citi FM" and OUTLETS["150"]["name"] == "Pulse Ghana" and OUTLETS["151"]["topic"] == "Technology"


def test_every_contact_passes_the_checks_the_back_office_applies():
    for oid, contact in load().CONTACTS.items():
        cfg = OutletConfig.model_validate({"credits": OUTLETS[oid]["credits"], **contact})
        assert len(cfg.cc_emails) == len(contact.get("cc_emails", [])) and not cfg.direct_access


def test_added_once_citi_is_one_outlet_and_the_teams_own_choice_stays():
    migration = load()
    got_c = migration.CONTACTS
    assert got_c["148"]["cc_emails"] == ["ellendapaah67@gmail.com"]
    assert all("contact_email" not in got_c[o] for o in ("155", "157", "158"))  # TV Africa, 1957 News and Techgh24 have no email yet
    engine, settings = table()
    with engine.begin() as db, patch.object(migration.op, "get_bind", return_value=db):
        mine = {"team_emails": ["sales@example.com"], "outlets": {"149": {"contact_email": "set.by.team@metro.example.com", "contact_name": "Set by the team"}, "5": {"credits": "9"}}}
        db.execute(settings.insert().values(key=migration.KEY, value=mine, updated_at=datetime.now(UTC)))
        migration.upgrade()
        got = db.execute(sa.select(settings.c.value).where(settings.c.key == migration.KEY)).scalar_one()
        assert got["team_emails"] == ["sales@example.com"] and got["outlets"]["5"] == {"credits": "9"}
        assert got["outlets"]["149"]["contact_email"] == "set.by.team@metro.example.com"
        assert got["outlets"]["159"]["contact_email"] == "emmanuel.bruce37@yahoo.com" and got["outlets"]["159"]["accepts_logo"] is False
        assert len([k for k in got["outlets"] if k not in ("5", "149")]) == 11
        migration.upgrade()
        assert db.execute(sa.select(settings.c.value).where(settings.c.key == migration.KEY)).scalar_one() == got
    engine.dispose()
