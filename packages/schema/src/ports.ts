// Match AIS "destination" text to a port. AIS destinations are free text typed by the crew:
// UN/LOCODEs ("AEJEA"), "from>to" pairs, abbreviations ("B.ABBAS") or names.

export interface Port { code: string | null; name: string; country: string; lat: number; lon: number }

// Major ports around Iran with exact positions and the spellings crews actually use.
// UN/LOCODE (loaded at runtime) covers the rest, but lacks coordinates for several of these.
const GULF: (Port & { aliases: string[] })[] = [
  { code: "IRBND", name: "Bandar Abbas (Shahid Rajaee)", country: "IR", lat: 27.10, lon: 56.06, aliases: ["BANDAR ABBAS", "BANDARABBAS", "B ABBAS", "BND ABBAS", "SHAHID RAJAEE", "SHAHID RAJAEI", "RAJAEE", "ABBAS"] },
  { code: "IRBKM", name: "Bandar Imam Khomeini", country: "IR", lat: 30.43, lon: 49.08, aliases: ["BANDAR IMAM KHOMEINI", "IMAM KHOMEINI", "BIK", "B I KHOMEINI", "BANDAR KHOMEINI"] },
  { code: "IRKHK", name: "Kharg Island", country: "IR", lat: 29.24, lon: 50.31, aliases: ["KHARG", "KHARK", "KHARG ISLAND", "KHARK ISLAND"] },
  { code: "IRBUZ", name: "Bushehr", country: "IR", lat: 28.97, lon: 50.84, aliases: ["BUSHEHR", "BUSHIRE"] },
  { code: "IRZBR", name: "Chabahar", country: "IR", lat: 25.29, lon: 60.62, aliases: ["CHABAHAR", "SHAHID BEHESHTI"] },
  { code: null, name: "Assaluyeh (Pars)", country: "IR", lat: 27.47, lon: 52.61, aliases: ["ASSALUYEH", "ASALUYEH", "ASALOUYEH", "PARS", "SOUTH PARS"] },
  { code: null, name: "Qeshm", country: "IR", lat: 26.95, lon: 56.27, aliases: ["QESHM"] },
  { code: null, name: "Bandar Lengeh", country: "IR", lat: 26.56, lon: 54.88, aliases: ["BANDAR LENGEH", "LENGEH", "LINGEH"] },
  { code: null, name: "Jask", country: "IR", lat: 25.64, lon: 57.77, aliases: ["JASK"] },
  { code: null, name: "Lavan Island", country: "IR", lat: 26.81, lon: 53.36, aliases: ["LAVAN"] },
  { code: "AEJEA", name: "Jebel Ali", country: "AE", lat: 25.01, lon: 55.06, aliases: ["JEBEL ALI", "JEBELALI", "J ALI", "JABAL ALI"] },
  { code: "AEDXB", name: "Dubai (Port Rashid)", country: "AE", lat: 25.27, lon: 55.27, aliases: ["DUBAI", "PORT RASHID", "RASHID"] },
  { code: "AEFJR", name: "Fujairah", country: "AE", lat: 25.12, lon: 56.35, aliases: ["FUJAIRAH", "FUJ", "FUJAIRA", "AL FUJAYRAH"] },
  { code: "AEKLF", name: "Khor Fakkan", country: "AE", lat: 25.35, lon: 56.36, aliases: ["KHOR FAKKAN", "KHORFAKKAN", "KHOR FAKAN"] },
  { code: "AESHJ", name: "Sharjah (Port Khalid)", country: "AE", lat: 25.36, lon: 55.38, aliases: ["SHARJAH", "PORT KHALID"] },
  { code: "AEKHL", name: "Khalifa Port (Abu Dhabi)", country: "AE", lat: 24.81, lon: 54.65, aliases: ["KHALIFA PORT", "KHALIFA", "ABU DHABI", "ABUDHABI"] },
  { code: "AERUW", name: "Ruwais", country: "AE", lat: 24.11, lon: 52.73, aliases: ["RUWAIS"] },
  { code: "OMSOH", name: "Sohar", country: "OM", lat: 24.53, lon: 56.63, aliases: ["SOHAR", "SUHAR"] },
  { code: "OMMCT", name: "Muscat (Sultan Qaboos)", country: "OM", lat: 23.63, lon: 58.57, aliases: ["MUSCAT", "SULTAN QABOOS", "MINA QABOOS"] },
  { code: "OMSLL", name: "Salalah", country: "OM", lat: 16.94, lon: 54.00, aliases: ["SALALAH"] },
  { code: "OMDQM", name: "Duqm", country: "OM", lat: 19.67, lon: 57.70, aliases: ["DUQM"] },
  { code: "QAHMD", name: "Hamad Port (Doha)", country: "QA", lat: 25.01, lon: 51.61, aliases: ["HAMAD", "HAMAD PORT", "DOHA"] },
  { code: "QARLF", name: "Ras Laffan", country: "QA", lat: 25.91, lon: 51.58, aliases: ["RAS LAFFAN", "RASLAFFAN"] },
  { code: "SARTA", name: "Ras Tanura", country: "SA", lat: 26.64, lon: 50.16, aliases: ["RAS TANURA", "RASTANURA"] },
  { code: "SADMM", name: "Dammam (King Abdulaziz)", country: "SA", lat: 26.50, lon: 50.21, aliases: ["DAMMAM", "KING ABDULAZIZ"] },
  { code: "SAJUB", name: "Jubail", country: "SA", lat: 27.03, lon: 49.66, aliases: ["JUBAIL", "AL JUBAIL"] },
  { code: "SAJED", name: "Jeddah", country: "SA", lat: 21.47, lon: 39.17, aliases: ["JEDDAH", "JIDDAH"] },
  { code: "KWSWK", name: "Shuwaikh", country: "KW", lat: 29.35, lon: 47.93, aliases: ["SHUWAIKH", "KUWAIT"] },
  { code: "KWMEA", name: "Mina al Ahmadi", country: "KW", lat: 29.07, lon: 48.16, aliases: ["MINA AL AHMADI", "AHMADI", "MINA AHMADI"] },
  { code: "IQUQR", name: "Umm Qasr", country: "IQ", lat: 30.03, lon: 47.94, aliases: ["UMM QASR", "UMMQASR", "UM QASR"] },
  { code: "IQBSR", name: "Basrah Oil Terminal", country: "IQ", lat: 29.68, lon: 48.81, aliases: ["BASRAH", "BASRA", "BASRAH OIL TERMINAL", "ABOT"] },
  { code: "BHKBS", name: "Khalifa Bin Salman (Bahrain)", country: "BH", lat: 26.20, lon: 50.71, aliases: ["BAHRAIN", "KHALIFA BIN SALMAN", "KBSP"] },
  { code: "PKKHI", name: "Karachi", country: "PK", lat: 24.84, lon: 66.98, aliases: ["KARACHI"] },
  { code: "PKGWD", name: "Gwadar", country: "PK", lat: 25.11, lon: 62.33, aliases: ["GWADAR"] },
  { code: "INMUN", name: "Mundra", country: "IN", lat: 22.74, lon: 69.70, aliases: ["MUNDRA"] },
  { code: "INNSA", name: "Nhava Sheva", country: "IN", lat: 18.95, lon: 72.95, aliases: ["NHAVA SHEVA", "JNPT", "NHAVASHEVA"] },
];

