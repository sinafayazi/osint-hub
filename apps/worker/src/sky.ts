import { getDb } from "@osint/db";
import { icaoCountry, cleanCallsign, jamCell, gpsDegraded } from "@osint/schema/aircraft";

// Collects aircraft from several free sources into aircraft_live / aircraft_track.
// OpenSky: whole world, slow refresh. adsb.fi: Middle East circles, fresh. adsb.lol: all military, fresh.

export interface LiveAircraft {
  hex: string; callsign: string | null; reg: string | null; type: string | null; mil: boolean; country: string | null;
  lat: number; lon: number; alt: number | null; onGround: boolean; gs: number | null; track: number | null; vrate: number | null;
  squawk: string | null; category: string | null; extra: Record<string, number> | null; source: string; seenAt: number;
  /** navigation integrity (readsb sources only), for the GPS jamming map */
  nic?: number | null;
}

// OpenSky category numbers → ADS-B emitter categories used elsewhere (A1 light … A7 rotorcraft, B6 UAV, C ground)
const OS_CAT: Record<number, string> = { 2: "A1", 3: "A2", 4: "A3", 5: "A4", 6: "A5", 7: "A6", 8: "A7", 9: "B1", 10: "B2", 11: "B3", 12: "B4", 14: "B6", 15: "B7", 16: "C1", 17: "C2", 18: "C3", 19: "C4", 20: "C5" };
const M_TO_FT = 3.28084, MS_TO_KT = 1.94384;

/** One row of OpenSky /states/all?extended=1 */
export function parseOpenSky(s: (string | number | boolean | null)[]): LiveAircraft | null {
  const [hex, callsign, country, timePos, lastContact, lon, lat, baroAlt, onGround, velocity, track, vrate, , geoAlt, squawk, , , category] = s;
  if (typeof lat !== "number" || typeof lon !== "number" || typeof hex !== "string") return null;
  const alt = typeof baroAlt === "number" ? baroAlt : typeof geoAlt === "number" ? geoAlt : null;
  return {
    hex: hex.toLowerCase(), callsign: typeof callsign === "string" ? cleanCallsign(callsign) || null : null, reg: null, type: null, mil: false,
    country: typeof country === "string" ? country : null, lat, lon, alt: alt == null ? null : Math.round(alt * M_TO_FT), onGround: onGround === true,
    gs: typeof velocity === "number" ? Math.round(velocity * MS_TO_KT) : null, track: typeof track === "number" ? track : null,
    vrate: typeof vrate === "number" ? Math.round(vrate * M_TO_FT * 60) : null, squawk: typeof squawk === "string" ? squawk : null,
    category: typeof category === "number" ? OS_CAT[category] ?? null : null, extra: null, source: "opensky",
    seenAt: ((typeof timePos === "number" ? timePos : lastContact) as number) * 1000,
  };
}

interface Readsb {
  hex: string; flight?: string; r?: string; t?: string; dbFlags?: number; category?: string; lat?: number; lon?: number;
  alt_baro?: number | "ground"; alt_geom?: number; gs?: number; track?: number; true_heading?: number; baro_rate?: number; geom_rate?: number;
  squawk?: string; ias?: number; tas?: number; mach?: number; nav_altitude_mcp?: number; wd?: number; ws?: number; oat?: number; seen_pos?: number; type?: string; nic?: number;
}

/** One aircraft from adsb.fi / adsb.lol (readsb JSON); `now` is the response timestamp in ms */
export function parseReadsb(a: Readsb, source: string, now: number): LiveAircraft | null {
  if (a.lat == null || a.lon == null || !a.hex || a.hex.startsWith("~")) return null; // "~" = TIS-B track id, not a real ICAO address
  const extra: Record<string, number> = {};
  for (const [k, v] of [["altGeom", a.alt_geom], ["ias", a.ias], ["tas", a.tas], ["mach", a.mach], ["navAlt", a.nav_altitude_mcp], ["wd", a.wd], ["ws", a.ws], ["oat", a.oat]] as const)
    if (typeof v === "number") extra[k] = v;
  return {
    hex: a.hex.toLowerCase(), callsign: cleanCallsign(a.flight) || null, reg: a.r ?? null, type: a.t ?? null, mil: ((a.dbFlags ?? 0) & 1) === 1, country: null,
    lat: a.lat, lon: a.lon, alt: typeof a.alt_baro === "number" ? a.alt_baro : null, onGround: a.alt_baro === "ground",
    gs: a.gs != null ? Math.round(a.gs) : null, track: a.track ?? a.true_heading ?? null, vrate: a.baro_rate ?? a.geom_rate ?? null,
    squawk: a.squawk ?? null, category: a.category ?? null, extra: Object.keys(extra).length ? extra : null,
    source: a.type?.startsWith("mlat") ? `${source} (MLAT)` : source, seenAt: now - (a.seen_pos ?? 0) * 1000,
    // only the aircraft's own ADS-B report says how good its GPS is; MLAT and TIS-B positions don't
    nic: a.type?.startsWith("adsb") && typeof a.nic === "number" ? a.nic : null,
  };
}

