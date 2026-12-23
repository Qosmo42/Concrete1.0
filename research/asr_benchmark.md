# AudioFlow v0.3 — Speech Recognition & Progressive Streaming Benchmark Report

**Benchmark Date:** 2026-12-17  
**Workstation:** Windows x64, AMD Ryzen 5 PRO 4650U (6C/12T, AVX2 without AVX-VNNI), 15.23 GB RAM  
**Python Runtime:** `.venv` (`Python 3.12.16`, `faster-whisper==1.2.1`, `ctranslate2==4.9.3`, `onnx-asr==0.13.0`, `onnxruntime==1.32.0`)  
**Cost:** `$0.00` (100% offline local inference)

---

## 1. Windows / AMD Zen 2 Parakeet INT8 Issue & Verified Fix

Before benchmarking, `istupakov/parakeet-tdt-0.6b-v3-onnx` INT8 was tested directly via `onnx_asr` on `onnxruntime==1.32.0` (`CPUExecutionProvider`):
- **Observed Raw Failure (`U8S8`):** Raw `encoder-model.int8.onnx` uses `DynamicQuantizeLinear` -> `MatMulInteger` with signed `INT8` weights (`217` pairs in encoder, `3` in decoder_joint). On non-VNNI AVX2 CPUs (AMD Zen 2), ONNX Runtime MLAS executes `U8S8` `MatMulInteger` via `vpmaddubsw`, saturating 16-bit accumulators and collapsing FastConformer activations (`min=-0.108, max=0.141, std=0.018`).
  - `logs/preflight/synthetic_test.wav` (5.3s English): **`""`** (0 non-blank frames across all 67 encoder frames, across `threads=1`, `threads=6`, `ORT_DISABLE_ALL`, `ORT_ENABLE_BASIC`, and `ORT_ENABLE_ALL`).
  - Real Italian (`italian_mic.flac`, 77.8s): full clip **`""`**, `0-10s` **`"Toffe afstol."`**, `0-15s` **`"To afstols."`**.
- **Bit-Exact Fix (`U8S8 -> U8U8` via `src/audioflow/onnx_patch.py`):** Converting `MatMulInteger` weight & zero-point initializers from `INT8` to `UINT8` by shifting values `+128 mod 256` (`434` encoder tensors + `6` decoder tensors) is mathematically identical (`(B + 128) - (zp + 128) == B - zp`) and selects ONNX Runtime's non-saturating `U8U8` AVX2 kernel.
- **Result After Patch:**
  - `logs/preflight/synthetic_test.wav`: **`"This is an automatic transcription test. Audio flow is working."`** (`0.0%` WER, `0.65s`–`0.67s`).
  - Real Italian (`italian_mic.flac`, 77.8s): Full coherent Italian transcription in `6.87s` (VAD-chunked) / `10.04s` (unchunked).

---

## 2. Whisper Small INT8 vs Parakeet TDT 0.6B v3 U8U8-INT8 (Head-to-Head)

Both engines ran offline in isolated processes with `6` CPU threads (`cpu_threads=6` / `intra_op_num_threads=6`). Parakeet used Silero VAD chunking (`<=25s` chunks).

