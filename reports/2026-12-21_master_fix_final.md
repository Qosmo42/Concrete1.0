# OCCI Master Verification & Release Readiness Report (`v0.2.0`)

**Date:** 2026-12-21
**Head Branch / Commit:** `phase-5-release-engineering` @ `54ad2fb` (plus this report commit)
**Step 0 Baseline Commit:** `13656f0` (code `c27d10c`, recorded in `reports/2026-12-21_baseline_step0.txt`)
**Developer Test Machine:**
- **CPU:** `12th Gen Intel(R) Core(TM) i7-12700H` (14 physical cores / 20 logical processors)
- **RAM:** `16,788,791,296` bytes (~`15.64 GiB` / `16 GB`)
- **OS:** `Microsoft Windows 11 Home Single Language (10.0.26300)`
- **Models on Disk:** `Qwen3-1.7B-Q4_K_M.gguf` (`normal`), `Qwen3-0.6B-Q4_K_M.gguf` (`low_memory`), `silero_vad.onnx`, `vosk-model-small-en-in-0.4`, `vosk-model-small-hi-0.22`
- **Physical Target Hardware (4th-gen Core i3 / 4 GB RAM / Windows 10) & Clean Offline VM:** **`[Not measured]`** (not available on developer host)

---

## 1. Step 0 Baseline vs Final State (`[Measured]` on Dev PC)

