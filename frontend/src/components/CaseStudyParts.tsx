import { Link } from "react-router-dom";

export type CaseResult = { value: string; label: string };
export type CaseCard = { slug: string; title: string; org_name: string; industry: string; country: string; summary: string; featured: boolean; results: CaseResult[]; cover_url: string | null; logo_url: string | null; published_at: string | null };
export type CasePage = CaseCard & { org_website: string; challenge: string; solution: string; outcome: string; quote: { text: string; name: string; role: string } | null; services: string[]; video_url: string | null; gallery: { url: string; caption: string }[]; more: CaseCard[] };

export const casePath = (slug: string) => `/case-studies/${slug}`;

export async function getJson<T>(path: string): Promise<T> {
  const r = await fetch(`${import.meta.env.VITE_API_URL ?? ""}${path}`);
  if (!r.ok) throw new Error(r.status === 404 ? "not-found" : "Something went wrong. Please try again.");
  return r.json() as Promise<T>;
}

export const GRID_BG = { backgroundImage: "radial-gradient(rgba(255,255,255,.07) 1px, transparent 1px)", backgroundSize: "22px 22px" } as const;

export function Logo({ card, size = "md" }: { card: Pick<CaseCard, "logo_url" | "org_name">; size?: "sm" | "md" | "lg" }) {
  const box = size === "sm" ? "h-10 w-10 text-base" : size === "lg" ? "h-16 w-16 text-2xl" : "h-12 w-12 text-lg";
  return card.logo_url
    ? <img src={card.logo_url} alt="" className={`${box} shrink-0 rounded-lg bg-white object-contain p-1.5 shadow-lg`} loading="lazy" />
    : <span aria-hidden="true" className={`${box} flex shrink-0 items-center justify-center rounded-lg bg-brand-green font-extrabold text-ink shadow-lg`}>{card.org_name.slice(0, 1).toUpperCase()}</span>;
}

export function Cover({ card, className = "" }: { card: Pick<CaseCard, "cover_url" | "title">; className?: string }) {
  return card.cover_url
    ? <img src={card.cover_url} alt={card.title} loading="lazy" className={`aspect-video w-full object-cover ${className}`} />
    : <div className={`aspect-video w-full bg-gradient-to-br from-white/15 to-white/0 ${className}`} />;
}

export const Tag = ({ children }: { children: string }) => <span className="inline-flex items-center rounded-full bg-black/60 px-3 py-1 font-mono text-[11px] font-bold uppercase tracking-wider text-white backdrop-blur">{children}</span>;

export function Stat({ r, size = "md" }: { r: CaseResult; size?: "md" | "lg" | "xl" }) {
  const big = size === "xl" ? "text-5xl md:text-6xl" : size === "lg" ? "text-4xl" : "text-3xl";
  return <div><p className={`font-mono font-bold leading-none tracking-tight text-brand-green ${big}`}>{r.value}</p><p className={`mt-2 leading-snug text-white/75 ${size === "md" ? "text-xs" : "text-sm"}`}>{r.label}</p></div>;
}

export function CaseTile({ c }: { c: CaseCard }) {
  const lead = c.results[0];
  return (
    <article className="group relative flex flex-col overflow-hidden rounded-xl bg-[#101526] ring-1 ring-white/10 transition duration-300 hover:-translate-y-1 hover:ring-brand-green/70 hover:shadow-[0_18px_50px_-18px_rgba(190,255,90,.35)]">
      <Link to={casePath(c.slug)} aria-label={`${c.org_name}: ${c.title}`} className="relative block overflow-hidden">
        <Cover card={c} className="transition duration-700 group-hover:scale-105" />
        <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-[#101526] via-transparent to-transparent" />
        {c.industry && <span className="absolute left-4 top-4"><Tag>{c.industry}</Tag></span>}
      </Link>
      <div className="relative flex flex-1 flex-col px-6 pb-6 pt-9">
        <div className="absolute -top-7 left-6"><Logo card={c} /></div>
        <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-white/55">{[c.org_name, c.country].filter(Boolean).join(" · ")}</p>
        <h3 className="mt-2 text-xl font-extrabold leading-snug text-white"><Link to={casePath(c.slug)} className="after:absolute after:inset-0 hover:text-brand-green">{c.title}</Link></h3>
        <p className="mt-3 line-clamp-3 text-sm leading-relaxed text-white/70">{c.summary}</p>
        <div className="mt-auto flex items-end justify-between gap-4 pt-6">
          {lead ? <Stat r={lead} size="lg" /> : <span />}
          <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/25 text-lg transition group-hover:border-brand-green group-hover:bg-brand-green group-hover:text-ink">→</span>
        </div>
      </div>
    </article>
  );
}
