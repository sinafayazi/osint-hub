import "server-only";
import { cached } from "./cache";

const IODA = "https://api.ioda.inetintel.cc.gatech.edu/v2";
type Summary = { data: { scores: { overall: number }; event_cnt: number; entity: { code: string; name: string } }[] };

/** IODA (Georgia Tech) outage summary: one row per country or region with an outage score */
export async function iodaSummary(qs: string, from: number, until: number): Promise<Summary["data"]> {
  const r = await fetch(`${IODA}/outages/summary?${qs}&from=${from}&until=${until}&limit=500`, { signal: AbortSignal.timeout(30_000) });
  if (!r.ok) throw new Error(`IODA HTTP ${r.status}`);
  return ((await r.json()) as Summary).data ?? [];
}

/** Countries with an internet outage in the last day (shared 5-minute cache) */
export const countriesOffline = () => cached("ioda:home", 5 * 60_000, async () => {
  const until = Math.floor(Date.now() / 1000);
  return (await iodaSummary("entityType=country", until - 86_400, until)).map((c) => c.entity.code);
});
