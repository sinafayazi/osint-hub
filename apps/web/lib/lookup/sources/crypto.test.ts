import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const { units } = await import("./crypto");

describe("units", () => {
  it("converts smallest units without float errors", () => {
    expect(units("100000000", 8)).toBe("1");
    expect(units(123456789, 8)).toBe("1.234567");
    expect(units("0x56bc75e2d63100000", 18)).toBe("100");
    expect(units("5", 6)).toBe("0.000005");
    expect(units(0, 6)).toBe("0");
  });
});
