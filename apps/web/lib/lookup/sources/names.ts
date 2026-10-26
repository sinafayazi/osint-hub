import "server-only";
import { searchSanctions, sanctionsByIdentifier, type SanctionHit } from "@osint/db";
import { tx, type Item } from "../types";
import { getJson, type Source } from "../run";

const NOTE = tx(" A name match is not proof it's the same person — compare birth date and country.", " هم‌نامی دلیل یکی بودن نیست — تاریخ تولد و کشور را مقایسه کنید.");
const hitItem = (h: SanctionHit): Item => ({
  title: h.name,
  sub: [h.schema, h.birth_date && `b. ${h.birth_date}`, h.countries.toUpperCase(), h.dataset.split(";").slice(0, 2).join(", ")].filter(Boolean).join(" · "),
});

export const nameSanctions: Source = { id: "name.sanctions", async run(q) {
  const hits = await searchSanctions(q);
  return {
    found: hits.length > 0, items: hits.map(hitItem), raw: hits,
    headline: hits.length
      ? tx(`${hits.length} matching entries on sanctions and watch lists (OpenSanctions).${NOTE.en}`, `${hits.length} مورد منطبق در فهرست‌های تحریم و تحت نظر (OpenSanctions).${NOTE.fa}`)
      : tx("No match on sanctions or watch lists.", "در فهرست‌های تحریم و تحت نظر موردی نیست."),
  };
}};

interface Lei { attributes: { lei: string; entity: { legalName: { name: string }; jurisdiction?: string; status: string;
  legalAddress: { city?: string; country?: string }; creationDate?: string } } }

export const nameCompanies: Source = { id: "name.companies", async run(q) {
  const r = await getJson<{ data: Lei[] }>(`https://api.gleif.org/api/v1/lei-records?filter%5Bfulltext%5D=${encodeURIComponent(q)}&page%5Bsize%5D=20`);
  const items = r.data.map(({ attributes: a }) => ({
    title: a.entity.legalName.name,
    sub: [a.entity.legalAddress.city, a.entity.legalAddress.country, a.entity.status, `LEI ${a.lei}`].filter(Boolean).join(" · "),
  }));
  return {
    found: items.length > 0, items, raw: r.data,
    headline: items.length ? tx(`${items.length} registered legal entities with a matching name (GLEIF global registry).`, `${items.length} شخص حقوقی ثبت‌شده با نام مشابه (رجیستری جهانی GLEIF).`)
      : tx("No registered company with this name in the global LEI registry.", "شرکتی با این نام در رجیستری جهانی LEI ثبت نشده."),
  };
}};

export const cryptoSanctions: Source = { id: "crypto.sanctions", async run(q) {
  const hits = await sanctionsByIdentifier(q.trim());
  return {
    found: hits.length > 0, items: hits.map(hitItem), raw: hits,
    headline: hits.length ? tx("⚠ This exact address is on a sanctions list.", "⚠ همین آدرس در فهرست تحریم است.")
      : tx("This address is not on any sanctions list we track.", "این آدرس در فهرست‌های تحریمی که بررسی می‌کنیم نیست."),
  };
}};
