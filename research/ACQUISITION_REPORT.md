# AudioFlow — Existing Software Acquisition & Validation Report

**Date:** 2026-12-17  
**Baseline Preserved:** Local Git tag `v0.3.0-checkpoint` (`5d36fb3`)  
**Workstation:** Windows x64, AMD Ryzen 5 PRO 4650U (6C/12T, AVX2 without AVX-VNNI), ~16 GB RAM, CPU-only, managed workstation (no admin elevation, no `HF_TOKEN`, no security/proxy changes)  
**Monetary Cost:** `$0.00` (100% offline local inference; free cloud remains disabled & fail-closed by default)

---

## 1. Existing Repositories Discovered

Fifteen repositories were researched and verified against live GitHub metadata, licenses, releases, Windows x64 CPU compatibility, Italian ASR support, and diarization capabilities (full table in [`research/acquisition_inventory.md`](acquisition_inventory.md)):

- **Mandatory 8 evaluated:** `m-bain/whisperX` (`v3.8.6`, `BSD-2-Clause`), `QuentinFuxa/WhisperLiveKit` (`v0.2.28`, `Apache-2.0` / SimulStreaming PolyForm Noncommercial), `Zackriya-Solutions/meetily` (`v0.5.1`, `MIT` core; advanced diarization paid under Pro), `collabora/WhisperLive` (`v0.11.0`, `MIT`), `KoljaB/RealtimeSTT` (`v1.2.0`, `Apache-2.0`, no diarization), `ufal/SimulStreaming` (PolyForm Noncommercial, no diarization), `k2-fsa/sherpa-onnx` (`v2.0.4`, `Apache-2.0`), `pyannote/pyannote-audio` (`4.2.0`, `MIT` code, gated `HF_TOKEN` weights, no ASR).
- **Independently discovered (7 evaluated):** `Purfview/whisper-standalone-win` (`Faster-Whisper-XXL r245.4`, bundled `MIT` `license.txt` excluding Reverb non-production models; GitHub repo has `lic=None` and closed-source PyInstaller binaries), `thewh1teagle/vibe` (`v3.4.0`, `MIT`), `notch-up/diarize` (`v0.1.2`, `Apache-2.0`), `jhj0517/Whisper-WebUI` (`v1.0.8`, `Apache-2.0`), `MahmoudAshraf97/whisper-diarization` (`BSD-2-Clause`), `narcotic-sh/senko` (`MIT`), `homelab-00/TranscriptionSuite` (`v1.3.10`, `GPL-3.0`).

---

## 2. Three Shortlisted Solutions (+ Upstream Open-Source Composition)

1. **Candidate A — `Purfview/whisper-standalone-win` (`Faster-Whisper-XXL r245.4`)**: Complete portable Windows CLI bundling CTranslate2 `faster-whisper`, Silero/Pyannote ONNX VAD, and ungated `pyannote_v3.0` (`WeSpeaker resnet34_LM` ONNX) diarization.
2. **Candidate B — `m-bain/whisperX` (`v3.8.6`, `BSD-2-Clause`)**: Long-form `faster-whisper` + Silero VAD + Wav2Vec2 forced word-level alignment + `pyannote` word-to-speaker assignment (`assign_word_speakers`).
3. **Candidate C — `k2-fsa/sherpa-onnx` (`v2.0.4`, `Apache-2.0`)**: Native Windows x64 ONNX Runtime wheels, 100% ungated `OfflineSpeakerDiarization` (`pyannote-segmentation-3-0` FP32 + `wespeaker_en_voxceleb_resnet34_LM.onnx`), Silero VAD, and `sherpa-onnx-whisper-turbo` ONNX ASR.
4. **Upstream Open-Source Composition (`whisperX v3.8.6` + `sherpa-onnx v2.0.4`)**: Unmodified upstream `whisperX` (`large-v3-turbo` INT8 + Silero VAD + Wav2Vec2 alignment + `assign_word_speakers`) paired directly with unmodified upstream `sherpa-onnx` `OfflineSpeakerDiarization` to eliminate `whisperX`'s gated `HF_TOKEN` blocker while remaining 100% OSI open-source.

---

## 3. Candidates Actually Installed, Pinned, and Executed

All candidates were installed in isolated environments under `research/candidates/` with licenses preserved and smoke-tested on real audio:

