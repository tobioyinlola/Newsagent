"""Support: requests from customers (and visitors) answered by the team from the back office."""

from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin, new_id, utcnow


class SupportTicket(Base, TimestampMixin):
    __tablename__ = "support_tickets"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    number: Mapped[int] = mapped_column(Integer, unique=True)  # shown as CF-1001
    token: Mapped[str] = mapped_column(String(64), unique=True)  # lets a visitor without an account open their own request
    workspace_id: Mapped[str | None] = mapped_column(ForeignKey("workspaces.id", ondelete="SET NULL"), nullable=True, index=True)
    user_id: Mapped[str | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    requester_email: Mapped[str] = mapped_column(String(320))
    requester_name: Mapped[str] = mapped_column(String(200), default="")
    subject: Mapped[str] = mapped_column(String(200))
    category: Mapped[str] = mapped_column(String(20), default="other")  # billing | video | distribution | account | other
    status: Mapped[str] = mapped_column(String(10), default="open", index=True)  # open | pending (waiting on the customer) | solved
    priority: Mapped[str] = mapped_column(String(10), default="normal")  # normal | high
    assignee: Mapped[str | None] = mapped_column(String(320), nullable=True, index=True)
    source: Mapped[str] = mapped_column(String(10), default="app")  # app | website
    last_message_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)
    last_customer_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_staff_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    customer_unread: Mapped[bool] = mapped_column(Boolean, default=False)  # the team replied and the customer hasn't looked yet
    solved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class SupportMessage(Base):
    __tablename__ = "support_messages"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    ticket_id: Mapped[str] = mapped_column(ForeignKey("support_tickets.id", ondelete="CASCADE"), index=True)
    author_kind: Mapped[str] = mapped_column(String(10))  # customer | staff | system
    author_email: Mapped[str] = mapped_column(String(320), default="")
    author_name: Mapped[str] = mapped_column(String(200), default="")
    body: Mapped[str] = mapped_column(Text)
    internal: Mapped[bool] = mapped_column(Boolean, default=False)  # a note for the team; the customer never sees it
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)


class SupportAttachment(Base, TimestampMixin):
    __tablename__ = "support_attachments"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    uploader: Mapped[str] = mapped_column(String(320))
    ticket_id: Mapped[str | None] = mapped_column(ForeignKey("support_tickets.id", ondelete="CASCADE"), nullable=True, index=True)
    message_id: Mapped[str | None] = mapped_column(ForeignKey("support_messages.id", ondelete="CASCADE"), nullable=True, index=True)
    key: Mapped[str] = mapped_column(String(500), unique=True)
    content_type: Mapped[str] = mapped_column(String(80))
    size_bytes: Mapped[int] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(String(20), default="pending")  # pending | clean | rejected
    filename: Mapped[str] = mapped_column(Text)
