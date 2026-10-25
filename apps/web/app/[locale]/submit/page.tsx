import { notFound } from "next/navigation";
import { getDict, isLocale } from "@/lib/i18n";
import { SuggestForm } from "@/components/SuggestForm";

export default async function SubmitPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = getDict(locale);
  return (
    <div className="mx-auto flex max-w-xl flex-col gap-4">
      <h1 className="text-2xl font-semibold">{t.submit.title}</h1>
      <SuggestForm t={t} />
    </div>
  );
}
