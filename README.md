# Fog Mode

**Will you make your connecting train in the fog?** Fog Mode tells you before you sprint — and says honestly when it doesn't know yet.

Built for **WeMakeDevs Winter Hacks** (Bharat Builds Tour Event 03, with AWS Builder Center). New work, Dec 17–20 2026.

## The problem

> "You're taking two trains home and your first train is running late. Enter both legs of the trip and get a heads-up if your connection is at risk, with the next service you could take. The hard part: Deciding when to send an alert when train updates are patchy and the time it takes to change platforms varies."

Stack tags: EventBridge, Lambda, DynamoDB, SNS. Theme: winter and the festive season — make winter easier for someone.

**The winter moment — who this is for.** It is a December evening. A student is taking two trains home. The first train runs late in fog, the junction's platform can change, and the connection is 15–20 minutes. Do you sprint over the footbridge or give up and book the next train?

The facts behind that moment, each measured, inferred or simulated with its basis shown:

- Fog season is Dec–Feb. **06:00–09:00 IST was the worst fog band in every one of the 12 station-months measured** (Delhi, Lucknow, Patna and Amritsar airport METAR proxies, Dec 2025–Feb 2026).
- December 2025, share of hours with visibility under 1 km: **Delhi 33.7%, Lucknow 34.7%, Patna 27.5%, Amritsar 53.2%**.
- **Patna 07:00: fog risk 0.336 → +8 min walk buffer** and a suggestion to book one earlier service.
- Platform changes vary: a same-island change is 3 minutes; an estimated cross-footbridge change at New Delhi (16 platforms) is 12 minutes. At Howrah a flip from platform 1 to 3 turns a 3-minute walk into 7 (simulated).
- Winter delay context (pjay-in/indian-railways-delays, CC BY 4.0, 28.5M rows, only 3 winter days sampled) is **measured context only — not an input to pMake or σ (the fog prior is wired; the delay prior is not)**.

## What Fog Mode does

- **Enter both legs** — train 1 from → change station → train 2 to, with dates and times. No account, no sign-in.
- **Get one decision card** — state **SAFE / WATCH / AT_RISK / MISSED / UNKNOWN**, "Probability you make it" (`pMake`) and "90% worst case" (`pLow`), with the arithmetic and data age beside it.
- **Get a heads-up before you sprint** — an SNS email alert on state escalation (transition-only, 10-minute cooldown).
- **See the next services you can still catch** — each marked catchable or can't-make-it, with a counterfactual: "If you're on platform P by HH:MM IST, you make it."
- **Hear "we don't know yet" honestly** — when the feed is stale the result is capped or held; UNKNOWN is reserved for missing data.
- **Try a 30-second replay** — five labelled scenarios (`REPLAY` / `SIMULATED`) with a tick-by-tick timeline.

## Try the demo

**Live demo:** http://fog-mode-webbucket-pbixaaup7afb.s3-website.ap-south-1.amazonaws.com/

Served by S3 static website hosting (`WebMode=s3-website`, HTTP only) because this new AWS account is pending CloudFront verification; the template default is private S3 + CloudFront (see the deployment note under *How Fog Mode uses AWS*).

Public, no sign-in. Five replays, each a deep link into the demo:

| Scenario | What happens | Link |
|---|---|---|
| `fog-morning-ndls` (`REPLAY`) | 12952 → 12002 at New Delhi: SAFE → WATCH → AT_RISK → MISSED in a fog-stretched change | http://fog-mode-webbucket-pbixaaup7afb.s3-website.ap-south-1.amazonaws.com/demo/?preset=fog-morning-ndls |
| `tight-change-howrah` | 12840's platform flips 1 → 3 (walk 3 → 7 min), then back: WATCH → AT_RISK → WATCH | http://fog-mode-webbucket-pbixaaup7afb.s3-website.ap-south-1.amazonaws.com/demo/?preset=tight-change-howrah |
| `last-train-home` | Midnight rollover and last-service escalation at New Delhi: SAFE → AT_RISK → MISSED | http://fog-mode-webbucket-pbixaaup7afb.s3-website.ap-south-1.amazonaws.com/demo/?preset=last-train-home |
| `stale-feed` | Feed silent for 11 minutes: `STALE_CAP_WATCH` at 660 s, `STALE_HOLD_AT_RISK` at 1380 s, fresh clear at 1500 s | http://fog-mode-webbucket-pbixaaup7afb.s3-website.ap-south-1.amazonaws.com/demo/?preset=stale-feed |
| `both-legs-late` | Leg 1 18 min late, leg 2 12 min late too — slack recovers, two-step exit to SAFE | http://fog-mode-webbucket-pbixaaup7afb.s3-website.ap-south-1.amazonaws.com/demo/?preset=both-legs-late |

