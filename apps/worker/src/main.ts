import { fileURLToPath } from "node:url";

// load repo-root .env if present (Node 22 built-in)
try { process.loadEnvFile(fileURLToPath(new URL("../../../.env", import.meta.url))); } catch { /* no .env */ }

import { checkAllLinks } from "./links";
import { ingestAll, resetRuleEvents } from "./ingest";
import { discoverDeep } from "./discover";
import { buildPlaces } from "./places";
import { startAisStream } from "./ais";
import { updateSanctions } from "./sanctions";
import { updateWmn } from "./wmn";
import { updateAircraftTypes } from "./aircraftTypes";
import { startSky, sweepJam, updateAircraftDb } from "./sky";
import { startSkyServer } from "./skyServer";
import { updatePorts } from "./ports";
import { updateSatellites } from "./satellites";
import { updateWorld } from "./world";

const HOUR = 3_600_000;
const INGEST_EVERY = 5 * 60_000;

async function safely(name: string, fn: () => Promise<unknown>) {
  try { await fn(); } catch (e) { console.error(`[${name}] failed:`, e); }
}

const cmd = process.argv[2];
if (cmd === "links") await checkAllLinks();
else if (cmd === "ingest") await ingestAll();
else if (cmd === "discover") await discoverDeep();
else if (cmd === "places") await buildPlaces();
else if (cmd === "sanctions") await updateSanctions();
else if (cmd === "wmn") await updateWmn();
else if (cmd === "aircraft-types") await updateAircraftTypes();
else if (cmd === "aircraft-db") await updateAircraftDb();
else if (cmd === "sky") startSky();
else if (cmd === "jam") await sweepJam();
else if (cmd === "sky-server") {
  startSkyServer();
  // with Turso set, the always-on service also reads Telegram (fast reports, discovery); next run starts after this one ends
  if (process.env.TURSO_DATABASE_URL) {
    const loop = async () => { await safely("ingest", () => ingestAll()); setTimeout(loop, Number(process.env.INGEST_EVERY_MIN ?? 5) * 60_000); };
    void loop();
  }
}
else if (cmd === "ports") await updatePorts();
else if (cmd === "satellites") await updateSatellites();
else if (cmd === "world") await updateWorld();
else if (cmd === "ais") {
  if (!process.env.AISSTREAM_API_KEY) { console.error("Set AISSTREAM_API_KEY in .env (free at aisstream.io)"); process.exit(1); }
  startAisStream(process.env.AISSTREAM_API_KEY);
}
else if (cmd === "reextract") { console.log(`reset ${await resetRuleEvents()} keyword-matched posts`); await ingestAll(); }
else {
  // long-running mode: ingest every 5 min, link check daily
  console.log("worker started");
  if (process.env.AISSTREAM_API_KEY) startAisStream(process.env.AISSTREAM_API_KEY);
  else console.log("ais: AISSTREAM_API_KEY not set, ship tracking off");
  await safely("ingest", ingestAll);
  await safely("links", checkAllLinks);
  setInterval(() => safely("ingest", ingestAll), INGEST_EVERY);
  setInterval(() => safely("links", checkAllLinks), 24 * HOUR);
  await safely("sanctions", updateSanctions);
  setInterval(() => safely("sanctions", updateSanctions), 24 * HOUR);
  setInterval(() => safely("wmn", updateWmn), 7 * 24 * HOUR);
  await safely("aircraft-types", updateAircraftTypes);
  await safely("aircraft-db", updateAircraftDb);
  setInterval(() => safely("aircraft-db", updateAircraftDb), 7 * 24 * HOUR);
  startSky();
  await safely("ports", updatePorts);
  setInterval(() => safely("ports", updatePorts), 30 * 24 * HOUR);
  await safely("satellites", updateSatellites);
  setInterval(() => safely("satellites", updateSatellites), 12 * HOUR);
  await safely("world", updateWorld);
  setInterval(() => safely("world", updateWorld), 15 * 60_000);
  setInterval(() => safely("aircraft-types", updateAircraftTypes), 7 * 24 * HOUR);
}
