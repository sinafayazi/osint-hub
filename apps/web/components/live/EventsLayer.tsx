"use client";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import type { GeoJSONSource, MapLayerMouseEvent } from "maplibre-gl";
import { X } from "lucide-react";
import { EVENT_TYPES, type EventType } from "@osint/schema";
import { EVENT_COLOR, type EventView } from "@/lib/events";
import { fmt, num } from "@/lib/format";
import { readQueryPart, writeQueryPart } from "@/lib/query";
import { setSourceData, mountLayers } from "../useMap";
import { EventCard } from "../EventCard";
import { tehranDay } from "@/lib/replay";
import type { LayerProps } from "./types";

const RANGES = [1, 7, 30] as const;

/** Iran events read from the Telegram channels, clustered on the map */
export function EventsLayer({ map, t, locale, selected, onSelect, slots, replayAt, events, channels }: LayerProps & {
  events: EventView[]; channels: { handle: string; name: string }[];
}) {
  const [days, setDays] = useState<(typeof RANGES)[number]>(7);
  const [types, setTypes] = useState<EventType[]>([]);
  const [source, setSource] = useState("all");
  const [ready, setReady] = useState(false);

  // settings live in the URL with the other layers' ("e." keys)
  useEffect(() => {
    const q = readQueryPart("e.");
    const d = Number(q.get("days"));
    if ((RANGES as readonly number[]).includes(d)) setDays(d as (typeof RANGES)[number]);
    setTypes((q.get("types")?.split(",") ?? []).filter((x): x is EventType => (EVENT_TYPES as readonly string[]).includes(x)));
    if (q.get("src")) setSource(q.get("src")!);
  }, []);
  useEffect(() => {
    const q = new URLSearchParams();
    if (days !== 7) q.set("days", String(days));
    if (types.length) q.set("types", types.join(","));
    if (source !== "all") q.set("src", source);
    writeQueryPart("e.", q.toString());
  }, [days, types, source]);

  // in replay: the events dated on the replay day instead of the last few days
  const replayDay = replayAt == null ? null : tehranDay(replayAt);
  const filtered = useMemo(() => {
    const since = new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
    return events.filter((e) => (replayDay ? e.date === replayDay : e.date >= since) && (types.length === 0 || types.includes(e.type)) && (source === "all" || e.channel === source));
  }, [events, days, types, source, replayDay]);
  const present = useMemo(() => EVENT_TYPES.filter((ty) => events.some((e) => e.type === ty)), [events]);
  const channelName = (h: string) => channels.find((c) => c.handle === h)?.name ?? h;
  const sel = events.find((e) => String(e.id) === selected) ?? null;

  useEffect(() => {
    const pointer = () => { map.getCanvas().style.cursor = "pointer"; }, plain = () => { map.getCanvas().style.cursor = ""; };
    const unmount = mountLayers(map, {
      events: { type: "geojson", data: { type: "FeatureCollection", features: [] }, cluster: true, clusterRadius: 38, clusterMaxZoom: 9 },
    }, [
      { id: "ev-clusters", type: "circle", source: "events", filter: ["has", "point_count"],
        paint: { "circle-color": "#0f766e", "circle-opacity": 0.85, "circle-stroke-color": "#fff", "circle-stroke-width": 1.5,
          "circle-radius": ["step", ["get", "point_count"], 14, 10, 18, 50, 24] } },
      { id: "ev-count", type: "symbol", source: "events", filter: ["has", "point_count"],
        layout: { "text-field": ["get", "point_count_abbreviated"], "text-size": 12, "text-font": ["Noto Sans Bold"] }, paint: { "text-color": "#fff" } },
      { id: "ev-points", type: "circle", source: "events", filter: ["!", ["has", "point_count"]],
        paint: { "circle-color": ["get", "color"], "circle-radius": ["case", ["==", ["get", "precision"], "city"], 7, 5],
          "circle-opacity": ["case", ["==", ["get", "precision"], "city"], 0.95, 0.55], "circle-stroke-color": "#fff", "circle-stroke-width": 1.5 } },
    ], [
      ["click", "ev-clusters", async (e: MapLayerMouseEvent) => {
        const f = e.features?.[0];
        if (!f) return;
        const zoom = await (map.getSource("events") as GeoJSONSource).getClusterExpansionZoom(f.properties.cluster_id);
        map.easeTo({ center: (f.geometry as GeoJSON.Point).coordinates as [number, number], zoom });
      }],
      ["click", "ev-points", (e: MapLayerMouseEvent) => onSelect(String(e.features?.[0]?.properties.id))],
      ["mouseenter", "ev-clusters", pointer], ["mouseleave", "ev-clusters", plain],
      ["mouseenter", "ev-points", pointer], ["mouseleave", "ev-points", plain],
    ]);
    setReady(true);
    return unmount;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map]);

  useEffect(() => {
    if (!ready) return;
    setSourceData(map, "events", { type: "FeatureCollection", features: filtered.map((e) => ({
      type: "Feature", geometry: { type: "Point", coordinates: [e.lon, e.lat] },
      properties: { id: e.id, color: EVENT_COLOR[e.type], precision: e.precision },
    })) });
  }, [map, ready, filtered]);

  useEffect(() => {
    if (!sel) return;
    map.easeTo({ center: [sel.lon, sel.lat], zoom: Math.max(map.getZoom(), 6) });
    document.getElementById(`ev-${sel.id}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [sel, map]);

  const toggleType = (ty: EventType) => setTypes(types.includes(ty) ? types.filter((x) => x !== ty) : [...types, ty]);

  return (
    <>
      {createPortal(<span className="text-xs text-muted">{num(filtered.length, locale)}</span>, slots.status)}
      {createPortal(
        <div className="flex flex-col gap-2 text-sm">
          {replayDay && <p className="ltr rounded-md bg-surface-2 px-2 py-1 text-xs">{fmt(t.replay.eventsDay, { day: replayDay })}</p>}
          <div role="radiogroup" aria-label={t.iran.range} className={`flex rounded-lg border border-border bg-surface p-0.5 ${replayDay ? "pointer-events-none opacity-50" : ""}`}>
            {RANGES.map((d) => (
              <button key={d} role="radio" aria-checked={days === d} onClick={() => setDays(d)}
                className={`flex-1 rounded-md px-2 py-1 text-xs ${days === d ? "bg-surface-2 font-medium" : "text-muted"}`}>
                {t.iran[`d${d}` as "d1" | "d7" | "d30"]}
              </button>
            ))}
          </div>
          {channels.length > 1 && (
            <select value={source} onChange={(e) => setSource(e.target.value)} aria-label={t.iran.source} className="input !py-1 text-sm">
              <option value="all">{t.filter.all}</option>
              {channels.map((c) => <option key={c.handle} value={c.handle}>{c.name}</option>)}
            </select>
          )}
          <div className="flex flex-wrap gap-1">
            {present.map((ty) => (
              <button key={ty} onClick={() => toggleType(ty)} aria-pressed={types.includes(ty)}
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs ${types.includes(ty) ? "border-text" : "border-border text-muted"}`}>
                <span className="h-2 w-2 rounded-full" style={{ background: EVENT_COLOR[ty] }} /> {t.etype[ty]}
              </button>
            ))}
          </div>
          <p className="text-xs text-muted">{t.iran.disclaimer}</p>
        </div>, slots.controls)}
      {createPortal(sel && (
        <section key={sel.id} className="card anim-slide relative overflow-hidden">
          <button onClick={() => onSelect(null)} className="absolute end-1.5 top-1.5 z-10 rounded-md p-1 text-muted" aria-label="Close"><X size={15} /></button>
          <EventCard e={sel} t={t} locale={locale} channelName={channelName(sel.channel)} active={false} onClick={() => {}} />
        </section>
      ), slots.detail)}
      {createPortal(
        <section className="card flex max-h-[50vh] flex-col overflow-hidden">
          <h3 className="border-b border-border px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted">{fmt(t.iran.count, { count: num(filtered.length, locale) })}</h3>
          {filtered.length === 0 && <p className="p-4 text-sm text-muted">{t.iran.empty}</p>}
          <ol className="divide-y divide-border overflow-y-auto">
            {filtered.map((e) => (
              <li key={e.id} id={`ev-${e.id}`}>
                <EventCard e={e} t={t} locale={locale} channelName={channelName(e.channel)} active={String(e.id) === selected} onClick={() => onSelect(String(e.id))} />
              </li>
            ))}
          </ol>
        </section>, slots.list)}
    </>
  );
}
