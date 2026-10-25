import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const { wmnMatch, cleanUsername } = await import("./username");

const site = { e_code: 200, e_string: "profile-header", m_string: "Page not found" };

describe("WhatsMyName matching", () => {
  it("needs the expected status and text", () => {
    expect(wmnMatch(site, 200, "<div class=profile-header>")).toBe(true);
    expect(wmnMatch(site, 404, "<div class=profile-header>")).toBe(false);
    expect(wmnMatch(site, 200, "<div>nothing</div>")).toBe(false);
  });
  it("rejects pages that also contain the missing-account text", () => {
    expect(wmnMatch(site, 200, "profile-header ... Page not found")).toBe(false);
  });
});

describe("cleanUsername", () => {
  it("strips @ and rejects unsafe input", () => {
    expect(cleanUsername("@bellingcat")).toBe("bellingcat");
    expect(() => cleanUsername("../admin")).toThrow();
    expect(() => cleanUsername("a b")).toThrow();
    expect(() => cleanUsername("..")).toThrow();
  });
});
