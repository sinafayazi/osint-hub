import { describe, it, expect } from "vitest";
import { checkAlerts, jamAlerts, outageAlerts, emergencyAlerts, watchAlerts, EMPTY_STATE, FORGET_MS, type Alert } from "./alerts";

const plane = (hex: string, extra: Partial<{ emergency: boolean; squawk: string; callsign: string }> = {}) =>
  ({ hex, callsign: "", reg: "", lat: 30, lon: 50, emergency: false, ...extra });
const T = 1_800_000_000_000;

describe("checkAlerts", () => {
  const em = emergencyAlerts([plane("abc123", { emergency: true, squawk: "7700", callsign: "IRA700" })]);

  it("announces an emergency once, not on every poll", () => {
    const first = checkAlerts(EMPTY_STATE, em, ["emergency"], T);
    expect(first.fresh.map((a) => a.label)).toEqual(["IRA700"]);
    const again = checkAlerts(first.state, em, ["emergency"], T + 60_000);
    expect(again.fresh).toEqual([]);
  });

  it("announces it again after it was gone for a while", () => {
    const first = checkAlerts(EMPTY_STATE, em, ["emergency"], T);
    expect(checkAlerts(first.state, em, ["emergency"], T + FORGET_MS.emergency + 1).fresh).toHaveLength(1);
    // still there all along: keeps being "seen", so no repeat
    let s = first.state;
    for (let i = 1; i <= 120; i++) s = checkAlerts(s, em, ["emergency"], T + i * 60_000).state;
    expect(checkAlerts(s, em, ["emergency"], T + 121 * 60_000).fresh).toEqual([]);
  });

  it("a different squawk is a new alert", () => {
    const first = checkAlerts(EMPTY_STATE, em, ["emergency"], T);
    const changed = emergencyAlerts([plane("abc123", { emergency: true, squawk: "7500" })]);
    expect(checkAlerts(first.state, changed, ["emergency"], T + 1000).fresh).toHaveLength(1);
  });

  it("jamming and outages start from what is already going on", () => {
    const jam = jamAlerts([{ cell: "33,35.5", total: 20, pct: 40 }]);
    const first = checkAlerts(EMPTY_STATE, jam, ["jam"], T);
    expect(first.fresh).toEqual([]);
    expect(first.state.primed).toEqual(["jam"]);
    const next = jamAlerts([{ cell: "33,35.5", total: 20, pct: 40 }, { cell: "26,56", total: 8, pct: 25 }]);
    expect(checkAlerts(first.state, next, ["jam"], T + 60_000).fresh.map((a) => a.key)).toEqual(["jam:26,56"]);
  });

  it("ignores kinds that were not checked, and keeps their state", () => {
    const first = checkAlerts(EMPTY_STATE, em, ["emergency"], T);
    const r = checkAlerts(first.state, [...em, ...watchAlerts([plane("def456")], ["def456"])], ["watch"], T + 1000);
    expect(r.fresh.map((a) => a.kind)).toEqual(["watch"]);
    expect(Object.keys(r.state.seen).sort()).toEqual(["emergency:abc123:7700", "watch:def456"]);
  });

  it("does not announce the same key twice in one poll", () => {
    const dup: Alert[] = [...em, ...em];
    expect(checkAlerts(EMPTY_STATE, dup, ["emergency"], T).fresh).toHaveLength(1);
  });
});

describe("alert sources", () => {
  it("only heavy jamming with enough aircraft inside the Middle East", () => {
    const keys = jamAlerts([
      { cell: "33,35.5", total: 20, pct: 40 },   // Lebanon: yes
      { cell: "26,56", total: 4, pct: 50 },      // too few aircraft
      { cell: "29,48", total: 30, pct: 9 },      // under 10 %
      { cell: "59.5,30", total: 30, pct: 60 },   // Baltic: anywhere in the world counts
    ]).map((a) => a.key);
    expect(keys).toEqual(["jam:33,35.5", "jam:59.5,30"]);
  });

  it("outages with events, in the page's language", () => {
    const a = outageAlerts([
      { iso: "IR", lat: 32, lon: 54, events: 2 },
      { iso: "LT", lat: 55, lon: 24, events: 0 },
    ], (iso) => (iso === "IR" ? "ایران" : iso));
    expect(a.map((x) => [x.key, x.label, x.value])).toEqual([["outage:IR", "ایران", 2]]);
  });

  it("watched and emergency aircraft", () => {
    expect(watchAlerts([plane("aaa111"), plane("bbb222")], ["bbb222"]).map((a) => a.label)).toEqual(["BBB222"]);
    expect(emergencyAlerts([plane("aaa111"), plane("bbb222", { emergency: true })]).map((a) => a.key)).toEqual(["emergency:bbb222:"]);
  });
});
