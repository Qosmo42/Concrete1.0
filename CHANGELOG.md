# Changelog

All notable changes to Agentguard are documented in this file.

## [0.1.0] - 2026-12-20

### Added
- YAML rule engine (`agentguard/rules.py`) with 11 default safety rules (`rules/default.yaml`).
- Command checker (`agentguard/checker.py`) handling chained commands (`&&`, `||`, `;`, `|`, subshells) and basic obfuscation (extra whitespace, quotes, backslashes, line continuations).
- Claude Code `PreToolUse` hook config generator and JSON payload handler (`agentguard/hooks.py`).
- Returns `{}` on allowed hook checks so Claude Code's built-in safety prompts are never bypassed.
- SQLite audit logger and JSON Lines exporter (`agentguard/logger.py`).
- Read-only FastAPI + vanilla HTML/CSS/JS replay dashboard (`agentguard/dashboard/`) with dark/light theme toggle, search, decision filters, session sidebar, expandable cards, keyboard shortcuts, and empty state.
- Typer CLI (`agentguard/cli.py`): `init`, `check`, `run`, `hook`, `dashboard`, `export`, `stats`, and `version`.
- Unit and end-to-end test suite (`tests/`), SVG logo & wireframe (`docs/design/`), docs, examples, GitHub Actions CI, and issue/PR templates.
