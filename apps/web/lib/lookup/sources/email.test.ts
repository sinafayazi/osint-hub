import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const { canReceiveMail, cleanEmail } = await import("./email");

describe("email checks", () => {
  it("falls back to the domain's own address when there is no MX", () => {
    expect(canReceiveMail(0, 2)).toBe(true);
    expect(canReceiveMail(1, 0)).toBe(true);
    expect(canReceiveMail(0, 0)).toBe(false);
  });
  it("validates and lowercases addresses", () => {
    expect(cleanEmail(" Name@Example.COM ")).toBe("name@example.com");
    expect(() => cleanEmail("not-an-email")).toThrow();
  });
});
