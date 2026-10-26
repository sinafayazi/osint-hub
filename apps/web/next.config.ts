import type { NextConfig } from "next";
import { fileURLToPath } from "node:url";

// share the repo-root .env with the worker
try { process.loadEnvFile("../../.env"); } catch { /* no .env */ }
const config: NextConfig = {
  transpilePackages: ["@osint/schema", "@osint/db", "worker"],
  serverExternalPackages: ["@libsql/client", "libsql"],
  output: process.env.VERCEL ? undefined : "standalone",
  // monorepo: trace workspace packages from the repo root
  outputFileTracingRoot: fileURLToPath(new URL("../..", import.meta.url)),
  // read at run time with computed paths, so tracing can't find them by itself
  outputFileTracingIncludes: { "/**": ["../../data/**/*"] },
  async redirects() {
    return [{ source: "/", destination: "/en", permanent: false }];
  },
};
export default config;
