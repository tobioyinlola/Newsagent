import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Reveal } from "./Motion";
import { countryName, currencyFor, regionFor, useVisitorCountry } from "../lib/locale";
import { defaultCurrency, optionsFor, priceIn, standardIn, type MediaPackage, type PackageList } from "../lib/packages";

// How each package region reads in the headline: "a whole network of Nigerian and West African news sites".
const NETWORK: Record<string, string> = { nigeria: "Nigerian and West African", africa: "African", us: "US", canada: "Canadian", uk_europe: "UK and European", middle_east: "Middle East" };

async function loadPackages(): Promise<PackageList> {
  const r = await fetch(`${import.meta.env.VITE_API_URL ?? ""}/v1/public/distribution/packages`);
  if (!r.ok) throw new Error("packages");
  return r.json();
}

/** The regional packages for the visitor's own region, priced in their currency; a visitor we cannot place sees the US ones. */
export function RegionalPackages() {
  const country = useVisitorCountry();
  const q = useQuery({ queryKey: ["public-packages"], queryFn: loadPackages, refetchInterval: 30000 });
  const all = (q.data?.packages ?? []).filter((p) => p.kind === "regional" && (p.state === "open" || p.state === "quote"));
  const wanted = regionFor(country);
  const region = wanted && all.some((p) => p.region === wanted) ? wanted : all.some((p) => p.region === "us") ? "us" : all[0]?.region;
  const shown = all.filter((p) => p.region === region).slice(0, 3);
  if (!shown.length || !region) return null;
  const currencies = q.data?.currencies ?? [];
  const mine = currencyFor(country);
  const own = region === wanted && country;
  const pick = (p: MediaPackage) => (mine && optionsFor(p, currencies).some((c) => c.code === mine) ? mine : defaultCurrency(p));
  return (
    <section id="regional-packages" aria-labelledby="regional-packages-h" className="border-t border-white/15 px-4 py-20 md:px-8">
      <div className="mx-auto max-w-6xl">
        <Reveal>
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div className="max-w-2xl">
              <p className="font-mono text-xs font-bold uppercase tracking-widest text-white/70">( Press release packages )</p>
              <h2 id="regional-packages-h" className="mt-3 text-3xl tracking-tight text-white md:text-5xl">One press release, a whole network of {NETWORK[region] ?? ""} news sites.</h2>
              <p className="mt-3 text-white/80">A package places your release on a network of publications at once, with a full report of every live link.{own ? ` Showing packages and prices for ${countryName(country)}.` : ""}</p>
            </div>
            <Link to="/press-distribution#packages" className="inline-flex min-h-11 items-center rounded-full border-[1.5px] border-[#222] bg-[#c0fe73] px-5 text-sm font-bold text-[#222] shadow-[3px_3px_0_#222] transition hover:-translate-y-0.5">Compare packages <span aria-hidden="true" className="ml-2">→</span></Link>
          </div>
        </Reveal>
        <ul className="mt-10 grid gap-5 md:grid-cols-3">
          {shown.map((p, i) => {
            const code = pick(p), price = priceIn(p, code, currencies), was = standardIn(p, code, currencies);
            const names = p.outlets.slice(0, 6), more = p.outlets.length - names.length;
            return (
              <Reveal as="li" key={p.id} delay={i * 0.1} y={30}>
                <article className={`flex h-full flex-col rounded-2xl border-[1.5px] bg-[#fff] p-6 text-[#222] transition duration-300 hover:-translate-y-1 hover:shadow-[5px_5px_0_#222] ${i === 0 ? "border-[#222]" : "border-[#222]/25 hover:border-[#222]"}`}>
                  <h3 className="text-xl font-bold leading-snug text-[#222]">{p.name}</h3>
                  {names.length > 0 && <p className="mt-3 text-sm leading-relaxed text-[#222]/80">{names.join(" + ")}{more > 0 ? ` + ${more} more` : ""}</p>}
                  {p.includes.length > 0 && <ul className="mb-6 mt-4 space-y-1.5 text-sm text-[#222]/75">{p.includes.slice(0, 4).map((x) => <li key={x} className="flex gap-2"><span aria-hidden="true" className="font-bold">+</span>{x}</li>)}</ul>}
                  <div className="mt-auto flex items-center justify-between gap-3 border-t border-[#222]/20 pt-5">
                    <p className="text-3xl font-bold">{price ?? "Custom quote"}{was && <span className="ml-2 text-sm font-normal text-[#222]/50 line-through">{was}</span>}</p>
                    <Link to="/press-distribution#packages" aria-label={`See package: ${p.name}`} className={`inline-flex min-h-10 items-center rounded-full border-[1.5px] border-[#222] px-4 text-sm font-bold text-[#222] transition hover:bg-[#c0fe73] ${i === 0 ? "bg-[#c0fe73]" : ""}`}>See package <span aria-hidden="true" className="ml-2">→</span></Link>
                  </div>
                </article>
              </Reveal>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
