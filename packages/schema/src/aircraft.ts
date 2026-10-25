// Client-safe aircraft helpers: class for the icon, registered country, squawk meaning.

/** GPS jamming grid: half-degree cells, keyed by their south-west corner */
export const JAM_CELL_DEG = 0.5;
export const jamCell = (lat: number, lon: number) =>
  `${Math.floor(lat / JAM_CELL_DEG) * JAM_CELL_DEG},${Math.floor(lon / JAM_CELL_DEG) * JAM_CELL_DEG}`;
/** NIC (navigation integrity) below 7 means the aircraft's GPS position is degraded: the gpsjam.org method */
export const gpsDegraded = (nic: number) => nic < 7;

export const AIRCRAFT_CLASSES = ["fighter", "tanker", "transport", "awacs", "drone", "heli", "wide", "narrow", "bizjet", "turboprop", "light", "ground"] as const;
export type AircraftClass = (typeof AIRCRAFT_CLASSES)[number];

/** [name, engine description e.g. "L2J", weight class L/M/H] from the ICAO type table */
export type TypeInfo = [string, string, string];

const set = (s: string) => new Set(s.split(" "));
const FIGHTER = set("M339 MB39 F16 F15 F15E F18 F18H F18S F22 F35 F14 F4 F5 EUFI RFAL TOR GRIF M2000 MIR2 SU24 SU25 SU27 SU30 SU33 SU34 SU35 SU57 MG29 MIG29 MG31 MIG31 J10 J11 J20 JF17 A10 AV8B HAWK T38 M346 L39 ALJE K8 T50 FA50 HUNT A4 AMX");
const TANKER = set("K35R K35E K35T KC10 KC2 KC46 A310MRTT IL78 KC30 KC39 C135");
const TRANSPORT = set("C17 C5 C5M C130 C30J A400 IL76 C295 CN35 C27J Y20 Y8 Y9 AN12 AN22 AN124 A124 AN26 AN32 C2 C160 KC390 C390 V22 CV22");
const AWACS = set("E3TF E3CF E2 E2C E2D E6 E7 E737 E8 R135 RC135 P8 P3 U2 Q4 E390 A50 SB39 GLEX6 G550 E190E");
const DRONE = set("Q9 Q1 Q4 MQ9 MQ1 RQ4 HRON HERN TB2 TB3 SHAH ORBT WK45 Q25 MQ4 GBAT");
const BIZJET = /^(GA[5-8]C|E550|E545|E35L|GLF|GLEX|GL5T|GL7T|FA|F2TH|F900|C25|C5\d\d|C6\d\d|C7\d\d|C68A|LJ|CL30|CL35|CL60|E55P|E50P|PC24|HDJT|PRM1|H25|BE40|G150|G280|GALX|ASTR)/;
const MILITARY_WIDEBODY_TANKER = set("B762 B763 A332 A339 KC46");

/** Pick the silhouette class. Order matters: roles first, then engine type, then size. */
export function classifyAircraft(a: { type?: string; category?: string; military?: boolean; info?: TypeInfo | null }): AircraftClass {
  const t = (a.type ?? "").toUpperCase(), cat = a.category ?? "", desc = a.info?.[1] ?? "", wtc = a.info?.[2] ?? "";
  if (t === "TWR" || t === "GND" || /^C[1-3]$/.test(cat) || desc.startsWith("T0")) return "ground";
  if (DRONE.has(t) || cat === "B6" || /\b(drone|UAV)\b|\b[MR]Q-\d/i.test(a.info?.[0] ?? "")) return "drone";
  if (desc.startsWith("H") || desc.startsWith("G") || cat === "A7") return "heli";
  if (AWACS.has(t)) return "awacs";
  if (TANKER.has(t) || (a.military && MILITARY_WIDEBODY_TANKER.has(t))) return "tanker";
  const engine = desc[2];
  // "high performance" category only means fighter for jets (propeller trainers report it too)
  if (FIGHTER.has(t) || (cat === "A6" && engine !== "T" && engine !== "P")) return "fighter";
  if (TRANSPORT.has(t)) return "transport";
  if (BIZJET.test(t)) return "bizjet";
  if (engine === "J") return wtc === "H" || wtc === "J" ? "wide" : wtc === "L" ? "bizjet" : "narrow";
  if (engine === "T") return "turboprop";
  if (engine === "P" || engine === "E") return "light";
  // no type info: fall back to the ADS-B size category
  return cat === "A5" || cat === "A4" ? "wide" : cat === "A3" ? "narrow" : cat === "A2" ? "bizjet" : cat === "A1" ? "light" : "narrow";
}

