import "server-only";
import { parseChannelPage, parseChannelInfo, type TgPost } from "worker/src/telegram";
import { tx, type Fact, type Item } from "../types";
import type { Source } from "../run";

export function cleanHandle(q: string) {
  const h = q.trim().replace(/^(https?:\/\/)?(t\.me\/)(s\/)?/i, "").replace(/^@/, "").replace(/[/?#].*$/, "");
  if (!/^[A-Za-z0-9_]{4,32}$/.test(h)) throw new Error("not a valid Telegram channel name");
  return h;
}

/** "312K" → 312000 */
export const viewsNum = (v: string | null) => {
  const m = v?.match(/^([\d.]+)([KM]?)$/);
  return m ? Math.round(parseFloat(m[1]) * (m[2] === "M" ? 1e6 : m[2] === "K" ? 1e3 : 1)) : 0;
};

const top = (xs: string[], n = 10) => Object.entries(xs.reduce<Record<string, number>>((a, x) => ({ ...a, [x]: (a[x] ?? 0) + 1 }), {}))
  .sort((a, b) => b[1] - a[1]).slice(0, n);

const page = (h: string, before?: number) =>
  fetch(`https://t.me/s/${h}${before ? `?before=${before}` : ""}`, { signal: AbortSignal.timeout(15_000), headers: { "user-agent": "Mozilla/5.0" } }).then((r) => r.text());

export const telegramChannel: Source = { id: "telegram.channel", async run(q) {
  const h = cleanHandle(q);
  const first = await page(h);
  const info = parseChannelInfo(first);
  if (!info) return { found: false, headline: tx("No public channel with this name (or it only allows reading inside the app).", "کانال عمومی با این نام نیست (یا فقط داخل اپ قابل خواندن است)."), raw: null };
  let posts: TgPost[] = parseChannelPage(first);
  // two more pages back gives ~60 posts, enough for rates and sources
  for (let i = 0; i < 2 && posts.length; i++) posts = [...parseChannelPage(await page(h, Math.min(...posts.map((p) => p.postId)))), ...posts];

  const times = posts.map((p) => Date.parse(p.postedAt)).sort((a, b) => a - b);
  const days = times.length > 1 ? Math.max(1, (times[times.length - 1] - times[0]) / 86_400_000) : 1;
  const views = posts.map((p) => viewsNum(p.views)).filter(Boolean);
  const links = posts.flatMap((p) => p.links ?? []);
  const domains = top(links.map((l) => { try { return new URL(l).hostname.replace(/^www\./, ""); } catch { return ""; } }).filter((d) => d && d !== "t.me"));
  const channels = top(links.filter((l) => /^https?:\/\/t\.me\/[A-Za-z0-9_]{4,}/.test(l)).map((l) => l.split("/")[3]).filter((c) => c.toLowerCase() !== h.toLowerCase()));
  const forwards = top(posts.map((p) => p.forwardedFrom).filter((x): x is string => !!x));

  const facts: Fact[] = [
    { label: tx("Name", "نام"), value: info.title },
    ...(info.subscribers ? [{ label: tx("Subscribers", "مشترکان"), value: info.subscribers }] : []),
    { label: tx("Posts analysed", "پست‌های بررسی‌شده"), value: `${posts.length} (${times.length ? new Date(times[0]).toISOString().slice(0, 10) : "?"} →)` },
    { label: tx("Posts per day", "پست در روز"), value: (posts.length / days).toFixed(1) },
    ...(views.length ? [{ label: tx("Average views", "میانگین بازدید"), value: Math.round(views.reduce((a, b) => a + b, 0) / views.length).toLocaleString("en-US") }] : []),
    { label: tx("Posts with photo/video", "پست‌های دارای عکس/ویدیو"), value: `${Math.round((posts.filter((p) => p.hasMedia).length / Math.max(1, posts.length)) * 100)}%` },
    ...(info.description ? [{ label: tx("Description", "توضیحات"), value: info.description.slice(0, 400) }] : []),
  ];
  const items: Item[] = [
    ...forwards.map(([n, c]) => ({ title: n, sub: `↪ ${c}×` })),
    ...channels.map(([n, c]) => ({ title: n, sub: `${c}×`, pivot: "telegram" as const })),
    ...domains.map(([d, c]) => ({ title: d, sub: `${c}×`, pivot: "domain" as const })),
  ];
  return {
    found: true, facts, items, raw: { info, posts: posts.map(({ text, ...p }) => ({ ...p, text: text.slice(0, 200) })) },
    headline: tx(`"${info.title}" posts about ${(posts.length / days).toFixed(1)} times a day${info.subscribers ? ` to ${info.subscribers} subscribers` : ""}. Below: the channels it forwards or links to and the sites it shares most.`,
                 `«${info.title}» روزانه حدود ${(posts.length / days).toFixed(1)} پست${info.subscribers ? ` برای ${info.subscribers} مشترک` : ""} منتشر می‌کند. پایین: کانال‌هایی که از آن‌ها بازنشر یا به آن‌ها لینک می‌دهد و سایت‌هایی که بیشتر هم‌رسانی می‌کند.`),
  };
}};
