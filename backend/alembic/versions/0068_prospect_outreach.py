"""Outreach campaigns to prospects: templates, campaigns and the emails sent."""

import sqlalchemy as sa

from alembic import op

revision = "0068"
down_revision = "0067"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "prospect_templates",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column("name", sa.String(120), nullable=False, unique=True),
        sa.Column("subject", sa.String(250), nullable=False),
        sa.Column("body", sa.Text, nullable=False),
        sa.Column("created_by", sa.String(320), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_table(
        "prospect_campaigns",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("template_id", sa.String(32), sa.ForeignKey("prospect_templates.id", ondelete="SET NULL"), nullable=True),
        sa.Column("subject", sa.String(250), nullable=False),
        sa.Column("body", sa.Text, nullable=False),
        sa.Column("audience", sa.JSON, nullable=False),
        sa.Column("daily_cap", sa.Integer, nullable=False, server_default="30"),
        sa.Column("gap_minutes", sa.Integer, nullable=False, server_default="5"),
        sa.Column("status", sa.String(10), nullable=False, server_default="draft"),
        sa.Column("paused_reason", sa.String(300), nullable=False, server_default=""),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_by", sa.String(320), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_prospect_campaigns_status", "prospect_campaigns", ["status"])
    op.create_table(
        "prospect_sends",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column("campaign_id", sa.String(32), sa.ForeignKey("prospect_campaigns.id", ondelete="CASCADE"), nullable=False),
        sa.Column("prospect_id", sa.String(32), sa.ForeignKey("prospects.id", ondelete="CASCADE"), nullable=False),
        sa.Column("email", sa.String(320), nullable=False),
        sa.Column("reply_token", sa.String(40), nullable=False, unique=True),
        sa.Column("status", sa.String(10), nullable=False, server_default="sent"),
        sa.Column("subject", sa.String(300), nullable=False, server_default=""),
        sa.Column("body", sa.Text, nullable=False, server_default=""),
        sa.Column("error", sa.String(300), nullable=False, server_default=""),
        sa.Column("message_id", sa.String(300), nullable=False, server_default=""),
        sa.Column("reply", sa.Text, nullable=False, server_default=""),
        sa.Column("sent_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("replied_at", sa.DateTime(timezone=True), nullable=True),
        sa.UniqueConstraint("campaign_id", "prospect_id"),
    )
    op.create_index("ix_prospect_sends_campaign_id", "prospect_sends", ["campaign_id"])
    op.create_index("ix_prospect_sends_prospect_id", "prospect_sends", ["prospect_id"])
    op.create_index("ix_prospect_sends_status", "prospect_sends", ["status"])
    op.create_index("ix_prospect_sends_sent_at", "prospect_sends", ["sent_at"])


def downgrade():
    op.drop_table("prospect_sends")
    op.drop_table("prospect_campaigns")
    op.drop_table("prospect_templates")
