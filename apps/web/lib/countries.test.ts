import { describe, expect, it } from "vitest";
import { COUNTRIES, searchCountries } from "./countries";

const first = (q: string) => searchCountries(q)[0]?.iso;

describe("searchCountries", () => {
  it("has every country with both names", () => {
    expect(COUNTRIES.length).toBeGreaterThan(240);
    expect(COUNTRIES.find((c) => c.iso === "IR")).toMatchObject({ en: "Iran", fa: "ایران" });
  });
  it.each([["iran", "IR"], ["Ira", "IR"], ["ایر", "IR"], ["ir", "IR"], ["ae", "AE"], ["emirates", "AE"], ["امارات", "AE"], ["germ", "DE"], ["آلمان", "DE"], ["kingdom", "GB"]])(
    "%s → %s", (q, iso) => expect(first(q)).toBe(iso));
  it("accepts Arabic-keyboard letters for Persian names", () => expect(first("ايران")).toBe("IR"));
  it("returns nothing for empty or unknown input", () => {
    expect(searchCountries("")).toEqual([]);
    expect(searchCountries("zzzz")).toEqual([]);
  });
});
