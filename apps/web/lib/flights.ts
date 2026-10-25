import "server-only";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DATA_DIR } from "@osint/schema/load";
import { cached } from "./cache";
import type { LiveAircraftRow } from "@osint/db";
import { matchesFilters, type FlightFilters } from "./flightFilters";
import { classifyAircraft, icaoCountry, cleanCallsign, extrapolate, type AircraftClass, type TypeInfo } from "@osint/schema/aircraft";

// ICAO type table downloaded by the worker (pnpm aircraft-types); without it we fall back to ADS-B categories
let types: Record<string, TypeInfo> | undefined;
function typeInfo(t?: string): TypeInfo | null {
  if (!types) { try { types = JSON.parse(readFileSync(join(DATA_DIR, "aircraft/types.json"), "utf8")); } catch { types = {}; } }
  return (t && types![t]) || null;
}

// adsb.lol: community ADS-B network, unfiltered (military included), free and keyless.
const BASE = "https://api.adsb.lol/v2";
const UA = "osint-hub (+https://github.com/)";

interface RawAircraft {
  hex: string; type?: string; flight?: string; r?: string; t?: string; desc?: string; ownOp?: string; dbFlags?: number; category?: string;
  alt_baro?: number | "ground"; alt_geom?: number; baro_rate?: number; geom_rate?: number; gs?: number; ias?: number; tas?: number; mach?: number;
  track?: number; true_heading?: number; mag_heading?: number; nav_altitude_mcp?: number; wd?: number; ws?: number; oat?: number;
  squawk?: string; emergency?: string; lat?: number; lon?: number; rr_lat?: number; rr_lon?: number; seen?: number; seen_pos?: number;
}

export interface Aircraft {
  hex: string; callsign: string; reg: string; type: string; desc: string; operator: string;
  military: boolean; alt: number | "ground" | null; speed: number | null; heading: number;
  squawk: string; emergency: boolean; lat: number; lon: number; approx: boolean; seen: number;
  cls: AircraftClass; wtc: string; engines: string; country: { iso: string; name: string } | null; category: string;
  altGeom: number | null; vrate: number | null; ias: number | null; tas: number | null; mach: number | null; navAlt: number | null;
  wind: { dir: number; speed: number } | null; oat: number | null; source: string;
  ageSec: number; firstSeen: string | null; estimated: boolean;
}

/** The fields the map and list need; detail fields come from ?hex= */
export type AircraftCompact = Pick<Aircraft, "hex" | "callsign" | "reg" | "type" | "desc" | "cls" | "wtc" | "military" | "alt" | "speed" | "heading" |
  "emergency" | "lat" | "lon" | "country" | "ageSec" | "approx" | "estimated">;

export const compact = ({ hex, callsign, reg, type, desc, cls, wtc, military, alt, speed, heading, emergency, lat, lon, country, ageSec, approx, estimated }: Aircraft): AircraftCompact =>
  ({ hex, callsign, reg, type, desc, cls, wtc, military, alt, speed, heading, emergency, lat, lon, country, ageSec, approx, estimated });

/** The map's answer for a set of aircraft: counts before filtering (so the panel can show what each filter would match), then the filtered list */
export function flightsView(all: Aircraft[], f: FlightFilters) {
  const counts = { cls: {} as Record<string, number>, country: {} as Record<string, number> };
  for (const a of all) {
    counts.cls[a.cls] = (counts.cls[a.cls] ?? 0) + 1;
    if (a.country?.iso) counts.country[a.country.iso] = (counts.country[a.country.iso] ?? 0) + 1;
  }
  return { total: all.length, aircraft: all.filter((a) => matchesFilters(a, f)).map(compact), counts };
}

// out of receiver coverage for 1–15 min and clearly flying: show where it probably is now
const ESTIMATE_MIN_SEC = 60, ESTIMATE_MAX_SEC = 900, ESTIMATE_MIN_KT = 80;

const regionName = new Intl.DisplayNames(["en"], { type: "region" });
/** "IR" → { iso: "IR", name: "Iran" }; OpenSky country names (unknown ICAO block) keep their text without a flag */
function countryOf(v: string | null, hex: string) {
  if (v && /^[A-Z]{2}$/.test(v)) return { iso: v, name: regionName.of(v) ?? v };
  return icaoCountry(hex) ?? (v ? { iso: "", name: v } : null);
}

