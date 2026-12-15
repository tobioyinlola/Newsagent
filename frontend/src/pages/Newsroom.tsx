import { useState } from "react";
import { Link } from "react-router-dom";
import { CFSymbol, Logo } from "../components/Logo";
import { Reveal } from "../components/Motion";
import { getToken } from "../lib/auth";
import { Cta, SiteShell } from "./Landing";

// Dedicated page for the AI Newsroom: the team, what comes out, how a segment is made.

// A still of the on-air look: logo top-left, a name box over the headline bar, the ticker underneath.
function BroadcastMock() {
  return (
    <div className="keep-dark relative mx-auto aspect-video w-full max-w-4xl overflow-hidden rounded-3xl border-[1.5px] border-[#222] bg-navy shadow-[8px_8px_0_#222]">
      <svg viewBox="0 0 1600 900" className="absolute inset-0 h-full w-full" aria-hidden="true">
        <rect width="1600" height="900" fill="#14223f" />
        {[0, 1, 2, 3, 4, 5].map((i) => <rect key={i} x={i * 280 - 40} y="0" width="160" height="900" fill="#1b2e55" opacity={0.6} />)}
        <rect x="0" y="80" width="1600" height="40" fill="#2453b8" opacity="0.5" />
        <circle cx="800" cy="360" r="130" fill="#d9b49a" />
        <path d="M560 900 Q800 470 1040 900 Z" fill="#191A30" />
        <path d="M770 520 L800 900 L830 520 Z" fill="#7a1f2b" />
      </svg>
      <div className="absolute left-[2.5%] top-[4%] rounded-sm bg-navy p-1 text-[#c0fe73]"><Logo className="h-auto w-[min(9vw,84px)]" /></div>
      <div className="absolute inset-x-[3%] bottom-[11%]">
        <div className="mb-2 flex justify-end">
          <div className="border-[3px] border-[#c0fe73] bg-white px-3 py-1.5 text-ink">
            <p className="text-[min(2.6vw,20px)] font-extrabold leading-tight">Marcus</p>
            <p className="flex items-center gap-1.5 text-[min(1.5vw,12px)] font-bold uppercase"><span className="inline-block h-2 w-2 border border-ink bg-[#c0fe73]" />Presenter, Cover Founder News</p>
          </div>
        </div>
        <div className="flex border-b-4 border-[#c0fe73]">
          <div className="flex items-center gap-1.5 bg-navy px-2 text-[#c0fe73]"><CFSymbol className="h-[min(3vw,22px)] w-auto" /><span className="text-[min(1.8vw,14px)] font-extrabold">NEWS</span></div>
          <p className="flex-1 truncate bg-white px-3 py-1.5 text-[min(2.6vw,22px)] font-extrabold uppercase text-ink">Acme Farms raises $5M to bring farmers online</p>
        </div>
      </div>
      <div className="absolute inset-x-0 bottom-0 h-[8%] overflow-hidden border-t-2 border-[#c0fe73] bg-ink">
        <p className="cf-ticker w-max whitespace-nowrap px-3 pt-[0.6%] text-[min(2vw,16px)] text-white">FEATURED: Acme Farms raises $5M  •  TECH: today's technology headlines keep scrolling  •  FEATURED: Acme Farms raises $5M  •  TECH: today's technology headlines keep scrolling  •</p>
      </div>
    </div>
  );
}

const TEAM: [string, string, string][] = [
  ["AI interviewer", "Greets you by name and asks four sharp questions out loud, on camera, in about five minutes.", "INTERVIEW"],
  ["AI writer", "Turns your details and your own words into a 700–900 word feature, a social post and a headline for every answer.", "STORY"],
  ["AI presenter", "A news-desk presenter opens the segment, asks your questions and signs off. Three presenters today, more coming.", "PRESENTER"],
  ["AI editor", "Cuts your answers in full-screen, adds your name box and headline bars, captions, the ticker and your product's address.", "EDIT"],
];

const TEAM_SAMPLE: { label: string; lines: string[] }[] = [
  { label: "Sample questions", lines: ["Hi Ada, what does Acme Water do?", "Why raise this round now?", "What will the money change for your customers?", "Where do you go from here?"] },
  { label: "Sample headline and post", lines: ["Acme Water raises $12M to reach 40 cities", "A 700–900 word feature from your own answers", "A social post with a hook and hashtags"] },
  { label: "Sample opening", lines: ["Good evening. Tonight, a founder bringing clean water to fast-growing cities.", "Ada, let's start with the basics."] },
  { label: "What gets added", lines: ["Your answers cut in full screen", "Name box and headline bars", "Captions and the news ticker", "Your product's address on sign-off"] },
];

