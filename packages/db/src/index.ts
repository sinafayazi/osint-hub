import { createClient, type Client, type InArgs, type InStatement } from "@libsql/client";
export type { InStatement } from "@libsql/client";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// One code path for every setup: Turso when TURSO_DATABASE_URL is set (Vercel, GitHub Actions), else the local SQLite file.
export const DB_PATH = process.env.DB_PATH
  ? resolve(process.env.DB_PATH)
  : resolve(dirname(fileURLToPath(import.meta.url)), "../../../db/osint.sqlite");
export const REMOTE = !!process.env.TURSO_DATABASE_URL;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS link_status (
  tool_id      TEXT PRIMARY KEY,
  ok           INTEGER NOT NULL,
  http_status  INTEGER,
  latency_ms   INTEGER,
  fail_streak  INTEGER NOT NULL DEFAULT 0,
  last_checked TEXT NOT NULL,
  last_ok      TEXT
);
CREATE TABLE IF NOT EXISTS posts (
  channel    TEXT NOT NULL,
  post_id    INTEGER NOT NULL,
  posted_at  TEXT NOT NULL,
  text       TEXT NOT NULL,
  has_media  INTEGER NOT NULL DEFAULT 0,
  views      TEXT,
  fetched_at TEXT NOT NULL,
  extracted  INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (channel, post_id)
);
CREATE TABLE IF NOT EXISTS events (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  channel     TEXT NOT NULL,
  post_id     INTEGER NOT NULL,
  type        TEXT NOT NULL,
  event_date  TEXT NOT NULL,
  province    TEXT,
  city        TEXT,
  place_fa    TEXT,
  lat         REAL,
  lon         REAL,
  precision   TEXT NOT NULL,
  summary_en  TEXT NOT NULL,
  summary_fa  TEXT NOT NULL,
  confidence  REAL NOT NULL,
  created_at  TEXT NOT NULL,
  method      TEXT NOT NULL DEFAULT 'ai',
  UNIQUE (channel, post_id, type, city)
);
CREATE INDEX IF NOT EXISTS events_date ON events(event_date);
CREATE TABLE IF NOT EXISTS ships (
  mmsi        INTEGER PRIMARY KEY,
  name        TEXT,
  imo         INTEGER,
  callsign    TEXT,
  type        INTEGER,
  destination TEXT,
  length      INTEGER,
  width       INTEGER,
  draught     REAL,
  eta         TEXT,
  lat         REAL,
  lon         REAL,
  sog         REAL,
  cog         REAL,
  heading     REAL,
  nav_status  INTEGER,
  first_seen  TEXT NOT NULL,
  last_seen   TEXT
);
CREATE INDEX IF NOT EXISTS ships_seen ON ships(last_seen);
CREATE TABLE IF NOT EXISTS ship_track (
  mmsi INTEGER NOT NULL,
  ts   TEXT NOT NULL,
  lat  REAL NOT NULL,
  lon  REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS ship_track_mmsi ON ship_track(mmsi, ts);
CREATE INDEX IF NOT EXISTS ship_track_ts ON ship_track(ts);
CREATE TABLE IF NOT EXISTS aircraft_db (
  hex  TEXT PRIMARY KEY,
  reg  TEXT,
  type TEXT,
  mil  INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS aircraft_live (
  hex        TEXT PRIMARY KEY,
  callsign   TEXT,
  reg        TEXT,
  type       TEXT,
  mil        INTEGER NOT NULL DEFAULT 0,
  country    TEXT,
  lat        REAL NOT NULL,
  lon        REAL NOT NULL,
  alt        INTEGER,
  on_ground  INTEGER NOT NULL DEFAULT 0,
  gs         REAL,
  track      REAL,
  vrate      INTEGER,
  squawk     TEXT,
  category   TEXT,
  extra      TEXT,
  source     TEXT NOT NULL,
  seen_at    TEXT NOT NULL,
  first_seen TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS aircraft_live_pos ON aircraft_live(lat, lon);
CREATE INDEX IF NOT EXISTS aircraft_live_seen ON aircraft_live(seen_at);
CREATE TABLE IF NOT EXISTS aircraft_track (
  hex TEXT NOT NULL,
  ts  TEXT NOT NULL,
  lat REAL NOT NULL,
  lon REAL NOT NULL,
  alt INTEGER
);
CREATE INDEX IF NOT EXISTS aircraft_track_hex ON aircraft_track(hex, ts);
CREATE INDEX IF NOT EXISTS aircraft_track_ts ON aircraft_track(ts);
CREATE TABLE IF NOT EXISTS jam (
  cell TEXT NOT NULL,
  hour TEXT NOT NULL,
  hex  TEXT NOT NULL,
  bad  INTEGER NOT NULL,
  PRIMARY KEY (cell, hour, hex, bad)
);
CREATE INDEX IF NOT EXISTS jam_hour ON jam(hour);
CREATE TABLE IF NOT EXISTS world_events (
  key        TEXT PRIMARY KEY,
  day        TEXT NOT NULL,
  kind       TEXT NOT NULL,
  code       TEXT NOT NULL,
  lat        REAL NOT NULL,
  lon        REAL NOT NULL,
  place      TEXT NOT NULL,
  country    TEXT NOT NULL,
  actors     TEXT NOT NULL,
  mentions   INTEGER NOT NULL,
  sources    INTEGER NOT NULL,
  articles   INTEGER NOT NULL,
  urls       TEXT NOT NULL,
  precise    INTEGER NOT NULL,
  first_seen TEXT NOT NULL,
  last_seen  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS world_events_day ON world_events(day);
CREATE TABLE IF NOT EXISTS world_files (name TEXT PRIMARY KEY, at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS ports (
  code    TEXT PRIMARY KEY,
  name    TEXT NOT NULL,
  country TEXT NOT NULL,
  lat     REAL NOT NULL,
  lon     REAL NOT NULL,
  norm    TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ports_norm ON ports(norm);
CREATE TABLE IF NOT EXISTS satellites (
  norad  INTEGER PRIMARY KEY,
  name   TEXT NOT NULL,
  cat    TEXT NOT NULL,
  owner  TEXT,
  tle1   TEXT NOT NULL,
  tle2   TEXT NOT NULL,
  source TEXT NOT NULL,
  fetched_at TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS submissions (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  kind       TEXT NOT NULL,
  tool_id    TEXT,
  url        TEXT,
  note       TEXT,
  created_at TEXT NOT NULL,
  status     TEXT NOT NULL DEFAULT 'open'
);
-- Fast, unverified reports from worldwide OSINT channels (keyword rules); kept two weeks
CREATE TABLE IF NOT EXISTS reports (
  channel   TEXT NOT NULL,
  post_id   INTEGER NOT NULL,
  posted_at TEXT NOT NULL,
  kind      TEXT NOT NULL,
  place     TEXT NOT NULL,
  country   TEXT NOT NULL,
  lat       REAL NOT NULL,
  lon       REAL NOT NULL,
  precise   INTEGER NOT NULL,
  text      TEXT NOT NULL,
  PRIMARY KEY (channel, post_id)
);
CREATE INDEX IF NOT EXISTS reports_time ON reports(posted_at);
-- Telegram channels found by following forwards, links and @mentions (handle in lowercase)
CREATE TABLE IF NOT EXISTS tg_channels (
  handle      TEXT PRIMARY KEY,
  status      TEXT NOT NULL DEFAULT 'new', -- new | active | rejected
  scope       TEXT,                        -- iran | world
  title       TEXT,
  subscribers INTEGER,
  score       REAL,
  mentions    INTEGER NOT NULL DEFAULT 0,
  sources     TEXT NOT NULL DEFAULT '[]',  -- channels that pointed here (JSON, capped)
  first_seen  TEXT NOT NULL,
  checked_at  TEXT
);
`;

let client: Client | undefined;
let ready: Promise<Client> | undefined;

/** The database, with the schema and migrations applied once per process */
export function getDb(): Promise<Client> {
  ready ??= (async () => {
    if (REMOTE) client = createClient({ url: process.env.TURSO_DATABASE_URL!, authToken: process.env.TURSO_AUTH_TOKEN });
    else {
      // serverless hosts have no lasting disk: a missing setting must say so, not fail on mkdir
      if (process.env.VERCEL) throw new Error("TURSO_DATABASE_URL is not set");
      mkdirSync(dirname(DB_PATH), { recursive: true });
      client = createClient({ url: `file:${DB_PATH}` });
      await client.execute("PRAGMA journal_mode = WAL");
      // the aircraft collector writes ~11k rows in one transaction; other jobs wait for it rather than fail
      await client.execute("PRAGMA busy_timeout = 30000");
    }
    await client.executeMultiple(SCHEMA);
    // migrations for databases created before a column existed
    const cols = async (t: string) => (await client!.execute(`PRAGMA table_info(${t})`)).rows as unknown as { name: string; pk: number }[];
    if (!(await cols("events")).some((c) => c.name === "method")) await client.execute("ALTER TABLE events ADD COLUMN method TEXT NOT NULL DEFAULT 'ai'");
    const shipCols = (await cols("ships")).map((c) => c.name);
    for (const [c, type] of [["width", "INTEGER"], ["draught", "REAL"], ["eta", "TEXT"]])
      if (!shipCols.includes(c)) await client.execute(`ALTER TABLE ships ADD COLUMN ${c} ${type}`);
    // jam rows used to merge good and bad reports; the key now keeps both (the table only holds 48 h, so rebuild it)
    if ((await cols("jam")).find((c) => c.name === "bad")?.pk === 0) { await client.execute("DROP TABLE jam"); await client.executeMultiple(SCHEMA); }
    if (!(await cols("satellites")).some((c) => c.name === "fetched_at")) await client.execute("ALTER TABLE satellites ADD COLUMN fetched_at TEXT NOT NULL DEFAULT ''");
    return client;
  })();
  return ready;
}

/** Rows of a query, typed */
export async function all<T>(sql: string, args: InArgs = []): Promise<T[]> {
  return (await (await getDb()).execute({ sql, args })).rows as unknown as T[];
}
/** First row of a query, or undefined */
export async function get<T>(sql: string, args: InArgs = []): Promise<T | undefined> {
  return (await all<T>(sql, args))[0];
}
/** Run a statement; returns the number of rows changed */
export async function run(sql: string, args: InArgs = []): Promise<number> {
  return (await (await getDb()).execute({ sql, args })).rowsAffected;
}
/** Several writes in one transaction (all or nothing), sent in one round trip */
export async function batch(statements: InStatement[]): Promise<void> {
  if (statements.length) await (await getDb()).batch(statements, "write");
}
/** Many writes in transactions of `size` (each chunk all-or-nothing): a single huge request would hit Turso's size limit */
export async function batchChunked(statements: InStatement[], size = 2000): Promise<void> {
  for (let i = 0; i < statements.length; i += size) await batch(statements.slice(i, i + size));
}

export interface LinkStatus {
  tool_id: string; ok: number; http_status: number | null; latency_ms: number | null;
  fail_streak: number; last_checked: string; last_ok: string | null;
}

export interface EventRow {
  id: number; channel: string; post_id: number; type: string; event_date: string;
  province: string | null; city: string | null; place_fa: string | null;
  lat: number | null; lon: number | null; precision: "city" | "province" | "country";
  summary_en: string; summary_fa: string; confidence: number; created_at: string; method: "ai" | "rules";
}

export async function allLinkStatus(): Promise<Map<string, LinkStatus>> {
  const rows = await all<LinkStatus>("SELECT * FROM link_status");
  return new Map(rows.map((r) => [r.tool_id, r]));
}

export const recentEvents = (sinceIso: string) =>
  all<EventRow>("SELECT * FROM events WHERE event_date >= ? ORDER BY event_date DESC, id DESC LIMIT 2000", [sinceIso]);

export async function addSubmission(s: { kind: string; tool_id?: string; url?: string; note?: string }) {
  await run("INSERT INTO submissions (kind, tool_id, url, note, created_at) VALUES (?, ?, ?, ?, ?)",
    [s.kind, s.tool_id ?? null, s.url ?? null, s.note ?? null, new Date().toISOString()]);
}

export const openSubmissions = () => all<{ id: number; kind: string; tool_id: string | null; url: string | null; note: string | null; created_at: string }>(
  "SELECT * FROM submissions WHERE status = 'open' ORDER BY id DESC");

export async function closeSubmission(id: number) {
  await run("UPDATE submissions SET status = 'closed' WHERE id = ?", [id]);
}

export interface ShipRow {
  mmsi: number; name: string | null; imo: number | null; callsign: string | null; type: number | null;
  destination: string | null; length: number | null; width: number | null; draught: number | null; eta: string | null; lat: number | null; lon: number | null;
  sog: number | null; cog: number | null; heading: number | null; nav_status: number | null;
  first_seen: string; last_seen: string | null;
}

const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
const HOUR = 3_600_000;

/** Ships heard in the last 3 hours inside a bounding box */
export const shipsInBox = (w: number, s: number, e: number, n: number) =>
  all<ShipRow>("SELECT * FROM ships WHERE last_seen >= ? AND lat BETWEEN ? AND ? AND lon BETWEEN ? AND ? LIMIT 6000", [ago(3 * HOUR), s, n, w, e]);

/** Ships that were moving in the area and went silent 6-72 hours ago */
export const lostSignalShips = () =>
  all<ShipRow>("SELECT * FROM ships WHERE last_seen BETWEEN ? AND ? AND sog > 0.5 ORDER BY last_seen DESC LIMIT 300", [ago(72 * HOUR), ago(6 * HOUR)]);

export function searchShips(q: string) {
  const digits = q.replace(/\D/g, "");
  return all<ShipRow>(`SELECT * FROM ships WHERE name LIKE ? OR (? != '' AND (CAST(mmsi AS TEXT) = ? OR CAST(imo AS TEXT) = ?))
    ORDER BY last_seen DESC LIMIT 50`, [`%${q.trim().toUpperCase()}%`, digits, digits, digits]);
}

export async function shipDetail(mmsi: number): Promise<{ ship: ShipRow | undefined; track: { ts: string; lat: number; lon: number }[] }> {
  const [ship, track] = await Promise.all([
    get<ShipRow>("SELECT * FROM ships WHERE mmsi = ?", [mmsi]),
    all<{ ts: string; lat: number; lon: number }>("SELECT ts, lat, lon FROM ship_track WHERE mmsi = ? AND ts >= ? ORDER BY ts", [mmsi, ago(48 * HOUR)]),
  ]);
  return { ship, track };
}

export async function shipStats(): Promise<{ total: number; recent: number; lastSeen: string | null }> {
  return (await get<{ total: number; recent: number; lastSeen: string | null }>(
    "SELECT COUNT(*) total, SUM(last_seen >= ?) recent, MAX(last_seen) lastSeen FROM ships", [ago(3 * HOUR)]))!;
}

export interface SanctionHit {
  id: string; schema: string; name: string; aliases: string; birth_date: string; countries: string;
  identifiers: string; programs: string; dataset: string;
}

/** FTS5 query: every word must appear (prefix match) in the name or aliases */
export function sanctionsQuery(text: string) {
  const words = text.normalize("NFKC").split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1).slice(0, 8);
  return words.length ? `{name aliases} : (${words.map((w) => `"${w}"*`).join(" ")})` : null;
}

async function ensureSanctions() {
  if (!(await get("SELECT 1 FROM sqlite_master WHERE name = 'sanctions'"))) throw new Error("sanctions list not downloaded yet (run pnpm sanctions)");
}

export async function searchSanctions(text: string, limit = 30): Promise<SanctionHit[]> {
  const q = sanctionsQuery(text);
  if (!q) return [];
  await ensureSanctions();
  return all<SanctionHit>(`SELECT id, schema, name, aliases, birth_date, countries, identifiers, programs, dataset
    FROM sanctions WHERE sanctions MATCH ? ORDER BY rank LIMIT ?`, [q, limit]);
}

export async function sanctionsByIdentifier(identifier: string): Promise<SanctionHit[]> {
  await ensureSanctions();
  return all<SanctionHit>(`SELECT id, schema, name, aliases, birth_date, countries, identifiers, programs, dataset
    FROM sanctions WHERE sanctions MATCH ? LIMIT 10`, [`identifiers : "${identifier.replace(/"/g, "")}"`]);
}

export interface LiveAircraftRow {
  hex: string; callsign: string | null; reg: string | null; type: string | null; mil: number; country: string | null;
  lat: number; lon: number; alt: number | null; on_ground: number; gs: number | null; track: number | null; vrate: number | null;
  squawk: string | null; category: string | null; extra: string | null; source: string; seen_at: string; first_seen: string;
}

/** SQL and parameters for "lon inside the box" that also work for boxes crossing the date line */
function lonInBox(w: number, s: number, e: number, n: number) {
  const norm = (x: number) => ((((x + 180) % 360) + 360) % 360) - 180;
  const nw = norm(w), ne = norm(e);
  // decide on the normalised values: a box from 170 to 190 becomes 170 to -170, i.e. it crosses the date line
  const clause = e - w >= 360 ? "1" : nw <= ne ? "lon BETWEEN :w AND :e" : "(lon >= :w OR lon <= :e)";
  return { clause, params: { s: Math.max(-90, s), n: Math.min(90, n), w: nw, e: ne } };
}

/** Aircraft seen in the last `maxAgeMin` minutes inside a box; handles boxes that cross the date line */
export function liveAircraftInBox(w: number, s: number, e: number, n: number, maxAgeMin = 20) {
  const box = lonInBox(w, s, e, n);
  return all<LiveAircraftRow>(`SELECT * FROM aircraft_live WHERE seen_at >= :since AND lat BETWEEN :s AND :n AND ${box.clause}`,
    { since: ago(maxAgeMin * 60_000), ...box.params });
}

export async function liveAircraftByHex(hex: string): Promise<{ aircraft: LiveAircraftRow | undefined; track: { ts: string; lat: number; lon: number; alt: number | null }[] }> {
  const h = hex.toLowerCase();
  const [aircraft, track] = await Promise.all([
    get<LiveAircraftRow>("SELECT * FROM aircraft_live WHERE hex = ?", [h]),
    all<{ ts: string; lat: number; lon: number; alt: number | null }>("SELECT ts, lat, lon, alt FROM aircraft_track WHERE hex = ? ORDER BY ts", [h]),
  ]);
  return { aircraft, track };
}

export interface SatelliteRow { norad: number; name: string; cat: string; owner: string | null; tle1: string; tle2: string; source: string }
export const allSatellites = () => all<SatelliteRow>("SELECT norad, name, cat, owner, tle1, tle2, source FROM satellites");
/** Swap in a whole new satellite list at once */
export async function replaceSatellites(rows: SatelliteRow[]) {
  const at = new Date().toISOString();
  await batch([
    "DELETE FROM satellites",
    ...rows.map((r) => ({ sql: "INSERT OR REPLACE INTO satellites (norad, name, cat, owner, tle1, tle2, source, fetched_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      args: [r.norad, r.name, r.cat, r.owner, r.tle1, r.tle2, r.source, at] })),
  ]);
}
/** When and from where the stored satellite list was fetched (null when there is none) */
export async function satellitesFetched(): Promise<{ at: string; source: string } | null> {
  return (await get<{ at: string; source: string }>("SELECT fetched_at AS at, source FROM satellites LIMIT 1")) ?? null;
}

/**
 * Per grid cell since `sinceHour`: how many different aircraft reported GPS accuracy, and how many of them degraded.
 * Only aircraft that reported good GPS somewhere in the window count: some transponders always send a low value,
 * which would otherwise look like jamming wherever they fly.
 */
export const jamCells = (sinceHour: string, untilHour = "9999") =>
  all<{ cell: string; total: number; bad: number }>(`WITH capable AS (SELECT DISTINCT hex FROM jam WHERE hour BETWEEN :since AND :until AND bad = 0)
    SELECT cell, COUNT(DISTINCT hex) AS total, COUNT(DISTINCT CASE WHEN bad = 1 THEN hex END) AS bad
    FROM jam JOIN capable USING (hex) WHERE hour BETWEEN :since AND :until GROUP BY cell`, { since: sinceHour, until: untilHour });

export interface WorldEventRow {
  key: string; day: string; kind: string; code: string; lat: number; lon: number; place: string; country: string;
  actors: string; mentions: number; sources: number; articles: number; urls: string; precise: number; first_seen: string; last_seen: string;
}
/** World events since `sinceDay` reported by at least `minArticles` articles, most reported first */
export const worldEvents = (sinceDay: string, minArticles: number, limit = 3000) =>
  all<WorldEventRow>("SELECT * FROM world_events WHERE day >= ? AND articles >= ? ORDER BY articles DESC LIMIT ?", [sinceDay, minArticles, limit]);

export interface ReportRow { channel: string; post_id: number; posted_at: string; kind: string; place: string; country: string; lat: number; lon: number; precise: number; text: string }
/** Fast reports from worldwide OSINT channels since `sinceIso`, newest first */
export const recentReports = (sinceIso: string, limit = 3000) =>
  all<ReportRow>("SELECT * FROM reports WHERE posted_at >= ? ORDER BY posted_at DESC LIMIT ?", [sinceIso, limit]);

/** Headline numbers for the home page */
export async function liveStats(): Promise<{ aircraft: number; military: number; worldToday: number }> {
  const [a, w] = await Promise.all([
    get<{ n: number; m: number }>("SELECT COUNT(*) AS n, COALESCE(SUM(mil), 0) AS m FROM aircraft_live WHERE seen_at >= ?", [ago(20 * 60_000)]),
    // the broad, noisy CAMEO codes are not counted (see gdeltKind in @osint/schema/world)
    get<{ n: number }>("SELECT COUNT(*) AS n FROM world_events WHERE day = ? AND articles >= 10 AND code NOT IN ('190', '192', '180', '182', '1821')",
      [new Date().toISOString().slice(0, 10)]),
  ]);
  return { aircraft: a?.n ?? 0, military: a?.m ?? 0, worldToday: w?.n ?? 0 };
}

export const allPorts = () => all<{ code: string; name: string; country: string; lat: number; lon: number; norm: string }>(
  "SELECT code, name, country, lat, lon, norm FROM ports");

// ---- replay: what was recorded around a past moment ----

export interface AircraftTrackRow { hex: string; ts: string; lat: number; lon: number; alt: number | null }
/** Aircraft track points recorded between two moments inside a box, ordered by aircraft then time */
export function aircraftTrackBetween(fromIso: string, toIso: string, w: number, s: number, e: number, n: number) {
  const box = lonInBox(w, s, e, n);
  return all<AircraftTrackRow>(`SELECT hex, ts, lat, lon, alt FROM aircraft_track
    WHERE ts BETWEEN :from AND :to AND lat BETWEEN :s AND :n AND ${box.clause} ORDER BY hex, ts`, { from: fromIso, to: toIso, ...box.params });
}

export interface AircraftMetaRow {
  hex: string; callsign: string | null; reg: string | null; type: string | null; mil: number; country: string | null;
  squawk: string | null; category: string | null; source: string | null;
}
/** What we know about these aircraft: the live row while they are still in it, else the registration database */
export async function aircraftMeta(hexes: string[]): Promise<AircraftMetaRow[]> {
  if (!hexes.length) return [];
  return all<AircraftMetaRow>(`WITH h(hex) AS (SELECT value FROM json_each(?))
    SELECT h.hex, l.callsign, coalesce(l.reg, d.reg) reg, coalesce(l.type, d.type) type, max(coalesce(l.mil, 0), coalesce(d.mil, 0)) mil,
      l.country, l.squawk, l.category, l.source
    FROM h LEFT JOIN aircraft_live l ON l.hex = h.hex LEFT JOIN aircraft_db d ON d.hex = upper(h.hex)`, [JSON.stringify(hexes)]);
}

export interface ShipTrackRow { mmsi: number; ts: string; lat: number; lon: number }
/** Ship track points recorded between two moments inside a box, ordered by ship then time */
export function shipTrackBetween(fromIso: string, toIso: string, w: number, s: number, e: number, n: number) {
  const box = lonInBox(w, s, e, n);
  return all<ShipTrackRow>(`SELECT mmsi, ts, lat, lon FROM ship_track
    WHERE ts BETWEEN :from AND :to AND lat BETWEEN :s AND :n AND ${box.clause} ORDER BY mmsi, ts LIMIT 200000`, { from: fromIso, to: toIso, ...box.params });
}

export async function shipsByMmsi(mmsis: number[]): Promise<ShipRow[]> {
  if (!mmsis.length) return [];
  return all<ShipRow>("SELECT * FROM ships WHERE mmsi IN (SELECT value FROM json_each(?))", [JSON.stringify(mmsis)]);
}
