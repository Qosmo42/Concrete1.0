# Benchmark results

Measured on December 17, 2026, on one Mac.

## Results (7 completed head-to-head tasks)

Each cell shows result, API-equivalent token cost, and wall time. Hidden tests decided every pass.

| Task | Skimmer | Claude Code, Opus 5.5 | Claude Code, Sonnet 5.5 |
| --- | --- | --- | --- |
| CSV parser and import route | PASS, $0.006, 25 s | PASS, $0.32, 48 s | PASS, $0.23, 32 s |
| Concurrency limiter | PASS, $0.004, 14 s | PASS, $0.39, 32 s | PASS, $0.05, 7 s |
| Free calendar slots | PASS, $0.003, 12 s | PASS, $0.18, 24 s | PASS, $0.05, 8 s |
| Calculator without eval | PASS, $0.010, 44 s | PASS, $0.28, 43 s | PASS, $0.19, 45 s |
| Rename a setting everywhere | PASS, $0.004, 16 s | PASS, $0.22, 29 s | PASS, $0.09, 19 s |
| User lookup route | PASS, $0.006, 27 s | PASS, $0.31, 42 s | PASS, $0.14, 32 s |
| Order totals (unseen) | PASS, $0.007, 37 s | PASS, $0.24, 38 s | PASS, $0.11, 23 s |
| **All 7 (average / task)** | **7 of 7, $0.006, 25 s** | **7 of 7, $0.28, 37 s** | **7 of 7, $0.12, 24 s** |
| **Total tokens (all 7)** | **525k** | **1.86M** | **1.51M** |

An 8th unseen task (`autosave`) also completed on Skimmer (`PASS, $0.006, 31 s`, 37k tokens) and Claude Code Sonnet 5.5 (`PASS, $0.13, 32 s`, 242k tokens) before the baseline account reached its 5-hour quota limit mid-turn on Claude Code Opus 5.5 (`exit-1`, leaving the remaining 4 unseen tasks unrun).

## Summary vs. Claude Code default

- **98% lower API-equivalent cost** (`$0.039` total vs. `$1.94` total across the 7 completed tasks; **95% lower** than Claude Code Sonnet at `$0.86`).
- **72% fewer total tokens** (`525k` vs. `1.86M`; **65% fewer** than Claude Code Sonnet at `1.51M`).
- **32% faster wall time** (`174 s` total vs. `256 s` total).

## How it works

- Every attempt starts from a fresh Git copy of the same JavaScript app (~135 files including 120 unrelated modules).
- Each agent gets the same prompt and may edit files and run the visible tests (`node --test`).
- After the turn finishes, hidden tests for that task are copied in and the whole suite must pass. The agent never sees the hidden tests.
- Every hidden test is verified first without a model: it must fail on the starting repo and pass on a reference solution.
- Skimmer locates candidate files locally on your Mac for zero tokens, reduces startup overhead, and runs local syntax and targeted test checks after edits before finishing.

## What this doesn't show

- **Sample size.** This table is 1 run per task (7 complete head-to-head tasks plus 1 partial). Multi-rep runs (`--reps 3`) and the remaining unseen tasks are needed before calling the pass rates statistically settled.
- **Large repositories.** This repository has ~135 files. On repositories larger than 400 files, Skimmer attaches fewer files conservatively so ordinary words don't pull in unrelated code, so expect smaller gains on large codebases than in this benchmark.
- **Your bill.** Cost is the API-equivalent price of the tokens reported per turn. Subscription plans meter usage with their own rolling windows.

## Reproduce the math offline

Run `node benchmarks/verify-results.mjs` from the repository root to re-verify every row sum, per-task average, token ratio, and 0-token Owned Intelligence receipt invariant with zero dependencies.
