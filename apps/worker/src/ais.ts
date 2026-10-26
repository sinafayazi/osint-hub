import WebSocket from "ws";
import { batch, type InStatement } from "@osint/db";

// aisstream.io live AIS feed. Docs: https://aisstream.io/documentation
const URL = "wss://stream.aisstream.io/v0/stream";
// [lat, lon] corners of the world's main chokepoints and conflict seas.
// Override with AIS_BBOX="lat1,lon1,lat2,lon2;lat1,lon1,lat2,lon2…" (or "world").
type Box = [[number, number], [number, number]];
export const DEFAULT_BOXES: Box[] = [
  [[22, 47], [31, 62]],     // Persian Gulf, Hormuz, Gulf of Oman
  [[11, 32], [31, 44]],     // Red Sea, Bab el-Mandeb, Suez
  [[30, 25], [37.5, 37]],   // Eastern Mediterranean
  [[40, 27], [47.5, 42]],   // Black Sea
  [[53, 9], [66, 31]],      // Baltic
  [[48, -6], [52, 3]],      // English Channel
  [[5, 105], [27, 125]],    // South China Sea, Taiwan Strait
];
const FLUSH_MS = 10_000;
const TRACK_EVERY_MS = 5 * 60_000; // keep one track point per ship per 5 minutes

export interface ShipUpdate {
  mmsi: number;
  pos?: { lat: number; lon: number; sog: number | null; cog: number | null; heading: number | null; nav: number | null };
  name?: string; imo?: number; callsign?: string; type?: number; destination?: string; length?: number;
  width?: number; draught?: number; eta?: string;
}

type Obj = Record<string, unknown>;
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown) => (typeof v === "string" ? v.replace(/@+$/, "").trim() || undefined : undefined);

/** Turn one aisstream message into a ship update (null for messages we ignore). Sentinel "not available" values are dropped. */
export function parseAis(msg: Obj): ShipUpdate | null {
  const type = msg.MessageType as string;
  const body = (msg.Message as Obj | undefined)?.[type] as Obj | undefined;
  const meta = (msg.MetaData ?? {}) as Obj;
  if (!body) return null;
  const mmsi = num(body.UserID) ?? num(meta.MMSI);
  if (!mmsi) return null;
  const u: ShipUpdate = { mmsi };
  const metaName = str(meta.ShipName);
  if (metaName) u.name = metaName;

  if (type === "PositionReport" || type === "StandardClassBPositionReport" || type === "ExtendedClassBPositionReport") {
    const lat = num(body.Latitude), lon = num(body.Longitude);
    if (lat == null || lon == null || Math.abs(lat) > 90 || Math.abs(lon) > 180 || (lat === 0 && lon === 0)) return u.name ? u : null;
    const sog = num(body.Sog), cog = num(body.Cog), hdg = num(body.TrueHeading);
    u.pos = {
      lat, lon,
      sog: sog != null && sog < 102.3 ? sog : null,
      cog: cog != null && cog < 360 ? cog : null,
      heading: hdg != null && hdg < 360 ? hdg : null,
      nav: num(body.NavigationalStatus),
    };
    if (type === "ExtendedClassBPositionReport") {
      u.name = str(body.Name) ?? u.name;
      u.type = num(body.Type) ?? undefined;
    }
  } else if (type === "ShipStaticData") {
    u.name = str(body.Name) ?? u.name;
    u.callsign = str(body.CallSign);
    u.destination = str(body.Destination);
    const imo = num(body.ImoNumber); if (imo) u.imo = imo;
    const t = num(body.Type); if (t) u.type = t;
    const d = body.Dimension as Obj | undefined;
    const len = (num(d?.A) ?? 0) + (num(d?.B) ?? 0); if (len > 0) u.length = len;
    const wid = (num(d?.C) ?? 0) + (num(d?.D) ?? 0); if (wid > 0) u.width = wid;
    const dr = num(body.MaximumStaticDraught); if (dr) u.draught = dr;
    // AIS ETA has no year; 0 means "not available"
    const e = body.Eta as Obj | undefined, mo = num(e?.Month), dy = num(e?.Day);
    if (mo && dy && mo <= 12 && dy <= 31) u.eta = `${String(mo).padStart(2, "0")}-${String(dy).padStart(2, "0")} ${String(num(e?.Hour) ?? 0).padStart(2, "0")}:${String(num(e?.Minute) ?? 0).padStart(2, "0")} UTC`;
  } else if (type === "StaticDataReport") {
    const a = body.ReportA as Obj | undefined, b = body.ReportB as Obj | undefined;
    if (a?.Valid) u.name = str(a.Name) ?? u.name;
    if (b?.Valid) { u.callsign = str(b.CallSign); const t = num(b.ShipType); if (t) u.type = t; }
  } else {
    return null;
  }
  return u;
}

