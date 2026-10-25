import "server-only";
import { allPorts } from "@osint/db";
import { matchPort, distanceKm, type Port } from "@osint/schema/ports";
import type { ShipView } from "./ships";

// UN/LOCODE ports from the worker, indexed once per hour
let index: { byCode: Map<string, Port>; byName: Map<string, Port>; at: number } | undefined;
function ports() {
  if (!index || Date.now() - index.at > 3_600_000) {
    const byCode = new Map<string, Port>(), byName = new Map<string, Port>();
    try {
      for (const p of allPorts()) {
        const port = { code: p.code, name: p.name, country: p.country, lat: p.lat, lon: p.lon };
        byCode.set(p.code, port);
        // first port with a given name wins (names repeat across countries)
        if (!byName.has(p.norm)) byName.set(p.norm, port);
      }
    } catch { /* ports not imported yet: the built-in Gulf list still works */ }
    index = { byCode, byName, at: Date.now() };
  }
  return index;
}

/** Attach the matched destination port and the distance to it */
export function withDestination(v: ShipView): ShipView {
  const p = matchPort(v.destination, ports());
  return { ...v, dest: p ? { ...p, km: Math.round(distanceKm(v, p)) } : null };
}
