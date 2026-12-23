# OCCI Master Prompt v2 — Final Verification & Release Readiness Report

**Date:** 2026-12-21
**Head Branch:** `v2-phase-5-safety-and-release` (verified code commit `d79d76c`, plus this report commit)
**Step 0 Baseline Commit:** `13656f0` (code `c27d10c`, recorded in `reports/2026-12-21_baseline_step0.txt`)
**Developer Test Machine:**
- **CPU:** `12th Gen Intel(R) Core(TM) i7-12700H` (`Intel64 Family 6 Model 154 Stepping 3`, 14 physical cores / 20 logical processors)
- **RAM:** `16,788,791,296` bytes (`15.64 GiB` / ~`16 GB`)
- **OS:** Windows 11 Home Single Language (`Windows-10-10.0.26300-SP0`)
- **Models on Disk (`models/MANIFEST.json`, `60` entries verified):** `Qwen3-1.7B-Q4_K_M.gguf` (`normal`), `Qwen3-0.6B-Q4_K_M.gguf` (`low_memory`), `silero_vad.onnx`, `vosk-model-small-en-in-0.4`, `vosk-model-small-hi-0.22`, plus dev-evaluated Apache-2.0/MIT ASR candidates (`sherpa-onnx-streaming-zipformer-en-20M-2023-02-17`, `sherpa-indian-en-zipformer-int8`, `sherpa-onnx-moonshine-base-en-int8`)
- **Physical Target Hardware (4th-gen Core i3 / 4 GB RAM / Windows 10) & Clean Offline VM:** **`[Not measured]`** (not available on developer host)

---

## 1. Step 0 Baseline vs Final State (`[Measured]` on Dev PC unless noted)

### 1.1 Code Quality, Security, Tests, and Offline Guarantees

| Metric | Step 0 Baseline (`reports/2026-12-21_baseline_step0.txt`) | Current (`v2-phase-5-safety-and-release` @ `d79d76c`) | Command / Report Evidence |
|---|---|---|---|
| Full `pytest -q` (with real-model tests) | `[Measured]` `103 passed` (`15.72s`) | `[Measured]` **`420 passed`** (`42.74s`, `0` skipped, `0` failed) | `.\.venv\Scripts\python.exe -m pytest -q` |
| CI test subset (`not needs_model and not needs_audio`) | Not configured | `[Measured]` **`417 passed, 3 deselected`** (`39.40s`) | `coverage run -m pytest -m "not needs_model and not needs_audio" -q` |
| Total `occi/` line coverage | `[Measured]` `83%` | `[Measured]` **`86.29%`** (`8635` stmts, `1184` miss; min `85.0%`) | `coverage report --fail-under=85` |
| Critical security module coverage | `offline_guard.py` `53%`, `redact.py` `94%`, `process_llm` N/A | `[Measured]` `offline_guard.py` **`92.09%`**, `redact.py` **`93.24%`**, `process_llm.py` **`100.00%`** (min `90.0%`) | `tools\check_coverage.py` |
| `mypy occi app.py` | `[Measured]` `6` errors in `4` files | `[Measured]` **`0` errors across `62` source files** | `.\.venv\Scripts\python.exe -m mypy occi app.py` |
| `ruff` / `black --check` | `[Measured]` Clean / `79` unchanged | `[Measured]` **Clean (`0` issues) / `123` files unchanged** | `ruff check` / `black --check app.py occi tools tests` |
| `tools/verify_offline.py` | `[Measured]` `0` violations (`49` files) | `[Measured]` **`0` violations across `62` Python files (`occi/` + `app.py`)** | `.\.venv\Scripts\python.exe tools\verify_offline.py` |
| `tools/lint_packs.py` | Not implemented | `[Measured]` `56` cards across `4` packs: **`0` approved reply issues, `0` structural errors**, `21` draft cards | `.\.venv\Scripts\python.exe tools\lint_packs.py` |
| `radon cc occi app.py -n D` | Prior audit noted `D/E/F` blocks | `[Measured]` **`0` D/E/F blocks** (`783` blocks, Avg **`A (4.18)`**) | `.\.venv\Scripts\python.exe -m radon cc occi app.py -n D` |
| `bandit -r occi app.py -q` / `pip-audit` | `[Measured]` `4` Low / unhashed | `[Measured]` **`0` Bandit issues (exit `0`) / `0` known CVEs (`pip_audit_exit=0`)** | `bandit -r occi app.py -q`; `pip_audit` |

