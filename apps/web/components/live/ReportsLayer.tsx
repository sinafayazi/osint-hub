"use client";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import type { GeoJSONSource, MapLayerMouseEvent } from "maplibre-gl";
import { Zap, X, Loader2, ExternalLink } from "lucide-react";
import { REPORT_KINDS, REPORT_COLOR, type ReportKind } from "@osint/schema/reports";
import { ago, fmt, num } from "@/lib/format";
import { setSourceData, mountLayers } from "../useMap";
import type { LayerProps } from "./types";

type Report = { id: string; channel: string; at: string; kind: ReportKind; place: string; country: string; lat: number; lon: number; precise: boolean; text: string; url: string };
const HOURS = [6, 24, 72] as const;
const REFRESH_MS = 2 * 60_000;

/** Fast, unverified reports from OSINT Telegram channels worldwide, typed and placed by keyword rules */
export function ReportsLayer({ map, t, locale, selected, onSelect, slots }: LayerProps) {
  const rt = t.reports;
  const [hours, setHours] = useState<(typeof HOURS)[number]>(24);
  const [hidden, setHidden] = useState<ReportKind[]>([]);
  const [reports, setReports] = useState<Report[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [bounds, setBounds] = useState<[number, number, number, number] | null>(null);

  useEffect(() => {
    const pointer = () => { map.getCanvas().style.cursor = "pointer"; }, plain = () => { map.getCanvas().style.cursor = ""; };
    const onBounds = () => { const b = map.getBounds(); setBounds([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]); };
    const unmount = mountLayers(map, {
      reports: { type: "geojson", data: { type: "FeatureCollection", features: [] }, cluster: true, clusterRadius: 28, clusterMaxZoom: 8 },
    }, [
      { id: "reports-clusters", type: "circle", source: "reports", filter: ["has", "point_count"], paint: {
        "circle-color": "#e11d48", "circle-opacity": 0.7, "circle-stroke-color": "#ffe4e6", "circle-stroke-width": 1.5,
        "circle-radius": ["interpolate", ["linear"], ["get", "point_count"], 2, 11, 20, 16, 100, 22] } },
      { id: "reports-count", type: "symbol", source: "reports", filter: ["has", "point_count"],
        layout: { "text-field": ["get", "point_count_abbreviated"], "text-size": 11, "text-font": ["Noto Sans Bold"] }, paint: { "text-color": "#fff" } },
      { id: "reports-points", type: "circle", source: "reports", filter: ["!", ["has", "point_count"]], paint: {
        "circle-color": ["get", "color"], "circle-radius": ["case", ["get", "fresh"], 7, 5],
        "circle-opacity": ["case", ["get", "precise"], 0.95, 0.7],
        "circle-stroke-color": "#fff", "circle-stroke-width": ["case", ["get", "selected"], 3, 1] } },
    ], [
      ["click", "reports-clusters", async (e: MapLayerMouseEvent) => {
        const f = e.features?.[0];
        if (!f) return;
        const zoom = await (map.getSource("reports") as GeoJSONSource).getClusterExpansionZoom(f.properties.cluster_id);
        map.easeTo({ center: (f.geometry as GeoJSON.Point).coordinates as [number, number], zoom });
      }],
      ["click", "reports-points", (e: MapLayerMouseEvent) => onSelect(String(e.features?.[0]?.properties.id))],
      ["mouseenter", "reports-clusters", pointer], ["mouseleave", "reports-clusters", plain],
      ["mouseenter", "reports-points", pointer], ["mouseleave", "reports-points", plain],
      ["moveend", null, onBounds],
    ]);
    onBounds();
    return unmount;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map]);

  useEffect(() => {
    let live = true;
    const load = () => fetch(`/api/reports?hours=${hours}`).then((r) => r.json()).then((d) => {
      if (!live) return;
      if (Array.isArray(d)) { setReports(d); setError(null); } else setError(d.error);
    }).catch((e) => live && setError(String(e)));
    load();
    const id = setInterval(load, REFRESH_MS);
    return () => { live = false; clearInterval(id); };
  }, [hours]);

  const shown = useMemo(() => (reports ?? []).filter((r) => !hidden.includes(r.kind)), [reports, hidden]);
  const counts = useMemo(() => (reports ?? []).reduce<Record<string, number>>((c, r) => ({ ...c, [r.kind]: (c[r.kind] ?? 0) + 1 }), {}), [reports]);
  useEffect(() => {
    const hourAgo = new Date(Date.now() - 3_600_000).toISOString();
    setSourceData(map, "reports", { type: "FeatureCollection", features: shown.map((r) => ({
      type: "Feature", geometry: { type: "Point", coordinates: [r.lon, r.lat] },
      properties: { id: r.id, color: REPORT_COLOR[r.kind], precise: r.precise, fresh: r.at >= hourAgo, selected: r.id === selected },
    })) });
  }, [map, shown, selected]);

  const sel = reports?.find((r) => r.id === selected);
  useEffect(() => { if (sel) map.easeTo({ center: [sel.lon, sel.lat], zoom: Math.max(map.getZoom(), 6) }); }, [sel, map]);

  const inView = useMemo(() => {
    if (!bounds) return [];
    const [w, s, e, n] = bounds;
    return shown.filter((x) => x.lat >= s && x.lat <= n && (w <= e ? x.lon >= w && x.lon <= e : x.lon >= w || x.lon <= e));
  }, [shown, bounds]);
  const dot = (k: ReportKind) => <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: REPORT_COLOR[k] }} />;

  return (
    <>
      {createPortal(<span className="text-xs text-muted">{error ? <span className="text-warn">{error}</span> : reports ? num(shown.length, locale) : <Loader2 size={11} className="animate-spin" />}</span>, slots.status)}
      {createPortal(
        <div className="flex flex-col gap-2 text-sm">
          <div role="radiogroup" aria-label={rt.range} className="flex rounded-lg border border-border bg-surface p-0.5">
            {HOURS.map((h) => (
              <button key={h} role="radio" aria-checked={hours === h} onClick={() => setHours(h)}
                className={`flex-1 rounded-md px-2 py-1 text-xs ${hours === h ? "bg-surface-2 font-medium" : "text-muted"}`}>{fmt(rt.hours, { n: num(h, locale) })}</button>
            ))}
          </div>
          <div className="flex flex-wrap gap-1">
            {REPORT_KINDS.filter((k) => counts[k]).map((k) => (
              <button key={k} aria-pressed={!hidden.includes(k)} onClick={() => setHidden(hidden.includes(k) ? hidden.filter((h) => h !== k) : [...hidden, k])}
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs transition ${hidden.includes(k) ? "border-border text-muted opacity-50" : "border-text/30"}`}>
                {dot(k)} {rt.kind[k]} <span className="text-muted">{num(counts[k], locale)}</span>
              </button>
            ))}
          </div>
          <p className="text-xs text-muted">{rt.note}</p>
        </div>, slots.controls)}
      {createPortal(sel && (
        <section key={sel.id} className="card anim-slide flex flex-col gap-3 p-4">
          <div className="flex items-start gap-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl" style={{ background: `${REPORT_COLOR[sel.kind]}22`, color: REPORT_COLOR[sel.kind] }}><Zap size={18} /></span>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: REPORT_COLOR[sel.kind] }}>{rt.kind[sel.kind]}</p>
              <p className="ltr text-sm text-muted">{sel.place ? `${sel.place}${sel.country ? `, ${sel.country}` : ""}` : `${sel.lat.toFixed(4)}, ${sel.lon.toFixed(4)}`}</p>
            </div>
            <button onClick={() => onSelect(null)} className="rounded-md p-1.5 text-muted" aria-label="Close"><X size={16} /></button>
          </div>
          <p className="ltr whitespace-pre-line text-sm" dir="auto">{sel.text}</p>
          <div className="flex flex-wrap gap-1 text-xs">
            <span className="chip">{ago(sel.at, t.common.ago, locale)}</span>
            <span className="chip ltr">@{sel.channel}</span>
            <span className="chip">{sel.precise ? rt.precise : rt.town}</span>
          </div>
          <a href={sel.url} target="_blank" rel="noopener noreferrer" className="chip w-fit hover:text-accent">{rt.open} <ExternalLink size={10} /></a>
          <p className="text-xs text-warn">{rt.unverified}</p>
        </section>
      ), slots.detail)}
      {createPortal(
        <section className="card flex flex-col overflow-hidden">
          <h3 className="border-b border-border px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted">{fmt(rt.inView, { count: num(inView.length, locale) })}</h3>
          <ul className="divide-y divide-border">
            {inView.slice(0, 150).map((r) => (
              <li key={r.id}>
                <button onClick={() => onSelect(r.id)} className={`flex w-full items-start gap-2 px-3 py-2 text-start transition-colors hover:bg-surface-2 ${r.id === selected ? "bg-surface-2" : ""}`}>
                  <span className="mt-1.5">{dot(r.kind)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="ltr block truncate text-sm font-medium" dir="auto">{r.text}</span>
                    <span className="ltr block truncate text-xs text-muted">{rt.kind[r.kind]} · {r.place} · @{r.channel}</span>
                  </span>
                  <span className="shrink-0 text-xs text-muted">{ago(r.at, t.common.ago, locale)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>, slots.list)}
    </>
  );
}
