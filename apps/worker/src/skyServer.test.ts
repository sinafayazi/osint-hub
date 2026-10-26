import { describe, expect, it } from "vitest";
import { remember, forget, inBox } from "./skyServer";

const base = { callsign: "TEST1", reg: null, type: null, mil: false, country: null, alt: 30000, onGround: false, gs: 450, track: 90, vrate: 0, squawk: null, category: null, extra: null, source: "adsb.fi" };

describe("in-memory aircraft", () => {
  it("keeps the newest report and earlier known fields", () => {
    const t = Date.now();
    remember([{ ...base, hex: "abc001", reg: "EP-ABC", lat: 26, lon: 55, seenAt: t }]);
    remember([{ ...base, hex: "abc001", lat: 10, lon: 55, seenAt: t - 60_000 }]); // older: ignored
    remember([{ ...base, hex: "abc001", lat: 27, lon: 55, seenAt: t + 40_000 }]);
    const [r] = inBox(50, 20, 60, 30);
    expect(r).toMatchObject({ hex: "abc001", lat: 27, reg: "EP-ABC" });
  });
  it("finds aircraft across the date line and forgets old ones", () => {
    remember([{ ...base, hex: "abc002", lat: 10, lon: -179, seenAt: Date.now() }]);
    expect(inBox(170, 0, 190, 20).map((r) => r.hex)).toEqual(["abc002"]);
    forget(Date.now() + 30 * 60_000);
    expect(inBox(-180, -90, 180, 90)).toEqual([]);
  });
});