### 1.2 LLM Latency, Accuracy, and Parent + Worker Memory (`[Measured]` on Dev PC)

| Metric | Step 0 Baseline (`reports/2026-12-21_baseline_step0.txt` / `llm_reaudit_eval_20261221.json`) | Latest Measured (Post-Phase 3 Worker & Perf Suites) | Source Report |
|---|---|---|---|
| Card shown (`normal` / `low_memory` bench) | `[Measured]` `1.42 ms` / `1.44 ms` P50 | `[Measured]` `2.52 ms` / `2.71 ms` P50 (`20.62` / `20.94 ms` WAV replay EOT) | `2026-12-21_v2_phase2_benchmark_lowmem_proc.json`, `2026-12-21_phase3_benchmark_*.json` |
| AI reply P50 (`normal` 1.7B / `low_memory` 0.6B bench) | `[Measured]` `14,847.56 ms` / `11,771.06 ms` | `[Measured]` **`5,052.58 ms`** / **`3,583.69 ms`** (`low_memory` worker) | `2026-12-21_phase3_benchmark_normal.json`, `2026-12-21_v2_phase2_benchmark_lowmem_proc.json` |
| AI reply P95 (`normal` 1.7B / `low_memory` 0.6B bench) | `[Measured]` `18,449.66 ms` / `13,918.95 ms` | `[Measured]` **`7,930.81 ms`** / **`5,580.09 ms`** (`low_memory` worker) | Same as above |
| Peak RAM `low_memory` (Parent + Worker split) | `[Measured]` `897.4 MB` total RSS (`1,252.17 MB` priv) | `[Measured]` **`1,034.39 MB`** total RSS (`Parent 53.66 MB` + `Worker 980.74 MB`; `peak_total_private 1,937.81 MB`) | `2026-12-21_v2_phase2_benchmark_lowmem_proc.json` |
| Peak RAM `normal` (1.7B) | `[Measured]` `2,111.2 MB` RSS (`1,982.63 MB` priv) | `[Measured]` **`2,279.90 MB`** RSS (`2,334.08 MB` replay; auto-avoided `< 6 GB` RAM) | `2026-12-21_phase3_benchmark_normal.json` |
| Valid JSON when LLM called (`eval_dev` / `eval_heldout`) | `[Measured]` `100.0%` (dev-only) | `[Measured]` **`100.0%`** (`57/57` dev & `33/33` heldout `normal`; `57/57` dev & `32/32` heldout `low_memory`) | `2026-12-21_phase3_eval_both_v2.json` |
| Intent accuracy (`eval_dev` / `eval_heldout`, `normal` & `low_memory`) | `[Measured]` `100.0%` (`normal`) / `72.5%` (`low_memory`) dev-only | `[Measured]` **`93.3%` (`56/60` both) on expanded `eval_dev`**; **`84.4%` (`27/32` both) on frozen `eval_heldout`** | `2026-12-21_phase3_eval_both_v2.json` |
| Small-talk false trigger (`eval_dev` / `eval_heldout`) | `[Measured]` `10.0%` (`1/10` dev-only) | `[Measured]` **`0.0%`** (`0/10` dev) / **`8.3%`** (`1/12` held-out, `< 10%` target) | `2026-12-21_phase3_eval_both_v2.json` |
| Multi-turn context (`eval_dev` / `eval_heldout`) | `[Not measured]` (`0` cases at baseline) | `[Measured]` **`70.0%`** (`7/10` dev) / **`91.7%` `normal` (`11/12`), `100.0%` `low_memory` (`12/12`)** held-out | `2026-12-21_phase3_eval_both_v2.json` |
| Unflagged invented figures / claims | `[Measured]` `0` | `[Measured]` **`0`** (`0` dev, `0` held-out); N5 risk grading passes 32+3 unit/recommender checks | `2026-12-21_phase3_eval_both_v2.json`, `test_number_risk_grading.py` |

### 1.3 Speech Recognition (ASR) Progression (`[Measured]` on Dev PC Regression & TTS/SNR Fixtures)

