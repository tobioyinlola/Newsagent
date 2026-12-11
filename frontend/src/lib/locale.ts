// Where a visitor is, so prices open in their own region and currency. Asked of the server first (it reads the country the host puts on
// the request), then guessed from the browser's time zone and language. Only ever a two-letter country code; nothing is stored.
import { useQuery } from "@tanstack/react-query";

const set = (s: string) => new Set(s.split(" "));
const WEST_AFRICA = set("NG GH SL LR GM SN CI BJ TG BF ML NE GN GW CV MR");
const AFRICA = set("ZA KE UG TZ RW ET EG MA DZ TN CM AO ZM ZW BW NA MZ MW SD SS CD CG GA MU SC LY SO DJ ER BI LS SZ MG");
const EUROPE = set("GB IE DE FR ES IT NL BE PT AT CH SE NO DK FI PL CZ GR HU RO BG HR SK SI LT LV EE LU MT CY IS");
const GULF = set("AE QA SA KW BH OM JO LB IL TR IQ");
const EURO = set("DE FR ES IT NL BE PT AT FI IE GR LU SK SI LT LV EE MT CY HR");
const OWN_CURRENCY: Record<string, string> = { NG: "NGN", GH: "GHS", KE: "KES", UG: "UGX", GB: "GBP", CA: "CAD", US: "USD", AE: "AED", QA: "QAR", CH: "CHF" };

/** The package region (a tab on the packages) a country belongs to, or null when none of them is its own. */
export function regionFor(country: string | null | undefined): string | null {
  const c = (country ?? "").toUpperCase();
  if (WEST_AFRICA.has(c)) return "nigeria";
  if (AFRICA.has(c)) return "africa";
  if (c === "US") return "us";
  if (c === "CA") return "canada";
  if (EUROPE.has(c)) return "uk_europe";
  if (GULF.has(c)) return "middle_east";
  return null;
}

/** The currency people in a country pay in, or null when we show dollars. */
export function currencyFor(country: string | null | undefined): string | null {
  const c = (country ?? "").toUpperCase();
  return OWN_CURRENCY[c] ?? (EURO.has(c) ? "EUR" : null);
}

const ZONES: Record<string, string> = {
  "Africa/Lagos": "NG", "Africa/Accra": "GH", "Africa/Nairobi": "KE", "Africa/Kampala": "UG", "Africa/Johannesburg": "ZA", "Africa/Cairo": "EG",
  "Africa/Dar_es_Salaam": "TZ", "Africa/Addis_Ababa": "ET", "Africa/Casablanca": "MA", "Africa/Abidjan": "CI", "Africa/Dakar": "SN",
  "America/Toronto": "CA", "America/Vancouver": "CA", "America/Edmonton": "CA", "America/Winnipeg": "CA", "America/Halifax": "CA", "America/Montreal": "CA",
  "America/New_York": "US", "America/Chicago": "US", "America/Denver": "US", "America/Los_Angeles": "US", "America/Phoenix": "US", "America/Anchorage": "US",
  "Europe/London": "GB", "Europe/Dublin": "IE", "Europe/Paris": "FR", "Europe/Berlin": "DE", "Europe/Madrid": "ES", "Europe/Rome": "IT",
  "Europe/Amsterdam": "NL", "Europe/Zurich": "CH", "Asia/Dubai": "AE", "Asia/Qatar": "QA", "Asia/Riyadh": "SA", "Asia/Kuwait": "KW",
};

/** A guess from the browser alone: its time zone, then the region in its language ("en-NG"). Null when it says nothing useful. */
export function guessCountry(zone?: string, languages?: readonly string[]): string | null {
  let z = zone;
  try { z ??= Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { /* some browsers hide it */ }
  if (z && ZONES[z]) return ZONES[z];
  const langs = languages ?? (typeof navigator === "undefined" ? [] : navigator.languages ?? [navigator.language]);
  for (const l of langs) {
    const m = /^[a-z]{2,3}-([A-Za-z]{2})$/.exec(l ?? "");
    if (m) return m[1].toUpperCase();
  }
  return null;
}

async function detect(): Promise<string | null> {
  try {
    const r = await fetch(`${import.meta.env.VITE_API_URL ?? ""}/v1/public/geo`);
    if (r.ok) {
      const c = ((await r.json()) as { country?: string | null }).country;
      if (c && /^[A-Z]{2}$/.test(c)) return c;
    }
  } catch { /* offline or blocked: the browser's own hints will do */ }
  return guessCountry();
}

/** The visitor's country code, or null while it is being worked out (or when nothing says). Looked up once per visit. */
export function useVisitorCountry(): string | null {
  return useQuery({ queryKey: ["visitor-country"], queryFn: detect, staleTime: Infinity, gcTime: Infinity, retry: false }).data ?? null;
}

export function countryName(code: string): string {
  try { return new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code; } catch { return code; }
}
