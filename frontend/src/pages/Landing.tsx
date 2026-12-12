import { NewsletterForm } from "../components/NewsletterForm";
import { CountUp, MotionRoot, PageFade, Reveal, Rise, ScrollBar } from "../components/Motion";
import { BackButton } from "../components/BackButton";
import { useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, unwrap } from "../api/client";
import { Logo } from "../components/Logo";
import { OutletLogoStrip } from "../components/OutletLogoStrip";
import { PillPile } from "../components/PillPile";
import { RegionalPackages } from "../components/RegionalPackages";
import { Testimonials } from "../components/Testimonials";
import { FeaturedOutlets } from "../components/FeaturedOutlets";
import { HowDistributionWorks } from "../components/HowDistributionWorks";
import { ScrollRow, StoryTile, useStories } from "../components/StoryCards";
import { PublicNavigation, SiteLink } from "../components/PublicNavigation";
import { getToken } from "../lib/auth";
import { openCookieSettings } from "../lib/consent";
import { trackingConfigured } from "../lib/ga";

// The public landing page. Layout: dark site with poster-style art (sunburst, mountains, clouds) drawn in the brand palette,
// product "screens" built from real app states, and product walkthroughs.

export const CONTACT = "mailto:coverfounder@gmail.com?subject=Cover%20Founder%20access";
const P = { ink: "#222222", navy: "#191A30", green: "#C0FE73", red: "#EB464B", purple: "#634EA0", aqua: "#0CC0DF", peach: "#FFBD59", cream: "#F3EBDD" };

// ---------- poster art (inline SVG, brand colours only) ----------
export function Rays({ colors, cx = 600, cy = 520, count = 18 }: { colors: string[]; cx?: number; cy?: number; count?: number }) {
  const rays = Array.from({ length: count }, (_, i) => {
    const a0 = Math.PI + (i / count) * Math.PI, a1 = Math.PI + ((i + 0.5) / count) * Math.PI;
    const r = 1600;
    return <polygon key={i} points={`${cx},${cy} ${cx + r * Math.cos(a0)},${cy + r * Math.sin(a0)} ${cx + r * Math.cos(a1)},${cy + r * Math.sin(a1)}`} fill={colors[i % colors.length]} />;
  });
  return <g>{rays}</g>;
}

export function Cloud({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} fill={P.cream}>
      <ellipse cx="0" cy="0" rx="90" ry="38" /><ellipse cx="60" cy="-22" rx="62" ry="44" /><ellipse cx="-55" cy="-14" rx="52" ry="34" /><ellipse cx="120" cy="6" rx="60" ry="28" />
    </g>
  );
}

export function HeroArt() {
  return (
    <svg viewBox="0 0 1200 620" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full" aria-hidden="true">
      <rect width="1200" height="620" fill={P.navy} />
      <Rays colors={[P.peach, "#2a3550", P.red, "#2a3550", P.aqua, "#2a3550"]} />
      <circle cx="600" cy="520" r="150" fill={P.peach} />
      <circle cx="600" cy="520" r="110" fill={P.red} opacity="0.9" />
      <Cloud x={130} y={360} s={1.3} /><Cloud x={1060} y={330} s={1.5} /><Cloud x={300} y={470} s={0.9} /><Cloud x={930} y={480} s={1.1} />
      <path d="M0 620 L0 470 L120 400 L210 450 L330 360 L460 470 L520 440 L600 500 L700 430 L820 480 L940 380 L1060 450 L1200 400 L1200 620 Z" fill={P.ink} opacity="0.92" />
      <path d="M0 620 L0 540 L180 500 L360 560 L600 520 L840 570 L1020 510 L1200 550 L1200 620 Z" fill={P.ink} />
    </svg>
  );
}

// The home page's hero picture: a real TV studio with the Cover Founder set. The desk sits in the middle of the picture, so it stays
// centred at every width; a light wash (darker at the top and bottom, and behind the headline) keeps the text readable.
export function HeroPhoto() {
  return (
    <div aria-hidden="true" className="absolute inset-0">
      <img src="/hero-studio.jpg" alt="" width={1920} height={1071} fetchPriority="high" decoding="async" className="h-full w-full object-cover" style={{ objectPosition: "57% 46%" }} />
      <div className="absolute inset-0 bg-ink/25" />
      <div className="absolute inset-0 bg-gradient-to-b from-ink/75 via-ink/10 to-ink/90" />
    </div>
  );
}

// The picture under "A newsroom for businesses, without the newsroom": a studio microphone. The crop keeps the whole microphone
// (the top of the picture) in view in the wide, short frame.
export function BannerPhoto() {
  return <img src="/banner-microphone.jpg" alt="A studio microphone on a boom arm in a dim blue recording room" width={1600} height={900} loading="lazy" decoding="async" className="block aspect-[4/3] w-full object-cover md:aspect-[4/5]" style={{ objectPosition: "42% 30%" }} />;
}

export function CardArt({ variant }: { variant: "video" | "story" }) {
  const colors = variant === "video" ? [P.red, P.peach, P.aqua] : [P.purple, P.green, P.peach];
  return (
    <svg viewBox="0 0 600 340" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full" aria-hidden="true">
      <rect width="600" height="340" fill={P.navy} />
      <Rays colors={[...colors, "#2a3550"]} cx={300} cy={360} count={14} />
      <Cloud x={90} y={250} s={0.8} /><Cloud x={520} y={240} s={0.9} />
      <path d="M0 340 L0 280 L120 250 L240 290 L360 240 L480 285 L600 255 L600 340 Z" fill={P.ink} />
    </svg>
  );
}

// ---------- small building blocks ----------
export function Eyebrow({ children }: { children: ReactNode }) {
  return <p className="cf-eyebrow font-mono text-xs font-bold uppercase tracking-[0.2em] text-brand-green"><span aria-hidden="true">● </span>{children}</p>;
}

export function Panel({ title, right, children, className = "" }: { title: string; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={`rounded-sm border border-white/10 cf-panel bg-ink p-3 font-mono text-[11px] text-white/80 shadow-2xl ${className}`}>
      <div className="mb-2 flex items-center justify-between uppercase tracking-wider text-white/50"><span>{title}</span>{right}</div>
      {children}
    </div>
  );
}

export const Live = ({ children = "LIVE" }: { children?: ReactNode }) => <span className="text-brand-green"><span aria-hidden="true">● </span>{children}</span>;

