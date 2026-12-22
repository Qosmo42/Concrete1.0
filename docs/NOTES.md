# Technical Notes

Detailed implementation and verification notes for [README.md](../README.md).

## Validation Rules

- **`POST /bookings`** requires a JSON object containing only `room_id`, `date`, `start_time`, and `booked_by`. Unexpected fields (including `id` and `status`) return `400`.
  - `room_id`: safe positive integer matching an existing room (`400` if invalid, `404` if not found).
  - `date`: valid calendar date formatted strictly as `YYYY-MM-DD` (leap years validated).
  - `start_time`: on-the-hour string (`"14:00"` or `"9:00"`, trimmed), within `[OPEN_HOUR, CLOSE_HOUR - 1]`.
  - `booked_by`: non-empty string after trimming, maximum 100 characters.
- **`GET /slots` & `GET /bookings`**: reject duplicate query keys, bracket/array-style query params (`date[]=...`), invalid dates, and non-positive-integer `room_id` with `400`. Unknown `room_id` on `/slots` returns `404`.
- **`GET /bookings/:id` & `DELETE /bookings/:id`**: require a safe positive integer ID (`400` otherwise). Cancelling runs inside a SQLite transaction to avoid check-then-update races.
- **Payloads & errors**: JSON bodies over Express's 100 KB limit return `413`; invalid JSON and malformed URL encodings return `400`. Error bodies use `{ "error": "..." }` with no stack traces or SQL internals.

## Database Schema & Indexes

SQLite runs with `journal_mode = WAL`, `busy_timeout = 5000`, and `foreign_keys = ON`. Rooms (`Room A`, `Room B`, `Room C`, ids `1–3`) are seeded idempotently with `INSERT OR IGNORE`.

- `bookings` enforces:
  - `CHECK (date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]')`
  - `CHECK (hour BETWEEN 0 AND 23)`
  - `CHECK (length(trim(booked_by)) > 0)`
  - `CHECK (status IN ('active','cancelled'))`
  - `FOREIGN KEY (room_id) REFERENCES rooms(id)`
- Partial unique index `uniq_active_slot (room_id, date, hour) WHERE status = 'active'` prevents double booking while allowing multiple cancelled history rows for the same slot.
- Partial index `idx_bookings_date_active (date, room_id, hour) WHERE status = 'active'` backs date-scoped slot queries (`EXPLAIN QUERY PLAN` uses `SEARCH bookings USING INDEX idx_bookings_date_active (date=?)`).
- All SQL queries in `src/` are parameterized.

## Security Hardening

- `x-powered-by` is disabled.
- `X-Content-Type-Options: nosniff` is set on responses.
- `app.set('json escape', true)` escapes `<`, `>`, and `&` in serialized JSON output.

## Configuration & Lifecycle

Startup environment variables are validated before opening the database or listening (`parseConfig` in `src/server.js`); invalid values exit immediately with a non-zero status and message on stderr:

- `PORT`: integer `1–65535` (default `3000`)
- `DB_FILE`: non-empty path (default `bookings.db`)
- `OPEN_HOUR`: integer `0–23` (default `9`)
- `CLOSE_HOUR`: integer `1–24`, must be `> OPEN_HOUR` (default `18`)
- `ALLOW_PAST`: `"true"` or `"false"` (default `false`)

`src/server.js` handles `SIGTERM` and `SIGINT` by setting `Connection: close` on in-flight responses, stopping new connections, closing idle keep-alive sockets after active responses finish, enforcing a 5s force-close timeout (`unref()`'d), and closing the SQLite handle cleanly. Note: on Windows, Node terminates the process directly on `SIGTERM`, so graceful signal handling applies natively on POSIX/Linux/Docker.

`/health` executes `SELECT 1` against the database and returns `503` if unavailable.

## Why `.npmrc` Is Committed

`.npmrc` sets `ignore-scripts=true` because `better-sqlite3@13.2.0` bundles prebuilt N-API binaries (declared with `"gypfile": false` on npm), yet npm 11 can still synthesize `node-gyp rebuild` when `binding.gyp` and `package-lock.json` are present. Keeping `.npmrc` ensures `npm install` works out of the box without C++ build tools.

## Tests & Coverage

- `test/api.test.js`: 10 core integration tests.
- `tests/edge/`: 38 edge-case tests covering happy path, double booking, concurrency (including multi-connection WAL races), input validation, time/timezone/DST rules, cancellation, SQLi/security, HTTP behaviour, DB integrity/persistence, and operational checks.
- `tests/edge/sql-proofs.js`: standalone raw SQL verification script (`node tests/edge/sql-proofs.js`) proving schema, idempotent seeding, constraints, rollback, and index usage.
- Latest run (`node --test --experimental-test-coverage`): `48/48` passed, `96.05%` line / `91.24%` branch / `93.94%` function coverage (`app.js` `98.66%`, `db.js` `100.00%`, `server.js` `88.71%`).

## Trade-offs & Known Limitations

- **Embedded SQLite vs external DB:** Zero external setup and ACID single-node guarantees, at the cost of a single-writer lock (`busy_timeout` mitigates contention, but horizontal multi-host scaling would need Postgres/MySQL).
- **Local wall-clock time:** Slot booking checks compare against the server's local date/hour; `created_at` and `cancelled_at` use SQLite UTC `datetime('now')`.
- **Out of scope by design:** Authentication, authorization, CORS configuration, and rate limiting are not included.
