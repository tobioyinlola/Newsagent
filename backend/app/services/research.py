"""Research for outreach: read the public pages of outlets and blogs, and keep what they publish about who to contact, with the page it came from.

What it will and will not do:
  * It reads only public pages, as a polite visitor: it identifies itself, obeys robots.txt, never reads more than a few pages of a site, pauses
    between requests, and refuses any address that is not on the public internet (the same guard the brand import uses).
  * It never guesses. An email is kept only if it is written on a page; a name only if the page says it. Every finding carries the page it came
    from and the words around it.
  * Nothing it finds can be emailed. Findings wait for a person to approve them; only then do they become contacts."""

import asyncio
import logging
import re
from dataclasses import dataclass, field
from datetime import timedelta
from html.parser import HTMLParser
from urllib import robotparser
from urllib.parse import urljoin, urlparse

import httpx
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.models import MarketingSuppression, OutreachOptout, Prospect, ResearchFinding, ResearchRun
from app.models.base import utcnow
from app.services import brand
from app.services import prospects as plist

log = logging.getLogger("research")
UA = "CoverFounderBot/1.0 (+https://www.coverfounder.com)"
MAX_BYTES = 1_000_000
PAGES_PER_SITE = 8
SITE_SECONDS = 90
DELAY_S = 1.0
SITES_PER_TICK = 2
MAX_ACTIVE_RUNS = 3
CANDIDATE_PATHS = ["/contact", "/contact-us", "/about", "/about-us", "/team", "/our-team", "/staff", "/advertise", "/advertising", "/write-for-us", "/editorial", "/press"]
LINK_WORDS = ("contact", "about", "team", "advertis", "write-for", "writeforus", "editor", "staff", "submit", "press", "partner", "tips", "masthead")
# sites that are never the outlet itself
SKIP_DOMAINS = {
    "facebook.com", "twitter.com", "x.com", "instagram.com", "linkedin.com", "youtube.com", "youtu.be", "tiktok.com", "pinterest.com", "reddit.com",
    "wikipedia.org", "wikimedia.org", "google.com", "bing.com", "apple.com", "amazon.com", "github.com", "medium.com", "t.me", "wa.me", "whatsapp.com",
    "feedspot.com", "w3.org", "schema.org", "cloudflare.com", "wordpress.com", "blogspot.com", "wix.com", "squarespace.com", "archive.org",
}  # fmt: skip
NOISE_EMAIL_DOMAINS = {"example.com", "domain.com", "email.com", "yourdomain.com", "sentry.io", "wixpress.com", "sentry-next.wixpress.com", "godaddy.com"}
FILE_TLDS = {"png", "jpg", "jpeg", "gif", "svg", "webp", "css", "js", "ico", "woff", "woff2", "pdf", "mp4"}
EMAIL_RE = re.compile(r"[A-Za-z0-9._%+\-]+@[A-Za-z0-9\-]+(?:\.[A-Za-z0-9\-]+)+")


class Unreadable(Exception):
    """A site that cannot or must not be read, with the reason in plain words."""


