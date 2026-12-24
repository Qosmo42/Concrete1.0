# Phosphor LAN

**Offline-first local chat, file sharing, voice, and video for nearby devices.**

Phosphor LAN keeps communication on your local network. It supports browser-tab chat, direct WebRTC connections between devices, and an optional FastAPI/WebSocket LAN Kit for multi-device rooms. It does not require cloud chat servers, external CDNs, or Google Fonts.

## Table of Contents

- [Table of Contents](#table-of-contents)
- [Phosphor LAN](#phosphor-lan)
- [Features](#features)
- [Architecture](#architecture)
- [Project Structure](#project-structure)
- [Getting Started](#getting-started)
  - [Prerequisites](#prerequisites)
  - [Install & Run Locally](#install--run-locally)
  - [Available Scripts](#available-scripts)
- [How To Use Offline (No Internet Needed)](#how-to-use-offline-no-internet-needed)
  - [1. Same Device (Zero Wi-Fi, Zero Internet)](#1-same-device-zero-wi-fi-zero-internet)
  - [2. Two Devices (Laptop + Phone, No Internet)](#2-two-devices-laptop--phone-no-internet)
- [Important Browser & iOS Safari Notes](#important-browser--ios-safari-notes)
- [Slash Commands](#slash-commands)
- [Troubleshooting](#troubleshooting)
- [Privacy & Persistence](#privacy--persistence)
- [How It Was Built](#how-it-was-built)
- [License](#license)

## Features

- **Local tab discovery** - communicate instantly between tabs using `BroadcastChannel`
- **Direct device pairing** - connect with QR codes or manual offer/answer text
- **Peer-to-peer chat** - send messages, typing indicators, and files through WebRTC data channels
- **Voice and video** - use live microphone and camera streams with mute, camera, and call controls
- **Room chat** - export and run the standalone LAN Kit server for multiple devices
- **Offline QR tools** - generate and scan connection QR codes without a third-party service
- **Optional TOTP app lock** - protect the local profile with a browser-native TOTP implementation
- **Desktop app** - build and run as a Windows Tauri application
- **Responsive themes** - Carbon, Emerald, Blue, and Violet palettes with dark and light modes

## Architecture

[![Architecture diagram of dophongduc/phosphor-lan--1-](https://gitdiagram.com/dophongduc/phosphor-lan--1-/diagram.png)](https://gitdiagram.com/dophongduc/phosphor-lan--1-?utm_source=readme&utm_medium=picture)

Phosphor LAN uses a browser-first, server-optional architecture. The React interface is packaged as a static Vite web app or as a Tauri desktop shell, while communication is selected based on where the peers are located.

```mermaid
flowchart LR
    subgraph Hosts["Application Hosts"]
        Browser["Browser / PWA"]
        Desktop["Tauri Desktop Shell"]
    end

    subgraph Core["Phosphor LAN Core"]
        UI["React 19 UI"]
        State["App State & localStorage"]
        Transport["OfflineTransport"]
    end

    subgraph Local["Local Communication"]
        Tabs["BroadcastChannel"]
        P2P["WebRTC Data Channels"]
        Media["WebRTC Audio / Video"]
    end

    subgraph Optional["Optional LAN Kit"]
        HTTP["FastAPI & Static Files"]
        WS["WebSocket Relay"]
        UDP["UDP Discovery"]
    end

    Browser --> UI
    Desktop --> UI
    UI --> State
    UI --> Transport
    Transport --> Tabs
    Transport --> P2P
    Transport --> Media
    Transport --> HTTP
    HTTP --> WS
    HTTP --> UDP
```

### Communication paths

| Path | Transport | Typical use |
|---|---|---|
| Browser tabs on one device | `BroadcastChannel` | Presence, chat, and same-origin tab discovery |
| Nearby devices | Manual-signaling WebRTC data channels | Direct chat and file transfer without a relay |
| Voice and video | WebRTC media tracks plus the Web Audio API | Microphone and camera calls over the LAN |
| Multi-device room | FastAPI HTTP + WebSocket relay | Room chat and LAN-wide discovery |
| Discovery | UDP broadcast on port `54321` | Find LAN Kit hosts on the local subnet |
| Desktop host | Tauri 2 wrapping the Vite app | Native Windows application shell |

### Data and persistence

- User preferences, theme settings, rooms, and optional TOTP configuration are stored in browser `localStorage`.
- In-session messages, peer presence, media streams, and shared files remain in memory.
- The WebRTC and LAN Kit paths send content only across the local network; no cloud chat service or external CDN is required.

## How To Use Offline (No Internet Needed)

### 1. Same Device (Zero Wi-Fi, Zero Internet)

`BroadcastChannel` provides immediate communication between tabs on the same origin.

### 2. Two Devices (Laptop + Phone, No Internet)

WebRTC data channels and media streams connect nearby devices on a local Wi-Fi network or mobile hotspot. The app uses no STUN or TURN servers, so both devices need to be able to reach each other directly.

### Local multi-device rooms

The built-in LAN Kit exports a standalone Python server containing:

- A FastAPI WebSocket relay
- UDP local-network discovery
- A single-file browser chat client
- Basic room and nickname support

Messages and files are handled locally. Browser preferences are stored in `localStorage`; in-session messages and shared files are kept in memory.

## Getting Started

### Prerequisites

- Node.js 18 or newer
- npm
- Python 3.10 or newer for the optional LAN Kit
- Rust and Tauri prerequisites for building the desktop app

### Install & Run Locally

```bash
npm install
```

### Run the web app

```bash
npm run dev
```

Open `http://localhost:3000`.

The development server listens on `0.0.0.0:3000`, allowing nearby devices on the same network to open the app through the host's local IP address.

### Run the desktop app

```bash
npm run tauri:dev
```

### Build the Windows desktop installer

```bash
npm run tauri:build
```

The NSIS installer is generated by Tauri into `src-tauri/target/release/bundle/nsis/`.

## Available Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start the Vite server on port 3000 |
| `npm run build` | Create the production web build in `dist/` |
| `npm run preview` | Preview the production build |
| `npm run lint` | Run TypeScript type checking |
| `npm run clean` | Remove generated `dist/` and `server.js` files |
| `npm run tauri:dev` | Run the Tauri desktop app |
| `npm run tauri:build` | Build the Windows NSIS installer |

## Pairing Devices

### Direct Link

1. Open **Direct Link** on both devices.
2. On the host, generate an offer code and share its QR code or copied text.
3. On the joining device, scan or paste the offer, then generate and share an answer.
4. Paste or scan the answer on the host and complete the connection.

The manual copy/paste flow remains available if the browser does not support camera-based QR scanning.

### LAN Kit

1. Open **LAN Kit** in the app.
2. Export or copy `requirements.txt`, `server.py`, and `static/index.html`.
3. Install the Python dependencies and start the server:

```bash
pip install -r requirements.txt
python server.py
```

4. Open `http://<host-local-ip>:8000` on another device in the same network.

 5.Swift LAN: Place Package.swift, Sources/App/main.swift, and static/index.html in a folder, set $env:LAN_CHAT_IP="<your-local-ip>", and run swift run (first build fetches Vapor once; afterward runs 100% offline).

Check the LAN Kit panel for the exact generated files and startup instructions.

## Important Browser & iOS Safari Notes

Microphone, camera, and QR scanning require browser permission. Browser policy and network setup can affect availability:

- `http://localhost` supports secure-context media APIs on the local computer
- A plain `http://<local-ip>:3000` address may work for chat but may block media and camera APIs
- For phone or LAN access, use HTTPS or run the app from a trusted local HTTPS setup
- iOS Safari may not support `BarcodeDetector`; the manual pairing fields provide the fallback
- Both devices may need to disable AP/client isolation and connect to the same subnet

## Slash Commands

| Command | Action |
|---|---|
| `/help` | List available commands |
| `/nick <name>` | Change the display nickname |
| `/room <name>` | Create or join a room |
| `/who` | List nearby peers |
| `/msg <nick> <text>` | Send a direct message |
| `/voice` | Join or leave voice chat |
| `/mute` | Mute or unmute the microphone |
| `/theme <palette>` | Choose `carbon`, `emerald`, `blue`, or `violet` |
| `/mode` | Toggle dark and light mode |
| `/clear` | Clear the current channel |
| `/export` | Open the LAN Kit panel |

## Project Structure

```text
.
├── index.html
├── package.json
├── vite.config.ts
├── src/
│   ├── App.tsx
│   ├── main.tsx
│   ├── index.css
│   ├── types.ts
│   ├── components/
│   │   ├── DirectLinkView.tsx
│   │   ├── LanKitView.tsx
│   │   ├── VideoCallStage.tsx
│   │   ├── VoiceBar.tsx
│   │   └── ...
│   └── lib/
│       ├── lanKit.ts
│       ├── localTransport.ts
│       ├── qrcode.ts
│       └── totp.ts
└── src-tauri/
    ├── tauri.conf.json
    ├── Cargo.toml
    └── src/
```

## Privacy & Persistence

- No remote message server is required
- No analytics or tracking scripts are included
- No external CDN or font requests are required
- Shared content is not uploaded to a cloud service
- Local preferences are stored in browser `localStorage`
- Session messages and files are held in memory

## Troubleshooting

### Firewall prompts

Allow the Vite server or exported Python server through the local/private network firewall when prompted.

### Devices cannot pair

- Confirm that both devices are on the same Wi-Fi or hotspot
- Disable client/AP isolation if it is enabled by the router or hotspot
- Check firewall rules on both devices
- Confirm that the browser has camera permission for QR scanning

### Camera or microphone does not open

Use `localhost` or HTTPS. A LAN IP address may not provide the secure browser context required for media APIs.

### Calling does not connect

WebRTC without STUN or TURN works best on a shared local subnet. Public or heavily restricted Wi-Fi networks may block peer-to-peer traffic.

## How It Was Built

This project was designed, built, and iterated on in **Google AI Studio Build** using **Gemini**, with AI-assisted coding and iterative testing. It evolved from an offline CRT chat concept into a Carbon-style interface with P2P voice, video, QR pairing, and optional offline 2FA.

**Core Stack & Browser APIs:**

- **Frontend:** React 19, TypeScript, Vite, and Tailwind CSS v4
- **Desktop:** Tauri 2 for the Windows native application shell
- **Local browser transport:** `BroadcastChannel` for same-device tab communication
- **Device transport:** WebRTC `RTCPeerConnection` and data channels with no STUN or TURN servers
- **Media:** `navigator.mediaDevices.getUserMedia`, Web Audio API, and live audio/video streams
- **QR:** A self-contained Canvas QR encoder and optional browser `BarcodeDetector` scanner
- **Security:** Web Crypto API for native HMAC-SHA1 TOTP app locking
- **Optional LAN server:** 
Python LAN: Python, FastAPI, WebSockets, UDP broadcast discovery.
Swift LAN: Swift 5.9+, Vapor 4, WebSockets, Swift Concurrency (actor)

## Contributing

Contributions are welcome. Before submitting a pull request:

1. Fork the repository
2. Create a focused feature branch
3. Run `npm run lint`
4. Run `npm run build`
5. Describe the network, browser, or desktop behavior covered by the change

## License

  GNU GENERAL PUBLIC LICENSE
  Version 3, 29 June 2007
