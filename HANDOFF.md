# Handoff Guide — Finishing & Testing `buildwise-speech`

This repository provides the complete Dockerized `faster-whisper` backend, runtime GPU/VRAM auto-detection, domain vocabulary, optional Anthropic spelling-cleanup stage, and unit tests.

Use this checklist to test on real NVIDIA laptop hardware (e.g. RTX 3050 / 4050) and wire it into the BuildWise Gateway and frontend `Ctrl+M` voice modal.

---

## 1. Current Status

### Done
- [x] Automatic hardware detection ([`app/hardware.py`](app/hardware.py)): NVML GPU + free/total VRAM + compute capability + CTranslate2 CUDA check + safe CPU fallback.
- [x] VRAM-aware model tiering (`large-v3-turbo` on 6 GB+ GPUs, `small` on 4 GB GPUs, `int8` CPU fallback).
- [x] Async-safe `faster-whisper` engine ([`app/engine.py`](app/engine.py)) with Silero VAD and single-flight GPU locking (prevents OOM from concurrent requests).
- [x] OpenAI-compatible `POST /v1/audio/transcriptions` and BuildWise `POST /transcribe` + `GET /health` ([`app/main.py`](app/main.py)).
- [x] Optional Stage 2 Anthropic Messages API transcript cleaner ([`app/cleanup.py`](app/cleanup.py)) with BuildWise French/English vocabulary ([`app/vocabulary.json`](app/vocabulary.json)) and fail-open fallback.
- [x] CUDA 12.4 + cuDNN 9 `Dockerfile`, CPU `Dockerfile.cpu`, and `compose.yaml` with persistent `/models` volume.
- [x] Unit & contract tests (`tests/`).

### Left to finish & verify on real GPU hardware
- [ ] **GPU passthrough test** on an RTX 3050 (4 GB / 6 GB) or RTX 4050 (6 GB) laptop.
- [ ] **First-boot weight download & warm-restart test** (confirm `/models` volume avoids re-downloading on restart).
- [ ] **Real audio benchmark** in French, English, and mixed Fr/En (verify latency, VRAM usage via `nvidia-smi`, and accuracy).
- [ ] **Stage 2 cleanup check** with a real `ANTHROPIC_API_KEY` and your chosen Haiku/Sonnet model ID.
- [ ] **BuildWise Gateway route** (see snippet below — note the longer response timeout).
- [ ] **Frontend `Ctrl+M` voice modal wiring** (see snippet below).

---

## 2. Testing on a Laptop with RTX 3050 / 4050

### Prerequisite check (verify Docker sees your GPU)
```bash
docker run --rm --gpus all nvidia/cuda:12.4.1-base-ubuntu22.04 nvidia-smi
```
- **Windows (Docker Desktop):** Settings → General → *Use the WSL 2 based engine* enabled, plus an up-to-date NVIDIA Game Ready / Studio driver (≥ 550 recommended for CUDA 12.4).
- **Linux:** Install `nvidia-container-toolkit`, run `sudo nvidia-ctk runtime configure --runtime=docker`, then `sudo systemctl restart docker`.

### Build & start the GPU container
```bash
cp .env.example .env
docker compose up --build speech
```
> **First startup:** HuggingFace downloads the selected CTranslate2 weights into the `whisper_models` volume (~500 MB for `small`, ~1.6 GB for `large-v3-turbo`). Subsequent restarts load from disk in a few seconds.

### Smoke tests
1. **Verify GPU & tier detection:**
   ```bash
   curl http://localhost:8090/health
   ```
   Confirm:
   - `"status": "ready"`
   - `"profile.device": "cuda"`
   - `"hardware.selected_gpu.name"` shows your GPU and non-zero `free_vram_mb`

2. **Test a French/English voice clip:**
   ```bash
   curl -X POST http://localhost:8090/transcribe \
     -F "file=@test-fr.webm" \
     -F "context_terms=Résidence Les Oliviers,SOTACIB,Lot 2"
   ```
   Expected GPU latency for a 5–15 s clip: **~250 ms – 1.2 s** on RTX 3050/4050.

