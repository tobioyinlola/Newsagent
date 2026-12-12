import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { DistributionOutletLogo } from "./DistributionOutletLogo";
import { Reveal } from "./Motion";
import { countryName, useVisitorCountry } from "../lib/locale";
import logoData from "../lib/distributionLogos.json";

type PublicOutlet = { id: string; name: string; topic: string; category: string; region: string; country: string | null; credits: string };
const hasLogo = (name: string) => name in (logoData as Record<string, unknown>);
const credits = (v: string) => { const n = Number(v); return `${Number(n.toFixed(2))} ${n === 1 ? "credit" : "credits"}`; };

async function loadOutlets(): Promise<PublicOutlet[]> {
  const r = await fetch(`${import.meta.env.VITE_API_URL ?? ""}/v1/public/distribution/outlets`);
  if (!r.ok) throw new Error("outlets");
  return (await r.json()).outlets ?? [];
}

/**
 * A shelf of real outlets from the public catalogue, each with its topic, place and price in credits, linking into the outlet picker.
 * Only outlets we hold a logo for are shown, and the section stays out of the page if the list cannot be loaded.
 */
export function FeaturedOutlets() {
  const q = useQuery({ queryKey: ["public-outlets-featured"], queryFn: loadOutlets, staleTime: 60_000, retry: 1 });
  const country = useVisitorCountry();
  const home = country ? countryName(country) : null;
  // Outlets in the visitor's own country come first; the rest follow in the catalogue's order.
  const withLogo = (q.data ?? []).filter((o) => hasLogo(o.name));
  const local = home ? withLogo.filter((o) => o.country === home) : [];
  const shown = [...local, ...withLogo.filter((o) => !local.includes(o))].slice(0, 12);
  if (shown.length < 4) return null;
  return (
    <section id="featured-outlets" aria-labelledby="featured-outlets-h" className="border-t border-white/15 px-4 py-20 md:px-8">
      <div className="mx-auto max-w-6xl">
        <Reveal>
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div className="max-w-2xl">
              <p className="font-mono text-xs font-bold uppercase tracking-widest text-white/70">( Outlets )</p>
              <h2 id="featured-outlets-h" className="mt-3 text-3xl tracking-tight text-white md:text-5xl">Publications you can choose.</h2>
              <p className="mt-3 text-white/80">A few of the outlets in our network. Each one shows its topic, where it is based and its price in credits before you decide.{local.length > 0 ? ` Outlets in ${home} come first.` : ""}</p>
            </div>
            <Link to="/press-distribution#choose" className="inline-flex min-h-11 items-center rounded-full border-[1.5px] border-[#222] bg-[#c0fe73] px-5 text-sm font-bold text-[#222] shadow-[3px_3px_0_#222] transition hover:-translate-y-0.5">See all outlets <span aria-hidden="true" className="ml-2">→</span></Link>
          </div>
        </Reveal>
        <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {shown.map((o, i) => (
            <Reveal as="li" key={o.id} delay={(i % 4) * 0.07} y={26}>
              <article className="group flex h-full flex-col rounded-2xl border-[1.5px] border-[#222]/25 bg-[#fff] p-4 text-[#222] transition duration-300 hover:-translate-y-1 hover:border-[#222] hover:shadow-[4px_4px_0_#222]">
                <div className="flex items-center gap-3">
                  <span className="keep-dark"><DistributionOutletLogo name={o.name} small /></span>
                  <div className="min-w-0">
                    <h3 className="truncate text-base font-bold leading-tight text-[#222]">{o.name}</h3>
                    <p className="truncate text-xs text-[#222]/65">{o.category}{o.country ? ` · ${o.country}` : o.region ? ` · ${o.region}` : ""}</p>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {o.topic && <span className="rounded-full bg-[#c0fe73] px-2.5 py-0.5 text-xs font-semibold text-[#222]">{o.topic}</span>}
                  {o.region && <span className="rounded-full bg-[#f3f3ee] px-2.5 py-0.5 text-xs font-semibold text-[#222]/75">{o.region}</span>}
                </div>
                <div className="mt-auto flex items-center justify-between gap-3 border-t border-dashed border-[#222]/25 pt-4">
                  <span className="text-lg font-bold">{credits(o.credits)}</span>
                  <Link to="/press-distribution#choose" aria-label={`Choose ${o.name}`} className="inline-flex min-h-9 items-center rounded-full border-[1.5px] border-[#222] px-3.5 text-sm font-bold text-[#222] transition group-hover:bg-[#c0fe73]">Choose</Link>
                </div>
              </article>
            </Reveal>
          ))}
        </ul>
      </div>
    </section>
  );
}
