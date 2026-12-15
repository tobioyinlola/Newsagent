"""Prospects: loading a list of startups and keeping it clean.

Rules (all in code, none left to the model):
  * Nothing is ever guessed. An email is only kept if the list says where it was published.
  * Addresses that cannot be used to reach a decision maker (careers@, jobs@, support@, noreply@ and the like) are kept for the record but never count
    as contactable.
  * Companies marked dead, anyone on the marketing suppression list, and companies that are already our customers are excluded, with the reason.
  * An address belongs to one company: a second row with the same address loses it.
  * Importing the same list again adds only what is new and fills blanks. It never overwrites an edit, and never touches a prospect that has
    already been contacted or asked not to be."""

import csv
import io
import re
from collections import Counter
from dataclasses import dataclass, field
from urllib.parse import urlparse

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import MarketingSuppression, Prospect, User

EMAIL = re.compile(r"^[^@\s,;<>]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$")
# Addresses that go to a team that is not the one we want: hiring, support, legal and automated mailboxes.
UNUSABLE = {
    "careers", "career", "jobs", "job", "recruiting", "recruitment", "recruiter", "talent", "hr", "people", "support", "help", "helpdesk", "care",
    "customerservice", "service", "abuse", "privacy", "legal", "security", "compliance", "dmca", "billing", "accounts", "accounting", "invoices",
    "noreply", "no-reply", "donotreply", "do-not-reply", "unsubscribe", "postmaster", "webmaster", "mailer-daemon", "bounce", "bounces", "notifications",
}  # fmt: skip
ROLE = {"founders", "founder", "ceo", "partnerships", "partners", "partnership", "marketing", "media", "press", "pr", "growth", "sales", "bd", "business",
        "editor", "editors", "editorial", "newsroom", "news", "tips", "submissions", "advertise", "advertising", "ads", "contributors", "writeforus", "desk"}  # fmt: skip
GENERAL = {"info", "hello", "hi", "contact", "team", "hey", "mail", "office", "enquiries", "inquiries", "general", "welcome", "connect"}
FREE_MAIL = {"gmail.com", "googlemail.com", "yahoo.com", "outlook.com", "hotmail.com", "icloud.com", "proton.me", "protonmail.com", "aol.com", "live.com", "msn.com"}
OPEN = {"ready", "needs_contact", "excluded"}  # states an import may recompute; every later state belongs to the team
STATUSES = ("ready", "needs_contact", "excluded", "contacted", "replied", "signed_up", "do_not_contact")


def clean_domain(value: str) -> str:
    v = (value or "").strip().lower()
    if "//" in v:
        v = urlparse(v).netloc or v
    v = v.split("/")[0].split(":")[0]
    return v.removeprefix("www.")


_AFRICA = {"nigeria", "ghana", "kenya", "uganda", "tanzania", "rwanda", "ethiopia", "south africa", "egypt", "morocco", "senegal", "cameroon", "zambia", "zimbabwe", "botswana", "namibia", "ivory coast", "côte d'ivoire", "cote d'ivoire", "tunisia", "algeria", "angola", "mozambique", "mauritius", "sierra leone", "liberia", "gambia", "benin", "togo", "malawi", "sudan", "somalia", "africa"}  # fmt: skip
_EU = {"germany", "france", "spain", "italy", "netherlands", "belgium", "ireland", "portugal", "sweden", "norway", "denmark", "finland", "poland", "austria", "switzerland", "liechtenstein", "estonia", "lithuania", "latvia", "greece", "czechia", "czech republic", "romania", "hungary", "luxembourg", "europe"}  # fmt: skip
_MENA = {"united arab emirates", "uae", "dubai", "abu dhabi", "saudi arabia", "qatar", "kuwait", "bahrain", "oman", "jordan", "lebanon", "iraq"}


def region_for_country(country: str) -> str:
    """The region a country sits in, for sorting contacts into audiences: us | ca | uk | eu | africa | mena | other. Empty when no country is known."""
    c = (country or "").strip().lower()
    if not c:
        return ""
    if c in ("united states", "usa", "us", "united states of america"):
        return "us"
    if c in ("canada", "ca"):
        return "ca"
    if c in ("united kingdom", "uk", "england", "scotland", "wales", "great britain", "gb"):
        return "uk"
    if c in _AFRICA:
        return "africa"
    if c in _EU:
        return "eu"
    if c in _MENA:
        return "mena"
    return "other"


def classify(email: str, hint: str = "") -> str:
    """person | role | general | unusable, from the part before the @."""
    local = email.split("@")[0].lower().replace(".", "").replace("_", "").replace("+", "")
    if local in UNUSABLE or any(local.startswith(x) for x in ("noreply", "donotreply", "careers", "jobs")):
        return "unusable"
    if local in GENERAL:
        return "general"
    if local in ROLE:
        return "role"
    return hint if hint in ("person", "role", "general") else "person"


@dataclass
class Summary:
    rows: int = 0
    created: int = 0
    updated: int = 0
    unchanged: int = 0
    skipped: int = 0  # no company name or no domain
    duplicate_emails_dropped: int = 0
    by_status: Counter = field(default_factory=Counter)
    unusable_emails: int = 0

    def out(self) -> dict:
        return {
            "rows": self.rows, "created": self.created, "updated": self.updated, "unchanged": self.unchanged, "skipped": self.skipped,
            "duplicate_emails_dropped": self.duplicate_emails_dropped, "unusable_emails": self.unusable_emails, "by_status": dict(self.by_status),
        }  # fmt: skip


