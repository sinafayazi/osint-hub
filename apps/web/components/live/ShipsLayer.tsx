"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { MapLayerMouseEvent } from "maplibre-gl";
import { Search, ExternalLink, X, Loader2, RadioTower, SlidersHorizontal, RotateCcw } from "lucide-react";
import { SHIP_CLASSES, SHIP_COLOR, type ShipClass } from "@osint/schema/ais";
import type { ShipView } from "@/lib/ships";
import { ago, fmt, num } from "@/lib/format";
import { setSourceData, mountLayers } from "../useMap";
import { readQueryPart, writeQueryPart } from "@/lib/query";
import type { LayerProps } from "./types";
import { Flag } from "../Flag";
import { CountryPicker } from "../CountryPicker";
import { DEFAULT_SHIP_FILTERS, matchesShipFilters, parseShipFilters, shipFiltersToQuery, type ShipFilters } from "@/lib/shipFilters";
import { SHIP_SVG, iconSvg, loadVehicleIcons } from "../vehicleIcons";

const REFRESH_MS = 30_000;
type Tab = "view" | "lost";
// icon scale from real length: a 300 m tanker is about three times a 30 m tug
const sizeOf = (len: number | null) => Math.min(1.1, Math.max(0.35, (len ?? 60) / 260));

