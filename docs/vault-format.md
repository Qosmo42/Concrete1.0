# Vault format

A vault is any folder containing `brain.yaml`. brainpack finds it via `--vault`, `$BRAINPACK_HOME`, the current
folder or its parents, then `~/.brainpack`.

## brain.yaml
```yaml
name: my-brain
targets: [claude, codex, gemini, opencode]   # used by `brainpack sync` without -t
```

## identity.md, instructions.md
Free Markdown. Headings are nested under the context file's own headings automatically.

## memory/*.md
Dated bullets, one fact per line: `- 2026-05-01: Prefers uv over pip`. Any file name works; the
starter has `preferences`, `decisions` and `facts`. Written by you, by `/remember`, or by the MCP `remember` tool.

## skills/<name>/SKILL.md
The open Agent Skills format: YAML frontmatter with `name` (lowercase-hyphenated, equal to the folder name) and
`description` (what it does + when to use it, ≤ 1024 chars), then instructions. Other files in the folder
(`scripts/`, `references/`, `assets/`) are copied along to tools with native skills.

## agents/<name>.md
```markdown
---
name: reviewer
description: When to delegate to this agent.
tools: [read, web]        # generic: read, write, edit, shell, web, todo (tool-specific names pass through)
model: sonnet             # optional, passed to tools that support it
---
System prompt…
```

## commands/<name>.md
```markdown
---
description: What the command does
argument-hint: <topic>
---
Prompt using $ARGUMENTS (rewritten to {{args}} for Gemini, ${input:args} for Copilot).
```

## mcp.yaml
```yaml
servers:
  local-server:
    command: npx
    args: ["-y", "some-mcp-server"]
    env: { API_KEY: "${SOME_API_KEY}" }     # never a literal secret
  remote-server:
    url: https://example.com/mcp
    headers: { Authorization: "Bearer ${EXAMPLE_TOKEN}" }
  claude-only:
    command: uvx
    args: [thing]
    targets: [claude]                        # optional: limit to some tools
```

## knowledge/, history/, handoffs/
Free Markdown. `knowledge/` is listed in every tool's context; `history/` (imports) and `handoffs/` are searchable
through MCP. `.brainpack/` holds sync state and backups — keep it out of git (the starter `.gitignore` does).