export function Cta({ to, href, children, primary = false }: { to?: string; href?: string; children: ReactNode; primary?: boolean }) {
  const cls = "cf-cta " + (primary
    ? "inline-flex items-center gap-2 rounded-sm border-2 border-brand-green bg-brand-green px-5 py-3 text-sm font-bold text-ink hover:bg-transparent hover:text-brand-green"
    : "inline-flex items-center gap-2 rounded-sm border-2 border-white/60 px-5 py-3 text-sm font-bold text-white hover:border-brand-green hover:text-brand-green");
  return to ? <Link to={to} className={cls}>{children}</Link> : <a href={href} className={cls}>{children}</a>;
}

// ---------- the product "screen" in the hero (mirrors the real app) ----------
export function StudioMock() {
  return (
    <div className="relative z-10 mx-auto grid max-w-5xl gap-3 rounded-sm border border-white/10 bg-ink/95 p-3 text-left md:grid-cols-[1fr_1.6fr_1fr]">
      <div className="col-span-full flex items-center justify-between rounded-sm bg-white/5 px-3 py-2 font-mono text-xs text-white/60">
        <span>coverfounder // <span className="text-white">studio</span></span><Live>ON AIR</Live>
      </div>
      <Panel title="AI interview" right={<span>4 / 4</span>}>
        <ol className="space-y-2">
          {["What are you launching today?", "Who has this problem, and how badly?", "How does it work, in plain words?", "What comes next for the company?"].map((q, i) => (
            <li key={q} className="flex gap-2"><span className="text-brand-green">✓</span><span><span className="text-white/40">Q{i + 1} </span>{q}</span></li>
          ))}
        </ol>
        <p className="mt-3 text-white/40">// about 5 minutes, on camera</p>
      </Panel>
      <div className="relative overflow-hidden rounded-sm border border-white/10 bg-navy">
        <svg viewBox="0 0 480 270" className="block w-full" aria-hidden="true">
          <rect width="480" height="270" fill="#1d2a4a" />
          <rect x="0" y="150" width="480" height="120" fill="#16213b" />
          <rect x="300" y="40" width="150" height="90" fill="#26365e" stroke={P.aqua} strokeWidth="2" />
          <text x="375" y="92" textAnchor="middle" fontFamily="Inter" fontSize="16" fontWeight="700" fill={P.green}>LAUNCH</text>
          <circle cx="170" cy="105" r="34" fill="#e7c2a0" /><path d="M110 230 Q170 140 230 230 Z" fill={P.ink} /><rect x="60" y="200" width="240" height="40" fill="#0f1730" />
          <rect x="0" y="196" width="300" height="34" fill={P.green} /><text x="12" y="218" fontFamily="Inter" fontSize="14" fontWeight="700" fill={P.ink}>ACME FARMS RAISES SEED ROUND</text>
          <rect x="0" y="246" width="480" height="24" fill={P.ink} /><text x="12" y="263" fontFamily="Inter" fontSize="12" fill="#fff">FEATURED: Acme Farms helps growers sell direct  •  Founder interview inside  •</text>
          <rect x="14" y="12" width="118" height="22" fill="rgba(14,22,44,.8)" /><text x="22" y="28" fontFamily="Inter" fontSize="12" fontWeight="700" fill="#fff">COVER FOUNDER</text>
        </svg>
      </div>
      <Panel title="Your video" right={<span className="text-brand-green">89%</span>}>
        <ul className="space-y-1.5">
          {[["Story approved", "done"], ["Interview", "done"], ["Presenter: opening", "done"], ["Presenter: 4 questions", "done"], ["Presenter: sign-off", "done"], ["Final video", "working"]].map(([t, s]) => (
            <li key={t} className="flex items-center justify-between"><span>{t}</span>{s === "done" ? <span className="rounded-sm border border-white/15 px-1.5 text-white/60">DONE</span> : <span className="rounded-sm border border-brand-peach px-1.5 text-brand-peach">RENDERING</span>}</li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}

// ---------- sections ----------
const USE_CASES = [
  { key: "launch", label: "Product launch", icon: "▶", title: "Launch day, on the news", body: "Tell us what you're shipping. Our AI interviewer asks the questions a reporter would, you answer on camera, and the presenter builds the segment around your own words.", points: ["Presenter-led opening that sets up the launch", "Your answers, cut in beside the presenter", "Product address on screen during the sign-off", "Captions and a ready-to-post social caption"] },
  { key: "funding", label: "Funding round", icon: "◆", title: "Announce the round with context", body: "Investors, customers and hires want the why, not just the number. The written story explains the problem, the product and what the money is for, and flags anything you didn't disclose.", points: ["A full written feature, 700 to 900 words", "\"What the company hasn't said\" kept honest", "Claims you make are checked before publishing", "One video, one story, one post"] },
  { key: "partnership", label: "Partnership", icon: "✚", title: "Two companies, one story", body: "Explain what the partnership means for customers in plain language, with a founder on camera explaining it in their own voice.", points: ["Questions written for your announcement type", "Pick which answers make the cut", "Natural presenter sign-off", "Shareable link for partners"] },
  { key: "hiring", label: "Hiring", icon: "●", title: "Recruit with a story, not a job post", body: "Candidates want to hear from the founder. Turn a hiring push into a short news segment about the mission and the team you're building.", points: ["Founder answers, on camera", "Written story for your careers page", "Social copy for LinkedIn and X", "Ready the same day"] },
  { key: "milestone", label: "Milestone", icon: "★", title: "Make the milestone count", body: "A customer number, a new market, a year in business. Give it the weight of a news segment, with the details that make it credible.", points: ["Detailed story with the numbers you confirm", "Founder interview for the human side", "Thumbnail and captions included", "Your brand colours in the graphics"] },
] as const;

function UseCases() {
  const [tab, setTab] = useState<string>(USE_CASES[0].key);
  const u = USE_CASES.find((x) => x.key === tab)!;
  return (
    <section id="use-cases" className="border-t border-white/10 bg-ink px-4 py-20 md:px-8">
      <div className="mx-auto max-w-6xl">
        <Reveal><div className="text-center">
          <Eyebrow>Built for</Eyebrow>
          <h2 className="mt-3 text-3xl text-white md:text-5xl">Every announcement worth telling.</h2>
          <p className="mt-3 text-white/70">Whatever you're announcing, we handle the newsroom part.</p>
        </div></Reveal>
        <div role="tablist" aria-label="Announcement types" className="mt-10 grid grid-cols-2 border border-white/10 sm:grid-cols-3 md:grid-cols-5">
          {USE_CASES.map((x) => (
            <button key={x.key} role="tab" aria-selected={tab === x.key} onClick={() => setTab(x.key)}
              className={`flex items-center justify-center gap-2 border-white/10 px-3 py-4 text-sm font-bold md:border-r ${tab === x.key ? "border-b-2 !border-b-brand-green bg-white/5 text-brand-green" : "text-white/70 hover:text-white"}`}>
              <span aria-hidden="true">{x.icon}</span>{x.label}
            </button>
          ))}
        </div>
        <div role="tabpanel" className="grid border border-t-0 border-white/10 md:grid-cols-2">
          <div className="p-6 md:p-10">
            <h3 className="text-2xl text-white">{u.title}</h3>
            <p className="mt-3 text-white/70">{u.body}</p>
            <ul className="mt-6 space-y-3">{u.points.map((p) => <li key={p} className="flex gap-3 text-white/90"><span className="text-brand-green" aria-hidden="true">✓</span>{p}</li>)}</ul>
            <div className="mt-8"><Cta to="/signup" primary>Sign up here</Cta></div>
          </div>
          <div className="relative min-h-[26rem] overflow-hidden bg-ink md:min-h-72">
            <img src="/boardroom.jpg" alt="" width={1300} height={867} loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover" style={{ objectPosition: "50% 50%" }} />
            <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-ink/85 via-transparent to-transparent" />
            {/* the plan card sits at the bottom so the Cover Founder sign on the wall stays in view */}
            <div className="relative z-10 flex h-full items-end justify-center p-6">
              <Panel title={`${u.label} · plan`} right={<Live>OK</Live>} className="w-full max-w-sm">
                <ul className="space-y-1.5">
                  {[["Interview questions", "4"], ["Answers featured", "4 of 4"], ["Story length", "~800 words"], ["Formats", "16:9 + captions"]].map(([a, b]) => (
                    <li key={a} className="flex justify-between border-b border-white/5 pb-1"><span>{a}</span><span className="text-brand-green">{b}</span></li>
                  ))}
                </ul>
              </Panel>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function TwoWays() {
  const cards = [
    { photo: "/news-segment.jpg", pos: "50% 38%", title: "The news segment", body: "A broadcast-style video with an AI presenter, your founder's own answers cut in beside them, on-screen graphics in your colours, a natural sign-off and your product's address in the corner.", tags: ["AI PRESENTER", "FOUNDER ANSWERS", "CAPTIONS"] },
    { photo: "/written-story.jpg", pos: "50% 72%", title: "The written story", body: "A detailed feature written from your details and your interview: the news, the problem, how it works, what you said and what's next, plus a social post and hook ready to publish.", tags: ["FEATURE", "SOCIAL POST", "FACT FLAGS"] },
  ];
  return (
    <section id="features" className="border-t border-white/10 bg-ink px-4 py-20 md:px-8">
      <div className="mx-auto max-w-6xl">
        <Reveal className="text-center"><Eyebrow>What you get</Eyebrow><h2 className="mt-3 text-3xl text-white md:text-5xl">Two ways to tell it.</h2><p className="mt-3 text-white/70">One for watching. One for reading. Both from a single interview.</p></Reveal>
        <div className="mt-10 grid border border-white/10 md:grid-cols-2">
          {cards.map((c, i) => (
            <div key={c.title} className={`p-6 md:p-8 ${i === 0 ? "md:border-r md:border-white/10" : ""}`}>
              <div className="cf-grain relative h-56 overflow-hidden rounded-sm">
                {/* a photo for the card: the tags go top-left so they stay clear of the subject */}
                <img src={c.photo} alt="" width={1200} height={675} loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover" style={{ objectPosition: c.pos }} />
                <div className="relative z-10 flex h-full items-start p-4">
                  <div className="flex flex-wrap gap-2">{c.tags.map((t) => <span key={t} className="rounded-sm border border-brand-green bg-ink/80 px-2 py-1 font-mono text-[11px] font-bold text-brand-green">{t}</span>)}</div>
                </div>
              </div>
              <h3 className="mt-6 text-2xl text-white">{c.title}</h3>
              <p className="mt-2 text-white/70">{c.body}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function Banner() {
  const facts: [string, string, string][] = [["~", "5 min", "on-camera AI interview"], ["", "4", "questions, every answer can feature"], ["", "700+", "words in your written story"], ["", "1", "credit wallet for everything"]];
  return (
    <section className="px-4 py-16 md:px-8 md:py-24">
      <div className="mx-auto grid max-w-6xl items-center gap-10 md:grid-cols-[1.05fr_1fr]">
        <div>
          <h2 className="text-3xl leading-tight tracking-tight text-white md:text-5xl">A newsroom for businesses, <span className="cf-mark">without the newsroom.</span></h2>
          <p className="mt-4 max-w-xl text-white/75">You bring the news and twenty minutes. We bring the presenter, the questions, the writer, the edit and the graphics, and label every AI-generated presenter clearly.</p>
          <div className="mt-6 flex flex-wrap gap-3"><Cta to="/signup" primary>Get started</Cta><Cta to="/ai-newsroom">See the newsroom</Cta></div>
          <ul className="mt-10 grid grid-cols-2 gap-3">
            {facts.map(([pre, n, t], i) => (
              <Reveal key={t} as="li" delay={i * 0.08} y={24} className="group rounded-2xl border-[1.5px] border-[#222] bg-[#fff] p-4 transition duration-300 hover:-translate-y-1 hover:bg-[#c0fe73] hover:shadow-[4px_4px_0_#222] md:p-5">
                <p className="text-3xl font-bold tracking-tight text-[#222] md:text-4xl">{pre}<CountUp value={n} /></p>
                <p className="mt-1 text-xs leading-snug text-[#222]/70 md:text-sm">{t}</p>
              </Reveal>
            ))}
          </ul>
        </div>
        <Reveal y={30} delay={0.1}>
          <div className="cf-hero-frame relative">
            <BannerPhoto />
            <span className="absolute left-4 top-4 inline-flex items-center gap-2 rounded-full border-[1.5px] border-[#222] bg-[#c0fe73] px-3 py-1 text-xs font-bold text-[#222]"><span aria-hidden="true" className="h-2 w-2 animate-pulse rounded-full bg-[#222]" />On air</span>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

const HOW_STEPS: { n: string; title: string; text: string; rows: [string, string][] }[] = [
  { n: "01", title: "Your details", text: "Company, founder, website and what you're announcing. Two minutes.", rows: [["Company", "Acme Water"], ["Founder", "Ada Okafor"], ["Website", "acmewater.com"], ["Announcing", "A $12M round to reach 40 cities"]] },
  { n: "02", title: "AI interview", text: "Our interviewer greets you by name and asks four questions out loud. You answer on camera.", rows: [["AI", "Hi Ada! What does Acme Water do?"], ["You", "We bring clean water to growing cities."], ["AI", "Why raise this round now?"], ["You", "Demand doubled in a year."]] },
  { n: "03", title: "Story & pictures", text: "We write the feature and the social post from what you said. You check it and add two or three pictures.", rows: [["Headline", "Acme Water raises $12M for 40 cities"], ["Story", "Written from your own answers"], ["Social post", "Ready to copy and share"], ["Pictures", "Add two or three of your own"]] },
  { n: "04", title: "Your video", text: "The presenter records the opening, the questions and the sign-off; we cut your answers in and render it.", rows: [["Video (16:9)", "Ready"], ["Written story", "Ready"], ["Social post", "Ready"], ["Share link", "Ready"]] },
];
const STEP_MS = 6500;

function HowItWorks() {
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  useEffect(() => {
    if (paused || reduced) return;
    const t = window.setTimeout(() => setActive((x) => (x + 1) % HOW_STEPS.length), STEP_MS);
    return () => window.clearTimeout(t);
  }, [active, paused, reduced]);
  const cur = HOW_STEPS[active];
  return (
    <section id="how" className="px-4 py-16 md:px-8 md:py-24">
      <div className="mx-auto max-w-6xl">
        <Reveal className="mx-auto max-w-2xl text-center"><h2 className="text-3xl tracking-tight text-white md:text-5xl">From details to on-air<br />in four steps.</h2><p className="mt-3 text-white/70">One founder presses go. The platform writes the questions, runs the interview, writes the story, records the presenter and edits the segment.</p></Reveal>
        <div className="mt-12 grid gap-6 md:grid-cols-[1fr_1.1fr]" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
          <ol className="space-y-3">
            {HOW_STEPS.map((st, i) => {
              const on = i === active;
              return (
                <li key={st.n}>
                  <button type="button" aria-pressed={on} onClick={() => setActive(i)} className={`relative block w-full overflow-hidden rounded-2xl border-[1.5px] border-[#222] p-5 text-left transition-colors duration-300 ${on ? "bg-[#c0fe73]" : "bg-[#fff] hover:bg-[#c0fe73]/30"}`}>
                    <span className="flex items-center gap-4">
                      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold transition-colors ${on ? "bg-[#222] text-[#c0fe73]" : "bg-[#c0fe73] text-[#222]"}`}>{st.n}</span>
                      <span className="text-lg font-bold tracking-tight text-[#222]">{st.title}</span>
                    </span>
                    <span className={`grid transition-all duration-300 ${on ? "mt-3 grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}><span className="overflow-hidden text-sm leading-relaxed text-[#222]/80">{st.text}</span></span>
                    {on && !reduced && <span aria-hidden="true" key={`p${active}${paused}`} className="absolute bottom-0 left-0 h-1 bg-[#222]" style={paused ? { width: "100%" } : { animation: `cf-fill ${STEP_MS}ms linear forwards` }} />}
                  </button>
                </li>
              );
            })}
          </ol>
          <div className="keep-dark relative min-h-[22rem] overflow-hidden rounded-3xl border-[1.5px] border-[#222] bg-[#222] p-6 md:p-8" style={{ backgroundImage: "radial-gradient(ellipse 60% 70% at 100% 0%, rgba(192,254,115,0.32), transparent 70%)" }} aria-live="polite">
            <p className="text-sm font-bold text-[#c0fe73]">Step {cur.n} · {cur.title}</p>
            <div key={active} className="mt-5 space-y-3">
              {cur.rows.map(([k, v], i) => (
                <Reveal key={k + i} delay={i * 0.1} y={16}>
                  <div className={`flex items-center justify-between gap-4 rounded-xl border px-4 py-3 text-sm ${active === 1 && k === "You" ? "ml-8 border-[#c0fe73] bg-[#c0fe73] text-[#222]" : "border-white/20 bg-white/5 text-white"}`}>
                    <span className={`font-bold ${active === 1 && k === "You" ? "text-[#222]" : "text-[#c0fe73]"}`}>{k}</span>
                    <span className="text-right">{active === 3 ? <span aria-hidden="true">✓ </span> : null}{v}</span>
                  </div>
                </Reveal>
              ))}
            </div>
            <p className="mt-6 text-xs text-white/60">Tap a step to jump to it.</p>
          </div>
        </div>
      </div>
    </section>
  );
}

const DIST_REGIONS = ["United States", "Canada", "United Kingdom", "Nigeria", "Kenya"];

function Distribution() {
  const [picked, setPicked] = useState<string[]>(["United States"]);
  const toggle = (r: string) => setPicked((x) => (x.includes(r) ? x.filter((y) => y !== r) : [...x, r]));
  return (
    <section id="distribution" data-band="green" className="px-4 py-16 md:px-8 md:py-24">
      <div className="mx-auto grid max-w-6xl items-center gap-10 md:grid-cols-2">
        <Reveal>
          <h2 className="text-3xl tracking-tight text-[#222] md:text-5xl">Take your news across borders.</h2>
          <p className="mt-4 text-[#222]/75">Businesses in one market rarely reach the next. Distribution places your segment and story with audiences in the regions you choose, paid for with the same credits you use to make the video.</p>
          <ul className="mt-6 space-y-3 text-[#222]">
            {["Pick one region or several for each announcement", "Credits per region, shown before you confirm", "Your video and story stay yours to share anywhere"].map((x) => <li key={x} className="flex gap-3"><span aria-hidden="true" className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#222] text-[11px] text-[#c0fe73]">✓</span>{x}</li>)}
          </ul>
          <div className="mt-8 flex flex-wrap gap-3"><Cta to="/press-distribution#choose" primary>Choose your outlets</Cta><Cta to="/press-distribution">See how distribution works</Cta></div>
        </Reveal>
        <Reveal delay={0.1}>
          <div className="rounded-3xl border-[1.5px] border-[#222] bg-[#fff] p-5 md:p-6">
            <p className="text-sm font-bold text-[#222]">Where should your story run? Tap to choose.</p>
            <div className="mt-4 grid grid-cols-2 gap-3">
              {DIST_REGIONS.map((r) => {
                const on = picked.includes(r);
                return (
                  <button key={r} type="button" aria-pressed={on} onClick={() => toggle(r)} className={`flex items-center justify-between gap-2 rounded-2xl border-[1.5px] border-[#222] px-4 py-4 text-left text-base font-bold transition duration-300 hover:-translate-y-0.5 ${on ? "bg-[#222] text-[#c0fe73]" : "bg-[#fff] text-[#222] hover:bg-[#c0fe73]/40"}`}>
                    {r}<span aria-hidden="true" className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs transition ${on ? "bg-[#c0fe73] text-[#222]" : "border border-[#222]/40 text-transparent"}`}>✓</span>
                  </button>
                );
              })}
              <div className="flex items-center rounded-2xl border-[1.5px] border-dashed border-[#222]/50 px-4 py-4 text-base font-bold text-[#222]/60">More countries soon</div>
            </div>
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#c0fe73] px-4 py-3" aria-live="polite">
              <p className="text-sm font-bold text-[#222]">{picked.length === 0 ? "Choose at least one country" : `Your story reaches ${picked.length} ${picked.length === 1 ? "country" : "countries"}`}</p>
              <Link to="/press-distribution#choose" className="text-sm font-bold text-[#222] underline underline-offset-4">See outlets →</Link>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

const FAQ: { group: string; items: [string, string][] }[] = [
  { group: "The product", items: [
    ["What exactly do I get?", "A broadcast-style news video with an AI presenter and your founder's answers cut in, a detailed written story (700 to 900 words), a social post with a hook and hashtags, captions and a thumbnail. All from one short interview."],
    ["Is the presenter a real person?", "No. The presenter is AI-generated and every video says so on screen. The founder's answers are real: your own recording, never rewritten or re-voiced."],
    ["How long does it take?", "About two minutes for your details and five for the interview. The written story is ready within a minute or two; the video usually follows within the hour."],
    ["Can I check everything before it's made?", "Yes. You review the written story and the presenter's words, choose which answers go in, and nothing that costs credits runs until you approve."],
  ] },
  { group: "The interview", items: [
    ["Do I need a studio or equipment?", "No. A laptop or phone with a camera, a quiet room and a decent connection. The interview runs in your browser; nothing to install."],
    ["What will I be asked?", "Four questions written for your announcement: what's new, who it's for, how it works and what comes next. You see them before you start."],
    ["What if I stumble on an answer?", "Record it again. Only the take you keep is used, and you pick which answers appear in the video."],
  ] },
  { group: "Credits & access", items: [
    ["How does pricing work?", "You buy a pack of credits and spend them as you make videos. There's no subscription, and a step that fails is never charged."],
    ["What is distribution?", "Placing your segment and story with audiences in the regions you choose: the United States, Canada, the United Kingdom, Nigeria and Kenya, with more countries being added. You pay per region in credits, and see the cost before you confirm."],
    ["Who can sign up?", "Anyone can. Press “Sign up here”, enter your business name and email, and confirm the 6-digit code we email you. Invitations from our team still work too."],
    ["Who owns the video?", "You do. Download it, post it anywhere, or share a private link."],
  ] },
];

function Faq() {
  const [open, setOpen] = useState<string>(FAQ[0].items[0][0]);
  return (
    <section id="faq" className="px-4 py-16 md:px-8 md:py-24">
      <div className="mx-auto grid max-w-6xl gap-10 md:grid-cols-[1fr_2fr]">
        <div className="md:sticky md:top-28 md:self-start">
          <h2 className="text-3xl tracking-tight text-white md:text-5xl">Questions, answered.</h2>
          <p className="mt-3 max-w-xs text-white/70">Everything businesses ask before their first segment. Something else on your mind?</p>
          <a href="mailto:coverfounder@gmail.com" className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-full border-[1.5px] border-[#222] bg-[#c0fe73] px-5 text-sm font-bold text-[#222] transition hover:-translate-y-0.5">Ask us directly <span aria-hidden="true">→</span></a>
        </div>
        <div className="space-y-8">
          {FAQ.map((g) => (
            <div key={g.group}>
              <p className="mb-3 text-sm font-bold text-white/60">{g.group}</p>
              <div className="space-y-3">
                {g.items.map(([q, a]) => {
                  const isOpen = open === q;
                  const id = `faq-${q.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}`;
                  return (
                    <div key={q} className={`rounded-2xl border-[1.5px] border-[#222] px-5 transition-colors duration-300 ${isOpen ? "bg-[#c0fe73]" : "bg-[#fff] hover:bg-[#c0fe73]/25"}`}>
                      <h3 className="m-0">
                        <button type="button" aria-expanded={isOpen} aria-controls={id} onClick={() => setOpen(isOpen ? "" : q)}
                          className="flex w-full items-center justify-between gap-4 py-4 text-left font-sans text-base font-bold text-[#222] md:text-lg">
                          {q}
                          <span aria-hidden="true" className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#222] text-lg leading-none text-[#c0fe73] transition-transform duration-300 ${isOpen ? "rotate-45" : ""}`}>+</span>
                        </button>
                      </h3>
                      <div id={id} hidden={!isOpen} className="pb-5 pr-10 text-sm leading-relaxed text-[#222]/80 md:text-base">{a}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

// Cover Founder's own pages. They open in a new tab, so the visitor keeps their place on the site.
export const SOCIAL_LINKS: { name: string; href: string; icon: ReactNode }[] = [
  { name: "Instagram", href: "https://www.instagram.com/coverfounder", icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="h-5 w-5"><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.5" cy="6.5" r="0.9" fill="currentColor" stroke="none" /></svg> },
  { name: "X", href: "https://x.com/Coverfounder", icon: <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="h-5 w-5"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" /></svg> },
  { name: "LinkedIn", href: "https://www.linkedin.com/company/cover-founder/", icon: <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="h-5 w-5"><path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 01-2.063-2.065 2.064 2.064 0 112.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" /></svg> },
];

export function Footer() {
  const cols: { title: string; links: [string, string][] }[] = [
    { title: "Product", links: [["Featured Stories", "/latest-stories"], ["News", "/cf-news"], ["AI Newsroom", "/ai-newsroom"], ["Press Distribution", "/press-distribution"], ["Case studies", "/case-studies"], ["Blog", "/blog"], ["How it works", "/#how"], ["FAQ", "/#faq"]] },
    { title: "Members", links: [["Sign in", "/login"], ["Reset password", "/forgot"], ["Sign up", "/signup"], ["Contact support", "/contact"]] },
    { title: "Trust", links: [["Terms of Use", "/terms"], ["Privacy Policy", "/privacy"], ["AI disclosure", "/#faq"], ["Your data", "/account"], ["Security", "/security"]] },
  ];
  const link = (label: string, href: string) => <SiteLink to={href} className="inline-flex min-h-11 items-center text-white/80 transition hover:translate-x-1 hover:text-[#c0fe73] md:min-h-0">{label}</SiteLink>;
  return (
    <footer className="keep-dark relative overflow-hidden rounded-t-[2rem] bg-[#222] px-4 pt-14 text-white md:rounded-t-[3rem] md:px-8" style={{ backgroundImage: "radial-gradient(ellipse 50% 60% at 100% 0%, rgba(192,254,115,0.22), transparent 70%)" }}>
      <div className="mx-auto max-w-6xl">
        <div className="grid gap-10 border-b border-white/15 pb-12 md:grid-cols-[1fr_1fr] md:items-center">
          <div>
            <h2 className="text-3xl leading-tight tracking-tight text-white md:text-4xl">Your announcement, <span className="text-[#c0fe73]">told like news.</span></h2>
            <p className="mt-3 max-w-md text-white/75">News from the AI newsroom, founder stories and tips for getting your announcement noticed.</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <SiteLink to="/signup" className="inline-flex min-h-12 items-center gap-2 rounded-full border-2 border-[#c0fe73] bg-[#c0fe73] px-6 text-sm font-bold text-[#222] transition hover:-translate-y-0.5 hover:shadow-[0_0_0_4px_rgba(192,254,115,0.3)]">Get started <span aria-hidden="true">→</span></SiteLink>
              <SiteLink to="/contact" className="inline-flex min-h-12 items-center rounded-full border-2 border-white/70 px-6 text-sm font-bold text-white transition hover:bg-white hover:text-[#222]">Contact us</SiteLink>
            </div>
          </div>
          <div className="rounded-3xl border border-white/20 bg-white/5 p-5 md:p-6"><NewsletterForm className="relative" /></div>
        </div>

        <div className="grid grid-cols-2 gap-10 py-12 md:grid-cols-[1.3fr_1fr_1fr_1fr]">
          <div className="col-span-2 md:col-span-1">
            <Logo className="cf-logo-tile h-auto w-[110px]" />
            <p className="mt-5 max-w-xs text-sm leading-relaxed text-white/75">The AI newsroom for businesses. Your announcement, told like news, in your own words.</p>
            <ul aria-label="Follow Cover Founder" className="mt-6 flex gap-3">
              {SOCIAL_LINKS.map((l) => (
                <li key={l.name}>
                  <a href={l.href} target="_blank" rel="noopener noreferrer" aria-label={`Cover Founder on ${l.name} (opens in a new tab)`} title={l.name} className="flex h-11 w-11 items-center justify-center rounded-full border border-white/30 text-white/85 transition hover:-translate-y-0.5 hover:border-[#c0fe73] hover:bg-[#c0fe73] hover:text-[#222] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c0fe73]">{l.icon}</a>
                </li>
              ))}
            </ul>
          </div>
          {cols.map((c) => (
            <nav key={c.title} aria-label={c.title} className={c.title === "Product" ? "col-span-2 md:col-span-1" : ""}>
              <p className="text-sm font-bold text-[#c0fe73]">{c.title}</p>
              <ul className={`mt-4 text-sm ${c.title === "Product" ? "grid grid-cols-2 gap-x-6 md:block md:space-y-2.5" : "space-y-2.5"}`}>{c.links.map(([l, h]) => <li key={l}>{link(l, h)}</li>)}</ul>
            </nav>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/15 py-6 text-xs text-white/65">
          <p className="font-bold">© {new Date().getFullYear()} Cover Founder. All rights reserved.</p>
          <p className="flex flex-wrap gap-x-5">{link("Terms of Use", "/terms")}{link("Privacy Policy", "/privacy")}{trackingConfigured && <button type="button" onClick={openCookieSettings} className="inline-flex min-h-11 items-center text-white/80 transition hover:text-[#c0fe73] md:min-h-0">Cookie settings</button>}</p>
        </div>
      </div>
      <p aria-hidden="true" className="pointer-events-none select-none whitespace-nowrap bg-gradient-to-b from-white/30 to-transparent bg-clip-text text-center font-mono text-[11vw] font-bold leading-[0.85] text-transparent md:text-[9.5rem]">COVER FOUNDER</p>
    </footer>
  );
}

// The home page's at-a-glance numbers. The video count is live. Hidden for now (4 Nov 2026): switch SHOW_HOME_STATS on once the numbers are impressive.
const SHOW_HOME_STATS = false;
export const CHANNELS = ["YouTube", "LinkedIn", "X", "Instagram", "TikTok", "Facebook"];
export const CONTINENTS = ["North America", "Africa", "Europe"];
export const GEOGRAPHY: [string, string[]][] = [["United States", []], ["Canada", []], ["United Kingdom", []], ["Nigeria", []], ["Kenya", []]];
export function StatsStrip() {
  const stats = useQuery({ queryKey: ["public-stats"], queryFn: () => unwrap(api.GET("/v1/public/stats")), retry: false, staleTime: 300000 });
  const d = stats.data as { videos?: number } | undefined;
  const n = (v?: number) => (v == null ? "…" : v >= 1000 ? `${(v / 1000).toFixed(v >= 10000 ? 0 : 1)}K` : String(v));
  const tiles: [string, string, string][] = [
    [n(d?.videos), "Videos created", "Finished news segments"],
    [String(CONTINENTS.length), "Continents coverage", CONTINENTS.join(" · ")],
    ["2,500+", "Media platforms", "Distribution coverage"],
  ];
  return (
    <section aria-label="Cover Founder in numbers" className="bg-ink px-4 py-12 md:px-8">
      <div className="mx-auto max-w-6xl">
        <div className="grid grid-cols-1 border border-white/10 md:grid-cols-3">
          {tiles.map(([v, label, sub], i) => (
            <Reveal key={label} delay={i * 0.1} className={`cf-lift p-6 ${i < tiles.length - 1 ? "border-b border-white/10 md:border-b-0 md:border-r" : ""}`}>
              <p className="font-mono text-4xl font-bold text-white md:text-5xl"><CountUp value={v} /></p>
              <p className="mt-2 font-mono text-xs font-bold uppercase tracking-wider text-brand-green">{label}</p>
              <p className="mt-1 text-xs text-white/60">{sub}</p>
            </Reveal>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2 border border-t-0 border-white/10 p-4">
          <span className="mr-2 font-mono text-xs font-bold uppercase tracking-wider text-brand-peach">Geography</span>
          {GEOGRAPHY.map(([region, parts]) => (
            <span key={region} className="rounded-sm border border-white/20 bg-white/5 px-3 py-1 text-sm text-white">{region}{parts.length ? <span className="text-white/60"> · {parts.join(", ")}</span> : null}</span>
          ))}
        </div>
      </div>
    </section>
  );
}

// How many stories each home-page row shows. Everything else is one click away, under "See more".
const HOME_ROW_STORIES = 8;

// A row of the newest published stories between the numbers and "Every announcement worth telling".
function LatestStoriesRow() {
  const q = useStories(HOME_ROW_STORIES);
  const cards = q.data ?? [];
  return (
    <section className="border-b border-white/10 bg-ink px-4 py-12 md:px-8">
      <div className="mx-auto max-w-6xl">
        <div className="mb-5 flex items-end justify-between gap-4">
          <div><Eyebrow>CF Featured Stories</Eyebrow><h2 className="mt-2 text-2xl text-white md:text-3xl">Business Interviews</h2></div>
          <Link to="/latest-stories" className="whitespace-nowrap text-sm font-bold text-brand-green hover:underline">See all stories →</Link>
        </div>
        {cards.length ? (
          <>
            <ScrollRow grid label="Latest stories" count={cards.length}>{cards.map((c) => <StoryTile grid key={c.slug} card={c} />)}</ScrollRow>
            <div className="mt-6 flex justify-center"><Cta to="/latest-stories">See more stories</Cta></div>
          </>
        ) : (
          <div className="border border-white/15 p-8 text-center">
            <p className="text-lg font-bold text-white">Be the first story on Cover Founder.</p>
            <p className="mt-1 text-sm text-white/70">Every finished video is published here with its press release.</p>
            <div className="mt-4 flex justify-center"><Cta to="/signup" primary>Sign up here</Cta></div>
          </div>
        )}
      </div>
    </section>
  );
}

function CFNewsRow() {
  const q = useQuery({ queryKey: ["cf-news"], queryFn: () => unwrap(api.GET("/v1/public/cf-news")), staleTime: 60_000 });
  const cards = (q.data ?? []).slice(0, HOME_ROW_STORIES);
  return <section className="border-b border-white/10 bg-ink px-4 py-10 md:px-8"><div className="mx-auto max-w-6xl"><div className="mb-5 flex items-end justify-between gap-4"><div><Eyebrow>CF News</Eyebrow><h2 className="mt-2 text-2xl text-white md:text-3xl">Top stories</h2></div><Link to="/cf-news" className="whitespace-nowrap text-sm font-bold text-brand-green hover:underline">See CF News →</Link></div>{cards.length ? <><ScrollRow grid label="CF News" count={cards.length}>{cards.map(c => <StoryTile grid key={c.slug} card={c} />)}</ScrollRow><div className="mt-6 flex justify-center"><Cta to="/cf-news">See more CF News</Cta></div></> : <p className="text-sm text-white/60">CF News will appear here as stories are published.</p>}</div></section>;
}

export function SiteShell({ children }: { children: ReactNode }) {
  const location = useLocation();
  const light = location.pathname === "/" || location.pathname.startsWith("/blog") || location.pathname === "/press-distribution" || location.pathname.startsWith("/latest-stories") || location.pathname === "/cf-news" || location.pathname === "/ai-newsroom"; // the white and green pages
  return <div className={`min-h-screen bg-ink text-white ${light ? "theme-wg" : ""}`}><ScrollBar /><PublicNavigation /><PageFade id={location.pathname}>{!light && <div className="px-4 pt-4 md:px-8"><BackButton fallback={location.pathname.startsWith("/latest-stories/") ? "/latest-stories" : "/"} /></div>}{children}</PageFade><Footer /></div>;
}

function Outlets() {
  return (
    <section aria-labelledby="home-outlets-h" className="border-t border-white/15 px-4 py-16 md:px-8">
      <Reveal>
        <div className="mx-auto max-w-6xl text-center">
          <Eyebrow>Distribution channels</Eyebrow>
          <h2 id="home-outlets-h" className="mt-3 text-3xl text-white md:text-5xl">Outlets your story can reach.</h2>
        </div>
        <div className="cf-marquee-wrap mt-10 space-y-4 motion-reduce:mx-auto motion-reduce:max-w-6xl motion-reduce:space-y-0"><OutletLogoStrip /></div>
      </Reveal>
    </section>
  );
}

const PAIN_POINTS: { label: string; tilt: number; icon: ReactNode }[] = [
  { label: "Writing the press release", tilt: -7, icon: <path d="M5 4h10l4 4v12H5zM8 12h8M8 16h6" /> },
  { label: "No video of the founder", tilt: 5, icon: <path d="M3 7h12v10H3zM15 11l6-3v8l-6-3" /> },
  { label: "Finding the right journalists", tilt: -4, icon: <path d="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l5 5" /> },
  { label: "Agency retainers", tilt: 8, icon: <path d="M12 3v18M16 7H10a3 3 0 0 0 0 6h4a3 3 0 0 1 0 6H7" /> },
  { label: "Cold pitches, no reply", tilt: -6, icon: <path d="M3 6h18v12H3zM3 7l9 7 9-7" /> },
  { label: "Weeks of waiting", tilt: 4, icon: <path d="M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8v4l3 2" /> },
  { label: "Unknown outlets", tilt: -9, icon: <path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18" /> },
  { label: "Launch day, no coverage", tilt: 6, icon: <path d="M4 20l5-5M14 4c4 0 6 2 6 6l-7 7-6-6zM15 9h.01" /> },
];

function Problem() {
  return (
    <section id="problem" className="border-t border-white/15 px-4 py-20 md:px-8" aria-labelledby="problem-title">
      <div className="mx-auto max-w-5xl text-center">
        <Reveal><h2 id="problem-title" className="text-4xl leading-[1.05] tracking-tight text-white md:text-7xl">
          Businesses spend too long chasing coverage
        </h2></Reveal>
        <Reveal><p className="mx-auto mt-6 max-w-xl text-sm text-white/80 md:text-base">Big news deserves to be seen. But getting it in front of the press means a release, a video, a media list and a lot of waiting, so most announcements go out quietly or not at all.</p></Reveal>
        <div className="mt-12 md:mt-16"><PillPile pills={PAIN_POINTS} /></div>
        <Reveal><p className="mx-auto mt-14 max-w-xl text-lg font-semibold text-white md:text-xl">Cover Founder does all of it in one 10 minute interview.</p></Reveal>
      </div>
    </section>
  );
}

export function Landing() {
  const signedIn = Boolean(getToken());
  useEffect(() => { // arriving from another page at /#how or /#faq: the page loads after the browser looked for the section
    const id = window.location.hash.slice(1);
    if (id) window.setTimeout(() => document.getElementById(id)?.scrollIntoView(), 50);
  }, []);
  const ticker = "FEATURED: Your launch, told like news  •  AI interview in your browser  •  Press release and social post included  •  Credits, no subscription  •  ";
  return (
    <SiteShell><MotionRoot>
      <main>
        <section className="relative overflow-hidden px-4 pb-16 pt-16 md:px-8 md:pt-24">
          <div className="relative z-10 mx-auto max-w-4xl text-center">
            <Rise order={0}><p className="inline-block rounded-sm border border-white/20 bg-ink/70 px-3 py-1 font-mono text-xs font-bold uppercase tracking-widest text-white"><span className="cf-live-dot text-brand-green" aria-hidden="true">● </span>AI newsroom for businesses</p></Rise>
            <Rise order={1}><h1 className="mt-6 text-4xl leading-tight text-white md:text-6xl">AI newsroom for businesses.<br /><span className="cf-mark">Press Creation &amp; Distribution</span></h1></Rise>
            <Rise order={2}><p className="mx-auto mt-5 max-w-2xl text-lg text-white/85">In 10 minutes, we interview you on video, produce your news coverage, write your press release, and give you access to 2,500+ media channels for distribution, all in one place.</p></Rise>
            <Rise order={3}><div className="mt-8 flex flex-wrap justify-center gap-3">
              {signedIn ? <Cta to="/ai-newsroom/new" primary>Make a video</Cta> : <Cta to="/signup" primary>Sign up here</Cta>}
              <Cta to="/press-distribution">Get media attention</Cta>
            </div></Rise>
          </div>
          <Rise order={4}><div className="cf-hero-frame relative z-10 mx-auto mt-12 max-w-5xl"><img src="/hero-studio.jpg" alt="The Cover Founder news studio set" width={1920} height={1071} fetchPriority="high" decoding="async" className="aspect-[16/8] w-full object-cover" style={{ objectPosition: "57% 46%" }} /></div></Rise>
        </section>
        <Outlets />
        <Problem />
        <HowDistributionWorks cta={<Cta to="/press-distribution" primary>See how distribution works</Cta>} />
        <FeaturedOutlets />
        <RegionalPackages />
        <div className="overflow-hidden border-y border-brand-green/40 bg-ink py-3" aria-hidden="true">
          <div className="cf-ticker flex w-max whitespace-nowrap font-mono text-sm text-white/80"><span>{ticker.repeat(4)}</span><span>{ticker.repeat(4)}</span></div>
        </div>
        <Reveal y={40}><LatestStoriesRow /></Reveal>
        <Reveal y={40}><CFNewsRow /></Reveal>
        {SHOW_HOME_STATS && <StatsStrip />}
        <Reveal y={40}><UseCases /></Reveal>
        <Reveal y={40}><TwoWays /></Reveal>
        <Reveal y={40}><Banner /></Reveal>
        <Reveal y={40}><HowItWorks /></Reveal>
        <Reveal y={40}><Distribution /></Reveal>
        <Testimonials />
        <Reveal y={40}><Faq /></Reveal>
        <section className="px-4 py-16 md:px-8 md:py-20" aria-labelledby="final-cta-h">
          <Reveal y={30}>
            <div className="keep-dark mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-8 overflow-hidden rounded-3xl border-[1.5px] border-[#222] bg-[#222] px-7 py-9 md:px-12 md:py-12" style={{ backgroundImage: "radial-gradient(ellipse 45% 130% at 88% 50%, rgba(192,254,115,0.42), transparent 70%)" }}>
              <div className="max-w-xl">
                <h2 id="final-cta-h" className="text-3xl tracking-tight text-white md:text-4xl">Ready to go on air?</h2>
                <p className="mt-3 text-sm leading-relaxed text-white/85 md:text-base">Tell us about your next announcement. We'll send you an invitation and your first credits. Creating an account is free.</p>
              </div>
              <div className="flex flex-wrap gap-3">
                <Link to={signedIn ? "/ai-newsroom/new" : "/signup"} className="inline-flex min-h-12 items-center gap-2 rounded-full border-2 border-[#c0fe73] bg-[#c0fe73] px-6 text-sm font-bold text-[#222] transition hover:-translate-y-0.5 hover:shadow-[0_0_0_4px_rgba(192,254,115,0.3)]">{signedIn ? "Make a video" : "Get started"} <span aria-hidden="true">→</span></Link>
                <a href="#how-distribution" className="inline-flex min-h-12 items-center rounded-full border-2 border-white/80 px-6 text-sm font-bold text-white transition hover:bg-white hover:text-[#222]">How it works</a>
              </div>
            </div>
          </Reveal>
        </section>
      </main>
    </MotionRoot></SiteShell>
  );
}
