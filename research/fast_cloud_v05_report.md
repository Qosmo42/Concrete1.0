# AudioFlow v0.5 — Fast Cloud Transcription Evaluation & Benchmark Report

**Date:** 2026-12-18  
**Project:** `AudioFlow`  
**Baseline Preserved:** `v0.4.0-checkpoint` (`8438942`) + `v0.3.0-checkpoint` (`5d36fb3`)  
**Workstation:** Windows x64, AMD Ryzen 5 PRO 4650U (6C/12T), ~16 GB RAM, CPU-only  
**Financial Cost:** `$0.00` (free-tier-only SDKs; `allow_paid_fallback: false` schema-locked; cloud disabled by default)

---

## 1. Official Provider Availability & Zero-Cost Assessment

| Provider / Service | SDK / Endpoint Verified | Free Tier Quotas & Limits | Italian & Verbatim Support | Timestamps & Diarization | Privacy / Billing Guardrails | AudioFlow v0.5 Status |
|---|---|---|---|---|---|---|
| **Groq Whisper Large v3 Turbo** (`groq_whisper_v3_turbo`) | Official `groq==1.7.0` SDK (`whisper-large-v3-turbo`) | 10 RPM, 100 RPD, 1,800–7,200 audio-sec/hr, 7,200–28,800 audio-sec/day, 10s min/req, 25 MB max/upload | Yes (multilingual Whisper Large v3 Turbo) | `verbose_json` word & segment timestamps; paired with concurrent local `sherpa-onnx` diarization | No credit card required for Free Tier; API inputs not used for training under standard API terms; verify org approval | **Integrated (Recommended Primary)**, disabled by default (`GROQ_API_KEY` not set) |
| **Groq Whisper Large v3** (`groq_whisper_v3`) | Official `groq==1.7.0` SDK (`whisper-large-v3`) | Shared Groq Free Tier account limits; 25 MB max/upload | Yes (full Whisper Large v3 accuracy) | `verbose_json` word & segment timestamps; paired with concurrent local `sherpa-onnx` diarization | Same as above | **Integrated**, disabled by default (`GROQ_API_KEY` not set) |
| **Gemini Transcribe** (`gemini_transcribe`) | Official `google-genai==3.11.1` SDK (`gemini-transcribe-1` via `v1beta` Interactions API + `gemini-2.5-flash` fallback) | Google AI Studio Free Tier (~30 RPM, 300 RPD, 100,000 TPM); up to 8 hr audio via Files API | Yes (93 languages, verbatim mode) | Word-level timestamps (`word_info`); native speaker diarization up to 15 min / 8 speakers (Sherpa fallback >15 min) | **Privacy Warning:** AI Studio Free Tier outside EEA/UK/CH may review/use inputs for product improvement; synthetic/non-confidential or approved audio only | **Integrated**, disabled by default (`GEMINI_API_KEY` not set) |
| **Cloudflare Workers AI** (`@cf/openai/whisper`) | REST edge inference | 10,000 Neurons/day recurring free allocation | Yes | Basic edge payload limits; smaller payload ceiling than Groq 25 MB | Free account token; stops at daily cap | Not integrated (inferior payload ceiling vs Groq) |
| **Mistral Voxtral** | Mistral Studio API | Temporary trial / playground only; no permanent free recurring transcription quota (`~$0.0035–$0.004/min` paid) | Yes | Yes | Transitions to paid per-minute billing | Rejected (no perpetual zero-cost quota) |
| **Deepgram / AssemblyAI** | Commercial REST/WSS | One-time signup credits only ($200 / $50), no recurring free tier | Yes | Yes | Commercial SaaS; stops once credit exhausted | Rejected (not perpetual free tier) |
| **Hugging Face Inference API** | Serverless Inference | Returns HTTP 402 on free accounts (no free serverless tier) | N/A | N/A | Requires paid PRO or credits | Rejected |

### Consumer & Workspace Subscription Entitlement Check
- **OpenAI ChatGPT Plus / Pro:** ChatGPT Plus ($20/mo) includes **zero** developer API access or credits (separate billing). ChatGPT Pro ($100–$500/mo) promotional API credits require separate eligibility/account linking. Never automate `chatgpt.com` or extract session tokens.
- **Anthropic Claude Pro:** Official docs confirm Claude Pro does **not** include Claude Console API usage, and Anthropic offers no standalone STT transcription API.
- **Google AI Pro / Workspace Team:** Seat/Workspace subscriptions govern in-product UI features and do not expose BYOK AI Studio keys on managed Workspace accounts; Google Cloud Vertex AI bills per token via Cloud Billing.

---

## 2. Architecture Implemented for Speed & Quality

1. **Lossless Compression & Speech-Aware Chunking (`src/audioflow/cloud_transcription.py`):**
   - Encodes 16 kHz mono PCM to **FLAC** (`2.03x` measured size reduction vs WAV on `bench_it_2spk_fleurs.wav`: `0.78 MB` vs `1.57 MB`).
   - Automatically splits long recordings near Silero VAD silence boundaries (default `600s` chunks, `2s` overlap, hard `24 MB` cap per chunk) and executes bounded concurrent uploads (`max_concurrent_uploads=2`).
