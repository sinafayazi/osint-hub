import { batchChunked } from "@osint/db";
import { normPort, parseLocodeCoords } from "@osint/schema/ports";
import { parseCsv } from "./sanctions";

// UN/LOCODE code list (licence of the UN data is unclear: downloaded at runtime, not committed)
const URL = "https://raw.githubusercontent.com/datasets/un-locode/main/data/code-list.csv";

export async function updatePorts(log = console.log) {
  const res = await fetch(URL, { signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw new Error(`UN/LOCODE HTTP ${res.status}`);
  const [header, ...rows] = parseCsv(await res.text());
  const col = (n: string) => header.indexOf(n);
  const [ci, li, ni, fi, gi] = ["Country", "Location", "NameWoDiacritics", "Function", "Coordinates"].map(col);
  if ([ci, li, ni, fi, gi].includes(-1)) throw new Error(`unexpected UN/LOCODE header: ${header.join(",")}`);
  const inserts = rows.flatMap((r) => {
    // function digit 1 = port; only places with coordinates are usable on a map
    if (r[fi]?.[0] !== "1" || !r[li]) return [];
    const c = parseLocodeCoords(r[gi] ?? "");
    return c ? [{ sql: "INSERT OR REPLACE INTO ports (code, name, country, lat, lon, norm) VALUES (?, ?, ?, ?, ?, ?)",
      args: [`${r[ci]}${r[li]}`, r[ni], r[ci], c.lat, c.lon, normPort(r[ni])] }] : [];
  });
  const n = inserts.length;
  if (n < 1000) throw new Error(`only ${n} ports parsed`);
  await batchChunked(["DELETE FROM ports", ...inserts]);
  log(`ports: ${n}`);
}
