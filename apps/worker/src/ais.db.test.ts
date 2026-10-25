import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// fresh database per run; DB_PATH is read when @osint/db loads
process.env.DB_PATH = join(mkdtempSync(join(tmpdir(), "osint-ais-")), "test.sqlite");
const { flush } = await import("./ais");
const { shipsInBox, shipDetail, searchShips, lostSignalShips } = await import("@osint/db");

describe("ship storage", () => {
  it("merges static data and positions, keeps a track, and answers queries", () => {
    const last = new Map<number, number>();
    flush(new Map([[422000001, { mmsi: 422000001, name: "TEST ONE", imo: 9000001, type: 80 }]]), last);
    flush(new Map([[422000001, { mmsi: 422000001, pos: { lat: 26.5, lon: 56.3, sog: 11, cog: 90, heading: 92, nav: 0 } }]]), last);

    const [s] = shipsInBox(55, 25, 57, 27);
    expect(s).toMatchObject({ mmsi: 422000001, name: "TEST ONE", imo: 9000001, type: 80, lat: 26.5, sog: 11 });
    expect(shipDetail(422000001).track).toHaveLength(1);
    expect(searchShips("test one")[0].mmsi).toBe(422000001);
    expect(searchShips("9000001")[0].mmsi).toBe(422000001);
    expect(lostSignalShips()).toEqual([]); // just heard, not lost
  });
});
