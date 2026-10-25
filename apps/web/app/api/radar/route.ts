import { cached } from "@/lib/cache";

export const dynamic = "force-dynamic";

/** Latest RainViewer radar frame as a tile URL template (free; tiles are served by RainViewer) */
export async function GET() {
  try {
    const body = await cached("radar", 5 * 60_000, async () => {
      const r = await fetch("https://api.rainviewer.com/public/weather-maps.json", { signal: AbortSignal.timeout(20_000) });
      if (!r.ok) throw new Error(`RainViewer HTTP ${r.status}`);
      const d = await r.json() as { host: string; radar: { past: { time: number; path: string }[] } };
      const last = d.radar.past.at(-1);
      if (!last) throw new Error("no radar frame");
      // 256 px tiles, colour scheme 2 (universal blue), smoothed, with snow shown
      return { time: last.time * 1000, tiles: `${d.host}${last.path}/256/{z}/{x}/{y}/2/1_1.png` };
    });
    return Response.json(body, { headers: { "cache-control": "public, max-age=300" } });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 502 });
  }
}
