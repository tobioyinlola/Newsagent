"""Human-fulfilled distribution requests. Payment and submission are one atomic operation."""

import re
from datetime import datetime
from decimal import Decimal
from typing import Literal

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Response
from fastapi.responses import HTMLResponse
from pydantic import BaseModel, EmailStr, Field, TypeAdapter, ValidationError
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import Principal, current_principal, require
from app.db import get_session
from app.integrations import registry
from app.models import (
    Asset,
    BrandAsset,
    Brief,
    DistributionPackage,
    DistributionRequest,
    Project,
    ScriptVersion,
    Workspace,
)
from app.models.base import utcnow
from app.services import distribution as fulfillment
from app.services import distribution_catalog as catalog_service
from app.services import distribution_planner as planner
from app.services import ledger, package_rates, paging, planner_stats
from app.services import packages as package_service
from app.services.audit import audit
from app.services.ratelimit import limit

router = APIRouter(tags=["distribution"])
NAMES = [
    "Empire Magazine Africa",
    "Techpoint Africa",
    "Nairametrics",
    "Tech Next",
    "Tech Cabal",
    "Techeconomy",
    "Condia",
    "88 Lately",
    "Crest Africa",
    "Talented Women Network",
    "Iconic Africa",
    "Iconic Global",
    "CoinSpeaks",
    "The Cryptofy",
    "The Crypto Reporters",
    "The Coins Report",
    "The Coins Insider",
    "Business Insider",
    "Street Insider",
    "Bar Chart",
    "The Globe and Mail",
    "Benzinga",
    "Tribune",
    "Sun",
    "New Telegraph",
    "Independent",
    "Vanguard",
    "ThisDay",
    "The Guardian",
    "Punch",
    "Daily Trust",
    "Daily Post",
    "Business Day",
    "P.M. News",
    "Premium Times",
    "The Nation",
    "Celeb Spotlight",
    "News Nine",
    "Naijaloaded",
    "Tooxclusive",
    "NotJustOk",
    "9jaflaver",
    "Mp3bullet",
    "Naijamusic",
    "MP3Naija",
    "AlbumTalks",
    "P mp Kulture",
    "Pilot Newspaper",
    "Leadership Newspaper",
    "AIT News",
    "TVC News",
    "The Daily Times",
    "Daily Nation",
    # United States tech news channels (appended, so every earlier outlet keeps its ID)
    "TechBullion",
    "Investing.com",
    "USA Today",
    "Business Outstanders",
    "Big News Network",
    "MSN",
    "NewsBreak",
    "USA Wire",
    # Canadian news channels (appended)
    "Toronto Star",
    "Montreal Gazette",
    "Toronto Sun",
    "Vancouver Sun",
    "Hello! Canada",
    "National Post",
    "Financial Post",
    "Canada-Wide Newswire",
    # UK and European news channels (appended)
    "The Sun (UK)",
    "Rolling Stones UK",
    "London Loves Business",
    "Business Matters UK",
    "Property Portfolio Investor UK",
    "Techround UK",
    "Luxury Lifestyle Magazine UK",
    "Vanity Fair Germany",
    "Mashable NL",
    "European Business Review",
    "Vogue Switzerland",
    "Forbes Liechtenstein",
    "Portugal News",
    # Middle East news channels (appended)
    "Gulf Business",
    "Forbes Middle East",
    "Arabian Business",
    "Cosmopolitan Middle East",
    "Gulf Times",
    "Gulf News",
    "Qatar Tribune",
    "Dubai Weekly",
    "Arabian Startup",
    # United States news channels (appended)
    "US-Wide Newswire",
    "Fortune",
    "Apple News",
    "Associated Press",
    "New York Weekly",
    "Reuters",
    "Bloomberg",
    "Fox Business",
    "Entrepreneur",
    # More Canadian channels (appended: ids 101 to 104), from the owner's Canada contacts sheet
    "BetaKit",
    "Tech Funding News",
    "CBC News",
    "IT World Canada",
    # Ugandan channels (appended: ids 105 to 131) and one US outlet from the same contacts sheet (id 132)
    "Capital FM",
    "See TV",
    "Pulse Media",
    "Nation Media Group",
    "NBS TV & Radio",
    "Tech Jaja",
    "Radio City",
    "Smart 24 TV",
    "Life TV",
    "Vision Group",
    "Bukede TV & Radio",
    "Next Media Group",
    "The Observer",
    "Prime Radio",
    "Radio One FM 90",
    "Voice Media Group",
    "Vision Group / East Africa Magazine",
    "CEO East Africa Magazine",
    "Eagle Online",
    "NTV Uganda",
    "The Publicist East Africa",
    "The New Vision Newspaper",
    "The Pepper Publications Company",
    "The Independent",
    "The Voice",
    "Daily Monitor",
    "Northern News Wire",
    "The Wall Street Journal",
    # Kenyan channels (appended: ids 133 to 146) and TechCrunch's East Africa coverage (id 147), from the owner's Kenya contacts sheet
    "Tech Moran",
    "Tech Trends",
    "Kachwanya",
    "Aptantech",
    "Citizen Digital",
    "Commerce and Industry",
    "People Daily",
    "KenyanVibe",
    "KenyaBuzz",
    "Tuko",
    "Nairobi News",
    "Couture Africa",
    "Kenyans.co.ke",
    "The Standard",
    "TechCrunch (East Africa)",
    # Ghanaian channels (appended: ids 148 to 159), from the owner's Ghana contacts sheet
    "Citi FM",
    "Metro TV Ghana",
    "Pulse Ghana",
    "Tech Nova",
    "JBKlutse",
    "Joy News",
    "Business & Financial Times",
    "TV Africa",
    "GhanaWeb",
    "1957 News",
    "Techgh24",
    "Daily Graphic",
    # More Nigerian channels (appended: ids 160 to 171), from the owner's Nigeria contacts sheet
    "BNN",
    "IT Pulse",
    "Nigeria Communications Week",
    "Techcity",
    "The Wright State Guardian",
    "TheCable",
    "Ripples Nigeria",
    "Business Metrics",
    "Techlife with Ugo",
    "Technology Mirror",
    "Disrupt Africa",
    "Legit.ng",
]
# Keep the existing IDs stable: drafts and paid requests refer to these outlets by ID.
OUTLET_CATEGORIES = {
    "Media outlets": NAMES[:12],
    "Crypto News Channels": NAMES[12:17],
    "Tech News Channels": NAMES[17:22]
    + NAMES[53:61],  # the owner's sheet: US channels (and The Globe and Mail, a Canadian one)
    "Nigeria News Channels": NAMES[22:38] + NAMES[47:53] + NAMES[159:171],
    "Entertainment News Channels": NAMES[38:47],
    "Canada News Channels": NAMES[61:69] + NAMES[100:104],
    "UK & Europe News Channels": NAMES[69:82],
    "Middle East News Channels": NAMES[82:91],
    "Uganda News Channels": NAMES[104:131],
    "Kenya News Channels": NAMES[132:146],
    "Ghana News Channels": NAMES[147:159],
    "US News Channels": NAMES[91:100] + NAMES[131:132] + NAMES[146:147],
}
CATEGORY_BY_NAME = {name: category for category, names in OUTLET_CATEGORIES.items() for name in names}
# Owner-supplied prices: original Credit on CF values plus the Nigerian sheet's final CF Credit + Margins values (already include its five-credit margin).
DEFAULT_OUTLET_CREDITS = {
    "Empire Magazine Africa": "42",
    "Techpoint Africa": "83",
    "Nairametrics": "124",
    "Tech Next": "69",
    "Tech Cabal": "97",
    "Techeconomy": "61",
    "Condia": "138",
    "88 Lately": "28",
    "Crest Africa": "42",
    "Talented Women Network": "42",
    "Iconic Africa": "28",
    "Iconic Global": "28",
    "CoinSpeaks": "42",
    "The Cryptofy": "42",
    "The Crypto Reporters": "42",
    "The Coins Report": "42",
    "The Coins Insider": "42",
    "Tribune": "18.8",
    "Sun": "87.5",
    "New Telegraph": "60.0",
    "Independent": "18.8",
    "Vanguard": "18.8",
    "ThisDay": "27.0",
    "The Guardian": "115.1",
    "Punch": "128.8",
    "Daily Trust": "22.9",
    "Daily Post": "128.8",
    "Business Day": "101.3",
    "P.M. News": "18.8",
    "Premium Times": "87.5",
    "The Nation": "73.8",
    "Pilot Newspaper": "87.5",
    "Leadership Newspaper": "87.5",
    "AIT News": "115.1",
    "TVC News": "115.1",
    "The Daily Times": "137.1",
    "Daily Nation": "651.6",
    # Tech news channels (US): the sheet's CF Credit + Margins value (30% margin added).
    "TechBullion": "19.5",
    "Street Insider": "36.4",
    "Investing.com": "191.1",
    "Bar Chart": "24.7",
    "USA Today": "92.3",
    "The Globe and Mail": "94.9",
    "Benzinga": "143",
    "Business Outstanders": "29.9",
    "Big News Network": "19.5",
    "Business Insider": "87.1",
    "MSN": "94.9",
    "NewsBreak": "44.2",
    "USA Wire": "19.5",
    # Canada news channels: the sheet's CF Credit + Margins value (30% margin added).
    "Toronto Star": "1084.2",
    "Montreal Gazette": "241.8",
    "Toronto Sun": "241.8",
    "Vancouver Sun": "217.1",
    "Hello! Canada": "1565.2",
    "National Post": "1878.5",
    "Financial Post": "1878.5",
    "Canada-Wide Newswire": "386.1",
    # UK and Europe news channels: the sheet's CF Credit + Margins value.
    "The Sun (UK)": "9149.4",
    "Rolling Stones UK": "1589.9",
    "London Loves Business": "722.8",
    "Business Matters UK": "482.3",
    "Property Portfolio Investor UK": "482.3",
    "Techround UK": "422.5",
    "Luxury Lifestyle Magazine UK": "313.3",
    "Vanity Fair Germany": "239.2",
    "Mashable NL": "1011.4",
    "European Business Review": "180.7",
    "Vogue Switzerland": "109.2",
    "Forbes Liechtenstein": "180.7",
    "Portugal News": "422.5",
    # Middle East news channels: the sheet's CF Credit + Margins value.
    "Gulf Business": "3192.8",
    "Forbes Middle East": "2407.6",
    "Arabian Business": "1901.9",
    "Cosmopolitan Middle East": "1901.9",
    "Gulf Times": "1016.6",
    "Gulf News": "939.9",
    "Qatar Tribune": "431.6",
    "Dubai Weekly": "157.3",
    "Arabian Startup": "157.3",
    # US news channels: the sheet's CF Credit + Margins value (30% margin added).
    "US-Wide Newswire": "867.1",
    "Fortune": "843.7",
    "Apple News": "301.6",
    "Associated Press": "241.8",
    "New York Weekly": "239.2",
    "Reuters": "1084.2",
    "Bloomberg": "4815.2",
    "Fox Business": "4695.6",
    "Entrepreneur": "2407.6",  # the sheet lists it twice (2407.6 and 3611.4); the owner asked for one, the first
    # Entertainment news channels: the sheet's CF Credit + Margins value (61) for every one of them.
    "Naijaloaded": "61",
    "Tooxclusive": "61",
    "NotJustOk": "61",
    "9jaflaver": "61",
    "Mp3bullet": "61",
    "Naijamusic": "61",
    "MP3Naija": "61",
    "AlbumTalks": "61",
    "P mp Kulture": "61",
}
# Where an outlet can be found, for the filters visitors and customers use: a topic and a country (the region follows from the country).
TOPICS = ("General News", "Technology", "Gossip Blogs")
LOCATIONS = {
    "Africa": ("Nigeria", "Ghana", "Kenya", "Uganda"),
    "North America": ("Canada", "United States"),
    "Middle East": ("United Arab Emirates", "Qatar"),
    "Europe": ("United Kingdom", "Germany", "Netherlands", "Switzerland", "Liechtenstein", "Portugal"),
}
REGION_OF = {country: region for region, countries in LOCATIONS.items() for country in countries}
_TECH = ("Techpoint Africa", "Tech Next", "Tech Cabal", "Techeconomy", "Condia", "BetaKit", "Tech Funding News", "IT World Canada", "Tech Jaja", "Tech Moran", "Tech Trends", "Kachwanya", "Aptantech", "TechCrunch (East Africa)", "Tech Nova", "JBKlutse", "Techgh24", "IT Pulse", "Nigeria Communications Week", "Techcity", "Techlife with Ugo", "Technology Mirror", "Disrupt Africa")
_CRYPTO = ("CoinSpeaks", "The Cryptofy", "The Crypto Reporters", "The Coins Report", "The Coins Insider")
_GOSSIP = (
    "88 Lately",
    "Celeb Spotlight",
    "Naijaloaded",
    "Tooxclusive",
    "NotJustOk",
    "9jaflaver",
    "Mp3bullet",
    "Naijamusic",
    "MP3Naija",
    "AlbumTalks",
    "P mp Kulture",
)
_US_TECH = (
    "TechBullion",
    "Street Insider",
    "Investing.com",
    "Bar Chart",
    "USA Today",
    "The Globe and Mail",
    "Benzinga",
    "Business Outstanders",
    "Big News Network",
    "Business Insider",
    "MSN",
    "NewsBreak",
    "USA Wire",
)  # the owner's "Tech news channels" sheet
_ABROAD = {
    "TechBullion": "United States",
    "Investing.com": "United States",
    "USA Today": "United States",
    "Business Outstanders": "United States",
    "Big News Network": "United States",
    "MSN": "United States",
    "NewsBreak": "United States",
    "USA Wire": "United States",
    "Business Insider": "United States",
    "Street Insider": "United States",
    "Bar Chart": "United States",
    "Benzinga": "United States",
    "The Globe and Mail": "Canada",
    "US-Wide Newswire": "United States",
    "Fortune": "United States",
    "Apple News": "United States",
    "Associated Press": "United States",
    "New York Weekly": "United States",
    "Reuters": "United States",
    "Bloomberg": "United States",
    "Fox Business": "United States",
    "Entrepreneur": "United States",
    "Gulf Business": "United Arab Emirates",
    "Forbes Middle East": "United Arab Emirates",
    "Arabian Business": "United Arab Emirates",
    "Cosmopolitan Middle East": "United Arab Emirates",
    "Gulf Times": "Qatar",
    "Gulf News": "United Arab Emirates",
    "Qatar Tribune": "Qatar",
    "Dubai Weekly": "United Arab Emirates",
    "Arabian Startup": "United Arab Emirates",
    "The Sun (UK)": "United Kingdom",
    "Rolling Stones UK": "United Kingdom",
    "London Loves Business": "United Kingdom",
    "Business Matters UK": "United Kingdom",
    "Property Portfolio Investor UK": "United Kingdom",
    "Techround UK": "United Kingdom",
    "Luxury Lifestyle Magazine UK": "United Kingdom",
    "Vanity Fair Germany": "Germany",
    "Mashable NL": "Netherlands",
    "European Business Review": "United Kingdom",
    "Vogue Switzerland": "Switzerland",
    "Forbes Liechtenstein": "Liechtenstein",
    "Portugal News": "Portugal",
    "Toronto Star": "Canada",
    "Montreal Gazette": "Canada",
    "Toronto Sun": "Canada",
    "Vancouver Sun": "Canada",
    "Hello! Canada": "Canada",
    "National Post": "Canada",
    "Financial Post": "Canada",
    "Canada-Wide Newswire": "Canada",
    "BetaKit": "Canada",
    "Tech Funding News": "Canada",
    "CBC News": "Canada",
    "IT World Canada": "Canada",
    "Capital FM": "Uganda",
    "See TV": "Uganda",
    "Pulse Media": "Uganda",
    "Nation Media Group": "Uganda",
    "NBS TV & Radio": "Uganda",
    "Tech Jaja": "Uganda",
    "Radio City": "Uganda",
    "Smart 24 TV": "Uganda",
    "Life TV": "Uganda",
    "Vision Group": "Uganda",
    "Bukede TV & Radio": "Uganda",
    "Next Media Group": "Uganda",
    "The Observer": "Uganda",
    "Prime Radio": "Uganda",
    "Radio One FM 90": "Uganda",
    "Voice Media Group": "Uganda",
    "Vision Group / East Africa Magazine": "Uganda",
    "CEO East Africa Magazine": "Uganda",
    "Eagle Online": "Uganda",
    "NTV Uganda": "Uganda",
    "The Publicist East Africa": "Uganda",
    "The New Vision Newspaper": "Uganda",
    "The Pepper Publications Company": "Uganda",
    "The Independent": "Uganda",
    "The Voice": "Uganda",
    "Daily Monitor": "Uganda",
    "Northern News Wire": "Uganda",
    "The Wall Street Journal": "United States",
    "Tech Moran": "Kenya",
    "Tech Trends": "Kenya",
    "Kachwanya": "Kenya",
    "Aptantech": "Kenya",
    "Citizen Digital": "Kenya",
    "Commerce and Industry": "Kenya",
    "People Daily": "Kenya",
    "KenyanVibe": "Kenya",
    "KenyaBuzz": "Kenya",
    "Tuko": "Kenya",
    "Nairobi News": "Kenya",
    "Couture Africa": "Kenya",
    "Kenyans.co.ke": "Kenya",
    "The Standard": "Kenya",
    "TechCrunch (East Africa)": "United States",
    "Citi FM": "Ghana",
    "Metro TV Ghana": "Ghana",
    "Pulse Ghana": "Ghana",
    "Tech Nova": "Ghana",
    "JBKlutse": "Ghana",
    "Joy News": "Ghana",
    "Business & Financial Times": "Ghana",
    "TV Africa": "Ghana",
    "GhanaWeb": "Ghana",
    "1957 News": "Ghana",
    "Techgh24": "Ghana",
    "Daily Graphic": "Ghana",
    "Daily Nation": "Kenya",
}


