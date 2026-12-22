# Nexus — Your Local Windows AI Automation Assistant

A **100% local & offline** AI automation assistant for Windows powered by **Ollama**, featuring both a **Rich Terminal CLI** and a **Real-time Web Dashboard**.

## Capabilities
- **File Management & Batch Sorting**: List, read, write, move, copy, delete, search, and auto-organize folders (e.g., Downloads) by file type.
- **PowerShell & System Maintenance**: Run PowerShell commands, monitor CPU/RAM/disk/processes, terminate processes, and schedule recurring Windows Tasks (`schtasks`).
- **Desktop UI & App Control**: Launch Windows apps/files, list & focus open windows, capture screenshots, click, type, and trigger hotkeys.
- **Browser & Web Automation**: Navigate URLs, extract page text/links, fill & submit web forms, and take full-page screenshots via Playwright.
- **Coding & Git Workflows**: Inspect `git status` & `diff`, search codebases, run tests/linters, commit, and push.
- **Email & Messaging**: Read recent emails (IMAP), send emails (SMTP), trigger Windows desktop notifications, and post to webhooks.
- **Safety Guardrails**: Read-only tools run automatically; sensitive actions (PowerShell, delete, email, UI input, git commit) prompt for your approval in the CLI or Web Dashboard modal. Dangerous patterns (e.g., `format`, `diskpart`) are blocked.

## Windows Setup

1. **Install Prerequisites**:
   - [Python 3.10+](https://www.python.org/downloads/) (check **"Add Python to PATH"**)
   - [Ollama for Windows](https://ollama.com/download)
2. **Pull a tool-capable local model** in PowerShell:
   ```powershell
   ollama pull qwen2.5:7b
   ```
   *(Other great options: `qwen2.5:14b`, `llama3.1:8b`, `mistral-nemo` — update `model:` in `config.yaml` if you change it.)*
3. **Run Setup**:
   Double-click `setup.bat` (or run `.\setup.bat` in PowerShell).
4. **Optional Email/Webhook Config**:
   Edit `.env` (copied from `.env.example`) with your IMAP/SMTP app password or webhook URL.

## Running the Assistant

- **Web Dashboard**: Double-click `start_web.bat` (opens `http://127.0.0.1:8765`).
- **Terminal CLI**: Double-click `start_cli.bat`.
