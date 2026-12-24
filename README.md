<p align="center">
  <img src="docs/images/icon.png" width="128" height="128" alt="MCPXray logo" />
</p>

<h1 align="center">MCPXray</h1>

<p align="center">
  <strong>See which MCP servers silently eat your context window.</strong><br/>
  Local MCP token profiler · Secret audit · Switchboard profiles · VS Code + CLI
</p>

<p align="center">
  <a href="https://marketplace.visualstudio.com/items?itemName=k1yr5.mcpxray"><img src="https://vsmarketplacebadges.dev/version-short/k1yr5.mcpxray.svg?style=flat-square&colorB=A78BFA" alt="VS Code Marketplace" /></a>
  <a href="https://open-vsx.org/extension/k1yr5/mcpxray"><img src="https://img.shields.io/open-vsx/v/k1yr5/mcpxray?style=flat-square&color=C160EF&label=Open%20VSX" alt="Open VSX Version" /></a>
  <a href="https://open-vsx.org/extension/k1yr5/mcpxray"><img src="https://img.shields.io/open-vsx/dt/k1yr5/mcpxray?style=flat-square&color=38BDF8&label=Open%20VSX%20downloads" alt="Open VSX Downloads" /></a>
  <a href="https://www.npmjs.com/package/@k1yr5/mcpxray"><img src="https://img.shields.io/npm/v/@k1yr5/mcpxray?style=flat-square&color=7DD3A8&label=npm" alt="npm" /></a>
  <a href="https://github.com/VSForce/mcpxray/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/VSForce/mcpxray/ci.yml?style=flat-square&label=CI" alt="CI" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-64748B?style=flat-square" alt="MIT License" /></a>
</p>

<p align="center">
  <a href="#quick-start">Quick start</a> ·
  <a href="#vs-code-extension">VS Code</a> ·
  <a href="#cli-options">CLI</a> ·
  <a href="#security-model">Security</a>
</p>

Every enabled MCP server injects its full tool schema (`name`, `description`, `inputSchema`) into your prompt context on every turn. Connect 6–10 servers across VS Code, Cursor, Claude Code, Windsurf, or Antigravity, and **15k–50k tokens disappear before you type a word**.

**MCPXray** discovers your local MCP configs, measures token overhead per server and per tool, catches plaintext secrets and duplicate tool names, and lets you toggle heavy servers off without losing their configuration.

<p align="center">
  <img src="docs/images/dashboard.png" alt="MCPXray VS Code Dashboard" width="900" />
</p>

---

## What it catches

- **Per-server & per-tool token overhead** against a `128k`, `200k`, or `1M` context window.
- **Plaintext secrets in config JSON** (`ghp_...`, `sk-...`, `AIza...`, `xoxb-...`, database URIs with passwords) — always masked in output and exports.
- **Duplicate tool names** exposed across multiple active servers (for example two `read_file` tools wasting tokens and confusing tool selection).
- **Broken local script paths** pointing to files that no longer exist on disk.
- **Verbose tool descriptions and oversized schemas** (`>800` tokens on a single tool).

<p align="center">
  <img src="docs/images/cli-preview.png" alt="MCPXray CLI output" width="900" />
</p>

---

## Quick start

### CLI (`npx @k1yr5/mcpxray`)

Run a read-only static config audit (never spawns external processes):

```bash
npx @k1yr5/mcpxray
```

Run live JSON-RPC `tools/list` introspection to measure exact tool schemas:

```bash
npx @k1yr5/mcpxray --live
```

Export a redacted dark-mode SVG budget card (paths and secrets stripped):

```bash
npx @k1yr5/mcpxray --live --svg mcp-budget.svg
```

Preview with the built-in sample dataset (no local MCP config required):

```bash
npx @k1yr5/mcpxray --demo
```

<p align="center">
  <img src="docs/images/budget-card.svg" alt="MCPXray redacted SVG budget card" width="840" />
</p>

### VS Code Extension

Install **MCPXray** (`k1yr5.mcpxray`) from the [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=k1yr5.mcpxray), [Open VSX Registry](https://open-vsx.org/extension/k1yr5/mcpxray) (Cursor, Windsurf, VSCodium, Antigravity), or install the `.vsix` from GitHub Releases.

1. Click the **MCPXray** icon in the Activity Bar or the status bar indicator (`MCP: ... tok`).
2. Review discovered clients, servers, and audit findings from the automatic static scan.
3. Click **Live X-Ray** when you want exact per-tool counts via JSON-RPC `tools/list`.
4. Use the **Switchboard** toggles or save named **Profiles** (*Minimal*, *Frontend*, *Database*). Every config change creates a `.mcpxray.bak` snapshot first and moves disabled entries cleanly to `_disabled_mcpServers` / `_disabled_servers`.

---

## Supported MCP clients

MCPXray automatically scans standard configuration locations on Windows, macOS, and Linux:

| Client | Config paths checked |
| --- | --- |
| **VS Code** | User `Code/User/mcp.json`, workspace `.vscode/mcp.json` |
| **Cursor** | `~/.cursor/mcp.json`, workspace `.cursor/mcp.json` |
| **Claude Code** | `~/.claude.json` (global + per-project), workspace `.mcp.json` |
| **Claude Desktop** | `claude_desktop_config.json` |
| **Windsurf** | `~/.codeium/windsurf/mcp_config.json` |
| **Antigravity / Gemini CLI** | `~/.gemini/antigravity/mcp_config.json`, `~/.gemini/settings.json` |
| **Custom** | Pass `--config <path>` in CLI or set `mcpxray.extraConfigPaths` in VS Code |

---

## CLI options

| Flag | Description |
| --- | --- |
| `-l, --live` | Connect to configured MCP servers locally via JSON-RPC `tools/list` |
| `--config <path>` | Inspect a specific MCP config file (repeatable) |
| `--cwd <dir>` | Workspace folder to scan for project-level MCP configs |
| `-c, --context <size>` | Context window target: `128k`, `200k` (default), or `1m` |
| `--timeout <ms>` | Per-server timeout in `--live` mode (default: `6000`) |
| `--json` | Output full machine-readable JSON report |
| `--markdown` | Output Markdown table summary |
| `--svg <file>` | Write a redacted SVG Context Budget Card |
| `--demo` | Preview with built-in sample data |
| `--no-color` | Disable ANSI colors |

---

## Security model

- **100% local, zero telemetry:** MCPXray never sends configs, schemas, or usage data to any external service.
- **No silent execution:** Opening VS Code or running `mcpxray` performs a read-only static scan. Child processes are spawned only when you explicitly run `--live` or click **Live X-Ray** (respecting VS Code Workspace Trust and enforcing per-server timeouts).
- **No raw secrets in output:** Environment values are stripped from report objects before rendering, and secret findings only display masked previews (`ghp_****9f2a`).
- **Non-destructive config edits:** Switchboard toggles create `<config>.mcpxray.bak` before writing and preserve disabled server definitions losslessly.

---

## Develop & test

```bash
git clone https://github.com/VSForce/mcpxray.git
cd mcpxray
npm install
npm run verify
```

`npm run verify` runs TypeScript strict checks across `packages/core`, `packages/cli`, and `packages/vscode`, executes the Vitest suite (including a live local stdio MCP server handshake and timeout test), and builds both self-contained bundles.

[MIT License](LICENSE) · Built by [VSForce](https://github.com/VSForce) ([@k1yr5](https://github.com/k1yr5), [@Burak-ML](https://github.com/Burak-ML))