const TRACK_EVERY_MS = 30_000;

/** Upsert a batch; an older position never overwrites a newer one. Returns how many rows changed. */
export function store(list: LiveAircraft[]) {
  const db = getDb();
  const lookup = db.prepare("SELECT reg, type, mil FROM aircraft_db WHERE hex = ?");
  const last = db.prepare("SELECT ts FROM aircraft_track WHERE hex = ? ORDER BY ts DESC LIMIT 1");
  const track = db.prepare("INSERT INTO aircraft_track (hex, ts, lat, lon, alt) VALUES (?, ?, ?, ?, ?)");
  const jam = db.prepare("INSERT OR IGNORE INTO jam (cell, hour, hex, bad) VALUES (?, ?, ?, ?)");
  const upsert = db.prepare(`INSERT INTO aircraft_live (hex, callsign, reg, type, mil, country, lat, lon, alt, on_ground, gs, track, vrate, squawk, category, extra, source, seen_at, first_seen)
    VALUES (@hex, @callsign, @reg, @type, @mil, @country, @lat, @lon, @alt, @onGround, @gs, @track, @vrate, @squawk, @category, @extra, @source, @seenAt, @seenAt)
    ON CONFLICT(hex) DO UPDATE SET
      callsign = coalesce(@callsign, callsign), reg = coalesce(@reg, reg), type = coalesce(@type, type), mil = max(mil, @mil),
      country = coalesce(@country, country), lat = @lat, lon = @lon, alt = @alt, on_ground = @onGround, gs = @gs, track = @track,
      vrate = @vrate, squawk = coalesce(@squawk, squawk), category = coalesce(@category, category), extra = coalesce(@extra, extra),
      source = @source, seen_at = @seenAt
    WHERE @seenAt > aircraft_live.seen_at`);
  let changed = 0;
  db.transaction(() => {
    for (const a of list) {
      const known = (!a.reg || !a.type) ? lookup.get(a.hex.toUpperCase()) as { reg: string; type: string; mil: number } | undefined : undefined;
      const seenAt = new Date(a.seenAt).toISOString();
      changed += upsert.run({
        hex: a.hex, callsign: a.callsign, reg: a.reg ?? known?.reg ?? null, type: a.type ?? known?.type ?? null, mil: a.mil || known?.mil ? 1 : 0,
        // ISO code from the ICAO address block; OpenSky's country name when the block is unknown
        country: icaoCountry(a.hex)?.iso ?? a.country, lat: a.lat, lon: a.lon, alt: a.alt, onGround: a.onGround ? 1 : 0, gs: a.gs, track: a.track, vrate: a.vrate,
        squawk: a.squawk, category: a.category, extra: a.extra ? JSON.stringify(a.extra) : null, source: a.source, seenAt,
      }).changes;
      const prev = last.get(a.hex) as { ts: string } | undefined;
      if (!prev || a.seenAt - Date.parse(prev.ts) >= TRACK_EVERY_MS) track.run(a.hex, seenAt, a.lat, a.lon, a.onGround ? 0 : a.alt);
      if (a.nic != null && !a.onGround) jam.run(jamCell(a.lat, a.lon), seenAt.slice(0, 13), a.hex, gpsDegraded(a.nic) ? 1 : 0);
    }
  }).immediate(); // write lock up front, so a concurrent job makes this wait instead of failing
  return changed;
}

export function pruneSky() {
  const db = getDb();
  db.prepare("DELETE FROM aircraft_live WHERE seen_at < ?").run(new Date(Date.now() - 20 * 60_000).toISOString());
  db.prepare("DELETE FROM aircraft_track WHERE ts < ?").run(new Date(Date.now() - 24 * 3_600_000).toISOString());
  db.prepare("DELETE FROM jam WHERE hour < ?").run(new Date(Date.now() - 48 * 3_600_000).toISOString().slice(0, 13));
}

