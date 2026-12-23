# AudioFlow v0.2 — Technology Evaluation Matrix & Empirical Benchmarks

**Evaluation Date:** 2026-12-17  
**Workstation:** Windows x64, AMD Ryzen 5 PRO 4650U (6C/12T), 15.23 GB RAM, CPU-only, system proxy + endpoint security.

---

## 1. Mandatory 10-Point Research Gate Matrix

| Candidate / Technology | 1. Maintained? | 2. Direct Install? | 3. Reusable Module? | 4. Win x64? | 5. CPU-Only? | 6. Local? | 7. No Bloat? | 8. Beats Baseline? | 9. License OK? | 10. Corp Auth OK? | Decision |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `SYSTRAN/faster-whisper` (`1.2.1`) | Yes | Already installed | `WhisperModel` + `vad` | Yes | Yes | Yes | Yes | Yes (with `t=6` + VAD) | MIT | Yes | **A (Keep & Tune)** |
| `AndreMiras/pycaw` (COM pattern) | Yes | Via `ctypes` (no pip) | Core Audio COM IIDs | Yes | Yes | Yes | Yes | Yes (adds audio sessions) | MIT | Yes | **B (Reuse COM algo)** |
| Win32 `SetWinEventHook` + `EnumWindows` | OS Native | Built-in `ctypes` | Event watcher | Yes | Yes | Yes | Yes | Yes (<1s latency) | Windows SDK | Yes | **B (Reuse OS API)** |
| `faster_whisper.vad` (`silero_vad_v6.onnx`) | Yes | Already installed | `get_speech_timestamps` | Yes | Yes | Yes | Yes | Yes (158ms/30s gate) | MIT | Yes | **B (Reuse module)** |
| `bastibe/python-soundfile` (`0.14.0`) | Yes | Already installed | FLAC / WAV I/O | Yes | Yes | Yes | Yes | Yes (-93.4% disk) | BSD-3 / LGPL | Yes | **A (Reuse FLAC)** |
| `k2-fsa/sherpa-onnx` + Parakeet v3 | Yes | Requires `pip` + 640MB | `OfflineRecognizer` | Yes | Yes | Yes | Yes | Likely (~0.05 RTF) | Apache-2 / CC-BY-4 | Needs download auth | **D (Benchmark first)** |
| `openai/whisper-large-v3-turbo` CT2 | Yes | Requires ~800MB DL | `WhisperModel` | Yes | Slow/Heavy | Yes | No (+RAM) | Mixed (accuracy vs RTF) | MIT | Needs download auth | **D (Benchmark first)** |
| Teams Local WebSocket API (8124) | Deprecated | Built-in Teams | `ws://127.0.0.1:8124` | Yes | Yes | Yes | Yes | Blocked by policy | Proprietary | Often disabled by IT | **E (Do not rely on)** |
| `Zackriya-Solutions/meetily` | Yes | Installer / Rust | Concept only | Yes | Yes | Yes | No (Rust/Node) | No (heavier) | MIT | Extra binary | **C / E (Reference)** |
| `mediar-ai/screenpipe` | Yes | Installer / Rust | None | Yes | Heavy (OCR) | Yes | No | No (24/7 capture) | MIT / Dual | Fails privacy rule | **E (Reject)** |
| `pyannote/pyannote-audio` | Yes | Needs PyTorch+HF | None | Yes | Slow | Partial | No (~2GB) | No | MIT | Needs HF token | **E (Reject)** |
| `wiseman/py-webrtcvad` | Stale | C build issues 3.12 | None | Poor on 3.12 | Yes | Yes | Yes | No (worse than Silero) | MIT | N/A | **E (Reject)** |
| `BerriAI/litellm` / Cloud LLMs | Yes | Heavy / Cloud | None | Yes | N/A | Cloud | No | No | MIT / Comm. | Fails offline rule | **E (Reject)** |

---

## 2. Empirical Benchmark — ASR Inference Breakdown (Track C & D)

Measured on this workstation (`Systran/faster-whisper-small`, `compute_type=int8`, `local_files_only=True`, `vad_filter=True`, audio `logs/preflight/synthetic_test.wav` tiled with silence to 30s and 60s):

