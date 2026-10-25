import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

process.env.DB_PATH = join(mkdtempSync(join(tmpdir(), "osint-box-")), "test.sqlite");
const { getDb, liveAircraftInBox } = await import("./index");

const add = (hex: string, lat: number, lon: number, ageMin = 0) => getDb().prepare(`INSERT INTO aircraft_live (hex, lat, lon, source, seen_at, first_seen)
  VALUES (?, ?, ?, 'test', ?, ?)`).run(hex, lat, lon, new Date(Date.now() - ageMin * 60_000).toISOString(), new Date().toISOString());

describe("liveAircraftInBox", () => {
  add("gulf01", 26, 55); add("pacw01", 10, 179); add("pace01", 10, -179); add("old001", 26, 55.1, 30);
  const ids = (w: number, s: number, e: number, n: number) => liveAircraftInBox(w, s, e, n).map((r) => r.hex).sort();
  it("finds aircraft in a normal box and drops stale ones", () => expect(ids(50, 20, 60, 30)).toEqual(["gulf01"]));
  it("handles boxes across the date line", () => expect(ids(170, 0, 190, 20)).toEqual(["pace01", "pacw01"]));
  it("returns everything for a whole-world view", () => expect(ids(-200, -90, 200, 90)).toEqual(["gulf01", "pace01", "pacw01"]));
});