| Metric | Step 0 Baseline (`reports/2026-12-21_baseline_step0.txt`) | Current (`0.2.0`, `phase-5-release-engineering`) | Status & Report File |
|---|---|---|---|
| `pytest` (all non-hardware tests) | `[Measured]` `103 passed` (`15.72s`) | `[Measured]` `281 passed` (`25.88s`, `pytest -q`) | Improved (`+178` tests) |
| CI test subset & `occi/` coverage | `[Measured]` `83%` (`5831` stmts) | `[Measured]` `280 passed, 1 deselected`, **`86.50%`** (`coverage report`) | Passed (`>= 85%`) |
| `offline_guard.py` / `redact.py` cov | `[Measured]` `53%` / `94%` | `[Measured]` **`92.09%`** / **`93.24%`** (`tools/check_coverage.py`) | Passed (`>= 90%`) |
| `mypy occi app.py` | `[Measured]` `6` errors in `4` files | `[Measured]` **`0` errors across `52` source files** | Fixed |
| `ruff` / `black` | `[Measured]` Clean / `79` unchanged | `[Measured]` Clean / `97` files unchanged | Passed |
| `tools/verify_offline.py` | `[Measured]` `0` violations (`49` files) | `[Measured]` **`0` violations** (`52` files: `occi/` + `app.py`, AST + dynamic import scan) | Passed |
| `tools/lint_packs.py` | Not implemented | `[Measured]` `56` cards, **`0` approved reply issues**, `0` structural errors, `21` draft cards | Fixed (`P2.2`, `P2.3`) |
| `radon cc occi app.py -n D` | `15` D/E/F blocks (prior audit) | `[Measured]` **`0` D/E/F blocks** (`593` blocks, Avg `A 4.26`) | Fixed (`P5.4` / `F21`) |
| `bandit` / `pip-audit` | `[Measured]` `4` Low / not hashed | `[Measured]` **`0` issues** / **0 known vulnerabilities** (`requirements.txt` SHA-256 pinned) | Fixed (`P1.1`, `P1.4`) |
| Card shown (`normal` / `low_memory`) | `[Measured]` `1.42 ms` / `1.44 ms` (no WAV replay EOT) | `[Measured]` `2.52 ms` / `2.62 ms` bench; **`20.62 ms` / `20.94 ms`** P50 on WAV replay (`reports/2026-12-21_phase3_benchmark_*.json`) | `<= 1 s` target met (dev WAV replay) |
| AI reply P50 (`normal` / `low_memory`) | `[Measured]` `14,847.56 ms` / `11,771.06 ms` | `[Measured]` **`5,052.58 ms`** / **`3,712.72 ms`** (`reports/2026-12-21_phase3_benchmark_*.json`) | `normal` `-66%`, `low_memory` `-68%` |
| AI reply P95 (`normal` / `low_memory`) | `[Measured]` `18,449.66 ms` / `13,918.95 ms` | `[Measured]` **`7,930.81 ms`** / **`5,938.73 ms`** (`reports/2026-12-21_phase3_benchmark_*.json`) | `normal` `-57%`, `low_memory` `-57%` |
| Peak RAM bench / replay RSS (`low_memory`) | `[Measured]` `897.4 MB` / `900.23 MB` RSS (`1,252.17 MB` priv) | `[Measured]` **`1,081.48 MB`** bench / **`1,141.68 MB`** RSS (**`739.21 MB`** USS) replay (`reports/2026-12-21_phase3_benchmark_lowmem.json`) | `< 1.2 GB` target met on dev PC |
| Peak RAM bench / replay RSS (`normal`) | `[Measured]` `2,111.2 MB` / `2,112.44 MB` RSS | `[Measured]` **`2,279.90 MB`** / **`2,334.08 MB`** RSS (`reports/2026-12-21_phase3_benchmark_normal.json`) | Auto-avoided on `< 6 GB` RAM (`P3.5`) |
| Valid JSON when LLM called | `[Measured]` `100%` (dev-only) | `[Measured]` **`100.0%`** across `eval_dev` (`57/57` & `57/57`) and `eval_heldout` (`33/33` & `32/32`) (`reports/2026-12-21_phase3_eval_both_v2.json`) | Held at `100%` |
| Small-talk false trigger (`eval_dev` / `eval_heldout`) | `[Measured]` `10.0%` (`1/10` dev-only) | `[Measured]` **`0.0%`** (`0/10`) / **`8.3%`** (`1/12`, `< 10%` bar) (`reports/2026-12-21_phase3_eval_both_v2.json`) | Met (`< 10%` held-out) |
| Multi-turn context (`eval_dev` / `eval_heldout`) | `[Measured]` `0` multi-turn cases (`not measured`) | `[Measured]` **`70.0%`** (`7/10`) / **`91.7%` (`11/12` `normal`) & `100.0%` (`12/12` `low_memory`)** (`reports/2026-12-21_phase3_eval_both_v2.json`) | Added & verified |
| Unflagged invented figures / claims | `[Measured]` `0` | `[Measured]` **`0`** (`0` dev, `0` held-out) (`reports/2026-12-21_phase3_eval_both_v2.json`) | Maintained `0` |
| Startup manifest verify | `[Estimate]` `10–20s` HDD / `[Measured]` `1,559.0 ms` full | `[Measured]` **`26.9 ms`** warm cache / **`15.8 ms`** deferred cold (`OCCI.exe --check-only` exit `0`) | `< 5 s` startup met (dev PC) |
| Physical i3 4 GB + Zoom, Inno Setup, live call, 60-min `0.2.0` soak | `[Not measured]` | **`[Not measured]`** | Requires hardware / human audio |

---

## 2. Phase-by-Phase Deliverables & Audit Finding Disposition

### Phase 1 — Safety Net (`phase-1-safety-net` @ `db8a1d4`)
- **P1.1 (`F13`, item 17):** Added `.github/workflows/ci.yml` (Windows Python 3.11 CI with hash-pinned deps, `ruff`, `black`, `mypy`, `verify_offline.py`, `lint_packs.py`, `radon`, `coverage >= 85%` / per-file `>= 90%`, plus weekly `pip-audit` + `bandit`) and `.pre-commit-config.yaml`.
- **P1.2 (`F20`, item 18):** Added `[tool.mypy]` in `pyproject.toml` and fixed all `6` initial mypy errors -> `0` errors across `52` source files.
- **P1.3 (`F16`):** Added root `LICENSE` (explicit `<owner>` placeholder pending confirmation), `48` notices in `licenses/`, and **Help -> About and licences** UI dialog.
- **P1.4 (`F17`):** Removed `--extra-index-url`, added offline `wheels/llama_cpp_python-0.3.18-cp311-cp311-win_amd64.whl` + `wheels/llama-cpp-python.txt`, and SHA-256 hash-pinned `requirements.txt` / `requirements-dev.txt` via `pip-compile`.