# ---------- reading one page ----------
class _Page(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.text: list[str] = []
        self.links: list[tuple[str, str]] = []
        self.mailtos: list[str] = []
        self.title = ""
        self.meta: dict[str, str] = {}
        self._skip = 0
        self._title = False
        self._href: str | None = None
        self._anchor: list[str] = []

    def handle_starttag(self, tag, attrs):
        a = {k: (v or "") for k, v in attrs}
        if tag in ("script", "style", "noscript", "svg"):
            self._skip += 1
        elif tag == "title":
            self._title = True
        elif tag == "meta" and (a.get("property") or a.get("name")):
            self.meta[(a.get("property") or a.get("name")).lower()] = a.get("content", "")
        elif tag == "a" and a.get("href"):
            href = a["href"].strip()
            if href.lower().startswith("mailto:"):
                self.mailtos.append(href[7:].split("?")[0].strip())
            else:
                self._href, self._anchor = href, []
        if tag in ("p", "div", "br", "li", "h1", "h2", "h3", "h4", "tr", "section", "td", "th", "address", "footer", "header"):
            self.text.append("\n")

    def handle_endtag(self, tag):
        if tag in ("p", "div", "li", "h1", "h2", "h3", "h4", "tr", "section", "td", "th", "ul", "ol", "table", "address", "footer", "header"):
            self.text.append("\n")  # so the end of one paragraph is never glued to the next word
        if tag in ("script", "style", "noscript", "svg") and self._skip:
            self._skip -= 1
        elif tag == "title":
            self._title = False
        elif tag == "a" and self._href is not None:
            self.links.append((self._href, " ".join("".join(self._anchor).split())))
            self._href = None

    def handle_data(self, data):
        if self._skip:
            return
        if self._title:
            self.title += data
        else:
            self.text.append(data)
            if self._href is not None:
                self._anchor.append(data)


@dataclass
class Page:
    url: str
    title: str = ""
    site_name: str = ""
    text: str = ""
    links: list[tuple[str, str]] = field(default_factory=list)  # (absolute address, words on the link)
    mailtos: list[str] = field(default_factory=list)


def parse_page(url: str, html: str) -> Page:
    p = _Page()
    p.feed(html[:MAX_BYTES])
    text = re.sub(r"[ \t\r\f\v]+", " ", "".join(p.text))
    text = re.sub(r"\n\s*\n+", "\n", text).strip()
    return Page(
        url=url, title=" ".join(p.title.split()), site_name=p.meta.get("og:site_name", "").strip(), text=text,
        links=[(urljoin(url, h), t) for h, t in p.links if not h.startswith(("#", "javascript:", "tel:"))], mailtos=p.mailtos,
    )  # fmt: skip


def host_of(url: str) -> str:
    return (urlparse(url).hostname or "").lower().removeprefix("www.")


def same_site(a: str, b: str) -> bool:
    return a == b or a.endswith("." + b) or b.endswith("." + a)


async def fetch(url: str) -> Page:
    """One public page, safely: the address is checked and pinned, redirects are followed by hand (and must stay on the same site), the body is capped."""
    start = host_of(url)
    current = url
    async with httpx.AsyncClient(timeout=10, headers={"User-Agent": UA, "Accept": "text/html,application/xhtml+xml"}) as client:
        for _ in range(4):
            try:
                ip = await asyncio.to_thread(brand.resolve_public, current)
            except brand.UnsafeUrl as e:
                raise Unreadable(str(e)) from e
            target, host_header, ext = brand.pin_to_ip(current, ip)
            try:
                async with client.stream("GET", target, headers=host_header, extensions=ext, follow_redirects=False) as r:
                    if r.is_redirect:
                        current = urljoin(current, r.headers.get("location", ""))
                        if not same_site(host_of(current), start):
                            raise Unreadable("It sends visitors to a different website.")
                        continue
                    if r.status_code >= 400:
                        raise Unreadable(f"The page answered {r.status_code}.")
                    if "html" not in r.headers.get("content-type", "text/html").lower():
                        raise Unreadable("Not a web page.")
                    body = b""
                    async for chunk in r.aiter_bytes():
                        body += chunk
                        if len(body) > MAX_BYTES:
                            break
                    return parse_page(current, body.decode(r.encoding or "utf-8", errors="replace"))
            except httpx.HTTPError as e:
                raise Unreadable("Could not load it: " + type(e).__name__) from e
        raise Unreadable("Too many redirects.")


async def robots_for(base: str) -> robotparser.RobotFileParser | None:
    """The site's rules for visitors like us. None means the site could not be checked, so it is left alone."""
    rp = robotparser.RobotFileParser()
    try:
        ip = await asyncio.to_thread(brand.resolve_public, base)
        target, host_header, ext = brand.pin_to_ip(base.rstrip("/") + "/robots.txt", ip)
        async with httpx.AsyncClient(timeout=10, headers={"User-Agent": UA}) as client:
            r = await client.get(target, headers=host_header, extensions=ext, follow_redirects=False)
    except (httpx.HTTPError, brand.UnsafeUrl):
        return None
    if r.status_code >= 500:
        return None
    if r.status_code >= 400 or r.is_redirect:
        rp.parse([])  # no rules published: everything is allowed
    else:
        rp.parse(r.text[:200_000].splitlines())
    return rp


# ---------- what a page says ----------
def emails_in(page: Page, site_host: str) -> dict[str, str]:
    """Every usable address written on the page: {email: the words around it}. Only the outlet's own domain, or a personal mailbox an editor published."""
    found: dict[str, str] = {}
    for raw in [*page.mailtos, *EMAIL_RE.findall(page.text)]:
        e = raw.strip().strip(".,;:()<>[]\"'").lower()
        for m in EMAIL_RE.finditer(e):
            e = m.group(0)
            break
        if not plist.EMAIL.match(e):
            continue
        local, domain = e.rsplit("@", 1)
        if domain.rsplit(".", 1)[-1] in FILE_TLDS or domain in NOISE_EMAIL_DOMAINS or re.search(r"@\d+x\.", e):
            continue
        if not (same_site(domain, site_host) or domain in plist.FREE_MAIL):
            continue
        if e not in found:
            i = page.text.lower().find(e)
            found[e] = " ".join(page.text[max(0, i - 120) : i + len(e) + 120].split()) if i >= 0 else ""
    return found


def pick_pages(home: Page, base: str) -> list[str]:
    """The few pages worth reading: the contact, about, team and advertising pages the site itself links to, then the usual addresses."""
    host = host_of(base)
    out: list[str] = []
    for href, words in home.links:
        u = urlparse(href)
        if u.scheme in ("http", "https") and same_site(host_of(href), host) and any(k in (u.path + " " + words).lower() for k in LINK_WORDS):
            clean = href.split("#")[0]
            if clean not in out and clean.rstrip("/") != home.url.rstrip("/"):
                out.append(clean)
    for path in CANDIDATE_PATHS:
        guess = urljoin(base, path)
        if guess not in out:
            out.append(guess)
    return out[: PAGES_PER_SITE - 1]


def _norm(s: str) -> str:
    return " ".join(s.lower().split())


def grounded(text: str, value: str) -> bool:
    return bool(value) and _norm(value) in _norm(text)


def clean_name(n: str) -> str:
    n = " ".join(n.split())
    return n if 2 <= len(n.split()) <= 5 and re.fullmatch(r"[^\W\d_][^\W\d_.'’\- ]*(?:[ .'’\-]+[^\W\d_][^\W\d_.'’\-]*)+\.?", n) else ""


@dataclass
class SiteResult:
    findings: list[dict]
    pages_read: int = 0


async def read_site(site: str, country_hint: str = "", fetcher=None) -> SiteResult:
    """Everything one outlet publishes about who to contact. Raises Unreadable when the site cannot or must not be read."""
    from app.integrations import registry

    fetcher = fetcher or fetch
    base = site.rstrip("/")
    host = host_of(base)
    rp = await robots_for(base) if fetcher is fetch else robotparser.RobotFileParser()
    if rp is None:
        raise Unreadable("Its robots.txt could not be checked, so it was left alone.")
    allowed = lambda u: rp.can_fetch(UA, u) if fetcher is fetch else True  # noqa: E731
    if not allowed(base + "/"):
        raise Unreadable("The site asks automated visitors to stay out (robots.txt).")
    home = await fetcher(base + "/")
    pages = [home]
    for u in pick_pages(home, base):
        if len(pages) >= PAGES_PER_SITE:
            break
        if not allowed(u):
            continue
        await asyncio.sleep(DELAY_S if fetcher is fetch else 0)
        try:
            pages.append(await fetcher(u))
        except Unreadable:
            continue  # a page that is not there is normal
    by_url = {p.url: p for p in pages}
    all_emails: dict[str, tuple[str, str]] = {}  # email -> (page, words around it)
    for p in pages:
        for e, words in emails_in(p, host).items():
            all_emails.setdefault(e, (p.url, words))
    people: list[dict] = []
    outlet = home.site_name or re.split(r"\s[|\-–—:]\s", home.title)[0].strip() or host
    country = city = ""
    if any(p.text for p in pages):
        try:
            got = await asyncio.wait_for(registry.get_llm().extract_contacts(base, [{"url": p.url, "text": p.text} for p in pages if p.text]), timeout=60)
        except Exception:  # noqa: BLE001  the emails written on the pages are still kept
            log.warning("research: could not read people from %s", host, exc_info=True)
            got = {}
        country, city = str(got.get("country") or "")[:100], str(got.get("city") or "")[:100]
        for x in (got.get("people") or [])[:12]:
            page = by_url.get(str(x.get("url") or ""))
            name = clean_name(str(x.get("name") or ""))
            if page is None or not name or not grounded(page.text, name):  # the page must say it
                continue
            title = str(x.get("title") or "").strip()[:200]
            email = str(x.get("email") or "").strip().lower()
            people.append({"name": name, "title": title if grounded(page.text, title) else "", "email": email if email in all_emails else "", "url": page.url})
    findings: list[dict] = []
    base_row = {"domain": host, "outlet": outlet[:300], "website": base, "country": country or country_hint[:100], "city": city}
    used: set[str] = set()
    for pe in people:
        if pe["email"]:
            used.add(pe["email"])
            src, words = all_emails[pe["email"]]
            findings.append({**base_row, "email": pe["email"], "contact_name": pe["name"], "contact_title": pe["title"], "email_source": src, "name_source": pe["url"], "evidence": words})
        else:
            findings.append({**base_row, "email": None, "contact_name": pe["name"], "contact_title": pe["title"], "email_source": "", "name_source": pe["url"], "evidence": ""})
    for e, (src, words) in all_emails.items():
        if e not in used:
            findings.append({**base_row, "email": e, "contact_name": "", "contact_title": "", "email_source": src, "name_source": "", "evidence": words})
    if not findings:
        findings.append({**base_row, "email": None, "contact_name": "", "contact_title": "", "email_source": "", "name_source": "", "evidence": "", "note": "No published contact found"})
    return SiteResult(findings, len(pages))


# ---------- which sites ----------
def normalise_site(raw: str) -> str:
    v = raw.strip()
    if not v:
        return ""
    if "//" not in v:
        v = "https://" + v
    u = urlparse(v)
    host = (u.hostname or "").lower()
    if not host or "." not in host or any(host == d or host.endswith("." + d) for d in SKIP_DOMAINS):
        return ""
    return f"{u.scheme}://{host}"


def sites_from(raws: list[str], limit: int) -> list[str]:
    out: list[str] = []
    seen: set[str] = set()
    for raw in raws:
        s = normalise_site(raw)
        if s and host_of(s) not in seen:
            seen.add(host_of(s))
            out.append(s)
    return out[:limit]


async def sites_from_directory(url: str, limit: int, fetcher=None) -> list[str]:
    """A page that lists many outlets (a directory, a ranking, a Wikipedia list): the other websites it links to."""
    page = await (fetcher or fetch)(url)
    own = host_of(url)
    return sites_from([h for h, _ in page.links if not same_site(host_of(h), own)], limit)


async def sites_from_search(query: str, country: str, limit: int, searcher=None) -> list[str]:
    key = get_settings().research_search_api_key
    if not key and searcher is None:
        raise Unreadable("Search is not set up. Add a Brave Search API key (RESEARCH_SEARCH_API_KEY), or give it websites or a directory page instead.")
    out: list[str] = []
    for offset in range(0, 3):  # up to three pages of results
        if searcher is not None:
            urls = await searcher(query, offset)
        else:
            async with httpx.AsyncClient(timeout=15) as client:
                r = await client.get("https://api.search.brave.com/res/v1/web/search", params={"q": query, "count": 20, "offset": offset, **({"country": country[:2].upper()} if len(country) == 2 else {})}, headers={"X-Subscription-Token": key, "Accept": "application/json"})
            if r.status_code != 200:
                raise Unreadable(f"The search service answered {r.status_code}.")
            urls = [x.get("url", "") for x in (r.json().get("web") or {}).get("results", [])]
        out = sites_from([*out, *urls], limit)
        if len(out) >= limit or not urls:
            break
    return out


# ---------- running ----------
async def create_run(db: AsyncSession, by: str, *, name: str, mode: str, seeds: list[str], country: str, max_sites: int, list_name: str) -> ResearchRun:
    active = len((await db.execute(select(ResearchRun.id).where(ResearchRun.status.in_(["queued", "running"])))).scalars().all())
    if active >= MAX_ACTIVE_RUNS:
        raise ValueError(f"{MAX_ACTIVE_RUNS} researches are already running. Wait for one to finish, or cancel one.")
    seeds = [s.strip() for s in seeds if s.strip()][:500]
    if not seeds:
        raise ValueError("Give it something to start from.")
    run = ResearchRun(name=name.strip(), mode=mode, seeds=seeds, country=country.strip(), max_sites=max_sites, list_name=list_name.strip() or name.strip(), created_by=by, queue=[])
    db.add(run)
    await db.flush()
    return run


async def _expand(run: ResearchRun, fetcher=None, searcher=None) -> list[str]:
    if run.mode == "sites":
        return sites_from(run.seeds, run.max_sites)
    if run.mode == "directory":
        return await sites_from_directory(run.seeds[0], run.max_sites, fetcher)
    return await sites_from_search(" ".join(run.seeds) if not run.country else f"{run.seeds[0]} {run.country}", run.country, run.max_sites, searcher)


async def _known_emails(db: AsyncSession) -> set[str]:
    return {e for e in (await db.execute(select(Prospect.email).where(Prospect.email.is_not(None)))).scalars() if e}


async def advance(db: AsyncSession, run: ResearchRun, *, fetcher=None, searcher=None, sites_per_tick: int = SITES_PER_TICK) -> str:
    """Do the next piece of a run. Returns its state afterwards."""
    now = utcnow()
    if run.status == "queued":
        run.started_at = now
        try:
            run.queue = await _expand(run, fetcher, searcher)
        except Unreadable as e:
            run.status, run.error, run.finished_at = "failed", str(e)[:300], now
            await db.commit()
            return run.status
        run.sites_total = len(run.queue)
        run.status = "running"
        if not run.queue:
            run.status, run.error, run.finished_at = "done", "No websites to read.", now
        await db.commit()
        return run.status
    known = await _known_emails(db)
    for _ in range(sites_per_tick):
        await db.refresh(run)
        if run.status != "running":
            return run.status
        if not run.queue:
            break
        site, run.queue = run.queue[0], list(run.queue[1:])
        try:
            res = await asyncio.wait_for(read_site(site, run.country, fetcher), timeout=SITE_SECONDS)
        except (Unreadable, TimeoutError) as e:
            run.sites_blocked += 1
            db.add(ResearchFinding(run_id=run.id, domain=host_of(site), outlet=host_of(site), website=site, note=("Could not be read: " + str(e or "took too long"))[:200], status="rejected"))
        except Exception:  # noqa: BLE001  one broken site never stops the research
            log.exception("research failed on %s", site)
            run.sites_blocked += 1
        else:
            seen: set[tuple[str, str]] = set()
            for f in res.findings:
                key = (f["domain"], f.get("email") or f.get("contact_name") or "")
                if key in seen:
                    continue
                seen.add(key)
                kind = plist.classify(f["email"]) if f.get("email") else ""
                if kind == "unusable":
                    continue
                note = f.get("note", "")
                if f.get("email") and f["email"] in known:
                    note = "Already in your list"
                elif f.get("email") and f["email"].split("@")[1] in plist.FREE_MAIL:
                    note = "A personal mailbox the outlet published"
                db.add(ResearchFinding(run_id=run.id, email_kind=kind, **{**f, "note": note}))
        run.sites_done += 1
        await db.commit()
    if not run.queue and run.status == "running":
        run.status, run.finished_at = "done", utcnow()
    await db.commit()
    return run.status


async def tick(fetcher=None, searcher=None) -> int:
    """Run every minute: give each queued or running research its next few sites. Returns how many runs were worked on."""
    from app.db import session_maker

    async with session_maker()() as db:
        ids = list((await db.execute(select(ResearchRun.id).where(ResearchRun.status.in_(["queued", "running"])).order_by(ResearchRun.created_at))).scalars())
    worked = 0
    for rid in ids:
        async with session_maker()() as db:
            claimed = await db.execute(
                update(ResearchRun).where(ResearchRun.id == rid, (ResearchRun.leased_until.is_(None)) | (ResearchRun.leased_until < utcnow())).values(leased_until=utcnow() + timedelta(minutes=6))
            )
            await db.commit()
            if not getattr(claimed, "rowcount", 0):
                continue  # another worker has it
            run = await db.get(ResearchRun, rid)
            try:
                if run:
                    await advance(db, run, fetcher=fetcher, searcher=searcher)
                    worked += 1
            except Exception as e:  # noqa: BLE001
                log.exception("research run failed")
                await db.rollback()
                run = await db.get(ResearchRun, rid)
                if run:
                    run.status, run.error, run.finished_at = "failed", ("Stopped by an error: " + type(e).__name__)[:300], utcnow()
            finally:
                if run:
                    run.leased_until = None
                    await db.commit()
    return worked


# ---------- from findings to contacts ----------
async def approve(db: AsyncSession, run: ResearchRun, ids: list[str] | None, by: str) -> dict:
    """Turn the chosen findings (all the pending ones when ids is None) into contacts in the run's list. Nothing is sent by doing this."""
    q = select(ResearchFinding).where(ResearchFinding.run_id == run.id, ResearchFinding.status == "pending")
    if ids is not None:
        q = q.where(ResearchFinding.id.in_(ids))
    rows = list((await db.execute(q)).scalars())
    suppressed, customers = await plist._blocked(db)
    opted = {e.lower() for e in (await db.execute(select(OutreachOptout.email))).scalars()}
    suppressed |= {e.lower() for e in (await db.execute(select(MarketingSuppression.email))).scalars()} | opted
    taken = await _known_emails(db)
    keys = set((await db.execute(select(Prospect.key))).scalars())
    out = {"approved": 0, "contacts_added": 0, "already_had": 0, "blocked": 0}
    for f in rows:
        out["approved"] += 1
        f.status = "approved"
        email = f.email
        if email and email in taken:
            out["already_had"] += 1
            continue
        if email and email in suppressed:
            out["blocked"] += 1
            continue
        key = f"{f.domain}|{(f.outlet or f.domain).lower()}"[:400]
        if not email and not f.contact_name and key in keys:  # an outlet we already have, with nothing new about it
            out["already_had"] += 1
            continue
        if key in keys:  # another person or address at an outlet we already have
            key = f"{key}|{email or f.contact_name.lower()}"[:400]
            if key in keys:
                out["already_had"] += 1
                continue
        status, reason = plist._status(True, email, f.email_kind, suppressed, customers, f.domain)
        p = Prospect(
            key=key, company=(f.outlet or f.domain)[:300], website=f.website, domain=f.domain, country=f.country, city=f.city, source=run.list_name,
            source_page=f.website, contact_name=f.contact_name, contact_title=f.contact_title, email=email, email_kind=f.email_kind,
            email_source=f.email_source, status=status, excluded_reason=reason, updated_by=by,
            sources={k: v for k, v in (("email", f.email_source), ("contact_name", f.name_source), ("research_run", run.id)) if v},
        )  # fmt: skip
        db.add(p)
        await db.flush()
        f.prospect_id = p.id
        keys.add(key)
        if email:
            taken.add(email)
        out["contacts_added"] += 1
    return out
