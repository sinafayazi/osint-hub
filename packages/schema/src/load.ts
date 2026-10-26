import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { z } from "zod";
import { Tool, Recipe, Channel } from "./index";

// Repo root /data, overridable for Docker. Bundled (Vercel), this file's own path says nothing, so the working directory is tried too.
export const DATA_DIR = process.env.DATA_DIR
  ?? [resolve(dirname(fileURLToPath(import.meta.url)), "../../../data"), resolve(process.cwd(), "../../data"), resolve(process.cwd(), "data")]
    .find((d) => existsSync(join(d, "channels.yaml"))) ?? resolve(process.cwd(), "../../data");

function yamlFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return yamlFiles(p);
    return /\.ya?ml$/.test(f) ? [p] : [];
  });
}

export class DataError extends Error {}

// Each file may hold one item or a list of items
function loadAll<T extends z.ZodType>(dir: string, schema: T): z.infer<T>[] {
  const out: z.infer<T>[] = [];
  const errors: string[] = [];
  for (const file of yamlFiles(dir)) {
    const raw = parse(readFileSync(file, "utf8"));
    const items = Array.isArray(raw) ? raw : [raw];
    items.forEach((item, i) => {
      const r = schema.safeParse(item);
      if (r.success) out.push(r.data);
      else errors.push(`${file}[${i}] ${item?.id ?? ""}: ${z.prettifyError(r.error)}`);
    });
  }
  if (errors.length) throw new DataError(errors.join("\n\n"));
  return out;
}

export function loadTools(): Tool[] {
  const tools = loadAll(join(DATA_DIR, "tools"), Tool);
  const seen = new Set<string>();
  for (const t of tools) {
    if (seen.has(t.id)) throw new DataError(`duplicate tool id: ${t.id}`);
    seen.add(t.id);
  }
  return tools.sort((a, b) => a.name.localeCompare(b.name));
}

export function loadRecipes(tools = loadTools()): Recipe[] {
  const ids = new Set(tools.map((t) => t.id));
  const recipes = loadAll(join(DATA_DIR, "recipes"), Recipe);
  for (const r of recipes)
    for (const s of r.steps)
      for (const t of s.tools)
        if (!ids.has(t)) throw new DataError(`recipe ${r.id} references unknown tool ${t}`);
  return recipes;
}

export function loadChannels(): Channel[] {
  const raw = parse(readFileSync(join(DATA_DIR, "channels.yaml"), "utf8"));
  return z.array(Channel).parse(raw);
}
