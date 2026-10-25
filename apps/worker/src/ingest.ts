import { getDb } from "@osint/db";
import { loadChannels } from "@osint/schema/load";
import { fetchChannel, type TgPost } from "./telegram";
import { extractEvents } from "./extract";
import { locate } from "./gazetteer";
import { ruleEvents } from "./rules";

const BATCH = 10;
const BACKFILL_PAGES = 3; // first run per channel: ~60 posts

function savePosts(posts: TgPost[]) {
  const ins = getDb().prepare(`INSERT OR IGNORE INTO posts (channel, post_id, posted_at, text, has_media, views, fetched_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)`);
  const now = new Date().toISOString();
  let added = 0;
  for (const p of posts) added += ins.run(p.channel, p.postId, p.postedAt, p.text, p.hasMedia ? 1 : 0, p.views, now).changes;
  return added;
}

async function fetchNew(handle: string) {
  const db = getDb();
  const known = (db.prepare("SELECT COUNT(*) n FROM posts WHERE channel = ?").get(handle) as { n: number }).n;
  let page = await fetchChannel(handle);
  let added = savePosts(page);
  // backfill on first run, or keep paging while every post on the page was new (we fell behind)
  for (let i = 1; page.length && (known === 0 ? i < BACKFILL_PAGES : added === page.length && i < 10); i++) {
    page = await fetchChannel(handle, Math.min(...page.map((p) => p.postId)));
    const n = savePosts(page);
    added += n;
    if (known > 0 && n < page.length) break;
  }
  return added;
}

type Extractor = "ai" | "rules";

/** EXTRACTOR=ai|rules forces a method; default uses Claude when credentials exist, else free keyword rules */
function pickExtractor(): Extractor {
  const forced = process.env.EXTRACTOR;
  if (forced === "ai" || forced === "rules") return forced;
  return process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || process.env.ANTHROPIC_PROFILE ? "ai" : "rules";
}

async function extractPending(log: (s: string) => void, method: Extractor) {
  const db = getDb();
  const pending = db.prepare(`SELECT channel, post_id postId, posted_at postedAt, text, has_media hasMedia, views
    FROM posts WHERE extracted = 0 AND length(text) > 20 ORDER BY posted_at LIMIT 200`).all() as TgPost[];
  // posts with no text (media only) never become events
  db.prepare("UPDATE posts SET extracted = 1 WHERE extracted = 0 AND length(text) <= 20").run();

  const insEvent = db.prepare(`INSERT OR IGNORE INTO events
    (channel, post_id, type, event_date, province, city, place_fa, lat, lon, precision, summary_en, summary_fa, confidence, created_at, method)
    VALUES (@channel, @post_id, @type, @event_date, @province, @city, @place_fa, @lat, @lon, @precision, @summary_en, @summary_fa, @confidence, @created_at, @method)`);
  const markDone = db.prepare("UPDATE posts SET extracted = 1 WHERE channel = ? AND post_id = ?");

  let events = 0;
  if (method === "rules") {
    // channels re-send identical "delayed" posts: skip text already mapped in the last 2 days
    // (compare the opening only: re-sends differ in trailing timestamps)
    const seen = db.prepare(`SELECT 1 FROM events WHERE channel = ? AND substr(summary_fa, 1, 80) = substr(?, 1, 80) AND type = ?
      AND event_date >= date(?, '-2 day') LIMIT 1`);
    db.transaction(() => {
      for (const post of pending) {
        for (const e of ruleEvents(post)) {
          if (seen.get(post.channel, e.excerpt, e.type, post.postedAt.slice(0, 10))) continue;
          insEvent.run({
            channel: post.channel, post_id: post.postId, type: e.type, event_date: post.postedAt.slice(0, 10),
            province: e.province, city: e.city, place_fa: null, lat: e.lat, lon: e.lon, precision: e.precision,
            summary_en: e.excerptEn, summary_fa: e.excerpt, confidence: e.confidence,
            created_at: new Date().toISOString(), method: "rules",
          });
          events++;
        }
        markDone.run(post.channel, post.postId);
      }
    })();
    return { posts: pending.length, events };
  }
  for (let i = 0; i < pending.length; i += BATCH) {
    const batch = pending.slice(i, i + BATCH);
    const results = await extractEvents(batch);
    const byId = new Map(results.map((r) => [r.post_id, r.events]));
    db.transaction(() => {
      for (const post of batch) {
        for (const e of byId.get(post.postId) ?? []) {
          const loc = locate(e.city, e.province);
          const date = /^\d{4}-\d{2}-\d{2}$/.test(e.event_date) ? e.event_date : post.postedAt.slice(0, 10);
          insEvent.run({
            channel: post.channel, post_id: post.postId, type: e.type, event_date: date,
            province: loc.province, city: loc.city ?? e.city, place_fa: e.place_fa,
            lat: loc.lat, lon: loc.lon, precision: loc.precision,
            summary_en: e.summary_en, summary_fa: e.summary_fa,
            confidence: Math.max(0, Math.min(1, e.confidence)), created_at: new Date().toISOString(), method: "ai",
          });
          events++;
        }
        // posts the model skipped stay pending and are retried next run
        if (byId.has(post.postId)) markDone.run(post.channel, post.postId);
      }
    })();
    log(`  extracted batch ${i / BATCH + 1}: ${batch.length} posts`);
  }
  return { posts: pending.length, events };
}

export async function ingestAll(log = console.log) {
  for (const ch of loadChannels().filter((c) => c.enabled)) {
    try { log(`ingest ${ch.handle}: ${await fetchNew(ch.handle)} new posts`); }
    catch (e) { log(`ingest ${ch.handle} failed: ${(e as Error).message}`); }
  }
  const method = pickExtractor();
  let r;
  try { r = await extractPending(log, method); }
  catch (e) {
    // posts stay stored with extracted = 0 and are retried on the next run
    log(`extraction stopped: ${(e as Error).message}`);
    return;
  }
  log(`extraction (${method}): ${r.posts} posts → ${r.events} events`);
}

/** Drop keyword-rule events and queue their posts again, e.g. after adding an API key */
export function resetRuleEvents() {
  const db = getDb();
  return db.transaction(() => {
    const n = db.prepare(`UPDATE posts SET extracted = 0 WHERE (channel, post_id) IN
      (SELECT channel, post_id FROM events WHERE method = 'rules')`).run().changes;
    db.prepare("DELETE FROM events WHERE method = 'rules'").run();
    return n;
  })();
}
