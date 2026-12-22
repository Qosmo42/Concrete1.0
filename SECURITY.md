# Model Radar v4 — security notes

v4 merges the live static-site base (`ai-models-radar`) with the FREE/BEST editions (v2) and the hardened server + security tests (v3-deploy). The AI assistant from v3 is **not** part of v4: there is no `/api/ai` endpoint, no `ai.js`, no OpenRouter key handling and no prompt forwarding. This file covers both deployment shapes: **static** (GitHub Pages / Cloudflare Pages / Netlify — no server) and **Node server** (local, Docker, Render, VPS).

## Data flow / trust boundaries

- **Static deployment:** browser ↔ static host only. No server-side code, no API keys, no cookies, no analytics. The only browser storage is the compare selection and the chosen edition in `localStorage`.
- **Node server deployment:** browser → same-origin static assets and `/api/*`; server → OpenRouter/models.dev for public catalogue data only. No user content is sent anywhere; no accounts, no chat, no third-party API keys.

## Implemented protections

### Static build (`dist/`, verified by `scripts/security-check.mjs` — 14 checks)
- No secrets/tokens in `dist/` (OpenRouter, Anthropic, OpenAI, Atlassian, GitHub, AWS, Slack patterns, private keys, `apiToken`).
- No `eval`, `new Function`, `document.write`, `insertAdjacentHTML` or `outerHTML` writes; HTML interpolation uses the `esc()` helper; chart tooltips use `textContent`.
- CSP meta tag: self-only by default, scripts and connections, no `unsafe-eval`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`.
- No inline `<script>` blocks or `on*` handlers; only two local scripts (`config.js`, `app.js`); all `target="_blank"` links carry `rel="noopener noreferrer"`; no `http://` resource URLs.
- `dist/_headers` for Cloudflare Pages/Netlify: CSP with `frame-ancestors 'none'`, nosniff, frame deny, no-referrer, permissions policy, HSTS, COOP/CORP, cache rules.
- No AI code in the static build (`ai.js` does not exist in v4; `/api/ai` is absent).

### Server mode (verified by `security-check.mjs` — 13 checks + `security-test.mjs` — 10 endpoint tests)
- Security headers on every response: CSP, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, COOP/CORP, `X-Permitted-Cross-Domain-Policies`, HSTS when `NODE_ENV=production`.
- No CORS headers at all (same-origin only).
- **Same-origin guard:** `POST /api/refresh` rejects requests whose `Origin` header does not match the request `Host` (403).
- **Host guard:** `ALLOWED_HOSTS` allowlist when set; otherwise a loopback-bound server only answers to `127.0.0.1` / `localhost` / `[::1]` (DNS-rebinding protection). Defaults to binding `127.0.0.1:8792`.
- `/api/refresh`: per-IP rate limit (default 5 per hour) plus a global cooldown (default 60 s); `Retry-After` returned on 429.
- `/api/events`: capped at 500 concurrent SSE clients.
- Server timeouts: 15 s request, 10 s headers, 65 s keep-alive.
- Static files are served from an explicit allowlist (no directory traversal or listing); `CNAME`, `server.mjs`, `.env`, `openrouter.key` and `data/` are not served. Unauthenticated/unknown API paths return a JSON 404 with security headers.
- No `/api/ai` endpoint exists; `POST`/`GET /api/ai` and `/ai.js` return 404.
- Docker runs as the unprivileged `node` user; no secrets in the image; health check included.
- No runtime dependencies (Node built-ins only), so there is no dependency tree to audit.

## How to verify

```powershell
npm run check               # syntax: server + front-end + scripts
node security-check.mjs     # source guard (12 checks)
node security-test.mjs      # starts an isolated temp server, 10 endpoint checks
node scripts/export-static.mjs
node scripts/security-check.mjs   # static dist scan (14 checks)
```

Latest local results for v4: source guard 12/12, endpoint tests 10/10, static scan 14/14 (run these again after any change).

## Public-deployment checklist

- [ ] Run all checks above; confirm zero failures.
- [ ] Node server: set `NODE_ENV=production`, `HOST=0.0.0.0`, `ALLOWED_HOSTS`, `TRUST_PROXY=1`, and add host/edge rate limits + WAF for public traffic.
- [ ] Static hosting: keep the Cloudflare DNS record **DNS only** (grey cloud) for GitHub Pages custom domains; scan the live URL with securityheaders.com / Mozilla Observatory.
- [ ] Enable GitHub secret scanning + push protection for the repo (even though no secrets are needed).
- [ ] Optional: add `.well-known/security.txt` with a contact address.

## Known limitations

- The refresh rate limit is in-memory per server process: fine for a single instance/local use; use edge/platform rate limiting for multi-instance public traffic.
- `/api/refresh` is public but same-origin + rate-limited + cooldown protected; for admin-only refresh, add authentication. The static site never exposes it (the refresh button only re-checks the published snapshot).
- GitHub Pages ignores `dist/_headers` (CSP still applies via the HTML meta tag); Cloudflare Pages/Netlify honour the full header set.
- Free PaaS tiers may sleep or have ephemeral disks; the cached snapshot covers cold starts.
- These are local/functional checks, not a guarantee. For a high-profile launch also run OWASP ZAP baseline, SSL Labs, container scan (Trivy/Grype) if containerised, and an independent review.
