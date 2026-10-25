import { describe, expect, it } from "vitest";
import { mmsiFlag, classifyShip, aisTypeText } from "./ais";

describe("ais helpers", () => {
  it("maps MMSI prefixes to flags", () => {
    expect(mmsiFlag(422012345)?.name).toBe("Iran");
    expect(mmsiFlag("538001234")?.iso).toBe("MH");
    expect(mmsiFlag(12345)).toBeNull();
  });
  it("groups ship type codes", () => {
    expect(classifyShip(84)).toBe("tanker");
    expect(classifyShip(71)).toBe("cargo");
    expect(classifyShip(35)).toBe("military");
    expect(classifyShip(51)).toBe("sar");
    expect(classifyShip(40)).toBe("highspeed");
    expect(classifyShip(36)).toBe("sailing");
    expect(classifyShip(null)).toBe("other");
  });
  it("describes type codes in words", () => {
    expect(aisTypeText(84).en).toBe("Tanker — hazardous cargo category D");
    expect(aisTypeText(80).en).toBe("Tanker");
    expect(aisTypeText(52).fa).toBe("یدک‌کش");
    expect(aisTypeText(0).en).toBe("Not reported");
  });
});
