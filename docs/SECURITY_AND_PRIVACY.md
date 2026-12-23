# Security & Privacy

Cinnabar Studio is built on a simple promise: **your novel belongs solely to you.**

## Core Guarantees
- **100% Local-First & Offline-First:** Every manuscript, lore card, timeline, map, and canvas is stored as plain files inside a folder you choose on your own disk.
- **Zero Cloud & Zero Accounts:** No sign-in, no remote database, no server sync.
- **Zero Telemetry:** No analytics SDKs, no crash beacons, no tracking pixels.
- **Zero AI:** No LLM integrations, no API keys, no prose sent anywhere.

## Desktop Hardening (Tauri v2 + Rust)
- **Least-Privilege Capabilities:** `src-tauri/capabilities/default.json` grants only explicit scoped permissions (`core:default`, `dialog:allow-open`, `dialog:allow-save`, `updater:default`, `process:allow-restart`, and window chrome controls). No `fs:allow-all`.
- **Vault-Scoped Path Guard:** Every Rust filesystem command canonicalizes paths, rejects `..` traversal, rejects drive/root escapes, and blocks writes to OS system directories (`C:\Windows`, `C:\Program Files`, `/etc`, `/usr`, etc.).
- **Atomic File Writes:** All saves write to a sibling `.cinnabar-tmp` file, flush via `sync_all()`, and atomically rename into place to prevent corruption during crashes or power loss.
- **Signed Auto-Updater:** Updates are verified with Tauri's public-key signature (`latest.json` + `.sig` files) from GitHub Releases. If you are offline, update checks fail silently.

## Reporting Issues
Please open an issue at [github.com/Istiak-ahamed/Cinnabar/issues](https://github.com/Istiak-ahamed/Cinnabar/issues).
