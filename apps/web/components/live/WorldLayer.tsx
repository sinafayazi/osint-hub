"use client";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import type { GeoJSONSource, MapLayerMouseEvent } from "maplibre-gl";
import { Globe2, X, Loader2, ExternalLink, Newspaper } from "lucide-react";
import { WORLD_KINDS, WORLD_COLOR, type WorldKind } from "@osint/schema/world";
import { ago, fmt, num } from "@/lib/format";
import { readQueryPart, writeQueryPart } from "@/lib/query";
import { setSourceData, mountLayers } from "../useMap";
import type { LayerProps } from "./types";

type WorldEvent = {
  id: string; day: string; kind: WorldKind; code: string; lat: number; lon: number; place: string; country: string; actors: string[];
  articles: number; precise: boolean; lastSeen: string; title: string; links: { url: string; title: string }[];
};
const DAYS = [1, 3, 7] as const, MINS = [3, 10, 30] as const;
const REFRESH_MS = 5 * 60_000;

/** Conflict and protest events worldwide, coded from news by GDELT every 15 minutes */
export function WorldLayer({ map, t, locale, selected, onSelect, slots }: LayerProps) {
  const wt = t.world;
  const [days, setDays] = useState<(typeof DAYS)[number]>(1);
  const [min, setMin] = useState<(typeof MINS)[number]>(10);
  const [hidden, setHidden] = useState<WorldKind[]>([]);
  const [events, setEvents] = useState<WorldEvent[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [bounds, setBounds] = useState<[number, number, number, number] | null>(null);

  useEffect(() => {
    const p = readQueryPart("w.");
    if ((DAYS as readonly number[]).includes(Number(p.get("days")))) setDays(Number(p.get("days")) as (typeof DAYS)[number]);
    if ((MINS as readonly number[]).includes(Number(p.get("min")))) setMin(Number(p.get("min")) as (typeof MINS)[number]);
    if (p.get("hide")) setHidden(p.get("hide")!.split(",").filter((k): k is WorldKind => (WORLD_KINDS as readonly string[]).includes(k)));
  }, []);
  useEffect(() => {
    const p = new URLSearchParams();
    if (days !== 1) p.set("days", String(days));
    if (min !== 10) p.set("min", String(min));
    if (hidden.length) p.set("hide", hidden.join(","));
    writeQueryPart("w.", p.toString());
  }, [days, min, hidden]);

  useEffect(() => {
    const pointer = () => { map.getCanvas().style.cursor = "pointer"; }, plain = () => { map.getCanvas().style.cursor = ""; };
    const onBounds = () => { const b = map.getBounds(); setBounds([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]); };
    const unmount = mountLayers(map, {
      world: { type: "geojson", data: { type: "FeatureCollection", features: [] }, cluster: true, clusterRadius: 34, clusterMaxZoom: 7,
        clusterProperties: { articles: ["+", ["get", "articles"]] } },
    }, [
      { id: "world-clusters", type: "circle", source: "world", filter: ["has", "point_count"], paint: {
        "circle-color": "#b91c1c", "circle-opacity": 0.75, "circle-stroke-color": "#fecaca", "circle-stroke-width": 1.5,
        "circle-radius": ["interpolate", ["linear"], ["get", "point_count"], 2, 12, 20, 18, 100, 26] } },
      { id: "world-count", type: "symbol", source: "world", filter: ["has", "point_count"],
        layout: { "text-field": ["get", "point_count_abbreviated"], "text-size": 11, "text-font": ["Noto Sans Bold"] }, paint: { "text-color": "#fff" } },
      { id: "world-points", type: "circle", source: "world", filter: ["!", ["has", "point_count"]], paint: {
        "circle-color": ["get", "color"],
        "circle-radius": ["interpolate", ["linear"], ["get", "articles"], 3, 4, 30, 8, 200, 13],
        "circle-opacity": ["case", ["get", "precise"], 0.9, 0.55],
        "circle-stroke-color": "#fff", "circle-stroke-width": ["case", ["get", "selected"], 3, 1] } },
    ], [
      ["click", "world-clusters", async (e: MapLayerMouseEvent) => {
        const f = e.features?.[0];
        if (!f) return;
        const zoom = await (map.getSource("world") as GeoJSONSource).getClusterExpansionZoom(f.properties.cluster_id);
        map.easeTo({ center: (f.geometry as GeoJSON.Point).coordinates as [number, number], zoom });
      }],
      ["click", "world-points", (e: MapLayerMouseEvent) => onSelect(String(e.features?.[0]?.properties.id))],
      ["mouseenter", "world-clusters", pointer], ["mouseleave", "world-clusters", plain],
      ["mouseenter", "world-points", pointer], ["mouseleave", "world-points", plain],
      ["moveend", null, onBounds],
    ]);
    onBounds();
    return unmount;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map]);

  useEffect(() => {
    let live = true;
    const load = () => fetch(`/api/world?days=${days}&min=${min}`).then((r) => r.json()).then((d) => {
      if (!live) return;
      if (Array.isArray(d)) { setEvents(d); setError(null); } else setError(d.error);
    }).catch((e) => live && setError(String(e)));
    load();
    const id = setInterval(load, REFRESH_MS);
    return () => { live = false; clearInterval(id); };
  }, [days, min]);

  const shown = useMemo(() => (events ?? []).filter((e) => !hidden.includes(e.kind)), [events, hidden]);
  useEffect(() => {
    setSourceData(map, "world", { type: "FeatureCollection", features: shown.map((e) => ({
      type: "Feature", geometry: { type: "Point", coordinates: [e.lon, e.lat] },
      properties: { id: e.id, color: WORLD_COLOR[e.kind], articles: e.articles, precise: e.precise, selected: e.id === selected },
    })) });
  }, [map, shown, selected]);

  const sel = events?.find((e) => e.id === selected);
  useEffect(() => { if (sel) map.easeTo({ center: [sel.lon, sel.lat], zoom: Math.max(map.getZoom(), 5) }); }, [sel, map]);

  const inView = useMemo(() => {
    if (!bounds) return [];
    const [w, s, e, n] = bounds;
    return shown.filter((x) => x.lat >= s && x.lat <= n && (w <= e ? x.lon >= w && x.lon <= e : x.lon >= w || x.lon <= e));
  }, [shown, bounds]);
  const counts = useMemo(() => (events ?? []).reduce<Record<string, number>>((c, e) => ({ ...c, [e.kind]: (c[e.kind] ?? 0) + 1 }), {}), [events]);
  const dot = (k: WorldKind) => <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: WORLD_COLOR[k] }} />;
  const seg = <T extends number>(opts: readonly T[], value: T, set: (v: T) => void, label: (v: T) => string, aria: string) => (
    <div role="radiogroup" aria-label={aria} className="flex rounded-lg border border-border bg-surface p-0.5">
      {opts.map((o) => (
        <button key={o} role="radio" aria-checked={value === o} onClick={() => set(o)}
          className={`flex-1 rounded-md px-2 py-1 text-xs transition-colors ${value === o ? "bg-surface-2 font-medium" : "text-muted hover:text-text"}`}>{label(o)}</button>
      ))}
    </div>
  );

  return (
    <>
      {createPortal(<span className="text-xs text-muted">{error ? <span className="text-warn">{error}</span> : events ? num(shown.length, locale) : <Loader2 size={11} className="animate-spin" />}</span>, slots.status)}
      {createPortal(
        <div className="flex flex-col gap-2 text-sm">
          {seg(DAYS, days, setDays, (d) => wt.days[String(d) as "1" | "3" | "7"], wt.range)}
          {seg(MINS, min, setMin, (m) => fmt(wt.min, { n: num(m, locale) }), wt.minLabel)}
          <div className="flex flex-wrap gap-1">
            {WORLD_KINDS.map((k) => (
              <button key={k} aria-pressed={!hidden.includes(k)} onClick={() => setHidden(hidden.includes(k) ? hidden.filter((h) => h !== k) : [...hidden, k])}
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs transition ${hidden.includes(k) ? "border-border text-muted opacity-50" : "border-text/30"}`}>
                {dot(k)} {wt.kind[k]} <span className="text-muted">{num(counts[k] ?? 0, locale)}</span>
              </button>
            ))}
          </div>
          <p className="text-xs text-muted">{wt.note}</p>
        </div>, slots.controls)}
      {createPortal(sel && (
        <section key={sel.id} className="card anim-slide flex flex-col gap-3 p-4">
          <div className="flex items-start gap-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl" style={{ background: `${WORLD_COLOR[sel.kind]}22`, color: WORLD_COLOR[sel.kind] }}><Globe2 size={18} /></span>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: WORLD_COLOR[sel.kind] }}>{wt.kind[sel.kind]}</p>
              <h2 className="ltr text-base font-semibold leading-snug" dir="auto">{sel.title}</h2>
              <p className="ltr text-sm text-muted">{sel.place}</p>
            </div>
            <button onClick={() => onSelect(null)} className="rounded-md p-1.5 text-muted" aria-label="Close"><X size={16} /></button>
          </div>
          <div className="flex flex-wrap gap-1 text-xs">
            <span className="chip">{sel.day}</span>
            <span className="chip"><Newspaper size={11} /> {fmt(wt.articles, { n: num(sel.articles, locale) })}</span>
            {!sel.precise && <span className="chip">{wt.region}</span>}
            {sel.actors.map((a) => <span key={a} className="chip ltr">{a}</span>)}
          </div>
          <ul className="flex flex-col gap-1.5">
            {sel.links.map((l) => (
              <li key={l.url}>
                <a href={l.url} target="_blank" rel="noopener noreferrer" className="group flex items-start gap-2 rounded-lg border border-border p-2 text-sm transition hover:border-accent">
                  <span className="min-w-0 flex-1"><span className="ltr block font-medium group-hover:text-accent" dir="auto">{l.title}</span>
                    <span className="ltr block text-xs text-muted">{new URL(l.url).hostname.replace(/^www\./, "")}</span></span>
                  <ExternalLink size={13} className="mt-0.5 shrink-0 text-muted" />
                </a>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted">{wt.caveat} · {ago(sel.lastSeen, t.common.ago, locale)}</p>
        </section>
      ), slots.detail)}
      {createPortal(
        <section className="card flex flex-col overflow-hidden">
          <h3 className="border-b border-border px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted">{fmt(wt.inView, { count: num(inView.length, locale) })}</h3>
          <ul className="divide-y divide-border">
            {inView.slice(0, 150).map((e, i) => (
              <li key={e.id} className="anim-in" style={{ "--i": Math.min(i, 12) } as React.CSSProperties}>
                <button onClick={() => onSelect(e.id)} className={`flex w-full items-start gap-2 px-3 py-2 text-start transition-colors hover:bg-surface-2 ${e.id === selected ? "bg-surface-2" : ""}`}>
                  <span className="mt-1.5">{dot(e.kind)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="ltr block truncate text-sm font-medium" dir="auto">{e.title}</span>
                    <span className="ltr block truncate text-xs text-muted">{wt.kind[e.kind]} · {e.place}</span>
                  </span>
                  <span className="ltr shrink-0 text-xs text-muted">{num(e.articles, locale)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>, slots.list)}
    </>
  );
}
