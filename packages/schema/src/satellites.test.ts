import { describe, expect, it } from "vitest";
import { parseTle, satCategory, ownerIso, ownerOf } from "./satellites";

const ISS = `ISS (ZARYA)
1 25544U 98067A   26293.53177616  .00007749  00000-0  14885-3 0  9994
2 25544  51.6327  39.8161 0006774 287.4911  72.5337 15.48956417591181
`;

describe("satellites", () => {
  it("parses 3-line TLEs and SatNOGS '0 ' names, skipping junk", () => {
    const r = parseTle(`junk\n${ISS}0 KHAYYAM\n1 53317U 22095A   26293.50000000  .00001000  00000-0  50000-4 0  9990\n2 53317  98.2000 100.0000 0001000  90.0000 270.0000 15.20000000100000\n`);
    expect(r.map((x) => [x.name, x.norad])).toEqual([["ISS (ZARYA)", 25544], ["KHAYYAM", 53317]]);
  });
  it("categorises by CelesTrak group first, then by name", () => {
    expect(satCategory("ISS (ZARYA)", new Set(["stations"]))).toBe("station");
    expect(satCategory("STARLINK-1007", new Set())).toBe("starlink");
    expect(satCategory("USA 314", new Set())).toBe("military");
    expect(satCategory("NOOR 3", new Set())).toBe("military");
    expect(satCategory("LANDSAT 9", new Set(["resource"]))).toBe("imaging");
    expect(satCategory("SOME CUBESAT", new Set())).toBe("other");
    expect(satCategory("COSMOS 2501 (GLONASS)", new Set())).toBe("navigation");
    expect(satCategory("ISS (ZARYA)", new Set())).toBe("station");
  });
  it("maps owner codes to flags", () => {
    expect(ownerIso("IRAN")).toBe("IR");
    expect(ownerIso("CIS")).toBe("RU");
    expect(ownerIso("ESA")).toBeNull();
    expect(ownerOf(null, "KHAYYAM")).toBe("IRAN");
    expect(ownerOf("US", "NOOR 3")).toBe("US");
    expect(ownerOf(null, "PARSEC 1")).toBeNull();
  });
});