| Configuration | Reg EN WER (Raw / Post) | Reg Entity F1 / Recall | Clean / 10 dB / 5 dB Fixture WER | Pass-1 RTF | Peak ASR USS / RSS (No LLM) | Report |
|---|---|---|---|---|---|---|
| **Baseline (`vosk` small en-in, default runtime)** | `[Measured]` `50.0% / 50.0%` | `[Measured]` `0.485 / 38.1%` | `[Measured]` `17.9% / 38.8% / 61.2%` | `[Measured]` `0.1327` | `[Measured]` `186.9 / 219.4 MB` | `2026-12-21_asr_baseline.json` |
| **After Phase 2 (Audio/VAD fixes, `vosk`)** | `[Measured]` `48.4% / 48.4%` | `[Measured]` `0.529 / 42.9%` | `[Measured]` `20.9% / 38.8% / 61.2%` | `[Measured]` `0.1364` | `[Measured]` `187.6 / 220.0 MB` | `2026-12-21_asr_after_phase2.json` |
| **4 GB Opt-in Candidate (`sherpa_zipformer` en-20M + HW + ITN)** | `[Measured]` **`31.3%`** / `42.2%` | `[Measured]` **`0.667 / 52.4%`** | `[Measured]` **`16.4% / 25.4% / 38.8%`** | `[Measured]` **`0.0313`** | `[Measured]` **`154.6 / 193.4 MB`** | `2026-12-21_asr_after_phase5.json` |
| **8 GB+ Opt-in Candidate (+ Moonshine Pass 2)** | `[Measured]` **`20.3% / 20.3%`** | `[Measured]` **`0.781 / 76.2%`** | `[Measured]` **`16.4% / 25.4% / 38.8%`** | `[Measured]` **`0.0338`** (Pass-2 P50 `246.8 ms`) | `[Measured]` `441.3 / 479.4 MB` | `2026-12-21_asr_after_phase5_8gb.json` |
| **10-min Phase 2 Soak (replay w/ Qwen3-0.6B)** | — | — | — | `600 s` complete, `0` overflows/errors | `[Measured]` Peak USS `781.61 MB` | `2026-12-21_soak_10min_phase2.summary.json` |
| **Physical Core i3 4 GB + Consented Human WAVs (`data/asr_eval/`)** | **`[Not measured]`** | **`[Not measured]`** | **`[Not measured]`** | **`[Not measured]`** | **`[Not measured]`** | Awaits owner hardware & WAVs |

---

## 2. Master Prompt v2 & ASR Roadmap Summary (Branches `v2-phase-1` to `v2-phase-5`)

