import { allSatellites } from "@osint/db";
import { ownerIso } from "@osint/schema/satellites";

export const dynamic = "force-dynamic";

/** Every satellite we have orbits for, compact: [norad, name, category, owner ISO, tle line 1, tle line 2] */
export async function GET() {
  try {
    const rows = (await allSatellites()).map((s) => [s.norad, s.name, s.cat, ownerIso(s.owner), s.tle1, s.tle2]);
    // orbits are refreshed twice a day; an hour of browser caching is plenty
    return Response.json(rows, { headers: { "cache-control": "public, max-age=3600" } });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
}
