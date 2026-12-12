import { useEffect } from "react";
import { useLocation } from "react-router-dom";

const SITE = "https://www.coverfounder.com";

// What search engines should show for each public page. Anything not listed here is a private or working page and is kept out of search results.
export const PUBLIC_PAGES: Record<string, { title: string; description: string }> = {
  "/": {
    title: "Cover Founder: AI newsroom that turns your announcement into a news video",
    description: "Founders in Africa, the UK, the US and Canada turn an announcement into a broadcast-quality news video and a press release with an AI interview, then reach media outlets and publishers.",
  },
  "/ai-newsroom": {
    title: "AI Newsroom for founders | Cover Founder",
    description: "A short AI interview becomes your story, a news video with an AI presenter and a social post. No agency, no studio, ready in days.",
  },
  "/press-distribution": {
    title: "Press distribution to media outlets in Africa, the UK, US and Canada | Cover Founder",
    description: "Choose outlets by topic and place, or buy a regional media package, and get your announcement published by real publishers.",
  },
  "/case-studies": {
    title: "Case studies: how organisations use Cover Founder | Cover Founder",
    description: "Real organisations, what they announced, and the coverage and results they got with Cover Founder.",
  },
  "/blog": {
    title: "Resources: guides, answers and case studies | Cover Founder",
    description: "Guides and answers about press releases, founder videos and getting your announcement noticed, plus case studies from Cover Founder.",
  },
  "/latest-stories": {
    title: "Latest founder stories | Cover Founder",
    description: "News videos and stories from founders, produced with Cover Founder.",
  },
  "/cf-news": {
    title: "Cover Founder News",
    description: "Short news videos and reports from the Cover Founder newsroom.",
  },
  "/terms": { title: "Terms of Service | Cover Founder", description: "The terms for using Cover Founder." },
  "/privacy": { title: "Privacy Policy | Cover Founder", description: "How Cover Founder handles your information." },
};

function meta(selector: string, make: () => HTMLElement) {
  let el = document.head.querySelector<HTMLElement>(selector);
  if (!el) { el = make(); document.head.appendChild(el); }
  return el;
}

const setMeta = (name: string, content: string) =>
  meta(`meta[name="${name}"]`, () => { const m = document.createElement("meta"); m.setAttribute("name", name); return m; }).setAttribute("content", content);
const setProperty = (property: string, content: string) =>
  meta(`meta[property="${property}"]`, () => { const m = document.createElement("meta"); m.setAttribute("property", property); return m; }).setAttribute("content", content);

/** Sets the title, description, canonical address and indexing rule for the page being shown. Story pages keep the title they set themselves. */
export function RouteSeo() {
  const { pathname, search } = useLocation();
  useEffect(() => {
    const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
    const page = PUBLIC_PAGES[path];
    const story = /^\/(latest-stories|case-studies|blog)\/[^/]+$/.test(path);
    // Old WordPress-style search addresses (/?s=...) are not pages: keep them out even though they open the home page.
    const oldSearch = new URLSearchParams(search).has("s");
    setMeta("robots", (page || story) && !oldSearch ? "index, follow" : "noindex, nofollow");
    if (!page && !story) return;
    const canonical = meta('link[rel="canonical"]', () => { const l = document.createElement("link"); l.setAttribute("rel", "canonical"); return l; });
    canonical.setAttribute("href", `${SITE}${path === "/" ? "/" : path}`);
    if (page) {
      document.title = page.title;
      setMeta("description", page.description);
      setProperty("og:title", page.title);
      setProperty("og:description", page.description);
      setProperty("og:url", `${SITE}${path}`);
    }
  }, [pathname, search]);
  return null;
}
