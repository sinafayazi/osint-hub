"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { MapLayerMouseEvent } from "maplibre-gl";
import { Search, Star, LocateFixed, ExternalLink, AlertTriangle, Loader2, X, ArrowUp, ArrowDown, Minus } from "lucide-react";
import type { Aircraft, AircraftCompact } from "@/lib/flights";
import { AIRCRAFT_CLASSES, altitudeColor, squawkMeaning, projectAhead, type AircraftClass } from "@osint/schema/aircraft";
import { DEFAULT_FILTERS, filtersToQuery, parseFilters, type FlightFilters } from "@/lib/flightFilters";
import { livePosition } from "@/lib/livePosition";
import { ago, fmt, num } from "@/lib/format";
import { setSourceData, mountLayers } from "../useMap";
import { AIRCRAFT_SVG, iconSvg, loadVehicleIcons } from "../vehicleIcons";
import { FlightFilterPanel } from "../FlightFilterPanel";
import type * as Flight3D from "../flight3d";
import { Flag } from "../Flag";
import { readQueryPart, writeQueryPart } from "@/lib/query";
import type { LayerProps } from "./types";

// like Flightradar24: fetch often, and move every aircraft along its heading every second in between
const POLL_FAST_MS = 10_000, POLL_SLOW_MS = 30_000, BIG_VIEW = 2500;
const TICK_MS = 1000, TICK_SLOW_MS = 3000;
const WATCH_KEY = "osint.flights.watch";
const MILITARY = "#f59e0b", EMERGENCY = "#ef4444", SELECTED = "#facc15";
const SIZE: Record<string, number> = { H: 0.62, J: 0.7, M: 0.5, L: 0.42 };
type Track = { ts: string; lat: number; lon: number; alt: number | null }[];
// the 2D layers hidden while the 3D models are shown
const FLAT_LAYERS = ["planes", "emergency-ring", "trail", "trail-start", "projection-line", "projection-ticks", "projection-labels"];

function loadWatch(): string[] {
  try { return JSON.parse(localStorage.getItem(WATCH_KEY) ?? "[]"); } catch { return []; }
}
const colorOf = (p: AircraftCompact, selected: boolean) =>
  selected ? SELECTED : p.emergency ? EMERGENCY : p.military ? MILITARY : altitudeColor(p.alt);

