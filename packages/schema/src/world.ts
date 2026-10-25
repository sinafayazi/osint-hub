// World events from GDELT 2.0 (free, every 15 min): conflict and protest events coded from news worldwide.

export const WORLD_KINDS = ["airstrike", "clash", "bombing", "attack", "assassination", "kidnap", "massviolence", "riot", "protest"] as const;
export type WorldKind = (typeof WORLD_KINDS)[number];

export const WORLD_COLOR: Record<WorldKind, string> = {
  airstrike: "#dc2626", clash: "#ef4444", bombing: "#f97316", attack: "#fb923c", assassination: "#be123c",
  kidnap: "#a855f7", massviolence: "#7f1d1d", riot: "#eab308", protest: "#38bdf8",
};

/**
 * CAMEO event code → our kind; null for everything that isn't conflict or protest.
 * The broad codes are left out: 190 ("use military force", unspecified) and 192 ("occupy") are mostly
 * metaphors in sports, business and property news, and 180/182/1821 are everyday crime.
 */
export function gdeltKind(code: string): WorldKind | null {
  if (["190", "192", "180", "182", "1821"].includes(code)) return null;
  if (code.startsWith("145")) return "riot";
  if (code.startsWith("14")) return "protest";
  if (code.startsWith("183")) return "bombing";
  if (code.startsWith("185") || code.startsWith("186")) return "assassination";
  if (code.startsWith("181")) return "kidnap";
  if (code.startsWith("18")) return "attack";
  if (code.startsWith("195")) return "airstrike";
  if (code.startsWith("19")) return "clash";
  if (code.startsWith("20")) return "massviolence";
  return null;
}

export interface WorldRow {
  day: string; kind: WorldKind; code: string; lat: number; lon: number; place: string; country: string;
  actor1: string; actor2: string; mentions: number; sources: number; articles: number; url: string; precise: boolean;
}

// GDELT 2.0 export columns (0-based)
const C = { day: 1, actor1: 6, group1: 8, type1: 12, actor2: 16, group2: 18, type2: 22, code: 26, mentions: 31, sources: 32, articles: 33, geoType: 51, place: 52, country: 53, lat: 56, lon: 57, url: 60 };

/** One tab-separated GDELT export line → a conflict/protest event with a usable place, or null */
export function parseGdelt(cols: string[]): WorldRow | null {
  const kind = gdeltKind(cols[C.code] ?? "");
  if (!kind) return null;
  // "small arms" and "abduct" are mostly police, crime and figures of speech; they count when an armed group is involved
  const armed = ["MIL", "REB", "INS", "SEP", "UAF", "SPY"].some((t) => cols[C.type1] === t || cols[C.type2] === t) || !!cols[C.group1] || !!cols[C.group2];
  if ((cols[C.code].startsWith("193") || cols[C.code].startsWith("181")) && !armed) return null;
  const geoType = Number(cols[C.geoType]), lat = Number(cols[C.lat]), lon = Number(cols[C.lon]);
  // type 1 = a whole country (its centre point): too vague to put on a map
  if (!(geoType >= 2) || !cols[C.lat] || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const d = cols[C.day];
  return {
    day: `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`, kind, code: cols[C.code], lat, lon,
    place: cols[C.place], country: cols[C.country], actor1: cols[C.actor1] ?? "", actor2: cols[C.actor2] ?? "",
    mentions: Number(cols[C.mentions]) || 0, sources: Number(cols[C.sources]) || 0, articles: Number(cols[C.articles]) || 0,
    url: cols[C.url] ?? "", precise: geoType === 3 || geoType === 4,
  };
}

/** A readable headline from a news URL's slug ("…/2026/10/21/man-shot-lincoln-heights/" → "Man shot lincoln heights"), else the site name */
export function titleFromUrl(url: string): string {
  let u: URL;
  try { u = new URL(url); } catch { return url; }
  const parts = u.pathname.split("/").map((p) => decodeURIComponent(p).replace(/\.(html?|php|aspx?)$/i, "")).filter(Boolean);
  // real words only: IDs like "bd91a47e" or "a1b2" mix letters and digits; years and counts are plain numbers
  const words = (s: string) => s.split(/[-_+]+/).filter((w) => /^\p{L}+$/u.test(w) || /^\d{1,4}$/.test(w));
  const isTitle = (s: string) => { const w = words(s); return w.length >= 3 && w.length === s.split(/[-_+]+/).filter(Boolean).length; };
  const slug = [...parts].reverse().find(isTitle);
  if (!slug) return u.hostname.replace(/^www\./, "");
  const t = words(slug).join(" ");
  return t.charAt(0).toUpperCase() + t.slice(1);
}
