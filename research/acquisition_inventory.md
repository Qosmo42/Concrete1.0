# AudioFlow — Open-Source Software Acquisition Inventory & Shortlist

**Evaluation Date:** 2026-12-17  
**Workstation:** Windows x64, AMD Ryzen 5 PRO 4650U (6C/12T, AVX2 without AVX-VNNI), ~16 GB RAM, CPU-only, managed workstation (no admin elevation, no `HF_TOKEN`, no `ffmpeg` on system PATH)  
**Baseline:** AudioFlow v0.3 (`v0.3.0-checkpoint`)

---

## 1. Discovered Repositories (Verified Availability, Licenses & Metadata)

All repositories were verified against live GitHub API metadata on 2026-12-17.

### Mandatory Evaluated Repositories

| # | Repository | Stars | Latest Release / Branch | License (GitHub SPDX) | Last Push | Windows CPU | Italian ASR | Speaker Diarization | Free / Ungated | Summary & Assessment |
|---|---|---:|---|---|---|---|---|---|---|---|
| 1 | [`m-bain/whisperX`](https://github.com/m-bain/whisperX) | 26,897 | `v3.8.6` (`main`) | `BSD-2-Clause` | 2026-11-21 | Yes (PyTorch CPU + CTranslate2 INT8) | Yes (`faster-whisper` + Wav2Vec2 `it` alignment) | Yes (`pyannote.audio` + `assign_word_speakers`) | Code free; `pyannote` weights gated on HF (`HF_TOKEN`) | Mature long-form batch pipeline: Silero/Pyannote VAD, batched `faster-whisper`, Wav2Vec2 word-level alignment, word-to-speaker assignment. Diarization requires HF token unless paired with ungated diarizer. |
| 2 | [`QuentinFuxa/WhisperLiveKit`](https://github.com/QuentinFuxa/WhisperLiveKit) | 11,468 | `v0.2.28` (`main`) | `Apache-2.0` (note: SimulStreaming backend dual-licensed PolyForm Noncommercial) | 2026-12-15 | Yes (`faster-whisper` + PyTorch CPU) | Yes (`faster-whisper` / Whisper) | Yes (`sortformer` via NeMo or deprecated `diart`) | Code free; `sortformer` pulls heavy NVIDIA NeMo stack | Complete FastAPI/WebSocket streaming server + WebUI. Heavy dependency tree for `diarization-sortformer` on Windows CPU (`nemo_toolkit`). |
| 3 | [`Zackriya-Solutions/meetily`](https://github.com/Zackriya-Solutions/meetily) | 33,548 | `v0.5.1` (`main`) | `MIT` (Community); Pro tier paid | 2026-12-17 | Yes (Rust/Tauri `.exe`/`.msi`) | Yes (`whisper.cpp` / Parakeet) | **Paid Pro feature** (not free in Community) | Core free; advanced speaker diarization/ID paid | Mature desktop meeting assistant, but speaker diarization/identification is monetized under Meetily Pro (`meetily.ai/pricing`), violating zero-cost requirement. |
| 4 | [`collabora/WhisperLive`](https://github.com/collabora/WhisperLive) | 4,380 | `v0.11.0` (`main`) | `MIT` | 2026-12-12 | Partial (Docker/Linux primary) | Yes (`faster-whisper`) | Optional (`pyannote.audio`, GPU-oriented) | Code free; `pyannote` gated | WebSocket client-server architecture built primarily for Docker/GPU deployment; heavy PyTorch + gated `pyannote` on CPU. |
| 5 | [`KoljaB/RealtimeSTT`](https://github.com/KoljaB/RealtimeSTT) | 10,286 | `v1.2.0` (`master`) | `Apache-2.0` | 2026-12-16 | Yes (tested Windows CPU) | Yes (`faster-whisper`) | **No** (single-speaker dictation/assistant) | Free | Reliable Windows low-latency voice-assistant loop, but lacks multi-speaker diarization and word-speaker attribution. |
| 6 | [`ufal/SimulStreaming`](https://github.com/ufal/SimulStreaming) | 701 | `nc` (`main`) | `MIT` repo / **PolyForm Noncommercial** (dual-license) | 2026-11-29 | Partial (PyTorch Whisper) | Yes (Whisper) | **No** | Non-commercial only | Simultaneous speech translation/transcription using AlignAtt; dual non-commercial license and no speaker diarization. |
| 7 | [`k2-fsa/sherpa-onnx`](https://github.com/k2-fsa/sherpa-onnx) | 16,691 | `v2.0.4` (`master`) | `Apache-2.0` | 2026-12-17 | **Yes** (native Windows x64 wheels, pure CPU ONNX) | Yes (Whisper `turbo`/`medium`/`small` + Parakeet TDT v3) | **Yes** (`OfflineSpeakerDiarization`: Pyannote Seg 3.0 + WeSpeaker / 3D-Speaker) | **100% Free & Ungated** | Production C++/Python ONNX framework with zero PyTorch dependency, zero `HF_TOKEN` gating, official Windows wheels, and official speaker diarization + ASR examples. |
| 8 | [`pyannote/pyannote-audio`](https://github.com/pyannote/pyannote-audio) | 10,917 | `4.2.0` (`main`) | `MIT` (code) | 2026-12-03 | Yes (PyTorch CPU) | N/A (diarization only, no ASR) | Yes (SOTA speaker diarization) | **Gated** (`HF_TOKEN` + terms acceptance required) | Standalone diarization library; no ASR engine and requires gated Hugging Face authentication token. |

### Independently Discovered Candidates

| # | Repository | Stars | Latest Release / Branch | License (GitHub SPDX) | Last Push | Windows CPU | Italian ASR | Speaker Diarization | Free / Ungated | Summary & Assessment |
|---|---|---:|---|---|---|---|---|---|---|---|
| 9 | [`Purfview/whisper-standalone-win`](https://github.com/Purfview/whisper-standalone-win) | 3,275 | `Faster-Whisper-XXL r245.4` (also `Pro r3.256.1`) | **`None`** (closed-source PyInstaller binaries wrapping MIT `faster-whisper`) | 2025-11-07 | Yes (portable Windows `.7z` CLI) | Yes (`faster-whisper` `turbo`/`medium` INT8) | Yes (**bundled ungated** `pyannote_v3.0`, `pyannote_v3.1`; `reverb_v1/v2` non-profit only) | Free binary (`r245.4`); no `HF_TOKEN` needed | Complete portable Windows CLI with bundled `pyannote_v3.0` diarization. Caveat: no OSI license or source code in repo (`lic=None`); test binary execution & policy compatibility. |
| 10 | [`thewh1teagle/vibe`](https://github.com/thewh1teagle/vibe) | 8,467 | `v3.4.0` (`main`) | `MIT` | 2026-12-01 | Yes (Windows installer `vibe_3.4.0_x64-setup.exe`, CLI) | Yes (`whisper.cpp` / Parakeet) | Yes (`pyannote-rs` ONNX ungated) | **100% Free & Ungated** | Open-source Rust/Tauri desktop + CLI app with `whisper.cpp` + `pyannote-rs`. Strong backup if `Faster-Whisper-XXL` is blocked or non-OSI license disqualifies it. |
| 11 | [`notch-up/diarize`](https://github.com/notch-up/diarize) | 130 | `v0.1.2` (`main`) | `Apache-2.0` | 2026-05-06 | Yes (ONNX Runtime CPU) | N/A (diarization only) | Yes (Silero VAD + WeSpeaker ResNet34 + spectral clustering) | **100% Free & Ungated** | Lightweight ungated Python diarization package (`diarize`), diarization-only. |
| 12 | [`jhj0517/Whisper-WebUI`](https://github.com/jhj0517/Whisper-WebUI) | 2,905 | `v1.0.8` (`master`) | `Apache-2.0` | 2025-12-29 | Yes (Gradio + PyTorch CPU) | Yes (`faster-whisper`) | Yes (gated `pyannote`) | Code free; `pyannote` gated | Gradio WebUI wrapper around `faster-whisper` and gated `pyannote`. |
| 13 | [`MahmoudAshraf97/whisper-diarization`](https://github.com/MahmoudAshraf97/whisper-diarization) | 5,675 | `main` | `BSD-2-Clause` | 2026-08-15 | Partial (NeMo Windows friction) | Yes (`faster-whisper`) | Yes (NeMo TitaNet + MSDD) | Free & Ungated | Script pipeline combining `faster-whisper` + CTC forced alignment + NeMo MSDD; heavy NeMo dependencies on Windows. |
| 14 | [`narcotic-sh/senko`](https://github.com/narcotic-sh/senko) | 316 | `main` | `MIT` | 2026-08-27 | Partial | N/A (diarization only) | Yes (3D-Speaker + spectral/UMAP) | Free & Ungated | Newer diarization library; smaller ecosystem & fewer Windows CPU validations. |
| 15 | [`homelab-00/TranscriptionSuite`](https://github.com/homelab-00/TranscriptionSuite) | 832 | `v1.3.10` (`main`) | `GPL-3.0` | 2026-10-04 | Yes (Electron + Python) | Yes (Whisper / NeMo) | Yes | Free (`GPL-3.0`) | Full Electron desktop suite; GPL-3.0 copyleft and heavy Electron stack. |

---

## 2. Ranking Against Acquisition Criteria

Ranked by: (1) Transcription completeness, (2) Italian accuracy, (3) Speaker diarization quality, (4) Real-world maturity, (5) Windows compatibility, (6) CPU/RAM footprint, (7) Latency, (8) Install complexity.

### Shortlisted Top 3 Candidates

1. **Candidate A — `Purfview/whisper-standalone-win` (`Faster-Whisper-XXL r245.4`)**
   - **Why shortlisted:** Only complete, zero-Python-conflict Windows CLI package bundling `faster-whisper` (`turbo` / `medium` / `small` INT8), Silero/Pyannote VAD, word-level timestamps, and **ungated** `pyannote_v3.0` diarization (no `HF_TOKEN` needed).
   - **Risks to verify:** Missing OSI source license (`lic=None`), endpoint security behavior on standalone `.exe`, and CPU speed/RAM with `large-v3-turbo` + `pyannote_v3.0`.
2. **Candidate B — `m-bain/whisperX` (`v3.8.6`, BSD-2-Clause)**
   - **Why shortlisted:** Gold-standard open-source long-form transcription + Italian Wav2Vec2 forced word-level alignment + Silero VAD chunking + speaker-to-word assignment (`assign_word_speakers`).
   - **Risks to verify:** Official `--diarize` fails without `HF_TOKEN` on gated `pyannote/speaker-diarization-3.1`; also verify whether pairing upstream `whisperX` (ASR + alignment + `assign_word_speakers`) with upstream `sherpa-onnx` (`OfflineSpeakerDiarization`) works cleanly on Windows CPU.
3. **Candidate C — `k2-fsa/sherpa-onnx` (`v2.0.4`, Apache-2.0)**
   - **Why shortlisted:** Pure CPU ONNX Runtime C++/Python framework with native Windows x64 wheels, **100% ungated** `pyannote-segmentation-3.0` + `WeSpeaker` / `3D-Speaker` ONNX speaker diarization, **and** official ONNX ASR models (`sherpa-onnx-whisper-turbo` / `sherpa-onnx-whisper-small` / `sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8`) + `silero_vad`.
   - **Risks to verify:** Standalone ASR completeness/Italian accuracy on Zen 2 CPU (check FP32 vs INT8 ONNX stability) and alignment between `OfflineSpeakerDiarization` segments and ASR word/token timestamps.

### Backup Candidate (If A, B, or C Hits a Workstation Blocker)
- **`thewh1teagle/vibe` (`v3.4.0`, MIT)** — Open-source MIT desktop + CLI with `whisper.cpp` + `pyannote-rs` (ungated ONNX diarization), or **`notch-up/diarize` (`v0.1.2`, Apache-2.0)**.