def outlet_tags(name: str) -> tuple[str, str | None]:
    """(topic, country) for an outlet. The crypto channels cover Africa as a whole, so they have no single country."""
    topic = (
        "Technology"
        if name in _TECH or name in _CRYPTO or name in _US_TECH or name in ("Techround UK", "Arabian Startup")
        else "Gossip Blogs"
        if name in _GOSSIP
        else "General News"
    )
    return topic, None if name in _CRYPTO else _ABROAD.get(name, "Nigeria")


def _outlet(i: int, name: str) -> dict:
    topic, country = outlet_tags(name)
    return {
        "id": str(i + 1),
        "name": name,
        "region": REGION_OF[country] if country else "Africa",
        "country": country,
        "topic": topic,
        "credits": DEFAULT_OUTLET_CREDITS.get(name, "0"),
        "category": CATEGORY_BY_NAME[name],
    }


OUTLETS = {str(i + 1): _outlet(i, name) for i, name in enumerate(NAMES)}


class MediaChoice(BaseModel):
    include_logo: bool = True
    include_pictures: bool = True


class SubmissionQuote(BaseModel):
    expected_total: Decimal | None = Field(default=None, ge=0)
    quote_version: str | None = Field(default=None, max_length=64)


class DraftIn(BaseModel):
    stage: Literal["outlets", "content", "contact", "review"] = "outlets"
    outlet_ids: list[str] = Field(default_factory=list, max_length=100)
    project_id: str | None = None
    story_project_id: str | None = None
    announcement_source: Literal["platform", "custom"] = "custom"
    headline: str = Field(default="", max_length=300)
    announcement: str = Field(default="", max_length=50000)
    contact_name: str = Field(default="", max_length=200)
    contact_email: str = Field(default="", max_length=320)
    phone: str = Field(default="", max_length=40)
    # Optional legacy fields preserve existing drafts and older clients.
    whatsapp: str = Field(default="", max_length=40)
    phone_country: str = Field(default="", pattern=r"^(?:[A-Z]{2})?$")
    whatsapp_country: str = Field(default="", pattern=r"^(?:[A-Z]{2})?$")
    logo_key: str = Field(default="", max_length=500)
    picture_keys: list[str] = Field(default_factory=list, max_length=10)
    media_options: dict[str, MediaChoice] = Field(default_factory=dict, max_length=100)
    # The plan the outlets came from, if any, so we can see whether people keep what is suggested.
    plan_key: Literal["", "essential", "balanced", "max"] = ""
    plan_ids: list[str] = Field(default_factory=list, max_length=100)
    package_id: str = Field(default="", max_length=32)  # a ready-made media package, instead of picking outlets one by one


