import Link from "next/link";
import { ExternalLink } from "lucide-react";
import type { Dict, Locale } from "@/lib/i18n";
import type { ToolView } from "@/lib/types";
import { CATEGORY_ICON } from "@/lib/icons";
import { CostBadge, StatusDot } from "./Badges";

export function ToolCard({ tool, t, locale }: { tool: ToolView; t: Dict; locale: Locale }) {
  const Icon = CATEGORY_ICON[tool.category];
  return (
    <article className="card flex flex-col gap-3 p-4 transition hover:border-accent/50">
      <div className="flex items-start gap-3">
        <div className="rounded-lg bg-accent-soft p-2 text-accent"><Icon size={18} /></div>
        <div className="min-w-0 flex-1">
          <Link href={`/${locale}/tools/${tool.id}`} className="block font-semibold leading-snug hover:text-accent">
            <span className="ltr">{tool.name}</span>
          </Link>
          <div className="mt-0.5 text-xs text-muted">{t.cat[tool.category]}</div>
        </div>
        <StatusDot tool={tool} t={t} locale={locale} />
      </div>
      <p className="line-clamp-3 text-sm text-muted">{tool.description[locale]}</p>
      <div className="mt-auto flex flex-wrap items-center gap-1.5">
        <CostBadge cost={tool.cost} t={t} />
        {!tool.signup && <span className="chip">{t.tool.noSignup}</span>}
        <span className="chip">{t.filter[tool.difficulty]}</span>
        <a href={tool.url} target="_blank" rel="noopener noreferrer nofollow"
          className="ms-auto inline-flex items-center gap-1 text-sm font-medium text-accent hover:underline">
          {t.tool.open} <ExternalLink size={14} />
        </a>
      </div>
    </article>
  );
}
