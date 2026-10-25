import "server-only";
import { reverse } from "node:dns/promises";
import { tx, type Fact } from "../types";
import { getJson, type Source } from "../run";
import { isPrivateIp } from "../safeFetch";
import { rdap, entityNames } from "./rdap";

function publicIp(q: string) {
  const ip = q.trim();
  if (isPrivateIp(ip)) throw new Error("private or reserved address");
  return ip;
}

export const ipOwner: Source = { id: "ip.owner", async run(q) {
  const d = await rdap("ip", publicIp(q));
  const owner = entityNames(d, "registrant")[0] ?? d.name ?? "unknown";
  const cidr = d.cidr0_cidrs?.map((c) => `${c.v4prefix ?? c.v6prefix}/${c.length}`).join(", ");
  return {
    found: true, raw: d,
    facts: [
      { label: tx("Owner", "مالک"), value: owner },
      { label: tx("Network name", "نام شبکه"), value: d.name ?? "—" },
      { label: tx("Range", "بازه"), value: cidr || `${d.startAddress} – ${d.endAddress}` },
      { label: tx("Allocation", "نوع تخصیص"), value: d.type ?? "—" },
      ...entityNames(d, "abuse").map((a) => ({ label: tx("Abuse contact", "تماس گزارش تخلف"), value: a })),
    ],
    headline: tx(`This address belongs to ${owner}.`, `این آدرس متعلق به ${owner} است.`),
  };
}};

interface IpApi { status: string; message?: string; country?: string; regionName?: string; city?: string; lat?: number; lon?: number;
  isp?: string; org?: string; as?: string; proxy?: boolean; hosting?: boolean; mobile?: boolean }

export const ipGeo: Source = { id: "ip.geo", async run(q) {
  const ip = publicIp(q);
  // shortcut: ip-api's free tier is HTTP-only and 45 req/min; switch to a paid/keyed provider if traffic grows
  const d = await getJson<IpApi>(`http://ip-api.com/json/${ip}?fields=status,message,country,regionName,city,lat,lon,isp,org,as,proxy,hosting,mobile`);
  if (d.status !== "success") throw new Error(d.message ?? "lookup failed");
  const kind = d.hosting ? tx("data centre / hosting", "دیتاسنتر / هاستینگ") : d.mobile ? tx("mobile network", "اینترنت موبایل") : tx("home or office line", "خط خانگی یا اداری");
  const facts: Fact[] = [
    { label: tx("Location", "موقعیت"), value: [d.city, d.regionName, d.country].filter(Boolean).join(", ") },
    { label: tx("ISP", "ارائه‌دهنده"), value: d.isp ?? "—" },
    { label: tx("Organisation", "سازمان"), value: d.org || "—" },
    { label: tx("AS", "AS"), value: d.as ?? "—" },
    { label: tx("Connection", "نوع اتصال"), value: kind },
    { label: tx("VPN / proxy", "VPN / پراکسی"), value: d.proxy ? tx("yes", "بله") : tx("no", "خیر") },
  ];
  return {
    found: true, facts, raw: d,
    points: d.lat != null && d.lon != null ? [{ lat: d.lat, lon: d.lon, label: d.city }] : [],
    headline: tx(`Roughly in ${d.city ?? d.country}, on a ${kind.en}${d.proxy ? ", flagged as VPN/proxy" : ""}. IP locations are city-level at best.`,
                 `تقریباً در ${d.city ?? d.country}، روی ${kind.fa}${d.proxy ? "، با نشانه‌ی VPN/پراکسی" : ""}. موقعیت IP در بهترین حالت در حد شهر است.`),
  };
}};

export const ipPorts: Source = { id: "ip.ports", async run(q) {
  const ip = publicIp(q);
  const res = await fetch(`https://internetdb.shodan.io/${ip}`, { signal: AbortSignal.timeout(15_000) });
  if (res.status === 404) return { found: false, headline: tx("No open services recorded for this address.", "سرویس بازی برای این آدرس ثبت نشده."), raw: null };
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const d = (await res.json()) as { ports: number[]; hostnames: string[]; vulns: string[]; tags: string[]; cpes: string[] };
  return {
    found: true, raw: d,
    facts: [
      { label: tx("Open ports", "پورت‌های باز"), value: d.ports.join(", ") || "—" },
      ...d.tags.map((t) => ({ label: tx("Tag", "برچسب"), value: t })),
      ...d.cpes.slice(0, 10).map((c) => ({ label: tx("Software", "نرم‌افزار"), value: c.replace(/^cpe:\/\w:/, "") })),
      ...d.vulns.slice(0, 20).map((v) => ({ label: tx("Known vulnerability", "آسیب‌پذیری شناخته‌شده"), value: v })),
    ],
    items: d.hostnames.slice(0, 50).map((h) => ({ title: h, pivot: "domain" as const })),
    headline: d.vulns.length
      ? tx(`${d.ports.length} open ports and ${d.vulns.length} known vulnerabilities seen by Shodan's scanners.`, `${d.ports.length} پورت باز و ${d.vulns.length} آسیب‌پذیری شناخته‌شده در اسکن‌های شودان.`)
      : tx(`${d.ports.length} open ports seen by Shodan's scanners.`, `${d.ports.length} پورت باز در اسکن‌های شودان دیده شده.`),
  };
}};

export const ipRdns: Source = { id: "ip.rdns", async run(q) {
  const names = await reverse(publicIp(q)).catch(() => [] as string[]);
  return {
    found: names.length > 0, raw: names,
    items: names.map((n) => ({ title: n, pivot: "domain" as const })),
    headline: names.length ? tx(`The address calls itself ${names[0]}.`, `نام معکوس این آدرس ${names[0]} است.`) : tx("No reverse DNS name.", "نام معکوس DNS ندارد."),
  };
}};
