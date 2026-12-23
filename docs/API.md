# HTTP API reference

All routes live under `/api` and exchange JSON. The interactive OpenAPI documentation for the running server is available at `/api/docs` (schema at `/api/openapi.json`).

## Conventions

### Error envelope

Every non-2xx response uses the same shape:

```json
{
  "error": {
    "code": "validation_error",
    "message": "url: URL is required.",
    "details": [{ "field": "url", "message": "URL is required." }]
  }
}
```

`details` is optional. Common codes:

| Code | HTTP | Meaning |
| ---- | ---- | ------- |
| `validation_error` | 422 | Request body or parameters failed validation (including a duplicate collection name). |
| `parse_error` | 422 | An import document could not be parsed as the requested or detected kind. |
| `not_found` | 404 | Unknown endpoint, collection, saved request, history entry, import source or API route. |
| `invalid_target` | 400 | Request URL is malformed, missing a scheme or hostname, has an invalid port, or its host could not be resolved. |
| `blocked_target` | 403 | The URL uses a scheme other than `http`/`https`, or its host is localhost / a private / a reserved address while private-network testing is off. |
| `file_too_large` | 413 | Import content exceeds `APIXTRACT_MAX_UPLOAD_BYTES`. |
| `unsupported_file` | 415 | Import content is binary (contains NUL bytes) or not valid UTF-8. |
| `request_failed` | 502 | The outbound request could not be completed (connection error, TLS failure, …). |
| `timeout` | 504 | The outbound request exceeded the configured `request_timeout`. |
| `feature_disabled` | 409 | The requested feature is switched off. |

### Masking placeholder

Secret values are replaced by the eight-bullet string `••••••••` (U+2022 × 8) before storage and in every generated artifact. Scheme prefixes (for example `Bearer`) may remain visible.

### Key shapes

**`HeaderItem` / query row**

```json
{ "key": "Accept", "value": "application/json", "enabled": true, "masked": false }
```

**`RequestSpec`** (input for execution, saved requests, code generation)

```json
{
  "name": "List customers",
  "method": "GET",
  "url": "https://api.example.com/v1/customers",
  "headers": [{ "key": "Accept", "value": "application/json" }],
  "query": [{ "key": "limit", "value": "20" }],
  "body": "",
  "body_type": "none",
  "auth": {
    "type": "bearer",
    "token": "",
    "username": "",
    "password": "",
    "api_key_name": "X-API-Key",
    "api_key_value": "",
    "api_key_in": "header"
  }
}
```

- `method` ∈ `GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS`.
- `body_type` ∈ `none, json, form, raw`. A body is sent only when it has content and `body_type` is not `none`; JSON bodies must parse.
- `auth.type` ∈ `none, bearer, basic, api_key`. Credentials are used for that call only and never stored.

---

## System

### `GET /api/health`

```json
{ "status": "ok", "name": "MYRIAD APIXTRACT", "company": "MYRIAD", "version": "1.0.0", "tagline": "Understand APIs. Build Without Limits." }
```

### `GET /api/dashboard`

```json
{
  "counts": { "endpoints": 23, "hosts": 5, "saved_endpoints": 2, "imports": 5, "collections": 1, "saved_requests": 5, "history": 4 },
  "has_data": true,
  "methods": [{ "method": "GET", "count": 12 }],
  "hosts": [{ "host": "api.northwind-pay.example", "count": 9 }],
  "auth_schemes": [{ "scheme": "bearer", "count": 8 }],
  "recent_imports": [Source],
  "recent_history": [HistoryItem],
  "settings": Settings
}
```

### `GET /api/settings`

```json
{ "settings": { "allow_private_network": false, "request_timeout": 15.0, "max_response_bytes": 2097152 } }
```

### `PUT /api/settings`

Body (`SettingsPatch`, all fields optional):

| Field | Type | Rules |
| ----- | ---- | ----- |
| `allow_private_network` | boolean | Turning it **on** while it is currently off requires `confirm_private_network: true`, otherwise the request is rejected with `422`. Turning it off never needs confirmation. |
| `request_timeout` | number | 1–120 seconds. |
| `max_response_bytes` | integer | 1024 – 10485760 (1 KB – 10 MB). |
| `confirm_private_network` | boolean | Explicit acknowledgement; default `false`. |

Response: `{ "settings": Settings, "changed": ["allow_private_network", …] }`. `changed` lists only fields whose stored value actually changed.

---

## Imports

### `POST /api/imports` → `201`

Body: `{ "kind": "auto" | "har" | "postman" | "openapi" | "curl" | "json", "filename": "checkout.har", "content": "<file text>" }`

