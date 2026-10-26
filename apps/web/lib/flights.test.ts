import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { circleCentres } = await import("./flights");

describe("circleCentres", () => {
  it("covers a region with 5° grid cells", () => {
    expect(circleCentres(45, 25, 55, 35)).toEqual([[27.5, 47.5], [27.5, 52.5], [32.5, 47.5], [32.5, 52.5]]);
  });
  it("wraps across the date line", () => {
    expect(circleCentres(178, 0, 182, 4)).toEqual([[2.5, 177.5], [2.5, -177.5]]);
  });
  it("gives up on views needing more than 16 circles", () => {
    expect(circleCentres(20, 10, 65, 45)).toBeNull();
    expect(circleCentres(-180, -80, 180, 80)).toBeNull();
  });
});
