import { all, batch, get, type InStatement } from "@osint/db";
import { loadChannels } from "@osint/schema/load";
import { fetchChannel, fetchChannelHtml, parseChannelInfo, parseChannelPage, type TgPost } from "./telegram";

// Channels the sources point at (forwards, t.me links, @mentions) are candidates; once several sources point at one,
// its last posts are read and it is switched on if it is big enough and mostly reports conflict and unrest.
const CHECK_PER_RUN = Number(process.env.DISCOVER_PER_RUN ?? 10);
const MAX_ACTIVE = Number(process.env.DISCOVER_MAX ?? 150);
const MIN_SUBSCRIBERS = 5000, MIN_SCORE = 0.25, MAX_SOURCES = 20;

// conflict and unrest words in English, Persian, Arabic, Russian/Ukrainian and Hebrew
const TOPIC = new RegExp([
  "missile", "drone", "\\bUAVs?\\b", "air ?strikes?", "explosions?", "\\bblasts?\\b", "air defen[cs]e", "intercept", "shelling", "artillery",
  "\\bIRGC\\b", "\\bIDF\\b", "hezbollah", "houthis?", "troops", "military", "front ?line", "ballistic", "rockets?", "sirens?", "fighter jets?",
  "warships?", "\\bnavy\\b", "\\battacks?\\b", "protests?", "clashes", "killed", "geolocat",
  "موشک", "پهپاد", "انفجار", "حمله", "پدافند", "سپاه", "نظامی", "شلیک", "اعتراض", "تجمع", "بازداشت", "درگیری",
  "صاروخ", "مسيّ?رة", "غارة", "قصف", "هجوم", "اشتباك", "ракет", "дрон", "БПЛА", "взрыв", "удар", "обстрел", "ПВО", "атак", "вибух",
  "טיל", "צבע אדום", "פיצוץ",
].join("|"), "iu");
const PERSIAN = /[پچژگیک]/g; // letters Persian has and Arabic doesn't

/** "12.3K" / "1.39M" / "980" → number */
export function subscriberCount(s: string | null): number {
  const m = s?.replace(/\s/g, "").match(/^([\d.]+)([KM])?$/i);
  return m ? Math.round(Number(m[1]) * (m[2]?.toUpperCase() === "M" ? 1e6 : m[2] ? 1e3 : 1)) : 0;
}

/** Share of a channel's posts about conflict/unrest, and whether it writes in Persian */
export function assess(posts: Pick<TgPost, "text">[]): { score: number; scope: "iran" | "world" } {
  const texts = posts.map((p) => p.text).filter((t) => t.length > 20);
  if (!texts.length) return { score: 0, scope: "world" };
  const all = texts.join(" ");
  const persian = (all.match(PERSIAN)?.length ?? 0) / all.length;
  return { score: texts.filter((t) => TOPIC.test(t)).length / texts.length, scope: persian > 0.01 ? "iran" : "world" };
}

/** Remember which channels these posts point at */
export async function recordMentions(posts: TgPost[]) {
  const seen = new Map<string, Set<string>>();
  for (const p of posts) for (const h of p.mentions ?? []) (seen.get(h) ?? seen.set(h, new Set()).get(h)!).add(p.channel.toLowerCase());
  const own = new Set(loadChannels().map((c) => c.handle.toLowerCase()));
  for (const h of own) seen.delete(h);
  if (!seen.size) return;
  const known = new Map((await all<{ handle: string; mentions: number; sources: string }>(
    "SELECT handle, mentions, sources FROM tg_channels WHERE handle IN (SELECT value FROM json_each(?))", [JSON.stringify([...seen.keys()])]))
    .map((r) => [r.handle, r]));
  const now = new Date().toISOString();
  await batch([...seen].map(([h, from]): InStatement => {
    const k = known.get(h);
    const sources = [...new Set([...(k ? JSON.parse(k.sources) as string[] : []), ...from])].slice(0, MAX_SOURCES);
    return k
      ? { sql: "UPDATE tg_channels SET mentions = mentions + ?, sources = ? WHERE handle = ?", args: [from.size, JSON.stringify(sources), h] }
      : { sql: "INSERT INTO tg_channels (handle, mentions, sources, first_seen) VALUES (?, ?, ?, ?)", args: [h, from.size, JSON.stringify(sources), now] };
  }));
}

/** Read the most-cited candidates and switch on the ones that qualify */
export async function checkCandidates(log: (s: string) => void = console.log, limit = CHECK_PER_RUN) {
  const active = (await get<{ n: number }>("SELECT COUNT(*) n FROM tg_channels WHERE status = 'active'"))?.n ?? 0;
  if (active >= MAX_ACTIVE) return;
  const due = await all<{ handle: string }>(`SELECT handle FROM tg_channels WHERE status = 'new'
    AND (json_array_length(sources) >= 2 OR mentions >= 3) ORDER BY json_array_length(sources) DESC, mentions DESC LIMIT ?`, [limit]);
  let added = active;
  for (const { handle } of due) {
    let html: string;
    try { html = await fetchChannelHtml(handle); } catch (e) { log(`discover ${handle}: ${(e as Error).message}`); continue; }
    const info = parseChannelInfo(html), posts = parseChannelPage(html);
    const subscribers = subscriberCount(info?.subscribers ?? null);
    const { score, scope } = assess(posts);
    // a private group or a user page has no channel header or no posts
    const ok = !!info && posts.length >= 5 && subscribers >= MIN_SUBSCRIBERS && score >= MIN_SCORE && added < MAX_ACTIVE;
    if (ok) added++;
    await batch([{ sql: `UPDATE tg_channels SET status = ?, scope = ?, title = ?, subscribers = ?, score = ?, checked_at = ? WHERE handle = ?`,
      args: [ok ? "active" : "rejected", scope, info?.title ?? null, subscribers, Math.round(score * 100) / 100, new Date().toISOString(), handle] }]);
    log(`discover ${handle}: ${ok ? "added" : "skipped"} (${info?.title ?? "not a public channel"}, ${subscribers} subscribers, ${Math.round(score * 100)}% on topic, ${scope})`);
  }
}

/** Channels found by discovery that are switched on */
export const discoveredChannels = () => all<{ handle: string; scope: "iran" | "world" }>("SELECT handle, scope FROM tg_channels WHERE status = 'active'");

/** One-off deep pass: read `pages` pages back through every channel for mentions, then check many candidates */
export async function discoverDeep(log: (s: string) => void = console.log, pages = 5) {
  const handles = [...loadChannels().filter((c) => c.enabled).map((c) => c.handle), ...(await discoveredChannels()).map((c) => c.handle)];
  for (const h of handles) {
    let before: number | undefined;
    for (let i = 0; i < pages; i++) {
      const page = await fetchChannel(h, before).catch(() => []);
      if (!page.length) break;
      await recordMentions(page);
      before = Math.min(...page.map((p) => p.postId));
    }
    log(`discover: read ${h}`);
  }
  await checkCandidates(log, 40);
}
