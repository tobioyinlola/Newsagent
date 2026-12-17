import asyncio
import json
import logging
import re
from contextlib import asynccontextmanager

import sentry_sdk
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.config import get_settings
from app.routes import (
    account,
    admin,
    analytics,
    announcements,
    auth,
    backoffice,
    billing,
    blog_posts,
    brand,
    broll,
    card_payments,
    case_studies,
    delivery,
    distribution,
    distribution_operations,
    geo,
    guest,
    guided,
    health,
    interview,
    marketing,
    news_desk,
    newsletter,
    onboarding,
    ops,
    outreach,
    outreach_inbound,
    partner_codes,
    payment_reconciliation,
    presenter,
    press_release,
    projects,
    prospect_agent,
    prospect_outreach,
    prospects,
    public_pages,
    referrals,
    research,
    scenes,
    site_visits,
    staff,
    stories,
    stripe_payments,
    support,
    system,
    transfer_review,
    wallets,
)
from app.runtime_checks import assert_runtime_ok, origin_of

# Magic-link and share tokens are credentials. They live in URL paths, so scrub them from every log line.
_TOKEN_PATH = re.compile(r"(/v1/(?:interview|share)/)[^/\s?\"']+")


def redact(text: str) -> str:
    return _TOKEN_PATH.sub(r"\1[redacted]", text)


class RedactTokens(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        record.msg = redact(str(record.msg))
        if isinstance(record.args, tuple):
            # args can be non-str objects (httpx.URL, bytes...) whose text still contains the path
            record.args = tuple(redact(str(a)) if (isinstance(a, str) or "/v1/" in str(a)) else a for a in record.args)
        return True


def _scrub_sentry(event, _hint):
    req = event.get("request") or {}
    if "/v1/billing/card/" in req.get("url", ""):
        req.pop("data", None)
    if "url" in req:
        req["url"] = redact(req["url"])
    if event.get("transaction"):
        event["transaction"] = redact(event["transaction"])
    return event


CORRELATION_FIELDS = (
    "project_id",
    "job_id",
    "stage",
    "provider",
    "vendor_id",
    "slot",
    "attempt",
    "category",
    "duration_s",
)


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        doc = {"level": record.levelname, "logger": record.name, "msg": record.getMessage()}
        for k in CORRELATION_FIELDS:  # who/what a line is about, for tracing one video through the pipeline
            if hasattr(record, k):
                doc[k] = getattr(record, k)
        return json.dumps(doc, default=str)


@asynccontextmanager
async def _lifespan(_app: FastAPI):
    """Videos made before covers showed the guest get a new cover once, in the background, after the app has started."""
    task = None
    if not get_settings().is_local and get_settings().guest_cover_backfill:
        from app.services import thumbnails

        async def run() -> None:
            try:
                logging.getLogger("thumbnails").info("covers refreshed: %s", await thumbnails.refresh_all())
            except Exception:  # noqa: BLE001 - never takes the app down
                logging.getLogger("thumbnails").exception("cover refresh failed")

        task = asyncio.create_task(run())
    yield
    if task is not None and not task.done():
        task.cancel()


def create_app() -> FastAPI:
    s = get_settings()
    h = logging.StreamHandler()
    h.setFormatter(JsonFormatter())
    assert_runtime_ok(s)  # staging/production only; local is exempt
    h.addFilter(RedactTokens())
    logging.basicConfig(level=logging.INFO, handlers=[h], force=True)
    for name in ("uvicorn.access", "httpx"):
        logging.getLogger(name).addFilter(RedactTokens())
    if s.sentry_dsn:
        sentry_sdk.init(dsn=s.sentry_dsn, environment=s.environment, before_send=_scrub_sentry, send_default_pii=False)
    app = FastAPI(title="Newsagent API", version="0.1.0", lifespan=_lifespan)

    @app.middleware("http")
    async def answer_errors(request: Request, call_next):
        """An unexpected error still answers as JSON from inside the CORS layer. Without this the 500 carries no CORS headers
        and the browser reports only "Failed to fetch", hiding what happened."""
        try:
            return await call_next(request)
        except Exception as e:
            from app.integrations.errors import answer_for_vendor_failure

            vendor = answer_for_vendor_failure(e)
            if vendor is not None:  # a vendor (the writing model, say) was busy or out of credit: a calm "try again", not a crash
                logging.getLogger("api").warning("vendor problem on %s %s: %s", request.method, request.url.path, e.__class__.__name__)
                return vendor
            logging.getLogger("api").exception("unhandled error on %s %s", request.method, request.url.path)
            return JSONResponse({"detail": "Something went wrong on our side. Please try again."}, status_code=500)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=sorted({origin_of(s.app_base_url), origin_of(s.admin_base_url)}),  # origins only, never paths
        allow_origin_regex=s.cors_origin_regex or None,
        allow_methods=["*"],
        allow_headers=["*"],
        expose_headers=["X-Total-Count"],  # list pages report their total in this header
    )
    if s.is_local and s.use_mocks:
        from app.routes import devmail, devstorage

        app.include_router(devstorage.router)
        app.include_router(devmail.router)

    @app.middleware("http")
    async def security_headers(request: Request, call_next):
        # The back office is its own app. A page served by the CUSTOMER app must never be able to call it, even
        # with an operator's session: refuse any /v1/admin request that comes from the customer app's origin.
        if (
            request.url.path.startswith("/v1/admin")
            and request.headers.get("origin") == origin_of(s.app_base_url)
            and origin_of(s.app_base_url)
            != origin_of(s.admin_base_url)  # one site serving both (/admin): no such guard
        ):
            return JSONResponse({"detail": "The back office is not available from this app."}, status_code=403)
        resp = await call_next(request)
        for leaky in ("x-powered-by", "server"):  # say nothing about the software or its version
            if leaky in resp.headers:
                del resp.headers[leaky]
        resp.headers.setdefault("X-Content-Type-Options", "nosniff")
        resp.headers.setdefault("X-Frame-Options", "DENY")
        resp.headers.setdefault("Referrer-Policy", "no-referrer")
        resp.headers.setdefault("Cross-Origin-Opener-Policy", "same-origin")
        resp.headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
        if request.url.path.startswith("/v1/") and not request.url.path.startswith("/v1/dev-storage"):
            resp.headers.setdefault(
                "Cache-Control", "no-store"
            )  # tokens, signed URLs and personal data must not be cached
        if not s.is_local:
            resp.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
        return resp

    for r in (
        health.router,
        auth.router,
        transfer_review.router,
        news_desk.router,
        referrals.router,
        brand.router,
        broll.router,
        guided.router,
        billing.router,
        card_payments.router,
        stripe_payments.router,
        projects.router,
        delivery.router,
        interview.router,
        guest.router,
        press_release.router,
        distribution.router,
        distribution_operations.router,
        analytics.router,
        site_visits.router,
        payment_reconciliation.router,
        admin.router,
        announcements.router,
        backoffice.router,
        presenter.router,
        scenes.router,
        staff.router,
        public_pages.router,
        stories.router,
        system.router,
        account.router,
        ops.router,
        marketing.router,
        newsletter.router,
        geo.router,
        case_studies.router,
        blog_posts.router,
        partner_codes.router,
        prospect_agent.router,
        prospect_outreach.router,
        research.router,
        prospects.router,
        support.router,
        outreach.router,
        onboarding.router,
        outreach_inbound.router,
        wallets.router,
    ):
        app.include_router(r)
    return app


app = create_app()
