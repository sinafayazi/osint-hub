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

async function get(path: string, base = BASE): Promise<Aircraft[]> {
  return cached(`adsb:${base}${path}`, 30_000, async () => {
    const now = Date.now();
    calls = calls.filter((t) => now - t < 60_000);
    if (calls.length >= BUDGET) {
      const stale = lastGood.get(path);
      if (stale) return stale;
      throw new BusyError("busy");
    }
    calls.push(now);
    const res = await fetch(`${base}${path}`, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(20_000) });
    if (!res.ok) {
      const stale = lastGood.get(path);
      if (stale) return stale;
      throw new Error(`${new URL(base).host} HTTP ${res.status}`);
    }
    const json = (await res.json()) as { ac?: RawAircraft[]; aircraft?: RawAircraft[] };
    const list = (json.ac ?? json.aircraft ?? []).map(normalize).filter((x): x is Aircraft => x !== null);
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

// ---- without the worker (serverless hosting): aircraft come straight from the sources ----

/** True when no worker fills aircraft_live, e.g. on Vercel */
export const DIRECT = !!process.env.VERCEL || process.env.FLIGHTS_DIRECT === "1";

const NM_PER_DEG = 60, MAX_POINT_NM = 250;
const OS_CAT = ["", "", "A1", "A2", "A3", "A4", "A5", "A6", "A7", "B1", "B2", "B3", "B4", "", "B6", "B7", "C1", "C2", "C3", "C4", "C5"];

let osToken: { value: string; until: number } | null = null;
async function openSkyAuth(): Promise<Record<string, string>> {
  const id = process.env.OPENSKY_CLIENT_ID, secret = process.env.OPENSKY_CLIENT_SECRET;
  if (!id || !secret) return {};
  if (!osToken || Date.now() > osToken.until) {
    const r = await fetch("https://auth.opensky-network.org/auth/realms/opensky-network/protocol/openid-connect/token", {
      method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "client_credentials", client_id: id, client_secret: secret }), signal: AbortSignal.timeout(15_000),
    });
    if (!r.ok) throw new Error(`OpenSky auth HTTP ${r.status}`);
    const j = (await r.json()) as { access_token: string; expires_in: number };
    osToken = { value: j.access_token, until: Date.now() + (j.expires_in - 60) * 1000 };
  }
  return { authorization: `Bearer ${osToken.value}` };
}

/** OpenSky /states/all for a box (whole degrees, so nearby views share the cache) */
async function openSkyBox(w: number, s: number, e: number, n: number): Promise<Aircraft[]> {
  const [lomin, lamin, lomax, lamax] = [Math.floor(Math.max(-180, w)), Math.floor(Math.max(-90, s)), Math.ceil(Math.min(180, e)), Math.ceil(Math.min(90, n))];
  return cached(`os:${lomin},${lamin},${lomax},${lamax}`, 90_000, async () => {
    const q = lomax - lomin >= 360 && lamax - lamin >= 180 ? "" : `&lamin=${lamin}&lomin=${lomin}&lamax=${lamax}&lomax=${lomax}`;
    // on Vercel through our edge route (see app/api/opensky), which can reach OpenSky
    const site = process.env.VERCEL_PROJECT_PRODUCTION_URL;
    const r = site
      ? await fetch(`https://${site}/api/opensky?x=1${q}`, { signal: AbortSignal.timeout(25_000) })
      : await fetch(`https://opensky-network.org/api/states/all?extended=1${q}`, { headers: { "user-agent": UA, ...(await openSkyAuth()) }, signal: AbortSignal.timeout(25_000) });
    if (!r.ok) throw new Error(`OpenSky HTTP ${r.status}`);
    const j = (await r.json()) as { states: (string | number | boolean | null)[][] | null };
    return (j.states ?? []).flatMap(([hex, callsign, country, timePos, lastContact, lon, lat, baroAlt, onGround, velocity, track, vrate, , geoAlt, squawk, , , category]) => {
      if (typeof lat !== "number" || typeof lon !== "number" || typeof hex !== "string") return [];
      const alt = typeof baroAlt === "number" ? baroAlt : typeof geoAlt === "number" ? geoAlt : null;
      const seen = ((typeof timePos === "number" ? timePos : lastContact) as number) * 1000;
      return [fromRow({
        hex, callsign: typeof callsign === "string" ? callsign : null, reg: null, type: null, mil: 0, country: typeof country === "string" ? country : null,
        lat, lon, alt: alt == null ? null : Math.round(alt * 3.28084), on_ground: onGround ? 1 : 0,
        gs: typeof velocity === "number" ? Math.round(velocity * 1.94384) : null, track: typeof track === "number" ? track : null,
        vrate: typeof vrate === "number" ? Math.round(vrate * 3.28084 * 60) : null, squawk: typeof squawk === "string" ? squawk : null,
        category: typeof category === "number" ? OS_CAT[category] || null : null, extra: null, source: "opensky",
        seen_at: new Date(seen).toISOString(), first_seen: new Date(seen).toISOString(),
      })];
    });
  });
}

/** "fetch failed" hides the reason (refused, timeout, DNS) in its cause */
const why = (e: unknown) => { const c = (e as { cause?: { code?: string; message?: string } }).cause; return [(e as Error).message, c?.code ?? c?.message].filter(Boolean).join(" "); };

/** Aircraft in the box: adsb.lol around the centre for small views, OpenSky for wide ones (or when adsb.lol is busy) */
export async function inBoxDirect(w: number, s: number, e: number, n: number): Promise<Aircraft[]> {
  const lat = (s + n) / 2, lon = (w + e) / 2;
  const nm = Math.hypot((n - s) / 2, ((e - w) / 2) * Math.cos((lat * Math.PI) / 180)) * NM_PER_DEG;
  if (nm <= MAX_POINT_NM) {
    // rounded so nearby views share one upstream call
    const r = Math.min(MAX_POINT_NM, Math.ceil(nm / 25) * 25);
    const at = [lat.toFixed(1), lon.toFixed(1)];
    // some networks refuse cloud-hosting addresses: try the next one, keeping the reason for the error
    const errors: string[] = [];
    for (const [base, path] of [[BASE, `/point/${at[0]}/${at[1]}/${r}`], ["https://opendata.adsb.fi/api/v2", `/lat/${at[0]}/lon/${at[1]}/dist/${r}`]]) {
      try { return await get(path, base); } catch (e) { errors.push(`${new URL(base).host}: ${why(e)}`); }
    }
    return openSkyBox(w, s, e, n).catch((e) => { throw new Error([...errors, `opensky: ${why(e)}`].join("; ")); });
  }
  return openSkyBox(w, s, e, n);
}
