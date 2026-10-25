import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
// "@/…" is the web app's import shortcut (see apps/web/tsconfig.json)
export default defineConfig({ resolve: { alias: { "@": fileURLToPath(new URL("./apps/web", import.meta.url)) } }, test: { include: ["packages/**/*.test.ts", "apps/worker/**/*.test.ts", "apps/web/lib/**/*.test.ts", "apps/web/components/**/*.test.ts"] } });
