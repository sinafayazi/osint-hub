import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

process.env.DB_PATH = join(mkdtempSync(join(tmpdir(), "osint-world-")), "test.sqlite");
const { unzipFirst, stamps, storeWorld } = await import("./world");
const { worldEvents } = await import("@osint/db");

// made with `zip -X`: one stored file, and one deflated file of 40 identical lines
const STORED = "UEsDBAoAAAAAAHR/VV2wqHEkCAAAAAgAAAAMAAAAeC5leHBvcnQuQ1NWYQliCmMJZApQSwECHgMKAAAAAAB0f1VdsKhxJAgAAAAIAAAADAAAAAAAAAABAAAApIEAAAAAeC5leHBvcnQuQ1NWUEsFBgAAAAABAAEAOgAAADIAAAAAAA==";
const DEFLATED = "UEsDBBQAAgAIAHd/VV27L652EQAAAJABAAAMAAAAeC5leHBvcnQuQ1NWK8ov5yxLzClN5SoaZQ0CFgBQSwECHgMUAAIACAB3f1Vduy+udhEAAACQAQAADAAAAAAAAAABAAAApIEAAAAAeC5leHBvcnQuQ1NWUEsFBgAAAAABAAEAOgAAADsAAAAAAA==";

describe("world (GDELT)", () => {
  it("unzips stored and deflated files", () => {
    expect(unzipFirst(Buffer.from(STORED, "base64")).toString()).toBe("a\tb\nc\td\n");
    expect(unzipFirst(Buffer.from(DEFLATED, "base64")).toString()).toBe("row\tvalue\n".repeat(40));
  });
  it("lists the quarter-hour files, newest first", () => {
    const s = stamps(Date.parse("2026-10-21T12:07:00Z"), 1);
    expect(s).toEqual(["20261021120000", "20261021114500", "20261021113000", "20261021111500"]);
  });
  it("merges the same event at the same place and day, adding counts and keeping one link per site", async () => {
    const r = { day: "2026-10-21", kind: "clash" as const, code: "193", lat: 15.5881, lon: 32.5342, place: "Khartoum, Sudan", country: "SU",
      actor1: "SUDAN", actor2: "RSF", mentions: 4, sources: 2, articles: 4, precise: true };
    await storeWorld([{ ...r, url: "https://a.com/x" }, { ...r, url: "https://a.com/y" }, { ...r, url: "https://b.org/z", lat: 15.5879 }], "2026-10-21T12:00:00Z");
    const [e] = await worldEvents("2026-10-20", 1);
    expect(e).toMatchObject({ kind: "clash", articles: 12, mentions: 12 });
    expect(JSON.parse(e.urls)).toEqual(["https://a.com/x", "https://b.org/z"]);
    expect(await worldEvents("2026-10-20", 13)).toHaveLength(0);
  });
});
