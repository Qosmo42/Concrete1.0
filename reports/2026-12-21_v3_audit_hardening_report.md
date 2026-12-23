# OCCI v3 Audit Hardening Verification Report (`v3-audit-hardening`)

**Date:** 2026-12-21  
**Branch:** `v3-audit-hardening` (branched from `v2-phase-5-safety-and-release` @ `7e026f6`, verified code commit `55cda83` + this report)  
**Host PC (`[Measured]` unless noted):** 12th Gen Intel Core i7-12700H (`14` physical cores / `20` logical processors), `15.64 GiB` RAM, Windows 11 (`Windows-10-10.0.26300-SP0`), Python `3.11`  
**Target Hardware (4th-gen Core i3 / 4 GB RAM / Windows 10) & Clean Air-Gapped VM:** **`[Not measured]`** (not available on developer host)

---

## 1. Unified Summary (`v2-phase-4` ASR + `v2-phase-5` Safety + `v3` Hardening)

Branch `v3-audit-hardening` combines all prior work from `v2-phase-4-asr-audio-and-engines` (ASR Phases 1–7) and `v2-phase-5-safety-and-release` (`N4`, `N5`) with every audit hardening fix (`D1–D14`, `R1–R6`, `P1`, and single-sentence UPI handles like `ravi@okhdfc`).

---

## 2. Defect & Hardening Status Matrix

| ID | Issue | Fix Implemented | Evidence / Verification Label |
|---|---|---|---|
| **D1** | UI freeze if worker crashes while lock held | Detached `_proc` / queues in `_detach_proc_locked` and joined/closed in `_finalize_detached_proc` outside `_lifecycle_lock` (`occi/intelligence/llm_worker.py`) | `[Measured]` `test_d1_worker_crash_cleanup_does_not_deadlock_lifecycle_lock` (`tests/test_worker_hardening.py`) |
| **R1** | Cancel killed worker & tripped circuit breaker | Cooperative cancel uses up to `min(0.75, cancel_grace_s)` + skipped queued canceled requests inside `_worker_main`; kill only on true hang (`cancel_stall`) (`occi/intelligence/llm_worker.py`) | `[Measured]` `test_r1_cooperative_cancel_keeps_same_pid_zero_restarts` (`6/6` cancels, same PID, `0` restarts) |
| **D11** | Summary cancel/timeout killed worker immediately | Summary cancel & timeout send `"cancel"` and wait with `_await_cancel_grace` before ever escalating (`occi/intelligence/llm_worker.py`) | `[Measured]` `test_d11_summary_cancel_and_timeout_do_not_kill_worker` |
| **P1** | Exception/rejection logs could expose reply or card text | Scrubber across `recommender.py`, `llm_engine.py`, `db.py`, `main_window.py`: log counts, `FallbackReason`, and `type(exc).__name__` only | `[Measured]` `test_p1_failure_logs_contain_no_reply_or_card_text` |
| **D14** | Status bar `ProcessMonitor` saw `0.0%` worker CPU | Cached child `psutil.Process` objects by PID across ticks and pruned exited PIDs (`occi/system/monitor.py`) | `[Measured]` `test_d14_process_monitor_reuses_child_objects_for_cpu_percent` |
| **D3** | Unchecked partial AI tokens flashed in UI | `SuggestionPanel` displays `"AI is checking a reply…"` (`CHECKING_REPLY_PLACEHOLDER`) while buffering tokens until validation (`occi/ui/suggestion_panel.py`) | `[Measured]` `test_d3_no_unchecked_ai_text_reaches_panel_while_streaming` (`tests/test_suggestion_flow_v3.py`) & `tests/test_ui_m6.py` |
| **D8** | Stage-1 card + Stage-2 AI wrote 2 DB rows | Stage-2 reuses `card_sug.id` (`output_schema.py`, `recommender.py`) and `OcciDatabase.add_suggestion` upserts by `(session_id, utterance_id)`, preserving copied reply + storing `alternative_reply` | `[Measured]` `test_d8_one_db_row_per_suggestion_and_copied_card_preserved` |
| **D9** | Retries received a fresh 20 s timeout (~40 s worst case) | Added `llm.suggestion_budget_s: 20.0` (`config.py`, `default.yaml`, `recommender.py`); all attempts share one deadline and retry only if remaining time >= median duration | `[Measured]` `test_d9_single_suggestion_budget_not_doubled_on_retry` |
| **D10** | Instant cards waited for 1.5 s debounce | Emit instant Stage-1 card on final `Other` turn (`< 0.3 s`) and debounce only Stage-2 AI (`400 ms` question/high-priority, `1200 ms` default) (`recommender.py`, `trigger.py`, `config.py`) | `[Measured]` `test_d10_card_fires_immediately_while_ai_debounces` |
| **D2** | Numbers/passwords split across sentences or speakers leaked | Added `redact_with_history` (`occi/conversation/redact.py`) and retroactive UI + `ContextEngine.replace_utterance_text` + `OcciDatabase.update_utterance_text` rewrites (`transcript.py`, `context.py`, `db.py`, `main_window.py`) | `[Measured]` `50/50` split cases pass + end-to-end DB/context rewrite test (`tests/test_cross_sentence_redaction.py`) |
| **UPI** | `ravi@okhdfc` single-sentence handle not redacted | Added `okhdfc` and common NPCI PSP handles to `_COMMON_UPI_HANDLES` (`occi/conversation/redact.py`) | `[Measured]` `test_upi_okhdfc_and_psp_handles_redacted` |
| **D4** | Settings wrote all defaults & 4 GB overrode explicit profile | Added `config_version: 2`, `llm.profile_choice`, sparse diff saver `_strip_matching_defaults`, and `.v1.<stamp>.bak` auto-migration (`occi/config.py`, `settings_dialog.py`) | `[Measured]` `tests/test_config_v2.py` (4/4 pass) & `tests/test_config.py` |
| **D5** | Models not verified before runtime load / switch | Added `verify_model_path_against_manifest` (`model_manifest.py`) + `llm.trust_custom_model: false` (`default.yaml`, `llm_engine.py`, `vosk_engine.py`, `asr/worker.py`) | `[Measured]` `tests/test_asr_resilience.py` + `app.py --check-only` (`60` manifest entries verified) |
| **D6** | ASR thread died on any single frame error | Per-frame isolation, recognizer rebuild after 3 consecutive errors, and `AsrPipelineManager.check_health()` supervisor (`occi/asr/worker.py`, `main_window.py`) | `[Measured]` `test_d6_asr_worker_survives_frame_errors_and_rebuilds_recognizer` |
| **D7** | Start/stop/language switch races | Serialized via `RLock` + monotonic `_generation` counter + `switch_language()` (`occi/asr/worker.py`, `main_window.py`) | `[Measured]` `test_d7_rapid_start_stop_and_language_switch_race_free` |
| **D12** | FTS5 split Devanagari vowel signs/matras | Configured SQLite FTS5 `unicode61 tokenchars` with Devanagari combining codepoints (`occi/intelligence/retrieval.py`) | `[Measured]` `test_d12_fts5_keeps_devanagari_matras_and_words_whole` (`tests/test_fts_devanagari.py`) |
| **D13** | One corrupted DB row crashed History | Per-row decryption error handling in `db.py` emits `"[could not decrypt]"` with type-only warning logs | `[Measured]` `test_d13_damaged_db_rows_show_placeholder_and_preserve_healthy_rows` (`tests/test_storage_bad_rows.py`) |
| **R2 / R4** | `llama_cpp` test leak & harmless time fillers vs promises | `monkeypatch` isolation + `NUMBER_RISK_RULES` (`callback_time_promise` -> warn; `"Ek second"` / `"do minute"` -> allow) | `[Measured]` `tests/test_llm_worker.py` & `tests/test_number_risk_grading.py` |
| **R3 / R6** | `llm_worker.py` coverage gate & Windows/LF lock handling | Raised `PER_FILE_MINIMUMS` in `tools/check_coverage.py` to `>= 90%` for `llm_worker.py`; normalized slashes & LF/CRLF hash verification in `llm_check.py` / `asr_eval.py` | `[Measured]` `llm_worker.py` **`93.10%`** (`tools/check_coverage.py` exit `0`), `test_r6_*` pass |

