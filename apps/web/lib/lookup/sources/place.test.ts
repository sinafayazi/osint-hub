import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const { parseCoords, tileOf } = await import("./place");

describe("place helpers", () => {
  it("parses coordinates and rejects impossible ones", () => {
    expect(parseCoords("35.6892, 51.3890")).toEqual({ lat: 35.6892, lon: 51.389 });
    expect(parseCoords("95, 10")).toBeNull();
    expect(parseCoords("Tehran")).toBeNull();
  });
  it("finds the map tile for a point", () => {
    expect(tileOf(0, 0, 1)).toEqual({ x: 1, y: 1, z: 1 });
    expect(tileOf(35.6892, 51.389, 8)).toEqual({ x: 164, y: 100, z: 8 }); // y = 100.8 → row 100
  });
});
