// Orbit maths for the satellite layer (client-safe), on top of satellite.js (SGP4).
// straight from the pure-JS files: the package entry also loads a WebAssembly build that needs Node-only modules
// (worker_threads), which breaks the browser bundle; the package's exports map has no other way in
import { twoline2satrec } from "../node_modules/satellite.js/dist/io.js";
import { propagate, gstime } from "../node_modules/satellite.js/dist/propagation.js";
import { eciToGeodetic, eciToEcf, ecfToLookAngles, degreesLat, degreesLong } from "../node_modules/satellite.js/dist/transforms.js";
import type { SatRec } from "../node_modules/satellite.js/dist/propagation/SatRec.js";

const R = 6371; // km
export type { SatRec };
export const satrecOf = (tle1: string, tle2: string) => twoline2satrec(tle1, tle2);

/** Where the satellite is over the ground at `date`; null when the orbit can't be computed (decayed, bad elements) */
export function subpoint(rec: SatRec, date: Date): { lat: number; lon: number; altKm: number; speedKms: number } | null {
  const pv = propagate(rec, date);
  if (!pv || typeof pv.position !== "object") return null;
  const g = eciToGeodetic(pv.position, gstime(date));
  const v = pv.velocity;
  return { lat: degreesLat(g.latitude), lon: degreesLong(g.longitude), altKm: g.height, speedKms: Math.hypot(v.x, v.y, v.z) };
}

export const periodMin = (rec: SatRec) => (2 * Math.PI) / rec.no;
export const inclinationDeg = (rec: SatRec) => (rec.inclo * 180) / Math.PI;
/** Ground radius (km) of the area that can see the satellite above the horizon */
export const footprintKm = (altKm: number) => R * Math.acos(R / (R + Math.max(0, altKm)));

/** Path over the ground from `back` minutes ago to `ahead` minutes on, cut where it crosses the date line */
export function groundTrack(rec: SatRec, date: Date, back: number, ahead: number, stepMin = 1): [number, number][][] {
  const lines: [number, number][][] = [[]];
  let prev: number | null = null;
  for (let m = -back; m <= ahead; m += stepMin) {
    const p = subpoint(rec, new Date(date.getTime() + m * 60_000));
    if (!p) continue;
    if (prev != null && Math.abs(p.lon - prev) > 180) lines.push([]);
    lines[lines.length - 1].push([p.lon, p.lat]);
    prev = p.lon;
  }
  return lines.filter((l) => l.length > 1);
}

/** A circle of `radiusKm` around a point, as a closed ring of [lon, lat] */
export function circle(lat: number, lon: number, radiusKm: number, n = 72): [number, number][] {
  const d = radiusKm / R, φ1 = (lat * Math.PI) / 180, λ1 = (lon * Math.PI) / 180;
  const ring: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const θ = (i / n) * 2 * Math.PI;
    const φ2 = Math.asin(Math.sin(φ1) * Math.cos(d) + Math.cos(φ1) * Math.sin(d) * Math.cos(θ));
    const λ2 = λ1 + Math.atan2(Math.sin(θ) * Math.sin(d) * Math.cos(φ1), Math.cos(d) - Math.sin(φ1) * Math.sin(φ2));
    ring.push([(((λ2 * 180) / Math.PI + 540) % 360) - 180, (φ2 * 180) / Math.PI]);
  }
  return ring;
}

export interface Pass { start: Date; end: Date; maxEl: number; maxAt: Date }

/** Times the satellite rises above `minEl` degrees for an observer, over the next `hours` */
export function nextPasses(rec: SatRec, obs: { lat: number; lon: number }, from: Date, hours = 24, minEl = 10, stepSec = 30): Pass[] {
  const site = { latitude: (obs.lat * Math.PI) / 180, longitude: (obs.lon * Math.PI) / 180, height: 0 };
  const passes: Pass[] = [];
  let cur: Pass | null = null;
  for (let s = 0; s <= hours * 3600; s += stepSec) {
    const t = new Date(from.getTime() + s * 1000);
    const pv = propagate(rec, t);
    if (!pv || typeof pv.position !== "object") continue;
    const el = (ecfToLookAngles(site, eciToEcf(pv.position, gstime(t))).elevation * 180) / Math.PI;
    if (el >= minEl) {
      if (!cur) cur = { start: t, end: t, maxEl: el, maxAt: t };
      cur.end = t;
      if (el > cur.maxEl) { cur.maxEl = el; cur.maxAt = t; }
    } else if (cur) { passes.push(cur); cur = null; }
  }
  if (cur) passes.push(cur);
  return passes;
}
