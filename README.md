# Sonoff Zigbee Local Home Automation (Windows 10 Native)

A **100% local, zero-cloud, zero-Docker, zero-VM** home automation stack designed to run natively on **Windows 10** with your **Sonoff Zigbee 3.0 USB Dongle** (`ZBDongle-P` or `ZBDongle-E`), PIR motion sensors, Zigbee lights/relays, and smart plugs.

## What's Included

- **Embedded Local MQTT Broker** (`src/mqtt-broker.js` via `aedes` on `127.0.0.1:1883`) — no need to install Mosquitto separately.
- **Native Zigbee2MQTT Setup & Auto-Detector** (`scripts/setup-windows.ps1` + `scripts/detect-dongle.ps1`) — automatically detects your Sonoff dongle's `COM` port and adapter (`zstack` for `ZBDongle-P`, `ember` for `ZBDongle-E`).
- **Offline Automation Engine** (`src/automation-engine.js`) supporting:
  - **PIR Motion → Light/Plug** with offline sunrise/sunset night-only mode (`suncalc`), PIR dim/low-light filtering, brightness control, and auto-off reset timers.
  - **Smart Plug Schedules** using fixed times (`23:00`) or local sun offsets (`sunset-15`, `sunrise+10`).
  - **Idle Power Auto-Off** for power-monitoring smart plugs (shut off after watts stay below a threshold).
- **Local Web Dashboard** (`http://localhost:3000`) with live device controls, router-targeted pairing, rule builder, and real-time event log — alongside the full **Zigbee2MQTT Mesh Map & Binding UI** (`http://localhost:8080`).
- **Built-in Simulator** (`npm run simulate`) so you can test automations before pairing physical devices.

---

## Quick Start on Windows 10

### Prerequisites
1. **Node.js 20+ (LTS)** — `winget install OpenJS.NodeJS.LTS`
2. **Git for Windows** — `winget install Git.Git`
3. Plug your **Sonoff Zigbee USB Dongle** into a **USB 2.0 extension cable** (away from USB 3.0 ports and your Wi-Fi router).

### 1. Run One-Time Setup
Double-click **`setup.bat`** (or run in PowerShell):
```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\setup-windows.ps1
```
This will:
- Install dependencies for the local controller & embedded MQTT broker
- Clone and build **Zigbee2MQTT** natively in `./zigbee2mqtt`
- Auto-detect your Sonoff dongle's `COM` port & chip (`ZBDongle-P` vs `ZBDongle-E`)
- Generate `zigbee2mqtt/data/configuration.yaml` on Zigbee **Channel 25**

### 2. Start Everything
Double-click **`start.bat`** (or run `.\start.ps1`).
- **Automation Dashboard:** `http://localhost:3000`
- **Zigbee2MQTT Mesh Map & Device Settings:** `http://localhost:8080`

### 3. Pair Devices in the Right Order (Strong Multi-Room Mesh)
1. **Smart Plugs & Mains Lights FIRST:** Click **Pair Devices (2m)** in the dashboard, then hold the pairing button on your smart plugs (`S26R2ZB`, `S31 Lite ZB`, `S60ZBTPF`) and mains lights/neutral relays (`ZBMINIR2`, bulbs) closest to your PC, working outward room by room.
   > *Note: No-neutral relays like `ZBMINI-L2` are end-devices, not routers. Use smart plugs across rooms as your mesh backbone.*
2. **PIR Motion Sensors LAST:** Select the nearest smart plug in the **"Pair via Router"** dropdown, click **Pair Devices**, and hold the reset button on your PIR (`SNZB-03` / `SNZB-03P`) for ~5 seconds **in the room where it will be mounted**.
3. **Rename & Automate:** Rename devices cleanly in Zigbee2MQTT (`http://localhost:8080`), then create or edit rules right in `http://localhost:3000` (saved in `config/automations.json`).

---

## Testing Without Hardware (Simulator Mode)

```powershell
npm run simulate
```
Open `http://localhost:3000` and click **Simulate PIR Motion** / **Clear PIR Motion** / **Set Desk Plug 2W (Idle)** to watch the automation engine and live dashboard in action.

---

## Windows 10 Tips & Troubleshooting

- **Dongle not detected in `detect-dongle.ps1`:** Open **Device Manager → Ports (COM & LPT)**. If the dongle shows an exclamation mark, install the USB-UART driver:
  - `ZBDongle-P` (CP2102N): Silicon Labs CP210x VCP Driver
  - `ZBDongle-E` (CH9102): WCH CH343/CH9102 Windows Driver
- **`ZBDongle-E` fails to start with `ember`:** Older factory firmware on `ZBDongle-E` uses `ezsp`. Open `zigbee2mqtt/data/configuration.yaml`, change `adapter: ember` to `adapter: ezsp`, and restart `start.bat`.
- **Keep automations running 24/7:** In Windows 10 **Control Panel → Power Options**, set **Put the computer to sleep** to **Never** (you can still turn off the monitor).
- **Update your city/coordinates for accurate sunset/sunrise:** Edit `config/settings.json` (`location.latitude` and `location.longitude`).
