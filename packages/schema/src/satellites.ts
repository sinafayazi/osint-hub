// Satellites: categories, owner countries, and the parsing shared by the worker (CelesTrak / SatNOGS) and the site.

export const SAT_CATEGORIES = ["station", "military", "imaging", "navigation", "weather", "starlink", "oneweb", "other"] as const;
export type SatCategory = (typeof SAT_CATEGORIES)[number];

export const SAT_COLOR: Record<SatCategory, string> = {
  station: "#facc15", military: "#f97316", imaging: "#22c55e", navigation: "#38bdf8",
  weather: "#a78bfa", starlink: "#64748b", oneweb: "#64748b", other: "#cbd5e1",
};

/** CelesTrak groups that decide a category, most specific first */
export const SAT_GROUPS: [group: string, cat: SatCategory][] = [
  ["stations", "station"], ["military", "military"], ["resource", "imaging"], ["gnss", "navigation"], ["weather", "weather"],
];

export function satCategory(name: string, groups: Set<string>): SatCategory {
  for (const [g, c] of SAT_GROUPS) if (groups.has(g)) return c;
  const n = name.toUpperCase();
  if (n.startsWith("STARLINK")) return "starlink";
  if (n.startsWith("ONEWEB")) return "oneweb";
  if (/GLONASS|^NAVSTAR|^GPS |GALILEO|BEIDOU|^IRNSS|^QZS/.test(n)) return "navigation";
  if (n.startsWith("ISS ") || n.startsWith("CSS ") || n.startsWith("TIANHE")) return "station";
  // US reconnaissance launches are named "USA nnn" and NRO missions "NROL"
  if (/^(USA \d|NROL|COSMOS 2[45]\d\d|YAOGAN|OFEQ|NOOR)/.test(n)) return "military";
  return "other";
}

// CelesTrak SATCAT owner codes → ISO country (for flags); international bodies are left out
const OWNER_ISO: Record<string, string> = {
  US: "US", PRC: "CN", CIS: "RU", IRAN: "IR", ISRA: "IL", FR: "FR", UK: "GB", IND: "IN", JPN: "JP", GER: "DE", IT: "IT",
  SPN: "ES", CA: "CA", SKOR: "KR", NKOR: "KP", TURK: "TR", UAE: "AE", SAUD: "SA", PAKI: "PK", BRAZ: "BR", AUS: "AU",
  NETH: "NL", SWED: "SE", NOR: "NO", FIN: "FI", ARGN: "AR", MEX: "MX", INDO: "ID", TWN: "TW", EGYP: "EG", QAT: "QA",
  AZER: "AZ", KAZ: "KZ", UKR: "UA", BELA: "BY", VTNM: "VN", THAI: "TH", SING: "SG", MALA: "MY", NIG: "NG", ALG: "DZ",
  LUXE: "LU", IRAQ: "IQ", JOR: "JO", KUW: "KW", OMAN: "OM", BAHR: "BH", POL: "PL", CHLE: "CL", PER: "PE", SAFR: "ZA",
};
export const ownerIso = (owner: string | null | undefined) => (owner ? OWNER_ISO[owner] ?? null : null);

// Iranian satellites by name, for when the catalogue (owner) isn't available
const IRAN_NAMES = /^(NOOR|KHAYYAM|PARS|NAHID|SORAYA|HODHOD|KOWSAR|ZAFAR|TOLOU|CHAMRAN|MAHDA|KAYHAN|HATEF|OMID|RASAD|NAVID|ZOHREH)\b/i;
export const ownerOf = (owner: string | null | undefined, name: string) => owner ?? (IRAN_NAMES.test(name) ? "IRAN" : null);

export interface Tle { name: string; norad: number; tle1: string; tle2: string }

/** Parse a 3-line TLE file ("name / line 1 / line 2", repeated); names may carry a "0 " prefix (SatNOGS) */
export function parseTle(text: string): Tle[] {
  const lines = text.split(/\r?\n/).map((l) => l.trimEnd()).filter(Boolean);
  const out: Tle[] = [];
  for (let i = 0; i + 2 < lines.length; ) {
    const [a, b, c] = [lines[i], lines[i + 1], lines[i + 2]];
    if (b?.startsWith("1 ") && c?.startsWith("2 ")) {
      out.push({ name: a.replace(/^0 /, "").trim(), norad: Number(b.slice(2, 7)), tle1: b, tle2: c });
      i += 3;
    } else i++;
  }
  return out;
}
