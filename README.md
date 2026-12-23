# OCCI — Offline Conversation Copilot (`v0.2.0`)

[![OCCI CI](https://github.com/xDukeSB/OCCI/actions/workflows/ci.yml/badge.svg)](https://github.com/xDukeSB/OCCI/actions/workflows/ci.yml)

OCCI is a 100% offline Windows desktop assistant that listens to both sides of a live call (your microphone and Windows system audio via WASAPI loopback), transcribes locally in English, Hindi, and Hinglish, tracks conversation context, and recommends what you can say next using local knowledge packs and a local language model.

- **Architecture & threading:** [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- **Privacy & offline guarantees:** [PRIVACY.md](PRIVACY.md)
- **Release notes:** [CHANGELOG.md](CHANGELOG.md) | **Licence:** [LICENSE](LICENSE) & `licenses/`

---

## 1. Prerequisites (Build / Dev Machine)

- **Windows 10 (22H2+) or Windows 11, 64-bit**
- **Python 3.11 (64-bit)** (required for prebuilt native wheels of `PyAudioWPatch`, `onnxruntime`, `vosk`, `PySide6`, and `llama-cpp-python`)
- **Inno Setup 6** *(optional, only needed to compile `installer/occi.iss` into a Windows installer)*

---

## 2. First-Time Setup

Open **PowerShell** in `c:\OCCI`:

1. **Create and activate a Python 3.11 virtual environment:**
   ```powershell
   & "C:\Program Files\Python311\python.exe" -m venv .venv
   .\.venv\Scripts\Activate.ps1
   ```

2. **Install runtime and dev dependencies (hash-pinned; local offline wheel for `llama-cpp-python`):**
   ```powershell
   python -m pip install --upgrade pip setuptools==84.2.1
   pip install --no-index --find-links wheels --require-hashes --no-deps -r wheels\llama-cpp-python.txt
   pip install --find-links wheels --require-hashes -r requirements.txt
   pip install --find-links wheels --require-hashes -r requirements-dev.txt
   ```
   *(All hashes are generated via `pip-compile` from `requirements.in` and `requirements-dev.in` with no `--extra-index-url`.)*

3. **Download the offline models manually into `c:\OCCI\models\`:**

   | Purpose | Exact File / Folder Name | Official Source | Target Path in `c:\OCCI\` |
   |---|---|---|---|
   | Voice Activity Detection | `silero_vad.onnx` (v5 ONNX) | `snakers4/silero-vad` GitHub repo (`src/silero_vad/data/silero_vad.onnx`) | `models\silero_vad.onnx` |
   | Indian English ASR | `vosk-model-small-en-in-0.4.zip` (unzip folder) | `alphacephei.com/vosk/models` | `models\vosk-model-small-en-in-0.4\` |
   | Hindi ASR | `vosk-model-small-hi-0.22.zip` (unzip folder) | `alphacephei.com/vosk/models` | `models\vosk-model-small-hi-0.22\` |
   | Default Local LLM (~1.1 GB) | `Qwen3-1.7B-Q4_K_M.gguf` | Hugging Face (`Qwen/Qwen3-1.7B-GGUF` or `unsloth/Qwen3-1.7B-GGUF`) | `models\llm\Qwen3-1.7B-Q4_K_M.gguf` |
   | Low-Memory LLM (~0.5 GB, optional) | `Qwen3-0.6B-Q4_K_M.gguf` | Hugging Face (`Qwen/Qwen3-0.6B-GGUF` or `unsloth/Qwen3-0.6B-GGUF`) | `models\llm\Qwen3-0.6B-Q4_K_M.gguf` |
   | Alternative LLM (optional) | `Llama-3.2-1B-Instruct-Q4_K_M.gguf` | Hugging Face (`bartowski/Llama-3.2-1B-Instruct-GGUF`) | `models\llm\Llama-3.2-1B-Instruct-Q4_K_M.gguf` |

4. **Generate the SHA-256 model integrity manifest:**
   ```powershell
   python tools\build_manifest.py
   ```
   This populates `models\MANIFEST.json` with exact SHA-256 hashes and byte sizes. OCCI checks this manifest on every startup and refuses to start listening if any registered file is missing or modified.

---

## 3. Running OCCI & Developer Tools

- **Launch the desktop app:**
  ```powershell
  python app.py
  ```
- **Run the test suite, offline scanner, type checker, pack linter, formatter, linter, and complexity check:**
  ```powershell
  pytest -m "not needs_model and not needs_audio" -v
  python tools\verify_offline.py
  python tools\lint_packs.py
  mypy occi app.py
  black --check app.py occi tools tests
  ruff check app.py occi tools tests
  radon cc occi app.py -n D --total-average
  ```
- **Replay recorded WAV files through the full pipeline (no live audio required):**
  ```powershell
  python tools\replay.py --you you.wav --other other.wav --pack sales --output replay_report.json
  ```
- **Run P50/P95 timing, memory, and optional WER benchmarks:**
  ```powershell
  python tools\benchmark.py --output benchmark_report.json
  python tools\benchmark.py --low-memory --output benchmark_low_mem.json
  ```
- **Run the 30-snippet scripted evaluation across all 4 starter packs:**
  ```powershell
  python tools\llm_check.py --require-llm
  ```

User configuration overrides, encrypted SQLite history (`occi.db`), and rotating logs are stored locally under `%LOCALAPPDATA%\OCCI\`.

---

## 4. Packaging & Building the Offline Windows Installer

1. Make sure all desired models are inside `models\` and `python tools\build_manifest.py` has been run.
2. Build the PyInstaller one-folder bundle (bundles Python 3.11, MSVC runtime DLLs, `models\`, `packs\`, `prompts\`, and `config\`):
   ```powershell
   pyinstaller --noconfirm occi.spec
   ```
   Verify the frozen executable offline check (checks exit code and `%LOCALAPPDATA%\OCCI\logs\occi.log` since GUI builds have `console=False`):
   ```powershell
   $p = Start-Process .\dist\OCCI\OCCI.exe -ArgumentList '--check-only' -Wait -PassThru
   Write-Output "ExitCode=$($p.ExitCode)"
   Get-Content "$env:LOCALAPPDATA\OCCI\logs\occi.log" -Tail 10
   ```
3. Compile the Windows installer using **Inno Setup 6**:
   ```powershell
   "C:\Program Files (x86)\Inno Setup 6\ISCC.exe" /DMyAppVersion=0.2.0 installer\occi.iss
   ```
   To Authenticode-sign the installer and `OCCI.exe` during compilation, configure a Sign Tool named `OCCISign` in Inno Setup 6 (`signtool.exe sign ... $f`) and pass `/DSignToolName=OCCISign`.
   The standalone installer is created at `dist\installer\OCCI-Setup-0.2.0-win64.exe`. When installed, it places OCCI in `Program Files\OCCI`, creates Start Menu and Desktop shortcuts, and installs a Windows Firewall outbound block rule (`OCCI Offline Outbound Block`) for `OCCI.exe` (removed automatically on uninstall).

---

## 5. Measured Performance vs Target Hardware

**Dev PC (`[Measured]`):** `12th Gen Intel(R) Core(TM) i7-12700H` (14 cores / 20 logical), 16 GB RAM, Windows 11 (`reports/2026-12-21_phase3_benchmark_normal.json`, `reports/2026-12-21_phase3_benchmark_lowmem.json`, `reports/2026-12-21_phase3_eval_both_v2.json`).

| Metric | Target (i3 4th gen / 4 GB) | Dev PC `normal` (`Qwen3-1.7B`) | Dev PC `low_memory` (`Qwen3-0.6B`) | Target i3 4 GB Status |
|---|---|---|---|---|
| Card shown latency (P50) | `<= 1,000 ms` EOT-to-card | `2.52 ms` (bench) / `20.62 ms` (WAV replay) `[Measured]` | `2.62 ms` (bench) / `20.94 ms` (WAV replay) `[Measured]` | `[Not measured]` |
| AI reply shown (P50 / P95) | `< 5,000 ms` / `< 8,000 ms` | `5,052.6 ms` / `7,930.8 ms` `[Measured]` | `3,712.7 ms` / `5,938.7 ms` `[Measured]` | `[Not measured]` |
| Peak RAM (benchmark / WAV replay RSS) | `< 1,200 MB` with Zoom | `2,279.9 MB` / `2,334.08 MB` RSS `[Measured]` | `1,081.48 MB` / `1,141.68 MB` RSS (`739.21 MB` USS) `[Measured]` | `[Not measured]` |
| Valid JSON when LLM called | `100%` | `100.0%` (`eval_dev` & `eval_heldout`) `[Measured]` | `100.0%` (`eval_dev` & `eval_heldout`) `[Measured]` | `[Not measured]` |
| 60-minute live call soak | 0 crashes, `<= 10%` RAM growth | `[Not measured]` on current `0.2.0` code | `[Not measured]` on current `0.2.0` code | `[Not measured]` |

---

## 6. Air-Gapped Acceptance Test Guide (Target Core i3 / 4 GB RAM Machine)

Use this procedure on a clean target Windows 10/11 machine (for example an Intel Core i3 4th-gen with 4 GB RAM) to verify true zero-internet operation:

1. **Disconnect all networks before installation:**
   - Disable Wi-Fi, unplug Ethernet, or disable all network adapters in **Control Panel -> Network Connections**.
2. **Install from USB:**
   - Copy `OCCI-Setup-0.2.0-win64.exe` onto a USB drive, plug it into the offline test PC, and run the installer as Administrator.
   - Confirm installation completes without asking for Visual C++ redistributables or internet access.
   - Verify the firewall rule exists in an elevated PowerShell window:
     ```powershell
     netsh advfirewall firewall show rule name="OCCI Offline Outbound Block"
     ```
3. **Run a live or replay session:**
   - Launch **OCCI** from the Desktop or Start Menu shortcut.
   - Enable **Low-memory mode** in **Tools -> Settings...** if testing on a 4 GB RAM machine while Zoom/Teams is running, and verify total RAM shown in OCCI's status row stays under **1.2 GB** (or under **2.0 GB** in normal mode).
   - Start a session (**Start Listening**), speak into the mic and play call audio through speakers/headset, and confirm live transcripts and suggestions appear cleanly.
4. **Verify zero network activity in Windows Resource Monitor:**
   - Press `Win + R`, type `resmon`, and press Enter.
   - Open the **Network** tab -> expand **Processes with Network Activity** and **TCP Connections**.
   - Confirm `OCCI.exe` generates **0 B/sec** sent/received and opens **0 outbound TCP/UDP connections** for the entire session.
5. **Verify privacy and persistence:**
   - Speak a test phrase containing a fake OTP (e.g., `"My OTP is 482910"`) and verify it displays as `[REDACTED_OTP]`.
   - Open **Tools -> Session History...**, confirm the session reloads cleanly, then test one-click **Delete Session** or **Delete All Data...**.
