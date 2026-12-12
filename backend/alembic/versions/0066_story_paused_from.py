"""Let the owner switch their own story off Latest Stories and back on.

One nullable column: the date the story was first published, kept only while the owner has it switched off. Nothing else changes."""

import sqlalchemy as sa

from alembic import op

revision = "0066"
down_revision = "0065"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("projects", sa.Column("story_paused_from", sa.DateTime(timezone=True), nullable=True))


def downgrade():
    op.drop_column("projects", "story_paused_from")
