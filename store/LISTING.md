# Chrome Web Store submission kit

Everything to copy into the [Developer Dashboard](https://chrome.google.com/webstore/devconsole) when you submit.

## Upload
- Package: `click-recorder-v1.0.1.zip` from the [latest release](https://github.com/nourddinak/auto-clicker-extension/releases/latest)

## Store listing tab
**Name** (from the manifest): Click Recorder – Auto Clicker

**Summary** (from the manifest, max 132 characters):
Record clicks, typing and page changes with timing and play them back. Profiles, hotkeys, loops, AI-written recordings.

**Description:**
```
Click Recorder is a free, open-source auto clicker and macro recorder. Do a task once, and it plays it back for you, as many times as you want.

WHAT IT RECORDS
• Clicks, double-clicks and right-clicks
• Typing into fields and choosing from dropdowns
• Menus, pop-ups and "Are you sure?" dialogs
• Moving to another page or site, and page reloads
• Your timing between every step

PLAYBACK
• Repeat N times or forever
• Play faster or slower, use a fixed gap, or add random timing
• Countdown before it starts, and an automatic stop after a time limit
• Keeps playing in background tabs and minimized windows
• Waits for menus and dialogs to appear, and finds buttons by their text even if the page changed

EASY TO CONTROL
• A small bar on the page with a Stop button. Drag it anywhere.
• Hotkeys: Alt+Shift+R to record, Alt+Shift+P to play, Esc to stop
• Open it in the side panel to keep it in view
• Edit the wait before each step, or delete steps

PROFILES
• Save recordings by name, load them later
• Export to a file and import on another computer

AI (BETA)
• Copy the instructions into any AI, describe the task, and import the file it writes
• Developers can connect the included MCP server

PRIVATE
• No account, no tracking, no data sent anywhere. Everything stays in your browser.
• Password fields are never recorded.

Open source (MIT): https://github.com/nourddinak/auto-clicker-extension
```

**Category:** Workflow & Planning (or Tools)
**Language:** English

**Images** (all in this `store/` folder):
| Field | File |
|---|---|
| Store icon (128×128) | `icon-128.png` |
| Screenshots (1280×800) | `screenshot-1.png` … `screenshot-4.png` |
| Small promo tile (440×280) | `promo-small-440x280.png` |
| Marquee promo tile (1400×560, optional) | `promo-marquee-1400x560.png` |

**Homepage URL:** https://github.com/nourddinak/auto-clicker-extension
**Support URL:** https://github.com/nourddinak/auto-clicker-extension/issues

## Privacy practices tab
**Single purpose:**
```
Record the user's clicks, typing and page changes in the browser, and play them back automatically with the recorded timing.
```

**Permission justifications:**
- `storage`:
  ```
  Saves the user's recordings, named profiles and playback settings locally, and keeps the recording/playback state when a page reloads.
  ```
- `sidePanel`:
  ```
  Lets the user open the extension's controls in Chrome's side panel so they stay visible while working.
  ```
- Host permission (content scripts on all URLs):
  ```
  The user chooses which website to automate, so the content script must be able to record and replay clicks on any site. It does nothing on a page until the user starts recording or playback.
  ```

**Remote code:** No, I am not using remote code. (All code is in the package.)

**Data usage:** tick nothing in the list of collected data. Then tick all three statements:
- I do not sell or transfer user data to third parties…
- I do not use or transfer user data for purposes unrelated to the item's single purpose
- I do not use or transfer user data to determine creditworthiness or for lending purposes

**Privacy policy URL:** https://github.com/nourddinak/auto-clicker-extension/blob/main/PRIVACY.md

## Distribution tab
Visibility: Public · Regions: All regions · Free

---

# Microsoft Edge Add-ons
https://partner.microsoft.com/dashboard/microsoftedge (free account). Upload the same Chrome zip, and reuse the text, images and privacy answers above.

# Firefox Add-ons
https://addons.mozilla.org/developers/ (free account). Upload `click-recorder-firefox-v1.0.1.zip`.
- Name, summary and description: the same as above. Category: Other.
- License: MIT. Privacy policy: paste the text of `PRIVACY.md`.
- Source code: not needed, the code is not minified or bundled.
- Notes to reviewer: `Open source: https://github.com/nourddinak/auto-clicker-extension. No build step; the zip is the source files. main.js runs in the page world only to auto-accept alert/confirm while the user's own recording plays back.`
