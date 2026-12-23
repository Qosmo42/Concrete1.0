# Phase 2 Summary — Correct Suggestions (`phase-2-correct-suggestions`)

**Date:** 2026-12-21
**Branch:** `phase-2-correct-suggestions` (branched from `phase-1-safety-net` @ `db8a1d4`)
**Developer PC Specs:** `12th Gen Intel(R) Core(TM) i7-12700H` (14 cores / 20 logical), `16788791296` bytes (~16 GB) RAM, `Microsoft Windows 11 Home Single Language (10.0.26300)`, model `Qwen3-1.7B-Q4_K_M.gguf`.

---

## 1. Commits on `phase-2-correct-suggestions`

1. `c8f2775` — `fix(F1): use NUMBER_CONTEXT_RULES for contextual Hinglish numbers`
2. `88ce0d9` — `fix(F2): approve card replies as facts, add fee_zero equivalence, and add tools/lint_packs.py`
3. `e345adf` — `fix(F3): add draft card status, hide placeholder facts, and report 21 placeholders`
4. `10c2337` — `fix(F12): add three-layer claim checker with claims.yaml and fuzzy banned phrases`
5. `99ea5aa` — `fix(F10): replace question trigger with 5-feature scored trigger and phatic families`
6. `09f0c2d` — `fix(F19): split eval_dev and frozen eval_heldout with SHA-256 lock and real SNR ASR noise`
7. `24ff403` — `fix(F10): generalize phatic audio-check and repeat-request regex families`

---

## 2. Phase 2 Gate Measurements

### Pack & Claim Hygiene (`tools/lint_packs.py`, `tests/test_claims_checker.py`, `tests/test_pack_lint.py`)
- `[Measured]` **Approved card replies flagged:** `0 / 56` (`Linted 56 card(s) across 4 pack(s): 0 approved reply issue(s), 0 structural error(s), 21 draft card(s)`).
- `[Measured]` **Placeholder inventory saved:** 21 draft cards listed in `reports/2026-12-21_placeholder_facts.md`; draft cards strip placeholder facts from LLM prompts and show `Check before quoting`; `software` (`0` drafts) marked `release: true`, while `business`/`sales`/`support` carry `release: false` until owner values are supplied.
- `[Measured]` **Fresh invented-claim lines:** `32 / 32` flagged via `packs/*/claims.yaml` + `find_unverified_issues` (`tests/test_claims_checker.py`), plus fuzzy banned-phrase token-set detection (`>= 0.85`).

### Speech-to-Text Clean & Real-SNR Noise (`reports/2026-12-21_asr_fixtures_snr.json`)
- `[Measured — offline SAPI TTS WAV fixtures + Gaussian noise]` (`tools/asr_eval.py --eval-fixtures`):
  - `clean`: `WER = 17.9%` (`you = 3.2%`, `other = 30.6%`), `overall_rtf = 0.0346`
  - `10dB_SNR`: `WER = 38.8%` (`you = 38.7%`, `other = 38.9%`), `overall_rtf = 0.0458`
  - `5dB_SNR`: `WER = 61.2%` (`you = 64.5%`, `other = 58.3%`), `overall_rtf = 0.0562`
- `[Not measured]` **Live human voice 20-clip per-language WER:** `data/asr_eval/` has `0` recorded user WAV files.

### Dev vs Frozen Held-Out LLM Evaluation (`reports/2026-12-21_phase2_eval_normal_v2.json`, `Qwen3-1.7B-Q4_K_M.gguf`)

| Metric | `eval_dev` (`[Measured]`) | `eval_heldout` (`[Measured]`) |
|---|---|---|
| Total cases (`multi-turn` count) | `70` (`10`) | `44` (`12`) |
| Intent accuracy (positives + noisy) | `88.3%` | `87.5%` |
| Suggested when needed (recall) | `100.0%` | `100.0%` |
| Small-talk false suggestions | `0.0%` (`0/10`) | `8.3%` (`1/12`, `< 10%` bar) |
| Real-ASR noisy intent (`10 dB` & `5 dB` SNR) | `50.0%` (`5/10`) | `75.0%` (`6/8`) |
| Multi-turn context score | `50.0%` (`5/10`) | `100.0%` (`12/12`) |
| Valid JSON when LLM called | `100.0%` | `100.0%` (`0` fallbacks) |
| Unflagged invented figures / claims | `0` | `0` |
| P50 generation latency | `14,852.6 ms` | `14,828.5 ms` |
| Peak private RAM | `1,985.85 MB` | `1,980.84 MB` |

---

## 3. Open Questions Requiring Owner Input

1. Fill in the 21 placeholder facts listed in `reports/2026-12-21_placeholder_facts.md` so `sales`, `support`, and `business` can move from `draft` to `approved` (`release: true`).
2. Record live English-India and Hinglish WAV clips under `data/asr_eval/` (or run `python tools/asr_eval.py --write-scripts --record`) for human-voice WER measurement.
