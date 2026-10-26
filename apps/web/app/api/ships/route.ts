import { shipsInBox, searchShips, lostSignalShips } from "@osint/db";
import { shipView } from "@/lib/ships";
import { withDestination, loadPorts } from "@/lib/portIndex";

// GET /api/ships?w&s&e&n | ?q=name|mmsi|imo | ?lost=1
export async function GET(req: Request) {
  const p = new URL(req.url).searchParams;
  try {
    await loadPorts();
    if (p.get("q")) return Response.json((await searchShips(p.get("q")!.slice(0, 60))).filter((r) => r.lat != null).map((r) => withDestination(shipView(r))));
    if (p.get("lost")) return Response.json((await lostSignalShips()).map((r) => withDestination(shipView(r))));
    const [w, s, e, n] = ["w", "s", "e", "n"].map((k) => Number(p.get(k)));
    if ([w, s, e, n].some((v) => !Number.isFinite(v))) return Response.json({ error: "bbox required" }, { status: 400 });
    return Response.json((await shipsInBox(w, s, e, n)).map((r) => withDestination(shipView(r))));
  } catch (err) {
    return Response.json({ error: (err as Error).message }, { status: 500 });
  }
}
