"use client";
import { SlidersHorizontal, RotateCcw } from "lucide-react";
import type { Dict, Locale } from "@/lib/i18n";
import { DEFAULT_FILTERS, type FlightFilters } from "@/lib/flightFilters";
import { num, fmt } from "@/lib/format";
import { CountryPicker } from "./CountryPicker";

/** Filter controls; text and number inputs report on blur/enter so typing doesn't refetch on every key */
export function FlightFilterPanel({ f, onChange, counts, shown, total, t, locale }: {
  f: FlightFilters; onChange: (f: FlightFilters) => void; counts: Record<string, number>; shown: number; total: number; t: Dict; locale: Locale;
}) {
  const ff = t.ff;

  const set = (patch: Partial<FlightFilters>) => onChange({ ...f, ...patch });
  const numberInput = (key: "altMin" | "altMax" | "spdMin" | "spdMax", label: string) => (
    <input key={`${key}:${f[key]}`} type="number" inputMode="numeric" defaultValue={f[key] ?? ""} placeholder={label} aria-label={label}
      onBlur={(e) => set({ [key]: e.target.value === "" ? null : Number(e.target.value) })}
      onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
      className="input ltr !py-1.5 text-sm" />
  );
  const textInput = (key: "callsign" | "type", placeholder: string) => (
    <input key={`${key}:${f[key]}`} defaultValue={f[key]} placeholder={placeholder} aria-label={placeholder} maxLength={key === "type" ? 4 : 8}
      onBlur={(e) => set({ [key]: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "") })}
      onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
      className="input ltr !py-1.5 font-mono text-sm uppercase" />
  );
  const toggle = (key: "mil" | "ground" | "emergency", label: string) => (
    <label className="flex cursor-pointer items-center gap-2 text-sm">
      <input type="checkbox" checked={f[key]} onChange={(e) => set({ [key]: e.target.checked })} className="accent-[var(--accent)]" /> {label}
    </label>
  );

  return (
    <section className="card flex flex-col gap-3 p-3">
      <div className="flex items-center gap-2">
        <SlidersHorizontal size={15} className="text-accent" />
        <h3 className="text-sm font-semibold">{ff.filters}</h3>
        <span className="text-xs text-muted">{fmt(ff.shown, { shown: num(shown, locale), total: num(total, locale) })}</span>
        <button onClick={() => onChange({ ...DEFAULT_FILTERS })} className="ms-auto inline-flex items-center gap-1 text-xs text-muted hover:text-text">
          <RotateCcw size={12} /> {ff.reset}
        </button>
      </div>
      <CountryPicker value={f.country} onChange={(country) => set({ country })} counts={counts} locale={locale} placeholder={ff.countrySearch} label={ff.country} />
      <div className="flex flex-col gap-1.5">
        {toggle("mil", ff.milOnly)}
        {toggle("emergency", ff.emergencyOnly)}
        {toggle("ground", ff.showGround)}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div className="col-span-2 text-xs text-muted">{ff.altitude}</div>
        {numberInput("altMin", ff.min)}{numberInput("altMax", ff.max)}
        <div className="col-span-2 text-xs text-muted">{ff.speed}</div>
        {numberInput("spdMin", ff.min)}{numberInput("spdMax", ff.max)}
        <div className="col-span-2 text-xs text-muted">{ff.callsign}</div>
        <div className="col-span-2">{textInput("callsign", "IRA, QTR, UAE…")}</div>
        <div className="col-span-2 text-xs text-muted">{ff.type}</div>
        <div className="col-span-2">{textInput("type", "B738, C17, A320…")}</div>
      </div>
      <label className="flex flex-col gap-1 text-xs text-muted">{ff.freshness}
        <select value={f.maxAge} onChange={(e) => set({ maxAge: Number(e.target.value) })} className="input !py-1.5 text-sm">
          <option value={60}>{ff.m1}</option><option value={300}>{ff.m5}</option><option value={1200}>{ff.m20}</option>
        </select>
      </label>
      <p className="text-xs text-muted">{ff.worldNote}</p>
    </section>
  );
}
