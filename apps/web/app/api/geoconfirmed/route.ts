import { cached } from "@/lib/cache";
import { toVerified } from "@/lib/geoconfirmed";

export const dynamic = "force-dynamic";

const DAYS = [7, 30, 90];
// GeoConfirmed asks API users to identify themselves and not poll faster than the data changes (minutes)
const UA = "osint-hub/1.0 (+https://github.com/sinafayazi/osint-hub)";

/** Events geolocated and verified by GeoConfirmed volunteers, every public conflict, last `days` days */
export async function GET(req: Request) {
  const days = DAYS.includes(Number(new URL(req.url).searchParams.get("days"))) ? Number(new URL(req.url).searchParams.get("days")) : 30;
  const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  try {
    const body = await cached(`geoconfirmed:${days}`, 30 * 60_000, async () => {
      const r = await fetch(`https://geoconfirmed.org/api/Map/export/csv?start=${day(Date.now() - days * 86_400_000)}&end=${day(Date.now() + 86_400_000)}`,
        { headers: { "user-agent": UA }, signal: AbortSignal.timeout(45_000) });
      if (!r.ok) throw new Error(`GeoConfirmed HTTP ${r.status}`);
      return toVerified(await r.text());
    });
    return Response.json(body, { headers: { "cache-control": "public, max-age=600, s-maxage=1800" } });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 502 });
  }
}
