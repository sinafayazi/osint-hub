import { AIRCRAFT_CLASSES, type AircraftClass } from "@osint/schema/aircraft";

// Client-safe: one shape for the filter panel, the URL (shareable views) and the API.
export interface FlightFilters {
  hide: AircraftClass[];        // classes switched off in the legend
  mil: boolean;                 // military only
  altMin: number | null; altMax: number | null;   // feet
  spdMin: number | null; spdMax: number | null;   // knots
  country: string[];            // ISO codes
  callsign: string;             // prefix, e.g. "IRA" or "QTR"
  type: string;                 // ICAO type, e.g. "B738"
  ground: boolean;              // include aircraft on the ground (shown by default, like Flightradar24)
  emergency: boolean;           // emergency squawks only
  maxAge: number;               // seconds since last position
}

export const DEFAULT_FILTERS: FlightFilters = {
  hide: ["ground"], mil: false, altMin: null, altMax: null, spdMin: null, spdMax: null,
  country: [], callsign: "", type: "", ground: true, emergency: false, maxAge: 1200,
};

const num = (v: string | null) => (v != null && v !== "" && Number.isFinite(+v) ? +v : null);

export function parseFilters(p: URLSearchParams): FlightFilters {
  const list = (k: string) => (p.get(k) ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  return {
    hide: p.has("hide") ? list("hide").filter((c): c is AircraftClass => (AIRCRAFT_CLASSES as readonly string[]).includes(c)) : DEFAULT_FILTERS.hide,
    mil: p.get("mil") === "1", altMin: num(p.get("altMin")), altMax: num(p.get("altMax")), spdMin: num(p.get("spdMin")), spdMax: num(p.get("spdMax")),
    country: list("country").map((c) => c.toUpperCase()).filter((c) => /^[A-Z]{2}$/.test(c)),
    callsign: (p.get("callsign") ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8),
    type: (p.get("type") ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4),
    ground: p.has("ground") ? p.get("ground") === "1" : DEFAULT_FILTERS.ground, emergency: p.get("emergency") === "1",
    maxAge: Math.min(1200, Math.max(30, num(p.get("maxAge")) ?? DEFAULT_FILTERS.maxAge)),
  };
}

/** Only the values that differ from the defaults, so URLs stay short */
export function filtersToQuery(f: FlightFilters): string {
  const p = new URLSearchParams();
  if (f.hide.join() !== DEFAULT_FILTERS.hide.join()) p.set("hide", f.hide.join(","));
  if (f.mil) p.set("mil", "1");
  for (const k of ["altMin", "altMax", "spdMin", "spdMax"] as const) if (f[k] != null) p.set(k, String(f[k]));
  if (f.country.length) p.set("country", f.country.join(","));
  if (f.callsign) p.set("callsign", f.callsign);
  if (f.type) p.set("type", f.type);
  if (f.ground !== DEFAULT_FILTERS.ground) p.set("ground", f.ground ? "1" : "0");
  if (f.emergency) p.set("emergency", "1");
  if (f.maxAge !== DEFAULT_FILTERS.maxAge) p.set("maxAge", String(f.maxAge));
  return p.toString();
}

export interface Filterable {
  cls: AircraftClass; military: boolean; alt: number | "ground" | null; speed: number | null; country: { iso: string } | null;
  callsign: string; type: string; emergency: boolean; ageSec: number;
}

export function matchesFilters(a: Filterable, f: FlightFilters): boolean {
  if (f.hide.includes(a.cls)) return false;
  if (f.mil && !a.military) return false;
  if (!f.ground && a.alt === "ground") return false;
  const alt = typeof a.alt === "number" ? a.alt : a.alt === "ground" ? 0 : null;
  if (f.altMin != null && (alt == null || alt < f.altMin)) return false;
  if (f.altMax != null && (alt == null || alt > f.altMax)) return false;
  if (f.spdMin != null && (a.speed == null || a.speed < f.spdMin)) return false;
  if (f.spdMax != null && (a.speed == null || a.speed > f.spdMax)) return false;
  if (f.country.length && !(a.country && f.country.includes(a.country.iso))) return false;
  if (f.callsign && !a.callsign.toUpperCase().startsWith(f.callsign)) return false;
  if (f.type && a.type.toUpperCase() !== f.type) return false;
  if (f.emergency && !a.emergency) return false;
  return a.ageSec <= f.maxAge;
}
