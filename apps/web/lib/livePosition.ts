import { extrapolate } from "@osint/schema/aircraft";

// Client-safe: smooth movement between data updates, like Flightradar24.
export interface Movable { lat: number; lon: number; heading: number; speed: number | null; alt: number | "ground" | null; ageSec: number; estimated?: boolean }

const MIN_KT = 50, MAX_AHEAD_SEC = 900;

/**
 * Where the aircraft is at `now`: its reported position moved along heading and speed for the time since that position.
 * `receivedAt` is when the API answered. Estimated aircraft were already moved by the server up to that moment.
 */
export function livePosition(a: Movable, receivedAt: number, now: number): { lat: number; lon: number } {
  if (a.alt === "ground" || a.speed == null || a.speed < MIN_KT) return { lat: a.lat, lon: a.lon };
  const sec = Math.min(MAX_AHEAD_SEC, Math.max(0, (now - receivedAt) / 1000 + (a.estimated ? 0 : a.ageSec)));
  return extrapolate(a.lat, a.lon, a.heading, a.speed, sec);
}
