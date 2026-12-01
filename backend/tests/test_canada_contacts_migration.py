"""The Canada contacts rollout adds contacts without overwriting anything the team already set."""

import importlib.util
from datetime import UTC, datetime
from pathlib import Path
from unittest.mock import patch

import sqlalchemy as sa

from app.routes.distribution import OUTLETS


def load():
    path = Path(__file__).parents[1] / "alembic/versions/0060_canada_contacts.py"
    spec = importlib.util.spec_from_file_location("canada_contacts_migration", path)
    migration = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(migration)
    return migration


def table():
    engine = sa.create_engine("sqlite://")
    metadata = sa.MetaData()
    settings = sa.Table("system_settings", metadata, sa.Column("key", sa.String, primary_key=True), sa.Column("value", sa.JSON), sa.Column("updated_by", sa.String), sa.Column("updated_at", sa.DateTime))
    metadata.create_all(engine)
    return engine, settings


def test_the_four_outlets_exist_in_the_catalogue_and_the_contacts_point_at_them():
    migration = load()
    assert {oid: OUTLETS[oid]["name"] for oid in migration.CONTACTS} == {"101": "BetaKit", "102": "Tech Funding News", "103": "CBC News", "104": "IT World Canada"}
    assert all(OUTLETS[oid]["country"] == "Canada" and OUTLETS[oid]["category"] == "Canada News Channels" for oid in migration.CONTACTS)


def test_contacts_are_added_once_and_never_overwrite_what_the_team_set():
    migration = load()
    engine, settings = table()
    with engine.begin() as db, patch.object(migration.op, "get_bind", return_value=db):
        mine = {"team_emails": ["sales@example.com"], "outlets": {"101": {"contact_email": "someone.else@betakit.com", "contact_name": "Set by the team"}, "5": {"credits": "9"}}}
        db.execute(settings.insert().values(key=migration.KEY, value=mine, updated_at=datetime.now(UTC)))
        migration.upgrade()
        got = db.execute(sa.select(settings.c.value).where(settings.c.key == migration.KEY)).scalar_one()
        assert got["team_emails"] == ["sales@example.com"] and got["outlets"]["5"] == {"credits": "9"}
        assert got["outlets"]["101"]["contact_email"] == "someone.else@betakit.com"  # the team's own choice stays
        assert got["outlets"]["102"]["contact_email"] == "abhinaya@techfundingnews.com" and got["outlets"]["102"]["contact_name"] == "Abhinaya Prabhu"
        assert got["outlets"]["103"]["contact_email"] == "andrew.foote@cbc.ca" and got["outlets"]["104"]["contact_email"] == "lgreiner@itworldcanada.com"
        assert got["outlets"]["102"]["accepts_logo"] is False and got["outlets"]["102"]["accepts_images"] is False  # nothing promised to the outlet yet
        migration.upgrade()  # safe to run again
        assert db.execute(sa.select(settings.c.value).where(settings.c.key == migration.KEY)).scalar_one() == got
    engine.dispose()


def test_a_fresh_install_gets_all_four_with_betakits_other_contacts_copied():
    migration = load()
    engine, settings = table()
    with engine.begin() as db, patch.object(migration.op, "get_bind", return_value=db):
        migration.upgrade()
        got = db.execute(sa.select(settings.c.value).where(settings.c.key == migration.KEY)).scalar_one()
        beta = got["outlets"]["101"]
        assert beta["contact_name"] == "Joshua Scott" and beta["contact_email"] == "josh.scott@betakit.com"
        assert beta["cc_emails"] == ["joshua.murray.scott@ryerson.ca", "isabelle.kirkwood@betakit.com", "meagan.simpson@betakit.com"]
        assert set(got["outlets"]) == {"101", "102", "103", "104"}
    engine.dispose()


def test_every_contact_passes_the_same_checks_the_back_office_applies():
    from app.services.distribution_catalog import OutletConfig

    for oid, contact in load().CONTACTS.items():
        cfg = OutletConfig.model_validate({"credits": OUTLETS[oid]["credits"], **contact})
        assert str(cfg.contact_email) == contact["contact_email"] and len(cfg.cc_emails) == len(contact["cc_emails"])
