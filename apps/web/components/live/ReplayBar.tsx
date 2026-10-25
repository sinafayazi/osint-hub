"use client";
import { useEffect, useRef, useState } from "react";
import { Play, Pause, Radio, History } from "lucide-react";
import type { Dict } from "@/lib/i18n";
import { num } from "@/lib/format";
import { advance } from "@/lib/replay";

const WINDOW_MS = 24 * 3_600_000, STEP_MS = 500, SLIDER_STEP_MS = 30_000;
const SPEEDS = [60, 300] as const;

/** "2026-10-20 14:32 UTC": the same Latin digits on both sites */
export const utcLabel = (t: number) => `${new Date(t).toISOString().slice(0, 16).replace("T", " ")} UTC`;

/** Time slider under the map: pick a moment in the last 24 h, play it at x60 or x300, or go back to live (null) */
export function ReplayBar({ at, onChange, t }: { at: number | null; onChange: (at: number | null) => void; t: Dict }) {
  const r = t.replay;
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(60);
  // 0 until mounted, so the server and the first client render agree
  const [now, setNow] = useState(0);
  const atRef = useRef(at);
  atRef.current = at;

  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), SLIDER_STEP_MS);
    return () => clearInterval(id);
  }, []);

  const replaying = at != null;
  useEffect(() => {
    if (!playing || !replaying) return;
    const id = setInterval(() => {
      const next = advance(atRef.current!, STEP_MS, speed, Date.now());
      onChange(next);
      if (next == null) setPlaying(false);
    }, STEP_MS);
    return () => clearInterval(id);
  }, [playing, replaying, speed, onChange]);

  const play = () => {
    // from live, play the whole window
    if (!replaying) onChange(Date.now() - WINDOW_MS);
    setPlaying(!playing || !replaying);
  };
  const live = () => { setPlaying(false); onChange(null); };
  const behind = at != null ? Math.max(0, now - at) : 0;
  const h = Math.floor(behind / 3_600_000), m = Math.floor((behind % 3_600_000) / 60_000);

  return (
    <div className="flex flex-wrap items-center gap-2 px-3 py-2 text-xs" role="group" aria-label={r.title}>
      <button onClick={play} className="btn btn-ghost !px-2 !py-1" aria-label={playing && replaying ? r.pause : r.play} title={playing && replaying ? r.pause : r.play}>
        {playing && replaying ? <Pause size={15} /> : <Play size={15} />}
      </button>
      <div role="radiogroup" aria-label={r.speed} className="flex rounded-lg border border-border bg-surface p-0.5">
        {SPEEDS.map((s) => (
          <button key={s} role="radio" aria-checked={speed === s} onClick={() => setSpeed(s)}
            className={`ltr rounded-md px-2 py-0.5 ${speed === s ? "bg-surface-2 font-medium" : "text-muted"}`}>x{num(s)}</button>
        ))}
      </div>
      <div className="flex min-w-[180px] flex-1 items-center gap-2" dir="ltr">
        <span className="shrink-0 whitespace-nowrap text-muted">−24 h</span>
        <input type="range" className="flex-1 accent-[var(--accent)]" aria-label={r.slider} disabled={!now}
          min={now - WINDOW_MS} max={now} step={SLIDER_STEP_MS} value={at ?? now}
          onChange={(e) => { const v = Number(e.target.value); onChange(v >= Date.now() - SLIDER_STEP_MS ? null : v); }} />
        <span className="shrink-0 text-muted">{r.now}</span>
      </div>
      <span className="ltr min-w-[150px] font-medium tabular-nums">
        {replaying ? <>{utcLabel(at)} <span className="text-muted">−{num(h)}:{String(m).padStart(2, "0")}</span></> : r.liveNow}
      </span>
      <button onClick={live} disabled={!replaying} aria-pressed={!replaying}
        className={`btn !px-2 !py-1 ${replaying ? "btn-primary" : "btn-ghost opacity-60"}`}>
        <Radio size={13} /> {r.live}
      </button>
      {replaying && <span className="inline-flex basis-full items-center gap-1 text-muted"><History size={12} /> {r.note}</span>}
    </div>
  );
}
