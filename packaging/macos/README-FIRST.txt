Deciplain for macOS is experimental

1. Drag Deciplain into the Applications folder.
2. The app is not yet signed with an Apple Developer ID, so the first time macOS will refuse to open it.
   Open System Settings > Privacy & Security, scroll down, and click "Open Anyway" next to the message about
   Deciplain. You only need to do this once.
3. Deciplain opens its window in Google Chrome, Microsoft Edge, Brave, Chromium or Firefox. Safari cannot be used
   for the app window.

This build has passed automated checks on GitHub's macOS machines, but it has not been verified on real Macs.
AI-written code changes are checked in a macOS sandbox before they are applied. Coding agents (Codex, Claude Code,
Antigravity) and signing in to them are an experiment: no signed-in run has been tested yet. Known limits:
https://deciplain.boussen.me/reference/platform-support/

Your projects, settings and history are kept in ~/Library/Application Support/Deciplain, and your keys in the
macOS Keychain. Removing the app keeps them.

Documentation: https://deciplain.boussen.me
