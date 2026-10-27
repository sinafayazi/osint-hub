import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/en/admin", "/fa/admin"] }, sitemap: `${SITE_URL}/sitemap.xml` };
}
