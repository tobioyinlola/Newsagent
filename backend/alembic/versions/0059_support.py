"""Support tickets, messages and screenshots."""

import sqlalchemy as sa

from alembic import op

revision = "0059"
down_revision = "0058"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "support_tickets",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column("number", sa.Integer, nullable=False, unique=True),
        sa.Column("token", sa.String(64), nullable=False, unique=True),
        sa.Column("workspace_id", sa.String(32), sa.ForeignKey("workspaces.id", ondelete="SET NULL"), nullable=True),
        sa.Column("user_id", sa.String(32), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("requester_email", sa.String(320), nullable=False),
        sa.Column("requester_name", sa.String(200), nullable=False, server_default=""),
        sa.Column("subject", sa.String(200), nullable=False),
        sa.Column("category", sa.String(20), nullable=False, server_default="other"),
        sa.Column("status", sa.String(10), nullable=False, server_default="open"),
        sa.Column("priority", sa.String(10), nullable=False, server_default="normal"),
        sa.Column("assignee", sa.String(320), nullable=True),
        sa.Column("source", sa.String(10), nullable=False, server_default="app"),
        sa.Column("last_message_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("last_customer_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_staff_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("customer_unread", sa.Boolean, nullable=False, server_default=sa.false()),
        sa.Column("solved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_support_tickets_workspace_id", "support_tickets", ["workspace_id"])
    op.create_index("ix_support_tickets_status", "support_tickets", ["status"])
    op.create_index("ix_support_tickets_assignee", "support_tickets", ["assignee"])
    op.create_index("ix_support_tickets_last_message_at", "support_tickets", ["last_message_at"])
    op.create_table(
        "support_messages",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column("ticket_id", sa.String(32), sa.ForeignKey("support_tickets.id", ondelete="CASCADE"), nullable=False),
        sa.Column("author_kind", sa.String(10), nullable=False),
        sa.Column("author_email", sa.String(320), nullable=False, server_default=""),
        sa.Column("author_name", sa.String(200), nullable=False, server_default=""),
        sa.Column("body", sa.Text, nullable=False),
        sa.Column("internal", sa.Boolean, nullable=False, server_default=sa.false()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_support_messages_ticket_id", "support_messages", ["ticket_id"])
    op.create_index("ix_support_messages_created_at", "support_messages", ["created_at"])
    op.create_table(
        "support_attachments",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column("uploader", sa.String(320), nullable=False),
        sa.Column("ticket_id", sa.String(32), sa.ForeignKey("support_tickets.id", ondelete="CASCADE"), nullable=True),
        sa.Column("message_id", sa.String(32), sa.ForeignKey("support_messages.id", ondelete="CASCADE"), nullable=True),
        sa.Column("key", sa.String(500), nullable=False, unique=True),
        sa.Column("content_type", sa.String(80), nullable=False),
        sa.Column("size_bytes", sa.Integer, nullable=False),
        sa.Column("status", sa.String(20), nullable=False, server_default="pending"),
        sa.Column("filename", sa.Text, nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_support_attachments_ticket_id", "support_attachments", ["ticket_id"])
    op.create_index("ix_support_attachments_message_id", "support_attachments", ["message_id"])


def downgrade():
    for t in ("support_attachments", "support_messages", "support_tickets"):
        op.drop_table(t)
