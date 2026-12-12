import { LazyMotion, animate, domAnimation, m } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Logo } from "./Logo";

// The first thing a visitor sees on the domain: the logo fills with green as the page loads, 0 to 100%, then
// "Welcome to Cover Founder" types itself out. Move a finger or the mouse across the letters and they lift and
// light up under it. Tap or click anywhere (or press Enter or Escape) to go in. Shown once per visit, on the home page only.
export const INTRO_KEY = "cf-intro-seen";
const LOAD_MS = 2000; // the least time the fill takes, so the animation reads even on a fast connection
const WELCOME_MS = 4200; // how long the welcome stays before it lets go on its own (it waits while they play)
const LEAVE_MS = 950;
const GREEN = [192, 254, 115];

export type IntroEnv = { pathname: string; search: string; automated: boolean; reducedMotion: boolean; userAgent: string; seen: boolean };

/** Only a person arriving on the home page, once per visit, and only if they have not asked for less motion. */
export function shouldShowIntro(e: IntroEnv): boolean {
  if (e.pathname !== "/" || e.search.includes("nointro")) return false;
  if (e.search.includes("intro=1")) return true; // to look at it (and to test it)
  if (e.seen || e.reducedMotion || e.automated) return false;
  return !/bot|crawl|spider|lighthouse|headless|prerender/i.test(e.userAgent);
}

export function introEnv(): IntroEnv {
  let seen = false;
  try { seen = sessionStorage.getItem(INTRO_KEY) === "1"; } catch { /* storage blocked: show it once more, harmlessly */ }
  return { pathname: location.pathname, search: location.search, automated: navigator.webdriver === true, reducedMotion: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false, userAgent: navigator.userAgent, seen };
}

const WORDS = ["Welcome to", "Cover Founder"];
const TOTAL = WORDS.join("").replace(/ /g, "").length; // every typed character
const TYPE_MS = 70; // per character, like a steady typist

