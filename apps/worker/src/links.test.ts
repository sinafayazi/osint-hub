import { describe, expect, it } from "vitest";
import { isAlive } from "./links";

describe("isAlive", () => {
  it("treats bot walls as alive", () => {
    for (const s of [200, 301, 400, 401, 403, 429, 464]) expect(isAlive(s)).toBe(true);
  });
  it("treats missing pages and server errors as failures", () => {
    for (const s of [404, 410, 500, 502, 503]) expect(isAlive(s)).toBe(false);
  });
});
