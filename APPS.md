# Chloe & Alex — native apps

The real apps are proper native builds, not a web view wrapped in a shell:

- **Android** — Kotlin/Compose, branch `feature/android-native`, releases tagged `native-v<versionCode>` (latest: native-v12). No WebView; mood, bathroom, calendar, plant, gallery, games, whiteboard and vault all work natively.
- **iPhone and Mac** — SwiftUI, branch `feature/ios-native`, releases tagged `apple-v<version>` (latest: apple-v1). Unsigned `.ipa` and Mac `.zip`; bump `ios-native/VERSION` for a new release.

The old Capacitor (Android + iOS) and Tauri (Linux + Mac + Windows) shell apps were retired in December 2026 — they wrapped the live site in a system web view, which is the laggy approach Alex ruled out. Their config, web copy and dependencies were removed from this repo; the instructions for them are gone with them.

With no app installed, the site itself works in any browser, and Safari's Add to Home Screen puts it on the home screen with no installer.
