import { SHIP_CLASSES, type ShipClass } from "@osint/schema/ais";

// Client-safe: ship filter state, kept in the URL like the flight filters.
export interface ShipFilters {
  hide: ShipClass[];
  country: string[];                       // flag ISO codes
  state: "all" | "moving" | "anchored";
  lenMin: number | null; lenMax: number | null;   // metres
  dest: string;                            // destination text or matched port name contains
}
export const DEFAULT_SHIP_FILTERS: ShipFilters = { hide: [], country: [], state: "all", lenMin: null, lenMax: null, dest: "" };

const num = (v: string | null) => (v != null && v !== "" && Number.isFinite(+v) ? +v : null);

export function parseShipFilters(p: URLSearchParams): ShipFilters {
  const list = (k: string) => (p.get(k) ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  const state = p.get("state");
  return {
    hide: list("hide").filter((c): c is ShipClass => (SHIP_CLASSES as readonly string[]).includes(c)),
    country: list("country").map((c) => c.toUpperCase()).filter((c) => /^[A-Z]{2}$/.test(c)),
    state: state === "moving" || state === "anchored" ? state : "all",
    lenMin: num(p.get("lenMin")), lenMax: num(p.get("lenMax")),
    dest: (p.get("dest") ?? "").slice(0, 40),
  };
}

export function shipFiltersToQuery(f: ShipFilters): string {
  const p = new URLSearchParams();
  if (f.hide.length) p.set("hide", f.hide.join(","));
  if (f.country.length) p.set("country", f.country.join(","));
  if (f.state !== "all") p.set("state", f.state);
  if (f.lenMin != null) p.set("lenMin", String(f.lenMin));
  if (f.lenMax != null) p.set("lenMax", String(f.lenMax));
  if (f.dest) p.set("dest", f.dest);
  return p.toString();
}

export interface ShipFilterable { cls: ShipClass; flag: { iso: string } | null; moored: boolean; length: number | null; destination: string; dest?: { name: string } | null }

export function matchesShipFilters(s: ShipFilterable, f: ShipFilters): boolean {
  if (f.hide.includes(s.cls)) return false;
  if (f.country.length && !(s.flag && f.country.includes(s.flag.iso))) return false;
  if (f.state === "moving" && s.moored) return false;
  if (f.state === "anchored" && !s.moored) return false;
  if (f.lenMin != null && (s.length == null || s.length < f.lenMin)) return false;
  if (f.lenMax != null && (s.length == null || s.length > f.lenMax)) return false;
  if (f.dest) {
    const q = f.dest.toUpperCase();
    if (!s.destination.toUpperCase().includes(q) && !(s.dest?.name.toUpperCase().includes(q))) return false;
  }
  return true;
}