class StatusIn(BaseModel):
    status: Literal["submitted", "in_progress", "completed"]


async def apply_package(db: AsyncSession, body: DraftIn, *, buying: bool = False) -> tuple[DraftIn, DistributionPackage | None]:
    """A draft that names a package takes that package's outlets, and the package's price. It must be one we sell, open right now."""
    if not body.package_id:
        return body, None
    pkg = await package_service.by_id(db, body.package_id)
    if pkg is None or not pkg.active:
        raise HTTPException(422, "That package is not available")
    st = package_service.state(pkg)
    if st == "quote":
        raise HTTPException(422, "That package is priced on request. Contact us and we will send you a quote.")
    if st != "open":
        say = {"sold_out": "That package is sold out.", "ended": "That offer has ended.", "not_started": "That offer has not started yet."}
        raise HTTPException(409 if buying else 422, say.get(st, "That package is not available"))
    return body.model_copy(update={"outlet_ids": list(pkg.outlet_ids or []), "media_options": {}, "plan_key": "", "plan_ids": []}), pkg


def quoted_lines(body, catalog, pkg=None):
    if pkg is not None:
        return package_service.lines(pkg, catalog, package_service.credit_price(pkg))
    try:
        return catalog_service.quote(body.model_dump(), catalog)
    except catalog_service.QuoteTooLarge as error:
        raise HTTPException(422, str(error)) from error


