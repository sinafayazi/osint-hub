import "server-only";
import { loadTools, loadRecipes, loadChannels } from "@osint/schema/load";
import type { Tool, Recipe } from "@osint/schema";

// Catalog is static YAML: load once per server process
let cache: { tools: Tool[]; recipes: Recipe[] } | undefined;

export function catalog() {
  if (!cache || process.env.NODE_ENV === "development") {
    const tools = loadTools();
    cache = { tools, recipes: loadRecipes(tools) };
  }
  return cache;
}
export const getTool = (id: string) => catalog().tools.find((t) => t.id === id);
export const channels = () => loadChannels();
