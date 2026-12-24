# Atlas Recall

A responsive, 100% offline-capable world map spaced repetition app for learning all **197 countries** (193 UN member states + Vatican City, Palestine, Kosovo, and Taiwan) and **50 inhabited territories** (**247 total places**).

Built with React, TypeScript, Tailwind CSS, `d3-geo` + `topojson-client` (`world-atlas/countries-50m.json`), `ts-fsrs`, Vite PWA, and **Capacitor** for Android.

## Live App & Android APK

- **Web App (Netlify):** https://atlas-recall-6unb.netlify.app
- **Android APK:** Download `AtlasRecall-android.apk` from the [GitHub Releases](../../releases/latest) page (automatically built by GitHub Actions on every push to `main`).

## Features

- **Interactive Vector World Map:** Smooth pan and zoom up to 55× with inverse-scaled borders and clickable dot markers for microstates and small island territories.
- **Two Quiz Modes:**
  - **Read & Tap:** Displays a place name; tap a country on the map (yellow) and confirm.
  - **Name It:** Highlights a place on the map with 4 geographically plausible choices (keys `1`–`4` supported on desktop).
- **Daily FSRS Queue & By Continent Mode:**
  - Authentic **FSRS** scheduling (`ts-fsrs`) with configurable daily new-place goal (default `5/day`, `0` pauses new places) and learning order (**population** or **area**).
  - Live countdown timer to your next scheduled review when the daily queue finishes.
  - **By Continent** mode for drilling all countries (or countries + territories) in Africa, Asia, Europe, North America, South America, or Oceania, with retry for missed places.
- **Progress Dashboard & Mastery Map:** Overall mastery percentage, breakdown across all 6 stages (*Not yet seen*, *Fragile*, *Sticking*, *Strong*, *Mastered*, *Incorrect on previous review*), color-coded world map, and searchable 247-place directory.
- **Private & Offline:** No accounts, no login, no ads. Progress persists locally in `localStorage` with JSON export/import.

## Local Development

```bash
npm install
npm run dev
```

Build the production web bundle:

```bash
npm run build
```

Sync web assets into the native Android project:

```bash
npm run cap:sync
```

Build the Android APK locally (requires JDK 21 and Android SDK 37):

```bash
cd android
./gradlew assembleDebug
```
