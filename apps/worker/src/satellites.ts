import { replaceSatellites, satellitesFetched, type SatelliteRow } from "@osint/db";
import { SAT_GROUPS, ownerOf, parseTle, satCategory, type Tle } from "@osint/schema/satellites";
import { parseCsv } from "./sanctions";

// CelesTrak asks that the same data is fetched at most once every 2 hours; we refresh twice a day
const GP = (group: string) => `https://celestrak.org/NORAD/elements/gp.php?GROUP=${group}&FORMAT=tle`;
const SATCAT = "https://celestrak.org/pub/satcat.csv";
const SATNOGS = "https://db.satnogs.org/api/tle/?format=json";
const UA = { "user-agent": "osint-hub (satellite layer; refreshes twice a day)" };

async function text(url: string) {
  const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw new Error(`${new URL(url).host} HTTP ${res.status}`);
  return res.text();
}

/** NORAD id → owner code, from the satellite catalogue (only objects still in orbit) */
async function owners(): Promise<Map<number, string>> {
  const [header, ...rows] = parseCsv(await text(SATCAT));
  const [id, owner, decay] = ["NORAD_CAT_ID", "OWNER", "DECAY_DATE"].map((n) => header.indexOf(n));
  if (id < 0 || owner < 0) throw new Error(`unexpected SATCAT header: ${header.join(",")}`);
  return new Map(rows.filter((r) => !r[decay]).map((r) => [Number(r[id]), r[owner]]));
}

export async function updateSatellites(log = console.log) {
  // a restarted worker must not download again: CelesTrak blocks repeat downloads for hours
  const last = await satellitesFetched();
  if (last && Date.now() - Date.parse(last.at) < (last.source === "celestrak" ? 6 : 2) * 3600_000) return log(`satellites: fresh (${last.source}, ${last.at})`);
  let tles: Tle[], source = "celestrak";
  const groups = new Map<number, Set<string>>();
  try {
    tles = parseTle(await text(GP("active")));
    for (const [g] of SAT_GROUPS) {
      for (const t of parseTle(await text(GP(g)))) (groups.get(t.norad) ?? groups.set(t.norad, new Set()).get(t.norad)!).add(g);
    }
  } catch (e) {
    // CelesTrak blocks for a while after too many downloads; SatNOGS has fewer satellites but no key and no block
    log(`satellites: CelesTrak failed (${(e as Error).message}), using SatNOGS`);
    const rows = JSON.parse(await text(SATNOGS)) as { tle0: string; tle1: string; tle2: string }[];
    tles = parseTle(rows.map((r) => `${r.tle0}\n${r.tle1}\n${r.tle2}`).join("\n"));
    source = "satnogs";
  }
  let own = new Map<number, string>();
  try { own = await owners(); } catch (e) { log(`satellites: no owners (${(e as Error).message})`); }

  const seen = new Set<number>();
  const rows: SatelliteRow[] = [];
  for (const t of tles) {
    if (seen.has(t.norad)) continue; // SatNOGS lists some objects twice
    seen.add(t.norad);
    rows.push({ ...t, cat: satCategory(t.name, groups.get(t.norad) ?? new Set()), owner: ownerOf(own.get(t.norad), t.name), source });
  }
  if (rows.length < 500) throw new Error(`only ${rows.length} satellites parsed`);
  await replaceSatellites(rows);
  log(`satellites: ${rows.length} from ${source}`);
}