def out(row: DistributionRequest) -> dict:
    return {
        "id": row.id,
        "workspace_id": row.workspace_id,
        "created_by": row.created_by,
        "status": row.status,
        "stage": row.stage,
        "data": {
            **row.data,
            "outlets": row.data.get("outlets", [OUTLETS[i] for i in row.data.get("outlet_ids", []) if i in OUTLETS]),
        },
        "total_credits": str(row.total_credits),
        "paid": row.paid_at is not None,
        "created_at": row.created_at,
        "updated_at": row.updated_at,
        "submitted_at": row.submitted_at,
        "email_sent": row.email_sent_at is not None,
    }


async def result(db, row, *, admin=False):
    value = {**out(row), **await fulfillment.details(db, row, admin=admin)}
    await db.commit()  # Release read locks before post-response notification tasks open their session.
    return value


async def owned(db: AsyncSession, id: str, p: Principal) -> DistributionRequest:
    row = await db.get(DistributionRequest, id)
    if row is None or row.workspace_id != p.workspace.id:
        raise HTTPException(404, "Distribution request not found")
    return row


async def validate(db: AsyncSession, body: DraftIn, workspace_id: str):
    if len(set(body.outlet_ids)) != len(body.outlet_ids) or any(i not in OUTLETS for i in body.outlet_ids):
        raise HTTPException(422, "Choose valid, distinct outlets")
    if any(i not in OUTLETS for i in body.media_options):
        raise HTTPException(422, "Choose valid outlet media options")
    hidden = {o["id"] for o in await catalog_service.catalog(db) if catalog_service.is_hidden(o)}
    if hidden & set(body.outlet_ids):
        raise HTTPException(422, "One of the outlets you chose is not available right now. Remove it and try again.")
    if body.project_id:
        project = await db.get(Project, body.project_id)
        if project is None or project.workspace_id != workspace_id or project.state != "final_ready":
            raise HTTPException(422, "Select one of your completed videos")
    if body.story_project_id:
        story = (
            await db.execute(
                select(ScriptVersion.id)
                .join(Project, Project.id == ScriptVersion.project_id)
                .where(
                    Project.workspace_id == workspace_id,
                    Project.id == body.story_project_id,
                    ScriptVersion.story.is_not(None),
                )
            )
        ).first()
        if story is None:
            raise HTTPException(422, "Choose a story written in your workspace")
    for key, kinds in [
        (body.logo_key, {"logo_light", "logo_dark", "product_image"}),
        *[(k, {"product_image"}) for k in body.picture_keys],
    ]:
        if not key:
            continue
        asset = (
            await db.execute(
                select(BrandAsset).where(
                    BrandAsset.key == key, BrandAsset.workspace_id == workspace_id, BrandAsset.status == "clean"
                )
            )
        ).scalar_one_or_none()
        if asset is None or asset.kind not in kinds:
            raise HTTPException(422, "Images must be your own checked uploads")


@router.get("/v1/distribution/outlets")
async def outlets(p: Principal = Depends(current_principal), db: AsyncSession = Depends(get_session)) -> dict:
    items = await catalog_service.catalog(db)
    shown = [o for o in items if not catalog_service.is_hidden(o)]  # free channels are hidden for now
    return {
        "outlets": shown,
        "quote_version": catalog_service.version(
            items
        ),  # always over the full list, so a submit's price check still matches
        "coming_soon": _coming_soon(shown),
        "filters": _filters(),
        "planner": await planner.enabled(db),  # whether to offer suggested plans
    }


def _filters() -> dict:
    return {"topics": list(TOPICS), "locations": [{"region": r, "countries": list(c)} for r, c in LOCATIONS.items()]}


def _coming_soon(shown: list[dict]) -> list[str]:
    """Countries people can filter by that have no outlet yet."""
    have = {o.get("country") for o in shown}
    return [c for c in REGION_OF if c not in have]


@router.get("/v1/public/distribution/outlets", dependencies=[Depends(limit("public-outlets", 120, 60))])
async def public_outlets(response: Response, db: AsyncSession = Depends(get_session)) -> dict:
    """What a visitor who is not signed in may browse before choosing outlets: name, topic, place and price. Nothing internal."""
    response.headers["Cache-Control"] = "public, max-age=60"
    shown = [o for o in await catalog_service.catalog(db) if not catalog_service.is_hidden(o)]
    keep = ("id", "name", "topic", "category", "region", "country", "credits")
    return {
        "outlets": [{k: o[k] for k in keep} for o in shown],
        "coming_soon": _coming_soon(shown),
        "filters": _filters(),
        "planner": await planner.enabled(db),
    }


@router.get("/v1/public/distribution/packages", dependencies=[Depends(limit("public-packages", 120, 60))])
async def public_packages(response: Response, db: AsyncSession = Depends(get_session)) -> dict:
    """The media packages a visitor can read before signing up. Slots left are live, so the answer is only cached for a few seconds."""
    response.headers["Cache-Control"] = "public, max-age=15"
    table = await package_rates.rates(db)
    return {"packages": [package_service.view(x, table=table) for x in await package_service.listing(db)], "currencies": package_rates.listing(table)}


