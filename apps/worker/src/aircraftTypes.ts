import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DATA_DIR } from "@osint/schema/load";

// ICAO type designators → [name, engine description (e.g. L2J, H1T), weight class]; downloaded at runtime, not committed (source repo is GPL)
const URL = "https://raw.githubusercontent.com/Mictronics/readsb-protobuf/dev/webapp/src/db/types.json";

export async function updateAircraftTypes(log = console.log) {
  const text = await (await fetch(URL, { signal: AbortSignal.timeout(60_000) })).text();
  const types = JSON.parse(text) as Record<string, [string, string, string]>;
  const n = Object.keys(types).length;
  if (n < 1000 || !Array.isArray(types.B738)) throw new Error(`unexpected aircraft type file (${n} entries)`);
  const dir = join(DATA_DIR, "aircraft");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "types.json.tmp"), text);
  renameSync(join(dir, "types.json.tmp"), join(dir, "types.json"));
  log(`aircraft types: ${n}`);
}
