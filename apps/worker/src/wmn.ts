import { writeFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import { DATA_DIR } from "@osint/schema/load";

const URL = "https://raw.githubusercontent.com/WebBreacher/WhatsMyName/main/wmn-data.json";

/** Refresh the bundled WhatsMyName list; keep the old file unless the new one looks complete */
export async function updateWmn(log = console.log) {
  const text = await (await fetch(URL, { signal: AbortSignal.timeout(60_000) })).text();
  const sites = JSON.parse(text)?.sites;
  if (!Array.isArray(sites) || sites.length < 300) throw new Error(`unexpected WhatsMyName file (${sites?.length} sites)`);
  const file = join(DATA_DIR, "wmn/wmn-data.json");
  writeFileSync(`${file}.tmp`, text);
  renameSync(`${file}.tmp`, file);
  log(`wmn: ${sites.length} sites (restart the web app to load them)`);
}
