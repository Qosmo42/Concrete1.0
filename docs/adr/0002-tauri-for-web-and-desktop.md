# 0002. One React codebase for web and desktop via Tauri

- **Status:** Accepted
- **Date:** 2026-12-20

## Context

Apps built from this template should run in the browser and as installable desktop apps, without
maintaining two codebases. Mobile may come later, possibly as a separate native app.

## Decision

Build a single React + TypeScript + Vite app. Ship it as a static website, and wrap the same build
in [Tauri 2](https://v2.tauri.app) for macOS, Windows and Linux.

## Alternatives considered

- **Electron**: mature, but bundles Chromium and Node.js (100 MB+ installers, higher memory use)
  and gives the renderer more power by default.
- **Web only (PWA)**: simplest, but limited OS integration and no real installer.
- **Native per platform**: best fit and feel, but multiplies the work.
- **React Native / Expo with web**: strong on mobile, weaker for desktop and for web-first UI
  libraries.

## Consequences

- Installers are small (a few MB) because they use the system WebView. Rendering can differ
  slightly between WebKit (macOS/Linux) and WebView2 (Windows): test on each.
- Native features are opt-in plugins with explicit permissions (secure by default).
- Building the desktop app needs Rust installed; web-only contributors don't need it.
- The same CSP and security rules apply in both places.
- Tauri 2 can target iOS/Android later, or a separate mobile app can use the same backend.
