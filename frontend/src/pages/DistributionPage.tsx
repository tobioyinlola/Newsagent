import { useEffect, useState } from "react";
import { getToken } from "../lib/auth";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import { OutletBrowser } from "../components/OutletBrowser";
import { PackageCards } from "../components/PackageCards";
import { CountUp, Reveal } from "../components/Motion";
import { setAfterAuth } from "../lib/distributionFilters";
import type { PackageList } from "../lib/packages";
import { OutletLogoStrip } from "../components/OutletLogoStrip";
import { CHANNELS, Cta, Eyebrow, SiteShell } from "./Landing";

// Dedicated page for distribution (press-distribution style): reach, how it works, coverage by region, outlet types,
// credit-based packages, the placement report and questions. Distribution is launching: the page says so plainly.

const REGION_CODE: Record<string, string> = { "United States": "US", Canada: "CA", "United Kingdom": "GB", Nigeria: "NG", Kenya: "KE" };
const REGIONS: { name: string; places: string; outlets: string[] }[] = [
  { name: "United States", places: "National and state outlets", outlets: ["Business & finance", "Technology", "Startups & VC", "Local news"] },
  { name: "Canada", places: "National and provincial outlets", outlets: ["Business", "Technology", "Regional news"] },
  { name: "United Kingdom", places: "National and regional outlets", outlets: ["Business & finance", "Technology", "Trade press"] },
  { name: "Nigeria", places: "Lagos, Abuja and national", outlets: ["Business & finance", "Tech & startups", "National news"] },
  { name: "Kenya", places: "Nairobi and national", outlets: ["Business", "Tech & startups", "National news"] },
];

const CATEGORIES: [string, string][] = [
  ["Business & finance", "Funding rounds, results and deals."],
  ["Technology", "Launches, products and partnerships."],
  ["Startups & VC", "Founders, raises and milestones."],
  ["Regional & local news", "Stories that matter where you operate."],
  ["Trade publications", "Your industry's own press."],
  ["Social & video", `Ready for ${CHANNELS.slice(0, 4).join(", ")} and more.`],
];

// The numbers under the hero. The columns step up in height from left to right.
const STATS: { value: string; label: string; note: string }[] = [
  { value: "2,500+", label: "Media platforms", note: "Outlets you can choose from, each with its price in credits shown before you submit." },
  { value: "5", label: "Launch countries", note: "The United States, Canada, the United Kingdom, Nigeria and Kenya, with more being added." },
  { value: String(CHANNELS.length), label: "Social & video channels", note: `Ready for ${CHANNELS.slice(0, 4).join(", ")} and more.` },
  { value: "1", label: "Credit wallet", note: "The same credits you use to make videos pay for distribution." },
];
const STAIR = ["md:min-h-[15rem]", "md:min-h-[18rem]", "md:min-h-[21rem]", "md:min-h-[24rem]"];

const QUESTIONS: [string, string][] = [
  ["When can I use distribution?", "Now. You can submit a distribution request today for outlets in the United States, Canada, the United Kingdom, Nigeria and Kenya."],
  ["How is it priced?", "With the same credits you use for videos. Each package shows its credits before you confirm, and nothing is charged until you do."],
  ["What gets distributed?", "Your news segment (video) and your written story, with your headline, links and social copy."],
  ["Which regions can I pick?", "The United States, Canada, the United Kingdom, Nigeria and Kenya, with more countries being added. Pick one region or several; the credits for each are shown before you confirm."],
  ["Will I see where it ran?", "Yes. Every distribution comes with a placement report listing where your story appeared."],
];

function OutletMarquee() {
  return (
    <section aria-labelledby="outlets-h" className="border-b border-white/10 bg-ink px-4 py-16 md:px-8">
      <div className="mx-auto max-w-6xl text-center">
        <Eyebrow>Distribution channels</Eyebrow>
        <h2 id="outlets-h" className="mt-3 text-3xl text-white md:text-5xl">Outlets your story can reach.</h2>
      </div>
      <div className="cf-marquee-wrap mt-10 space-y-4 motion-reduce:mx-auto motion-reduce:max-w-6xl motion-reduce:space-y-0">
        <OutletLogoStrip />
      </div>
    </section>
  );
}

