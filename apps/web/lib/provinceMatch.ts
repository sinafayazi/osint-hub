// IODA (NetAcuity) spells Iranian provinces differently from our gazetteer; match on a normalised key.
const ALIAS: Record<string, string> = {
  ardebil: "ardabil", esfahan: "isfahan", kordestan: "kurdistan", chaharmahallandbakhtiari: "chaharmahalandbakhtiari",
  westazarbaijan: "westazerbaijan", eastazarbaijan: "eastazerbaijan", kohgiluyehandbuyerahmad: "kohgiluyehandboyerahmad",
};
const key = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");

/** The gazetteer province a provider's name refers to, or undefined */
export function matchProvince<T extends { en: string }>(name: string, provinces: T[]): T | undefined {
  const k = ALIAS[key(name)] ?? key(name);
  return provinces.find((p) => key(p.en) === k);
}
