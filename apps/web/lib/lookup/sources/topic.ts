import "server-only";
import { recentEvents, worldEvents } from "@osint/db";
import { gdeltKind, titleFromUrl } from "@osint/schema/world";
import { parseChannelPage, type TgPost } from "worker/src/telegram";
import { channels } from "@/lib/data";
import { tx, type Item } from "../types";
import { getJson, type Source } from "../run";
import { parseRss, clean } from "../rss";

const UA = { "user-agent": "Mozilla/5.0 (compatible; osint-hub/0.1)" };
const isPersian = (q: string) => /[؀-ۿ]/.test(q);
const day = (d: string | number) => { const t = new Date(d); return Number.isNaN(t.getTime()) ? "" : t.toISOString().slice(0, 10); };

async function rss(url: string) {
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(15_000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return parseRss(await r.text());
}

/** News articles from Google News and Bing News (both free RSS), newest first, one per headline */
export const topicNews: Source = { id: "topic.news", async run(q) {
  const e = encodeURIComponent(q);
  const google = isPersian(q) ? `https://news.google.com/rss/search?q=${e}&hl=fa&gl=IR&ceid=IR:fa` : `https://news.google.com/rss/search?q=${e}&hl=en-US&gl=US&ceid=US:en`;
  const lists = await Promise.all([rss(google).catch(() => []), rss(`https://www.bing.com/news/search?q=${e}&format=rss`).catch(() => [])]);
  const seen = new Set<string>();
  const all = lists.flat().filter((n) => { const k = n.title.toLowerCase().slice(0, 80); return !seen.has(k) && seen.add(k); })
    .sort((a, b) => b.date.localeCompare(a.date)).slice(0, 30);
  const items: Item[] = all.map((n) => ({ title: n.title, sub: [n.source, n.date].filter(Boolean).join(" · "), url: n.url }));
  const outlets = new Set(all.map((n) => n.source)).size;
  return {
    found: items.length > 0, items, raw: all,
    headline: items.length
      ? tx(`${items.length} recent news articles from ${outlets} outlets (Google News, Bing News).`, `${items.length} خبر اخیر از ${outlets} رسانه (Google News و Bing News).`)
      : tx("No recent news articles found.", "خبر اخیری پیدا نشد."),
  };
}};

/** Posts mentioning the query in the Telegram channels we follow, using each channel's public search */
export const topicTelegram: Source = { id: "topic.telegram", async run(q) {
  const handles = channels().filter((c) => c.enabled).map((c) => c.handle);
  const pages = await Promise.all(handles.map((h) =>
    fetch(`https://t.me/s/${h}?q=${encodeURIComponent(q)}`, { headers: UA, signal: AbortSignal.timeout(15_000) })
      .then((r) => r.text()).then(parseChannelPage).catch(() => [] as TgPost[])));
  const posts = pages.flat().filter((p) => p.text).sort((a, b) => b.postedAt.localeCompare(a.postedAt)).slice(0, 30);
  const items: Item[] = posts.map((p) => ({
    title: p.text.length > 180 ? `${p.text.slice(0, 180)}…` : p.text,
    sub: [`@${p.channel}`, day(p.postedAt), p.views && `${p.views} views`].filter(Boolean).join(" · "),
    url: `https://t.me/${p.channel}/${p.postId}`,
  }));
  return {
    found: items.length > 0, items, raw: posts,
    headline: items.length
      ? tx(`${items.length} posts in the Telegram channels we follow (${handles.map((h) => `@${h}`).join(", ")}).`, `${items.length} پست در کانال‌های تلگرامی که دنبال می‌کنیم (${handles.map((h) => `@${h}`).join("، ")}).`)
      : tx("No posts about this in the Telegram channels we follow.", "در کانال‌های تلگرامی که دنبال می‌کنیم پستی دربارهٔ این نیست."),
  };
}};

/** Encyclopedia articles: Persian Wikipedia for Persian text, English otherwise (and both for names) */
export const topicWiki: Source = { id: "topic.wiki", async run(q) {
  const langs = isPersian(q) ? ["fa", "en"] : ["en", "fa"];
  const res = await Promise.all(langs.map((l) => getJson<{ query: { search: { title: string; snippet: string; timestamp: string }[] } }>(
    `https://${l}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(q)}&format=json&srlimit=6&origin=*`)
    .then((r) => r.query.search.map((s) => ({ ...s, lang: l }))).catch(() => [])));
  const hits = res.flat();
  const items: Item[] = hits.map((h) => ({
    title: h.title, sub: `${h.lang}.wikipedia · ${clean(h.snippet).slice(0, 160)}`,
    url: `https://${h.lang}.wikipedia.org/wiki/${encodeURIComponent(h.title.replace(/ /g, "_"))}`,
  }));
  return {
    found: items.length > 0, items, raw: hits,
    headline: items.length ? tx(`${items.length} Wikipedia articles mention this.`, `${items.length} مقالهٔ ویکی‌پدیا به این اشاره دارد.`)
      : tx("No Wikipedia article mentions this.", "هیچ مقاله‌ای در ویکی‌پدیا به این اشاره نمی‌کند."),
  };
}};

/** Events on our own map that match: Iran events by their summary, world events by place, actors or headline */
export const topicEvents: Source = { id: "topic.events", async run(q) {
  const term = q.toLowerCase();
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
  const iran = (await recentEvents(since)).filter((e) => [e.summary_en, e.summary_fa, e.city, e.province].some((s) => s?.toLowerCase().includes(term)));
  const world = (await worldEvents(new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10), 3)).filter((e) => gdeltKind(e.code)).filter((e) => {
    const urls = JSON.parse(e.urls) as string[];
    return [e.place, e.actors, ...urls.map(titleFromUrl)].some((s) => s.toLowerCase().includes(term));
  });
  const items: Item[] = [
    ...iran.slice(0, 15).map((e) => ({ title: e.summary_en ?? e.summary_fa ?? "", sub: `Iran · ${e.type} · ${e.event_date} · ${e.city ?? e.province ?? ""}`,
      url: `/en/map?l=events&v=${e.lat},${e.lon},8` })),
    ...world.slice(0, 15).map((e) => ({ title: titleFromUrl((JSON.parse(e.urls) as string[])[0] ?? ""), sub: `${e.kind} · ${e.day} · ${e.place} · ${e.articles} articles`,
      url: `/en/map?l=world&v=${e.lat},${e.lon},7` })),
  ];
  const points = [...iran, ...world].filter((e) => e.lat != null && e.lon != null).slice(0, 50).map((e) => ({ lat: e.lat!, lon: e.lon! }));
  return {
    found: items.length > 0, items, points, raw: { iran: iran.length, world: world.length },
    headline: items.length
      ? tx(`${iran.length} Iran events (30 days) and ${world.length} world events (7 days) on our live map match.`, `${iran.length} رویداد ایران (30 روز) و ${world.length} رویداد جهانی (7 روز) روی نقشهٔ زنده منطبق است.`)
      : tx("Nothing on our live map matches this yet.", "هنوز چیزی روی نقشهٔ زنده با این منطبق نیست."),
  };
}};
