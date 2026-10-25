import "server-only";
import { createHash } from "node:crypto";
import { resolveMx, resolve4 } from "node:dns/promises";
import { tx, type Fact, type Item } from "../types";
import { getJson, type Source } from "../run";

const EMAIL = /^[^\s@]{1,64}@([A-Za-z0-9-]+\.)+[A-Za-z]{2,}$/;
export function cleanEmail(q: string) {
  const e = q.trim().toLowerCase();
  if (!EMAIL.test(e)) throw new Error("not a valid email address");
  return e;
}

const FREE = new Set(["gmail.com", "googlemail.com", "yahoo.com", "outlook.com", "hotmail.com", "live.com", "icloud.com", "me.com", "proton.me", "protonmail.com", "aol.com", "gmx.com", "yandex.ru", "yandex.com", "mail.ru", "zoho.com", "chmail.ir", "yahoo.co.uk"]);
// shortcut: a short hand-picked list; use the community disposable-email-domains list if this matters
const DISPOSABLE = new Set(["mailinator.com", "guerrillamail.com", "10minutemail.com", "temp-mail.org", "tempmail.com", "yopmail.com", "trashmail.com", "sharklasers.com", "getnada.com", "dispostable.com"]);

/** "no such record" is an answer; anything else (timeouts, refused) means we couldn't check */
const orEmpty = <T>(p: Promise<T[]>) => p.catch((e: NodeJS.ErrnoException) => {
  if (e.code === "ENODATA" || e.code === "ENOTFOUND") return [] as T[];
  throw e;
});

/** RFC 5321 §5.1: with no MX record, mail goes to the domain's own address */
export function canReceiveMail(mxCount: number, aCount: number) {
  return mxCount > 0 || aCount > 0;
}

export const emailBasic: Source = { id: "email.basic", async run(q) {
  const e = cleanEmail(q);
  const [local, domain] = e.split("@");
  const mx = await orEmpty(resolveMx(domain));
  const a = mx.length ? [] : await orEmpty(resolve4(domain));
  const ok = canReceiveMail(mx.length, a.length);
  const kind = DISPOSABLE.has(domain) ? tx("disposable (throwaway)", "یک‌بارمصرف") : FREE.has(domain) ? tx("free personal provider", "سرویس رایگان شخصی") : tx("own or company domain", "دامنه‌ی شخصی یا شرکتی");
  const facts: Fact[] = [
    { label: tx("Mail server", "سرور ایمیل"), value: mx.length ? [...mx].sort((x, y) => x.priority - y.priority)[0].exchange
      : ok ? tx("the domain's own server (no MX record)", "سرور خود دامنه (رکورد MX ندارد)") : tx("none — can't receive mail", "ندارد — ایمیل دریافت نمی‌کند") },
    { label: tx("Provider type", "نوع سرویس"), value: kind },
    { label: tx("Username part", "بخش نام کاربری"), value: local.replace(/\+.*$/, ""), pivot: "username" },
    ...(!FREE.has(domain) && !DISPOSABLE.has(domain) ? [{ label: tx("Domain", "دامنه"), value: domain, pivot: "domain" as const }] : []),
  ];
  return {
    found: ok, facts, raw: { mx, a },
    headline: !ok ? tx("This domain cannot receive email, so the address is probably fake or dead.", "این دامنه نمی‌تواند ایمیل بگیرد؛ پس آدرس احتمالاً جعلی یا از کار افتاده است.")
      : tx(`A working mail domain (${kind.en}). People often reuse the part before @ as a username elsewhere — click it to search.`,
           `دامنه‌ی ایمیل فعال است (${kind.fa}). خیلی‌ها بخش قبل از @ را در جاهای دیگر به‌عنوان نام کاربری استفاده می‌کنند — رویش بزنید تا جستجو شود.`),
  };
}};

interface GravatarEntry { displayName?: string; preferredUsername?: string; aboutMe?: string; currentLocation?: string; profileUrl?: string;
  thumbnailUrl?: string; accounts?: { shortname: string; url: string; username?: string }[]; urls?: { title?: string; value: string }[] }

export const emailGravatar: Source = { id: "email.gravatar", async run(q) {
  const hash = createHash("sha256").update(cleanEmail(q)).digest("hex");
  const res = await fetch(`https://gravatar.com/${hash}.json`, { headers: { "user-agent": "osint-hub/0.1" }, signal: AbortSignal.timeout(12_000) });
  if (res.status === 404) return { found: false, headline: tx("No Gravatar profile for this email.", "این ایمیل پروفایل Gravatar ندارد."), raw: null };
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const g = ((await res.json()) as { entry: GravatarEntry[] }).entry[0];
  const items: Item[] = [
    ...(g.accounts ?? []).map((a) => ({ title: `${a.shortname}${a.username ? `: ${a.username}` : ""}`, url: a.url })),
    ...(g.urls ?? []).map((u) => ({ title: u.title || u.value, url: u.value })),
  ];
  return {
    found: true, items, raw: g,
    facts: [
      ...(g.displayName ? [{ label: tx("Name", "نام"), value: g.displayName, pivot: "name" as const }] : []),
      ...(g.preferredUsername ? [{ label: tx("Username", "نام کاربری"), value: g.preferredUsername, pivot: "username" as const }] : []),
      ...(g.currentLocation ? [{ label: tx("Location", "مکان"), value: g.currentLocation, pivot: "place" as const }] : []),
      ...(g.aboutMe ? [{ label: tx("About", "درباره"), value: g.aboutMe.slice(0, 300) }] : []),
    ],
    headline: tx(`This email has a public Gravatar profile${g.displayName ? ` ("${g.displayName}")` : ""}${items.length ? ` linking ${items.length} accounts/sites` : ""}.`,
                 `این ایمیل پروفایل عمومی Gravatar دارد${g.displayName ? ` («${g.displayName}»)` : ""}${items.length ? ` با ${items.length} حساب/سایت مرتبط` : ""}.`),
  };
}};

export const emailBreaches: Source = { id: "email.breaches", async run(q) {
  const key = process.env.HIBP_API_KEY;
  if (!key) throw new Error("HIBP_API_KEY not set");
  const res = await fetch(`https://haveibeenpwned.com/api/v3/breachedaccount/${encodeURIComponent(cleanEmail(q))}?truncateResponse=false`,
    { headers: { "hibp-api-key": key, "user-agent": "osint-hub" }, signal: AbortSignal.timeout(15_000) });
  if (res.status === 404) return { found: false, headline: tx("Not found in any known data breach.", "در هیچ نشت داده‌ی شناخته‌شده‌ای نیست."), raw: [] };
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const list = (await res.json()) as { Name: string; Domain: string; BreachDate: string; DataClasses: string[] }[];
  return {
    found: true, raw: list,
    items: list.map((b) => ({ title: b.Name, sub: `${b.BreachDate.slice(0, 4)} · ${b.DataClasses.slice(0, 3).join(", ")}` })),
    headline: tx(`Appears in ${list.length} data breaches — each one is a service this email signed up to.`, `در ${list.length} نشت داده آمده — هر کدام سرویسی است که با این ایمیل ثبت‌نام شده.`),
  };
}};
