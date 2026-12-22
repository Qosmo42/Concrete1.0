---
description: Switch MCP work groups (groups/all/show) with mcp-profile
---

Run `mcp-profile $ARGUMENTS` via shell. `$ARGUMENTS` is one or more work groups
(`code`, `research`, `data`, `design`, `comms`, `ops`), `all`, `show`, or empty
(same as `show`).

| Mode | Effect |
| --- | --- |
| `show` | Print each configured server by work group and its state |
| `<group>...` | Enable the chosen groups and `core`, disable every other classified server |
| `all` | Enable every MCP server |

- Discovery: the script reads every configured client's config on each run, so a newly installed server is managed without editing the script.
- Classification: each server carries one work group in the local registry; `core` is always enabled when any group is selected; a server without a group is left untouched and shown as unclassified.
- Applying: it only flips the enable/disable flag in each client's own config and preserves the file's formatting.
- Report: the applied groups and the servers that changed, then ask to reopen the client if it does not reload itself. Do not edit any config beyond what `mcp-profile` changed.

## Server classification

The registry is the source of truth; this table reflects the current local set, named as in this repository.

| Group | Purpose | Servers |
| --- | --- | --- |
| `core` | Always enabled | `context7`, `headroom`, `plannotator` |
| `code` | Programming, repositories, browsers | `antigravity-mcp`, `chrome-devtools-mcp`, `github-mcp-server`, `playwright-mcp`, `serena` |
| `research` | Web search, docs, models | `firecrawl-mcp-server`, `hf-mcp-server`, `modelcontextprotocol`, `tinyfish` |
| `data` | Notebooks, GPU, experiments | `colab-mcp`, `kaggle-mcp`, `kaggle-shell-mcp` |
| `design` | Design, diagrams, images | `canva-developer-agent-kit`, `drawio-mcp`, `figma-mcp-go`, `gemini-webapi-mcp` |
| `comms` | Messaging and mail | `gmail-mcp-server`, `telegram-mcp` |
| `ops` | Automation, integrations, analytics | `composio`, `n8n`, `posthog` |

Selecting a group enables it plus `core`; `all` enables every server.
