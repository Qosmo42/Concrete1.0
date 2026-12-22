# Fog Mode — Build Plan & Edge-Case Coverage

> Plan snapshot frozen 2026-12-19; current verified test counts live in the README and test suite. Companions: [README](../README.md), [EDGE-CASES](EDGE-CASES.md), [COPY-DECK](COPY-DECK.md), [DATA](DATA.md). Deadline: Sun 20 Dec 2026, 23:59 IST. All figures measured 2026-12-19 unless labelled inferred/guessed.

## 1. Scope freeze

### P0 — must ship
- Two-leg trip entry (train no or name, from/to station, date) + validation (422 with `{field, code}`).
- Adapters (`app/adapters/`): `replay` (default, deterministic), `railradar` (live when key present), `timetable` (railgrid snapshot / synthetic `fixtures/timetable.json`), `weather` (Open-Meteo visibility + dew-point; METAR `fltCat` cross-check is P1), `errors`; quota guard + cache.
- Pure risk engine (`app/engine/`): `evaluate(snapshot, now, memory)` -> Decision JSON (§2 canonical shape): `{v, state: "SAFE"|"WATCH"|"AT_RISK"|"MISSED"|"UNKNOWN", pMake, pLow, slackSec, sigmaSec, parts: {arrEst, depEst, walk, sigmaArr, sigmaWalk, sigmaDep, staleSec, fog}, reasons: [{ruleId, text, severity?}], nextService: {trainNo, dep, pMake, bufferMin, platform?, platformTentative?} | null, alternatives: [{trainNo, dep, pMake, status: "catchable"|"cant_make_it", bufferMin, platform?, platformTentative?}], nextCheckAt, explain: [{ruleId, margin, sentence}], provenance: {label: "LIVE"|"REPLAY"|"SIMULATED", sources: [{name, at, ageSec, basis}]}}`. No `confidence` field anywhere.
- State machine SAFE / WATCH / AT_RISK / MISSED / UNKNOWN; UNKNOWN only for missing or insufficient data (never from staleness alone for an already-AT_RISK trip); stale state rule (`STALE_HOLD_AT_RISK`; raw AT_RISK capped to WATCH via `STALE_CAP_WATCH`) + timetable-infeasible exception (§2 Engine thresholds); evidence-only clearing; last-service threshold 0.55; transition-only alerts + 10-min cooldown.
- Station platform-change fixture (15 stations, formula, `P(change) = 1 - 2/P`, expected buffer).
- Winter priors: the fog prior (station x month x hour-band) is wired into the decision (fogRisk -> walk buffer, σ_walk, earlier-service recommendation; e.g. Patna 07:00 = 0.336 -> +8 min buffer + earlier service). The winter delay prior (category x season; pjay-in, CC BY 4.0, 28.5M rows Feb 2025–Feb 2026, only 3 winter days sampled, upstream Kaggle MIT) is measured context only — not an input to pMake or σ (fog prior is wired; delay prior is not); ships as `fixtures/winter-delay-prior.json`.
- Next service: earliest catchable `nextService` + up to 3 later `alternatives` with catchability (pMake) badges; multi-station alternates (P1, cuttable — fixture alternates KOTA/SWM/BPL/ET/NGP/FZR carry P only, no walk estimate yet); day rollover.
- "Why this alert" arithmetic card, provenance chips, data-age badge, REPLAY/LIVE/SIMULATED badge, invariant footer.
- Alert delivery: SNS email only (`AlertEmail` parameter); transition-only; DLQ + idempotency via conditional write on `evidenceSeq`.
- AWS (ap-south-1): `infra/template.yaml` = SAM (21 resources, 9 parameters, 10 outputs) — DynamoDB on-demand single table + GSI1 (due trips); HTTP API (throttle burst 50 / rate 25); 3 Lambdas python3.12 arm64 256 MB (`app.api.lambda_handler.handler`, `app.worker.evaluate.handler`, `app.worker.alert.handler`; CodeUri `../dist-lambda`; timeouts 10 / 30 / 30 s); EventBridge Scheduler `rate(1 minute)` (conditional `EnableScheduler`); SNS email only (`AlertEmail` parameter); SQS DLQ + Lambda `EventInvokeConfig`; CloudWatch log groups (7-day retention); private S3 `WebBucket` + CloudFront `WebDistribution` (OAC, default `PriceClass_200`) + `WebUrlRewrite` CloudFront Function (`cloudfront-js-2.0`, viewer-request, appends `index.html` for directory URIs) + bucket policy (`WebMode=cloudfront` default; `WebMode=s3-website` fallback = S3 static website hosting with public-read bucket policy + website config, no CloudFront resources). Web = Next.js 16 static export (`web-next/out/`).
- Public no-sign-in demo: 5 preset trips + one-click "make my connection late" replay + honesty table.
- Tests: 5 golden scenarios + property tests, adapter contract tests, API validation, idempotency, wording number-check. 334 tests passing at last run (`tests/test_*.py`); the suite is complete.
- Docs: README, PLAN, EDGE-CASES, COPY-DECK, DATA, architecture diagram + service->job table + limits.

