# OSINT Hub

An open-source intelligence site in English and Persian (فارسی). **The tools run here**: the server queries the sources itself and explains the results. Nobody is sent off to another website.

## Investigate (home page)
Type anything. The input type is detected (Persian digits work too), and each source returns its own card as soon as it answers. Every card has a plain-language explanation in guided mode, raw JSON with copy/download in expert mode, and **pivots**: click any email, domain, IP, username, wallet or place in a result to investigate that next.

| Input | Sources (all free, no key) |
|---|---|
| Username | 560+ sites from the WhatsMyName list (CC BY-SA) in 5 batches; profile details from GitHub, Bluesky, Mastodon, Telegram |
| Email | Mail-server check, Gravatar profile; breaches only with `HIBP_API_KEY` |
| Phone | libphonenumber (offline), Iranian operator ranges and area codes |
| Domain | RDAP registration, DNS, Cert Spotter subdomains, Wayback history, homepage tracking IDs and emails (fetched with an internal-network guard) |
| IP | RDAP owner, ip-api location/VPN flag, Shodan InternetDB ports and vulnerabilities, reverse DNS |
| Crypto | Bitcoin (mempool.space), Ethereum (public RPC; history with `ETHERSCAN_API_KEY`), TRON/USDT (TronGrid) and sanctioned-wallet check |
| Name / company | OpenSanctions sanctions lists in a local full-text index (non-commercial use), GLEIF registry |
| Telegram | Channel profile, posting rate, reach, forwarded and linked channels and sites |
| Place | OpenStreetMap address, 10-day weather, sun and shadow by hour, NASA daily and Sentinel-2 imagery, nearby events from our feed |
| Photo | In the browser, never uploaded: EXIF/GPS on a map, error level analysis |

Not available here, by design: Google/Bing results and reverse image search (no free API), X/Instagram/Facebook/TikTok/LinkedIn (login walls), probing sign-up forms to see whether an email is registered.

Also: **Iran events** (Telegram → AI or keyword rules → map), **flight tracker**, **ship tracker** (aisstream.io), and a **military map** that combines them.

**Flight tracker:** the worker's `sky` job merges the sources below into SQLite. The site only reads that table, so the number of visitors never touches the rate limits.
- **OpenSky:** every aircraft worldwide, every 15 min (every ~90 s with a free `OPENSKY_CLIENT_ID`/`SECRET`).
- **adsb.fi:** a Middle East sweep of about 30 circles at 1 request per second, so roughly every 35 s.
- **adsb.lol:** all military aircraft, every 30 s.

Types and registrations come from the Mictronics aircraft database (443k aircraft, downloaded weekly). Positions are kept 24 h, which gives each aircraft's **path**. Filters (class, military, altitude, speed, country, callsign prefix, type, ground, emergency, freshness) live in the URL. Flags use the `flag-icons` SVGs.

**Ship routes:** the AIS destination text is matched to a port: UN/LOCODE (downloaded monthly) plus a built-in list of about 35 Gulf ports with the spellings crews use ("B.ABBAS", "KHARG IS", "AE JEA>IR BND"). The selected ship gets a dashed line to it.

Not available for free: real flight routes (origin → destination) and flight history from before our worker started recording. The old link catalog is still in `data/tools/` but no longer appears in the menus.

## Free mode (no API key)

With no Claude key, events come from **keyword rules + the offline gazetteer**: the earliest event word in the post sets the type, Iranian places named in the first 300 characters set the location, explicit `lat, lon` in a post is used directly, and denials, statements, foreign events and duplicate re-posts are skipped. It costs nothing, but expect some wrong types and places. These events are labelled "Keyword match" on the site and show an excerpt of the post instead of a summary.

## Layout

```
data/tools/*.yaml        tool catalog (one list per category)      ← most contributions go here
data/recipes/*.yaml      step-by-step guides per input type
data/channels.yaml       Telegram channels to ingest
data/gazetteer/iran.json 31 provinces + 919 towns (GeoNames, CC BY 4.0)
packages/schema          zod schemas + loader + `pnpm validate`
packages/db              SQLite (link status, posts, events, submissions)
apps/web                 Next.js site (en/fa, RTL, light/dark)
apps/worker              link checker + Telegram ingest + Claude extraction
```

