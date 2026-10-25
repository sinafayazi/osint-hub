import { describe, expect, it } from "vitest";
import { swapLocale } from "./swapLocale";

describe("swapLocale", () => {
  it("keeps the page and its settings", () => {
    expect(swapLocale("/fa/map", "?r=iran&l=aircraft", "en")).toBe("/en/map?r=iran&l=aircraft");
    expect(swapLocale("/en", "?q=8.8.8.8", "fa")).toBe("/fa?q=8.8.8.8");
    expect(swapLocale("/en/tools/acled", "", "fa")).toBe("/fa/tools/acled");
  });
  it("does not touch words that only start like a locale", () => expect(swapLocale("/enigma", "", "fa")).toBe("/enigma"));
});
