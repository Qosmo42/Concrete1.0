# Contributing to VagaXcore

Thank you for your interest in contributing to **VagaXcore**! Every bug fix, source adapter, domain pack improvement, and documentation refinement helps candidates run transparent, local-first job triage.

## Development Setup

VagaXcore uses [`uv`](https://docs.astral.sh/uv/) and supports **Linux** and **Windows 11**.

```bash
git clone https://github.com/Taresu/vagaxcore.git
cd vagaxcore
uv sync --extra dev
```

Run the same checks used in CI before opening a pull request:

```bash
uv run ruff check src tests
uv run ruff check --select S src
uv run pytest -v
```

## Guidelines for Sources & Domain Packs

- **No mandatory logins or cookie scrapers:** never add collectors requiring personal credentials or session cookies (such as LinkedIn `li_at`). Optional API integrations must use BYOK keys loaded from local `.env`.
- **No mass auto-apply or keyword stuffing:** VagaXcore exists for honest, evidence-based triage where the candidate decides where to apply.
- **Anonymized test fixtures only:** never commit real candidate names, personal emails, resumes, machine-local paths, or `data/` files. Use fictional fixtures for tests.
- **Cross-platform defaults:** always specify `encoding="utf-8"` on file I/O, use `vagaxcore.core.platform_utils.atomic_write_text` / `atomic_replace`, and use `vagaxcore.core.storage.locked` (`filelock`) instead of `fcntl.flock`.
- **Security hygiene:** never use `shell=True`, `sh -c`, `hashlib.md5`, or `hashlib.sha1`. Validate external URLs via `safe_http_url` and keep Jinja2 `autoescape=True`.
- **Evidence-first Fit:** never inflate Fit scores with bonuses; keep unknown fields explicit (`null`/empty) instead of guessing.

## Pull Request Workflow

1. Check open issues or open a new one describing the problem or proposal.
2. Create a focused branch off `main` (e.g., `fix/...`, `feat/...`, `docs/...`).
3. Add or update unit tests covering your change.
4. Keep commits concise and imperative, and avoid mixing unrelated refactors with behavior changes.
5. Open a pull request referencing the related issue (e.g., `Closes #123`).

## License

By contributing to VagaXcore, you agree that your contributions will be licensed under the [MIT License](LICENSE).
