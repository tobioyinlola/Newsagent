import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { CaseTile, Cover, Logo, Stat, casePath, getJson, type CaseCard } from "../components/CaseStudyParts";
import { Cta, Eyebrow, SiteShell } from "./Landing";

function Feature({ c }: { c: CaseCard }) {
  return (
    <article className="grid overflow-hidden border border-white/15 bg-[#0b1020] md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <Link to={casePath(c.slug)} aria-label={`${c.org_name}: ${c.title}`} className="block overflow-hidden"><Cover card={c} className="h-full min-h-[16rem] object-cover md:aspect-auto" /></Link>
      <div className="flex flex-col justify-center p-6 md:p-10">
        <p className="font-mono text-xs font-bold uppercase tracking-wider text-brand-green">Featured case study</p>
        <div className="mt-4 flex items-center gap-3"><Logo card={c} /><div><p className="font-bold">{c.org_name}</p><p className="font-mono text-[11px] uppercase tracking-wider text-white/55">{[c.industry, c.country].filter(Boolean).join(" · ")}</p></div></div>
        <h2 className="text-white mt-5 text-2xl font-extrabold leading-tight md:text-3xl"><Link to={casePath(c.slug)} className="hover:text-brand-green">{c.title}</Link></h2>
        <p className="mt-3 text-sm leading-relaxed text-white/80">{c.summary}</p>
        {c.results.length > 0 && <div className="mt-6 grid grid-cols-2 gap-5">{c.results.slice(0, 2).map((r) => <Stat key={r.label} r={r} big />)}</div>}
        <Link to={casePath(c.slug)} className="mt-7 inline-flex w-fit items-center gap-2 rounded-sm border-2 border-brand-green bg-brand-green px-5 py-3 text-sm font-bold text-ink hover:bg-transparent hover:text-brand-green">Read the case study →</Link>
      </div>
    </article>
  );
}

export function CaseStudies() {
  const q = useQuery({ queryKey: ["case-studies"], queryFn: () => getJson<CaseCard[]>("/v1/public/case-studies"), staleTime: 300000, retry: false });
  const [industry, setIndustry] = useState("");
  const cards = q.data ?? [];
  const industries = useMemo(() => [...new Set(cards.map((c) => c.industry).filter(Boolean))].sort(), [cards]);
  const shown = cards.filter((c) => !industry || c.industry === industry);
  const [lead, ...rest] = shown;
  return (
    <SiteShell>
      <main>
        <section className="mx-auto max-w-6xl px-4 pb-10 pt-12 md:px-8 md:pt-16">
          <Eyebrow>Case studies</Eyebrow>
          <h1 className="text-white mt-5 max-w-3xl text-4xl font-extrabold leading-tight md:text-6xl">Real announcements. <span className="text-brand-green">Real coverage.</span></h1>
          <p className="mt-5 max-w-2xl text-lg leading-relaxed text-white/80">See how founders and organisations use Cover Founder to turn one announcement into a news video, a press release and coverage in the media, and what they got from it.</p>
          {industries.length > 1 && <div role="group" aria-label="Filter by industry" className="mt-8 flex flex-wrap gap-2">{["", ...industries].map((i) => <button type="button" key={i} aria-pressed={industry === i} onClick={() => setIndustry(i)} className={`min-h-10 rounded-full border px-4 text-sm font-semibold ${industry === i ? "border-brand-green bg-brand-green text-ink" : "border-white/25 text-white/80 hover:border-white"}`}>{i || "All"}</button>)}</div>}
        </section>
        <section className="mx-auto max-w-6xl px-4 pb-16 md:px-8" aria-label="Case studies" aria-busy={q.isLoading}>
          {q.isLoading && <div className="grid gap-6 md:grid-cols-3">{[0, 1, 2].map((i) => <div key={i} className="h-80 animate-pulse bg-white/5" />)}</div>}
          {q.isError && <p role="alert" className="rounded border border-white/20 p-6 text-white/80">We couldn’t load the case studies. Please try again in a moment.</p>}
          {q.isSuccess && !cards.length && <div className="border border-dashed border-white/25 p-10 text-center"><h2 className="text-white text-2xl font-bold">Our first case studies are on the way.</h2><p className="mx-auto mt-3 max-w-md text-white/75">Be one of them: tell us about your next announcement and we’ll turn it into news.</p><div className="mt-6"><Cta to="/signup" primary>Get started</Cta></div></div>}
          {lead && <Feature c={lead} />}
          {rest.length > 0 && <div className="mt-8 grid gap-6 md:grid-cols-2 lg:grid-cols-3">{rest.map((c) => <CaseTile key={c.slug} c={c} />)}</div>}
        </section>
        <section className="border-t border-white/10 bg-[#0b1020] px-4 py-16 text-center md:px-8">
          <h2 className="text-white mx-auto max-w-2xl text-3xl font-extrabold md:text-4xl">Be the next story.</h2>
          <p className="mx-auto mt-4 max-w-xl text-white/75">Tell us your announcement. A short AI interview becomes your news video, press release and a path to the media.</p>
          <div className="mt-7 flex flex-wrap justify-center gap-3"><Cta to="/signup" primary>Start your story</Cta><Cta to="/press-distribution">See press distribution</Cta></div>
        </section>
      </main>
    </SiteShell>
  );
}