The same five scenarios also have static write-ups under `/scenarios/`, the full maths is at `/how-it-works/` and the honesty ledger at `/honesty/`.

## Why you can trust it

- **A probability with uncertainty.** `pMake = Φ(slack/σ)` and the 90% worst case `pLow = Φ(slack/σ − 1.28)`. When the feed goes silent, σ widens: `σ_stale = min(360 s, hypot(60 s, 0.5·stalenessSec))` (capped at 360 s).
- **Hysteresis bands, so it never flaps.** pLow thresholds 0.40 / 0.50 / 0.60: AT_RISK enters below 0.40 and exits to WATCH only above 0.50; WATCH exits to SAFE only above 0.60.
- **Stale evidence never raises or clears AT_RISK.** A raw AT_RISK is capped at WATCH (`STALE_CAP_WATCH`); an existing AT_RISK is held (`STALE_HOLD_AT_RISK`) until fresh evidence arrives. A timetable-infeasible plan (e.g. last service already gone) may still escalate.
- **Code-decided, number-checked wording.** Rules choose the words; a test extracts every number from the rendered sentence and asserts it equals the engine output. It never says "you will miss it".
- **Provenance everywhere.** Every decision is labelled LIVE ● / REPLAY ◐ / SIMULATED ○; every source is measured / inferred / guessed with its age. One honesty table.
- **UNKNOWN only for missing data** — never for staleness alone.

