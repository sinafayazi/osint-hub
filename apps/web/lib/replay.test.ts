import { describe, it, expect } from "vitest";
import { positionAt, groupTracks, advance, hourOf, tehranDay, bearing, distanceNm, AIRCRAFT_GAPS, SHIP_GAPS } from "./replay";

const T0 = Date.parse("2026-10-20T12:00:00Z");
const at = (sec: number) => new Date(T0 + sec * 1000).toISOString();

describe("positionAt", () => {
  // 0.5° of latitude north in 30 s ≈ 30 nm → 3600 kt (fast, but easy numbers)
  const track = [{ ts: at(0), lat: 30, lon: 50, alt: 10000 }, { ts: at(30), lat: 30.5, lon: 50, alt: 12000 }];

  it("interpolates between the points around the moment", () => {
    const p = positionAt(track, T0 + 15_000, AIRCRAFT_GAPS)!;
    expect(p.lat).toBeCloseTo(30.25);
    expect(p.lon).toBeCloseTo(50);
    expect(p.alt).toBe(11000);
    expect(p.heading).toBeCloseTo(0, 0);
    expect(p.speedKt).toBeCloseTo(3600, -1);
  });

  it("is null before the first point", () => {
    expect(positionAt(track, T0 - 1000, AIRCRAFT_GAPS)).toBeNull();
  });

  it("holds the last point for a while with no speed, then drops it", () => {
    const held = positionAt(track, T0 + 90_000, AIRCRAFT_GAPS)!;
    expect(held).toMatchObject({ lat: 30.5, lon: 50, alt: 12000, speedKt: 0 });
    expect(held.heading).toBeCloseTo(0, 0);
    expect(positionAt(track, T0 + 30_000 + AIRCRAFT_GAPS.holdMs + 1, AIRCRAFT_GAPS)).toBeNull();
  });

  it("does not join points across a long gap", () => {
    const gappy = [track[0], { ts: at(3600), lat: 35, lon: 55, alt: 0 }];
    expect(positionAt(gappy, T0 + 1800_000, AIRCRAFT_GAPS)).toBeNull();
    // ships are sampled less often, so the same gap is still joined
    expect(positionAt(gappy, T0 + 1800_000, SHIP_GAPS)?.lat).toBeCloseTo(32.5);
  });

  it("crosses the date line the short way", () => {
    const p = positionAt([{ ts: at(0), lat: 0, lon: 179.5 }, { ts: at(60), lat: 0, lon: -179.5 }], T0 + 45_000, AIRCRAFT_GAPS)!;
    expect(p.lon).toBeCloseTo(-179.75);
    expect(p.heading).toBeCloseTo(90, 0);
    expect(p.alt).toBeNull();
  });

  it("keeps the previous heading while standing still", () => {
    const p = positionAt([{ ts: at(0), lat: 0, lon: 0 }, { ts: at(30), lat: 0, lon: 0.1 }, { ts: at(60), lat: 0, lon: 0.1 }], T0 + 45_000, AIRCRAFT_GAPS)!;
    expect(p.heading).toBeCloseTo(90, 0);
    expect(p.speedKt).toBe(0);
  });
});

describe("helpers", () => {
  it("bearing and distance", () => {
    expect(bearing({ lat: 0, lon: 0 }, { lat: 0, lon: 1 })).toBeCloseTo(90);
    expect(bearing({ lat: 0, lon: 0 }, { lat: -1, lon: 0 })).toBeCloseTo(180);
    expect(distanceNm({ lat: 0, lon: 0 }, { lat: 1, lon: 0 })).toBeCloseTo(60, 0);
  });

  it("groups rows into tracks", () => {
    const g = groupTracks([{ hex: "a", n: 1 }, { hex: "a", n: 2 }, { hex: "b", n: 3 }], (r) => r.hex);
    expect([...g.keys()]).toEqual(["a", "b"]);
    expect(g.get("a")!.map((r) => r.n)).toEqual([1, 2]);
  });

  it("hour key and advancing", () => {
    expect(hourOf(T0 + 59 * 60_000)).toBe("2026-10-20T12");
    // Tehran is UTC+3:30: 21:00 UTC is already the next day there
    expect(tehranDay(Date.parse("2026-10-20T20:00:00Z"))).toBe("2026-10-20");
    expect(tehranDay(Date.parse("2026-10-20T21:00:00Z"))).toBe("2026-10-21");
    expect(advance(T0, 1000, 60, T0 + 3600_000)).toBe(T0 + 60_000);
    expect(advance(T0, 1000, 300, T0 + 100_000)).toBeNull();
  });
});
