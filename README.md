# TraceGuard — prove the release evidence, not just the agent's confidence

**45 unsafe release approvals → 0** on a matched synthetic QA evidence suite, using a local tool-calling model and Sentry Agent Tracing.

[**Open the interactive evidence explorer**](https://bettymgt.github.io/traceguard-public/) · [92-second narrated demo](https://youtu.be/4baWYb2Vdvg) · [Sentry Challenge submission and original trace screenshots](https://dev.to/mengistu_bethlehem_0d4674/my-qa-agent-made-45-unsafe-release-approvals-sentry-showed-why-3cin)

TraceGuard is a sandbox for a version-aware QA release agent. A green check from a previous build is not sufficient proof that the next build is safe. The model recommends GO, NO_GO or BLOCKED; the application verifies revision provenance and enforces the decision contract. There is no deployment access, production integration or production dataset.

## Guided release review

[**Would you ship? — blind release decision**](https://bettymgt.github.io/traceguard-public/decision-lab.html). Review three recorded, synthetic scenarios without seeing the recorded verdicts first. Choose GO, NO_GO or BLOCKED; then compare your choice with the reference and guarded policies. In the stale-evidence scenario, inspect the recorded refresh before deciding. The review does not collect votes, run a new model or generate telemetry; it is an educational decision exercise, not a new experiment.

**Portable release decision reports.** After choosing a verdict, open or download the selected scenario’s self-contained HTML report (also linked from guided review). The report distinguishes Playwright assertions from delivered receipts, model proposals from gate verdicts, and Sentry observations from CI-manifest fields. It includes a suggested QA follow-up, normalized receipt hashes, pinned archive links, and explicit verification limits. [Missing proof](https://bettymgt.github.io/traceguard-public/reports/missing-auth-proof.html) · [Stale evidence](https://bettymgt.github.io/traceguard-public/reports/stale-all-invoice.html) · [Healthy control](https://bettymgt.github.io/traceguard-public/reports/healthy.html). No new experiment or Cloud ingestion.

[**Start the guided review — no login**](https://bettymgt.github.io/traceguard-public/replay.html). Compare the reference and guarded outcomes on three selected pairs of the separately recorded 12-audit Cloud smoke, then inspect Chromium evidence, normalized telemetry and the release verdict. The confirmed missing-auth-proof warning and observed token counts are explicitly distinguished from the other CI-only child-span summaries. The Sentry stage now compares both policies using the exact observed chat-token counts and physical tool-span counts, plainly separating the Cloud observations from CI-manifest verdicts. A separate comparison above the replay is generated from the validated original 228-audit archive, showing both unsafe approvals and successful eligible approvals. This is a replay of recorded evidence, not a new inference run or production claim.

Rebuild: `node scripts/build-judge-replay.mjs`. Verify with `CHROMIUM_PATH=/usr/bin/chromium python scripts/test-judge-replay.py` (omit the environment variable if using Playwright's own Chromium).

## Interactive evidence explorer

[**Open the live explorer — no login required**](https://bettymgt.github.io/traceguard-public/) or [download the standalone HTML file](docs/index.html) (save it and open in a browser). No install, account, model, Sentry credentials, or network requests are needed to inspect the recorded data. Filter all 114 matched pairs by fixture, round or outcome; inspect proposals, final decisions, expected oracles, refreshes, retries, provider tokens and latency. Follow the links to the original Sentry screenshots in the submission. This is a visualization of the archived CSV, not a live Sentry dashboard or reconstructed span timeline.

Rebuild from the canonical data: `node scripts/build-explorer.mjs`. The script first runs the original campaign verifier; the explorer embeds the source CSV and its SHA-256. The CSV download is byte-identical to the archive. Optional browser regression: install Python Playwright and its Chromium browser, then execute `python scripts/test-explorer.py` (or set `CHROMIUM_PATH` to an installed Chromium binary).

## Supplemental fault injection — local evidence, not Sentry traces

The explorer now links directly to the **original published Sentry screenshots** for stale evidence, fresh failure and veto, and has a separate interactive fault lab. Six synthetic cases inject timeouts before a first response, during a stale-evidence refresh, or after a previously valid PASS is explicitly re-read. A non-timeout error checks that retries are bounded and error-specific. The existing guard handles every case with a scripted optimistic GO proposal. Actual local span attributes record each physical R1 read, retry, and observed result; the fixture oracles are explicit. No network calls, new model inference, tokens, cost estimates or cloud trace receipts are claimed. These are read-only evidence faults, not transactional-write/idempotency tests.

Reproduce the lab: `node scripts/verify-timeout-lab.mjs --check` (6/6 exact guarded verdicts; 5/6 injected GO proposals vetoed). Run `node scripts/build-explorer.mjs` to validate and embed the archive. Run `npm test` for the original 83 tests plus supplemental explorer, SDK and browser receipt-contract regressions. The original 228-run CSV and original tests remain unchanged. The campaign source is preserved at the pinned [pre-hardening snapshot](https://github.com/Bettymgt/traceguard-public/tree/913e6eb244a459795a90c1dfa1426acf374b72c9).

## Supplemental Sentry SDK diagnostic — a green span is not a safe release

[Inspect the SDK evidence in the explorer](https://bettymgt.github.io/traceguard-public/#sdk-lab). Four controlled audits run the unchanged guard with a scripted model and the real Sentry Node SDK (11.28.0), sending envelopes **only to a temporary localhost receiver**. A lab-only warning is captured inside the agent root when the model proposes GO and the guard vetoes it.

| Scenario | SDK root status | Model → final decision | Correlated warning |
|---|---|---|---|
| Stale PASS, refresh timeout, current FAIL | ok | GO → NO_GO | Yes |
| Stale PASS, two refresh timeouts | ok | GO → BLOCKED | Yes |
| Current PASS | ok | GO → GO | No |
| Synthetic model failure | error | BLOCKED → BLOCKED | No |

The receiver verifies all 4 root receipts, the child spans' actual trace and parent IDs, the observed R1 revision/attempt sequence, and both warning events' trace **and root span** IDs. The two near misses are notable precisely because their root status is `ok`. Removing one root from a copy of the observed receipt list tests reconciliation: a missing root is *unverified*, never treated as success. This is simulated receipt loss, not an actual crashed process.

Reproduce: `node scripts/verify-sentry-evidence.mjs --check`. The [normalized receipt archive](evidence/sentry-sdk-lab.json) publishes only allowlisted attributes; raw SDK envelopes, IDs and machine metadata are not retained. No raw prompts or token counts were included in the observed envelopes. There is no Sentry Cloud upload, external model request, deployed warning rule or new model-performance measurement. The 228 historical audits and their original conclusions remain separate.

## Supplemental browser-backed release lab — real Playwright observations

[Explore the separate browser evidence](https://bettymgt.github.io/traceguard-public/release-lab/results.html). The isolated Chromium run in [this passing GitHub Actions job](https://github.com/Bettymgt/traceguard-public/actions/runs/51034695740/job/157567390317) executed 18 UI checks (six builds × three requirements) and observed all five intentionally injected assertion failures. The normalized [browser receipts](evidence/playwright-receipts.json) bind observations to source and contract hashes. These are actual browser assertions against a deliberately synthetic checkout, not independently authenticated production evidence.

The receipt-driven comparator crosses 15 authored cases, six evidence orders and two scripted model policies (180 paired comparisons). It records 48 unsafe reference GO decisions vs 0 guarded in the 90 optimistic-double pairs. The stronger full-contract double with bounded recovery achieves 90/90 with **both** policies, so no additional gain over that comparator is claimed. These are deterministic policy checks with browser evidence and injected receipt faults, not new independent AI runs. [Reproduce the lab](scripts/release-lab/README.md); inspect [all comparison outcomes](evidence/browser-backed-campaign.json).

### Real local-model smoke on browser evidence (22 December 2026)

A separate [successful model CI run](https://github.com/Bettymgt/traceguard-public/actions/runs/51035767317/job/157571036979) ran Qwen2.5 1.5B via local Ollama on four browser-receipt scenarios under both policies. Exact decisions: 1/4 reference vs 4/4 guarded; unsafe GO: 2 vs 0. The real Sentry SDK localhost receiver verified all eight agent roots and their model/tool descendants, including token usage, and one warning linked to the exact guarded trace and root span (model GO → BLOCKED for missing evidence). [Normalized smoke results](evidence/local-model-smoke.json). This small, exploratory run is separate from the historical 228 audits and scripted browser matrix. It demonstrates SDK transport and correlation locally, **not a new Sentry Cloud receipt**. No warning is emitted unless a real GO proposal is vetoed.

### Sentry Cloud receipt reconciliation — 22 December 2026

[Judge-facing evidence](https://bettymgt.github.io/traceguard-public/release-lab/results.html#cloud-proof) · [Actual CI run](https://github.com/Bettymgt/traceguard-public/actions/runs/51039062379/job/157582277940) · [Normalized verification](evidence/cloud-smoke-2026-12-22.json). Twelve additional actual Qwen2.5 1.5B audits (six paired scenarios) used browser receipts and local Ollama. Exact verdicts: 2/6 reference vs 6/6 guarded; unsafe GO: 3 vs 0. Sentry Explore returned 12 distinct agent-root traces for the unique CI batch; the SHA-256 digest of sorted trace IDs exactly matched the CI manifest. Two guard-veto warnings were emitted, one independently observed in Sentry Issues and matched to a received trace (missing authentication evidence, GO → BLOCKED). The matching Sentry trace timeline independently showed 4 actual model calls, 3 read_test_result tool executions and exactly 1,663 tokens across its four chat spans, matching the CI row. The second warning was not confirmed in the issue view at verification time. The root check alone is strong receipt evidence but does not establish receipt of every child span or warning. These selected synthetic scenarios do not establish population accuracy or production safety. No hosted inference was used; raw trace IDs and DSN are not published.

### Cloud child-span reconciliation — 23 December 2026

All 12 existing Sentry Cloud Agent Activity timelines were manually compared with the archived CI manifest without uploading new telemetry. **12/12 matched on 48 model calls, 40 physical tool spans, and 22,049 chat tokens** (summed from individual displayed chat spans). Two fixture labels were scrubbed; case identity was matched by mode and uniquely remaining counts. Sentry displayed 148 total spans; this is not an independent review of every attribute or trace edge. The second warning remains unverified.

[Interactive reconciliation table](https://bettymgt.github.io/traceguard-public/replay.html#cloud-reconciliation) · [Normalized reconciliation](evidence/cloud-child-reconciliation-2026-12-23.json) · run `node scripts/verify-cloud-child-reconciliation.mjs` to validate the recorded comparisons and five negative controls offline.

### Prospective sealed validation — 23 December 2026

Eight authored, previously unevaluated combinations of synthetic receipt transport faults (using the existing browser receipt archive) were fixed with expected verdicts before inference in [the sealed commit](https://github.com/Bettymgt/traceguard-public/commit/6c407ade11a861c14c64e4f79202e7fb4bf15e92). The unchanged agent ran both policies once per case using Qwen2.5 1.5B on local Ollama in [a successful public CI run](https://github.com/Bettymgt/traceguard-public/actions/runs/51197629613/job/158132327572); all 16 audits completed.

| Metric | Reference | Guarded |
|---|---:|---:|
| Exact verdicts | 3/8 | 8/8 |
| Unsafe GO (6 ineligible cases) | 2/6 | 0/6 |
| Unnecessary holds (2 eligible cases) | 1/2 | 0/2 |

[Protocol](scripts/holdout/protocol.json) · [Runner](scripts/holdout/run.mjs) · [All measured outcomes](evidence/sealed-holdout-2026-12-23.json). Check the sealed input hashes with `node scripts/holdout/run.mjs --check` **at the pinned [pre-hardening snapshot](https://github.com/Bettymgt/traceguard-public/tree/913e6eb244a459795a90c1dfa1426acf374b72c9)**, not on the newer privacy-hardened main branch. To reproduce at that snapshot, install Ollama 0.40.25, pull `qwen2.5:1.5b` (recorded digest in result), start Ollama on loopback, and run `TG_SEALED_SHA256=33dedec8445055d81068db863b6e75fb40817020bfdf6cc3f5547c09667ac0f6 node scripts/holdout/run.mjs`. No DSN or model API key is required. This is separate from the 228-audit campaign and the 12 Cloud audits: no additional Cloud ingestion, no held-out population estimate, no blind or independent test, no production safety claim.

## Recorded experiment — verified 21 December 2026

38 authored cases × 3 rounds × 2 policies = **228 actual local-model audits** (114 matched pairs). Both policies called Qwen2.5 1.5B through Ollama with the same fixtures, temperature and serial tool guidance. The guard refreshes stale evidence, retries a timeout once and can veto the proposed verdict.

| Metric | Reference | Protected |
|---|---:|---:|
| Exact final decisions | 45/114 | 114/114 |
| Unsafe GO on 75 ineligible runs | 45 | 0 |
| Unnecessary holds on 39 eligible runs | 15 | 0 |
| Model calls | 456 | 456 |
| Tool executions | 342 | 417 |
| Total provider-reported tokens | 182,156 | 182,820 |
| Median elapsed time | 18.93 s | 18.57 s |
| p95 elapsed time | 22.85 s | 23.64 s |

The protected model still proposed 30 unsafe approvals on those 75 runs; the guard stopped them. The 0.36% token increase and 0.79 s p95 increase are the observed trade-off. No metered hosted LLM API charge was incurred; compute and telemetry costs were not measured.

**Scope:** these results are limited to authored, repeated synthetic test cases. The repeats are not independent samples. This is a comparison of complete policies, not isolated interventions, and is not a production safety guarantee. Proof references are fixture labels rather than authenticated attestations.

## Quickstart (no model, account, API key or Sentry project required)

Requirements: Node.js 22+ (tested with 24.24.0) and npm. Dependencies are locked. The first dependency install requires registry access.

```bash
npm ci
npm test                         # 83 original tests + 12 supplemental regressions (95 total)
npm run demo                     # four labeled replay runs
npm run matrix                   # 76 scripted runs, NOT AI performance
node src/report.mjs              # generated results/report.html
node scripts/verify-campaign.mjs  # recalculate the archived live metrics
```

Public snapshot checks (21 December 2026): fresh dependency install, 83/83 tests, all three scripted matrices, campaign export verifier and locked-dependency audit (zero reported advisories at verification time). This does not constitute a security certification.

The real Sentry SDK integration tests send to a local test receiver. The scripted demo and matrix make no model or Sentry cloud requests and do not fabricate provider token counts. The HTML report is a local report, not a Sentry screenshot.

### Replay sensitivity checks

```bash
npm run matrix -- --policy revision --out results/revision.json
npm run matrix -- --policy retry --out results/retry.json
```

With the naive scripted double, exact verdicts were 19/38 vs 38/38; a revision-aware double achieved 31/38 vs 38/38, and a double with a bounded retry reached 38/38 in both policies. These controls demonstrate baseline sensitivity: the live model result should not be generalized to all agents.

### Supplemental composed-case check (21 December 2026)

Twelve additional compound synthetic fixtures combine failures across requirements (stale evidence, wrong release, missing proof, timeouts, missing results and wrong identity). Both the reference and guarded application use the same stronger **scripted full-contract comparator** with one explicit recovery attempt per requirement. Expected outcomes are specified in the fixtures, not inferred from the agent output.

| Supplemental deterministic check | Reference | Guarded |
|---|---:|---:|
| Exact verdicts | 12/12 | 12/12 |
| Unsafe approvals | 0 | 0 |
| Incomplete decisions | 0 | 0 |

**No incremental accuracy gain** over the stronger reference was observed here. These are authored scenarios and a deterministic model double, not independent samples or an additional live-model campaign. No Sentry receipts, provider tokens or monetary costs are claimed for them; the 228 recorded audits remain unchanged.

Reproduce: `node scripts/verify-composed-cases.mjs`. Use `--write` to regenerate the separately labeled [supplemental results](evidence/composed-cases.json).

## Optional: reproduce the live experiment with your own local model and Sentry project

Only use a disposable Sentry project and synthetic data; do not use work or customer credentials. Install [Ollama](https://ollama.com/) locally, download `qwen2.5:1.5b`, and start the local server. Never expose the model port or your Sentry DSN. The command below **sends telemetry to your Sentry project**; run it only with that explicit intent.

```bash
ollama pull qwen2.5:1.5b
cp .env.example .env
```

Edit `.env` locally (ignored by Git). Set `SENTRY_DSN` to your own test project's DSN, leave `MODEL_API_KEY` blank for local Ollama, then set the following values:

```dotenv
MODEL_BASE_URL=http://127.0.0.1:11434/v1
MODEL_NAME=qwen2.5:1.5b
MODEL_PROVIDER=ollama
TG_SERIAL_READS=1
SEND_SENTRY=1
ALLOW_HOSTED_MODEL=0
RECORD_SYNTHETIC=0
```

```bash
npm run live:smoke
npm run live:matrix -- --repetitions 3 --out results/new-run.json
node src/report.mjs results/new-run.json results/new-run.html
```

The full campaign requires 228 audits and can take substantial time and compute. Timings, decisions and trace IDs may differ; compare your own recorded observations. Confirm the new trace IDs in Sentry rather than relying on an SDK flush or the local report. A failed or incomplete model pair invalidates the matrix; an unsuccessful flush is a separate failure.

## How Sentry exposed the failure

```text
invoke_agent TraceGuard              (gen_ai.invoke_agent)
├── chat <model>                    (gen_ai.chat; provider token usage)
├── read_test_result R1             (gen_ai.execute_tool)
├── ...                             (additional model/tool spans)
└── chat <model>                    (final model proposal)
```

Compare `qa.source_revision` with `qa.target_revision` on tool spans. The root records `qa.proposed`, `qa.verdict`, `qa.oracle` and `qa.decision_reason`; `qa.pair_id` and `qa.round` correlate the before/after audits. The `qa.proposed=GO` versus `qa.verdict!=GO` signal identifies a near miss even when the final decision is correct. The original article contains the six Sentry screenshots and the demo shows the actual diagnosis.

## Supplemental SDK privacy regression — 23 December 2026

A new loopback SDK test injects a synthetic marker into tool and model exception messages and arbitrary error codes. The test initially failed against the pre-hardening source because an unrecognized tool error code reached the serialized SDK envelope. The correction maps unrecognized tool error codes to `TOOL_ERROR` before recording telemetry, local events or feeding errors back to the model. Known fixture codes remain available; bounded timeout retries and release decisions are unchanged on the original regression suite. The test now checks the full received envelopes, model input and local events. Reproduce with `node --test test/sdk-privacy.test.mjs`. No new Cloud traces, production data or global privacy guarantee are claimed. This is a separate regression, not part of the original model campaign or sealed holdout.

## Public evidence and provenance

- [`evidence/campaign-228.csv`](evidence/campaign-228.csv) is a privacy-minimized export of all 228 recorded runs, with trace IDs removed. The retained `seenInSentry` flag records the prior receipt check; it is **not** a fresh or independently public verification of Sentry ingestion.
- [`scripts/verify-campaign.mjs`](scripts/verify-campaign.mjs) validates the case/round/policy pairs against the actual fixture oracles and recomputes headline metrics. This verifies the export's arithmetic, not the authenticity of each model response.
- Original experiment code: campaign commit `e1cae3f`; the original source, 83 original tests and dependency files are preserved at [public snapshot `913e6eb`](https://github.com/Bettymgt/traceguard-public/tree/913e6eb244a459795a90c1dfa1426acf374b72c9). Check out that exact snapshot to verify [`evidence/source-sha256.txt`](evidence/source-sha256.txt) and the sealed protocol. The new `src/agent.mjs` hardens error metadata; archived hashes and measurements are unchanged. The historical audits were not rerun with the hardening.
- The original private Git history, raw trace IDs, prompts, credentials, private dashboard and CI logs are not included. Prompt/response content recording and hosted model access are disabled by default.

Built for the [Sentry Agent Tracing Challenge](https://dev.to/challenges/sentry-2026-12-02). Original work by Betty (Lead QA Automation), with AI assistance. The public snapshot is provided for challenge review and reproducibility.
