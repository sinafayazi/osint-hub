"use client";
import { useState } from "react";
import Link from "next/link";
import { ExternalLink, Layers } from "lucide-react";
import type { InputType, Recipe } from "@osint/schema";
import type { Dict, Locale } from "@/lib/i18n";
import type { ToolView } from "@/lib/types";
import { fillTemplate, fmt, num } from "@/lib/format";
import { StatusDot } from "./Badges";

/** Guides for one input type. Typing a value turns every tool link into a ready-made search. */
export function RecipeRunner({ input, recipes, tools, t, locale }: {
  input: InputType; recipes: Recipe[]; tools: ToolView[]; t: Dict; locale: Locale;
}) {
  const [value, setValue] = useState("");
  const byId = new Map(tools.map((x) => [x.id, x]));
  const href = (tool: ToolView) =>
    value.trim() && tool.queryTemplate && tool.inputTypes.includes(input) ? fillTemplate(tool.queryTemplate, value) : tool.url;

  return (
    <div className="flex flex-col gap-6">
      <div className="card sticky top-16 z-10 flex flex-col gap-2 p-4 sm:flex-row sm:items-center">
        <label htmlFor="val" className="shrink-0 text-sm font-medium">{t.input[input]}</label>
        <input id="val" value={value} onChange={(e) => setValue(e.target.value)} placeholder={t.inputHint[input]}
          className="input ltr !text-start" dir="auto" />
        <Link href={`/${locale}/search?type=${input}${value ? `&q=${encodeURIComponent(value)}` : ""}`}
          className="btn btn-ghost shrink-0"><Layers size={16} /> {t.nav.search}</Link>
      </div>

      {recipes.map((r) => (
        <section key={r.id} className="flex flex-col gap-4">
          <div>
            <h2 className="text-xl font-semibold">{r.title[locale]}</h2>
            <p className="text-sm text-muted">{r.summary[locale]}</p>
          </div>
          <ol className="flex flex-col gap-3">
            {r.steps.map((s, i) => (
              <li key={i} className="card flex gap-4 p-4">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent text-sm font-semibold text-accent-fg">{num(i + 1, locale)}</span>
                <div className="flex min-w-0 flex-1 flex-col gap-2">
                  <h3 className="font-semibold">{s.title[locale]}</h3>
                  <p className="text-sm leading-relaxed text-muted">{s.detail[locale]}</p>
                  <div className="flex flex-wrap gap-2">
                    {s.tools.map((id) => byId.get(id)).filter(Boolean).map((tool) => (
                      <a key={tool!.id} href={href(tool!)} target="_blank" rel="noopener noreferrer nofollow"
                        title={tool!.description[locale]}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface-2 px-2.5 py-1.5 text-sm hover:border-accent hover:text-accent">
                        <StatusDot tool={tool!} t={t} locale={locale} />
                        <span className="ltr">{tool!.name}</span>
                        <ExternalLink size={12} className="opacity-60" />
                      </a>
                    ))}
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </section>
      ))}

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">{fmt(t.recipe.allTools, { input: t.input[input] })}</h2>
        <div className="flex flex-wrap gap-2">
          {tools.filter((x) => x.inputTypes.includes(input)).map((tool) => (
            <a key={tool.id} href={href(tool)} target="_blank" rel="noopener noreferrer nofollow"
              className="chip !py-1 !text-sm hover:text-accent"><span className="ltr">{tool.name}</span></a>
          ))}
        </div>
      </section>
    </div>
  );
}
