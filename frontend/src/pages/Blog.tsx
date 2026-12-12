import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { Reveal } from "../components/Motion";
import { casePath, getJson, type CaseCard } from "../components/CaseStudyParts";
import { dateText, POSTS, postPath, type Post } from "../lib/blogPosts";
import { SiteShell } from "./Landing";

type Kind = "all" | "blog" | "kb" | "case";
const CHIPS: { key: Kind; label: string }[] = [{ key: "all", label: "All" }, { key: "blog", label: "Blog" }, { key: "kb", label: "Knowledge Base" }, { key: "case", label: "Case studies" }];
type Item = { key: string; kind: Exclude<Kind, "all">; label: string; title: string; excerpt: string; date: string | null; mins: number | null; to: string; cover: Post["cover"]; image: string | null };

const COVER: Record<Post["cover"], string> = {
  green: "bg-[#c0fe73] text-[#222]",
  dark: "bg-[#222] text-[#fff]",
  white: "bg-[#f3f3ee] text-[#222]",
};

export function CoverTile({ label, title, cover, ratio = "aspect-[16/9]" }: { label: string; title: string; cover: Post["cover"]; ratio?: string }) {
  return (
    <div className={`relative flex ${ratio} flex-col justify-between overflow-hidden p-5 ${COVER[cover]}`} aria-hidden="true">
      <span className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] opacity-80">{label}</span>
      <span className="line-clamp-3 pr-10 text-xl font-extrabold leading-tight tracking-tight">{title}</span>
      <span className={`absolute -bottom-6 -right-6 h-20 w-20 rounded-full ${cover === "dark" ? "bg-[#c0fe73]" : "bg-[#222]"} opacity-90`} />
    </div>
  );
}

function Card({ item }: { item: Item }) {
  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-2xl border-[1.5px] border-[#222]/20 bg-[#fff] text-[#222] transition duration-300 focus-within:border-[#222] hover:-translate-y-1 hover:border-[#222] hover:shadow-[5px_5px_0_#222]">
      <Link to={item.to} className="block">
        {item.image
          ? <img src={item.image} alt="" loading="lazy" className="aspect-[16/9] w-full object-cover" />
          : <CoverTile label={item.label} title={item.title} cover={item.cover} />}
      </Link>
      <div className="flex flex-1 flex-col p-5">
        <p className="font-mono text-[11px] font-bold uppercase tracking-[0.18em]"><span className="bg-[#c0fe73] px-1.5 py-0.5">{item.label}</span></p>
        <h2 className="mt-3 text-lg font-bold leading-snug text-[#222]"><Link to={item.to} className="after:absolute after:inset-0 hover:underline">{item.title}</Link></h2>
        <p className="mt-2 line-clamp-4 text-sm leading-relaxed text-[#222]/70">{item.excerpt}</p>
        <p className="mt-auto pt-4 text-xs text-[#222]/60">{item.date ? dateText(item.date) : ""}{item.mins ? ` · ${item.mins} min read` : ""}</p>
      </div>
    </article>
  );
}

const fromPost = (p: Post): Item => ({ key: p.slug, kind: p.category === "Blog" ? "blog" : "kb", label: p.category, title: p.title, excerpt: p.excerpt, date: p.date, mins: p.mins, to: postPath(p.slug), cover: p.cover, image: null });
const fromCase = (c: CaseCard): Item => ({ key: "case-" + c.slug, kind: "case", label: "Case study", title: `${c.org_name}: ${c.title}`, excerpt: c.summary, date: c.published_at ? c.published_at.slice(0, 10) : null, mins: null, to: casePath(c.slug), cover: "white", image: c.cover_url });

export function Blog() {
  const [params, setParams] = useSearchParams();
  const kind = (CHIPS.find((c) => c.key === params.get("type"))?.key ?? "all") as Kind;
  const q = params.get("q") ?? "";
  const cases = useQuery({ queryKey: ["case-studies"], queryFn: () => getJson<CaseCard[]>("/v1/public/case-studies"), staleTime: 300000, retry: false });
  const all: Item[] = [...POSTS.map(fromPost), ...(cases.data ?? []).map(fromCase)].sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
  const needle = q.trim().toLowerCase();
  const shown = all.filter((i) => (kind === "all" || i.kind === kind) && (!needle || `${i.title} ${i.excerpt}`.toLowerCase().includes(needle)));
  const set = (next: { type?: Kind; q?: string }) => {
    const p = new URLSearchParams(params);
    if (next.type !== undefined) { if (next.type === "all") p.delete("type"); else p.set("type", next.type); }
    if (next.q !== undefined) { if (next.q) p.set("q", next.q); else p.delete("q"); }
    setParams(p, { replace: true });
  };
  return (
    <SiteShell>
      <main className="px-4 pb-24 pt-10 md:px-8 md:pt-14">
        <div className="mx-auto max-w-7xl">
          <nav aria-label="Breadcrumb" className="text-sm text-white/65"><Link to="/" className="hover:underline">Home</Link> <span aria-hidden="true">/</span> Resources</nav>
          <Reveal><h1 className="mt-4 text-5xl font-extrabold tracking-tight text-white md:text-7xl">Resources</h1></Reveal>
          <Reveal delay={0.08}><p className="mt-4 max-w-2xl text-lg leading-relaxed text-white/75">Guides, answers and case studies about press releases, founder videos, getting your announcement noticed and using Cover Founder.</p></Reveal>
          <div className="mt-8 flex flex-wrap items-center justify-between gap-4">
            <div role="group" aria-label="Filter by type" className="flex flex-wrap gap-2">
              {CHIPS.map((c) => (
                <button key={c.key} type="button" aria-pressed={kind === c.key} onClick={() => set({ type: c.key })}
                  className={`min-h-11 rounded-full border-[1.5px] border-[#222] px-4 text-sm font-bold transition ${kind === c.key ? "bg-[#222] text-[#fff]" : "bg-[#fff] text-[#222] hover:bg-[#c0fe73]"}`}>{c.label}</button>
              ))}
            </div>
            <label className="relative block w-full sm:w-80">
              <span className="sr-only">Search articles</span>
              <input type="search" value={q} onChange={(e) => set({ q: e.target.value })} placeholder="Search articles"
                className="min-h-11 w-full rounded-full border-[1.5px] border-[#222] bg-[#fff] px-5 pr-11 text-sm text-[#222] placeholder:text-[#222]/50 focus:outline-2 focus:outline-offset-2 focus:outline-[#222]" />
              <svg aria-hidden="true" viewBox="0 0 24 24" className="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#222]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
            </label>
          </div>
          <ul className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" aria-busy={cases.isLoading}>
            {shown.map((i, n) => <Reveal as="li" key={i.key} delay={(n % 4) * 0.06} y={22} className="relative"><Card item={i} /></Reveal>)}
          </ul>
          {!shown.length && <p className="mt-12 rounded-2xl border-[1.5px] border-dashed border-[#222]/40 p-10 text-center text-white/75">Nothing matches that yet. Try another word, or <button type="button" onClick={() => setParams({}, { replace: true })} className="font-bold underline">see everything</button>.</p>}
        </div>
      </main>
    </SiteShell>
  );
}
