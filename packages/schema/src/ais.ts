// Shared AIS helpers (worker + web). Pure functions, no I/O.

export const SHIP_CLASSES = ["tanker", "cargo", "passenger", "highspeed", "military", "law", "sar", "tug", "pilot", "fishing", "sailing", "pleasure", "special", "other"] as const;
export type ShipClass = (typeof SHIP_CLASSES)[number];

/** AIS ship type code (ITU-R M.1371) → icon class */
export function classifyShip(type: number | null | undefined): ShipClass {
  const t = type ?? 0, tens = Math.floor(t / 10);
  if (tens === 8) return "tanker";
  if (tens === 7) return "cargo";
  if (tens === 6) return "passenger";
  if (tens === 4 || tens === 2) return "highspeed";
  const exact: Record<number, ShipClass> = { 35: "military", 55: "law", 51: "sar", 31: "tug", 32: "tug", 52: "tug", 50: "pilot", 30: "fishing",
    36: "sailing", 37: "pleasure", 33: "special", 34: "special", 53: "special", 54: "special", 58: "special", 59: "special" };
  return exact[t] ?? "other";
}

export const SHIP_COLOR: Record<ShipClass, string> = {
  tanker: "#ef4444", cargo: "#22c55e", passenger: "#3b82f6", highspeed: "#0ea5e9", military: "#f97316", law: "#a855f7", sar: "#f43f5e",
  tug: "#14b8a6", pilot: "#2dd4bf", fishing: "#eab308", sailing: "#ec4899", pleasure: "#f472b6", special: "#84cc16", other: "#94a3b8",
};

const HAZARD = ["", "A", "B", "C", "D"];
const BASE: Record<number, [string, string]> = {
  2: ["Wing-in-ground craft", "اکرانوپلان"], 4: ["High-speed craft", "شناور تندرو"], 6: ["Passenger ship", "کشتی مسافری"],
  7: ["Cargo ship", "کشتی باری"], 8: ["Tanker", "نفتکش / تانکر"], 9: ["Other type", "سایر"],
};
const EXACT_TEXT: Record<number, [string, string]> = {
  30: ["Fishing", "ماهیگیری"], 31: ["Towing", "یدک‌کشی"], 32: ["Towing (large)", "یدک‌کشی (بزرگ)"], 33: ["Dredging / underwater work", "لایروبی / کار زیرآبی"],
  34: ["Diving operations", "عملیات غواصی"], 35: ["Military operations", "عملیات نظامی"], 36: ["Sailing", "بادبانی"], 37: ["Pleasure craft", "تفریحی"],
  50: ["Pilot vessel", "شناور راهنما"], 51: ["Search and rescue", "جستجو و نجات"], 52: ["Tug", "یدک‌کش"], 53: ["Port tender", "شناور خدمات بندری"],
  54: ["Anti-pollution", "ضدآلودگی"], 55: ["Law enforcement", "انتظامی"], 58: ["Medical transport", "انتقال پزشکی"], 59: ["Non-combatant (RR)", "غیرنظامی ویژه"],
};

/** AIS type code in words, e.g. 84 → "Tanker — hazardous cargo category D" */
export function aisTypeText(type: number | null | undefined): { en: string; fa: string } {
  if (type == null || type === 0) return { en: "Not reported", fa: "اعلام نشده" };
  if (EXACT_TEXT[type]) return { en: EXACT_TEXT[type][0], fa: EXACT_TEXT[type][1] };
  const base = BASE[Math.floor(type / 10)];
  if (!base) return { en: `Type ${type}`, fa: `نوع ${type}` };
  const h = HAZARD[type % 10];
  return h ? { en: `${base[0]} — hazardous cargo category ${h}`, fa: `${base[1]} — بار خطرناک رده‌ی ${h}` } : { en: base[0], fa: base[1] };
}

// Maritime Identification Digits (first 3 digits of a ship MMSI) for flags common in the region
const MID: Record<string, [string, string]> = {};
const add = (codes: number[], iso: string, name: string) => codes.forEach((c) => (MID[String(c)] = [iso, name]));
add([422], "IR", "Iran"); add([470, 471], "AE", "UAE"); add([403], "SA", "Saudi Arabia"); add([466], "QA", "Qatar");
add([408], "BH", "Bahrain"); add([447], "KW", "Kuwait"); add([461], "OM", "Oman"); add([425], "IQ", "Iraq");
add([463], "PK", "Pakistan"); add([419], "IN", "India"); add([412, 413, 414], "CN", "China"); add([477], "HK", "Hong Kong");
add([538], "MH", "Marshall Islands"); add([636, 637], "LR", "Liberia"); add([351, 352, 353, 354, 355, 356, 357, 370, 371, 372, 373, 374], "PA", "Panama");
add([248, 249, 256], "MT", "Malta"); add([209, 210, 212], "CY", "Cyprus"); add([237, 239, 240, 241], "GR", "Greece");
add([563, 564, 565, 566], "SG", "Singapore"); add([273], "RU", "Russia"); add([271], "TR", "Türkiye"); add([572], "TV", "Tuvalu");
add([620], "KM", "Comoros"); add([667], "SL", "Sierra Leone"); add([677], "TZ", "Tanzania"); add([341], "KN", "St Kitts & Nevis");
add([312], "BZ", "Belize"); add([314], "BB", "Barbados"); add([518], "CK", "Cook Islands"); add([511], "PW", "Palau");
add([613], "CM", "Cameroon"); add([457], "MN", "Mongolia"); add([445], "KP", "North Korea"); add([431, 432], "JP", "Japan");
add([440, 441], "KR", "South Korea"); add([503], "AU", "Australia"); add([338, 366, 367, 368, 369], "US", "United States");
add([232, 233, 234, 235], "GB", "United Kingdom"); add([211, 218], "DE", "Germany"); add([226, 227, 228], "FR", "France");
add([244, 245, 246], "NL", "Netherlands"); add([257, 258, 259], "NO", "Norway"); add([219, 220], "DK", "Denmark");
add([247], "IT", "Italy"); add([224, 225], "ES", "Spain"); add([533], "MY", "Malaysia"); add([525], "ID", "Indonesia");
add([574], "VN", "Vietnam"); add([567], "TH", "Thailand"); add([548], "PH", "Philippines"); add([622], "EG", "Egypt");
add([473, 475], "YE", "Yemen"); add([450], "LB", "Lebanon"); add([428], "IL", "Israel"); add([405], "BD", "Bangladesh");
add([417], "LK", "Sri Lanka"); add([616], "KM", "Comoros"); add([671], "TG", "Togo"); add([664], "SC", "Seychelles");
add([645], "MU", "Mauritius"); add([376, 377], "VC", "St Vincent & Grenadines"); add([375], "VC", "St Vincent & Grenadines");
add([308, 309, 311], "BS", "Bahamas"); add([319], "KY", "Cayman Islands"); add([305], "AG", "Antigua & Barbuda");

/** Flag state from a 9-digit ship MMSI (null for unknown or non-ship MMSIs) */
export function mmsiFlag(mmsi: number | string): { iso: string; name: string } | null {
  const s = String(mmsi);
  if (s.length !== 9) return null;
  const hit = MID[s.slice(0, 3)];
  return hit ? { iso: hit[0], name: hit[1] } : null;
}

export const NAV_STATUS: Record<number, string> = {
  0: "Under way (engine)", 1: "At anchor", 2: "Not under command", 3: "Restricted manoeuvrability", 4: "Constrained by draught",
  5: "Moored", 6: "Aground", 7: "Fishing", 8: "Under way (sailing)", 14: "AIS-SART", 15: "Not defined",
};