| Metric / Case | Whisper Small INT8 | Parakeet TDT 0.6B v3 U8U8-INT8 | Delta / Winner |
|---|---:|---:|---|
| **Disk Footprint** | `463.7 MB` | `636.1 MB` | Whisper (`-172.4 MB`) |
| **Cold Model Load** | `2.391 s` | `2.672 s` | Near parity (`+0.28s`) |
| **EN Preflight (`5.30s`)** | `5.35s` (`RTF 1.0080`, `WER 0.0000`) | `0.67s` (`RTF 0.1271`, `WER 0.0000`) | **Parakeet 7.9x faster** |
| **EN Synthetic 1-min (`63.22s`)** | `15.75s` (`RTF 0.2491`, `WER 0.0496`) | `5.97s` (`RTF 0.0944`, `WER 0.0744`) | Parakeet **2.64x faster**; Whisper slightly lower synthetic TTS WER (`"loopback"` vs `"loop back"`, `"dropped"` vs `"drop"`) |
| **EN Synthetic 5-min (`300.31s`)** | `53.83s` (`RTF 0.1792`, `WER 0.0382`) | `29.67s` (`RTF 0.0988`, `WER 0.0747`) | Parakeet **1.81x faster**; Peak RSS `620.3 MB` vs `1357.4 MB` |
| **EN Low-Volume `-24 dBFS` Raw (`23.35s`)** | `6.76s` (`RTF 0.2896`, `WER 0.0000`) | `2.29s` (`RTF 0.0979`, `WER 0.0652`) | Parakeet **2.95x faster** |
| **EN Low-Volume Normalized (`+18 dB`)** | `6.88s` (`RTF 0.2947`, `WER 0.0000`) | `2.22s` (`RTF 0.0951`, `WER 0.0652`) | Consistent accuracy |
| **IT Real 77.8s Raw (`77.78s`)** | `13.45s` (`RTF 0.1730`, `585.6 MB`) | `6.87s` (`RTF 0.0883`, `1346.9 MB`) | **Parakeet 1.96x faster & cleaner Italian** |
| **IT Real 77.8s Normalized (`+6.04 dB`)** | `16.48s` (`RTF 0.2119`, `581.6 MB`) | `6.69s` (`RTF 0.0860`, `1349.6 MB`) | Parakeet **2.46x faster** |
| **IT Low-Volume `-16 dB` Raw (`25.0s`)** | `11.45s` (`RTF 0.4582`, missed trailing speech) | `2.15s` (`RTF 0.0860`, minor word errors) | **Parakeet 5.33x faster** |
| **IT Low-Volume Normalized (`+18 dB`)** | `6.79s` (`RTF 0.2717`, recovered speech) | `1.99s` (`RTF 0.0796`, clean Italian) | **+18 dB normalization clearly improved both engines** |
| **IT 5-min Tiled (`301.34s`)** | `109.19s` (`RTF 0.3624`, `1031.4 MB` RAM) | `25.84s` (`RTF 0.0857`, `1486.5 MB` RAM) | **Parakeet 4.23x faster** |
| **CPU Utilization (6 threads)** | `541%–587%` avg (`637.5%` peak) | `530%–615%` avg (`812.5%` peak) | Comparable 6-thread load; Parakeet finishes 2x–5x sooner |

### Qualitative Italian Comparison (Authorized `77.78s` Recording)

Note: No manual verbatim ground truth exists for the spontaneous Italian recording, so no fabricated Italian WER percentage is reported. Side-by-side inspection shows:
- **Whisper Small INT8 (raw):** Misses `"Non devo dire niente"`, mishears `"guardare le gomme"` as `"lavare le bombe"`, `"sistemarla"` as `"se non esiste marla"`, `"ufficio"` as `"in un fecio"`, and drops the closing second-speaker exchange.
- **Parakeet TDT 0.6B v3 U8U8-INT8 (raw):** Correctly transcribes `"Non devo dire niente."`, `"bisogna lavarla, bisogna guardare le gomme, bisogna sistemarla e capire se è possibile fare questa cosa in marchia"`, `"pensavo di trovarti in ufficio"`, and captures the closing exchange (`"Non mi dire che non hai un nuovo telefono..."`).
- **Low-volume Italian (`-16 dB`, `25.0s`):** Gain normalization (`+18 dB`) cut Whisper Small's RTF from `0.4582x` to `0.2717x` (recovering `"vado a lavare la macchina"`) and fixed Parakeet's `"lavorare"`/`"sabete"`/`"troppo combino"` into `"Che devo lavare la macchina... Sì, domani. No, sabato voglio lavare la macchina."`

---

## 3. Progressive Chunked Transcription Benchmarks (15s, 30s, 60s)

Paced at **1.0x real-time** (except `it_5min` paced at `2.0x` stress feed) using `ProgressiveSessionWorker` with speech-aware Silero VAD boundary cutting and `1.0s` overlap deduplication.

