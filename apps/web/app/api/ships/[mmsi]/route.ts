import { shipDetail } from "@osint/db";
import { shipView } from "@/lib/ships";
import { withDestination, loadPorts } from "@/lib/portIndex";

export async function GET(_req: Request, { params }: { params: Promise<{ mmsi: string }> }) {
  const mmsi = Number((await params).mmsi);
  if (!Number.isInteger(mmsi)) return Response.json({ error: "bad mmsi" }, { status: 400 });
  const [{ ship, track }] = await Promise.all([shipDetail(mmsi), loadPorts()]);
  if (!ship) return Response.json({ error: "not found" }, { status: 404 });
  return Response.json({ ship: withDestination(shipView(ship)), track });
}
