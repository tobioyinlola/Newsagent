"""Ghanaian outlets (ids 148 to 159) and their media contacts, from the owner's Ghana contacts sheet.

The sheet lists Citi FM twice (Citi FM, and Citi Fm/tv): it is one outlet here, the first person is the main contact and the second is
copied. Only fills an outlet's contact when the team has not already set one, so running it (or the team editing first) never overwrites
anything. Phone numbers in the sheet are not stored: outreach goes by email. Automatic outreach stays off for these until the team switches
it on for each outlet in Distribution."""

import sqlalchemy as sa

from alembic import op

revision = "0063"
down_revision = "0062"
branch_labels = None
depends_on = None

KEY = "distribution_fulfillment"


def c(name, email=None, *cc):
    out = {"contact_name": name}
    if email:
        out["contact_email"] = email
        out["cc_emails"] = list(cc)
    return out


CONTACTS = {
    "148": c("Edwin Kwakofi", "edwinkwakofi@gmail.com", "ellendapaah67@gmail.com"),  # Citi FM (+ Ellen Dapaah, Citi Fm/tv)
    "149": c("Winston Tackie", "tackiewinston@gmail.com"),  # Metro TV Ghana
    "150": c("Emmanuel Ayamga", "emmanuel.ayamga@pulse.com.gh"),  # Pulse Ghana
    "151": c("Joseph-Albert Kuuire", "joseph@technovagh.com"),  # Tech Nova
    "152": c("Nadia Mensah", "nadia@jbklutse.com"),  # JBKlutse
    "153": c("James Eshun", "daryl.setso@myjoyonline.com"),  # Joy News: the address in the sheet is in another name, worth checking
    "154": c("Bernard Yaw", "yawashiadey@gmail.com"),  # Business & Financial Times
    "155": c("Samuel Appiah"),  # TV Africa: no email in the sheet yet
    "156": c("Oyoe Quartey", "oyoe.quartey@adpugh.com"),  # GhanaWeb
    "157": c("George"),  # 1957 News: no email in the sheet yet
    "158": c("Samuel Dowuona"),  # Techgh24: no email in the sheet yet
    "159": c("Emmanuel Bruce", "emmanuel.bruce37@yahoo.com"),  # Daily Graphic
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
        bind.execute(sa.insert(settings).values(key=KEY, value=value, updated_by="migration 0063", updated_at=now))
    else:
        bind.execute(sa.update(settings).where(settings.c.key == KEY).values(value=value, updated_by="migration 0063", updated_at=now))


def downgrade():
    pass  # the contacts are data the team may have edited since; they are left in place