/** Every aircraft our sources see, with filters, paths, projection, follow mode and the 3D models */
export function AircraftLayer({ map, t, locale, selected, onSelect, slots, view3d, replayAt }: LayerProps & { view3d: boolean }) {
  const f = t.flights, x = t.fx, ff = t.ff;
  const [layersReady, setLayersReady] = useState(false);
  const [filters, setFilters] = useState<FlightFilters>(DEFAULT_FILTERS);
  const [planes, setPlanes] = useState<AircraftCompact[]>([]);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState<{ cls: Record<string, number>; country: Record<string, number> }>({ cls: {}, country: {} });
  const [found, setFound] = useState<Aircraft[] | null>(null);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [updated, setUpdated] = useState<string | null>(null);
  const [militaryOnly, setMilitaryOnly] = useState(false);
  const [follow, setFollow] = useState(true); // keep the selected aircraft centred until the user drags the map
  const [detail, setDetail] = useState<{ aircraft: Aircraft; track: Track } | null>(null);
  const [watch, setWatch] = useState<string[]>([]);
  const [bounds, setBounds] = useState<[number, number, number, number] | null>(null);
  const receivedAt = useRef(Date.now());       // when the aircraft list arrived (in replay: the moment it shows)
  const replayRef = useRef(replayAt);
  replayRef.current = replayAt;
  const replaying = replayAt != null;
  // one request at a time; a newer replay moment asked for meanwhile is fetched right after
  const inFlight = useRef(false), pending = useRef(false), seq = useRef(0);
  const detailReceivedAt = useRef(Date.now()); // when the selected aircraft's detail arrived
  const three = useRef<{ mod: typeof Flight3D; overlay: InstanceType<typeof Flight3D.MapboxOverlay> } | null>(null);
  const last3d = useRef<Omit<Parameters<typeof Flight3D.layers3d>[0], "zoom" | "lat"> | null>(null);

  // filters come from (and go back to) the URL so a view can be shared
  useEffect(() => {
    setWatch(loadWatch()); setFilters(parseFilters(readQueryPart("a.")));
  }, []);
  const changeFilters = (next: FlightFilters) => {
    setFilters(next);
    writeQueryPart("a.", filtersToQuery(next));
  };
  const toggleWatch = (hex: string) => {
    const next = watch.includes(hex) ? watch.filter((h) => h !== hex) : [...watch, hex];
    setWatch(next);
    try { localStorage.setItem(WATCH_KEY, JSON.stringify(next)); } catch { /* storage blocked */ }
  };

  const load = useCallback(async (): Promise<void> => {
    if (!map) return;
    if (inFlight.current) { pending.current = true; return; }
    inFlight.current = true;
    const b = map.getBounds();
    const qs = filtersToQuery(filters);
    const at = replayRef.current, mine = ++seq.current;
    const box = `w=${b.getWest()}&s=${b.getSouth()}&e=${b.getEast()}&n=${b.getNorth()}${qs ? `&${qs}` : ""}`;
    setLoading(true);
    const r = await fetch(at == null ? `/api/flights?${box}` : `/api/replay?kind=aircraft&t=${Math.round(at)}&${box}`).catch(() => null);
    const body = r ? await r.json().catch(() => ({ error: f.busy })) : null;
    inFlight.current = false;
    setLoading(false);
    if (pending.current) { pending.current = false; load(); }
    // an answer for the other mode (live vs replay) arrived late: drop it
    if (mine !== seq.current || (at == null) !== (replayRef.current == null)) return;
    if (!r) return setError(f.busy);
    if (!r.ok) return setError(body.error);
    setError(null);
    receivedAt.current = at ?? Date.now();
    setPlanes(body.aircraft);
    setTotal(body.total);
    setMilitaryOnly(!!body.militaryOnly);
    setCounts(body.counts);
    setUpdated(new Date().toISOString());
  }, [map, filters, f.busy]);

  const loadDetail = useCallback(async (hex: string) => {
    const r = await fetch(`/api/flights?hex=${hex}`).catch(() => null);
    if (r?.ok) { const d = await r.json(); detailReceivedAt.current = Date.now(); setDetail(d); }
  }, []);

  // poll (faster for normal views, slower for huge ones), and reload when the map moves or filters change
  const bigView = planes.length > BIG_VIEW;
  useEffect(() => {
    if (!map || !layersReady) return;
    load();
    // replay asks again whenever its moment moves (below), not on a timer
    const id = replaying ? undefined : setInterval(load, bigView ? POLL_SLOW_MS : POLL_FAST_MS);
    const onMove = (e: object) => { if (!("follow" in e)) load(); };
    map.on("moveend", onMove);
    return () => { clearInterval(id); map.off("moveend", onMove); };
  }, [map, layersReady, load, bigView, replaying]);
  useEffect(() => { if (layersReady && replayAt != null) load(); }, [layersReady, replayAt, load]);

  // selected aircraft: details and path, refreshed with the map
  useEffect(() => {
    if (!selected) { setDetail(null); return; }
    loadDetail(selected);
    const id = setInterval(() => loadDetail(selected), POLL_FAST_MS);
    return () => clearInterval(id);
  }, [selected, loadDetail]);

  // map layers: added once, taken off again when the layer is switched off
  useEffect(() => {
    let live = true, unmount = () => {};
    loadVehicleIcons(map, ["aircraft"]).then(() => {
      if (!live) return;
      const empty = () => ({ type: "geojson" as const, data: { type: "FeatureCollection" as const, features: [] } });
      const onBounds = () => { const b = map.getBounds(); setBounds([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]); };
      unmount = mountLayers(map, { trail: empty(), "trail-start": empty(), projection: empty(), planes: empty() }, [
        { id: "trail", type: "line", source: "trail", paint: { "line-color": ["get", "color"], "line-width": 3, "line-opacity": 0.9 } },
        { id: "projection-line", type: "line", source: "projection", filter: ["==", ["geometry-type"], "LineString"],
          paint: { "line-color": ["case", ["==", ["get", "kind"], "gap"], "#94a3b8", SELECTED], "line-width": 2, "line-dasharray": [2, 2], "line-opacity": 0.9 } },
        { id: "projection-ticks", type: "circle", source: "projection", filter: ["==", ["geometry-type"], "Point"],
          paint: { "circle-radius": 3.5, "circle-color": SELECTED, "circle-stroke-color": "#000", "circle-stroke-width": 1 } },
        { id: "projection-labels", type: "symbol", source: "projection", filter: ["==", ["geometry-type"], "Point"],
          layout: { "text-field": ["get", "label"], "text-font": ["Noto Sans Regular"], "text-size": 10, "text-offset": [0.9, 0], "text-anchor": "left" },
          paint: { "text-color": SELECTED, "text-halo-color": "#000", "text-halo-width": 1 } },
        { id: "trail-start", type: "circle", source: "trail-start", paint: { "circle-radius": 5, "circle-color": "#fff", "circle-stroke-color": "#000", "circle-stroke-width": 2 } },
        { id: "emergency-ring", type: "circle", source: "planes", filter: ["get", "emergency"],
          paint: { "circle-radius": 18, "circle-color": "transparent", "circle-stroke-color": EMERGENCY, "circle-stroke-width": 2.5 } },
        { id: "planes", type: "symbol", source: "planes", layout: {
          // every aircraft is drawn; icons shrink as you zoom out instead of being hidden (zoom must be the outer expression)
          "icon-image": ["concat", "ac-", ["get", "cls"]],
          "icon-size": ["interpolate", ["linear"], ["zoom"],
            2, ["*", ["get", "size"], 0.35, ["case", ["get", "selected"], 1.8, 1]],
            6, ["*", ["get", "size"], 0.85, ["case", ["get", "selected"], 1.4, 1]],
            9, ["*", ["get", "size"], 1.15, ["case", ["get", "selected"], 1.3, 1]]],
          "icon-rotate": ["get", "heading"], "icon-rotation-alignment": "map",
          "icon-allow-overlap": true, "symbol-sort-key": ["case", ["get", "selected"], 2, ["get", "military"], 1, 0],
          "text-field": ["step", ["zoom"], "", 7, ["get", "label"]], "text-font": ["Noto Sans Regular"], "text-size": 10, "text-offset": [0, 1.6], "text-optional": true },
          paint: { "icon-color": ["get", "color"], "icon-halo-color": "#000000", "icon-halo-width": 1,
            "icon-opacity": ["case", ["get", "stale"], 0.45, ["get", "approx"], 0.7, 1],
            "text-color": ["get", "color"], "text-halo-color": "#000", "text-halo-width": 1 } },
      ], [
        ["click", "planes", (e: MapLayerMouseEvent) => { onSelect(String(e.features?.[0]?.properties.hex)); setFollow(true); }],
        ["dragstart", null, () => setFollow(false)],
        ["mouseenter", "planes", () => { map.getCanvas().style.cursor = "pointer"; }],
        ["mouseleave", "planes", () => { map.getCanvas().style.cursor = ""; }],
        ["moveend", null, onBounds],
      ]);
      onBounds();
      setLayersReady(true);
    });
    return () => {
      live = false; unmount();
      if (three.current) { map.removeControl(three.current.overlay); three.current = null; }
    };
    // onSelect is stable (a state setter wrapper from the page)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map]);

  // emergency aircraft: blink the ring so it catches the eye
  useEffect(() => {
    if (!map || !layersReady) return;
    let on = true;
    const id = setInterval(() => { on = !on; if (map.getLayer("emergency-ring")) map.setPaintProperty("emergency-ring", "circle-stroke-opacity", on ? 1 : 0.15); }, 600);
    return () => clearInterval(id);
  }, [map, layersReady]);

  // search results (live from adsb.lol) are drawn together with the map list
  const shown = useMemo(() => {
    const byHex = new Map<string, AircraftCompact>(planes.map((p) => [p.hex, p]));
    // search results and the selected aircraft's detail are live, so a replay leaves them out
    if (replaying) return [...byHex.values()];
    for (const p of found ?? []) byHex.set(p.hex, p);
    // the selected aircraft stays drawn even if it left the latest list
    if (detail && detail.aircraft.hex === selected && !byHex.has(selected)) byHex.set(selected, detail.aircraft);
    return [...byHex.values()];
  }, [planes, found, detail, selected, replaying]);

  /** Draw every aircraft, and the selected one's path and projection, at the moment `now` */
  const draw = useCallback((wall: number) => {
    // in replay the clock is the replay moment, and positions move on from the moment the list was fetched for
    const at = replayRef.current, now = at ?? wall;
    // the selected aircraft's icon, path end, projection and follow all use its detail, so they can't drift apart
    const a: AircraftCompact | null = at != null ? shown.find((p) => p.hex === selected) ?? null
      : detail && detail.aircraft.hex === selected ? detail.aircraft : null;
    const live = a ? (at != null ? livePosition(a, receivedAt.current, now) : livePosition(a, detailReceivedAt.current, now)) : null;
    const planes3d: Flight3D.Plane3D[] = [];
    setSourceData(map, "planes", { type: "FeatureCollection", features: shown.map((p) => {
      const isSel = a !== null && p.hex === a.hex;
      const pos = isSel ? live! : livePosition(p, receivedAt.current, now);
      if (view3d) planes3d.push({ hex: p.hex, cls: p.cls, lon: pos.lon, lat: pos.lat, alt: p.alt, heading: isSel ? a.heading : p.heading,
        color: colorOf(p, p.hex === selected), scale: (SIZE[p.wtc] ?? 0.5) * (p.hex === selected ? 1.6 : 1) * 2, faded: p.estimated || p.ageSec > 300 });
      return {
        type: "Feature", geometry: { type: "Point", coordinates: [pos.lon, pos.lat] },
        properties: { hex: p.hex, cls: p.cls, heading: isSel ? a.heading : p.heading, approx: p.approx, emergency: p.emergency, military: p.military, selected: p.hex === selected,
          stale: p.estimated || p.ageSec > 300, color: colorOf(p, p.hex === selected), size: SIZE[p.wtc] ?? 0.5, label: p.callsign || p.reg },
      };
    }) });

    // skipped while the map is already moving, so a zoom (button or wheel) isn't cut short; the next tick recentres
    if (follow && live && map && !map.isMoving())
      map.easeTo({ center: [live.lon, live.lat], duration: (shown.length > BIG_VIEW ? TICK_SLOW_MS : TICK_MS) - 150, easing: (k) => k }, { follow: true });
    const fullTrack = a && detail?.aircraft.hex === a.hex ? detail.track : [];
    // in replay, only the path flown up to the replay moment
    const tr = at != null ? fullTrack.filter((pt) => Date.parse(pt.ts) <= at) : fullTrack;
    const last = tr[tr.length - 1];
    // recorded path, plus a live segment that keeps growing up to the moving aircraft (unless it's only estimated)
    const segments = tr.slice(1).map((pt, i) => ({ from: tr[i], to: pt, alt: pt.alt }));
    if (a && live && last && !a.estimated) segments.push({ from: last, to: { ...last, lat: live.lat, lon: live.lon }, alt: typeof a.alt === "number" ? a.alt : null });
    setSourceData(map, "trail", { type: "FeatureCollection", features: segments.map((g) => ({
      type: "Feature", geometry: { type: "LineString", coordinates: [[g.from.lon, g.from.lat], [g.to.lon, g.to.lat]] },
      properties: { color: altitudeColor(g.alt) },
    })) });
    setSourceData(map, "trail-start", { type: "FeatureCollection", features: tr.length > 1
      ? [{ type: "Feature", geometry: { type: "Point", coordinates: [tr[0].lon, tr[0].lat] }, properties: {} }] : [] });

    // estimates: dashed link to an estimated position, and the next 30 min along the current heading from where it is now
    const features: Extract<Parameters<typeof setSourceData>[2], { type: "FeatureCollection" }>["features"] = [];
    if (a && live && at == null) {
      if (a.estimated && last) features.push({ type: "Feature", properties: { kind: "gap" },
        geometry: { type: "LineString", coordinates: [[last.lon, last.lat], [live.lon, live.lat]] } });
      if (a.alt !== "ground" && a.speed != null && a.speed >= 80) {
        const ahead = projectAhead(live.lat, live.lon, a.heading, a.speed, [10, 20, 30]);
        features.push({ type: "Feature", properties: { kind: "ahead" },
          geometry: { type: "LineString", coordinates: [[live.lon, live.lat], ...ahead.map((p) => [p.lon, p.lat])] } });
        for (const p of ahead) features.push({ type: "Feature", properties: { label: `+${p.minutes}m` }, geometry: { type: "Point", coordinates: [p.lon, p.lat] } });
      }
    }
    setSourceData(map, "projection", { type: "FeatureCollection", features });

    if (view3d && three.current && map) {
      const ahead = a && live && at == null && a.alt !== "ground" && a.speed != null && a.speed >= 80
        ? [{ ...live, alt: a.alt }, ...projectAhead(live.lat, live.lon, a.heading, a.speed, [10, 20, 30]).map((p) => ({ ...p, alt: a.alt }))] : [];
      last3d.current = { planes: planes3d, trail: segments.map((g) => ({ from: g.from, to: { ...g.to, alt: g.alt }, color: altitudeColor(g.alt) })), ahead };
      three.current.overlay.setProps({ layers: three.current.mod.layers3d({ ...last3d.current, zoom: map.getZoom(), lat: map.getCenter().lat }) });
    }
  }, [map, shown, selected, detail, follow, view3d]);

  // 3D: tilt the camera, swap the flat icons for models; heights rescale while zooming
  useEffect(() => {
    if (!map || !layersReady) return;
    for (const id of FLAT_LAYERS) if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", view3d ? "none" : "visible");
    if (!view3d) {
      three.current?.overlay.setProps({ layers: [] });
      return;
    }
    let live = true;
    const onZoom = () => {
      if (three.current && last3d.current)
        three.current.overlay.setProps({ layers: three.current.mod.layers3d({ ...last3d.current, zoom: map.getZoom(), lat: map.getCenter().lat }) });
    };
    (async () => {
      if (!three.current) {
        const mod = await import("../flight3d");
        if (!live) return;
        const overlay = new mod.MapboxOverlay({ layers: [], onClick: (info) => {
          const hex = (info.object as Flight3D.Plane3D | undefined)?.hex;
          if (hex) { onSelect(hex); setFollow(true); }
        }, getCursor: ({ isHovering }) => (isHovering ? "pointer" : "grab") });
        map.addControl(overlay);
        three.current = { mod, overlay };
      }
      draw(Date.now());
      map.on("zoom", onZoom);
    })();
    return () => { live = false; map.off("zoom", onZoom); };
    // draw is left out on purpose: the tick effect redraws; this only runs when the view mode changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, layersReady, view3d]);

  // redraw at once when data (or the replay moment) changes, then every second so aircraft glide between updates
  useEffect(() => {
    if (!layersReady) return;
    draw(Date.now());
    const id = setInterval(() => draw(Date.now()), shown.length > BIG_VIEW ? TICK_SLOW_MS : TICK_MS);
    return () => clearInterval(id);
  }, [layersReady, draw, shown.length, replayAt]);

  const inView = useMemo(() => {
    if (!bounds) return [];
    const [w, s, e, n] = bounds;
    return shown.filter((p) => p.lon >= w && p.lon <= e && p.lat >= s && p.lat <= n)
      .sort((a, b) => Number(b.emergency) - Number(a.emergency) || Number(b.military) - Number(a.military) || (a.callsign || a.reg).localeCompare(b.callsign || b.reg));
  }, [shown, bounds]);

  const sel: Aircraft | null = detail?.aircraft.hex === selected ? detail.aircraft : found?.find((p) => p.hex === selected) ?? null;
  const selCompact = shown.find((p) => p.hex === selected) ?? null;
  const focus = (p: AircraftCompact) => { onSelect(p.hex); setFollow(true); map?.easeTo({ center: [p.lon, p.lat], zoom: Math.max(map.getZoom(), 6) }); };

  async function runSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!q.trim()) return setFound(null);
    setLoading(true);
    const r = await fetch(`/api/flights?q=${encodeURIComponent(q)}`);
    setLoading(false);
    const body = await r.json();
    if (!r.ok) { setError(body.error === "busy" ? f.busy : body.error); return; }
    setFound(body);
    if (body[0]) focus(body[0]);
  }

  const ft = (v: number) => `${num(Math.round(v), locale)} ${f.feet} · ${num(Math.round(v * 0.3048), locale)} m`;
  const altText = (a: AircraftCompact) => a.alt === "ground" ? f.ground : a.alt == null ? "—" : `${num(a.alt, locale)} ${f.feet}`;
  const icon = (cls: AircraftClass, color: string, size = 18) => <span className="inline-flex shrink-0" aria-hidden dangerouslySetInnerHTML={{ __html: iconSvg(AIRCRAFT_SVG[cls], color, size) }} />;
  const vrate = (v: number | null) => v == null ? "—" : <span className="inline-flex items-center gap-1">
    {v > 200 ? <ArrowUp size={12} className="text-ok" /> : v < -200 ? <ArrowDown size={12} className="text-warn" /> : <Minus size={12} />}
    {num(Math.abs(Math.round(v)), locale)} ft/min · {v > 200 ? x.climbing : v < -200 ? x.descending : x.level}
  </span>;
  const toggleClass = (c: AircraftClass) => changeFilters({ ...filters, hide: filters.hide.includes(c) ? filters.hide.filter((h) => h !== c) : [...filters.hide, c] });

  return (
    <>
      {createPortal(
        <span className="inline-flex items-center gap-1.5 text-xs text-muted">
          {loading && <Loader2 size={11} className="animate-spin" />}
          {num(planes.length, locale)}{updated && <> · {fmt(f.updated, { ago: ago(updated, t.common.ago, locale) })}</>}
          {militaryOnly && !error && <span className="text-warn">· {f.militaryOnly}</span>}
          {error && <span className="inline-flex items-center gap-1 text-warn"><AlertTriangle size={11} /> {error}</span>}
        </span>, slots.status)}
      {createPortal(
        <div className="flex flex-col gap-3">
        <form onSubmit={runSearch} className="relative">
          <Search size={16} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted" />
          <input value={q} onChange={(e) => { setQ(e.target.value); if (!e.target.value) setFound(null); }} placeholder={f.search}
            aria-label={f.search} className="input ltr !ps-9 !text-start" />
        </form>
        {found && found.length === 0 && <p className="text-sm text-muted">{f.noResults}</p>}

        {watch.length > 0 && (
          <section className="card p-3">
            <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted"><Star size={12} /> {f.watchlist}</h3>
            <ul className="flex flex-col gap-1 text-sm">
              {watch.map((hex) => {
                const p = shown.find((y) => y.hex === hex);
                return (
                  <li key={hex} className="flex items-center gap-2">
                    {p ? <button onClick={() => focus(p)} className="ltr font-medium text-accent hover:underline">{p.callsign || p.reg || hex}</button>
                      : <span className="ltr font-mono text-muted">{hex.toUpperCase()}</span>}
                    <span className="text-xs text-muted">{p ? altText(p) : f.notAirborne}</span>
                    <button onClick={() => toggleWatch(hex)} className="ms-auto text-muted hover:text-bad" aria-label={f.unwatch}><X size={13} /></button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        <FlightFilterPanel f={filters} onChange={changeFilters} counts={counts.country} shown={planes.length} total={total} t={t} locale={locale} />
        <section className="card p-3">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">{x.legend}</h3>
          <div className="flex flex-wrap gap-1.5">
            {AIRCRAFT_CLASSES.map((c) => (
              <button key={c} aria-pressed={!filters.hide.includes(c)} onClick={() => toggleClass(c)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-xs ${filters.hide.includes(c) ? "border-border text-muted opacity-50" : "border-text/30"}`}>
                {icon(c, c === "fighter" || c === "tanker" || c === "transport" || c === "awacs" || c === "drone" ? MILITARY : "#3b82f6")}
                {t.aclass[c]} <span className="text-muted">{num(counts.cls[c] ?? 0, locale)}</span>
              </button>
            ))}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted">
            <span>{x.altColors}:</span>
            {[0, 2000, 10000, 20000, 30000, 40000].map((a) => <span key={a} className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: altitudeColor(a) }} />{num(a / 1000, locale)}k</span>)}
            <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: MILITARY }} />{f.military}</span>
          </div>
        </section>
        </div>, slots.controls)}
      {createPortal(<>
        {selected && (sel || selCompact) && (() => {
          const a = sel ?? selCompact!;
          const full = sel;
          const track = detail?.aircraft.hex === selected ? detail.track : [];
          return (
            <section key={a.hex} className="card anim-slide flex flex-col gap-3 p-4">
              <div className="flex items-start gap-3">
                {icon(a.cls, colorOf(a, false), 34)}
                <div className="min-w-0 flex-1">
                  <h2 className="ltr text-lg font-semibold">{a.callsign || a.reg || a.hex}</h2>
                  <p className="text-sm">{a.desc || a.type || "—"}</p>
                  <p className="flex flex-wrap items-center gap-1 pt-1 text-xs">
                    <span className="chip">{t.aclass[a.cls]}</span>
                    {a.military && <span className="chip !text-[#f59e0b]">{f.military}</span>}
                    {a.country && <span className="chip"><Flag iso={a.country.iso} /> {a.country.name}</span>}
                  </p>
                </div>
                <button onClick={() => setFollow(!follow)} aria-pressed={follow} title={f.follow} aria-label={f.follow}
                  className={`rounded-md border border-border p-1.5 ${follow ? "text-accent" : "text-muted"}`}>
                  <LocateFixed size={16} />
                </button>
                <button onClick={() => toggleWatch(a.hex)} aria-pressed={watch.includes(a.hex)} title={watch.includes(a.hex) ? f.unwatch : f.watch}
                  className={`rounded-md border border-border p-1.5 ${watch.includes(a.hex) ? "text-warn" : "text-muted"}`}>
                  <Star size={16} fill={watch.includes(a.hex) ? "currentColor" : "none"} />
                </button>
                <button onClick={() => onSelect(null)} className="rounded-md p-1.5 text-muted" aria-label="Close"><X size={16} /></button>
              </div>
              {full && (full.emergency || squawkMeaning(full.squawk)?.emergency) && (
                <p className="rounded-md bg-bad/15 px-2 py-1 text-sm font-medium text-bad">{f.emergency}: {full.squawk} — {squawkMeaning(full.squawk)?.[locale] ?? ""}</p>
              )}
              {a.estimated && <p className="rounded-md bg-surface-2 px-2 py-1 text-xs text-muted">{fmt(ff.estimated, { min: num(Math.round(a.ageSec / 60), locale) })}</p>}
              {full ? (
                <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
                  {([
                    [f.reg, full.reg || "—"], [f.hex, full.hex.toUpperCase()],
                    [f.type, full.type || "—"], [x.weight, x.wtc[full.wtc as keyof typeof x.wtc] ?? "—"],
                    [f.alt, full.alt === "ground" ? f.ground : full.alt == null ? "—" : ft(full.alt)], [x.altGeom, full.altGeom == null ? "—" : ft(full.altGeom)],
                    [x.vrate, vrate(full.vrate)], [x.navAlt, full.navAlt == null ? "—" : ft(full.navAlt)],
                    [f.speed, full.speed != null ? `${num(full.speed, locale)} ${f.knots} · ${num(Math.round(full.speed * 1.852), locale)} km/h` : "—"],
                    [f.heading, `${num(Math.round(full.heading), locale)}°`],
                    [x.ias, full.ias != null ? `${num(full.ias, locale)} ${f.knots}` : "—"], [x.tas, full.tas != null ? `${num(full.tas, locale)} ${f.knots}` : "—"],
                    [x.mach, full.mach != null ? full.mach.toFixed(2) : "—"],
                    [f.squawk, full.squawk ? `${full.squawk}${squawkMeaning(full.squawk) ? ` · ${squawkMeaning(full.squawk)![locale]}` : ""}` : "—"],
                    [x.wind, full.wind ? `${num(Math.round(full.wind.dir), locale)}° · ${num(Math.round(full.wind.speed), locale)} ${f.knots}` : "—"],
                    [x.oat, full.oat != null ? `${num(full.oat, locale)}°C` : "—"],
                    [ff.dataSource, x.src[full.source as keyof typeof x.src] ?? full.source ?? "—"], [ff.age, `${num(full.ageSec, locale)} s`],
                    [ff.firstSeen, full.firstSeen ? ago(full.firstSeen, t.common.ago, locale) : "—"],
                  ] as [string, React.ReactNode][]).map(([k, v]) => (
                    <div key={k}><dt className="text-xs text-muted">{k}</dt><dd className="ltr text-[13px] font-medium tabular-nums">{v}</dd></div>
                  ))}
                </dl>
              ) : <Loader2 size={16} className="animate-spin text-muted" />}
              <p className="flex items-center gap-1.5 text-xs text-muted">
                <span className="inline-block h-0.5 w-5" style={{ background: `linear-gradient(90deg, ${altitudeColor(2000)}, ${altitudeColor(30000)})` }} />
                {ff.path}: {track.length > 1 ? `${num(track.length, locale)} · ${fmt(ff.pathNote, { since: ago(track[0].ts, t.common.ago, locale) })}` : ff.noPath}
              </p>
              {a.alt !== "ground" && a.speed != null && a.speed >= 80 && (
                <p className="flex items-center gap-1.5 text-xs text-muted">
                  <span className="inline-block w-5 border-t-2 border-dashed border-[#facc15]" /> {ff.ahead}
                </p>
              )}
              <div className="flex flex-wrap gap-1.5 text-xs">
                <span className="text-muted">{f.links}:</span>
                {[["ADS-B Exchange", `https://globe.adsbexchange.com/?icao=${a.hex}`], ["adsb.lol", `https://adsb.lol/?icao=${a.hex}`],
                  ...(a.reg ? [["Planespotters", `https://www.planespotters.net/search?q=${encodeURIComponent(a.reg)}`]] : [])].map(([n, u]) => (
                  <a key={n} href={u} target="_blank" rel="noopener noreferrer" className="chip hover:text-accent">{n} <ExternalLink size={10} /></a>
                ))}
              </div>
            </section>
          );
        })()}

      </>, slots.detail)}
      {createPortal(
        <section className="card flex max-h-[50vh] flex-col overflow-hidden">
          <h3 className="border-b border-border px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted">
            {fmt(f.inView, { count: num(inView.length, locale) })}
          </h3>
          <ul className="divide-y divide-border overflow-y-auto text-sm">
            {inView.slice(0, 200).map((p) => (
              <li key={p.hex}>
                <button onClick={() => focus(p)} className={`flex w-full items-center gap-2 px-3 py-2 text-start hover:bg-surface-2 ${p.hex === selected ? "bg-surface-2" : ""}`}>
                  {icon(p.cls, colorOf(p, false), 20)}
                  <span className="min-w-0 flex-1">
                    <span className="ltr flex items-center gap-1.5 truncate font-medium">{p.callsign || p.reg || p.hex} <Flag iso={p.country?.iso} title={p.country?.name} /></span>
                    <span className="block truncate text-xs text-muted">{p.desc || t.aclass[p.cls]}</span>
                  </span>
                  <span className="ltr w-20 text-end text-xs text-muted">{altText(p)}</span>
                  {p.emergency && <AlertTriangle size={13} className="text-bad" />}
                </button>
              </li>
            ))}
          </ul>
        </section>
      , slots.list)}
    </>
  );
}