## Run locally

```bash
pnpm install
cp .env.example .env      # then fill in the keys below
pnpm dev                  # http://localhost:3100
pnpm worker               # long-running: ingest every 5 min, link check daily, AIS stream if keyed
```

One-off jobs: `pnpm sky` (aircraft collector only), `pnpm aircraft-db`, `pnpm ports`, `pnpm ingest`, `pnpm sanctions` (OpenSanctions index; the worker refreshes it daily), `pnpm check-links`, `pnpm reextract` (redo keyword-matched events, e.g. after adding an API key). Checks: `pnpm validate`, `pnpm test`.

| Variable | Needed for |
|---|---|
| `ANTHROPIC_API_KEY` | optional: AI extraction of events (best quality). Without it the worker uses free keyword rules |
| `EXTRACTOR` | optional: `ai` or `rules` to force a method; default picks AI when a key is set, else rules |
| `EXTRACT_MODEL` | optional; defaults to `claude-opus-5-5`. Set `claude-haiku-5-5` for much lower cost at high volume |
| `FIRMS_MAP_KEY` | fire layer on the military map — free at firms.modaps.eosdis.nasa.gov/api/map_key |
| `AISSTREAM_API_KEY` | ship tracker. Free at aisstream.io. The worker keeps one live connection (the limit is 3 per account) |
| `AIS_BBOX` | optional ship areas `lat1,lon1,lat2,lon2;…` or `world` (default: the main chokepoints — Gulf, Red Sea, Eastern Med, Black Sea, Baltic, Channel, South China Sea) |
| `SKY_SWEEP` | detailed aircraft areas, comma-separated from `middleeast,europe,eastasia,northamerica` (default `middleeast,europe`) |
| `OPENSKY_CLIENT_ID`, `OPENSKY_CLIENT_SECRET` | optional free OpenSky API client: worldwide aircraft every ~90 s instead of 15 min |
| `HIBP_API_KEY`, `ETHERSCAN_API_KEY` | optional: email breach card, Ethereum transaction history |
| `ADMIN_TOKEN` | the moderation queue at `/en/admin?token=…` |

## Adding things

- **A tool**: add an entry to the right `data/tools/<category>.yaml`, run `pnpm validate`. Add `queryTemplate` (with `{q}`) and `inputTypes` so it works in guides and Multi-search. Mark sites that only open from inside Iran with `geofenced: true` so the link checker never hides them.
- **A Telegram channel**: add `- handle: …` to `data/channels.yaml`. Nothing else changes.
- **A guide**: add to `data/recipes/*.yaml`; every tool id is checked against the catalog.

## Flight data limits

adsb.fi allows 1 request per second, and the collector stays under it. OpenSky allows about 100 worldwide snapshots a day without an account. The flight search box asks adsb.lol directly (10 requests a minute per IP, so it's shared, cached, and falls back to the last answer). It's the only part that depends on visitors.

## Link health

The worker checks every tool URL daily. Any HTTP answer except 404, 410 or a 5xx counts as alive, because bot walls return 400 or 403. A tool is shown as broken only after **3 failed checks in a row**, and "Hide broken links" (on by default) hides it.

## Deploy (Docker)

Step by step on a free Oracle Cloud VM (site + worker + HTTPS with Caddy): [DEPLOY-oracle.md](DEPLOY-oracle.md).

```bash
docker compose up -d --build
```

Caddy serves the site on ports 80/443 (HTTPS for `SITE_ADDRESS` in `.env`); the web container is only reachable through it. The web and worker containers share the `db` volume (SQLite in WAL mode) and the worker's downloads (`aircraft`, `wmn` volumes).

**Operator safety:** this site maps unrest in Iran. Use a non-Iranian domain, registrar and host, register them under an identity you're comfortable with, keep Cloudflare (or similar) in front of the origin, and don't add analytics or IP logging. The app itself has no accounts and stores no IPs.

## Third-party services the browser talks to

In the browser: only OpenFreeMap (map tiles and map fonts). Site fonts are self-hosted at build time by `next/font`. Server-side only: t.me, the Anthropic API, NASA FIRMS, adsb.lol, aisstream.io.