// ---- sources ----

const UA = { "user-agent": "osint-hub/0.1 (self-hosted)" };

let osToken: { value: string; until: number } | null = null;
async function openSkyAuth(): Promise<Record<string, string>> {
  const id = process.env.OPENSKY_CLIENT_ID, secret = process.env.OPENSKY_CLIENT_SECRET;
  if (!id || !secret) return {};
  if (!osToken || Date.now() > osToken.until) {
    const r = await fetch("https://auth.opensky-network.org/auth/realms/opensky-network/protocol/openid-connect/token", {
      method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "client_credentials", client_id: id, client_secret: secret }), signal: AbortSignal.timeout(20_000),
    });
    if (!r.ok) throw new Error(`OpenSky auth HTTP ${r.status}`);
    const j = (await r.json()) as { access_token: string; expires_in: number };
    osToken = { value: j.access_token, until: Date.now() + (j.expires_in - 60) * 1000 };
  }
  return { authorization: `Bearer ${osToken.value}` };
}

const WORLD_COST = 4; // credits per worldwide /states/all request
const MIN_GAP_MS = 90_000;

/** Spread the credits left today evenly until the next UTC midnight, never faster than every 90 s */
export function openSkyGap(remaining: number, now = Date.now()): number {
  const midnight = new Date(now); midnight.setUTCHours(24, 0, 0, 0);
  const untilReset = midnight.getTime() - now;
  const calls = Math.floor(remaining / WORLD_COST);
  if (calls < 1) return untilReset + 60_000;
  return Math.max(MIN_GAP_MS, Math.ceil(untilReset / calls));
}

// set after every request from OpenSky's rate-limit headers; the loop waits this long before the next one
let openSkyNextMs = MIN_GAP_MS;
export const openSkyDelay = () => openSkyNextMs;

export async function pollOpenSky() {
  const r = await fetch("https://opensky-network.org/api/states/all?extended=1", { headers: { ...UA, ...(await openSkyAuth()) }, signal: AbortSignal.timeout(60_000) });
  const remaining = Number(r.headers.get("x-rate-limit-remaining"));
  const retry = Number(r.headers.get("x-rate-limit-retry-after-seconds"));
  if (r.status === 429) {
    openSkyNextMs = Number.isFinite(retry) && retry > 0 ? retry * 1000 + 5_000 : openSkyGap(0);
    throw new Error(`OpenSky credits used up, next try in ${Math.round(openSkyNextMs / 60_000)} min`);
  }
  if (Number.isFinite(remaining) && r.headers.has("x-rate-limit-remaining")) openSkyNextMs = openSkyGap(remaining);
  if (!r.ok) throw new Error(`OpenSky HTTP ${r.status}`);
  const j = (await r.json()) as { states: (string | number | boolean | null)[][] | null };
  return store((j.states ?? []).map(parseOpenSky).filter((x): x is LiveAircraft => x !== null));
}

async function readsb(url: string, source: string) {
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(20_000) });
  if (!r.ok) throw new Error(`${source} HTTP ${r.status}`);
  const j = (await r.json()) as { now?: number; ac?: Readsb[]; aircraft?: Readsb[] };
  const now = j.now ? (j.now > 1e12 ? j.now : j.now * 1000) : Date.now();
  return (j.ac ?? j.aircraft ?? []).map((a) => parseReadsb(a, source, now)).filter((x): x is LiveAircraft => x !== null);
}

export const pollMilitary = async () => store(await readsb("https://api.adsb.lol/v2/mil", "adsb.lol"));

// Areas swept circle by circle on adsb.fi for fresh, detailed data (and GPS accuracy, which feeds the jamming map).
// OpenSky covers the whole world anyway; these add detail where it matters. Pick with SKY_SWEEP="middleeast,europe,…".
// [south, north, west, east]
export const SWEEP_AREAS: Record<string, [number, number, number, number]> = {
  middleeast: [17, 40, 30, 64],
  europe: [36, 60, -10, 42],        // with Ukraine, the Black Sea and the Baltic
  eastasia: [18, 42, 100, 142],
  northamerica: [25, 50, -125, -67],
};

