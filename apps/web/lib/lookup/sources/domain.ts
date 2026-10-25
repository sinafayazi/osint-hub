import "server-only";
import { resolve4, resolve6, resolveMx, resolveNs, resolveTxt } from "node:dns/promises";
import { tx, type CardData, type Fact, type Item } from "../types";
import { hostOf } from "../detect";
import { getJson } from "../run";
import type { Source } from "../run";
import { safeFetchText } from "../safeFetch";
import { rdap, entityNames, rdapEvent } from "./rdap";

const none = async <T>(p: Promise<T>, fallback: T) => p.catch(() => fallback);

export const domainRdap: Source = { id: "domain.rdap", async run(q) {
  const d = await rdap("domain", hostOf(q));
  const facts: Fact[] = [
    { label: tx("Registrar", "ثبت‌کننده"), value: entityNames(d, "registrar").join(", ") },
    { label: tx("Owner", "مالک"), value: entityNames(d, "registrant").join(", ") || "—" },
    { label: tx("Registered", "تاریخ ثبت"), value: rdapEvent(d, "registration") ?? "—" },
    { label: tx("Expires", "انقضا"), value: rdapEvent(d, "expiration") ?? "—" },
    { label: tx("Last changed", "آخرین تغییر"), value: rdapEvent(d, "last changed") ?? "—" },
    ...(d.nameservers ?? []).map((n) => ({ label: tx("Name server", "نیم‌سرور"), value: n.ldhName.toLowerCase(), pivot: "domain" as const })),
  ];
  const created = rdapEvent(d, "registration");
  const young = created && Date.now() - Date.parse(created) < 90 * 86_400_000;
  return {
    found: true, facts, raw: d,
    headline: young
      ? tx(`Registered recently (${created}) — new domains are a common warning sign for scams.`, `به‌تازگی ثبت شده (${created}) — دامنه‌های تازه نشانه‌ی رایج کلاهبرداری‌اند.`)
      : tx(`Registered ${created ?? "on an unknown date"} through ${entityNames(d, "registrar")[0] ?? "an unknown registrar"}.`,
           `ثبت‌شده ${created ? `در ${created}` : "در تاریخ نامعلوم"} از طریق ${entityNames(d, "registrar")[0] ?? "ثبت‌کننده‌ی نامعلوم"}.`),
  };
}};

export const domainDns: Source = { id: "domain.dns", async run(q) {
  const h = hostOf(q);
  const [a, aaaa, mx, ns, txt] = await Promise.all([none(resolve4(h), []), none(resolve6(h), []), none(resolveMx(h), []), none(resolveNs(h), []), none(resolveTxt(h), [])]);
  const facts: Fact[] = [
    ...a.map((v) => ({ label: tx("IPv4", "IPv4"), value: v, pivot: "ip" as const })),
    ...aaaa.map((v) => ({ label: tx("IPv6", "IPv6"), value: v, pivot: "ip" as const })),
    ...mx.sort((x, y) => x.priority - y.priority).map((m) => ({ label: tx("Mail server", "سرور ایمیل"), value: m.exchange, pivot: "domain" as const })),
    ...ns.map((v) => ({ label: tx("Name server", "نیم‌سرور"), value: v, pivot: "domain" as const })),
    ...txt.map((t) => ({ label: tx("TXT", "TXT"), value: t.join("") })),
  ];
  const cf = ns.some((n) => /cloudflare/i.test(n));
  return {
    found: facts.length > 0, facts, raw: { a, aaaa, mx, ns, txt },
    headline: a.length === 0 ? tx("The domain does not point to any server right now.", "این دامنه الان به هیچ سروری اشاره نمی‌کند.")
      : cf ? tx("Hosted behind Cloudflare, which hides the real server. Check the certificate and archive cards for older clues.", "پشت کلادفلر است و سرور واقعی پنهان است. برای سرنخ‌های قدیمی‌تر کارت‌های گواهی و آرشیو را ببینید.")
      : tx(`Points to ${a.length} server address(es); click one to investigate it.`, `به ${a.length} آدرس سرور اشاره می‌کند؛ روی هر کدام بزنید تا بررسی شود.`),
  };
}};

export const domainCerts: Source = { id: "domain.certs", async run(q) {
  const h = hostOf(q);
  const certs = await getJson<{ dns_names?: string[]; not_before?: string }[]>(
    `https://api.certspotter.com/v1/issuances?domain=${encodeURIComponent(h)}&include_subdomains=true&expand=dns_names`);
  const names = [...new Set(certs.flatMap((c) => c.dns_names ?? []).map((n) => n.replace(/^\*\./, "").toLowerCase()))]
    .filter((n) => n !== h && n.endsWith(h)).sort();
  return {
    found: names.length > 0, raw: certs,
    items: names.slice(0, 300).map((n) => ({ title: n, pivot: "domain" as const })),
    headline: names.length
      ? tx(`${names.length} subdomains appear in public security certificates — often staging, mail or admin sites.`, `${names.length} زیردامنه در گواهی‌های امنیتی عمومی دیده می‌شود — اغلب سایت‌های آزمایشی، ایمیل یا مدیریت.`)
      : tx("No subdomains found in recent certificates.", "در گواهی‌های اخیر زیردامنه‌ای پیدا نشد."),
  };
}};

