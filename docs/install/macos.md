# Install on macOS

!!! warning "Experimental"
    The macOS build passes Deciplain's automated checks on GitHub's macOS machines, but it has not yet been verified
    on real Macs. Conversation, planning, projects and AI providers work, and AI-written code changes are checked
    in a macOS sandbox. **Coding agents and signing in to them are an experiment**: no signed-in run has been tested
    yet, and there are limits to how macOS isolates their network and resources. See
    [Platform support](../reference/platform-support.md#known-limitations-in-010-rc4).

## What you need

- macOS 11 Big Sur or later, on Apple Silicon or Intel.
- A browser for the app window: Google Chrome, Microsoft Edge, Brave, Chromium, Vivaldi or Firefox. **Safari cannot
  be used** for the app window.
- Nothing else. The app includes its own private copy of Python. No Homebrew, Xcode or developer tools are needed.

## Install

1. Open the [Download](../download.md) page and download the disk image for your Mac from GitHub Releases:
   `…-macos-arm64-experimental.dmg` for Apple Silicon, `…-macos-x86_64-experimental.dmg` for Intel.
2. Optional, recommended: [check the download](../download.md#check-the-download).
3. Open the disk image and drag **Deciplain** into **Applications**.
4. Open Deciplain from Applications. The app is not yet signed with an Apple Developer ID, so the first time macOS
   says it cannot check it and does not open it. Open **System Settings → Privacy & Security**, scroll down to
   the message about Deciplain and choose **Open Anyway**, then confirm. This is needed only once.

Deciplain has no Dock icon of its own: it starts its local server and opens its window in your browser. Continue with
[First start](../getting-started/first-start.md).

## Diagnostics

To check what Deciplain needs on this Mac, open **Terminal** and run:

```sh
/Applications/Deciplain.app/Contents/MacOS/Deciplain doctor
```

It changes nothing, never reads a key and never calls a model, so its output is safe to share in an issue.

## Where Deciplain keeps things

| What | Where |
|---|---|
| The application | `/Applications/Deciplain.app` |
| Projects, settings, history, logs | `~/Library/Application Support/Deciplain/state`, readable only by you |
| Provider keys and the device secret | Your login Keychain (entries named `Luna/Sol Provider Credential` and `Luna/Sol Trusted Device`) |

## Update and uninstall

To update, quit Deciplain's server (see [Update and uninstall](update-uninstall.md)), then drag the new version into
Applications and replace the old one. To uninstall, move Deciplain from Applications to the Bin. Your projects,
settings and keys are kept.
