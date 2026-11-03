# Live aircraft and fast reports on Render (free)

Vercel can't run anything between visits, so live aircraft and fast Telegram reports come from a small always-on service on Render.

**What it does:**
- runs the same collector as `pnpm sky` (adsb.fi sweeps of the Middle East and Europe, plus adsb.lol military aircraft worldwide);
- keeps aircraft in memory for 20 minutes, with 2 hours of flight paths;
- answers `/aircraft?w&s&e&n` and `/aircraft?hex=`;
- with the Turso settings added (step 2), reads every Telegram channel every 5 minutes: fast reports, Iran events and channel discovery. It writes those to Turso; aircraft stay in memory only.

**Without OpenSky:** OpenSky refuses most cloud servers. The service still tries it every 15 minutes, and if Render is blocked too it simply logs an error.

## 1. Create the service

1. Go to <https://render.com>, choose **Get started**, and sign in with GitHub.
2. Go to **New → Blueprint** and pick the `osint-hub` repo. Render reads `render.yaml` and creates `osint-sky` on the free plan.
3. When it's live, open `https://osint-sky-XXXX.onrender.com/health`. After a minute or two it shows the aircraft count.

## 2. Fast Telegram reports

In Render, open `osint-sky` → **Environment** and add:
- `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`: the same values as in Vercel.

Save; Render restarts the service. The log then shows `ingest …` and `reports: …` every 5 minutes. (Optional: `INGEST_EVERY_MIN` changes the interval.) The GitHub jobs workflow keeps running the same ingest every 2 hours as a fallback.

## 3. Connect the site

In Vercel, go to **Settings → Environment Variables**:
1. Add `SKY_URL` = `https://osint-sky-XXXX.onrender.com` (no trailing slash).
2. Redeploy.

If the service is asleep or down, the site falls back to asking adsb.lol and adsb.fi directly.

## 4. Keep it awake

A free Render service sleeps after 15 minutes without requests, and the collector stops with it. To prevent that:
1. Create a free monitor at <https://uptimerobot.com> or <https://cron-job.org>.
2. Point it at `https://osint-sky-XXXX.onrender.com/health`.
3. Set it to run every 5 minutes.

Render's free plan includes 750 hours a month, enough for one service running all month.
