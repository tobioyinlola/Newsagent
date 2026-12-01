"""Four more Canadian outlets (ids 101 to 104) and the media contacts for them, from the owner's Canada contacts sheet.

Only fills an outlet's contact when the team has not already set one, so running it (or the team editing first) never overwrites anything.
Automatic outreach stays off for these until the team switches it on for each outlet in Distribution."""

import sqlalchemy as sa

from alembic import op

revision = "0060"
down_revision = "0059"
branch_labels = None
depends_on = None

KEY = "distribution_fulfillment"
CONTACTS = {
    "101": {  # BetaKit
        "contact_name": "Joshua Scott",
        "contact_email": "josh.scott@betakit.com",
        "cc_emails": ["joshua.murray.scott@ryerson.ca", "isabelle.kirkwood@betakit.com", "meagan.simpson@betakit.com"],
    },
    "102": {"contact_name": "Abhinaya Prabhu", "contact_email": "abhinaya@techfundingnews.com", "cc_emails": []},  # Tech Funding News
    "103": {"contact_name": "Andrew Foote", "contact_email": "andrew.foote@cbc.ca", "cc_emails": []},  # CBC News
    "104": {"contact_name": "Lynn Greiner", "contact_email": "lgreiner@itworldcanada.com", "cc_emails": []},  # IT World Canada
}


def upgrade():
    settings = sa.table(
        "system_settings",
        sa.column("key", sa.String),
        sa.column("value", sa.JSON),
        sa.column("updated_by", sa.String),
        sa.column("updated_at", sa.DateTime(timezone=True)),
    )
    bind = op.get_bind()
    row = bind.execute(sa.select(settings.c.value).where(settings.c.key == KEY)).first()
    value = dict(row[0] or {}) if row else {}
    outlets = dict(value.get("outlets") or {})
    changed = False
    for oid, contact in CONTACTS.items():
        have = dict(outlets.get(oid) or {})
        if have.get("contact_email"):
            continue  # the team already set this one
        # no picture or logo promise is made for them until the team confirms each publisher's policy
        outlets[oid] = {"accepts_logo": False, "accepts_images": False, **have, **contact}
        changed = True
    if not changed:
        return
    value["outlets"] = outlets
    now = sa.func.now()
    if row is None:
        bind.execute(sa.insert(settings).values(key=KEY, value=value, updated_by="migration 0060", updated_at=now))
    else:
        bind.execute(sa.update(settings).where(settings.c.key == KEY).values(value=value, updated_by="migration 0060", updated_at=now))


def downgrade():
    pass  # the contacts are data the team may have edited since; they are left in place