### Phase 2 — Correct Suggestions (`phase-2-correct-suggestions` @ `30c433d`)
- **P2.1 (`F1`, item 1):** Replaced flat Roman-Hindi word map with `NUMBER_CONTEXT_RULES` in `occi/intelligence/output_schema.py` so ordinary words (`saath`, `do`, `ek`, `nau`, `char`, `teen`, `saat`) parse as numbers only near numeric context.
- **P2.2 (`F2`, item 2):** Approved card `approved_reply_en` / `approved_reply_hi` as grounded facts, added `fee_zero` claim equivalence, and built `tools/lint_packs.py` (`0 / 56` approved replies flagged).
- **P2.3 (`F3`, item 21):** Added `status: draft | approved` to card schema, stripped placeholder facts from prompts/grounding (`quotable_facts()`), added UI `"Check before quoting"` cue, and logged all `21` placeholder facts in `reports/2026-12-21_placeholder_facts.md`.
- **P2.4 (`F12`, item 3):** Implemented 3-layer claim checker (`packs/*/claims.yaml`, fuzzy token-set `>= 0.85` `do_not_say` matching, and card-only prompt wording).
- **P2.5 (`F10`, item 4):** Replaced question-word trigger with 5-feature scored trigger and regex phatic families in `occi/intelligence/trigger.py` (`0.0%` dev / `8.3%` held-out small-talk false triggers).
- **P2.6 (`F19`, items 15, 16):** Split `eval_dev` (`70` cases) from SHA-256 locked `eval_heldout` (`44` cases including `12` multi-turn and `8` real SNR ASR cases). Measured offline SAPI TTS + SNR WAV `WER`: `17.9%` clean (`RTF 0.0346`), `38.8%` @ `10 dB` (`RTF 0.0458`), `61.2%` @ `5 dB` (`RTF 0.0562`) (`reports/2026-12-21_asr_fixtures_snr.json`). Human-recorded `data/asr_eval/` WER remains `[Not measured]`.

### Phase 3 — Speed & Memory (`phase-3-speed-and-memory` @ `7308711`)
- **P3.1 (`F8`, `F9`, items 9, 12, 20):** Built spawned `LlmWorkerController` (`occi/intelligence/llm_worker.py`) with `BELOW_NORMAL_PRIORITY_CLASS`, parent-enforced prefill hard-kill, 2s health check, and single auto-restart fallback.
- **P3.2:** Restricted LLM output to `{"should_suggest", "reply"}` (`max_tokens: 120` after `80`-token truncation check) + Python metadata lookup + JSON close early stop.
- **P3.3:** Compressed `prompts/copilot_system.txt` to `208` tokens, placed static instructions first, added `LlamaRAMCache(32 MB)` + warm-up, capped secondary cards to titles and history to 4 turns (`prompt_tokens P50 = 463.5`), reduced `n_ctx: 1024`.
- **P3.4:** Added deterministic strong-rule LLM skipping (`12/70` dev, `11/44` held-out skipped) + 64-entry session-only `OrderedDict` LRU reply cache cleared on `reset_session()` / Delete All Data.
- **P3.5:** Defaulted `llm.active_profile` to `"auto"` (automatically selects `low_memory` when `< 6 GB` total RAM or `< 2.5 GB` available RAM), used physical core count, and selected `n_batch=128` for `normal` from real benchmarks (`reports/2026-12-21_nbatch_benchmark.json`).
- **P3.6:** Added `%LOCALAPPDATA%\OCCI\model_verify_cache.json` (`mtime_ns` + size fast path + background verification) and **Tools -> Verify models now**.
- **P3.7 (`F11`):** Fail-soft Audio panel (**Retry** button + `"No audio devices available. Cards and Suggest now still work."`) and DB recovery guards.

