import { describe, expect, it } from "vitest";
import { matchPort, parseLocodeCoords, distanceKm, type Port } from "./ports";

describe("matchPort", () => {
  it.each([
    ["BANDAR ABBAS", "Bandar Abbas (Shahid Rajaee)"], ["B.ABBAS", "Bandar Abbas (Shahid Rajaee)"], ["IR BND", "Bandar Abbas (Shahid Rajaee)"],
    ["SHAHID RAJAEE", "Bandar Abbas (Shahid Rajaee)"], ["AEJEA", "Jebel Ali"], ["AE JEA>IR BND", "Bandar Abbas (Shahid Rajaee)"],
    ["FUJAIRAH ANCH", "Fujairah"], ["KHARG IS", "Kharg Island"], ["RT", null], ["kharg island", "Kharg Island"], ["RAS TANURA", "Ras Tanura"], ["FOR ORDERS", null], ["", null],
  ])("%s → %s", (dest, name) => expect(matchPort(dest)?.name ?? null).toBe(name));
  it("falls back to the UN/LOCODE list", () => {
    const p: Port = { code: "GRPIR", name: "Piraeus", country: "GR", lat: 37.94, lon: 23.64 };
    const extra = { byCode: new Map([["GRPIR", p]]), byName: new Map([["PIRAEUS", p]]) };
    expect(matchPort("GRPIR", extra)?.name).toBe("Piraeus");
    expect(matchPort("piraeus", extra)?.name).toBe("Piraeus");
  });
});

describe("geo helpers", () => {
  it("parses UN/LOCODE coordinates", () => {
    expect(parseLocodeCoords("2711N 05616E")).toEqual({ lat: 27.1833, lon: 56.2667 });
    expect(parseLocodeCoords("3356S 01825E")?.lat).toBeLessThan(0);
    expect(parseLocodeCoords("")).toBeNull();
  });
  it("measures distance", () => expect(Math.round(distanceKm({ lat: 27.1, lon: 56.06 }, { lat: 25.01, lon: 55.06 }))).toBe(253)); // Bandar Abbas → Jebel Ali
});
