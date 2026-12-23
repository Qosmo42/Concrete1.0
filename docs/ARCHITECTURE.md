# Architecture

MYRIAD APIXTRACT is a two-part, local-first application: a FastAPI backend that owns all parsing, storage, execution and generation, and a React single-page frontend that presents it. This document explains how the pieces fit together and why.

## High-level view

```
┌──────────────────────────── Browser ────────────────────────────┐
│  React SPA (Vite build in frontend/dist)                         │
│                                                                  │
│  pages/        Dashboard · Explorer · Builder · Collections      │
│                Docs · Codegen · Compare · Imports · Settings     │
│  components/   AppShell, ResponseViewer, CodeBlock, modals, …    │
│  lib/api.ts    typed client — one function per backend route     │
└───────────────────────────────┬──────────────────────────────────┘
                                │  fetch("/api/…")  JSON
┌───────────────────────────────▼──────────────────────────────────┐
│  FastAPI app (backend/main.py)                                   │
│                                                                  │
│  api/          thin routers: system, imports, explorer,          │
│                builder, collections, generate                    │
│  schemas/      Pydantic request bodies                           │
│  models/       domain entities (RequestSpec, ImportedRequest…)   │
│  services/     business logic                                    │
│    importer + parsers/{har,postman,openapi,curl,json_list}       │
│    discovery (auth detection, schema inference)                  │
│    http_client (SSRF guard + guarded execution)                  │
│    store (SQLite persistence, masking on write)                  │
│    code_generator · docs_generator · comparison · rea_adapter    │
│  core/         config · database (schema) · security · errors    │
└───────────────────────────────┬──────────────────────────────────┘
                                │
                    data/apixtract.db (SQLite)
                    data/exports/rea/…   (REA bundles)
```

In development two processes run: Uvicorn on `:8000` and the Vite dev server on `:5173`, which proxies `/api` to the backend. In production the frontend is built to `frontend/dist` and FastAPI serves it directly, with an SPA fallback for client-side routes; `/api/*` always stays JSON.

## Backend

### Entry point and routing (`backend/main.py`)

- Creates the FastAPI app, registers CORS from `APIXTRACT_CORS_ORIGINS`, and mounts six routers under `/api`.
- Converts `ApiXtractError` subclasses into `{"error": {"code", "message", "details?"}}` responses and validation failures into a `422` with the same envelope and a readable `message`.
- When `frontend/dist/index.html` exists, mounts `/assets` and a catch-all route: unknown `/api/*` paths return a JSON 404, existing files are served, and every other path returns `index.html`. Without a build, `/` returns a small JSON message explaining how to build or run the dev server.
- Interactive API docs are exposed at `/api/docs` with the schema at `/api/openapi.json`.

### Layers

| Layer | Responsibility |
| ----- | -------------- |
| `api/` | Parse input, call services, shape the HTTP response. No business logic. |
| `schemas/` | Pydantic models for request bodies (`ImportIn`, `EndpointPatch`, `CollectionIn`/`CollectionPatch`, `SavedRequestIn`, `DocsIn`, `CodegenIn`, `CompareIn`, `SettingsPatch`, `ReaExportIn`). |
| `models/` | Shared entities: `RequestSpec`, `HeaderItem`, `AuthConfig`, `ImportedRequest`, `BodyType`, `AuthType`. |
| `services/` | Parsers, discovery, storage, request execution, generators, comparison, REA adapter. |
| `core/` | `config` (paths, defaults, env), `database` (schema, connection helpers, settings), `security` (masking, SSRF checks), `errors`. |

### Import pipeline

`POST /api/imports` → `importer.import_document(conn, kind, filename, content)`:

1. **Resolve kind** — an explicit kind is honoured; `auto` detects HAR / Postman / OpenAPI / cURL / request JSON from content and filename.
2. **Parse** — the matching parser in `services/parsers/` produces `ImportedRequest` items plus warnings. Parsers never execute or fetch anything.
3. **Normalise & sanitise** — `build_endpoint` derives host, path, query rows, body, status and auth; `_sanitise_record` runs the masking helpers so no usable credential reaches storage.
4. **Merge duplicates** — identical method + host + path (and body where relevant) collapse into one endpoint with an `occurrences` count.
5. **Persist** — a `sources` row records the file and stats; `endpoints` rows are inserted. Removing a source (`DELETE /api/imports/{id}`) cascades to its endpoints, while endpoints also discovered by other imports remain.

### Discovery and schemas

`services/discovery.py` inspects requests and responses to:

- detect the authentication scheme (`bearer`, `basic`, `api_key`, `cookie`, `custom`, `none`), including vendor headers such as `X-Store-Key`, and where it lives (header/query);
- infer a JSON-schema-like shape tree for request and response bodies (`request_shape`, `response_shape`), including objects, arrays, scalar leaves and `anyOf` for mixed types. The Explorer renders these as a flattened table.

Shapes and summaries are computed on demand from stored data, so they always reflect the masked representation.

### Storage (`services/store.py`, `core/database.py`)

SQLite tables: `sources`, `endpoints`, `collections`, `saved_requests`, `history`, `settings`. Foreign keys are enabled and connections are opened per request through `get_db` / `get_conn`.

Masking happens at the storage boundary:

- `mask_headers`, `mask_query_items`, `mask_url`, `mask_body` (in `core/security.py` / `services/text.py`) replace secret values with `••••••••`.
- Saved requests and history snapshots are built from `RequestSpec` via `_sanitised_request` / `history_request_snapshot`, which also strip tokens, passwords and API-key values from auth configs (`public_auth`).

