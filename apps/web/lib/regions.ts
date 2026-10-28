// Client-safe: the regions of the live map. Each one sets the view, switches on the layers that matter there,
// adds its own local layers (sources that only exist for that place) and opens its country's internet outages.
import type { LayerId } from "@/components/live/types";

export const REGION_IDS = ["world", "middleeast", "iran", "levant", "redsea", "ukraine", "europe", "asia", "africa", "americas"] as const;
export type RegionId = (typeof REGION_IDS)[number];

export interface Region {
  /** west, south, east, north */
  bounds: [number, number, number, number];
  /** layers switched on when you pick the region */
  layers: LayerId[];
  /** layers that only exist for this region (local sources) */
  local: LayerId[];
  /** country whose regions the outages layer opens */
  outages?: string;
}

/** layers that come from one country's sources: only offered in the regions that list them */
export const LOCAL_LAYERS: LayerId[] = ["events", "uaalerts"];

export const REGIONS: Record<RegionId, Region> = {
  world: { bounds: [-170, -55, 170, 72], layers: ["world", "reports", "verified", "events", "outages", "jamming", "quakes"], local: ["events", "uaalerts"] },
  middleeast: { bounds: [25, 12, 63.5, 42], layers: ["aircraft", "ships", "world", "reports", "verified", "events", "fires", "jamming", "outages"], local: ["events"] },
  iran: { bounds: [44, 25, 63.5, 39.8], layers: ["aircraft", "world", "reports", "verified", "events", "fires", "jamming", "outages"], local: ["events"], outages: "IR" },
  levant: { bounds: [33.5, 29.3, 42.5, 37.5], layers: ["aircraft", "ships", "world", "reports", "verified", "fires", "jamming", "outages"], local: [], outages: "SY" },
  redsea: { bounds: [32, 11.5, 46, 28.5], layers: ["aircraft", "ships", "world", "reports", "verified", "fires", "jamming", "outages"], local: [], outages: "YE" },
  ukraine: { bounds: [22, 43, 41, 53], layers: ["aircraft", "uaalerts", "world", "reports", "verified", "fires", "jamming", "outages"], local: ["uaalerts"], outages: "UA" },
  europe: { bounds: [-12, 34, 45, 62], layers: ["aircraft", "ships", "world", "reports", "jamming", "outages"], local: ["uaalerts"] },
  asia: { bounds: [60, -10, 150, 55], layers: ["aircraft", "ships", "world", "quakes", "outages"], local: [] },
  africa: { bounds: [-20, -36, 52, 38], layers: ["world", "verified", "fires", "outages", "quakes"], local: [] },
  americas: { bounds: [-170, -56, -30, 72], layers: ["aircraft", "world", "quakes", "outages"], local: [] },
};

export const isRegion = (r: string | null | undefined): r is RegionId => !!r && (REGION_IDS as readonly string[]).includes(r);

/** Which layers are on: "l=…" if the link says so, else the region's own set; local layers of other regions never are */
export function layersFor(region: RegionId, l: string | null, all: readonly LayerId[]): Record<LayerId, boolean> {
  const want = l?.split(",") ?? REGIONS[region].layers;
  const allowed = (id: LayerId) => !LOCAL_LAYERS.includes(id) || REGIONS[region].local.includes(id);
  return Object.fromEntries(all.map((id) => [id, want.includes(id) && allowed(id)])) as Record<LayerId, boolean>;
}
