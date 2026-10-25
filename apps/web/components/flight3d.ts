// 3D view: aircraft as low-poly models at their real altitude, with drop lines and the selected one's path in the air.
// Loaded only when the user switches to 3D (deck.gl is large).
import { MapboxOverlay } from "@deck.gl/mapbox";
import { LineLayer, PathLayer } from "@deck.gl/layers";
import { SimpleMeshLayer } from "@deck.gl/mesh-layers";

export { MapboxOverlay };

type V = [number, number, number];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

type P2 = [number, number][];
type Place = (u: number, v: number, w: number) => V;

/**
 * Builds a flat-shaded mesh, nose along +x, length about 1, z up. Every face is turned to point away from the
 * centre of its part, so lighting is right without hand-ordering vertices.
 */
function builder() {
  const pos: number[] = [], nrm: number[] = [];
  const tri = (a: V, b: V, c: V, centre: V) => {
    let n = cross(sub(b, a), sub(c, a));
    const len = Math.hypot(...n);
    if (len < 1e-9) return; // degenerate (cone tip)
    n = n.map((x) => x / len) as V;
    const mid: V = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];
    if (dot(n, sub(mid, centre)) < 0) { n = n.map((x) => -x) as V; [b, c] = [c, b]; }
    pos.push(...a, ...b, ...c); nrm.push(...n, ...n, ...n);
  };
  const quad = (a: V, b: V, c: V, d: V, centre: V) => { tri(a, b, c, centre); tri(a, c, d, centre); };
  const SIDES = 12;
  return {
    /** a round body along x through (y, z): rings of [x, radius], closed at the back */
    tube(rings: P2, y = 0, z = 0) {
      const ring = (x: number, r: number) => Array.from({ length: SIDES }, (_, i): V =>
        [x, y + r * Math.cos((i / SIDES) * 2 * Math.PI), z + r * Math.sin((i / SIDES) * 2 * Math.PI)]);
      for (let k = 0; k < rings.length - 1; k++) {
        const A = ring(...rings[k]), B = ring(...rings[k + 1]);
        const centre: V = [(rings[k][0] + rings[k + 1][0]) / 2, y, z];
        for (let i = 0; i < SIDES; i++) quad(A[i], A[(i + 1) % SIDES], B[(i + 1) % SIDES], B[i], centre);
      }
      const end = ring(...rings[rings.length - 1]);
      for (let i = 1; i < SIDES - 1; i++) tri(end[0], end[i], end[i + 1], [rings[rings.length - 1][0] - 1, y, z]);
    },
    /** a flat convex polygon in (u, v), extruded to thickness t along w; `place` puts it in the model */
    slab(pts: P2, t: number, place: Place) {
      const top = pts.map(([u, v]) => place(u, v, t / 2)), bot = pts.map(([u, v]) => place(u, v, -t / 2));
      const centre = place(pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length, 0);
      for (let i = 1; i < pts.length - 1; i++) { tri(top[0], top[i], top[i + 1], centre); tri(bot[0], bot[i], bot[i + 1], centre); }
      for (let i = 0; i < pts.length; i++) { const j = (i + 1) % pts.length; quad(top[i], top[j], bot[j], bot[i], centre); }
    },
    /** the same surface on both sides: polygon in x/y (y outward), raised by dz */
    pair(pts: P2, t: number, dz = 0) {
      this.slab(pts, t, (u, v, w) => [u, v, w + dz]);
      this.slab(pts, t, (u, v, w) => [u, -v, w + dz]);
    },
    /** an upright surface: polygon in x/z, at side offset dy */
    fin(pts: P2, t: number, dy = 0) { this.slab(pts, t, (u, v, w) => [u, w + dy, v]); },
    mesh() {
      return { attributes: { POSITION: { value: new Float32Array(pos), size: 3 }, NORMAL: { value: new Float32Array(nrm), size: 3 } } };
    },
  };
}
type Builder = ReturnType<typeof builder>;
const disc = (cx: number, cy: number, r: number, n = 12): P2 =>
  Array.from({ length: n }, (_, i) => [cx + r * Math.cos((i / n) * 2 * Math.PI), cy + r * Math.sin((i / n) * 2 * Math.PI)]);
/** a thin blade from the centre outwards at angle a (radians), in a plane's own (u, v) */
const blade = (len: number, width: number, a: number): P2 => {
  const c = Math.cos(a), s = Math.sin(a), w = width / 2;
  return [[-w * s, w * c], [len * c - w * s, len * s + w * c], [len * c + w * s, len * s - w * c], [w * s, -w * c]];
};

