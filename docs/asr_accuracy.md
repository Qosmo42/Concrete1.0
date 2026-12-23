# OCCI Offline Speech Recognition Accuracy & Rollout Summary

**Test Hardware (Dev PC):** 12th Gen Intel Core i7-12700H (14 cores / 20 threads), 15.64 GB RAM, Windows 11 (`Windows-10-10.0.26300-SP0`), CPU-only inference (`use_mlock=False`).
**Target Hardware Budget (4 GB Profile):** Intel Core i3 4th gen, 2 cores / 4 threads, 4 GB RAM -> whole ASR stack under **350 MB peak RAM** and **RTF < 0.5**.
**Status of Default Config:** `config/default.yaml` keeps `asr.first_pass.engine: "vosk"` and `asr.second_pass.enabled: false` per Phase 7 rules until owner human-voice held-out clips are recorded and the owner approves changing defaults.

---

## 1. Plain-English Summary of What Changed (Phases 1–6)

1. **Audio Capture & VAD Fixes (Phase 2):** Stopped VAD from deleting 300–700 ms in-turn pauses (`vad.py`), stopped loopback capture from inserting zero holes on normal scheduling jitter (`capture.py`), raised ASR queues to 512 frames with below-normal LLM worker priority + `CpuBudgetScheduler`, removed the restrictive Vosk `SetGrammar` trap, added optional 80 Hz HPF / mic-only slow AGC / RNNoise (`frontend.py`), and added the **Tools -> Voice setup...** check (`voice_setup.py`).
2. **Pluggable Engines (Phase 3):** Put Vosk behind `StreamingAsrEngine` and added `SherpaStreamingEngine` / `SherpaOfflineEngine` (`sherpa-onnx`, Apache-2.0 CPU) selectable in Settings -> **Speech recognition (advanced)**.
3. **Contextual Hotwords (Phase 4):** Generated bounded pack hotword lists (`<= 300` terms in `packs/<pack>/hotwords.txt` + custom `%APPDATA%\OCCI\hotwords_custom.txt`) plus a 60-second intent boost (`HotwordSessionManager`). Filtered non-BPE symbols so `sherpa-onnx` never silently drops hotword files.
4. **Two-Pass Decoding, Confidence & Post-Processing (Phase 5):** Added a 20-second RAM-only turn ring buffer for background Pass-2 re-decoding (cleared immediately after decode/skip, zero audio saved to disk), enabled Vosk word confidences (`SetWords(True)`), greyed out low-confidence words in the live transcript, blocked ungrounded low-confidence numbers, added `config/english_corrections.json` + safe English/Hinglish ITN (preserving false friends like `saath`), and added a non-blocking Hindi/Hinglish switch hint.
5. **CI & Runtime Health (Phase 6):** Added the `asr-regression` Windows CI job + `tools/check_asr_regression.py` (`+1 pt` WER / `-2 pts` entity / `+20%` RTF gate), and added an **ASR OK / Busy / Lag** health dot in the audio panel.

---

## 2. Before vs After Table (Dev PC Measurements)

All numbers are **[Measured]** from dated JSON reports (`2026-12-21_asr_baseline.json`, `2026-12-21_asr_after_phase2.json`, `2026-12-21_asr_after_phase5.json`, `2026-12-21_asr_after_phase5_8gb.json`) except human held-out voice clips and physical Core i3 4 GB runs which are **[Not measured]** awaiting owner access.

| Configuration | Reg EN WER (Raw / Post) | Reg Entity F1 / Recall | Fixture WER (Clean / 10 dB / 5 dB) | Pass-1 RTF | Pass-2 Delay (P50 / P95) | Peak USS / RSS (No LLM) | Peak USS (w/ 1.7B LLM) | Source Report |
|---|---|---|---|---|---|---|---|---|
| **Baseline (Vosk small EN-IN)** | 50.0% / 50.0% | 0.485 / 38.1% | 17.9% / 38.8% / 61.2% | 0.1327 | — | 186.9 / 219.4 MB | 1206.5 MB | `2026-12-21_asr_baseline.json` |
| **After Phase 2 (Audio/VAD fixes, Vosk)** | 48.4% / 48.4% | 0.529 / 42.9% | 20.9% / 38.8% / 61.2% | 0.1364 | — | 187.6 / 220.0 MB | 1207.1 MB | `2026-12-21_asr_after_phase2.json` |
| **Best 4 GB Candidate (`sherpa_zipformer` en-20M + hotwords + ITN)** | **31.3%** / 42.2% | **0.667 / 52.4%** | **16.4% / 25.4% / 38.8%** | **0.0313** | — | **154.6 / 193.4 MB** | **1180.0 MB** | `2026-12-21_asr_after_phase5.json` |
| **Best 8 GB+ Candidate (4 GB + Moonshine Base Pass 2)** | **20.3% / 20.3%** | **0.781 / 76.2%** | **16.4% / 25.4% / 38.8%** | **0.0338** | **246.8 / 356.8 ms** | 441.3 / 479.4 MB | 1209.6 MB | `2026-12-21_asr_after_phase5_8gb.json` |
| **Consented Human Held-Out (`data/asr_eval/*_08..10`)** | [Not measured] | [Not measured] | — | [Not measured] | [Not measured] | [Not measured] | [Not measured] | Awaits owner WAVs (Part E) |
| **Physical Core i3 4 GB Laptop** | [Not measured] | [Not measured] | — | [Not measured] | [Not measured] | [Not measured] | [Not measured] | Awaits physical i3 (Part E) |

