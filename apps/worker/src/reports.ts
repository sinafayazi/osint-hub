import { all, batch, type InStatement } from "@osint/db";
import { reportKind, type ReportKind } from "@osint/schema/reports";
import { findPlace } from "./places";
import type { TgPost } from "./telegram";

// Free keyword rules for English OSINT posts worldwide: what happened (reportKind) and where (findPlace).
// Unverified by design: the map labels these as fast reports, not confirmed events.
export interface Report { kind: ReportKind; place: string; country: string; lat: number; lon: number; text: string; precise: boolean }

// defence-industry and policy news names weapons without reporting an event
const BUSINESS = /\b(contracts?|awarded|acquisitions?|acquire[sd]?|invest(ed|ment|ing)|manufactur\w*|production|developing|procure\w*|construct\w*|unveil\w*|demonstrated|exhibition|purchase|to buy|plans to|budget|tender|export deal|signed a deal)\b/i;
// ads some channels append to every post: cut from the ad (and the emoji before it) to the end
const AD = /\s*(?:[^\w\s]{1,3}\s*)?\b(rainbet(\.com)?|casino|sportsbook|non-kyc|promo code)\b[\s\S]*$/i;
const DENIAL = /\b(fake|debunk(ed)?|old video|not (true|real)|no (explosion|attack|strike)s?|false claim|misinformation)\b/i;
// "lat, lon" written in the post (geolocators often give it)
const COORDS = /(?<![\d.])(-?\d{1,2}\.\d{3,7}),\s*(-?\d{1,3}\.\d{3,7})(?![\d.])/;

function clean(text: string) {
  return text.replace(AD, "").replace(/https?:\/\/\S+/g, "").replace(/\s+/g, " ").trim().slice(0, 400);
}

export function postReport(post: Pick<TgPost, "text">): Report | null {
  const text = post.text.replace(AD, "");
  if (text.length < 25 || DENIAL.test(text) || BUSINESS.test(text)) return null;
  const kind = reportKind(text.slice(0, 600));
  if (!kind) return null;
  const place = findPlace(text);
  const c = COORDS.exec(text);
  if (c && Math.abs(Number(c[1])) <= 90 && Math.abs(Number(c[2])) <= 180) {
    return { kind, place: place?.name ?? "", country: place?.cc ?? "", lat: Number(c[1]), lon: Number(c[2]), text: clean(text), precise: true };
  }
  return place ? { kind, place: place.name, country: place.cc, lat: place.lat, lon: place.lon, text: clean(text), precise: false } : null;
}

const FRESH_DAYS = 3, KEEP_DAYS = 14;

/** Turn queued posts from worldwide channels into reports; stale posts are only marked done */
export async function extractReports(channels: string[], log: (s: string) => void = console.log) {
  if (!channels.length) return;
  const posts = await all<{ channel: string; postId: number; postedAt: string; text: string }>(`SELECT channel, post_id postId, posted_at postedAt, text
    FROM posts WHERE extracted = 0 AND lower(channel) IN (SELECT lower(value) FROM json_each(?)) ORDER BY posted_at LIMIT 2000`, [JSON.stringify(channels)]);
  const fresh = new Date(Date.now() - FRESH_DAYS * 86_400_000).toISOString();
  // the same text re-posted by several channels is one report
  const recent = new Set((await all<{ t: string }>("SELECT substr(text, 1, 80) t FROM reports WHERE posted_at >= ?", [fresh])).map((r) => r.t));
  const writes: InStatement[] = [];
  let n = 0;
  for (const p of posts) {
    const r = p.postedAt >= fresh ? postReport(p) : null;
    if (r && !recent.has(r.text.slice(0, 80))) {
      recent.add(r.text.slice(0, 80));
      writes.push({ sql: `INSERT OR IGNORE INTO reports (channel, post_id, posted_at, kind, place, country, lat, lon, precise, text)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, args: [p.channel, p.postId, p.postedAt, r.kind, r.place, r.country, r.lat, r.lon, r.precise ? 1 : 0, r.text] });
      n++;
    }
    writes.push({ sql: "UPDATE posts SET extracted = 1 WHERE channel = ? AND post_id = ?", args: [p.channel, p.postId] });
  }
  writes.push({ sql: "DELETE FROM reports WHERE posted_at < ?", args: [new Date(Date.now() - KEEP_DAYS * 86_400_000).toISOString()] });
  await batch(writes);
  log(`reports: ${posts.length} posts → ${n} reports`);
}
