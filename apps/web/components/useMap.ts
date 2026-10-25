"use client";
import { useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import type { Map as MlMap, GeoJSONSource, StyleSpecification, SourceSpecification, AddLayerObject } from "maplibre-gl";
import { restoreVehicleIconsOnDemand } from "./vehicleIcons";
import "maplibre-gl/dist/maplibre-gl.css";

// served from /public (copied by the copy-worker script); bundlers do not emit the v6 module worker
maplibregl.setWorkerUrl("/maplibre-gl-worker.mjs");

/** The page's theme: the attribute, else the saved choice (the map can start before the attribute is set), else the system */
function isDark() {
  let saved: string | null = document.documentElement.getAttribute("data-theme");
  if (!saved) try { saved = localStorage.getItem("osint.theme"); } catch { /* storage blocked */ }
  return saved === "dark" || saved === "light" ? saved === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
}

/** Swap the basemap but keep our own sources and layers (aircraft, ships, events…) on top */
function keepOwnLayers(prev: StyleSpecification | undefined, next: StyleSpecification): StyleSpecification {
  if (!prev) return next;
  const base = new Set(Object.keys(next.sources));
  const own = Object.fromEntries(Object.entries(prev.sources).filter(([k]) => !base.has(k)));
  const ownLayers = prev.layers.filter((l) => "source" in l && typeof l.source === "string" && l.source in own);
  return { ...next, sources: { ...next.sources, ...own }, layers: [...next.layers, ...ownLayers] };
}

// OpenFreeMap vector basemaps: free, no API key, OSM attribution included in the style
const style = (dark: boolean) => `https://tiles.openfreemap.org/styles/${dark ? "dark" : "positron"}`;

/** Create a MapLibre map in `ref`; `ready` flips true as soon as the style is ready for our layers. */
export function useMap(opts: { center: [number, number]; zoom: number; controls?: "top-right" | "none" }) {
  const ref = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MlMap | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!ref.current) return;
    const m = new maplibregl.Map({ container: ref.current, style: style(isDark()), center: opts.center, zoom: opts.zoom, attributionControl: { compact: true } });
    // the compass shows (and resets) the bearing once a 3D view is rotated
    if (opts.controls !== "none") m.addControl(new maplibregl.NavigationControl({ showCompass: true, visualizePitch: true }), "top-right");
    // "style.load" fires once sources/layers can be added; "load" would also wait for every basemap tile
    m.once("style.load", () => setReady(true));
    restoreVehicleIconsOnDemand(m);
    // follow the site's light/dark switch and the system setting
    let dark = isDark();
    const follow = () => {
      if (isDark() === dark) return;
      dark = isDark();
      m.setStyle(style(dark), { transformStyle: keepOwnLayers });
    };
    const observer = new MutationObserver(follow);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    media.addEventListener("change", follow);
    // the map measures its box once; follow later size changes (panels, phone rotation, a container that starts at 0 px)
    const sized = new ResizeObserver(() => m.resize());
    sized.observe(ref.current);
    setMap(m);
    return () => { sized.disconnect(); observer.disconnect(); media.removeEventListener("change", follow); m.remove(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { ref, map, ready };
}
/** Update a GeoJSON source if it still exists; async results can arrive after the map was removed or before layers were added */
export function setSourceData(map: MlMap | null | undefined, id: string, data: Parameters<GeoJSONSource["setData"]>[0]) {
  (map?.getSource(id) as GeoJSONSource | undefined)?.setData(data);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Handler = [event: string, layer: string | null, fn: (e: any) => void];

/**
 * Add a layer's sources, map layers and event handlers; the returned function takes all of them off again,
 * so a layer switched off in the live map leaves nothing behind and a remount doesn't double the handlers.
 */
export function mountLayers(map: MlMap, sources: Record<string, SourceSpecification>, layers: AddLayerObject[], handlers: Handler[] = []) {
  for (const [id, src] of Object.entries(sources)) map.addSource(id, src);
  for (const l of layers) map.addLayer(l);
  // the typed overloads can't take a runtime event name, so call through a loose view of the map
  const m = map as unknown as { on: (...a: unknown[]) => void; off: (...a: unknown[]) => void };
  for (const [ev, layer, fn] of handlers) if (layer) m.on(ev, layer, fn); else m.on(ev, fn);
  return () => {
    for (const [ev, layer, fn] of handlers) if (layer) m.off(ev, layer, fn); else m.off(ev, fn);
    try {
      for (const l of [...layers].reverse()) if (map.getLayer(l.id)) map.removeLayer(l.id);
      for (const id of Object.keys(sources)) if (map.getSource(id)) map.removeSource(id);
    } catch { /* the map itself was removed first */ }
  };
}

export { maplibregl };
