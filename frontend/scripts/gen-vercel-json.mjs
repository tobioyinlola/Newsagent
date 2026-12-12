// Writes vercel.json: the single-page-app fallback, the build, and the same security headers the app is tested with.
// Vercel serves static files, so these headers are fixed in the file rather than read from the environment at run time.
// Defaults are wildcards for the hosts staging uses (Railway for the API, Cloudflare R2 for files, LiveKit Cloud for the
// interview room). Once the real domains are known, tighten them: API_ORIGIN=https://api.example.com STORAGE_ORIGIN=... node scripts/gen-vercel-json.mjs
import fs from "node:fs";
import { securityHeaders } from "../security-headers.mjs";

const env = {
  API_ORIGIN: process.env.API_ORIGIN || "https://*.up.railway.app",
  STORAGE_ORIGIN: process.env.STORAGE_ORIGIN || "https://*.r2.cloudflarestorage.com",
  LIVEKIT_ORIGIN: process.env.LIVEKIT_ORIGIN || "wss://*.livekit.cloud",
  PRESENTER_IMG_ORIGINS: process.env.PRESENTER_IMG_ORIGINS,
};
// The API lives on Railway. Vercel forwards the site's /v1/... calls there, so the browser only ever talks to this site (no CORS,
// and it works even if VITE_API_URL was never set at build time). Change API_TARGET if the backend moves.
const API_TARGET = process.env.API_TARGET || "https://backend-production-73a97.up.railway.app";
// Link-preview crawlers (WhatsApp, LinkedIn, X, Facebook, Slack, search bots) get a small page with the story's headline, summary and
// cover picture from the API, because the app itself has none of that in its HTML. People always get the app.
const CRAWLERS = "facebookexternalhit|Facebot|WhatsApp|LinkedInBot|Twitterbot|Slackbot|TelegramBot|Discordbot|SkypeUriPreview|Pinterest|redditbot|Googlebot|bingbot|Applebot|Signal|Viber|Mastodon|Embedly|Iframely|MicrosoftPreview|Teams|Google-PageRenderer|vkShare|Bluesky|Cardyb";
// AI search crawlers (ChatGPT, Claude, Perplexity and others) get a plain-text version of each public page from the API, because the app's
// own HTML has no text in it. People and Google always get the app.
const AI_CRAWLERS = "GPTBot|OAI-SearchBot|ChatGPT-User|ClaudeBot|Claude-User|Claude-SearchBot|anthropic-ai|PerplexityBot|Perplexity-User|CCBot|Applebot|Amazonbot|meta-externalagent|DuckAssistBot|YouBot|bingbot";
const aiPage = (source, page) => ({
  source,
  has: [{ type: "header", key: "user-agent", value: `(?i).*(${AI_CRAWLERS}).*` }],
  destination: `${API_TARGET}/v1/public/pages/${page}`,
});
const noindex = [{ key: "X-Robots-Tag", value: "noindex, nofollow" }];
// Addresses from the old WordPress site that Google still knows about. Each goes to the nearest page we have now.
const MINICOR = "/latest-stories/minicor-secures-3-8-million-seed-funding-to-bridge-ai-with-legacy-9e0159";
const legacy = (slug, destination) => ({ source: `/${slug}(/)?`, destination, permanent: true });
const toList = (h) => Object.entries(h).map(([key, value]) => ({ key, value }));
// The public site may load Google Analytics (after a visitor accepts). The operator back office under /admin never does: it gets the
// strict policy with no third-party script or reporting address.
const publicHeaders = toList(securityHeaders(env, { analytics: true }));
const adminHeaders = toList(securityHeaders(env, { analytics: false }));
const config = {
  $schema: "https://openapi.vercel.sh/vercel.json",
  installCommand: "pnpm install --frozen-lockfile",
  buildCommand: "pnpm build",
  outputDirectory: "dist",
  redirects: [
    legacy("after-seven-rejections-saheed-akinbiles-minicor-secures-3-8m-to-fix-ais-biggest-blindspot", MINICOR),
    legacy("from-lagos-to-canada-how-onyeka-akumah-and-treepz-are-revolutionizing-corporate-mobility-across-continents", "/cf-news"),
    legacy("onyeka-akumahs-mega-merger-connects-north-america-india-and-africa", "/cf-news"),
    legacy("efosa-obanos-black-founders-network-empowering-black-tech-founders-to-scale-in-canada", "/cf-news"),
    { source: "/(wp-login\\.php|xmlrpc\\.php|wp-admin|wp-content|wp-includes|wp-json)(.*)", destination: "/", permanent: true },
  ],
  rewrites: [
    { source: "/v1/(.*)", destination: `${API_TARGET}/v1/$1` },
    { source: "/sitemap.xml", destination: `${API_TARGET}/v1/public/sitemap.xml` },
    {
      source: "/latest-stories/:slug",
      has: [{ type: "header", key: "user-agent", value: `(?i).*(${CRAWLERS}).*` }],
      destination: `${API_TARGET}/v1/public/stories/:slug/preview`,
    },
    aiPage("/", "home"),
    aiPage("/ai-newsroom", "ai-newsroom"),
    aiPage("/press-distribution", "press-distribution"),
    {
      source: "/case-studies/:slug",
      has: [{ type: "header", key: "user-agent", value: `(?i).*(${CRAWLERS}).*` }],
      destination: `${API_TARGET}/v1/public/case-studies/:slug/preview`,
    },
    aiPage("/case-studies", "case-studies"),
    { source: "/(.*)", destination: "/index.html" },
  ],
  headers: [
    { source: "/((?!admin).*)", headers: publicHeaders },
    { source: "/admin", headers: adminHeaders },
    { source: "/admin/(.*)", headers: adminHeaders },
    { source: "/(.*)", headers: [{ key: "Cache-Control", value: "no-cache" }] },
    { source: "/assets/(.*)", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
    // Private and working pages stay out of search results even if a link to one is found.
    { source: "/(dashboard|settings|billing|login|signup|otp|forgot|welcome|account|security|brand|analytics|referrals|projects)(.*)", headers: noindex },
    { source: "/(s|i)/(.*)", headers: noindex },
    { source: "/distribution/request", headers: noindex },
    { source: "/ai-newsroom/:id(videos|new|new-classic|[0-9a-f]{32})", headers: noindex },
  ],
};
fs.writeFileSync("vercel.json", JSON.stringify(config, null, 2) + "\n");
