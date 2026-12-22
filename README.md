# Model Radar v4 — live AI model intelligence dashboard

Model Radar v4 merges the **live GitHub Pages base** (`ai-models-radar`, serving https://radar.revai.dev/) with the **FREE / BEST editions** from v2 and the **hardened server + security tests** from v3-deploy — without the AI assistant.

> v4 is a new, self-contained folder (`ai-models-radar-v4`). Existing folders and the live site `https://radar.revai.dev/` (built from `ai-models-radar`) were not modified. v4 is build/verify only: it ships no `CNAME` and its GitHub Actions workflow does not deploy, so the only live site stays `https://radar.revai.dev/` served from the `model-radar` repository.

## What is in v4

| Area | Source | What it adds |
|---|---|---|
| Base dashboard | `ai-models-radar` (live) | Overview, Models, Platforms, Compare, Sources; 340 models / 57 labs / 330 platforms; charts with table twins; market intel; static export + `config.js` static mode; snapshot cache-buster; CSP/OG meta; `CNAME`; GitHub Actions + Netlify config; `DEPLOYMENT.md` |
| ALL / FREE / BEST editions | `ai-models-radar-v2-best` / `v2` + new ALL mode | Edition switch in the header: **ALL** (default — the full 340-model catalogue, identical scope to the live base), **BEST** (models with an AA Intelligence Index, ranked by intelligence; 40 models at launch) and **FREE** (zero-cost base models or free-tier offers, free-value sort; 13 models at launch). Edition-specific hero stats, lede, badge, KPIs, charts, leaderboard and title. The choice is remembered in `localStorage` (`modelRadar.edition.v4`). |
| Hardened server | `v3-deploy` | Security headers (CSP, HSTS in production, nosniff, frame deny, no-referrer, permissions policy, COOP/CORP), host-header guard, per-IP rate limit + global cooldown on `/api/refresh`, SSE client cap (500), request/header/keep-alive timeouts, explicit static-file allowlist, no wildcard CORS. Dockerfile (non-root), Render config, `.env.example`. |
| Extra hardening (v4) | new | Same-origin (`Origin`) check on `POST /api/refresh`; loopback-only host guard by default; `127.0.0.1` default bind; `CNAME` is not served by the Node server; zero API keys and zero runtime dependencies. |
| Security tests | `v3-deploy` + new | `security-check.mjs` (source guard, 12 checks), `security-test.mjs` (10 endpoint checks incl. cross-origin 403, foreign Host 403, `/api/ai` removed, `/ai.js` 404), `scripts/security-check.mjs` (static `dist/` scan, 14 checks). |

### Deliberately not carried over from v3

- **AI assistant** (`public/ai.js`, `POST /api/ai`, OpenRouter chat proxy, API-key handling, AI rate limits): removed by decision — v4 needs no API keys and sends no prompts to third parties.
- **Serverless/Vercel variant** from v3-deploy: redundant with the static export + GitHub Actions pipeline; keeps v4 small.

## Quick start (local live mode)

```powershell
cd C:\test-claude-openrouter\ai-models-radar-v4
node server.mjs            # http://127.0.0.1:8792/  (or start-model-radar.cmd)
```

No API keys, no configuration. The dashboard starts in **ALL** edition (full catalogue); click **FREE** or **BEST** in the header to switch.

## Build and verify the static website (GitHub Pages / Cloudflare Pages / Netlify)

```powershell
npm run check                 # syntax: server, front-end, scripts
node security-check.mjs       # source guard (12 checks)
node security-test.mjs        # isolated temp server + 11 endpoint security checks
node scripts/export-static.mjs
node scripts/security-check.mjs   # static dist/ scan (14 checks)
node scripts/preview-static.mjs   # http://127.0.0.1:8795/ with production headers
```

Or all at once: `npm run verify` (check + source guard + endpoint tests).

The static build keeps the base behaviour: 2 script files (`config.js`, `app.js`), no AI code, polls `./data/snapshot.json` every 60 s (with a cache-busting query for GitHub Pages' ~10-minute CDN cache), hot-swaps on a new `versionId`, and the included GitHub Actions workflow rebuilds and runs the security scans on push and manually (CI only — it does not deploy anywhere).

## API (local/server mode)

| Endpoint | Purpose |
|---|---|
| `GET /api/models` | Normalised snapshot: `meta`, `models`, `labs`, `platforms`, `changes`. |
| `GET /api/status` | Sync state, next refresh, source health. |
| `POST /api/refresh` | Trigger a sync (same-origin only, per-IP rate-limited, 60 s cooldown). |
| `GET /api/events` | Server-Sent Events (`updated`, `status`, `hello`), capped at 500 clients. |
| `GET /api/health` | Health probe. |

There is **no** `/api/ai` endpoint and no AI key handling in v4.

## Environment variables

| Variable | Default | Notes |
|---|---|---|
| `PORT` / `MODEL_RADAR_PORT` | `8792` | Preferred port (falls forward if busy). |
| `HOST` | `127.0.0.1` | Set `0.0.0.0` in containers/PaaS (Dockerfile/render.yaml do this). |
| `ALLOWED_HOSTS` | (empty) | Comma-separated Host allowlist — set in production. Loopback binds only answer to localhost names. |
| `TRUST_PROXY` | off | `1` behind a reverse proxy / PaaS to read `X-Forwarded-For` / `CF-Connecting-IP`. |
| `REFRESH_RATE_MAX` | `5` | Refresh triggers per hour per IP. |
| `REFRESH_COOLDOWN_MS` | `60000` | Minimum gap between refresh triggers. |
| `REFRESH_MINUTES` | `5` | Catalogue auto-refresh interval. |
| `NODE_ENV` | (unset) | `production` enables HSTS. |
| `MODEL_RADAR_NO_OPEN` | (unset) | `1` = do not open a browser on start. |

## Files

| Path | Purpose |
|---|---|
| `server.mjs` | Hardened Node server (local/PaaS) + exports normaliser for the static export. |
| `public/index.html`, `styles.css`, `app.js`, `charts.js` | Dashboard (base + FREE/BEST editions). |
| `public/config.js` | Runtime mode config (static export overwrites `dist/config.js`). |
| `scripts/export-static.mjs` | Static website builder (`dist/`). |
| `scripts/security-check.mjs` | Pre-deploy scan for `dist/` (14 checks). |
| `scripts/preview-static.mjs` | Local preview with production headers. |
| `security-check.mjs` | Source-tree security guard (12 checks). |
| `security-test.mjs` | Endpoint security tests (isolated temp server, 11 checks). |
| `.github/workflows/build.yml` | CI build + security scan on push (no deploy; live site stays on `model-radar`). |
| `Dockerfile`, `render.yaml`, `.env.example`, `DEPLOY.md` | Node-server deployment options (Docker, Render, VPS). |
| `DEPLOYMENT.md`, `SECURITY.md` | Static-site runbook (incl. custom domain) and security notes. |

## Security summary

- No secrets, no API keys, no outbound calls from the browser; `data/` and `dist/` are gitignored.
- Strict CSP (meta + header), HSTS in production, nosniff, frame deny, no-referrer, permissions policy, COOP/CORP, no CORS headers.
- Same-origin enforcement on `POST /api/refresh`, host-header guard, refresh rate limit + cooldown, SSE cap, timeouts, static allowlist, generic error messages.
- No eval / dynamic code; HTML interpolation through `esc()`; chart tooltips via `textContent`; external links carry `rel="noopener noreferrer"`.
- Zero runtime dependencies (`npm audit` has nothing to audit).

## Caveats

Prices are OpenRouter list prices at sync time; benchmark coverage is partial and republished from OpenRouter's catalog (Artificial Analysis, Design Arena); platform matching via models.dev is a conservative lower bound. Editions scope the dashboard: **ALL** (default) shows the full 340-model catalogue, **BEST** shows the 40 benchmarked models, and **FREE** shows the 13 zero-cost / free-tier models at launch. Full notes are in `SECURITY.md` and the Sources tab.
