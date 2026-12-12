"""Plain, finished HTML of the public pages for search and AI crawlers that do not run JavaScript (ChatGPT, Claude, Perplexity and others).
The site serves these to those crawlers only (see vercel.json); people always get the app. The text matches what the pages say."""

from html import escape

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import HTMLResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.db import get_session
from app.services import packages as package_service
from app.services.ratelimit import limit

router = APIRouter(tags=["public-pages"])

ABOUT = (
    "Cover Founder is an AI newsroom for businesses and founders in Africa, the UK, the US and Canada. A founder gives their "
    "announcement and about ten minutes; an AI interviewer asks the questions a reporter would, the founder answers on camera, "
    "and the platform writes the story and a press release, produces a news video with a clearly labelled AI presenter, and "
    "distributes it to media outlets and publishers."
)

PAGES: dict[str, dict] = {
    "home": {
        "path": "/",
        "title": "Cover Founder: AI newsroom that turns your announcement into a news video",
        "desc": "Founders in Africa, the UK, the US and Canada turn an announcement into a broadcast-quality news video and a press release with an AI interview, then reach media outlets and publishers.",
        "h1": "The AI newsroom for businesses",
        "sections": [
            ("What Cover Founder does", [ABOUT]),
            (
                "How it works",
                [
                    "1. Tell us about your announcement: a funding round, product launch, partnership, hire, milestone or new market.",
                    "2. An AI interviewer asks the questions a reporter would, and you answer on camera.",
                    "3. The platform writes a detailed story and a press release from your details and your own answers, and flags anything you did not disclose.",
                    "4. It produces a broadcast-style news segment with an AI presenter (labelled as AI-generated), your answers cut in beside them, and on-screen graphics.",
                    "5. Publish it on Cover Founder's Latest Stories, and distribute it to media outlets with credits from your wallet.",
                ],
            ),
            (
                "What you get",
                [
                    "A news video with an AI presenter and your own answers.",
                    "A written feature and press release, plus a social post and hook ready to publish.",
                    "Distribution to media outlets and publishers in the United States, Canada, the United Kingdom, Nigeria and Kenya, with more countries being added.",
                ],
            ),
        ],
    },
    "ai-newsroom": {
        "path": "/ai-newsroom",
        "title": "AI Newsroom for founders | Cover Founder",
        "desc": "A short AI interview becomes your story, a news video with an AI presenter and a social post. No agency, no studio, ready in days.",
        "h1": "An AI newsroom on call for your business",
        "sections": [
            ("Four roles, one afternoon", ["An interviewer, a writer, a presenter and an editor work together to turn your announcement into a news segment and a written feature."]),
            (
                "Use it for",
                [
                    "Funding rounds: the why behind the number, the product and what the money is for.",
                    "Partnerships: what the partnership means for customers, with the founder on camera.",
                    "Hiring: a short news segment about the mission and the team you are building.",
                    "Milestones: a customer number, a new market or a year in business, given the weight of a news segment.",
                ],
            ),
            ("What is produced", ["A broadcast-style video with an AI presenter, the founder's own answers, graphics in your brand colours, a natural sign-off and your product's address on screen.", "A detailed written story and press release, a social post and a hook."]),
            ("Taking it further", ["Distribute the finished story to media outlets with the same credits used to make the video. See Press distribution."]),
        ],
    },
    "case-studies": {
        "path": "/case-studies",
        "title": "Case studies: how organisations use Cover Founder | Cover Founder",
        "desc": "Real organisations, what they announced, and the coverage and results they got with Cover Founder.",
        "h1": "Case studies",
        "sections": [("How organisations use Cover Founder", ["Each case study shows the challenge, how the organisation used the AI interview, news video, press release and distribution, and the results."])],
    },
    "press-distribution": {
        "path": "/press-distribution",
        "title": "Press distribution to media outlets in Africa, the UK, US and Canada | Cover Founder",
        "desc": "Choose outlets by topic and place, or buy a regional media package, and get your announcement published by real publishers.",
        "h1": "Press distribution: outlets your story can reach",
        "sections": [
            (
                "How distribution works",
                [
                    "Submit your news segment and written announcement for distribution to outlets in the United States, Canada, the United Kingdom, Nigeria and Kenya, with more countries being added.",
                    "Choose outlets by topic and place, review the credits, and submit a request to our team. Nothing is charged until you confirm. Publication depends on each outlet.",
                    "Prices are in US dollars and paid from your wallet in credits. Create a free account to buy credits.",
                ],
            ),
        ],
    },
}


def _packages_html(items: list[dict]) -> str:
    rows = []
    for x in items:
        price = f"US${x['usd_price']}" if x.get("usd_price") else "Custom quote"
        outlets = ", ".join(escape(str(o)) for o in (x.get("outlets") or [])[:40])
        rows.append(f"<li><h3>{escape(str(x['name']))} ({escape(price)})</h3><p>{outlets}</p></li>")
    return f"<h2>Ready-made media packages</h2><p>A fixed set of outlets for one price, by region.</p><ul>{''.join(rows)}</ul>" if rows else ""


@router.get("/v1/public/pages/{page}", response_class=HTMLResponse, dependencies=[Depends(limit("public-pages", 120, 600))])
async def public_page(page: str, db: AsyncSession = Depends(get_session)) -> HTMLResponse:
    spec = PAGES.get(page)
    if spec is None:
        raise HTTPException(404, "No such page")
    base = get_settings().app_base_url.rstrip("/")
    url = f"{base}{spec['path']}"
    body = "".join(f"<h2>{escape(h)}</h2>" + "".join(f"<p>{escape(p)}</p>" for p in paras) for h, paras in spec["sections"])
    if page == "case-studies":
        from sqlalchemy import select

        from app.models import CaseStudy

        studies = (await db.execute(select(CaseStudy).where(CaseStudy.status == "published").order_by(CaseStudy.published_at.desc()).limit(50))).scalars().all()
        items = "".join(f'<li><h3><a href="{base}/case-studies/{escape(c.slug)}">{escape(c.title)}</a></h3><p>{escape(c.org_name)}: {escape(c.summary)}</p></li>' for c in studies)
        body += f"<ul>{items}</ul>" if items else ""
    if page == "press-distribution":
        body += _packages_html([package_service.view(x, table={}) for x in await package_service.listing(db)])
    nav = "".join(
        f'<li><a href="{base}{s["path"]}">{escape(s["h1"])}</a></li>' for s in PAGES.values()
    ) + f'<li><a href="{base}/latest-stories">Latest stories</a></li><li><a href="{base}/terms">Terms</a></li><li><a href="{base}/privacy">Privacy</a></li>'
    html = (
        f'<!doctype html><html lang="en"><head><meta charset="utf-8"><title>{escape(spec["title"])}</title>'
        f'<meta name="description" content="{escape(spec["desc"], quote=True)}"><meta name="robots" content="index, follow">'
        f'<link rel="canonical" href="{escape(url, quote=True)}"></head><body><header><p>Cover Founder</p></header>'
        f"<main><h1>{escape(spec['h1'])}</h1><p>{escape(spec['desc'])}</p>{body}</main>"
        f"<nav><ul>{nav}</ul></nav></body></html>"
    )
    return HTMLResponse(html, headers={"Cache-Control": "public, max-age=300"})
