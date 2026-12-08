"""Research for outreach: runs that read outlets' public pages, and what they find (held for review)."""

import sqlalchemy as sa

from alembic import op

revision = "0070"
down_revision = "0069"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "research_runs",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("mode", sa.String(10), nullable=False),
        sa.Column("seeds", sa.JSON, nullable=False),
        sa.Column("country", sa.String(100), nullable=False, server_default=""),
        sa.Column("max_sites", sa.Integer, nullable=False, server_default="25"),
        sa.Column("list_name", sa.String(200), nullable=False, server_default=""),
        sa.Column("status", sa.String(10), nullable=False, server_default="queued"),
        sa.Column("queue", sa.JSON, nullable=False),
        sa.Column("sites_total", sa.Integer, nullable=False, server_default="0"),
        sa.Column("sites_done", sa.Integer, nullable=False, server_default="0"),
        sa.Column("sites_blocked", sa.Integer, nullable=False, server_default="0"),
        sa.Column("error", sa.String(300), nullable=False, server_default=""),
        sa.Column("leased_until", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_by", sa.String(320), nullable=False, server_default=""),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("finished_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_research_runs_status", "research_runs", ["status"])
    op.create_table(
        "research_findings",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column("run_id", sa.String(32), sa.ForeignKey("research_runs.id", ondelete="CASCADE"), nullable=False),
        sa.Column("domain", sa.String(253), nullable=False),
        sa.Column("outlet", sa.String(300), nullable=False, server_default=""),
        sa.Column("website", sa.String(500), nullable=False, server_default=""),
        sa.Column("country", sa.String(100), nullable=False, server_default=""),
        sa.Column("city", sa.String(100), nullable=False, server_default=""),
        sa.Column("email", sa.String(320), nullable=True),
        sa.Column("email_kind", sa.String(10), nullable=False, server_default=""),
        sa.Column("contact_name", sa.String(200), nullable=False, server_default=""),
        sa.Column("contact_title", sa.String(200), nullable=False, server_default=""),
        sa.Column("email_source", sa.String(600), nullable=False, server_default=""),
        sa.Column("name_source", sa.String(600), nullable=False, server_default=""),
        sa.Column("evidence", sa.Text, nullable=False, server_default=""),
        sa.Column("note", sa.String(200), nullable=False, server_default=""),
        sa.Column("status", sa.String(10), nullable=False, server_default="pending"),
        sa.Column("prospect_id", sa.String(32), nullable=True),
        sa.Column("found_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_research_findings_run_id", "research_findings", ["run_id"])
    op.create_index("ix_research_findings_domain", "research_findings", ["domain"])
    op.create_index("ix_research_findings_status", "research_findings", ["status"])


def downgrade():
    op.drop_table("research_findings")
    op.drop_table("research_runs")
