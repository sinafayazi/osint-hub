"use client";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { MapLayerMouseEvent } from "maplibre-gl";
import { Flame, Loader2, X } from "lucide-react";
import { num } from "@/lib/format";
import { setSourceData, mountLayers } from "../useMap";
import { snapArea } from "@/lib/area";
import type { LayerProps } from "./types";

type Fire = { frp: number; confidence: string; time: string; lon: number; lat: number };

/** NASA FIRMS fire hotspots for the last 24 h (strikes, burning facilities, wildfires), for whatever area is in view */
export function FiresLayer({ map, t, locale, selected, onSelect, slots }: LayerProps) {
  const [fires, setFires] = useState<Fire[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [area, setArea] = useState<string | null>(null);
  const onMove = () => { const b = map.getBounds(); setArea(snapArea(`${b.getWest()},${b.getSouth()},${b.getEast()},${b.getNorth()}`)); };

  useEffect(() => {
    const unmount = mountLayers(map, { firms: { type: "geojson", data: { type: "FeatureCollection", features: [] } } }, [
      { id: "firms", type: "circle", source: "firms", paint: {
        "circle-color": ["interpolate", ["linear"], ["get", "frp"], 0, "#fcc419", 20, "#fd7e14", 100, "#e03131"],
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 3, 2, 8, 5], "circle-opacity": 0.85,
        "circle-stroke-color": "#fff", "circle-stroke-width": ["case", ["get", "selected"], 2, 0] } },
    ], [
      ["click", "firms", (e: MapLayerMouseEvent) => onSelect(String(e.features?.[0]?.properties.i))],
      ["mouseenter", "firms", () => { map.getCanvas().style.cursor = "pointer"; }],
      ["mouseleave", "firms", () => { map.getCanvas().style.cursor = ""; }],
      ["moveend", null, onMove],
    ]);
    onMove();
    return unmount;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map]);

  // fires for the area in view, on the same 10° grid as the server's cache: panning nearby doesn't ask again
  useEffect(() => {
    if (!area) return;
    let live = true;
    fetch(`/api/firms?bbox=${area}`).then(async (r) => {
      const body = await r.json();
      if (!live) return;
      if (!r.ok || body.error) return setError(body.error === "nokey" ? t.mil.noKey : body.error);
      setFires((body.features as { geometry: { coordinates: [number, number] }; properties: Omit<Fire, "lon" | "lat"> }[])
        .map((f) => ({ ...f.properties, lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] })));
    }).catch((e) => live && setError(String(e)));
    return () => { live = false; };
  }, [area, t]);

  useEffect(() => {
    setSourceData(map, "firms", { type: "FeatureCollection", features: (fires ?? []).map((f, i) => ({
      type: "Feature", geometry: { type: "Point", coordinates: [f.lon, f.lat] }, properties: { i, frp: f.frp, selected: String(i) === selected },
    })) });
  }, [map, fires, selected]);

  const sel = selected != null ? fires?.[Number(selected)] : undefined;

  return (
    <>
      {createPortal(
        <span className="inline-flex items-center gap-1 text-xs text-muted">
          {error ? <span className="text-warn">{error}</span> : fires ? num(fires.length, locale) : <Loader2 size={11} className="animate-spin" />}
        </span>, slots.status)}
      {createPortal(sel && (
        <section className="card anim-slide flex flex-col gap-2 p-4">
          <div className="flex items-center gap-2">
            <Flame size={20} className="text-[#fd7e14]" />
            <h2 className="flex-1 font-semibold">{t.mil.firms}</h2>
            <button onClick={() => onSelect(null)} className="rounded-md p-1 text-muted" aria-label="Close"><X size={15} /></button>
          </div>
          <dl className="grid grid-cols-2 gap-2 text-sm">
            {([[t.live.frp, `${num(sel.frp, locale)} MW`], [t.live.confidence, sel.confidence], [t.live.time, sel.time],
              [t.live.position, `${sel.lat.toFixed(4)}, ${sel.lon.toFixed(4)}`]] as const).map(([k, v]) => (
              <div key={k}><dt className="text-xs text-muted">{k}</dt><dd className="ltr text-[13px] font-medium tabular-nums">{v}</dd></div>
            ))}
          </dl>
        </section>
      ), slots.detail)}
    </>
  );
}
