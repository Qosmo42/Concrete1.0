# Third-Party Dependencies and Models

Every library and model used by OCCI (Offline Conversation Copilot) is listed below with its licence as verified from installed package metadata and official model repositories.

> [!IMPORTANT]
> **Commercial-Use & Copyleft Flags:**
> - **PySide6 / shiboken6 (`LGPL-3.0-only OR GPL-2.0-only OR GPL-3.0-only`)** and **soxr (`LGPL-2.1-or-later`)**: Copyleft libraries. Commercial distribution is permitted when dynamically linked (as in the PyInstaller one-folder bundle), provided you retain copyright notices, include the LGPL licence text, and allow users to replace the LGPL shared libraries.
> - **Llama-3.2-1B-Instruct (`Llama 3.2 Community License`)** *(optional alternative model)*: Not an OSI-approved open-source licence. Commercial use is permitted for organizations with fewer than 700 million monthly active users, subject to the Acceptable Use Policy and `"Built with Llama"` attribution requirements.
> - **PyInstaller (`GPLv2-or-later with Bootloader Exception`)**: Build-time packaging tool only; its bootloader exception permits distributing proprietary/commercial executables.

---

## 1. Runtime Python Packages (`requirements.txt`)

| Package | Version | Licence | Commercial Notes |
|---|---|---|---|
| `PyAudioWPatch` | 0.2.12.9 | Apache-2.0 | Permissive; keep licence notice |
| `numpy` | 2.4.6 | BSD-3-Clause (with 0BSD, MIT, Zlib, CC0-1.0 components) | Permissive |
| `soxr` | 1.2.0 | **LGPL-2.1-or-later** | **Flagged (LGPL):** Keep dynamically linked; comply with LGPL v2.1+ notice/relinking terms |
| `onnxruntime` | 1.32.0 | MIT | Permissive |
| `vosk` | 0.3.45 | Apache-2.0 | Permissive (bundles Kaldi / OpenFST notices) |
| `llama-cpp-python` | 0.3.18 | MIT | Permissive (wraps `llama.cpp`, MIT) |
| `pywin32` | 312 | PSF-2.0 | Permissive |
| `PySide6` (`PySide6_Essentials`, `PySide6_Addons`, `shiboken6`) | 6.12.1 | **LGPL-3.0-only OR GPL-2.0-only OR GPL-3.0-only** | **Flagged (LGPL v3):** Dynamic linking required unless holding a Qt commercial licence; `PySide6_WebEngine` is excluded at build time |
| `PyYAML` | 6.0.5 | MIT | Permissive |
| `pydantic` (+ `pydantic_core`, `annotated-types`, `typing-inspection`) | 2.14.4 | MIT | Permissive |
| `psutil` | 7.2.2 | BSD-3-Clause | Permissive |

### Transitive Runtime Dependencies (Installed Automatically by Packages Above)

| Package | Version | Pulled By | Licence | Notes |
|---|---|---|---|---|
| `cffi` | 2.1.1 | `vosk` | MIT-0 | Permissive |
| `pycparser` | 3.12 | `cffi` | BSD-3-Clause | Permissive |
| `srt` | 3.5.3 | `vosk` | MIT | Permissive |
| `tqdm` | 4.70.2 | `vosk` | MPL-2.0 AND MIT | Weak file copyleft (MPL-2.0) |
| `requests` / `urllib3` / `idna` / `charset-normalizer` / `certifi` / `websockets` | 2.34.2 / 2.8.1 / 3.22 / 3.5.3 / 2026.11.20 / 17.4 | `vosk` metadata | Apache-2.0 / MIT / BSD-3-Clause / MIT / MPL-2.0 / BSD-3-Clause | **Never imported by OCCI** (enforced by `tools/verify_offline.py` and `offline_guard.py`) |
| `protobuf` | 7.37.1 | `onnxruntime` | BSD-3-Clause | Permissive |
| `flatbuffers` | 26.12.11 | `onnxruntime` | Apache-2.0 | Permissive |
| `Jinja2` / `MarkupSafe` | 3.1.6 / 3.0.4 | `llama-cpp-python` | BSD-3-Clause | Permissive |
| `diskcache` | 5.6.4 | `llama-cpp-python` | Apache-2.0 | Permissive |
| `typing-extensions` | 4.16.0 | `pydantic` / `llama-cpp-python` | PSF-2.0 | Permissive |

---

## 2. Development, Test & Packaging Tools (`requirements-dev.txt`)

| Package | Version | Licence | Notes |
|---|---|---|---|
| `pytest` (+ `pluggy`, `iniconfig`, `packaging`, `Pygments`, `colorama`) | 9.2.0 | MIT / BSD / Apache-2.0 | Test runner only |
| `jiwer` (+ `click`, `RapidFuzz`) | 4.0.0 | Apache-2.0 / BSD-3-Clause / MIT | Dev WER benchmark only |
| `black` (+ `mypy_extensions`, `pathspec`, `platformdirs`, `pytokens`) | 26.12.0 | MIT / MPL-2.0 | Code formatter only |
| `ruff` | 0.17.8 | MIT | Linter only |
| `pyinstaller` (+ `altgraph`, `pefile`, `pyinstaller-hooks-contrib`, `pywin32-ctypes`) | 6.22.3 | GPLv2-or-later w/ Bootloader Exception (+ MIT / BSD / Apache-2.0) | Packaging only |

---

## 3. Offline AI Models (Downloaded Separately into `models/`)

| Model | Role | Licence | Commercial Notes |
|---|---|---|---|
| **Silero VAD ONNX** (`silero_vad.onnx`, `snakers4/silero-vad`) | Voice activity detection | MIT | Permissive |
| **Vosk Small Indian English** (`vosk-model-small-en-in-0.4`) | English-India speech-to-text | Apache-2.0 | Permissive |
| **Vosk Small Hindi** (`vosk-model-small-hi-0.22`) | Hindi/Hinglish speech-to-text | Apache-2.0 | Permissive |
| **Qwen3-1.7B GGUF** (`Q4_K_M`) | Default local LLM | Apache-2.0 | Permissive |
| **Qwen3-0.6B GGUF** (`Q4_K_M`) | Low-memory local LLM | Apache-2.0 | Permissive |
| **Llama-3.2-1B-Instruct GGUF** (`Q4_K_M`) *(optional)* | Alternative local LLM | **Llama 3.2 Community License** | **Flagged:** Requires `"Built with Llama"` attribution, Acceptable Use Policy compliance, and restricts entities >= 700M MAU |
| **Inno Setup 6** *(optional Windows installer compiler)* | Installer builder (`installer/occi.iss`) | Inno Setup License (Modified zlib/BSD-style) | Permissive for commercial installers |
