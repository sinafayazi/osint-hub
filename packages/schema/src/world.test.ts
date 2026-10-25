import { describe, expect, it } from "vitest";
import { gdeltKind, parseGdelt, titleFromUrl } from "./world";

const row = (o: Record<number, string>) => Array.from({ length: 61 }, (_, i) => o[i] ?? "");

describe("world events (GDELT)", () => {
  it("maps CAMEO codes to kinds", () => {
    expect(gdeltKind("195")).toBe("airstrike");
    expect(gdeltKind("1952")).toBe("airstrike");
    expect(gdeltKind("193")).toBe("clash");
    expect(gdeltKind("1831")).toBe("bombing");
    expect(gdeltKind("186")).toBe("assassination");
    expect(gdeltKind("145")).toBe("riot");
    expect(gdeltKind("141")).toBe("protest");
    expect(gdeltKind("202")).toBe("massviolence");
    expect(gdeltKind("042")).toBeNull();
    for (const noisy of ["190", "192", "180", "182", "1821"]) expect(gdeltKind(noisy)).toBeNull();
  });
  it("keeps city-level conflict rows and drops country centroids", () => {
    const base = { 1: "20261021", 26: "194", 31: "4", 32: "2", 33: "4", 52: "Khartoum, Khartoum, Sudan", 53: "SU", 56: "15.5881", 57: "32.5342", 60: "https://x.com/a" };
    expect(parseGdelt(row({ ...base, 51: "4" }))).toMatchObject({ day: "2026-10-21", kind: "clash", lat: 15.5881, articles: 4, precise: true });
    expect(parseGdelt(row({ ...base, 51: "1" }))).toBeNull();
    expect(parseGdelt(row({ ...base, 51: "4", 26: "042" }))).toBeNull();
    expect(parseGdelt(row({ ...base, 51: "4", 56: "" }))).toBeNull();
    // small arms without an armed group (police news, metaphors) is dropped; with one, it's kept
    expect(parseGdelt(row({ ...base, 51: "4", 26: "193", 12: "COP" }))).toBeNull();
    expect(parseGdelt(row({ ...base, 51: "4", 26: "193", 22: "MIL" }))).not.toBeNull();
    expect(parseGdelt(row({ ...base, 51: "4", 26: "193", 8: "HAM" }))).not.toBeNull();
    expect(parseGdelt(row({ ...base, 51: "4", 26: "195" }))).toMatchObject({ kind: "airstrike" });
  });
  it("turns a URL slug into a headline", () => {
    expect(titleFromUrl("https://www.fox19.com/2026/10/21/man-shot-lincoln-heights/")).toBe("Man shot lincoln heights");
    expect(titleFromUrl("https://www.el-balad.com/17059568")).toBe("el-balad.com");
    expect(titleFromUrl("https://news.example.org/world/drone-strike-hits-port.html")).toBe("Drone strike hits port");
    expect(titleFromUrl("https://site.com/news/article-bd91a47e-0a3c-11f0")).toBe("site.com");
    expect(titleFromUrl("https://site.com/2026/10/21/storm-kills-12-in-texas/a1b2c3")).toBe("Storm kills 12 in texas");
  });
});
