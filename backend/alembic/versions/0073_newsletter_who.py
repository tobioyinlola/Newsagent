"""Newsletter subscribers say who they are."""

import sqlalchemy as sa

from alembic import op

revision = "0073"
down_revision = "0072"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("newsletter_subscribers", sa.Column("who", sa.String(12), nullable=False, server_default=""))
    op.create_index("ix_newsletter_subscribers_who", "newsletter_subscribers", ["who"])


def downgrade():
    op.drop_index("ix_newsletter_subscribers_who", table_name="newsletter_subscribers")
    op.drop_column("newsletter_subscribers", "who")
