import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DATA_DIR } from "@osint/schema/load";

interface Place { en: string; fa: string | null; alt: string[]; province: string; lat: number; lon: number; pop: number }
interface Gazetteer { provinces: { en: string; fa: string; lat: number; lon: number }[]; cities: Place[] }

const gz: Gazetteer = JSON.parse(readFileSync(join(DATA_DIR, "gazetteer/iran.json"), "utf8"));
export const PROVINCES = gz.provinces.map((p) => p.en) as [string, ...string[]];

/** Fold diacritics, Arabic/Persian letter variants and spacing so "Kermānshāh", "kermanshah" and "کرمانشاه" compare equal */
export function fold(s: string) {
  return s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/[يى]/g, "ی").replace(/ك/g, "ک").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه")
    .replace(/[\s\-‌'`’]/g, "").replace(/^(shahr|shahrestan)/, "");
}

const byName = new Map<string, Place[]>();
for (const c of gz.cities) {
  for (const n of [c.en, c.fa, ...c.alt]) {
    if (!n) continue;
    const k = fold(n);
    const list = byName.get(k) ?? [];
    if (!list.includes(c)) list.push(c);
    byName.set(k, list);
  }
}

export type Precision = "city" | "province" | "country";
export interface Located { lat: number; lon: number; precision: Precision; province: string | null; city: string | null; at?: number }

const IRAN_CENTER = { lat: 32.4, lon: 53.7 };

/** Resolve a city/province pair to coordinates; falls back to the province capital, then Iran's centre. */
export function locate(city: string | null | undefined, province: string | null | undefined): Located {
  const prov = gz.provinces.find((p) => p.en === province) ?? null;
  for (const name of [city].filter(Boolean) as string[]) {
    const hits = byName.get(fold(name)) ?? [];
    // prefer a match inside the stated province, then the most populous
    const hit = hits.find((h) => h.province === prov?.en) ?? (prov ? undefined : hits.sort((a, b) => b.pop - a.pop)[0]);
    if (hit) return { lat: hit.lat, lon: hit.lon, precision: "city", province: hit.province, city: hit.en };
  }
  if (prov) return { lat: prov.lat, lon: prov.lon, precision: "province", province: prov.en, city: null };
  return { ...IRAN_CENTER, precision: "country", province: null, city: null };
}

// ---- place spotting in free text (used by the keyword extractor) ----

// words that are also place names but usually mean something else in news text
const STOP = new Set(["نور", "بهار", "سراب", "شهریار", "امید", "بندر", "فارس", "مرکزی", "گلستان", "nur", "bahar", "sarab", "shahriar", "fars", "markazi", "golestan", "iran"]);
// phrases that contain a place name but don't refer to an event location
const NOISE = /خلیج[\s\u200c]*فارس|خبرگزاری[\s\u200c]*فارس|قرارگاه[\s\u200c]*مرکزی|بانک[\s\u200c]*مرکزی|Persian Gulf|Fars news|Central Bank/giu;

interface Name { re: RegExp; city: Place | null; province: string }
const names: Name[] = [];
const isArabicScript = (n: string) => /[\u0600-\u06FF]/.test(n);
const esc = (n: string) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "[\\s\\u200c]+");
const add = (n: string | null, city: Place | null, province: string) => {
  if (!n || n.length < 3 || STOP.has(n.toLowerCase())) return;
  names.push({ re: new RegExp(`(?<![\\p{L}])${esc(n)}(?![\\p{L}])`, isArabicScript(n) ? "u" : "iu"), city, province });
};
for (const p of gz.provinces) { add(p.en, null, p.en); add(p.fa, null, p.en); }
for (const c of gz.cities) {
  if (c.pop < 20000) continue;
  add(c.en, c, c.province);
  for (const n of [c.fa, ...c.alt]) if (n && isArabicScript(n)) add(n, c, c.province);
}

/** Every distinct Iranian place named in `text`; a city wins over its own province. */
export function findPlaces(text: string): Located[] {
  const clean = text.replace(NOISE, " ");
  const cities = new Map<string, Located>(), provinces = new Map<string, Located>();
  for (const n of names) {
    const m = n.re.exec(clean);
    if (!m) continue;
    const at = m.index; // position of the first mention, for "which place comes first" checks
    if (n.city) {
      const prev = cities.get(n.city.en);
      if (!prev || at < prev.at!) cities.set(n.city.en, { lat: n.city.lat, lon: n.city.lon, precision: "city", province: n.province, city: n.city.en, at });
    } else {
      const prev = provinces.get(n.province);
      if (!prev || at < prev.at!) provinces.set(n.province, { ...locate(null, n.province), at });
    }
  }
  const coveredProvinces = new Set([...cities.values()].map((c) => c.province));
  return [...cities.values(), ...[...provinces.values()].filter((p) => !coveredProvinces.has(p.province))];
}
