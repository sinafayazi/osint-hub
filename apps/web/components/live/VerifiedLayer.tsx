"use client";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import type { GeoJSONSource, MapLayerMouseEvent } from "maplibre-gl";
import { ShieldCheck, X, Loader2, ExternalLink, Crosshair } from "lucide-react";
import { fmt, num } from "@/lib/format";
import type { Verified } from "@/lib/geoconfirmed";
import { setSourceData, mountLayers } from "../useMap";
import type { LayerProps } from "./types";

const DAYS = [7, 30, 90] as const;
const COLOR = "#a855f7";
const REFRESH_MS = 15 * 60_000;
const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };

/** Events geolocated and verified by GeoConfirmed volunteers from photos, videos and satellite images */
export function VerifiedLayer({ map, t, locale, selected, onSelect, slots }: LayerProps) {
  const vt = t.verified;
  const [days, setDays] = useState<(typeof DAYS)[number]>(30);
  const [hidden, setHidden] = useState<string[]>([]);
  const [events, setEvents] = useState<Verified[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const pointer = () => { map.getCanvas().style.cursor = "pointer"; }, plain = () => { map.getCanvas().style.cursor = ""; };
    const unmount = mountLayers(map, {
      verified: { type: "geojson", data: { type: "FeatureCollection", features: [] }, cluster: true, clusterRadius: 30, clusterMaxZoom: 8 },
    }, [
      { id: "verified-clusters", type: "circle", source: "verified", filter: ["has", "point_count"], paint: {
        "circle-color": COLOR, "circle-opacity": 0.75, "circle-stroke-color": "#f3e8ff", "circle-stroke-width": 1.5,
        "circle-radius": ["interpolate", ["linear"], ["get", "point_count"], 2, 11, 20, 16, 200, 24] } },
      { id: "verified-count", type: "symbol", source: "verified", filter: ["has", "point_count"],
        layout: { "text-field": ["get", "point_count_abbreviated"], "text-size": 11, "text-font": ["Noto Sans Bold"] }, paint: { "text-color": "#fff" } },
      { id: "verified-points", type: "circle", source: "verified", filter: ["!", ["has", "point_count"]], paint: {
        "circle-color": COLOR, "circle-radius": 5.5, "circle-opacity": 0.9,
        "circle-stroke-color": "#fff", "circle-stroke-width": ["case", ["get", "selected"], 3, 1] } },
    ], [
      ["click", "verified-clusters", async (e: MapLayerMouseEvent) => {
        const f = e.features?.[0];
        if (!f) return;
        const zoom = await (map.getSource("verified") as GeoJSONSource).getClusterExpansionZoom(f.properties.cluster_id);
        map.easeTo({ center: (f.geometry as GeoJSON.Point).coordinates as [number, number], zoom });
      }],
      ["click", "verified-points", (e: MapLayerMouseEvent) => onSelect(String(e.features?.[0]?.properties.id))],
      ["mouseenter", "verified-clusters", pointer], ["mouseleave", "verified-clusters", plain],
      ["mouseenter", "verified-points", pointer], ["mouseleave", "verified-points", plain],
    ]);
    return unmount;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map]);

  useEffect(() => {
    let live = true;
    const load = () => fetch(`/api/geoconfirmed?days=${days}`).then((r) => r.json()).then((d) => {
      if (!live) return;
      if (Array.isArray(d)) { setEvents(d); setError(null); } else setError(d.error);
    }).catch((e) => live && setError(String(e)));
    load();
    const id = setInterval(load, REFRESH_MS);
    return () => { live = false; clearInterval(id); };
  }, [days]);

  const shown = useMemo(() => (events ?? []).filter((e) => !hidden.includes(e.conflict)), [events, hidden]);
  const counts = useMemo(() => Object.entries((events ?? []).reduce<Record<string, number>>((c, e) => ({ ...c, [e.conflict]: (c[e.conflict] ?? 0) + 1 }), {}))
    .sort((a, b) => b[1] - a[1]), [events]);
  useEffect(() => {
    setSourceData(map, "verified", { type: "FeatureCollection", features: shown.map((e) => ({
      type: "Feature", geometry: { type: "Point", coordinates: [e.lon, e.lat] }, properties: { id: e.id, selected: e.id === selected },
    })) });
  }, [map, shown, selected]);

  const sel = events?.find((e) => e.id === selected);
  useEffect(() => { if (sel) map.easeTo({ center: [sel.lon, sel.lat], zoom: Math.max(map.getZoom(), 7) }); }, [sel, map]);

  return (
    <>
      {createPortal(<span className="text-xs text-muted">{error ? <span className="text-warn">{error}</span> : events ? num(shown.length, locale) : <Loader2 size={11} className="animate-spin" />}</span>, slots.status)}
      {createPortal(
        <div className="flex flex-col gap-2 text-sm">
          <div role="radiogroup" aria-label={vt.range} className="flex rounded-lg border border-border bg-surface p-0.5">
            {DAYS.map((d) => (
              <button key={d} role="radio" aria-checked={days === d} onClick={() => setDays(d)}
                className={`flex-1 rounded-md px-2 py-1 text-xs ${days === d ? "bg-surface-2 font-medium" : "text-muted"}`}>{fmt(vt.days, { n: num(d, locale) })}</button>
            ))}
          </div>
          <div className="flex flex-wrap gap-1">
            {counts.map(([c, n]) => (
              <button key={c} aria-pressed={!hidden.includes(c)} onClick={() => setHidden(hidden.includes(c) ? hidden.filter((h) => h !== c) : [...hidden, c])}
                className={`ltr inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs transition ${hidden.includes(c) ? "border-border text-muted opacity-50" : "border-text/30"}`}>
                {c} <span className="text-muted">{num(n, locale)}</span>
              </button>
            ))}
          </div>
          <p className="text-xs text-muted">{vt.note}</p>
        </div>, slots.controls)}
      {createPortal(sel && (
        <section key={sel.id} className="card anim-slide flex flex-col gap-3 p-4">
          <div className="flex items-start gap-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl" style={{ background: `${COLOR}22`, color: COLOR }}><ShieldCheck size={18} /></span>
            <div className="min-w-0 flex-1">
              <p className="ltr text-xs font-semibold uppercase tracking-wide" style={{ color: COLOR }}>{sel.conflict} · {sel.faction}</p>
              <p className="ltr text-sm text-muted">{sel.place || `${sel.lat.toFixed(4)}, ${sel.lon.toFixed(4)}`}</p>
            </div>
            <button onClick={() => onSelect(null)} className="rounded-md p-1.5 text-muted" aria-label="Close"><X size={16} /></button>
          </div>
          {sel.description && <p className="ltr whitespace-pre-line text-sm" dir="auto">{sel.description}</p>}
          <div className="flex flex-wrap gap-1 text-xs">
            <span className="chip">{sel.date}</span>
            {sel.origin && <span className="chip">{vt.origin[sel.origin as keyof typeof vt.origin] ?? sel.origin}</span>}
            {sel.equipment && <span className="chip ltr">{sel.equipment}</span>}
            {sel.units && <span className="chip ltr">{sel.units}</span>}
            <span className="chip ltr">{sel.lat.toFixed(5)}, {sel.lon.toFixed(5)}</span>
          </div>
          <ul className="flex flex-col gap-1.5">
            {[...sel.sources.map((u) => [vt.source, u]), ...(sel.geolocation ? [[vt.geolocation, sel.geolocation]] : [])].map(([k, u]) => (
              <li key={k + u}>
                <a href={u} target="_blank" rel="noopener noreferrer" className="group flex items-center gap-2 rounded-lg border border-border p-2 text-sm transition hover:border-accent">
                  {k === vt.geolocation ? <Crosshair size={13} className="shrink-0 text-muted" /> : null}
                  <span className="min-w-0 flex-1"><span className="block text-xs text-muted">{k}</span><span className="ltr block truncate group-hover:text-accent">{host(u)}</span></span>
                  <ExternalLink size={13} className="shrink-0 text-muted" />
                </a>
              </li>
            ))}
          </ul>
          <a href={`https://geoconfirmed.org/map/${sel.conflict.toLowerCase()}`} target="_blank" rel="noopener noreferrer" className="chip w-fit hover:text-accent">GeoConfirmed <ExternalLink size={10} /></a>
        </section>
      ), slots.detail)}
    </>
  );
}