/** AIS ships: live positions, tracks, destination routes, ships that went dark */
export function ShipsLayer({ map, t, locale, selected, onSelect, slots, replayAt }: LayerProps) {
  const s = t.ships, sx = t.sx;
  const [layersReady, setLayersReady] = useState(false);
  const [ships, setShips] = useState<ShipView[]>([]);
  const [lost, setLost] = useState<ShipView[]>([]);
  const [found, setFound] = useState<ShipView[] | null>(null);
  const [filters, setFilters] = useState<ShipFilters>(DEFAULT_SHIP_FILTERS);
  const [tab, setTab] = useState<Tab>("view");
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(false);
  const [detail, setDetail] = useState<{ ship: ShipView; track: { ts: string; lat: number; lon: number }[] } | null>(null);

  // filters come from (and go back to) the URL so a view can be shared
  useEffect(() => setFilters(parseShipFilters(readQueryPart("s."))), []);
  const changeFilters = (next: ShipFilters) => {
    setFilters(next);
    writeQueryPart("s.", shipFiltersToQuery(next));
  };

  // ships move slowly: a replay asks again once per replayed minute
  const replayMinute = replayAt == null ? null : Math.floor(replayAt / 60_000) * 60_000;
  const seq = useRef(0);
  const load = useCallback(async () => {
    if (!map) return;
    const b = map.getBounds(), mine = ++seq.current;
    const box = `w=${b.getWest()}&s=${b.getSouth()}&e=${b.getEast()}&n=${b.getNorth()}`;
    setLoading(true);
    const [inBox, gone] = await Promise.all([
      fetch(replayMinute == null ? `/api/ships?${box}` : `/api/replay?kind=ships&t=${replayMinute}&${box}`).then((r) => r.json()).catch(() => []),
      fetch("/api/ships?lost=1").then((r) => r.json()).catch(() => []),
    ]);
    // a slower, older answer must not replace a newer one
    if (mine !== seq.current) return;
    setLoading(false);
    if (Array.isArray(inBox)) setShips(inBox);
    if (Array.isArray(gone)) setLost(gone);
  }, [map, replayMinute]);

  useEffect(() => {
    load();
    const id = replayMinute == null ? setInterval(load, REFRESH_MS) : undefined;
    map.on("moveend", load);
    return () => { clearInterval(id); map.off("moveend", load); };
  }, [map, load, replayMinute]);

  // opening a ship goes through the page's selection, so picking an aircraft closes it
  const open = (mmsi: number) => onSelect(String(mmsi));
  useEffect(() => {
    if (!selected) { setDetail(null); return; }
    let live = true;
    fetch(`/api/ships/${selected}`).then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (!live || !d) return;
      setDetail(d);
      map.easeTo({ center: [d.ship.lon, d.ship.lat], zoom: Math.max(map.getZoom(), 8) });
    });
    return () => { live = false; };
  }, [selected, map]);

  // map layers: added once, taken off again when the layer is switched off
  useEffect(() => {
    let live = true, unmount = () => {};
    loadVehicleIcons(map, ["ship"]).then(() => {
      if (!live) return;
      const empty = () => ({ type: "geojson" as const, data: { type: "FeatureCollection" as const, features: [] } });
      unmount = mountLayers(map, { track: empty(), route: empty(), ships: empty() }, [
        { id: "track", type: "line", source: "track", paint: { "line-color": "#facc15", "line-width": 2.5 } },
        { id: "route", type: "line", source: "route", filter: ["==", ["geometry-type"], "LineString"],
          paint: { "line-color": "#e2e8f0", "line-width": 1.5, "line-dasharray": [3, 3], "line-opacity": 0.8 } },
        { id: "route-port", type: "circle", source: "route", filter: ["==", ["geometry-type"], "Point"],
          paint: { "circle-radius": 6, "circle-color": "#0f766e", "circle-stroke-color": "#fff", "circle-stroke-width": 2 } },
        { id: "route-port-label", type: "symbol", source: "route", filter: ["==", ["geometry-type"], "Point"],
          layout: { "text-field": ["get", "name"], "text-font": ["Noto Sans Regular"], "text-size": 11, "text-offset": [0, 1.3] },
          paint: { "text-color": "#e2e8f0", "text-halo-color": "#000", "text-halo-width": 1 } },
        { id: "ships", type: "symbol", source: "ships", layout: {
          "icon-image": ["case", ["get", "moored"], "sh-moored", ["concat", "sh-", ["get", "cls"]]],
          // zoom must be the outermost expression in MapLibre, so the per-ship scale goes inside each stop
          "icon-size": ["interpolate", ["linear"], ["zoom"],
            4, ["*", ["get", "size"], 0.6, ["case", ["get", "selected"], 1.4, 1]],
            10, ["*", ["get", "size"], 1.2, ["case", ["get", "selected"], 1.4, 1]]],
          "icon-rotate": ["get", "heading"], "icon-rotation-alignment": "map", "icon-allow-overlap": true,
          "text-field": ["step", ["zoom"], "", 9, ["get", "name"]], "text-font": ["Noto Sans Regular"], "text-size": 10, "text-offset": [0, 1.4], "text-optional": true },
          paint: { "icon-color": ["case", ["get", "selected"], "#facc15", ["get", "color"]], "icon-halo-color": "#000000", "icon-halo-width": 1,
            "icon-opacity": ["case", ["get", "lost"], 0.45, 1], "text-color": "#e2e8f0", "text-halo-color": "#000", "text-halo-width": 1 } },
      ], [
        ["click", "ships", (e: MapLayerMouseEvent) => onSelect(String(e.features?.[0]?.properties.mmsi))],
        ["mouseenter", "ships", () => { map.getCanvas().style.cursor = "pointer"; }],
        ["mouseleave", "ships", () => { map.getCanvas().style.cursor = ""; }],
      ]);
      setLayersReady(true);
    });
    return () => { live = false; unmount(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map]);

  const visible = useMemo(() => {
    const byId = new Map<number, ShipView & { lost?: boolean }>(ships.map((x) => [x.mmsi, x]));
    if (tab === "lost") for (const x of lost) byId.set(x.mmsi, { ...x, lost: true });
    // search results are live positions: not mixed into a replay
    if (replayMinute == null) for (const x of found ?? []) byId.set(x.mmsi, x);
    return [...byId.values()].filter((x) => matchesShipFilters(x, filters));
  }, [ships, lost, found, filters, tab, replayMinute]);

  useEffect(() => {
    setSourceData(map, "ships", { type: "FeatureCollection", features: visible.map((x) => ({
      type: "Feature", geometry: { type: "Point", coordinates: [x.lon, x.lat] },
      properties: { mmsi: x.mmsi, cls: x.cls, color: SHIP_COLOR[x.cls], heading: x.heading, name: x.name, moored: x.moored,
        size: sizeOf(x.length), lost: !!(x as { lost?: boolean }).lost, selected: detail?.ship.mmsi === x.mmsi },
    })) });
  }, [map, layersReady, visible, detail]);

  // dashed line from the selected ship to its matched destination port
  useEffect(() => {
    const sh = detail?.ship, d = sh?.dest;
    setSourceData(map, "route", { type: "FeatureCollection", features: sh && d ? [
      { type: "Feature", geometry: { type: "LineString", coordinates: [[sh.lon, sh.lat], [d.lon, d.lat]] }, properties: {} },
      { type: "Feature", geometry: { type: "Point", coordinates: [d.lon, d.lat] }, properties: { name: d.name } },
    ] : [] });
  }, [map, layersReady, detail]);

  useEffect(() => {
    // in replay, only the path sailed up to the replay moment
    const track = (detail?.track ?? []).filter((p) => replayMinute == null || Date.parse(p.ts) <= replayMinute);
    setSourceData(map, "track", track.length > 1
      ? { type: "Feature", geometry: { type: "LineString", coordinates: track.map((p) => [p.lon, p.lat]) }, properties: {} }
      : { type: "FeatureCollection", features: [] });
  }, [map, layersReady, detail, replayMinute]);

  async function runSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!q.trim()) return setFound(null);
    const d = await fetch(`/api/ships?q=${encodeURIComponent(q)}`).then((r) => r.json()).catch(() => []);
    setFound(Array.isArray(d) ? d : []);
    if (d[0]) open(d[0].mmsi);
  }

  const counts = useMemo(() => ships.reduce<Record<string, number>>((c, x) => ({ ...c, [x.cls]: (c[x.cls] ?? 0) + 1 }), {}), [ships]);
  const flagCounts = useMemo(() => ships.reduce<Record<string, number>>((c, x) => (x.flag ? { ...c, [x.flag.iso]: (c[x.flag.iso] ?? 0) + 1 } : c), {}), [ships]);
  const list = (tab === "lost" ? lost : found ?? ships).filter((x) => matchesShipFilters(x, filters))
    .sort((a, b) => a.cls.localeCompare(b.cls) || a.name.localeCompare(b.name));
  const sel = detail?.ship;
  const name = (x: ShipView) => x.name || `MMSI ${x.mmsi}`;
  const icon = (cls: ShipClass, size = 18) => <span className="inline-flex shrink-0" aria-hidden dangerouslySetInnerHTML={{ __html: iconSvg(SHIP_SVG[cls], SHIP_COLOR[cls], size) }} />;
  const navText = (x: ShipView) => x.navStatus != null ? sx.nav[String(x.navStatus) as keyof typeof sx.nav] ?? x.status : "—";

  return (
    <>
      {createPortal(
        <span className="inline-flex items-center gap-1.5 text-xs text-muted">
          {loading && <Loader2 size={11} className="animate-spin" />}{num(ships.length, locale)}
        </span>, slots.status)}
      {createPortal(
        <div className="flex flex-col gap-3">
        <form onSubmit={runSearch} className="relative">
          <Search size={16} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted" />
          <input value={q} onChange={(e) => { setQ(e.target.value); if (!e.target.value) setFound(null); }} placeholder={s.search}
            aria-label={s.search} className="input ltr !ps-9 !text-start" />
        </form>

        <section className="card flex flex-col gap-3 p-3">
          <div className="flex items-center gap-2">
            <SlidersHorizontal size={15} className="text-accent" />
            <h3 className="text-sm font-semibold">{t.ff.filters}</h3>
            <span className="text-xs text-muted">{num(visible.length, locale)} / {num(ships.length, locale)}</span>
            <button onClick={() => changeFilters({ ...DEFAULT_SHIP_FILTERS })} className="ms-auto inline-flex items-center gap-1 text-xs text-muted hover:text-text"><RotateCcw size={12} /> {t.ff.reset}</button>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="flex flex-col gap-1 text-xs text-muted">{sx.state}
              <select value={filters.state} onChange={(e) => changeFilters({ ...filters, state: e.target.value as ShipFilters["state"] })} className="input !py-1.5 text-sm">
                <option value="all">{sx.all}</option><option value="moving">{sx.moving}</option><option value="anchored">{sx.anchoredOnly}</option>
              </select>
            </label>
            <div className="flex flex-col gap-1 text-xs text-muted">{sx.length}
              <div className="flex gap-1">
                {(["lenMin", "lenMax"] as const).map((k) => (
                  <input key={`${k}:${filters[k]}`} type="number" defaultValue={filters[k] ?? ""} placeholder={k === "lenMin" ? t.ff.min : t.ff.max} aria-label={k}
                    onBlur={(e) => changeFilters({ ...filters, [k]: e.target.value === "" ? null : Number(e.target.value) })}
                    onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} className="input ltr !py-1.5 text-sm" />
                ))}
              </div>
            </div>
            <label className="flex flex-col gap-1 text-xs text-muted">{s.dest}
              <input key={`dest:${filters.dest}`} defaultValue={filters.dest} placeholder={sx.destSearch}
                onBlur={(e) => changeFilters({ ...filters, dest: e.target.value.trim() })}
                onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} className="input !py-1.5 text-sm" />
            </label>
          </div>
          <CountryPicker value={filters.country} onChange={(country) => changeFilters({ ...filters, country })} counts={flagCounts}
            locale={locale} placeholder={t.ff.countrySearch} label={sx.flag} />
        </section>
        <section className="card p-3">
          <h3 className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted">
            {sx.legend} {loading && <Loader2 size={12} className="animate-spin" />}
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {SHIP_CLASSES.map((c) => (
              <button key={c} aria-pressed={!filters.hide.includes(c)}
                onClick={() => changeFilters({ ...filters, hide: filters.hide.includes(c) ? filters.hide.filter((h) => h !== c) : [...filters.hide, c] })}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-xs ${filters.hide.includes(c) ? "border-border text-muted opacity-50" : "border-text/30"}`}>
                {icon(c)} {t.stype[c]} <span className="text-muted">{num(counts[c] ?? 0, locale)}</span>
              </button>
            ))}
            <span className="inline-flex items-center gap-1.5 px-2 py-1 text-xs text-muted"><span className="h-2.5 w-2.5 rounded-full bg-muted" /> {sx.moored}</span>
          </div>
        </section>
        </div>, slots.controls)}
      {createPortal(<>
        {sel && (
          <section key={sel.mmsi} className="card anim-slide flex flex-col gap-3 p-4">
            <div className="flex items-start gap-3">
              {icon(sel.cls, 34)}
              <div className="min-w-0 flex-1">
                <h2 className="ltr text-lg font-semibold">{name(sel)}</h2>
                <p className="text-sm">{sel.typeText[locale]}</p>
                <p className="flex flex-wrap gap-1 pt-1 text-xs">
                  <span className="chip">{t.stype[sel.cls]}</span>
                  {sel.flag && <span className="chip"><Flag iso={sel.flag.iso} /> {sel.flag.name}</span>}
                  {sel.moored && <span className="chip">{sx.moored}</span>}
                </p>
              </div>
              <button onClick={() => onSelect(null)} className="rounded-md p-1.5 text-muted" aria-label="Close"><X size={16} /></button>
            </div>
            <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
              {([
                [s.mmsi, String(sel.mmsi)], [s.imo, sel.imo ? String(sel.imo) : "—"],
                [s.callsign, sel.callsign || "—"], [sx.aisType, sel.typeCode != null ? String(sel.typeCode) : "—"],
                [sx.dims, sel.length ? `${num(sel.length, locale)} × ${sel.width ? num(sel.width, locale) : "?"} m` : "—"],
                [sx.draught, sel.draught ? `${num(sel.draught, locale)} m` : "—"],
                [s.speed, sel.sog != null ? `${num(sel.sog, locale)} kn · ${num(Math.round(sel.sog * 1.852), locale)} km/h` : "—"],
                [s.course, sel.cog != null ? `${num(Math.round(sel.cog), locale)}°` : "—"],
                [sx.heading, `${num(Math.round(sel.heading), locale)}°`], [s.status, navText(sel)],
                [s.dest, sel.dest ? `${sel.dest.name} · ≈ ${num(sel.dest.km, locale)} km` : sel.destination ? `${sel.destination} (${sx.notMatched})` : "—"],
                [sx.eta, sel.eta ?? "—"],
                [s.lastSeen, sel.lastSeen ? ago(sel.lastSeen, t.common.ago, locale) : "—"],
              ] as [string, string][]).map(([k, v]) => (
                <div key={k}><dt className="text-xs text-muted">{k}</dt><dd className="ltr break-words text-[13px] font-medium tabular-nums">{v}</dd></div>
              ))}
            </dl>
            <p className="flex flex-wrap items-center gap-3 text-xs text-muted">
              {detail!.track.length > 1 && <span className="inline-flex items-center gap-1.5"><span className="inline-block h-0.5 w-5 bg-[#facc15]" /> {s.track}</span>}
              {sel.dest && <span className="inline-flex items-center gap-1.5"><span className="inline-block w-5 border-t border-dashed border-text/70" /> {sx.route}: <Flag iso={sel.dest.country} /> {sel.dest.name}</span>}
            </p>
            <div className="flex flex-wrap gap-1.5 text-xs">
              <span className="text-muted">{s.links}:</span>
              {[["MarineTraffic", `https://www.marinetraffic.com/en/ais/details/ships/mmsi:${sel.mmsi}`],
                ["VesselFinder", `https://www.vesselfinder.com/vessels/details/${sel.imo ?? sel.mmsi}`],
                [s.sanctions, `https://www.opensanctions.org/search/?q=${encodeURIComponent(sel.imo ? String(sel.imo) : sel.name || String(sel.mmsi))}`]].map(([n, u]) => (
                <a key={n} href={u} target="_blank" rel="noopener noreferrer" className="chip hover:text-accent">{n} <ExternalLink size={10} /></a>
              ))}
            </div>
          </section>
        )}

      </>, slots.detail)}
      {createPortal(
        <section className="card flex max-h-[55vh] flex-col overflow-hidden">
          <div role="tablist" className="flex border-b border-border text-xs font-semibold uppercase tracking-wide">
            <button role="tab" aria-selected={tab === "view"} onClick={() => setTab("view")}
              className={`flex-1 px-3 py-2 ${tab === "view" ? "text-text" : "text-muted"}`}>{fmt(s.inView, { count: num(ships.length, locale) })}</button>
            <button role="tab" aria-selected={tab === "lost"} onClick={() => setTab("lost")} title={s.darkHint}
              className={`flex flex-1 items-center justify-center gap-1 px-3 py-2 ${tab === "lost" ? "text-text" : "text-muted"}`}>
              <RadioTower size={12} /> {s.dark} ({num(lost.length, locale)})
            </button>
          </div>
          {tab === "lost" && <p className="border-b border-border px-3 py-2 text-xs text-muted">{s.darkHint}</p>}
          {list.length === 0 && <p className="p-4 text-sm text-muted">{s.empty}</p>}
          <ul className="divide-y divide-border overflow-y-auto text-sm">
            {list.slice(0, 300).map((x) => (
              <li key={x.mmsi}>
                <button onClick={() => open(x.mmsi)} className={`flex w-full items-center gap-2 px-3 py-2 text-start hover:bg-surface-2 ${sel?.mmsi === x.mmsi ? "bg-surface-2" : ""}`}>
                  {icon(x.cls, 20)}
                  <span className="min-w-0 flex-1">
                    <span className="ltr block truncate font-medium">{name(x)}</span>
                    <span className="block truncate text-xs text-muted">{x.typeText[locale]}{x.length ? ` · ${x.length} m` : ""}</span>
                  </span>
                  <Flag iso={x.flag?.iso} title={x.flag?.name} />
                  <span className="ltr w-16 text-end text-xs text-muted">
                    {tab === "lost" && x.lastSeen ? ago(x.lastSeen, t.common.ago, locale) : x.sog != null ? `${num(x.sog, locale)} kn` : ""}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      , slots.list)}
    </>
  );
}