@router.get("/v1/distribution-packages")
async def packages(p: Principal = Depends(current_principal), db: AsyncSession = Depends(get_session)) -> dict:
    table = await package_rates.rates(db)
    return {"packages": [package_service.view(x, table=table) for x in await package_service.listing(db)], "currencies": package_rates.listing(table)}


class RatesIn(BaseModel):
    rates: dict[str, str]  # {"NGN": "1450"}: how many of it buy one US dollar


@router.get("/v1/admin/distribution-package-rates")
async def admin_package_rates(p: Principal = Depends(require("operations.view")), db: AsyncSession = Depends(get_session)) -> dict:
    return {"currencies": package_rates.listing(await package_rates.rates(db))}


@router.put("/v1/admin/distribution-package-rates")
async def admin_set_package_rates(body: RatesIn, p: Principal = Depends(require("operations.manage")), db: AsyncSession = Depends(get_session)) -> dict:
    try:
        table = await package_rates.save(db, body.rates)
    except (ValueError, ArithmeticError) as error:
        raise HTTPException(422, str(error) if isinstance(error, ValueError) and "buy one" in str(error) else "Enter each rate as a number") from error
    audit(db, p.user.email, "distribution.package_rates_edited", target_type="distribution_package", target_id="rates", detail=body.rates)
    await db.commit()
    return {"currencies": package_rates.listing(table)}


class PackageFields(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=200)
    kind: Literal["regional", "organisation", "campaign"] | None = None
    region: str | None = Field(default=None, max_length=30)
    campaign: Literal["", "black_friday", "cyber_monday"] | None = None
    ideal_for: str | None = Field(default=None, max_length=400)
    note: str | None = Field(default=None, max_length=600)
    outlets: list[str] | None = Field(default=None, max_length=40)  # the outlets promised, by name
    includes: list[str] | None = Field(default=None, max_length=20)  # what else comes with it
    local_prices: dict[str, str] | None = None  # {"NGN": "912203.49"}: shown, never charged
    usd_price: Decimal | None = Field(default=None, ge=0, le=Decimal("10000000"))
    clear_price: bool = False  # make it a custom quote again
    standard_usd: Decimal | None = Field(default=None, ge=0, le=Decimal("10000000"))
    slots_total: int | None = Field(default=None, ge=0, le=100000)
    clear_slots: bool = False  # no limit
    slots_taken: int | None = Field(default=None, ge=0, le=100000)
    starts_at: datetime | None = None
    ends_at: datetime | None = None
    clear_dates: bool = False
    active: bool | None = None


PackagePatch = PackageFields


def _lines(values: list[str]) -> list[str]:
    return [v.strip()[:200] for v in values if v.strip()]


def _local(values: dict[str, str]) -> dict[str, str]:
    out = {}
    for code, amount in values.items():
        code = code.strip().upper()
        if not (2 <= len(code) <= 4 and code.isalpha()):
            raise HTTPException(422, f"{code or 'A currency'} is not a currency code, for example NGN or GBP")
        try:
            number = Decimal(amount.replace(",", "").strip())
        except Exception as error:
            raise HTTPException(422, f"{code}: enter the price as a number") from error
        if number < 0:
            raise HTTPException(422, f"{code}: the price cannot be negative")
        out[code] = str(number)
    return out


async def _apply_package(db: AsyncSession, pkg: DistributionPackage, body: PackageFields) -> None:
    if body.name is not None:
        pkg.name = body.name.strip()
    if body.kind is not None:
        pkg.kind = body.kind
    if body.region is not None:
        pkg.region = body.region.strip()
    if body.campaign is not None:
        pkg.campaign = body.campaign
    if body.ideal_for is not None:
        pkg.ideal_for = body.ideal_for.strip()
    if body.note is not None:
        pkg.note = body.note.strip()
    if body.includes is not None:
        pkg.includes = _lines(body.includes)
    if body.local_prices is not None:
        pkg.local_prices = _local(body.local_prices)
    if body.outlets is not None:
        pkg.outlet_names = _lines(body.outlets)
        pkg.outlet_ids = package_service.resolve(pkg.outlet_names, await catalog_service.catalog(db, admin=True))
    if body.clear_price:
        pkg.usd_price = None
    elif body.usd_price is not None:
        pkg.usd_price = body.usd_price
    if body.standard_usd is not None:
        pkg.standard_usd = body.standard_usd or None
    if body.clear_slots:
        pkg.slots_total = None
    elif body.slots_total is not None:
        pkg.slots_total = body.slots_total
    if body.slots_taken is not None:
        pkg.slots_taken = body.slots_taken
    if body.clear_dates:
        pkg.starts_at = pkg.ends_at = None
    else:
        if body.starts_at is not None:
            pkg.starts_at = body.starts_at
        if body.ends_at is not None:
            pkg.ends_at = body.ends_at
    if body.active is not None:
        pkg.active = body.active


async def _admin_view(db: AsyncSession, pkg: DistributionPackage) -> dict:
    held = {o["id"]: o["name"] for o in await catalog_service.catalog(db, admin=True)}
    return {
        **package_service.view(pkg),
        "active": pkg.active,
        "starts_at": pkg.starts_at,
        "held": [held[i] for i in (pkg.outlet_ids or []) if i in held],  # the promised outlets we can write to ourselves
    }


@router.get("/v1/admin/distribution-packages")
async def admin_packages(p: Principal = Depends(require("operations.view")), db: AsyncSession = Depends(get_session)) -> dict:
    return {"packages": [await _admin_view(db, x) for x in await package_service.listing(db, everything=True)]}


@router.post("/v1/admin/distribution-packages")
async def admin_package_create(
    body: PackageFields, p: Principal = Depends(require("operations.manage")), db: AsyncSession = Depends(get_session)
) -> dict:
    if not body.name:
        raise HTTPException(422, "Give the package a name")
    base = "".join(c if c.isalnum() else "-" for c in body.name.lower()).strip("-")
    base = "-".join(x for x in base.split("-") if x)[:60] or "package"
    taken = {x.slug for x in await package_service.listing(db, everything=True)}
    slug, n = base, 2
    while slug in taken:
        slug, n = f"{base}-{n}", n + 1
    last = max([x.sort for x in await package_service.listing(db, everything=True)], default=0)
    pkg = DistributionPackage(slug=slug, name=body.name.strip(), kind=body.kind or "regional", region=body.region or "", campaign=body.campaign or "",
                              outlet_names=[], outlet_ids=[], includes=[], local_prices={}, sort=last + 1, active=True)
    db.add(pkg)
    await _apply_package(db, pkg, body)
    await db.flush()
    audit(db, p.user.email, "distribution.package_created", target_type="distribution_package", target_id=pkg.id, detail={"name": pkg.name})
    await db.commit()
    return await _admin_view(db, pkg)


