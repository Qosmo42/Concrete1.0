# BINORYX final-round verification (independent copy build)

Date: 2026-12-18 ~01:17–01:46 +03. Read-only on main tree; all work in `~/workspace/binoryx-verify/`.

## Method / snapshot
- Copied `~/workspace/binoryx/` to `~/workspace/binoryx-verify/src/` at 2026-12-17T22:17:09Z, excluding `build/`, `dist/`, `__pycache__/`, `*.pyc` (400 files, 23 MB).
- CMake Release build in `~/workspace/binoryx-verify/build/`, Capstone include from the copy's `third_party/capstone/include`, Capstone library pointed read-only at main tree `dist/libcapstone.so` (excluded from copy per instructions). `LD_LIBRARY_PATH` set accordingly for all runs.
- Post-run drift check vs main tree: only version-string bumps 0.4.0 → 0.5.0 in `CMakeLists.txt`, `pyproject.toml`, `include/binoryx/core/core.hpp`, `python/setup.py`, `python/binoryx/__init__.py` (plus timestamp-only `setup.py`). Engine/test sources verified here are otherwise identical to current main tree.

## 1. Build + native tests
- Build: **succeeded**, exit 0, wall 3m31s (`-j4`), artifacts `build/binoryx`, `build/libbinoryx.so`, `build/binoryx_native_tests`. Warnings only (unused vars/functions, `-Waddress` on capstone fields, parentheses/bool-context suggestions); log: `logs/build.log`.
- Native tests (`build/binoryx_native_tests`, engine reported 0.4.0 pre-bump): **64 passed, 0 failed, 1 skipped**, exit 0, 0.1s. Log: `logs/native-tests.log`.

## 2. Core differential suite (fixtures 01–18)
- `src/tests/run_tests.py` with `~/workspace/binoryx/venv/bin/python` (ziglang), engine = copy-built `build/binoryx`, fixtures 01–18 × O0–O3 × {x86_64 executed, aarch64 compile-verified} = 144 cases. Run as 4 parallel shards (01–05 / 06–09 / 10–14 / 15–18), wall 3m48s total.
- Result: **144/144 pass, 0 fail, 0 skip** — matches 0.4.0 baseline, no regression.
  - 72 x86_64 differential-executed cases, 3,894 assertions (1440+717+1080+657).
  - 72 aarch64 compile-verified cases.
  - Shards: 40/40, 32/32, 40/40, 32/32. JSON: `logs/core-{a,b,c,d}.json`; logs `logs/core-{a,b,c,d}.log`.
- Named failures: none.

## 3. Discovery sanity on large stripped binaries (CLI defaults, jobs=1)
- `rizin.stripped` (55 MB): discovery found **24,060 functions** (48,120 function-passes). Full default run did **not finish within a 540 s timeout** (exit 124, no output file); progress stayed on the initial 0% line (next tick is 10% = 4,812 passes), CPU ~93% throughout — i.e. slow, no evidence of a hang, but default single-thread throughput is the limiting factor. Logs: `logs/rizin-{stdout,stderr,wall}.log/txt`.
- Cross-check on `sqlite3.stripped` (321 KB): **378 functions found, completed in 160 s** wall (engine-reported 159.8 s), wrote 6.4 MB `sqlite3.c`. That's ~0.42 s/function at default jobs=1, consistent with rizin needing far longer than 540 s (naïve extrapolation ≈ 2.8 h; not measured). Logs: `logs/sqlite3-*`.

## Caveats
- Verified snapshot predates only the 0.5.0 version-string bump (see drift check); no engine source difference.
- aarch64 core cases are compile-verified only (runner design; no aarch64 executor in suite).
- Rizin full decompile completion/coverage not measured — only discovery count + 540 s timeout behavior.
