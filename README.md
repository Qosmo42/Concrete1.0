# AudioFlow

Minimal, consumer-friendly **Wispr Flow** desktop companion and independent offline local meeting transcriber for Windows.

Wispr Flow handles primary recording and transcription; AudioFlow provides meeting detection, automatic read-only MCP transcript synchronization, offline local archiving, and a strict offline-only local recording fallback powered by upstream [`m-bain/whisperX`](https://github.com/m-bain/whisperX) (`BSD-2-Clause`) and [`k2-fsa/sherpa-onnx`](https://github.com/k2-fsa/sherpa-onnx) (`Apache-2.0`).

---

## Features (v0.7.0)

- **Wispr-First Companion UI:** Compact dark desktop interface with a single primary action (`Open Wispr Flow`), `Meeting detection` toggle (never triggers duplicate local recording in Wispr mode), recent transcripts, `Cloud` / `Archive` / `Local` views, and compact Settings (`⚙`).
- **Official Read-Only MCP Sync:** Windows DPAPI-encrypted OAuth credential storage with automatic silent token refresh (RFC 6749 §6 refresh-token preservation), live cloud meeting browsing/import, idempotent background synchronization, and offline `.txt` / `.md` / `.json` export.
- **Strict Offline Local Mode:** Independent `Local` recording view (`Start recording` / `Stop and transcribe`) that automatically selects the best installed local ASR engine (`whisperX + sherpa-onnx`, `Parakeet ONNX`, or `Whisper Small`) and never sends audio to cloud providers.
- **Reliable Dual-Stream WASAPI Capture:** Simultaneous microphone + system loopback capture, crash-safe WAV header repair, and lossless 16 kHz mono FLAC archival.
- **Advanced Settings (`⚙`):** Audio device selectors, ASR engine picker, optional zero-cost Fast Cloud adapters (disabled and fail-closed by default), progressive transcription, local fallback, sync interval, storage location, retention policy, and diagnostics/quotas.
- **Native Windows Desktop Integration:** Custom AudioFlow application icon, terminal-free GUI launcher (`Launch-AudioFlow.pyw`), and a portable, idempotent, non-admin PowerShell installer (`Install-AudioFlow.ps1`).

---

## Screenshots

| Home | Cloud | Archive |
| :---: | :---: | :---: |
| ![Home View](docs/screenshots/home.png) | ![Cloud View](docs/screenshots/cloud.png) | ![Archive View](docs/screenshots/archive.png) |

| Local Recording | Settings |
| :---: | :---: |
| ![Local View](docs/screenshots/local.png) | ![Settings View](docs/screenshots/settings.png) |

*(Screenshots captured using synthetic sample data only.)*

---

## Requirements

- **Operating System:** Windows 10 or Windows 11 (x64)
- **Python Toolchain:** [`uv`](https://docs.astral.sh/uv/) (recommended) or Python 3.11 / 3.12 on `PATH`
- **Privileges:** None (no administrator elevation required)

---

## Installation & Desktop Shortcut

Clone or extract AudioFlow to any folder, then run the portable installer from PowerShell:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\Install-AudioFlow.ps1
```

What `Install-AudioFlow.ps1` does:

1. Automatically resolves the installation directory from its own location (no hardcoded usernames or machine paths).
2. Creates (or reuses) a local `.venv` and installs all pinned dependencies from `requirements-lock.txt` using `uv` (preferring the OS trust store) or standard `pip`.
3. Ensures the custom AudioFlow application icon (`assets\audioflow.ico`) is present.
4. Automatically resolves your Windows Desktop folder (including OneDrive-redirected Desktop folders) and creates/updates an **AudioFlow** shortcut (`AudioFlow.lnk`) that:
   - Launches directly via `.venv\Scripts\pythonw.exe` and `Launch-AudioFlow.pyw` with **no visible terminal window**.
   - Displays the custom AudioFlow icon in both the Desktop shortcut and Windows taskbar.
5. Runs **idempotently** and **without administrator privileges** — re-running it safely refreshes the shortcut and verifies dependencies.

### Installer Options

| Flag | Description |
| --- | --- |
| `-InstallDir <path>` | Override target AudioFlow directory (defaults to the script directory) |
| `-ShortcutDir <path>` | Override shortcut destination folder (defaults to the current user's Desktop) |
| `-ShortcutName <name>` | Shortcut file name without `.lnk` (defaults to `AudioFlow`) |
| `-SkipDependencies` | Skip venv creation / dependency installation (shortcut refresh only) |
| `-SkipShortcut` | Install/verify dependencies without creating a Desktop shortcut |
| `-VerifyLaunch` | Run a quick `--smoke-gui` launch verification after setup |

---

## Usage

### Desktop GUI

- Double-click the **AudioFlow** Desktop shortcut (recommended, zero terminal window).
- Or run `Launch-AudioFlow.cmd` (launches windowlessly when invoked with no arguments).

### CLI & Diagnostics

```cmd
:: Environment, audio device, model cache, and Wispr Flow capability check
Launch-AudioFlow.cmd --check

:: Transcribe and diarize locally (default offline pipeline)
Launch-AudioFlow-Transcribe.cmd path\to\audio.wav
Launch-AudioFlow.cmd --transcribe mic.wav --system-audio system.wav --language it

:: Wispr Flow MCP bridge commands
Launch-AudioFlow.cmd --wispr-status
Launch-AudioFlow.cmd --wispr-connect
Launch-AudioFlow.cmd --wispr-list
Launch-AudioFlow.cmd --wispr-sync
Launch-AudioFlow.cmd --wispr-export <session_id> --export-format md --export-path transcript.md

:: Transcribe using optional authorized Fast Cloud (disabled by default)
Launch-AudioFlow.cmd --transcribe path\to\audio.wav --provider fast_cloud --cloud-provider groq_whisper_v3_turbo --language it
```

---

## Optional Local ASR Models & Fast Cloud

AudioFlow does **not** bundle or auto-download model weights:

- **Default offline models:** Place local models under `models\` (see `config/settings.yaml` for expected directory names: `models--Systran--faster-whisper-small`, `parakeet-tdt-0.6b-v3-onnx`, `faster-whisper-large-v3-turbo`, and `sherpa-diarization`).
- **Optional `whisperx_sherpa` pipeline:** Requires separate local Python environments configured via `transcription.whisperx_python` and `transcription.sherpa_python` in `config/settings.yaml`.
- **Optional Fast Cloud STT:** Disabled and fail-closed by default (`allow_paid_fallback: false`). Setup instructions are in [`docs/FAST_CLOUD_SETUP.md`](docs/FAST_CLOUD_SETUP.md).

---

## Known Limitations

- **Windows-only:** Relies on WASAPI loopback (`PyAudioWPatch`), Win32 / Core Audio meeting detection, and Windows DPAPI token encryption.
- **Wispr Flow Remote MCP is read-only:** Direct Notetaker start/stop, Notetaker deep-link launching, and live recording status are not officially exposed by Wispr Flow. AudioFlow safely launches the desktop app and syncs completed transcripts without unofficial APIs or UI automation.
- **Local `whisperx_sherpa` setup & CPU latency:** Requires separate model weights and external `whisperX` / `sherpa-onnx` environments; full diarized transcription runs at roughly `1.8x–2.4x` real-time factor on a typical laptop CPU (post-recording, so live capture is never blocked).
- **Fast Cloud disabled by default:** Requires explicit user configuration, authorization, and an API key (`GROQ_API_KEY` or `GEMINI_API_KEY`).

---

## Documentation

- Fast Cloud Setup Guide: [`docs/FAST_CLOUD_SETUP.md`](docs/FAST_CLOUD_SETUP.md)
- Fast Cloud Evaluation Report: [`research/fast_cloud_v05_report.md`](research/fast_cloud_v05_report.md)
- Software Acquisition & Offline Benchmark Report: [`research/ACQUISITION_REPORT.md`](research/ACQUISITION_REPORT.md)
- Detailed Benchmark Tables: [`research/benchmark_results/BENCHMARK_COMPARISON.md`](research/benchmark_results/BENCHMARK_COMPARISON.md)

---

## License & Attribution

AudioFlow's own source code is released under the [MIT License](LICENSE) (`Copyright (c) 2026 Campsh`).

Third-party runtime dependencies, upstream pipelines (`m-bain/whisperX`, `k2-fsa/sherpa-onnx`), and optional model licenses (including `nvidia/parakeet-tdt-0.6b-v3` under `CC-BY-4.0`) are documented in [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) and [`LICENSES/`](LICENSES/).
