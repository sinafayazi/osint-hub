"use client";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { MapLayerMouseEvent } from "maplibre-gl";
import { Siren, X, Loader2, ExternalLink } from "lucide-react";
import { ago, fmt, num } from "@/lib/format";
import { setSourceData, mountLayers } from "../useMap";
import type { LayerProps } from "./types";

type Oblast = { id: number; en: string; uk: string; alert: boolean; since: string; lat: number; lon: number };
const REFRESH_MS = 30_000;

/** Ukraine air-raid alerts by oblast, live (alerts.com.ua): red = alert now */
export function UaAlertsLayer({ map, t, locale, selected, onSelect, slots }: LayerProps) {
  const ut = t.ua;
  const [oblasts, setOblasts] = useState<Oblast[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const pointer = () => { map.getCanvas().style.cursor = "pointer"; }, plain = () => { map.getCanvas().style.cursor = ""; };
    const unmount = mountLayers(map, { ua: { type: "geojson", data: { type: "FeatureCollection", features: [] } } }, [
      { id: "ua-halo", type: "circle", source: "ua", filter: ["get", "alert"], paint: {
        "circle-radius": 26, "circle-color": "#ef4444", "circle-opacity": 0.18, "circle-blur": 0.6 } },
      { id: "ua", type: "circle", source: "ua", paint: {
        "circle-radius": ["case", ["get", "alert"], 9, 5],
        "circle-color": ["case", ["get", "alert"], "#ef4444", "#64748b"], "circle-opacity": 0.9,
        "circle-stroke-color": "#fff", "circle-stroke-width": ["case", ["get", "selected"], 3, 1] } },
      { id: "ua-label", type: "symbol", source: "ua", filter: ["get", "alert"],
        layout: { "text-field": ["get", "name"], "text-font": ["Noto Sans Regular"], "text-size": 11, "text-offset": [0, 1.4] },
        paint: { "text-color": "#fecaca", "text-halo-color": "#000", "text-halo-width": 1.2 } },
    ], [
      ["click", "ua", (e: MapLayerMouseEvent) => onSelect(String(e.features?.[0]?.properties.id))],
      ["mouseenter", "ua", pointer], ["mouseleave", "ua", plain],
    ]);
    return unmount;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map]);

  useEffect(() => {
    let live = true;
    const load = () => fetch("/api/ua-alerts").then((r) => r.json()).then((d) => {
      if (!live) return;
      if (Array.isArray(d)) { setOblasts(d); setError(null); } else setError(d.error);
    }).catch((e) => live && setError(String(e)));
    load();
    const id = setInterval(load, REFRESH_MS);
    return () => { live = false; clearInterval(id); };
  }, []);

  // the halo breathes while an alert is on
  useEffect(() => {
    let on = true;
    const id = setInterval(() => { on = !on; if (map.getLayer("ua-halo")) map.setPaintProperty("ua-halo", "circle-opacity", on ? 0.25 : 0.08); }, 900);
    return () => clearInterval(id);
  }, [map]);

  useEffect(() => {
    setSourceData(map, "ua", { type: "FeatureCollection", features: (oblasts ?? []).map((o) => ({
      type: "Feature", geometry: { type: "Point", coordinates: [o.lon, o.lat] },
      properties: { id: o.id, name: o.en.replace(/ oblast$/, ""), alert: o.alert, selected: String(o.id) === selected },
    })) });
  }, [map, oblasts, selected]);

  const active = (oblasts ?? []).filter((o) => o.alert);
  const sel = oblasts?.find((o) => String(o.id) === selected);
  const name = (o: Oblast) => o.en; // the feed only names oblasts in Ukrainian and English

  return (
    <>
      {createPortal(
        <span className="text-xs">
          {error ? <span className="text-warn">{error}</span> : oblasts ? <span className={active.length ? "font-medium text-bad" : "text-muted"}>{fmt(ut.active, { n: num(active.length, locale) })}</span> : <Loader2 size={11} className="animate-spin text-muted" />}
        </span>, slots.status)}
      {createPortal(
        <div className="flex flex-col gap-2 text-sm">
          {active.length > 0 && (
            <ul className="flex flex-col gap-1">
              {active.map((o) => (
                <li key={o.id}>
                  <button onClick={() => { onSelect(String(o.id)); map.easeTo({ center: [o.lon, o.lat], zoom: Math.max(map.getZoom(), 6) }); }}
                    className="flex w-full items-center gap-2 text-start text-xs hover:text-accent">
                    <span className="h-2 w-2 rounded-full bg-bad shadow-[0_0_8px_#ef4444]" /> <span className="ltr flex-1">{name(o)}</span>
                    <span className="text-muted">{ago(o.since, t.common.ago, locale)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-muted">{ut.note}</p>
        </div>, slots.controls)}
      {createPortal(sel && (
        <section className="card anim-slide flex flex-col gap-2 p-4">
          <div className="flex items-center gap-2">
            <Siren size={20} className={sel.alert ? "text-bad" : "text-muted"} />
            <h2 className="ltr flex-1 font-semibold">{name(sel)}</h2>
            <button onClick={() => onSelect(null)} className="rounded-md p-1 text-muted" aria-label="Close"><X size={15} /></button>
          </div>
          <p className={`text-sm font-medium ${sel.alert ? "text-bad" : "text-ok"}`}>{sel.alert ? ut.alertNow : ut.clear}</p>
          <p className="text-xs text-muted">{fmt(ut.since, { ago: ago(sel.since, t.common.ago, locale) })} · <span className="ltr">{sel.uk}</span></p>
          <a href="https://alerts.in.ua/en" target="_blank" rel="noopener noreferrer" className="chip w-fit hover:text-accent">alerts.in.ua <ExternalLink size={10} /></a>
        </section>
      ), slots.detail)}
    </>
  );
}
