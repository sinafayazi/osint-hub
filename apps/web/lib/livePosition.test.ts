import { describe, expect, it } from "vitest";
import { livePosition } from "./livePosition";

const base = { lat: 30, lon: 50, heading: 0, speed: 360, alt: 35000 as number | "ground", ageSec: 0 };

describe("livePosition", () => {
  it("moves along the heading for the time since the answer", () => {
    expect(livePosition(base, 0, 600_000).lat).toBeCloseTo(31, 2); // 10 min at 360 kt = 60 nm north
  });
  it("adds the age of the reported position for live data, not for already-estimated data", () => {
    expect(livePosition({ ...base, ageSec: 600 }, 0, 0).lat).toBeCloseTo(31, 2);
    expect(livePosition({ ...base, ageSec: 600, estimated: true }, 0, 0).lat).toBeCloseTo(30, 5);
  });
  it("never moves aircraft on the ground or crawling", () => {
    expect(livePosition({ ...base, alt: "ground" }, 0, 600_000)).toEqual({ lat: 30, lon: 50 });
    expect(livePosition({ ...base, speed: 20 }, 0, 600_000)).toEqual({ lat: 30, lon: 50 });
  });
  it("stops after 15 minutes", () => expect(livePosition(base, 0, 3_600_000).lat).toBeCloseTo(31.5, 2)); // 15 min × 360 kt = 90 nm = 1.5°
});
