import { all, get, batch, type InStatement } from "@osint/db";
import { loadChannels } from "@osint/schema/load";
import { fetchChannel, type TgPost } from "./telegram";
import { extractEvents } from "./extract";
import { locate } from "./gazetteer";
import { ruleEvents } from "./rules";
import { recordMentions, checkCandidates, discoveredChannels } from "./discover";
import { extractReports } from "./reports";

const BATCH = 10;
const BACKFILL_PAGES = 3; // first run per channel: ~60 posts

/** Store new posts; returns how many weren't stored before */
async function savePosts(posts: TgPost[]) {
  if (!posts.length) return 0;
  const ids = JSON.stringify(posts.map((p) => p.postId));
  const known = new Set((await all<{ post_id: number }>("SELECT post_id FROM posts WHERE channel = ? AND post_id IN (SELECT value FROM json_each(?))",
    [posts[0].channel, ids])).map((r) => r.post_id));
  const now = new Date().toISOString();
  const fresh = posts.filter((p) => !known.has(p.postId));
  await batch(fresh.map((p) => ({ sql: `INSERT OR IGNORE INTO posts (channel, post_id, posted_at, text, has_media, views, fetched_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)`, args: [p.channel, p.postId, p.postedAt, p.text, p.hasMedia ? 1 : 0, p.views, now] })));
  return fresh.length;
}

