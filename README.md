# BugSnap QA

[![CI](https://github.com/JulianAscenzi/bugsnap-qa/actions/workflows/ci.yml/badge.svg)](https://github.com/JulianAscenzi/bugsnap-qa/actions/workflows/ci.yml)
![Manifest V3](https://img.shields.io/badge/Manifest-V3-38bdf8)
![TypeScript](https://img.shields.io/badge/TypeScript-Strict-3178c6)
![License: MIT](https://img.shields.io/badge/License-MIT-22c55e)

Least-privilege browser extension (Manifest V3) for QA and Frontend teams to capture user reproduction steps, console errors, failed `fetch`/`XHR` requests, and a tab screenshot—then export sanitized **Markdown**, **JSON**, or **Playwright** test drafts in one click.

![BugSnap QA Demo](./assets/bugsnap-demo.gif)

## Why BugSnap QA?

Bug reports often lack reproduction steps, failing API payloads, or environment details. BugSnap QA runs **100% locally** inside the browser and turns the last user interactions into a structured, sanitized report ready to paste into GitHub Issues, Jira, Slack, or a Playwright test suite.

## Features

- **On-demand recording:** Activates only when you click **Record Tab** (`activeTab` + `scripting`, zero `<all_urls>` host permissions).
- **Context capture:** Records clicks, `window.error` events, and failed `fetch`/`XHR` requests (`status >= 400` or network failures) with latency in milliseconds.
- **Screenshot & exports:** Captures the visible tab (`chrome.tabs.captureVisibleTab`) and exports:
  - **Markdown** issue report
  - **Playwright** starter test (`@playwright/test`)
  - **JSON** full report download
- **100% local & sanitized:** No telemetry, analytics, or external servers.

## Architecture

```mermaid
flowchart LR
  Page["Web Page (MAIN World)\npageHook.ts: fetch / XHR"] -->|"window.postMessage"| Content["Content Script (ISOLATED)\ncontent/index.ts: DOM + window.error"]
  Content -->|"chrome.runtime.sendMessage"| BG["Service Worker\nbackground/index.ts: schema check + sanitizer"]
  BG -->|"chrome.storage.local"| Store["Local Session Store\n(max 30 entries)"]
  Popup["Popup UI\npopup/main.ts"] -->|"GET_SESSION_DATA / captureVisibleTab"| BG
  Popup -->|"Markdown / Playwright / JSON"| Export["Team-Ready Output"]
```

```text
src/
├── background/index.ts   # MV3 service worker (message validation + chrome.storage.local)
├── content/index.ts      # Isolated-world listener (DOM clicks, window.error, postMessage bridge)
├── injected/pageHook.ts  # MAIN-world fetch/XHR hook injected on demand
├── core/
│   ├── formatter.ts      # Markdown, Playwright, and JSON report formatters
│   └── sanitizer.ts      # URL/text redaction and runtime message schema validation
├── popup/                # Extension popup UI
└── types/bugReport.ts    # Shared TypeScript interfaces
```

## Security & Privacy Model

| Control | Implementation |
| --- | --- |
| **Least-privilege permissions** | Uses only `activeTab`, `scripting`, and `storage`; explicit `content_security_policy` (`script-src 'self'; object-src 'self';`). |
| **PII & secret redaction** | Sensitive inputs (`password`, `hidden`, `cc-*`), URL credentials, sensitive query params (`token`, `apiKey`, `secret`, `password`, etc.), emails, Bearer tokens, and JWTs are redacted before storage. |
| **Cross-world validation** | Validates `event.source === window` and strict runtime message schemas before persisting to `chrome.storage.local`. |
| **XSS prevention** | Popup renders report previews via `textContent` and validates `data:image/png;base64,` prefixes before rendering screenshots. |

## Load in Chrome / Edge

1. Run `npm install && npm run build`.
2. Open `chrome://extensions` (or `edge://extensions`) and enable **Developer mode**.
3. Click **Load unpacked** and select the `dist/` directory.

## Development

```bash
npm install
npm run typecheck
npm run lint
npm test
npm run build
```

## License

[MIT](./LICENSE) — Julián Ascenzi
