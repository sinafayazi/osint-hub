import { recentReports } from "@osint/db";

export const dynamic = "force-dynamic";

const HOURS = [6, 24, 72];

/** Fast, unverified reports from OSINT Telegram channels worldwide in the last `hours` */
export async function GET(req: Request) {
  const h = Number(new URL(req.url).searchParams.get("hours"));
  const hours = HOURS.includes(h) ? h : 24;
  try {
    const rows = (await recentReports(new Date(Date.now() - hours * 3_600_000).toISOString())).map((r) => ({
      id: `${r.channel}/${r.post_id}`, channel: r.channel, at: r.posted_at, kind: r.kind, place: r.place, country: r.country,
      lat: r.lat, lon: r.lon, precise: !!r.precise, text: r.text, url: `https://t.me/${r.channel}/${r.post_id}`,
    }));
    return Response.json(rows, { headers: { "cache-control": "public, max-age=60" } });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
}
