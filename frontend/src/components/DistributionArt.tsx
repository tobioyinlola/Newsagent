import { useEffect, useState } from "react";

// The picture at the top of the press distribution page: one story at the centre, delivered one by one to a screen in each country.
// Drawn in SVG so it is sharp at any size and uses the brand colours. It loops (deliver, hold, start again) and holds still,
// fully delivered, for visitors who ask for less motion.

const INK = "#222";
const GREEN = "#c0fe73";

type Dev = { x: number; y: number; w: number; h: number; r: number; label: string; chip: [number, number, "c" | "l"]; link: string };

const DEVICES: Dev[] = [
  { x: 40, y: 40, w: 70, h: 120, r: 14, label: "United States", chip: [82, 176, "c"], link: "M320 260 Q 200 150 110 100" },
  { x: 270, y: 20, w: 130, h: 90, r: 12, label: "Canada", chip: [335, 128, "c"], link: "M320 260 L335 110" },
  { x: 530, y: 50, w: 70, h: 120, r: 14, label: "United Kingdom", chip: [540, 186, "c"], link: "M320 260 Q 450 150 530 110" },
  { x: 480, y: 250, w: 130, h: 90, r: 12, label: "Nigeria", chip: [545, 358, "c"], link: "M320 260 L480 295" },
  { x: 50, y: 295, w: 120, h: 85, r: 12, label: "Kenya", chip: [110, 398, "c"], link: "M320 260 Q 240 335 170 335" },
  { x: 300, y: 395, w: 70, h: 95, r: 14, label: "Social & video", chip: [382, 425, "l"], link: "M320 260 L335 395" },
];
const STEP_MS = 1100;
const HOLD_STEPS = 3; // pause on the finished picture before it starts again

const chipW = (t: string) => t.length * 9.6 + 24;

function Page({ d, done }: { d: Dev; done: boolean }) {
  const pad = Math.max(6, d.w * 0.07);
  const bh = d.h * 0.36;
  const lines = Math.max(2, Math.floor((d.h - pad * 3 - bh) / 11));
  return (
    <g aria-hidden="true">
      <rect x={d.x + pad} y={d.y + pad} width={d.w - pad * 2} height={bh} rx="4" fill={done ? GREEN : INK} opacity={done ? 0.85 : 0.12} style={{ transition: "all .4s" }} />
      {Array.from({ length: lines }, (_, i) => <rect key={i} x={d.x + pad} y={d.y + pad * 2 + bh + i * 11} width={(d.w - pad * 2) * (i % 2 ? 0.7 : 1)} height="5" rx="2.5" fill={INK} opacity="0.2" />)}
    </g>
  );
}

