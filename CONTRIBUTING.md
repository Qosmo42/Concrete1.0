# Contributing

```bash
git clone https://github.com/aliabusaleh/BrainPack-portable-ai-memory && cd BrainPack-portable-ai-memory
python -m venv .venv && . .venv/bin/activate && pip install -e '.[dev]'
pytest -q && ruff check src tests
```

## Add a tool (target)
1. Create `src/brainpack/targets/<tool>.py` with a `Target` subclass: set `name`, `title`, `scopes`, the
   `native_*` flags, and implement `ops(vault, scope, root)` returning plan ops:
   - `BlockOp(path, text)` for files users also edit (a marked block is managed),
   - `FileOp(path, content)` for files brainpack fully owns,
   - `JsonOp(path, key, entries)` for MCP entries in JSON configs.
2. Register it in `src/brainpack/targets/__init__.py`.
3. Add a row to the README table and `docs/targets.md`, link the tool's official docs in the PR, and add a test.

## Add an importer
Add a function to `src/brainpack/importers.py` (tool configs) or a parser to `src/brainpack/history.py`
(chat exports), and register it in `SOURCES` / `EXPORTS`. Importers must never overwrite vault files and must turn
secrets into `${ENV_VAR}` references.

## Ground rules
- No network calls and no telemetry in the CLI. Keep dependencies at PyYAML.
- Never write a secret to disk; never touch user content outside managed blocks and owned entries.
- Every behaviour change comes with a test.