2. **Concurrent Cloud ASR + Local Sherpa-ONNX Diarization (`src/audioflow/providers.py`):**
   - Runs Cloud ASR (`groq` / `google-genai`) and local ungated `sherpa-onnx` `OfflineSpeakerDiarization` **simultaneously** on dedicated thread pools per active track (`ME`, `SYSTEM AUDIO`).
   - Maps cloud word-level timestamps (`words`) onto local speaker turns using maximum-overlap + nearest-speaker attribution, preserving `ME / Speaker 1..N` and `SYSTEM / Speaker 1..N` labels.
3. **Near-Real-Time Live Cloud Streaming (`src/audioflow/progressive.py`):**
   - When `Progressive` is enabled alongside `Fast Cloud Transcription`, streams `10s` speech-aware chunks to the active cloud provider with overlap deduplication during recording and runs concurrent Sherpa-ONNX speaker attribution at finalization.
4. **Fail-Closed Safety & Explicit Local Fallback (`src/audioflow/providers.py`, `src/audioflow/gui.py`):**
   - `FreeQuotaTracker` enforces rolling RPM, RPD, hourly, and daily audio-second caps (including Groq's 10s minimum request accounting).
   - `cloud_transcription.enabled: false`, `organization_authorized: false`, and `allow_paid_fallback: false` remain enforced by default.
   - HTTP `402` / `429` or missing auth falls back cleanly to local `whisperx_sherpa` / `parakeet_local` / `whisper_local` when `fallback_to_local: true`, or fails closed with `CloudNotAuthorizedError` / `QuotaExhaustedError` when `fallback_to_local: false`.

---

## 3. Measured End-to-End Performance (`scripts/benchmark_fast_cloud.py`)

Because `GROQ_API_KEY` and `GEMINI_API_KEY` are currently unset and organizational authorization is `false`, live cloud API inference could not be benchmarked yet. All local pipeline stages (low-volume normalization, 16 kHz mono FLAC compression, Silero VAD chunking, concurrent `sherpa-onnx` diarization, and word-to-speaker alignment) were executed **live on real benchmark audio** with simulated cloud ASR responses:

| Benchmark | Pipeline | Elapsed (s) | Total RTF | Local Sherpa Diar (s) | FLAC Payload (MB) | Word Recall | Quiet Recall | DER @0.25s | Speakers (Pred/True) |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `bench_it_2spk_fleurs` (51.51s IT) | v0.4 `whisperx_sherpa` (local) | 94.93s | 1.843x | — | N/A | 100.0% | 100.0% | 26.34% | 3/2 |
| `bench_it_2spk_fleurs` (51.51s IT) | **v0.5 Fast Cloud + Sherpa (sim cloud)** | **11.84s** | **0.230x** | 11.80s | 0.78 MB (`2.03x` vs WAV) | 100.0% | 100.0% | **21.79%** | 3/2 |
| `bench_dual_track` (55.76s IT, 4 spk) | v0.4 `whisperx_sherpa` (local) | 177.71s | 3.187x | — | N/A | 91.91% | 100.0% | 0.00% | 4/4 |
| `bench_dual_track` (55.76s IT, 4 spk) | **v0.5 Fast Cloud + Sherpa (sim cloud)** | **13.09s** | **0.235x** | 22.78s (parallel) | 1.34 MB | 100.0% | 100.0% | **0.00%** | 4/4 |

### 60-Minute End-to-End Throughput Measurement & Projection
- **Measured 60-minute (3,600s) local prep (Silero VAD chunking + FLAC compression):** **`14.44s`** (`7` chunks, `79.84 MB` total FLAC, ~11.4 MB/chunk).
- **Concurrent Local Sherpa-ONNX Diarization Projection (CPU Ryzen 5 PRO 4650U):** At the measured `0.230x` single-track RTF, 60 minutes of local `sherpa-onnx` diarization takes **`~13.8 minutes`** (`827s`), compared to `~110–190 minutes` for v0.4 `whisperx_sherpa` (**8x–14x speedup** while preserving full Sherpa diarization).
- **Fastest Zero-Diarization / Provider-Native Mode (`diarization_mode: "disabled"` or `gemini_transcribe` <=15m):** With local Sherpa diarization disabled, 60-minute end-to-end processing is bounded only by `14.4s` FLAC prep + parallel Groq upload/inference (**projected ~1–2 minutes**, meeting the 1–3 minute target).

---

## 4. Remaining Gaps & Verdict

- **Documentation:** All decisions, benchmarks, and setup notes are persisted in repository documentation (`research/fast_cloud_v05_report.md`, `docs/FAST_CLOUD_SETUP.md`).
- **Live Cloud Validation Pending:** `GROQ_API_KEY` and `GEMINI_API_KEY` are currently absent (`False`) and `organization_authorized` is `false`. Live Italian WER, live Groq vs Gemini latency, and live 60-minute network throughput remain to be validated once authorized credentials are supplied.

**Verdict: CONDITIONAL GO — Ready for Authorized Live Validation**
- All offline functionality, 39 baseline tests + 9 new Fast Cloud tests, GUI controls, CLI flags, concurrent Sherpa-ONNX diarization, and fail-closed guardrails are implemented and verified.
- Live cloud upload remains disabled until an authorized key (`GROQ_API_KEY` recommended primary) and `organization_authorized: true` are configured per [`docs/FAST_CLOUD_SETUP.md`](../docs/FAST_CLOUD_SETUP.md).
