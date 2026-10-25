"use client";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { MapLayerMouseEvent } from "maplibre-gl";
import { WifiOff, X, Loader2, ExternalLink, ChevronLeft } from "lucide-react";
import { fmt, num } from "@/lib/format";
import { countryName } from "@/lib/countries";
import { setSourceData, mountLayers } from "../useMap";
import { Flag } from "../Flag";
import type { LayerProps } from "./types";

type Country = { iso: string; name: string; lat: number; lon: number; score: number; events: number };
type Region = { code: string; name: string; fa: string | null; lat: number | null; lon: number | null; score: number; events: number };
type Data = { hours: number; countries: Country[]; focus: { iso: string; regions: Region[] } | null };
const WINDOWS = [6, 24, 168] as const;
const REFRESH_MS = 5 * 60_000;
const ioda = (path: string) => `https://ioda.inetintel.cc.gatech.edu/${path}`;

/**
 * Internet outages worldwide (IODA, Georgia Tech): every country whose routes, probes or darknet traffic dropped,
 * and the regions inside one country — the region you pick (e.g. Iran) or a country you click.
 */
export function OutagesLayer({ map, t, locale, selected, onSelect, slots, country }: LayerProps & { country: string | null }) {
  const ot = t.out;
  const [hours, setHours] = useState<(typeof WINDOWS)[number]>(24);
  const [focus, setFocus] = useState<string | null>(country);
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setFocus(country), [country]);

  useEffect(() => {
    const pointer = () => { map.getCanvas().style.cursor = "pointer"; }, plain = () => { map.getCanvas().style.cursor = ""; };
    const unmount = mountLayers(map, { outages: { type: "geojson", data: { type: "FeatureCollection", features: [] } } }, [
      { id: "outages", type: "circle", source: "outages", paint: {
        // the score spans several orders of magnitude, so size by its logarithm
        "circle-radius": ["interpolate", ["linear"], ["get", "log"], 0, 7, 2, 12, 4, 20, 6, 30],
        "circle-color": ["case", ["get", "region"], "#f97316", "#ef4444"], "circle-opacity": 0.35,
        "circle-stroke-color": ["case", ["get", "region"], "#f97316", "#ef4444"], "circle-stroke-width": ["case", ["get", "selected"], 3, 1.5] } },
      { id: "outages-label", type: "symbol", source: "outages",
        layout: { "text-field": ["get", "name"], "text-font": ["Noto Sans Regular"], "text-size": 11, "text-allow-overlap": false },
        paint: { "text-color": "#fff", "text-halo-color": "#7f1d1d", "text-halo-width": 1.2 } },
    ], [
      ["click", "outages", (e: MapLayerMouseEvent) => {
        const id = String(e.features?.[0]?.properties.id);
        onSelect(id);
        if (id.startsWith("c:")) setFocus(id.slice(2));
      }],
      ["mouseenter", "outages", pointer], ["mouseleave", "outages", plain],
    ]);
    return unmount;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map]);

  useEffect(() => {
    let live = true;
    const load = () => fetch(`/api/outages?hours=${hours}${focus ? `&country=${focus}` : ""}`).then((r) => r.json()).then((d) => {
      if (!live) return;
      if (d.error) setError(d.error); else { setError(null); setData(d); }
    }).catch((e) => live && setError(String(e)));
    load();
    const id = setInterval(load, REFRESH_MS);
    return () => { live = false; clearInterval(id); };
  }, [hours, focus]);

  const name = (iso: string) => countryName(iso, locale);
  const regionName = (r: Region) => (locale === "fa" && r.fa) || r.name;
  useEffect(() => {
    const regions = (data?.focus?.regions ?? []).filter((r) => r.lat != null && r.lon != null);
    setSourceData(map, "outages", { type: "FeatureCollection", features: [
      ...(data?.countries ?? []).filter((c) => c.iso !== data?.focus?.iso || !regions.length).map((c) => ({
        type: "Feature" as const, geometry: { type: "Point" as const, coordinates: [c.lon, c.lat] },
        properties: { id: `c:${c.iso}`, name: name(c.iso), log: Math.log10(Math.max(1, c.score)), region: false, selected: `c:${c.iso}` === selected },
      })),
      ...regions.map((r) => ({
        type: "Feature" as const, geometry: { type: "Point" as const, coordinates: [r.lon!, r.lat!] },
        properties: { id: `r:${r.code}`, name: regionName(r), log: Math.log10(Math.max(1, r.score)), region: true, selected: `r:${r.code}` === selected },
      })),
    ] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, data, selected, locale]);

  const selCountry = selected?.startsWith("c:") ? data?.countries.find((c) => c.iso === selected.slice(2)) ?? (selected.slice(2) === focus ? { iso: focus, score: 0, events: 0 } as Country : null) : null;
  const selRegion = selected?.startsWith("r:") ? data?.focus?.regions.find((r) => r.code === selected.slice(2)) : null;
  const w = ot.w[String(hours) as "6" | "24" | "168"];
  const regionList = (regions: Region[]) => (
    <ul className="flex flex-col divide-y divide-border text-sm">
      {regions.map((r) => (
        <li key={r.code}>
          <button onClick={() => onSelect(`r:${r.code}`)} disabled={r.lat == null}
            className="flex w-full items-center gap-2 py-1.5 text-start enabled:hover:text-accent">
            <span className="h-2 w-2 rounded-full bg-[#f97316]" /> <span className="flex-1">{regionName(r)}</span>
            <span className="text-xs tabular-nums text-muted">{num(r.score, locale)}</span>
          </button>
        </li>
      ))}
    </ul>
  );

  return (
    <>
      {createPortal(
        <span className="text-xs text-muted">
          {error ? <span className="text-warn">{error}</span> : data ? <span className={data.countries.length ? "text-bad" : ""}>{fmt(ot.countries, { n: num(data.countries.length, locale) })}</span> : <Loader2 size={11} className="animate-spin" />}
        </span>, slots.status)}
      {createPortal(
        <div className="flex flex-col gap-2 text-sm">
          <div role="radiogroup" aria-label={ot.window} className="flex rounded-lg border border-border bg-surface p-0.5">
            {WINDOWS.map((h) => (
              <button key={h} role="radio" aria-checked={hours === h} onClick={() => setHours(h)}
                className={`flex-1 rounded-md px-2 py-1 text-xs ${hours === h ? "bg-surface-2 font-medium" : "text-muted"}`}>{ot.w[String(h) as "6" | "24" | "168"]}</button>
            ))}
          </div>
          {focus && (
            <p className="flex items-center gap-1.5 text-xs">
              <Flag iso={focus} /> {fmt(ot.focus, { country: name(focus) })}
              <button onClick={() => setFocus(null)} className="ms-auto inline-flex items-center gap-0.5 text-accent hover:underline"><ChevronLeft size={12} className="rtl:rotate-180" /> {ot.allCountries}</button>
            </p>
          )}
          {data && data.countries.length > 0 && (
            <ul className="flex max-h-40 flex-col overflow-y-auto text-xs">
              {[...data.countries].sort((a, b) => b.score - a.score).slice(0, 12).map((c) => (
                <li key={c.iso}>
                  <button onClick={() => { onSelect(`c:${c.iso}`); setFocus(c.iso); map.easeTo({ center: [c.lon, c.lat], zoom: Math.max(map.getZoom(), 4) }); }}
                    className="flex w-full items-center gap-2 py-1 text-start hover:text-accent">
                    <Flag iso={c.iso} /> <span className="flex-1 truncate">{name(c.iso)}</span><span className="tabular-nums text-muted">{num(c.score, locale)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-muted">{ot.note}</p>
        </div>, slots.controls)}
      {createPortal((selCountry || selRegion) && (
        <section className="card anim-slide flex flex-col gap-2 p-4">
          <div className="flex items-center gap-2">
            <WifiOff size={20} className="text-bad" />
            <h2 className="flex flex-1 items-center gap-1.5 font-semibold">
              {selCountry ? <><Flag iso={selCountry.iso} /> {name(selCountry.iso)}</> : regionName(selRegion!)}
            </h2>
            <button onClick={() => onSelect(null)} className="rounded-md p-1 text-muted" aria-label="Close"><X size={15} /></button>
          </div>
          <p className="text-sm">{fmt(ot.detail, { n: num((selCountry ?? selRegion)!.events, locale), w })}</p>
          <dl className="grid grid-cols-2 gap-2 text-sm">
            <div><dt className="text-xs text-muted">{ot.score}</dt><dd className="font-medium tabular-nums">{num((selCountry ?? selRegion)!.score, locale)}</dd></div>
          </dl>
          {selCountry && data?.focus?.iso === selCountry.iso && (
            data.focus.regions.length ? <div><h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">{ot.regions}</h3>{regionList(data.focus.regions)}</div>
              : <p className="text-xs text-muted">{ot.noRegions}</p>
          )}
          <a href={ioda(selCountry ? `country/${selCountry.iso}` : `region/${selRegion!.code}`)} target="_blank" rel="noopener noreferrer" className="chip w-fit hover:text-accent">IODA <ExternalLink size={10} /></a>
        </section>
      ), slots.detail)}
    </>
  );
}
