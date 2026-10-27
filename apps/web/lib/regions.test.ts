import { describe, expect, it } from "vitest";
import { LAYERS } from "@/components/live/types";
import { REGIONS, REGION_IDS, LOCAL_LAYERS, isRegion, layersFor } from "./regions";

describe("regions", () => {
  it("every region's layers exist, and local layers are only switched on where they belong", () => {
    for (const id of REGION_IDS) {
      for (const l of [...REGIONS[id].layers, ...REGIONS[id].local]) expect(LAYERS).toContain(l);
      for (const l of REGIONS[id].layers) if (LOCAL_LAYERS.includes(l)) expect(REGIONS[id].local).toContain(l);
    }
  });
  it("uses the region's set unless the link names layers, and never another region's local layers", () => {
    expect(layersFor("ukraine", null, LAYERS).uaalerts).toBe(true);
    expect(layersFor("iran", null, LAYERS).uaalerts).toBe(false);
    expect(layersFor("iran", "aircraft,uaalerts", LAYERS)).toMatchObject({ aircraft: true, uaalerts: false, world: false });
    expect(layersFor("world", null, LAYERS).events).toBe(true);
  });
  it("knows its regions", () => {
    expect(isRegion("ukraine")).toBe(true);
    expect(isRegion("mars")).toBe(false);
    expect(isRegion(null)).toBe(false);
  });
});
