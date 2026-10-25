import "server-only";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DATA_DIR } from "@osint/schema/load";
import { tx, type Item } from "../types";
import { getJson, type Source } from "../run";
import { WMN_GROUPS } from "../catalog";

export interface WmnSite {
  name: string; uri_check: string; uri_pretty?: string; e_code: number; e_string: string; m_string: string; m_code: number;
  cat: string; post_body?: string; protection?: string[]; headers?: Record<string, string>; valid?: boolean;
}

const SKIP_CATS = new Set(["xx NSFW xx", "archived"]);
let sites: WmnSite[] | undefined;
function wmnSites() {
  // re-read when the worker refreshes the file is not needed often; a server restart picks it up
  sites ??= (JSON.parse(readFileSync(join(DATA_DIR, "wmn/wmn-data.json"), "utf8")).sites as WmnSite[])
    .filter((s) => !s.post_body && !s.protection?.length && s.valid !== false && !SKIP_CATS.has(s.cat));
  return sites;
}

/** WhatsMyName rule: expected status AND expected text present AND the "missing" text absent */
export function wmnMatch(site: Pick<WmnSite, "e_code" | "e_string" | "m_string">, status: number, body: string) {
  return status === site.e_code && body.includes(site.e_string) && !(site.m_string && body.includes(site.m_string));
}

const USERNAME = /^[A-Za-z0-9._-]{2,40}$/;
export function cleanUsername(q: string) {
  const u = q.trim().replace(/^@/, "");
  if (!USERNAME.test(u) || /^\.+$/.test(u)) throw new Error("usernames may only contain letters, digits, dot, dash and underscore");
  return u;
}

async function check(site: WmnSite, user: string): Promise<Item | null> {
  const url = site.uri_check.replaceAll("{account}", encodeURIComponent(user));
  try {
    const res = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(8_000),
      headers: { "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36", ...site.headers } });
    const body = (await res.text()).slice(0, 500_000);
    if (!wmnMatch(site, res.status, body)) return null;
    return { title: site.name, sub: site.cat, url: (site.uri_pretty ?? site.uri_check).replaceAll("{account}", encodeURIComponent(user)) };
  } catch {
    return null;
  }
}

async function pool<T, R>(items: T[], n: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) out.push(await fn(items[i++])); }));
  return out;
}

export const usernameSources: Source[] = WMN_GROUPS.map((g) => ({
  id: `username.wmn.${g.id}`,
  async run(q) {
    const user = cleanUsername(q);
    const list = wmnSites().filter((s) => g.cats.includes(s.cat) || (g.id === "other" && !WMN_GROUPS.some((x) => x.cats.includes(s.cat))));
    const hits = (await pool(list, 24, (s) => check(s, user))).filter((x): x is Item => x !== null);
    return {
      found: hits.length > 0, items: hits.sort((a, b) => a.title.localeCompare(b.title)), raw: { checked: list.length, hits },
      headline: hits.length
        ? tx(`An account named "${user}" exists on ${hits.length} of ${list.length} sites checked. Same name ≠ same person: open them and compare photos and bios.`,
             `حسابی با نام «${user}» در ${hits.length} سایت از ${list.length} سایت بررسی‌شده وجود دارد. نام یکسان ≠ شخص یکسان: آن‌ها را باز کنید و عکس و بیوگرافی را مقایسه کنید.`)
        : tx(`No account named "${user}" on the ${list.length} sites checked here.`, `در ${list.length} سایت بررسی‌شده حسابی با نام «${user}» نیست.`),
    };
  },
}));

interface Gh { login: string; name?: string; bio?: string; location?: string; blog?: string; company?: string; email?: string; created_at: string; followers: number; public_repos: number; avatar_url: string; html_url: string; twitter_username?: string }
interface Bsky { handle: string; displayName?: string; description?: string; followersCount?: number; postsCount?: number; createdAt?: string; avatar?: string }
interface Masto { acct: string; display_name: string; note: string; url: string; followers_count: number; created_at: string; avatar: string }

const strip = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/&[a-z]+;/g, " ").replace(/\s+/g, " ").trim();

/** Profiles we can read through public APIs: details, not just "exists" */
export const usernameProfiles: Source = { id: "username.profiles", async run(q) {
  const u = cleanUsername(q);
  const [gh, bs, ma, tg] = await Promise.all([
    getJson<Gh>(`https://api.github.com/users/${u}`).catch(() => null),
    getJson<Bsky>(`https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile?actor=${u.includes(".") ? u : `${u}.bsky.social`}`).catch(() => null),
    getJson<Masto>(`https://mastodon.social/api/v1/accounts/lookup?acct=${u}`).catch(() => null),
    fetch(`https://t.me/${u}`, { signal: AbortSignal.timeout(10_000) }).then((r) => r.text()).catch(() => ""),
  ]);
  const items: Item[] = [];
  const facts = [];
  if (gh) {
    items.push({ title: `GitHub: ${gh.name ?? gh.login}`, sub: gh.bio ?? undefined, url: gh.html_url, image: gh.avatar_url });
    facts.push(
      { label: tx("GitHub since", "عضو گیت‌هاب از"), value: gh.created_at.slice(0, 10) },
      ...(gh.location ? [{ label: tx("GitHub location", "مکان در گیت‌هاب"), value: gh.location, pivot: "place" as const }] : []),
      ...(gh.company ? [{ label: tx("Company", "شرکت"), value: gh.company }] : []),
      ...(gh.blog ? [{ label: tx("Website", "وب‌سایت"), value: gh.blog, pivot: "domain" as const }] : []),
      ...(gh.email ? [{ label: tx("Public email", "ایمیل عمومی"), value: gh.email, pivot: "email" as const }] : []),
      ...(gh.twitter_username ? [{ label: tx("X / Twitter", "ایکس / توییتر"), value: gh.twitter_username, pivot: "username" as const }] : []),
    );
  }
  if (bs) items.push({ title: `Bluesky: ${bs.displayName || bs.handle}`, sub: bs.description?.slice(0, 120), url: `https://bsky.app/profile/${bs.handle}`, image: bs.avatar });
  if (ma) items.push({ title: `Mastodon: ${ma.display_name || ma.acct}`, sub: strip(ma.note).slice(0, 120), url: ma.url, image: ma.avatar });
  // t.me/<name> shows a profile card only when the name exists
  const tgTitle = tg.match(/<meta property="og:title" content="([^"]*)"/)?.[1];
  if (tgTitle && !/Telegram: Contact @/.test(tgTitle) && /tgme_page_title/.test(tg)) {
    const desc = tg.match(/<meta property="og:description" content="([^"]*)"/)?.[1];
    const extra = tg.match(/tgme_page_extra">([^<]+)/)?.[1]?.trim();
    items.push({ title: `Telegram: ${tgTitle}`, sub: [extra, desc].filter(Boolean).join(" · ").slice(0, 140), url: `https://t.me/${u}` });
  }
  return {
    found: items.length > 0, items, facts, raw: { github: gh, bluesky: bs, mastodon: ma, telegram: tgTitle ?? null },
    headline: items.length ? tx(`Profile details found on ${items.length} service(s).`, `جزئیات پروفایل در ${items.length} سرویس پیدا شد.`)
      : tx("No public profile on GitHub, Bluesky, Mastodon or Telegram.", "پروفایل عمومی در گیت‌هاب، بلواسکای، ماستودون یا تلگرام نیست."),
  };
}};