| Configuration | Clip Duration | Model Load (s) | Transcribe Time (s) | Total RTF | Inference RTF | Segments | Notes |
|---|---|---:|---:|---:|---:|---:|---|
| v0.1 Std `t=4, beam=5` | 5.30s speech | 1.26s | 5.36s | 1.25x (cold) | 1.010x | 2 | Whisper pads <30s clips to 30s Mel window |
| Std `t=4, beam=1` | 5.30s speech | warm | 5.16s | — | 0.972x | 2 | Negligible speedup on padded short clip |
| Std `t=4, beam=5` | 30.0s mixed | warm | 8.94s | — | 0.298x | 4 | Baseline `t=4` |
| Std `t=4, beam=1` | 30.0s mixed | warm | 6.55s | — | 0.218x | 4 | Greedy search |
| **Std `t=6, beam=5` (Selected)** | **30.0s mixed** | **1.33s** | **5.98s** | — | **0.199x** | **4** | **33% faster than `t=4` with full `beam_size=5` accuracy** |
| Std `t=6, beam=2` | 30.0s mixed | warm | 6.69s | — | 0.223x | 4 | No advantage over `beam=5` |
| Std `t=6, beam=1` | 30.0s mixed | warm | 5.81s | — | 0.194x | 4 | Only 0.005x faster than `beam=5` |
| `BatchedInferencePipeline(b=4)` `t=6, beam=5` | 30.0s mixed | warm | 5.93s | — | 0.198x | 1 | Merges segments -> worse dialogue timestamps |
| Std `t=4, beam=5` | 60.0s mixed | warm | 27.30s | — | 0.455x | 8 | Long-audio baseline |
| **Silero VAD v6 ONNX Pre-Gate** | **30.0s mixed** | **0.00s** | **0.158s** | **—** | **0.0053x** | **4 chunks** | **Skips loading WhisperModel on silent/ambient tracks** |

### Why v0.1 Reported RTF 1.50x
1. Cold model load (`1.26s–4.54s`) was counted inside every single short-clip transcription.
2. Short clips (`5.3s–7.7s`) still pay Whisper's full 30-second Mel spectrogram padding cost.
3. `cpu_threads=4` left 2 physical cores unused on the 6C/12T Ryzen 5 PRO 4650U; `cpu_threads=6` cuts 30s inference by 33% (`0.298x -> 0.199x`).
4. Keeping the model warm for an idle grace period (`model_idle_unload_sec: 300.0`) eliminates repeated load latency across consecutive meetings while still returning RAM to ~120 MB when idle.

---

## 3. Empirical Benchmark — Audio Storage Codecs (Track G)

Measured via `soundfile==0.14.0` (`libsndfile 1.2.2`) on a simulated 60-second stereo 48 kHz clip (60% speech + 40% ambient noise):

| Format / Codec | Sample Rate & Channels | 1-Track Size (MB) | Dual-Track MB/min | Encode Time (60s) | Lossless? | Reduction vs v0.1 |
|---|---|---:|---:|---:|---|---|
| WAV `PCM_16` (v0.1 baseline) | 48 kHz, 2ch stereo | 10.221 MB | **20.443 MB/min** | 36.0 ms | Yes | 0% |
| WAV `PCM_16` (live mono capture) | 48 kHz, 1ch mono | 5.111 MB | **10.221 MB/min** | 18.0 ms | Mono mix | -50.0% |
| WAV `PCM_16` | 16 kHz, 1ch mono | 1.704 MB | 3.407 MB/min | 8.0 ms | @ 16 kHz | -83.3% |
| FLAC `PCM_16` | 48 kHz, 1ch mono | 1.083 MB | 2.165 MB/min | 70.6 ms | Yes (48k) | -89.4% |
| **FLAC `PCM_16` (Selected archive)** | **16 kHz, 1ch mono** | **0.674 MB** | **1.348 MB/min** | **26.4 ms** | **Yes (@ 16k)** | **-93.4%** |
| OGG `OPUS` | 48 kHz, 1ch mono | 0.388 MB | 0.775 MB/min | 247.7 ms | Lossy | -96.2% |

- Lossless roundtrip check on `logs/preflight/synthetic_test.wav` -> 16 kHz mono FLAC: `max_abs_err = 0.0000153` (<= 0.5 LSB of 16-bit PCM); file size dropped from `233,938 B` to `78,892 B` (`66.3%` smaller on pure speech).
