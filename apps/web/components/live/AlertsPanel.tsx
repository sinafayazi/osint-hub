"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Map as MlMap } from "maplibre-gl";
import { Bell, BellOff, BellRing } from "lucide-react";
import { squawkMeaning } from "@osint/schema/aircraft";
import type { Dict, Locale } from "@/lib/i18n";
import { fmt, num } from "@/lib/format";
import { countryName } from "@/lib/countries";
import {
  ALERT_KINDS, EMPTY_STATE, checkAlerts, emergencyAlerts, jamAlerts, outageAlerts, watchAlerts,
  type Alert, type AlertKind, type AlertState,
} from "@/lib/alerts";

const POLL_MS = 60_000, MAX_WATCH = 20, MAX_RECENT = 20;
const KEY = { on: "osint.alerts.on", kinds: "osint.alerts.kinds", state: "osint.alerts.state", recent: "osint.alerts.recent", watch: "osint.flights.watch" };

function read<T>(key: string, fallback: T): T {
  try { const v = localStorage.getItem(key); return v ? (JSON.parse(v) as T) : fallback; } catch { return fallback; }
}
function write(key: string, v: unknown) {
  try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* storage blocked */ }
}
const getJson = (url: string) => fetch(url).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))));

type Recent = Alert & { at: number };

/**
 * Opt-in browser notifications for a watched aircraft appearing, an emergency squawk in view,
 * new heavy GPS jamming and new internet outages anywhere in the world.
 * Polls the same APIs as the layers, whether or not those layers are switched on.
 */
