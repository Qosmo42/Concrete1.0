# Third-Party Notices

AudioFlow's own source code is licensed under the [MIT License](LICENSE). Third-party packages, upstream pipelines, and optional model weights remain under their respective licenses. AudioFlow does **not** vendor or redistribute third-party Python package binaries or model weights in this repository; runtime dependencies are installed dynamically from PyPI via `Install-AudioFlow.ps1` / `requirements-lock.txt`.

## Upstream Pipelines Referenced by AudioFlow

| Project | License | License Text |
|---|---|---|
| [`m-bain/whisperX`](https://github.com/m-bain/whisperX) | BSD-2-Clause | [`LICENSES/WHISPERX_BSD2_LICENSE.txt`](LICENSES/WHISPERX_BSD2_LICENSE.txt) |
| [`k2-fsa/sherpa-onnx`](https://github.com/k2-fsa/sherpa-onnx) | Apache-2.0 | [`LICENSES/SHERPA_ONNX_APACHE2_LICENSE.txt`](LICENSES/SHERPA_ONNX_APACHE2_LICENSE.txt) |

## Weak-Copyleft Runtime Dependencies (Dynamically Installed)

If you later freeze or bundle AudioFlow into a standalone binary distribution, review these packages' redistribution terms carefully:

| Package | Version Pin | License | Notes |
|---|---|---|---|
| `pystray` | `0.19.5` | LGPL-3.0 | Dynamically imported in Python for the system tray icon |
| `av` | `19.1.0` | BSD-3-Clause | Binary PyPI wheels bundle LGPL-licensed FFmpeg libraries |
| `soundfile` | `0.14.0` | BSD-3-Clause | Binary PyPI wheels bundle LGPL-2.1 `libsndfile` |
| `certifi` | `2026.11.20` | MPL-2.0 | Mozilla CA certificate bundle |
| `tqdm` | `4.70.2` | MPL-2.0 / MIT | Progress bar utility |

## Key Permissive Runtime Dependencies

| Package | License |
|---|---|
| `anyio`, `customtkinter`, `faster-whisper`, `ctranslate2`, `onnx-asr`, `onnxruntime`, `pydantic`, `pyyaml`, `truststore`, `mcp`, `httpx`, `starlette`, `uvicorn`, `sse-starlette`, `pyjwt`, `jsonschema`, `click`, `colorama`, `rich`, `tenacity`, `typing-extensions` | MIT |
| `numpy`, `scipy`, `psutil`, `pillow` (`HPND`/`MIT-CMU`), `pywin32` (`PSF-2.0`), `pyaudiowpatch` (`Apache-2.0` / PortAudio `MIT`) | BSD-3-Clause / Apache-2.0 / PSF-2.0 |
| `groq`, `google-genai`, `google-auth`, `huggingface-hub`, `tokenizers`, `requests`, `cryptography` (`Apache-2.0`/`BSD-3-Clause`), `opentelemetry-api` | Apache-2.0 |

For the complete exact dependency set, see [`requirements-lock.txt`](requirements-lock.txt).

## Optional User-Downloaded Model Weights (Not Included)

AudioFlow does not bundle model weights and does not download models automatically. If you supply local models yourself, note their upstream licenses:

| Model | License / Attribution |
|---|---|
| `nvidia/parakeet-tdt-0.6b-v3` (ONNX export via `istupakov/parakeet-tdt-0.6b-v3-onnx`) | **CC-BY-4.0** — Copyright NVIDIA Corporation |
| `Systran/faster-whisper-small` / `faster-whisper-large-v3-turbo` | MIT |
| `pyannote-segmentation-3-0` (ONNX export) | MIT |
| `wespeaker_en_voxceleb_resnet34_LM` | Apache-2.0 |