// Ready-made packages: a fixed set of outlets for one price. Paying happens in the app, so a visitor is asked to sign up first.
function MediaPackages() {
  const nav = useNavigate();
  const q = useQuery({ queryKey: ["public-packages"], queryFn: async () => { const r = await fetch(`${import.meta.env.VITE_API_URL ?? ""}/v1/public/distribution/packages`); if (!r.ok) throw new Error("packages"); return (await r.json()) as PackageList; }, refetchInterval: 30000 });
  const choose = (p: PackageList["packages"][number]) => {
    const path = `/distribution/request?package=${encodeURIComponent(p.id)}`;
    if (getToken()) { nav(path); return; }
    setAfterAuth(path); // after sign-up the person lands in the request with this package already chosen
    nav("/signup");
  };
  if (q.isError || !q.data?.packages.length) return null; // the page still works without them
  return (
    <section id="packages" aria-labelledby="packages-h" className="scroll-mt-4 border-b border-white/10 bg-ink px-4 py-16 md:px-8">
      <div className="mx-auto max-w-6xl">
        <Reveal className="text-center">
          <Eyebrow>Media packages</Eyebrow>
          <h2 id="packages-h" className="mt-3 text-3xl text-white md:text-5xl">Ready-made packages, one price.</h2>
          <p className="mx-auto mt-3 max-w-2xl text-white/70">A fixed set of outlets for one price, by region. Create your free account and pay from your wallet. Nothing is charged until you confirm.</p>
        </Reveal>
        <div className="mt-10"><PackageCards packages={q.data.packages} currencies={q.data.currencies} theme="dark" onChoose={choose} chooseLabel="Choose this package" /></div>
        <p className="mx-auto mt-8 max-w-3xl text-center text-xs text-white/50">Prices are in US dollars and paid from your wallet in credits; local prices are shown for reference. Publication depends on each outlet. Organisation packages are agreed in a service schedule.</p>
      </div>
    </section>
  );
}

