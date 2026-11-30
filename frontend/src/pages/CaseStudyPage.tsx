import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { Link, useParams } from "react-router-dom";
import { CaseTile, Cover, Logo, Stat, getJson, type CasePage } from "../components/CaseStudyParts";
import { Cta, Eyebrow, SiteShell } from "./Landing";

const paragraphs = (t: string) => t.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
function Section({ title, text }: { title: string; text: string }) {
  if (!text.trim()) return null;
  return <section className="mt-12 first:mt-0"><h2 className="font-mono text-xs font-bold uppercase tracking-[0.2em] text-brand-green">{title}</h2><div className="mt-4 space-y-4 text-lg leading-relaxed text-white/85">{paragraphs(text).map((p, i) => <p key={i}>{p}</p>)}</div></section>;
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
  if (q.isLoading) return <SiteShell><main className="mx-auto max-w-5xl px-4 py-16"><div className="h-96 animate-pulse bg-white/5" aria-busy="true" /></main></SiteShell>;
  if (q.isError || !c) return <SiteShell><main className="mx-auto max-w-2xl px-4 py-24 text-center"><h1 className="text-white text-3xl font-extrabold">{q.error?.message === "not-found" ? "This case study isn’t available." : "We couldn’t load this case study."}</h1><p className="mt-3 text-white/75">It may have been taken down, or the address is wrong.</p><div className="mt-6"><Cta to="/case-studies" primary>See all case studies</Cta></div></main></SiteShell>;
  return (
    <SiteShell>
      <main>
        <header className="mx-auto max-w-6xl px-4 pb-8 pt-10 md:px-8 md:pt-14">
          <Eyebrow>Case study</Eyebrow>
          <div className="mt-6 flex items-center gap-4"><Logo card={c} /><div><p className="text-lg font-bold">{c.org_name}</p><p className="font-mono text-xs uppercase tracking-wider text-white/55">{[c.industry, c.country].filter(Boolean).join(" · ")}</p></div></div>
          <h1 className="text-white mt-6 max-w-4xl text-4xl font-extrabold leading-tight md:text-6xl">{c.title}</h1>
          <p className="mt-5 max-w-3xl text-xl leading-relaxed text-white/80">{c.summary}</p>
        </header>
        <div className="mx-auto max-w-6xl px-4 md:px-8"><Cover card={c} className="max-h-[34rem]" /></div>
        {c.results.length > 0 && (
          <section aria-label="Results" className="mx-auto mt-10 max-w-6xl px-4 md:px-8">
            <dl className={`grid gap-px border border-white/10 bg-white/10 ${c.results.length === 1 ? "" : c.results.length === 2 ? "md:grid-cols-2" : c.results.length === 3 ? "md:grid-cols-3" : "md:grid-cols-4"}`}>
              {c.results.map((r) => <div key={r.label} className="bg-ink p-6 md:p-8"><Stat r={r} big /></div>)}
            </dl>
          </section>
        )}
        <div className="mx-auto mt-14 grid max-w-6xl gap-12 px-4 md:px-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <article>
            <Section title="The challenge" text={c.challenge} />
            <Section title="The solution" text={c.solution} />
            <Section title="The results" text={c.outcome} />
            {c.quote && <figure className="my-12 border-l-4 border-brand-green bg-white/5 p-6 md:p-8"><blockquote className="text-2xl font-semibold leading-snug md:text-3xl">“{c.quote.text}”</blockquote><figcaption className="mt-5 text-sm text-white/75"><span className="font-bold text-white">{c.quote.name}</span>{c.quote.role && <>, {c.quote.role}</>}</figcaption></figure>}
            {c.gallery.length > 0 && <section aria-label="Pictures" className="mt-12"><div className="grid gap-4 sm:grid-cols-2">{c.gallery.map((g, i) => <figure key={i}><img src={g.url} alt={g.caption || `${c.org_name} picture ${i + 1}`} loading="lazy" className="aspect-video w-full object-cover" />{g.caption && <figcaption className="mt-2 text-xs text-white/60">{g.caption}</figcaption>}</figure>)}</div></section>}
          </article>
          <aside className="lg:sticky lg:top-24 lg:self-start">
            <div className="border border-white/15 bg-[#101526] p-6">
              <h2 className="font-mono text-xs font-bold uppercase tracking-[0.2em] text-brand-green">At a glance</h2>
              <dl className="mt-5 space-y-4 text-sm">
                <div><dt className="text-white/55">Organisation</dt><dd className="font-semibold">{c.org_name}</dd></div>
                {c.industry && <div><dt className="text-white/55">Industry</dt><dd className="font-semibold">{c.industry}</dd></div>}
                {c.country && <div><dt className="text-white/55">Where</dt><dd className="font-semibold">{c.country}</dd></div>}
                {c.services.length > 0 && <div><dt className="text-white/55">What they used</dt><dd className="mt-1 flex flex-wrap gap-1.5">{c.services.map((s) => <span key={s} className="rounded-full border border-white/25 px-2.5 py-0.5 text-xs">{s}</span>)}</dd></div>}
                {c.org_website && <div><dt className="text-white/55">Website</dt><dd><a href={c.org_website} target="_blank" rel="noopener noreferrer nofollow" className="font-semibold text-brand-green underline">{c.org_website.replace(/^https?:\/\//, "")}</a></dd></div>}
              </dl>
              {c.video_url && <a href={c.video_url} target="_blank" rel="noopener noreferrer" className="mt-6 inline-flex w-full items-center justify-center rounded-sm border-2 border-white/60 px-4 py-3 text-sm font-bold hover:border-brand-green hover:text-brand-green">Watch the video ↗</a>}
            </div>
            <div className="mt-6 border border-brand-green/50 bg-brand-green/10 p-6"><p className="text-lg font-extrabold">Want results like this?</p><p className="mt-2 text-sm text-white/80">Tell us your announcement. We’ll turn it into news.</p><div className="mt-4"><Cta to="/signup" primary>Start your story</Cta></div></div>
          </aside>
        </div>
        {c.more.length > 0 && <section aria-label="More case studies" className="mx-auto mt-20 max-w-6xl px-4 pb-20 md:px-8"><div className="flex items-end justify-between gap-4"><h2 className="text-white text-2xl font-extrabold">More case studies</h2><Link to="/case-studies" className="text-sm font-bold text-brand-green hover:underline">See all →</Link></div><div className="mt-6 grid gap-6 md:grid-cols-3">{c.more.map((m) => <CaseTile key={m.slug} c={m} />)}</div></section>}
      </main>
    </SiteShell>
  );
}
