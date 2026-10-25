import { describe, expect, it } from "vitest";
import { snapArea } from "./area";

describe("snapArea", () => {
  it("widens to the 10° grid and clamps to the world", () => {
    expect(snapArea("23.4,31.2,35.9,44.1")).toBe("20,30,40,50");
    expect(snapArea("-200,-95,200,95")).toBe("-180,-90,180,90");
  });
  it("falls back to the Middle East", () => expect(snapArea(null)).toBe("20,10,80,50"));
});