1. **`v2-phase-1-safety-net` (`69b91af`):** Made `tests/test_model_manifest.py` hermetic via `monkeypatch` (`N8`), aligned `process_llm.py` in CI coverage gates (`>=90%` alongside `offline_guard.py` and `redact.py`), and preserved full `Phase 1` CI/hash-pinning/licence infrastructure (`0.2.0`).
2. **`v2-phase-2-measure` (`35b5e32`):** Separated `tests/fixtures/eval_dev/trigger_dev.json` from SHA-256 locked held-out fixtures (`N11`), completed ASR baseline (`tools/asr_eval.py --regression` + dataset tooling), and added separate Parent/Worker RSS/USS/Private RAM telemetry (`2026-12-21_v2_phase2_benchmark_lowmem_proc.json`).
3. **`v2-phase-3-worker-and-ram` (`a1a357a`):** Hardened spawned `LlmWorkerController` (`N6`, `N10`) with a 1.5s shutdown grace before force-kill, exponential respawn backoff (`500 ms -> 4 s`), 3-beat heartbeat tolerance, circuit breaker cooldown, and explicit `use_mlock=False` across `llm_engine.py`, `llm_worker.py`, `config/default.yaml`, and `process_llm.py`.
4. **`v2-phase-4-asr-audio-and-engines` (`46bea11`):** Completed Transcription Master Prompt Phases 1–7 (`docs/asr_accuracy.md`): fixed VAD in-turn pause clipping & loopback jitter zero-holes, added `CpuBudgetScheduler` & 512-frame queues, removed Vosk `SetGrammar`, added optional front-end (80 Hz HPF, mic AGC, RNNoise) + 30s **Voice setup...**, implemented `StreamingAsrEngine` / `OfflineAsrEngine` (`vosk`, `sherpa_zipformer`, `sherpa_moonshine`), added pack hotwords (`<=300` terms, `-4.6` pts WER on dev), added EN/Hinglish domain lexicon & ITN, word confidences & grey-out UI, RAM-only Pass-2 turn buffer, Hinglish hint monitor, ASR health dot, and CI `asr-regression` gate (`tools/check_asr_regression.py`). Kept `vosk` as default per Phase 7 rule pending human recordings.
5. **`v2-phase-5-safety-and-release` (`d79d76c`):**
   - **`N4` (`c284c85`):** Generated diff table `reports/2026-12-21_approved_copy_review.md` (`15` changed fields across `8` card files from `b0ab1b3`, `packs/` untouched), added `approved_at: str = ""` to `KnowledgeCard` (`occi/packs/loader.py`), and enforced `approved_by` + valid ISO review date on `release: true` packs in `tools/lint_packs.py`.
   - **`N5` (`b6d0eaf`):** Replaced binary number blocking in `occi/intelligence/output_schema.py` & `occi/intelligence/recommender.py` with declarative `NUMBER_RISK_RULES` and `classify_unverified_issues` (`NumberRiskReport`): **`product_fact`** (currency, %, fees, EMI, cashback, points, limits, unverified non-SLA claims, default fallback) retries & hides; **`service_promise`** (delivery/turnaround/SLA days/hours & `sla_time`) surfaces `UNVERIFIED_NUMBER_WARNING` without hiding; **`operator_action`** (hold/callback minutes/seconds, step/option/point labels) passes without warning. Verified by `35` new tests (`tests/test_number_risk_grading.py`).
   - **CI hygiene (`d79d76c`):** Replaced two redundant `assert` statements in `occi/asr/sherpa_engine.py` with explicit `FileNotFoundError` checks so `bandit -r occi app.py -q` exits `0`.

---

## 3. Part E — Owner Decisions & Physical-Hardware Tasks Required

These items were deliberately left unchanged or `[Not measured]` because they require owner business facts, copy approval, voice recordings, or target hardware:

1. **Confirm `LICENSE` copyright owner / licence type (`F16`):** `LICENSE` contains the placeholder `Copyright (c) 2026 <owner>. All rights reserved.` Please specify the legal name or open-source licence to finalize.
2. **Review `15` copy changes from commit `b0ab1b3` (`N4`):** See `reports/2026-12-21_approved_copy_review.md` and mark `KEEP`, `RESTORE`, or replacement text per row (especially `annual_fee_concern.json`, `joining_fee_objection.json`, `budget_tight_now.json`).
3. **Populate `21` draft knowledge card placeholder facts (`F3`):** Listed in `reports/2026-12-21_placeholder_facts.md`. Once real rates/SLAs are filled in and cards are marked `status: approved`, `business`, `sales`, and `support` can set `release: true` (`software` already has `0` placeholders and `release: true`).
4. **Record consented human voice clips (`data/asr_eval/`) & approve ASR default (`N1` / ASR Phase 7):** Record 10 English, 10 Hindi, and 10 Hinglish clips (`01..07` dev, `08..10` held-out) plus `call_other/` zoom/meet loopback clips via `tools/asr_eval.py --write-scripts` / `--record-loopback`, then confirm whether to promote `sherpa_zipformer` (`en-20M`) + hotwords as default English Pass-1 engine.
5. **Run on physical 4th-gen Core i3 / 4 GB RAM laptop with Zoom/Teams:** Measure AI P50/P95, end-to-end card timing, OCCI Peak RAM alongside Zoom, cold startup (`<= 5 s`), and a 60-minute call soak (`--low-memory` / `auto` profile).
6. **Build Inno Setup 6 installer & run air-gapped clean VM acceptance (`P5.1`):** Install Inno Setup 6 (`ISCC.exe`) and optionally `signtool.exe`, rebuild `dist\OCCI\` if shipping `v2` changes, compile `OCCI-Setup-0.2.0-win64.exe`, and execute the offline Resource Monitor + firewall checklist (`reports/2026-12-21_installer_clean_pc.md`).
7. **Merge GitHub PRs:** Open/merge pull requests for branches `v2-phase-1-safety-net` through `v2-phase-5-safety-and-release` after green Windows Actions CI (`verify` + `asr-regression`).
