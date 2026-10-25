import "server-only";
import { parsePhoneNumberFromString } from "libphonenumber-js/max";
import { tx, type Fact, type Text } from "../types";
import type { Source } from "../run";

// Ranges as originally assigned; since 2019 Iranians can keep their number when switching operator.
const IR_MOBILE: [RegExp, string][] = [
  [/^9(1\d|9[0-4])/, "Hamrah-e Aval (MCI)"], [/^9(0[0-5]|3[03-9]|41)/, "Irancell"], [/^92[0-2]/, "RighTel"],
  [/^998/, "Shatel Mobile"], [/^999/, "MVNO (Aptel / Samantel / others)"],
];
const IR_AREA: Record<string, string> = {
  "21": "Tehran", "26": "Karaj", "25": "Qom", "31": "Isfahan", "51": "Mashhad", "41": "Tabriz", "71": "Shiraz", "61": "Ahvaz",
  "13": "Rasht", "11": "Sari", "17": "Gorgan", "23": "Semnan", "24": "Zanjan", "28": "Qazvin", "34": "Kerman", "35": "Yazd",
  "38": "Shahrekord", "44": "Urmia", "45": "Ardabil", "54": "Zahedan", "56": "Birjand", "58": "Bojnurd", "66": "Khorramabad",
  "74": "Yasuj", "76": "Bandar Abbas", "77": "Bushehr", "81": "Hamadan", "83": "Kermanshah", "84": "Ilam", "86": "Arak", "87": "Sanandaj",
};

export function iranDetails(national: string): { operator?: string; area?: string } {
  const n = national.replace(/^0/, "");
  if (n.startsWith("9")) return { operator: IR_MOBILE.find(([re]) => re.test(n))?.[1] };
  return { area: IR_AREA[n.slice(0, 2)] };
}

const TYPE: Record<string, Text> = {
  MOBILE: tx("mobile", "موبایل"), FIXED_LINE: tx("landline", "ثابت"), FIXED_LINE_OR_MOBILE: tx("landline or mobile", "ثابت یا موبایل"),
  VOIP: tx("internet (VoIP) number", "شماره‌ی اینترنتی (VoIP)"), TOLL_FREE: tx("toll-free", "رایگان"), PREMIUM_RATE: tx("premium rate", "پولی ویژه"),
};

export const phoneInfo: Source = { id: "phone.info", async run(q) {
  // numbers starting with 0 and no country code are read as Iranian
  const p = parsePhoneNumberFromString(q.replace(/[^\d+]/g, "").replace(/^00/, "+"), "IR");
  if (!p) throw new Error("not a phone number");
  const type = TYPE[p.getType() ?? ""] ?? tx("unknown type", "نوع نامعلوم");
  const ir = p.country === "IR" ? iranDetails(p.formatNational().replace(/\D/g, "")) : {};
  const region = new Intl.DisplayNames(["en"], { type: "region" }).of(p.country ?? "") ?? p.country ?? "?";
  const regionFa = new Intl.DisplayNames(["fa"], { type: "region" }).of(p.country ?? "") ?? region;
  const facts: Fact[] = [
    { label: tx("Valid", "معتبر"), value: p.isValid() ? tx("yes", "بله") : tx("no — wrong length or unused range", "خیر — طول اشتباه یا بازه‌ی استفاده‌نشده") },
    { label: tx("Country", "کشور"), value: tx(region, regionFa) },
    { label: tx("Line type", "نوع خط"), value: type },
    ...(ir.operator ? [{ label: tx("Operator (original range)", "اپراتور (بازه‌ی اولیه)"), value: ir.operator }] : []),
    ...(ir.area ? [{ label: tx("Area", "منطقه"), value: ir.area, pivot: "place" as const }] : []),
    { label: tx("International", "بین‌المللی"), value: p.formatInternational() },
    { label: tx("E.164", "E.164"), value: p.number },
    { label: tx("National", "داخلی"), value: p.formatNational() },
  ];
  return {
    found: p.isValid(), facts, raw: { country: p.country, type: p.getType(), number: p.number, ...ir },
    headline: !p.isValid() ? tx("This number doesn't match any range in use — check for a typo.", "این شماره با هیچ بازه‌ی فعالی جور نیست — اشتباه تایپی را بررسی کنید.")
      : tx(`A ${type.en} number from ${region}${ir.operator ? `, in a range first given to ${ir.operator} (the owner may have switched operator since)` : ""}${ir.area ? `, area: ${ir.area}` : ""}. Search the formats below in messengers and search engines.`,
           `شماره‌ی ${type.fa} از ${regionFa}${ir.operator ? `، در بازه‌ای که ابتدا به ${ir.operator} داده شده (ممکن است صاحبش اپراتور را عوض کرده باشد)` : ""}${ir.area ? `، منطقه: ${ir.area}` : ""}. قالب‌های زیر را در پیام‌رسان‌ها و موتورهای جستجو بگردید.`),
  };
}};