function airliner(b: Builder) {
  b.tube([[0.5, 0], [0.47, 0.03], [0.42, 0.055], [0.34, 0.066], [-0.26, 0.066], [-0.4, 0.04], [-0.5, 0.01]]);
  const engine: P2 = [[0.15, 0.018], [0.14, 0.032], [0.02, 0.032], [-0.02, 0.02]];
  b.tube(engine, 0.17, -0.05); b.tube(engine, -0.17, -0.05);
  b.pair([[0.12, 0.04], [-0.13, 0.5], [-0.22, 0.5], [-0.09, 0.04]], 0.018, -0.01);
  b.pair([[-0.34, 0.02], [-0.44, 0.19], [-0.49, 0.19], [-0.47, 0.02]], 0.012, 0.02);
  b.fin([[-0.3, 0.04], [-0.45, 0.23], [-0.5, 0.23], [-0.49, 0.03]], 0.012);
}

const BUILD = {
  airliner,
  // radar dome on a pylon above the fuselage
  awacs(b: Builder) {
    airliner(b);
    b.slab(disc(-0.12, 0, 0.14), 0.035, (u, v, w) => [u, v, w + 0.15]);
    b.fin([[-0.06, 0.05], [-0.06, 0.14], [-0.14, 0.14], [-0.14, 0.05]], 0.02);
  },
  // cabin, tail boom, four-blade main rotor, tail rotor, skids
  heli(b: Builder) {
    b.tube([[0.42, 0], [0.4, 0.06], [0.32, 0.1], [0.12, 0.11], [-0.02, 0.08], [-0.08, 0.04]]);
    b.tube([[-0.05, 0.035], [-0.46, 0.015], [-0.48, 0.01]], 0, 0.03);
    b.fin([[-0.4, 0.03], [-0.46, 0.17], [-0.5, 0.17], [-0.49, 0.02]], 0.012);
    b.pair([[-0.38, 0], [-0.39, 0.08], [-0.43, 0.08], [-0.43, 0]], 0.008, 0.03);
    b.fin([[0.06, 0.09], [0.06, 0.15], [0.0, 0.15], [0.0, 0.09]], 0.03);
    for (let k = 0; k < 4; k++) b.slab(blade(0.48, 0.035, Math.PI / 4 + (k * Math.PI) / 2), 0.008, (u, v, w) => [u + 0.03, v, w + 0.155]);
    for (let k = 0; k < 2; k++) b.slab(blade(0.08, 0.018, (k * Math.PI)), 0.006, (u, v, w) => [u - 0.46, w + 0.025, v + 0.13]);
    for (const k of [-1, 1]) {
      b.tube([[0.26, 0.008], [-0.12, 0.008]], 0.08 * k, -0.13);
      for (const x of [0.16, -0.02]) b.fin([[x + 0.01, -0.13], [x + 0.01, -0.07], [x - 0.01, -0.07], [x - 0.01, -0.13]], 0.01, 0.075 * k);
    }
  },
  // slim body, canopy, big delta wings
  fighter(b: Builder) {
    b.tube([[0.5, 0], [0.4, 0.03], [0.25, 0.045], [-0.45, 0.045], [-0.5, 0.035]]);
    b.tube([[0.33, 0], [0.3, 0.025], [0.18, 0.025], [0.12, 0]], 0, 0.035);
    b.pair([[0.12, 0.04], [-0.3, 0.34], [-0.38, 0.34], [-0.36, 0.04]], 0.012);
    b.pair([[-0.36, 0.04], [-0.47, 0.17], [-0.5, 0.17], [-0.5, 0.04]], 0.01);
    b.fin([[-0.25, 0.04], [-0.43, 0.22], [-0.48, 0.22], [-0.47, 0.04]], 0.012);
  },
  // long straight wings, V-tail, pusher propeller
  drone(b: Builder) {
    b.tube([[0.5, 0], [0.45, 0.05], [0.3, 0.06], [-0.3, 0.04], [-0.45, 0.02]]);
    b.pair([[0.06, 0.04], [0.02, 0.75], [-0.04, 0.75], [-0.06, 0.04]], 0.012);
    const up = Math.PI / 5;
    for (const k of [-1, 1]) b.slab([[-0.33, 0], [-0.42, 0.2], [-0.46, 0.2], [-0.45, 0]], 0.01,
      (u, v, w) => [u, k * v * Math.cos(up), v * Math.sin(up) + w]);
    b.slab(blade(0.12, 0.025, Math.PI / 2), 0.01, (u, v, w) => [w - 0.47, u, v]);
    b.slab(blade(0.12, 0.025, -Math.PI / 2), 0.01, (u, v, w) => [w - 0.47, u, v]);
  },
  // high straight wing and a nose propeller
  prop(b: Builder) {
    b.tube([[0.48, 0], [0.47, 0.04], [0.38, 0.065], [0.1, 0.07], [-0.45, 0.025], [-0.5, 0.01]]);
    b.pair([[0.2, 0.05], [0.17, 0.55], [0.05, 0.55], [0.04, 0.05]], 0.016, 0.06);
    b.pair([[-0.36, 0.02], [-0.38, 0.18], [-0.47, 0.18], [-0.48, 0.02]], 0.01);
    b.fin([[-0.32, 0.04], [-0.44, 0.2], [-0.5, 0.2], [-0.49, 0.03]], 0.012);
    for (const a of [Math.PI / 2, -Math.PI / 2]) b.slab(blade(0.18, 0.03, a), 0.01, (u, v, w) => [w + 0.5, u, v]);
  },
} satisfies Record<string, (b: Builder) => void>;

