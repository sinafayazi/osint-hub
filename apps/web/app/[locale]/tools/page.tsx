import { getDict, isLocale } from "@/lib/i18n";
import { notFound } from "next/navigation";
import { toolViews } from "@/lib/views";
import { Directory } from "@/components/Directory";

export const dynamic = "force-dynamic";

export default async function ToolsPage({ params, searchParams }: {
  params: Promise<{ locale: string }>; searchParams: Promise<{ q?: string; cat?: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = getDict(locale);
  const sp = await searchParams;
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">{t.nav.tools}</h1>
      <Directory tools={await toolViews()} t={t} locale={locale} initial={sp} />
    </div>
  );
}
