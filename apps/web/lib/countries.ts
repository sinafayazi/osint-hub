import list from "flag-icons/country.json";

// Client-safe: every ISO country with English and Persian names, searchable in either language or by code.
export interface Country { iso: string; en: string; fa: string }

const en = new Intl.DisplayNames(["en"], { type: "region" });
const fa = new Intl.DisplayNames(["fa"], { type: "region" });
export const COUNTRIES: Country[] = (list as { code: string; iso: boolean }[])
  .filter((c) => c.iso && /^[a-z]{2}$/.test(c.code))
  .map((c) => { const iso = c.code.toUpperCase(); return { iso, en: en.of(iso) ?? iso, fa: fa.of(iso) ?? iso }; });

/** lowercase, Arabic ي/ك → Persian ی/ک, no diacritics or zero-width joiners */
const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").replace(/ي/g, "ی").replace(/ك/g, "ک").replace(/‌/g, " ").trim();

/** Best matches first: exact code, then names starting with the query, then names containing it */
export function searchCountries(query: string, countries: Country[] = COUNTRIES, limit = 8): Country[] {
  const q = norm(query);
  if (!q) return [];
  const score = (c: Country) => {
    if (q.length === 2 && c.iso.toLowerCase() === q) return 0;
    const names = [norm(c.en), norm(c.fa)];
    if (names.some((n) => n.startsWith(q))) return 1;
    if (names.some((n) => n.split(/\s+/).some((w) => w.startsWith(q)))) return 2;
    if (names.some((n) => n.includes(q))) return 3;
    return 9;
  };
  return countries.map((c) => [c, score(c)] as const).filter(([, s]) => s < 9)
    .sort((a, b) => a[1] - b[1] || a[0].en.localeCompare(b[0].en)).slice(0, limit).map(([c]) => c);
}

const BY_ISO = new Map(COUNTRIES.map((c) => [c.iso, c]));
/** A country's name in the page language, or the code when unknown */
export const countryName = (iso: string, locale: "en" | "fa") => BY_ISO.get(iso)?.[locale] ?? iso;
