"""Research that repeats on its own."""

import sqlalchemy as sa

from alembic import op

revision = "0072"
down_revision = "0071"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "research_watches",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("mode", sa.String(10), nullable=False),
        sa.Column("seeds", sa.JSON, nullable=False),
        sa.Column("country", sa.String(100), nullable=False, server_default=""),
        sa.Column("max_sites", sa.Integer, nullable=False, server_default="25"),
        sa.Column("list_name", sa.String(200), nullable=False, server_default=""),
        sa.Column("days", sa.Integer, nullable=False, server_default="30"),
        sa.Column("every_hours", sa.Integer, nullable=False, server_default="24"),
        sa.Column("auto_approve", sa.Boolean, nullable=False, server_default=sa.true()),
        sa.Column("enabled", sa.Boolean, nullable=False, server_default=sa.true()),
        sa.Column("last_run_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_by", sa.String(320), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )
    op.create_index("ix_research_watches_enabled", "research_watches", ["enabled"])


def downgrade():
    op.drop_table("research_watches")
