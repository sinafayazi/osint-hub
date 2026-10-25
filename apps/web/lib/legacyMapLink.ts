/** Old /flights, /ships and /military links open the live map with the same layers and filters */
export function legacyMapLink(locale: string, page: "flights" | "ships" | "military" | "iran", query: Record<string, string | string[] | undefined>): string {
  const p = new URLSearchParams();
  if (page === "flights") p.set("l", "aircraft");
  if (page === "ships") { p.set("l", "ships"); p.set("v", "26.3,55,5.3"); }
  if (page === "iran") p.set("r", "iran");
  const prefix = page === "flights" ? "a." : page === "ships" ? "s." : null;
  if (prefix) for (const [k, v] of Object.entries(query)) if (typeof v === "string") p.set(prefix + k, v);
  const s = p.toString();
  return `/${locale}/map${s ? `?${s}` : ""}`;
}