---

## 3. Final Post-Edit Verification Results (`[Measured]` at `55cda83`)

| Check | Result | Notes |
|---|---|---|
| `.\.venv\Scripts\python.exe -m pytest -q` (full suite + real models) | **`499 passed in 55.49s`** | `0` failed, `0` skipped |
| CI coverage run (`not needs_model and not needs_audio`) | **`496 passed, 3 deselected in 54.96s`** | `87.65%` total `occi/` coverage (`>= 85.0%`) |
| `.\.venv\Scripts\python.exe tools\check_coverage.py` | **PASSED** | `offline_guard.py` `92.09%`, `redact.py` `94.88%`, `process_llm.py` `100.00%`, `llm_worker.py` `93.10%` (all `>= 90.0%`) |
| `.\.venv\Scripts\python.exe -m black --check app.py occi tools tests` | **PASSED (`130` files unchanged)** | — |
| `.\.venv\Scripts\python.exe -m ruff check app.py occi tools tests` | **PASSED (`0` issues)** | — |
| `.\.venv\Scripts\python.exe -m mypy occi app.py` | **PASSED (`0` errors across `62` files)** | — |
| `.\.venv\Scripts\python.exe tools\verify_offline.py` | **PASSED (`0` violations across `62` files)** | `occi/` + `app.py` |
| `.\.venv\Scripts\python.exe tools\lint_packs.py` | **PASSED** | `56` cards across `4` packs: `0` approved-reply issues, `0` structural errors, `21` drafts |
| `.\.venv\Scripts\python.exe -m radon cc occi app.py -n D` | **PASSED (`0` D/E/F blocks)** | — |
| `.\.venv\Scripts\python.exe -m bandit -r occi app.py -q` & `pip_audit` | **PASSED (`0` issues / `0` CVEs)** | — |
| `.\.venv\Scripts\python.exe app.py --check-only` | **PASSED (exit `0`)** | Verified `60` model entries from `models/MANIFEST.json` |
| Live Vosk regression (`tools/asr_eval.py --regression` + `check_asr_regression.py`) | **PASSED** | `WER 0.4375`, `Entity F1 0.6486`, `RTF 0.1405` |

---

## 4. Remaining `[Not measured]` Items (Need Owner Hardware / Content)

1. Physical Core i3 4th gen / 4 GB RAM + Zoom benchmarks, startup timing, and 60-minute call soak (`[Not measured]`).
2. Inno Setup 6 (`ISCC.exe`) installer build & clean air-gapped Windows VM acceptance test (`[Not measured]`).
3. Human-recorded `data/asr_eval/` voice clips for live English/Hindi/Hinglish WER + pack Devanagari/Hinglish keywords + review of the `15` copy rows in `reports/2026-12-21_approved_copy_review.md` & `21` placeholders in `reports/2026-12-21_placeholder_facts.md` & final `LICENSE` owner name.
