import { describe, expect, it } from "vitest";
import { classifyAircraft, icaoCountry, squawkMeaning, altitudeColor, cleanCallsign, extrapolate, projectAhead, type TypeInfo } from "./aircraft";

const info: Record<string, TypeInfo> = {
  B762: ["BOEING 767-200", "L2J", "H"], C17: ["BOEING C-17 Globemaster 3", "L4J", "H"], H60: ["SIKORSKY UH-60 Black Hawk", "H2T", "M"],
  K35R: ["BOEING KC-135R/T Stratotanker", "L4J", "H"], F16: ["GENERAL DYNAMICS F-16", "L1J", "M"], E3TF: ["BOEING E-3 Sentry", "L4J", "H"],
  Q9: ["GENERAL ATOMICS MQ-9 Reaper", "L1T", "L"], GLF5: ["GULFSTREAM 5", "L2J", "M"], A320: ["AIRBUS A-320", "L2J", "M"],
  B77W: ["BOEING 777-300ER", "L2J", "H"], E550: ["EMBRAER Praetor 600", "L2J", "M"], TUCA: ["EMBRAER EMB-312 Tucano", "L1T", "L"], C130: ["LOCKHEED C-130", "L4T", "M"], DHC6: ["DHC-6 Twin Otter", "L2T", "L"], SR22: ["CIRRUS SR-22", "L1P", "L"],
};
const cls = (type: string, extra: { military?: boolean; category?: string } = {}) => classifyAircraft({ type, info: info[type] ?? null, ...extra });

describe("classifyAircraft", () => {
  it.each([
    ["H60", "heli"], ["K35R", "tanker"], ["F16", "fighter"], ["E3TF", "awacs"], ["Q9", "drone"], ["C17", "transport"], ["C130", "transport"],
    ["GLF5", "bizjet"], ["E550", "bizjet"], ["A320", "narrow"], ["B77W", "wide"], ["DHC6", "turboprop"], ["SR22", "light"], ["TWR", "ground"],
  ])("%s → %s", (t, c) => expect(cls(t)).toBe(c));
  it("doesn't call a propeller trainer a fighter just because of its category", () => expect(cls("TUCA", { category: "A6" })).toBe("turboprop"));
  it("treats a military 767 as a tanker but a civil one as a wide-body", () => {
    expect(cls("B762", { military: true })).toBe("tanker");
    expect(cls("B762")).toBe("wide");
  });
  it("falls back to the ADS-B category without type info", () => {
    expect(cls("XXXX", { category: "A7" })).toBe("heli");
    expect(cls("XXXX", { category: "B6" })).toBe("drone");
    expect(cls("XXXX", { category: "A5" })).toBe("wide");
  });
});

describe("icaoCountry", () => {
  it.each([["730123", "IR"], ["ae5fa8", "US"], ["400abc", "GB"], ["896123", "AE"], ["738001", "IL"], ["3c4584", "DE"], ["710abc", "SA"]])(
    "%s → %s", (hex, iso) => expect(icaoCountry(hex)?.iso).toBe(iso));
  it("returns null for unknown blocks", () => expect(icaoCountry("zzzzzz")).toBeNull());
});

describe("squawk and colour", () => {
  it("knows emergency codes", () => {
    expect(squawkMeaning("7700")).toMatchObject({ emergency: true });
    expect(squawkMeaning("7000")).toMatchObject({ emergency: false });
    expect(squawkMeaning("4731")).toBeNull();
  });
  it("colours by altitude band", () => {
    expect(altitudeColor("ground")).toBe("#94a3b8");
    expect(altitudeColor(35000)).toBe(altitudeColor(30000));
    expect(altitudeColor(500)).not.toBe(altitudeColor(38000));
  });
});

describe("cleanCallsign", () => {
  it("drops padding", () => {
    expect(cleanCallsign("@@@@@@@@")).toBe("");
    expect(cleanCallsign("IRA712@@ ")).toBe("IRA712");
    expect(cleanCallsign(null)).toBe("");
  });
});

describe("extrapolate", () => {
  it("moves 60 nm north in 10 minutes at 360 kt", () => {
    const p = extrapolate(30, 50, 0, 360, 600);
    expect(p.lat).toBeCloseTo(31, 2); // 60 nm = 1° of latitude
    expect(p.lon).toBeCloseTo(50, 5);
  });
  it("moves east and wraps at the date line", () => {
    expect(extrapolate(0, 50, 90, 360, 600).lon).toBeCloseTo(51, 2);
    expect(extrapolate(0, 179.5, 90, 360, 600).lon).toBeCloseTo(-179.5, 2);
  });
  it("stays put at zero speed", () => {
    const p = extrapolate(26, 55, 123, 0, 900);
    expect(p.lat).toBeCloseTo(26, 9);
    expect(p.lon).toBeCloseTo(55, 9);
  });
});

describe("projectAhead", () => {
  it("places points 10, 20 and 30 minutes ahead", () => {
    const pts = projectAhead(30, 50, 0, 360, [10, 20, 30]); // 6 nm per minute → 1° of latitude per 10 min
    expect(pts.map((p) => p.minutes)).toEqual([10, 20, 30]);
    expect(pts.map((p) => Math.round(p.lat * 100) / 100)).toEqual([31, 32, 33]);
  });
});
