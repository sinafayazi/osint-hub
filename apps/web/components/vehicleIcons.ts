"use client";
import type { Map as MlMap } from "maplibre-gl";
import type { AircraftClass } from "@osint/schema/aircraft";
import type { ShipClass } from "@osint/schema/ais";

// Top-down silhouettes, nose/bow pointing up. Drawn as single-colour (SDF) map images,
// so one image per class can be tinted by altitude, military, emergency or selection at render time.
const W = 64;
const mirror = (pts: string) => {
  const p = pts.trim().split(/\s+/).map((xy) => xy.split(",").map(Number));
  return [...p, ...[...p].reverse().map(([x, y]) => [W - x, y])].map(([x, y]) => `${x},${y}`).join(" ");
};
const poly = (half: string) => `<polygon points="${mirror(half)}"/>`;

export const AIRCRAFT_SVG: Record<AircraftClass, string> = {
  narrow: poly("32,3 34,6 34,22 58,36 58,40 34,34 34,50 43,57 43,60 32,57"),
  wide: poly("32,2 35,6 35,20 62,36 62,41 35,33 35,50 46,58 46,61 32,57") + `<rect x="13" y="30" width="3" height="7" rx="1"/><rect x="48" y="30" width="3" height="7" rx="1"/>`,
  bizjet: poly("32,6 34,9 34,30 52,40 52,43 34,39 34,48 37,48 37,53 44,58 44,60 32,58"),
  fighter: poly("32,1 34,10 35,24 56,46 56,50 36,48 37,54 44,60 44,62 32,59"),
  tanker: poly("32,2 35,6 35,20 62,36 62,41 35,33 35,50 46,58 46,61 32,57") + `<rect x="10" y="31" width="3" height="6" rx="1"/><rect x="18" y="27" width="3" height="6" rx="1"/><rect x="43" y="27" width="3" height="6" rx="1"/><rect x="51" y="31" width="3" height="6" rx="1"/><rect x="31" y="56" width="2" height="8"/>`,
  transport: poly("32,4 36,8 36,22 62,24 62,29 36,29 36,52 46,52 46,56 32,58") + `<rect x="14" y="17" width="4" height="7" rx="1.5"/><rect x="22" y="17" width="4" height="7" rx="1.5"/><rect x="38" y="17" width="4" height="7" rx="1.5"/><rect x="46" y="17" width="4" height="7" rx="1.5"/>`,
  awacs: poly("32,3 34,6 34,22 58,36 58,40 34,34 34,50 43,57 43,60 32,57") + `<circle cx="32" cy="40" r="9"/>`,
  drone: poly("32,14 34,17 34,30 63,31 63,34 34,35 34,46 44,54 43,56 32,51"),
  heli: `<circle cx="32" cy="26" r="21" fill="none" stroke="#000" stroke-width="3"/>` + poly("32,14 36,18 36,34 33,38 33,58 38,58 38,61 32,61"),
  turboprop: poly("32,6 34,9 34,24 60,26 60,31 34,31 34,50 42,52 42,55 32,56") + `<rect x="17" y="19" width="4" height="9" rx="1.5"/><rect x="43" y="19" width="4" height="9" rx="1.5"/>`,
  light: poly("32,10 34,13 34,24 56,25 56,30 34,30 34,48 41,49 41,52 32,53") + `<rect x="27" y="8" width="10" height="2" rx="1"/>`,
  ground: `<rect x="24" y="24" width="16" height="16" rx="3"/>`,
};

