# Third-Party Notices & Model Licences

This file tracks the licence of every bundled library and local AI model used by OCCI (alongside `THIRD_PARTY.md` and `licenses/`).

**Policy for Offline Speech & Pipeline Components:**
Only permissive open-source models and libraries (**Apache-2.0**, **MIT**, **BSD**, or **MPL**) are permitted for new runtime or ASR additions. Non-commercial, inference-only, or gated models (for example Whisper variants or ASR checkpoints carrying inference-only/NC terms) are explicitly rejected.

---

## 1. Local Offline Models (`models/MANIFEST.json`)

| Model / Asset | Purpose | Licence | Permitted Status | Source |
|---|---|---|---|---|
| `models/silero_vad.onnx` | Streaming VAD | MIT | Allowed | `snakers4/silero-vad` |
| `models/vosk-model-small-en-in-0.4/` | Indian-English ASR (pass 1 baseline) | Apache-2.0 | Allowed | `alphacephei.com/vosk/models` |
| `models/vosk-model-small-hi-0.22/` | Hindi/Hinglish ASR (pass 1 baseline) | Apache-2.0 | Allowed | `alphacephei.com/vosk/models` |
| `models/llm/Qwen3-1.7B-Q4_K_M.gguf` | Local copilot LLM (`normal`) | Apache-2.0 | Allowed | `unsloth/Qwen3-1.7B-GGUF` |
| `models/llm/Qwen3-0.6B-Q4_K_M.gguf` | Local copilot LLM (`low_memory`) | Apache-2.0 | Allowed | `unsloth/Qwen3-0.6B-GGUF` |
| `models/asr/sherpa-onnx-streaming-zipformer-en-20M-2023-02-17/` | English streaming Zipformer (4 GB candidate) | Apache-2.0 | Allowed | `k2-fsa/sherpa-onnx` |
| `models/asr/sherpa-indian-en-zipformer-int8/` | Indian-EN streaming Zipformer | Apache-2.0 | Allowed | `Akshatkasera007/STT-streaming-zipformer-indian-en` |
| `models/asr/sherpa-onnx-moonshine-base-en-int8/` | English offline Moonshine Base (8 GB+ candidate) | MIT | Allowed | `usefulsensors/moonshine` via `k2-fsa/sherpa-onnx` |
| Windows OS SAPI5 built-in voices (`David` / `Zira`) | Dev-only English CI regression WAV generation | OS built-in runtime output | Generated static WAV only (not bundled weights) | Microsoft Windows 11 OS |

---

## 2. Core Runtime Packages (`requirements.txt`)

- `PyAudioWPatch` (`0.2.12.9`) — **Apache-2.0**
- `numpy` (`2.4.6`) — **BSD-3-Clause**
- `onnxruntime` (`1.32.0`) — **MIT**
- `vosk` (`0.3.45`) — **Apache-2.0**
- `llama-cpp-python` (`0.3.18`) — **MIT**
- `psutil` (`7.2.2`) — **BSD-3-Clause**
- `PyYAML` (`6.0.5`), `pydantic` (`2.14.4`) — **MIT**
- `pywin32` (`312`) — **PSF-2.0**
- `soxr` (`1.2.0`) — **LGPL-2.1-or-later** *(dynamically linked runtime dependency; notice shipped under `licenses/`)*
- `PySide6` (`6.12.1`) — **LGPL-3.0-only** *(dynamically linked UI framework; notice shipped under `licenses/`)*
- `sherpa-onnx` / `sherpa-onnx-core` (`2.0.4`, dev/opt-in ASR engine) — **Apache-2.0**

Full individual licence texts are bundled inside `licenses/`.