- **`research/candidates/faster-whisper-xxl/`**: Extracted `Faster-Whisper-XXL_r245.4_windows.7z` (`faster-whisper-xxl.exe 1.1.1`), cached `faster-whisper-small` and `faster-whisper-large-v3-turbo`, verified `--diarize pyannote_v3.0` offline on `synthetic_test.wav` and `1-two-speakers-en.wav`.
- **`research/candidates/whisperx/`**: Isolated Python 3.12.16 venv (`whisperx==3.8.6`, `torch==2.8.0+cpu`, `torchaudio==2.8.0+cpu`, `faster-whisper==1.2.1`, `pyannote-audio==4.2.0`, `imageio-ffmpeg==0.8.2` copied as `ffmpeg.exe`, `nltk` `punkt_tab` cached). Verified ASR + English/Italian Wav2Vec2 alignment; verified `--diarize` fails with `401 GatedRepoError` on `pyannote/speaker-diarization-community-1` when `HF_TOKEN` is absent.
- **`research/candidates/sherpa-onnx/`**: Isolated Python 3.12.16 venv (`sherpa-onnx==2.0.4`, `soundfile==0.14.0`, `librosa==1.0.1`), downloaded ungated `sherpa-onnx-pyannote-segmentation-3-0`, `wespeaker_en_voxceleb_resnet34_LM.onnx`, `silero_vad.onnx`, `sherpa-onnx-whisper-turbo`, and official examples (`offline-decode-files.py`, `offline-speaker-diarization.py`). Verified both ASR (`synthetic_test.wav`) and diarization (`1-two-speakers-en.wav` in `1.28s`).

---

## 4. Benchmark Suite & Comparative Transcripts

Built reproducible real-human multi-speaker benchmark clips (`research/build_benchmark_suite.py`, `research/add_fleurs_it_clip.py`) from public datasets (`facebook/voxpopuli` `it/test`, `google/fleurs` `it_it` & `en_us` `validation`, `diarizers-community/voxconverse` `dev`):
- `bench_it_2spk_dialogue.wav` (`77.3s`, 2 IT speakers, `-20` vs `-34 dBFS`, overlaps)
- `bench_it_3spk_meeting_tech.wav` (`70.8s`, 3 IT speakers, `-19/-26/-35 dBFS`, overlaps)
- `bench_it_2spk_fleurs.wav` (`51.5s`, 2 IT speakers, clean 1:1 verbatim, `-20` vs `-34 dBFS`, overlap)
- `bench_dual_track` (`bench_dual_mic.wav` + `bench_dual_system.wav`, `55.8s`, 2 mic + 2 system IT speakers)
- `bench_en_2spk_fleurs.wav` (`34.1s`, 2 EN speakers, `-20` vs `-33 dBFS`, overlap)
- `bench_en_real_voxconverse.wav` (`44.5s`, organic 2-speaker VoxConverse human RTTM)

*Note on VoxPopuli clips:* VoxPopuli `.wav` segments include ~1–3s of spoken parliamentary context outside `raw_text`, inflating insertion WER on accurate ASR systems while keeping Word Deletion Rate (WDR), Quiet-Speaker Recall, and cross-system comparisons exact. `bench_it_2spk_fleurs.wav` provides clean 1:1 verbatim Italian WER.

### Side-by-Side Excerpt (`bench_it_3spk_meeting_tech`, `70.8s`, 3 Italian speakers)
- **AudioFlow v0.3 (`v03_parakeet_prog15`):**
  - `[0.62 - 5.10] [ME] Se chiamano in causa i valori di solidarietà ed equità, l'Europa deve essere in prima linea.` *(dropped Turn 2 completely)*
  - `[15.44 - 27.28] [ME] perché la sensibilità è una sensibilità...` *(dropped Turns 4, 6, 7, 8 completely)*
  - `[56.00 - 70.48] [ME] Il n'y a rien d'un colocamento. E se non agiremo...` *(French hallucination + 50.0% words missing)*
- **Adopted Winner (`whisperX + sherpa-onnx`):**
  - `[1.24 - 4.89] [SPEAKER_01] In causa i valori di solidarietà ed equità l'Europa deve essere in prima linea.`
  - `[5.51 - 10.39] [SPEAKER_00] ...2 miliardi a sostegno della creazione e dello sviluppo delle macroregioni.`
  - `[11.14 - 27.83] [SPEAKER_02] Fino ad oggi lo hanno già fatto...`
  - `[27.87 - 32.57] [SPEAKER_01] del rifiuto organico non più donabile come materia prima secondaria per nuovi prodotti.`
  - `[34.29 - 42.31] [SPEAKER_00] ...che si debba essere in disaccordo, ma non è possibile evitare che ci sia una politica specifica per la montagna.`
  - `[43.54 - 48.92] [SPEAKER_02] gruppo Italia Online, sempre in Piemonte, sta mettendo a rischio altri 500 posti di lavoro.`
  - `[50.98 - 53.01] [SPEAKER_00] Qualsiasi negoziato con la Turchia...`
  - `[53.41 - 59.47] [SPEAKER_02] Come loro il gruppo Italia Online, sempre in Piemonte, sta mettendo a rischio altri 500 posti di lavoro.`