@router.patch("/v1/admin/distribution-packages/{id}")
async def admin_package_patch(
    id: str, body: PackageFields, p: Principal = Depends(require("operations.manage")), db: AsyncSession = Depends(get_session)
) -> dict:
    pkg = await package_service.by_id(db, id)
    if pkg is None:
        raise HTTPException(404, "Package not found")
    await _apply_package(db, pkg, body)
    audit(db, p.user.email, "distribution.package_edited", target_type="distribution_package", target_id=id, detail=body.model_dump(mode="json", exclude_unset=True))
    await db.commit()
    return await _admin_view(db, pkg)


class PlanIn(BaseModel):
    """What someone tells the planner. Nothing here is stored."""

    budget: Decimal | None = Field(default=None, ge=0, le=Decimal("10000000"))
    countries: list[str] = Field(default_factory=list, max_length=10)
    goal: Literal["credibility", "investors", "customers", "hiring"] = "credibility"
    industry: str | None = Field(default=None, max_length=30)
    source: Literal["public", "request", "ready_prompt", "email"] = "public"  # which screen asked, for measuring
    auto: bool = False  # made straight away, without the person pressing the button


class PlanEventIn(BaseModel):
    """Something a person did with a plan. No identity is sent: a signed-in event is tied to its workspace by the server."""

    kind: Literal["used", "continued"]
    source: Literal["public", "request", "ready_prompt", "email"] = "public"
    plan_key: Literal["essential", "balanced", "max"]
    outlets: int = Field(ge=0, le=100)
    credits: Decimal = Field(ge=0, le=Decimal("10000000"))


async def _planner_on(db: AsyncSession) -> None:
    """Suggested plans can be switched off in the back office. When they are, the endpoints behave as if they did not exist."""
    if not await planner.enabled(db):
        raise HTTPException(404, "Suggested plans are not available right now.")


def _plan_countries(asked: list[str]) -> list[str]:
    """Match what was typed or picked to the countries we list, ignoring case and anything we do not know."""
    by_lower = {c.lower(): c for c in REGION_OF}
    return [by_lower[a.strip().lower()] for a in asked if a.strip().lower() in by_lower]


@router.post("/v1/distribution/plan", dependencies=[Depends(limit("outlet-plan", 60, 60))])
async def outlet_plan(
    body: PlanIn, p: Principal = Depends(current_principal), db: AsyncSession = Depends(get_session)
) -> dict:
    """Suggested plans for a signed-in customer. With no countries given it starts from the business's own country, and with no
    industry from the one chosen at sign-up; it also says how far each plan is from the credits in the wallet."""
    await _planner_on(db)
    ws = p.workspace
    countries = _plan_countries(body.countries) or _plan_countries([ws.country or ""])
    shown = [o for o in await catalog_service.catalog(db) if not catalog_service.is_hidden(o)]
    ask = planner.Ask(body.budget, countries, body.goal, body.industry or ws.industry)
    out = planner.recommend(shown, ask, balance=Decimal(ws.credit_balance), known_countries=REGION_OF)
    planner_stats.record(db, "shown" if body.auto else "asked", body.source, workspace_id=ws.id)
    await db.commit()
    return out


@router.post("/v1/public/distribution/plan", dependencies=[Depends(limit("public-outlet-plan", 60, 60))])
async def public_outlet_plan(body: PlanIn, response: Response, db: AsyncSession = Depends(get_session)) -> dict:
    """The same plans for a visitor who is not signed in. Only the answers given are used, and nothing is kept."""
    await _planner_on(db)
    response.headers["Cache-Control"] = "no-store"
    shown = [o for o in await catalog_service.catalog(db) if not catalog_service.is_hidden(o)]
    ask = planner.Ask(body.budget, _plan_countries(body.countries), body.goal, body.industry)
    out = planner.recommend(shown, ask, known_countries=REGION_OF)
    planner_stats.record(db, "shown" if body.auto else "asked", "email" if body.source == "email" else "public")
    await db.commit()
    return out


@router.post("/v1/distribution/plan/event", dependencies=[Depends(limit("outlet-plan-event", 120, 60))])
async def outlet_plan_event(
    body: PlanEventIn, p: Principal = Depends(current_principal), db: AsyncSession = Depends(get_session)
) -> dict:
    await _planner_on(db)
    planner_stats.record(
        db, body.kind, body.source, workspace_id=p.workspace.id, plan_key=body.plan_key, outlets=body.outlets, credits=body.credits
    )
    await db.commit()
    return {"ok": True}


@router.post("/v1/public/distribution/plan/event", dependencies=[Depends(limit("public-outlet-plan-event", 60, 60))])
async def public_outlet_plan_event(body: PlanEventIn, db: AsyncSession = Depends(get_session)) -> dict:
    """The same for a visitor who is not signed in. Nothing is kept that says who they are."""
    await _planner_on(db)
    planner_stats.record(
        db,
        body.kind,
        "email" if body.source == "email" else "public",
        plan_key=body.plan_key,
        outlets=body.outlets,
        credits=body.credits,
    )
    await db.commit()
    return {"ok": True}


class PlannerSwitchIn(BaseModel):
    enabled: bool


@router.get("/v1/admin/planner-settings")
async def planner_settings(
    p: Principal = Depends(require("operations.view")), db: AsyncSession = Depends(get_session)
) -> dict:
    """Whether suggested plans are on, and whether that is the default or someone's choice."""
    return await planner.switch_state(db)


@router.put("/v1/admin/planner-settings")
async def set_planner_settings(
    body: PlannerSwitchIn, p: Principal = Depends(require("operations.manage")), db: AsyncSession = Depends(get_session)
) -> dict:
    """Turn suggested plans on or off for everyone, straight away. Recorded in the audit log."""
    before = await planner.enabled(db)
    await planner.set_enabled(db, p.user.email, body.enabled)
    audit(
        db,
        p.user.email,
        "distribution.planner_switch",
        target_type="setting",
        target_id=planner.SWITCH_KEY,
        detail={"from": before, "to": body.enabled},
    )
    await db.commit()
    return await planner.switch_state(db)


@router.get("/v1/admin/planner-stats")
async def planner_stats_summary(
    days: int = Query(30, ge=1, le=365),
    p: Principal = Depends(require("operations.view")),
    db: AsyncSession = Depends(get_session),
) -> dict:
    """How the suggested plans are doing: made, chosen, carried on to sign-up, paid for, and kept as suggested."""
    return await planner_stats.summary(db, days)


