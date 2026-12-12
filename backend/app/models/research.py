"""Research: finding outlets and the contacts they publish, kept apart from the contact list until a person approves them."""

from datetime import datetime

from sqlalchemy import JSON, Boolean, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin, new_id, utcnow


class ResearchRun(Base, TimestampMixin):
    """One piece of research: a list of websites, a page that lists many outlets, or a search. It reads each site's own public pages."""

    __tablename__ = "research_runs"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    name: Mapped[str] = mapped_column(String(120))
    mode: Mapped[str] = mapped_column(String(10))  # sites | directory | search
    seeds: Mapped[list] = mapped_column(
        JSON, default=list
    )  # the websites, the directory page, or the search words, as typed
    country: Mapped[str] = mapped_column(
        String(100), default=""
    )  # a hint for a search, and the country given to what is found
    max_sites: Mapped[int] = mapped_column(Integer, default=25)
    list_name: Mapped[str] = mapped_column(String(200), default="")  # the list approved contacts are put in
    status: Mapped[str] = mapped_column(
        String(10), default="queued", index=True
    )  # queued | running | done | failed | cancelled
    queue: Mapped[list] = mapped_column(JSON, default=list)  # sites still to read
    sites_total: Mapped[int] = mapped_column(Integer, default=0)
    sites_done: Mapped[int] = mapped_column(Integer, default=0)
    sites_blocked: Mapped[int] = mapped_column(
        Integer, default=0
    )  # could not be read (robots.txt, errors, not a public site)
    options: Mapped[dict] = mapped_column(JSON, default=dict)  # {days}: how far back to read a platform's articles
    articles_read: Mapped[int] = mapped_column(Integer, default=0)  # coverage research: platform articles read
    companies_found: Mapped[int] = mapped_column(
        Integer, default=0
    )  # coverage research: companies those articles announced or featured
    seen: Mapped[list] = mapped_column(
        JSON, default=list
    )  # companies and articles already taken, so nothing is read twice
    error: Mapped[str] = mapped_column(String(300), default="")
    leased_until: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )  # one worker reads a run at a time
    created_by: Mapped[str] = mapped_column(String(320), default="")
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class ResearchFinding(Base):
    """One thing found on a website: an outlet, with an email and/or a person, and the exact page each came from."""

    __tablename__ = "research_findings"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    run_id: Mapped[str] = mapped_column(ForeignKey("research_runs.id", ondelete="CASCADE"), index=True)
    domain: Mapped[str] = mapped_column(String(253), index=True)
    outlet: Mapped[str] = mapped_column(String(300), default="")
    website: Mapped[str] = mapped_column(String(500), default="")
    country: Mapped[str] = mapped_column(String(100), default="")
    city: Mapped[str] = mapped_column(String(100), default="")
    email: Mapped[str | None] = mapped_column(String(320), nullable=True)
    email_kind: Mapped[str] = mapped_column(String(10), default="")
    contact_name: Mapped[str] = mapped_column(String(200), default="")
    contact_title: Mapped[str] = mapped_column(String(200), default="")
    email_source: Mapped[str] = mapped_column(String(600), default="")  # the page the email was published on
    name_source: Mapped[str] = mapped_column(String(600), default="")  # the page the person was named on
    evidence: Mapped[str] = mapped_column(
        Text, default=""
    )  # the words on the page around it, so a reviewer can see it was really there
    article_url: Mapped[str] = mapped_column(
        String(600), default=""
    )  # coverage research: the platform article that announced or featured the company
    article_title: Mapped[str] = mapped_column(String(400), default="")
    one_liner: Mapped[str] = mapped_column(Text, default="")  # what the article says the company does
    announced: Mapped[str] = mapped_column(
        String(300), default=""
    )  # what the article says happened (a launch, a funding round...)
    note: Mapped[str] = mapped_column(
        String(200), default=""
    )  # e.g. "already in your list", "personal address", "no published contact found"
    status: Mapped[str] = mapped_column(String(10), default="pending", index=True)  # pending | approved | rejected
    prospect_id: Mapped[str | None] = mapped_column(String(32), nullable=True)
    found_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class ResearchWatch(Base, TimestampMixin):
    """Research that repeats on its own: every so many hours it starts a fresh run over the same sources and, if asked, adds what it is sure of to the list."""

    __tablename__ = "research_watches"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    name: Mapped[str] = mapped_column(String(120))
    mode: Mapped[str] = mapped_column(String(10))
    seeds: Mapped[list] = mapped_column(JSON, default=list)
    country: Mapped[str] = mapped_column(String(100), default="")
    max_sites: Mapped[int] = mapped_column(Integer, default=25)
    list_name: Mapped[str] = mapped_column(String(200), default="")
    days: Mapped[int] = mapped_column(Integer, default=30)
    every_hours: Mapped[int] = mapped_column(Integer, default=24)
    auto_approve: Mapped[bool] = mapped_column(
        Boolean, default=True
    )  # contacts with a published email go straight into the list
    enabled: Mapped[bool] = mapped_column(Boolean, default=True, index=True)
    last_run_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_by: Mapped[str] = mapped_column(String(320), default="")
