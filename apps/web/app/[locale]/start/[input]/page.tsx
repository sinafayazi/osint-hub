import { notFound } from "next/navigation";
import { INPUT_TYPES, type InputType } from "@osint/schema";
import { getDict, isLocale } from "@/lib/i18n";
import { catalog } from "@/lib/data";
import { toolViews } from "@/lib/views";
import { INPUT_ICON } from "@/lib/icons";
import { fmt } from "@/lib/format";
import { RecipeRunner } from "@/components/RecipeRunner";

export const dynamic = "force-dynamic";

export default async function StartPage({ params }: { params: Promise<{ locale: string; input: string }> }) {
  const { locale, input } = await params;
  if (!isLocale(locale) || !(INPUT_TYPES as readonly string[]).includes(input)) notFound();
  const type = input as InputType;
  const t = getDict(locale);
  const Icon = INPUT_ICON[type];
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <h1 className="flex items-center gap-3 text-2xl font-semibold">
        <span className="rounded-xl bg-accent-soft p-2.5 text-accent"><Icon size={24} /></span>
        {fmt(t.recipe.guides, { input: t.input[type] })}
      </h1>
      <RecipeRunner input={type} recipes={catalog().recipes.filter((r) => r.input === type)} tools={await toolViews()} t={t} locale={locale} />
    </div>
  );
}
