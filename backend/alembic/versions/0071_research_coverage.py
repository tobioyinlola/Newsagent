"""Research from tech platforms: the companies their articles announce, and the article each came from."""

import sqlalchemy as sa

from alembic import op

revision = "0071"
down_revision = "0070"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("research_runs", sa.Column("options", sa.JSON, nullable=False, server_default="{}"))
    op.add_column("research_runs", sa.Column("articles_read", sa.Integer, nullable=False, server_default="0"))
    op.add_column("research_runs", sa.Column("companies_found", sa.Integer, nullable=False, server_default="0"))
    op.add_column("research_runs", sa.Column("seen", sa.JSON, nullable=False, server_default="[]"))
    op.add_column("research_findings", sa.Column("article_url", sa.String(600), nullable=False, server_default=""))
    op.add_column("research_findings", sa.Column("article_title", sa.String(400), nullable=False, server_default=""))
    op.add_column("research_findings", sa.Column("one_liner", sa.Text, nullable=False, server_default=""))
    op.add_column("research_findings", sa.Column("announced", sa.String(300), nullable=False, server_default=""))


def downgrade():
    for c in ("announced", "one_liner", "article_title", "article_url"):
        op.drop_column("research_findings", c)
    for c in ("seen", "companies_found", "articles_read", "options"):
        op.drop_column("research_runs", c)