Settings (`allow_private_network`, `request_timeout`, `max_response_bytes`) are stored as key/value rows with defaults from `config.py` and clamped on read.

### Request execution (`services/http_client.py`)

`POST /api/requests/execute` validates a `RequestSpec`, then:

1. Checks the URL scheme and resolves the host, rejecting blocked address ranges unless private-network testing is enabled.
2. Applies auth (header or query), enabled headers and query rows; JSON bodies are validated and sent with `Content-Type: application/json`.
3. Sends via `httpx` with the configured timeout, reading at most `max_response_bytes` (responses beyond the cap are truncated and flagged).
4. Records a history entry (masked request snapshot, response headers/body up to `DEFAULT_HISTORY_BODY_LIMIT`, timing, size) and returns the full execution result including parsed `json_body` when applicable.

Failures are returned as structured errors (`blocked_target`, `unsafe_target`, `timeout`, …) instead of stack traces, and are also visible in history.

### Generators and comparison

- `services/docs_generator.py` builds either an OpenAPI 3 document or a Markdown reference from selected endpoints (optionally restricted to one host).
- `services/code_generator.py` renders JavaScript, TypeScript, Python or cURL output as standalone snippets or a multi-function client. Identifiers are sanitised (for example Python's `delete` becomes `delete_request`).
- `services/comparison.py` compares two texts. If both (or either, where it looks like JSON) parse as JSON, it produces a structural diff of paths with `added` / `removed` / `changed` / `type_changed` kinds plus a unified text diff; otherwise it returns text-only results. Output is capped (`truncated`) for very large inputs.
- `services/rea_adapter.py` reports REA command availability and writes HAR evidence bundles (see [REA_INTEGRATION.md](REA_INTEGRATION.md)).

### Error model

`core/errors.py` defines `ApiXtractError` and subclasses carrying `code`, `message`, `status_code` and optional `details`. The frontend's `ApiError` mirrors this envelope, so pages can show the backend's message directly and branch on stable codes (for example `blocked_target` links to Settings).

## Frontend

### Structure

- `src/main.tsx` mounts `<BrowserRouter><ToastProvider><App/></ToastProvider></BrowserRouter>`.
- `src/App.tsx` declares routes: `/`, `/explorer`, `/builder`, `/collections`, `/docs`, `/codegen`, `/compare`, `/imports`, `/settings`, `*`. Every page except the Dashboard is lazy-loaded so each route ships as its own chunk.
- `src/components/AppShell.tsx` renders the sidebar (grouped navigation), a mobile drawer, and polls `/api/health` for the connection indicator.
- `src/lib/api.ts` is the single gateway to the backend: typed interfaces for every response shape and one `api.*` function per route, plus `ApiError`, `errorMessage` and `MASK`.
- `src/lib/request.ts` holds pure translation between the Builder's `RequestDraft` and the backend's `RequestSpec`-shaped payloads (`toRequestPayload`, `draftFromEndpoint`, `draftFromSaved`, `draftFromHistory`, `payloadFromSaved`, `hasMaskedValues`, …).
- `src/lib/json.ts`, `format.ts`, `download.ts`, `hooks.ts` provide JSON tokenisation/pretty-printing, formatting, clipboard/download helpers and small async/debounce/clock hooks.

### Data flow conventions

- Reads use `useAsync`, which aborts in-flight requests on unmount/dependency change and exposes `{data, error, loading, reload, setData}`. Pages render explicit loading, error (with retry), empty and success states.
- Mutations are plain async handlers that call `api.*`, surface failures through toast + inline error, and reload the affected query.
- Cross-page hand-offs use React Router `location.state`: Explorer → Builder (`{endpoint}`), Collections → Builder (`{saved}`), Builder → Compare (`{left}`), Dashboard → Collections (`?c=<id>`), Imports → Explorer. State is consumed once and cleared so refreshes start clean.
- Masked-value awareness: the Builder and Collections check `hasMaskedValues` on loaded requests and warn that `••••••••` will be sent literally unless real secrets are entered.

### Styling

Tailwind CSS v4 with design tokens declared in `src/index.css` (`@theme`): charcoal `ink-*` surfaces, cool grey `mist-*` text scale and the lime `signal-*` accent, plus semantic `get/post/put/patch/delete` colours. Reusable component classes (`.panel`, `.btn`, `.input`, `.tabs`, `.chip`, `.badge`, `.code-surface`, `.table-base`, …) live in the same file. Fonts are local system stacks — no external font or script requests.

## Testing strategy

- **Backend (pytest, 126 tests)** — endpoint-level tests through FastAPI's `TestClient` against a temporary SQLite database, plus focused unit tests per parser/service. Execution tests use a throwaway local HTTP server fixture; nothing touches the internet.
- **Frontend (Vitest, 50 tests)** — pure logic in `src/lib` (`format`, `json`, `request`), including payload translation, masking detection and URL/query handling.
- **Build checks** — `tsc --noEmit` in strict mode with unused-symbol checks, then `vite build`.

## Design trade-offs

- **Masking is irreversible.** Storing credentials hashed or encrypted would still leave a usable secret at rest; replacing values with a placeholder keeps the database safe to back up and share. The cost is that replaying a saved request requires re-entering secrets, which the UI makes explicit.
- **One process in production.** Serving the SPA from FastAPI removes the need for a separate web server or Node runtime; the trade-off is that the frontend must be rebuilt (`npm run build`) after changes.
- **No background workers.** Importing, execution and generation are synchronous request handlers. That keeps the system easy to run on a laptop and reason about; large HAR files are bounded by the upload limit.
- **SQLite.** A single file is portable, trivially backed up and fast enough for individual workspaces; it is not intended for many concurrent writers.
