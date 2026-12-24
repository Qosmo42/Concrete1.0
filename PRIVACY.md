# Privacy Policy: Click Recorder

_Last updated: 2026-12-20_

Click Recorder does not collect, send or sell any data. There are no accounts, no analytics and no tracking.

**What it stores, and where.** Your recordings (the steps: which element was clicked, text you typed into fields, page addresses and timing), your profiles and your settings are saved with `chrome.storage.local`, only in your own browser on your own computer. They leave your computer only when you choose to export a file.

**What it never records.** Password fields are never recorded.

**Network.** The extension makes no network requests of its own. During playback it only opens the pages that are part of your own recording.

**Permissions.**
- `storage`: saves your recordings, profiles and settings on your computer.
- `sidePanel`: lets you open the extension in Chrome's side panel.
- Access to all sites: needed to record and replay clicks on whatever site you choose. It does nothing on a page unless you start recording or playback.

**MCP server (optional, beta).** The separate `mcp/server.js` in the source code runs only on your computer if you set it up, and only writes recording files to the folder you choose.

**Removing your data.** Delete profiles in the extension, or uninstall it: Chrome then removes everything it stored.

**Contact.** Questions: open an issue at https://github.com/nourddinak/auto-clicker-extension/issues
