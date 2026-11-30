import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { Link, useParams } from "react-router-dom";
import { CaseTile, Logo, Stat, Tag, GRID_BG, getJson, type CasePage } from "../components/CaseStudyParts";
import { Cta, SiteShell } from "./Landing";

const paragraphs = (t: string) => t.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
function Section({ n, title, text }: { n: string; title: string; text: string }) {
  if (!text.trim()) return null;
  return <section className="mt-14 first:mt-0"><p className="font-mono text-sm font-bold text-brand-green">{n}</p><h2 className="mt-2 text-3xl font-extrabold leading-tight text-white md:text-4xl">{title}</h2><div className="mt-6 space-y-5 text-lg leading-8 text-white/80">{paragraphs(text).map((p, i) => <p key={i}>{p}</p>)}</div></section>;
}

export function CaseStudyPage() {
  const { slug = "" } = useParams();
  const q = useQuery({ queryKey: ["case-study", slug], queryFn: () => getJson<CasePage>(`/v1/public/case-studies/${encodeURIComponent(slug)}`), retry: false, staleTime: 300000 });
  const c = q.data;
  useEffect(() => {
    if (!c) return;
    document.title = `${c.title} | Cover Founder`;
    document.querySelector('meta[name="description"]')?.setAttribute("content", c.summary);
  }, [c]);
  if (q.isLoading) return <SiteShell><main className="mx-auto max-w-5xl px-4 py-16"><div className="h-[28rem] animate-pulse rounded-2xl bg-white/5" aria-busy="true" /></main></SiteShell>;
  if (q.isError || !c) return <SiteShell><main className="mx-auto max-w-2xl px-4 py-24 text-center"><h1 className="text-3xl font-extrabold text-white">{q.error?.message === "not-found" ? "This case study isn’t available." : "We couldn’t load this case study."}</h1><p className="mt-3 text-white/75">It may have been taken down, or the address is wrong.</p><div className="mt-6"><Cta to="/case-studies" primary>See all case studies</Cta></div></main></SiteShell>;
  const [first, ...others] = c.gallery;
  const cols = Math.min(Math.max(c.results.length, 1), 4);
  return (
    <SiteShell>
      <main>
        <header className="relative isolate overflow-hidden">
          {c.cover_url ? <img src={c.cover_url} alt="" className="absolute inset-0 -z-20 h-full w-full object-cover" /> : <div className="absolute inset-0 -z-20 bg-navy" />}
          <div aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-t from-ink via-ink/85 to-ink/40" />
          <div className="mx-auto max-w-6xl px-4 pb-28 pt-16 md:px-8 md:pb-40 md:pt-28">
            <Link to="/case-studies" className="inline-flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-[0.2em] text-brand-green hover:underline"><span aria-hidden="true">←</span> Case studies</Link>
            <div className="mt-8 flex flex-wrap items-center gap-4"><Logo card={c} size="lg" /><div><p className="text-xl font-extrabold text-white">{c.org_name}</p><div className="mt-2 flex flex-wrap gap-2">{c.industry && <Tag>{c.industry}</Tag>}{c.country && <Tag>{c.country}</Tag>}</div></div></div>
            <h1 className="mt-8 max-w-4xl text-4xl font-extrabold leading-[1.05] tracking-tight text-white md:text-6xl lg:text-7xl">{c.title}</h1>
            <p className="mt-6 max-w-3xl text-xl leading-relaxed text-white/85 md:text-2xl">{c.summary}</p>
          </div>
        </header>
        {c.results.length > 0 && (
          <section aria-label="Results" className="relative z-10 mx-auto -mt-16 max-w-6xl px-4 md:-mt-24 md:px-8">
            <dl className={`grid gap-4 ${cols === 1 ? "" : cols === 2 ? "md:grid-cols-2" : cols === 3 ? "md:grid-cols-3" : "sm:grid-cols-2 lg:grid-cols-4"}`}>
              {c.results.map((r) => <div key={r.label} className="rounded-xl border-t-4 border-brand-green bg-navy p-7 shadow-2xl ring-1 ring-white/10"><Stat r={r} size="xl" /></div>)}
            </dl>
          </section>
        )}
        <div className="mx-auto mt-16 grid max-w-6xl gap-14 px-4 md:px-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <article className="min-w-0 max-w-3xl">
            <Section n="01" title="The challenge" text={c.challenge} />
            <Section n="02" title="The solution" text={c.solution} />
            <Section n="03" title="The results" text={c.outcome} />
            {c.quote && <figure className="relative my-14 overflow-hidden rounded-2xl bg-brand-green/10 p-8 ring-1 ring-brand-green/40 md:p-12"><span aria-hidden="true" className="absolute -top-4 left-6 select-none font-serif text-9xl leading-none text-brand-green/40">“</span><blockquote className="relative text-2xl font-semibold leading-snug text-white md:text-3xl">{c.quote.text}</blockquote><figcaption className="relative mt-6 flex items-center gap-3 text-sm text-white/80"><span aria-hidden="true" className="h-px w-10 bg-brand-green" /><span><span className="font-bold text-white">{c.quote.name}</span>{c.quote.role && <>, {c.quote.role}</>}</span></figcaption></figure>}
            {first && <section aria-label="Pictures" className="mt-14 space-y-4"><figure><img src={first.url} alt={first.caption || `${c.org_name} picture 1`} loading="lazy" className="aspect-video w-full rounded-xl object-cover" />{first.caption && <figcaption className="mt-2 text-sm text-white/55">{first.caption}</figcaption>}</figure>{others.length > 0 && <div className="grid gap-4 sm:grid-cols-2">{others.map((g, i) => <figure key={i}><img src={g.url} alt={g.caption || `${c.org_name} picture ${i + 2}`} loading="lazy" className="aspect-video w-full rounded-xl object-cover" />{g.caption && <figcaption className="mt-2 text-sm text-white/55">{g.caption}</figcaption>}</figure>)}</div>}</section>}
          </article>
          <aside className="space-y-6 lg:sticky lg:top-24 lg:self-start">
            <div className="rounded-xl bg-[#101526] p-6 ring-1 ring-white/10">
              <h2 className="font-mono text-xs font-bold uppercase tracking-[0.2em] text-brand-green">At a glance</h2>
              <dl className="mt-5 divide-y divide-white/10 text-sm">
                <div className="pb-3"><dt className="text-white/50">Organisation</dt><dd className="mt-0.5 font-semibold text-white">{c.org_name}</dd></div>
                {c.industry && <div className="py-3"><dt className="text-white/50">Industry</dt><dd className="mt-0.5 font-semibold text-white">{c.industry}</dd></div>}
                {c.country && <div className="py-3"><dt className="text-white/50">Where</dt><dd className="mt-0.5 font-semibold text-white">{c.country}</dd></div>}
                {c.services.length > 0 && <div className="py-3"><dt className="text-white/50">What they used</dt><dd className="mt-2 flex flex-wrap gap-1.5">{c.services.map((s) => <span key={s} className="rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-white">{s}</span>)}</dd></div>}
                {c.org_website && <div className="pt-3"><dt className="text-white/50">Website</dt><dd className="mt-0.5"><a href={c.org_website} target="_blank" rel="noopener noreferrer nofollow" className="font-semibold text-brand-green underline">{c.org_website.replace(/^https?:\/\//, "")}</a></dd></div>}
              </dl>
              {c.video_url && <a href={c.video_url} target="_blank" rel="noopener noreferrer" className="mt-6 flex w-full items-center justify-center gap-2 rounded-full border-2 border-white/50 px-4 py-3 text-sm font-bold text-white hover:border-brand-green hover:text-brand-green"><span aria-hidden="true">▶</span> Watch the video</a>}
            </div>
            <div className="rounded-xl bg-brand-green p-6 text-ink"><p className="text-xl font-extrabold leading-tight">Want results like this?</p><p className="mt-2 text-sm font-medium opacity-80">Tell us your announcement. We’ll turn it into news.</p><Link to="/signup" className="mt-5 inline-flex w-full items-center justify-center rounded-full bg-ink px-5 py-3 text-sm font-bold text-white hover:bg-black">Start your story →</Link></div>
          </aside>
        </div>
        {c.more.length > 0 && (
          <section aria-label="More case studies" className="mt-24 border-t border-white/10 bg-navy py-20" style={GRID_BG}>
            <div className="mx-auto max-w-6xl px-4 md:px-8"><div className="flex items-end justify-between gap-4"><h2 className="text-3xl font-extrabold text-white md:text-4xl">More case studies</h2><Link to="/case-studies" className="text-sm font-bold text-brand-green hover:underline">See all →</Link></div><div className="mt-12 grid gap-x-6 gap-y-12 md:grid-cols-3">{c.more.map((m) => <CaseTile key={m.slug} c={m} />)}</div></div>
          </section>
        )}
      </main>
    </SiteShell>
  );
}
