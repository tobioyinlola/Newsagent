"""A prospect campaign can send one follow-up to people who have not replied."""

import sqlalchemy as sa

from alembic import op

revision = "0074"
down_revision = "0073"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("prospect_campaigns", sa.Column("followup_subject", sa.String(250), nullable=False, server_default=""))
    op.add_column("prospect_campaigns", sa.Column("followup_body", sa.Text(), nullable=False, server_default=""))
    op.add_column("prospect_campaigns", sa.Column("followup_after_days", sa.Integer(), nullable=False, server_default="4"))
    op.add_column("prospect_sends", sa.Column("followup_sent_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("prospect_sends", sa.Column("followup_subject", sa.String(300), nullable=False, server_default=""))
    op.add_column("prospect_sends", sa.Column("followup_body", sa.Text(), nullable=False, server_default=""))
    op.add_column("prospect_sends", sa.Column("followup_error", sa.String(300), nullable=False, server_default=""))
    op.create_index("ix_prospect_sends_followup_sent_at", "prospect_sends", ["followup_sent_at"])


def downgrade():
    op.drop_index("ix_prospect_sends_followup_sent_at", table_name="prospect_sends")
    for c in ("followup_error", "followup_body", "followup_subject", "followup_sent_at"):
        op.drop_column("prospect_sends", c)
    for c in ("followup_after_days", "followup_body", "followup_subject"):
        op.drop_column("prospect_campaigns", c)
