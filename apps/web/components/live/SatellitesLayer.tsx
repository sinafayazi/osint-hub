"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { MapLayerMouseEvent } from "maplibre-gl";
import { Search, X, Satellite, Loader2, ExternalLink } from "lucide-react";
import { SAT_CATEGORIES, SAT_COLOR, type SatCategory } from "@osint/schema/satellites";
import { fmt, num } from "@/lib/format";
import { readQueryPart, writeQueryPart } from "@/lib/query";
import { satrecOf, subpoint, periodMin, inclinationDeg, footprintKm, groundTrack, circle, nextPasses, type SatRec, type Pass } from "@/lib/orbit";
import { setSourceData, mountLayers } from "../useMap";
import { Flag } from "../Flag";
import { countryName } from "@/lib/countries";
import type { LayerProps } from "./types";

type Sat = { norad: number; name: string; cat: SatCategory; iso: string | null; rec: SatRec };
const TICK_MS = 2000;
// mega-constellations are thousands of near-identical dots; off until asked for
const DEFAULT_HIDDEN: SatCategory[] = ["starlink", "oneweb"];

/** Satellites from their published orbits: live position, ground track, what they can see, and passes over a place */
export function SatellitesLayer({ map, t, locale, selected, onSelect, slots }: LayerProps) {
  const st = t.sat;
  const [sats, setSats] = useState<Sat[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hidden, setHidden] = useState<SatCategory[]>(DEFAULT_HIDDEN);
  // owner country (ISO) or "" for all; the old "Iranian only" link (o.iran=1) still opens Iran
  const [owner, setOwner] = useState("");
  const [q, setQ] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const [bounds, setBounds] = useState<[number, number, number, number] | null>(null);
  const [passes, setPasses] = useState<{ at: { lat: number; lon: number }; list: Pass[] } | null>(null);
  const ready = useRef(false);

  useEffect(() => {
    const p = readQueryPart("o.");
    if (p.has("hide")) setHidden((p.get("hide") || "").split(",").filter((c): c is SatCategory => (SAT_CATEGORIES as readonly string[]).includes(c)));
    if (p.get("owner")) setOwner(p.get("owner")!); else if (p.get("iran") === "1") setOwner("IR");
  }, []);
  useEffect(() => {
    const p = new URLSearchParams();
    if (hidden.join() !== DEFAULT_HIDDEN.join()) p.set("hide", hidden.join(","));
    if (owner) p.set("owner", owner);
    writeQueryPart("o.", p.toString());
  }, [hidden, owner]);

  useEffect(() => {
    let live = true;
    fetch("/api/satellites").then((r) => r.json()).then((rows) => {
      if (!live) return;
      if (!Array.isArray(rows)) return setError(rows.error ?? "error");
      setSats((rows as [number, string, SatCategory, string | null, string, string][])
        .map(([norad, name, cat, iso, l1, l2]) => ({ norad, name, cat, iso, rec: satrecOf(l1, l2) })));
    }).catch((e) => live && setError(String(e)));
    return () => { live = false; };
  }, []);

  useEffect(() => {
    const empty = () => ({ type: "geojson" as const, data: { type: "FeatureCollection" as const, features: [] } });
    const onBounds = () => { const b = map.getBounds(); setBounds([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]); };
    const pointer = () => { map.getCanvas().style.cursor = "pointer"; }, plain = () => { map.getCanvas().style.cursor = ""; };
    const unmount = mountLayers(map, { "sat-foot": empty(), "sat-track": empty(), sats: empty() }, [
      { id: "sat-foot", type: "fill", source: "sat-foot", paint: { "fill-color": "#facc15", "fill-opacity": 0.08 } },
      { id: "sat-foot-line", type: "line", source: "sat-foot", paint: { "line-color": "#facc15", "line-width": 1, "line-dasharray": [2, 2] } },
      { id: "sat-track", type: "line", source: "sat-track", paint: { "line-color": ["get", "color"], "line-width": 1.5, "line-opacity": ["case", ["get", "past"], 0.4, 0.9] } },
      { id: "sats", type: "circle", source: "sats", paint: {
        "circle-color": ["get", "color"], "circle-radius": ["case", ["get", "selected"], 7, ["get", "iran"], 5, 3],
        "circle-stroke-color": ["case", ["get", "iran"], "#16a34a", "#000"], "circle-stroke-width": ["case", ["any", ["get", "selected"], ["get", "iran"]], 2, 0.5] } },
      { id: "sat-labels", type: "symbol", source: "sats", filter: ["any", ["get", "selected"], ["get", "iran"], [">=", ["zoom"], 6]],
        layout: { "text-field": ["get", "name"], "text-font": ["Noto Sans Regular"], "text-size": 10, "text-offset": [0, 1.2], "text-optional": true },
        paint: { "text-color": ["get", "color"], "text-halo-color": "#000", "text-halo-width": 1 } },
    ], [
      ["click", "sats", (e: MapLayerMouseEvent) => onSelect(String(e.features?.[0]?.properties.norad))],
      ["mouseenter", "sats", pointer], ["mouseleave", "sats", plain], ["moveend", null, onBounds],
    ]);
    onBounds();
    ready.current = true;
    const id = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => { clearInterval(id); unmount(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map]);

  const shown = useMemo(() => {
    const term = q.trim().toUpperCase();
    return (sats ?? []).filter((s) => (owner ? s.iso === owner : !hidden.includes(s.cat))
      && (!term || s.name.toUpperCase().includes(term) || String(s.norad) === term));
  }, [sats, hidden, owner, q]);
  const sel = sats?.find((s) => String(s.norad) === selected) ?? null;

  // positions every tick
  const positions = useMemo(() => {
    const d = new Date(now);
    const list = shown.map((s) => ({ s, p: subpoint(s.rec, d) })).filter((x): x is { s: Sat; p: NonNullable<typeof x.p> } => !!x.p);
    if (sel && !shown.includes(sel)) { const p = subpoint(sel.rec, d); if (p) list.push({ s: sel, p }); }
    return list;
  }, [shown, sel, now]);

  useEffect(() => {
    if (!ready.current) return;
    setSourceData(map, "sats", { type: "FeatureCollection", features: positions.map(({ s, p }) => ({
      type: "Feature", geometry: { type: "Point", coordinates: [p.lon, p.lat] },
      // "iran" is the highlight style: now whichever owner country is picked
      properties: { norad: s.norad, name: s.name, color: SAT_COLOR[s.cat], iran: !!owner && s.iso === owner, selected: s === sel },
    })) });
    const sp = sel && positions.find((x) => x.s === sel)?.p;
    setSourceData(map, "sat-foot", sp
      ? { type: "Feature", geometry: { type: "Polygon", coordinates: [circle(sp.lat, sp.lon, footprintKm(sp.altKm))] }, properties: {} }
      : { type: "FeatureCollection", features: [] });
  }, [map, positions, sel, owner]);

  // the selected satellite's path: one orbit back (faint) and one ahead; recomputed every minute
  const minute = Math.floor(now / 60_000);
  useEffect(() => {
    if (!ready.current) return;
    if (!sel) { setSourceData(map, "sat-track", { type: "FeatureCollection", features: [] }); return; }
    const period = Math.min(periodMin(sel.rec), 24 * 60), d = new Date();
    const lines = (past: boolean) => groundTrack(sel.rec, d, past ? period : 0, past ? 0 : period, Math.max(0.5, period / 180))
      .map((coords) => ({ type: "Feature" as const, geometry: { type: "LineString" as const, coordinates: coords }, properties: { past, color: SAT_COLOR[sel.cat] } }));
    setSourceData(map, "sat-track", { type: "FeatureCollection", features: [...lines(true), ...lines(false)] });
  }, [map, sel, minute]);

  // passes over the map centre, worked out once when a satellite is picked (or on request)
  const findPasses = () => {
    if (!sel) return;
    const c = map.getCenter();
    setPasses({ at: { lat: c.lat, lon: c.lng }, list: nextPasses(sel.rec, { lat: c.lat, lon: c.lng }, new Date(), 24).slice(0, 5) });
  };
  useEffect(() => {
    setPasses(null);
    if (!sel) return;
    findPasses();
    // fly to it; passes stay worked out for the place you were looking at
    const p = subpoint(sel.rec, new Date());
    if (p) map.easeTo({ center: [p.lon, p.lat], duration: 1200 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel]);

  const inView = useMemo(() => {
    if (!bounds) return [];
    const [w, s, e, n] = bounds;
    return positions.filter(({ p }) => p.lat >= s && p.lat <= n && (w <= e ? p.lon >= w && p.lon <= e : p.lon >= w || p.lon <= e))
      .sort((a, b) => Number(!!owner && b.s.iso === owner) - Number(!!owner && a.s.iso === owner) || SAT_CATEGORIES.indexOf(a.s.cat) - SAT_CATEGORIES.indexOf(b.s.cat) || a.s.name.localeCompare(b.s.name));
  }, [positions, bounds, owner]);
  // a search lists every match, wherever it is
  const listed = q.trim() ? positions : inView;

  const time = (d: Date) => new Intl.DateTimeFormat(locale === "fa" ? "fa-IR-u-nu-latn" : "en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit" }).format(d);
  const owners = useMemo(() => Object.entries((sats ?? []).reduce<Record<string, number>>((c, s) => (s.iso ? { ...c, [s.iso]: (c[s.iso] ?? 0) + 1 } : c), {}))
    .sort((a, b) => b[1] - a[1]), [sats]);
  const counts = useMemo(() => (sats ?? []).reduce<Record<string, number>>((c, s) => ({ ...c, [s.cat]: (c[s.cat] ?? 0) + 1 }), {}), [sats]);
  const selP = sel ? positions.find((x) => x.s === sel)?.p : null;
  const dot = (cat: SatCategory) => <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: SAT_COLOR[cat] }} />;

  return (
    <>
      {createPortal(
        <span className="inline-flex items-center gap-1 text-xs text-muted">
          {error ? <span className="text-warn">{error}</span> : sats ? num(shown.length, locale) : <Loader2 size={11} className="animate-spin" />}
        </span>, slots.status)}
      {createPortal(
        <div className="flex flex-col gap-2 text-sm">
          <div className="relative">
            <Search size={14} className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 text-muted" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={st.search} aria-label={st.search} className="input !py-1.5 !ps-8 text-sm" />
          </div>
          <label className="flex flex-col gap-1 text-xs text-muted">{st.owner}
            <select value={owner} onChange={(e) => setOwner(e.target.value)} className="input !py-1.5 text-sm">
              <option value="">{st.anyOwner}</option>
              {owners.map(([iso, n]) => <option key={iso} value={iso}>{countryName(iso, locale)} · {num(n, locale)}</option>)}
            </select>
          </label>
          <div className="flex flex-wrap gap-1">
            {SAT_CATEGORIES.map((c) => (
              <button key={c} aria-pressed={!hidden.includes(c)} disabled={!!owner}
                onClick={() => setHidden(hidden.includes(c) ? hidden.filter((h) => h !== c) : [...hidden, c])}
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs disabled:opacity-40 ${hidden.includes(c) ? "border-border text-muted opacity-60" : "border-text/30"}`}>
                {dot(c)} {st.cat[c]} <span className="text-muted">{num(counts[c] ?? 0, locale)}</span>
              </button>
            ))}
          </div>
          <p className="text-xs text-muted">{st.note}</p>
        </div>, slots.controls)}
      {createPortal(sel && (
        <section key={sel.norad} className="card anim-slide flex flex-col gap-3 p-4">
          <div className="flex items-start gap-3">
            <Satellite size={30} style={{ color: SAT_COLOR[sel.cat] }} className="shrink-0" />
            <div className="min-w-0 flex-1">
              <h2 className="ltr text-lg font-semibold">{sel.name}</h2>
              <p className="flex flex-wrap items-center gap-1 pt-1 text-xs">
                <span className="chip">{dot(sel.cat)} {st.cat[sel.cat]}</span>
                {sel.iso && <span className="chip"><Flag iso={sel.iso} /> {sel.iso}</span>}
              </p>
            </div>
            <button onClick={() => onSelect(null)} className="rounded-md p-1.5 text-muted" aria-label="Close"><X size={16} /></button>
          </div>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
            {([
              [st.norad, String(sel.norad)],
              [st.alt, selP ? `${num(Math.round(selP.altKm), locale)} km` : "—"],
              [st.speed, selP ? `${selP.speedKms.toFixed(2)} km/s` : "—"],
              [st.period, `${num(Math.round(periodMin(sel.rec)), locale)} min`],
              [st.incl, `${inclinationDeg(sel.rec).toFixed(1)}°`],
              [st.footprint, selP ? `${num(Math.round(footprintKm(selP.altKm)), locale)} km` : "—"],
              [st.position, selP ? `${selP.lat.toFixed(2)}, ${selP.lon.toFixed(2)}` : "—"],
            ] as [string, string][]).map(([k, v]) => (
              <div key={k}><dt className="text-xs text-muted">{k}</dt><dd className="ltr text-[13px] font-medium tabular-nums">{v}</dd></div>
            ))}
          </dl>
          <p className="flex flex-wrap items-center gap-3 text-xs text-muted">
            <span className="inline-flex items-center gap-1.5"><span className="inline-block h-0.5 w-5" style={{ background: SAT_COLOR[sel.cat] }} /> {st.track}</span>
            <span className="inline-flex items-center gap-1.5"><span className="inline-block h-3 w-3 rounded-full border border-dashed border-[#facc15] bg-[#facc15]/10" /> {st.sees}</span>
          </p>
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted">
              {st.passes}
              <button onClick={findPasses} className="ms-auto normal-case text-accent hover:underline">{st.recalc}</button>
            </div>
            {passes && <p className="ltr text-xs text-muted">{passes.at.lat.toFixed(2)}, {passes.at.lon.toFixed(2)}</p>}
            {passes?.list.length === 0 && <p className="text-sm text-muted">{st.noPasses}</p>}
            <ul className="flex flex-col gap-0.5 text-sm">
              {passes?.list.map((p) => (
                <li key={p.start.getTime()} className="flex items-center gap-2 tabular-nums">
                  <span className="ltr">{time(p.start)} → {time(p.end)}</span>
                  <span className="ms-auto text-xs text-muted">{fmt(st.maxEl, { deg: num(Math.round(p.maxEl), locale) })}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="flex flex-wrap gap-1.5 text-xs">
            {[["N2YO", `https://www.n2yo.com/satellite/?s=${sel.norad}`], ["CelesTrak", `https://celestrak.org/satcat/table-satcat.php?CATNR=${sel.norad}`]].map(([n, u]) => (
              <a key={n} href={u} target="_blank" rel="noopener noreferrer" className="chip hover:text-accent">{n} <ExternalLink size={10} /></a>
            ))}
          </div>
        </section>
      ), slots.detail)}
      {createPortal(
        <section className="card flex max-h-[40vh] flex-col overflow-hidden">
          <h3 className="border-b border-border px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted">{q.trim() ? num(listed.length, locale) : fmt(st.inView, { count: num(inView.length, locale) })}</h3>
          <ul className="divide-y divide-border overflow-y-auto text-sm">
            {listed.slice(0, 200).map(({ s, p }) => (
              <li key={s.norad}>
                <button onClick={() => onSelect(String(s.norad))} className={`flex w-full items-center gap-2 px-3 py-1.5 text-start hover:bg-surface-2 ${s === sel ? "bg-surface-2" : ""}`}>
                  {dot(s.cat)}
                  <span className="ltr min-w-0 flex-1 truncate font-medium">{s.name}</span>
                  {s.iso && <Flag iso={s.iso} />}
                  <span className="ltr w-16 text-end text-xs text-muted">{num(Math.round(p.altKm), locale)} km</span>
                </button>
              </li>
            ))}
          </ul>
        </section>, slots.list)}
    </>
  );
}
