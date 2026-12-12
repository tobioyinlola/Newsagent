// The picture beside "A newsroom for businesses, without the newsroom": a studio microphone with an ON AIR sign, drawn in the
// brand's white, pastel green and ink. Sound rings pulse out of it, an equaliser moves along the bottom and three cards float by.
// It holds still for visitors who ask for less motion.

const INK = "#222";
const GREEN = "#c0fe73";

const BARS = Array.from({ length: 26 }, (_, i) => ({ x: 52 + i * 14.5, h: 24 + ((i * 37) % 60), d: (i % 9) * 0.11 }));

function Chip({ x, y, w, text, delay }: { x: number; y: number; w: number; text: string; delay: string }) {
  return (
    <g className="cf-float" style={{ animationDelay: delay }}>
      <rect x={x + 4} y={y + 4} width={w} height="38" rx="19" fill={INK} />
      <rect x={x} y={y} width={w} height="38" rx="19" fill="#fff" stroke={INK} strokeWidth="2.5" />
      <circle cx={x + 20} cy={y + 19} r="10" fill={GREEN} stroke={INK} strokeWidth="2" />
      <path d={`M${x + 15} ${y + 19} l3.5 3.5 l6 -7`} fill="none" stroke={INK} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      <text x={x + 38} y={y + 25} fontSize="15" fontWeight="700" fontFamily="Inter, system-ui, sans-serif" fill={INK}>{text}</text>
    </g>
  );
}

export function BannerArt() {
  return (
    <svg viewBox="0 -20 480 600" role="img" aria-label="A studio microphone with an ON AIR sign" className="block aspect-[4/5] h-auto w-full" preserveAspectRatio="xMidYMid slice">
      <defs>
        <radialGradient id="banner-art-glow" cx="50%" cy="42%" r="60%"><stop offset="0%" stopColor={GREEN} stopOpacity="0.8" /><stop offset="100%" stopColor="#fff" stopOpacity="0" /></radialGradient>
        <pattern id="banner-art-mesh" width="10" height="10" patternUnits="userSpaceOnUse"><path d="M0 0 H10 M0 0 V10" stroke={GREEN} strokeWidth="1" opacity="0.35" /></pattern>
      </defs>
      <rect y="-20" width="480" height="600" fill="#fff" />
      <rect y="-20" width="480" height="600" fill="url(#banner-art-glow)" />
      <g fill="none" stroke={INK} strokeWidth="2" strokeDasharray="3 9" strokeLinecap="round">
        {[0, 1, 2].map((i) => <circle key={i} cx="240" cy="230" r="130" className="cf-ring" style={{ animationDelay: `${i * 1.1}s` }} />)}
      </g>
      <circle cx="240" cy="230" r="128" fill={GREEN} opacity="0.55" />
      {/* the microphone */}
      <path d="M168 190 V232 Q168 330 240 330 Q312 330 312 232 V190" fill="none" stroke={INK} strokeWidth="7" strokeLinecap="round" />
      <rect x="232" y="328" width="16" height="70" fill={INK} />
      <rect x="168" y="394" width="144" height="18" rx="9" fill={INK} />
      <rect x="196" y="100" width="108" height="206" rx="54" fill={INK} transform="translate(6 6)" opacity="0.25" />
      <rect x="190" y="94" width="100" height="206" rx="50" fill={INK} />
      <rect x="190" y="94" width="100" height="206" rx="50" fill="url(#banner-art-mesh)" />
      <rect x="190" y="180" width="100" height="14" fill={GREEN} />
      <rect x="205" y="108" width="14" height="64" rx="7" fill="#fff" opacity="0.18" />
      {/* the ON AIR sign */}
      <g>
        <rect x="334" y="54" width="128" height="46" rx="12" fill={INK} transform="translate(4 4)" opacity="0.3" />
        <rect x="334" y="54" width="128" height="46" rx="12" fill={INK} stroke={INK} strokeWidth="2.5" />
        <circle cx="358" cy="77" r="7" fill={GREEN} className="cf-blink" />
        <text x="374" y="84" fontSize="20" fontWeight="800" fontFamily="Inter, system-ui, sans-serif" fill={GREEN}>ON AIR</text>
      </g>
      <Chip x={14} y={150} w={150} text="AI interview" delay="0s" />
      <Chip x={316} y={300} w={150} text="Story written" delay="-1.2s" />
      <Chip x={30} y={350} w={140} text="Video ready" delay="-2.4s" />
      {/* the equaliser */}
      <g>
        {BARS.map((b, i) => <rect key={i} x={b.x} y={540 - b.h} width="8" height={b.h} rx="4" fill={i % 4 === 0 ? INK : GREEN} stroke={INK} strokeWidth="1.5" className="cf-eq" style={{ animationDelay: `${b.d}s` }} />)}
      </g>
    </svg>
  );
}
