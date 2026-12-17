"""Partner referral codes and the businesses that signed up with them."""

import sqlalchemy as sa

from alembic import op

revision = "0076"
down_revision = "0075"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "partner_codes",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column("code", sa.String(24), nullable=False, unique=True),
        sa.Column("person_name", sa.String(200), nullable=False, server_default=""),
        sa.Column("email", sa.String(320), nullable=False, server_default=""),
        sa.Column("note", sa.Text(), nullable=False, server_default=""),
        sa.Column("status", sa.String(10), nullable=False, server_default="active"),
        sa.Column("created_by", sa.String(320), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )
    op.create_index("ix_partner_codes_status", "partner_codes", ["status"])
    op.create_table(
        "partner_signups",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column(
            "partner_code_id", sa.String(32), sa.ForeignKey("partner_codes.id", ondelete="CASCADE"), nullable=False
        ),
        sa.Column(
            "workspace_id",
            sa.String(32),
            sa.ForeignKey("workspaces.id", ondelete="CASCADE"),
            nullable=False,
            unique=True,
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )
    op.create_index("ix_partner_signups_partner_code_id", "partner_signups", ["partner_code_id"])


def downgrade():
    op.drop_index("ix_partner_signups_partner_code_id", table_name="partner_signups")
    op.drop_table("partner_signups")
    op.drop_index("ix_partner_codes_status", table_name="partner_codes")
    op.drop_table("partner_codes")
