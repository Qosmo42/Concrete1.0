# EZ Windows MCP

**by mak1ShiMa**

A small Windows installer that connects **[Windows-MCP](https://github.com/CursorTouch/Windows-MCP)** to **Nod** and/or **Claude Desktop**, without touching a terminal or a config file.

> Windows-MCP lets an AI app see your screen and click, type, run commands and change files. Only connect AI apps you trust, and watch what they do.

<img src="src/wmcp/assets/icon_512.png" width="96" align="right">

## Use it
1. Download `ez-windows-mcp-setup.exe` from the latest [Release](https://github.com/mak1ShiMa/ez-windows-mcp/releases) and run it. Windows SmartScreen may warn because the file is not code-signed yet: click **More info → Run anyway**.
2. Tick what you want: **Claude Desktop**, **Nod**, and whether the Nod server starts **manually** (desktop shortcuts) or **automatically at Windows login**.
3. The last screens show, with pictures, what to open in Nod (Apps → Connect MCP) and what to paste where (name, URL and token, with Copy buttons). For Claude Desktop: restart it once.

**Hands off the mouse:** after you click *Allow* in Nod, don't touch the mouse for about 10 seconds. Windows-MCP pauses whenever you move it, and Nod's clicks then fail with `USER_CONTROL`.

## What it does
- Installs [uv](https://docs.astral.sh/uv/) if missing (from astral.sh) and pre-downloads `windows-mcp` (uv fetches Python 3.13+ itself).
- **Claude Desktop:** adds `windows-mcp` to `claude_desktop_config.json` after saving a timestamped backup next to it. Handles the normal install and the Microsoft Store version (different folder). Other servers in the file are left alone; a file that is not valid JSON is never overwritten.
- **Nod:** creates a random token, stores it **encrypted with Windows DPAPI** (only your Windows login can read it), and starts `windows-mcp serve --transport streamable-http --host 127.0.0.1 --port 8000` with the token passed as an environment variable (not on the command line). In Nod: Apps → Connect MCP, Name `Windows MCP`, Server URL `http://localhost:8000/mcp/`, Authentication **Access token** and paste the token.
- Desktop shortcuts: **Start** and **Stop** (each opens a small window that says what happened and shows the log), **Connection info** (shows the URL/token again). Logs: `%LOCALAPPDATA%\wmcp-easy\server.log` and `launcher.log`. Optional autostart uses a shortcut in your Startup folder.
- Telemetry of Windows-MCP is switched off (`ANONYMIZED_TELEMETRY=false`).
- **Uninstall:** run the exe again → *uninstall* (or `ez-windows-mcp.exe --uninstall` in `%APPDATA%\wmcp-easy`). Removes the Claude entry (backup kept), shortcuts, token and settings. uv and its download cache stay.

Everything is local: the server listens on 127.0.0.1 only, and this installer sends nothing anywhere except downloading uv/Windows-MCP.

## Nod: you don't need its Computer use setting
Windows-MCP gives Nod's agent its hands through this server, so Nod's own **Settings > Computer use** switch is **not needed** for this route. This is from our own test (Nod + Windows-MCP built a FileMaker file), not from Nod's documentation, so if something fails, check that setting too.

## About the pictures
Pictures 1 to 6 (Apps → Connect MCP, the form, Access token, token entry, connected, first message) are **real Nod screenshots**, cropped and annotated by `tools/make_nod_guides.py` (chat names in the sidebar are blurred). Pictures 7 (hands off the mouse) and 8 (restart Claude Desktop) are **illustrations** drawn by `tools/make_guides.py` and say so on the picture. Nod's screens may change in later versions.

## Build
```powershell
git clone https://github.com/mak1ShiMa/ez-windows-mcp
cd ez-windows-mcp
./packaging/build.ps1          # needs Python 3.10+; result: dist\ez-windows-mcp-setup.exe
```
Release (by hand, no CI): build locally as above, then create a GitHub Release for the tag and upload `dist\ez-windows-mcp-setup.exe` to it.
Tests (logic only, run anywhere): `python -I -m unittest discover -s tests`.

## Status
The installer, the Claude Desktop entry and the Nod connection worked on one Windows 11 PC. The Start/Stop status windows and the rename to EZ Windows MCP are new and only lightly tested. Please report what breaks.

## Credits
EZ Windows MCP is only an installer. **Windows-MCP** itself is a separate open-source project by **CursorTouch**: <https://github.com/CursorTouch/Windows-MCP> (MIT). All credit for the server and its tools goes to them. EZ Windows MCP is not affiliated with CursorTouch, Nod or Anthropic. uv is by [Astral](https://astral.sh/).

Folder names `wmcp-easy` (in `%APPDATA%` and `%LOCALAPPDATA%`) are kept from earlier test builds so existing installs keep working.

MIT licensed, © mak1ShiMa.
