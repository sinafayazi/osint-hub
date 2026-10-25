import type { ToolView } from "./types";

const norm = (s: string) => s.toLowerCase().normalize("NFKC").replace(/[ي]/g, "ی").replace(/[ك]/g, "ک");

/** Simple ranked substring search over name, tags and both languages */
export function searchTools(tools: ToolView[], q: string): ToolView[] {
  const terms = norm(q).split(/\s+/).filter(Boolean);
  if (!terms.length) return tools;
  const scored: [ToolView, number][] = [];
  for (const t of tools) {
    const name = norm(t.name);
    const hay = norm([t.name, t.id, t.category, ...t.tags, t.description.en, t.description.fa, ...t.inputTypes].join(" "));
    let score = 0;
    for (const term of terms) {
      if (!hay.includes(term)) { score = -1; break; }
      score += name.startsWith(term) ? 10 : name.includes(term) ? 5 : 1;
    }
    if (score > 0) scored.push([t, score]);
  }
  return scored.sort((a, b) => b[1] - a[1]).map(([t]) => t);
}
