import { createServer } from "node:http";
import type { LiveAircraftRow } from "@osint/db";
import { icaoCountry } from "@osint/schema/aircraft";
import { sink, startSky, type LiveAircraft } from "./sky";

// Standalone aircraft service for hosts without a long-running worker (the site on Vercel asks it over HTTP).
// Same collector as `pnpm sky`, kept in memory instead of the database: nothing to write, free-plan friendly.

// sized for a 512 MB free instance: ~12k aircraft with a point a minute for an hour, points kept as small tuples
const KEEP_MS = 20 * 60_000, TRACK_EVERY_MS = 60_000, TRACK_KEEP_MS = 3_600_000;
type Point = [ms: number, lat: number, lon: number, alt: number | null];
const live = new Map<string, LiveAircraftRow>();
const tracks = new Map<string, Point[]>();

/** Same rules as the database upsert: an older report never overwrites a newer one, known fields are kept */
export function remember(list: LiveAircraft[]) {
  let n = 0;
  for (const a of list) {
    const seenAt = new Date(a.seenAt).toISOString(), prev = live.get(a.hex);
    if (prev && prev.seen_at >= seenAt) continue;
    live.set(a.hex, {
      hex: a.hex, callsign: a.callsign ?? prev?.callsign ?? null, reg: a.reg ?? prev?.reg ?? null, type: a.type ?? prev?.type ?? null,
      mil: a.mil || prev?.mil ? 1 : 0, country: icaoCountry(a.hex)?.iso ?? a.country ?? prev?.country ?? null,
      lat: a.lat, lon: a.lon, alt: a.alt, on_ground: a.onGround ? 1 : 0, gs: a.gs, track: a.track, vrate: a.vrate,
      squawk: a.squawk ?? prev?.squawk ?? null, category: a.category ?? prev?.category ?? null,
      extra: a.extra ? JSON.stringify(a.extra) : prev?.extra ?? null, source: a.source, seen_at: seenAt, first_seen: prev?.first_seen ?? seenAt,
    });
    const t = tracks.get(a.hex) ?? [];
    if (!t.length || a.seenAt - t[t.length - 1][0] >= TRACK_EVERY_MS) t.push([a.seenAt, a.lat, a.lon, a.onGround ? 0 : a.alt]);
    tracks.set(a.hex, t);
    n++;
  }
  return n;
}

export function forget(now = Date.now()) {
  for (const [hex, r] of live) if (now - Date.parse(r.seen_at) > KEEP_MS) { live.delete(hex); tracks.delete(hex); }
  for (const [hex, t] of tracks) {
    const keep = t.filter((p) => now - p[0] <= TRACK_KEEP_MS);
    if (keep.length !== t.length) tracks.set(hex, keep);
  }
}

/** Longitude inside [w, e], also for boxes across the date line or past ±180 */
const lonIn = (lon: number, w: number, e: number) => e - w >= 360 || (((lon - w) % 360) + 360) % 360 <= e - w;

export function inBox(w: number, s: number, e: number, n: number) {
  return [...live.values()].filter((r) => r.lat >= s && r.lat <= n && lonIn(r.lon, w, e));
}

export function startSkyServer(port = Number(process.env.PORT) || 3300, log = console.log) {
  sink.store = async (list) => remember(list);
  sink.prune = async () => forget();
  startSky(log);
  createServer((req, res) => {
    const u = new URL(req.url ?? "/", "http://x"), p = u.searchParams;
    const send = (code: number, body: unknown) => { res.writeHead(code, { "content-type": "application/json", "access-control-allow-origin": "*" }); res.end(JSON.stringify(body)); };
    if (u.pathname === "/health") return send(200, { aircraft: live.size, memoryMb: Math.round(process.memoryUsage().rss / 1e6) });
    if (u.pathname !== "/aircraft") return send(404, { error: "not found" });
    const hex = p.get("hex")?.toLowerCase().replace(/[^0-9a-f]/g, "");
    if (hex) return send(200, { aircraft: live.get(hex) ?? null, track: (tracks.get(hex) ?? []).map(([ms, lat, lon, alt]) => ({ ts: new Date(ms).toISOString(), lat, lon, alt })) });
    const [w, s, e, n] = ["w", "s", "e", "n"].map((k) => Number(p.get(k)));
    if ([w, s, e, n].some((v) => !Number.isFinite(v))) return send(400, { error: "bbox required" });
    send(200, inBox(w, s, e, n));
  }).listen(port, () => log(`sky-server: listening on ${port}`));
}