const FEATURES: [string, string][] = [
  ["Broadcast graphics", "Channel logo, name boxes and headline bars in the style of a business news channel."],
  ["You, full screen", "Your answers play full frame with a headline drawn from what you said."],
  ["Live tech ticker", "Your news scrolls along the bottom, followed by today's technology headlines."],
  ["Your product's address", "Shown in the corner while the presenter signs off, so viewers can find you."],
  ["Written story included", "A detailed feature, a social post and hashtags, ready to publish."],
  ["Checked before it's made", "Claims are flagged for you to confirm; nothing that costs credits runs until you approve."],
];

export function Newsroom() {
  const signedIn = Boolean(getToken());
  const [role, setRole] = useState(0);
  return (
    <SiteShell>
      <main>
        <section className="relative overflow-hidden px-4 pb-16 pt-14 md:px-8 md:pt-20">
          <div className="relative z-10 mx-auto grid max-w-6xl items-center gap-10 md:grid-cols-[1.05fr_1fr]">
            <div>
              <h1 className="text-4xl leading-tight text-white md:text-6xl">A full newsroom team. <span className="cf-mark">On call for your business.</span></h1>
              <p className="mt-5 max-w-xl text-lg text-white/85">Interviewer, writer, presenter and editor, working together to turn your announcement into a news segment and a written feature.</p>
              <div className="mt-8 flex flex-wrap gap-3">
                {signedIn ? <Cta to="/ai-newsroom/new" primary>Make a video</Cta> : <Cta to="/signup" primary>Sign up here</Cta>}
                <Cta href="#how">How a segment is made</Cta>
              </div>
            </div>
            <div className="cf-hero-frame"><img src="/newsroom-hero.webp" alt="" aria-hidden="true" width={1800} height={874} fetchPriority="high" decoding="async" className="aspect-[4/3] w-full object-cover object-[62%_center] md:aspect-[5/4]" /></div>
          </div>
          <Reveal y={40} className="relative z-10 mt-14"><BroadcastMock /></Reveal>
        </section>

        <section className="px-4 py-16 md:px-8 md:py-24">
          <div className="mx-auto max-w-6xl">
            <Reveal y={30} className="mx-auto max-w-2xl text-center">
              <h2 className="text-3xl tracking-tight text-white md:text-5xl">Four roles. One afternoon.</h2>
              <p className="mt-3 text-sm text-white/65 md:text-base">Tap a role to see what it does for your segment.</p>
            </Reveal>
            <div className="mt-10 grid gap-4 lg:grid-cols-[1.3fr_1fr]">
              <ul className="grid gap-4 sm:grid-cols-2">
                {TEAM.map(([r, text, tag], i) => {
                  const on = i === role;
                  return (
                    <Reveal key={r} as="li" delay={i * 0.08} y={30}>
                      <button type="button" aria-pressed={on} onClick={() => setRole(i)} onMouseEnter={() => setRole(i)} className={`h-full w-full rounded-2xl border-[1.5px] border-[#222] p-6 text-left transition duration-300 hover:-translate-y-1 ${on ? "bg-[#c0fe73] shadow-[5px_5px_0_#222]" : "bg-[#fff]"}`}>
                        <span className={`flex h-9 w-9 items-center justify-center rounded-full text-xs font-bold transition-colors ${on ? "bg-[#222] text-[#c0fe73]" : "bg-[#c0fe73] text-[#222]"}`}>0{i + 1}</span>
                        <span className="mt-5 block text-xl font-bold tracking-tight text-[#222]">{r}</span>
                        <span className="mt-1 block text-[11px] font-bold tracking-widest text-[#222]/55">{tag}</span>
                        <span className="mt-3 block text-sm leading-relaxed text-[#222]/75">{text}</span>
                      </button>
                    </Reveal>
                  );
                })}
              </ul>
              <div className="keep-dark overflow-hidden rounded-3xl border-[1.5px] border-[#222] bg-[#222] p-6 md:p-8" style={{ backgroundImage: "radial-gradient(ellipse 70% 60% at 100% 0%, rgba(192,254,115,0.32), transparent 70%)" }} aria-live="polite">
                <p className="text-sm font-bold text-[#c0fe73]">{TEAM[role][0]} · {TEAM_SAMPLE[role].label}</p>
                <div key={role} className="mt-5 space-y-3">
                  {TEAM_SAMPLE[role].lines.map((l, i) => (
                    <Reveal key={l} delay={i * 0.1} y={14}><p className="rounded-xl border border-white/20 bg-white/5 px-4 py-3 text-sm text-white">{l}</p></Reveal>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="how" className="px-4 pb-16 md:px-8 md:pb-24">
          <div className="mx-auto grid max-w-6xl items-center gap-10 md:grid-cols-2">
            <div>
              <h2 className="text-3xl tracking-tight text-white md:text-5xl">From details to on-air.</h2>
              <ol className="mt-8 space-y-3">
                {[["Details", "Your company, website, founder and what you're announcing."], ["AI interview", "Four questions on camera, re-record any answer."], ["Your story", "Review the feature and the presenter's words. Go back and change answers any time before you approve."], ["Your video", "Presenter clips, your answers, graphics and captions, rendered in one go."], ["Ready", "Download, share a link, post the social copy."]].map(([t, d], i) => (
                  <Reveal key={t} as="li" delay={i * 0.08} y={24} className="group flex gap-4 rounded-2xl border-[1.5px] border-[#222] bg-[#fff] p-4 transition duration-300 hover:translate-x-1 hover:bg-[#c0fe73]">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#222] text-sm font-bold text-[#c0fe73]">{i + 1}</span>
                    <div><p className="font-bold text-[#222]">{t}</p><p className="text-sm text-[#222]/75">{d}</p></div>
                  </Reveal>
                ))}
              </ol>
            </div>
            <div className="cf-hero-frame"><img src="/newsroom-how.webp" alt="" aria-hidden="true" width={2000} height={1116} loading="lazy" decoding="async" className="w-full" /></div>
          </div>
        </section>

        <section className="px-4 pb-16 md:px-8 md:pb-24">
          <div className="mx-auto max-w-6xl">
            <Reveal y={30} className="mx-auto max-w-2xl text-center"><h2 className="text-3xl tracking-tight text-white md:text-5xl">Made to look like the news.</h2></Reveal>
            <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map(([t, d], i) => (
                <Reveal key={t} as="li" delay={i * 0.07} y={30} className="group rounded-2xl border-[1.5px] border-[#222] bg-[#fff] p-6 transition duration-300 hover:-translate-y-1 hover:bg-[#c0fe73] hover:shadow-[5px_5px_0_#222]">
                  <span aria-hidden="true" className="flex h-9 w-9 items-center justify-center rounded-full bg-[#c0fe73] text-sm font-bold text-[#222] transition group-hover:bg-[#222] group-hover:text-[#c0fe73]">{String(i + 1).padStart(2, "0")}</span>
                  <h3 className="mt-5 text-xl tracking-tight text-[#222]">{t}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#222]/70">{d}</p>
                </Reveal>
              ))}
            </ul>
          </div>
        </section>

        <section className="px-4 pb-16 md:px-8 md:pb-24">
          <Reveal y={30}>
            <div className="keep-dark mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-8 overflow-hidden rounded-3xl border-[1.5px] border-[#222] bg-[#222] px-7 py-10 md:px-12 md:py-14" style={{ backgroundImage: "radial-gradient(ellipse 45% 130% at 88% 50%, rgba(192,254,115,0.42), transparent 70%)" }}>
              <div className="max-w-xl">
                <h2 className="text-3xl tracking-tight text-white md:text-4xl">Put your newsroom to work.</h2>
                <p className="mt-3 text-sm leading-relaxed text-white/85 md:text-base">Then take the story further with distribution.</p>
              </div>
              <div className="flex flex-wrap gap-3">
                <Link to={signedIn ? "/ai-newsroom/new" : "/signup"} className="inline-flex min-h-12 items-center gap-2 rounded-full border-2 border-[#c0fe73] bg-[#c0fe73] px-6 text-sm font-bold text-[#222] transition hover:-translate-y-0.5 hover:shadow-[0_0_0_4px_rgba(192,254,115,0.3)]">{signedIn ? "Make a video" : "Sign up here"} <span aria-hidden="true">→</span></Link>
                <Link to="/press-distribution" className="inline-flex min-h-12 items-center rounded-full border-2 border-white/80 px-6 text-sm font-bold text-white transition hover:bg-white hover:text-[#222]">See distribution</Link>
              </div>
            </div>
          </Reveal>
        </section>
      </main>
    </SiteShell>
  );
}
