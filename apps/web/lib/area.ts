// Client-safe.
// the area asked for is snapped outward to a 10° grid, so nearby views share one cached download
const DEFAULT_AREA = [25, 10, 75, 45];
/** A view's box widened to a 10° grid: nearby views share one download. Missing or bad input → the Middle East. */
export function snapArea(bbox: string | null): string {
  const v = bbox?.split(",").map(Number);
  const [w, s, e, n] = v && v.length === 4 && v.every(Number.isFinite) ? v : DEFAULT_AREA;
  const down = (x: number) => Math.floor(x / 10) * 10, up = (x: number) => Math.ceil(x / 10) * 10;
  return [Math.max(-180, down(w)), Math.max(-90, down(s)), Math.min(180, up(e)), Math.min(90, up(n))].join(",");
}
