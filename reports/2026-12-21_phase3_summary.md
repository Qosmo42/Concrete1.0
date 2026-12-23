# Phase 3 Summary: Speed and Memory (`phase-3-speed-and-memory`)

**Date:** 2026-12-21  
**Dev Test Host:** `12th Gen Intel(R) Core(TM) i7-12700H` (14 physical cores / 20 logical), 16,788,791,296 bytes (~16 GB) RAM, `Microsoft Windows 11 Home Single Language (10.0.26300)`  
**Physical i3 4 GB Target Hardware:** `[Not measured]` (not present locally)

---

## 1. Delivered Commits (`P3.1`–`P3.8`)

1. **`P3.1` (`0e95f0c`, F8/F9, items 9, 12, 20):** Implemented `occi/intelligence/llm_worker.py` (`LlmWorkerController`) isolating `llama.cpp` inside a spawned worker process with `BELOW_NORMAL_PRIORITY_CLASS`, parent-side timeout and prefill cancellation hard-kill (`force_kill=True`), 2-second idle `"ping"`/`"pong"` health checks, single-restart recovery (`AI stopped, cards only`), and skipping idle LLM summaries when `low_memory_mode` is enabled.
2. **`P3.2` (`9f92a97`):** Reduced LLM output schema to 2 fields (`{"should_suggest", "reply"}`), computing `intent`, `strategy`, `reason`, `confidence`, `card_ids_used`, `topic`, and `customer_need` in Python (`resolve_suggestion_metadata`), plus closing-brace JSON early stop.
3. **`P3.3` (`cffc3f1`):** Compressed `prompts/copilot_system.txt` to 208 tokens (measured via `Qwen3-0.6B` tokenizer), reordered `prompt_builder.py` so static domain/role/language headers come first, limited secondary cards to title-only and conversation window to 4 turns, set `n_ctx: 1024`, and added `LlamaRAMCache(32 MB)` + 1-token static-prefix warm-up in `LocalLlmEngine.load()`.
4. **`P3.4` (`d8125b7`):** Skipped redundant LLM calls when high-priority pack rules match a high-scoring card (`skip_llm_score_threshold: 12.0`, always invoking LLM on `software`, `business`, `force=True`, or repetitive turns) and added a 64-entry session-only in-memory `OrderedDict` LRU reply cache cleared on `reset_session()` and Delete All Data.
5. **`P3.5` (`8101c7a`):** Set `llm.active_profile: "auto"` default (selecting `low_memory` when `< 6 GB` total RAM or `< 2.5 GB` available RAM unless overridden), used physical CPU cores (`psutil.cpu_count(logical=False)`), and tuned `n_batch=128` for `normal` based on real-model `reports/2026-12-21_nbatch_benchmark.json` (`n_batch` 128 vs 256 vs 512 on `Qwen3-0.6B` and `Qwen3-1.7B`; Q4_0/Q5_K_M variants `[Not measured]` as not present offline).
6. **`P3.6` (`bd505e8`):** Switched startup manifest cache to `%LOCALAPPDATA%\OCCI\model_verify_cache.json` (`mtime_ns` + byte-size fast path + `defer_changed_hash=True` background verification keeping Start Listening locked until clean) and added **Tools -> Verify models now**.
7. **`P3.7` (`f3405f0`, F11):** Added **Retry** button and `"No audio devices available. Cards and Suggest now still work."` fail-soft UI state plus graceful database/PortAudio failure guards.
8. **`P3.8` (`b2cf320`):** Raised `max_tokens` from `80` to `120` after real held-out evaluation exposed mid-JSON truncation (`Unterminated string`) at `80` tokens (`reports/2026-12-21_phase3_eval_both.json`), eliminated all `invalid_json` fallbacks on re-run (`reports/2026-12-21_phase3_eval_both_v2.json`).

---

## 2. Measured Performance & Quality Comparison (Dev PC)

All numbers below are `[Measured]` on the i7-12700H dev laptop:

