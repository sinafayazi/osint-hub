import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const { iranDetails, phoneInfo } = await import("./phone");

describe("Iranian numbers", () => {
  it("maps mobile prefixes to the original operator", () => {
    expect(iranDetails("09121234567").operator).toMatch(/MCI/);
    expect(iranDetails("09351234567").operator).toBe("Irancell");
    expect(iranDetails("09211234567").operator).toBe("RighTel");
  });
  it("maps landline area codes", () => expect(iranDetails("02112345678").area).toBe("Tehran"));
  it("parses local and international formats", async () => {
    const a = await phoneInfo.run("0912 123 4567"), b = await phoneInfo.run("+98 912 123 4567");
    expect(a.raw).toMatchObject({ country: "IR", number: "+989121234567", type: "MOBILE" });
    expect(b.raw).toEqual(a.raw);
  });
});
