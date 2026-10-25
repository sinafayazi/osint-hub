import { cached } from "@/lib/cache";
import { snapArea } from "@/lib/area";

const MAX_FIRES = 20_000;
const SOURCE = "VIIRS_SNPP_NRT";

export async function GET(req: Request) {
  const area = snapArea(new URL(req.url).searchParams.get("bbox"));
  const key = process.env.FIRMS_MAP_KEY;
  // not an error: the layer just isn't configured (a 503 here only adds noise to the browser console)
  if (!key) return Response.json({ error: "nokey", type: "FeatureCollection", features: [] });
  try {
    const geojson = await cached(`firms:${area}`, 30 * 60_000, async () => {
      const res = await fetch(`https://firms.modaps.eosdis.nasa.gov/api/area/csv/${key}/${SOURCE}/${area}/1`, { signal: AbortSignal.timeout(30_000) });
      if (!res.ok) throw new Error(`FIRMS HTTP ${res.status}`);
      const [header, ...rows] = (await res.text()).trim().split("\n");
      const cols = header.split(",");
      const idx = (n: string) => cols.indexOf(n);
      const [lat, lon, frp, conf, date, time] = ["latitude", "longitude", "frp", "confidence", "acq_date", "acq_time"].map(idx);
      return {
        type: "FeatureCollection",
        // the strongest fires first, capped so a whole continent stays light to draw
        features: rows.map((r) => r.split(",")).sort((a, b) => Number(b[frp]) - Number(a[frp])).slice(0, MAX_FIRES).map((c) => ({
          type: "Feature",
          geometry: { type: "Point", coordinates: [Number(c[lon]), Number(c[lat])] },
          properties: { frp: Number(c[frp]) || 0, confidence: c[conf], time: `${c[date]} ${c[time]?.padStart(4, "0").replace(/(\d\d)(\d\d)/, "$1:$2")} UTC` },
        })),
      };
    });
    return Response.json(geojson, { headers: { "cache-control": "public, max-age=900" } });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 502 });
  }
}
