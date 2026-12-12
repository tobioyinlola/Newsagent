"""Outreach campaigns to prospects: reusable email templates, a campaign that sends one to a list of contacts, and one row per email sent."""

from datetime import datetime

from sqlalchemy import JSON, Boolean, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin, new_id, utcnow


class ProspectTemplate(Base, TimestampMixin):
    """An email the team wrote (or had the agent write) once, with merge fields like {{first_name}} and {{company}}."""

    __tablename__ = "prospect_templates"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    name: Mapped[str] = mapped_column(String(120), unique=True)
    subject: Mapped[str] = mapped_column(String(250))
    body: Mapped[str] = mapped_column(Text)
    created_by: Mapped[str] = mapped_column(String(320), default="")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class ProspectCampaign(Base, TimestampMixin):
    """One email (a copy of a template, fixed when the campaign is made) sent a few at a time to the ready contacts that match a filter.
    While it runs, contacts added later that match are picked up too."""

    __tablename__ = "prospect_campaigns"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    name: Mapped[str] = mapped_column(String(120))
    template_id: Mapped[str | None] = mapped_column(ForeignKey("prospect_templates.id", ondelete="SET NULL"), nullable=True)
    subject: Mapped[str] = mapped_column(String(250))
    body: Mapped[str] = mapped_column(Text)
    audience: Mapped[dict] = mapped_column(JSON, default=dict)  # {source, region}: who is picked, always only contacts that are "ready"
    daily_cap: Mapped[int] = mapped_column(Integer, default=30)
    gap_minutes: Mapped[int] = mapped_column(Integer, default=5)
    personalise: Mapped[bool] = mapped_column(Boolean, default=False)  # the agent writes one personal line per contact, for {{personal_line}}
    personal_brief: Mapped[str] = mapped_column(Text, default="")  # the angle to take, in the team's words
    # One follow-up, sent in the same thread to people who have not replied after this many days. No body = no follow-up. A blank subject reads "Re: " + the first one.
    followup_subject: Mapped[str] = mapped_column(String(250), default="")
    followup_body: Mapped[str] = mapped_column(Text, default="")
    followup_after_days: Mapped[int] = mapped_column(Integer, default=4)
    status: Mapped[str] = mapped_column(String(10), default="draft", index=True)  # draft | running | paused | stopped
    paused_reason: Mapped[str] = mapped_column(String(300), default="")
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_by: Mapped[str] = mapped_column(String(320), default="")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class ProspectSend(Base):
    """One email to one contact in one campaign (a contact is written to once per campaign)."""

    __tablename__ = "prospect_sends"
    __table_args__ = (UniqueConstraint("campaign_id", "prospect_id"),)
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    campaign_id: Mapped[str] = mapped_column(ForeignKey("prospect_campaigns.id", ondelete="CASCADE"), index=True)
    prospect_id: Mapped[str] = mapped_column(ForeignKey("prospects.id", ondelete="CASCADE"), index=True)
    email: Mapped[str] = mapped_column(String(320))
    reply_token: Mapped[str] = mapped_column(String(40), unique=True)  # the secret in name+<code>@gmail.com, so a reply finds its way back
    status: Mapped[str] = mapped_column(String(10), default="sent", index=True)  # sent | replied | stopped (asked us to stop) | failed | skipped (blocked before sending)
    subject: Mapped[str] = mapped_column(String(300), default="")
    body: Mapped[str] = mapped_column(Text, default="")
    error: Mapped[str] = mapped_column(String(300), default="")
    message_id: Mapped[str] = mapped_column(String(300), default="")
    followup_sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True, index=True)
    followup_subject: Mapped[str] = mapped_column(String(300), default="")
    followup_body: Mapped[str] = mapped_column(Text, default="")
    followup_error: Mapped[str] = mapped_column(String(300), default="")
    personal_line: Mapped[str] = mapped_column(Text, default="")  # what the agent wrote for this person ("" when it had nothing real to say)
    reply: Mapped[str] = mapped_column(Text, default="")
    sent_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)
    replied_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
