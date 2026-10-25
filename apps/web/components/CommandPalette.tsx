"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import type { Locale } from "@/lib/i18n";
import type { ToolView } from "@/lib/types";
import { searchTools } from "@/lib/search";

type Item = Pick<ToolView, "id" | "name" | "category" | "tags" | "description" | "inputTypes" | "url">;

/** ⌘K / Ctrl+K: jump to any tool. Enter opens its page, ⌘/Ctrl+Enter opens the tool itself. */
export function CommandPalette({ tools, locale, placeholder }: { tools: Item[]; locale: Locale; placeholder: string }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [i, setI] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setOpen((o) => !o); }
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => { if (open) { setQ(""); setI(0); setTimeout(() => input.current?.focus(), 0); } }, [open]);

  const results = useMemo(() => (q ? searchTools(tools as ToolView[], q) : tools).slice(0, 8), [tools, q]);
  if (!open) return null;

  const go = (t: Item, external: boolean) => {
    setOpen(false);
    if (external) window.open(t.url, "_blank", "noopener");
    else router.push(`/${locale}/tools/${t.id}`);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 p-4 pt-[12vh]" onClick={() => setOpen(false)}>
      <div role="dialog" aria-modal="true" className="card w-full max-w-lg overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 border-b border-border px-3">
          <Search size={16} className="text-muted" />
          <input ref={input} value={q} placeholder={placeholder} aria-label={placeholder}
            onChange={(e) => { setQ(e.target.value); setI(0); }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); setI((x) => Math.min(x + 1, results.length - 1)); }
              if (e.key === "ArrowUp") { e.preventDefault(); setI((x) => Math.max(x - 1, 0)); }
              if (e.key === "Enter" && results[i]) go(results[i], e.metaKey || e.ctrlKey);
            }}
            className="w-full bg-transparent py-3 outline-none" />
          <kbd className="chip font-mono">esc</kbd>
        </div>
        <ul>
          {results.map((t, idx) => (
            <li key={t.id}>
              <button onMouseEnter={() => setI(idx)} onClick={() => go(t, false)}
                className={`flex w-full flex-col items-start px-3 py-2 text-start ${idx === i ? "bg-surface-2" : ""}`}>
                <span className="ltr text-sm font-medium">{t.name}</span>
                <span className="line-clamp-1 text-xs text-muted">{t.description[locale]}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
