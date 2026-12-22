# Self-hosting

agent-board is one Node process and one SQLite file. Run it on an always-on machine and point
your browsers and agents at it.

## Over a private network (Tailscale, WireGuard, LAN)

1. Build once: `bun install && bun run build`.
2. Listen on the machine's private address (not `0.0.0.0` on an open network):

   ```sh
   AGENT_BOARD_HOST=100.x.y.z bun run start
   ```

   On Tailscale, `tailscale ip -4` prints the address, and MagicDNS lets you use
   `http://<machine-name>:7420` from your other devices.

3. Optional but recommended: set a token so a compromised device on the network cannot
   change the board.

   ```sh
   AGENT_BOARD_TOKEN="$(openssl rand -hex 24)"
   ```

   The web app asks for it once per browser. Agents send it as `Authorization: Bearer <token>`.

The server warns at startup if it listens on a non-loopback address without a token.

## Keep it running (macOS launchd)

Save as `~/Library/LaunchAgents/dev.agent-board.plist`, filling in your paths and address:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>dev.agent-board</string>
  <key>ProgramArguments</key>
  <array>
    <string>/path/to/node</string>
    <string>--disable-warning=ExperimentalWarning</string>
    <string>/path/to/agent-board/apps/server/dist/main.js</string>
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>AGENT_BOARD_HOST</key><string>100.x.y.z</string>
  </dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>/tmp/agent-board.log</string>
  <key>StandardErrorPath</key><string>/tmp/agent-board.log</string>
</dict>
</plist>
```

Then `launchctl load ~/Library/LaunchAgents/dev.agent-board.plist`.

On Linux, the same command works as a `systemd` service.

## Backups

All data is in `$AGENT_BOARD_DATA_DIR/board.db` (default `~/.agent-board`). SQLite runs in WAL
mode, so use the SQLite backup command rather than copying the file while the server runs:

```sh
sqlite3 ~/.agent-board/board.db ".backup ~/agent-board-backup.db"
```
