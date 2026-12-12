"""Blog and knowledge-base articles, written and published from the back office (alongside case studies)."""

from datetime import datetime

from sqlalchemy import DateTime, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin, new_id


class BlogPost(Base, TimestampMixin):
    __tablename__ = "blog_posts"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    slug: Mapped[str] = mapped_column(String(120), unique=True)
    status: Mapped[str] = mapped_column(String(10), default="draft", index=True)  # draft | published
    category: Mapped[str] = mapped_column(String(20), default="Blog")  # Blog | Knowledge Base
    cover: Mapped[str] = mapped_column(String(10), default="green")  # green | dark | white
    title: Mapped[str] = mapped_column(String(200), default="")
    excerpt: Mapped[str] = mapped_column(String(400), default="")
    body: Mapped[str] = mapped_column(Text, default="")  # "## Heading", "- bullet", blank line between paragraphs
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True, index=True)
    created_by: Mapped[str] = mapped_column(String(320), default="")
    updated_by: Mapped[str] = mapped_column(String(320), default="")
