// Client-safe: where something was at a past moment, from its recorded track points.

export interface TrackPoint { ts: string; lat: number; lon: number; alt?: number | null }
export interface PastPosition { lat: number; lon: number; alt: number | null; heading: number; speedKt: number }

/** How far apart two points may be and still be joined, and how long the last point is shown after it */
export interface ReplayGaps { maxGapMs: number; holdMs: number }
export const AIRCRAFT_GAPS: ReplayGaps = { maxGapMs: 10 * 60_000, holdMs: 2 * 60_000 };
export const SHIP_GAPS: ReplayGaps = { maxGapMs: 60 * 60_000, holdMs: 30 * 60_000 };

const RAD = Math.PI / 180;

/** Initial bearing from a to b, 0–360 */
export function bearing(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const y = Math.sin((b.lon - a.lon) * RAD) * Math.cos(b.lat * RAD);
  const x = Math.cos(a.lat * RAD) * Math.sin(b.lat * RAD) - Math.sin(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.cos((b.lon - a.lon) * RAD);
  return (Math.atan2(y, x) / RAD + 360) % 360;
}

/** Great-circle distance in nautical miles */
export function distanceNm(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const h = Math.sin(((b.lat - a.lat) * RAD) / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(((b.lon - a.lon) * RAD) / 2) ** 2;
  return 2 * 3440.065 * Math.asin(Math.min(1, Math.sqrt(h)));
}

function motion(a: TrackPoint, b: TrackPoint) {
  const sec = (Date.parse(b.ts) - Date.parse(a.ts)) / 1000;
  const nm = distanceNm(a, b);
  // under ~50 m the bearing is noise
  return { heading: nm < 0.03 ? null : bearing(a, b), speedKt: sec > 0 ? (nm / sec) * 3600 : 0 };
}

/**
 * Position at `t` (ms) from points sorted by time: linear between the two points around it,
 * or the last point while it is at most `holdMs` old. Null before the first point, across a gap, or after the hold.
 */
export function positionAt(points: TrackPoint[], t: number, gaps: ReplayGaps): PastPosition | null {
  let i = -1; // last point at or before t
  for (let k = 0; k < points.length && Date.parse(points[k].ts) <= t; k++) i = k;
  if (i < 0) return null;
  const a = points[i], b = points[i + 1], ta = Date.parse(a.ts);
  if (b && Date.parse(b.ts) - ta <= gaps.maxGapMs) {
    const f = (t - ta) / (Date.parse(b.ts) - ta);
    let dLon = b.lon - a.lon;
    if (dLon > 180) dLon -= 360; else if (dLon < -180) dLon += 360;
    const lon = ((((a.lon + dLon * f + 180) % 360) + 360) % 360) - 180;
    const alt = a.alt == null || b.alt == null ? (a.alt ?? b.alt ?? null) : Math.round(a.alt + (b.alt - a.alt) * f);
    const m = motion(a, b), prev = points[i - 1] ? motion(points[i - 1], a).heading : null;
    return { lat: a.lat + (b.lat - a.lat) * f, lon, alt, heading: m.heading ?? prev ?? 0, speedKt: m.speedKt };
  }
  if (t - ta > gaps.holdMs) return null;
  const m = points[i - 1] ? motion(points[i - 1], a) : { heading: null, speedKt: 0 };
  // held at its last point: no speed, so the map doesn't move it on
  return { lat: a.lat, lon: a.lon, alt: a.alt ?? null, heading: m.heading ?? 0, speedKt: 0 };
}

/** Group rows (ordered by key, then time) into one track per key */
export function groupTracks<R, K>(rows: R[], key: (r: R) => K): Map<K, R[]> {
  const out = new Map<K, R[]>();
  for (const r of rows) {
    const k = key(r), list = out.get(k);
    if (list) list.push(r); else out.set(k, [r]);
  }
  return out;
}

/** The hour key ("2026-10-20T14") the jam table uses for a moment */
export const hourOf = (t: number) => new Date(t).toISOString().slice(0, 13);

/** Next replay moment: moved on by `speed` × real time, and back to live (null) once it reaches now */
export function advance(at: number, realMs: number, speed: number, now: number): number | null {
  const next = at + realMs * speed;
  return next >= now ? null : next;
}

const TEHRAN_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tehran", year: "numeric", month: "2-digit", day: "2-digit" });
/** The date ("2026-10-20") in Iran at moment `t`: event dates from the Telegram channels are Iranian dates */
export const tehranDay = (t: number) => TEHRAN_DAY.format(t);