*Note on `Post` WER vs `Raw` WER on 4 GB Zipformer:* `Raw` WER dropped **50.0% -> 31.3%** (`-37.4%` relative), while `Post` (normalized) WER reads `42.2%` on `reg_en_noisy_01` because Phase 5 ITN intentionally formats spoken words like `"seven four two nine"` into `"7429"` whereas `.txt` references write spoken words verbatim. Entity F1 (`0.485 -> 0.667` on 4 GB; `0.781` on 8 GB+) and raw WER capture real accuracy gains cleanly.

### Continuous Soak (Phase 2 10-Min Real Replay w/ Qwen3-0.6B LLM Active)
- **Status:** `[Measured]` (`reports/2026-12-21_soak_10min_phase2.summary.json`)
- **Result:** Completed `600 s`, **0 queue overflows / dropped audio**, **0 errors**, Peak USS **781.6 MB** (Start `634.8 MB` -> End `662.3 MB`).
- **60-minute physical i3 soak:** `[Not measured]` (awaits Part E physical i3 laptop).

---

## 3. Gate 3 Model Comparison (Permissive Licences Only)

See `reports/2026-12-21_asr_engine_comparison.json` and `reports/2026-12-21_asr_hotwords.json` for full breakdowns:
- On `sherpa-onnx-streaming-zipformer-en-20M-2023-02-17` (Apache-2.0, `142.4 MB` USS), enabling pack hotwords reduced dev WER `29.77% -> 25.19%` and boosted Entity F1 `0.6122 -> 0.7308` with **0.0 false insertions per 10 minutes**.
- `sherpa-onnx-moonshine-base-en-int8` (MIT / Apache-2.0) reached **20.3% WER** and **4.5% WER at 5 dB SNR** at **247 ms** P50 Pass-2 latency, but needs `~371–441 MB USS` alone so it is strictly gated off in `low_memory_mode`.
- `Akshatkasera007/STT-streaming-zipformer-indian-en` (Apache-2.0) scored **100% product-name recall** on clean Indian English (`10.5%` WER on `reg_en_clean_01`) but emitted `⁇` on numeric targets (`number_recall = 0.0`).

---

## 4. Recommended Profiles & Owner Approval Needed

- **Recommended 4 GB profile (opt-in today via Settings -> Speech recognition (advanced)):**
  - First pass: `sherpa_zipformer` (`models/asr/sherpa-onnx-streaming-zipformer-en-20M-2023-02-17`) + `hotwords.enabled: true` + `itn_enabled: true`. Fits comfortably under `350 MB` ASR budget (`154.6 MB USS`), 4.3x faster than Vosk, and lowers noisy WER by ~35%.
  - Second pass: disabled on 4 GB (`second_pass.enabled: false`).
- **Recommended 8 GB+ profile (opt-in today):**
  - First pass: `sherpa_zipformer` (`en-20M`) + `hotwords.enabled: true` + **Second pass: `sherpa_moonshine`** (`models/asr/sherpa-onnx-moonshine-base-en-int8`). Achieves **20.3% WER** and **0.781 Entity F1** at `~441 MB` ASR USS and `~247 ms` Pass-2 delay.
- **Known limits:** Hindi & Hinglish accuracy could not be measured (`data/asr_eval/{hindi,hinglish}` have 0 WAVs — no Apache/MIT Hindi TTS is available locally without non-commercial/GPL terms).
- **Owner Decision Required (Phase 7.3):** After recording consented `data/asr_eval/` clips and validating on the physical Core i3 4 GB laptop, confirm whether to promote `sherpa_zipformer (en-20M)` + `hotwords` as the default English Pass-1 engine (and add `sherpa-onnx` to `requirements.in` for bundled builds).
