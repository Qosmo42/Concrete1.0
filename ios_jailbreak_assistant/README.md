# iOS Legacy Jailbreak Assistant

A clean, lightweight, desktop-friendly **Streamlit** web application designed to help users identify legacy Apple iPhone hardware, verify exact iOS version jailbreak compatibility, review established tool requirements and limitations, and follow safe backup and recovery practices.

> **Educational & Security Notice:** This application is strictly an informational and compatibility-verification assistant. It never modifies connected devices and never bypasses passcodes, Activation Lock, Trust prompts, or Apple security protections.

---

## Supported iPhone Models

| Model | Chipset | Architecture | Official iOS Range |
| :--- | :--- | :--- | :--- |
| **iPhone 5** | Apple A6 | 32-bit (`armv7s`) | iOS 6.0 – 10.3.4 |
| **iPhone 5s** | Apple A7 | 64-bit (`arm64`) | iOS 7.0 – 12.5.8 |
| **iPhone 6** | Apple A8 | 64-bit (`arm64`) | iOS 8.0 – 12.5.8 |
| **iPhone 6s** | Apple A9 | 64-bit (`arm64`) | iOS 9.0 – 15.8.8 |

---

## Features

- **Main Dashboard (`pages/dashboard.py`):** Overview of supported iPhone models, quick compatibility checker, current iOS version context, jailbreak summary table, important warnings, and quick troubleshooting tips.
- **Device Compatibility Checker (`pages/compatibility.py`):** Validates device model and exact iOS version against `database/compatibility.json` and classifies results strictly as **Supported**, **Not Supported**, or **Unknown / Needs Verification** (never assuming compatibility solely from the iPhone model).
- **Device Connection (`pages/device_detection.py`):** Optional read-only USB scanner powered by `pyusb` and `libusb-package` to detect connected Apple devices (`0x05AC`) in Normal, Recovery, or DFU mode.
- **Jailbreak Information (`pages/jailbreak_information.py`):** Educational catalog covering `checkra1n`, `palera1n` (including why it does not apply to iPhone 5/5s/6), `Dopamine`, `Amethyst`, `Socket`, and legacy 32-bit/64-bit resources such as `Legacy iOS Kit`.
- **Guides & Recovery (`pages/guides.py`):** Warning-gated step-by-step preparation checklist, encrypted local backup guide, recovery/DFU exit instructions, and troubleshooting.
- **Settings (`pages/settings.py`):** Light theme customization, application & library version table, cache clearing, and attribution.

---

## Project Structure

```text
ios_jailbreak_assistant/
│
├── app.py
├── requirements.txt
├── README.md
│
├── pages/
│   ├── dashboard.py
│   ├── compatibility.py
│   ├── device_detection.py
│   ├── jailbreak_information.py
│   ├── guides.py
│   └── settings.py
│
├── database/
│   └── compatibility.json
│
├── utils/
│   ├── device_checker.py
│   ├── compatibility_checker.py
│   └── usb_detector.py
│
└── assets/
    └── logo.png
```

---

## Installation Guide

### Prerequisites

- **Python 3.11 or newer** installed and added to your system `PATH` (verify via `python --version`)
- Internet access during initial dependency installation
- *(Optional for USB detection on Windows)* **Apple Devices** app or **iTunes** installed so Windows has the standard Apple Mobile Device USB Driver

### Step 1: Open the Project Folder

```powershell
cd "path\to\ios_jailbreak_assistant"
```

### Step 2: Create a Virtual Environment (Recommended)

```powershell
python -m venv .venv
```

Activate the virtual environment:

- **Windows (PowerShell):**
  ```powershell
  .\.venv\Scripts\Activate.ps1
  ```
  *(If PowerShell blocks script execution, run `Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass` first, or use Command Prompt below.)*

- **Windows (Command Prompt):**
  ```bat
  .venv\Scripts\activate.bat
  ```

- **macOS / Linux:**
  ```bash
  source .venv/bin/activate
  ```

### Step 3: Install Dependencies

```powershell
pip install --upgrade pip
pip install -r requirements.txt
```

Libraries installed from `requirements.txt`:
- `streamlit`
- `pandas`
- `requests`
- `packaging`
- `pyusb`
- `libusb-package`
- `Pillow`

---

## Windows Launch Instructions

1. Open **Windows PowerShell** or **Command Prompt**.
2. Navigate to the `ios_jailbreak_assistant` directory:
   ```powershell
   cd "C:\Users\<YourUsername>\Desktop\iphone unlocker\ios_jailbreak_assistant"
   ```
3. Activate your virtual environment (if created):
   ```powershell
   .\.venv\Scripts\Activate.ps1
   ```
4. Start the Streamlit web application:
   ```powershell
   streamlit run app.py
   ```
   *(Or if `streamlit` is not directly on PATH, run `python -m streamlit run app.py`.)*
5. Your default web browser will open automatically at:
   ```text
   http://localhost:8501
   ```
6. To stop the application, return to the terminal window and press `Ctrl + C`.

---

## Troubleshooting Launch & USB Detection on Windows

- **PowerShell activation error (`UnauthorizedAccess`):** Run `Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass` before `.\.venv\Scripts\Activate.ps1`, or run `.\.venv\Scripts\python.exe -m streamlit run app.py` directly without activating.
- **Port 8501 already in use:** Run `python -m streamlit run app.py --server.port 8502`.
- **USB Detection shows no Apple device:** Ensure you are using an MFi/original USB-A to Lightning cable connected directly to a PC USB port, unlock the iPhone and tap **Trust**, and verify Apple Devices or iTunes is installed.
- **Compatibility Data Sources:** All device and tool entries in `database/compatibility.json` reference established community documentation at [ios.cfw.guide](https://ios.cfw.guide/), [checkra.in](https://checkra.in/), [palera.in](https://palera.in/), [appledb.dev](https://appledb.dev/), and [Legacy iOS Kit](https://github.com/LukeZGD/Legacy-iOS-Kit).
