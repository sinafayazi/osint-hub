# Hugging Face Space: pulls the private GitHub repo at build time and runs the site and the worker in one container.
# Needs the Space secret GITHUB_TOKEN (fine-grained, read-only "Contents" on the repo). Other keys (OPENSKY_*, FIRMS_MAP_KEY…)
# are Space secrets too; they reach the app as environment variables.
FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates python3 make g++ \
  && rm -rf /var/lib/apt/lists/* && corepack enable
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0 NODE_ENV=production PORT=7860 \
    DATA_DIR=/home/node/app/data DB_PATH=/home/node/app/db/osint.sqlite
# Spaces run as uid 1000, which is the image's "node" user
USER node
WORKDIR /home/node/app
ARG REPO=sinafayazi/osint-hub
ARG REF=main
# change this value (or use "Factory rebuild") to pull the latest code
ARG CODE_VERSION=1
RUN --mount=type=secret,id=GITHUB_TOKEN,mode=0444,required=true \
    git clone --depth 1 --branch "$REF" "https://x-access-token:$(cat /run/secrets/GITHUB_TOKEN)@github.com/$REPO.git" . \
  && rm -rf .git
RUN NODE_ENV=development pnpm install --frozen-lockfile && pnpm --filter web build
EXPOSE 7860
CMD ["bash", "deploy/huggingface/start.sh"]
