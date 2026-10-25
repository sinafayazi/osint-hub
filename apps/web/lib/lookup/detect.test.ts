import { describe, expect, it } from "vitest";
import { detectType, cryptoChain, hostOf, normalizeInput } from "./detect";

describe("detectType", () => {
  it.each([
    ["name@example.com", "email"], ["+98 912 123 4567", "phone"], ["۰۹۱۲۱۲۳۴۵۶۷", "phone"], ["bellingcat.com", "domain"],
    ["https://www.bellingcat.com/", "domain"], ["8.8.8.8", "ip"], ["2001:4860:4860::8888", "ip"],
    ["bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh", "crypto"], ["0xde0b295669a9fd93d5f28d9ec85e40f4cb697bae", "crypto"],
    ["TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE", "crypto"], ["35.6892, 51.3890", "place"], ["t.me/VahidOnline", "telegram"],
    ["Ali Khamenei", "name"], ["علی رضایی", "name"], ["johndoe_92", "username"],
    ["https://www.bbc.com/persian/articles/c1234", "url"], ["#MahsaAmini", "topic"], ["drone strike in Isfahan last night", "topic"],
    ['"Natanz enrichment"', "topic"], ["EP-ICD", "aircraft"], ["icao 4b1805", "aircraft"], ["MMSI 422012345", "ship"], ["IMO 9321483", "ship"],
  ])("%s → %s", (q, t) => expect(detectType(q)).toBe(t));
});

describe("helpers", () => {
  it("normalizes Persian digits", () => expect(normalizeInput(" ۰۹۱۲ ")).toBe("0912"));
  it("finds the chain", () => {
    expect(cryptoChain("0xde0b295669a9fd93d5f28d9ec85e40f4cb697bae")).toBe("eth");
    expect(cryptoChain("TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE")).toBe("tron");
  });
  it("extracts the host", () => expect(hostOf("https://www.Example.com/a?b")).toBe("example.com"));
});
