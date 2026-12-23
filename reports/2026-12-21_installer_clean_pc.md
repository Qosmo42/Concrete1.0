# P5.1 — Frozen PyInstaller Bundle & Clean-PC Installer Verification

**Date:** 2026-12-21
**Branch:** `phase-5-release-engineering`
**Developer PC Specs:** `12th Gen Intel(R) Core(TM) i7-12700H` (14 cores / 20 logical), `16788791296` bytes (~15.64 GiB / 16 GB) RAM, `Microsoft Windows 11 Home Single Language (10.0.26300)`.

---

## 1. PyInstaller Bundle Verification (`[Measured]`)

Command executed:
```powershell
.\.venv\Scripts\pyinstaller.exe --noconfirm --clean occi.spec
```

Results observed on `dist\OCCI\`:
- **Executable built:** `c:\OCCI\dist\OCCI\OCCI.exe` (single-sourced version `0.2.0`).
- **Total folder size (`Get-ChildItem dist\OCCI -Recurse -File`):** `1,932,979,277` bytes (`1,843.43 MB`, including bundled models: Qwen3-1.7B, Qwen3-0.6B, Silero VAD, Vosk English-India, Vosk Hindi).
- **Bundled third-party licences (`dist\OCCI\_internal\licenses\`):** `48` licence/notice files present.
- **Dev/test module leakage scan (`tools`, `tests`, `pytest`, `mypy`, `ruff`, `black`, `bandit`, `pip_audit`, `radon` inside `dist\OCCI\_internal\`):** `0` leaked directories/modules.
- **Frozen manifest & offline guard self-check:**
  - Command: `Start-Process -FilePath 'c:\OCCI\dist\OCCI\OCCI.exe' -ArgumentList '--check-only' -Wait -PassThru`
  - Exit code: `0`
  - Observed log (`%LOCALAPPDATA%\OCCI\logs\occi.log`):
    - `Offline guard installed (allow_loopback=False)`
    - `Starting OCCI from C:\OCCI\dist\OCCI\_internal`
    - `Detected 15.64 GB RAM; using profile 'normal'.`
    - `Windows Firewall outbound block rule missing; Python offline guard active` (expected until installed via `occi.iss`, which creates the outbound firewall block rule)
    - `Verified 31 model file(s) from manifest (hashed=16, cached/skipped=15, full=False).`

---

## 2. Inno Setup 6 & Authenticode Status (`[Not measured]` on this host)

- `C:\Program Files (x86)\Inno Setup 6\ISCC.exe`: **Not installed** on developer PC (`ISCC=False`). Therefore `dist\installer\OCCI-Setup-0.2.0-win64.exe` could not be compiled on this machine.
- `signtool.exe` / Authenticode certificate: **Not present** on developer PC (`signtool=False`). `installer/occi.iss` now includes an optional `#ifdef SignToolName` `SignTool=` directive so signed CI or release builds require no script edits.
- **Low-memory / slim installer note:** Because both Qwen3 GGUF models + both Vosk models are currently bundled under `models/`, the raw folder is `1,843.43 MB` (~`1.80 GiB`). For distribution targeting 4 GB i3 PCs, building from a single-LLM `models/` set (or excluding `Qwen3-1.7B`) reduces bundle size by ~`1.1 GB`.

---

## 3. Clean Offline Windows VM & Self-Signed Code Signing Commands

Run these steps once **Inno Setup 6** (and optionally Windows SDK `signtool.exe`) are installed:

### A. Compile (unsigned or with Authenticode cert)

```powershell
# Unsigned installer:
& "C:\Program Files (x86)\Inno Setup 6\ISCC.exe" /DMyAppVersion=0.2.0 installer\occi.iss

# Optional: configure SignTool in Inno Setup IDE (Tools -> Configure Sign Tools) named "OCCISign":
# signtool.exe sign /f <path-to-pfx> /p <password> /fd sha256 /tr http://timestamp.digicert.com /td sha256 $f
# Note: Use a real CA-issued code-signing certificate for release; for local VM testing only,
# create a self-signed test cert via New-SelfSignedCertificate -Type CodeSigningCert.
& "C:\Program Files (x86)\Inno Setup 6\ISCC.exe" /DMyAppVersion=0.2.0 /DSignToolName=OCCISign installer\occi.iss
```

### B. Air-Gapped Clean VM Acceptance Checklist (`[Not measured]` — requires fresh Windows 10/11 VM)

1. Boot a clean Windows 10 22H2 / Windows 11 VM with the network adapter **disabled**.
2. Copy `dist\installer\OCCI-Setup-0.2.0-win64.exe` over offline media (USB / shared ISO) and run it (UAC Admin required to add the firewall rule).
3. Verify the outbound Windows Firewall rule `OCCI Offline Outbound Block` exists for `C:\Program Files\OCCI\OCCI.exe` (`netsh advfirewall firewall show rule name="OCCI Offline Outbound Block"`).
4. Launch `OCCI.exe`: verify startup under 5 s, **Help -> About and licences** displays `0.2.0` + `48` licences, and `Verified ... model file(s)` passes cleanly.
5. Verify in Windows **Resource Monitor -> Network** that `OCCI.exe` produces **0** TCP/UDP bytes sent/received while running a full session.
6. Verify **Delete all data** clears DPAPI DB rows + memory cache and run the uninstaller; verify `netsh advfirewall firewall show rule name="OCCI Offline Outbound Block"` reports no rules matching the criteria afterwards.
