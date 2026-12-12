"""Where a visitor is, so prices and regions can open in their own country. Read from the country header the host or CDN puts on the request
(Vercel, Cloudflare, CloudFront); nothing is looked up, stored or logged, and the answer is only ever a two-letter country code or null."""

import re

from fastapi import APIRouter, Request, Response

router = APIRouter(tags=["geo"])
HEADERS = ("x-vercel-ip-country", "cf-ipcountry", "cloudfront-viewer-country", "x-country-code", "x-appengine-country")


def country_from(headers) -> str | None:  # noqa: ANN001
    for h in HEADERS:
        v = (headers.get(h) or "").strip().upper()
        if re.fullmatch(r"[A-Z]{2}", v) and v not in {"XX", "T1", "ZZ"}:  # XX / T1 / ZZ: the CDN could not tell
            return v
    return None


@router.get("/v1/public/geo")
async def geo(request: Request, response: Response) -> dict:
    response.headers["Cache-Control"] = "private, no-store"
    return {"country": country_from(request.headers)}
