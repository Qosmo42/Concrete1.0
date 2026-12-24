# Contributing to Click Recorder

Thanks for helping! Bug reports, ideas, translations and code are all welcome.

## Report a bug or suggest an idea
Open an [issue](https://github.com/nourddinak/auto-clicker-extension/issues/new/choose). For bugs, say which
site it happened on, what you recorded, and what happened instead. Please don't include passwords or private data.

## Run it from source
There's no build step.
1. Clone the repo and load the folder at `chrome://extensions` → **Developer mode** → **Load unpacked**.
2. Edit the files, then click ↻ on the extension card and reload your tab.

## How it's put together

| File | What it does |
|---|---|
| `content.js` | Runs in every page: records events, replays steps, the on-page bar, resuming after page loads. |
| `main.js` | Runs in the page's own context to answer `alert` / `confirm` during playback. |
| `background.js` | Hotkeys, the toolbar badge, telling a page which tab it is. |
| `popup.html` / `popup.js` | The popup and side panel. |
| `import.html` / `import.js` | The import page (file picker, drag and drop, paste). |
| `format.js` | The recording file format and its checks, shared by the extension and the MCP server. |
| `mcp/server.js` | MCP server that lets AI apps write recordings. No dependencies. |

Recording and playback state lives in `chrome.storage.local` (`clicks`, `settings`, `profiles`, `recording`, `run`).

## Tests
- `node mcp/test.js`: checks the file format and the MCP server.
- `tests/`: pages that run the extension's scripts with a fake `chrome` API. Serve the repo folder
  (`python -m http.server`) and open `tests/page1.html`, `tests/popup.html` or `tests/popup.html?page=import`.
  In the console, `cmd('record')`, `cmd('play')` and `cmd('stop')` act like the popup buttons.

## Translations
The translated READMEs are generated. Edit the text in `scripts/build_readmes.py`, run
`python scripts/build_readmes.py`, and add a link to the language list at the top of `README.md`.

## Other scripts
- `python scripts/make_icons.py`: redraws the icons (needs Pillow).
- `python scripts/build_zip.py`: builds `dist/click-recorder-v<version>.zip` (Chrome, Edge) and `dist/click-recorder-firefox-v<version>.zip`.
  The Firefox manifest is made from `manifest.json` by `firefox()` in that script. Check it with `npx web-ext lint`.

## Pull requests
- Keep changes focused, and say how you tested them.
- Keep the extension private: no tracking, no remote code, no new permissions unless they're really needed.
- Match the style around your change: plain JavaScript, no frameworks, no build tools.

## Releasing (maintainers)
Bump `version` in `manifest.json`, add a section to `CHANGELOG.md`, then push a tag such as `v1.0.1`.
GitHub Actions runs the tests, builds the zip and attaches it to a new release.