export function AlertsPanel({ map, t, locale, onPick }: {
  map: MlMap | null; t: Dict; locale: Locale; onPick: (a: Alert) => void;
}) {
  const r = t.alerts;
  const [on, setOn] = useState(false);
  const [kinds, setKinds] = useState<AlertKind[]>([...ALERT_KINDS]);
  const [recent, setRecent] = useState<Recent[]>([]);
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">("default");
  const pick = useRef(onPick);
  pick.current = onPick;

  useEffect(() => {
    setOn(read(KEY.on, false));
    setKinds(read(KEY.kinds, [...ALERT_KINDS]));
    setRecent(read(KEY.recent, []));
    setPermission("Notification" in window ? Notification.permission : "unsupported");
  }, []);

  const text = useCallback((a: Alert): { title: string; body: string } => {
    switch (a.kind) {
      case "watch": return { title: r.watchTitle, body: fmt(r.watchBody, { label: a.label }) };
      case "emergency": {
        const meaning = a.value ? squawkMeaning(String(a.value))?.[locale] : null;
        return { title: r.emergencyTitle, body: fmt(r.emergencyBody, { label: a.label, code: a.value ? `${a.value}${meaning ? ` · ${meaning}` : ""}` : "—" }) };
      }
      case "jam": return { title: r.jamTitle, body: fmt(r.jamBody, { pct: num(Number(a.value)), label: a.label }) };
      case "outage": return { title: r.outageTitle, body: fmt(r.outageBody, { label: a.label, n: num(Number(a.value)) }) };
    }
  }, [r, locale]);

  const notify = useCallback((a: Alert) => {
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    const { title, body } = text(a);
    const n = new Notification(title, { body, tag: a.key, lang: locale, dir: locale === "fa" ? "rtl" : "ltr" });
    n.onclick = () => { window.focus(); pick.current(a); n.close(); };
  }, [text, locale]);

  const poll = useCallback(async () => {
    const found: Alert[] = [], checked: AlertKind[] = [];
    const tasks: Promise<void>[] = [];
    if (kinds.includes("watch")) tasks.push((async () => {
      const watch = read<string[]>(KEY.watch, []).slice(0, MAX_WATCH);
      // 404 means not in the air; anything else failing means we don't know, so the kind isn't checked
      const answers = await Promise.all(watch.map((hex) => fetch(`/api/flights?hex=${hex}`).then(async (x) => (x.ok ? (await x.json()).aircraft : x.status === 404 ? null : Promise.reject()))));
      found.push(...watchAlerts(answers.filter(Boolean), watch));
      checked.push("watch");
    })());
    if (kinds.includes("emergency") && map) tasks.push((async () => {
      const b = map.getBounds();
      const body = await getJson(`/api/flights?w=${b.getWest()}&s=${b.getSouth()}&e=${b.getEast()}&n=${b.getNorth()}&emergency=1&hide=`);
      // the list has no squawk code; the few emergency aircraft are looked up one by one
      const planes = await Promise.all((body.aircraft as { hex: string }[]).slice(0, 10).map((p) =>
        getJson(`/api/flights?hex=${p.hex}`).then((d) => d.aircraft).catch(() => ({ ...p, squawk: undefined }))));
      found.push(...emergencyAlerts(planes));
      checked.push("emergency");
    })());
    if (kinds.includes("jam")) tasks.push(getJson("/api/jamming?hours=1").then((d) => {
      found.push(...jamAlerts((d.features as { properties: { cell: string; total: number; pct: number } }[]).map((f) => f.properties)));
      checked.push("jam");
    }));
    if (kinds.includes("outage")) tasks.push(getJson("/api/outages?hours=6").then((d) => {
      found.push(...outageAlerts(d.countries, (iso) => countryName(iso, locale)));
      checked.push("outage");
    }));
    await Promise.allSettled(tasks);
    const result = checkAlerts(read<AlertState>(KEY.state, EMPTY_STATE), found, checked, Date.now());
    write(KEY.state, result.state);
    if (!result.fresh.length) return;
    for (const a of result.fresh) notify(a);
    setRecent((prev) => {
      const next = [...result.fresh.map((a) => ({ ...a, at: Date.now() })), ...prev].slice(0, MAX_RECENT);
      write(KEY.recent, next);
      return next;
    });
  }, [kinds, map, locale, notify]);

  useEffect(() => {
    if (!on) return;
    poll();
    const id = setInterval(poll, POLL_MS);
    return () => clearInterval(id);
  }, [on, poll]);

  const toggle = async () => {
    const next = !on;
    if (next && "Notification" in window && Notification.permission === "default") setPermission(await Notification.requestPermission());
    setOn(next);
    write(KEY.on, next);
  };
  const toggleKind = (k: AlertKind) => {
    const next = kinds.includes(k) ? kinds.filter((x) => x !== k) : [...kinds, k];
    setKinds(next);
    write(KEY.kinds, next);
  };
  const test = () => {
    const a: Alert = { key: `test:${Date.now()}`, kind: "emergency", label: "TEST123", value: "7700" };
    notify(a);
    setRecent((prev) => [{ ...a, at: Date.now() }, ...prev].slice(0, MAX_RECENT));
  };

  return (
    <section className="card overflow-hidden">
      <h2 className="flex items-center gap-2 border-b border-border px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted">
        {on ? <BellRing size={13} className="text-accent" /> : <Bell size={13} />} <span className="flex-1">{r.title}</span>
        <button onClick={toggle} aria-pressed={on} className={`btn !px-2 !py-0.5 text-xs normal-case ${on ? "btn-primary" : "btn-ghost"}`}>{on ? r.on : r.off}</button>
      </h2>
      <div className="flex flex-col gap-2 p-3 text-sm">
        {!on && <p className="text-xs text-muted">{r.intro}</p>}
        {on && (
          <>
            {ALERT_KINDS.map((k) => (
              <label key={k} className="flex cursor-pointer items-center gap-2 text-xs">
                <input type="checkbox" checked={kinds.includes(k)} onChange={() => toggleKind(k)} className="accent-[var(--accent)]" /> {r.kinds[k]}
              </label>
            ))}
            {permission === "denied" && <p className="flex items-center gap-1 text-xs text-warn"><BellOff size={12} /> {r.denied}</p>}
            {permission === "unsupported" && <p className="text-xs text-warn">{r.unsupported}</p>}
            <button onClick={test} className="self-start text-xs text-accent hover:underline">{r.test}</button>
          </>
        )}
        {recent.length > 0 && (
          <ul className="flex max-h-48 flex-col gap-1 overflow-y-auto border-t border-border pt-2 text-xs">
            {recent.map((a) => {
              const { title, body } = text(a);
              return (
                <li key={`${a.key}@${a.at}`}>
                  <button onClick={() => onPick(a)} disabled={a.lat == null && !a.hex} className="w-full text-start hover:text-accent">
                    <span className="ltr me-1 text-muted tabular-nums">{new Date(a.at).toISOString().slice(11, 16)}</span>
                    <span className="font-medium">{title}</span> · {body}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