// white shapes become cut-outs (deck lines, bridges, markings)
const cut = (body: string) => `<g fill="#fff">${body}</g>`;
export const SHIP_SVG: Record<ShipClass, string> = {
  tanker: poly("32,2 37,12 38,60") + cut(`<rect x="27" y="50" width="10" height="6"/><rect x="31.5" y="12" width="1" height="36"/>`),
  cargo: poly("32,2 37,12 38,60") + cut(`<rect x="28" y="16" width="8" height="1.5"/><rect x="28" y="24" width="8" height="1.5"/><rect x="28" y="32" width="8" height="1.5"/><rect x="28" y="40" width="8" height="1.5"/>`),
  passenger: poly("32,4 37,12 38,58 36,61") + cut(`<rect x="29" y="14" width="6" height="40" rx="2"/>`),
  highspeed: `<path d="M24 6 L28 6 L28 58 L24 58 Z M36 6 L40 6 L40 58 L36 58 Z M24 30 H40 V40 H24 Z"/>`,
  military: poly("32,1 36,14 37,50 35,61") + cut(`<rect x="29" y="24" width="6" height="16"/>`),
  law: poly("32,6 36,16 36,54 35,59") + cut(`<rect x="27" y="30" width="10" height="3"/>`),
  sar: poly("32,8 36,18 36,54 35,58") + cut(`<rect x="31" y="26" width="2" height="12"/><rect x="26" y="31" width="12" height="2"/>`),
  tug: poly("32,18 37,26 38,48 35,52"),
  pilot: poly("32,16 35,24 35,48 34,51"),
  fishing: poly("32,14 36,22 36,50 34,52") + `<rect x="31" y="6" width="2" height="12"/>`,
  sailing: poly("32,14 35,22 35,52 33,54") + `<polygon points="32,6 44,40 32,40"/>`,
  pleasure: poly("32,20 35,26 35,46 33,48"),
  special: poly("32,6 37,14 37,56 35,59") + `<rect x="31" y="10" width="2" height="18" transform="rotate(30 32 19)"/>`,
  other: poly("32,8 36,16 36,56 34,58"),
};

async function toImage(svgBody: string): Promise<ImageData> {
  const size = W * 2; // pixelRatio 2 for crisp icons
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${W}" width="${size}" height="${size}"><g fill="#000">${svgBody}</g></svg>`;
  const img = new Image(size, size);
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await img.decode();
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  g.drawImage(img, 0, 0);
  // white details (windows, deck lines) become holes: SDF only keeps the shape's alpha
  const d = g.getImageData(0, 0, size, size);
  for (let i = 0; i < d.data.length; i += 4) if (d.data[i] > 128) d.data[i + 3] = 0;
  return d;
}

const MOORED = `<circle cx="32" cy="32" r="9"/>`;
/** SVG body for a map image id ("ac-heli", "sh-tanker", "sh-moored"), or undefined if it isn't ours */
function svgFor(id: string): string | undefined {
  if (id === "sh-moored") return MOORED;
  if (id.startsWith("ac-")) return AIRCRAFT_SVG[id.slice(3) as AircraftClass];
  if (id.startsWith("sh-")) return SHIP_SVG[id.slice(3) as ShipClass];
}

async function addIcon(map: MlMap, id: string) {
  const svg = svgFor(id);
  if (!svg) return;
  const img = await toImage(svg);
  if (!map.hasImage(id)) map.addImage(id, img, { sdf: true, pixelRatio: 2 });
}

/** Add every silhouette to the map once (async; resolves when ready to use in layers) */
export async function loadVehicleIcons(map: MlMap, kinds: ("aircraft" | "ship")[]) {
  const ids = [
    ...(kinds.includes("aircraft") ? Object.keys(AIRCRAFT_SVG).map((k) => `ac-${k}`) : []),
    ...(kinds.includes("ship") ? [...Object.keys(SHIP_SVG).map((k) => `sh-${k}`), "sh-moored"] : []),
  ];
  await Promise.all(ids.map((id) => addIcon(map, id)));
}

/** A basemap swap drops custom images; recreate ours when the map asks for them */
export function restoreVehicleIconsOnDemand(map: MlMap) {
  map.on("styleimagemissing", (e: { id: string }) => { void addIcon(map, e.id); });
}

/** Same silhouette as a small inline <svg> for legends and panels */
export function iconSvg(body: string, color: string, size = 18) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${size}" height="${size}"><g fill="${color}">${body.replaceAll('fill="#fff"', 'fill="var(--surface)"').replaceAll('stroke="#000"', `stroke="${color}"`)}</g></svg>`;
}