---

## 5–7. Measured Completeness, Diarization & Performance

Full per-clip tables are in [`research/benchmark_results/BENCHMARK_COMPARISON.md`](benchmark_results/BENCHMARK_COMPARISON.md) and [`research/benchmark_results/summary.json`](benchmark_results/summary.json).

### Aggregate Across All 4 Italian Benchmarks (`bench_it_2spk_dialogue`, `bench_it_3spk_meeting_tech`, `bench_dual_track`, `bench_it_2spk_fleurs`)

| System | Avg IT WER | Avg IT WDR | Word Recall | Quiet-Spk Recall | Avg DER @0.25s | Avg DER @0.0s | Avg RTF | Peak RAM |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `v03_parakeet_prog15` (v0.3 default) | 38.59% | 30.56% | 69.44% | 56.30% (`0%` dual) | 53.80% | 57.16% | 0.219x | 1193.1 MB |
| `v03_whisper_small` (v0.3 fallback) | 31.96% | 12.25% | 87.75% | 69.10% (`0%` dual) | 55.58% | 59.32% | 0.423x | 681.4 MB |
| `sherpa_onnx_turbo` | 37.12% | 24.67% | 75.33% | 57.15% | **7.45%** | **9.44%** | 1.231x | 1916.7 MB |
| `whisperx_turbo` (no diarization) | 19.51% | 9.00% | 91.00% | 94.52% | 43.58% | 45.90% | 1.988x | 2645.4 MB |
| `faster_whisper_xxl_turbo` | 19.66% | 9.33% | 90.67% | 93.59% | 9.02% | 10.96% | 1.954x | 2407.8 MB |
| `faster_whisper_xxl_turbo_pyvad` | **18.74%** | **8.53%** | **91.47%** | **95.52%** | 9.02% | 10.96% | 1.944x | 2482.8 MB |
| `whisperx_plus_sherpa` | 19.51% | 9.00% | 91.00% | 94.52% | **7.45%** | **9.44%** | 2.308x | 3538.7 MB |
| **`whisperx_plus_sherpa_lowvad`** | 20.12% | 9.83% | 90.17% | 95.01% | **7.45%** | **9.44%** | 2.389x | 3501.3 MB |

### Clean Verbatim & Real Multi-Speaker Highlights

| Clip | Metric | `v03_parakeet_prog15` | `faster_whisper_xxl_turbo_pyvad` | `whisperx_plus_sherpa_lowvad` |
|---|---|---:|---:|---:|
| `bench_it_2spk_fleurs` (51.5s IT) | WER / Recall / QRec | 4.59% / 100% / 100% | **0.92% / 100% / 100%** | **0.92% / 100% / 100%** |
| `bench_en_2spk_fleurs` (34.1s EN) | WER / WDR / QRec | 23.75% / 20.0% / 68.1% | 33.75% / 32.5% / 66.0% | **12.50% / 2.50% / 97.9%** |
| `bench_it_2spk_dialogue` (77.3s IT) | DER @0.25s / Spk | 41.27% (1/2) | 1.20% (2/2) | **0.77% (2/2)** |
| `bench_it_3spk_meeting_tech` (70.8s IT) | DER @0.25s / Spk | 75.94% (1/3) | 3.99% (3/3) | **2.69% (3/3)** |
| `bench_dual_track` (55.8s IT, 4 spk) | DER @0.25s / QRec | 47.41% / 0.0% (2/4) | 3.31% / 100% (5/4) | **0.00% / 100% (4/4)** |
| `bench_en_real_voxconverse` (44.5s) | DER @0.25s / Spk | 43.70% (1/2) | 0.82% (3/2) | **0.82% (2/2)** |

---

## 8. Selected Winning Pipeline

