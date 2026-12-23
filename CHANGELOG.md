# Changelog

All notable changes to OCCI are documented in this file using the [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) style.

## [0.2.0] - 2026-12-21

### Added
- **CI & Supply Chain Safety:** GitHub Actions workflow (`.github/workflows/ci.yml`), pre-commit configuration (`.pre-commit-config.yaml`), hash-pinned `requirements.txt` / `requirements-dev.txt` with local CPU `llama-cpp-python` wheel (`wheels/`), `LICENSE` + full third-party notice viewer (`licenses/`, **Help -> About and licences**), and `--version` CLI flag (`pyproject.toml` single-sourced `0.2.0`).
- **Pack Grounding & Trigger Scoring:** Context-aware `NUMBER_CONTEXT_RULES` parser for Roman Hinglish number words, pack-level `claims.yaml` lexicons (`packs/*/claims.yaml`), fuzzy `do_not_say` matching, `draft`/`approved` card status with placeholder redaction, 5-feature scored `evaluate_trigger` with phatic category guards, `tools/lint_packs.py`, and frozen SHA-256 `tests/fixtures/eval_heldout/`.
- **Performance & Process Isolation:** `occi/intelligence/llm_worker.py` spawned `llama.cpp` child process with hard-kill prefill cancellation and 2s heartbeat; instant card (`stage="card"`) followed by in-place AI refinement (`stage="ai"`); 2-field `{"should_suggest", "reply"}` schema with Python metadata resolution; compressed static-first prompt with 32 MB `LlamaRAMCache` prefix reuse and `n_ctx=1024`; strong rule/card skip policy and 64-entry session-only LRU reply cache; `"auto"` profile selection (`< 6 GB` RAM or `< 2.5 GB` available RAM); deferred startup hashing (`model_verify_cache.json`) + **Tools -> Verify models now**; audio **Retry** button and fail-soft guards.
- **Privacy & Offline Hardening:** Verhoeff Aadhaar checks (`[REDACTED_AADHAAR]`), PAN (`[REDACTED_PAN]`), IFSC & bank accounts (`[REDACTED_ACCOUNT]`), email/UPI redaction (`[REDACTED_EMAIL]`/`[REDACTED_UPI]`), word-distance OTP matching, `sys.addaudithook` + UDP/DNS/asyncio IOCP blocking in `offline_guard.py`, SQLite `PRAGMA secure_delete=ON` + `VACUUM` after deletes, and `PRIVACY.md`.
- **Architecture & Maintainability:** Extracted `SuggestionPresentationController`, unified `FallbackReason` `StrEnum`, decomposed all Radon D/E/F complexity functions below C (`radon cc occi app.py -n D`), split LLM pipeline test suites, and added `docs/ARCHITECTURE.md`.

### Changed
- Tuned `normal` profile `n_batch` from `256` to `128` after real-model benchmarking and set `max_tokens: 120` to prevent mid-JSON string truncation on verbose Hinglish replies.
- Replaced exact negative filler lists in `trigger.py` with general phatic regex families and feature scoring.
- Renamed startup model verify cache to `%LOCALAPPDATA%\OCCI\model_verify_cache.json`.

### Security
- Closed Windows `asyncio.windows_events.IocpProactor` socket bypasses alongside TCP, UDP, DNS, and `urllib.Request` audit events.
- Expanded `tools/verify_offline.py` to scan `app.py` and dynamic `importlib.import_module` / `__import__` calls.
- Added `bandit` and `pip-audit` weekly CI checks and confirmed zero deleted plaintext retention in SQLite WAL/SHM files.

## [0.1.0] - 2026-12-20

### Added
- Initial M0–M8 desktop MVP: dual WASAPI audio capture, Silero VAD + Vosk ASR, Hinglish normalizer, SQLite FTS5 knowledge packs (`sales`, `support`, `software`, `business`), `llama-cpp-python` recommendations, DPAPI storage, PySide6 UI + overlay, and PyInstaller/Inno Setup scripts.