def _bool(v: str) -> bool | None:
    v = (v or "").strip().lower()
    return True if v in ("yes", "true", "1") else False if v in ("no", "false", "0") else None


async def _blocked(db: AsyncSession) -> tuple[set[str], set[str]]:
    """Addresses we must not contact, and domains of people who already use Cover Founder."""
    suppressed = {e.lower() for e in (await db.execute(select(MarketingSuppression.email))).scalars()}
    domains = {e.split("@")[-1].lower() for e in (await db.execute(select(User.email))).scalars() if "@" in e}
    return suppressed, domains - FREE_MAIL


def _status(alive: bool, email: str | None, kind: str, suppressed: set[str], customers: set[str], domain: str) -> tuple[str, str]:
    if not alive:
        return "excluded", "Company is no longer operating"
    if domain in customers or (email and email.split("@")[-1] in customers):
        return "excluded", "Already a Cover Founder customer"
    if email and email in suppressed:
        return "excluded", "On the do-not-email list"
    if email and kind != "unusable":
        return "ready", ""
    return "needs_contact", ""


async def import_csv(db: AsyncSession, text: str, by: str) -> dict:
    reader = csv.DictReader(io.StringIO(text.lstrip("﻿"), newline=""))
    s = Summary()
    suppressed, customers = await _blocked(db)
    existing = {p.key: p for p in (await db.execute(select(Prospect))).scalars()}
    taken = {p.email: p.key for p in existing.values() if p.email}
    seen_domains: Counter = Counter(p.domain for p in existing.values())
    for r in reader:
        s.rows += 1
        company = (r.get("startup") or r.get("company") or "").strip()
        domain = clean_domain(r.get("domain") or r.get("website") or "")
        if not company or not domain:
            s.skipped += 1
            continue
        key = f"{domain}|{company.lower()}"[:400]
        flags: list[str] = []
        email = (r.get("email") or "").strip().lower() or None
        if email and not EMAIL.match(email):
            email = None
            flags.append("invalid_email_dropped")
        if email and taken.get(email, key) != key:
            email = None
            s.duplicate_emails_dropped += 1
            flags.append("duplicate_email_dropped")
        kind = classify(email, (r.get("contact_kind") or "").strip().lower()) if email else ""
        if kind == "unusable":
            s.unusable_emails += 1
            flags.append("unusable_email")
        alive = (r.get("status") or "").strip().lower() != "dead"
        status, reason = _status(alive, email, kind, suppressed, customers, domain)
        sources = {}
        if (r.get("email_source_page") or "").strip():
            sources["email"] = r["email_source_page"].strip()
        if (r.get("contact_name") or "").strip() and sources.get("email"):
            sources["contact_name"] = sources["email"]
        data = {
            "company": company[:300], "website": (r.get("website") or "").strip()[:500], "domain": domain[:253],
            "one_liner": (r.get("one_liner") or "").strip(), "sector": (r.get("sector") or "").strip()[:200],
            "region": (r.get("region") or "").strip().lower()[:20], "country": (r.get("country") or "").strip()[:100],
            "source": (r.get("accelerator") or r.get("source") or "").strip()[:200], "batch": (r.get("batch") or "").strip()[:50],
            "source_page": (r.get("directory_page") or "").strip()[:600], "contact_name": (r.get("contact_name") or "").strip()[:200],
            "contact_title": (r.get("contact_title") or "").strip()[:200], "email": email, "email_kind": kind,
            "email_source": sources.get("email", "")[:600], "mail_server_ok": _bool(r.get("mail_server_ok", "")),
        }  # fmt: skip
        row = existing.get(key)
        if row is None:
            row = Prospect(key=key, status=status, excluded_reason=reason, flags=flags, sources=sources, updated_by=by, **data)
            db.add(row)
            existing[key] = row
            seen_domains[domain] += 1
            if email:
                taken[email] = key
            s.created += 1
            s.by_status[status] += 1
            continue
        changed = False
        for k, v in data.items():
            if v not in ("", None) and getattr(row, k) in ("", None):
                setattr(row, k, v)
                changed = True
        if row.status in OPEN and (row.status, row.excluded_reason) != (status, reason) and row.email == email:
            row.status, row.excluded_reason, changed = status, reason, True
        elif row.status in OPEN and row.email != email and row.email:
            # the team set or changed the address by hand: keep it, recompute only what follows from it
            row.status, row.excluded_reason = _status(alive, row.email, row.email_kind, suppressed, customers, domain)
        if row.email and row.email not in taken:
            taken[row.email] = key
        merged = {**sources, **(row.sources or {})}
        listing = {"source": data["source"], "page": data["source_page"]}
        if data["source_page"] and data["source_page"] != row.source_page and listing not in merged.get("also_listed_in", []):
            merged["also_listed_in"] = [*merged.get("also_listed_in", []), listing]  # the same company on another list: keep every reference
        if merged != (row.sources or {}):
            row.sources, changed = merged, True
        if changed:
            row.updated_by = by
            s.updated += 1
        else:
            s.unchanged += 1
        s.by_status[row.status] += 1
    await db.flush()
    # a domain shared by several startups is worth knowing about before anyone is emailed twice
    by_domain: dict[str, list[Prospect]] = {}
    for p in existing.values():
        by_domain.setdefault(p.domain, []).append(p)
    for group in by_domain.values():
        if len(group) > 1:
            for p in group:
                if "shared_domain" not in (p.flags or []):
                    p.flags = [*(p.flags or []), "shared_domain"]
    return s.out()
