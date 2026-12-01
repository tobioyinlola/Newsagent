"""Ugandan outlets (ids 105 to 131), one US outlet (132) and their media contacts, from the owner's Uganda contacts sheet.

Where the sheet lists the same publication twice (The Observer, The New Vision, The Independent, Daily Monitor) it is one outlet here:
the first person is the main contact and the others are copied. Only fills an outlet's contact when the team has not already set one, so
running it (or the team editing first) never overwrites anything. Phone numbers in the sheet are not stored: outreach goes by email.
Automatic outreach stays off for these until the team switches it on for each outlet in Distribution."""

import sqlalchemy as sa

from alembic import op

revision = "0061"
down_revision = "0060"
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
    "105": c("Kansiime Cyrus", "kascapital@yahoo.com"),  # Capital FM
    "106": c("Baxter Badru", "badrubaxterbillz@gmail.com"),  # See TV
    "107": c("Lewis Ssemujju", "lewis.ssemujju@pulse.ug"),  # Pulse Media
    "108": c("Ismael Ladu", "iladu@ug.nationmedia.com"),  # Nation Media Group
    "109": c("Andysen Agaba", "aaandysen@gmail.com"),  # NBS TV & Radio
    "110": c("Don Atungisa"),  # Tech Jaja: no email in the sheet yet
    "111": c("Albert Cook", "albertcklin@gmail.com"),  # Radio City
    "112": c("Smart 24 TV team", "info@smart24tv.ug"),  # Smart 24 TV: no person named
    "113": c("Muntu David"),  # Life TV: no email in the sheet yet
    "114": c("Aine Micheal", "ainemicheal20@gmail.com"),  # Vision Group
    "115": c("Benjamin Ssemwanga", "semwangabenjamin@gmail.com"),  # Bukede TV & Radio
    "116": c("Derekford Mugumisa", "derekf232@yahoo.com"),  # Next Media Group
    "117": c("Alex Otto", "ottojohnalex@yahoo.com", "piuskatunzi@gmail.com"),  # The Observer (+ Pius Katunzi, The Observer Newspaper)
    "118": c("Ssimbwa Ddungum", "ddunguman@yahoo.com"),  # Prime Radio
    "119": c("Ronald Muhinda", "ronaldmuhinda@yahoo.com"),  # Radio One FM 90
    "120": c("Kyomuhangi Jeska", "kyomuhangijeska@gmail.com", "kyomuhangi.jeska@voicemediagroup.com"),  # Voice Media Group
    "121": c("Rhyman Agaba", "agabarhy@gmail.com"),  # Vision Group / East Africa Magazine
    "122": c("Muhereza Kyamutetera", "kyamutetera@yahoo.com"),  # CEO East Africa Magazine
    "123": c("George Mangula", "mangulageor@yahoo.com", "cbwogi@ntvuganda.co.ug"),  # Eagle Online
    "124": c("Charles Bwogi", "cbwogi@ntvuganda.co.ug"),  # NTV Uganda: his address is the one the sheet lists under Eagle Online
    "125": c("Isaac Tugume", "isaactugume@gmail.com"),  # The Publicist East Africa
    "126": c("Milton Olupot", "molupot@newvision.co.ug", "hmukiibi@newvision.co.ug"),  # The New Vision (+ Hellen Mukiibi)
    "127": c("Taddewo Senyonyi", "staddewo@gmail.com", "tsenyonyi@redpepper.co.ug"),  # The Pepper Publications Company
    "128": c("Andrew Mwenda", "andrewmpolli@gmail.com", "a.mwenda@independent.co.uk", "ronny.musoke@gmail.com"),  # The Independent (+ Ronald Musoke, The Independent Magazine)
    "129": c("Flava Kool", "lovely_flava@yahoo.com"),  # The Voice
    "130": c("George Chege", "gchege@monitor.co.ug", "walyabusa@yahoo.com"),  # Daily Monitor (+ Anthony Wesaka, Daily Monitor Publications)
    "131": c("Northern News Wire", "northernewswire@gmail.com"),  # Northern News Wire
    "132": c("Nicholas Bariyo", "nicholas.bariyo@wsj.com"),  # The Wall Street Journal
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
        bind.execute(sa.insert(settings).values(key=KEY, value=value, updated_by="migration 0061", updated_at=now))
    else:
        bind.execute(sa.update(settings).where(settings.c.key == KEY).values(value=value, updated_by="migration 0061", updated_at=now))


def downgrade():
    pass  # the contacts are data the team may have edited since; they are left in place
