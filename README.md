<div align="center">
  <img src="./assets/banner.jpg" alt="Launch Shield Pro — Starlake" width="100%" />

  # 🛡️ Launch Shield Pro (`launch-shield-pro`)

  **Audit before you ship.**  
  Defensive **27-point pre-launch security auditor** for AI-built web apps, codebases, `.zip` archives, static `.apk` configs, and authorized websites you own — zero mandatory dependencies, pure Python 3 stdlib, dark-mode Arabic Web UI (`127.0.0.1:8844`), and clean formatted **`ثغرات.txt`** reports.

  [English](./README.md) • [العربية](./README.ar.md)

  ![Zero Dependencies](https://img.shields.io/badge/deps-zero_mandatory-10b981?style=for-the-badge)
  ![Python](https://img.shields.io/badge/Python-3.9%2B-060a0f?style=for-the-badge&logo=python&logoColor=22d3ee)
  ![Web UI](https://img.shields.io/badge/Web_UI-127.0.0.1%3A8844-22d3ee?style=for-the-badge)
  ![License](https://img.shields.io/badge/License-MIT-060a0f?style=for-the-badge)
</div>

---

## ✨ Features

- **27-Point Pre-Launch Security Checklist** — Covers Auth, API Keys, DB permissions, HTTPS, Password Hashing, Input Validation, XSS, Logging, Admin route protection, Parameterized SQL, `.env`, Rate Limiting, CORS, Security Headers, Cookies, CSRF, Reset Links, File Uploads, Server-Side Pricing, DEBUG off, Dependencies, Unused Packages, Exposed Files, Git History, Key Rotation, Full Review, and Verified Report.
- **Static Scanner (`scan`)** — Scans files, folders, `.zip`, and static `.apk` configs/manifests without executing anything.
- **Read-Only URL Header Self-Check (`url`)** — Verifies HTTPS, HSTS, CSP, `X-Frame-Options`, `X-Content-Type-Options`, CORS, cookies, and accidental public file exposure on sites you own.
- **Formatted Arabic Report (`ثغرات.txt`)** — Clean sections separated by `___` lines with Severity, Location, Evidence, and Remediation.
- **Dark-Mode Web UI (`127.0.0.1:8844`)** — Run audits and download `ثغرات.txt` in one tap.

---

## 🏗️ Architecture

![Launch Shield Pro Architecture](./assets/architecture.jpg)

---

## 🖥️ Dashboard Preview

![Launch Shield Pro Preview](./assets/preview.jpg)

---

## 🚀 Quick Start

```bash
git clone https://github.com/mrxmrx-gsheu3/launch-shield-pro.git
cd launch-shield-pro
bash install.sh

# 27-point checklist
python3 scripts/shield_audit.py checklist

# Static scan (folder, file, .zip, or .apk)
python3 scripts/shield_audit.py scan ./my-app --out-txt ثغرات.txt

# Read-only header self-check on a site you own
python3 scripts/shield_audit.py url https://your-own-app.com --out-txt ثغرات.txt

# Launch Web UI (http://127.0.0.1:8844)
bash termux_run.sh
```

---

## 🛡️ Authorized Defensive Use Only

Use **Launch Shield Pro** strictly on codebases, archives, APKs, and websites you own or are explicitly authorized to audit.

---

## 📄 License

MIT License — **© 2026 Starlake (`mrxmrx-gsheu3`). All rights reserved.**
