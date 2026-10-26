# Deploy on Hugging Face Spaces (free, no card)

Free CPU Space: 2 cores, 16 GB RAM, Docker. The site and the worker run in one container.

**Good to know**
- The disk isn't permanent: a restart starts with an empty database. The worker refills it (Telegram events in seconds, aircraft in minutes, world events and satellites within the hour); history is lost.
- A free Space sleeps after 48 hours without visitors and wakes on the next visit (about a minute).
- The Space only holds `deploy/huggingface/Dockerfile` and `README.md`. The code stays in the private GitHub repo and is pulled at build time with a read-only token.

## 1. Accounts and token

1. Sign up at <https://huggingface.co/join> (email only).
2. On GitHub, make a read-only token for the repo: **Settings → Developer settings → Fine-grained tokens → Generate new token**
   - Repository access: **Only select repositories → osint-hub**
   - Permissions: **Contents → Read-only**
   - Copy the token (starts with `github_pat_`).

## 2. Create the Space

<https://huggingface.co/new-space>

| Field | Value |
|---|---|
| Space name | `osint-hub` |
| SDK | **Docker → Blank** |
| Hardware | **CPU basic · free** |
| Visibility | **Public** (a private Space only opens for you) |

## 3. Secrets

Space → **Settings → Variables and secrets → New secret**:

| Name | Value |
|---|---|
| `GITHUB_TOKEN` | the `github_pat_…` token from step 1 (**required**) |
| `OPENSKY_CLIENT_ID`, `OPENSKY_CLIENT_SECRET` | from your `.env` (worldwide aircraft every ~90 s) |
| `FIRMS_MAP_KEY`, `AISSTREAM_API_KEY`, `ANTHROPIC_API_KEY` | optional, same as `.env` |

## 4. Add the two files

Space → **Files → Add file → Upload files**: drag in `deploy/huggingface/Dockerfile` and `deploy/huggingface/README.md` from the project (replace the Space's README) → **Commit**.

The build starts by itself (about 10 minutes; watch **Logs → Build**). The site is then at
`https://huggingface.co/spaces/YOUR_NAME/osint-hub`, or full-screen at `https://YOUR_NAME-osint-hub.hf.space`.

## Updating

After pushing new code to GitHub: Space → **Settings → Factory rebuild** (or change `CODE_VERSION` in the Space's Dockerfile).
