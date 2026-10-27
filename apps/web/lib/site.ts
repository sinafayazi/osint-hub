// Vercel sets VERCEL_PROJECT_PRODUCTION_URL; SITE_URL overrides it (e.g. a custom domain)
export const SITE_URL = process.env.SITE_URL
  ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000");
