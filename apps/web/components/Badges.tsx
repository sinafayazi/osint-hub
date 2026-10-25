import type { Dict, Locale } from "@/lib/i18n";
import type { ToolView } from "@/lib/types";
import { isDead } from "@/lib/types";
import { ago, fmt } from "@/lib/format";

const COST_STYLE = { free: "text-ok", freemium: "text-warn", paid: "text-bad" } as const;

export function CostBadge({ cost, t }: { cost: ToolView["cost"]; t: Dict }) {
  return <span className={`chip ${COST_STYLE[cost]}`}>{t.filter[cost]}</span>;
}

export function StatusDot({ tool, t, locale, withText = false }: { tool: ToolView; t: Dict; locale: Locale; withText?: boolean }) {
  const s = tool.status;
  const color = tool.geofenced && !s?.ok ? "bg-warn" : !s ? "bg-muted/40" : isDead(tool) ? "bg-bad" : s.ok ? "bg-ok" : "bg-warn";
  const label = tool.geofenced && !s?.ok ? t.tool.geofenced
    : !s ? t.tool.unchecked
    : isDead(tool) ? fmt(t.tool.dead, { n: s.failStreak })
    : fmt(t.tool.verified, { ago: ago(s.lastChecked, t.common.ago, locale) });
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted" title={label} suppressHydrationWarning>
      <span className={`inline-block h-2 w-2 shrink-0 rounded-full ${color}`} aria-hidden />
      {withText ? <span suppressHydrationWarning>{label}</span> : <span className="sr-only" suppressHydrationWarning>{label}</span>}
    </span>
  );
}
