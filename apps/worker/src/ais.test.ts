import { describe, expect, it } from "vitest";
import { parseAis, boxes, DEFAULT_BOXES } from "./ais";

// shapes follow aisstream.io's documented message models
describe("parseAis", () => {
  it("reads a PositionReport and drops 'not available' sentinels", () => {
    const u = parseAis({
      MessageType: "PositionReport",
      MetaData: { MMSI: 422012345, ShipName: "SAMPLE STAR@@@", Latitude: 26.5, Longitude: 56.2 },
      Message: { PositionReport: { UserID: 422012345, Latitude: 26.51, Longitude: 56.21, Sog: 12.4, Cog: 360, TrueHeading: 511, NavigationalStatus: 0 } },
    });
    expect(u).toEqual({ mmsi: 422012345, name: "SAMPLE STAR", pos: { lat: 26.51, lon: 56.21, sog: 12.4, cog: null, heading: null, nav: 0 } });
  });
  it("reads ShipStaticData", () => {
    const u = parseAis({
      MessageType: "ShipStaticData", MetaData: { MMSI: 538001234 },
      Message: { ShipStaticData: { UserID: 538001234, Name: "OCEAN TEST", CallSign: "V7AB1", ImoNumber: 9123456, Type: 80, Destination: "BANDAR ABBAS",
        Dimension: { A: 200, B: 50, C: 20, D: 20 }, MaximumStaticDraught: 12.5, Eta: { Month: 10, Day: 21, Hour: 6, Minute: 30 } } },
    });
    expect(u).toMatchObject({ mmsi: 538001234, name: "OCEAN TEST", imo: 9123456, type: 80, destination: "BANDAR ABBAS", length: 250, width: 40,
      draught: 12.5, eta: "10-21 06:30 UTC", callsign: "V7AB1" });
  });
  it("ignores invalid positions and unrelated types", () => {
    expect(parseAis({ MessageType: "PositionReport", MetaData: {}, Message: { PositionReport: { UserID: 1, Latitude: 91, Longitude: 181 } } })).toBeNull();
    expect(parseAis({ MessageType: "BaseStationReport", MetaData: {}, Message: { BaseStationReport: { UserID: 1 } } })).toBeNull();
  });
});

describe("boxes", () => {
  it("uses the chokepoints by default and accepts several boxes or the whole world", () => {
    expect(boxes(undefined)).toBe(DEFAULT_BOXES);
    expect(boxes("bad")).toBe(DEFAULT_BOXES);
    expect(boxes("22,47,31,62;40,27,47,42")).toEqual([[[22, 47], [31, 62]], [[40, 27], [47, 42]]]);
    expect(boxes("world")).toEqual([[[-90, -180], [90, 180]]]);
  });
});
