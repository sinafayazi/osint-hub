"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, Camera, ExternalLink } from "lucide-react";
import type { Dict, Locale } from "@/lib/i18n";
import { CATALOG } from "@/lib/lookup/catalog";
import { LOOKUP_TYPES, detectType, type LookupType } from "@/lib/lookup/detect";
import { fmt, num } from "@/lib/format";
import { ResultCard } from "./ResultCard";
import { PhotoAnalyzer } from "./PhotoAnalyzer";

export function InvestigateBox({ t, locale, q: q0 = "", type: type0 }: { t: Dict; locale: Locale; q?: string; type?: LookupType }) {
  const router = useRouter();
  const [q, setQ] = useState(q0);
  const [forced, setForced] = useState<LookupType | "">(type0 && type0 !== detectType(q0) ? type0 : "");
  const [photo, setPhoto] = useState<File | null>(null);
  const detected = q.trim() ? detectType(q) : null;
  const input = useRef<HTMLInputElement>(null);
  // "/" jumps to the search box from anywhere on the page (unless you're already typing somewhere)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.key === "/" && !/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && !el.isContentEditable) { e.preventDefault(); input.current?.focus(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const go = (e: React.FormEvent) => {
    e.preventDefault();
    if (!q.trim()) return;
    router.push(`/${locale}?q=${encodeURIComponent(q.trim())}&type=${forced || detected}`);
  };
  return (
    <div className="flex w-full flex-col gap-4">
    <form onSubmit={go} className="flex w-full flex-col gap-2">
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search size={20} className="pointer-events-none absolute start-4 top-1/2 -translate-y-1/2 text-muted" />
          <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.inv.placeholder} aria-label={t.inv.title}
            className="input ltr !rounded-2xl !py-4 !ps-12 !text-start text-base shadow-[var(--shadow)]" dir="auto" autoFocus={!q0} />
        </div>
        <button className="btn btn-primary !rounded-2xl !px-7 !py-4 text-base">{t.inv.go}</button>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
        <label className="flex items-center gap-2">
          {detected && !forced ? fmt(t.inv.detected, { type: t.ltype[detected] }) : t.inv.change}
          <select value={forced} onChange={(e) => setForced(e.target.value as LookupType | "")} className="input !w-auto !py-1 text-sm" aria-label={t.inv.change}>
            <option value="">{t.inv.auto}</option>
            {LOOKUP_TYPES.filter((x) => CATALOG[x] && x !== "photo").map((x) => <option key={x} value={x}>{t.ltype[x]}</option>)}
          </select>
        </label>
        <label className="ms-auto inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-text hover:border-accent">
          <Camera size={15} /> {t.photo.pick}
          <input type="file" accept="image/*" className="sr-only" onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} />
        </label>
      </div>
    </form>
    {photo && <div className="text-start"><PhotoAnalyzer key={photo.name + photo.size} file={photo} t={t} locale={locale} onClose={() => setPhoto(null)} /></div>}
    </div>
  );
}

export function InvestigateResults({ q, type, t, locale, keys, more = [] }: {
  q: string; type: LookupType; t: Dict; locale: Locale; keys: string[]; more?: { name: string; url: string }[];
}) {
  const sources = useMemo(() => (CATALOG[type] ?? []).filter((s) => !s.needsKey || keys.includes(s.needsKey)), [type, keys]);
  const [done, setDone] = useState<Record<string, boolean | null>>({});
  const answered = Object.keys(done).length;
  const found = Object.values(done).filter(Boolean).length;
  if (!sources.length) return <p className="card p-6 text-muted">{t.inv.unsupported}</p>;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted">
        <span className="chip me-2">{t.ltype[type]}</span>
        {fmt(t.inv.summary, { done: num(answered, locale), total: num(sources.length, locale), found: num(found, locale) })}
      </p>
      <div className="grid gap-3 lg:grid-cols-2">
        {sources.map((s, i) => (
          <ResultCard key={`${s.id}:${q}`} info={s} q={q} t={t} locale={locale} index={i}
            onDone={(f) => setDone((d) => ({ ...d, [s.id]: f }))} />
        ))}
      </div>
      {/* sites with no free API: one click each, so nothing is left out */}
      {more.length > 0 && (
        <section className="card flex flex-col gap-2 p-4">
          <h2 className="text-sm font-semibold">{t.inv.more}</h2>
          <p className="text-xs text-muted">{t.inv.moreSub}</p>
          <div className="flex flex-wrap gap-1.5">
            {more.map((m) => (
              <a key={m.url} href={m.url} target="_blank" rel="noopener noreferrer" className="chip !py-1 hover:border-accent hover:text-accent">{m.name} <ExternalLink size={11} /></a>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