// ICAO 24-bit address blocks (Annex 10, Vol III) for the countries most relevant here
const BLOCKS: [number, number, string, string][] = ([
  ["A00000", "AFFFFF", "US", "United States"], ["C00000", "C3FFFF", "CA", "Canada"], ["0D0000", "0D7FFF", "MX", "Mexico"],
  ["E40000", "E7FFFF", "BR", "Brazil"], ["E00000", "E3FFFF", "AR", "Argentina"], ["C80000", "C87FFF", "NZ", "New Zealand"],
  ["100000", "1FFFFF", "RU", "Russia"], ["300000", "33FFFF", "IT", "Italy"], ["340000", "37FFFF", "ES", "Spain"],
  ["380000", "3BFFFF", "FR", "France"], ["3C0000", "3FFFFF", "DE", "Germany"], ["400000", "43FFFF", "GB", "United Kingdom"],
  ["440000", "447FFF", "AT", "Austria"], ["448000", "44FFFF", "BE", "Belgium"], ["450000", "457FFF", "BG", "Bulgaria"],
  ["458000", "45FFFF", "DK", "Denmark"], ["460000", "467FFF", "FI", "Finland"], ["468000", "46FFFF", "GR", "Greece"],
  ["470000", "477FFF", "HU", "Hungary"], ["478000", "47FFFF", "NO", "Norway"], ["480000", "487FFF", "NL", "Netherlands"],
  ["488000", "48FFFF", "PL", "Poland"], ["490000", "497FFF", "PT", "Portugal"], ["498000", "49FFFF", "CZ", "Czechia"],
  ["4A0000", "4A7FFF", "RO", "Romania"], ["4A8000", "4AFFFF", "SE", "Sweden"], ["4B0000", "4B7FFF", "CH", "Switzerland"],
  ["4B8000", "4BFFFF", "TR", "Türkiye"], ["4C0000", "4C7FFF", "RS", "Serbia"], ["4C8000", "4C83FF", "CY", "Cyprus"],
  ["4CA000", "4CAFFF", "IE", "Ireland"], ["508000", "50FFFF", "UA", "Ukraine"], ["510000", "5103FF", "BY", "Belarus"],
  ["600000", "6003FF", "AM", "Armenia"], ["600800", "600BFF", "AZ", "Azerbaijan"], ["514000", "5143FF", "GE", "Georgia"],
  ["683000", "6833FF", "KZ", "Kazakhstan"], ["601800", "601BFF", "TM", "Turkmenistan"], ["507C00", "507FFF", "UZ", "Uzbekistan"],
  ["010000", "017FFF", "EG", "Egypt"], ["018000", "01FFFF", "LY", "Libya"], ["0A0000", "0A7FFF", "DZ", "Algeria"],
  ["020000", "027FFF", "MA", "Morocco"], ["008000", "00FFFF", "ZA", "South Africa"], ["07C000", "07CFFF", "SD", "Sudan"],
  ["06A000", "06AFFF", "QA", "Qatar"], ["700000", "700FFF", "AF", "Afghanistan"], ["706000", "706FFF", "KW", "Kuwait"],
  ["70C000", "70C3FF", "OM", "Oman"], ["710000", "717FFF", "SA", "Saudi Arabia"], ["718000", "71FFFF", "KR", "South Korea"],
  ["720000", "727FFF", "KP", "North Korea"], ["728000", "72FFFF", "IQ", "Iraq"], ["730000", "737FFF", "IR", "Iran"],
  ["738000", "73FFFF", "IL", "Israel"], ["740000", "747FFF", "JO", "Jordan"], ["748000", "74FFFF", "LB", "Lebanon"],
  ["750000", "757FFF", "MY", "Malaysia"], ["758000", "75FFFF", "PH", "Philippines"], ["760000", "767FFF", "PK", "Pakistan"],
  ["768000", "76FFFF", "SG", "Singapore"], ["778000", "77FFFF", "SY", "Syria"], ["780000", "7BFFFF", "CN", "China"],
  ["7C0000", "7FFFFF", "AU", "Australia"], ["800000", "83FFFF", "IN", "India"], ["840000", "87FFFF", "JP", "Japan"],
  ["880000", "887FFF", "TH", "Thailand"], ["888000", "88FFFF", "VN", "Vietnam"], ["890000", "890FFF", "YE", "Yemen"],
  ["894000", "894FFF", "BH", "Bahrain"], ["896000", "896FFF", "AE", "UAE"], ["899000", "8993FF", "TW", "Taiwan"],
  ["8A0000", "8A7FFF", "ID", "Indonesia"],
] as const).map(([a, b, iso, name]) => [parseInt(a, 16), parseInt(b, 16), iso, name]);

