import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const { cleanHandle, viewsNum } = await import("./telegram");

describe("telegram helpers", () => {
  it.each(["VahidOnline", "@VahidOnline", "t.me/VahidOnline", "https://t.me/s/VahidOnline/123"])("%s", (q) => expect(cleanHandle(q)).toBe("VahidOnline"));
  it("rejects bad names", () => expect(() => cleanHandle("a/../b")).toThrow());
  it("parses view counts", () => {
    expect(viewsNum("312K")).toBe(312000);
    expect(viewsNum("1.4M")).toBe(1400000);
    expect(viewsNum("950")).toBe(950);
    expect(viewsNum(null)).toBe(0);
  });
});
