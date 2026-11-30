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

export function Logo({ card, size = "md" }: { card: Pick<CaseCard, "logo_url" | "org_name">; size?: "sm" | "md" }) {
  const box = size === "sm" ? "h-9 w-9" : "h-12 w-12";
  return card.logo_url
    ? <img src={card.logo_url} alt="" className={`${box} shrink-0 rounded-md bg-white object-contain p-1`} loading="lazy" />
    : <span aria-hidden="true" className={`${box} flex shrink-0 items-center justify-center rounded-md bg-white/10 font-bold text-brand-green`}>{card.org_name.slice(0, 1).toUpperCase()}</span>;
}

export function Cover({ card, className = "" }: { card: Pick<CaseCard, "cover_url" | "title">; className?: string }) {
  return card.cover_url
    ? <img src={card.cover_url} alt={card.title} loading="lazy" className={`aspect-video w-full object-cover ${className}`} />
    : <div className={`aspect-video w-full bg-gradient-to-br from-white/10 to-white/0 ${className}`} />;
}

export function Stat({ r, big = false }: { r: CaseResult; big?: boolean }) {
  return <div><p className={`font-mono font-bold leading-none text-brand-green ${big ? "text-4xl md:text-5xl" : "text-2xl"}`}>{r.value}</p><p className={`mt-1.5 text-white/75 ${big ? "text-sm" : "text-xs"}`}>{r.label}</p></div>;
}

export function CaseTile({ c }: { c: CaseCard }) {
  return (
    <article className="cf-lift group flex flex-col overflow-hidden border border-white/10 bg-[#101526] transition hover:border-brand-green/60">
      <Link to={casePath(c.slug)} aria-label={`${c.org_name}: ${c.title}`} className="block overflow-hidden"><Cover card={c} className="transition duration-500 group-hover:scale-[1.03]" /></Link>
      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-center gap-3"><Logo card={c} size="sm" /><div className="min-w-0"><p className="truncate text-sm font-bold">{c.org_name}</p><p className="truncate font-mono text-[11px] uppercase tracking-wider text-white/55">{[c.industry, c.country].filter(Boolean).join(" · ")}</p></div></div>
        <h3 className="text-white mt-4 text-lg font-extrabold leading-snug"><Link to={casePath(c.slug)} className="hover:text-brand-green">{c.title}</Link></h3>
        <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-white/75">{c.summary}</p>
        {c.results.length > 0 && <div className="mt-5 grid grid-cols-2 gap-4 border-t border-white/10 pt-4">{c.results.slice(0, 2).map((r) => <Stat key={r.label} r={r} />)}</div>}
        <Link to={casePath(c.slug)} className="mt-5 inline-flex text-sm font-bold text-brand-green hover:underline">Read the case study →</Link>
      </div>
    </article>
  );
}
