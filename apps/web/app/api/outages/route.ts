import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DATA_DIR } from "@osint/schema/load";
import { cached } from "@/lib/cache";
import { matchProvince } from "@/lib/provinceMatch";
import { iodaSummary as summary } from "@/lib/ioda";

export const dynamic = "force-dynamic";

const read = (f: string) => JSON.parse(readFileSync(join(DATA_DIR, "gazetteer", f), "utf8"));
const provinces = read("iran.json").provinces as { en: string; fa: string; lat: number; lon: number }[];
const centres = read("countries.json").centres as Record<string, [number, number]>;
/**
 * Internet outages worldwide from IODA (Georgia Tech): a score per country over the last `hours`,
 * and, for `country`, per region inside it (placed on the map where we know the region's position: Iran's provinces).
 */
export async function GET(req: Request) {
  const p = new URL(req.url).searchParams;
  const hours = [6, 24, 168].includes(Number(p.get("hours"))) ? Number(p.get("hours")) : 24;
  const country = /^[A-Z]{2}$/.test(p.get("country") ?? "") ? p.get("country")! : null;
  try {
    const body = await cached(`ioda:${hours}:${country ?? ""}`, 5 * 60_000, async () => {
      const until = Math.floor(Date.now() / 1000), from = until - hours * 3600;
      const [countries, regions] = await Promise.all([
        summary("entityType=country", from, until),
        country ? summary(`entityType=region&relatedTo=country/${country}`, from, until) : Promise.resolve([]),
      ]);
      return {
        hours,
        countries: countries.flatMap((c) => {
          const at = centres[c.entity.code];
          return at ? [{ iso: c.entity.code, name: c.entity.name, lat: at[0], lon: at[1], score: Math.round(c.scores.overall), events: c.event_cnt }] : [];
        }),
        focus: country ? {
          iso: country,
          regions: regions.filter((r) => !/^\[Invalid|^Unknown Region/.test(r.entity.name)).map((r) => {
            const g = country === "IR" ? matchProvince(r.entity.name, provinces) : undefined;
            return { code: r.entity.code, name: r.entity.name, fa: g?.fa ?? null, lat: g?.lat ?? null, lon: g?.lon ?? null, score: Math.round(r.scores.overall), events: r.event_cnt };
          }),
        } : null,
      };
    });
    return Response.json(body, { headers: { "cache-control": "public, max-age=300" } });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 502 });
  }
}