| Case | Provider | Chunk Size | First Live Segment | Backlog at Stop | Finalization Latency | Inf. RTF | Avg CPU % | Peak RSS MB | Dropped Chunks |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `it_78s_parakeet_15s` | `parakeet_local` | `15s` | `18.63s` | `0` | **`1.35s`** | `0.118x` | `82.7%` | `1042.5` | `0` |
| `it_78s_parakeet_30s` | `parakeet_local` | `30s` | `34.95s` | `0` | **`2.66s`** | `0.113x` | `74.7%` | `1088.8` | `0` |
| `it_78s_parakeet_60s` | `parakeet_local` | `60s` | `67.50s` | `0` | **`2.74s`** | `0.104x` | `69.3%` | `1090.7` | `0` |
| `en_1min_whisper_15s` | `whisper_local` | `15s` | `23.12s` | `0` | **`5.30s`** | `0.549x` | `302.3%` | `727.4` | `0` |
| `en_1min_whisper_30s` | `whisper_local` | `30s` | `39.65s` | `2` | `12.20s` | `0.417x` | `206.1%` | `807.2` | `0` |
| `en_1min_whisper_60s` | `whisper_local` | `60s` | `101.09s` | `2` | `43.22s` | `0.723x` | `249.6%` | `1038.6` | `0` |
| `dual_en_parakeet_15s` (`16.97s`) | `parakeet_local` | `15s` | `17.86s` | `2` | **`1.95s`** | `0.115x` | `104.0%` | `980.9` | `0` |
| `it_5min_parakeet_15s_2x` (`301.34s`) | `parakeet_local` | `15s` | `11.05s` | `0` | **`1.76s`** | `0.121x` | `156.8%` | `1335.5` | `0` |

### Live Simultaneous WASAPI + Progressive Smoke (`5.625s` real hardware capture)
- **Dropped audio capture frames:** **`0` mic / `0` loopback** (`mic_dropped_chunks=0`, `loopback_dropped_chunks=0`)
- **Finalization latency:** **`2.675s`**
- **Peak RSS:** `915.0 MB` (`avg_cpu_pct=105.9%`)

### Chunk Size Selection & 60-Minute Meeting Projection
- **Selected Default (`progressive_chunk_seconds: 15.0`):** Achieves **`1.35s–1.76s` finalization** with Parakeet (`0` backlog even under 2x feed stress) AND **`5.30s` finalization** with Whisper Small (`0` backlog, vs `12.20s` at `30s` and `43.22s` at `60s`), while delivering live preview segments every ~15–19 seconds.
- **60-Minute Meeting Feasibility:** Based on the measured 5-minute `it_5min` sustained progressive RTF (`0.121x`, `0` backlog) and tail finalization (`1.76s`), a 60-minute authorized meeting running `parakeet_local` processes chunks ~8x faster than real time and is projected to finalize well within the **<15s stretch target** (and easily under the 60s target), provided CPU is not heavily contested by video encoding.

---

## 4. Interlocutor Attribution Root-Cause (`2026-12-17_14-01-22_1eddc5`)

Acoustic inspection of the v0.2 Italian session (`ME=it, SYSTEM AUDIO=none`):
- `system_audio.flac` (`77.947s`): `peak = 0.000031 (-90.3 dBFS)`, `rms = 0.000001 (-117.4 dBFS)`, **`0` samples above `1e-4`**, `0.00s` Silero VAD speech at both `0.5` and `0.35`.
- `microphone.flac` (`77.781s`): `peak = 0.458801 (-6.8 dBFS)`, `rms = 0.021581 (-33.3 dBFS)`, with dynamic range spanning `-26.6 dBFS` (`50–55s`, near speaker) down to `-52.7 dBFS` (`10–15s`) and `-47.4 dBFS` (`70–75s`, second/far-field speaker).
- **Conclusion:** The second voice was **absent from `system_audio.flac` (digital zero)** and shared `Microphone Array (AMD Audio Device)` at lower acoustic gain. It was not dropped by VAD on loopback. AudioFlow v0.3 addresses this with `audio_diagnostics.py` (live & post-session silent-loopback + Core Audio render alerts, plus `+18 dB` capped active-RMS normalization for quiet speech).
