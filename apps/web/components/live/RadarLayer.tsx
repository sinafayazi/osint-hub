"use client";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Loader2 } from "lucide-react";
import { ago } from "@/lib/format";
import { mountLayers } from "../useMap";
import type { LayerProps } from "./types";

const REFRESH_MS = 10 * 60_000;

/** RainViewer precipitation radar, latest frame, under everything else */
export function RadarLayer({ map, t, locale, slots }: LayerProps) {
  const [frame, setFrame] = useState<{ time: number; tiles: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    const load = () => fetch("/api/radar").then((r) => r.json()).then((d) => {
      if (!live) return;
      if (d.tiles) { setFrame(d); setError(null); } else setError(d.error);
    }).catch((e) => live && setError(String(e)));
    load();
    const id = setInterval(load, REFRESH_MS);
    return () => { live = false; clearInterval(id); };
  }, []);

  useEffect(() => {
    if (!frame) return;
    // the first of our own layers, so radar sits under aircraft, ships and events
    const basemap = new Set(["openmaptiles", "ne2_shaded", "radar"]);
    const below = map.getStyle().layers.find((l) => "source" in l && !basemap.has(l.source as string))?.id;
    const unmount = mountLayers(map, {
      radar: { type: "raster", tiles: [frame.tiles], tileSize: 256, maxzoom: 7, attribution: "Radar © RainViewer" },
    }, []);
    map.addLayer({ id: "radar", type: "raster", source: "radar", paint: { "raster-opacity": 0.6 } }, below);
    return () => { if (map.getLayer("radar")) map.removeLayer("radar"); unmount(); };
  }, [map, frame]);

  return createPortal(
    <span className="text-xs text-muted">{error ? <span className="text-warn">{error}</span> : frame ? ago(new Date(frame.time).toISOString(), t.common.ago, locale) : <Loader2 size={11} className="animate-spin" />}</span>,
    slots.status);
}