export type Shape = keyof typeof BUILD;
export const SHAPES = Object.keys(BUILD) as Shape[];
export const shapeOf = (cls: string): Shape =>
  cls === "heli" ? "heli" : cls === "fighter" ? "fighter" : cls === "drone" ? "drone" : cls === "awacs" ? "awacs"
    : cls === "light" || cls === "turboprop" ? "prop" : "airliner";

export function shapeMesh(shape: Shape) {
  const b = builder();
  BUILD[shape](b);
  return b.mesh();
}

/** Altitude stretch so aircraft are visibly apart when zoomed out; true scale from zoom 9 in */
export const exaggeration = (zoom: number) => Math.min(25, Math.max(1, 2 ** (9 - zoom)));
/** Height in metres to draw an altitude in feet at this zoom */
export const heightOf = (altFt: number | "ground" | null, zoom: number) =>
  typeof altFt === "number" ? altFt * 0.3048 * exaggeration(zoom) : 0;
/** Model length in metres: about 30 px on screen, never smaller than a real airliner */
export const modelMetres = (zoom: number, lat: number) =>
  Math.max(60, (30 * 40_075_016.686 * Math.cos((lat * Math.PI) / 180)) / (512 * 2 ** zoom));

export const rgb = (hex: string, a = 255): [number, number, number, number] =>
  [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16), a];

export interface Plane3D { hex: string; cls: string; lon: number; lat: number; alt: number | "ground" | null; heading: number; color: string; scale: number; faded: boolean }
export interface Segment3D { from: { lon: number; lat: number; alt: number | null }; to: { lon: number; lat: number; alt: number | null }; color: string }

const meshes = new Map<Shape, ReturnType<typeof shapeMesh>>();

export function layers3d({ planes, trail, ahead, zoom, lat }: {
  planes: Plane3D[]; trail: Segment3D[]; ahead: { lon: number; lat: number; alt: number | "ground" | null }[]; zoom: number; lat: number;
}) {
  const byShape = new Map<Shape, Plane3D[]>();
  for (const p of planes) {
    const k = shapeOf(p.cls);
    if (!byShape.has(k)) byShape.set(k, []);
    byShape.get(k)!.push(p);
  }
  const h = (alt: number | "ground" | null) => heightOf(alt, zoom);
  return [
    // a thin line from the ground up to each aircraft makes the height readable
    new LineLayer<Plane3D>({
      id: "drop", data: planes, getSourcePosition: (p) => [p.lon, p.lat, 0], getTargetPosition: (p) => [p.lon, p.lat, h(p.alt)],
      getColor: (p) => rgb(p.color, 70), getWidth: 1, updateTriggers: { getTargetPosition: zoom },
    }),
    new PathLayer<Segment3D>({
      id: "trail3d", data: trail, getPath: (s) => [[s.from.lon, s.from.lat, h(s.from.alt)], [s.to.lon, s.to.lat, h(s.to.alt)]],
      getColor: (s) => rgb(s.color, 230), getWidth: 3, widthUnits: "pixels", updateTriggers: { getPath: zoom },
    }),
    new PathLayer({
      id: "ahead3d", data: ahead.length > 1 ? [ahead] : [], getPath: (pts: typeof ahead) => pts.map((p): [number, number, number] => [p.lon, p.lat, h(p.alt)]),
      getColor: rgb("#facc15", 140), getWidth: 2, widthUnits: "pixels", updateTriggers: { getPath: zoom },
    }),
    // one layer per model shape: helicopters, fighters, drones… each get their own model
    ...SHAPES.map((shape) => {
      if (!meshes.has(shape)) meshes.set(shape, shapeMesh(shape));
      return new SimpleMeshLayer<Plane3D>({
        id: `planes3d-${shape}`, data: byShape.get(shape) ?? [], mesh: meshes.get(shape)!, pickable: true, sizeScale: modelMetres(zoom, lat),
        getPosition: (p) => [p.lon, p.lat, h(p.alt)],
        // the model's nose points east; heading is clockwise from north
        getOrientation: (p) => [0, 90 - p.heading, 0],
        getScale: (p) => [p.scale, p.scale, p.scale],
        getColor: (p) => rgb(p.color, p.faded ? 110 : 255),
        // strong diffuse light and a highlight so the body reads as solid, not a flat silhouette
        material: { ambient: 0.3, diffuse: 0.75, shininess: 48, specularColor: [255, 255, 255] },
        updateTriggers: { getPosition: zoom },
      });
    }),
  ];
}