/** Country the aircraft is registered in, from its ICAO hex address */
export function icaoCountry(hex: string): { iso: string; name: string } | null {
  const v = parseInt(hex, 16);
  if (!Number.isFinite(v)) return null;
  const b = BLOCKS.find(([lo, hi]) => v >= lo && v <= hi);
  return b ? { iso: b[2], name: b[3] } : null;
}

const SQUAWK: Record<string, [string, string, boolean]> = {
  "7500": ["Hijack", "هواپیماربایی", true], "7600": ["Radio failure", "قطع ارتباط رادیویی", true], "7700": ["General emergency", "وضعیت اضطراری", true],
  "7400": ["Drone lost link", "قطع ارتباط پهپاد", true], "7000": ["VFR (Europe)", "پرواز دیداری (اروپا)", false], "1200": ["VFR (US)", "پرواز دیداری (آمریکا)", false],
  "2000": ["No code assigned yet", "هنوز کد نگرفته", false], "1000": ["IFR, Mode S", "پرواز با دستگاه، مود S", false],
};
export function squawkMeaning(code: string): { en: string; fa: string; emergency: boolean } | null {
  const s = SQUAWK[code];
  return s ? { en: s[0], fa: s[1], emergency: s[2] } : null;
}

/** Altitude colour band for civil aircraft (feet) */
export function altitudeColor(alt: number | "ground" | null): string {
  if (alt === "ground" || alt == null) return "#94a3b8";
  const stops: [number, string][] = [[0, "#22c55e"], [2000, "#84cc16"], [10000, "#06b6d4"], [20000, "#3b82f6"], [30000, "#6366f1"], [40000, "#a855f7"]];
  return [...stops].reverse().find(([a]) => alt >= a)?.[1] ?? "#22c55e";
}

/** Transponders pad empty callsigns with "@" or spaces */
export const cleanCallsign = (c: string | null | undefined) => (c ?? "").replace(/@/g, "").trim();

/**
 * Dead reckoning: where an aircraft probably is now, flying its last track at its last ground speed.
 * Used for aircraft that left receiver coverage (common over Iran), like Flightradar24's "estimated" mode.
 */
export function extrapolate(lat: number, lon: number, trackDeg: number, speedKt: number, seconds: number) {
  const R = 3440.065; // Earth radius in nautical miles
  const d = (speedKt * seconds) / 3600 / R, t = (trackDeg * Math.PI) / 180;
  const p1 = (lat * Math.PI) / 180, l1 = (lon * Math.PI) / 180;
  const p2 = Math.asin(Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(t));
  const l2 = l1 + Math.atan2(Math.sin(t) * Math.sin(d) * Math.cos(p1), Math.cos(d) - Math.sin(p1) * Math.sin(p2));
  return { lat: (p2 * 180) / Math.PI, lon: ((((l2 * 180) / Math.PI + 540) % 360) - 180) };
}

/** Points along the current heading at the given minutes ahead (straight great-circle line, an estimate only) */
export function projectAhead(lat: number, lon: number, trackDeg: number, speedKt: number, minutes: number[]) {
  return minutes.map((m) => ({ minutes: m, ...extrapolate(lat, lon, trackDeg, speedKt, m * 60) }));
}