/** aircraft_live row (filled by the worker) → the same shape the API always returned */
export function fromRow(r: LiveAircraftRow): Aircraft {
  const info = typeInfo(r.type ?? undefined);
  const x = r.extra ? (JSON.parse(r.extra) as Record<string, number>) : {};
  const military = !!r.mil;
  const squawk = r.squawk ?? "";
  const ageSec = Math.max(0, Math.round((Date.now() - Date.parse(r.seen_at)) / 1000));
  const estimated = !r.on_ground && r.gs != null && r.gs >= ESTIMATE_MIN_KT && r.track != null && ageSec >= ESTIMATE_MIN_SEC && ageSec <= ESTIMATE_MAX_SEC;
  const pos = estimated ? extrapolate(r.lat, r.lon, r.track!, r.gs!, ageSec) : { lat: r.lat, lon: r.lon };
  return {
    hex: r.hex, callsign: cleanCallsign(r.callsign), reg: r.reg ?? "", type: r.type ?? "", desc: info?.[0] ?? "", operator: "",
    military, alt: r.on_ground ? "ground" : r.alt, speed: r.gs, heading: r.track ?? 0, squawk,
    emergency: EMERGENCY_SQUAWKS.has(squawk), lat: pos.lat, lon: pos.lon, approx: r.source.includes("MLAT"),
    seen: 0, ageSec, firstSeen: r.first_seen, estimated,
    cls: classifyAircraft({ type: r.type ?? undefined, category: r.category ?? undefined, military, info }), wtc: info?.[2] ?? "", engines: info?.[1] ?? "",
    country: countryOf(r.country, r.hex), category: r.category ?? "",
    altGeom: x.altGeom ?? null, vrate: r.vrate, ias: x.ias ?? null, tas: x.tas ?? null, mach: x.mach ?? null, navAlt: x.navAlt ?? null,
    wind: x.wd != null && x.ws != null ? { dir: x.wd, speed: x.ws } : null, oat: x.oat ?? null, source: r.source,
  };
}

const EMERGENCY_SQUAWKS = new Set(["7500", "7600", "7700"]);

function normalize(a: RawAircraft): Aircraft | null {
  const lat = a.lat ?? a.rr_lat, lon = a.lon ?? a.rr_lon;
  if (lat == null || lon == null) return null;
  const military = ((a.dbFlags ?? 0) & 1) === 1;
  const info = typeInfo(a.t);
  const n = (v?: number) => (v == null ? null : v);
  return {
    hex: a.hex, callsign: cleanCallsign(a.flight), reg: a.r ?? "", type: a.t ?? "", desc: a.desc || info?.[0] || "", operator: a.ownOp ?? "",
    military, alt: a.alt_baro ?? null, speed: a.gs != null ? Math.round(a.gs) : null,
    heading: a.track ?? a.true_heading ?? a.mag_heading ?? 0, squawk: a.squawk ?? "",
    emergency: EMERGENCY_SQUAWKS.has(a.squawk ?? "") || (!!a.emergency && a.emergency !== "none"),
    lat, lon, approx: a.lat == null, seen: a.seen_pos ?? a.seen ?? 0,
    cls: classifyAircraft({ type: a.t, category: a.category, military, info }), wtc: info?.[2] ?? "", engines: info?.[1] ?? "",
    country: icaoCountry(a.hex), category: a.category ?? "",
    altGeom: n(a.alt_geom), vrate: n(a.baro_rate ?? a.geom_rate), ias: n(a.ias), tas: n(a.tas), mach: n(a.mach), navAlt: n(a.nav_altitude_mcp),
    wind: a.wd != null && a.ws != null ? { dir: a.wd, speed: a.ws } : null, oat: n(a.oat), source: a.type ?? "",
    ageSec: Math.round(a.seen_pos ?? a.seen ?? 0), firstSeen: null, estimated: false,
  };
}

// adsb.lol allows 10 requests/minute per IP, shared by every visitor of this server:
// spend at most 8, cache 30 s, and fall back to the last good answer when the budget is gone.
const BUDGET = 8;
let calls: number[] = [];
const lastGood = new Map<string, Aircraft[]>();

export class BusyError extends Error {}

async function get(path: string): Promise<Aircraft[]> {
  return cached(`adsb:${path}`, 30_000, async () => {
    const now = Date.now();
    calls = calls.filter((t) => now - t < 60_000);
    if (calls.length >= BUDGET) {
      const stale = lastGood.get(path);
      if (stale) return stale;
      throw new BusyError("busy");
    }
    calls.push(now);
    const res = await fetch(`${BASE}${path}`, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(20_000) });
    if (!res.ok) {
      const stale = lastGood.get(path);
      if (stale) return stale;
      throw new Error(`adsb.lol HTTP ${res.status}`);
    }
    const json = (await res.json()) as { ac?: RawAircraft[] };
    const list = (json.ac ?? []).map(normalize).filter((x): x is Aircraft => x !== null);
    lastGood.set(path, list);
    if (lastGood.size > 200) lastGood.delete(lastGood.keys().next().value!);
    return list;
  });
}

/** Look up by ICAO hex, callsign or registration */
export async function search(q: string): Promise<Aircraft[]> {
  const v = q.trim().toUpperCase().replace(/[^A-Z0-9+-]/g, "");
  if (!v) return [];
  const e = encodeURIComponent(v);
  const paths = /^[0-9A-F]{6}$/.test(v) ? [`/hex/${v.toLowerCase()}`] : [`/callsign/${e}`, `/reg/${e}`];
  const results = await Promise.all(paths.map((p) => get(p).catch(() => [])));
  const seen = new Set<string>();
  return results.flat().filter((a) => !seen.has(a.hex) && seen.add(a.hex));
}
