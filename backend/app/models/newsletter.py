"""The newsletter: who is on the list (everyone who signs up, and visitors who subscribe on the website) and the issues sent to them."""

from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin, new_id


class NewsletterSubscriber(Base, TimestampMixin):
    __tablename__ = "newsletter_subscribers"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    email: Mapped[str] = mapped_column(String(320), unique=True)  # always lower case
    name: Mapped[str] = mapped_column(String(200), default="")
    user_id: Mapped[str | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    source: Mapped[str] = mapped_column(String(20), default="website")  # signup | website | customers | admin
    status: Mapped[str] = mapped_column(String(12), default="pending", index=True)  # pending | subscribed | unsubscribed
    token: Mapped[str] = mapped_column(String(64), unique=True)  # the secret in their confirm and unsubscribe links
    confirmed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    unsubscribed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    resend_synced_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)  # in the Resend segment since
    who: Mapped[str] = mapped_column(String(12), default="", server_default="", index=True)  # who they say they are (see WHO in services/newsletter.py); empty = not said
    confirm_sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class NewsletterIssue(Base, TimestampMixin):
    __tablename__ = "newsletter_issues"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    subject: Mapped[str] = mapped_column(String(200))
    preheader: Mapped[str] = mapped_column(String(200), default="")
    body: Mapped[str] = mapped_column(Text, default="")  # plain text, blank line between paragraphs
    button_label: Mapped[str] = mapped_column(String(60), default="")
    button_url: Mapped[str] = mapped_column(String(500), default="")
    status: Mapped[str] = mapped_column(String(10), default="draft", index=True)  # draft | sending | sent | failed
    audience: Mapped[int] = mapped_column(Integer, default=0)  # how many were on the list when it went out
    broadcast_id: Mapped[str] = mapped_column(String(64), default="")
    error: Mapped[str] = mapped_column(String(300), default="")
    sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_by: Mapped[str] = mapped_column(String(320), default="")
    sent_by: Mapped[str] = mapped_column(String(320), default="")
