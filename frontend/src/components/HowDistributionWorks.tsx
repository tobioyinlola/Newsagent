import { LazyMotion, domAnimation, m, useInView, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { CFSymbol } from "./Logo";

const EASE = [0.22, 1, 0.36, 1] as const;
const REGIONS = ["United States", "United Kingdom", "Canada", "Nigeria", "Kenya", "More countries"];
const STEPS = [
  "Record a 10 minute interview",
  "We make your video and press release",
  "Pick the regions and outlets",
  "We distribute it. You track pickup",
];
const SENT = [
  { region: "United States", outlets: 6 },
  { region: "United Kingdom", outlets: 4 },
  { region: "Nigeria", outlets: 4 },
];
const TOTAL = SENT.reduce((n, s) => n + s.outlets, 0);

/** Ticks 0..max while the section is on screen, then holds a beat and starts again. Reduced motion shows the finished state. */
function useLoop(active: boolean, max: number, ms: number) {
  const reduce = useReducedMotion();
  const [tick, setTick] = useState(reduce ? max : 0);
  useEffect(() => {
    if (!active || reduce) return;
    const id = window.setInterval(() => setTick((t) => (t >= max + 1 ? 0 : t + 1)), ms);
    return () => window.clearInterval(id);
  }, [active, reduce, max, ms]);
  return reduce ? max : tick;
}

function Card({ children, className, delay, from }: { children: ReactNode; className: string; delay: number; from: number }) {
  return (
    <m.div className={className} initial={{ opacity: 0, y: from, rotate: from > 0 ? 2 : -2 }} whileInView={{ opacity: 1, y: 0, rotate: 0 }}
      viewport={{ once: true, margin: "0px 0px -10% 0px" }} transition={{ duration: 0.8, delay, ease: EASE }}>{children}</m.div>
  );
}

/**
 * "How it works", told through distribution: where the news goes, the four steps, and a live feed of it being sent.
 * Three cards in a staircase; the steps highlight one by one and the feed fills in on a loop.
 */
export function HowDistributionWorks({ cta }: { cta: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { margin: "0px 0px -15% 0px" });
  const step = useLoop(inView, STEPS.length - 1, 2000);
  const feed = useLoop(inView, SENT.length, 1700);
  const shown = Math.min(feed, SENT.length);
  const reached = SENT.slice(0, shown).reduce((n, s) => n + s.outlets, 0);

  return (
    <LazyMotion features={domAnimation}>
      <section id="how-distribution" className="border-t border-white/15 px-4 py-20 md:px-8" aria-labelledby="how-distribution-title">
        <div className="mx-auto max-w-6xl">
          <div className="grid gap-6 md:grid-cols-[1fr_1.4fr] md:items-end">
            <div>
              <p className="font-mono text-xs font-bold uppercase tracking-widest text-white/70">( How it works )</p>
              <h2 id="how-distribution-title" className="mt-4 text-4xl leading-[1.05] tracking-tight text-white md:text-6xl">One interview. Every newsroom that matters.</h2>
            </div>
            <p className="text-base text-white/80 md:text-lg">You talk for ten minutes. We turn it into a video and a press release, then put it in front of the outlets in the regions you choose, and show you where it landed.</p>
          </div>

          <div ref={ref} className="mt-14 grid items-start gap-6 md:grid-cols-3">
            <Card delay={0} from={50} className="rounded-3xl border-[1.5px] border-[#222] bg-[#c0fe73] p-6 text-[#222] shadow-[6px_6px_0_#222] md:min-h-[26rem]">
              <CFSymbol className="h-8 w-auto text-[#222]" />
              <p className="mt-8 font-mono text-[11px] font-bold uppercase tracking-widest">( Distribution )</p>
              <h3 className="mt-3 text-3xl leading-tight tracking-tight text-[#222]">Your news, in the right newsrooms.</h3>
              <ul className="mt-8 flex flex-wrap gap-2" aria-label="Regions you can reach">
                {REGIONS.map((r, i) => (
                  <m.li key={r} className="rounded-full border-[1.5px] border-[#222] bg-[#fff] px-3 py-1.5 text-sm font-semibold text-[#222]"
                    initial={{ opacity: 0, scale: 0.6, rotate: i % 2 ? 8 : -8 }} whileInView={{ opacity: 1, scale: 1, rotate: i % 2 ? 3 : -3 }}
                    viewport={{ once: true }} transition={{ type: "spring", stiffness: 220, damping: 12, delay: 0.4 + i * 0.1 }}
                    whileHover={{ rotate: 0, scale: 1.08 }}>
                    <m.span className="inline-block" animate={{ y: [0, -3, 0] }} transition={{ duration: 2.4 + i * 0.3, repeat: Infinity, ease: "easeInOut" }}>{r}</m.span>
                  </m.li>
                ))}
              </ul>
            </Card>

            <Card delay={0.15} from={70} className="keep-dark rounded-3xl border-[1.5px] border-[#222] bg-[#222] p-6 text-white md:mt-16 md:min-h-[26rem]">
              <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#c0fe73]">( 4 steps )</p>
              <h3 className="mt-3 text-3xl leading-tight tracking-tight text-white">From your story to the press.</h3>
              <ol className="mt-8">
                {STEPS.map((s, i) => {
                  const on = step === i;
                  return (
                    <li key={s} className={`flex items-center gap-3 border-t border-white/15 px-2 py-3.5 text-sm transition-colors duration-500 md:text-base ${on ? "bg-[#c0fe73] text-[#222]" : "text-white/85"}`}>
                      <span className="font-mono text-[10px] opacity-70">0{i + 1}</span>
                      <span className={on ? "font-semibold" : ""}>{s}</span>
                    </li>
                  );
                })}
              </ol>
            </Card>

            <Card delay={0.3} from={90} className="rounded-3xl border-[1.5px] border-[#222] bg-[#fff] p-5 text-[#222] shadow-[6px_6px_0_#222] md:mt-32">
              <div className="flex gap-1.5" aria-hidden="true">
                {SENT.map((s, i) => (
                  <div key={s.region} className="h-1 flex-1 overflow-hidden rounded-full bg-[#222]/15">
                    <m.div className="h-full origin-left bg-[#222]" animate={{ scaleX: shown > i ? 1 : 0 }} transition={{ duration: shown > i ? 1.2 : 0.2, ease: "easeOut" }} />
                  </div>
                ))}
              </div>
              <div className="mt-4 flex items-center gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-full border-[1.5px] border-[#222] bg-[#c0fe73]"><CFSymbol className="h-5 w-auto text-[#222]" /></span>
                <div><p className="text-sm font-bold leading-tight">Your announcement</p><p className="text-xs text-[#222]/60">Distribution status, live</p></div>
              </div>
              <div className="mt-4 rounded-2xl bg-[#f3f3ee] p-4">
                <p className="text-sm">Your video and press release are going out to newsrooms in the regions you picked.</p>
                <ul className="mt-4 space-y-2 text-sm" aria-live="off">
                  {SENT.map((s, i) => (
                    <m.li key={s.region} className="flex items-center justify-between gap-3 rounded-lg border border-[#222]/20 bg-[#fff] px-3 py-2"
                      animate={{ opacity: shown > i ? 1 : 0.25, x: shown > i ? 0 : 12 }} transition={{ duration: 0.5, ease: EASE }}>
                      <span>{s.region} <span className="text-[#222]/55">· {s.outlets} outlets</span></span>
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${shown > i ? "bg-[#c0fe73]" : "bg-[#222]/10"}`}>{shown > i ? "Delivered" : "Queued"}</span>
                    </m.li>
                  ))}
                </ul>
              </div>
              <p className="mt-4 flex items-baseline justify-between text-sm font-semibold"><span>Outlets reached</span><span className="text-3xl tabular-nums" aria-label={`${reached} of ${TOTAL} outlets reached`}>{reached}<span className="text-base text-[#222]/50">/{TOTAL}</span></span></p>
            </Card>
          </div>

          <div className="mt-12 flex justify-center">{cta}</div>
        </div>
      </section>
    </LazyMotion>
  );
}
