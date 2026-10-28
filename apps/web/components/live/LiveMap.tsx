"use client";
import { useCallback, useEffect, useState } from "react";
import {
  Plane, Ship, MapPinned, Flame, Satellite, RadioTower, WifiOff, Activity, CloudRain, Globe2, ExternalLink, MousePointerClick,
  History, Layers, PanelRight, Box, ChevronDown, X, List, Info, Plus, Minus, Compass, Siren, Earth, Check, ShieldCheck, Zap,
} from "lucide-react";
import type { Dict, Locale } from "@/lib/i18n";
import type { EventView } from "@/lib/events";
import { writeParam } from "@/lib/query";
import { fmt } from "@/lib/format";
import { useMap } from "../useMap";
import { ModeOnly, usePrefs } from "../Prefs";
import { LAYERS, type LayerId, type Slot } from "./types";
import { AircraftLayer } from "./AircraftLayer";
import { ShipsLayer } from "./ShipsLayer";
import { WorldLayer } from "./WorldLayer";
import { VerifiedLayer } from "./VerifiedLayer";
import { ReportsLayer } from "./ReportsLayer";
import { EventsLayer } from "./EventsLayer";
import { FiresLayer } from "./FiresLayer";
import { SatellitesLayer } from "./SatellitesLayer";
import { JammingLayer } from "./JammingLayer";
import { OutagesLayer } from "./OutagesLayer";
import { QuakesLayer } from "./QuakesLayer";
import { RadarLayer } from "./RadarLayer";
import { ReplayBar, utcLabel } from "./ReplayBar";
import { UaAlertsLayer } from "./UaAlertsLayer";
import { REGIONS, REGION_IDS, LOCAL_LAYERS, isRegion, layersFor, type RegionId } from "@/lib/regions";
import { AlertsPanel } from "./AlertsPanel";
import type { Alert } from "@/lib/alerts";

const VIEW_KEY = "osint.flights.view";
const LAYER_UI: Record<LayerId, { icon: typeof Plane; color: string }> = {
  aircraft: { icon: Plane, color: "#3b82f6" }, ships: { icon: Ship, color: "#14b8a6" }, world: { icon: Globe2, color: "#dc2626" },
  events: { icon: MapPinned, color: "#e8590c" }, fires: { icon: Flame, color: "#fd7e14" }, jamming: { icon: RadioTower, color: "#ef4444" },
  outages: { icon: WifiOff, color: "#f43f5e" }, quakes: { icon: Activity, color: "#f97316" }, radar: { icon: CloudRain, color: "#38bdf8" },
  satellites: { icon: Satellite, color: "#facc15" }, verified: { icon: ShieldCheck, color: "#a855f7" }, reports: { icon: Zap, color: "#e11d48" }, uaalerts: { icon: Siren, color: "#ef4444" },
};
const SLOTS: Slot[] = ["status", "controls", "detail", "list"];


