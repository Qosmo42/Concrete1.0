# CLAUDE.md

Read and follow [AGENTS.md](AGENTS.md) for architecture, conventions, cross-platform rules, testing commands, and privacy boundaries.

Key reminders:
- Never commit `data/` or `.env`.
- Keep all private candidate context strictly local inside `data/`.
- Never add auto-apply bots, keyword stuffing, or logged-in `li_at` scrapers.
- Run `uv run ruff check src tests` and `uv run pytest -v` before committing.