export function DistributionPage() {
  const signedIn = Boolean(getToken());
  const [open, setOpen] = useState(QUESTIONS[0][0]);
  useEffect(() => { // arriving at /press-distribution#choose from another page: the section exists only after the page has loaded
    if (window.location.hash === "#choose") window.setTimeout(() => document.getElementById("choose")?.scrollIntoView(), 300);
  }, []);
  return (
    <SiteShell>
      <main>
        <section className="relative overflow-hidden px-4 pb-16 pt-14 md:px-8 md:pt-20">
          <div className="relative z-10 mx-auto grid max-w-6xl items-center gap-10 md:grid-cols-[1.05fr_1fr]">
            <div>
              <Eyebrow>Distribution · Now available</Eyebrow>
              <h1 className="mt-6 text-4xl leading-tight text-white md:text-6xl">Your news, across <span className="cf-mark">2,500+ media outlets globally.</span></h1>
              <p className="mt-5 max-w-xl text-lg text-white/85">Submit your news segment and written announcement for distribution to outlets in the United States, Canada, the United Kingdom, Nigeria and Kenya, with more countries being added. Review the credits before submitting.</p>
              <div className="mt-8 flex flex-wrap gap-3"><Cta href="#choose" primary>Choose distribution outlets</Cta><Cta href="#coverage">See coverage</Cta></div>
            </div>
            <div className="cf-hero-frame"><img src="/distribution-hero.webp" alt="A wall of devices all showing the same story, wired together" width={2000} height={848} fetchPriority="high" decoding="async" className="aspect-[4/3] w-full object-cover object-right md:aspect-[5/4]" /></div>
          </div>
        </section>

        <section aria-label="Distribution in numbers" className="overflow-hidden px-4 py-16 md:px-8 md:py-24">
          <div className="mx-auto grid max-w-6xl grid-cols-2 gap-y-10 md:grid-cols-4 md:items-end md:gap-y-0">
            {STATS.map((st, i) => (
              <Reveal key={st.label} delay={i * 0.12} y={40} className={`${STAIR[i]} group cursor-default flex flex-col justify-end border-l border-[#222]/25 transition-colors duration-300 hover:border-[#222] hover:bg-[#c0fe73]/30 active:bg-[#c0fe73]/30 px-5 pb-6 pt-8 md:pl-8 md:pr-5 ${i === 3 ? "md:rounded-br-3xl md:bg-gradient-to-b md:from-[#fff] md:to-[#c0fe73]" : ""}`}>
                <p className="text-[2.6rem] font-light leading-none tracking-tight text-white origin-left transition-transform duration-300 ease-out group-hover:scale-110 group-active:scale-110 md:text-[4.25rem]"><CountUp value={st.value} /></p>
                <span aria-hidden="true" className="mt-5 block h-px w-3/4 bg-gradient-to-r from-[#222] to-transparent transition-all duration-500 group-hover:w-full group-hover:h-[3px] group-hover:to-[#222]" />
                <p className="mt-6 text-sm font-bold text-white md:text-base">{st.label}</p>
                <p className="mt-2 max-w-[16rem] text-xs leading-relaxed text-white/60 md:text-sm">{st.note}</p>
              </Reveal>
            ))}
          </div>
        </section>

        <OutletMarquee />

        <MediaPackages />

        <OutletBrowser />

        <section className="px-4 py-16 md:px-8 md:py-24">
          <Reveal y={30}>
            <div className="keep-dark mx-auto max-w-6xl overflow-hidden rounded-3xl border-[1.5px] border-[#222] bg-[#222] px-6 py-12 md:px-12 md:py-16" style={{ backgroundImage: "radial-gradient(ellipse 50% 80% at 0% 0%, rgba(192,254,115,0.28), transparent 70%)" }}>
              <div className="mx-auto max-w-2xl text-center">
                <h2 className="text-3xl tracking-tight text-white md:text-5xl">From your newsroom to theirs.</h2>
                <p className="mt-3 text-sm text-white/75 md:text-base">Four steps from a finished video to coverage you can see.</p>
              </div>
              <ol className="relative mt-12 grid gap-8 md:grid-cols-4 md:gap-6">
                <span aria-hidden="true" className="absolute left-[12.5%] right-[12.5%] top-7 hidden h-px bg-gradient-to-r from-[#c0fe73] via-[#c0fe73]/40 to-[#c0fe73] md:block" />
                {[["Make your story", "Produce your news segment and feature in the AI Newsroom."], ["Choose your reach", "Pick regions and outlet categories. See the credits first."], ["We distribute", "Your video, story, headline and links go out to matching outlets."], ["Track placements", "A report shows where your story appeared."]].map(([t, d], i) => (
                  <Reveal key={t} as="li" delay={i * 0.12} y={30} className="group relative flex gap-4 md:block md:text-center">
                    <span className="relative z-10 flex h-14 w-14 shrink-0 items-center justify-center rounded-full border-2 border-[#c0fe73] bg-[#222] text-lg font-bold text-[#c0fe73] transition duration-300 group-hover:scale-110 group-hover:bg-[#c0fe73] group-hover:text-[#222] md:mx-auto">0{i + 1}</span>
                    <div className="md:mt-6">
                      <h3 className="text-lg tracking-tight text-white">{t}</h3>
                      <p className="mt-2 text-sm leading-relaxed text-white/75">{d}</p>
                    </div>
                  </Reveal>
                ))}
              </ol>
            </div>
          </Reveal>
        </section>

        <section id="coverage" className="px-4 py-16 md:px-8 md:py-24">
          <div className="mx-auto max-w-6xl">
            <Reveal y={30} className="mx-auto max-w-2xl text-center">
              <h2 className="text-3xl tracking-tight text-white md:text-5xl">Where your story can run.</h2>
              <p className="mt-3 text-sm text-white/65 md:text-base">Distribution is open in {REGIONS.length} countries today, with more on the way.</p>
            </Reveal>
            <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
              {REGIONS.map((r, i) => (
                <Reveal key={r.name} as="li" delay={i * 0.07} y={30} className={`group flex flex-col rounded-2xl border-[1.5px] border-[#222] bg-[#fff] p-6 transition duration-300 hover:-translate-y-1 hover:bg-[#c0fe73] hover:shadow-[5px_5px_0_#222] lg:col-span-2 ${i === 3 ? "lg:col-span-3" : i === 4 ? "lg:col-span-3" : ""}`}>
                  <div className="flex items-center gap-3">
                    <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#222] text-sm font-bold tracking-wider text-[#c0fe73]">{REGION_CODE[r.name] ?? r.name.slice(0, 2).toUpperCase()}</span>
                    <div>
                      <h3 className="text-xl tracking-tight text-[#222]">{r.name}</h3>
                      <p className="text-xs text-[#222]/65">{r.places}</p>
                    </div>
                  </div>
                  <ul className="mt-5 flex flex-wrap gap-2">
                    {r.outlets.map((o) => <li key={o} className="rounded-full border border-[#222]/60 px-3 py-1 text-xs font-bold text-[#222] transition group-hover:border-[#222] group-hover:bg-[#fff]">{o}</li>)}
                  </ul>
                </Reveal>
              ))}
            </ul>
            <p className="mt-6 text-center text-sm text-white/65"><a href="#choose" className="font-bold underline underline-offset-4">Choose outlets in your country</a></p>
          </div>
        </section>

        <section className="px-4 py-16 md:px-8 md:py-24">
          <div className="mx-auto max-w-6xl">
            <Reveal y={30} className="mx-auto max-w-2xl text-center">
              <h2 className="text-3xl tracking-tight text-white md:text-5xl">Reach the right readers.</h2>
              <p className="mt-3 text-sm text-white/65 md:text-base">Pick the kind of outlet that fits your story, then choose the exact publications.</p>
            </Reveal>
            <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {CATEGORIES.map(([t, d], i) => (
                <Reveal key={t} as="li" delay={i * 0.07} y={30} className="group relative overflow-hidden rounded-2xl border-[1.5px] border-[#222] bg-[#fff] p-6 transition duration-300 hover:-translate-y-1 hover:bg-[#c0fe73] hover:shadow-[5px_5px_0_#222]">
                  <span aria-hidden="true" className="flex h-9 w-9 items-center justify-center rounded-full bg-[#c0fe73] text-sm font-bold text-[#222] transition group-hover:bg-[#222] group-hover:text-[#c0fe73]">{String(i + 1).padStart(2, "0")}</span>
                  <h3 className="mt-5 text-xl tracking-tight text-[#222]">{t}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#222]/70">{d}</p>
                </Reveal>
              ))}
            </ul>
          </div>
        </section>

        <section className="px-4 pb-16 md:px-8 md:pb-24">
          <div className="mx-auto grid max-w-6xl gap-10 md:grid-cols-[1fr_2fr]">
            <div className="md:sticky md:top-28 md:self-start">
              <h2 className="text-3xl tracking-tight text-white md:text-5xl">Distribution questions.</h2>
              <p className="mt-3 max-w-xs text-sm text-white/65 md:text-base">Quick answers before you submit a request.</p>
            </div>
            <div className="space-y-3">
              {QUESTIONS.map(([q, a]) => {
                const isOpen = open === q;
                return (
                  <div key={q} className={`rounded-2xl border-[1.5px] border-[#222] px-5 transition-colors duration-300 ${isOpen ? "bg-[#c0fe73]" : "bg-[#fff] hover:bg-[#c0fe73]/25"}`}>
                    <h3 className="m-0"><button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? "" : q)} className="flex w-full items-center justify-between gap-4 py-4 text-left text-base font-bold text-[#222] md:text-lg">{q}<span aria-hidden="true" className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#222] text-lg leading-none text-[#c0fe73] transition-transform duration-300 ${isOpen ? "rotate-45" : ""}`}>+</span></button></h3>
                    <div hidden={!isOpen} className="pb-5 pr-10 text-sm leading-relaxed text-[#222]/80 md:text-base">{a}</div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        <section className="px-4 py-16 md:px-8 md:py-24" aria-labelledby="dist-cta-h">
          <Reveal y={30}>
            <div className="keep-dark mx-auto grid max-w-6xl overflow-hidden rounded-3xl border-[1.5px] border-[#222] bg-[#222] md:grid-cols-[1.05fr_1fr]" style={{ backgroundImage: "radial-gradient(ellipse 60% 90% at 100% 100%, rgba(192,254,115,0.38), transparent 70%)" }}>
              <img src="/distribution-cta.webp" alt="" aria-hidden="true" width={1600} height={893} loading="lazy" decoding="async" className="h-56 w-full object-cover object-[50%_40%] md:h-full md:min-h-[22rem]" />
              <div className="flex flex-col justify-center px-7 py-10 md:px-12 md:py-14">
                <h2 id="dist-cta-h" className="text-3xl leading-tight tracking-tight text-white md:text-5xl">Choose where your story goes.</h2>
                <p className="mt-4 max-w-md text-sm leading-relaxed text-white/80 md:text-base">Pick the outlets you want, review your announcement and send the request to our team. We handle the rest.</p>
                <ul className="mt-5 space-y-2 text-sm text-white/90">
                  {["See the credit price before you submit", "Choose from 2,500+ media platforms", "Track every request in your account"].map((t) => <li key={t} className="flex items-center gap-2"><span aria-hidden="true" className="flex h-5 w-5 items-center justify-center rounded-full bg-[#c0fe73] text-[11px] font-bold text-[#222]">✓</span>{t}</li>)}
                </ul>
                <div className="mt-8 flex flex-wrap gap-3">
                  <a href="#choose" className="inline-flex min-h-12 items-center gap-2 rounded-full border-2 border-[#c0fe73] bg-[#c0fe73] px-6 text-sm font-bold text-[#222] transition hover:-translate-y-0.5 hover:shadow-[0_0_0_4px_rgba(192,254,115,0.3)]">Choose outlets <span aria-hidden="true">→</span></a>
                  <Link to={signedIn ? "/ai-newsroom/new" : "/ai-newsroom"} className="inline-flex min-h-12 items-center rounded-full border-2 border-white/80 px-6 text-sm font-bold text-white transition hover:bg-white hover:text-[#222]">{signedIn ? "Make a video" : "See the AI Newsroom"}</Link>
                </div>
              </div>
            </div>
          </Reveal>
        </section>
      </main>
    </SiteShell>
  );
}
