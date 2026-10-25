import { describe, expect, it } from "vitest";
import { satrecOf, subpoint, periodMin, inclinationDeg, footprintKm, groundTrack, circle, nextPasses } from "./orbit";

const iss = satrecOf(
  "1 25544U 98067A   26293.53177616  .00007749  00000-0  14885-3 0  9994",
  "2 25544  51.6327  39.8161 0006774 287.4911  72.5337 15.48956417591181",
);
const epoch = new Date(Date.UTC(2026, 0, 1) + (293.53177616 - 1) * 86_400_000);

describe("orbit", () => {
  it("puts the ISS where the ISS flies", () => {
    const p = subpoint(iss, epoch)!;
    expect(p.altKm).toBeGreaterThan(380);
    expect(p.altKm).toBeLessThan(440);
    expect(p.speedKms).toBeCloseTo(7.66, 1);
    expect(Math.abs(p.lat)).toBeLessThanOrEqual(51.7);
    expect(periodMin(iss)).toBeCloseTo(92.97, 0);
    expect(inclinationDeg(iss)).toBeCloseTo(51.63, 2);
  });
  it("footprint grows with height", () => {
    expect(footprintKm(420)).toBeGreaterThan(2200);
    expect(footprintKm(420)).toBeLessThan(2400);
    expect(footprintKm(35_786)).toBeGreaterThan(8000);
  });
  it("ground track is split at the date line", () => {
    for (const line of groundTrack(iss, epoch, 95, 95))
      for (let i = 1; i < line.length; i++) expect(Math.abs(line[i][0] - line[i - 1][0])).toBeLessThan(180);
  });
  it("circle is closed and the right size", () => {
    const ring = circle(35.7, 51.4, 1000);
    expect(ring[0][0]).toBeCloseTo(ring[ring.length - 1][0], 6);
    expect(ring[0][1] - 35.7).toBeCloseTo(1000 / 111.2, 0);
  });
  it("the ISS passes over Tehran within a day, below 90 degrees", () => {
    const passes = nextPasses(iss, { lat: 35.7, lon: 51.4 }, epoch, 24);
    expect(passes.length).toBeGreaterThan(0);
    for (const p of passes) {
      expect(p.maxEl).toBeLessThanOrEqual(90);
      expect(p.end.getTime()).toBeGreaterThanOrEqual(p.start.getTime());
    }
  });
});
