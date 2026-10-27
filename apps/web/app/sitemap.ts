import type { MetadataRoute } from "next";
import { LOCALES } from "@/lib/i18n";
import { catalog } from "@/lib/data";
import { SITE_URL } from "@/lib/site";

const PAGES = ["", "/map", "/iran", "/flights", "/ships", "/military", "/tools", "/search", "/submit"];

/** Every public page in both languages, each pointing at its other-language version */
export default function sitemap(): MetadataRoute.Sitemap {
  const paths = [...PAGES, ...catalog().tools.map((t) => `/tools/${t.id}`)];
  return paths.flatMap((p) => LOCALES.map((l) => ({
    url: `${SITE_URL}/${l}${p}`,
    alternates: { languages: Object.fromEntries(LOCALES.map((x) => [x, `${SITE_URL}/${x}${p}`])) },
  })));
}
