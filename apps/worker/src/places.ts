import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DATA_DIR } from "@osint/schema/load";
import { unzipFirst } from "./world";

// Worldwide place lookup for English posts: GeoNames towns over 15,000 people (CC BY 4.0, geonames.org)
export type Place = { name: string; lat: number; lon: number; cc: string; pop: number };
const FILE = join(DATA_DIR, "places.tsv");
const LATIN = /^[A-Z][A-Za-z'\- ]{2,30}$/;
const PER_NAME = 3; // same-name towns kept, so a country named in the post can pick the right one
// English news spellings GeoNames lacks → a name it has
const ALIASES: Record<string, string> = { Hodeidah: "Hodeida", Kiev: "Kyiv", Odessa: "Odesa", Sana: "Sanaa", Saida: "Sidon", "Tel-Aviv": "Tel Aviv" };

/** Download GeoNames and write data/places.tsv (run when it should be refreshed; the file is committed) */
export async function buildPlaces(log = console.log) {
  const res = await fetch("https://download.geonames.org/export/dump/cities15000.zip", { signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw new Error(`GeoNames HTTP ${res.status}`);
  const byName = new Map<string, Place[]>();
  const add = (name: string, p: Omit<Place, "name">) => {
    const k = name.toLowerCase(), list = byName.get(k) ?? [];
    if (!list.some((x) => x.lat === p.lat && x.lon === p.lon)) list.push({ ...p, name });
    byName.set(k, list);
  };
  for (const line of unzipFirst(Buffer.from(await res.arrayBuffer())).toString("utf8").split("\n")) {
    const f = line.split("\t");
    if (f.length < 15) continue;
    const p = { lat: Math.round(Number(f[4]) * 1e4) / 1e4, lon: Math.round(Number(f[5]) * 1e4) / 1e4, cc: f[8], pop: Number(f[14]) || 0 };
    const names = new Set([f[1], f[2], ...(p.pop >= 100_000 ? f[3].split(",").filter((n) => n.length >= 4) : [])]);
    for (const n of names) if (LATIN.test(n)) add(n, p);
  }
  for (const [alias, name] of Object.entries(ALIASES)) for (const p of byName.get(name.toLowerCase()) ?? []) add(alias, p);
  const rows = [...byName.values()].flatMap((l) => l.sort((a, b) => b.pop - a.pop).slice(0, PER_NAME))
    .map((p) => `${p.name}\t${p.lat}\t${p.lon}\t${p.cc}\t${p.pop}`).sort();
  writeFileSync(FILE, `# GeoNames cities15000 (CC BY 4.0, geonames.org): name, lat, lon, country, population\n${rows.join("\n")}\n`);
  log(`places: ${byName.size} names`);
}

let index: Map<string, Place[]> | undefined;
function places() {
  if (index) return index;
  index = new Map();
  if (!existsSync(FILE)) return index;
  for (const line of readFileSync(FILE, "utf8").split("\n")) {
    const [name, lat, lon, cc, pop] = line.split("\t");
    if (!pop || name.startsWith("#")) continue;
    const k = name.toLowerCase();
    index.set(k, [...(index.get(k) ?? []), { name, lat: Number(lat), lon: Number(lon), cc, pop: Number(pop) }]);
  }
  for (const list of index.values()) list.sort((a, b) => b.pop - a.pop);
  return index;
}

// countries named in posts: a hint for same-name towns, never a place by themselves
const COUNTRIES: Record<string, string> = {
  ukraine: "UA", russia: "RU", belarus: "BY", israel: "IL", lebanon: "LB", syria: "SY", iraq: "IQ", iran: "IR", yemen: "YE", gaza: "PS",
  "west bank": "PS", palestine: "PS", jordan: "JO", egypt: "EG", "saudi arabia": "SA", saudi: "SA", uae: "AE", emirates: "AE", qatar: "QA",
  bahrain: "BH", kuwait: "KW", oman: "OM", turkey: "TR", türkiye: "TR", sudan: "SD", libya: "LY", somalia: "SO", pakistan: "PK",
  afghanistan: "AF", india: "IN", china: "CN", taiwan: "TW", "north korea": "KP", "south korea": "KR", myanmar: "MM", poland: "PL",
  moldova: "MD", georgia: "GE", armenia: "AM", azerbaijan: "AZ", venezuela: "VE", colombia: "CO", mexico: "MX", ethiopia: "ET",
  congo: "CD", "united states": "US", usa: "US",
};
// capitalised words that are also town names but rarely mean the town in war news
const NOT_PLACES = new Set(["breaking", "update", "video", "photo", "footage", "police", "mobile", "sale", "nice", "split", "march", "may", "most",
  "reading", "bath", "union", "university", "victoria", "of", "the", "this", "that", "today", "tonight", "sunday", "monday", "tuesday",
  "wednesday", "thursday", "friday", "saturday", "june", "july", "august", "april", "president", "minister", "army", "navy", "forces",
  "russian", "ukrainian", "israeli", "iranian", "american", "military", "state", "central", "north", "south", "east", "west", "new",
  "independence", "liberty", "hope", "unity", "progress", "victory", "glory", "patriot", "iron", "dome", "harbor", "harbour", "port"]);
const PREP = /\b(in|near|over|at|outside|around|toward|towards|into|on|from|of)\s*$/i;
const FLAG = /([\u{1F1E6}-\u{1F1FF}])([\u{1F1E6}-\u{1F1FF}])/gu;

/** Countries the text names or flags (ISO codes) */
export function countryHints(text: string): Set<string> {
  const hints = new Set<string>();
  const lower = text.toLowerCase();
  for (const [name, cc] of Object.entries(COUNTRIES)) if (new RegExp(`\\b${name}\\b`, "u").test(lower)) hints.add(cc);
  for (const m of text.matchAll(FLAG)) hints.add(String.fromCharCode(m[1].codePointAt(0)! - 0x1f1e6 + 65, m[2].codePointAt(0)! - 0x1f1e6 + 65));
  return hints;
}

// capitalised words that may sit next to a town without making it part of another name
const BEFORE_OK = new Set(["in", "near", "over", "at", "outside", "around", "toward", "towards", "into", "on", "from", "the", "breaking", "update",
  "urgent", "latest", "northern", "southern", "eastern", "western", "central", "greater", "occupied", "downtown", "video", "footage", "photos"]);
const AFTER_OK = new Set(["oblast", "region", "province", "governorate", "district", "city", "airport", "airbase", "port", "area", "raion", "county", "camp"]);

/**
 * The place a post is about: the first town named near its start, preferring towns after "in/near/over…" and
 * towns in a country the post names. A town inside a longer name ("Lockheed Martin", "Kongsberg Defence") doesn't count.
 * Null when no known town is named.
 */
export function findPlace(text: string, lead = 400): Place | null {
  const head = text.slice(0, lead);
  const hints = countryHints(text);
  const words = [...head.matchAll(/[A-Z][A-Za-z'’\-]+|\d+/g)];
  const adjacent = (a: RegExpMatchArray, b: RegExpMatchArray) => b.index! - (a.index! + a[0].length) === 1 && head[a.index! + a[0].length] === " ";
  const word = (w: RegExpMatchArray) => w[0].replace(/[’']s$/, "").replace(/’/g, "'");
  const found: { place: Place; at: number; prep: boolean; hinted: boolean }[] = [];
  for (let i = 0; i < words.length; i++) {
    for (let len = Math.min(3, words.length - i); len >= 1; len--) {
      const run = words.slice(i, i + len);
      // the words must be adjacent: "Tel Aviv", not "Tel ... Aviv"
      if (run.some((w, j) => j > 0 && !adjacent(run[j - 1], w))) continue;
      const name = run.map(word).join(" ");
      const k = name.toLowerCase();
      if (/^\d/.test(name) || NOT_PLACES.has(k) || k in COUNTRIES) continue;
      const list = places().get(k);
      if (!list) continue;
      const prev = words[i - 1], next = words[i + len];
      // part of a longer proper name, a model number or a possessive company ("Eagle 44", "Albany Engineered")
      if (prev && adjacent(prev, run[0]) && !BEFORE_OK.has(word(prev).toLowerCase())) continue;
      if (next && adjacent(run[len - 1], next) && !AFTER_OK.has(word(next).toLowerCase())) continue;
      const inHint = list.find((p) => hints.has(p.cc));
      const place = inHint ?? list[0];
      // short names collide with ordinary words: only big towns count
      if (name.length < 5 && place.pop < 300_000) continue;
      found.push({ place, at: run[0].index!, prep: PREP.test(head.slice(Math.max(0, run[0].index! - 12), run[0].index!)), hinted: !!inHint });
      i += len - 1;
      break;
    }
  }
  if (!found.length) return null;
  const pick = found.find((f) => f.hinted && f.prep) ?? found.find((f) => f.hinted) ?? found.find((f) => f.prep) ?? found[0];
  return pick.place;
}