@router.get("/v1/distribution/stories")
async def stories(
    response: Response,
    pg: paging.Page = Depends(paging.page(100, 200)),
    p: Principal = Depends(current_principal),
    db: AsyncSession = Depends(get_session),
) -> list[dict]:
    scripts = (
        (
            await db.execute(
                select(ScriptVersion)
                .join(Project, Project.id == ScriptVersion.project_id)
                .where(Project.workspace_id == p.workspace.id, ScriptVersion.story.is_not(None))
                .order_by(ScriptVersion.created_at.desc(), ScriptVersion.version.desc())
            )
        )
        .scalars()
        .all()
    )
    result, seen = [], set()
    for script in scripts:
        if script.project_id in seen or not script.story:
            continue
        seen.add(script.project_id)
        result.append(script)
    paging.send_total(response, len(result))
    out = []
    for script in result[pg.offset : pg.offset + pg.limit]:
        story = script.story or {}
        parts = [story.get("dek", "")]
        for section in story.get("sections", []):
            if section.get("heading"):
                parts.append(section["heading"])
            parts.extend(section.get("paragraphs", []))
        if story.get("about"):
            parts.append(story["about"])
        out.append(
            {
                "project_id": script.project_id,
                "headline": story.get("headline", ""),
                "announcement": "\n\n".join(x for x in parts if x.strip()),
            }
        )
    return out


@router.get("/v1/distribution/videos")
async def videos(
    response: Response,
    pg: paging.Page = Depends(paging.page(100, 200)),
    p: Principal = Depends(current_principal),
    db: AsyncSession = Depends(get_session),
) -> list[dict]:
    base = select(Project).where(Project.workspace_id == p.workspace.id, Project.state == "final_ready")
    paging.send_total(response, await paging.count(db, base))
    projects = (
        (await db.execute(paging.window(base.order_by(Project.created_at.desc(), Project.id), pg))).scalars().all()
    )
    result = []
    for project in projects:
        script = (
            (
                await db.execute(
                    select(ScriptVersion)
                    .where(ScriptVersion.project_id == project.id)
                    .order_by(ScriptVersion.version.desc())
                )
            )
            .scalars()
            .first()
        )
        story = script.story if script and script.story else {}
        text = "\n\n".join(
            [story.get("dek", ""), *[p for s in story.get("sections", []) for p in s.get("paragraphs", [])]]
        )
        brief = (await db.execute(select(Brief).where(Brief.project_id == project.id))).scalar_one_or_none()
        video = (
            (await db.execute(select(Asset).where(Asset.project_id == project.id, Asset.type == "render")))
            .scalars()
            .first()
        )
        result.append(
            {
                "id": project.id,
                "headline": story.get("headline") or (brief.raw_text[:120] if brief else ""),
                "announcement": text
                or "\n\n".join(segment.get("text", "") for segment in (script.segments if script else [])),
                "video_url": registry.get_storage().presign_get(video.storage_key, 600) if video else None,
            }
        )
    return result


@router.get("/v1/distribution")
async def listing(
    response: Response,
    pg: paging.Page = Depends(paging.page(100, 200)),
    p: Principal = Depends(current_principal),
    db: AsyncSession = Depends(get_session),
) -> list[dict]:
    q = select(DistributionRequest).where(DistributionRequest.workspace_id == p.workspace.id)
    paging.send_total(response, await paging.count(db, q))
    rows = (
        await db.execute(paging.window(q.order_by(DistributionRequest.updated_at.desc(), DistributionRequest.id), pg))
    ).scalars()
    return [await result(db, r) for r in rows]


@router.post("/v1/distribution", dependencies=[Depends(limit("distribution-create", 30, 3600))])
async def create(p: Principal = Depends(current_principal), db: AsyncSession = Depends(get_session)) -> dict:
    row = DistributionRequest(workspace_id=p.workspace.id, created_by=p.user.email, data=DraftIn().model_dump())
    db.add(row)
    await db.commit()
    return await result(db, row)


@router.get("/v1/distribution/{id}")
async def detail(id: str, p: Principal = Depends(current_principal), db: AsyncSession = Depends(get_session)) -> dict:
    return await result(db, await owned(db, id, p))


@router.put("/v1/distribution/{id}")
async def save(
    id: str, body: DraftIn, p: Principal = Depends(current_principal), db: AsyncSession = Depends(get_session)
) -> dict:
    await owned(db, id, p)
    body, pkg = await apply_package(db, body)
    await validate(db, body, p.workspace.id)
    catalog = await catalog_service.catalog(db, admin=True)
    lines = quoted_lines(body, catalog, pkg)
    total = sum((Decimal(o["credits"]) for o in lines), Decimal("0"))
    row = (
        await db.execute(
            update(DistributionRequest)
            .where(DistributionRequest.id == id, DistributionRequest.status == "draft")
            .values(data=body.model_dump(), stage=body.stage, total_credits=total, updated_at=utcnow())
            .returning(DistributionRequest)
        )
    ).scalar_one_or_none()
    if row is None:
        raise HTTPException(409, "Submitted requests cannot be edited")
    await db.commit()
    return await result(db, row)


