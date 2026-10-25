import { describe, expect, it } from "vitest";
import { inBox, travelDeg } from "./bbox";

describe("inBox", () => {
  it("checks a normal box with and without margin", () => {
    expect(inBox(26, 55, 54, 25, 56, 27)).toBe(true);
    expect(inBox(26, 57, 54, 25, 56, 27)).toBe(false);
    expect(inBox(26, 57, 54, 25, 56, 27, 1.5)).toBe(true);
  });
  it("handles boxes across the date line", () => {
    expect(inBox(10, -179, 170, 0, 190, 20)).toBe(true);
    expect(inBox(10, 0, 170, 0, 190, 20)).toBe(false);
  });
  it("accepts everything in a whole-world view", () => expect(inBox(-40, 100, -200, -90, 200, 90)).toBe(true));
  it("converts travel to degrees", () => expect(travelDeg(600, 900)).toBe(2.5)); // 15 min at 600 kt = 150 nm
});
