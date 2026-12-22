# v4 comparison — what came from where

Model Radar v4 is a new folder (`ai-models-radar-v4`). No existing folder was modified.

| Source folder | What it was | What v4 takes | What v4 leaves behind |
|---|---|---|---|
| **`ai-models-radar`** (base — live on GitHub Pages at https://radar.revai.dev/) | Original dashboard + static-site deployment pipeline | **Everything as the base**: Overview / Models / Platforms / Compare / Sources, 340 models, 4 charts with table twins, market intel, static export (`scripts/export-static.mjs`), static mode + cache-buster, CSP/OG meta, `CNAME`, 14-check `scripts/security-check.mjs`, preview server, GitHub Actions + Netlify config, `DEPLOYMENT.md` | Nothing removed |
| **`ai-models-radar-v2`** | FREE edition variant (default FREE) + BEST toggle | FREE edition logic and copy, edition CSS, leaderboard/spotlight sections (as part of the v2-best merge below) | Default-FREE behaviour (v4 defaults to ALL) |
| **`ai-models-radar-v2-best`** | BEST edition default (with FREE toggle) | Edition switch UI and logic (extended with a new **ALL** mode), hero stats, KPIs, charts, leaderboard, spotlight, free-tier charts, edition-aware Sources cards | BEST-only default scope (v4 adds ALL as default so the full 340-model base view is preserved) |
| **`ai-models-radar-v3`** | v2-best + AI assistant front-end (`ai.js`) | Nothing unique beyond v3-deploy (v3 is a subset of v3-deploy) | AI assistant |
| **`ai-models-radar-v3-deploy`** | v3 + hardened server, Docker/Render configs, security docs & tests | Hardened `server.mjs` (security headers, CSP, host guard, refresh rate limit + cooldown, SSE cap, timeouts, allowlist), `Dockerfile`, `render.yaml`, `.env.example`, `SECURITY.md`, `DEPLOY.md`, `security-test.mjs` ideas, static source guard | **AI assistant removed** (`public/ai.js`, `POST /api/ai`, OpenRouter key handling, AI rate limits and prompt forwarding — kept in v3/v3-deploy only); serverless/static variants (redundant with the base static pipeline) |

## New in v4 (not in any earlier folder)
- **ALL edition (default)** alongside FREE and BEST: ALL shows the full 340-model catalogue (same scope as the live base); BEST shows the 40 benchmarked models; FREE shows the 13 zero-cost / free-tier models. The choice is remembered in `localStorage` (`modelRadar.edition.v4`).
- **Same-origin `Origin` guard** on `POST /api/refresh` (cross-origin → 403) and a stricter default host guard (loopback binds only answer to localhost; `ALLOWED_HOSTS` for production).
- **Default bind `127.0.0.1:8792`**; `CNAME` is not served by the Node server; API surface is only `/api/models`, `/api/status`, `/api/refresh`, `/api/events`, `/api/health`.
- **Offset GitHub cron** `7,37 * * * *` (avoids GitHub's top-of-hour high-load window that delayed the base's `*/30` schedule).
- `security-test.mjs` now checks 10 endpoint behaviours including `/api/ai` and `/ai.js` returning 404 and no AI strings in served HTML.

## Verification results (local, 20 Dec 2026)
| Check | Result |
|---|---|
| `npm run check` (syntax) | PASS |
| `node security-check.mjs` (source guard) | **12/12 PASS** |
| `node security-test.mjs` (isolated endpoint tests) | **10/10 PASS** |
| `node scripts/export-static.mjs` | 340 models · 57 labs · 452 variants · 330 platforms · dist 1,303 KB |
| `node scripts/security-check.mjs` (dist scan) | **14/14 PASS** |
| Headless Chrome, live mode (port 8797) | ALL 340 → BEST 40 → FREE 13 → ALL 340; Sources cards; Compare (4 models, 46 rows); 390 px mobile; **0 console errors / 0 failed requests** |
| Headless Chrome, static build (port 8796) | Same edition flow; Sources shows “Static build & rebuild pipeline”; no AI panel/script (`/ai.js` 404); **0 console errors** |
| AI assistant in v4 | Absent: no `public/ai.js`, `/api/ai` and `/ai.js` return 404, 0 AI references in served HTML/JS, no API-key handling |
| v3 / v3-deploy | Untouched — AI assistant and key handling remain there |
