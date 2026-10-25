import { classifyShip, aisTypeText, mmsiFlag, NAV_STATUS, type ShipClass } from "@osint/schema/ais";
import type { ShipRow } from "@osint/db";

export interface ShipView {
  mmsi: number; name: string; imo: number | null; callsign: string; cls: ShipClass; typeCode: number | null; typeText: { en: string; fa: string };
  flag: { iso: string; name: string } | null; destination: string; eta: string | null; length: number | null; width: number | null; draught: number | null;
  lat: number; lon: number; sog: number | null; cog: number | null; heading: number; moored: boolean; status: string; navStatus: number | null; lastSeen: string | null;
  dest?: { code: string | null; name: string; country: string; lat: number; lon: number; km: number } | null;
}

export function shipView(r: ShipRow): ShipView {
  return {
    mmsi: r.mmsi, name: r.name ?? "", imo: r.imo, callsign: r.callsign ?? "", cls: classifyShip(r.type), typeCode: r.type, typeText: aisTypeText(r.type),
    flag: mmsiFlag(r.mmsi), destination: r.destination ?? "", eta: r.eta, length: r.length, width: r.width, draught: r.draught,
    lat: r.lat ?? 0, lon: r.lon ?? 0, sog: r.sog, cog: r.cog, heading: r.heading ?? r.cog ?? 0,
    // at anchor, moored, or not moving: drawn as a dot instead of an arrow
    moored: r.nav_status === 1 || r.nav_status === 5 || (r.sog != null && r.sog < 0.5),
    status: r.nav_status != null ? NAV_STATUS[r.nav_status] ?? "" : "", navStatus: r.nav_status, lastSeen: r.last_seen,
  };
}
