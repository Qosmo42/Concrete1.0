# Deploying Model Radar v4 (Node server mode)

There are two ways to run v4:

1. **Static website (recommended, free):** `scripts/export-static.mjs` → `dist/` → GitHub Pages / Cloudflare Pages / Netlify (same pipeline as the live `https://radar.revai.dev/` base). See `DEPLOYMENT.md`.
2. **Node server (this guide):** the same dashboard served by the hardened Node server with live refresh, SSE updates and rate-limited manual refresh. No API keys are needed. Use Docker, Render, Fly.io/Railway or a small VPS.

## Before you deploy

1. Run the checks: `npm run check`, `node security-check.mjs`, `node security-test.mjs`.
2. No secrets are required: v4 has no AI assistant and reads only public catalogs (OpenRouter, models.dev).
3. Set in production: `NODE_ENV=production`, `HOST=0.0.0.0`, `PORT` (host-provided), `TRUST_PROXY=1` behind a proxy/PaaS, and `ALLOWED_HOSTS=<your hostname(s)>`.
4. Set `REFRESH_RATE_MAX` and `REFRESH_COOLDOWN_MS` for expected traffic; put edge rate limiting in front for public deployments.

## Option A — Render (quickest)

1. Push `ai-models-radar-v4` as its own repository (never the parent folder).
2. Render → New → Blueprint → select the repo (uses `render.yaml`) or create a Web Service manually:
   - Build: `npm install --omit=dev`
   - Start: `node server.mjs`
   - Health check: `/api/health`
3. Environment: `NODE_ENV=production`, `HOST=0.0.0.0`, `TRUST_PROXY=1`, `ALLOWED_HOSTS=<service>.onrender.com`.
4. First deploy can take a minute (catalogue fetch); the free plan sleeps after inactivity (cold start ~30–50 s).

## Option B — Docker / any container host

```powershell
cd ai-models-radar-v4
docker build -t ai-models-radar-v4 .
docker run --rm -p 8080:8080 -e ALLOWED_HOSTS=localhost:8080,127.0.0.1:8080 ai-models-radar-v4
```

The image runs as the unprivileged `node` user, binds `0.0.0.0:8080`, includes `public/`, creates `data/` at runtime and has a container health check. Mount a volume at `/app/data` if you want snapshots to persist across container restarts.

## Option C — VPS with Caddy (HTTPS)

- Run the container (or `node server.mjs` under systemd) on `127.0.0.1:8080`.
- Caddy reverse proxy with automatic HTTPS:
  `radar.example.com { reverse_proxy 127.0.0.1:8080 }`
- Set `NODE_ENV=production`, `TRUST_PROXY=1`, `ALLOWED_HOSTS=radar.example.com`.

## Post-deploy checklist

- `curl -I https://<host>/` shows CSP, nosniff, frame deny, referrer policy, COOP and HSTS (with HTTPS).
- `curl https://<host>/api/health` returns `{ok:true,...}`.
- `curl -X POST https://<host>/api/refresh -H "Origin: https://evil.example"` → 403 (same-origin guard).
- `curl -X POST https://<host>/api/ai` → 404 (AI endpoint intentionally absent).
- Open the site: edition switch (BEST/FREE), Models, Compare, Sources, Platforms.
- Re-run `security-test.mjs` after any server change.

## Troubleshooting

- **403 Forbidden host** — add the public hostname to `ALLOWED_HOSTS` (comma-separated, include port if non-standard).
- **403 Cross-origin request rejected** — `POST /api/refresh` must come from the same origin as the site.
- **429 Too many requests** — refresh rate limit / cooldown (`REFRESH_RATE_MAX`, `REFRESH_COOLDOWN_MS`).
- **Stale catalogue** — the server refreshes every `REFRESH_MINUTES` (default 5); manual refresh is rate-limited with a 60 s cooldown.
- **Port already in use** — the server falls forward to the next free port; check the startup log for the URL.
