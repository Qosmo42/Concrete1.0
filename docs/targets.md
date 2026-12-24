# Where brainpack writes, per tool

`~` = your home folder, `<repo>` = the folder passed to `--project`. ✎ = marked block inside a file you may also edit;
🔑 = only the entries brainpack added; everything else = files brainpack created and tracks.

| Tool | Global (`brainpack sync`) | Project (`brainpack sync -p <repo>`) |
|---|---|---|
| **Claude Code** | ✎ `~/.claude/CLAUDE.md` · `~/.claude/skills/<n>/` · `~/.claude/agents/<n>.md` · `~/.claude/commands/<n>.md` · 🔑 `~/.claude.json` `mcpServers` | ✎ `<repo>/CLAUDE.md` · `<repo>/.claude/{skills,agents,commands}` · 🔑 `<repo>/.mcp.json` |
| **Codex CLI** | ✎ `~/.codex/AGENTS.md` · `~/.codex/skills/<n>/` · `~/.codex/prompts/<n>.md` · ✎ `~/.codex/config.toml` `[mcp_servers.*]` | ✎ `<repo>/AGENTS.md` · `<repo>/.codex/skills/<n>/` · ✎ `<repo>/.codex/config.toml` |
| **Gemini CLI** | ✎ `~/.gemini/GEMINI.md` · `~/.gemini/commands/<n>.toml` · 🔑 `~/.gemini/settings.json` | ✎ `<repo>/GEMINI.md` · `<repo>/.gemini/commands/` · 🔑 `<repo>/.gemini/settings.json` |
| **Cursor** | 🔑 `~/.cursor/mcp.json` (global rules live in Cursor settings) | `<repo>/.cursor/rules/brainpack.mdc` (always) · `skill-<n>.mdc` (agent-requested) · `.cursor/commands/` · 🔑 `.cursor/mcp.json` |
| **GitHub Copilot** | — | ✎ `.github/copilot-instructions.md` · `.github/skills/<n>/` · `.github/agents/<n>.agent.md` · `.github/prompts/<n>.prompt.md` · 🔑 `.vscode/mcp.json` `servers` |
| **OpenCode** | ✎ `~/.config/opencode/AGENTS.md` · `agent/<n>.md` · `command/<n>.md` · 🔑 `opencode.json` `mcp` | ✎ `<repo>/AGENTS.md` · `.opencode/{agent,command}` · 🔑 `<repo>/opencode.json` |
| **Windsurf** | ✎ `~/.codeium/windsurf/memories/global_rules.md` (6,000-char limit) · 🔑 `~/.codeium/windsurf/mcp_config.json` | `.windsurf/rules/brainpack.md` · `.windsurf/workflows/<n>.md` |
| **AGENTS.md** | — | ✎ `<repo>/AGENTS.md` |

Codex, OpenCode and the AGENTS.md target share `<repo>/AGENTS.md`; they write identical content into one block.

## Secrets: `${VAR}` in mcp.yaml becomes

| Tool | Syntax |
|---|---|
| Claude Code, Gemini CLI | `${VAR}` |
| Cursor, VS Code / Copilot, Windsurf | `${env:VAR}` |
| OpenCode | `{env:VAR}` |
| Codex | `env_vars = ["VAR"]` passthrough; `bearer_token_env_var` for `Authorization: Bearer ${VAR}`; `env_http_headers` for others |

## Format drift

Each adapter is one short file in `src/brainpack/targets/`. If a tool changed its paths or format, open an issue with
a link to the tool's docs, or better, a PR with a test.