export const domainArchive: Source = { id: "domain.archive", async run(q) {
  const h = hostOf(q);
  // one row per month of captures
  const rows = await getJson<string[][]>(`https://web.archive.org/cdx/search/cdx?url=${encodeURIComponent(h)}&output=json&fl=timestamp,statuscode&collapse=timestamp:6&limit=1000`, { timeout: 20_000 });
  const caps = rows.slice(1);
  const fmt = (t: string) => `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)}`;
  if (!caps.length) return { found: false, headline: tx("The Internet Archive has never saved this site.", "آرشیو اینترنت هرگز این سایت را ذخیره نکرده است."), raw: rows };
  const first = fmt(caps[0][0]), last = fmt(caps[caps.length - 1][0]);
  return {
    found: true, raw: rows,
    facts: [
      { label: tx("First saved", "اولین ذخیره"), value: first },
      { label: tx("Last saved", "آخرین ذخیره"), value: last },
      { label: tx("Months with copies", "ماه‌های دارای نسخه"), value: String(caps.length) },
    ],
    items: [caps[0], caps[caps.length - 1]].map((c) => ({ title: fmt(c[0]), sub: `HTTP ${c[1]}`, url: `https://web.archive.org/web/${c[0]}/${h}` })),
    headline: tx(`Saved by the Internet Archive since ${first}: older copies can show past owners, contacts and content.`, `از ${first} در آرشیو اینترنت ذخیره شده: نسخه‌های قدیمی می‌توانند مالکان، اطلاعات تماس و محتوای قبلی را نشان دهند.`),
  };
}};

const ID_PATTERNS: [RegExp, string][] = [
  [/\bUA-\d{4,10}-\d{1,4}\b/g, "Google Analytics (old)"], [/\bG-[A-Z0-9]{8,12}\b/g, "Google Analytics 4"],
  [/\bGTM-[A-Z0-9]{5,8}\b/g, "Google Tag Manager"], [/\bca-pub-\d{10,20}\b/g, "AdSense"],
  [/fbq\(\s*['"]init['"]\s*,\s*['"](\d{10,20})['"]/g, "Facebook Pixel"], [/\bym\((\d{6,10})/g, "Yandex Metrica"],
];
const SOCIAL = /https?:\/\/(?:www\.)?(?:t\.me|telegram\.me|instagram\.com|x\.com|twitter\.com|facebook\.com|youtube\.com|linkedin\.com|github\.com)\/[A-Za-z0-9_.\-/@]+/g;

export const domainSite: Source = { id: "domain.site", async run(q) {
  const h = hostOf(q);
  const page = await safeFetchText(`https://${h}/`).catch(() => safeFetchText(`http://${h}/`));
  const b = page.body;
  const title = b.match(/<title[^>]*>([^<]{0,200})/i)?.[1]?.trim() ?? "";
  const desc = b.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']{0,300})/i)?.[1] ?? "";
  const gen = b.match(/<meta[^>]+name=["']generator["'][^>]+content=["']([^"']{0,100})/i)?.[1];
  const ids: Fact[] = [];
  for (const [re, label] of ID_PATTERNS) for (const m of b.matchAll(re)) ids.push({ label: tx(label, label), value: m[1] ?? m[0] });
  const uniq = <T extends { value: unknown }>(xs: T[]) => xs.filter((x, i) => xs.findIndex((y) => y.value === x.value) === i);
  const emails = [...new Set(b.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) ?? [])].filter((e) => !/\.(png|jpg|svg|webp)$/i.test(e)).slice(0, 20);
  const socials = [...new Set(b.match(SOCIAL) ?? [])].slice(0, 30);
  const facts: Fact[] = [
    { label: tx("Title", "عنوان"), value: title || "—" },
    ...(desc ? [{ label: tx("Description", "توضیح"), value: desc }] : []),
    { label: tx("HTTP status", "وضعیت HTTP"), value: String(page.status) },
    ...(page.headers.get("server") ? [{ label: tx("Server", "سرور"), value: page.headers.get("server")! }] : []),
    ...(page.headers.get("x-powered-by") ? [{ label: tx("Powered by", "فناوری"), value: page.headers.get("x-powered-by")! }] : []),
    ...(gen ? [{ label: tx("Generator", "سازنده"), value: gen }] : []),
    ...uniq(ids),
    ...emails.map((e) => ({ label: tx("Email on page", "ایمیل در صفحه"), value: e, pivot: "email" as const })),
  ];
  const items: Item[] = socials.map((u) => ({ title: u.replace(/^https?:\/\/(www\.)?/, ""), url: u }));
  return {
    found: true, facts, items, raw: { url: page.url, status: page.status, headers: Object.fromEntries(page.headers) },
    headline: ids.length
      ? tx(`Found ${uniq(ids).length} tracking ID(s). The same ID on another site usually means the same owner.`, `${uniq(ids).length} شناسه‌ی ردیابی پیدا شد. یک شناسه‌ی مشترک در سایت دیگر معمولاً یعنی مالک یکسان.`)
      : tx(`Homepage: "${title || h}". No tracking IDs found.`, `صفحه‌ی اصلی: «${title || h}». شناسه‌ی ردیابی پیدا نشد.`),
  };
}};
