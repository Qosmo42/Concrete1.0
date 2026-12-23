# Phase 1 Summary — Safety Net (`phase-1-safety-net`)

**Date:** 2026-12-21
**Branch:** `phase-1-safety-net` (branched from `main` @ `13656f0`)
**Developer PC Specs:**
- **CPU:** `12th Gen Intel(R) Core(TM) i7-12700H` (14 cores / 20 logical processors)
- **RAM:** `16788791296` bytes (~15.64 GiB / 16 GB)
- **OS:** `Microsoft Windows 11 Home Single Language (10.0.26300)`
- **Model files on disk (for Step 0 baseline):** `models/llm/Qwen3-1.7B-Q4_K_M.gguf` (`normal`), `models/llm/Qwen3-0.6B-Q4_K_M.gguf` (`low_memory`)

---

## 1. Commits on `phase-1-safety-net`

1. `8f78817` — `chore(step0): record baseline metrics on branch phase-1-safety-net`
2. `45e5cf6` — `fix(P1.2): enable mypy config in pyproject.toml and fix all 6 type errors`
3. `781f0c7` — `fix(P1.3): add placeholder LICENSE, full licenses/ notices, spec datas, and About and licences dialog`
4. `9872c97` — `fix(P1.4): pin requirements with SHA-256 hashes and local llama-cpp CPU wheel`
5. `03a0a51` — `fix(P1.1): add GitHub Actions CI, coverage gate, markers, and pre-commit config`

---

## 2. Step 0 Baseline vs Phase 1 Results

