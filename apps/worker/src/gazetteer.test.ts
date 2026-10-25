import { describe, expect, it } from "vitest";
import { locate, PROVINCES } from "./gazetteer";

describe("locate", () => {
  it("has all 31 provinces", () => expect(PROVINCES).toHaveLength(31));
  it("matches English names with diacritics or spacing differences", () => {
    expect(locate("Kermanshah", "Kermanshah")).toMatchObject({ precision: "city", city: "Kermanshah" });
    expect(locate("Bandar Abbas", "Hormozgan")).toMatchObject({ precision: "city", province: "Hormozgan" });
  });
  it("matches Persian names", () => {
    expect(locate("تهران", null)).toMatchObject({ precision: "city", city: "Tehran" });
    expect(locate("اصفهان", "Isfahan")).toMatchObject({ precision: "city", city: "Isfahan" });
  });
  it("falls back to province, then country", () => {
    expect(locate("Nowhereabad", "Fars")).toMatchObject({ precision: "province", province: "Fars" });
    expect(locate(null, null)).toMatchObject({ precision: "country" });
  });
});
