# MYRIAD APIXTRACT

**Understand APIs. Build Without Limits.**

APIXTRACT is a local-first workspace that turns captured API traffic and API descriptions into something you can explore, replay, document and ship code against. Import HAR captures, Postman collections, OpenAPI specs, cURL commands or request lists; browse every endpoint; send requests through a guarded executor; compare responses; and generate documentation and client code — all on your own machine, with no accounts, no cloud services and no telemetry.

Built by **MYRIAD** · MIT licensed · Backend: FastAPI + SQLite · Frontend: React + TypeScript + Vite + Tailwind CSS

---

## What you get

| Page | What it does |
| ---- | ------------ |
| **Dashboard** | Workspace overview: endpoint, collection and history counts, HTTP method and host breakdowns, auth schemes, recent imports and recent requests, plus quick links into the rest of the app. |
| **API Explorer** | Searchable, filterable endpoint catalogue (host, method, auth, source, starred) with pagination and a detail drawer showing request details, stored responses and inferred request/response schemas. Star endpoints, edit summaries/tags, copy as cURL, send to the Builder, save to a collection or delete. |
| **Request Builder** | Compose any HTTP request — method, URL, headers, query parameters, JSON/form/raw body and auth (Bearer, Basic, API key). Send it through the backend executor and inspect status, timing, headers and parsed body. Request history with one-click reload, copy as cURL and save to collection. |
| **Collections** | Group saved requests into collections. Create, rename and delete collections; run saved requests and view the response inline; open any request in the Builder; remove saved requests. |
| **Documentation** | Generate an OpenAPI 3 specification or a Markdown reference from all endpoints or a hand-picked subset. Copy or download the result. |
| **Code Generator** | Produce JavaScript, TypeScript, Python or cURL code — as a reusable client or standalone snippets — from chosen endpoints and/or saved requests. |
| **API Comparison** | Compare two response bodies. JSON is diffed structurally by path (added, removed, changed, type-changed); anything else gets a unified text diff. Load bodies straight from request history. |
| **Import Center** | Drag-and-drop, choose or paste HAR, Postman, OpenAPI/Swagger (JSON or YAML), cURL or request JSON. See imported endpoints, hosts and warnings; review and remove past imports. |
| **Settings** | Backend connection info, request timeout and response-size limits, the private-network testing switch (with explicit confirmation), workspace data counts, history clearing and the REA evidence-bundle export. |

Every page has loading, error, empty and success states, works on narrow screens and talks only to the real backend API.

## Tech stack

- **Backend** — Python 3.11+, FastAPI, Pydantic v2, Uvicorn, httpx, PyYAML, SQLite (standard library `sqlite3`).
- **Frontend** — React 19, TypeScript 5 (strict), Vite 6, Tailwind CSS 4, React Router 7, Lucide icons, Vitest.
- **Storage** — a single SQLite file at `data/apixtract.db` (configurable). No Docker, no external services.

Runs on any modern Linux distribution (including Arch Linux) and comfortably within 8 GB of RAM.

## Requirements

- Python **3.11** or newer
- Node.js **20** or newer with npm
- Git (to clone and contribute)

## Installation

### Arch Linux

```bash
sudo pacman -S --needed python nodejs npm git
git clone https://github.com/Romeoxrizz/myriad-apixtract.git
cd myriad-apixtract

python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

cd frontend && npm install && cd ..
```

> On Arch, always use the system `python` (not a stray `python2`). Prefer installing Python packages inside the virtualenv — if `pip` refuses with an "externally managed environment" message, check that the virtualenv is active (`which python` should point into `.venv/bin`).

### Debian / Ubuntu

```bash
sudo apt update
sudo apt install -y python3 python3-venv python3-pip nodejs npm git
git clone https://github.com/Romeoxrizz/myriad-apixtract.git
cd myriad-apixtract

python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

cd frontend && npm install && cd ..
```

### Fedora

```bash
sudo dnf install -y python3 python3-pip nodejs npm git
# then the same clone / venv / npm steps as above
```

### Run from an existing checkout

```bash
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
(cd frontend && npm install)
```

## Quick start

### 1. Optional: seed fictional demo data

```bash
.venv/bin/python scripts/seed_demo.py      # or: npm run seed
```

This imports the five fictional files from `examples/` through the real import pipeline and creates a demo collection, *Northwind Pay — Core flows*, with a few saved requests. It is idempotent — run it as often as you like; existing imports and saved requests are skipped. All hosts use reserved `.example` / `.test` domains and contain no real data.

### 2. Development mode (both servers with live reload)

```bash
bash scripts/dev.sh                         # or: npm run dev
```

- Frontend (open this): <http://127.0.0.1:5173>
- Backend API + interactive docs: <http://127.0.0.1:8000/api/docs>

The Vite dev server proxies `/api` to the backend. Override ports with `APIXTRACT_PORT` / `FRONTEND_PORT` if needed.

### 3. Production-style: one server, one port

