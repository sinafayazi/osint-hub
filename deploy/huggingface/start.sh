#!/usr/bin/env bash
# One container on Hugging Face Spaces: the site and the worker side by side.
# If either one stops, stop the container too, so the Space restarts both cleanly.
set -u
mkdir -p "$(dirname "${DB_PATH:-db/osint.sqlite}")"
pnpm --filter web exec next start -H 0.0.0.0 -p "${PORT:-7860}" &
pnpm --filter worker start &
wait -n
echo "a process stopped (exit $?); stopping the container so the Space restarts it" >&2
exit 1
