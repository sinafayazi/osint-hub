import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

process.env.DB_PATH = join(mkdtempSync(join(tmpdir(), "osint-sky-")), "test.sqlite");
const { parseOpenSky, parseReadsb, store, sweepCentres, openSkyGap, circlesThisRound } = await import("./sky");
const { run, get, jamCells } = await import("@osint/db");

describe("parsers", () => {
  it("converts an OpenSky row from metric units", () => {
    const a = parseOpenSky(["70204a", "BBC344  ", "Bangladesh", 1792501534, 1792501534, 55.2034, 25.4783, 11277.6, false, 274.95, 107.76, 0, null, 11811, "1417", false, 0, 4]);
    expect(a).toMatchObject({ hex: "70204a", callsign: "BBC344", country: "Bangladesh", lat: 25.4783, lon: 55.2034, alt: 37000, gs: 534, category: "A3", source: "opensky" });
  });
  it("skips OpenSky rows without a position", () => {
    expect(parseOpenSky(["abc123", "X", "Iran", null, 1, null, null, null, false, null, null, null, null, null, null, false, 0, 0])).toBeNull();
  });
  it("reads readsb JSON and skips TIS-B pseudo addresses", () => {
    const a = parseReadsb({ hex: "AE5FA8", flight: "RCH123 ", r: "21-46061", t: "B762", dbFlags: 1, lat: 25, lon: 55, alt_baro: 25500, gs: 430, ias: 280, seen_pos: 2 }, "adsb.lol", 1_000_000);
    expect(a).toMatchObject({ hex: "ae5fa8", callsign: "RCH123", mil: true, alt: 25500, extra: { ias: 280 }, seenAt: 998_000 });
    expect(parseReadsb({ hex: "~1234ab", lat: 1, lon: 1 }, "adsb.fi", 0)).toBeNull();
    expect(parseReadsb({ hex: "abcdef", lat: 1, lon: 1, alt_baro: "ground" }, "adsb.fi", 0)).toMatchObject({ onGround: true, alt: null });
    expect(parseReadsb({ hex: "abcdef", lat: 1, lon: 1, type: "adsb_icao", nic: 0 }, "adsb.fi", 0)?.nic).toBe(0);
    expect(parseReadsb({ hex: "abcdef", lat: 1, lon: 1, type: "mlat", nic: 0 }, "adsb.fi", 0)?.nic).toBeNull();
  });
});

describe("store", () => {
  const base = { callsign: "TEST1", reg: null, type: null, mil: false, country: null, lat: 26, lon: 55, alt: 30000, onGround: false, gs: 450, track: 90, vrate: 0, squawk: null, category: null, extra: null };
  it("keeps the freshest position and fills type from the aircraft database", async () => {
    await run("INSERT INTO aircraft_db (hex, reg, type, mil) VALUES ('ABC123', 'EP-TST', 'A320', 0)");
    await store([{ ...base, hex: "abc123", source: "adsb.fi", seenAt: 2_000_000_000_000 }]);
    await store([{ ...base, hex: "abc123", lat: 10, source: "opensky", seenAt: 1_999_999_000_000 }]); // older: ignored
    const row = await get<Record<string, unknown>>("SELECT * FROM aircraft_live WHERE hex = 'abc123'");
    expect(row).toMatchObject({ lat: 26, reg: "EP-TST", type: "A320", source: "adsb.fi" });
  });
  it("records a path point at most every 30 seconds", async () => {
    for (let i = 0; i < 5; i++) await store([{ ...base, hex: "def456", lon: 55 + i * 0.01, source: "adsb.fi", seenAt: 2_000_000_000_000 + i * 10_000 }]);
    const n = (await get<{ n: number }>("SELECT COUNT(*) n FROM aircraft_track WHERE hex = 'def456'"))!.n;
    expect(n).toBe(2); // points every 10 s: kept at t=0 and t=30 s
  });
  it("counts each aircraft once per jamming cell and hour, degraded if any report was", async () => {
    const t = Date.parse("2026-10-20T10:05:00Z");
    await store([{ ...base, hex: "aaa001", lat: 33.2, lon: 35.7, nic: 8, source: "adsb.fi", seenAt: t }]);
    await store([{ ...base, hex: "aaa001", lat: 33.3, lon: 35.8, nic: 0, source: "adsb.fi", seenAt: t + 60_000 }]);
    await store([{ ...base, hex: "aaa002", lat: 33.4, lon: 35.6, nic: 8, source: "adsb.fi", seenAt: t + 60_000 }]);
    await store([{ ...base, hex: "aaa003", lat: 33.4, lon: 35.6, source: "opensky", seenAt: t + 60_000 }]); // no NIC: not counted
    await store([{ ...base, hex: "aaa004", lat: 33.4, lon: 35.6, nic: 0, source: "adsb.fi", seenAt: t + 60_000 }]); // never good: faulty, not counted
    const cell = (await jamCells("2026-10-20T10")).find((c) => c.cell === "33,35.5");
    expect(cell).toEqual({ cell: "33,35.5", total: 2, bad: 1 });
  });
});

describe("sweepCentres", () => {
  it("covers each chosen area with 250 nm circles", () => {
    const me = sweepCentres(["middleeast"]);
    expect(me.length).toBeGreaterThan(20);
    expect(me.length).toBeLessThan(40);
    const both = sweepCentres(["middleeast", "europe"]);
    expect(both.length).toBeGreaterThan(me.length + 30);
    expect(both.some(([lat, lon]) => lat > 50 && lon > 20)).toBe(true); // reaches Ukraine and the Baltic
    expect(sweepCentres(["nowhere"])).toEqual([]);
  });
});

describe("openSkyGap", () => {
  const noon = Date.parse("2026-10-20T12:00:00Z"); // 12 h until the UTC reset
  it("never goes faster than every 90 s", () => expect(openSkyGap(4000, noon)).toBe(90_000));
  it("spreads few remaining credits over the rest of the day", () => expect(openSkyGap(48, noon)).toBe(3_600_000)); // 12 calls in 12 h
  it("waits for the reset when credits are gone", () => expect(openSkyGap(3, noon)).toBe(12 * 3_600_000 + 60_000));
});

describe("circlesThisRound", () => {
  const centres: [number, number][] = [[26, 55], [33, 44], [30, 60]];
  const streak = new Map([["33,44", 3], ["30,60", 1]]);
  it("skips circles that were empty 3 rounds in a row", () => expect(circlesThisRound(centres, streak, 1)).toEqual([[26, 55], [30, 60]]));
  it("re-checks them every 6th round", () => expect(circlesThisRound(centres, streak, 6)).toEqual(centres));
});
