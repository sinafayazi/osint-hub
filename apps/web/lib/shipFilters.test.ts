import { describe, expect, it } from "vitest";
import { DEFAULT_SHIP_FILTERS, matchesShipFilters, parseShipFilters, shipFiltersToQuery, type ShipFilterable } from "./shipFilters";

const ship: ShipFilterable = { cls: "tanker", flag: { iso: "IR" }, moored: false, length: 333, destination: "B.ABBAS", dest: { name: "Bandar Abbas (Shahid Rajaee)" } };
const f = (q: string) => parseShipFilters(new URLSearchParams(q));

describe("ship filters", () => {
  it("round-trips through the URL", () => {
    expect(shipFiltersToQuery(DEFAULT_SHIP_FILTERS)).toBe("");
    const q = "hide=tug&country=IR,AE&state=moving&lenMin=100&dest=abbas";
    expect(parseShipFilters(new URLSearchParams(shipFiltersToQuery(f(q))))).toEqual(f(q));
  });
  it.each([
    ["", true], ["hide=tanker", false], ["country=AE", false], ["country=IR", true], ["state=anchored", false], ["state=moving", true],
    ["lenMin=400", false], ["lenMax=400", true], ["dest=rajaee", true], ["dest=jebel", false],
  ])("%s → %s", (q, ok) => expect(matchesShipFilters(ship, f(q))).toBe(ok));
  it("ignores junk in the URL", () => expect(f("hide=bogus&country=iran&state=x")).toEqual(DEFAULT_SHIP_FILTERS));
});
