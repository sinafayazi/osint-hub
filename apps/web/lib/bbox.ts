// Client-safe map-box helpers (longitudes may cross the date line, like the DB query)

const norm = (x: number) => ((((x + 180) % 360) + 360) % 360) - 180;

/** Is the point inside the box grown by `margin` degrees on every side? */
export function inBox(lat: number, lon: number, w: number, s: number, e: number, n: number, margin = 0): boolean {
  if (lat < s - margin || lat > n + margin) return false;
  if (e - w + 2 * margin >= 360) return true;
  const a = norm(w - margin), b = norm(e + margin), x = norm(lon);
  return a <= b ? x >= a && x <= b : x >= a || x <= b;
}

/** Degrees an aircraft can travel in `seconds` at `knots` (1° of latitude ≈ 60 nm) */
export const travelDeg = (knots: number, seconds: number) => (knots * seconds) / 3600 / 60;
