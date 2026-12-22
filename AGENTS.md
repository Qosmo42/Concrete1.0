# AGENTS.md

Guidance for coding agents working in this repository.

## Commands

- Install editable without dependencies: `python -m pip install --no-deps -e .`
- Run tests: `python -m unittest discover -s tests -v`
- Validate every skill and the local environment: `defenderskills validate && defenderskills doctor`
- List the catalog: `defenderskills list`
- Try the fixtures:
  - `defenderskills triage-eml fixtures/sample_phish.eml`
  - `defenderskills summarize-log fixtures/sample_events.jsonl`
  - `defenderskills timeline fixtures/sample_events.jsonl`
- Scaffold a skill: `python scripts/scaffold_skill.py <kebab-name> --category <track> --description "<one-line description>" --root .`

## Rules

- Keep `dependencies = []`; runtime code must use the Python standard library only and support Python 3.10+.
- Never add outbound network code, telemetry, API keys, or offensive payloads/capabilities.
- Keep every analyzer read-only: no writes to evidence, no payload execution, no host or account changes.
- Confine MCP file access through `_safe_path()`; keep defanged output as the default and reject invalid `paths` types.
- Add or edit skills through `scripts/scaffold_skill.py` or matching structure. Frontmatter must contain `name`, `description`, and `category`; keep the whole frontmatter block and the description each at 260 characters or fewer. Use kebab-case names matching the directory.
- Run `defenderskills validate` and the unittest suite after changes. The CI zero-network gate scans `src/defenderskills/`; keep forbidden-call detector literals split so the scanner does not match itself.
- Skills in `skills/<name>/scripts/` are scanned for network patterns by the validator, so do not place any outbound-network code there.

## Layout

- `src/defenderskills/`: stdlib-only analyzers, catalog validator, JSON-RPC 2.0 stdio MCP server, and CLI.
- `skills/<name>/SKILL.md`: progressive-disclosure defensive playbooks in eight tracks.
- `scripts/scaffold_skill.py`: hardened skill generator.
- `fixtures/`: offline sample `.eml` and JSONL evidence.
- `tests/`: unit and end-to-end tests, including MCP confinement and safety regressions.
- `.claude-plugin/plugin.json`: Claude Code plugin manifest.
