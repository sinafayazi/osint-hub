# syntax=docker/dockerfile:1
FROM node:22-bookworm-slim AS base
RUN corepack enable && apt-get update && apt-get install -y --no-install-recommends python3 make g++ && rm -rf /var/lib/apt/lists/*
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/web/package.json apps/web/
COPY apps/worker/package.json apps/worker/
COPY packages/schema/package.json packages/schema/
COPY packages/db/package.json packages/db/
RUN pnpm install --frozen-lockfile

FROM deps AS build
COPY . .
RUN pnpm validate && pnpm --filter web build

# --- web: Next.js standalone server ---
FROM node:22-bookworm-slim AS web
WORKDIR /app
ENV NODE_ENV=production PORT=3100 HOSTNAME=0.0.0.0 DATA_DIR=/app/data DB_PATH=/data/osint.sqlite
COPY --from=build /app/apps/web/.next/standalone ./
COPY --from=build /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=build /app/apps/web/public ./apps/web/public
COPY --from=build /app/data ./data
# the worker refreshes data/aircraft and data/wmn; both containers share them through volumes, owned by "node"
RUN mkdir -p /data ./data/aircraft && chown -R node:node /data ./data
USER node
EXPOSE 3100
CMD ["node", "apps/web/server.js"]

# --- worker: aircraft, world events, Telegram, satellites, sanctions… on their own schedules ---
FROM deps AS worker
COPY . .
ENV NODE_ENV=production DATA_DIR=/app/data DB_PATH=/data/osint.sqlite
RUN mkdir -p /data ./data/aircraft && chown -R node:node /data ./data
USER node
CMD ["pnpm", "--filter", "worker", "start"]
