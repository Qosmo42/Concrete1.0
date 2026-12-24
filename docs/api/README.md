# API reference

The OpenModmail HTTP API is served under `/api/v1`. Every instance also serves an interactive OpenAPI reference at `/api/docs` and the raw document at `/api/docs/json`. This page covers the concepts; the OpenAPI reference lists every request and response schema.

**On this page:** [Authentication](#authentication) · [Conventions](#conventions) · [Endpoints](#endpoints) · [Examples](#examples) · [Realtime](#realtime)

In the examples, `APP_URL` is the public URL of your instance and `OMK_KEY` is an API key:

```bash
export APP_URL=https://support.example.com
export OMK_KEY=omk_your_api_key
```

## Authentication

| Method             | Used by                  | How to send it                                                            |
| ------------------ | ------------------------ | ------------------------------------------------------------------------- |
| **API key**        | Integrations and scripts | `Authorization: Bearer omk_...`                                           |
| **Session cookie** | The dashboard            | Session cookie, plus the `x-csrf-token` header on state-changing requests |

### API keys

- Create keys under **Configuration > API management**, or with `POST /api-keys`. The full key is shown **once**.
- Each key carries **scopes**, which are permission names such as `tickets.read` or `tickets.reply` (see [Permissions](../configuration/permissions.md)). A key can never be given a scope that its creator does not hold.
- Keys are stored hashed. Revoke a key with `DELETE /api-keys/:id`.
- Keep keys out of source control and browser code.

### Sessions and CSRF

Browser sessions use an HTTP-only cookie. Requests that change state must send the session's CSRF token in `x-csrf-token`, and the request `Origin` must be your `APP_URL` (or listed in `ALLOWED_ORIGINS`). API-key requests are not subject to CSRF checks.

## Conventions

### Pagination

List endpoints accept `page` (default `1`) and `pageSize` (default `25`, maximum `100`) and return:

```json
{ "items": [], "total": 0, "page": 1, "pageSize": 25 }
```

### Thread filters

`GET /tickets` accepts these query parameters:

| Parameter                            | Values                                                                       |
| ------------------------------------ | ---------------------------------------------------------------------------- |
| `status`                             | Comma-separated: `OPEN`, `PENDING`, `WAITING_FOR_USER`, `RESOLVED`, `CLOSED` |
| `priority`                           | `LOW`, `NORMAL`, `HIGH`, `URGENT`                                            |
| `assignee`                           | A user id, `me`, or `unassigned`                                             |
| `teamId`, `categoryId`, `customerId` | Filter by id                                                                 |

Other parameters, including text search, are listed in the OpenAPI reference.

### Errors

```json
{ "error": { "code": "forbidden", "message": "Missing permission: tickets.reply" } }
```

| Code           | HTTP | Meaning                                              |
| -------------- | ---- | ---------------------------------------------------- |
| `bad_request`  | 400  | Invalid input                                        |
| `unauthorized` | 401  | Missing or invalid credentials                       |
| `forbidden`    | 403  | The caller lacks a permission or an untrusted origin |
| `not_found`    | 404  | The resource does not exist in your workspace        |
| `conflict`     | 409  | The change conflicts with the current state          |
| `rate_limited` | 429  | Too many requests                                    |
| `internal`     | 500  | Unexpected server error                              |

`error.code` is stable and safe to branch on. `error.message` is for humans; do not parse it.

### Rate limits

The API allows 600 requests per minute per client IP overall. Login, registration and password-reset routes use a stricter limit (`AUTH_RATE_LIMIT_MAX`, default 10 per minute). When limited you receive `429`; back off and retry.

### Idempotency

`POST /tickets/:id/reply` accepts an `Idempotency-Key` header. A repeated key returns the original message with status `200` instead of creating a second one (`201` is returned for the first). Use one key per logical reply and reuse it only when retrying that reply.

### Delivery status

Messages carry a `deliveryStatus`: `PENDING`, `DELIVERED`, `FAILED` or `NOT_APPLICABLE` (internal notes and system messages). A reply is stored immediately and delivered to Discord asynchronously by the bot, so `PENDING` is normal for a moment. Retry a failed message with `POST /messages/:id/retry`.

### Hidden names

Each message stores `authorName` (the real staff name, for your team) and `publicName` (what the customer saw: the staff member's hidden name if set, otherwise the real name).

## Endpoints

Permissions shown are the ones required for the caller (or the key's scopes).

### Threads and messages

| Method   | Path                    | Description                                                       |
| -------- | ----------------------- | ----------------------------------------------------------------- |
| `GET`    | `/tickets`              | List threads (filter, search, paginate)                           |
| `GET`    | `/tickets/:id`          | Get a thread                                                      |
| `PATCH`  | `/tickets/:id`          | Update priority, status, subject, tags or category                |
| `DELETE` | `/tickets/:id`          | Permanently delete a thread (`tickets.delete`, Owner only)        |
| `GET`    | `/tickets/:id/messages` | List messages                                                     |
| `POST`   | `/tickets/:id/reply`    | Reply to the customer, or add an internal note (`internal: true`) |
| `POST`   | `/tickets/:id/claim`    | Claim a thread                                                    |
| `POST`   | `/tickets/:id/unclaim`  | Release a thread                                                  |
| `POST`   | `/tickets/:id/assign`   | Assign or transfer to a staff member and/or team                  |
| `POST`   | `/tickets/:id/close`    | Close a thread                                                    |
| `POST`   | `/tickets/:id/reopen`   | Reopen a thread                                                   |
| `POST`   | `/tickets/:id/read`     | Mark as read for the current user                                 |
| `GET`    | `/tickets/:id/events`   | Thread audit history                                              |
| `POST`   | `/messages/:id/retry`   | Retry delivery of a failed message                                |
| `POST`   | `/uploads`              | Upload a file (multipart); returns a descriptor for `/reply`      |
| `GET`    | `/uploads/:name`        | Download an uploaded file                                         |

### Customers

| Method  | Path             | Description                        |
| ------- | ---------------- | ---------------------------------- |
| `GET`   | `/customers`     | List customers                     |
| `GET`   | `/customers/:id` | Get a customer with thread history |
| `PATCH` | `/customers/:id` | Update notes or blocked state      |

### Staff, teams and roles

| Method           | Path             | Description                                                     |
| ---------------- | ---------------- | --------------------------------------------------------------- |
| `GET`            | `/staff`         | List staff (includes hidden name and linked Discord username)   |
| `POST`           | `/staff`         | Grant an existing account access, or create one with a password |
| `PATCH`          | `/staff/:userId` | Change a staff member's role or team                            |
| `DELETE`         | `/staff/:userId` | Remove a staff member                                           |
| `GET`/`POST`     | `/teams`         | List or create teams                                            |
| `DELETE`         | `/teams/:id`     | Delete a team                                                   |
| `GET`/`POST`     | `/roles`         | List roles or create a custom role                              |
| `PATCH`/`DELETE` | `/roles/:id`     | Edit or delete a custom role                                    |

You can only manage or grant roles whose permissions you hold.

### Settings and categories

| Method           | Path              | Description                                                  |
| ---------------- | ----------------- | ------------------------------------------------------------ |
| `GET`            | `/settings`       | Workspace settings and branding                              |
| `PATCH`          | `/settings`       | Update settings, branding and the bot status                 |
| `GET`/`POST`     | `/categories`     | List or create thread categories (with optional form fields) |
| `PATCH`/`DELETE` | `/categories/:id` | Edit or delete a category                                    |

### Integrations

| Method           | Path                       | Description                                           |
| ---------------- | -------------------------- | ----------------------------------------------------- |
| `GET`            | `/integrations`            | Integration status and the integration catalog        |
| `PATCH`          | `/guilds/:id`              | Configure a linked server (thread category, role map) |
| `GET`/`POST`     | `/api-keys`                | List or create API keys                               |
| `DELETE`         | `/api-keys/:id`            | Revoke an API key                                     |
| `GET`/`POST`     | `/webhooks`                | List or create webhooks (the secret is shown once)    |
| `PATCH`/`DELETE` | `/webhooks/:id`            | Edit or delete a webhook                              |
| `GET`            | `/webhooks/:id/deliveries` | Recent deliveries                                     |

### Analytics, audit and notifications

| Method | Path                  | Description                                   |
| ------ | --------------------- | --------------------------------------------- |
| `GET`  | `/analytics/overview` | Dashboard overview statistics                 |
| `GET`  | `/analytics/trends`   | Time series, workload and category breakdowns |
| `GET`  | `/audit`              | Workspace audit log                           |
| `GET`  | `/notifications`      | Your notifications                            |
| `POST` | `/notifications/read` | Mark all read                                 |

### Account and authentication

`/auth/register`, `/auth/login`, `/auth/logout`, `/auth/me`, `/auth/profile`, `/auth/preferences`, `/auth/password`, `/auth/sessions`, `/auth/forgot-password`, `/auth/reset-password`, `/auth/config`, and the Discord routes `/auth/discord` (start login or link, and `DELETE` to unlink) and `/auth/discord/callback`. These serve the dashboard; scripts normally use API keys instead.

### System

| Method | Path      | Auth | Description  |
| ------ | --------- | ---- | ------------ |
| `GET`  | `/health` | None | Health check |

## Examples

### List open threads

```bash
curl -s -H "Authorization: Bearer $OMK_KEY" \
  "$APP_URL/api/v1/tickets?status=OPEN&pageSize=10"
```

### Reply to a thread

```bash
curl -s -X POST \
  -H "Authorization: Bearer $OMK_KEY" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: $(uuidgen)" \
  -d '{"content": "Thanks for reaching out, we are looking into it."}' \
  "$APP_URL/api/v1/tickets/<ticket-id>/reply"
```

### Add an internal note

Internal notes are visible to staff only and are never delivered to Discord:

```bash
curl -s -X POST \
  -H "Authorization: Bearer $OMK_KEY" \
  -H "Content-Type: application/json" \
  -d '{"content": "Checked billing, refund issued.", "internal": true}' \
  "$APP_URL/api/v1/tickets/<ticket-id>/reply"
```

## Realtime

The dashboard connects with Socket.IO at `/socket.io`, authenticated by the session cookie (or an API key). Connections are checked against the allowed origins and can only join rooms their permissions allow: `ws:` for workspace-wide thread events, `ticket:` for a conversation and `user:` for personal notifications.

## See also

- [Webhooks](webhooks.md)
- [Permissions and roles](../configuration/permissions.md)
- [Architecture](../../ARCHITECTURE.md)
