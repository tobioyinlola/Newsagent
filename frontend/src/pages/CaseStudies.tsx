import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { CaseTile, Logo, Stat, Tag, casePath, getJson, type CaseCard } from "../components/CaseStudyParts";
import { Reveal } from "../components/Motion";
import { SiteShell } from "./Landing";

function Feature({ c }: { c: CaseCard }) {
  return (
    <article className="group relative isolate overflow-hidden rounded-3xl border-[1.5px] border-[#222] bg-[#fff] text-[#222] transition hover:shadow-[8px_8px_0_#222] md:grid md:grid-cols-2">
      <div className="relative min-h-64 overflow-hidden border-b-[1.5px] border-[#222] bg-[#c0fe73] md:min-h-[26rem] md:border-b-0 md:border-r-[1.5px]">
        {c.cover_url && <img src={c.cover_url} alt="" className="absolute inset-0 h-full w-full object-cover transition duration-1000 group-hover:scale-105" />}
      </div>
      <div className="flex flex-col justify-center p-6 md:p-10">
        <p className="w-fit rounded-full bg-[#c0fe73] px-3 py-1 text-xs font-bold text-[#222]">★ Featured case study</p>
        <div className="mt-5 flex flex-wrap items-center gap-3"><Logo card={c} /><div><p className="font-bold text-[#222]">{c.org_name}</p><div className="mt-1 flex gap-2">{c.industry && <Tag>{c.industry}</Tag>}{c.country && <Tag>{c.country}</Tag>}</div></div></div>
        <h2 className="mt-5 text-3xl font-extrabold leading-[1.1] text-[#222] md:text-4xl"><Link to={casePath(c.slug)} className="after:absolute after:inset-0">{c.title}</Link></h2>
        <p className="mt-4 text-base leading-relaxed text-[#222]/75">{c.summary}</p>
        {c.results.length > 0 && <div className="mt-6 grid grid-cols-2 gap-6 border-t-[1.5px] border-[#222]/15 pt-6">{c.results.slice(0, 2).map((r) => <Stat key={r.label} r={r} size="lg" />)}</div>}
        <span className="mt-7 inline-flex w-fit items-center gap-2 rounded-full border-[1.5px] border-[#222] bg-[#c0fe73] px-6 py-3 text-sm font-bold text-[#222] transition group-hover:gap-3">Read the case study <span aria-hidden="true">→</span></span>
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
  const facts: [number, string][] = [[cards.length, "Case studies"], [industries.length || 1, industries.length === 1 ? "Industry" : "Industries"], ...(countries > 0 ? [[countries, countries === 1 ? "Country" : "Countries"] as [number, string]] : [])];
  return (
    <SiteShell>
      <main>
        <section className="mx-auto max-w-6xl px-4 pb-10 pt-12 md:px-8 md:pb-14 md:pt-20">
          <div>
            <Reveal><h1 className="max-w-4xl text-5xl font-extrabold leading-[1.02] tracking-tight text-white md:text-7xl">Announcements that <span className="cf-mark">made the news.</span></h1></Reveal>
            <Reveal delay={0.08}><p className="mt-6 max-w-2xl text-lg leading-relaxed text-white/75 md:text-xl">How founders and organisations turned one announcement into a news video, a press release and real coverage, and exactly what they got from it.</p></Reveal>
            {cards.length > 0 && <dl className="mt-8 flex flex-wrap gap-3">{facts.map(([n, l]) => <div key={l} className="rounded-2xl border-[1.5px] border-[#222] bg-[#fff] px-5 py-3 text-[#222]"><dd className="text-2xl font-extrabold">{n}</dd><dt className="text-xs font-bold text-[#222]/60">{l}</dt></div>)}</dl>}
          </div>
        </section>
        <section className="mx-auto max-w-6xl px-4 pb-16 md:px-8 md:pb-24" aria-label="Case studies" aria-busy={q.isLoading}>
          {industries.length > 1 && <div role="group" aria-label="Filter by industry" className="mb-8 flex flex-wrap gap-2">{["", ...industries].map((i) => <button type="button" key={i} aria-pressed={industry === i} onClick={() => setIndustry(i)} className={`min-h-11 rounded-full border-[1.5px] border-[#222] px-5 text-sm font-bold transition ${industry === i ? "bg-[#222] text-[#fff]" : "bg-[#fff] text-[#222] hover:bg-[#c0fe73]"}`}>{i || "All"}</button>)}</div>}
          {q.isLoading && <div className="space-y-6"><div className="h-[26rem] animate-pulse rounded-3xl bg-[#222]/10" /><div className="grid gap-6 md:grid-cols-3">{[0, 1, 2].map((i) => <div key={i} className="h-96 animate-pulse rounded-2xl bg-[#222]/10" />)}</div></div>}
          {q.isError && <p role="alert" className="rounded-2xl border-[1.5px] border-[#222] bg-[#fff] p-6 text-[#222]">We couldn’t load the case studies. Please try again in a moment.</p>}
          {q.isSuccess && !cards.length && <div className="rounded-3xl border-[1.5px] border-dashed border-[#222]/50 p-12 text-center"><h2 className="text-2xl font-bold text-white">Our first case studies are on the way.</h2><p className="mx-auto mt-3 max-w-md text-white/75">Be one of them: tell us about your next announcement and we’ll turn it into news.</p><Link to="/signup" className="mt-6 inline-flex min-h-12 items-center rounded-full border-2 border-[#222] bg-[#c0fe73] px-6 text-sm font-bold text-[#222]">Get started</Link></div>}
          {lead && <Reveal><Feature c={lead} /></Reveal>}
          {rest.length > 0 && <div className="mt-12 grid gap-x-6 gap-y-10 md:grid-cols-2 lg:grid-cols-3">{rest.map((c, n) => <Reveal key={c.slug} delay={(n % 3) * 0.06} y={22}><CaseTile c={c} /></Reveal>)}</div>}
        </section>
        <section className="mx-auto max-w-6xl px-4 pb-20 md:px-8">
          <div className="keep-dark relative overflow-hidden rounded-3xl border-[1.5px] border-[#222] bg-[#222] px-6 py-14 text-center md:py-20" style={{ backgroundImage: "radial-gradient(ellipse 45% 130% at 88% 50%, rgba(192,254,115,0.42), transparent 70%)" }}>
            <h2 className="mx-auto max-w-3xl text-4xl font-extrabold leading-tight text-white md:text-5xl">Your announcement could be the next one.</h2>
            <p className="mx-auto mt-5 max-w-xl text-lg text-white/80">Ten minutes with our AI interviewer becomes your news video, your press release and a path to the media.</p>
            <div className="mt-9 flex flex-wrap justify-center gap-3"><Link to="/signup" className="inline-flex min-h-12 items-center gap-2 rounded-full border-2 border-[#c0fe73] bg-[#c0fe73] px-6 text-sm font-bold text-[#222]">Start your story <span aria-hidden="true">→</span></Link><Link to="/press-distribution" className="inline-flex min-h-12 items-center rounded-full border-2 border-[#fff]/70 px-6 text-sm font-bold text-[#fff] hover:bg-[#fff]/10">See press distribution</Link></div>
          </div>
        </section>
      </main>
    </SiteShell>
  );
}
