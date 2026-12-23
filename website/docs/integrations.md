/integrations/
Agent setup
Connect CodeAtlas to a coding agent using project instruction files.

After installing the CLI as a development dependency, run this once from the project root and open a fresh agent session.

```sh
npx --no-install codeatlas setup
```

Setup detects executables on PATH, project instruction files and local agent configuration directories. A directory can outlive an installation. Use `--dry-run` to see the proposed files or explicitly select agents.

| Agent | Project instructions |
| --- | --- |
| [Codex](https://developers.openai.com/codex/guides/agents-md/) | `AGENTS.md`, or a nonempty `AGENTS.override.md` when present |
| [Claude Code](https://code.claude.com/docs/en/memory) | `CLAUDE.md` |
| [Cursor](https://cursor.com/docs/context/rules) | `.cursor/rules/codeatlas.mdc` with `alwaysApply: true` |

```sh
npx --no-install codeatlas setup --dry-run
npx --no-install codeatlas setup --agents all
npx --no-install codeatlas setup --agents codex,claude
npx --no-install codeatlas setup --remove
```

Setup adds a marked block asking agents to run `codeatlas edit` for cross-file edits, skip it for known single-file edits and read only missing lines. Rerun setup to update older blocks. The agent decides whether to follow the instructions. Setup uses the CLI installed in the target project's node_modules, the built CLI inside the CodeAtlas checkout, or `codeatlas` on PATH. It leaves global configuration and existing MCP registrations alone. No model or MCP server is required.

Rerunning updates the managed block. Keep personal instructions outside the markers. Setup refuses a conflicting Cursor rule or malformed markers. Removal preserves other text and deletes generated instruction files if nothing else remains. Add `.codeatlas/` to your ignore rules before committing project changes. Review instruction files before sharing them with your team.

[Codex](/integrations/codex/) · [Claude Code](/integrations/claude-code/) · [Cursor](/integrations/cursor/)
