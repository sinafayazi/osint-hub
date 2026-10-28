import { describe, expect, it } from "vitest";
import { reportKind } from "@osint/schema/reports";
import { postReport } from "./reports";
import { countryHints, findPlace } from "./places";

describe("report kinds", () => {
  it("takes the kind named first", () => {
    expect(reportKind("Ballistic missile launched toward Haifa, interceptions reported")).toBe("missile");
    expect(reportKind("Air defense active over Isfahan after a drone was spotted")).toBe("airdefense");
    expect(reportKind("Sirens sounding in Tel Aviv")).toBe("alert");
    expect(reportKind("Good morning, here is our weekly newsletter")).toBeNull();
  });
});

describe("places", () => {
  it("prefers the town in the country the post names or flags", () => {
    expect(findPlace("Russian strike on Pokrovsk, Ukraine")?.cc).toBe("UA");
    expect(findPlace("🇺🇦 Heavy shelling of Pokrovsk")?.cc).toBe("UA");
    expect(findPlace("Explosions reported in Odessa tonight")?.cc).toBe("UA");
    expect(countryHints("Strikes in Yemen 🇾🇪")).toEqual(new Set(["YE"]));
  });
  it("reads multi-word towns, aliases, and skips words that only look like towns", () => {
    expect(findPlace("Sirens in Tel Aviv and central Israel")?.name).toBe("Tel Aviv");
    expect(findPlace("US strikes near Hodeidah port")?.cc).toBe("YE");
    expect(findPlace("BREAKING: Police say nothing happened")).toBeNull();
    expect(findPlace("Lockheed Martin and Kongsberg Defence test a missile")).toBeNull();
    expect(findPlace("In Vinnytsia, a UAV struck a shopping centre")?.name).toBe("Vinnytsia");
    expect(findPlace("Shelling in Kharkiv Oblast overnight")?.name).toBe("Kharkiv");
  });
});

describe("postReport", () => {
  it("maps a post to kind and town", () => {
    expect(postReport({ text: "BREAKING: Several explosions heard in Isfahan, Iran. Air defense active." }))
      .toMatchObject({ kind: "explosion", place: "Isfahan", country: "IR", precise: false });
  });
  it("uses coordinates written in the post", () => {
    expect(postReport({ text: "Geolocated: drone strike on a depot near Kharkiv 49.98765, 36.25432" })).toMatchObject({ kind: "drone", lat: 49.98765, lon: 36.25432, precise: true });
  });
  it("drops ads appended to posts, and skips defence-industry news", () => {
    expect(postReport({ text: "Explosions heard in Aden, Yemen 💧 Rainbet.com the #1 Non-KYC Crypto Casino & Sportsbook" })?.text).toBe("Explosions heard in Aden, Yemen");
    expect(postReport({ text: "Denmark plans to buy the Joint Strike Missile for its F-35 fleet in Aalborg" })).toBeNull();
  });
  it("skips debunks, posts with no event and posts with no known place", () => {
    expect(postReport({ text: "This video of an explosion in Beirut is fake, it is from 2020" })).toBeNull();
    expect(postReport({ text: "Our analysis of the regional balance of power, part three" })).toBeNull();
    expect(postReport({ text: "Explosions reported somewhere in the north tonight, details unclear" })).toBeNull();
  });
});
