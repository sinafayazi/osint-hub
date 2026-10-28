import { describe, expect, it } from "vitest";
import { parseCsv, toVerified } from "./geoconfirmed";

const CSV = '﻿Conflict;Date;Name;Faction;Origin;Latitude;Longitude;PlusCode;Description;Source;Geolocation;Equipment;EquipmentItems;Units;OrbatUnits;Id\r\n'
  + 'Ukraine;;;Russia;SAT;61.8;34.2;"9GHPR7J3+PJ Petrozavodsk, Russia";"A base";;;;;;;base-1\r\n'
  + 'Iran;2026-10-21;21 OCT 2026;Neutral;SAT;24.56;56.95;"7HPRHX73+XJ Hormuz, Iran";"Tanker ""hit"";\nsmoke";"https://x.com/a/status/1, , More information, https://news.example/x";https://maps.app.goo.gl/q;(reported);Geran-4;;;ev-1\r\n';

describe("geoconfirmed csv", () => {
  it("handles quotes, escaped quotes, separators and line breaks inside fields", () => {
    expect(parseCsv('a;"b;""c""\nd";e\nf;g')).toEqual([["a", 'b;"c"\nd', "e"], ["f", "g"]]);
  });
  it("keeps dated events only, with links and place cleaned up", () => {
    const v = toVerified(CSV);
    expect(v).toHaveLength(1);
    expect(v[0]).toMatchObject({ id: "ev-1", conflict: "Iran", date: "2026-10-21", lat: 24.56, lon: 56.95, place: "Hormuz, Iran",
      description: 'Tanker "hit";\nsmoke', sources: ["https://x.com/a/status/1", "https://news.example/x"], geolocation: "https://maps.app.goo.gl/q",
      equipment: "(reported) · Geran-4" });
  });
});