export function Intro({ onDone }: { onDone: () => void }) {
  const [pct, setPct] = useState(0);
  const [phase, setPhase] = useState<"load" | "welcome" | "leave">("load");
  const [typed, setTyped] = useState(0); // how many characters are on the screen so far
  const done = typed >= TOTAL;
  const loaded = useRef(typeof document !== "undefined" && document.readyState === "complete");
  const root = useRef<HTMLDivElement>(null);
  const letters = useRef<HTMLSpanElement[]>([]);
  const rects = useRef<{ x: number; y: number }[]>([]);
  const lastMove = useRef(0);

  const welcomed = useRef(false);
  if (phase === "welcome") welcomed.current = true;
  const leave = useCallback(() => {
    setPhase((p) => (p === "leave" ? p : "leave"));
  }, []);

  // 1. the fill: never faster than LOAD_MS, held at 92% until the page has really loaded, then straight to 100%.
  useEffect(() => {
    document.body.style.overflow = "hidden";
    const onLoad = () => { loaded.current = true; };
    window.addEventListener("load", onLoad);
    void document.fonts?.ready.then(onLoad);
    const t0 = performance.now();
    let raf = 0, shown = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / LOAD_MS);
      const eased = 1 - Math.pow(1 - t, 3);
      const target = Math.min(eased * 100, loaded.current ? 100 : 92);
      shown = Math.max(shown, shown + (target - shown) * 0.35);
      if (target >= 99.5 && t >= 1 && loaded.current) shown = 100;
      setPct(Math.min(100, Math.round(shown)));
      if (shown < 100) raf = requestAnimationFrame(step);
      else setTimeout(() => setPhase("welcome"), 350);
    };
    raf = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("load", onLoad); };
  }, []);

  // 2a. the welcome types itself out, one character at a time (Motion drives the count).
  useEffect(() => {
    if (phase !== "welcome") return;
    const run = animate(0, TOTAL, { duration: (TOTAL * TYPE_MS) / 1000, delay: 0.35, ease: "linear", onUpdate: (v) => setTyped(Math.min(TOTAL, Math.floor(v + 0.0001))), onComplete: () => setTyped(TOTAL) });
    return () => run.stop();
  }, [phase]);

  // 2b. the welcome: letters follow the pointer; with no pointer (a phone) a light sweeps across once; it lets go by itself.
  useEffect(() => {
    if (phase !== "welcome" || !done) return;
    const measure = () => {
      rects.current = letters.current.map((el) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    };
    const light = (x: number, y: number) => {
      root.current?.style.setProperty("--x", `${x}px`);
      root.current?.style.setProperty("--y", `${y}px`);
      const reach = Math.max(90, Math.min(170, window.innerWidth / 6));
      letters.current.forEach((el, i) => {
        const c = rects.current[i];
        if (!c || !el) return;
        const k = Math.max(0, 1 - Math.hypot(c.x - x, (c.y - y) * 0.7) / reach);
        const mix = (a: number, b: number) => Math.round(a + (b - a) * k);
        el.style.transform = `translateY(${(-k * 16).toFixed(1)}px) scale(${(1 + k * 0.3).toFixed(3)})`;
        el.style.color = `rgb(${mix(255, GREEN[0])} ${mix(255, GREEN[1])} ${mix(255, GREEN[2])})`;
      });
    };
    const settle = setTimeout(measure, 300);
    measure();
    window.addEventListener("resize", measure);
    const move = (e: PointerEvent) => { lastMove.current = performance.now(); light(e.clientX, e.clientY); };
    window.addEventListener("pointermove", move);
    let raf = 0;
    const sweepFrom = performance.now() + 700;
    const sweep = (now: number) => {
      if (lastMove.current) return; // they are playing already
      const t = (now - sweepFrom) / 1800;
      if (t >= 0 && t <= 1) { const r = rects.current; if (r.length) light(r[0].x + (r[r.length - 1].x - r[0].x) * t, (r[0].y + r[r.length - 1].y) / 2); }
      if (t < 1.05) raf = requestAnimationFrame(sweep);
      else letters.current.forEach((el) => { if (el) { el.style.transform = ""; el.style.color = ""; } });
    };
    raf = requestAnimationFrame(sweep);
    const first = performance.now();
    const timer = setInterval(() => {
      const idle = performance.now() - Math.max(lastMove.current, first);
      if (idle > WELCOME_MS || performance.now() - first > 10000) leave();
    }, 250);
    return () => { clearTimeout(settle); clearInterval(timer); cancelAnimationFrame(raf); window.removeEventListener("resize", measure); window.removeEventListener("pointermove", move); };
  }, [phase, leave, done]);

  // 3. the way out: the dark sheet lifts and a green one follows it, then the page is theirs.
  useEffect(() => {
    if (phase !== "leave") return;
    try { sessionStorage.setItem(INTRO_KEY, "1"); } catch { /* ignore */ }
    const t = setTimeout(() => { document.body.style.overflow = ""; onDone(); }, LEAVE_MS);
    return () => clearTimeout(t);
  }, [phase, onDone]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" || e.key === "Enter") leave(); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [phase, leave]);

  let n = 0;
  return (
    <LazyMotion features={domAnimation}>
    <div ref={root} className={`cf-intro ${phase === "welcome" || (phase === "leave" && welcomed.current) ? "is-welcome" : ""} ${phase === "leave" ? "is-leaving" : ""} ${done ? "is-typed" : ""}`} style={{ ["--x" as string]: "50%", ["--y" as string]: "50%" }} role="dialog" aria-modal="true" aria-label="Welcome to Cover Founder" data-testid="intro">
      <div className="cf-intro-green" aria-hidden="true" />
      <div className="cf-intro-sheet" onClick={phase === "welcome" ? leave : undefined}>
        <div className="cf-intro-glow" aria-hidden="true" />
        <div className="cf-intro-stage">
          <div className="cf-intro-logo" aria-hidden="true">
            <Logo className="cf-intro-mark cf-intro-mark-ghost" />
            <div className="cf-intro-fill" style={{ clipPath: `inset(${100 - pct}% 0 0 0)` }}><Logo className="cf-intro-mark" /></div>
            <div className="cf-intro-wave" style={{ top: `${100 - pct}%`, opacity: pct >= 100 ? 0 : 1 }} />
          </div>
          <div className="cf-intro-count" role="progressbar" aria-label="Loading Cover Founder" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
            <span className="cf-intro-label">Loading</span>
            <span className="cf-intro-pct">{pct}<small>%</small></span>
          </div>
          <div className="cf-intro-welcome">
            <h1 aria-label="Welcome to Cover Founder">
              {WORDS.map((w, wi) => (
                <span key={w} className={`cf-intro-line ${wi === 1 ? "cf-intro-big" : "cf-intro-small"}`} aria-hidden="true">
                  {w.split(" ").map((word, k) => (
                    <span key={k} className="cf-intro-word">
                      {word.split("").map((ch) => {
                        const i = n++;
                        return (
                          <span key={i} className="cf-intro-type" style={{ visibility: i < typed ? "visible" : "hidden" }}>
                            <span ref={(el) => { if (el) letters.current[i] = el; }} className="cf-intro-letter">{ch}</span>
                            {(i === typed - 1 || (typed === 0 && i === 0)) && <span className={`cf-intro-caret-pos ${typed === 0 ? "is-pre" : ""}`} aria-hidden="true"><m.span className="cf-intro-caret" animate={done ? { opacity: [1, 0, 1] } : { opacity: 1 }} transition={done ? { duration: 0.9, repeat: Infinity, ease: "linear" } : { duration: 0 }} /></span>}
                          </span>
                        );
                      })}
                    </span>
                  ))}
                </span>
              ))}
            </h1>
            <p className="cf-intro-tag">Your story, on the news.</p>
            <p className="cf-intro-hint" aria-hidden="true"><span className="cf-intro-hint-mouse">Move over the letters · click to enter</span><span className="cf-intro-hint-touch">Tap to enter</span></p>
          </div>
        </div>
        {phase === "load" && <button type="button" className="cf-intro-skip" onClick={leave}>Skip</button>}
      </div>
    </div>
    </LazyMotion>
  );
}

/** Mounts the intro above the site when it should run, and stays out of the way (and out of the page) otherwise. */
export function IntroGate({ children }: { children: React.ReactNode }) {
  const [on, setOn] = useState(() => shouldShowIntro(introEnv()));
  const done = useCallback(() => { setOn(false); document.documentElement.classList.remove("cf-intro-pending"); }, []);
  return <>{children}{on && <Intro onDone={done} />}</>;
}
