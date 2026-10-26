import { flightsView } from "@/lib/flights";
import { parseFilters } from "@/lib/flightFilters";
import { aircraftAt, shipsAt } from "@/lib/replayData";

export const dynamic = "force-dynamic";
// the worker keeps aircraft tracks for 24 h and ship tracks for 48 h
const KEEP_MS = { aircraft: 24 * 3_600_000, ships: 48 * 3_600_000 };

// GET /api/replay?kind=aircraft&t=<ms>&w&s&e&n[&flight filters] → aircraft in view at that moment, same shape as /api/flights
//     /api/replay?kind=ships&t=<ms>&w&s&e&n                    → ships in view at that moment, same shape as /api/ships
export async function GET(req: Request) {
  const p = new URL(req.url).searchParams;
  const kind = p.get("kind");
  if (kind !== "aircraft" && kind !== "ships") return Response.json({ error: "kind must be aircraft or ships" }, { status: 400 });
  const t = Number(p.get("t"));
  if (!Number.isFinite(t) || t > Date.now() || t < Date.now() - KEEP_MS[kind]) return Response.json({ error: "t out of range" }, { status: 400 });
  const [w, s, e, n] = ["w", "s", "e", "n"].map((k) => Number(p.get(k)));
  if ([w, s, e, n].some((v) => !Number.isFinite(v))) return Response.json({ error: "bbox required" }, { status: 400 });
  try {
    return Response.json(kind === "aircraft" ? flightsView(await aircraftAt(t, w, s, e, n), parseFilters(p)) : await shipsAt(t, w, s, e, n));
  } catch (err) {
    return Response.json({ error: (err as Error).message }, { status: 500 });
  }
}