| Check / Metric | Step 0 Baseline (`8f78817`) | Phase 1 Gate (`03a0a51`) | Status / Source |
|---|---|---|---|
| `pytest` (all non-hardware tests) | `[Measured]` `103 passed` (`15.72s`) via `pytest -q` (`reports/2026-12-21_baseline_step0.txt`) | `[Measured]` `111 passed in 15.16s` via `.\.venv\Scripts\pytest.exe -q` | Improved (+8 tests) |
| `pytest` CI marker filter (`-m "not needs_model and not needs_audio"`) | `[Measured]` `83%` (`5831` stmts, `1009` miss) via `coverage run` (`reports/2026-12-21_baseline_step0.txt`) | `[Measured]` `111 passed in 16.12s`, `86.12%` (`5885` stmts, `817` miss) via `coverage run -m pytest -m "not needs_model and not needs_audio" -q` & `python tools\check_coverage.py` | Passed (>= 85.0% gate) |
| `occi/system/offline_guard.py` coverage | `[Measured]` `53%` | `[Measured]` `100.00%` via `python tools\check_coverage.py` | Passed (>= 90.0% gate) |
| `occi/conversation/redact.py` coverage | `[Measured]` `94%` | `[Measured]` `93.75%` via `python tools\check_coverage.py` | Passed (>= 90.0% gate) |
| `mypy occi app.py` | `[Measured]` 6 errors across 4 files | `[Measured]` `Success: no issues found in 50 source files` via `.\.venv\Scripts\mypy.exe occi app.py` | Fixed |
| `ruff check app.py occi tools tests` | `[Measured]` Clean | `[Measured]` `All checks passed!` | Passed |
| `black --check app.py occi tools tests` | `[Measured]` `79` files unchanged | `[Measured]` `82 files would be left unchanged.` | Passed |
| `python tools\verify_offline.py` | `[Measured]` `0` violations (`49` files) | `[Measured]` `0` violations across `49` Python file(s) in `occi/` | Passed |
| `bandit -r occi app.py -q` | `[Measured]` 4 Low issues (`worker.py`, `process_llm.py`, `suggestion_panel.py`) | `[Measured]` `0` issues across all severity levels (`exit code 0`) | Fixed |
| `pip-audit --progress-spinner off` | N/A | `[Measured]` `No known vulnerabilities found` (`exit code 0`) | Passed |
| Local wheel SHA-256 install | N/A (unpinned + `--extra-index-url`) | `[Measured]` `Would install llama_cpp_python-0.3.18` from `wheels\llama_cpp_python-0.3.18-cp311-cp311-win_amd64.whl` (`4499124` bytes) via `pip install --dry-run --ignore-installed --no-index --find-links wheels --require-hashes --no-deps -r wheels\llama-cpp-python.txt` | Passed |
| Hash-pinned `requirements.txt` & `requirements-dev.txt` dry-run | N/A | `[Measured]` `DRY_REQ=0` and `DRY_DEV=0` via `pip install --dry-run --ignore-installed --find-links wheels --require-hashes -r ...` | Passed |
| `.pre-commit-config.yaml` validation | N/A | `[Measured]` Passed `.\.venv\Scripts\pre-commit.exe validate-config .pre-commit-config.yaml` | Passed |
| PyInstaller bundle + `licenses/` | Not packaged with `LICENSE` / `licenses/` | `[Measured]` `22` initial files verified in `dist\OCCI\_internal\licenses\` + `OCCI.exe --check-only` at `781f0c7` (`P1.3`); `licenses/` expanded to `48` files at `9872c97` (`P1.4`, not rebuilt cleanly at `03a0a51` yet) | Passed at `P1.3`; `[Not measured]` rebuild at `03a0a51` |
| GitHub Actions live CI tick on PR | Not run locally | `[Not measured]` until PR is opened on GitHub (`ci.yml` committed at `03a0a51`) | Waiting for Phase 1 PR |

*(Step 0 speed/RAM benchmark baselines recorded in `reports/after_reaudit_benchmark.json` and `reports/after_reaudit_low_mem.json` on `c27d10c`: `normal` `total_eot_to_ui_ms P50=14847.56 ms / P95=18449.66 ms`, `peak_ram_mb=2111.2`; `low_memory` `total_eot_to_ui_ms P50=11771.06 ms / P95=13918.95 ms`, `peak_ram_mb=897.4`. Phase 1 does not alter inference latency; latency work starts in Phase 3.)*

---

## 3. What Was Implemented Per Item

- **P1.2 (`mypy` & type safety):** Enabled strict `[tool.mypy]` configuration in `pyproject.toml` (`python_version = "3.11"`, `warn_unused_ignores = true`, `warn_redundant_casts = true`, `check_untyped_defs = true`, `ignore_missing_imports = true` limited to `vosk`, `pyaudiowpatch`, `win32crypt`, `llama_cpp`, `soxr`). Fixed all 6 errors cleanly (`FallbackReason` `Literal`, `_on_asr_utterance -> None`, `offline_guard` typing, `resample` `Any`, `llm_engine` attribute lookup, unused ignore cleanups).
- **P1.3 (`LICENSE`, `licenses/`, and Help dialog):** Added root `LICENSE` placeholder, collected `48` licence files under `licenses/` covering standard licence texts (`LGPL-3.0`, `LGPL-2.1`, `GPL-3.0`, `Apache-2.0`, `MIT`, `BSD-3-Clause`, `PSF-2.0`), model notices (`Silero-VAD`, `Qwen3`, `Vosk-Models`, `Llama-3.2-Community-License`), and every package listed in `requirements.txt`. Added `LICENSE`, `THIRD_PARTY.md`, and `licenses` to `occi.spec` `datas`, plus a **Help -> About and licences** viewer dialog in `occi/ui/main_window.py`.
- **P1.4 (Hash-pinned deps & local CPU wheel):** Created `requirements.in` and `requirements-dev.in`, removed `--extra-index-url`, archived `wheels/llama_cpp_python-0.3.18-cp311-cp311-win_amd64.whl` (`4,499,124` bytes, SHA-256 `6ab291ba790ebfee2bf3d11e9bcd830710c64c59da6f6f8aaf46516363b54394`) alongside `wheels/llama-cpp-python.txt`, compiled hash-pinned `requirements.txt` and `requirements-dev.txt` via `pip-compile`, documented install steps in `README.md`, and added `tests/test_dependencies.py`.
- **P1.1 (CI workflow, markers, coverage thresholds, pre-commit & concurrency fix):**
  - Added `.github/workflows/ci.yml` with PR/push verification on `windows-latest` (Python 3.11, pip cache, hash-pinned install, `ruff`, `black`, `mypy`, `verify_offline.py`, `coverage run` with `-m "not needs_model and not needs_audio"`, `check_coverage.py`) plus a weekly Monday `security-audit` schedule (`pip-audit` + `bandit`).
  - Added `markers` (`needs_model`, `needs_audio`, `slow`) and `[tool.coverage.*]` in `pyproject.toml`, `tools/check_coverage.py`, and `.pre-commit-config.yaml`.
  - Fixed a real teardown race in `occi/intelligence/process_llm.py` + `occi/ui/main_window.py` where `proc.join()` could run before `proc.start()` finished (`AssertionError: can only join a started process`), and cleaned 4 Bandit Low findings across `occi/asr/worker.py`, `occi/intelligence/process_llm.py`, and `occi/ui/suggestion_panel.py`.

---

## 4. Open Questions / Items Needing Owner Input Before Merging

1. **Copyright owner name in `LICENSE` (`P1.3`):** Root `LICENSE` currently contains the placeholder:
   `Copyright (c) 2026 <owner>. All rights reserved.`
   Please reply with the legal name/organisation (or confirm if you prefer an open-source licence like MIT/Apache-2.0) so we can finalize `LICENSE`.
2. **Phase 1 Pull Request & Green CI Confirmation (`P1.1`):** Because `gh` CLI is not installed on this machine, please open the pull request from `phase-1-safety-net` into `main` in GitHub and confirm the CI check passes green (and optionally verify a throwaway broken-test branch fails red before closing it). Reply `"continue"` when ready for **Phase 2**.
