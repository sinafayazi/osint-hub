"use client";
import { ExternalLink, MapPin } from "lucide-react";
import type { Dict, Locale } from "@/lib/i18n";
import { EVENT_COLOR, type EventView } from "@/lib/events";
import { num } from "@/lib/format";

/** One Iran event: type, date, place, summary, how sure we are, and the original Telegram post */
export function EventCard({ e, t, locale, channelName, active, onClick }: {
  e: EventView; t: Dict; locale: Locale; channelName: string; active: boolean; onClick: () => void;
}) {
  const date = new Intl.DateTimeFormat(locale === "fa" ? "fa-IR-u-nu-latn" : "en-GB", { day: "numeric", month: "short", year: "numeric" }).format(new Date(e.date));
  return (
    <button onClick={onClick} className={`flex w-full flex-col gap-1.5 p-3 text-start hover:bg-surface-2 ${active ? "bg-surface-2" : ""}`}>
      <div className="flex items-center gap-2 text-xs">
        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: EVENT_COLOR[e.type] }} />
        <span className="font-semibold">{t.etype[e.type]}</span>
        <span className="text-muted">{date}</span>
        <span className="ms-auto inline-flex items-center gap-1 text-muted"><MapPin size={11} />
          {locale === "fa" ? e.placeFa ?? e.provinceFa ?? e.city : e.city ?? e.province ?? e.placeFa}
        </span>
      </div>
      <p className="text-sm leading-relaxed" dir="auto">{e.summary[locale]}</p>
      <div className="flex items-center gap-2 text-xs text-muted">
        <span className="chip">{t.iran.precision[e.precision]}</span>
        {e.method === "rules" && <span className="chip" title={t.iran.rulesHint}>{t.iran.rules}</span>}
        <span title={t.iran.confidence}>{num(Math.round(e.confidence * 100), locale)}%</span>
        <a href={`https://t.me/${e.channel}/${e.postId}`} target="_blank" rel="noopener noreferrer"
          onClick={(ev) => ev.stopPropagation()} className="ms-auto inline-flex items-center gap-1 text-accent hover:underline">
          {t.iran.original} · {channelName} <ExternalLink size={11} />
        </a>
      </div>
    </button>
  );
}
