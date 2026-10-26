import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

process.env.DB_PATH = join(mkdtempSync(join(tmpdir(), "osint-replay-")), "test.sqlite");
const { batch, aircraftTrackBetween, aircraftMeta, jamCells, shipTrackBetween, shipsByMmsi } = await import("./index");

const pt = "INSERT INTO aircraft_track (hex, ts, lat, lon, alt) VALUES (?, ?, ?, ?, ?)", jam = "INSERT INTO jam (cell, hour, hex, bad) VALUES (?, ?, ?, ?)";
await batch([
  { sql: pt, args: ["bbb222", "2026-10-20T12:00:30Z", 30, 50, 1000] },
  { sql: pt, args: ["aaa111", "2026-10-20T12:01:00Z", 30.1, 50, 1000] },
  { sql: pt, args: ["aaa111", "2026-10-20T12:00:00Z", 30, 50, 1000] },
  { sql: pt, args: ["aaa111", "2026-10-20T13:00:00Z", 31, 50, 1000] },  // outside the window
  { sql: pt, args: ["ccc333", "2026-10-20T12:00:30Z", 10, 179.5, null] }, // across the date line
  "INSERT INTO aircraft_live (hex, callsign, reg, lat, lon, squawk, source, seen_at, first_seen) VALUES ('aaa111', 'IRA123', 'EP-ABC', 0, 0, '7700', 'adsb', 'x', 'x')",
  "INSERT INTO aircraft_db (hex, reg, type, mil) VALUES ('BBB222', 'N1', 'C17', 1)",
  { sql: jam, args: ["30,50", "2026-10-20T10", "h1", 0] }, { sql: jam, args: ["30,50", "2026-10-20T10", "h2", 1] }, { sql: jam, args: ["30,50", "2026-10-20T10", "h2", 0] },
  { sql: jam, args: ["30,50", "2026-10-20T11", "h3", 0] },
  "INSERT INTO ships (mmsi, name, first_seen) VALUES (422000001, 'NAVID', 'x')",
  "INSERT INTO ship_track (mmsi, ts, lat, lon) VALUES (422000001, '2026-10-20T12:00:00Z', 27, 56)",
]);

describe("aircraftTrackBetween", () => {
  it("returns points in the window and box, by aircraft then time", async () => {
    const rows = await aircraftTrackBetween("2026-10-20T11:55:00Z", "2026-10-20T12:05:00Z", 40, 20, 60, 40);
    expect(rows.map((r) => `${r.hex}@${r.ts.slice(11, 16)}`)).toEqual(["aaa111@12:00", "aaa111@12:01", "bbb222@12:00"]);
  });
  it("handles a box across the date line", async () => {
    expect((await aircraftTrackBetween("2026-10-20T11:55:00Z", "2026-10-20T12:05:00Z", 170, 0, 190, 20)).map((r) => r.hex)).toEqual(["ccc333"]);
  });
});

describe("aircraftMeta", () => {
  it("uses the live row, else the registration database, else nothing", async () => {
    const m = Object.fromEntries((await aircraftMeta(["aaa111", "bbb222", "zzz999"])).map((r) => [r.hex, r]));
    expect(m.aaa111).toMatchObject({ callsign: "IRA123", reg: "EP-ABC", squawk: "7700", mil: 0 });
    expect(m.bbb222).toMatchObject({ callsign: null, reg: "N1", type: "C17", mil: 1 });
    expect(m.zzz999).toMatchObject({ reg: null, mil: 0 });
    expect(await aircraftMeta([])).toEqual([]);
  });
});

describe("jamCells for one past hour", () => {
  it("only counts that hour", async () => {
    expect(await jamCells("2026-10-20T10", "2026-10-20T10")).toEqual([{ cell: "30,50", total: 2, bad: 1 }]);
    expect(await jamCells("2026-10-20T10")).toEqual([{ cell: "30,50", total: 3, bad: 1 }]);
  });
});

describe("ships", () => {
  it("finds track points and ship rows", async () => {
    expect(await shipTrackBetween("2026-10-20T11:00:00Z", "2026-10-20T13:00:00Z", 50, 20, 60, 30)).toHaveLength(1);
    expect((await shipsByMmsi([422000001, 1])).map((r) => r.name)).toEqual(["NAVID"]);
  });
});
