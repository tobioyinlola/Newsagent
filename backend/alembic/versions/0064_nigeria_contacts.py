"""Nigerian media contacts, from the owner's Nigeria contacts sheet: 16 outlets already in the catalogue and 12 new ones (ids 160 to 171).

For outlets that already exist, people are only ever added: a person becomes the main contact when the outlet has none, and otherwise is
copied on its emails; nothing is replaced or removed and no price or setting changes. For the new outlets a contact is only filled when
the team has not already set one. People in the sheet with no email (phone only) are not stored: outreach goes by email. The sheet's Tech Cabal
writer in Kenya (Kenn Abuya, from the Kenya sheet) is added here too, so one migration decides who Tech Cabal's main contact is.
Automatic outreach stays off for the new outlets until the team switches it on in Distribution."""

import sqlalchemy as sa

from alembic import op

revision = "0064"
down_revision = "0063"
branch_labels = None
depends_on = None

KEY = "distribution_fulfillment"
MAX_CC = 5


def c(name, email=None, *cc):
    out = {"contact_name": name}
    if email:
        out["contact_email"] = email
        out["cc_emails"] = list(cc)
    return out


# outlets already in the catalogue (the id is the catalogue id)
EXISTING = {
    "2": c("Emmanuel Paul", "emmanuel@techpoint.africa", "bovkolawole@gmail.com", "chimgozirim@techpoint.africa"),  # Techpoint Africa (+ Kolawole Oluwanifemi, Chimgozirim)
    "35": c("Idris Akinbajo", "lekanfs2@yahoo.com"),  # Premium Times (the sheet has two names, Idris Akinbajo and Mohammed Yunusa, for one address)
    "5": c("Victor Ekwealor", "victor.ekwealor.jnr@gmail.com", "banjo.noah@yahoo.com", "kenn@bigcabal.com"),  # Tech Cabal (+ Noah Banjo, and Kenn Abuya from the Kenya sheet)
    "4": c("David Afolayan", "dafolayan101@gmail.com", "david@technext.ng"),  # Tech Next
    "6": c("Peter Oluka", "peterolukai@gmail.com"),  # Techeconomy
    "32": c("Adebayo", "baaale85@yahoo.com"),  # Daily Post
    "33": c("Adewale Odusola", "odusolaadewale@gmail.com"),  # Business Day
    "30": c("Kunle", "adekunlerasak@ymail.com"),  # Punch (Deborah has no email in the sheet)
    "24": c("Ezekiel David", "mondcreative@gmail.com", "abanobichika@yahoo.co.uk"),  # The Sun (+ Chika Abanobi; Steve Nwosu has no email)
    "52": c("Motolani Oseni", "oseniomotolani@yahoo.com", "femionikeku@yahoo.com"),  # The Daily Times (+ Femi Onikeku)
    "27": c("Nnamdi Ojiego", "omeudo4u@yahoo.com", "inaolaji@yahoo.com"),  # Vanguard (+ Babajide Komolafe)
    "49": c("Enyeribe Anyanwu", "enyeribeanyanwu@yahoo.co.uk", "ajuwejuwe@yahoo.com"),  # Leadership Newspaper (+ Oluwafemi Juwe)
    "29": c("Femi Adekoya", "holuwaphemy@gmail.com", "akol38@hotmail.com"),  # The Guardian (+ Akin Oluwamuyiwa; Yemi has no email)
    "31": c("Mohammed Shosanya", "mmshosanya@yahoo.com"),  # Daily Trust (the sheet's "MediaTrust Limited" publishes it)
    "25": c("Biyi Adegoroye", "biyi.fire@yahoo.com"),  # New Telegraph
    "36": c("Lekan Andu", "olamilekandu@yahoo.com", "alaojoshua200@gmail.com"),  # The Nation (+ Alao Abiodun)
}
# new outlets
NEW = {
    "160": c("Nwafor Justice", "justice.nwafor@bnn.network", "nwaforjustice@gmail.com"),  # BNN
    "161": c("Martin Ekpeke", "ekpekeekpeke1@yahoo.com"),  # IT Pulse
    "162": c("Ugo Onwuaso"),  # Nigeria Communications Week: no email in the sheet yet
    "163": c("BellaRose Okojie-Duruji", "bellaokojie@gmail.com"),  # Techcity
    "164": c("Bayo Ogunmupe", "ogunmupe@yahoo.com"),  # The Wright State Guardian
    "165": c("Kolapo Olapoju", "olapojukolapo@gmail.com"),  # TheCable
    "166": c("Ridwan Adelaja", "ridadeola@gmail.com"),  # Ripples Nigeria
    "167": c("Azeez", "editor@businessmetricsng.com"),  # Business Metrics
    "168": c("Ugo"),  # Techlife with Ugo: a phone number only in the sheet
    "169": c("Technology Mirror team"),  # Technology Mirror: a phone number only in the sheet
    "170": c("Tom", "tom@disrupt-africa.com"),  # Disrupt Africa
    "171": c("Legit.ng team", "jamesojo73@gmail.com"),  # Legit.ng: no name in the sheet
}
CONTACTS = {**EXISTING, **NEW}


def merge(have: dict, contact: dict, existing: bool) -> dict:
    """The outlet's settings with this contact added. Never replaces or removes anyone."""
    out = {"accepts_logo": False, "accepts_images": False, **have}  # no picture or logo promise is made until the team confirms the policy
    if not existing:
        if have.get("contact_email"):
            return have  # the team already set this one
        return {**out, **contact}
    emails = [contact["contact_email"], *contact.get("cc_emails", [])]
    if not have.get("contact_email"):
        cc = list(dict.fromkeys([*have.get("cc_emails", []), *emails[1:]]))[:MAX_CC]
        return {**out, "contact_name": have.get("contact_name") or contact["contact_name"], "contact_email": emails[0], "cc_emails": cc}
    known = {str(have["contact_email"]).lower(), *(str(e).lower() for e in have.get("cc_emails", []))}
    extra = [e for e in emails if e.lower() not in known]
    return {**out, "cc_emails": [*have.get("cc_emails", []), *extra][:MAX_CC]}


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
        merged = merge(have, contact, oid in EXISTING)
        if merged != have:
            outlets[oid] = merged
            changed = True
    if not changed:
        return
    value["outlets"] = outlets
    now = sa.func.now()
    if row is None:
        bind.execute(sa.insert(settings).values(key=KEY, value=value, updated_by="migration 0064", updated_at=now))
    else:
        bind.execute(sa.update(settings).where(settings.c.key == KEY).values(value=value, updated_by="migration 0064", updated_at=now))


def downgrade():
    pass  # the contacts are data the team may have edited since; they are left in place