### P1 — if ahead
Telegram push via Lambda; Polly Hindi voice; Bedrock Nova Micro explainer (number-checked, template fallback); CloudWatch dashboard extras; METAR fltCat cross-check; platform slider; 2 more presets; multi-station alternates.

### P2 / roadmap only (writeup, no build)
Live RailRadar/NTES adapter at scale; corridor risk map; API for travel apps; SMS/WhatsApp; group travel; TDR assistance automation; bus/metro fallback; accessibility audit; open adapter SDK.

### Cut order (if behind, cut in this order)
Telegram -> Polly -> Bedrock explainer -> in-app banner (SNS only) -> CDN extras (default CloudFront domain only) -> multi-station alternates -> METAR fog (Open-Meteo only) -> extra presets -> Scheduler heartbeat (single rule + backoff) -> live adapter (replay-only demo).
**Never cut:** engine tests, stale state rule (hold AT_RISK / cap raw AT_RISK to WATCH), evidence-only clearing, honesty badge/provenance, deployed demo, number-checked wording.

## 2. Architecture

### Stack (actual)
- **Backend:** Python 3.12 + `uv` (`pyproject.toml`, `uv.lock`): FastAPI + Mangum, pydantic v2, httpx, boto3 (runtime-provided in Lambda; pruned from the bundle); dev: pytest, ruff.
- **Frontend:** `web-next/` — Next.js 16 App Router (React 19, TypeScript 7) with `output: 'export'`, `trailingSlash: true` -> static `out/` on S3 + CloudFront.
- **Infra:** AWS SAM (`infra/template.yaml`), region `ap-south-1`; `scripts/build-lambda.ps1` builds `dist-lambda/`; `scripts/deploy.ps1` deploys the stack and the static site.
- **Test status:** `tests/test_*.py` — 334 tests passing at last run; the suite is complete.

### File layout (Python 3.12 + uv, Next.js 16 static export, SAM)
```
app/
  engine/    types.py stats.py time.py platform.py fog.py risk.py next_service.py explain.py evaluate.py
  adapters/  railradar.py replay.py timetable.py weather.py errors.py
  worker/    evaluate.py alert.py
  api/       lambda_handler.py routes.py errors.py cors.py honesty.py
  main.py    FastAPI app (create_app); config.py fixtures.py store.py trips.py alerts.py
fixtures/    platform-change.json fog-prior.json winter-delay-prior.json timetable.json scenarios/*.json (5)
tests/       test_*.py (pytest: engine, golden, fog, platform, next service, monotonicity, properties, explain, fixtures, copy deck)
infra/       template.yaml samconfig.toml README.md
scripts/     build-lambda.ps1 deploy.ps1 gen_web_scenarios.py
web-next/    Next.js 16 App Router (React 19, TypeScript 7); output: 'export'; trailingSlash: true
  app/       routes: /, /demo, /scenarios, /scenarios/[id] x5, /how-it-works, /honesty;
             sitemap.ts robots.ts manifest.ts icon.svg
  components/** lib/** public/og.png scripts/check-seo.mjs
docs/        PLAN.md EDGE-CASES.md COPY-DECK.md DATA.md
```

