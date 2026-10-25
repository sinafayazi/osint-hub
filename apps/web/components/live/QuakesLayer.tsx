"use client";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { MapLayerMouseEvent } from "maplibre-gl";
import { Activity, X, Loader2, ExternalLink } from "lucide-react";
import { ago, num } from "@/lib/format";
import { setSourceData, mountLayers } from "../useMap";
import type { LayerProps } from "./types";

type Quake = { id: string; lon: number; lat: number; depth: number; mag: number; place: string; time: number; url: string; tsunami: boolean };
const RANGES = ["day", "week", "month"] as const;
const REFRESH_MS = 5 * 60_000;

/** USGS earthquakes: size by magnitude, colour by depth */
export function QuakesLayer({ map, t, locale, selected, onSelect, slots }: LayerProps) {
  const qt = t.quake;
  const [range, setRange] = useState<(typeof RANGES)[number]>("week");
  const [quakes, setQuakes] = useState<Quake[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const pointer = () => { map.getCanvas().style.cursor = "pointer"; }, plain = () => { map.getCanvas().style.cursor = ""; };
    const unmount = mountLayers(map, { quakes: { type: "geojson", data: { type: "FeatureCollection", features: [] } } }, [
      { id: "quakes", type: "circle", source: "quakes", paint: {
        "circle-radius": ["interpolate", ["exponential", 1.6], ["get", "mag"], 1, 2, 4, 7, 6, 16, 8, 30],
        // shallow quakes are the ones felt most: red; deep ones fade to blue
        "circle-color": ["interpolate", ["linear"], ["get", "depth"], 0, "#ef4444", 35, "#f97316", 70, "#facc15", 300, "#3b82f6"],
        "circle-opacity": 0.55, "circle-stroke-color": "#fff", "circle-stroke-width": ["case", ["get", "selected"], 2.5, 0.8] } },
    ], [
      ["click", "quakes", (e: MapLayerMouseEvent) => onSelect(String(e.features?.[0]?.properties.id))],
      ["mouseenter", "quakes", pointer], ["mouseleave", "quakes", plain],
    ]);
    return unmount;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map]);

  useEffect(() => {
    let live = true;
    const load = () => fetch(`/api/quakes?range=${range}`).then((r) => r.json()).then((d) => {
      if (!live) return;
      if (Array.isArray(d)) { setQuakes(d); setError(null); } else setError(d.error);
    }).catch((e) => live && setError(String(e)));
    load();
    const id = setInterval(load, REFRESH_MS);
    return () => { live = false; clearInterval(id); };
  }, [range]);

  useEffect(() => {
    setSourceData(map, "quakes", { type: "FeatureCollection", features: (quakes ?? []).map((q) => ({
      type: "Feature", geometry: { type: "Point", coordinates: [q.lon, q.lat] }, properties: { id: q.id, mag: q.mag, depth: q.depth, selected: q.id === selected },
    })) });
  }, [map, quakes, selected]);

  const sel = quakes?.find((q) => q.id === selected);
  const when = (ms: number) => new Intl.DateTimeFormat(locale === "fa" ? "fa-IR-u-nu-latn" : "en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }).format(ms) + " UTC";

  return (
    <>
      {createPortal(<span className="text-xs text-muted">{error ? <span className="text-warn">{error}</span> : quakes ? num(quakes.length, locale) : <Loader2 size={11} className="animate-spin" />}</span>, slots.status)}
      {createPortal(
        <div className="flex flex-col gap-2 text-sm">
          <div role="radiogroup" aria-label={qt.range} className="flex rounded-lg border border-border bg-surface p-0.5">
            {RANGES.map((r) => (
              <button key={r} role="radio" aria-checked={range === r} onClick={() => setRange(r)}
                className={`flex-1 rounded-md px-2 py-1 text-xs ${range === r ? "bg-surface-2 font-medium" : "text-muted"}`}>{qt.r[r]}</button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2 text-xs text-muted">
            {([[0, "#ef4444"], [35, "#f97316"], [70, "#facc15"], [300, "#3b82f6"]] as const).map(([d, c]) => (
              <span key={d} className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full" style={{ background: c }} />{num(d, locale)} km</span>
            ))}
          </div>
          <p className="text-xs text-muted">{qt.note}</p>
        </div>, slots.controls)}
      {createPortal(sel && (
        <section className="card anim-slide flex flex-col gap-2 p-4">
          <div className="flex items-center gap-2">
            <Activity size={20} className="text-bad" />
            <h2 className="flex-1 font-semibold">M {sel.mag.toFixed(1)}</h2>
            <button onClick={() => onSelect(null)} className="rounded-md p-1 text-muted" aria-label="Close"><X size={15} /></button>
          </div>
          <p className="ltr text-sm">{sel.place}</p>
          <dl className="grid grid-cols-2 gap-2 text-sm">
            {([[qt.time, `${when(sel.time)} · ${ago(new Date(sel.time).toISOString(), t.common.ago, locale)}`], [qt.depth, `${num(Math.round(sel.depth), locale)} km`],
              [qt.position, `${sel.lat.toFixed(3)}, ${sel.lon.toFixed(3)}`], ...(sel.tsunami ? [[qt.tsunami, "⚠"]] : [])] as [string, string][]).map(([k, v]) => (
              <div key={k}><dt className="text-xs text-muted">{k}</dt><dd className="ltr text-[13px] font-medium tabular-nums">{v}</dd></div>
            ))}
          </dl>
          <a href={sel.url} target="_blank" rel="noopener noreferrer" className="chip w-fit hover:text-accent">USGS <ExternalLink size={10} /></a>
        </section>
      ), slots.detail)}
    </>
  );
}
