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

// Explicit colours: these cards sit on the white/green pages and must not follow the theme swap.
export function Logo({ card, size = "md" }: { card: Pick<CaseCard, "logo_url" | "org_name">; size?: "sm" | "md" | "lg" }) {
  const box = size === "sm" ? "h-10 w-10 text-base" : size === "lg" ? "h-16 w-16 text-2xl" : "h-12 w-12 text-lg";
  return card.logo_url
    ? <img src={card.logo_url} alt="" className={`${box} shrink-0 rounded-xl border-[1.5px] border-[#222] bg-[#fff] object-contain p-1.5`} loading="lazy" />
    : <span aria-hidden="true" className={`${box} flex shrink-0 items-center justify-center rounded-xl border-[1.5px] border-[#222] bg-[#c0fe73] font-extrabold text-[#222]`}>{card.org_name.slice(0, 1).toUpperCase()}</span>;
}

export function Cover({ card, className = "" }: { card: Pick<CaseCard, "cover_url" | "title">; className?: string }) {
  return card.cover_url
    ? <img src={card.cover_url} alt={card.title} loading="lazy" className={`aspect-video w-full object-cover ${className}`} />
    : <div className={`aspect-video w-full bg-[#c0fe73] ${className}`} />;
}

export const Tag = ({ children }: { children: string }) => <span className="inline-flex items-center rounded-full border-[1.5px] border-[#222] bg-[#fff] px-3 py-0.5 text-xs font-bold text-[#222]">{children}</span>;

export function Stat({ r, size = "md", dark = false }: { r: CaseResult; size?: "md" | "lg" | "xl"; dark?: boolean }) {
  const big = size === "xl" ? "text-5xl md:text-6xl" : size === "lg" ? "text-4xl" : "text-3xl";
  return <div><p className={`font-extrabold leading-none tracking-tight ${dark ? "text-[#c0fe73]" : "text-[#222]"} ${big}`}>{r.value}</p><p className={`mt-2 leading-snug ${dark ? "text-[#fff]/80" : "text-[#222]/70"} ${size === "md" ? "text-xs" : "text-sm"}`}>{r.label}</p></div>;
}

export function CaseTile({ c }: { c: CaseCard }) {
  const lead = c.results[0];
  return (
    <article className="group relative flex h-full flex-col overflow-hidden rounded-2xl border-[1.5px] border-[#222] bg-[#fff] text-[#222] transition duration-300 hover:-translate-y-1 hover:shadow-[5px_5px_0_#222]">
      <Link to={casePath(c.slug)} aria-label={`${c.org_name}: ${c.title}`} className="relative block overflow-hidden border-b-[1.5px] border-[#222]">
        <Cover card={c} className="transition duration-700 group-hover:scale-105" />
        {c.industry && <span className="absolute left-4 top-4"><Tag>{c.industry}</Tag></span>}
      </Link>
      <div className="relative flex flex-1 flex-col px-6 pb-6 pt-9">
        <div className="absolute -top-7 left-6"><Logo card={c} /></div>
        <p className="text-xs font-bold text-[#222]/60">{[c.org_name, c.country].filter(Boolean).join(" · ")}</p>
        <h3 className="mt-2 text-xl font-extrabold leading-snug text-[#222]"><Link to={casePath(c.slug)} className="after:absolute after:inset-0">{c.title}</Link></h3>
        <p className="mt-3 line-clamp-3 text-sm leading-relaxed text-[#222]/70">{c.summary}</p>
        <div className="mt-auto flex items-end justify-between gap-4 pt-6">
          {lead ? <Stat r={lead} size="lg" /> : <span />}
          <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-[1.5px] border-[#222] text-lg transition group-hover:bg-[#c0fe73]">→</span>
        </div>
      </div>
    </article>
  );
}
