## Summary

- Related issue: `Closes #`
- Describe what changed and why.

## Checklist

- [ ] No private data, API keys, `.env`, `data/`, or machine-local paths included.
- [ ] Respects VagaXcore principles (no login/cookie scraping, no mass auto-apply, honest ATS-aware framing).
- [ ] Cross-platform safe (`encoding="utf-8"`, `atomic_write_text`, `filelock`, no `shell=True`).
- [ ] Tests added/updated using anonymized fixtures.
- [ ] Ran `uv run ruff check src tests`, `uv run ruff check --select S src`, and `uv run pytest -v`.
