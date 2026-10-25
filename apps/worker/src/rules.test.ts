import { describe, expect, it } from "vitest";
import { ruleEvents } from "./rules";

const post = (text: string) => ({ channel: "t", postId: 1, postedAt: "2026-10-18T21:00:00.000Z", text, hasMedia: false, views: null });

describe("ruleEvents", () => {
  it("finds an eyewitness explosion report with a city", () => {
    const ev = ruleEvents(post("پیام‌های دریافتی: سلام وحید جان چند صدا اومد سمت کنارک صدای دو انفجار همین الان کنارک"));
    expect(ev).toHaveLength(1);
    expect(ev[0]).toMatchObject({ type: "explosion", city: "Konarak", province: "Sistan and Baluchestan", precision: "city" });
  });
  it("reads English posts", () => {
    const ev = ruleEvents(post("2 Blasts heard in Konarak Sistan and Baluchestan Province, Iran"));
    expect(ev[0]).toMatchObject({ type: "explosion", city: "Konarak" });
  });
  it("skips denials", () => {
    expect(ruleEvents(post("FYI: No blast in Yazd No blast in Eastern Tehran No blast in Shiraz"))).toEqual([]);
  });
  it("skips statements that only talk about attacks", () => {
    expect(ruleEvents(post("عباس کعبی در گفت‌وگو با تسنیم اعلام کرد که حملات موشکی به تهران پاسخ داده می‌شود"))).toEqual([]);
  });
  it("ignores place names inside fixed phrases", () => {
    expect(ruleEvents(post("به خبرگزاری فارس گفت: اعتصاب کامیونداران در خلیج فارس"))).toEqual([]);
  });
  it("maps protests to every named city", () => {
    const ev = ruleEvents(post("تجمع اعتراضی بازنشستگان در اهواز و رشت"));
    expect(ev.map((e) => e.city).sort()).toEqual(["Ahvaz", "Rasht"]);
    expect(ev.every((e) => e.type === "protest")).toBe(true);
  });
  it("keeps nationwide internet shutdowns at country level", () => {
    expect(ruleEvents(post("گزارش‌ها از قطع اینترنت موبایل در سراسر کشور حکایت دارد"))[0]).toMatchObject({ type: "internet", precision: "country" });
  });
  it("takes the type from the earliest keyword", () => {
    const ev = ruleEvents(post("اداره‌کل اطلاعات استان ایلام از بازداشت ۱۱ نفر خبر داد؛ آن‌ها به تیراندازی متهم شده‌اند"));
    expect(ev[0]).toMatchObject({ type: "arrest", province: "Ilam" });
  });
  it("only uses places named near the start", () => {
    const filler = " در آب‌های شمال شرق عربستان سعودی هدف قرار گرفت و خدمه سالم هستند.".repeat(6);
    expect(ruleEvents(post(`یک نفتکش با انفجار${filler} مقامات در تهران واکنش نشان دادند`))).toEqual([]);
  });
  it("uses explicit coordinates and treats training as military", () => {
    const ev = ruleEvents(post("IRGC shooting training @ 29.6632, 52.5775 on Oct 15, 2026 Ziba Shahr, Fars Province, Iran"));
    expect(ev).toHaveLength(1);
    expect(ev[0]).toMatchObject({ type: "military", lat: 29.6632, lon: 52.5775, precision: "city" });
  });
  it("skips events placed abroad even if an Iranian city is mentioned", () => {
    expect(ruleEvents(post("یک نفتکش در آب‌های شمال شرق عربستان سعودی آتش گرفت؛ مقامات تهران واکنش نشان دادند"))).toEqual([]);
  });
  it("does not treat IRGC attribution as a military event", () => {
    const ev = ruleEvents(post("IRGC-owned Fars News: A blast was heard in Kuhestak and Sirik an hour ago. Hormozgan Province, Iran"));
    expect(ev[0]).toMatchObject({ type: "explosion", province: "Hormozgan" });
  });
});
