import { cached } from "@/lib/cache";

export const dynamic = "force-dynamic";

const FEED = { day: "all_day", week: "2.5_week", month: "4.5_month" } as const;

/** Earthquakes from USGS: everything in the last day, M2.5+ for a week, M4.5+ for a month */
export async function GET(req: Request) {
  const range = (new URL(req.url).searchParams.get("range") ?? "week") as keyof typeof FEED;
  if (!(range in FEED)) return Response.json({ error: "bad range" }, { status: 400 });
  try {
    const body = await cached(`quakes:${range}`, 5 * 60_000, async () => {
      const r = await fetch(`https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/${FEED[range]}.geojson`, { signal: AbortSignal.timeout(30_000) });
      if (!r.ok) throw new Error(`USGS HTTP ${r.status}`);
      const d = await r.json() as { features: { id: string; geometry: { coordinates: [number, number, number] }; properties: { mag: number | null; place: string; time: number; url: string; tsunami: number } }[] };
      return d.features.map((f) => ({ id: f.id, lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1], depth: f.geometry.coordinates[2],
        mag: f.properties.mag ?? 0, place: f.properties.place, time: f.properties.time, url: f.properties.url, tsunami: f.properties.tsunami === 1 }));
    });
    return Response.json(body, { headers: { "cache-control": "public, max-age=300" } });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 502 });
  }
}
