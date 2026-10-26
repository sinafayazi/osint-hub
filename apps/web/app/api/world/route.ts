import { worldEvents } from "@osint/db";
import { gdeltKind, titleFromUrl } from "@osint/schema/world";

export const dynamic = "force-dynamic";

/** Conflict and protest events worldwide (GDELT), reported by at least `min` articles in the last `days` */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const days = [1, 3, 7].includes(Number(q.get("days"))) ? Number(q.get("days")) : 1;
  const min = Math.min(100, Math.max(1, Number(q.get("min")) || 5));
  const since = new Date(Date.now() - (days - 1) * 86_400_000).toISOString().slice(0, 10);
  try {
    // re-checked here so rows stored before a code was dropped as noise disappear at once
    const rows = (await worldEvents(since, min)).filter((e) => gdeltKind(e.code)).map((e) => {
      const urls = JSON.parse(e.urls) as string[];
      return { id: e.key, day: e.day, kind: e.kind, code: e.code, lat: e.lat, lon: e.lon, place: e.place, country: e.country,
        actors: JSON.parse(e.actors) as string[], articles: e.articles, precise: !!e.precise, lastSeen: e.last_seen,
        title: titleFromUrl(urls[0] ?? ""), links: urls.map((u) => ({ url: u, title: titleFromUrl(u) })) };
    });
    return Response.json(rows, { headers: { "cache-control": "public, max-age=120" } });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
}
