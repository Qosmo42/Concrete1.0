# AudioFlow v0.3 — Open-Source Repository & Component Inventory

**Evaluation Date:** 2026-12-17  
**Target Workstation:** Windows x64, AMD Ryzen 5 PRO 4650U (6C/12T, AVX2 without AVX-VNNI), 15.23 GB RAM, managed workstation (endpoint security, system proxy, no admin elevation).  
**Validated Runtime:** `.venv` (Python 3.12.16) — `52` pinned packages (`onnx-asr==0.13.0` added with `--no-deps`, reusing installed `onnxruntime==1.32.0` and `numpy==2.5.5`).

Classification Key:
- **INSTALL DIRECTLY** (installed or retained in `.venv`)
- **REUSE EXISTING MODULE** (specific module, COM contract, or algorithm reused)
- **BENCHMARK** (candidate evaluated via isolated benchmark before decision)
- **REJECT** (incompatible, heavy bloat, unmaintained, nonexistent, or policy-incompatible)

---

## Track A — Meeting Recording Applications

### 1. `Zackriya-Solutions/meetily`
- **Repository URL:** `https://github.com/Zackriya-Solutions/meetily`
- **Exact Version / Status:** Active Community Edition (rolling releases, 2025–2026)
- **License:** MIT License
- **Maintenance Indicators:** Active commits, published Windows `.exe`/`.msi` and macOS `.dmg` releases, multi-contributor repo.
- **Windows x64 Compatibility:** Yes (Tauri + Rust WASAPI loopback).
- **CPU-Only Compatibility:** Yes (Whisper / Parakeet CPU or GPU).
- **Italian Support:** Yes (via Whisper / Parakeet multilingual models).
- **Dependencies:** Rust (`Cargo`), Node.js / Next.js, Tauri, SQLite, local whisper.cpp / Parakeet / Ollama.
- **Installation Method:** Pre-built installer or Cargo + pnpm source build.
- **Network Requirements:** Model and Ollama downloads unless pre-staged.
- **Security Considerations:** Requires replacing AudioFlow or shipping an external Rust/Tauri binary on a managed workstation.
- **Existing Tests:** Application-level Rust/frontend tests.
- **Relevant Source Files:** `src-tauri/` (WASAPI audio capture, local SQLite session store, VAD chunking).
- **Expected Integration Effort:** High (incompatible stack with Python `.venv`).
- **Measured Results:** Not installed (rejected on stack/footprint).
- **Classification:** **C / E (Use as Reference for VAD chunking & session patterns; Reject full replacement)**
- **Rationale:** Replacing AudioFlow with a Rust/Tauri/Next.js/SQLite stack violates the lightweight Python baseline and cannot reuse `.venv` or `AudioFlow\models\`.

### 2. `imnotwallace/LocalScribe`
- **Repository URL:** `https://github.com/imnotwallace/LocalScribe`
- **Exact Version / Status:** Public GitHub repository
- **License:** Open-source (MIT app code; bundled Gemma model weights carry separate Gemma terms)
- **Maintenance Indicators:** Active desktop prototype.
- **Windows x64 Compatibility:** Yes (C# / .NET WPF + WASAPI).
- **CPU-Only Compatibility:** Yes (Whisper GGML).
- **Italian Support:** Model-dependent (Whisper GGML multilingual).
- **Dependencies:** .NET WPF runtime, FFmpeg (LGPL), GGML Whisper, Gemma LLM.
- **Installation Method:** .NET build / release binaries + external model downloads.
- **Network Requirements:** Downloads FFmpeg, GGML, and Gemma weights.
- **Security Considerations:** Downloads external native binaries and non-MIT model weights.
- **Existing Tests:** Minimal.
- **Relevant Source Files:** WPF WASAPI capture & tray lifecycle.
- **Expected Integration Effort:** High (.NET stack incompatible with Python).
- **Measured Results:** Not installed.
- **Classification:** **E. REJECT**
- **Rationale:** Incompatible C#/.NET stack, external FFmpeg/Gemma downloads, and cannot reuse `.venv` or cached CTranslate2 snapshot.

### 3. `buzz39/meeting-recorder`
- **Repository URL:** `https://github.com/buzz39/meeting-recorder`
- **Exact Version / Status:** Public GitHub repository (inspected in v0.1)
- **License:** MIT License
- **Maintenance Indicators:** Small single-author Python CLI/tray project.
- **Windows x64 Compatibility:** Yes (`PyAudioWPatch`).
- **CPU-Only Compatibility:** Yes (`faster-whisper`), though `pyannote.audio` pulls PyTorch.
- **Italian Support:** Yes via `faster-whisper`.
- **Dependencies:** `PyAudioWPatch`, `faster-whisper`, `pyannote.audio` / PyTorch.
- **Installation Method:** `pip` / clone.
- **Network Requirements:** Hugging Face model + gated `pyannote` token downloads.
- **Security Considerations:** Requires HF auth token for `pyannote` diarization; mixes mic + loopback streams instead of preserving `ME` vs `SYSTEM AUDIO`.
- **Existing Tests:** Minimal.
- **Relevant Source Files:** `PyAudioWPatch` loopback capture wrapper.
- **Expected Integration Effort:** Low as reference; high if installed as-is.
- **Measured Results:** Pattern validated in v0.1; direct `faster_whisper` file-path decoding fails with `av==19.1.0` `TypeError` (`metadata_errors="ignore"`).
- **Classification:** **C. USE AS REFERENCE**
- **Rationale:** AudioFlow already improves on its capture pattern by separating `ME` and `SYSTEM AUDIO`, adding bounded queues + disconnect salvage, and bypassing the `av==19.1.0` bug via `soundfile` + `scipy.signal.resample_poly`.

### 4. `ObscureAintSecure/TalkTrack`
- **Repository URL:** `https://github.com/ObscureAintSecure/TalkTrack`
- **Exact Version / Status:** Public GitHub repository
- **License:** MIT License
- **Maintenance Indicators:** Community desktop project.
- **Windows x64 Compatibility:** Yes (Windows 11 build 22000+ assumptions for per-app audio capture).
- **CPU-Only Compatibility:** Heavy (`pyannote.audio` + PyTorch).
- **Italian Support:** Yes via `faster-whisper`.
- **Dependencies:** `faster-whisper`, `pyannote.audio`, PyTorch, Windows 11 per-app audio hooks.
- **Installation Method:** Clone + `pip install`.
- **Network Requirements:** PyTorch + Hugging Face model downloads.
- **Security Considerations:** Heavy dependency footprint (~GBs of PyTorch) and Win11-specific capture assumptions.
- **Existing Tests:** Limited.
- **Relevant Source Files:** Per-app WASAPI capture & `faster-whisper` pipeline.
- **Expected Integration Effort:** Medium-High.
- **Measured Results:** Not installed.
- **Classification:** **E. REJECT**
- **Rationale:** Heavy PyTorch/`pyannote` stack and OS build constraints without improving AudioFlow's already working dual-stream WASAPI recorder.

### 5. `danfking/call-scribe` & `Daymond1/Meeting-Assistant`
- **Repository URLs:** Unverified / not indexed as active public repositories
- **Classification:** **E. REJECT**
- **Rationale:** Verified absent/unindexed during v0.1 and v0.2 searches; no verifiable license or source code.

### 6. `mediar-ai/screenpipe` (also referenced via `nostrebor/screenpipe`)
- **Repository URL:** `https://github.com/mediar-ai/screenpipe`
- **Exact Version / Status:** Active 24/7 Rust screen/audio memory daemon
- **License:** MIT / source-available dual licensing on newer components
- **Maintenance Indicators:** Very active, large Rust/TypeScript codebase.
- **Windows x64 Compatibility:** Yes.
- **CPU-Only Compatibility:** Yes, continuous OCR + ASR background load.
- **Italian Support:** Yes via Whisper.
- **Dependencies:** Rust toolchain, FFmpeg, OCR engine, local SQLite/vector DB.
- **Installation Method:** Binary installer or Rust build.
- **Network Requirements:** Model downloads.
- **Security Considerations:** **Incompatible with privacy/no-covert-recording rules** — continuously records screen & audio 24/7 without per-meeting authorization.
- **Existing Tests:** Rust integration tests.
- **Relevant Source Files:** Audio/VAD daemon crate.
- **Expected Integration Effort:** High.
- **Measured Results:** Not installed.
- **Classification:** **E. REJECT**
- **Rationale:** Continuous 24/7 background recording violates AudioFlow's explicit authorization requirement and introduces a heavy database/OCR stack.

### 7. `gsamat/amanu`, `alexh-fullstack/ghost-meet-recorder`, `data-assessment/DAS-Meeting-Assistant`
- **Repository URLs:** `https://github.com/gsamat/amanu`, `https://github.com/alexh-fullstack/ghost-meet-recorder`, `https://github.com/data-assessment/DAS-Meeting-Assistant`
- **Licenses & Status:**
  - `gsamat/amanu`: MIT License (cross-platform Zoom/Meet lifecycle hooks) -> **C. USE AS REFERENCE**
  - `alexh-fullstack/ghost-meet-recorder`: No license file found -> **E. REJECT** (cannot legally reuse unlicensed code; also uses silent mic activity trigger)
  - `data-assessment/DAS-Meeting-Assistant`: Private source / binary-only releases -> **E. REJECT** (cannot audit source code on managed workstation)

---

## Track B — Automatic Meeting Detection & Windows Core Audio

### 8. `AndreMiras/pycaw` (Python Core Audio Windows Library)
- **Repository URL:** `https://github.com/AndreMiras/pycaw`
- **Exact Version / Status:** Active (`v20240210`+ / Python 3.10–3.14)
- **License:** MIT License
- **Maintenance Indicators:** Widely used, actively maintained, Windows CI tested.
- **Windows x64 Compatibility:** Yes (COM `IMMDeviceEnumerator`, `IAudioSessionManager2`, `IAudioSessionControl2`, `IAudioMeterInformation`).
- **CPU-Only Compatibility:** Yes (OS subsystem query only, <1% CPU).
- **Italian Support:** N/A (OS audio session metadata).
- **Dependencies:** `comtypes`, `psutil` (`psutil==7.2.2` already installed; `comtypes` not installed).
- **Installation Method:** `pip install pycaw` (or reuse its documented COM interface GUIDs/vtable layout via Python stdlib `ctypes`).
- **Network Requirements:** None at runtime; `pip install` requires proxy/PyPI access.
- **Security Considerations:** Zero-risk user-space COM queries. Note: `comtypes` dynamically generates Python cache modules on disk; pure `ctypes` COM avoids any extra package install or dynamic codegen cache under endpoint security.
- **Existing Tests:** Yes (`pycaw/tests/`).
- **Relevant Source Files:** `pycaw/api/audiopolicy/__init__.py` (`IAudioSessionManager2`, `IAudioSessionEnumerator`, `IAudioSessionControl2`), `pycaw/api/endpointvolume/__init__.py` (`IAudioMeterInformation`), `pycaw/utils.py` (`AudioUtilities.GetAllSessions`).
- **Expected Integration Effort:** Low (~140 lines in `src/audioflow/core_audio.py`).
- **Measured Results:** Verified on this workstation via `ctypes` COM: `CoCreateInstance(CLSID_MMDeviceEnumerator)` -> `0x0`; `IAudioMeterInformation` -> `0x0`; `IAudioSessionManager2` -> `0x80070005` inside restricted terminal sandbox (handled gracefully) and works in interactive user desktop sessions.
- **Classification:** **B. REUSE SPECIFIC MODULE / ALGORITHM (via pure `ctypes` COM)**
- **Rationale:** Reusing the exact Core Audio COM interface IIDs and vtable contracts (`IMMDeviceEnumerator -> IMMDevice -> IAudioSessionManager2 -> IAudioSessionEnumerator -> IAudioSessionControl2 + IAudioMeterInformation`) with `ctypes` gives per-process render/capture audio session detection and peak levels with **zero new dependencies**.

### 9. Microsoft Teams Local Third-Party App API (Port 8124 WebSocket)
- **Repository / Docs URL:** `https://learn.microsoft.com/en-us/microsoftteams/` (Teams Privacy > Third-party app API)
- **Exact Version / Status:** New Microsoft Teams local WebSocket API (`ws://127.0.0.1:8124`) — **being phased out/deprecated by Microsoft** and disabled by default in many managed Teams Admin Center policies.
- **License:** Microsoft proprietary local interface.
- **Windows x64 / CPU Compatibility:** Yes, when enabled by IT Admin.
- **Classification:** **C / E (Reference only; Rejected as primary detector)**
- **Rationale:** Frequently greyed out/blocked by managed Teams Admin Center policies and facing deprecation; cannot be relied upon without IT admin changes.

### 10. Win32 `SetWinEventHook` + `EnumWindows` + HKCU `CapabilityAccessManager\ConsentStore\microphone`
- **Source:** Windows `user32.dll` & Registry (OS native, zero dependencies).
- **Maintenance Indicators:** Core Win32 APIs (`EVENT_SYSTEM_FOREGROUND`, `EVENT_OBJECT_NAMECHANGE`).
- **Security Considerations:** Strictly user-space (`WINEVENT_OUTOFCONTEXT | WINEVENT_SKIPOWNPROCESS`), read-only HKCU registry check (does NOT touch `CapabilityAccessManager.db` SQLite file, avoiding the `.db-wal` bloat bug).
- **Classification:** **B. REUSE DIRECTLY**
- **Rationale:** Event-driven wakeups (`SetWinEventHook`) cut detection latency from 4.0s polling down to <1.0s while keeping idle CPU at ~0.0%.

---

## Track C — Speech Recognition Models & Inference Engines

### 11. `SYSTRAN/faster-whisper` + `Systran/faster-whisper-small` (INT8)
- **Repository URL:** `https://github.com/SYSTRAN/faster-whisper`
- **Exact Version:** `faster-whisper==1.2.1`, `ctranslate2==4.9.3` (installed in `.venv`), snapshot `536b0662742c02347bc0e980a01041f333bce120` in `AudioFlow\models\`.
- **License:** MIT License.
- **Maintenance Indicators:** Very active (`v1.2.1` released Oct 2025, 14k+ stars).
- **Windows x64 / CPU Compatibility:** Yes (CTranslate2 INT8 CPU).
- **Italian & English Support:** Yes (multilingual Whisper Small, verified EN + IT).
- **Measured Results (this workstation, Ryzen 5 PRO 4650U):**
  - Model load: `1.26s` (`t=4`), `1.33s` (`t=6`).
  - `5.30s` English clip: `5.36s` (`RTF=1.010x`, dominated by Whisper's fixed 30s Mel window padding).
  - `30.0s` mixed speech+silence (`t=4, beam=5`): `8.94s` (`RTF=0.298x`).
  - `30.0s` mixed speech+silence (`t=6, beam=5`): `5.98s` (`RTF=0.199x` — **33% speedup** over `t=4` with full `beam_size=5` accuracy).
  - `30.0s` mixed (`t=6, beam=1`): `5.81s` (`RTF=0.194x` — negligible gain over `beam=5`, not worth accuracy loss).
  - `BatchedInferencePipeline(batch_size=4)` (`t=6, beam=5`): `5.93s` (`RTF=0.198x`, collapses segments into 1 chunk — inferior timestamps for meeting dialogue).
- **Classification:** **A. ALREADY INSTALLED & OPTIMIZED (Keep as primary & fallback)**
- **Rationale:** Already offline-cached and verified; tuning `cpu_threads=6`, separating cold model load via idle unload timer, and pre-gating silent tracks with Silero VAD yields dramatic real-world speedups with zero downloads.

### 12. `istupakov/onnx-asr` + `istupakov/parakeet-tdt-0.6b-v3-onnx` (INT8 -> U8U8 Patched)
- **Repository URL:** `https://github.com/istupakov/onnx-asr` | Model: `https://huggingface.co/istupakov/parakeet-tdt-0.6b-v3-onnx` (upstream `https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3`)
- **Exact Version:** `onnx-asr==0.13.0` (pure Python wheel, installed with `--no-deps` reusing `onnxruntime==1.32.0`, `numpy==2.5.5`, `huggingface-hub==2.7.0`). Local INT8 model files: `636.1 MB` total (`encoder-model.int8.onnx`, `decoder_joint-model.int8.onnx`, `nemo128.onnx`, `vocab.txt`, `config.json`).
- **License:** `onnx-asr`: MIT License; `nvidia/parakeet-tdt-0.6b-v3`: CC BY 4.0.
- **Windows x64 / CPU Compatibility & Known Issue Fixed:** Raw `encoder-model.int8.onnx` uses `U8S8` `MatMulInteger` weights, which trigger 16-bit `vpmaddubsw` accumulator saturation on non-VNNI AVX2 CPUs (AMD Ryzen 5 PRO 4650U Zen 2), producing empty (`""`) or corrupted (`"Toffe afstol."`) output. AudioFlow's bit-exact `U8S8 -> U8U8` initializer shift (`src/audioflow/onnx_patch.py`, 434 encoder + 6 decoder tensors) resolves this completely with zero accuracy loss.
- **Italian & English Support:** Verified on Windows x64 CPU: `0.0%` WER on 5.3s preflight English (`0.67s`, `0.127x` RTF), `7.4%` WER on synthetic 1m/5m English (`0.094–0.099x` RTF), and substantially cleaner Italian conversational recognition than Whisper Small on real 77.8s audio (`6.87s`, `0.088x` RTF).
- **Classification:** **INSTALL DIRECTLY + BENCHMARK (Promoted to Primary `AUTOMATIC_LOCAL` Engine)**
- **Rationale:** Pure Python, reuses existing `onnxruntime==1.32.0`, 1.8x–7.9x faster than Whisper Small INT8 on CPU, superior Italian accuracy after `U8U8` patch. Whisper Small INT8 retained as automatic fallback.

### 12b. `k2-fsa/sherpa-onnx`
- **Repository URL:** `https://github.com/k2-fsa/sherpa-onnx`
- **License:** Apache 2.0.
- **Dependencies:** Native C++ extension + bundled `onnxruntime.dll` (known Windows `System32\onnxruntime.dll` DLL conflict risks in mixed environments).
- **Classification:** **REJECT (for v0.3 ASR; BENCHMARK for optional future diarization)**
- **Rationale:** Redundant with pure-Python `onnx-asr==0.13.0` + already-installed `onnxruntime==1.32.0` (~40 KB vs ~45 MB native wheel). Heavy diarization stack deferred since deterministic `ME` vs `SYSTEM AUDIO` attribution + acoustic diagnostics cover the current failure mode without extra downloads.

### 12c. `dhyuk54/parakeet-streaming-onnx`
- **Repository URL:** `https://github.com/dhyuk54/parakeet-streaming-onnx`
- **License:** MIT License (code) + CC BY 4.0 (`parakeet-tdt-0.6b-v3` weights).
- **Maintenance & Dependencies:** Prototype Gradio/NumPy sliding-window wrapper around Parakeet TDT ONNX; requires full repo clone and Gradio UI stack.
- **Classification:** **REUSE EXISTING MODULE / REFERENCE ONLY (Rejected direct install)**
- **Rationale:** Validated pure ONNX+NumPy sliding-window buffering concepts, but AudioFlow already uses `onnx-asr==0.13.0` + bundled `silero_vad_v6.onnx` directly inside its bounded `ProgressiveSessionWorker`.

### 12d. `modestocap/murmur` (and `kurenn/murmur` / `costajohnt/murmur`)
- **Repository URLs:** `https://github.com/modestocap/murmur` (nonexistent/unindexed on GitHub as of 2026-12-17); checked active `murmur` repos: `kurenn/murmur` (Tauri+React+`whisper.cpp`), `costajohnt/murmur` (macOS Apple Neural Engine), `TeFuirnever/Murmur` (Chinese FunASR).
- **Classification:** **REJECT**
- **Rationale:** `modestocap/murmur` does not exist publicly; similarly named dictation apps target macOS ANE, Chinese FunASR, or Tauri/`whisper.cpp` stacks incompatible with AudioFlow's Python dual-WASAPI pipeline.

### 13. `ggml-org/whisper.cpp` / `absadiki/pywhispercpp`
- **Repository URL:** `https://github.com/ggml-org/whisper.cpp`, `https://github.com/absadiki/pywhispercpp`
- **License:** MIT License.
- **Classification:** **REJECT**
- **Rationale:** Redundant with already-installed CTranslate2 (`faster-whisper==1.2.1`) and would require re-downloading GGML weights while losing `faster-whisper`'s bundled Silero VAD ONNX pipeline.

### 14–16. `huggingface/distil-whisper`, `alphacep/vosk-api`, `openai/whisper-large-v3-turbo`
- **Classification:** **REJECT** (`distil-whisper` single-language; `vosk-api` lower Italian accuracy & no auto IT/EN; `whisper-large-v3-turbo` ~800+ MB superseded by faster Parakeet TDT 0.6B v3 INT8).

### 16b. Streaming Whisper Repositories (`ufal/whisper_streaming`, `ufal/SimulStreaming`, `collabora/WhisperLive`, `KoljaB/RealtimeSTT`, `QuentinFuxa/WhisperLiveKit`)
- **Repository URLs & Licenses:**
  - `ufal/whisper_streaming` (MIT) — local agreement policy + adaptive latency buffer over `faster-whisper`.
  - `ufal/SimulStreaming` (MIT) — successor to `whisper_streaming`, relies on PyTorch backend rather than `faster-whisper`.
  - `collabora/WhisperLive` (MIT) — WebSocket client-server architecture over `faster-whisper`.
  - `KoljaB/RealtimeSTT` (Apache 2.0) — dual-process microphone STT wrapper pulling `faster-whisper` + `webrtcvad`/`silero-vad` + `PyAudio`.
  - `QuentinFuxa/WhisperLiveKit` (Apache 2.0) — FastAPI/WebSocket streaming server supporting `faster-whisper`.
- **Classification:** **REUSE EXISTING MODULE / ALGORITHM (`ufal/whisper_streaming` local-agreement & overlap deduplication pattern); REJECT direct server/PyTorch installs (`SimulStreaming`, `WhisperLive`, `WhisperLiveKit`, `RealtimeSTT`)**
- **Rationale:** Direct installation of WebSocket server apps or PyTorch-dependent streamers duplicates `DualAudioRecorder` and adds heavy dependencies. AudioFlow reuses `ufal/whisper_streaming`'s buffered overlap-commit & word-level deduplication design directly in `src/audioflow/progressive.py` on top of the already-installed `faster-whisper` + `onnx-asr` + `silero_vad_v6.onnx` stack.

---

## Track D — Voice Activity Detection (VAD)

### 17. Bundled `faster_whisper.vad` (`silero_vad_v6.onnx`, adapted from `snakers4/silero-vad`)
- **Repository URL:** `https://github.com/SYSTRAN/faster-whisper/blob/master/faster_whisper/vad.py` (upstream `https://github.com/snakers4/silero-vad`)
- **Exact Version:** `silero_vad_v6.onnx` bundled in `faster-whisper==1.2.1`, executed via installed `onnxruntime==1.32.0`.
- **License:** MIT License.
- **Measured Results (this workstation):** `get_speech_timestamps()` on `30.0s` 16 kHz audio ran in **`158.1 ms`** (`RTF=0.0053x`) without loading `WhisperModel` (~525 MB RAM saved on silent/ambient tracks).
- **Classification:** **B. REUSE SPECIFIC MODULE**
- **Rationale:** Already installed with zero new dependencies; running it as a pre-transcription speech gate avoids loading `WhisperModel` entirely when a track contains only ambient noise or silence.

### 18. Standalone `snakers4/silero-vad` & `wiseman/py-webrtcvad`
- **Repository URLs:** `https://github.com/snakers4/silero-vad`, `https://github.com/wiseman/py-webrtcvad`
- **Licenses:** MIT License.
- **Classification:** **E. REJECT**
- **Rationale:** Standalone `silero-vad` is redundant with `faster_whisper.vad` (or pulls PyTorch); `py-webrtcvad` is unmaintained with Python 3.12 C-API build issues and weaker noise robustness.

---

## Track E — Speaker Diarization

### 19. `k2-fsa/sherpa-onnx` OfflineSpeakerDiarization
- **Repository URL:** `https://github.com/k2-fsa/sherpa-onnx`
- **License:** Apache 2.0 (model weights check required per checkpoint).
- **Classification:** **D. BENCHMARK FIRST (Optional Priority 2 future plugin)**
- **Rationale:** AudioFlow already provides deterministic **Audio Source Attribution (`ME` vs `SYSTEM AUDIO`)** at zero cost. True multi-speaker diarization on `SYSTEM AUDIO` (`Speaker 1`, `Speaker 2`) is CPU-feasible via `sherpa-onnx` ONNX (unlike PyTorch `pyannote`), deferred to Priority 2 after Priority 0/1 stabilization and model download authorization. Biometric speaker identification is explicitly excluded.

### 20. `pyannote/pyannote-audio` & `speechbrain/speechbrain`
- **Repository URLs:** `https://github.com/pyannote/pyannote-audio`, `https://github.com/speechbrain/speechbrain`
- **Licenses:** MIT (`pyannote-audio`), Apache 2.0 (`speechbrain`).
- **Classification:** **E. REJECT**
- **Rationale:** Both require PyTorch (~1–2+ GB footprint) and `pyannote` requires a gated Hugging Face token/network login, violating lightweight CPU and offline constraints.

---

## Track F — AI Provider Integration (Optional Post-Transcription Intelligence)

### 21. `ollama/ollama` + Local OpenAI-Compatible Endpoint (`httpx` already installed)
- **Repository URLs:** `https://github.com/ollama/ollama`, `https://github.com/openai/openai-python`
- **License:** MIT / Apache 2.0.
- **Classification:** **C. USE AS REFERENCE (Disabled by default in v0.2)**
- **Rationale:** Deterministic Win32 + Core Audio detection needs zero LLM inference. Optional post-transcription summary/correction must never transmit private audio externally and must preserve original `transcript.txt`/`transcript.json`. Config reserves a disabled-by-default `post_processing` hook targeting `127.0.0.1` only.

### 22. `BerriAI/litellm` & Cloud SDKs (`google-genai`, `anthropic`)
- **Classification:** **E. REJECT**
- **Rationale:** `litellm` pulls a heavy proxy stack (`fastapi`, `tiktoken`, etc.); cloud AI uploads are disabled by default policy.

---

## Track G — Audio Storage & Reliability

### 23. `s0d3s/PyAudioWPatch` (`v0.2.12.9`) & `bastibe/python-soundfile` (`v0.14.0` / `libsndfile 1.2.2`)
- **Repository URLs:** `https://github.com/s0d3s/PyAudioWPatch`, `https://github.com/bastibe/python-soundfile`
- **Licenses:** Apache 2.0 (`PyAudioWPatch`), BSD-3-Clause (`soundfile`) / LGPL-2.1 (`libsndfile`).
- **Measured Results (this workstation, 60s dual-track simulated call):**
  - `wav_48k_stereo_pcm16` (v0.1 baseline): `20.443 MB/min` (`36.0 ms` encode)
  - `wav_48k_mono_pcm16`: `10.221 MB/min` (`18.0 ms` encode)
  - `flac_16k_mono_pcm16` (lossless at Whisper native 16 kHz): **`1.348 MB/min`** (**93.4% disk reduction**, `26.4 ms` encode, lossless roundtrip `max_abs_err = 0.0000153`).
  - `ogg_opus_48k_mono`: `0.775 MB/min` (`247.7 ms` encode, lossy).
- **Classification:** **A. ALREADY INSTALLED & REUSED**
- **Rationale:** Zero new dependencies; mono capture halves live WAV I/O, periodic WAV header syncing + `repair_wav_header()` guarantees crash salvage, and atomic post-transcription 16 kHz mono FLAC archival cuts disk usage by >90% losslessly.