@router.post("/v1/distribution/{id}/submit")
async def submit(
    id: str,
    tasks: BackgroundTasks,
    expected: SubmissionQuote | None = None,
    p: Principal = Depends(current_principal),
    db: AsyncSession = Depends(get_session),
) -> dict:
    # A conditional update claims the request on both SQLite and Postgres; concurrent submits cannot debit twice.
    await owned(db, id, p)
    now = utcnow()
    row = (
        await db.execute(
            update(DistributionRequest)
            .where(DistributionRequest.id == id, DistributionRequest.status == "draft")
            .values(status="submitted", updated_at=now)
            .returning(DistributionRequest)
        )
    ).scalar_one_or_none()
    if row is None:
        row = await owned(db, id, p)
        tasks.add_task(fulfillment.deliver_request, row.id)
        return await result(db, row)
    body = DraftIn.model_validate(row.data)
    try:
        body, pkg = await apply_package(db, body, buying=True)
    except HTTPException:
        row.status, row.stage = "draft", "outlets"  # back to a draft: nothing was charged
        await db.commit()
        raise
    if body.announcement_source == "platform" and not body.story_project_id:
        raise HTTPException(422, "Select the platform story you want to use")
    await validate(db, body, p.workspace.id)
    if not (body.outlet_ids or pkg) or not all(
        x.strip()
        for x in [
            body.headline,
            body.announcement,
            body.contact_name,
            body.contact_email,
            body.phone,
        ]
    ):
        raise HTTPException(422, "Choose outlets, add your release and all contact details")
    try:
        TypeAdapter(EmailStr).validate_python(body.contact_email)
    except ValidationError as e:
        raise HTTPException(422, "Enter a valid contact email") from e
    if not re.fullmatch(r"\+[1-9][0-9]{6,14}", re.sub(r"[() .-]", "", body.phone)):
        raise HTTPException(422, "Enter a valid phone number, including the country code")
    catalog = await catalog_service.catalog(db, admin=True)
    lines = quoted_lines(body, catalog, pkg)
    total = sum((Decimal(o["credits"]) for o in lines), Decimal("0"))
    if total != row.total_credits or (
        expected
        and (
            (expected.expected_total is not None and expected.expected_total != total)
            or (expected.quote_version is not None and expected.quote_version != catalog_service.version(catalog))
        )
    ):
        row.status, row.total_credits, row.stage = "draft", total, "review"
        await db.commit()
        raise HTTPException(
            409, "Outlet pricing or image policies changed. Review the updated total before submitting."
        )
    ws = (
        await db.execute(
            select(Workspace)
            .where(Workspace.id == p.workspace.id)
            .with_for_update()
            .execution_options(populate_existing=True)
        )
    ).scalar_one()
    if ws.suspended:
        raise HTTPException(403, "This workspace is suspended")
    if ws.credit_balance < total:
        # Persist the draft's checkout stage even though payment failed.
        row.status, row.stage, row.total_credits = "draft", "review", total
        await db.commit()
        raise HTTPException(
            402,
            {
                "error": "insufficient_credits",
                "message": "Top up your wallet to submit. Your draft is saved.",
                "required": str(total),
                "balance": str(ws.credit_balance),
                "shortfall": str(total - ws.credit_balance),
            },
        )
    if pkg is not None and not await package_service.claim(db, pkg):  # the last slot went to someone else a moment ago
        row.status, row.stage = "draft", "outlets"
        await db.commit()
        raise HTTPException(409, "That package has just sold out. Nothing was charged.")
    if total:
        await ledger.apply(
            db,
            ws,
            -total,
            "usage",
            ref=f"distribution:{id}",
            stage="distribution",
            description=f"Package: {pkg.name}" if pkg else f"Distribution to {len(body.outlet_ids)} outlets",
        )
    row.data = {**body.model_dump(), "outlets": lines}
    if pkg is not None:
        row.data["package"] = {"id": pkg.id, "slug": pkg.slug, "name": pkg.name, "usd_price": str(pkg.usd_price), "outlets": list(pkg.outlet_names or []), "includes": list(pkg.includes or []), "note": pkg.note}
    row.total_credits, row.paid_at, row.submitted_at, row.stage = total, now, now, "submitted"
    audit(
        db,
        p.user.email,
        "distribution.submitted",
        target_type="distribution",
        target_id=id,
        detail={"credits": str(total), "outlets": len(body.outlet_ids)},
    )
    if body.plan_key:
        planner_stats.record(
            db,
            "submitted",
            "request",
            workspace_id=p.workspace.id,
            plan_key=body.plan_key,
            outlets=len(body.outlet_ids),
            credits=total,
            unchanged=set(body.outlet_ids) == set(body.plan_ids),  # kept exactly as suggested
        )
    await fulfillment.plan_submission(db, row, catalog)
    await db.commit()
    tasks.add_task(fulfillment.deliver_request, row.id)
    return await result(db, row)


@router.get("/v1/admin/distribution")
async def admin_list(
    response: Response,
    paid: bool | None = None,
    pg: paging.Page = Depends(paging.page(100, 200)),
    p: Principal = Depends(require("operations.view")),
    db: AsyncSession = Depends(get_session),
) -> list[dict]:
    q = select(DistributionRequest)
    if paid is not None:  # paid submissions, or unpaid drafts
        q = q.where(DistributionRequest.paid_at.is_not(None) if paid else DistributionRequest.paid_at.is_(None))
    paging.send_total(response, await paging.count(db, q))
    rows = (
        await db.execute(paging.window(q.order_by(DistributionRequest.updated_at.desc(), DistributionRequest.id), pg))
    ).scalars()
    return [await result(db, r) for r in rows]


@router.get("/v1/admin/distribution/{id}/assets")
async def admin_assets(
    id: str, p: Principal = Depends(require("operations.view")), db: AsyncSession = Depends(get_session)
) -> dict:
    row = await db.get(DistributionRequest, id)
    if row is None:
        raise HTTPException(404, "Request not found")
    data = row.data
    video = (
        (await db.execute(select(Asset).where(Asset.project_id == data["project_id"], Asset.type == "render")))
        .scalars()
        .first()
        if data.get("project_id")  # a video is optional: a request can be just the story
        else None
    )
    keys = [data.get("logo_key"), *data.get("picture_keys", [])]
    return {
        "video_url": registry.get_storage().presign_get(video.storage_key, 600) if video else None,
        "images": [{"key": k, "url": registry.get_storage().presign_get(k, 600)} for k in keys if k],
    }


@router.patch("/v1/admin/distribution/{id}")
async def admin_status(
    id: str,
    body: StatusIn,
    p: Principal = Depends(require("operations.manage")),
    db: AsyncSession = Depends(get_session),
) -> dict:
    row = await db.get(DistributionRequest, id)
    if row is None:
        raise HTTPException(404, "Request not found")
    if not row.paid_at:
        raise HTTPException(409, "An unpaid draft cannot be marked as submitted")
    row = (
        await db.execute(
            update(DistributionRequest)
            .where(DistributionRequest.id == id)
            .values(updated_at=utcnow())
            .returning(DistributionRequest)
            .execution_options(populate_existing=True)
        )
    ).scalar_one()
    from app.models import DistributionPlacement

    placements = (
        (await db.execute(select(DistributionPlacement).where(DistributionPlacement.request_id == id))).scalars().all()
    )
    if body.status == "completed" and (
        not placements or any(x.status != "published" or not x.published_url for x in placements)
    ):
        raise HTTPException(409, "Add each outlet's published link before completing the request")
    if body.status != "completed":
        for placement in placements:
            if placement.status != "published":
                placement.status = "pending" if body.status == "submitted" else "in_progress"
    row.status = "completed" if placements and all(x.status == "published" for x in placements) else body.status
    row.updated_at = utcnow()
    fulfillment.activity(db, row, "status_changed", {"status": row.status}, actor=p.user.email)
    audit(
        db,
        p.user.email,
        "distribution.status_changed",
        target_type="distribution",
        target_id=id,
        detail={"status": row.status},
    )
    await db.commit()
    return await result(db, row)


@router.post("/v1/admin/distribution/{id}/confirmation")
async def retry_email(
    id: str,
    tasks: BackgroundTasks,
    p: Principal = Depends(require("operations.manage")),
    db: AsyncSession = Depends(get_session),
) -> dict:
    row = await db.get(DistributionRequest, id)
    if row is None or row.paid_at is None:
        raise HTTPException(404, "Submitted request not found")
    tasks.add_task(fulfillment.deliver_request, row.id)
    return await result(db, row)


@router.get("/v1/distribution/{id}/invoice", response_class=HTMLResponse)
async def download_invoice(id: str, p: Principal = Depends(current_principal), db: AsyncSession = Depends(get_session)):
    row = await owned(db, id, p)
    if not row.paid_at:
        raise HTTPException(409, "Receipts are available after payment and submission")
    return HTMLResponse(
        fulfillment.receipt_html(row),
        headers={
            "Content-Disposition": f'attachment; filename="distribution-{row.id}.html"',
            "Cache-Control": "no-store",
        },
    )
