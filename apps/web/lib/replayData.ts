import "server-only";
import { aircraftTrackBetween, aircraftMeta, shipTrackBetween, shipsByMmsi } from "@osint/db";
import { fromRow, type Aircraft } from "./flights";
import { shipView, type ShipView } from "./ships";
import { withDestination, loadPorts } from "./portIndex";
import { inBox } from "./bbox";
import { positionAt, groupTracks, AIRCRAFT_GAPS, SHIP_GAPS } from "./replay";

const iso = (t: number) => new Date(t).toISOString();
// points just outside the view still matter: the aircraft may have been inside it at that moment
const PAD_DEG = 1, VIEW_MARGIN_DEG = 0.5;

/** Every aircraft in the box at moment `t`, placed between its recorded track points */
export async function aircraftAt(t: number, w: number, s: number, e: number, n: number): Promise<Aircraft[]> {
  const rows = await aircraftTrackBetween(iso(t - AIRCRAFT_GAPS.maxGapMs), iso(t + AIRCRAFT_GAPS.maxGapMs), w - PAD_DEG, s - PAD_DEG, e + PAD_DEG, n + PAD_DEG);
  const placed = [...groupTracks(rows, (r) => r.hex)].flatMap(([hex, track]) => {
    const p = positionAt(track, t, AIRCRAFT_GAPS);
    return p && inBox(p.lat, p.lon, w, s, e, n, VIEW_MARGIN_DEG) ? [{ hex, p, first: track[0].ts }] : [];
  });
  const meta = new Map((await aircraftMeta(placed.map((x) => x.hex))).map((m) => [m.hex, m]));
  const now = new Date().toISOString();
  return placed.map(({ hex, p, first }) => {
    const m = meta.get(hex);
    // the track stores 0 for aircraft on the ground
    const onGround = p.alt === 0 && p.speedKt < 60;
    return fromRow({
      hex, callsign: m?.callsign ?? null, reg: m?.reg ?? null, type: m?.type ?? null, mil: m?.mil ?? 0, country: m?.country ?? null,
      lat: p.lat, lon: p.lon, alt: onGround ? null : p.alt, on_ground: onGround ? 1 : 0, gs: Math.round(p.speedKt), track: Math.round(p.heading), vrate: null,
      // today's squawk says nothing about that moment, so past emergencies aren't guessed
      squawk: null, category: m?.category ?? null, extra: null, source: m?.source ?? "track",
      // "seen now" so nothing treats the position as old or estimates it forward
      seen_at: now, first_seen: first,
    });
  });
}

/** Every ship in the box at moment `t`, placed between its recorded track points */
export async function shipsAt(t: number, w: number, s: number, e: number, n: number): Promise<ShipView[]> {
  const rows = await shipTrackBetween(iso(t - SHIP_GAPS.maxGapMs), iso(t + SHIP_GAPS.maxGapMs), w - PAD_DEG, s - PAD_DEG, e + PAD_DEG, n + PAD_DEG);
  const placed = new Map([...groupTracks(rows, (r) => r.mmsi)].flatMap(([mmsi, track]) => {
    const p = positionAt(track, t, SHIP_GAPS);
    return p && inBox(p.lat, p.lon, w, s, e, n, VIEW_MARGIN_DEG) ? [[mmsi, p] as const] : [];
  }));
  await loadPorts();
  return (await shipsByMmsi([...placed.keys()])).map((r) => {
    const p = placed.get(r.mmsi)!, kt = Math.round(p.speedKt * 10) / 10;
    return withDestination(shipView({ ...r, lat: p.lat, lon: p.lon, sog: kt, cog: p.heading, heading: p.heading, nav_status: kt < 0.5 ? r.nav_status : null, last_seen: iso(t) }));
  });
}
