# Install on Windows

!!! warning "Experimental"
    The Windows build passes Deciplain's automated checks on GitHub's Windows machines. Version 0.1.0-rc.4, the first
    with its own window, has not yet been tried on a real Windows desktop. Conversation, planning, projects and AI
    providers work, and AI-written code changes are checked in a Windows sandbox. **Coding agents are not available on Windows**: Codex and Claude
    Code cannot run inside that sandbox, and Deciplain never runs them without one. The installer is **unsigned**. See
    [Platform support](../reference/platform-support.md#known-limitations-in-010-rc4).

## What you need

- Windows 10 (version 1809 or later) or Windows 11, 64-bit.
- The Microsoft Edge WebView2 Runtime, which shows Deciplain's window. It is part of Windows 11, and Windows 10
  computers that receive updates normally have it. Without it, Deciplain opens in a browser window instead (Edge,
  Chrome, Brave, Chromium, Vivaldi or Firefox, with a clean profile of its own) and everything else works the same.
- Nothing else. The installer includes its own private copy of Python. You do not need to install Python, Node.js
  or any developer tools, and you do not need administrator rights.

## Install

1. Open the [Download](../download.md) page and download
   `Deciplain-<version>-windows-x64-experimental-setup.exe` from GitHub Releases.
2. Optional, recommended: [check the download](../download.md#check-the-download) against `SHA256SUMS.txt`.
3. Run the installer. The installer is not code-signed yet, so **Windows SmartScreen** may show "Windows protected
   your PC". Choose **More info**, check that the file name is the one you downloaded from the official GitHub
   Releases page, then choose **Run anyway**. This allows only this one file. Never turn off SmartScreen, Microsoft
   Defender or your antivirus to install Deciplain.
4. Read the licence and the experimental-build notes, and choose **Install**. Deciplain installs for your user only,
   in `%LOCALAPPDATA%\Programs\Deciplain`.
5. Leave **Open Deciplain now** ticked and choose **Finish**.

Deciplain starts its local server and opens its window. Continue with [First start](../getting-started/first-start.md).

## Start menu

| Entry | What it does |
|---|---|
| **Deciplain** | Opens Deciplain in its own window. If the window is already open, it comes to the front, signed in again. |
| **Deciplain diagnostics** | Checks what Deciplain needs on this computer and explains how to fix what is missing. Changes nothing, never reads a key, never calls a model. |

## The window

Deciplain has a normal window with its own taskbar button. It remembers its size and position, and **F11** switches
full screen on and off. Links to websites open in your usual browser. Closing the window does not stop projects that
are running: the local server and the background workers continue, and the next start shows their progress.

The first start after updating from 0.1.0-rc.3 or earlier pairs the new window with this computer by itself. Panel
sizes and the last opened project are remembered per window, so they start fresh once. To use a browser window
instead, start Deciplain with `--window browser`.

## Where Deciplain keeps things

| What | Where |
|---|---|
| The application | `%LOCALAPPDATA%\Programs\Deciplain` |
| Projects, settings, history, logs | `%LOCALAPPDATA%\Deciplain\state`, readable only by your Windows account |
| Provider keys and the device secret | Windows Credential Manager → Windows Credentials, generic credentials whose names start with `luna-sol-orchestrator/` |

## Update and uninstall

To update, run the installer of the new release; it closes Deciplain's window and server first and keeps your data. To
uninstall, use **Settings → Apps → Installed apps → Deciplain → Uninstall**. Your projects, settings and keys are
kept. See [Update and uninstall](update-uninstall.md).
