# Deploy on Vercel + Turso (free, no card)

- **Vercel** runs the site.
- **Turso** holds the database.
- **GitHub Actions** run the data jobs every 2 hours (`.github/workflows/jobs.yml`).

Nothing runs all the time, so a few things work differently from the self-hosted worker:

| Feature | On Vercel |
|---|---|
| Live aircraft | Fetched from adsb.lol (zoomed-in views) or OpenSky (wide views) when the map asks; nothing stored |
| Aircraft paths, replay | Not available (no stored tracks) |
| GPS jamming | Sampled every 2 hours over the Middle East |
| Telegram events, world events | Updated every 2 hours |
| Ships (AIS) | Off: needs the always-on worker |

## 1. Database (Turso)

Create a database at <https://app.turso.tech> and copy its URL (`libsql://…`) and a token.

To fill it from a Mac checkout, put both in `.env.turso` (gitignored) and run:

```bash
cd apps/worker && set -a && . ../../.env.turso && set +a
for j in links satellites world ingest ports sanctions aircraft-db jam; do npx tsx src/main.ts $j; done
```

Keep `TURSO_*` out of `.env`: with them set, local dev reads and writes the cloud database.

## 2. GitHub secrets (for the jobs)

Repo → **Settings → Secrets and variables → Actions → New repository secret**:

- `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` (required)
- `OPENSKY_CLIENT_ID`, `OPENSKY_CLIENT_SECRET`, `ANTHROPIC_API_KEY` (optional)

To test it, go to **Actions → jobs → Run workflow**.

## 3. Vercel

1. <https://vercel.com/new> → sign in with GitHub → import `osint-hub`.
2. **Root Directory**: `apps/web`. Leave the framework (Next.js) as is; `apps/web/vercel.json` sets the install and build commands.
3. **Environment Variables**:
   - `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` (required);
   - optionally `OPENSKY_CLIENT_ID`, `OPENSKY_CLIENT_SECRET`, `FIRMS_MAP_KEY`, `ANTHROPIC_API_KEY` and `ADMIN_TOKEN`.
4. **Deploy**. Every push to `main` redeploys.

## Free-plan limits to know

- **Private repo:** GitHub Actions has 2,000 free minutes a month. The jobs use about 1,100. A public repo has no limit; in that case change the first cron to hourly.
- **Turso:** the free plan has a monthly cap on rows written. The heavy writers are the monthly aircraft registrations (~440k rows), the weekly sanctions refresh (~75k rows plus the search index) and the jamming samples.
