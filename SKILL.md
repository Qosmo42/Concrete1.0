---
name: launch-shield-pro
description: Defensive 27-point pre-launch security auditor for AI-built web apps, codebases, .zip archives, static .apk configs, and authorized owned URLs across Claude Code, Gemini CLI, Cursor, Windsurf, Codex, Copilot, Ollama & Termux. Detects exposed secrets, DEBUG flags, CORS wildcards, SQL/XSS sinks, missing HTTPS/CSP/HSTS headers, and exports a clean Arabic `ثغرات.txt` report with `___` dividers.
---

# Launch Shield Pro (`launch-shield-pro`)

> **Audit before you ship.** Defensive, source-first pre-launch security suite built around the **27-point web/app security checklist**, pure Python 3 stdlib (zero mandatory dependencies), and a dark-mode Arabic Web UI (`http://127.0.0.1:8844`).

> **Scope & Authorization:** Use strictly on **your own codebases, archives, APKs, or websites you own / are explicitly authorized to audit**. This skill performs non-destructive static checks and read-only HTTP header checks only (no brute-forcing, no port scanning, no exploitation).

## Mode 1 — Local / CLI / Termux

```bash
# View the 27-point pre-launch security checklist
python3 scripts/shield_audit.py checklist

# Static scan of a file, folder, .zip, or .apk -> saves formatted Arabic ثغرات.txt
python3 scripts/shield_audit.py scan ./my-app --out-txt ثغرات.txt

# Read-only HTTPS header & accidental exposure self-check on a site you own
python3 scripts/shield_audit.py url https://your-own-app.com --out-txt ثغرات.txt

# Launch dark-mode Arabic Web UI (http://127.0.0.1:8844)
bash termux_run.sh
```

## Mode 2 — Cloud Chat Fallback (All AI Models)

When local shell execution is unavailable:
1. Review any pasted code, config, manifest, or HTTP response headers against the **27-point checklist** in order.
2. Output every finding in the structured **`ثغرات.txt`** format separated by `___` lines (`ملاحظة رقم #N [Severity]`, `العنوان`, `المكان`, `الدليل`, `الإصلاح المقترح`).
3. Never claim live network requests or binary scans ran inside a sandboxed cloud chat without real tool output.

---

*Copyright (c) 2026 Starlake (`mrxmrx-gsheu3`) — MIT License.*
