// The picture at the top of the press distribution page: one story at the centre, sent out to devices around it.
// Drawn in SVG so it is sharp at any size, uses the brand colours and moves a little (it holds still for visitors who ask for less motion).

const INK = "#222";
const GREEN = "#c0fe73";

const LINKS = [
  "M320 260 Q 200 150 110 100",
  "M320 260 L335 110",
  "M320 260 Q 450 150 530 110",
  "M320 260 L480 295",
  "M320 260 Q 240 335 170 335",
  "M320 260 L335 395",
];

function Page({ x, y, w, h }: { x: number; y: number; w: number; h: number }) {
  const pad = Math.max(6, w * 0.07);
  const lines = Math.max(2, Math.floor((h - pad * 3 - h * 0.36) / 11));
  return (
    <g aria-hidden="true">
      <rect x={x + pad} y={y + pad} width={w - pad * 2} height={h * 0.36} rx="4" fill={GREEN} opacity="0.6" />
      {Array.from({ length: lines }, (_, i) => <rect key={i} x={x + pad} y={y + pad * 2 + h * 0.36 + i * 11} width={(w - pad * 2) * (i % 2 ? 0.7 : 1)} height="5" rx="2.5" fill={INK} opacity="0.18" />)}
    </g>
  );
}

function Device({ x, y, w, h, r = 12, check = true }: { x: number; y: number; w: number; h: number; r?: number; check?: boolean }) {
  return (
    <g className="cf-dev">
      <rect x={x + 5} y={y + 5} width={w} height={h} rx={r} fill={INK} />
      <rect x={x} y={y} width={w} height={h} rx={r} fill="#fff" stroke={INK} strokeWidth="2.5" />
      <Page x={x} y={y} w={w} h={h} />
      {check && <g><circle cx={x + w} cy={y} r="11" fill={GREEN} stroke={INK} strokeWidth="2" /><path d={`M${x + w - 5} ${y} l3.5 3.5 l6 -7`} fill="none" stroke={INK} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></g>}
    </g>
  );
}

export function DistributionArt() {
  const still = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  return (
    <svg viewBox="0 0 640 500" role="img" aria-label="One story sent out to phones, tablets, laptops and monitors" className="h-full w-full">
      <defs>
        <radialGradient id="dist-art-glow" cx="50%" cy="52%" r="55%"><stop offset="0%" stopColor={GREEN} stopOpacity="0.75" /><stop offset="100%" stopColor="#fff" stopOpacity="0" /></radialGradient>
      </defs>
      <rect width="640" height="500" fill="#fff" />
      <rect width="640" height="500" fill="url(#dist-art-glow)" />
      {LINKS.map((d, i) => (
        <g key={i}>
          <path d={d} fill="none" stroke={INK} strokeWidth="2" opacity="0.35" />
          <path d={d} fill="none" stroke={INK} strokeWidth="2.5" className={still ? "" : "cf-flow"} strokeDasharray="4 10" strokeLinecap="round" />
          {!still && <circle r="6" fill={GREEN} stroke={INK} strokeWidth="2"><animateMotion dur="3.2s" begin={`${i * 0.5}s`} repeatCount="indefinite" path={d} /></circle>}
        </g>
      ))}
      <Device x={40} y={40} w={70} h={120} r={14} />
      <Device x={270} y={20} w={130} h={90} />
      <Device x={530} y={50} w={70} h={120} r={14} />
      <Device x={480} y={250} w={130} h={90} />
      <Device x={50} y={295} w={120} h={85} />
      <Device x={300} y={395} w={70} h={95} r={14} />
      <g className="cf-dev-main">
        <path d="M190 340 H450 L430 360 Q428 366 420 366 H220 Q212 366 210 360 Z" fill={INK} />
        <rect x="215" y="195" width="210" height="140" rx="14" fill={INK} transform="translate(6 6)" />
        <rect x="215" y="195" width="210" height="140" rx="14" fill="#fff" stroke={INK} strokeWidth="3" />
        <rect x="231" y="211" width="178" height="62" rx="6" fill={GREEN} />
        <rect x="231" y="285" width="150" height="8" rx="4" fill={INK} />
        <rect x="231" y="301" width="178" height="6" rx="3" fill={INK} opacity="0.25" />
        <rect x="231" y="313" width="120" height="6" rx="3" fill={INK} opacity="0.25" />
        <circle cx="320" cy="242" r="16" fill="#fff" stroke={INK} strokeWidth="2.5" />
        <path d="M314 234 L329 242 L314 250 Z" fill={INK} />
      </g>
    </svg>
  );
}
