import { describe, expect, it } from "vitest";
import { parseRss } from "./rss";

describe("parseRss", () => {
  it("reads Google News items and drops the outlet repeated at the end of the title", () => {
    const xml = `<rss><channel><title>Google News</title>
      <item><title>Satellite images show damage at Natanz - Reuters</title><link>https://news.google.com/a</link>
        <pubDate>Tue, 21 Oct 2026 10:00:00 GMT</pubDate><source url="https://reuters.com">Reuters</source></item>
      <item><title><![CDATA[Iran &amp; IAEA talks]]></title><link>https://www.bbc.com/news/x</link><pubDate>bad date</pubDate></item>
    </channel></rss>`;
    expect(parseRss(xml)).toEqual([
      { title: "Satellite images show damage at Natanz", url: "https://news.google.com/a", source: "Reuters", date: "2026-10-21" },
      { title: "Iran & IAEA talks", url: "https://www.bbc.com/news/x", source: "bbc.com", date: "" },
    ]);
  });
});