/** Wide screens show both side panels at once; phones get one bottom sheet at a time */
function useWide() {
  const [wide, setWide] = useState(true);
  useEffect(() => {
    const m = window.matchMedia("(min-width: 1024px)");
    const on = () => setWide(m.matches);
    on();
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return wide;
}

/** One full-screen map for everything: each layer adds itself to it and puts its filters, details and list in the floating panels */
export function LiveMap({ t, locale, events, channels, shipsConfigured }: {
  t: Dict; locale: Locale; events: EventView[]; channels: { handle: string; name: string }[]; shipsConfigured: boolean;
}) {
  const { ref, map, ready } = useMap({ center: [52, 29], zoom: 4.3, controls: "none" });
  const wide = useWide();
  const [region, setRegion] = useState<RegionId>("world");
  const [pickRegion, setPickRegion] = useState(false);
  const [on, setOn] = useState<Record<LayerId, boolean>>(layersFor("world", null, LAYERS));
  const [sel, setSel] = useState<{ layer: LayerId; id: string } | null>(null);
  const [view3d, setView3d] = useState(true);
  const [els, setEls] = useState<Record<string, HTMLElement>>({});
  const [center, setCenter] = useState({ lat: 29, lng: 52, zoom: 4.3 });
  const [replayAt, setReplayAt] = useState<number | null>(null);
  const [replayOpen, setReplayOpen] = useState(false);
  const [open, setOpen] = useState({ layers: true, info: true });
  const [tab, setTab] = useState<"details" | "lists">("details");
  const [expanded, setExpanded] = useState<LayerId | null>(null);
  const [bearing, setBearing] = useState(0);
  const { mode } = usePrefs();
  const [cursor, setCursor] = useState<{ lat: number; lon: number } | null>(null);
  const [copied, setCopied] = useState(false);

  // a callback ref per slot; layers mount once their slots exist
  const slot = useCallback((key: string) => (el: HTMLElement | null) => {
    if (el) setEls((s) => (s[key] === el ? s : { ...s, [key]: el }));
  }, []);
  const slotsOf = (id: LayerId) => SLOTS.every((k) => els[`${id}:${k}`])
    ? Object.fromEntries(SLOTS.map((k) => [k, els[`${id}:${k}`]])) as Record<Slot, HTMLElement> : null;

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const r = isRegion(q.get("r")) ? q.get("r") as RegionId : "world";
    setRegion(r);
    setOn(layersFor(r, q.get("l"), LAYERS));
    try { if (localStorage.getItem(VIEW_KEY) === "2d") setView3d(false); } catch { /* storage blocked */ }
    // the map is the whole page: no page scroll behind it
    document.documentElement.classList.add("overflow-hidden");
    return () => document.documentElement.classList.remove("overflow-hidden");
  }, []);
  // phones start with the map clear; wide screens with both panels
  useEffect(() => setOpen(wide ? { layers: true, info: true } : { layers: false, info: false }), [wide]);

  const show = (panel: "layers" | "info", value: boolean) =>
    setOpen((o) => (wide ? { ...o, [panel]: value } : { layers: false, info: false, [panel]: value }));
  const toggle = (id: LayerId, value: boolean) => {
    const next = { ...on, [id]: value };
    setOn(next);
    if (!value && sel?.layer === id) setSel(null);
    if (value) setExpanded(id);
    const list = LAYERS.filter((l) => next[l]);
    writeParam("l", list.join() === LAYERS.filter((l) => REGIONS[region].layers.includes(l)).join() ? null : list.join(","));
  };
  // a region: its view, its layers (local ones included), its country's outages
  const chooseRegion = (r: RegionId) => {
    setRegion(r);
    setPickRegion(false);
    setSel(null);
    setOn(layersFor(r, null, LAYERS));
    writeParam("r", r === "world" ? null : r);
    writeParam("l", null);
    const [w, s, e, n] = REGIONS[r].bounds;
    map?.fitBounds([[w, s], [e, n]], { padding: 40, pitch: view3d ? 60 : 0, duration: 1600 });
  };
  const changeView = (to3d: boolean) => {
    setView3d(to3d);
    try { localStorage.setItem(VIEW_KEY, to3d ? "3d" : "2d"); } catch { /* storage blocked */ }
  };
  const select = (layer: LayerId, id: string | null) => {
    setSel(id == null ? null : { layer, id });
    if (id != null) { setTab("details"); show("info", true); }
  };

  // the view is part of the link: v=lat,lon,zoom
  useEffect(() => {
    if (!map || !ready) return;
    const v = new URLSearchParams(window.location.search).get("v")?.split(",").map(Number);
    if (v?.length === 3 && v.every(Number.isFinite)) map.jumpTo({ center: [v[1], v[0]], zoom: v[2] });
    else {
      const r = new URLSearchParams(window.location.search).get("r");
      const [w, s, e, n] = REGIONS[isRegion(r) ? r : "world"].bounds;
      map.fitBounds([[w, s], [e, n]], { padding: 40, duration: 0 });
    }
    const onMove = () => {
      // the map can still settle while the page is being left: don't write its view into the next page's address
      if (!window.location.pathname.endsWith("/map")) return;
      const c = map.getCenter(), z = map.getZoom();
      setCenter({ lat: c.lat, lng: c.lng, zoom: z });
      writeParam("v", `${c.lat.toFixed(3)},${c.lng.toFixed(3)},${z.toFixed(1)}`);
    };
    const onRotate = () => setBearing(map.getBearing());
    map.on("moveend", onMove);
    map.on("rotate", onRotate);
    return () => { map.off("moveend", onMove); map.off("rotate", onRotate); };
  }, [map, ready]);

  useEffect(() => {
    if (!map || !ready) return;
    if (view3d) map.easeTo({ pitch: 60 });
    else if (map.getPitch() > 0) map.easeTo({ pitch: 0, bearing: 0 });
  }, [map, ready, view3d]);

  // keep the map's centre clear of the open panels, so fly-tos and follow mode land in the visible part
  useEffect(() => {
    if (!map || !ready) return;
    map.easeTo({ padding: wide ? { left: open.layers ? 340 : 0, right: open.info ? 400 : 0, top: 56, bottom: 72 } : { left: 0, right: 0, top: 56, bottom: 80 }, duration: 400 });
  }, [map, ready, wide, open.layers, open.info]);

  const props = (id: LayerId) => ({
    map: map!, t, locale, slots: slotsOf(id)!, replayAt,
    selected: sel?.layer === id ? sel.id : null,
    onSelect: (x: string | null) => select(id, x),
  });
  const live = (id: LayerId) => !!map && ready && on[id] && !!slotsOf(id);
  // an alert is about now: back to live, and to the aircraft or place it is about
  const pickAlert = useCallback((a: Alert) => {
    setReplayAt(null);
    if (a.hex) { if (!on.aircraft) toggle("aircraft", true); select("aircraft", a.hex); }
    if (a.lat != null && a.lon != null) map?.easeTo({ center: [a.lon, a.lat], zoom: Math.max(map.getZoom(), a.hex ? 7 : 6) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, on]);
  // Expert: coordinates under the cursor, and keyboard shortcuts
  useEffect(() => {
    if (!map || mode !== "expert") { setCursor(null); return; }
    let frame = 0;
    const onMove = (e: { lngLat: { lat: number; lng: number } }) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setCursor({ lat: e.lngLat.lat, lon: e.lngLat.lng }));
    };
    map.on("mousemove", onMove);
    return () => { cancelAnimationFrame(frame); map.off("mousemove", onMove); };
  }, [map, mode]);
  useEffect(() => {
    if (mode !== "expert") return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable) return;
      const k = e.key.toLowerCase();
      if (k === "l") show("layers", !open.layers);
      else if (k === "i") show("info", !open.info);
      else if (k === "r") { if (replayOpen) setReplayAt(null); setReplayOpen(!replayOpen); }
      else if (k === "3") changeView(!view3d);
      else if (k === "escape") setSel(null);
      else if (k === "+" || k === "=") map?.zoomIn();
      else if (k === "-") map?.zoomOut();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, open, replayOpen, view3d, map]);
  const copyCursor = () => {
    if (!cursor) return;
    void navigator.clipboard?.writeText(`${cursor.lat.toFixed(5)}, ${cursor.lon.toFixed(5)}`).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1200); });
  };

  const L = t.live;
  const activeCount = LAYERS.filter((l) => on[l]).length;

  // panel placement: side columns on wide screens, a bottom sheet on phones
  const side = (which: "layers" | "info") => {
    const isOpen = open[which];
    if (!wide) return `inset-x-2 bottom-[4.75rem] max-h-[62dvh] ${isOpen ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-[110%] opacity-0"}`;
    const edge = which === "layers" ? "left-3 w-[324px]" : "right-3 w-[384px]";
    const hidden = which === "layers" ? "-translate-x-[115%]" : "translate-x-[115%]";
    return `${edge} top-3 bottom-[4.75rem] ${isOpen ? "translate-x-0 opacity-100" : `pointer-events-none ${hidden} opacity-0`}`;
  };
  const toolButton = (label: string, active: boolean, onClick: () => void, icon: React.ReactNode, badge?: React.ReactNode) => (
    <button onClick={onClick} aria-pressed={active} title={label}
      className={`relative flex min-w-[3.5rem] flex-col items-center gap-0.5 rounded-xl px-2.5 py-1.5 text-[11px] font-medium transition-all active:scale-95 ${active ? "bg-accent-soft text-accent" : "text-muted hover:bg-surface-2 hover:text-text"}`}>
      {icon}<span className="whitespace-nowrap">{label}</span>{badge}
    </button>
  );

  return (
    <div className="fixed inset-x-0 bottom-0 top-14 z-10 overflow-hidden bg-bg">
      <h1 className="sr-only">{L.title}</h1>
      {/* MapLibre sets position: relative on its element, so the full-size box is a wrapper */}
      <div className="anim-fade absolute inset-0"><div ref={ref} className="h-full w-full" dir="ltr" /></div>

      {/* top: live / replay state and quick regions */}
      <div className="pointer-events-none absolute inset-x-0 top-3 z-20 flex justify-center px-3 lg:px-[22rem]">
        <div className="glass anim-pop pointer-events-auto flex max-w-full items-center gap-1 overflow-x-auto rounded-full px-1.5 py-1 text-xs no-scrollbar">
          {replayAt == null ? (
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-bad/15 px-2.5 py-1 font-semibold text-bad">
              <span className="relative flex h-2 w-2"><span className="ping-ring" /><span className="relative h-2 w-2 rounded-full bg-bad" /></span>{t.flights.live}
            </span>
          ) : (
            <button onClick={() => setReplayAt(null)} className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-accent-soft px-2.5 py-1 font-semibold text-accent">
              <History size={12} /> <span className="ltr tabular-nums">{utcLabel(replayAt)}</span> <X size={11} />
            </button>
          )}
          <button onClick={() => setPickRegion(!pickRegion)} aria-expanded={pickRegion}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 font-semibold transition-colors hover:bg-surface-2">
            <Earth size={13} className="text-accent" /> {L.regions[region]} <ChevronDown size={12} className={`transition-transform ${pickRegion ? "rotate-180" : ""}`} />
          </button>
        </div>
      </div>

      {/* region picker: each region brings its own view, layers and local sources */}
      {pickRegion && (
        <div className="absolute inset-x-3 top-14 z-40 flex justify-center">
          <div className="glass anim-pop grid w-full max-w-2xl grid-cols-2 gap-1.5 rounded-2xl p-2 sm:grid-cols-3">
            {REGION_IDS.map((r) => (
              <button key={r} onClick={() => chooseRegion(r)}
                className={`flex flex-col items-start gap-0.5 rounded-xl px-3 py-2 text-start transition-colors ${region === r ? "bg-accent-soft" : "hover:bg-surface-2"}`}>
                <span className="flex w-full items-center gap-1.5 text-sm font-semibold">{L.regions[r]} {region === r && <Check size={13} className="ms-auto text-accent" />}</span>
                <span className="line-clamp-2 text-[11px] leading-snug text-muted">{L.regionDesc[r]}</span>
                {REGIONS[r].local.length > 0 && (
                  <span className="mt-0.5 flex flex-wrap gap-1">{REGIONS[r].local.map((l) => <span key={l} className="rounded bg-accent-soft px-1.5 text-[10px] font-medium text-accent">+ {L[l]}</span>)}</span>
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* left: layers */}
      <aside aria-label={L.layers} className={`glass panel absolute z-30 flex flex-col overflow-hidden rounded-2xl ${side("layers")}`}>
        <header className="flex items-center gap-2 border-b border-border/70 px-4 py-3">
          <Layers size={16} className="text-accent" />
          <h2 className="text-sm font-semibold">{L.layers}</h2>
          <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-semibold text-accent">{activeCount}</span>
          <button onClick={() => show("layers", false)} className="ms-auto rounded-lg p-1 text-muted hover:bg-surface-2 hover:text-text" aria-label="Close"><X size={16} /></button>
        </header>
        <div className="flex-1 overflow-y-auto overscroll-contain p-2">
          {[...LAYERS.filter((l) => !LOCAL_LAYERS.includes(l)), ...REGIONS[region].local].map((id, i, list) => {
            const { icon: Icon, color } = LAYER_UI[id];
            const firstLocal = LOCAL_LAYERS.includes(id) && !LOCAL_LAYERS.includes(list[i - 1]);
            const isOpen = on[id] && expanded === id;
            return (
              <div key={id}>
              {firstLocal && <h3 className="mt-2 border-t border-border/70 px-2 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-wide text-accent">{fmt(L.localLayers, { region: L.regions[region] })}</h3>}
              <div className={`anim-in rounded-xl transition-colors ${isOpen ? "bg-surface-2/70" : "hover:bg-surface-2/50"}`} style={{ "--i": i } as React.CSSProperties}>
                <div className="flex items-center gap-2.5 px-2 py-2">
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg transition-transform" style={{ background: `${color}${on[id] ? "26" : "12"}`, color: on[id] ? color : "var(--muted)" }}>
                    <Icon size={16} />
                  </span>
                  <button onClick={() => on[id] && setExpanded(isOpen ? null : id)} className="flex min-w-0 flex-1 flex-col items-start text-start" aria-expanded={isOpen}>
                    <span className={`truncate text-sm font-medium ${on[id] ? "" : "text-muted"}`}>{L[id]}</span>
                    <ModeOnly mode="guided"><span className="line-clamp-2 text-[11px] leading-snug text-muted">{L.desc[id]}</span></ModeOnly>
                    <span ref={slot(`${id}:status`)} className="min-h-[1rem] empty:hidden" />
                  </button>
                  {on[id] && <ChevronDown size={15} className={`shrink-0 text-muted transition-transform duration-300 ${isOpen ? "rotate-180" : ""}`} />}
                  <button role="switch" aria-checked={on[id]} aria-label={L[id]} onClick={() => toggle(id, !on[id])} className="switch" />
                </div>
                {on[id] && (
                  <div className="expand" data-open={isOpen}>
                    <div>
                      <div ref={slot(`${id}:controls`)} className="px-3 pb-3 empty:hidden" />
                      {id === "ships" && !shipsConfigured && <p className="px-3 pb-3 text-xs text-warn">{L.shipsNoKey}</p>}
                    </div>
                  </div>
                )}
              </div>
              </div>
            );
          })}
          <div className="mt-2 flex flex-col gap-2 border-t border-border/70 px-1 pt-3">
            <AlertsPanel map={map} t={t} locale={locale} onPick={pickAlert} />
            <ModeOnly mode="expert"><p className="px-1 text-[11px] leading-relaxed text-muted">{L.shortcuts}</p></ModeOnly>
            <a className="inline-flex items-center gap-1.5 px-1 text-xs text-accent hover:underline" target="_blank" rel="noopener noreferrer"
              href={`https://browser.dataspace.copernicus.eu/?zoom=${Math.max(Math.round(center.zoom), 8)}&lat=${center.lat.toFixed(4)}&lng=${center.lng.toFixed(4)}`}>
              {t.mil.sentinel} <ExternalLink size={12} />
            </a>
          </div>
        </div>
      </aside>

      {/* right: details of what you clicked, and what's in view */}
      <aside aria-label={L.info} className={`glass panel absolute z-30 flex flex-col overflow-hidden rounded-2xl ${side("info")}`}>
        <header className="flex items-center gap-1 border-b border-border/70 p-1.5">
          {(["details", "lists"] as const).map((k) => (
            <button key={k} onClick={() => setTab(k)} aria-pressed={tab === k}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition-colors ${tab === k ? "bg-surface-2 text-text" : "text-muted hover:text-text"}`}>
              {k === "details" ? <Info size={14} /> : <List size={14} />} {k === "details" ? L.details : L.lists}
            </button>
          ))}
          <button onClick={() => show("info", false)} className="rounded-lg p-1.5 text-muted hover:bg-surface-2 hover:text-text" aria-label="Close"><X size={16} /></button>
        </header>
        <div className="flex-1 overflow-y-auto overscroll-contain p-2.5">
          <div className={tab === "details" ? "flex flex-col gap-2.5" : "hidden"}>
            {LAYERS.map((id) => <div key={id} ref={slot(`${id}:detail`)} className="empty:hidden" />)}
            {!sel && (
              <div className="anim-fade flex flex-col items-center gap-2 px-4 py-10 text-center text-sm text-muted">
                <span className="grid h-12 w-12 place-items-center rounded-2xl bg-surface-2"><MousePointerClick size={22} /></span>
                {L.pick}
              </div>
            )}
          </div>
          <div className={tab === "lists" ? "flex flex-col gap-2.5" : "hidden"}>
            {LAYERS.map((id) => on[id] && <div key={id} ref={slot(`${id}:list`)} className="empty:hidden" />)}
          </div>
        </div>
      </aside>

      {/* Expert: where the cursor is, click to copy */}
      {cursor && wide && (
        <button onClick={copyCursor} title={L.copyCoords}
          className="glass anim-fade ltr absolute bottom-[1.1rem] left-3 z-30 rounded-xl px-2.5 py-1.5 font-mono text-[11px] tabular-nums text-muted transition hover:text-text">
          {copied ? L.copied : `${cursor.lat.toFixed(4)}, ${cursor.lon.toFixed(4)} · z${center.zoom.toFixed(1)}`}
        </button>
      )}

      {/* bottom: replay bar (when open) and the toolbar */}
      <div className="pointer-events-none absolute inset-x-0 bottom-3 z-40 flex flex-col items-center gap-2 px-2">
        {(replayOpen || replayAt != null) && (
          <div className="glass anim-pop pointer-events-auto w-full max-w-3xl rounded-2xl">
            <ReplayBar at={replayAt} onChange={setReplayAt} t={t} />
          </div>
        )}
        <nav className="glass anim-pop pointer-events-auto flex items-center gap-0.5 rounded-2xl p-1">
          {toolButton(L.layers, open.layers, () => show("layers", !open.layers), <Layers size={18} />,
            <span className="absolute end-1.5 top-1 rounded-full bg-accent px-1 text-[9px] font-bold text-accent-fg">{activeCount}</span>)}
          {toolButton(L.info, open.info, () => show("info", !open.info), <PanelRight size={18} />,
            sel ? <span className="absolute end-2 top-1.5 h-2 w-2 rounded-full bg-accent shadow-[0_0_8px_var(--accent)]" /> : undefined)}
          {toolButton(t.replay.title, replayOpen || replayAt != null, () => { if (replayOpen) setReplayAt(null); setReplayOpen(!replayOpen); }, <History size={18} />)}
          {toolButton(view3d ? "3D" : "2D", view3d, () => changeView(!view3d), <Box size={18} />)}
          <span className="mx-1 hidden h-8 w-px bg-border sm:block" />
          {/* zoom lives here: MapLibre's own buttons would sit under the side panels; phones pinch instead */}
          <button onClick={() => map?.zoomIn()} aria-label="Zoom in" className="hidden rounded-xl p-2.5 sm:block text-muted transition hover:bg-surface-2 hover:text-text active:scale-90"><Plus size={18} /></button>
          <button onClick={() => map?.zoomOut()} aria-label="Zoom out" className="hidden rounded-xl p-2.5 sm:block text-muted transition hover:bg-surface-2 hover:text-text active:scale-90"><Minus size={18} /></button>
          <button onClick={() => map?.easeTo({ bearing: 0 })} aria-label="North up" title="North up" className="hidden rounded-xl p-2.5 sm:block text-muted transition hover:bg-surface-2 hover:text-text active:scale-90">
            <Compass size={18} style={{ transform: `rotate(${-bearing}deg)` }} className="transition-transform" />
          </button>
        </nav>
      </div>

      {live("world") && <WorldLayer {...props("world")} />}
      {live("verified") && <VerifiedLayer {...props("verified")} />}
      {live("reports") && <ReportsLayer {...props("reports")} />}
      {live("events") && <EventsLayer {...props("events")} events={events} channels={channels} />}
      {live("fires") && <FiresLayer {...props("fires")} />}
      {live("ships") && <ShipsLayer {...props("ships")} />}
      {live("radar") && <RadarLayer {...props("radar")} />}
      {live("quakes") && <QuakesLayer {...props("quakes")} />}
      {live("outages") && <OutagesLayer {...props("outages")} country={REGIONS[region].outages ?? null} />}
      {live("uaalerts") && <UaAlertsLayer {...props("uaalerts")} />}
      {live("jamming") && <JammingLayer {...props("jamming")} />}
      {live("satellites") && <SatellitesLayer {...props("satellites")} />}
      {live("aircraft") && <AircraftLayer {...props("aircraft")} view3d={view3d} />}
    </div>
  );
}
