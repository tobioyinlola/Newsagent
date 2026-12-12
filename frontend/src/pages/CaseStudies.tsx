import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { CaseTile, Logo, Stat, Tag, GRID_BG, casePath, getJson, type CaseCard } from "../components/CaseStudyParts";
import { Cta, Eyebrow, SiteShell } from "./Landing";

function Feature({ c }: { c: CaseCard }) {
  return (
    <article className="group relative isolate overflow-hidden rounded-2xl ring-1 ring-white/15">
      {c.cover_url ? <img src={c.cover_url} alt="" className="absolute inset-0 -z-20 h-full w-full object-cover transition duration-1000 group-hover:scale-105" /> : <div className="absolute inset-0 -z-20 bg-navy" />}
      <div aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-t from-black via-black/75 to-black/20 md:bg-gradient-to-r md:from-black md:via-black/70 md:to-transparent" />
      <div className="flex min-h-[30rem] flex-col justify-end p-6 md:min-h-[34rem] md:max-w-[62%] md:p-12">
        <p className="font-mono text-xs font-bold uppercase tracking-[0.2em] text-brand-green">★ Featured case study</p>
        <div className="mt-5 flex flex-wrap items-center gap-3"><Logo card={c} /><div><p className="font-bold text-white">{c.org_name}</p><div className="mt-1 flex gap-2">{c.industry && <Tag>{c.industry}</Tag>}{c.country && <Tag>{c.country}</Tag>}</div></div></div>
        <h2 className="mt-5 text-3xl font-extrabold leading-[1.1] text-white md:text-5xl"><Link to={casePath(c.slug)} className="after:absolute after:inset-0">{c.title}</Link></h2>
        <p className="mt-4 max-w-xl text-base leading-relaxed text-white/85">{c.summary}</p>
        {c.results.length > 0 && <div className="mt-7 grid max-w-lg grid-cols-2 gap-6 border-t border-white/20 pt-6">{c.results.slice(0, 2).map((r) => <Stat key={r.label} r={r} size="lg" />)}</div>}
        <span className="mt-8 inline-flex w-fit items-center gap-2 rounded-full bg-brand-green px-6 py-3 text-sm font-extrabold text-ink transition group-hover:gap-3">Read the case study <span aria-hidden="true">→</span></span>
      </div>
    </article>
  );
}

export function CaseStudies() {
  const q = useQuery({ queryKey: ["case-studies"], queryFn: () => getJson<CaseCard[]>("/v1/public/case-studies"), staleTime: 300000, retry: false });
  const [industry, setIndustry] = useState("");
  const cards = q.data ?? [];
  const industries = useMemo(() => [...new Set(cards.map((c) => c.industry).filter(Boolean))].sort(), [cards]);
  const countries = useMemo(() => new Set(cards.map((c) => c.country).filter(Boolean)).size, [cards]);
  const shown = cards.filter((c) => !industry || c.industry === industry);
  const lead = shown.find((c) => c.featured) ?? shown[0];
  const rest = shown.filter((c) => c !== lead);
  return (
    <SiteShell>
      <main>
        <section className="relative overflow-hidden border-b border-white/10" style={GRID_BG}>
          <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-brand-green/10 blur-3xl" />
          <div className="relative mx-auto max-w-6xl px-4 pb-14 pt-14 md:px-8 md:pb-20 md:pt-20">
            <Eyebrow>Case studies</Eyebrow>
            <h1 className="mt-6 max-w-4xl text-5xl font-extrabold leading-[1.02] tracking-tight text-white md:text-7xl">Announcements that <span className="text-brand-green">made the news.</span></h1>
            <p className="mt-6 max-w-2xl text-lg leading-relaxed text-white/80 md:text-xl">How founders and organisations turned one announcement into a news video, a press release and real coverage, and exactly what they got from it.</p>
            {cards.length > 0 && <dl className="mt-10 flex flex-wrap gap-x-12 gap-y-4"><div><dd className="font-mono text-3xl font-bold text-white">{cards.length}</dd><dt className="text-xs uppercase tracking-wider text-white/55">Case studies</dt></div><div><dd className="font-mono text-3xl font-bold text-white">{industries.length || 1}</dd><dt className="text-xs uppercase tracking-wider text-white/55">Industries</dt></div>{countries > 0 && <div><dd className="font-mono text-3xl font-bold text-white">{countries}</dd><dt className="text-xs uppercase tracking-wider text-white/55">{countries === 1 ? "Country" : "Countries"}</dt></div>}</dl>}
          </div>
        </section>
        <section className="mx-auto max-w-6xl px-4 py-12 md:px-8 md:py-16" aria-label="Case studies" aria-busy={q.isLoading}>
          {industries.length > 1 && <div role="group" aria-label="Filter by industry" className="mb-8 flex flex-wrap gap-2">{["", ...industries].map((i) => <button type="button" key={i} aria-pressed={industry === i} onClick={() => setIndustry(i)} className={`min-h-10 rounded-full border px-5 text-sm font-semibold transition ${industry === i ? "border-brand-green bg-brand-green text-ink" : "border-white/25 text-white/80 hover:border-white"}`}>{i || "All"}</button>)}</div>}
          {q.isLoading && <div className="space-y-6"><div className="h-[30rem] animate-pulse rounded-2xl bg-white/5" /><div className="grid gap-6 md:grid-cols-3">{[0, 1, 2].map((i) => <div key={i} className="h-96 animate-pulse rounded-xl bg-white/5" />)}</div></div>}
          {q.isError && <p role="alert" className="rounded-lg border border-white/20 p-6 text-white/80">We couldn’t load the case studies. Please try again in a moment.</p>}
          {q.isSuccess && !cards.length && <div className="rounded-2xl border border-dashed border-white/25 p-12 text-center"><h2 className="text-2xl font-bold text-white">Our first case studies are on the way.</h2><p className="mx-auto mt-3 max-w-md text-white/75">Be one of them: tell us about your next announcement and we’ll turn it into news.</p><div className="mt-6"><Cta to="/signup" primary>Get started</Cta></div></div>}
          {lead && <Feature c={lead} />}
          {rest.length > 0 && <div className="mt-12 grid gap-x-6 gap-y-12 md:grid-cols-2 lg:grid-cols-3">{rest.map((c) => <CaseTile key={c.slug} c={c} />)}</div>}
        </section>
        <section className="relative overflow-hidden border-t border-white/10 bg-navy px-4 py-20 text-center md:px-8" style={GRID_BG}>
          <h2 className="mx-auto max-w-3xl text-4xl font-extrabold leading-tight text-white md:text-5xl">Your announcement could be the next one.</h2>
          <p className="mx-auto mt-5 max-w-xl text-lg text-white/75">Ten minutes with our AI interviewer becomes your news video, your press release and a path to the media.</p>
          <div className="mt-9 flex flex-wrap justify-center gap-3"><Cta to="/signup" primary>Start your story</Cta><Cta to="/press-distribution">See press distribution</Cta></div>
        </section>
      </main>
    </SiteShell>
  );
}
