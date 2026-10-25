import { inflateRawSync } from "node:zlib";
import { getDb } from "@osint/db";
import { parseGdelt, type WorldRow } from "@osint/schema/world";

// GDELT 2.0 publishes a new events file every 15 minutes (free, no key)
const BASE = "https://data.gdeltproject.org/gdeltv2";
const KEEP_DAYS = 8, MAX_URLS = 5;

/** The first file inside a zip, found through the central directory (works when local headers leave sizes out) */
export function unzipFirst(zip: Buffer): Buffer {
  const eocd = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocd < 0) throw new Error("not a zip");
  const cd = zip.readUInt32LE(eocd + 16);
  if (zip.readUInt32LE(cd) !== 0x02014b50) throw new Error("bad zip directory");
  const method = zip.readUInt16LE(cd + 10), size = zip.readUInt32LE(cd + 20), local = zip.readUInt32LE(cd + 42);
  const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
  const data = zip.subarray(start, start + size);
  if (method === 0) return data;
  if (method === 8) return inflateRawSync(data);
  throw new Error(`zip method ${method}`);
}

/** File stamps (YYYYMMDDHHMMSS, every 15 min) for the last `hours`, newest first */
export function stamps(now: number, hours: number): string[] {
  const q = 15 * 60_000, last = Math.floor(now / q) * q;
  return Array.from({ length: (hours * 60) / 15 }, (_, i) => new Date(last - i * q).toISOString().replace(/\D/g, "").slice(0, 14));
}

const host = (u: string) => { try { return new URL(u).hostname; } catch { return ""; } };

/** Merge a file's rows into world_events: one row per day, kind and place, with counts added up */
export function storeWorld(rows: WorldRow[], seenAt: string) {
  const db = getDb();
  const get = db.prepare("SELECT urls, actors FROM world_events WHERE key = ?");
  const ins = db.prepare(`INSERT INTO world_events (key, day, kind, code, lat, lon, place, country, actors, mentions, sources, articles, urls, precise, first_seen, last_seen)
    VALUES (@key, @day, @kind, @code, @lat, @lon, @place, @country, @actors, @mentions, @sources, @articles, @urls, @precise, @seenAt, @seenAt)
    ON CONFLICT(key) DO UPDATE SET mentions = mentions + @mentions, sources = sources + @sources, articles = articles + @articles,
      urls = @urls, actors = @actors, last_seen = @seenAt`);
  // immediate: take the write lock up front; a read-then-write transaction fails at once (no waiting) if another process wrote meanwhile
  db.transaction(() => {
    for (const r of rows) {
      const key = `${r.day}|${r.kind}|${r.lat.toFixed(2)},${r.lon.toFixed(2)}`;
      const prev = get.get(key) as { urls: string; actors: string } | undefined;
      // up to five links, one per news site
      const urls: string[] = prev ? JSON.parse(prev.urls) : [];
      if (r.url && urls.length < MAX_URLS && !urls.some((u) => host(u) === host(r.url))) urls.push(r.url);
      const actors = new Set<string>(prev ? JSON.parse(prev.actors) : []);
      for (const a of [r.actor1, r.actor2]) if (a && actors.size < 6) actors.add(a);
      ins.run({ ...r, key, urls: JSON.stringify(urls), actors: JSON.stringify([...actors]), precise: r.precise ? 1 : 0, seenAt });
    }
  }).immediate();
}

async function processFile(stamp: string): Promise<number> {
  const res = await fetch(`${BASE}/${stamp}.export.CSV.zip`, { signal: AbortSignal.timeout(60_000) });
  // a quarter-hour GDELT skipped: remember it so it isn't asked for again
  if (res.status === 404) return 0;
  if (!res.ok) throw new Error(`GDELT HTTP ${res.status}`);
  const text = unzipFirst(Buffer.from(await res.arrayBuffer())).toString("utf8");
  const rows = text.split("\n").map((l) => parseGdelt(l.split("\t"))).filter((r): r is WorldRow => !!r);
  storeWorld(rows, new Date().toISOString());
  return rows.length;
}

/** Fetch every 15-minute file of the last 24 h we haven't processed yet, then drop old events */
export async function updateWorld(log = console.log) {
  const db = getDb();
  const done = db.prepare("SELECT 1 FROM world_files WHERE name = ?");
  const mark = db.prepare("INSERT OR IGNORE INTO world_files (name, at) VALUES (?, ?)");
  let files = 0, events = 0;
  // the newest file appears a few minutes after its quarter-hour: start one step back
  for (const s of stamps(Date.now() - 5 * 60_000, 24)) {
    if (done.get(s)) continue;
    events += await processFile(s);
    mark.run(s, new Date().toISOString());
    files++;
  }
  const cutoff = new Date(Date.now() - KEEP_DAYS * 86_400_000).toISOString();
  db.prepare("DELETE FROM world_events WHERE day < ?").run(cutoff.slice(0, 10));
  db.prepare("DELETE FROM world_files WHERE at < ?").run(cutoff);
  if (files) log(`world: ${files} GDELT files, ${events} conflict/protest rows`);
}