export function DistributionArt() {
  const still = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const total = DEVICES.length;
  const [n, setN] = useState(still ? total : 0); // how many screens have the story so far
  useEffect(() => {
    if (still) return;
    const t = window.setInterval(() => setN((x) => (x >= total + HOLD_STEPS ? 0 : x + 1)), STEP_MS);
    return () => window.clearInterval(t);
  }, [still, total]);
  const shown = Math.min(n, total);
  return (
    <svg viewBox="0 0 640 500" role="img" aria-label={`One story delivered to screens in ${DEVICES.map((d) => d.label).join(", ")}`} className="h-full w-full">
      <defs>
        <radialGradient id="dist-art-glow" cx="50%" cy="52%" r="55%"><stop offset="0%" stopColor={GREEN} stopOpacity="0.75" /><stop offset="100%" stopColor="#fff" stopOpacity="0" /></radialGradient>
      </defs>
      <rect width="640" height="500" fill="#fff" />
      <rect width="640" height="500" fill="url(#dist-art-glow)" />
      {DEVICES.map((d, i) => {
        const sent = i < shown;
        const live = i === shown - 1 && !still && n <= total;
        return (
          <g key={d.label}>
            <path d={d.link} fill="none" stroke={INK} strokeWidth="2" opacity={sent ? 0.6 : 0.2} style={{ transition: "opacity .4s" }} />
            {!still && <path d={d.link} fill="none" stroke={INK} strokeWidth="2.5" className="cf-flow" strokeDasharray="4 10" strokeLinecap="round" opacity={sent ? 1 : 0.25} />}
            {live && <circle r="7" fill={GREEN} stroke={INK} strokeWidth="2"><animateMotion dur="0.9s" repeatCount="1" fill="freeze" path={d.link} /></circle>}
          </g>
        );
      })}
      {DEVICES.map((d, i) => {
        const sent = i < shown;
        const cw = chipW(d.label);
        const [cx, cy, al] = d.chip;
        const x0 = al === "c" ? cx - cw / 2 : cx;
        return (
          <g key={d.label} className="cf-dev">
            <rect x={d.x + 5} y={d.y + 5} width={d.w} height={d.h} rx={d.r} fill={INK} />
            <rect x={d.x} y={d.y} width={d.w} height={d.h} rx={d.r} fill="#fff" stroke={INK} strokeWidth="2.5" />
            <Page d={d} done={sent} />
            <g style={{ transform: sent ? "scale(1)" : "scale(0)", transformBox: "fill-box", transformOrigin: "center", transition: "transform .35s cubic-bezier(.3,1.6,.5,1)" }}>
              <circle cx={d.x + d.w} cy={d.y} r="12" fill={GREEN} stroke={INK} strokeWidth="2" />
              <path d={`M${d.x + d.w - 5.5} ${d.y} l4 4 l6.5 -8`} fill="none" stroke={INK} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
            </g>
            <rect x={x0} y={cy} width={cw} height="26" rx="13" fill={sent ? INK : "#fff"} stroke={INK} strokeWidth="2" style={{ transition: "fill .35s" }} />
            <text x={x0 + cw / 2} y={cy + 18} textAnchor="middle" fontSize="16" fontWeight="700" fontFamily="Inter, system-ui, sans-serif" fill={sent ? GREEN : INK} style={{ transition: "fill .35s" }}>{d.label}</text>
          </g>
        );
      })}
      <g className="cf-dev-main">
        <path d="M190 340 H450 L430 360 Q428 366 420 366 H220 Q212 366 210 360 Z" fill={INK} />
        <rect x="215" y="195" width="210" height="140" rx="14" fill={INK} transform="translate(6 6)" />
        <rect x="215" y="195" width="210" height="140" rx="14" fill="#fff" stroke={INK} strokeWidth="3" />
        <rect x="231" y="209" width="178" height="58" rx="6" fill={GREEN} />
        <circle cx="258" cy="238" r="14" fill="#fff" stroke={INK} strokeWidth="2.5" />
        <path d="M253 231 L266 238 L253 245 Z" fill={INK} />
        <text x="282" y="233" fontSize="12" fontWeight="800" fontFamily="Inter, system-ui, sans-serif" fill={INK}>Acme raises $12M</text>
        <text x="282" y="249" fontSize="12" fontWeight="800" fontFamily="Inter, system-ui, sans-serif" fill={INK}>to reach 40 cities</text>
        <text x="231" y="287" fontSize="12" fontWeight="700" fontFamily="Inter, system-ui, sans-serif" fill={INK}>Video + press release</text>
        <rect x="231" y="297" width="178" height="6" rx="3" fill={INK} opacity="0.22" />
        <rect x="231" y="309" width="120" height="6" rx="3" fill={INK} opacity="0.22" />
      </g>
      <g>
        <rect x="20" y="448" width="262" height="34" rx="17" fill={INK} />
        <circle cx="40" cy="465" r="6" fill={GREEN}>{!still && <animate attributeName="opacity" values="1;0.3;1" dur="1.2s" repeatCount="indefinite" />}</circle>
        <text x="54" y="470" fontSize="15" fontWeight="700" fontFamily="Inter, system-ui, sans-serif" fill={GREEN}>Delivered to {shown} of {total} outlets</text>
      </g>
    </svg>
  );
}