/** Merge updates per ship and write them in one transaction */
export async function flush(updates: Map<number, ShipUpdate>, lastTrack: Map<number, number>) {
  if (updates.size === 0) return 0;
  const now = new Date().toISOString();
  const UPSERT = `INSERT INTO ships (mmsi, name, imo, callsign, type, destination, length, width, draught, eta, lat, lon, sog, cog, heading, nav_status, first_seen, last_seen)
    VALUES (:mmsi, :name, :imo, :callsign, :type, :destination, :length, :width, :draught, :eta, :lat, :lon, :sog, :cog, :heading, :nav, :now, :seen)
    ON CONFLICT(mmsi) DO UPDATE SET
      name = coalesce(:name, name), imo = coalesce(:imo, imo), callsign = coalesce(:callsign, callsign),
      type = coalesce(:type, type), destination = coalesce(:destination, destination), length = coalesce(:length, length),
      width = coalesce(:width, width), draught = coalesce(:draught, draught), eta = coalesce(:eta, eta),
      lat = coalesce(:lat, lat), lon = coalesce(:lon, lon), sog = CASE WHEN :lat IS NULL THEN sog ELSE :sog END,
      cog = CASE WHEN :lat IS NULL THEN cog ELSE :cog END, heading = CASE WHEN :lat IS NULL THEN heading ELSE :heading END,
      nav_status = coalesce(:nav, nav_status), last_seen = coalesce(:seen, last_seen)`;
  const statements: InStatement[] = [];
  for (const u of updates.values()) {
    const p = u.pos;
    statements.push({ sql: UPSERT, args: {
      mmsi: u.mmsi, name: u.name ?? null, imo: u.imo ?? null, callsign: u.callsign ?? null, type: u.type ?? null,
      destination: u.destination ?? null, length: u.length ?? null, width: u.width ?? null, draught: u.draught ?? null, eta: u.eta ?? null,
      lat: p?.lat ?? null, lon: p?.lon ?? null, sog: p?.sog ?? null, cog: p?.cog ?? null, heading: p?.heading ?? null,
      nav: p?.nav ?? null, now, seen: p ? now : null,
    } });
    if (p && Date.now() - (lastTrack.get(u.mmsi) ?? 0) >= TRACK_EVERY_MS) {
      statements.push({ sql: "INSERT INTO ship_track (mmsi, ts, lat, lon) VALUES (?, ?, ?, ?)", args: [u.mmsi, now, p.lat, p.lon] });
      lastTrack.set(u.mmsi, Date.now());
    }
  }
  const n = updates.size;
  updates.clear();
  await batch(statements);
  return n;
}

export async function pruneShips() {
  await batch([
    { sql: "DELETE FROM ship_track WHERE ts < ?", args: [new Date(Date.now() - 48 * 3_600_000).toISOString()] },
    { sql: "DELETE FROM ships WHERE coalesce(last_seen, first_seen) < ?", args: [new Date(Date.now() - 7 * 86_400_000).toISOString()] },
  ]);
}

/** Boxes to subscribe to: AIS_BBOX if valid, else the chokepoints */
export function boxes(env = process.env.AIS_BBOX): Box[] {
  if (env?.trim() === "world") return [[[-90, -180], [90, 180]]];
  const parsed = (env ?? "").split(";").map((b) => b.split(",").map(Number))
    .filter((v) => v.length === 4 && v.every(Number.isFinite)).map((v): Box => [[v[0], v[1]], [v[2], v[3]]]);
  return parsed.length ? parsed : DEFAULT_BOXES;
}

/** Long-running stream with reconnect (exponential backoff + jitter). Returns a stop function. */
export function startAisStream(apiKey: string, log = console.log): () => void {
  const updates = new Map<number, ShipUpdate>();
  const lastTrack = new Map<number, number>();
  let ws: WebSocket | null = null;
  let stopped = false, attempt = 0, received = 0, loggedSample = false;

  const flushTimer = setInterval(() => {
    flush(updates, lastTrack).then((n) => { if (n) log(`ais: wrote ${n} ships (${received} messages so far)`); })
      .catch((e) => log(`ais: write failed: ${(e as Error).message}`));
  }, FLUSH_MS);
  const pruneTimer = setInterval(() => { pruneShips().catch(() => { /* next hour */ }); }, 3_600_000);

  const connect = () => {
    if (stopped) return;
    // compression is required to avoid aisstream's per-user bandwidth limits
    ws = new WebSocket(URL, { perMessageDeflate: true });
    ws.on("open", () => {
      // must arrive within 3 seconds of connecting
      ws!.send(JSON.stringify({
        APIKey: apiKey,
        BoundingBoxes: boxes(),
        FilterMessageTypes: ["PositionReport", "StandardClassBPositionReport", "ExtendedClassBPositionReport", "ShipStaticData", "StaticDataReport"],
      }));
    });
    ws.on("message", (data) => {
      let msg: Obj;
      try { msg = JSON.parse(data.toString()); } catch { return; }
      if (msg.MessageType === "SubscriptionConfirmation") {
        attempt = 0;
        log(`ais: subscribed (compression ${(msg.Message as Obj)?.CompressionEnabled ? "on" : "OFF"})`);
        return;
      }
      if (!loggedSample) { loggedSample = true; log(`ais: first message ${msg.MessageType}, MetaData keys: ${Object.keys((msg.MetaData as Obj) ?? {}).join(", ")}`); }
      received++;
      const u = parseAis(msg);
      if (!u) return;
      const prev = updates.get(u.mmsi);
      updates.set(u.mmsi, prev ? { ...prev, ...u, pos: u.pos ?? prev.pos } : u);
    });
    ws.on("close", (code, reason) => {
      if (stopped) return;
      const delay = Math.min(300_000, 2_000 * 2 ** attempt++) * (0.5 + Math.random());
      log(`ais: disconnected (${code} ${reason.toString() || ""}), retrying in ${Math.round(delay / 1000)}s`);
      setTimeout(connect, delay);
    });
    ws.on("error", (e) => log(`ais: ${e.message}`));
  };
  connect();

  return () => { stopped = true; clearInterval(flushTimer); clearInterval(pruneTimer); ws?.close(); void flush(updates, lastTrack); };
}
