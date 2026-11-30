"""Case studies: how organisations use Cover Founder, and what they got. Written and published from the back office."""

from datetime import datetime

from sqlalchemy import JSON, Boolean, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin, new_id


class CaseStudy(Base, TimestampMixin):
    __tablename__ = "case_studies"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    slug: Mapped[str] = mapped_column(String(120), unique=True)
    status: Mapped[str] = mapped_column(String(10), default="draft", index=True)  # draft | published
    featured: Mapped[bool] = mapped_column(Boolean, default=False)
    sort: Mapped[int] = mapped_column(Integer, default=0)
    org_name: Mapped[str] = mapped_column(String(200), default="")
    org_website: Mapped[str] = mapped_column(String(300), default="")
    industry: Mapped[str] = mapped_column(String(80), default="")
    country: Mapped[str] = mapped_column(String(80), default="")
    title: Mapped[str] = mapped_column(String(200), default="")
    summary: Mapped[str] = mapped_column(String(400), default="")
    challenge: Mapped[str] = mapped_column(Text, default="")
    solution: Mapped[str] = mapped_column(Text, default="")
    outcome: Mapped[str] = mapped_column(Text, default="")
    results: Mapped[list] = mapped_column(JSON, default=list)  # [{value: "3x", label: "more press coverage"}]
    quote_text: Mapped[str] = mapped_column(Text, default="")
    quote_name: Mapped[str] = mapped_column(String(120), default="")
    quote_role: Mapped[str] = mapped_column(String(160), default="")
    services: Mapped[list] = mapped_column(JSON, default=list)  # ["AI interview", "News video", "Press distribution"]
    video_url: Mapped[str] = mapped_column(String(500), default="")
    cover_image_id: Mapped[str | None] = mapped_column(String(32), nullable=True)
    logo_image_id: Mapped[str | None] = mapped_column(String(32), nullable=True)
    gallery: Mapped[list] = mapped_column(JSON, default=list)  # [{id, caption}]
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True, index=True)
    created_by: Mapped[str] = mapped_column(String(320), default="")
    updated_by: Mapped[str] = mapped_column(String(320), default="")


class CaseStudyImage(Base, TimestampMixin):
    __tablename__ = "case_study_images"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    case_study_id: Mapped[str] = mapped_column(ForeignKey("case_studies.id", ondelete="CASCADE"), index=True)
    key: Mapped[str] = mapped_column(String(500), unique=True)
    content_type: Mapped[str] = mapped_column(String(80))
    size_bytes: Mapped[int] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(String(20), default="pending")  # pending | clean | rejected
    filename: Mapped[str] = mapped_column(Text)
