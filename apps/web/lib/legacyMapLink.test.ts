import { describe, expect, it } from "vitest";
import { legacyMapLink } from "./legacyMapLink";

describe("legacyMapLink", () => {
  it("keeps flight filters under the aircraft prefix", () => {
    expect(legacyMapLink("en", "flights", { type: "H60", mil: "1" })).toBe("/en/map?l=aircraft&a.type=H60&a.mil=1");
  });
  it("opens ships over the Gulf", () => {
    expect(legacyMapLink("fa", "ships", {})).toBe("/fa/map?l=ships&v=26.3%2C55%2C5.3");
  });
  it("the Iran events page is the map's Iran region", () => {
    expect(legacyMapLink("fa", "iran", {})).toBe("/fa/map?r=iran");
  });
  it("military map is every layer", () => {
    expect(legacyMapLink("en", "military", { x: "1" })).toBe("/en/map");
  });
});
