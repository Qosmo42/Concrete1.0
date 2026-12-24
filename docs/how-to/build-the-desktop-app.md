# Build and distribute the desktop app

The desktop app is the same React build inside a native window using the operating system's
WebView (WebKit on macOS and Linux, WebView2 on Windows), so installers are only a few MB.

## Build installers

1. Put the hosted project's URL and publishable key in `.env.production.local`
   ([Create a hosted project](create-a-hosted-project.md#3-point-the-app-at-it)).
2. In `src-tauri/tauri.conf.json`, replace `https://*.supabase.co` in `csp` and `devCsp` with
   `https://<ref>.supabase.co`.
3. Build:

   ```bash
   npm run desktop:build
   ```

Output is in `src-tauri/target/release/bundle/`: `.dmg` and `.app` on macOS, `.msi` and `.exe`
on Windows, `.deb`, `.rpm` and `.AppImage` on Linux.

You can only build for the system you're on. To build all three, use
[tauri-action](https://github.com/tauri-apps/tauri-action) in GitHub Actions (free for public
repositories; private repositories use the monthly free minutes, and macOS minutes count 10×).

## Before you send it to anyone

- **Unique identifier**: `identifier` in `tauri.conf.json` must be yours, e.g.
  `com.yourname.yourapp` ([Rename the app](rename-the-app.md)).
- **Code signing**: unsigned apps show "unidentified developer" (macOS) or SmartScreen
  (Windows) warnings. That's fine for testing and friends.
  - macOS: Apple Developer Program ($99/year). [Tauri macOS signing](https://v2.tauri.app/distribute/sign/macos/)
  - Windows: a code-signing certificate or Azure Trusted Signing.
    [Tauri Windows signing](https://v2.tauri.app/distribute/sign/windows/)
- **Auto-updates** (optional): the [updater plugin](https://v2.tauri.app/plugin/updater/).
  Updates are signed with a key pair; keep the private key out of git (`*.key` is ignored) and
  store it as a CI secret.

## Opening unsigned builds on macOS

Right-click the app → **Open** → **Open**. Or, for a build you made yourself:

```bash
xattr -dr com.apple.quarantine /Applications/App.app
```

## Mobile

Tauri 2 can also build for iOS and Android; this template doesn't set that up. A mobile app can
also be a separate project in any language (Swift, Kotlin, Flutter) using the same Supabase
project: same accounts, same data, same rules.
