"""Outreach emails that read like one person writing to another, so they reach the inbox and not the Promotions tab.

Replaces the three built-in outreach templates (and only those) with the new wording. A template the team has edited, even by one word, is left
exactly as it is; if outreach settings were never saved, the new wording simply applies. Nothing else changes."""

import sqlalchemy as sa

from alembic import op

revision = "0065"
down_revision = "0064"
branch_labels = None
depends_on = None

KEY = "outreach"

OLD = {
    "intro": ("Publication enquiry: {headline}", "Hello {contact_name},\n\nI'm {sender_name}, {sender_title} at Cover Founder. Our client {company_name} has an announcement we would like to publish on {outlet_name}, and we would like to pay for the placement.\n\nHeadline: {headline}\nSummary: {summary}\n\nCould you please let us know:\n1. Whether you can publish it as a sponsored article.\n2. Your rate, and what it includes.\n3. Your usual turnaround time.\n\nThe full story, ready to publish:\n\n{story}\n\nPictures, logo and video (links):\n{assets}\n\nThank you,\n{sender_name}\nCover Founder\nReference: {reference}"),
    "rates": ("Rates for a sponsored article on {outlet_name}?", 'Hello {contact_name},\n\nThis is {sender_name} from Cover Founder. We\'d like to place a sponsored article for {company_name} on {outlet_name}: "{headline}".\n\nWhat is your rate for a sponsored article, and how soon could it go live? If you need anything from us (images, a logo, a quote), tell us and we will send it today.\n\nKind regards,\n{sender_name}, {sender_title}\nCover Founder\nReference: {reference}'),
    "formal": ("Sponsored publication request: {headline}", 'Dear {contact_name},\n\nCover Founder is a news and distribution platform. {payment_summary} We would like to arrange a paid publication on {outlet_name} for our client {company_name}.\n\nHeadline: {headline}\n\nAnnouncement:\n{announcement}\n\nPublication materials:\n{assets}\n\nPlease confirm whether you can accept this placement, the applicable fee, your publication timeline and the payment arrangements, so that we can proceed.\n\nYours sincerely,\n{sender_name}\n{sender_title}, Cover Founder\nReference: {reference}'),
}
NEW = {
    "intro": ('Story idea for {outlet_name}: {headline}', "Hi {contact_name},\n\nI hope you are well. I'm {sender_name} from Cover Founder, and I'm writing about {company_name}, who have news I think would suit {outlet_name}'s readers.\n\nWould you be open to publishing it as a sponsored article? If so, could you let me know:\n- your rate for a sponsored article\n- how soon it could go live\n\nThe story is below, ready to publish if it is a fit:\n\n{story}\n\nI also have pictures, a logo and a short video ready, and I'll send them as soon as you confirm.\n\nThank you for your time,\n{sender_name}\n{sender_title}, Cover Founder"),
    "rates": ('Quick rates question for {outlet_name}', 'Hi {contact_name},\n\nI\'m {sender_name} from Cover Founder. I\'d like to ask about a sponsored article for {company_name} on {outlet_name}:\n\n"{headline}"\n\nCould you let me know your rate and how soon it could go live? If you need anything from us (images, a logo or a quote), tell me and I\'ll send it today.\n\nThank you,\n{sender_name}\n{sender_title}, Cover Founder'),
    "formal": ('Publication request for {outlet_name}: {company_name}', 'Dear {contact_name},\n\nI am writing from Cover Founder, a news and distribution platform. We would like to arrange a paid publication on {outlet_name} for {company_name}.\n\nHeadline: "{headline}"\n\nCould you please confirm:\n- whether you can accept this publication\n- your fee and timeline\n- how you would like to be paid\n\nI can send the full story and pictures straight away.\n\nYours sincerely,\n{sender_name}\n{sender_title}, Cover Founder'),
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
    if row is None or not row[0]:
        return  # never saved: the new built-in wording applies by itself
    value = dict(row[0])
    changed = False
    templates = []
    for t in value.get("templates") or []:
        t = dict(t)
        old = OLD.get(t.get("id"))
        if old and (t.get("subject"), t.get("body")) == old:
            t["subject"], t["body"] = NEW[t["id"]]
            changed = True
        templates.append(t)
    if not changed:
        return
    value["templates"] = templates
    bind.execute(sa.update(settings).where(settings.c.key == KEY).values(value=value, updated_by="migration 0065", updated_at=sa.func.now()))


def downgrade():
    pass  # the old wording is not restored: the team may have edited the new one