### Phase 4 — Privacy & Security Hardening (`phase-4-privacy-hardening` @ `795b110`)
- **P4.1 (`F4`, item 7):** Added UIDAI Verhoeff Aadhaar check (`verhoeff_check`), PAN, IFSC + bank accounts, emails/UPI handles, `double`/`triple`/`dabal` multipliers, and comma/dash separators (`112` tests).
- **P4.2 (`F5`, item 6):** Replaced raw char-proximity with contextual word-distance OTP matching + postal/unit allowlists (`118` tests).
- **P4.3 (`F6`, `F18`):** Hardened `occi/system/offline_guard.py` (UDP, DNS, `urllib.Request`, Windows `asyncio` `IocpProactor`/`BaseEventLoop` hooks, `sys.addaudithook`, strict `ipaddress` loopback, frozen Firewall check) and `tools/verify_offline.py` dynamic import scanning over `occi/` + `app.py`.
- **P4.4 (`F22`):** Enabled `PRAGMA secure_delete=ON;`, WAL truncate + `VACUUM` on deletion (`_secure_vacuum_unlocked`), DB/UI `redact_phone_numbers`, and published `PRIVACY.md` (`278 passed, 1 deselected` at P4 close).

### Phase 5 — Release Engineering (`phase-5-release-engineering` @ `54ad2fb`)
- **P5.1:** Hardened `occi.spec` exclusions, added SignTool hook to `installer/occi.iss`, built `dist\OCCI\OCCI.exe` (`1,843.43 MB`, `48` licences, `0` dev leaks, `--check-only` exit `0`), documented in `reports/2026-12-21_installer_clean_pc.md`.
- **P5.2:** Single-sourced `0.2.0` across all entry points, config, build specs, and UI.
- **P5.3 (item 19):** Unified `FallbackReason(StrEnum)`, tightened exception catches, and surfaced session error count in status bar.
- **P5.4 (`F21`):** Zeroed all `radon` D/E/F complexity findings (`593` blocks, Avg `A 4.26`), extracted `SuggestionPresentationController`, split LLM test modules, enforced `radon` in CI.
- **P5.5:** Added `docs/ARCHITECTURE.md`, `CHANGELOG.md`, and updated `README.md`.

---

## 3. Items Needing Owner Action / External Hardware (`[Not measured]` or Pending)

1. **`LICENSE` copyright owner / licence choice (`P1.3`):** `LICENSE` currently uses the placeholder `Copyright (c) 2026 <owner>. All rights reserved.` Please confirm the legal owner name or open-source licence preference.
2. **21 draft knowledge card placeholder facts (`P2.3`):** Listed with exact needed values in `reports/2026-12-21_placeholder_facts.md`. Until populated and set to `status: approved`, `business`, `sales`, and `support` keep `release: false`.
3. **Physical Intel Core i3 4th gen / 4 GB RAM + Zoom measurements (`Part C`):** `[Not measured]` locally because this machine is an i7-12700H with 16 GB RAM. Confirming `< 5 s` AI P50, `< 8 s` AI P95, `< 1.2 GB` OCCI peak RAM under Zoom, `< 5 s` cold startup, and a `60-minute` soak on `0.2.0` requires running `tools/benchmark.py --low-memory` and a live/replay soak on the target i3 laptop.
4. **Inno Setup 6 & Clean Offline VM acceptance (`P5.1`):** Inno Setup 6 (`ISCC.exe`) and `signtool` are not installed on this machine, so `OCCI-Setup-0.2.0-win64.exe` compilation and the air-gapped clean VM Resource Monitor check remain `[Not measured]` (commands provided in `reports/2026-12-21_installer_clean_pc.md`).
5. **Human-voice ASR evaluation (`data/asr_eval/`):** Current WER measurements (`17.9%` clean) are `[Measured]` on offline SAPI TTS fixtures; recording live human English/Hindi/Hinglish WAV clips is `[Not measured]`.
6. **GitHub Pull Requests (`main` untouched):** Branches `phase-1-safety-net` through `phase-5-release-engineering` are pushed to `origin` with `main` cleanly at `13656f0`. Please open/merge the phase PRs on GitHub and confirm green Windows Actions runs.
