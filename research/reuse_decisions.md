# AudioFlow v0.3 — Reuse Decisions, Custom Adapters & Version Pinning

**Decision Date:** 2026-12-17  
**Guiding Principle:** `ACQUIRE → VERIFY → BENCHMARK → REUSE → INTEGRATE → BUILD ONLY WHEN NEEDED`

---

## 1. Summary of Decisions (AudioFlow v0.3)

| Area | Selected Solution | Classification | New `pip` Installs |
|---|---|---|---|
| **Primary Local ASR** | `istupakov/onnx-asr==0.13.0` + `istupakov/parakeet-tdt-0.6b-v3-onnx` INT8 (patched `U8S8 -> U8U8` for AMD Zen 2 AVX2) | **INSTALL DIRECTLY** (`--no-deps`) + **BENCHMARK** | `onnx-asr==0.13.0` (~40 KB pure Python; reuses `onnxruntime==1.32.0`) |
| **Fallback Local ASR** | `SYSTRAN/faster-whisper==1.2.1` + cached `Systran/faster-whisper-small` INT8 | **REUSE EXISTING MODULE** | 0 (preserved from v0.1/v0.2) |
| **VAD & Speech-Aware Chunking** | Bundled `faster_whisper.vad.get_speech_timestamps` (`silero_vad_v6.onnx`) | **REUSE EXISTING MODULE** | 0 |
| **Progressive Buffering & Overlap Commit** | Buffered sliding-window + word-overlap deduplication pattern from `ufal/whisper_streaming` | **REUSE ALGORITHM** | 0 (implemented cleanly over `DualAudioRecorder`) |
| **Optional Free Cloud STT** | Official Groq Free Tier (`whisper-large-v3-turbo`) & Gemini API Free Tier (`gemini-2.5-flash`) via stdlib `urllib.request` + `truststore` | **CUSTOM THIN ADAPTER (Disabled by Default)** | 0 |
| **Audio Capture, FLAC & Core Audio** | `PyAudioWPatch==0.2.12.9`, `soundfile==0.14.0`, `src/audioflow/core_audio.py`, `meeting_detector.py` | **REUSE EXISTING MODULE** | 0 |
| **Speaker Diarization (`sherpa-onnx`)** | Deferred; deterministic `ME` vs `SYSTEM AUDIO` + acoustic diagnostics solve the verified silence/low-gain issue at zero bloat | **REJECT (for v0.3)** | 0 |

---

## 2. Justification for New Custom Code (v0.3)

1. **`src/audioflow/onnx_patch.py` (~170 lines)** — *Hardware/Runtime Correctness Gate*:
   - `istupakov/parakeet-tdt-0.6b-v3-onnx` INT8 uses signed `INT8` `MatMulInteger` weights (`U8S8`), which saturate 16-bit `vpmaddubsw` accumulators on AVX2 CPUs without AVX-VNNI (AMD Ryzen 5 PRO 4650U) and produce empty/corrupted transcripts.
   - Because `onnx` (`onnx-graphsurgeon`) is not installed in `.venv`, a minimal zero-dependency protobuf wire-level rewriter shifts `MatMulInteger` weight & zero-point tensors `+128 mod 256` (`U8S8 -> U8U8`) bit-exactly.
2. **`src/audioflow/audio_diagnostics.py` (~175 lines)** — *Interlocutor & Low-Volume Diagnostics*:
   - Computes peak, RMS, top-30% active-speech RMS, noise floor, SNR, clipping ratio, and applies peak-safe active-RMS gain boost (`<= +18 dB`) only on genuinely low-volume speech tracks (`active_rms < -28 dBFS` and `peak < -15 dBFS`), plus actionable silent-loopback warnings when Core Audio shows active render apps.
3. **`src/audioflow/providers.py` (~515 lines)** — *Zero-Cost Provider Router & Fail-Closed Quota Gate*:
   - Unifies `AUTOMATIC_LOCAL`, `WHISPER_LOCAL`, `PARAKEET_LOCAL`, and optional `FREE_CLOUD` (`groq_free` / `gemini_free` via stdlib `urllib` + `truststore`) behind a single `TranscriptSegment` / `TranscriptionResult` contract with `FreeQuotaTracker` and strict fail-closed behavior (`allow_paid_fallback: Literal[False] = False`).
4. **`src/audioflow/progressive.py` (~420 lines)** — *Bounded Progressive Streaming Worker*:
   - Connects `DualAudioRecorder`'s non-blocking PCM callback to a bounded chunk queue (`maxsize=32`), Silero VAD silence-gap boundary cutting, overlap word deduplication (`deduplicate_segments`), missed-span disk salvage, and live GUI segment streaming.

---

## 3. Pinned Runtime Dependencies & License Attribution

`requirements-lock.txt` contains **52** pinned packages (`onnx-asr==0.13.0` added; zero existing pins altered):
- `onnx-asr==0.13.0` — MIT License (Ilya Stupakov)
- `nvidia/parakeet-tdt-0.6b-v3` (ONNX weights) — **CC BY 4.0** (NVIDIA Corporation; attribution preserved in `README.md` & `HANDOFF.md`)
- `faster-whisper==1.2.1` (`silero_vad_v6.onnx`), `ctranslate2==4.9.3`, `onnxruntime==1.32.0` — MIT License
- `PyAudioWPatch==0.2.12.9` — Apache-2.0 / PortAudio MIT
- `soundfile==0.14.0` (`libsndfile 1.2.2`) — BSD-3-Clause / LGPL-2.1
- `numpy==2.5.5`, `scipy==1.18.1` — BSD-3-Clause
- `customtkinter==6.0.0`, `psutil==7.2.2`, `pydantic==2.14.4`, `truststore==0.10.5` — MIT / BSD-3-Clause
- `pystray==0.19.5` — LGPL-3.0
