"""Kenyan outlets (ids 133 to 146), TechCrunch's East Africa coverage (147) and their media contacts, from the owner's Kenya contacts sheet.

One publication in the sheet is already in the catalogue: Nation Media Group is Daily Nation (53). (The sheet's Tech Cabal writer, Kenn Abuya, is added to
Tech Cabal by the Nigeria migration, 0064.) Its contacts are only ever added: a person is added as the main contact when the outlet has none, and otherwise copied on its emails; nothing is replaced or removed.
For the new outlets the contact is only filled when the team has not already set one. Phone numbers, job titles and locations in the sheet are
not stored: outreach goes by email. Automatic outreach stays off for the new outlets until the team switches it on in Distribution."""

import sqlalchemy as sa

from alembic import op

revision = "0062"
down_revision = "0061"
branch_labels = None
depends_on = None

KEY = "distribution_fulfillment"
EXISTING = {"53"}
MAX_CC = 5


def c(name, email, *cc):
    return {"contact_name": name, "contact_email": email, "cc_emails": list(cc)}


CONTACTS = {
    "133": c("Sam Wakoba", "wakobasam@gmail.com"),  # Tech Moran
    "134": c("Nixon Kamali", "nickcanali@gmail.com"),  # Tech Trends
    "135": c("Kennedy Kachwanya", "kachwanya@gmail.com"),  # Kachwanya
    "136": c("Micheal Omondi", "omondi.ouma@gmail.com"),  # Aptantech
    "137": c("Dennis Otieno", "dotieno@royalmedia.co.ke"),  # Citizen Digital
    "138": c("Fred Ndungu", "derfnn@yahoo.com"),  # Commerce and Industry
    "139": c("Conrad Onyango", "obiero.onyango@yahoo.com"),  # People Daily
    "140": c("Leilah", "lnamisango@gmail.com"),  # KenyanVibe
    "141": c("Maureen", "maureen@kenyabuzz.com"),  # KenyaBuzz
    "142": c("Ruby Orimba", "ruby.orimba@tuko.co.ke"),  # Tuko
    "143": c("Hilary", "hilarkim@gmail.com"),  # Nairobi News
    "144": c("Tori", "torikioko@gmail.com"),  # Couture Africa
    "145": c("Tony Mukere", "tonymukere@gmail.com", "kenaseka@gmail.com", "brian@kenyans.co.ke"),  # Kenyans.co.ke (+ Ken Aseka, Brian Casey)
    "146": c("Carole Kimutai", "kkimutai@yahoo.com", "bnjeru@standardmedia.co.ke", "amalembarobert@yahoo.com", "ramalemba@standardmedia.co.ke"),  # The Standard (+ Betty Njeru, Robert Amalemba)
    "147": c("Annie Njanja", "angatimu@gmail.com", "annie@techcrunch.com"),  # TechCrunch (East Africa)
    "53": c("Esther Nyandoro", "nyesther99@gmail.com", "neviltuk@yahoo.com", "olingo9@gmail.com", "aolingo@nation.co.ke"),  # Daily Nation = Nation Media Group (+ Neville Otuki, Allan Olingo)
}


def merge(have: dict, contact: dict, existing: bool) -> dict:
    """The outlet's settings with this contact added. Never replaces or removes anyone."""
    out = {"accepts_logo": False, "accepts_images": False, **have}  # no picture or logo promise is made until the team confirms the policy
    if not existing:
        if have.get("contact_email"):
            return have  # the team already set this one
        return {**out, **contact}
    emails = [contact["contact_email"], *contact["cc_emails"]]
    if not have.get("contact_email"):
        return {**out, "contact_name": have.get("contact_name") or contact["contact_name"], "contact_email": emails[0], "cc_emails": list(dict.fromkeys([*have.get("cc_emails", []), *emails[1:]]))[:MAX_CC]}
    known = {str(have["contact_email"]).lower(), *(str(e).lower() for e in have.get("cc_emails", []))}
    extra = [e for e in emails if e.lower() not in known]
    cc = [*have.get("cc_emails", []), *extra][:MAX_CC]
    return {**out, "cc_emails": cc}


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
        bind.execute(sa.insert(settings).values(key=KEY, value=value, updated_by="migration 0062", updated_at=now))
    else:
        bind.execute(sa.update(settings).where(settings.c.key == KEY).values(value=value, updated_by="migration 0062", updated_at=now))


def downgrade():
    pass  # the contacts are data the team may have edited since; they are left in place
