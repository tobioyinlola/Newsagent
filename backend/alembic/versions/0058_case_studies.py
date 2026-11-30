"""Case studies and their images."""

import sqlalchemy as sa

from alembic import op

revision = "0058"
down_revision = "0057"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "case_studies",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column("slug", sa.String(120), nullable=False, unique=True),
        sa.Column("status", sa.String(10), nullable=False, server_default="draft"),
        sa.Column("featured", sa.Boolean, nullable=False, server_default=sa.false()),
        sa.Column("sort", sa.Integer, nullable=False, server_default="0"),
        sa.Column("org_name", sa.String(200), nullable=False, server_default=""),
        sa.Column("org_website", sa.String(300), nullable=False, server_default=""),
        sa.Column("industry", sa.String(80), nullable=False, server_default=""),
        sa.Column("country", sa.String(80), nullable=False, server_default=""),
        sa.Column("title", sa.String(200), nullable=False, server_default=""),
        sa.Column("summary", sa.String(400), nullable=False, server_default=""),
        sa.Column("challenge", sa.Text, nullable=False, server_default=""),
        sa.Column("solution", sa.Text, nullable=False, server_default=""),
        sa.Column("outcome", sa.Text, nullable=False, server_default=""),
        sa.Column("results", sa.JSON, nullable=False),
        sa.Column("quote_text", sa.Text, nullable=False, server_default=""),
        sa.Column("quote_name", sa.String(120), nullable=False, server_default=""),
        sa.Column("quote_role", sa.String(160), nullable=False, server_default=""),
        sa.Column("services", sa.JSON, nullable=False),
        sa.Column("video_url", sa.String(500), nullable=False, server_default=""),
        sa.Column("cover_image_id", sa.String(32), nullable=True),
        sa.Column("logo_image_id", sa.String(32), nullable=True),
        sa.Column("gallery", sa.JSON, nullable=False),
        sa.Column("published_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_by", sa.String(320), nullable=False, server_default=""),
        sa.Column("updated_by", sa.String(320), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_case_studies_status", "case_studies", ["status"])
    op.create_index("ix_case_studies_published_at", "case_studies", ["published_at"])
    op.create_table(
        "case_study_images",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column("case_study_id", sa.String(32), sa.ForeignKey("case_studies.id", ondelete="CASCADE"), nullable=False),
        sa.Column("key", sa.String(500), nullable=False, unique=True),
        sa.Column("content_type", sa.String(80), nullable=False),
        sa.Column("size_bytes", sa.Integer, nullable=False),
        sa.Column("status", sa.String(20), nullable=False, server_default="pending"),
        sa.Column("filename", sa.Text, nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_case_study_images_case_study_id", "case_study_images", ["case_study_id"])


def downgrade():
    op.drop_index("ix_case_study_images_case_study_id", table_name="case_study_images")
    op.drop_table("case_study_images")
    op.drop_index("ix_case_studies_published_at", table_name="case_studies")
    op.drop_index("ix_case_studies_status", table_name="case_studies")
    op.drop_table("case_studies")
