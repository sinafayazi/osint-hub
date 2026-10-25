import { redirect } from "next/navigation";

// the multi-search is part of the main search now: results come into the site, outside sites are listed under them
const TYPE: Record<string, string> = {
  username: "username", name: "name", company: "name", email: "email", phone: "phone", domain: "domain", ip: "ip", url: "url",
  coordinates: "place", aircraft: "aircraft", vessel: "ship", crypto: "crypto", keyword: "topic", telegram: "telegram",
};

export default async function SearchPage({ params, searchParams }: {
  params: Promise<{ locale: string }>; searchParams: Promise<{ type?: string; q?: string }>;
}) {
  const [{ locale }, { type, q }] = await Promise.all([params, searchParams]);
  const t = type && TYPE[type];
  redirect(q ? `/${locale}?q=${encodeURIComponent(q)}${t ? `&type=${t}` : ""}` : `/${locale}`);
}
