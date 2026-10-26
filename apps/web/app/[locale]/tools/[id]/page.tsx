import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink, ArrowLeft, ArrowRight } from "lucide-react";
import { getDict, isLocale } from "@/lib/i18n";
import { toolViews } from "@/lib/views";
import { CATEGORY_ICON, INPUT_ICON } from "@/lib/icons";
import { CostBadge, StatusDot } from "@/components/Badges";
import { ToolCard } from "@/components/ToolCard";
import { ReportButton } from "@/components/ReportButton";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { id } = await params;
  const tool = (await toolViews()).find((t) => t.id === id);
  return tool ? { title: tool.name } : {};
}

export default async function ToolPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  if (!isLocale(locale)) notFound();
  const all = await toolViews();
  const tool = all.find((x) => x.id === id);
  if (!tool) notFound();
  const t = getDict(locale);
  const Icon = CATEGORY_ICON[tool.category];
  const Back = locale === "fa" ? ArrowRight : ArrowLeft;
  const similar = all.filter((x) => x.id !== tool.id && (x.category === tool.category ||
    x.inputTypes.some((i) => tool.inputTypes.includes(i)))).slice(0, 6);

  return (
    <div className="flex flex-col gap-6">
      <Link href={`/${locale}/tools?cat=${tool.category}`} className="inline-flex items-center gap-1 text-sm text-muted hover:text-text">
        <Back size={14} /> {t.cat[tool.category]}
      </Link>
      <section className="card flex flex-col gap-5 p-5 sm:p-7">
        <div className="flex flex-wrap items-start gap-4">
          <div className="rounded-xl bg-accent-soft p-3 text-accent"><Icon size={26} /></div>
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-semibold"><span className="ltr">{tool.name}</span></h1>
            <a href={tool.url} target="_blank" rel="noopener noreferrer nofollow" className="ltr mt-1 block truncate font-mono text-xs text-muted hover:text-accent">{tool.url}</a>
          </div>
          <a href={tool.url} target="_blank" rel="noopener noreferrer nofollow" className="btn btn-primary w-full sm:w-auto">
            {t.tool.open} <ExternalLink size={16} />
          </a>
        </div>
        <p className="text-lg leading-relaxed">{tool.description[locale]}</p>
        {tool.howTo && (
          <div className="rounded-lg border-s-4 border-accent bg-surface-2 p-4">
            <h2 className="mb-1 text-sm font-semibold">{t.tool.howTo}</h2>
            <p className="text-sm leading-relaxed">{tool.howTo[locale]}</p>
          </div>
        )}
        <dl className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <Fact label={t.filter.cost}><CostBadge cost={tool.cost} t={t} /> <span className="chip">{tool.signup ? t.tool.signup : t.tool.noSignup}</span>{tool.api && <span className="chip">API</span>}</Fact>
          <Fact label={t.filter.difficulty}><span className="chip">{t.filter[tool.difficulty]}</span> <span className="chip font-mono">{tool.kind}</span></Fact>
          <Fact label={t.tool.status}><StatusDot tool={tool} t={t} locale={locale} withText /></Fact>
          {tool.inputTypes.length > 0 && (
            <Fact label={t.tool.worksWith}>
              {tool.inputTypes.map((i) => {
                const I = INPUT_ICON[i];
                return <Link key={i} href={`/${locale}/start/${i}`} className="chip hover:text-accent"><I size={12} /> {t.input[i]}</Link>;
              })}
            </Fact>
          )}
        </dl>
        <ReportButton toolId={tool.id} labels={{ report: t.tool.report, reported: t.tool.reported }} />
      </section>
      {similar.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">{t.tool.similar}</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {similar.map((x) => <ToolCard key={x.id} tool={x} t={t} locale={locale} />)}
          </div>
        </section>
      )}
    </div>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="mb-1.5 text-xs uppercase tracking-wide text-muted">{label}</dt>
      <dd className="flex flex-wrap items-center gap-1.5">{children}</dd>
    </div>
  );
}
