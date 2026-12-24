<div align="center">

<img src="icons/icon128.png" width="112" alt="Click Recorder logo">

# Click Recorder: Auto Clicker

**Record what you do in the browser and play it back.** Clicks, typing, menus, pop-ups and page changes,
with the timing you used. Free, open source and private.

[![License: MIT](https://img.shields.io/badge/license-MIT-e5484d.svg)](LICENSE)
[![Release](https://img.shields.io/github/v/release/nourddinak/auto-clicker-extension?color=2fa46b)](https://github.com/nourddinak/auto-clicker-extension/releases/latest)
[![Manifest V3](https://img.shields.io/badge/Chrome-Manifest%20V3-4d8ef7.svg)](https://developer.chrome.com/docs/extensions/develop/migrate/what-is-mv3)
[![MCP server](https://img.shields.io/badge/AI%20(beta)-MCP%20server-8e4ec6.svg)](#-let-an-ai-write-a-recording-beta)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-2fa46b.svg)](CONTRIBUTING.md)
[![Stars](https://img.shields.io/github/stars/nourddinak/auto-clicker-extension?style=social)](https://github.com/nourddinak/auto-clicker-extension/stargazers)

**English** ·
[العربية](docs/i18n/README.ar.md) ·
[简体中文](docs/i18n/README.zh-CN.md) ·
[繁體中文](docs/i18n/README.zh-TW.md) ·
[Español](docs/i18n/README.es.md) ·
[Français](docs/i18n/README.fr.md) ·
[Deutsch](docs/i18n/README.de.md) ·
[Português](docs/i18n/README.pt-BR.md) ·
[Русский](docs/i18n/README.ru.md) ·
[日本語](docs/i18n/README.ja.md) ·
[한국어](docs/i18n/README.ko.md) ·
[हिन्दी](docs/i18n/README.hi.md) ·
[বাংলা](docs/i18n/README.bn.md) ·
[Bahasa Indonesia](docs/i18n/README.id.md) ·
[Türkçe](docs/i18n/README.tr.md) ·
[Italiano](docs/i18n/README.it.md) ·
[Tiếng Việt](docs/i18n/README.vi.md) ·
[Polski](docs/i18n/README.pl.md) ·
[Українська](docs/i18n/README.uk.md) ·
[Nederlands](docs/i18n/README.nl.md) ·
[فارسی](docs/i18n/README.fa.md) ·
[اردو](docs/i18n/README.ur.md) ·
[ไทย](docs/i18n/README.th.md) ·
[Kiswahili](docs/i18n/README.sw.md)

<img src="docs/hero.png" alt="Click Recorder playing back a recording on an inbox page, next to its popup" width="100%">

</div>

## Contents
- [Why Click Recorder](#-why-click-recorder)
- [Features](#-features)
- [Install](#-install)
- [How to use it](#-how-to-use-it)
- [Let an AI write a recording (beta)](#-let-an-ai-write-a-recording-beta)
- [Privacy](#-privacy)
- [FAQ](#-faq)
- [Contributing](#-contributing)
- [License](#-license)

## ✨ Why Click Recorder

Most auto clickers click the same spot again and again. Click Recorder repeats **whole tasks**:
open a site, open a menu, pick "Delete", confirm, and do it again 50 times. It understands the page,
so it still works when menus open late, buttons move or the page reloads.

## 🚀 Features

| | |
|---|---|
| 🎥 **Records everything** | Clicks, double-clicks, right-clicks, typing, dropdowns and page changes, with your real timing. |
| 🧠 **Survives real websites** | Waits for menus and dialogs to appear and finds buttons by their text, even when the page changes. |
| 🌍 **Works across pages** | Recording and playback keep going after a reload or a jump to another site. |
| ⏹️ **On-page Stop button** | A small bar shows what's happening, with a Stop button. Drag it anywhere so it never covers what you need (double-click puts it back). Hotkeys work too: `Alt+Shift+R` / `Alt+Shift+P`. |
| 🪟 **Side panel** | Open it in Chrome's side panel so it stays visible while you work. |
| 💤 **Works in the background** | Keeps playing at full speed in a background tab or a minimized window. |
| 🔁 **Loops & timing** | Repeat N times or forever, change speed, use a fixed gap, add random "human" timing, countdown, time limit. |
| ✏️ **Step editor** | See every step, change its wait or remove it. |
| 💾 **Profiles** | Save recordings by name, load them later, export and import them as `.json` files. |
| 🤖 **AI-ready** <sup>beta</sup> | Any AI can write a recording for you, and there's an [MCP server](#-let-an-ai-write-a-recording-beta) that writes the file itself. |
| ✅ **Handles confirm boxes** | The browser's own alert / confirm boxes are answered during playback, so nothing gets stuck. |
| 🔒 **Private** | No account, no tracking, no network requests. Passwords are never recorded. |

<table>
<tr>
<td align="center"><img src="docs/bar-recording.png" width="420" alt="Recording bar with a Stop recording button"><br><sub>Recording, with the on-page Stop button</sub></td>
<td align="center"><img src="docs/popup-profiles.png" width="210" alt="Profiles tab"><br><sub>Profiles</sub></td>
<td align="center"><img src="docs/popup-steps.png" width="210" alt="Popup with playback settings and steps"><br><sub>Settings and step editor</sub></td>
</tr>
</table>

## 📦 Install

Works in **Chrome, Edge, Brave, Opera, Vivaldi**, other Chromium browsers, and **Firefox 140+**.

**From a release (easiest)**
1. Download `click-recorder-vX.Y.Z.zip` from the [latest release](https://github.com/nourddinak/auto-clicker-extension/releases/latest) and unzip it.
2. Open `chrome://extensions` (Edge: `edge://extensions`) and turn on **Developer mode**.
3. Click **Load unpacked** and choose the unzipped folder.
4. Pin the red icon to the toolbar, and reload the tabs you want to use it on.

**Firefox:** download `click-recorder-firefox-vX.Y.Z.zip` instead, open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on…** and pick the zip. Firefox removes temporary add-ons when it closes, until the add-on is on Firefox Add-ons. In Firefox the ◧ button opens the sidebar.

**From source**
```bash
git clone https://github.com/nourddinak/auto-clicker-extension.git
```
Then do steps 2–4 above with the cloned folder.

## 🎬 How to use it

1. Open the page where you want to start and press **● Record** (or `Alt+Shift+R`).
2. Do the task: click, type, open menus, go to other pages. A bar at the bottom shows *Recording · N steps*.
3. Click **■ Stop recording** on that bar.
4. Set how it plays in the boxes under the buttons: **Repeat** (0 = forever), **Speed**, **Gap**, **Random**, **Delay**, **Stop** after. Hover a box for help.
5. Press **▶ Play** (or `Alt+Shift+P`). You can switch to another tab or minimize the window while it plays. Stop anytime with the bar's **■ Stop**, `Esc` or the hotkey.
6. Name it under **Profiles → Save** to keep it.

Tip: press **◧** at the top of the popup to keep Click Recorder open in the side panel.

Change the hotkeys at `chrome://extensions/shortcuts`. If the popup says **Set hotkeys**, another extension already uses those keys: pick different ones there.

## 🤖 Let an AI write a recording (beta)

> [!NOTE]
> **Beta.** This is new and still improving. An AI can't see the page, so it guesses button names: check the steps it writes before you press Play.

You can describe a task in plain words and get a file to import.

<img src="docs/popup-ai.png" width="300" align="right" alt="AI tab in the popup">

**Any AI, no setup.** Popup → **AI** → **Copy AI instructions**. Paste them into ChatGPT, Claude, Gemini
or any other AI, then say what to do, for example:

> Go to mail.example.com, open the ⋯ menu on the first email, click Delete, confirm. Repeat 10 times.

Save the answer as a `.json` file, then **Profiles → Import file → Play**.

**As an MCP server.** The AI writes the file itself, by default to your Downloads folder.
It needs [Node.js](https://nodejs.org) 18+ and has no other dependencies.

```bash
# Claude Code
claude mcp add click-recorder -- node /path/to/auto-clicker-extension/mcp/server.js
```

```jsonc
// Claude Desktop, Cursor, Windsurf, VS Code and other MCP apps
{
  "mcpServers": {
    "click-recorder": { "command": "node", "args": ["/path/to/auto-clicker-extension/mcp/server.js"] }
  }
}
```

Tools: `get_recording_format` (the rules) and `create_recording` (writes an importable file).
The file format is documented in [FORMAT.md](FORMAT.md).

<br clear="right">

## 🔒 Privacy

- Permissions: `storage` keeps your recordings in your own browser, `sidePanel` allows the side panel, and site access lets it click on the sites you choose. Full [privacy policy](PRIVACY.md).
- Nothing is ever sent anywhere: no analytics, no servers, no account.
- Password fields are never recorded.
- Imported files can only open normal `http(s)` pages. They can't run code in your tabs.

## ❓ FAQ

<details>
<summary><b>It doesn't do anything on a page</b></summary>

Reload the tab after installing or updating the extension. Chrome doesn't allow extensions on
`chrome://` pages or the Chrome Web Store.
</details>

<details>
<summary><b>A website or game ignores the clicks</b></summary>

Some sites only accept clicks from a real mouse, and most canvas games do too. Click Recorder runs
inside the page, so it can't get around that.
</details>

<details>
<summary><b>It can't find a button during playback</b></summary>

It waits up to 8 seconds for each element. If the button's text changes every time (a counter, a date),
open the **Steps** tab, remove that step and record it again, or give that step a longer wait.
</details>

<details>
<summary><b>Does it keep playing when I switch tabs or minimize the browser?</b></summary>

Yes. Chrome slows down timers in background pages, so playback times itself with a Web Worker, which Chrome doesn't slow down.
A few sites block workers with strict security rules: there it still plays, but more slowly in the background.
Chrome's **Energy Saver** or **Memory Saver** can still pause or unload tabs you haven't looked at in a long time.
</details>

<details>
<summary><b>Does it work in Firefox or Safari?</b></summary>

Firefox 140 or newer: yes, use the `firefox` zip from the release. Safari: not yet. Help porting it is welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).
</details>

<details>
<summary><b>Does it work inside iframes?</b></summary>

Not yet. It records and plays in the main page only.
</details>

## 🤝 Contributing

Bug reports, ideas, translations and pull requests are all welcome. See [CONTRIBUTING.md](CONTRIBUTING.md)
to get started. There's no build step: edit the files and reload the extension.

If Click Recorder saves you time, please ⭐ **star the repo**. It helps other people find it.

## 📄 License

[MIT](LICENSE) © 2026 [nourddinak](https://github.com/nourddinak)
