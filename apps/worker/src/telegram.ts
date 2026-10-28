import * as cheerio from "cheerio";

export interface TgPost {
  channel: string;
  postId: number;
  postedAt: string;
  text: string;
  hasMedia: boolean;
  views: string | null;
  forwardedFrom?: string;
  links?: string[];
  /** public channels this post forwards, links to or @mentions (lowercase, never itself) */
  mentions?: string[];
}

export interface TgChannel { title: string; description: string; subscribers: string | null; photo: string | null }

/** Channel header of a t.me/s/<channel> page (null when the channel doesn't exist or isn't public) */
export function parseChannelInfo(html: string): TgChannel | null {
  const $ = cheerio.load(html);
  const title = $(".tgme_channel_info_header_title").first().text().trim();
  if (!title) return null;
  const desc = $(".tgme_channel_info_description").first();
  desc.find("br").replaceWith("\n");
  const counters = Object.fromEntries($(".tgme_channel_info_counter").toArray().map((el) =>
    [$(el).find(".counter_type").text().trim(), $(el).find(".counter_value").text().trim()]));
  return { title, description: desc.text().trim(), subscribers: counters.subscribers ?? counters.subscriber ?? null,
    photo: $(".tgme_page_photo_image img").attr("src") ?? null };
}

const NOT_CHANNELS = new Set(["s", "joinchat", "addstickers", "addemoji", "share", "proxy", "socks", "iv", "c", "boost", "addlist"]);
const HANDLE = /^[a-z][a-z0-9_]{4,31}$/;

/** Telegram handles a post points at: forwarded-from, t.me links and @mentions */
export function mentionedHandles(own: string, forwardHref: string | undefined, hrefs: string[], text: string): string[] {
  const found = [forwardHref, ...hrefs].flatMap((h) => h?.match(/^https?:\/\/(?:t|telegram)\.me\/(?:s\/)?([A-Za-z0-9_]+)/i)?.[1] ?? [])
    .concat([...text.matchAll(/(?<![\w@.])@([A-Za-z][A-Za-z0-9_]{4,31})\b/g)].map((m) => m[1]));
  const me = own.toLowerCase();
  return [...new Set(found.map((h) => h.toLowerCase()))].filter((h) => HANDLE.test(h) && h !== me && !NOT_CHANNELS.has(h) && !h.endsWith("bot"));
}

const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";

/** Parse the public t.me/s/<channel> preview page */
export function parseChannelPage(html: string): TgPost[] {
  const $ = cheerio.load(html);
  const posts: TgPost[] = [];
  $(".tgme_widget_message[data-post]").each((_, el) => {
    const msg = $(el);
    const [channel, id] = (msg.attr("data-post") ?? "").split("/");
    const postId = Number(id);
    const postedAt = msg.find(".tgme_widget_message_date time").attr("datetime");
    if (!channel || !Number.isFinite(postId) || !postedAt) return;
    const textEl = msg.find(".tgme_widget_message_text").first();
    textEl.find("br").replaceWith("\n");
    posts.push({
      channel,
      postId,
      postedAt: new Date(postedAt).toISOString(),
      text: textEl.text().trim(),
      hasMedia: msg.find(".tgme_widget_message_photo_wrap, .tgme_widget_message_video_player, .tgme_widget_message_roundvideo_player").length > 0,
      views: msg.find(".tgme_widget_message_views").first().text().trim() || null,
      forwardedFrom: msg.find(".tgme_widget_message_forwarded_from_name").first().text().trim() || undefined,
      links: textEl.find("a[href]").toArray().map((a) => $(a).attr("href")!).filter((h) => /^https?:/.test(h)),
      mentions: mentionedHandles(channel, msg.find("a.tgme_widget_message_forwarded_from_name").attr("href"),
        textEl.find("a[href]").toArray().map((a) => $(a).attr("href")!), textEl.text()),
    });
  });
  return posts;
}

export async function fetchChannelHtml(handle: string, before?: number): Promise<string> {
  const url = `https://t.me/s/${encodeURIComponent(handle)}${before ? `?before=${before}` : ""}`;
  const res = await fetch(url, { headers: { "user-agent": UA, "accept-language": "fa,en;q=0.8" }, signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`t.me/s/${handle}: HTTP ${res.status}`);
  return res.text();
}

export async function fetchChannel(handle: string, before?: number): Promise<TgPost[]> {
  return parseChannelPage(await fetchChannelHtml(handle, before));
}
