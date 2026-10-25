"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Search, X, ExternalLink } from "lucide-react";
import { CATEGORIES, type Category } from "@osint/schema";
import type { Dict, Locale } from "@/lib/i18n";
import { type ToolView, isDead } from "@/lib/types";
import { searchTools } from "@/lib/search";
import { fmt, num } from "@/lib/format";
import { usePrefs } from "./Prefs";
import { ToolCard } from "./ToolCard";
import { CostBadge, StatusDot } from "./Badges";

type Cost = "all" | "free" | "freemium" | "paid";
type Level = "all" | "beginner" | "intermediate" | "expert";

export function Directory({ tools, t, locale, initial }: {
  tools: ToolView[]; t: Dict; locale: Locale; initial: { q?: string; cat?: string };
}) {
  const { mode } = usePrefs();
  const [q, setQ] = useState(initial.q ?? "");
  const [cat, setCat] = useState<Category | "all">(
    (CATEGORIES as readonly string[]).includes(initial.cat ?? "") ? (initial.cat as Category) : "all");
  const [cost, setCost] = useState<Cost>("all");
  const [level, setLevel] = useState<Level>("all");
  const [noSignup, setNoSignup] = useState(false);
  const [api, setApi] = useState(false);
  const [hideDead, setHideDead] = useState(true);

  // keep q/cat in the URL so a filtered view can be shared
  useEffect(() => {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    if (cat !== "all") p.set("cat", cat);
    const s = p.toString();
    window.history.replaceState(null, "", s ? `?${s}` : window.location.pathname);
  }, [q, cat]);

  const results = useMemo(() => searchTools(tools, q).filter((x) =>
    (cat === "all" || x.category === cat) &&
    (cost === "all" || x.cost === cost) &&
    (level === "all" || x.difficulty === level) &&
    (!noSignup || !x.signup) &&
    (!api || x.api) &&
    (!hideDead || !isDead(x))
  ), [tools, q, cat, cost, level, noSignup, api, hideDead]);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const x of tools) c[x.category] = (c[x.category] ?? 0) + 1;
    return c;
  }, [tools]);

  const dirty = q || cat !== "all" || cost !== "all" || level !== "all" || noSignup || api;
  const clear = () => { setQ(""); setCat("all"); setCost("all"); setLevel("all"); setNoSignup(false); setApi(false); };

  return (
    <div className="flex flex-col gap-4">
      <div className="relative">
        <Search size={18} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted" />
        <input value={q} onChange={(e) => setQ(e.target.value)} autoFocus={mode === "expert"}
          placeholder={fmt(t.home.searchPlaceholder, { count: num(tools.length, locale) })}
          className="input !py-3 !ps-10 text-base" aria-label={t.home.searchPlaceholder} />
        {q && <button onClick={() => setQ("")} className="absolute end-3 top-1/2 -translate-y-1/2 text-muted" aria-label={t.filter.clear}><X size={16} /></button>}
      </div>

      <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:thin]">
        <CatChip active={cat === "all"} onClick={() => setCat("all")} label={t.filter.all} count={tools.length} locale={locale} />
        {CATEGORIES.filter((c) => counts[c]).map((c) => (
          <CatChip key={c} active={cat === c} onClick={() => setCat(c)} label={t.cat[c]} count={counts[c]} locale={locale} />
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Seg value={cost} onChange={setCost} options={[["all", t.filter.all], ["free", t.filter.free], ["freemium", t.filter.freemium], ["paid", t.filter.paid]]} label={t.filter.cost} />
        {mode === "expert" && (
          <Seg value={level} onChange={setLevel} options={[["all", t.filter.all], ["beginner", t.filter.beginner], ["intermediate", t.filter.intermediate], ["expert", t.filter.expert]]} label={t.filter.difficulty} />
        )}
        <Toggle checked={noSignup} onChange={setNoSignup} label={t.filter.noSignup} />
        {mode === "expert" && <Toggle checked={api} onChange={setApi} label={t.filter.hasApi} />}
        <Toggle checked={hideDead} onChange={setHideDead} label={t.filter.hideDead} />
        <span className="ms-auto text-muted">{fmt(t.filter.results, { count: num(results.length, locale) })}</span>
        {dirty && <button onClick={clear} className="text-accent hover:underline">{t.filter.clear}</button>}
      </div>

      {results.length === 0 ? (
        <p className="card p-8 text-center text-muted">{t.filter.none}</p>
      ) : mode === "expert" ? (
        <ToolTable tools={results} t={t} locale={locale} />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {results.map((x) => <ToolCard key={x.id} tool={x} t={t} locale={locale} />)}
        </div>
      )}
    </div>
  );
}

function ToolTable({ tools, t, locale }: { tools: ToolView[]; t: Dict; locale: Locale }) {
  return (
    <div className="card overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="border-b border-border text-start text-xs uppercase tracking-wide text-muted">
          <tr>
            <th className="px-3 py-2 text-start font-medium">{t.table.name}</th>
            <th className="hidden px-3 py-2 text-start font-medium md:table-cell">{t.table.category}</th>
            <th className="hidden px-3 py-2 text-start font-medium lg:table-cell">{t.tool.worksWith}</th>
            <th className="px-3 py-2 text-start font-medium">{t.table.cost}</th>
            <th className="hidden px-3 py-2 text-start font-medium sm:table-cell">{t.table.level}</th>
            <th className="px-3 py-2"><span className="sr-only">{t.table.status}</span></th>
          </tr>
        </thead>
        <tbody>
          {tools.map((x) => (
            <tr key={x.id} className="border-b border-border/60 last:border-0 hover:bg-surface-2">
              <td className="px-3 py-2">
                <div className="flex items-center gap-2">
                  <a href={x.url} target="_blank" rel="noopener noreferrer nofollow" className="text-muted hover:text-accent" aria-label={t.tool.open}><ExternalLink size={14} /></a>
                  <Link href={`/${locale}/tools/${x.id}`} className="font-medium hover:text-accent"><span className="ltr">{x.name}</span></Link>
                  {x.kind !== "web" && <span className="chip font-mono !text-[10px]">{x.kind}</span>}
                  {x.api && <span className="chip font-mono !text-[10px]">API</span>}
                </div>
                <div className="mt-0.5 line-clamp-1 max-w-xl text-xs text-muted">{x.description[locale]}</div>
              </td>
              <td className="hidden px-3 py-2 text-muted md:table-cell">{t.cat[x.category]}</td>
              <td className="hidden px-3 py-2 text-xs text-muted lg:table-cell">{x.inputTypes.map((i) => t.input[i]).join(", ")}</td>
              <td className="px-3 py-2"><CostBadge cost={x.cost} t={t} /></td>
              <td className="hidden px-3 py-2 text-muted sm:table-cell">{t.filter[x.difficulty]}</td>
              <td className="px-3 py-2"><StatusDot tool={x} t={t} locale={locale} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CatChip({ active, onClick, label, count, locale }: { active: boolean; onClick: () => void; label: string; count: number; locale: Locale }) {
  return (
    <button onClick={onClick} aria-pressed={active}
      className={`shrink-0 rounded-full border px-3 py-1 text-sm ${active ? "border-accent bg-accent text-accent-fg" : "border-border bg-surface text-muted hover:text-text"}`}>
      {label} <span className="opacity-70">{num(count, locale)}</span>
    </button>
  );
}

function Seg<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: [T, string][]; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-lg border border-border bg-surface p-0.5">
      {options.map(([v, l]) => (
        <button key={v} role="radio" aria-checked={value === v} onClick={() => onChange(v)}
          className={`rounded-md px-2.5 py-1 ${value === v ? "bg-surface-2 font-medium text-text" : "text-muted"}`}>{l}</button>
      ))}
    </div>
  );
}

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1 text-muted has-[:checked]:border-accent has-[:checked]:text-text">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="accent-[var(--accent)]" />
      {label}
    </label>
  );
}