/** Circle centres (250 nm radius) covering the chosen areas with overlap */
export function sweepCentres(areas = (process.env.SKY_SWEEP || "middleeast,europe").split(",")): [number, number][] {
  const out = new Map<string, [number, number]>();
  for (const a of areas) {
    const box = SWEEP_AREAS[a.trim()];
    if (!box) continue;
    const [s, n, w, e] = box;
    for (let lat = s; lat <= n; lat += 5.5) for (let lon = w; lon <= e; lon += 6.5) out.set(`${lat},${lon}`, [lat, lon]);
  }
  return [...out.values()];
}

// circles that saw no aircraft for a while (desert, sparse coverage) are only re-checked every few rounds,
// so the one-request-per-second budget goes to busy circles and those refresh faster
const EMPTY_AFTER = 3, RECHECK_EVERY = 6;
const emptyStreak = new Map<string, number>();
let round = 0;

/** Which circles to ask this round, given how many rounds in a row each one came back empty */
export function circlesThisRound(centres: [number, number][], streak: Map<string, number>, roundNo: number): [number, number][] {
  return centres.filter(([lat, lon]) => (streak.get(`${lat},${lon}`) ?? 0) < EMPTY_AFTER || roundNo % RECHECK_EVERY === 0);
}

/** One pass over the region at adsb.fi's limit of one request per second */
export async function sweepRegion(log: (s: string) => void) {
  let n = 0;
  for (const [lat, lon] of circlesThisRound(sweepCentres(), emptyStreak, round++)) {
    try {
      const list = await readsb(`https://opendata.adsb.fi/api/v2/lat/${lat}/lon/${lon}/dist/250`, "adsb.fi");
      emptyStreak.set(`${lat},${lon}`, list.length ? 0 : (emptyStreak.get(`${lat},${lon}`) ?? 0) + 1);
      n += store(list);
    } catch (e) { log(`sky: adsb.fi ${lat},${lon}: ${(e as Error).message}`); }
    await new Promise((r) => setTimeout(r, 1100));
  }
  return n;
}

/** Long-running collector; returns a stop function */
export function startSky(log = console.log) {
  let stopped = false;
  const keyed = !!process.env.OPENSKY_CLIENT_ID;
  const loop = async (name: string, fn: () => Promise<number>, every: number | (() => number)) => {
    while (!stopped) {
      const t0 = Date.now();
      try { log(`sky: ${name} updated ${await fn()} aircraft`); } catch (e) { log(`sky: ${name} failed: ${(e as Error).message}`); }
      const gap = typeof every === "number" ? every : every();
      await new Promise((r) => setTimeout(r, Math.max(1000, gap - (Date.now() - t0))));
    }
  };
  // with an account, pace by the credits OpenSky reports; anonymous stays at every 15 min
  loop("opensky (world)", async () => {
    const n = await pollOpenSky();
    if (keyed) log(`sky: opensky next request in ${Math.round(openSkyDelay() / 1000)} s`);
    return n;
  }, keyed ? openSkyDelay : 15 * 60_000);
  loop("adsb.lol (military)", pollMilitary, 30_000);
  loop("adsb.fi (Middle East)", () => sweepRegion(log), 0);
  const prune = setInterval(() => { try { pruneSky(); } catch { /* next round */ } }, 60_000);
  return () => { stopped = true; clearInterval(prune); };
}

/** Weekly: ICAO hex → registration/type/military flag (Mictronics, GPL; downloaded, not committed) */
export async function updateAircraftDb(log = console.log) {
  const r = await fetch("https://raw.githubusercontent.com/Mictronics/readsb-protobuf/dev/webapp/src/db/aircrafts.json", { signal: AbortSignal.timeout(120_000) });
  const d = (await r.json()) as Record<string, [string, string, string]>;
  const n = Object.keys(d).length;
  if (n < 100_000) throw new Error(`unexpected aircraft database (${n} entries)`);
  const db = getDb();
  const ins = db.prepare("INSERT OR REPLACE INTO aircraft_db (hex, reg, type, mil) VALUES (?, ?, ?, ?)");
  db.transaction(() => { for (const [hex, [reg, type, flags]] of Object.entries(d)) ins.run(hex.toUpperCase(), reg || null, type || null, flags?.[0] === "1" ? 1 : 0); })();
  log(`aircraft db: ${n} aircraft`);
}
