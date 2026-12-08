"""Prospect outreach: an agent-written personal line per contact."""

import sqlalchemy as sa

from alembic import op

revision = "0069"
down_revision = "0068"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("prospect_campaigns", sa.Column("personalise", sa.Boolean, nullable=False, server_default=sa.false()))
    op.add_column("prospect_campaigns", sa.Column("personal_brief", sa.Text, nullable=False, server_default=""))
    op.add_column("prospect_sends", sa.Column("personal_line", sa.Text, nullable=False, server_default=""))


def downgrade():
    op.drop_column("prospect_sends", "personal_line")
    op.drop_column("prospect_campaigns", "personal_brief")
    op.drop_column("prospect_campaigns", "personalise")