Response (`ImportResult`):

```json
{
  "source": { "id": 3, "kind": "har", "name": "checkout.har", "filename": "checkout.har", "imported_at": "2026-01-04T10:00:00+00:00", "item_count": 9, "meta": {} },
  "kind": "har",
  "imported": 8,
  "requests": 9,
  "endpoint_ids": [21, 22, 23],
  "hosts": ["api.northwind-pay.example"],
  "warnings": ["1 repeated request(s) were merged into existing endpoints (their occurrence count was increased)."]
}
```

`imported` counts distinct endpoints stored by this import, `requests` counts parsed requests before merging. Warnings describe merged duplicates or skipped items.

### `GET /api/imports`

`{ "items": [Source] }` ordered newest first.

### `DELETE /api/imports/{source_id}`

`{ "deleted_source": 3, "deleted_endpoints": 8 }` — removes the source and the endpoints that belong only to it. Saved requests, collections and history are untouched.

---

## Endpoints (API Explorer)

### `GET /api/endpoints`

Query parameters (all optional): `search`, `host`, `method`, `auth` (scheme), `saved` (`true`/`false`), `source_id`, `tag`, `limit` (1–500, default 50), `offset` (default 0).

```json
{
  "items": [EndpointSummary],
  "total": 23,
  "limit": 50,
  "offset": 0,
  "facets": {
    "hosts": [{ "value": "api.example.test", "count": 4 }],
    "methods": [{ "value": "GET", "count": 12 }],
    "auth_schemes": [{ "value": "bearer", "count": 8 }]
  }
}
```

`EndpointSummary` fields: `id`, `source_id`, `source_kind`, `source_name`, `host`, `method`, `path`, `url`, `summary`, `description`, `tag`, `saved`, `occurrences`, `status_code`, `response_content_type`, `auth_scheme`, `has_response`, `response_size`, `created_at`.

### `GET /api/endpoints/{endpoint_id}`

Returns `EndpointDetail` — the summary fields plus:

`raw_path`, `query` (rows), `headers` (rows), `body`, `body_type`, `request_json`, `response_headers`, `response_body`, `response_json`, `auth` (`{scheme, location, name, description}`), `request_shape`, `response_shape` (schema trees or `null`).

### `PATCH /api/endpoints/{endpoint_id}`

Body (`EndpointPatch`, any subset): `{ "saved": true, "summary": "…", "description": "…", "tag": "…" }` (summary ≤ 160, description ≤ 4000, tag ≤ 60 characters). Returns the updated `EndpointDetail`.

### `DELETE /api/endpoints/{endpoint_id}`

`{ "deleted": 1 }`.

---

## Request execution & history

### `POST /api/requests/execute`

Body: `RequestSpec`. The backend resolves the URL, applies auth, headers, query rows and body, and enforces timeout / size limits and the SSRF guard.

```json
{
  "method": "GET",
  "url": "https://api.example.com/v1/customers?limit=20",
  "status_code": 200,
  "headers": [{ "key": "content-type", "value": "application/json" }],
  "body": "{\"items\": []}",
  "json_body": { "items": [] },
  "content_type": "application/json",
  "duration_ms": 184.2,
  "size_bytes": 13,
  "truncated": false,
  "received_at": "2026-01-04T10:00:01+00:00",
  "history_id": 17
}
```

Notes:

- `status_code` is the upstream status (including 4xx/5xx responses); transport or policy failures return an error envelope instead.
- `truncated` is `true` when the body exceeded `max_response_bytes`.
- `json_body` is the parsed body when the response is JSON, otherwise `null`.
- A history entry is created for every execution, with the request snapshot and response body masked/limited.

### `GET /api/history?limit=50&offset=0`

`limit` is 1–200 (default 50); `offset` is 0 or greater.

```json
{ "items": [HistoryItem], "total": 17, "limit": 50, "offset": 0 }
```

`HistoryItem`: `id`, `method`, `url` (masked), `status_code` (nullable), `duration_ms`, `size_bytes`, `error` (nullable), `created_at`, `ok`.

### `GET /api/history/{history_id}`

`HistoryDetail` = `HistoryItem` plus:

- `request`: `{ headers, query, body, body_type, auth }` — the masked snapshot;
- `response_headers`, `response_body`, `response_content_type`.

### `DELETE /api/history/{history_id}`

`{ "deleted": 1 }`.

### `DELETE /api/history`

`{ "deleted": 17 }` — clears every history entry.

---

## Collections

