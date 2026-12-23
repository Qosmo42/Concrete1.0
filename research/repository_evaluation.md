# AudioFlow v0.1 — Open-Source Repository Evaluation

**Evaluation Date:** 2026-12-17  
**Target Workstation:** Windows x64, AMD Ryzen 5 PRO 4650U (6C/12T), 15.23 GB RAM, managed workstation (endpoint security, system proxy, no admin elevation).  
**Pre-validated Runtime:** `.venv` (Python 3.12.16) with `PyAudioWPatch`, `faster-whisper`, `CTranslate2`, `NumPy`, `SciPy`, `SoundFile`, `CustomTkinter`, `Pillow`, `Pystray`, `PSUtil`, `Pytest`, plus offline cached `Systran/faster-whisper-small` in `AudioFlow\models\`.

---

## Evaluated Repositories

| Repository | Stack & License | Mic + WASAPI Loopback | Offline Whisper & IT/EN | Meeting Detection | Deployment Fit & Decision |
|---|---|---|---|---|---|
| `Zackriya-Solutions/meetily` | Rust + Next.js/Tauri; MIT | Yes (Rust audio capture) | Yes (whisper.cpp / Parakeet) | Partial / app-focused | **Rejected for v0.1:** Non-Python build chain (Rust/Node/Tauri), cannot reuse `.venv` or `AudioFlow\models`, heavy install footprint. |
| `imnotwallace/LocalScribe` | C# / .NET WPF; MIT | Yes (Windows WASAPI) | Yes (Whisper GGML + FFmpeg LGPL + Gemma) | System tray / local | **Rejected for v0.1:** Requires .NET WPF build, downloads FFmpeg/GGML/Gemma models, cannot reuse `.venv` or `AudioFlow\models`. |
| `buzz39/meeting-recorder` | Python CLI/Tray; MIT | Yes (`PyAudioWPatch` mixed) | Yes (`faster-whisper` + `pyannote.audio`) | No auto-detection | **Partially suitable (pattern reused, app not installed):** Mixes mic + loopback into one stream instead of separate `ME` / `SYSTEM AUDIO` tracks; relies on `pyannote.audio` / PyTorch diarization downloads; lacks CustomTkinter level meters & meeting detection; hits `av==19.1.0` `metadata_errors` incompatibility when passing file paths directly to `faster-whisper==1.2.1`. |
| `ObscureAintSecure/TalkTrack` | Python desktop; MIT | Yes (WASAPI + Win11 per-app) | Yes (`faster-whisper` + `pyannote.audio`) | Manual / app capture | **Rejected for v0.1:** Heavy `pyannote.audio`/PyTorch setup, Win11 build 22000+ assumptions for per-app capture, external install complexity. |
| `danfking/call-scribe` | Unverified / not indexed | Unverified | Unverified | Unverified | **Rejected:** Repository not found as an active indexed public project with verified license/maintenance. |
| `Daymond1/Meeting-Assistant` | Unverified / not indexed | Unverified | Unverified | Unverified | **Rejected:** Repository not found as an active indexed public project with verified license/maintenance. |

---

## Selected Path

**Implement a minimal, self-contained Python application (`src/audioflow/`)** inside the `AudioFlow` repository, reusing:
1. 100% of the already-validated `.venv` dependencies (zero new `pip` installs, zero proxy bypasses).
2. The already-downloaded offline `Systran/faster-whisper-small` CTranslate2 INT8 model in `AudioFlow\models\`.
3. Proven `PyAudioWPatch` WASAPI dual-stream capture patterns (`ME` + `SYSTEM AUDIO` saved separately and merged chronologically), bypassing the verified `av==19.1.0` `decode_audio` `TypeError` by decoding/resampling WAVs via `soundfile` + `scipy.signal.resample_poly`.
