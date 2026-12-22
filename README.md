# BuildWise Transcriber (`transcriber`)

Local, GPU-aware Speech-to-Text microservice and floating React voice overlay for **BuildWise** (`Ctrl+M` anywhere on the dashboard → separate voice card floats on top of the UI → local `faster-whisper` transcription → optional Anthropic API spelling & domain-vocabulary cleanup → dispatches the message to the assistant composer in the background).

## Repository Layout

- `app/` — FastAPI + `faster-whisper` (CTranslate2) backend, NVML GPU/VRAM auto-detector, and optional Anthropic spelling-cleanup stage.
- `frontend/` — Floating voice-input UI components:
  - [`frontend/components/ui/voice-command-overlay.tsx`](frontend/components/ui/voice-command-overlay.tsx) — Separate floating `Ctrl+M` overlay mounted on top of the dashboard UI that auto-records, transcribes, sends the cleaned message to the assistant composer in the background, and dismisses.
  - [`frontend/components/ui/live-glyph-mound-voice-input.tsx`](frontend/components/ui/live-glyph-mound-voice-input.tsx) — Live mic-connected voice card (real `MediaRecorder` + Web Audio level meter → `POST /transcribe`).
  - [`frontend/components/ui/glyph-mound-voice-input.tsx`](frontend/components/ui/glyph-mound-voice-input.tsx) — Original animated showcase component (`frontend/demo.tsx`).
  - [`frontend/lib/speech-client.ts`](frontend/lib/speech-client.ts) — Typed `transcribeAudio()` client and `startMicSession()` helper.
- `Dockerfile`, `Dockerfile.cpu`, `compose.yaml` — CUDA 12.4 + cuDNN 9 GPU container and CPU fallback.
- `tests/` — Unit and API contract tests (`pytest`).

## Architecture

```text
Dashboard UI (Ctrl+M opens separate floating voice overlay on top of the page)
        │  MediaRecorder webm/opus
        ▼  POST /transcribe  (or OpenAI-compatible POST /v1/audio/transcriptions)
┌──────────────────────────────────────────────────────────┐
│  buildwise-speech (FastAPI + faster-whisper / CT2)       │
│                                                          │
│  1. Startup hardware probe (NVML + CTranslate2 CUDA)     │
│     • Detects attached NVIDIA GPU, compute capability,   │
│       total & free VRAM (leaves headroom for OS/browser) │
│     • Picks optimal model + quantization or CPU fallback │
│                                                          │
│  2. Stage 1 — Local ASR (faster-whisper + Silero VAD)    │
│     • Auto-detects language (French / English / mixed)   │
│     • Single-flight lock prevents concurrent GPU OOM     │
│                                                          │
│  3. Stage 2 (Optional) — Anthropic API cleanup           │
│     • Fixes misspellings & BuildWise domain vocabulary   │
│     • Configurable model (e.g. Haiku / Sonnet)           │
│     • Fail-open: returns raw Whisper text if off/down    │
└──────────────────────────────────────────────────────────┘
        │
        ▼  onSendToAssistant(text) → dispatches to assistant composer in the background
BuildWise Assistant (overlay dismisses automatically)
```

## Automatic GPU & VRAM Tiering

At startup, [`app/hardware.py`](app/hardware.py) probes whatever GPU is attached to the host/container and calculates usable VRAM (`free_vram_mb - VRAM_HEADROOM_MB`, default headroom `1024 MB` for Windows/browser overhead):

| Usable free VRAM | Typical hardware | Device & compute | Auto-selected model |
|---|---|---|---|
| **≥ 5.0 GB** | 8 GB+ NVIDIA GPU | `cuda` / `float16` | `deepdml/faster-whisper-large-v3-turbo-ct2` |
| **2.6 – 5.0 GB** | 6 GB laptop GPU (e.g. RTX 3050 6GB, 3060, 4050) | `cuda` / `int8_float16` | `deepdml/faster-whisper-large-v3-turbo-ct2` |
| **1.2 – 2.6 GB** | 4 GB laptop GPU (e.g. RTX 3050 4GB) | `cuda` / `int8_float16` | `small` |
| **0.65 – 1.2 GB** | Tight VRAM (GPU busy with other apps) | `cuda` / `int8_float16` | `base` |
| **No CUDA / < 0.65 GB** | CPU-only host or older GPU (< CC 6.0) | `cpu` / `int8` | `small` (≥ 6 cores) / `base` |

Every parameter can be forced via `.env` (`WHISPER_DEVICE`, `WHISPER_COMPUTE_TYPE`, `WHISPER_MODEL`, `WHISPER_LANGUAGE`).

## Quick Start

### 1. Configure environment
```bash
cp .env.example .env
```
By default, Stage 2 LLM cleanup is disabled so you can test local Whisper with zero API keys. To enable Anthropic spelling/vocabulary cleanup, set `CLEANUP_ENABLED=true`, `ANTHROPIC_API_KEY=...`, and `CLEANUP_MODEL=...` in `.env`.

### 2. Run with Docker (NVIDIA GPU)
Requires an NVIDIA driver + [NVIDIA Container Toolkit](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/install-guide.html) (or Docker Desktop with WSL2 GPU support on Windows).

```bash
docker compose up --build speech
```

### 3. Run with Docker (CPU-only fallback)
```bash
docker compose --profile cpu up --build speech-cpu
```

### 4. Verify GPU detection & transcribe a sample
```bash
# Check detected GPU, VRAM, selected model, and readiness
curl http://localhost:8090/health

# Rich BuildWise endpoint
curl -X POST http://localhost:8090/transcribe \
  -F "file=@sample.wav" \
  -F "context_terms=Résidence Les Oliviers,SOTACIB"

# OpenAI-compatible endpoint
curl -X POST http://localhost:8090/v1/audio/transcriptions \
  -F "file=@sample.wav" \
  -F "response_format=verbose_json"
```

Interactive Swagger UI is available at `http://localhost:8090/docs`.

## Endpoints

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/health` | Hardware snapshot (GPU name, driver, total/free/usable VRAM), chosen profile, model readiness, cleanup status |
| `POST` | `/transcribe` | Multipart audio upload → full JSON (`text`, `raw_text`, `language`, `inference_ms`, `cleanup_applied`, `segments`) |
| `POST` | `/v1/audio/transcriptions` | OpenAI Whisper-compatible endpoint (`json`, `verbose_json`, or `text`) |
| `GET` | `/vocabulary` | View loaded BuildWise French/English domain glossary |

## Local Development & Tests

```bash
python -m venv .venv
# Windows PowerShell: .venv\Scripts\Activate.ps1
# Linux/macOS:       source .venv/bin/activate
pip install -r requirements-dev.txt
pytest -v
```

See [`HANDOFF.md`](HANDOFF.md) for the full GPU verification checklist, Gateway route snippet, and frontend `Ctrl+M` integration guide.
