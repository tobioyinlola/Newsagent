"""Prospects: the list of startups and companies we may reach out to, with a source for each."""

import sqlalchemy as sa

from alembic import op

revision = "0067"
down_revision = "0066"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "prospects",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column("key", sa.String(400), nullable=False, unique=True),
        sa.Column("company", sa.String(300), nullable=False),
        sa.Column("website", sa.String(500), nullable=False, server_default=""),
        sa.Column("domain", sa.String(253), nullable=False),
        sa.Column("one_liner", sa.Text, nullable=False, server_default=""),
        sa.Column("sector", sa.String(200), nullable=False, server_default=""),
        sa.Column("region", sa.String(20), nullable=False, server_default=""),
        sa.Column("country", sa.String(100), nullable=False, server_default=""),
        sa.Column("city", sa.String(100), nullable=False, server_default=""),
        sa.Column("source", sa.String(200), nullable=False, server_default=""),
        sa.Column("batch", sa.String(50), nullable=False, server_default=""),
        sa.Column("source_page", sa.String(600), nullable=False, server_default=""),
        sa.Column("contact_name", sa.String(200), nullable=False, server_default=""),
        sa.Column("contact_title", sa.String(200), nullable=False, server_default=""),
        sa.Column("email", sa.String(320), nullable=True, unique=True),
        sa.Column("email_kind", sa.String(10), nullable=False, server_default=""),
        sa.Column("email_source", sa.String(600), nullable=False, server_default=""),
        sa.Column("mail_server_ok", sa.Boolean, nullable=True),
        sa.Column("status", sa.String(20), nullable=False, server_default="needs_contact"),
        sa.Column("excluded_reason", sa.String(200), nullable=False, server_default=""),
        sa.Column("flags", sa.JSON, nullable=False),
        sa.Column("sources", sa.JSON, nullable=False),
        sa.Column("notes", sa.Text, nullable=False, server_default=""),
        sa.Column("updated_by", sa.String(320), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )
    for col in ("company", "domain", "region", "source", "status"):
        op.create_index(f"ix_prospects_{col}", "prospects", [col])


def downgrade():
    op.drop_table("prospects")