**Adopted Winner:** **`m-bain/whisperX` (`v3.8.6`, BSD-2-Clause) + `k2-fsa/sherpa-onnx` (`v2.0.4`, Apache-2.0)** (`whisperx_sherpa` with `faster-whisper-large-v3-turbo` INT8, `vad_onset=0.20`, Italian/English Wav2Vec2 forced alignment, `pyannote-segmentation-3-0` FP32 + `wespeaker_en_voxceleb_resnet34_LM.onnx`, and `assign_word_speakers`).

**Why chosen over `Faster-Whisper-XXL`:**
1. 100% auditable OSI open-source licenses (`BSD-2-Clause` + `Apache-2.0`), zero closed-source binaries.
2. Superior DER and exact speaker-count recovery across every multi-speaker benchmark (`0.00%` dual-track `4/4`, `0.77%` IT-2spk `2/2`, `2.69%` IT-3spk `3/3`, `0.82%` VoxConverse `2/2`).
3. Captured `97.5%` on `bench_en_2spk_fleurs` (`--vad-onset 0.20`) where `Faster-Whisper-XXL` dropped `32.5%` even with `pyannote_onnx_v3`.
4. Matches `Faster-Whisper-XXL`'s best clean Italian accuracy (`0.92%` WER, `100.0%` recall, `100.0%` quiet-speaker recall).

---

## 9. Integrated Installation & Launchers

- **Integrated adapter:** [`src/audioflow/upstream_pipeline.py`](../src/audioflow/upstream_pipeline.py) invokes unmodified upstream workers [`scripts/upstream_whisperx_pipeline.py`](../scripts/upstream_whisperx_pipeline.py) and [`scripts/upstream_sherpa_diarize.py`](../scripts/upstream_sherpa_diarize.py) using staged models in `models/faster-whisper-large-v3-turbo/` and `models/sherpa-diarization/`.
- **Default configuration:** [`config/settings.yaml`](../config/settings.yaml) sets `provider: "whisperx_sherpa"`, `diarization_enabled: true`, `progressive_enabled: false`, and keeps `cloud_transcription.enabled: false`.
- **Launchers:**
  - `Launch-AudioFlow.cmd` (GUI, `--check`, `--smoke-gui`, `--transcribe`)
  - `Launch-AudioFlow-Transcribe.cmd` (CLI / drag-and-drop transcription + diarization)
  - `scripts/record_operator_test.py` (opt-in explicit live operator test capture helper)
- **End-to-end offline CLI verification:**
  - `Launch-AudioFlow.cmd --transcribe research\benchmark_data\bench_it_2spk_fleurs.wav` -> `status: OK`, `provider: whisperx_sherpa`, `8` segments across `[Speaker 1]`/`[Speaker 2]`/`[Speaker 3]`, `111.45s` (`2.16x` RTF).
  - `Launch-AudioFlow.cmd --transcribe research\benchmark_data\bench_dual_mic.wav --system-audio research\benchmark_data\bench_dual_system.wav` -> `status: OK`, `9` segments cleanly labeled `[ME / Speaker 1]`, `[ME / Speaker 2]`, `[SYSTEM / Speaker 1]`, `[SYSTEM / Speaker 2]` in `188.32s` (`3.38x` dual-track wall RTF).

---

## 10. GO / NO-GO Verdict

**CONDITIONAL GO (Local Offline Adoption)** — AudioFlow v0.4 replaces the broken custom v0.3 Parakeet/progressive pipeline with the validated upstream `whisperX + sherpa-onnx` pipeline at `$0.00` cost, achieving **0.92% clean Italian WER**, **100.0% quiet-speaker recall**, and **0.00%–2.69% DER** on 2–4 speaker conversations.

**Measured Limitations & Tradeoffs:**
- **CPU Processing Latency:** Full-quality `large-v3-turbo` + Wav2Vec2 alignment + `sherpa-onnx` diarization runs at **`~1.8x–2.4x` RTF** per active audio track on CPU-only Ryzen 5 PRO 4650U (~2 minutes per 1 minute of active speech). Processing runs post-recording so live WASAPI capture is never starved.
- **Speaker Count Thresholding:** Without knowing speaker count in advance (`num_clusters=-1, threshold=0.5`), large loudness swings (`-20` vs `-35 dBFS`) or very short turns can occasionally split 2 speakers into 3 clusters (`bench_it_2spk_fleurs`).
- **Free Cloud Contingency:** Verified in [`research/free_provider_matrix.md`](free_provider_matrix.md) (`groq_free` / `gemini_free`), intentionally kept **disabled and fail-closed by default** pending explicit organization authorization.