### Commands
- Backend: `uv sync`; `uv run pytest -q`; `uv run ruff check app tests`; local API: `uv run fastapi dev app/main.py`.
- Frontend (`cd web-next`): `npm install`; `npm run typecheck` (`npx tsc --noEmit`); `npm run build`; `npm run check:seo` (976 checks at last run; 10 indexable pages; also checks generated scenarios against golden states). Regenerate mock scenarios from the repo root with `uv run python scripts/gen_web_scenarios.py`.
- Deploy: `.\scripts\build-lambda.ps1` (uv export `--frozen --no-dev --no-emit-project --no-hashes`, prunes boto3/botocore, `uv pip install --target dist-lambda --python-platform aarch64-unknown-linux-gnu --python-version 3.12 --only-binary :all:`, copies `app\` and `fixtures\`). `.\scripts\deploy.ps1`: preflight uv/node/npm/aws/sam -> `uv run pytest -q` unless `-SkipTests` -> build-lambda -> `sam validate`/`sam deploy` from `infra\` -> read outputs `ApiUrl`/`WebBucketName`/`WebDistributionId`/`WebUrl` -> bake `NEXT_PUBLIC_API_BASE`/`NEXT_PUBLIC_SITE_URL` -> `npm install` + `npm run build` in `web-next\` -> `aws s3 sync out s3://bucket --delete` -> CloudFront invalidation `/*`.

### DynamoDB single table
- `TRIP#<id>/META` -> `{tripId, v, legs[{trainNo, from, to, date, depPlan, arrPlan, platform}], walkMode, channels, quiet, state, nextCheckAt, dueAt, secretHash}`
- `FEED#<trainNo>#<startDate>/<observedAt>` -> `{source, observedAt, delayMin, platform, tentative, type(observed|scheduled), flags, ttl}`
- `STN#<code>/PARAM` -> `{platforms, islands, stepFree, median, p90, fogPrior, v}`
- `TRIP#<id>/MEM` -> `{state, evidenceSeq, lastAlertAt, lastAlertState, cooldownUntil, staleStreak, nextCheckAt}`
- `TRIP#<id>/DEC#<seq>` -> decision JSON
- GSI1 (`GSI1PK`/`GSI1SK`) indexes due trips by `dueAt`; conditional write on `evidenceSeq`; TTL on FEED and finished trips.

### Decision JSON (one canonical shape everywhere)
`{v, state: "SAFE"|"WATCH"|"AT_RISK"|"MISSED"|"UNKNOWN", pMake, pLow, slackSec, sigmaSec, parts: {arrEst, depEst, walk, sigmaArr, sigmaWalk, sigmaDep, staleSec, fog}, reasons: [{ruleId, text, severity?}], nextService: {trainNo, dep, pMake, bufferMin, platform?, platformTentative?} | null, alternatives: [{trainNo, dep, pMake, status: "catchable"|"cant_make_it", bufferMin, platform?, platformTentative?}], nextCheckAt, explain: [{ruleId, margin, sentence}], provenance: {label: "LIVE"|"REPLAY"|"SIMULATED", sources: [{name, at, ageSec, basis}]}}`

`nextService` = earliest catchable service (or null); `alternatives` = up to 3 later candidates. No `confidence` field anywhere; copy uses pMake ("Probability you make it") and pLow ("90% worst case"). `platform` / `platformTentative` are omitted when the platform is unknown (never cached, never invented).

### API
- `GET /api/health`
- `GET /api/meta` (provenance, honesty, limits, presets)
- `GET /api/demo` (5 demo presets with `tripId` + `token`; canonical scenario ids)
- `POST /api/trips` (201 `{id, token}`; 422 `{field, code, message}`)
- `GET /api/trips/{id}?token` (trip + latest decision + timeline)
- `DELETE /api/trips/{id}?token`
- `GET /api/trips/{id}/decision` (returns the canonical Decision JSON above)
- `GET /api/trips/{id}/timeline`
- `POST /api/trips/{id}/replay {scenario, speed}` (`speed` 1 | 2 | 4)

**Scenario ids:** backend scenario ids are exactly the 5 fixtures in `fixtures/scenarios/*.json`: `fog-morning-ndls`, `tight-change-howrah`, `last-train-home`, `stale-feed`, `both-legs-late`. Scenario lookup (`app/adapters/replay.py:SCENARIO_ALIASES`, used by replay and scenario opening) still accepts the legacy aliases `fog-ndls` -> `fog-morning-ndls` and `howrah` -> `tight-change-howrah` for older clients. The web presets and timelines are generated from the same fixtures by `scripts/gen_web_scenarios.py` into `web-next/lib/api/generated-scenarios.json` (each tick's `decision` is the engine's Decision JSON verbatim) and use these five canonical ids, titles and blurbs (`web-next/lib/api/mock.ts`), so `/api/meta`, `/api/demo`, the static `/scenarios/<id>/` pages, `/demo/?preset=<id>` deep links and the offline mock fallback all agree.

### Event flow
create -> DDB + dueAt -> EventBridge Scheduler `rate(1 minute)` invokes `EvaluateWorkerFunction` -> `store.list_due(now)` (GSI1) -> replay trips advance ticks / live trips call RailRadar + Open-Meteo weather (cache TTL, quota guard) -> fog prior -> `evaluate(snapshot, now, memory)` -> conditional write on `evidenceSeq` -> transition? code composer + numeric re-check -> SNS email publish (and/or async `AlertFunction`, shared policy in `app/alerts.py`; SQS DLQ + `EventInvokeConfig` on failure) -> reschedule (`dueAt` / `nextCheckAt`: SAFE 5m, WATCH 2m, AT_RISK 1m, stale backoff 2->10m, clamp to departure).

### Engine thresholds
- `slack = depEst - arrEst - walk` (seconds); `walk` EXCLUDES the 120 s boarding buffer.
- `pMake = Phi(slack/sigma)`; `pLow = Phi(slack/sigma - 1.28)`.
- Staleness: `stalenessSec = now - observedAt` (`parts.staleSec`); stale iff `stalenessSec > 600`.
- `sigma_stale = min(360, hypot(60, 0.5*stalenessSec))`; `sigma_arr_eff = stale ? sigma_stale : sigma_arr`; `parts.sigmaArr = sigma_arr_eff`; `sigma = max(60, hypot(sigma_arr_eff, sigma_walk, sigma_dep))` (sigma floor 60 s).
- State machine (hysteresis in pLow; `pLow = Φ(slack/σ − 1.28)`; pMake equivalents in brackets):
  - SAFE → AT_RISK when `pLow < 0.40` [`pMake < 0.848`]; SAFE → WATCH when `0.40 ≤ pLow < 0.50` [`pMake < 0.900`]
  - WATCH → AT_RISK when `pLow < 0.40`; WATCH → SAFE when `pLow > 0.60` [`pMake > 0.937`]
  - AT_RISK → WATCH when `pLow > 0.50` [`pMake > 0.900`]; otherwise it stays AT_RISK
  - Hysteresis gap 0.10 in pLow on each boundary (no flapping in `pLow ∈ (0.40, 0.50)`: previous AT_RISK stays AT_RISK, previous WATCH stays WATCH).
- Transition rule ids: `AT_RISK_EXIT` (AT_RISK→WATCH), `WATCH_ENTER` (SAFE→WATCH), `WATCH_EXIT` (WATCH→SAFE); existing `STALE_CAP_WATCH` / `STALE_HOLD_AT_RISK`; last-service threshold `0.55` (reason only); hysteresis via memory. These replace the earlier draft thresholds, which overlapped under `pLow = Φ(z − 1.28)`.
- Stale state rule: compute the raw state with the normal thresholds + hysteresis. If stale: (a) previous state AT_RISK -> state remains AT_RISK (`STALE_HOLD_AT_RISK`) — stale evidence never clears AT_RISK — unless data is missing (-> UNKNOWN); (b) otherwise a raw AT_RISK is capped to WATCH (`STALE_CAP_WATCH`); raw SAFE stays SAFE, raw WATCH stays WATCH. Exception: a timetable-infeasible plan (e.g. last service already gone per timetable, independent of the feed) may still raise AT_RISK/MISSED while stale. UNKNOWN is only for missing/insufficient data, never from staleness alone for an already-AT_RISK trip. Headline invariant: "Stale feed data never raises AT_RISK · AT_RISK clears only on fresh evidence" (except when the timetable itself makes the plan infeasible).
- MISSED iff `now >= depEst && arrEst > depEst`.
- Next service: candidate departure >= `arrEst + walk + 120 s` (the 120 s boarding buffer is added on top of walk here only; running days, rollover, same train excluded). `nextService` = earliest catchable (or null); `alternatives` = up to 3 later candidates with status `catchable` (dep >= `arrEst + walk + 120 s`) or `cant_make_it`.
- Counterfactual: reach-by time = `depEst - 120 s`; "If you're on platform {P} by {HH:MM IST}, you make it." (omit the platform clause if unknown).
- Platform: `change = clamp(ceil((4 + 0.40*d*D + V)*M), 6, 25)`, `d=(P-1)/3`, `D=1+0.25*max(0,2-F)`, `V=6 stairs / 4 step-free / 5 unknown`, `M=1.15 if P>=10`; same island 3 min. (Fixture note: TDL = 10 min by formula, not 11.)
- Fog wiring: the fog prior IS an engine input — `fogRisk = clamp01(P1k[station][month][band(hour)] * V(vis) * D(T-Td))`; `walk = median * (1 + 0.5*fog)`, `buffer += round(25 * fogRisk)`, `fogRisk >= 0.30` recommends booking one earlier service (`FOG_EARLIER_SERVICE`; Patna 07:00 = 0.336 -> +8 min buffer + earlier service). The winter delay prior is NOT an engine input and does not enter pMake or σ (measured context only).

## 3. Edge-case coverage
Full catalog: [EDGE-CASES.md](EDGE-CASES.md) — 11 groups, 103 IDs: 92 P0, 7 P1, 4 P2. Group counts (IDs / P0): T input 10 / 7, Z time 7 / 5, F feed 18 / 17, R risk 14 / 13, P platform 9 / 8 (numbering gap at P5: P1–P4, P6–P10), N next service 8 / 6, A alerts 9 / 9, I infra 12 / 11, S security 7 / 7, D demo 4 / 4, H honesty 5 / 5. P0 total 92; P1 7 (T7, Z6, F12, R13, P10, N3, I11); P2 4 (T8, T10, Z7, N8).

Top 5 most-missed (must be in tests and the video):
1. Stale feed never raises AT_RISK and never clears AT_RISK without fresh evidence.
2. Out-of-order update cannot regress state (monotonic `evidenceSeq`; test old-after-new).
3. Midnight rollover + last service (00:05 = +11 min; `p < 0.55` escalates).
4. Unknown/tentative platform: never cache, widen walk uncertainty; same island still 3 min.
5. Duplicate Lambda/EventBridge delivery must not double-alert (conditional write, transition-only send).

## 4. Test matrix

These rows are **required coverage**, not an implemented-test count. Test status: 334 tests passing at last run (`tests/test_*.py`); the suite is complete.

- **Engine (required):** the 5 golden scenarios in `fixtures/scenarios/*.json`, asserted tick by tick against each fixture's `expected` list:
  - `fog-morning-ndls` — SAFE → WATCH → AT_RISK ×4 → MISSED; REPLAY ground truth.
  - `tight-change-howrah` — WATCH → AT_RISK → AT_RISK → WATCH.
  - `last-train-home` — SAFE → SAFE → AT_RISK ×4 → MISSED; midnight rollover.
  - `stale-feed` — SAFE → WATCH → WATCH → AT_RISK ×4 → WATCH → SAFE; `STALE_CAP_WATCH` at 660 s, `STALE_HOLD_AT_RISK` at 1380 s, fresh clear at 1500 s.
  - `both-legs-late` — SAFE → AT_RISK → WATCH → SAFE.
  Plus properties (more slack never lowers pMake; no NaN; monotone evidence) + thresholds tested from both sides + hysteresis: SAFE→AT_RISK at `pLow < 0.40` (`pMake ≈ 0.848`); SAFE→WATCH at `0.40 ≤ pLow < 0.50` (`WATCH_ENTER`); no flapping in `pLow ∈ (0.40, 0.50)` (previous AT_RISK stays AT_RISK, previous WATCH stays WATCH); AT_RISK exit at `pLow > 0.50` (`AT_RISK_EXIT`); WATCH→SAFE at `pLow > 0.60` (`WATCH_EXIT`).
- **Time (required):** Z1–Z6 (UTC store, IST render, 00:05 next day, injected clock, x60 demo clock, future timestamp clamp).
- **Adapters (required):** contract tests on synthetic fixtures; quota guard; malformed JSON quarantine; provenance fields.
- **Feed (required):** F1–F18 classification (none / stale / out-of-order / conflict / null / negative / scheduled / tentative / cancelled / diverted / short-terminated / partial / rescheduled / date instances / future / malformed / huge).
- **API (required):** 422 codes, capability token, rate limit, locked CORS, injection strings escaped.
- **Alerts (required):** transition-only, cooldown, escalation bypass, all-clear once, number-check (regex every number in sentence == engine facts), never "you will miss".
- **Alerts rows (required):** **A4** quiet hours hold non-critical (SAFE->WATCH held inside the quiet window; AT_RISK escalation bypasses); **A5** MISSED follow-up sent once (second evaluate after MISSED sends nothing).
- **Next service rows (required):** **N5 + N6** cancelled later service skipped; already-departed later service skipped (candidate dep < now); N7 catchable iff dep >= `arrEst + walk + 120 s`.
- **Wording number-check (required):** for the counterfactual sentence: reach-by == `depEst - 120 s` rendered in IST; "If you're on platform {P} by {HH:MM IST}, you make it."; platform clause omitted when platform is unknown.
- **Honesty / UI rows (required):** **H1–H5** — provenance/basis labels (measured / inferred / guessed, source, age) on every number; honesty table present (does / does not / limits) with the winter delay prior labelled measured context only — not an input to pMake or σ; invariant footer text present ("Stale feed data never raises AT_RISK · AT_RISK clears only on fresh evidence · Screen colour is never the only signal · Every number in this text comes from the engine"); badge rules LIVE / REPLAY / SIMULATED.
- **Security (required):** **S6** grep test — no API keys / secrets / PII in logs or responses (e.g. the RailRadar key is never echoed back).
- **Demo / fallback (required):** **D3** live feed down -> replay or simulated fallback (adapter error/timeout falls back to a REPLAY / SIMULATED snapshot; provenance label reflects it).
- **Infra (required):** duplicate event idempotency, conditional write conflict retry, SNS failure -> DLQ, cold start, log retention.
- **E2E (required):** seed preset -> replay -> alert -> all-clear; no-sign-in demo; manual phone run.

## 5. Schedule (hour blocks; deadline 20 Dec 23:59 IST)
| Block | Work | Checkpoint |
|---|---|---|
| H0–1 | freeze scope, fixtures, repo skeleton | C0 |
| H1–4 | engine + tests | C1 engine green |
| H4–6 | adapters + next service | fixtures parse |
| H6–8 | API / DDB / worker | local API works |
| H8–10 | SAM deploy, SNS, Scheduler | C2 real alert seen |
| H10–12 | web + presets + why-card | public URL |
| H12–14 | e2e, honesty, invariant footer | C3 video-ready |
| H14–16 | record video, writeup, blog | video uploaded |
| H16–18 | submit, buffer | C4 submitted |

Slip = cut immediately in cut-order sequence.

## 6. Definition of Done
- Engine deterministic; golden + property tests green.
- Adapters parse fixtures with provenance and quota guard.
- API endpoints live (health, meta, demo, trips create/get/delete, decision, timeline, replay), 422 validation, capability token, rate limit.
- Clean `sam deploy` in ap-south-1; SNS subscription confirmed; DLQ alarm; 7-day log retention.
- Web: 5 presets, badge, why-card, platform-flip money-shot, honesty table (winter delay prior labelled measured context only — not an input to pMake or σ), invariant footer.
- <=3 min video shows stale cap (no spam), AT_RISK + next service, all-clear, architecture, limits.
- Writeup: problem, build, where AWS fits, hard part, AI tools listed, limits.
- README/docs updated; sources & licences present; no NTES captures committed.

## 7. Risks / unknowns
- Time is the main risk; freeze features 6h before deadline.
- RailRadar key pending; fixture-first so live adapter is optional at demo time.
- NTES ToS: capture local-only, never committed; repo fixtures synthetic or railgrid-derived.
- Bedrock/CloudFront may be on new-account verification hold; the template's `WebMode=s3-website` fallback implements this for the web (same static export via S3 static website hosting, no CloudFront resources).
- Winter delay prior is measured context only — not an input to pMake or σ (fog prior is wired; delay prior is not); only 3 winter days sampled.
- Official 77.12% punctuality figure unverified this session; label as unverified.
- Fog-season notices are press reports (no primary PDF); fog priors are airport-proxy METAR estimates; constants uncalibrated. The fog prior is wired into the decision (walk buffer, σ_walk, earlier-service recommendation).
