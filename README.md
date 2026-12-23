# SENTINEL – Windows File Security Assistant

SENTINEL is a Windows desktop prototype that provides a graphical interface for scanning files with Microsoft Defender, monitoring a selected folder (Downloads by default), recording scan history, and managing a quarantine folder.

## Important security limitations

- **No scanner can guarantee that a file is 100% safe.** A clean result means only that the configured scanner did not report a detection.
- SENTINEL delegates malware detection to Microsoft Defender. It is not a replacement for Defender or a certified antivirus product.
- Monitoring is event-based and scans newly created or changed files after they appear in the watched folder. It does **not** intercept a browser download before it is saved, nor does it protect every location on the PC.
- Automatic quarantine is deliberately disabled. Review Defender's result and use Microsoft Defender's own remediation workflow for confirmed threats.
- Do not open suspicious files to test them. Use harmless test files and the built-in Windows Security interface.

## Features

- Scan an individual file using Microsoft Defender's command-line scanner (`MpCmdRun.exe`).
- Monitor a chosen folder (Downloads by default) for newly created or modified files.
- Calculate SHA-256 hashes and maintain a local SQLite scan history.
- Display scan status and log events.
- Open the quarantine directory. The app does not silently move or delete files.

## Requirements

- Windows 10/11
- Python 3.10+
- Microsoft Defender Antivirus enabled and up to date
- Internet access for Defender security intelligence updates (when updating signatures)

## Setup (PowerShell)

```powershell
cd path\to\SENTINEL
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
python main.py
```

If PowerShell blocks activation, run the app with the venv interpreter directly:

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe main.py
```

## How to use

1. Start SENTINEL.
2. Choose **Scan a file** to scan one file with Microsoft Defender.
3. Start folder monitoring to watch Downloads or another folder.
4. Review scan history and Defender notifications in Windows Security.
5. If Defender reports a threat, follow the remediation instructions in Windows Security.

## Defender scanner lookup

SENTINEL tries to locate `MpCmdRun.exe` in common Windows Defender platform locations. If it cannot find it, open Windows Security and verify Microsoft Defender Antivirus is available and enabled. On managed or third-party-antivirus systems, Defender command-line scanning may be unavailable.

## Project structure

```text
SENTINEL/
├── main.py
├── requirements.txt
├── app/
│   ├── database.py
│   └── monitor.py
├── core/
│   ├── defender_engine.py
│   ├── file_validator.py
│   └── hash_engine.py
├── ui/
│   └── main_window.py
├── logs/
└── quarantine/
```

## Current scope / future work

This is a local academic prototype. A production-grade endpoint security product would require signed installers, service isolation, robust event handling, tamper protection, extensive testing, false-positive handling, secure update mechanisms, and independent security review.
