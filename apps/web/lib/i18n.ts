import en from "@/messages/en.json";
import fa from "@/messages/fa.json";

export const LOCALES = ["en", "fa"] as const;
export type Locale = (typeof LOCALES)[number];
export type Dict = typeof en;

const dicts: Record<Locale, Dict> = { en, fa };

export function isLocale(x: string): x is Locale {
  return (LOCALES as readonly string[]).includes(x);
}
export function getDict(locale: Locale): Dict {
  return dicts[locale];
}
export function dir(locale: Locale) {
  return locale === "fa" ? "rtl" : "ltr";
}
/** Pick the localized string from a {en, fa} object */
export function L(v: { en: string; fa: string }, locale: Locale) {
  return v[locale];
}
