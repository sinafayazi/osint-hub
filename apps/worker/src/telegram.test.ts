import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseChannelPage, parseChannelInfo, mentionedHandles } from "./telegram";

const html = readFileSync(new URL("./fixtures/vahidonline.html", import.meta.url), "utf8");

describe("parseChannelPage", () => {
  const posts = parseChannelPage(html);
  it("extracts every post on the page", () => {
    expect(posts.length).toBeGreaterThanOrEqual(15);
    expect(new Set(posts.map((p) => p.postId)).size).toBe(posts.length);
  });
  it("reads channel, id, ISO date and Persian text", () => {
    const p = posts.find((x) => x.postId === 78742)!;
    expect(p.channel).toBe("VahidOnline");
    expect(p.postedAt).toBe("2026-10-17T13:17:28.000Z");
    expect(p.text).toContain("نفتکش");
    expect(p.views).toBe("312K");
  });
  it("keeps line breaks and flags media", () => {
    expect(posts.some((p) => p.text.includes("\n"))).toBe(true);
    expect(posts.some((p) => p.hasMedia)).toBe(true);
  });
});

describe("parseChannelInfo", () => {
  it("reads the channel header", () => {
    expect(parseChannelInfo(html)).toMatchObject({ title: "Vahid Online وحید آنلاین", subscribers: "1.39M" });
    expect(parseChannelInfo("<html></html>")).toBeNull();
  });
  it("reads forwards and links inside a post", () => {
    const [p] = parseChannelPage(`<div class="tgme_widget_message" data-post="x/5">
      <div class="tgme_widget_message_forwarded_from">Forwarded from <a class="tgme_widget_message_forwarded_from_name" href="https://t.me/source_chan">Source Chan</a></div>
      <div class="tgme_widget_message_text">see <a href="https://example.com/a">this</a></div>
      <a class="tgme_widget_message_date"><time datetime="2026-10-01T10:00:00+00:00"></time></a></div>`);
    expect(p).toMatchObject({ forwardedFrom: "Source Chan", links: ["https://example.com/a"], mentions: ["source_chan"] });
  });
  it("finds the channels a post points at, but not itself, bots or t.me system paths", () => {
    expect(mentionedHandles("Me_Chan", "https://t.me/Faytuks/123", ["https://t.me/me_chan/5", "https://t.me/joinchat/abc", "https://t.me/news_bot", "https://t.me/s/osintdefender"],
      "via @AuroraIntel and @Faytuks, mail a@b.com")).toEqual(["faytuks", "osintdefender", "auroraintel"]);
  });
});
