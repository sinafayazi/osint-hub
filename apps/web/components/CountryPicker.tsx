"use client";
import { useId, useMemo, useState } from "react";
import { X, Search } from "lucide-react";
import type { Locale } from "@/lib/i18n";
import { COUNTRIES, searchCountries } from "@/lib/countries";
import { num } from "@/lib/format";
import { Flag } from "./Flag";

/** Autocomplete multi-select for countries: type in English, Persian or a 2-letter code; Enter or click to add */
export function CountryPicker({ value, onChange, counts, locale, placeholder, label }: {
  value: string[]; onChange: (v: string[]) => void; counts: Record<string, number>; locale: Locale; placeholder: string; label: string;
}) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listId = useId();
  const byIso = useMemo(() => new Map(COUNTRIES.map((c) => [c.iso, c])), []);
  const name = (iso: string) => byIso.get(iso)?.[locale] ?? iso;

  // with an empty box, suggest the countries that have the most aircraft/ships right now
  const suggestions = useMemo(() => {
    const pool = COUNTRIES.filter((c) => !value.includes(c.iso));
    if (q.trim()) return searchCountries(q, pool);
    return pool.filter((c) => counts[c.iso]).sort((a, b) => (counts[b.iso] ?? 0) - (counts[a.iso] ?? 0)).slice(0, 8);
  }, [q, value, counts]);

  const add = (iso: string) => { onChange([...value, iso]); setQ(""); setActive(0); };
  const remove = (iso: string) => onChange(value.filter((v) => v !== iso));

  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs text-muted">{label}</span>
      {value.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {value.map((iso) => (
            <span key={iso} className="inline-flex items-center gap-1 rounded-lg border border-accent bg-accent-soft px-2 py-0.5 text-xs">
              <Flag iso={iso} /> {name(iso)}
              <button onClick={() => remove(iso)} aria-label={`${name(iso)} ×`} className="text-muted hover:text-bad"><X size={12} /></button>
            </span>
          ))}
        </div>
      )}
      <div className="relative">
        <Search size={14} className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 text-muted" />
        <input value={q} placeholder={placeholder} aria-label={label} role="combobox" aria-expanded={open && suggestions.length > 0} aria-controls={listId}
          aria-activedescendant={open && suggestions[active] ? `${listId}-${suggestions[active].iso}` : undefined} autoComplete="off"
          onChange={(e) => { setQ(e.target.value); setOpen(true); setActive(0); }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setActive((a) => Math.min(a + 1, suggestions.length - 1)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
            else if (e.key === "Enter" && suggestions[active]) { e.preventDefault(); add(suggestions[active].iso); }
            else if (e.key === "Escape") setOpen(false);
            else if (e.key === "Backspace" && !q && value.length) remove(value[value.length - 1]);
          }}
          className="input !py-1.5 !ps-8 text-sm" />
        {open && suggestions.length > 0 && (
          <ul id={listId} role="listbox" className="absolute inset-x-0 top-full z-20 mt-1 max-h-64 overflow-y-auto rounded-lg border border-border bg-surface shadow-lg">
            {suggestions.map((c, i) => (
              <li key={c.iso} id={`${listId}-${c.iso}`} role="option" aria-selected={i === active}
                onMouseDown={(e) => { e.preventDefault(); add(c.iso); }} onMouseEnter={() => setActive(i)}
                className={`flex cursor-pointer items-center gap-2 px-2.5 py-1.5 text-sm ${i === active ? "bg-surface-2" : ""} ${counts[c.iso] ? "" : "opacity-60"}`}>
                <Flag iso={c.iso} />
                <span className="min-w-0 flex-1 truncate">{c[locale]}{locale === "fa" ? <span className="text-muted"> · {c.en}</span> : null}</span>
                <span className="ltr text-xs text-muted">{c.iso}</span>
                <span className="w-8 text-end text-xs text-muted">{num(counts[c.iso] ?? 0, locale)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
