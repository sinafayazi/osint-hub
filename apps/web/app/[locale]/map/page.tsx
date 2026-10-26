import { notFound } from "next/navigation";
import { shipStats } from "@osint/db";
import { getDict, isLocale } from "@/lib/i18n";
import { eventViews } from "@/lib/eventData";
import { channels } from "@/lib/data";
import { LiveMap } from "@/components/live/LiveMap";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  return isLocale(locale) ? { title: getDict(locale).live.title } : {};
}

export default async function MapPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = getDict(locale);
  let shipsTotal = 0;
  try { shipsTotal = (await shipStats()).total; } catch { /* no db yet */ }
  return (
    <LiveMap t={t} locale={locale} events={await eventViews(30)} shipsConfigured={!!process.env.AISSTREAM_API_KEY || shipsTotal > 0}
        channels={channels().filter((c) => c.enabled).map((c) => ({ handle: c.handle, name: c.name[locale] }))} />
  );
}
