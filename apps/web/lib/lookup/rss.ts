// Client-safe RSS reading for the news source.

export const clean = (s: string) => s.replace(/<!\[CDATA\[|\]\]>/g, "").replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&quot;/g, '"')
  .replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim();
const day = (d: string) => { const t = new Date(d); return Number.isNaN(t.getTime()) ? "" : t.toISOString().slice(0, 10); };

export interface NewsItem { title: string; url: string; source: string; date: string }

/** RSS <item>s → articles; Google News puts the outlet in <source> and also at the end of the title */
export function parseRss(xml: string): NewsItem[] {
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, it]) => {
    const tag = (n: string) => clean(it.match(new RegExp(`<${n}[^>]*>([\\s\\S]*?)</${n}>`))?.[1] ?? "");
    const source = tag("source") || (() => { try { return new URL(tag("link")).hostname.replace(/^www\./, ""); } catch { return ""; } })();
    const title = tag("title").replace(new RegExp(`\\s+-\\s+${source.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`), "");
    return { title, url: tag("link"), source, date: day(tag("pubDate")) };
  }).filter((n) => n.title && n.url);
}