async function fetchNew(handle: string, backfill = BACKFILL_PAGES) {
  const known = (await get<{ n: number }>("SELECT COUNT(*) n FROM posts WHERE lower(channel) = lower(?)", [handle]))?.n ?? 0;
  let page = await fetchChannel(handle);
  let added = await savePosts(page);
  await recordMentions(page);
  // backfill on first run, or keep paging while every post on the page was new (we fell behind)
  for (let i = 1; page.length && (known === 0 ? i < backfill : added === page.length && i < 10); i++) {
    page = await fetchChannel(handle, Math.min(...page.map((p) => p.postId)));
    await recordMentions(page);
    const n = await savePosts(page);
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

async function extractPending(log: (s: string) => void, method: Extractor, channels: string[]) {
  const pending = await all<TgPost>(`SELECT channel, post_id postId, posted_at postedAt, text, has_media hasMedia, views
    FROM posts WHERE extracted = 0 AND length(text) > 20 AND lower(channel) IN (SELECT lower(value) FROM json_each(?)) ORDER BY posted_at LIMIT 200`, [JSON.stringify(channels)]);
  // posts with no text (media only) never become events
  await batch(["UPDATE posts SET extracted = 1 WHERE extracted = 0 AND length(text) <= 20"]);

  const insEvent = (args: Record<string, string | number | null>): InStatement => ({ sql: `INSERT OR IGNORE INTO events
    (channel, post_id, type, event_date, province, city, place_fa, lat, lon, precision, summary_en, summary_fa, confidence, created_at, method)
    VALUES (:channel, :post_id, :type, :event_date, :province, :city, :place_fa, :lat, :lon, :precision, :summary_en, :summary_fa, :confidence, :created_at, :method)`, args });
  const markDone = (post: TgPost): InStatement => ({ sql: "UPDATE posts SET extracted = 1 WHERE channel = ? AND post_id = ?", args: [post.channel, post.postId] });

  let events = 0;
  if (method === "rules") {
    // channels re-send identical "delayed" posts: skip text already mapped in the last 2 days
    // (compare the opening only: re-sends differ in trailing timestamps)
    const writes: InStatement[] = [];
    const thisRun = new Set<string>();
    for (const post of pending) {
        for (const e of ruleEvents(post)) {
          const key = `${post.channel}|${e.type}|${e.excerpt.slice(0, 80)}`;
          if (thisRun.has(key) || await get(`SELECT 1 FROM events WHERE channel = ? AND substr(summary_fa, 1, 80) = substr(?, 1, 80) AND type = ?
            AND event_date >= date(?, '-2 day') LIMIT 1`, [post.channel, e.excerpt, e.type, post.postedAt.slice(0, 10)])) continue;
          thisRun.add(key);
          writes.push(insEvent({
            channel: post.channel, post_id: post.postId, type: e.type, event_date: post.postedAt.slice(0, 10),
            province: e.province, city: e.city, place_fa: null, lat: e.lat, lon: e.lon, precision: e.precision,
            summary_en: e.excerptEn, summary_fa: e.excerpt, confidence: e.confidence,
            created_at: new Date().toISOString(), method: "rules",
          }));
          events++;
        }
        writes.push(markDone(post));
    }
    await batch(writes);
    return { posts: pending.length, events };
  }
  for (let i = 0; i < pending.length; i += BATCH) {
    const chunk = pending.slice(i, i + BATCH);
    const results = await extractEvents(chunk);
    const byId = new Map(results.map((r) => [r.post_id, r.events]));
    const writes: InStatement[] = [];
    for (const post of chunk) {
        for (const e of byId.get(post.postId) ?? []) {
          const loc = locate(e.city, e.province);
          const date = /^\d{4}-\d{2}-\d{2}$/.test(e.event_date) ? e.event_date : post.postedAt.slice(0, 10);
          writes.push(insEvent({
            channel: post.channel, post_id: post.postId, type: e.type, event_date: date,
            province: loc.province, city: loc.city ?? e.city, place_fa: e.place_fa,
            lat: loc.lat, lon: loc.lon, precision: loc.precision,
            summary_en: e.summary_en, summary_fa: e.summary_fa,
            confidence: Math.max(0, Math.min(1, e.confidence)), created_at: new Date().toISOString(), method: "ai",
          }));
          events++;
        }
        // posts the model skipped stay pending and are retried next run
        if (byId.has(post.postId)) writes.push(markDone(post));
    }
    await batch(writes);
    log(`  extracted batch ${i / BATCH + 1}: ${chunk.length} posts`);
  }
  return { posts: pending.length, events };
}

export async function ingestAll(log = console.log) {
  const listed = loadChannels().filter((c) => c.enabled);
  const names = new Set(listed.map((c) => c.handle.toLowerCase()));
  const found = (await discoveredChannels()).filter((c) => !names.has(c.handle));
  for (const ch of [...listed, ...found]) {
    // a channel found by discovery starts from its latest page only
    try { log(`ingest ${ch.handle}: ${await fetchNew(ch.handle, names.has(ch.handle.toLowerCase()) ? BACKFILL_PAGES : 1)} new posts`); }
    catch (e) { log(`ingest ${ch.handle} failed: ${(e as Error).message}`); }
  }
  try { await checkCandidates(log); } catch (e) { log(`discovery failed: ${(e as Error).message}`); }
  const channels = [...listed, ...found];
  try { await extractReports(channels.filter((c) => c.scope === "world").map((c) => c.handle), log); } catch (e) { log(`reports failed: ${(e as Error).message}`); }
  const method = pickExtractor();
  const iran = channels.filter((c) => c.scope !== "world").map((c) => c.handle);
  let r;
  try { r = await extractPending(log, method, iran); }
  catch (e) {
    // posts stay stored with extracted = 0 and are retried on the next run
    log(`extraction stopped: ${(e as Error).message}`);
    return;
  }
  log(`extraction (${method}): ${r.posts} posts → ${r.events} events`);
}

/** Drop keyword-rule events and queue their posts again, e.g. after adding an API key */
export async function resetRuleEvents() {
  const n = (await get<{ n: number }>("SELECT COUNT(*) n FROM events WHERE method = 'rules'"))?.n ?? 0;
  await batch([
    "UPDATE posts SET extracted = 0 WHERE (channel, post_id) IN (SELECT channel, post_id FROM events WHERE method = 'rules')",
    "DELETE FROM events WHERE method = 'rules'",
  ]);
  return n;
}
