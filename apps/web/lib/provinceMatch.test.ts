import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { matchProvince } from "./provinceMatch";

const provinces = JSON.parse(readFileSync(join(__dirname, "../../../data/gazetteer/iran.json"), "utf8")).provinces as { en: string }[];
// every province name IODA uses for Iran (from its entities list)
const IODA = ["Kohgiluyeh and Buyer Ahmad", "Bushehr", "Esfahan", "Fars", "Golestan", "Mazandaran", "Semnan", "Tehran", "Yazd",
  "Chahar Mahall and Bakhtiari", "Khuzestan", "Lorestan", "Ilam", "Hormozgan", "Ardebil", "Markazi", "Qom", "Hamadan", "Zanjan",
  "Qazvin", "West Azarbaijan", "East Azarbaijan", "Kermanshah", "Gilan", "Kordestan", "South Khorasan", "Razavi Khorasan",
  "North Khorasan", "Sistan and Baluchestan", "Kerman", "Alborz"];

describe("matchProvince", () => {
  it("matches all 31 IODA provinces to a different gazetteer province each", () => {
    const hits = IODA.map((n) => matchProvince(n, provinces)?.en);
    expect(hits.filter(Boolean)).toHaveLength(31);
    expect(new Set(hits).size).toBe(31);
  });
  it("ignores placeholder regions", () => {
    expect(matchProvince("Unknown Region in Iran (Islamic Republic Of)", provinces)).toBeUndefined();
  });
});
