# Contributing to MYRIAD APIXTRACT

Thanks for your interest in improving APIXTRACT. This guide covers the development setup, the conventions we follow and what a good pull request looks like.

## Ground rules

- Be respectful and constructive. Assume good intent.
- **Never** commit real credentials, captured production traffic or personal data. Use the fictional data in `examples/` or build your own fixtures with `.example` / `.test` hostnames and obviously fake values.
- Report security issues privately as described in [SECURITY.md](SECURITY.md), not in public issues.
- By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).

## Development setup

Requirements: Python 3.11+, Node.js 20+ and npm, Git. See the [README](README.md#installation) for distro-specific install commands (Debian/Ubuntu, Arch Linux, Fedora).

```bash
git clone https://github.com/Romeoxrizz/myriad-apixtract.git
cd myriad-apixtract

python3 -m venv .venv
.venv/bin/pip install -r requirements.txt

cd frontend && npm install && cd ..

.venv/bin/python scripts/seed_demo.py   # optional: fictional demo data
bash scripts/dev.sh                     # backend :8000 + Vite :5173
```

Open <http://127.0.0.1:5173>. The Vite dev server proxies `/api` to `http://127.0.0.1:8000` (override with `APIXTRACT_BACKEND_URL`).

To try the production setup, build the frontend and let FastAPI serve it:

```bash
npm run build                                   # → frontend/dist
.venv/bin/uvicorn backend.main:app --host 127.0.0.1 --port 8000
# open http://127.0.0.1:8000
```

## Project layout

```
backend/            FastAPI application
  api/              Route handlers (system, imports, explorer, builder, collections, generate)
  core/             Config, SQLite schema, security helpers (masking, SSRF guard), errors
  models/           Pydantic domain entities
  services/         Importers, parsers, request executor, store, generators, comparison, REA adapter
  tests/            pytest suite (uses a temporary database and a local test server)
frontend/           React + TypeScript + Vite + Tailwind CSS single-page app
  src/lib/          Typed API client and pure helpers (unit-tested with Vitest)
  src/components/   Shared UI building blocks
  src/pages/        One file per page (Dashboard, Explorer, Builder, Collections, Docs, Codegen, Compare, Imports, Settings)
examples/           Fictional sample files used by tests, the seed script and the UI
scripts/            seed_demo.py, dev.sh
docs/               Architecture, HTTP API reference, REA integration notes
```

## Making changes

### Backend

- Keep the layered structure: routes stay thin, business logic lives in `backend/services/`, validation in `backend/schemas/` or `backend/models/`.
- Every new behaviour needs tests in `backend/tests/`. Tests must not touch the internet: use the `local_server` fixture (a throwaway HTTP server on `127.0.0.1`) and the `example` / `import_example` fixtures.
- Never store unmasked secrets. Anything persisted goes through the masking helpers in `backend/core/security.py` / `backend/services/store.py`.
- Preserve the error envelope `{"error": {"code", "message", "details?"}}` by raising `ApiXtractError` subclasses from `backend/core/errors.py`.
- Run the suite:

  ```bash
  .venv/bin/python -m pytest backend/tests -q
  ```

### Frontend

- Use the typed client in `frontend/src/lib/api.ts` for every backend call. Don't invent endpoints or reshape responses — if the backend needs to change, change it there first, with tests.
- Put reusable pure logic in `frontend/src/lib/` and add Vitest tests next to it (`*.test.ts`).
- Reuse the component classes and primitives (`Panel`, `Button`, `EmptyState`, `ErrorBanner`, `LoadingBlock`, `Modal`, …) so pages stay visually consistent.
- Every data-driven view needs loading, error, empty and success states.
- Run the checks before opening a PR:

  ```bash
  npm run typecheck     # tsc --noEmit (strict)
  npm test              # Vitest unit tests
  npm run build         # production bundle → frontend/dist
  ```

- Keep imports tidy: `noUnusedLocals` and `noUnusedParameters` are enabled.

### Documentation

Update `README.md` or the relevant file in `docs/` when you change behaviour, configuration variables or API shapes. If you add an environment variable, document it in `.env.example` as well.

## Pull request checklist

- [ ] The change is focused and described clearly (what, why, how to verify).
- [ ] Backend tests pass (`.venv/bin/python -m pytest backend/tests -q`).
- [ ] Frontend typecheck, tests and build pass (`npm run typecheck && npm test && npm run build`).
- [ ] New behaviour has tests; new UI surfaces have loading/error/empty states.
- [ ] No secrets, real customer data or production captures are included.
- [ ] Docs and `.env.example` are updated when needed.

## Commit messages

Short, imperative summaries are preferred, for example:

```
Add savings summary to dashboard
Fix HAR import dropping query parameters
```

## Questions or ideas

Open a GitHub issue with the "question" or "enhancement" label, or start a discussion. For anything security-related, follow [SECURITY.md](SECURITY.md) instead.
