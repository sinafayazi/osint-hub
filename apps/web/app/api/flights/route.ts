import { liveAircraftInBox, liveAircraftByHex } from "@osint/db";
import { search, fromRow, flightsView, BusyError, DIRECT, inBoxDirect, fromSkyService } from "@/lib/flights";
import type { LiveAircraftRow } from "@osint/db";
import { parseFilters } from "@/lib/flightFilters";
import { inBox, travelDeg } from "@/lib/bbox";

// Estimated aircraft are drawn up to 15 min ahead of their stored position, so the DB query is widened by that much
// and the result is then cut to what is actually drawn in view (plus a little, for aircraft about to fly in).
const PAD_DEG = travelDeg(600, 900);
const VIEW_MARGIN_DEG = 0.5;

// GET /api/flights?w&s&e&n[&filters]  → aircraft in view (from the worker's live table)
//     /api/flights?hex=ae5fa8          → one aircraft with its recorded path
//     /api/flights?q=callsign|reg|hex  → live search on adsb.lol (also finds aircraft outside our coverage)
export async function GET(req: Request) {
  const p = new URL(req.url).searchParams;
  try {
    if (p.get("q")) return Response.json(await search(p.get("q")!));
    const sky = !!process.env.SKY_URL;
    if (p.get("hex") && sky) {
      const { aircraft, track } = await fromSkyService<{ aircraft: LiveAircraftRow | null; track: unknown[] }>(`hex=${p.get("hex")!.replace(/[^0-9a-fA-F]/g, "").slice(0, 6)}`);
      if (!aircraft) return Response.json({ error: "not found" }, { status: 404 });
      return Response.json({ aircraft: fromRow(aircraft), track });
    }
    if (p.get("hex") && DIRECT) {
      // no stored path without the worker: the live position only
      const [aircraft] = await search(p.get("hex")!.replace(/[^0-9a-fA-F]/g, "").slice(0, 6));
      if (!aircraft) return Response.json({ error: "not found" }, { status: 404 });
      return Response.json({ aircraft, track: [] });
    }
    if (p.get("hex")) {
      const { aircraft, track } = await liveAircraftByHex(p.get("hex")!.replace(/[^0-9a-fA-F]/g, "").slice(0, 6));
      if (!aircraft) return Response.json({ error: "not found" }, { status: 404 });
      return Response.json({ aircraft: fromRow(aircraft), track });
    }
    const [w, s, e, n] = ["w", "s", "e", "n"].map((k) => Number(p.get(k)));
    if ([w, s, e, n].some((v) => !Number.isFinite(v))) return Response.json({ error: "bbox required" }, { status: 400 });
    const f = parseFilters(p);
    // fetched live, nothing is drawn ahead of its position: no padding, so zoomed-in views stay small enough for adsb.lol/adsb.fi
    const pad = DIRECT && !sky ? 0 : PAD_DEG;
    const latPad = pad, lonPad = Math.min(10, pad / Math.max(0.2, Math.cos((((s + n) / 2) * Math.PI) / 180)));
    const box = [w - lonPad, s - latPad, e + lonPad, n + latPad] as const;
    const direct = () => DIRECT ? inBoxDirect(...box) : liveAircraftInBox(...box).then((rows) => ({ list: rows.map(fromRow), militaryOnly: false }));
    // the service sleeps on free hosting and takes a while to wake: meanwhile fetch directly
    const { list, militaryOnly } = sky
      ? await fromSkyService<LiveAircraftRow[]>(`w=${box[0]}&s=${box[1]}&e=${box[2]}&n=${box[3]}`).then((rows) => ({ list: rows.map(fromRow), militaryOnly: false }), direct)
      : await direct();
    const all = list.filter((a) => inBox(a.lat, a.lon, w, s, e, n, VIEW_MARGIN_DEG));
    return Response.json({ ...flightsView(all, f), militaryOnly });
  } catch (err) {
    if (err instanceof BusyError) return Response.json({ error: "busy" }, { status: 429, headers: { "retry-after": "30" } });
    const c = (err as { cause?: { code?: string } }).cause;
    return Response.json({ error: [(err as Error).message, c?.code].filter(Boolean).join() }, { status: 502 });
  }
}