3. **Monitor VRAM while transcribing:**
   ```bash
   nvidia-smi -l 1
   ```
   If VRAM is tight while running other local models alongside Whisper, override in `.env`:
   ```env
   WHISPER_MODEL=small
   WHISPER_COMPUTE_TYPE=int8_float16
   ```

4. **Test Stage 2 LLM spelling cleanup (optional):**
   In `.env`:
   ```env
   CLEANUP_ENABLED=true
   ANTHROPIC_API_KEY=sk-ant-...
   CLEANUP_MODEL=claude-haiku-4-5
   ```
   Restart (`docker compose up -d speech`), re-run `/transcribe`, and check `"cleanup_applied": true` vs `"raw_text"` and `"text"`.

---

## 3. Wiring into BuildWise

### A. Spring Cloud Gateway route (`Backend/gateway/.../application.properties`)
Follow the same fixed-URL pattern as `assistant`, and add a longer per-route response timeout (the Gateway default is `10s`, which can cut off long audio uploads or first-request lazy loads):

```properties
buildwise.speech.url=http://localhost:8090
spring.cloud.gateway.server.webflux.routes[18].id=speech
spring.cloud.gateway.server.webflux.routes[18].uri=${buildwise.speech.url}
spring.cloud.gateway.server.webflux.routes[18].predicates[0]=Path=/speech/**
spring.cloud.gateway.server.webflux.routes[18].filters[0]=StripPrefix=1
spring.cloud.gateway.server.webflux.routes[18].metadata.response-timeout=30000
```

Then `POST /api/speech/transcribe` reaches `http://localhost:8090/transcribe` through the Gateway with Keycloak JWT protection already enforced.

### B. Floating Dashboard Voice Overlay (`Ctrl+M`) → Background Assistant Dispatch
The voice input is **not** embedded inside the assistant composer — it is a separate floating card mounted at the dashboard/shell root that appears on top of the UI when pressing `Ctrl+M`, records & cleans the speech, dispatches the message to the assistant composer in the background, and dismisses.

Ready-to-drop React components are in `frontend/`:
- [`frontend/components/ui/voice-command-overlay.tsx`](frontend/components/ui/voice-command-overlay.tsx) — Floating `Ctrl+M` overlay (`Esc` to cancel, auto-starts mic, auto-closes after dispatching).
- [`frontend/components/ui/live-glyph-mound-voice-input.tsx`](frontend/components/ui/live-glyph-mound-voice-input.tsx) — Live mic + real Web Audio amplitude meter wired to [`frontend/lib/speech-client.ts`](frontend/lib/speech-client.ts).
- [`frontend/components/ui/glyph-mound-voice-input.tsx`](frontend/components/ui/glyph-mound-voice-input.tsx) — Original animated showcase component ([`frontend/demo.tsx`](frontend/demo.tsx)).

Mount `<VoiceCommandOverlay />` once in your BuildWise `Shell` / dashboard root:

```tsx
import VoiceCommandOverlay from "@/components/ui/voice-command-overlay"

<VoiceCommandOverlay
  variant="glyph"
  endpoint="/api/speech"
  accessToken={accessToken}
  contextTerms={activeContextTerms}
  onSendToAssistant={(text) => sendToAssistantInBackground(text)}
/>
```

---

## 4. Common Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| `/health` shows `device: "cpu"` even with an NVIDIA GPU | Container started without GPU passthrough or outdated NVIDIA driver | Check `docker run --rm --gpus all nvidia/cuda:12.4.1-base-ubuntu22.04 nvidia-smi` |
| `libcudnn_ops.so.9: cannot open shared object file` | Wrong base image (missing cuDNN 9) | Keep `nvidia/cuda:12.4.1-cudnn-runtime-ubuntu22.04` in `Dockerfile` |
| `CUDA out of memory` on 4 GB laptop | Browser/IDE/other local model took VRAM after startup | Set `VRAM_HEADROOM_MB=1536` or `WHISPER_MODEL=small` in `.env` |
| Slow first request (~15–60 s) | Downloading Whisper weights on first boot | Normal once; weights stay cached in the `whisper_models` Docker volume |
| `cleanup_applied: false` with `error:HTTPStatusError` | Invalid `ANTHROPIC_API_KEY` or unsupported `CLEANUP_MODEL` ID | Check `.env` and container logs (`docker compose logs -f speech`) |
