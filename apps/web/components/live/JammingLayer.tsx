"use client";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { MapLayerMouseEvent } from "maplibre-gl";
import { RadioTower, X, Loader2 } from "lucide-react";
import { fmt, num } from "@/lib/format";
import { readQueryPart, writeQueryPart } from "@/lib/query";
import { setSourceData, mountLayers } from "../useMap";
import { hourOf } from "@/lib/replay";
import type { LayerProps } from "./types";

type Cell = { cell: string; total: number; bad: number; pct: number };
const WINDOWS = [1, 6, 24] as const;
const REFRESH_MS = 120_000;
// gpsjam.org's bands: under 2 % normal, 2–10 % some interference, over 10 % heavy
const color = (pct: number) => (pct >= 10 ? "#ef4444" : pct >= 2 ? "#facc15" : "#22c55e");

/** GPS jamming / spoofing, worked out from how many aircraft in each area report degraded GPS accuracy */
export function JammingLayer({ map, t, locale, selected, onSelect, slots, replayAt }: LayerProps) {
  const jt = t.jam;
  const [hours, setHours] = useState<(typeof WINDOWS)[number]>(6);
  const [onlyBad, setOnlyBad] = useState(true);
  const [cells, setCells] = useState<Cell[] | null>(null);

  useEffect(() => {
    const p = readQueryPart("j.");
    const h = Number(p.get("h"));
    if ((WINDOWS as readonly number[]).includes(h)) setHours(h as (typeof WINDOWS)[number]);
    if (p.get("all") === "1") setOnlyBad(false);
  }, []);
  useEffect(() => {
    const p = new URLSearchParams();
    if (hours !== 6) p.set("h", String(hours));
    if (!onlyBad) p.set("all", "1");
    writeQueryPart("j.", p.toString());
  }, [hours, onlyBad]);

  useEffect(() => {
    const pointer = () => { map.getCanvas().style.cursor = "pointer"; }, plain = () => { map.getCanvas().style.cursor = ""; };
    const unmount = mountLayers(map, { jam: { type: "geojson", data: { type: "FeatureCollection", features: [] } } }, [
      { id: "jam", type: "fill", source: "jam", paint: {
        "fill-color": ["step", ["get", "pct"], "#22c55e", 2, "#facc15", 10, "#ef4444"],
        "fill-opacity": ["case", ["get", "selected"], 0.7, ["step", ["get", "pct"], 0.18, 2, 0.4, 10, 0.5]] } },
      { id: "jam-line", type: "line", source: "jam", filter: [">=", ["get", "pct"], 2],
        paint: { "line-color": ["step", ["get", "pct"], "#22c55e", 2, "#facc15", 10, "#ef4444"], "line-width": ["case", ["get", "selected"], 2, 0.5] } },
    ], [
      ["click", "jam", (e: MapLayerMouseEvent) => onSelect(String(e.features?.[0]?.properties.cell))],
      ["mouseenter", "jam", pointer], ["mouseleave", "jam", plain],
    ]);
    return unmount;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map]);

  // in replay: that one hour ("2026-10-20T14"), asked again only when the replay reaches the next hour
  const replayHour = replayAt == null ? null : hourOf(replayAt);
  useEffect(() => {
    let live = true;
    const load = () => fetch(replayHour ? `/api/jamming?at=${replayHour}` : `/api/jamming?hours=${hours}`).then((r) => r.json()).then((d) => {
      if (live && Array.isArray(d.features)) setCells(d.features.map((f: { properties: Cell }) => f.properties));
    }).catch(() => {});
    load();
    const id = replayHour ? undefined : setInterval(load, REFRESH_MS);
    return () => { live = false; clearInterval(id); };
  }, [hours, replayHour]);

  useEffect(() => {
    setSourceData(map, "jam", { type: "FeatureCollection", features: (cells ?? []).filter((c) => !onlyBad || c.pct >= 2 || c.cell === selected).map((c) => {
      const [s, w] = c.cell.split(",").map(Number);
      return { type: "Feature", geometry: { type: "Polygon", coordinates: [[[w, s], [w + 0.5, s], [w + 0.5, s + 0.5], [w, s + 0.5], [w, s]]] },
        properties: { ...c, selected: c.cell === selected } };
    }) });
  }, [map, cells, onlyBad, selected]);

  const sel = cells?.find((c) => c.cell === selected);
  const heavy = (cells ?? []).filter((c) => c.pct >= 10).length, some = (cells ?? []).filter((c) => c.pct >= 2 && c.pct < 10).length;

  return (
    <>
      {createPortal(
        <span className="inline-flex items-center gap-1 text-xs text-muted">
          {cells ? <><span className="text-bad">{num(heavy, locale)}</span> · <span className="text-warn">{num(some, locale)}</span></> : <Loader2 size={11} className="animate-spin" />}
        </span>, slots.status)}
      {createPortal(
        <div className="flex flex-col gap-2 text-sm">
          {replayHour && <p className="rounded-md bg-surface-2 px-2 py-1 text-xs">{fmt(t.replay.jamHour, { hour: replayHour.slice(11) })}</p>}
          <div role="radiogroup" aria-label={jt.window} className={`flex rounded-lg border border-border bg-surface p-0.5 ${replayHour ? "pointer-events-none opacity-50" : ""}`}>
            {WINDOWS.map((h) => (
              <button key={h} role="radio" aria-checked={hours === h} onClick={() => setHours(h)}
                className={`flex-1 rounded-md px-2 py-1 text-xs ${hours === h ? "bg-surface-2 font-medium" : "text-muted"}`}>{fmt(jt.hours, { n: num(h, locale) })}</button>
            ))}
          </div>
          <label className="flex cursor-pointer items-center gap-2"><input type="checkbox" checked={onlyBad} onChange={(e) => setOnlyBad(e.target.checked)} className="accent-[var(--accent)]" /> {jt.onlyBad}</label>
          <div className="flex flex-wrap gap-2 text-xs">
            {([[1, jt.low], [5, jt.some], [20, jt.heavy]] as const).map(([p, label]) => (
              <span key={label} className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: color(p) }} /> {label}</span>
            ))}
          </div>
          <p className="text-xs text-muted">{jt.note}</p>
        </div>, slots.controls)}
      {createPortal(sel && (
        <section className="card anim-slide flex flex-col gap-2 p-4">
          <div className="flex items-center gap-2">
            <RadioTower size={20} style={{ color: color(sel.pct) }} />
            <h2 className="flex-1 font-semibold">{sel.pct >= 10 ? jt.heavy : sel.pct >= 2 ? jt.some : jt.low}</h2>
            <button onClick={() => onSelect(null)} className="rounded-md p-1 text-muted" aria-label="Close"><X size={15} /></button>
          </div>
          <p className="text-3xl font-bold tabular-nums" style={{ color: color(sel.pct) }}>{num(sel.pct, locale)}%</p>
          <p className="text-sm">{replayHour
            ? fmt(t.replay.jamDetail, { bad: num(sel.bad, locale), total: num(sel.total, locale), hour: replayHour.slice(11) })
            : fmt(jt.detail, { bad: num(sel.bad, locale), total: num(sel.total, locale), h: num(hours, locale) })}</p>
          <p className="ltr text-xs text-muted">{sel.cell.split(",").map((v) => `${v}°`).join(" , ")} · 0.5° × 0.5°</p>
        </section>
      ), slots.detail)}
    </>
  );
}
