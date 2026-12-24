# MCPXray

See which MCP servers silently eat your context window — directly inside VS Code.

Every enabled MCP server sends its full JSON tool schema on every LLM prompt turn. **MCPXray** discovers your local MCP configurations across VS Code, Cursor, Claude Code, Claude Desktop, Windsurf, and Antigravity, measures token overhead per server and per tool, flags plaintext secrets and duplicate tool names, and lets you toggle heavy servers off with non-destructive backups.

## Features

- **Context Window Budget Bar:** Compare total MCP overhead against `128k`, `200k`, or `1M` context windows.
- **Safe Two-Tier Scanning:** Automatic read-only **Static Audit** on startup (zero process spawning), plus opt-in **Live X-Ray** via local JSON-RPC `tools/list` with per-server timeouts and Workspace Trust checks.
- **Server Switchboard & Profiles:** Toggle heavy MCP servers on/off or switch saved profiles (*Minimal*, *Frontend*, *Database*). Every edit writes a `.mcpxray.bak` backup first and preserves disabled entries cleanly.
- **Security & Bloat Audit:** Flags plaintext API keys (always masked), duplicate tool names across servers, broken local script paths, and oversized tool schemas.
- **Redacted SVG Card Export:** Export a shareable dark-mode SVG Context Budget Card with paths and secrets stripped.
- **Multi-language UI:** English default with built-in Turkish, Spanish, German, French, Portuguese, Japanese, and Chinese translations.

## Commands

- `MCPXray: Open X-Ray Dashboard`
- `MCPXray: Run Static Config Audit`
- `MCPXray: Run Live MCP Token X-Ray`
- `MCPXray: Preview Demo Report`
- `MCPXray: Export Redacted SVG Budget Card`

## Settings

| Setting | Default | Description |
| --- | --- | --- |
| `mcpxray.contextWindow` | `200000` | Context window size (`128000`, `200000`, `1000000`) |
| `mcpxray.liveTimeoutMs` | `6000` | Per-server timeout in milliseconds for live introspection |
| `mcpxray.extraConfigPaths` | `[]` | Additional MCP config file paths to inspect |
| `mcpxray.language` | `"en"` | Dashboard UI language |

## Privacy & Security

MCPXray runs completely locally with zero telemetry and zero model calls. Raw environment secrets are never printed or exported.

[VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=k1yr5.mcpxray) · [Open VSX](https://open-vsx.org/extension/k1yr5/mcpxray) · [Source Code](https://github.com/VSForce/mcpxray) · [Report an Issue](https://github.com/VSForce/mcpxray/issues) · [MIT License](https://github.com/VSForce/mcpxray/blob/main/LICENSE)