Sample from the honesty table ([full table on `/honesty/`](http://fog-mode-webbucket-pbixaaup7afb.s3-website.ap-south-1.amazonaws.com/honesty/)):

| Claim | Basis | Source |
|---|---|---|
| Delhi (VIDP) December fog: 33.7% of hours under 1 km | measured | IEM ASOS METARs, Dec 2025; airport proxy for NDLS |
| NDLS: 16 platforms, 3 footbridges, step-free | measured | Wikipedia infoboxes; OSM refs corroborate |
| Platform-change formula constants (4 + 0.40·d·D + V) | inferred | Heuristic over the 15-station fixture; TDL = 10 min |
| Fog stretch: +50% platform-change time at full fog risk | guessed | Uncalibrated heuristic |
| Probability you make it (pMake) and 90% worst case (pLow) | inferred | Risk engine: Φ(slack/σ), Φ(slack/σ − 1.28) |
| Winter delay prior, Mail/Express (MEX): p90 95 min | measured | pjay-in/indian-railways-delays (CC BY 4.0), 3 sampled winter days; context only |
| Stale feed cap: stale data never raises AT_RISK; AT_RISK clears only on fresh evidence | inferred | State-machine rule, shown in the Stale feed scenario |

Full maths and formulas: `/how-it-works/`. Honesty ledger, data-source licences and limits: `/honesty/`.

## How Fog Mode uses AWS

| Service | Job |
|---|---|
| EventBridge Scheduler | `rate(1 minute)` heartbeat (conditional `EnableScheduler`) → evaluate worker |
| Lambda ×3 (python3.12, arm64, 256 MB) | `ApiFunction` (FastAPI + Mangum, 10 s timeout); `EvaluateWorkerFunction` (30 s); `AlertFunction` (30 s) |
| DynamoDB (on-demand, single table) | trips, memory, decisions, feed cache, station params; GSI1 finds due trips by `dueAt` |
| SNS topic (email) | transition-only alerts, 10-minute cooldown, escalation bypasses; `AlertEmail` parameter |
| API Gateway HTTP API | `/api/*` routes + OPTIONS preflight; throttle burst 50 / rate 25 |
| SQS DLQ + Lambda `EventInvokeConfig` | async failures of both workers after 2 retries; 14-day retention |
| CloudWatch Logs | one log group per Lambda, 7-day retention |
| S3 + CloudFront (or S3 static website) | Next.js static export. Template default (`WebMode=cloudfront`): private bucket + OAC + `PriceClass_200` + CloudFront Function `WebUrlRewrite` (cloudfront-js-2.0, viewer-request) appends `index.html` for directory URIs. Live demo: `WebMode=s3-website` (S3 static website hosting, public-read bucket policy, HTTP only) — see deployment note |
| SAM (`infra/template.yaml`, `ap-south-1`) | 21 resources / 9 parameters / 10 outputs; estimated ~$0.25/month at hackathon scale, mostly free tier |

Scripts: `scripts/build-lambda.ps1` builds the arm64 bundle in `dist-lambda/`; `scripts/deploy.ps1` runs preflight, tests, `sam deploy`, `npm run build` and the S3 sync (plus a CloudFront invalidation in `cloudfront` mode). Region `ap-south-1`.

**Deployment note (live demo):** the live stack runs with `WebMode=s3-website`. S3 static website hosting serves the same Next.js export over HTTP (ACLs blocked, ownership `BucketOwnerEnforced`, public-read bucket policy only). The template default is `cloudfront` (private bucket, OAC, `WebUrlRewrite`); we switched because a brand-new AWS account cannot create CloudFront resources until account verification clears (AWS: up to two days). Switching back is `.\scripts\deploy.ps1 -WebMode cloudfront`.

## Architecture

```
browser → S3 static website (Next.js static export)                ← public demo, no sign-in
           (template default: CloudFront → private S3)
   │
   └─ /api/* → API Gateway HTTP API → ApiFunction (FastAPI + Mangum) → DynamoDB

EventBridge Scheduler (rate 1 minute)
   → EvaluateWorkerFunction
       → adapters: RailRadar (best effort, live) · Open-Meteo (fog) · timetable
       → risk engine (pMake, pLow, hysteresis, stale rule)
       → DynamoDB (decision + next check)
       → AlertFunction → SNS topic → email
```

## Quickstart & tests

```powershell
uv sync
uv run pytest -q                              # 334 passed
uv run ruff check app tests scripts/gen_web_scenarios.py
uv run fastapi dev app/main.py                # local FastAPI service

cd web-next
npm install
npm run dev                                   # local Next.js site
npm run build                                 # static export to out/
npm run check:seo                             # PASS, 976 checks, 0 failures

# from the repo root: regenerate web fixtures from the Python engine
uv run python scripts/gen_web_scenarios.py

# deploy (AWS CLI + SAM CLI + Node required)
scripts\deploy.ps1
```

## Data, sources & licences

| Source | What it is | Licence / terms |
|---|---|---|
| IEM ASOS METARs (Delhi, Lucknow, Patna, Amritsar) | station × month × hour-band fog prior, Dec 2025–Feb 2026; **wired** into `fogRisk` → walk, `σ_walk`, earlier-service suggestion at ≥ 0.30 | free archive, credited; METAR observations public domain |
| Open-Meteo | live visibility and dew-point depression (hourly) | CC BY 4.0 data; free API non-commercial |
| NOAA/AWC METAR, Ogimet | historical METAR reference (live `fltCat` cross-check not wired yet) | public domain / (c) Ogimet |
| RailRadar | live delay and platform adapter at runtime (best effort; cache schedule/lookup in DynamoDB) | non-commercial, credited in-app, no bulk redistribution |
| railgrid-india (snapshot 15 Dec 2026) | timetable, station master, next-service candidates | MIT; per-source data in its data-sources.json (OSM parts ODbL) |
| OpenStreetMap / Overpass | platform-geometry sanity check | ODbL 1.0, © OpenStreetMap contributors |
| pjay-in/indian-railways-delays (Hugging Face) | winter delay prior (28.5M rows, Feb 2025–Feb 2026, only 3 winter days sampled) — **measured context only — not an input to pMake or σ (the fog prior is wired; the delay prior is not)** | CC BY 4.0; upstream Kaggle MIT |

- **Platform-change fixture:** 15 stations, min/typical/max platform-change times; platform counts are measured (Wikipedia infoboxes, OSM refs corroborate), footbridge counts / step-free flags / formula are inferred.
- **Timetable and demo scenarios:** synthetic or railgrid-derived fixtures. **No NTES data is committed or called.** Fog Mode is not affiliated with Indian Railways, IRCTC or NTES.
- Details: [docs/DATA.md](docs/DATA.md). Code: MIT.

## Limits & what we didn't do

- Fog constants and fogRisk shaping are **uncalibrated estimates**; visibility is not delay minutes. Fog priors come from airport METARs, not line-side visibility.
- No real-data Brier score or backtest. The 5 scenarios are labelled fixtures, not live accuracy claims.
- The live RailRadar adapter has not been verified end-to-end without an API key; without a key the app falls back honestly to SIMULATED data.
- The timetable in fixtures is synthetic / snapshot-based; next-service candidates do not confirm running days. Multi-station alternates carry platform counts only.
- The winter delay prior is measured context only — not an input to pMake or σ (the fog prior is wired; the delay prior is not). Only 3 winter days were sampled; it is a prior, not a prediction.
- The 77.12% national punctuality figure could not be re-verified this build — treat it as unverified.
- **Fog Mode is a decision aid, not a guarantee.** Data can be late or missing; platforms change. Always check station displays.

## AI coding tools

- Built with AI coding assistance: **OpenCode** (agentic coding harness; subagents used for planning, building and review).
- Primary model: **DeepSeek V4.1 Flash** via `opencode-go`; other models assisted some review and exploration steps.
- Every change was verified by running the tests, linters and builds: **334 Python tests**, ruff clean, TypeScript check, static export build, and **976 SEO checks** (0 failures).

## Team / credits

Solo build by **Ayush Katiyar** — https://github.com/Ayush24katiyar
Built for **WeMakeDevs Winter Hacks** (Bharat Builds Tour Event 03, with AWS Builder Center). New work, Dec 17–20 2026.

## How it decides (maths in one screen)

- `slack = depEst − arrEst − walk` (seconds). `walk` excludes the 120 s boarding buffer; the buffer is added only in next-service catchability (`dep ≥ arrEst + walk + 120 s`) and the counterfactual reach-by (`depEst − 120 s`).
- `walk = median(platform 1 → platform 2) × (1 + 0.5 · fog)`; `σ_walk = (p90 − median) / 1.28`; `σ = max(60 s, hypot(σ_arr_eff, σ_walk, σ_dep))`.
- `stalenessSec = now − observedAt`; stale iff > 600 s. Then `σ_stale = min(360 s, hypot(60 s, 0.5 · stalenessSec))` replaces `σ_arr`.
- `pMake = Φ(slack / σ)`; `pLow = Φ(slack / σ − 1.28)` (one-sided 90% lower bound). There is no separate confidence figure.

**State machine (hysteresis in pLow; pMake equivalents in brackets):**

- SAFE → AT_RISK when `pLow < 0.40` [`pMake < 0.848`]; SAFE → WATCH when `0.40 ≤ pLow < 0.50`.
- WATCH → AT_RISK when `pLow < 0.40`; WATCH → SAFE when `pLow > 0.60` [`pMake > 0.937`].
- AT_RISK → WATCH when `pLow > 0.50` [`pMake > 0.900`]; otherwise it stays AT_RISK.
- The 0.10 gap on each boundary makes flapping impossible in `pLow ∈ (0.40, 0.50)`.
- **Stale rule:** raw AT_RISK capped at WATCH (`STALE_CAP_WATCH`); previous AT_RISK held (`STALE_HOLD_AT_RISK`); raw SAFE/WATCH unchanged; UNKNOWN only for missing data; a timetable-infeasible plan may still raise AT_RISK/MISSED while stale.
- MISSED when `now ≥ depEst` and `arrEst > depEst`. Last-service threshold `pMake < 0.55` adds the last-service reason. Alerts are transition-only with a 10-minute cooldown; escalation bypasses it.
- `nextService` = earliest catchable service (`dep ≥ arrEst + walk + 120 s`), `alternatives` = up to 3 later candidates. Counterfactual: "If you're on platform P by HH:MM IST, you make it."

### Platform-change fixture (formula)

`change = clamp(ceil((4 + 0.40·d·D + V)·M), 6, 25)` with `d = (P − 1)/3`, `D = 1 + 0.25·max(0, 2 − F)`, `V = 6 stairs-only / 4 step-free / 5 unknown`, `M = 1.15 if P ≥ 10`. Same island = 3 min. `P(change) = 1 − 2/P`.

15-station fixture (platforms P, footbridges F, step-free, change min): NDLS 16/3/y/12 · GZB 6/2/y/9 · ALJN 7/2/y/9 · TDL 7/1/u/10 · CNB 10/3/y/11 · PRYJ 10/3/u/12 · JHS 8/2/y/9 · LDH 7/2/u/10 · BSB 12/2/y/11 · DDU 8/2/u/10 · PNBE 10/4/y/11 · BJU 9/2/u/11 · MTJ 14/2/u/13 · AGC 6/2/u/10 · UMB 7/2/u/10.

### Winter-fog prior (wired)

- Fog protocol Dec 1 – Feb 28. `fogRisk = clamp01(P1k[station][month][band(hour)] × V(vis) × D(T − Td))`, with `D = exp(−0.18·max(0, depression − 1))`.
- `fogRisk` stretches the walk and `σ_walk`, adds `round(25 × fogRisk)` minutes of buffer, and at `fogRisk ≥ 0.30` suggests booking one earlier service (Patna 07:00 = 0.336 → +8 min + earlier service). Labelled "winter-fog estimate".
- **Winter delay prior** (pjay-in, CC BY 4.0, 28.5M rows, 3 winter days sampled): p50 16–21 / p80 47–61 / p90 80–113 min in winter vs 12–13 / 40–45 / 73–85 baseline. **Measured context only — not an input to pMake or σ (the fog prior is wired; the delay prior is not).**

### Golden scenarios (same fixture drives tests, replay API, demo and static pages)

| Preset | Label | States | Exercises |
|---|---|---|---|
| `fog-morning-ndls` | REPLAY | SAFE → WATCH → AT_RISK → MISSED | Fog-stretched walk, 12952 → 12002 at NDLS |
| `tight-change-howrah` | SIMULATED | WATCH → AT_RISK → WATCH | Platform flip 1 → 3 and back, walk 3 → 7 min |
| `last-train-home` | SIMULATED | SAFE → AT_RISK → MISSED | Midnight rollover, last-service escalation |
| `stale-feed` | SIMULATED | SAFE → WATCH → AT_RISK → WATCH → SAFE | `STALE_CAP_WATCH`, `STALE_HOLD_AT_RISK`, fresh clear |
| `both-legs-late` | SIMULATED | SAFE → AT_RISK → WATCH → SAFE | Leg 2 delay recovers slack, two-step exit |

Generated into `web-next/lib/api/generated-scenarios.json` by `scripts/gen_web_scenarios.py`; each tick's decision is the engine's Decision JSON verbatim.

## Event context

Built for WeMakeDevs Winter Hacks (Bharat Builds Tour Event 03 with AWS Builder Center), December 2026.

## Edge cases

- Midnight rollover (00:05 connection belongs to the next service day; times held as UTC epoch and rendered in IST, no DST).
- No later service → last-service escalation; next services empty.
- Missing feed / null delay / cancelled leg → UNKNOWN, not stale. Stale is capped or held, never silently treated as fresh.
- Timetable-infeasible plan (e.g. last service already gone) may still raise AT_RISK/MISSED while stale.
- Platform missing → unknown; platform chip shown only when reported, never cached or invented.
- Full catalogue: [docs/EDGE-CASES.md](docs/EDGE-CASES.md).

## Repo map

- `app/engine/` — pure risk engine (stats, time, platform, fog, risk, next_service, explain, evaluate).
- `app/adapters/` — RailRadar, weather, timetable, replay.
- `app/worker/` — schedule-driven evaluate worker and alert worker.
- `fixtures/` — synthetic scenarios, platform-change fixture, fog and winter-delay priors.
- `infra/template.yaml` — SAM stack; `scripts/` — bundle, deploy and scenario generator.
- `web-next/` — Next.js 16 static export (landing, demo, scenarios, how-it-works, honesty).

## Docs

- [Copy deck & UX system](docs/COPY-DECK.md)
- [Data playbook: recipes, priors, licences](docs/DATA.md)
- [Edge-case catalog](docs/EDGE-CASES.md)
- [Build plan](docs/PLAN.md)
- [Video script](docs/VIDEO-SCRIPT.md)
- [Submission answers](docs/SUBMISSION.md)
- [Infra notes](infra/README.md)
- [Web app notes](web-next/README.md)