/** Uppercase letters/digits only, words separated by single spaces */
export const normPort = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();

// destinations that are instructions, not places
const NOT_A_PORT = /^(FOR ORDERS?|ORDERS?|OPL|TBA|TBN|N A|NONE|UNKNOWN|FISHING|PATROL|SEA|OFFSHORE|ANCHORAGE)$/;

const byAlias = new Map<string, Port>();
for (const p of GULF) for (const a of [p.name, ...p.aliases]) { byAlias.set(normPort(a), p); byAlias.set(normPort(a).replace(/ /g, ""), p); }
const byCode = new Map(GULF.filter((p) => p.code).map((p) => [p.code!, p] as [string, Port]));

/** `extra` = UN/LOCODE ports from the database: lookups by code and by normalised name */
export function matchPort(destination: string | null | undefined, extra?: { byCode: Map<string, Port>; byName: Map<string, Port> }): Port | null {
  if (!destination) return null;
  // "AEJEA>IRBND" or "FROM X TO Y": the part after the arrow / TO is the destination
  const raw = destination.toUpperCase().split(/>|=>|-->| TO /).pop()!;
  const d = normPort(raw);
  if (!d || NOT_A_PORT.test(d)) return null;
  const compact = d.replace(/ /g, "");
  if (/^[A-Z]{2}[A-Z0-9]{3}$/.test(compact)) {
    const hit = byCode.get(compact) ?? extra?.byCode.get(compact);
    if (hit) return hit;
  }
  const lookup = (t: string) => byAlias.get(t) ?? byAlias.get(t.replace(/ /g, "")) ?? extra?.byName.get(t) ?? extra?.byName.get(t.replace(/ /g, "")) ?? null;
  // crews append words ("FUJAIRAH ANCH", "KHARG IS"): retry without trailing words, never below one 4+ letter word
  const words = d.split(" ");
  for (let n = words.length; n >= 1; n--) {
    const t = words.slice(0, n).join(" ");
    if (n === 1 && t.length < 4) break;
    const hit = lookup(t);
    if (hit) return hit;
  }
  return null;
}

/** "2711N 05616E" (UN/LOCODE) → { lat, lon } */
export function parseLocodeCoords(s: string): { lat: number; lon: number } | null {
  const m = s.match(/^(\d{2})(\d{2})([NS])\s+(\d{3})(\d{2})([EW])$/);
  if (!m) return null;
  const lat = (+m[1] + +m[2] / 60) * (m[3] === "S" ? -1 : 1), lon = (+m[4] + +m[5] / 60) * (m[6] === "W" ? -1 : 1);
  return { lat: Math.round(lat * 1e4) / 1e4, lon: Math.round(lon * 1e4) / 1e4 };
}

/** Great-circle distance in km */
export function distanceKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}
