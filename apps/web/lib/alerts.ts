// Client-safe: which alerts are new, so the same thing isn't announced again on every poll.

export const ALERT_KINDS = ["watch", "emergency", "jam", "outage"] as const;
export type AlertKind = (typeof ALERT_KINDS)[number];

export interface Alert {
  key: string; kind: AlertKind;
  /** aircraft callsign/registration/hex, jam cell, or province name */
  label: string;
  /** squawk code, jam percentage or outage events; shown in the message */
  value?: string | number;
  lat?: number; lon?: number;
  /** aircraft hex, to select it on the map */
  hex?: string;
}

export interface AlertState {
  /** alert key → when it was last observed */
  seen: Record<string, number>;
  /** kinds whose first check is done; jamming and outages start from what is already going on */
  primed: AlertKind[];
}
export const EMPTY_STATE: AlertState = { seen: {}, primed: [] };

// an alert comes back only after its subject was gone for this long
export const FORGET_MS: Record<AlertKind, number> = { watch: 3_600_000, emergency: 3_600_000, jam: 6 * 3_600_000, outage: 6 * 3_600_000 };
// these are announced only when they start, not for what is already there when alerts are switched on
const BASELINE: AlertKind[] = ["jam", "outage"];

const kindOf = (key: string) => key.slice(0, key.indexOf(":")) as AlertKind;

/**
 * Compare what the latest poll found (`found`, for the kinds in `checked`) with what was seen before.
 * Returns the alerts to announce and the state to store.
 */
export function checkAlerts(state: AlertState, found: Alert[], checked: AlertKind[], now: number): { fresh: Alert[]; state: AlertState } {
  const seen: Record<string, number> = {};
  for (const [k, at] of Object.entries(state.seen)) if (now - at <= (FORGET_MS[kindOf(k)] ?? 0)) seen[k] = at;
  const fresh: Alert[] = [];
  for (const a of found) {
    if (!checked.includes(a.kind)) continue;
    const quiet = BASELINE.includes(a.kind) && !state.primed.includes(a.kind);
    if (!(a.key in seen) && !quiet && !fresh.some((f) => f.key === a.key)) fresh.push(a);
    seen[a.key] = now;
  }
  return { fresh, state: { seen, primed: [...new Set([...state.primed, ...checked.filter((k) => BASELINE.includes(k))])] } };
}

// the same bar as the map's "heavy" band, with enough aircraft to trust it
const HEAVY_JAM_PCT = 10, HEAVY_JAM_MIN_AIRCRAFT = 5;

/** Map cells anywhere in the world with heavy GPS jamming */
export function jamAlerts(cells: { cell: string; total: number; pct: number }[]): Alert[] {
  return cells.flatMap((c) => {
    const [lat, lon] = c.cell.split(",").map(Number);
    if (c.pct < HEAVY_JAM_PCT || c.total < HEAVY_JAM_MIN_AIRCRAFT) return [];
    return [{ key: `jam:${c.cell}`, kind: "jam" as const, label: `${lat}°, ${lon}°`, value: c.pct, lat: lat + 0.25, lon: lon + 0.25 }];
  });
}

/** Countries where IODA saw an internet outage event */
export function outageAlerts(countries: { iso: string; lat: number; lon: number; events: number }[], name: (iso: string) => string): Alert[] {
  return countries.filter((c) => c.events > 0)
    .map((c) => ({ key: `outage:${c.iso}`, kind: "outage" as const, label: name(c.iso), value: c.events, lat: c.lat, lon: c.lon }));
}

type Plane = { hex: string; callsign: string; reg: string; lat: number; lon: number; emergency: boolean };
const planeLabel = (p: Plane) => p.callsign || p.reg || p.hex.toUpperCase();

/** Aircraft squawking an emergency; the key includes the squawk so a change from 7600 to 7700 is announced */
export function emergencyAlerts(planes: (Plane & { squawk?: string })[]): Alert[] {
  return planes.filter((p) => p.emergency).map((p) => ({
    key: `emergency:${p.hex}:${p.squawk ?? ""}`, kind: "emergency" as const, label: planeLabel(p), value: p.squawk, lat: p.lat, lon: p.lon, hex: p.hex,
  }));
}

/** Watched aircraft that are in the air (seen by our sources) */
export function watchAlerts(planes: Plane[], watch: string[]): Alert[] {
  return planes.filter((p) => watch.includes(p.hex))
    .map((p) => ({ key: `watch:${p.hex}`, kind: "watch" as const, label: planeLabel(p), lat: p.lat, lon: p.lon, hex: p.hex }));
}
