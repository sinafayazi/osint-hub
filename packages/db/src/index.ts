import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const DB_PATH = process.env.DB_PATH
  ? resolve(process.env.DB_PATH)
  : resolve(dirname(fileURLToPath(import.meta.url)), "../../../db/osint.sqlite");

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
`;

let db: Database.Database | undefined;

export function getDb(): Database.Database {
  if (!db) {
    mkdirSync(dirname(DB_PATH), { recursive: true });
    db = new Database(DB_PATH);
    db.pragma("journal_mode = WAL");
    // the aircraft collector writes ~11k rows in one transaction; other jobs wait for it rather than fail
    db.pragma("busy_timeout = 30000");
    db.exec(SCHEMA);
    // migrations for databases created before a column existed
    const cols = (db.prepare("PRAGMA table_info(events)").all() as { name: string }[]).map((c) => c.name);
    if (!cols.includes("method")) db.exec("ALTER TABLE events ADD COLUMN method TEXT NOT NULL DEFAULT 'ai'");
    const shipCols = (db.prepare("PRAGMA table_info(ships)").all() as { name: string }[]).map((c) => c.name);
    for (const [c, type] of [["width", "INTEGER"], ["draught", "REAL"], ["eta", "TEXT"]])
      if (!shipCols.includes(c)) db.exec(`ALTER TABLE ships ADD COLUMN ${c} ${type}`);
    // jam rows used to merge good and bad reports; the key now keeps both (the table only holds 48 h, so rebuild it)
    const jamKey = (db.prepare("PRAGMA table_info(jam)").all() as { name: string; pk: number }[]).find((c) => c.name === "bad")?.pk;
    if (jamKey === 0) { db.exec("DROP TABLE jam"); db.exec(SCHEMA); }
    const satCols = (db.prepare("PRAGMA table_info(satellites)").all() as { name: string }[]).map((c) => c.name);
    if (!satCols.includes("fetched_at")) db.exec("ALTER TABLE satellites ADD COLUMN fetched_at TEXT NOT NULL DEFAULT ''");
  }
  return db;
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

export function allLinkStatus(): Map<string, LinkStatus> {
  const rows = getDb().prepare("SELECT * FROM link_status").all() as LinkStatus[];
  return new Map(rows.map((r) => [r.tool_id, r]));
}

export function recentEvents(sinceIso: string): EventRow[] {
  return getDb()
    .prepare("SELECT * FROM events WHERE event_date >= ? ORDER BY event_date DESC, id DESC LIMIT 2000")
    .all(sinceIso) as EventRow[];
}

export function addSubmission(s: { kind: string; tool_id?: string; url?: string; note?: string }) {
  getDb()
    .prepare("INSERT INTO submissions (kind, tool_id, url, note, created_at) VALUES (?, ?, ?, ?, ?)")
    .run(s.kind, s.tool_id ?? null, s.url ?? null, s.note ?? null, new Date().toISOString());
}

export function openSubmissions() {
  return getDb().prepare("SELECT * FROM submissions WHERE status = 'open' ORDER BY id DESC").all() as {
    id: number; kind: string; tool_id: string | null; url: string | null; note: string | null; created_at: string;
  }[];
}

export function closeSubmission(id: number) {
  getDb().prepare("UPDATE submissions SET status = 'closed' WHERE id = ?").run(id);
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
export function shipsInBox(w: number, s: number, e: number, n: number): ShipRow[] {
  return getDb().prepare(`SELECT * FROM ships WHERE last_seen >= ? AND lat BETWEEN ? AND ? AND lon BETWEEN ? AND ? LIMIT 6000`)
    .all(ago(3 * HOUR), s, n, w, e) as ShipRow[];
}

/** Ships that were moving in the area and went silent 6-72 hours ago */
export function lostSignalShips(): ShipRow[] {
  return getDb().prepare(`SELECT * FROM ships WHERE last_seen BETWEEN ? AND ? AND sog > 0.5 ORDER BY last_seen DESC LIMIT 300`)
    .all(ago(72 * HOUR), ago(6 * HOUR)) as ShipRow[];
}

export function searchShips(q: string): ShipRow[] {
  const digits = q.replace(/\D/g, "");
  return getDb().prepare(`SELECT * FROM ships WHERE name LIKE ? OR (? != '' AND (CAST(mmsi AS TEXT) = ? OR CAST(imo AS TEXT) = ?))
    ORDER BY last_seen DESC LIMIT 50`).all(`%${q.trim().toUpperCase()}%`, digits, digits, digits) as ShipRow[];
}

export function shipDetail(mmsi: number): { ship: ShipRow | undefined; track: { ts: string; lat: number; lon: number }[] } {
  const db = getDb();
  return {
    ship: db.prepare("SELECT * FROM ships WHERE mmsi = ?").get(mmsi) as ShipRow | undefined,
    track: db.prepare("SELECT ts, lat, lon FROM ship_track WHERE mmsi = ? AND ts >= ? ORDER BY ts").all(mmsi, ago(48 * HOUR)) as { ts: string; lat: number; lon: number }[],
  };
}

export function shipStats(): { total: number; recent: number; lastSeen: string | null } {
  return getDb().prepare(`SELECT COUNT(*) total, SUM(last_seen >= ?) recent, MAX(last_seen) lastSeen FROM ships`).get(ago(3 * HOUR)) as
    { total: number; recent: number; lastSeen: string | null };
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

function sanctionsTable() {
  const db = getDb();
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'sanctions'").get()) throw new Error("sanctions list not downloaded yet (run pnpm sanctions)");
  return db;
}

export function searchSanctions(text: string, limit = 30): SanctionHit[] {
  const q = sanctionsQuery(text);
  if (!q) return [];
  return sanctionsTable().prepare(`SELECT id, schema, name, aliases, birth_date, countries, identifiers, programs, dataset
    FROM sanctions WHERE sanctions MATCH ? ORDER BY rank LIMIT ?`).all(q, limit) as SanctionHit[];
}

export function sanctionsByIdentifier(identifier: string): SanctionHit[] {
  const id = identifier.replace(/"/g, "");
  return sanctionsTable().prepare(`SELECT id, schema, name, aliases, birth_date, countries, identifiers, programs, dataset
    FROM sanctions WHERE sanctions MATCH ? LIMIT 10`).all(`identifiers : "${id}"`) as SanctionHit[];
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
  const clause = e - w >= 360 ? "1" : nw <= ne ? "lon BETWEEN @w AND @e" : "(lon >= @w OR lon <= @e)";
  return { clause, params: { s: Math.max(-90, s), n: Math.min(90, n), w: nw, e: ne } };
}

/** Aircraft seen in the last `maxAgeMin` minutes inside a box; handles boxes that cross the date line */
export function liveAircraftInBox(w: number, s: number, e: number, n: number, maxAgeMin = 20): LiveAircraftRow[] {
  const since = new Date(Date.now() - maxAgeMin * 60_000).toISOString();
  const box = lonInBox(w, s, e, n);
  return getDb().prepare(`SELECT * FROM aircraft_live WHERE seen_at >= @since AND lat BETWEEN @s AND @n AND ${box.clause}`)
    .all({ since, ...box.params }) as LiveAircraftRow[];
}

export function liveAircraftByHex(hex: string): { aircraft: LiveAircraftRow | undefined; track: { ts: string; lat: number; lon: number; alt: number | null }[] } {
  const db = getDb();
  return {
    aircraft: db.prepare("SELECT * FROM aircraft_live WHERE hex = ?").get(hex.toLowerCase()) as LiveAircraftRow | undefined,
    track: db.prepare("SELECT ts, lat, lon, alt FROM aircraft_track WHERE hex = ? ORDER BY ts").all(hex.toLowerCase()) as { ts: string; lat: number; lon: number; alt: number | null }[],
  };
}

export interface SatelliteRow { norad: number; name: string; cat: string; owner: string | null; tle1: string; tle2: string; source: string }
export function allSatellites(): SatelliteRow[] {
  return getDb().prepare("SELECT norad, name, cat, owner, tle1, tle2, source FROM satellites").all() as SatelliteRow[];
}
/** Swap in a whole new satellite list at once */
export function replaceSatellites(rows: SatelliteRow[]) {
  const db = getDb();
  const ins = db.prepare("INSERT OR REPLACE INTO satellites (norad, name, cat, owner, tle1, tle2, source, fetched_at) VALUES (@norad, @name, @cat, @owner, @tle1, @tle2, @source, @at)");
  const at = new Date().toISOString();
  db.transaction(() => { db.exec("DELETE FROM satellites"); for (const r of rows) ins.run({ ...r, at }); })();
}
/** When and from where the stored satellite list was fetched (null when there is none) */
export function satellitesFetched(): { at: string; source: string } | null {
  return (getDb().prepare("SELECT fetched_at AS at, source FROM satellites LIMIT 1").get() as { at: string; source: string } | undefined) ?? null;
}

/**
 * Per grid cell since `sinceHour`: how many different aircraft reported GPS accuracy, and how many of them degraded.
 * Only aircraft that reported good GPS somewhere in the window count: some transponders always send a low value,
 * which would otherwise look like jamming wherever they fly.
 */
export function jamCells(sinceHour: string, untilHour = "9999"): { cell: string; total: number; bad: number }[] {
  return getDb().prepare(`WITH capable AS (SELECT DISTINCT hex FROM jam WHERE hour BETWEEN @since AND @until AND bad = 0)
    SELECT cell, COUNT(DISTINCT hex) AS total, COUNT(DISTINCT CASE WHEN bad = 1 THEN hex END) AS bad
    FROM jam JOIN capable USING (hex) WHERE hour BETWEEN @since AND @until GROUP BY cell`).all({ since: sinceHour, until: untilHour }) as { cell: string; total: number; bad: number }[];
}

export interface WorldEventRow {
  key: string; day: string; kind: string; code: string; lat: number; lon: number; place: string; country: string;
  actors: string; mentions: number; sources: number; articles: number; urls: string; precise: number; first_seen: string; last_seen: string;
}
/** World events since `sinceDay` reported by at least `minArticles` articles, most reported first */
export function worldEvents(sinceDay: string, minArticles: number, limit = 3000): WorldEventRow[] {
  return getDb().prepare("SELECT * FROM world_events WHERE day >= ? AND articles >= ? ORDER BY articles DESC LIMIT ?")
    .all(sinceDay, minArticles, limit) as WorldEventRow[];
}

/** Headline numbers for the home page */
export function liveStats(): { aircraft: number; military: number; worldToday: number } {
  const db = getDb();
  const since = new Date(Date.now() - 20 * 60_000).toISOString();
  const a = db.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(mil), 0) AS m FROM aircraft_live WHERE seen_at >= ?").get(since) as { n: number; m: number };
  // the broad, noisy CAMEO codes are not counted (see gdeltKind in @osint/schema/world)
  const w = db.prepare("SELECT COUNT(*) AS n FROM world_events WHERE day = ? AND articles >= 10 AND code NOT IN ('190', '192', '180', '182', '1821')")
    .get(new Date().toISOString().slice(0, 10)) as { n: number };
  return { aircraft: a.n, military: a.m, worldToday: w.n };
}

export function allPorts(): { code: string; name: string; country: string; lat: number; lon: number; norm: string }[] {
  return getDb().prepare("SELECT code, name, country, lat, lon, norm FROM ports").all() as { code: string; name: string; country: string; lat: number; lon: number; norm: string }[];
}

// ---- replay: what was recorded around a past moment ----

export interface AircraftTrackRow { hex: string; ts: string; lat: number; lon: number; alt: number | null }
/** Aircraft track points recorded between two moments inside a box, ordered by aircraft then time */
export function aircraftTrackBetween(fromIso: string, toIso: string, w: number, s: number, e: number, n: number): AircraftTrackRow[] {
  const box = lonInBox(w, s, e, n);
  return getDb().prepare(`SELECT hex, ts, lat, lon, alt FROM aircraft_track
    WHERE ts BETWEEN @from AND @to AND lat BETWEEN @s AND @n AND ${box.clause} ORDER BY hex, ts`)
    .all({ from: fromIso, to: toIso, ...box.params }) as AircraftTrackRow[];
}

export interface AircraftMetaRow {
  hex: string; callsign: string | null; reg: string | null; type: string | null; mil: number; country: string | null;
  squawk: string | null; category: string | null; source: string | null;
}
/** What we know about these aircraft: the live row while they are still in it, else the registration database */
export function aircraftMeta(hexes: string[]): AircraftMetaRow[] {
  if (!hexes.length) return [];
  return getDb().prepare(`WITH h(hex) AS (SELECT value FROM json_each(?))
    SELECT h.hex, l.callsign, coalesce(l.reg, d.reg) reg, coalesce(l.type, d.type) type, max(coalesce(l.mil, 0), coalesce(d.mil, 0)) mil,
      l.country, l.squawk, l.category, l.source
    FROM h LEFT JOIN aircraft_live l ON l.hex = h.hex LEFT JOIN aircraft_db d ON d.hex = upper(h.hex)`).all(JSON.stringify(hexes)) as AircraftMetaRow[];
}

export interface ShipTrackRow { mmsi: number; ts: string; lat: number; lon: number }
/** Ship track points recorded between two moments inside a box, ordered by ship then time */
export function shipTrackBetween(fromIso: string, toIso: string, w: number, s: number, e: number, n: number): ShipTrackRow[] {
  const box = lonInBox(w, s, e, n);
  return getDb().prepare(`SELECT mmsi, ts, lat, lon FROM ship_track
    WHERE ts BETWEEN @from AND @to AND lat BETWEEN @s AND @n AND ${box.clause} ORDER BY mmsi, ts LIMIT 200000`)
    .all({ from: fromIso, to: toIso, ...box.params }) as ShipTrackRow[];
}

export function shipsByMmsi(mmsis: number[]): ShipRow[] {
  if (!mmsis.length) return [];
  return getDb().prepare("SELECT * FROM ships WHERE mmsi IN (SELECT value FROM json_each(?))").all(JSON.stringify(mmsis)) as ShipRow[];
}
