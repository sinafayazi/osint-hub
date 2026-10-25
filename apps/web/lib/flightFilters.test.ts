import { describe, expect, it } from "vitest";
import { DEFAULT_FILTERS, filtersToQuery, matchesFilters, parseFilters, type Filterable } from "./flightFilters";

const plane: Filterable = { cls: "narrow", military: false, alt: 35000, speed: 450, country: { iso: "IR" }, callsign: "IRA712", type: "A320", emergency: false, ageSec: 10 };
const f = (q: string) => parseFilters(new URLSearchParams(q));

describe("flight filters", () => {
  it("round-trips through the URL and keeps defaults out of it", () => {
    expect(filtersToQuery(DEFAULT_FILTERS)).toBe("");
    const q = "mil=1&altMin=10000&country=IR,AE&callsign=IRA&type=A320&hide=heli";
    expect(parseFilters(new URLSearchParams(filtersToQuery(f(q))))).toEqual(f(q));
  });
  it("sanitises input from the URL", () => {
    const x = f("country=IR,iran,<x>&callsign=ira';--&maxAge=99999&hide=heli,bogus");
    expect(x).toMatchObject({ country: ["IR"], callsign: "IRA", maxAge: 1200, hide: ["heli"] });
  });
  it.each([
    ["", true], ["mil=1", false], ["altMin=36000", false], ["altMax=36000", true], ["country=AE", false], ["country=IR", true],
    ["callsign=QTR", false], ["callsign=IRA", true], ["type=B738", false], ["hide=narrow", false], ["emergency=1", false], ["maxAge=30", true],
  ])("%s → %s", (q, ok) => expect(matchesFilters(plane, f(q))).toBe(ok));
  it("shows aircraft on the ground unless hidden", () => {
    expect(matchesFilters({ ...plane, alt: "ground" }, f(""))).toBe(true);
    expect(matchesFilters({ ...plane, alt: "ground" }, f("ground=0"))).toBe(false);
    expect(filtersToQuery({ ...DEFAULT_FILTERS, ground: false })).toBe("ground=0");
  });
});
