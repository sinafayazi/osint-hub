import "server-only";
import { safeFetchText } from "../safeFetch";
import { hostOf } from "../detect";
import { tx, type Fact, type Item } from "../types";
import { getJson, type Source } from "../run";

const meta = (b: string, key: string) =>
  b.match(new RegExp(`<meta[^>]+(?:property|name)=["']${key}["'][^>]+content=["']([^"']{0,400})`, "i"))?.[1]
  ?? b.match(new RegExp(`<meta[^>]+content=["']([^"']{0,400})["'][^>]+(?:property|name)=["']${key}["']`, "i"))?.[1];

/** Open the page safely and read what it says about itself: title, author, dates, preview image, where it really leads */
export const urlPage: Source = { id: "url.page", async run(q) {
  const url = /^https?:\/\//i.test(q) ? q : `https://${q}`;
  const page = await safeFetchText(url);
  const b = page.body;
  const title = meta(b, "og:title") ?? b.match(/<title[^>]*>([^<]{0,300})/i)?.[1]?.trim() ?? "";
  const image = meta(b, "og:image");
  const links = new Set([...b.matchAll(/href=["'](https?:\/\/[^"']+)["']/gi)].map((m) => { try { return new URL(m[1]).hostname; } catch { return ""; } }).filter(Boolean));
  const facts: Fact[] = [];
  const add = (label: Fact["label"], value: string | undefined, pivot?: Fact["pivot"]) => { if (value) facts.push({ label, value, ...(pivot ? { pivot } : {}) }); };
  add(tx("Title", "عنوان"), title || "—");
  add(tx("Summary", "خلاصه"), meta(b, "og:description") ?? meta(b, "description"));
  add(tx("Site", "سایت"), meta(b, "og:site_name"));
  add(tx("Author", "نویسنده"), meta(b, "author") ?? meta(b, "article:author"));
  add(tx("Published", "تاریخ انتشار"), meta(b, "article:published_time"));
  add(tx("Last changed", "آخرین تغییر"), meta(b, "article:modified_time"));
  if (page.url !== url) add(tx("Really leads to", "در واقع می‌رود به"), page.url);
  add(tx("Website", "وب‌سایت"), hostOf(page.url), "domain");
  add(tx("HTTP status", "وضعیت HTTP"), String(page.status));
  add(tx("Links to other sites", "پیوند به سایت‌های دیگر"), String(links.size));
  return {
    found: true, facts, raw: { url: page.url, status: page.status, headers: Object.fromEntries(page.headers) },
    images: image ? [{ url: new URL(image, page.url).href, caption: tx("Preview image the page shares", "تصویر پیش‌نمایش صفحه").en }] : undefined,
    headline: page.url !== url
      ? tx(`This link redirects to ${hostOf(page.url)}. Page title: "${title || "—"}".`, `این پیوند به ${hostOf(page.url)} هدایت می‌شود. عنوان صفحه: «${title || "—"}».`)
      : tx(`Page title: "${title || "—"}".`, `عنوان صفحه: «${title || "—"}».`),
  };
}};

/** Saved copies of this exact page in the Internet Archive, so you can see it as it was (or after it's deleted) */
export const urlArchive: Source = { id: "url.archive", async run(q) {
  const url = q.replace(/^https?:\/\//i, "");
  const rows = await getJson<string[][]>(`https://web.archive.org/cdx/search/cdx?url=${encodeURIComponent(url)}&output=json&fl=timestamp,statuscode&collapse=digest&limit=500`, { timeout: 20_000 });
  const snaps = rows.slice(1);
  const many = snaps.length >= 500 ? "500+" : String(snaps.length); // the query stops at 500
  const when = (ts: string) => `${ts.slice(0, 4)}-${ts.slice(4, 6)}-${ts.slice(6, 8)} ${ts.slice(8, 10)}:${ts.slice(10, 12)}`;
  const items: Item[] = [...snaps].reverse().slice(0, 12).map(([ts, code]) => ({ title: when(ts), sub: `HTTP ${code}`, url: `https://web.archive.org/web/${ts}/${url}` }));
  items.push({ title: "archive.today", sub: tx("Another archive; search it for this page", "آرشیو دیگر؛ این صفحه را آنجا جست‌وجو کنید").en, url: `https://archive.ph/${encodeURIComponent(`https://${url}`)}` });
  return {
    found: snaps.length > 0, items, raw: snaps.length,
    facts: snaps.length ? [{ label: tx("First saved", "اولین ذخیره"), value: when(snaps[0][0]) }, { label: tx("Last saved", "آخرین ذخیره"), value: when(snaps[snaps.length - 1][0]) },
      { label: tx("Different versions", "نسخه‌های متفاوت"), value: many }] : undefined,
    headline: snaps.length
      ? tx(`The Internet Archive kept ${many} different versions of this page.`, `آرشیو اینترنت ${many} نسخهٔ متفاوت از این صفحه نگه داشته است.`)
      : tx("The Internet Archive never saved this exact page.", "آرشیو اینترنت هرگز همین صفحه را ذخیره نکرده است."),
  };
}};
