import { jamCells } from "@osint/db";
import { JAM_CELL_DEG } from "@osint/schema/aircraft";

export const dynamic = "force-dynamic";
// fewer aircraft than this in a cell is too little to call it jamming
const MIN_AIRCRAFT = 5;

/**
 * GPS interference grid: share of aircraft per cell whose GPS accuracy was degraded in the last `hours`,
 * or, with ?at=2026-10-20T14 (replay), in that one hour.
 */
export async function GET(req: Request) {
  const p = new URL(req.url).searchParams;
  const at = /^\d{4}-\d{2}-\d{2}T\d{2}$/.test(p.get("at") ?? "") ? p.get("at")! : null;
  const hours = Math.min(48, Math.max(1, Number(p.get("hours")) || 6));
  const since = at ?? new Date(Date.now() - (hours - 1) * 3_600_000).toISOString().slice(0, 13);
  try {
    const features = (await jamCells(since, at ?? undefined)).filter((c) => c.total >= MIN_AIRCRAFT).map((c) => {
      const [s, w] = c.cell.split(",").map(Number), n = s + JAM_CELL_DEG, e = w + JAM_CELL_DEG;
      return {
        type: "Feature" as const,
        geometry: { type: "Polygon" as const, coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] },
        properties: { cell: c.cell, total: c.total, bad: c.bad, pct: Math.round((100 * c.bad) / c.total) },
      };
    });
    return Response.json({ type: "FeatureCollection", features }, { headers: { "cache-control": "public, max-age=60" } });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
}
