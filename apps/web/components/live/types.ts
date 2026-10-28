import type { Map as MlMap } from "maplibre-gl";
import type { Dict, Locale } from "@/lib/i18n";

export const LAYERS = ["aircraft", "ships", "world", "verified", "reports", "events", "uaalerts", "fires", "jamming", "outages", "quakes", "radar", "satellites"] as const;
export type LayerId = (typeof LAYERS)[number];
/** where a layer puts its UI on the live map page */
export type Slot = "status" | "controls" | "detail" | "list";

export interface LayerProps {
  map: MlMap;
  t: Dict;
  locale: Locale;
  /** id of this layer's selected object; null when nothing, or something in another layer, is selected */
  selected: string | null;
  onSelect: (id: string | null) => void;
  slots: Record<Slot, HTMLElement>;
  /** replay moment (ms) the layer should show, or null for live */
  replayAt: number | null;
}
