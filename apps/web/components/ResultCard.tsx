"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ExternalLink, Loader2, CheckCircle2, CircleSlash, AlertTriangle, Copy, Download, Search } from "lucide-react";
import type { Dict, Locale } from "@/lib/i18n";
import type { SourceInfo } from "@/lib/lookup/catalog";
import type { CardData, CardResponse, CardError, Text } from "@/lib/lookup/types";
import type { LookupType } from "@/lib/lookup/detect";
import { usePrefs } from "./Prefs";
import { PointMap } from "./PointMap";

type State = { status: "loading" } | CardResponse | CardError;
const val = (v: string | Text, locale: Locale) => (typeof v === "string" ? v : v[locale]);

/** One source's result; fetches itself so cards appear as each source answers. */
export function ResultCard({ info, q, t, locale, onDone, preset, index = 0 }: {
  info: SourceInfo; q: string; t: Dict; locale: Locale; onDone?: (found: boolean | null) => void; preset?: CardData; index?: number;
}) {
  const { mode } = usePrefs();
  const [state, setState] = useState<State>(preset ? { ok: true, data: preset, ms: 0 } : { status: "loading" });
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (preset) { onDone?.(preset.found); return; }
    let live = true;
    setState({ status: "loading" });
    fetch(`/api/investigate?source=${encodeURIComponent(info.id)}&q=${encodeURIComponent(q)}`)
      .then((r) => r.json()).catch(() => ({ ok: false, error: "network", ms: 0 }))
      .then((r: CardResponse | CardError) => { if (!live) return; setState(r); onDone?.(r.ok ? r.data.found : null); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [info.id, q, preset]);

  const pivotHref = (value: string, type: LookupType) => `/${locale}?q=${encodeURIComponent(value)}&type=${type}`;
  const d = "ok" in state && state.ok ? state.data : null;
  const badge = "status" in state
    ? <span className="chip"><Loader2 size={11} className="animate-spin" /> {t.inv.loading}</span>
    : !state.ok ? <span className="chip !text-warn" title={state.error}><AlertTriangle size={11} /> {t.inv.failed}</span>
    : state.data.found ? <span className="chip !text-ok"><CheckCircle2 size={11} /> {t.inv.found}</span>
    : <span className="chip"><CircleSlash size={11} /> {t.inv.nothing}</span>;

  const json = d ? JSON.stringify(d.raw ?? d, null, 2) : "";
  return (
    <article className={`card card-hover anim-in flex flex-col gap-3 p-4 ${d && !d.found ? "opacity-75" : ""}`} style={{ "--i": index } as React.CSSProperties}>
      <header className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold">{info.name[locale]}</h3>
          {mode === "guided" && <p className="text-xs text-muted">{info.what[locale]}</p>}
        </div>
        {badge}
      </header>
      {"status" in state && (
        <div className="flex flex-col gap-2" aria-hidden>
          <div className="skeleton h-4 w-4/5" /><div className="skeleton h-3 w-3/5" /><div className="skeleton h-3 w-2/3" />
        </div>
      )}
      {"ok" in state && !state.ok && mode === "expert" && <p className="font-mono text-xs text-muted">{state.error}</p>}
      {d && (
        <div className="anim-fade flex flex-col gap-3">
          <p className="text-sm leading-relaxed">{d.headline[locale]}</p>
          {d.points && d.points.length > 0 && <PointMap points={d.points} />}
          {d.images && d.images.length > 0 && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {d.images.map((im) => (
                <figure key={im.url} className="flex flex-col gap-1">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={im.url} alt={im.caption} loading="lazy" className="aspect-square w-full rounded-lg bg-surface-2 object-cover" />
                  <figcaption className="ltr text-center text-xs text-muted">{im.caption}</figcaption>
                </figure>
              ))}
            </div>
          )}
          {d.facts && d.facts.length > 0 && (
            <dl className="grid gap-x-4 gap-y-1.5 text-sm sm:grid-cols-[minmax(0,10rem)_1fr]">
              {d.facts.map((f, i) => (
                <div key={i} className="contents">
                  <dt className="text-xs text-muted sm:pt-0.5">{f.label[locale]}</dt>
                  <dd className="ltr min-w-0 break-words text-[13px] font-medium tabular-nums">
                    {f.pivot ? <Link href={pivotHref(val(f.value, locale), f.pivot)} title={t.inv.pivot} className="inline-flex items-center gap-1 text-accent hover:underline"><Search size={11} />{val(f.value, locale)}</Link> : val(f.value, locale)}
                  </dd>
                </div>
              ))}
            </dl>
          )}
          {d.items && d.items.length > 0 && (
            <ul className="flex max-h-72 flex-wrap gap-1.5 overflow-y-auto">
              {d.items.map((it, i) => {
                const inner = <>{it.image && <img src={it.image} alt="" className="h-5 w-5 rounded-full" />}<span className="ltr">{it.title}</span>{it.sub && <span className="text-muted">· {it.sub}</span>}</>;
                return (
                  <li key={i}>
                    {it.pivot ? <Link href={pivotHref(it.title, it.pivot)} className="chip !py-1 !text-[13px] hover:text-accent"><Search size={11} />{inner}</Link>
                      : it.url ? <a href={it.url} target="_blank" rel="noopener noreferrer nofollow" className="chip !py-1 !text-[13px] hover:text-accent">{inner}<ExternalLink size={10} /></a>
                      : <span className="chip !py-1 !text-[13px]">{inner}</span>}
                  </li>
                );
              })}
            </ul>
          )}
          {mode === "expert" && (
            <details className="text-xs">
              <summary className="cursor-pointer text-muted">{t.inv.raw} · {"ms" in state ? `${state.ms} ms` : ""}</summary>
              <div className="mt-2 flex gap-2">
                <button className="btn btn-ghost !px-2 !py-1 text-xs" onClick={() => { navigator.clipboard.writeText(json); setCopied(true); }}><Copy size={12} /> {copied ? t.inv.copied : t.inv.copy}</button>
                <a className="btn btn-ghost !px-2 !py-1 text-xs" download={`${info.id}-${q.slice(0, 40)}.json`} href={`data:application/json;charset=utf-8,${encodeURIComponent(json)}`}><Download size={12} /> {t.inv.download}</a>
              </div>
              <pre className="ltr mt-2 max-h-80 overflow-auto rounded-lg bg-surface-2 p-3 text-[11px]">{json}</pre>
            </details>
          )}
        </div>
      )}
    </article>
  );
}
