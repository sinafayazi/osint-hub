import type { NextConfig } from "next";
import { fileURLToPath } from "node:url";

// share the repo-root .env with the worker
try { process.loadEnvFile("../../.env"); } catch { /* no .env */ }
const config: NextConfig = {
  transpilePackages: ["@osint/schema", "@osint/db", "worker"],
  serverExternalPackages: ["better-sqlite3"],
  output: "standalone",
  // monorepo: trace workspace packages from the repo root
  outputFileTracingRoot: fileURLToPath(new URL("../..", import.meta.url)),
  async redirects() {
    return [{ source: "/", destination: "/en", permanent: false }];
  },
};
export default config;