| Metric | Phase 2 Baseline | Phase 3 `normal` (`Qwen3-1.7B-Q4_K_M`) | Phase 3 `low_memory` (`Qwen3-0.6B-Q4_K_M`) | Evidence |
|---|---:|---:|---:|---|
| Prompt tokens (avg / P50) | ~1,100+ `[Measured P2]` | `476.8 / 470.0` (eval) | `477.1 / 470.0` (eval) | `reports/2026-12-21_phase3_eval_both_v2.json` |
| `n_batch` winner (`ttft_p50` / `priv`) | `256` | `128`: `1617.5 ms` / `1691.9 MB` | `128` (`670.8 ms`) vs `64` cap (`1081.5 MB` replay) | `reports/2026-12-21_nbatch_benchmark.json` |
| Card shown latency (P50 / P95) | `[Not measured]` | `2.52 ms / 7.45 ms` (bench), `20.62 ms / 26.41 ms` (WAV replay) | `2.62 ms / 7.57 ms` (bench), `20.94 ms / 28.84 ms` (WAV replay) | `reports/2026-12-21_phase3_benchmark_*.json` |
| AI prefill latency (P50 / P95) | ~4,900 ms (`normal`) | `1691.7 ms / 1974.1 ms` | `820.1 ms / 970.9 ms` | `reports/2026-12-21_phase3_benchmark_*.json` |
| Total EOT-to-AI shown (P50 / P95) | `14,852.6 ms` P50 (`normal`) | `5052.6 ms / 7930.8 ms` | `3712.7 ms / 5938.7 ms` | `reports/2026-12-21_phase3_benchmark_*.json` |
| Eval Dev / Held-Out `p50_gen_ms` | `14852.6 / 14828.5` | `5083.1 / 4728.4` | `3549.8 / 3531.6` | `reports/2026-12-21_phase3_eval_both_v2.json` |
| Eval Dev / Held-Out `p95_gen_ms` | `—` | `8062.0 / 7891.9` | `5793.9 / 5702.8` | `reports/2026-12-21_phase3_eval_both_v2.json` |
| Replay + ProcessLLM Peak RSS / Private | `1985.85 MB` priv | `2334.08 MB` RSS (`2279.9 MB` bench) | `1141.68 MB` RSS / `739.21 MB` USS (`1081.48 MB` bench) | `reports/2026-12-21_phase3_benchmark_*.json` |
| Startup manifest verify (cold vs warm cache vs `--full-verify`) | `~1559 ms` | `15.8 ms` (deferred cold) / `26.9 ms` (warm) / `1559.0 ms` (full) | same | `verify_manifest` measurement (`reports/2026-12-21_phase3_summary.md`) |
| Intent accuracy (dev / held-out) | `88.3% / 87.5%` | `93.3% / 84.4%` | `93.3% / 84.4%` | `reports/2026-12-21_phase3_eval_both_v2.json` |
| Suggested when needed (dev / held-out) | `100% / 100%` | `100.0% / 100.0%` | `100.0% / 100.0%` | `reports/2026-12-21_phase3_eval_both_v2.json` |
| Small-talk false trigger (dev / held-out) | `0.0% / 8.3%` | `0.0% / 8.3%` | `0.0% / 8.3%` | `reports/2026-12-21_phase3_eval_both_v2.json` |
| Multi-turn context (dev / held-out) | `50.0% / 100.0%` | `70.0% / 91.7%` | `70.0% / 100.0%` | `reports/2026-12-21_phase3_eval_both_v2.json` |
| Valid JSON when LLM called | `100% / 100%` | `100.0% / 100.0%` (`0` invalid) | `100.0% / 100.0%` (`0` invalid) | `reports/2026-12-21_phase3_eval_both_v2.json` |
| Unflagged invented claims/figures | `0 / 0` | `0 / 0` | `0 / 0` | `reports/2026-12-21_phase3_eval_both_v2.json` |

---

## 3. Phase 3 Gate Verification

- `coverage run -m pytest -m "not needs_model and not needs_audio" -q` -> **174 passed, 1 deselected** (`[Measured]`)
- `coverage report --fail-under=85` -> **86.35%** total (`[Measured]`)
- `tools/check_coverage.py` -> **offline_guard.py 100.00%**, **redact.py 93.40%** (`[Measured]`)
- `ruff check`, `black --check`, `mypy occi app.py`, `tools/verify_offline.py`, `tools/lint_packs.py` -> **all 0 errors** (`[Measured]`)
- **Physical i3 4 GB / 60-minute call soak under final P3 build:** `[Not measured]` — must be verified on real 4th-gen Core i3 + 4 GB RAM target laptop.