```bash
npm run build                               # type-checks and builds frontend/dist
.venv/bin/uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

Open <http://127.0.0.1:8000>. FastAPI serves the built single-page app and falls back to `index.html` for client-side routes, while `/api/*` stays JSON. This is the leanest way to run APIXTRACT (no Node process needed at runtime).

> The server has **no built-in authentication**. Keep it bound to `127.0.0.1` unless you put your own auth and TLS in front of it.

### Using the app

1. **Import Center** — drop one of the files from `examples/` (or your own capture). Watch secrets get masked.
2. **API Explorer** — filter by host, method or auth scheme, open an endpoint and inspect its request, response and inferred schemas.
3. **Request Builder** — send an endpoint through the executor, replace masked placeholders with real credentials when you have them, and review the response.
4. **Collections** — save useful requests, run them later and share the structure with your team.
5. **Documentation** and **Code Generator** — export an OpenAPI/Markdown reference and client code for the endpoints you care about.
6. **API Comparison** — load two stored responses (or paste bodies) to see exactly what changed.
7. **Settings** — tune timeouts and limits, manage history and export an REA evidence bundle.

## Configuration

All environment variables are optional; defaults work out of the box. See [`.env.example`](.env.example) for a documented template.

| Variable | Default | Used by | Purpose |
| -------- | ------- | ------- | ------- |
| `APIXTRACT_DATA_DIR` | `./data` | backend | Where `apixtract.db` and `exports/` live. |
| `APIXTRACT_HOST` | `127.0.0.1` | uvicorn / scripts | Bind address for the backend. |
| `APIXTRACT_PORT` | `8000` | `scripts/dev.sh` | Backend port. |
| `APIXTRACT_CORS_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | backend | Allowed browser origins for direct API calls. |
| `APIXTRACT_MAX_UPLOAD_BYTES` | `20971520` (20 MB) | backend | Largest accepted import document. |
| `APIXTRACT_BACKEND_URL` | `http://127.0.0.1:8000` | Vite / `scripts/dev.sh` | Where `/api` is proxied in development. |
| `FRONTEND_PORT` | `5173` | `scripts/dev.sh` | Vite dev server port. |
| `APIXTRACT_REA_COMMAND` | `rea` | backend | Command name to probe for in the REA status card (never executed). |

Runtime settings (timeout, maximum response size, private-network testing) live in **Settings** and are stored in the database.

## Testing

```bash
# Backend — 126 pytest tests (temporary database + local test server, no internet needed)
.venv/bin/python -m pytest backend/tests -q

# Frontend — Vitest unit tests for the pure helpers (format, JSON, request translation)
npm test

# Type check + production build
npm run typecheck
npm run build
```

The backend suite covers importers (HAR, Postman, OpenAPI, cURL, JSON), endpoint discovery and schemas, request execution against a local test server, secret masking, the SSRF guard, collections, documentation and code generators, comparison and the REA adapter.

## Project structure

```
.
├── backend/
│   ├── api/              FastAPI routers: system, imports, explorer, builder, collections, generate
│   ├── core/             Config, SQLite schema/helpers, security (masking, SSRF guard), errors
│   ├── models/           Pydantic entities (RequestSpec, ImportedRequest, …)
│   ├── services/         Importers & parsers, store, HTTP executor, code/docs generators,
│   │                     comparison, REA adapter
│   ├── tests/            pytest suite
│   └── main.py           App factory, error envelopes, static frontend + SPA fallback
├── frontend/
│   ├── src/lib/          Typed API client (api.ts), request helpers, JSON, formatting, hooks
│   ├── src/components/   App shell, response viewer, code blocks, modals, toasts, form controls
│   ├── src/pages/        Dashboard, Explorer, Builder, Collections, Docs, Codegen, Compare,
│   │                     Imports, Settings, NotFound
│   └── vite.config.ts    Dev proxy, build output (dist/), Vitest config
├── examples/             Fictional sample API captures used by tests, seeding and the UI
├── scripts/              seed_demo.py, dev.sh
├── docs/                 ARCHITECTURE.md, API.md, REA_INTEGRATION.md
├── .env.example          Environment variable template
├── requirements.txt      Python dependencies
├── package.json          Convenience scripts (dev, build, test, seed, start)
├── CONTRIBUTING.md · SECURITY.md · LICENSE
```

## Security highlights

- **Masked secrets by design.** Credential-looking headers, query parameters and form fields are replaced with `••••••••` before anything is stored — in imports, saved requests, history and every export. Real credentials are never persisted, so placeholders must be re-entered in the Builder before replaying a request that needs them.
- **SSRF protection by default.** Outbound requests only allow `http(s)` and refuse localhost, private, link-local and other reserved address ranges. Enabling private-network testing requires an explicit confirmation both in the UI and in the API payload (`confirm_private_network: true`).
- **Bounded execution.** Requests time out and responses are size-capped and truncated safely; imports are size-limited and parsed as data only.
- **Local-first.** No telemetry, no external calls except the requests you explicitly send.

Read [SECURITY.md](SECURITY.md) for the full model and operator guidance.

## Documentation

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — how the backend, parsers, storage and frontend fit together.
- [docs/API.md](docs/API.md) — HTTP API reference with request/response shapes and error codes.
- [docs/REA_INTEGRATION.md](docs/REA_INTEGRATION.md) — what the REA/RAE status and export really do, and how to use the HAR bundle with external tooling.
- Interactive OpenAPI docs for the backend itself are served at `/api/docs` while the server runs.

## Contributing

Issues and pull requests are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) first — it covers the development setup, coding conventions and pull-request checklist. Security reports should follow [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE) © 2026 MYRIAD.

APIXTRACT is an independent tool. REA and Reverse API Engineer are separate open-source projects; see [docs/REA_INTEGRATION.md](docs/REA_INTEGRATION.md).
