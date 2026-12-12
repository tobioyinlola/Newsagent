import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { Link, useParams } from "react-router-dom";
import { CaseTile, Logo, Stat, Tag, getJson, type CasePage } from "../components/CaseStudyParts";
import { SiteShell } from "./Landing";

const paragraphs = (t: string) => t.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
function Section({ n, title, text }: { n: string; title: string; text: string }) {
  if (!text.trim()) return null;
  return <section className="mt-12 first:mt-0"><p className="flex h-9 w-9 items-center justify-center rounded-full border-[1.5px] border-[#222] bg-[#c0fe73] text-sm font-extrabold text-[#222]">{n}</p><h2 className="mt-3 text-3xl font-extrabold leading-tight text-white md:text-4xl">{title}</h2><div className="mt-5 space-y-5 text-lg leading-8 text-white/80">{paragraphs(text).map((p, i) => <p key={i}>{p}</p>)}</div></section>;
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
  if (q.isLoading) return <SiteShell><main className="mx-auto max-w-5xl px-4 py-16"><div className="h-[28rem] animate-pulse rounded-3xl bg-[#222]/10" aria-busy="true" /></main></SiteShell>;
  if (q.isError || !c) return <SiteShell><main className="mx-auto max-w-2xl px-4 py-24 text-center"><h1 className="text-3xl font-extrabold text-white">{q.error?.message === "not-found" ? "This case study isn’t available." : "We couldn’t load this case study."}</h1><p className="mt-3 text-white/75">It may have been taken down, or the address is wrong.</p><Link to="/case-studies" className="mt-6 inline-flex min-h-12 items-center rounded-full border-2 border-[#222] bg-[#c0fe73] px-6 text-sm font-bold text-[#222]">See all case studies</Link></main></SiteShell>;
  const [first, ...others] = c.gallery;
  const cols = Math.min(Math.max(c.results.length, 1), 4);
  return (
    <SiteShell>
      <main>
        <header className="mx-auto max-w-6xl px-4 pb-10 pt-10 md:px-8 md:pt-14">
          <div>
            <nav aria-label="Breadcrumb" className="text-sm text-white/65"><Link to="/" className="hover:underline">Home</Link> <span aria-hidden="true">/</span> <Link to="/case-studies" className="hover:underline">Case studies</Link></nav>
            <div className="mt-8 grid items-center gap-10 lg:grid-cols-[1.1fr_1fr]">
              <div>
                <div className="flex flex-wrap items-center gap-4"><Logo card={c} size="lg" /><div><p className="text-xl font-extrabold text-white">{c.org_name}</p><div className="mt-2 flex flex-wrap gap-2">{c.industry && <Tag>{c.industry}</Tag>}{c.country && <Tag>{c.country}</Tag>}</div></div></div>
                <h1 className="mt-8 text-4xl font-extrabold leading-[1.05] tracking-tight text-white md:text-6xl">{c.title}</h1>
                <p className="mt-6 text-xl leading-relaxed text-white/75">{c.summary}</p>
              </div>
              <div className="cf-hero-frame overflow-hidden rounded-3xl bg-[#c0fe73]">{c.cover_url ? <img src={c.cover_url} alt="" className="aspect-[4/3] w-full object-cover" /> : <div className="aspect-[4/3] w-full" />}</div>
            </div>
          </div>
        </header>
        {c.results.length > 0 && (
          <section aria-label="Results" className="mx-auto max-w-6xl px-4 md:px-8">
            <dl className={`grid gap-4 ${cols === 1 ? "" : cols === 2 ? "md:grid-cols-2" : cols === 3 ? "md:grid-cols-3" : "sm:grid-cols-2 lg:grid-cols-4"}`}>
              {c.results.map((r) => <div key={r.label} className="keep-dark rounded-2xl border-[1.5px] border-[#222] bg-[#222] p-7"><Stat r={r} size="xl" dark /></div>)}
            </dl>
          </section>
        )}
        <div className="mx-auto mt-14 grid max-w-6xl gap-14 px-4 md:px-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <article className="min-w-0 max-w-3xl">
            <Section n="1" title="The challenge" text={c.challenge} />
            <Section n="2" title="The solution" text={c.solution} />
            <Section n="3" title="The results" text={c.outcome} />
            {c.quote && <figure className="relative my-14 overflow-hidden rounded-3xl border-[1.5px] border-[#222] bg-[#c0fe73] p-8 text-[#222] md:p-12"><span aria-hidden="true" className="absolute -top-4 left-6 select-none font-serif text-9xl leading-none text-[#222]/25">“</span><blockquote className="relative text-2xl font-semibold leading-snug text-[#222] md:text-3xl">{c.quote.text}</blockquote><figcaption className="relative mt-6 flex items-center gap-3 text-sm text-[#222]"><span aria-hidden="true" className="h-0.5 w-10 bg-[#222]" /><span><span className="font-bold">{c.quote.name}</span>{c.quote.role && <>, {c.quote.role}</>}</span></figcaption></figure>}
            {first && <section aria-label="Pictures" className="mt-14 space-y-4"><figure><img src={first.url} alt={first.caption || `${c.org_name} picture 1`} loading="lazy" className="aspect-video w-full rounded-2xl border-[1.5px] border-[#222] object-cover" />{first.caption && <figcaption className="mt-2 text-sm text-white/65">{first.caption}</figcaption>}</figure>{others.length > 0 && <div className="grid gap-4 sm:grid-cols-2">{others.map((g, i) => <figure key={i}><img src={g.url} alt={g.caption || `${c.org_name} picture ${i + 2}`} loading="lazy" className="aspect-video w-full rounded-2xl border-[1.5px] border-[#222] object-cover" />{g.caption && <figcaption className="mt-2 text-sm text-white/65">{g.caption}</figcaption>}</figure>)}</div>}</section>}
          </article>
          <aside className="space-y-6 lg:sticky lg:top-24 lg:self-start">
            <div className="rounded-2xl border-[1.5px] border-[#222] bg-[#fff] p-6 text-[#222]">
              <h2 className="text-lg font-extrabold text-[#222]">At a glance</h2>
              <dl className="mt-4 divide-y divide-[#222]/15 text-sm">
                <div className="pb-3"><dt className="text-[#222]/60">Organisation</dt><dd className="mt-0.5 font-bold">{c.org_name}</dd></div>
                {c.industry && <div className="py-3"><dt className="text-[#222]/60">Industry</dt><dd className="mt-0.5 font-bold">{c.industry}</dd></div>}
                {c.country && <div className="py-3"><dt className="text-[#222]/60">Where</dt><dd className="mt-0.5 font-bold">{c.country}</dd></div>}
                {c.services.length > 0 && <div className="py-3"><dt className="text-[#222]/60">What they used</dt><dd className="mt-2 flex flex-wrap gap-1.5">{c.services.map((s) => <span key={s} className="rounded-full bg-[#c0fe73] px-3 py-1 text-xs font-bold text-[#222]">{s}</span>)}</dd></div>}
                {c.org_website && <div className="pt-3"><dt className="text-[#222]/60">Website</dt><dd className="mt-0.5"><a href={c.org_website} target="_blank" rel="noopener noreferrer nofollow" className="font-bold text-[#222] underline">{c.org_website.replace(/^https?:\/\//, "")}</a></dd></div>}
              </dl>
              {c.video_url && <a href={c.video_url} target="_blank" rel="noopener noreferrer" className="mt-6 flex w-full items-center justify-center gap-2 rounded-full border-[1.5px] border-[#222] px-4 py-3 text-sm font-bold text-[#222] hover:bg-[#c0fe73]"><span aria-hidden="true">▶</span> Watch the video</a>}
            </div>
            <div className="keep-dark rounded-2xl border-[1.5px] border-[#222] bg-[#222] p-6 text-[#fff]" style={{ backgroundImage: "radial-gradient(ellipse 80% 90% at 100% 100%, rgba(192,254,115,0.4), transparent 70%)" }}><p className="text-xl font-extrabold leading-tight text-white">Want results like this?</p><p className="mt-2 text-sm text-white/80">Tell us your announcement. We’ll turn it into news.</p><Link to="/signup" className="mt-5 inline-flex min-h-11 w-full items-center justify-center rounded-full border-2 border-[#c0fe73] bg-[#c0fe73] px-5 text-sm font-bold text-[#222]">Start your story →</Link></div>
          </aside>
        </div>
        {c.more.length > 0 && (
          <section aria-label="More case studies" className="mx-auto mt-20 max-w-6xl px-4 pb-24 md:px-8">
            <div className="flex items-end justify-between gap-4"><h2 className="text-3xl font-extrabold text-white md:text-4xl">More case studies</h2><Link to="/case-studies" className="text-sm font-bold text-white underline">See all →</Link></div>
            <div className="mt-10 grid gap-x-6 gap-y-10 md:grid-cols-3">{c.more.map((m) => <CaseTile key={m.slug} c={m} />)}</div>
          </section>
        )}
      </main>
    </SiteShell>
  );
}