| Method & path | Body | Response |
| ------------- | ---- | -------- |
| `GET /api/collections` | — | `{ "items": [Collection] }` |
| `POST /api/collections` → `201` | `{ "name": "…", "description": "…" }` (name 1–80 chars, unique) | `Collection` |
| `GET /api/collections/{id}` | — | `CollectionDetail` (adds `requests: [SavedRequest]`) |
| `PATCH /api/collections/{id}` | any of `name`, `description` | `Collection` |
| `DELETE /api/collections/{id}` | — | `{ "deleted": 1 }` |
| `POST /api/collections/{id}/requests` → `201` | `SavedRequestIn` = `RequestSpec` + optional `name`, `from_endpoint_id` | `SavedRequest` |
| `PUT /api/collections/{id}/requests/{request_id}` | `SavedRequestIn` | `SavedRequest` |
| `DELETE /api/collections/{id}/requests/{request_id}` | — | `{ "deleted": 1 }` |

`Collection`: `id`, `name`, `description`, `created_at`, `updated_at`, `request_count`.

`SavedRequest`: `id`, `collection_id`, `name`, `method`, `url` (masked), `headers`, `query` (rows with `masked` flags where relevant), `body` (masked), `body_type`, `auth` (type and non-secret fields only), `created_at`, `updated_at`.

Deleting a collection cascades to its saved requests. Running a saved request is done from the frontend by sending its fields to `POST /api/requests/execute`; masked placeholders are sent literally, so real secrets must be entered first.

---

## Generators

### `POST /api/docs/generate`

Body (`DocsIn`):

| Field | Default | Notes |
| ----- | ------- | ----- |
| `title` | `"API Documentation"` | 1–120 chars |
| `version` | `"1.0.0"` | 1–30 chars |
| `description` | `""` | ≤ 1000 chars |
| `format` | `"openapi"` | `openapi` or `markdown` |
| `endpoint_ids` | `null` | `null`/omitted = every endpoint |
| `host` | `null` | Restrict the document to one host |

Response (`DocsResult`): `{ "format", "filename", "content", "endpoint_count", "warnings": [] }`.

### `POST /api/codegen`

Body (`CodegenIn`):

| Field | Rules |
| ----- | ----- |
| `language` | `javascript`, `typescript`, `python`, `curl` |
| `name` | 1–60 chars, used for the client identifier and filename |
| `mode` | `snippet` (standalone blocks) or `client` (reusable client with one function per request) |
| `requests` | 1–100 `RequestSpec` items |

Response (`CodegenResult`): `{ "language", "mode", "filename", "content" }`. Generated code contains masked/placeholder secrets, never real credentials.

### `POST /api/compare`

Body: `{ "left": "<text>", "right": "<text>" }`.

```json
{
  "mode": "json",
  "identical": false,
  "diffs": [{ "path": "status", "kind": "changed", "left": "pending", "right": "paid" }],
  "truncated": false,
  "summary": { "total": 2, "added": 1, "removed": 0, "changed": 1, "type_changed": 0 },
  "left_type": "object",
  "right_type": "object",
  "unified_diff": "--- left\n+++ right\n@@ …",
  "note": "optional explanation, e.g. when one side looks like JSON but failed to parse"
}
```

- `mode` is `json` when the bodies are compared structurally, otherwise `text`.
- `diffs[].kind` ∈ `added` (missing on the left), `removed` (missing on the right), `changed` (same type, different value), `type_changed`.
- `path` uses dot notation for object keys and `[index]` for arrays (`items[0].price`).
- `truncated` is `true` when the number of reported differences or the diff size hit the safety cap.

---

## REA integration

### `GET /api/rea/status`

```json
{
  "available": false,
  "command": "rea",
  "command_path": "",
  "configured_by_env": false,
  "rea_repo": "https://github.com/morluto/rea",
  "rae_repo": "https://github.com/kalil0321/reverse-api-engineer",
  "notes": "APIXTRACT does not run REA or Reverse API Engineer. …"
}
```

`available` only reports whether the command is on `PATH` (or configured through `APIXTRACT_REA_COMMAND`). Nothing is executed.

### `POST /api/rea/export`

Body: `{ "host": "api.example.test" | null, "endpoint_ids": [1, 2] | null }` (both optional; omit or `null` for all endpoints).

Response (`ReaExportResult`): `{ "directory", "files": ["exports/rea/…/evidence.har", "…/manifest.json", "…/README.md"], "entries", "har": {…}, "manifest": {…} }`. `directory` and `files` are relative to the data directory; files are written under `<data dir>/exports/rea/<timestamp>[-host]/` (`evidence.har`, `manifest.json`, `README.md`). The HAR, manifest and README contain masked headers and bodies only. See [REA_INTEGRATION.md](REA_INTEGRATION.md).
