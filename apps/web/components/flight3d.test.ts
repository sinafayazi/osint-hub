import { describe, expect, it } from "vitest";
import { SHAPES, exaggeration, heightOf, shapeMesh, shapeOf } from "./flight3d";

describe("aircraft models", () => {
  it.each(SHAPES)("%s: whole triangles, unit normals, about length 1", (shape) => {
    const { POSITION, NORMAL } = shapeMesh(shape).attributes;
    expect(POSITION.value.length % 9).toBe(0);
    expect(NORMAL.value.length).toBe(POSITION.value.length);
    for (let i = 0; i < NORMAL.value.length; i += 3) expect(Math.hypot(NORMAL.value[i], NORMAL.value[i + 1], NORMAL.value[i + 2])).toBeCloseTo(1, 5);
    const xs = POSITION.value.filter((_, i) => i % 3 === 0);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(0.85);
    expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(1.2);
  });

  it("picks the model by class", () => {
    expect(shapeOf("heli")).toBe("heli");
    expect(shapeOf("fighter")).toBe("fighter");
    expect(shapeOf("turboprop")).toBe("prop");
    expect(shapeOf("wide")).toBe("airliner");
  });

  const { POSITION, NORMAL } = shapeMesh("airliner").attributes;
  const p = POSITION.value, n = NORMAL.value;

  it("is whole triangles of unit normals, nose east, length 1", () => {
    expect(p.length % 9).toBe(0);
    expect(n.length).toBe(p.length);
    for (let i = 0; i < n.length; i += 3) expect(Math.hypot(n[i], n[i + 1], n[i + 2])).toBeCloseTo(1, 5);
    const xs = p.filter((_, i) => i % 3 === 0);
    expect(Math.max(...xs)).toBeCloseTo(0.5);
    expect(Math.min(...xs)).toBeCloseTo(-0.5);
  });

  it("faces point outward: the wing tip faces away from the centre line", () => {
    // the outermost vertex of the starboard (+y) wing belongs to a face whose normal is not pointing back in
    let best = 0;
    for (let i = 0; i < p.length; i += 3) if (p[i + 1] > p[best + 1]) best = i;
    const tri = best - (best % 9);
    const ny = n[tri + 1], nz = n[tri + 2];
    expect(ny >= -1e-6 || Math.abs(nz) > 0.9).toBe(true);
  });
});

describe("heights", () => {
  it("true scale when zoomed in, stretched when zoomed out, ground at 0", () => {
    expect(exaggeration(12)).toBe(1);
    expect(exaggeration(4)).toBe(25);
    expect(heightOf(10_000, 10)).toBeCloseTo(3048);
    expect(heightOf("ground", 4)).toBe(0);
    expect(heightOf(null, 4)).toBe(0);
  });
});
