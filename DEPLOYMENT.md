# Deploying Model Radar as a public website

Model Radar is now **deployable as a static website**: the browser loads plain HTML/CSS/JS plus one JSON snapshot (`data/snapshot.json`). There is no server, database, login or API key in the public build, so the cheapest and safest way to host it is a free static host with a scheduled build that refreshes the snapshot.

## Model Radar v4 — what changed in this folder

Model Radar v4 merges the live base (the folder that serves https://radar.revai.dev/) with the FREE/BEST editions from v2 and the hardened server + security tests from v3-deploy. The static deployment pipeline below is unchanged, with three differences:

- The header has an **ALL / FREE / BEST edition switch** (client-side only; works the same in static mode). ALL is the default (full 340-model catalogue, same scope as the live base); BEST shows benchmarked models (40 at launch); FREE shows zero-cost / free-tier models (13 at launch).
- There is **no AI assistant** in v4: the v3 assistant panel, `/api/ai` endpoint and API-key handling were deliberately removed, so v4 needs no API keys and makes no third-party calls from the browser.
- The scheduled workflow cron is `7,37 * * * *` (offset from the top of the hour) to reduce GitHub cron delays.

### Next scheduled rebuild check

GitHub Actions `schedule` runs had not fired in the first hours after the base launch while the cron was `*/30 * * * *`; the live `model-radar` repo uses the offset cron `7,37 * * * *` instead. v4's workflow (`.github/workflows/build.yml`) is CI only — it builds and runs the security scans on push and manual dispatch, with no schedule and no deploy step.

## Live deployment of the base (20 December 2026)

| Item | Value |
|---|---|
| Public URL | **https://radar.revai.dev/** — currently served by the base folder (`ai-models-radar`). v4 is not deployed and must not be deployed: it ships no `CNAME` and its workflow does not publish to GitHub Pages. |
| Repository | https://github.com/revatverma/model-radar (public, branch `main`) |
| DNS | Cloudflare DNS: `CNAME radar -> revatverma.github.io`, **DNS only (grey cloud)** — keep it unproxied for GitHub Pages certificate issuance/renewal |
| Old URL | https://revatverma.github.io/model-radar/ redirects (301) to the custom domain |
| Change detection | Repository variable `SNAPSHOT_URL = https://radar.revai.dev/data/snapshot.json` |
| Rebuild schedule | GitHub Actions cron `7,37 * * * *` (every 30 minutes, offset from the top of the hour to reduce GitHub cron delays) |
| Security scan | 14/14 checks passed locally and on every deploy |

The rest of this guide explains the options and steps that were used, plus alternatives (Cloudflare Pages, Netlify) and optional next steps such as redirects for `revai.dev` / `www.revai.dev`.

| | Local live mode (unchanged) | Public static mode (new) |
|---|---|---|
| Start | `node server.mjs` → http://127.0.0.1:8792/ | `node scripts/export-static.mjs` → `dist/` uploaded to a static host |
| Data | Node server fetches OpenRouter + models.dev every 5 min, pushes SSE | GitHub Actions (or another scheduler) rebuilds `dist/` every 30 min; the page polls `data/snapshot.json` every 60 s and hot-swaps when a new build appears |
| Refresh button | Triggers a server fetch | Re-checks the snapshot URL (no server-side trigger possible on static hosting) |
| Secrets | None | None — nothing secret is shipped |

---

## 1. Where to deploy — cheapest and best options

| Host | Cost | Rebuild every 30 min | Repo visibility | Verdict |
|---|---|---|---|---|
| **GitHub Pages + GitHub Actions** | Free for public repos | Native `schedule` cron in the included workflow | Public repo | **Recommended for your first website** — one account, one push, no extra services, no card |
| **Cloudflare Pages** | Free tier, generous bandwidth, fast global CDN | Needs an external trigger (Cloudflare Worker cron or GitHub Actions hitting a Deploy Hook) | Public or private repo | Best CDN/bandwidth and keeps code private; slightly more setup for scheduled rebuilds |
| **Netlify** | Free tier | Build Hook called by an external cron | Public or private | Simple; `netlify.toml` is already included |
| **Vercel** | Free Hobby tier | External cron needed on Hobby | Public or private | Works as a pure static host; no built-in 30-min cron on Hobby |
| **Render / Railway / Fly.io running `server.mjs`** | Free/paid compute | Built in | — | **Not recommended**: `server.mjs` is a local single-user server (no auth on `POST /api/refresh`, no rate limiting); it would need hardening for public traffic. Static hosting removes that risk entirely. |

**Bottom line:** cost is **$0** on GitHub Pages (public repo) or Cloudflare Pages. The only optional cost is a custom domain (roughly $10–15/year).

> Hosting quotas change; check the provider's current free-tier limits before launch. GitHub Pages has soft bandwidth/build limits and Actions scheduled jobs can be delayed during busy periods — fine for this dashboard.

---

## 2. Deploy to GitHub Pages — step by step (about 10 minutes)

The repository must be **the `ai-models-radar` folder only**.

> **Security warning:** never `git init`/push the parent `C:\test-claude-openrouter` folder. It contains local secrets (`jira\jira.config.json` with your Atlassian API token, `.claude\settings.local.json` and `%USERPROFILE%\.claude\settings.json` with API keys). `ai-models-radar` contains no secrets.

### A. Test the build locally (optional but recommended)
```powershell
cd C:\test-claude-openrouter\ai-models-radar
node scripts/export-static.mjs
node scripts/security-check.mjs
node scripts/preview-static.mjs --port 8798
# open http://127.0.0.1:8798/ and check Overview, Models, Compare, Platforms, Sources
```
`security-check.mjs` must print `14/14 checks passed`.

### B. Put the folder on GitHub
1. Create a GitHub account (if needed) and enable two-factor authentication.
2. On GitHub: **New repository** → name `model-radar` → **Public** → do **not** add a README/.gitignore/licence (this folder already has them) → Create.
3. In PowerShell:
```powershell
cd C:\test-claude-openrouter\ai-models-radar
git init -b main
git config user.name "Your Name"
git config user.email "you@example.com"
git add .
git status                # confirm only ai-models-radar files are staged, no data/, dist/ or secrets
git commit -m "Model Radar static site with scheduled catalogue rebuild"
git remote add origin https://github.com/<your-username>/model-radar.git
git push -u origin main
```
If Git asks for credentials, sign in through the browser window (Git Credential Manager) or use a fine-grained personal access token limited to this repository.

### C. Turn on GitHub Pages
1. Repository → **Settings → Pages**.
2. Under **Build and deployment → Source**, choose **GitHub Actions**.
3. Repository → **Actions** → **Build and deploy Model Radar** → **Run workflow** (or wait for the push-triggered run).
4. Wait 1–3 minutes. The workflow builds the catalogue, runs the security check, uploads `dist/` and deploys it. The deploy step prints the URL.
5. Your site is live at `https://<your-username>.github.io/model-radar/`.

### D. Enable change detection between builds (optional, recommended)
Repository → **Settings → Secrets and variables → Actions → Variables → New repository variable**:
- Name: `SNAPSHOT_URL`
- Value: `https://<your-username>.github.io/model-radar/data/snapshot.json`

Each scheduled build then downloads the currently published snapshot, diffs it against fresh data, and keeps the **What changed** feed accurate across rebuilds (new models, price moves, capability and platform changes).

### E. Custom domain + HTTPS (optional)
1. Buy a domain (any registrar).
2. GitHub → **Settings → Pages → Custom domain**: enter `radar.yourdomain.com` and Save (this commits a `CNAME` file).
3. At your DNS provider add a `CNAME` record: `radar` → `<your-username>.github.io`.
4. Back in Pages settings tick **Enforce HTTPS** once the certificate is issued (minutes to a few hours).
5. Update the `SNAPSHOT_URL` variable to `https://radar.yourdomain.com/data/snapshot.json`.

---

## 3. Alternative: Cloudflare Pages (best CDN, private repo allowed)
1. Push `ai-models-radar` to GitHub as above (can be **private**).
2. Cloudflare dashboard → **Workers & Pages → Create → Pages → Connect to Git** → pick the repo.
3. Build settings: Framework preset **None**, Build command `node scripts/export-static.mjs`, Build output directory `dist`.
4. Environment variables: `NODE_VERSION=22`, `BUILD_INTERVAL_MINUTES=30`.
5. Deploy. `dist/_headers` is honoured automatically (CSP, HSTS, nosniff, frame deny, referrer policy, permissions policy, cache rules).
6. Scheduled rebuild: Cloudflare Pages has no built-in cron on the free plan. Either
   - create a **Deploy Hook** (Settings → Builds & deployments → Deploy hooks) and call it every 30 min from a Cloudflare Worker Cron Trigger or a free cron service, or
   - keep the included GitHub Actions schedule and add a final step calling the Deploy Hook (or simply use GitHub Pages).
7. Optional: add your custom domain under **Custom domains**; HTTPS is automatic.

## 4. Alternative: Netlify
1. Push the repo, then Netlify → **Add new site → Import an existing project** → choose the repo.
2. `netlify.toml` already sets build command `node scripts/export-static.mjs`, publish dir `dist`, Node 22 and the 30-minute label.
3. Scheduled rebuilds: **Site settings → Build & deploy → Build hooks** → create a hook and trigger it from an external cron every 30 min. `dist/_headers` applies the security headers.

---

## 5. Security: what is already in place, and what to keep in mind

### Built in and verified by `scripts/security-check.mjs` (14/14 passing)
- **No secrets in the published files** — scanned for OpenRouter/Anthropic/OpenAI keys, Atlassian tokens, GitHub tokens, AWS keys, Slack tokens, private keys and `apiToken` fields. The public build uses no API keys at all.
- **Strict Content-Security-Policy** — `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'; frame-ancestors 'none'` (meta tag + `_headers`). No `unsafe-eval`, no remote scripts, no third-party requests.
- **Security headers** in `dist/_headers` — `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy` locking camera/mic/geolocation/etc., `Strict-Transport-Security`, `Cross-Origin-Opener-Policy`, `Cross-Origin-Resource-Policy`.
- **XSS defences** — zero dependencies, no `eval`/`new Function`/`document.write`/`insertAdjacentHTML`; every API string inserted into HTML goes through `esc()`; chart tooltips are built with `textContent`; no inline `<script>` or `onclick=` handlers.
- **Safe external links** — all `target="_blank"` links carry `rel="noopener noreferrer"` (17 in app.js, 4 in index.html).
- **No mixed content** — everything is relative or HTTPS.
- **No tracking** — no cookies, no analytics, no fonts/CDNs called; the only browser storage is the compare selection in `localStorage`.
- **No server attack surface in production** — static files only; no forms, no uploads, no auth, no database, no `POST` endpoints. The local `server.mjs` is not deployed.
- **Minimal CI permissions** — v4's CI workflow (`.github/workflows/build.yml`) uses `contents: read` only; it has no `pages: write` / `id-token: write` permissions and no deploy step. No repository secrets are needed.
- **Clean artifact** — `dist/` contains only the whitelisted static files (no `.env`, backups, source maps, `server.mjs` or config files); it is gitignored and never published by v4.

### Before and after you go live
- [ ] Run `node scripts/security-check.mjs` locally and confirm it passes (the CI workflow also fails on any finding; v4 itself does not deploy).
- [ ] Confirm `git status` contains **no** `jira.config.json`, `.env`, `*.bak`, or anything from the parent folder before the first push.
- [ ] Turn on **2FA** for GitHub; for a public repo enable **Settings → Code security → Secret scanning + Push protection** (free) and Dependabot alerts (there are no npm dependencies, so supply-chain risk is minimal).
- [ ] Don't commit personal data. To add a security contact later, create `dist/.well-known/security.txt` (or `public/.well-known/security.txt`) with `Contact: mailto:you@yourdomain.com`.
- [ ] After the first deploy, scan the live URL with **securityheaders.com** and **Mozilla Observatory** (target A/A+). GitHub Pages ignores `_headers`, but the CSP meta tag and HTTPS still apply; use Cloudflare Pages/Netlify if you want the full header set graded.
- [ ] Visit the live site in a private window, confirm the padlock/HTTPS, click through Models → Compare → Sources, open one external link, test on a phone.
- [ ] (Live site only, repo `model-radar`) Wait for the next scheduled build (~30 min) and confirm “Snapshot built” updates; if it does not, open the Actions tab and check the latest run.
- [ ] Optional: submit the URL to Google Search Console / Bing Webmaster; add analytics only if you accept the privacy trade-off (then update the CSP and the Sources tab text).
- [ ] Optional: choose a licence for your code (MIT/Apache-2.0) and keep the source attribution visible — the Sources tab already credits OpenRouter, models.dev, Artificial Analysis and Design Arena. Review their terms before heavy commercial use or redistribution.

### Things people often miss
- GitHub disables scheduled workflows after **60 days of repository inactivity** — re-enable from the Actions tab, or push a commit, or move the schedule to Cloudflare.
- GitHub Actions `schedule` is best-effort: under load a 30-minute job can start late or occasionally be skipped. The page still works; it just shows an older build time. Cloudflare + Deploy Hook is more punctual if that matters.
- GitHub Pages needs the repository to be **public** on the free plan; Cloudflare Pages/Netlify allow private repos.
- Free tiers are for personal/demo projects — a popular site can hit soft limits or need a paid plan; Cloudflare Pages has the most generous free bandwidth.
- Your site is informational, not financial advice; prices and benchmarks change — the “Snapshot built” time and Sources tab already make freshness explicit.
- Keep your local live dashboard (`node server.mjs`, port 8792) for development; the public site is a rebuilt snapshot of the same normaliser.

---

## 6. How the CI build works (v4 does not deploy)

```
GitHub Actions (push to main / manual — .github/workflows/build.yml, CI only)
  └─ node scripts/export-static.mjs
       ├─ fetch OpenRouter /api/v1/models + models.dev /api.json (public, no keys)
       ├─ normalise with the same functions server.mjs uses
       ├─ diff against previous snapshot → data/meta.changes
       └─ write dist/ (index.html, app.js, charts.js, config.js, data/snapshot.json, _headers …)
  └─ node security-check.mjs + node scripts/security-check.mjs   (fail the build on any finding)
  └─ (no deploy step — dist/ is discarded)

Live site (separate repo `model-radar` only):
  GitHub Actions (push / every 30 min / manual)
    └─ export-static --previous <old snapshot> → security-check → GitHub Pages → https://radar.revai.dev/
Visitor browser
  └─ loads static files; polls ./data/snapshot.json every 60 s; hot-swaps when versionId changes
```

`dist/data/snapshot.json` is about 1 MB and `dist/` about 1.3 MB — well inside every free static host's limits.

## 7. Troubleshooting
- **Pages URL returns 404** — Settings → Pages → Source must be **GitHub Actions**, and the workflow run must have completed; for project sites the URL includes the repo name (`/<repo>/`).
- **Workflow fails at "Export static catalogue"** — an upstream source was unreachable; rerun it from the Actions tab. The previous deployment stays live because the new build never uploads.
- **Workflow fails at "Pre-deploy security check"** — read the FAIL line; do not bypass it.
- **Site loads but shows "Could not load the model catalog yet"** — `data/snapshot.json` was not deployed; check the artifact contains `data/snapshot.json`.
- **Data looks old** — scheduled workflows paused or delayed; run the workflow manually or check whether GitHub disabled the schedule after 60 days.
- **Custom domain not secure** — wait for DNS + certificate, then enable **Enforce HTTPS**.

## 8. Can Claude help with the deployment?
Yes — the code side is ready. Claude cannot create accounts or enter your passwords, but once you have a GitHub account you can either follow section 2 yourself, or ask Claude to run the git commands, watch the workflow, and verify the live URL. If you install GitHub CLI (`winget install GitHub.cli`) and sign in with `! gh auth login`, Claude can create the repository and check the Actions run for you.

Sources: [GitHub Pages docs](https://docs.github.com/en/pages) · [GitHub Actions scheduled workflows](https://docs.github.com/en/actions/writing-workflows/choosing-when-your-workflow-runs/events-that-trigger-workflows#schedule) · [Cloudflare Pages docs](https://developers.cloudflare.com/pages/) · [Netlify docs](https://docs.netlify.com/) · [OWASP Secure Headers Project](https://owasp.org/www-project-secure-headers/) · [securityheaders.com](https://securityheaders.com/)
