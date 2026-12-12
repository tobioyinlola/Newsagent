"""Prospects: startups and companies we may reach out to, with where each one (and each contact detail) came from."""

from datetime import datetime

from sqlalchemy import JSON, Boolean, DateTime, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin, new_id, utcnow


class Prospect(Base, TimestampMixin):
    __tablename__ = "prospects"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    key: Mapped[str] = mapped_column(String(400), unique=True)  # "domain|company", so importing the same list again never duplicates
    company: Mapped[str] = mapped_column(String(300), index=True)
    website: Mapped[str] = mapped_column(String(500), default="")
    domain: Mapped[str] = mapped_column(String(253), index=True)
    one_liner: Mapped[str] = mapped_column(Text, default="")
    sector: Mapped[str] = mapped_column(String(200), default="")
    region: Mapped[str] = mapped_column(String(20), default="", index=True)  # us | uk | eu | africa | mena | ksa | uae | other
    country: Mapped[str] = mapped_column(String(100), default="")
    city: Mapped[str] = mapped_column(String(100), default="")
    # Where we found the company: the accelerator or investor, its batch, and the exact page that listed it.
    source: Mapped[str] = mapped_column(String(200), default="", index=True)
    batch: Mapped[str] = mapped_column(String(50), default="")
    source_page: Mapped[str] = mapped_column(String(600), default="")
    contact_name: Mapped[str] = mapped_column(String(200), default="")
    contact_title: Mapped[str] = mapped_column(String(200), default="")
    email: Mapped[str | None] = mapped_column(String(320), nullable=True, unique=True)
    email_kind: Mapped[str] = mapped_column(String(10), default="")  # person | role | general | unusable
    email_source: Mapped[str] = mapped_column(String(600), default="")  # the page that published it
    mail_server_ok: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    # ready (a usable address) | needs_contact (alive, nothing usable yet) | excluded | contacted | replied | signed_up | do_not_contact
    status: Mapped[str] = mapped_column(String(20), default="needs_contact", index=True)
    excluded_reason: Mapped[str] = mapped_column(String(200), default="")
    flags: Mapped[list] = mapped_column(JSON, default=list)  # e.g. ["shared_domain", "duplicate_email_dropped"]
    # Where every other detail came from, so nothing is in the list without a reference: {"location": "https://...", "contact_name": "https://..."}
    sources: Mapped[dict] = mapped_column(JSON, default=dict)
    notes: Mapped[str] = mapped_column(Text, default="")
    updated_by: Mapped[str] = mapped_column(String(320), default="")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)
