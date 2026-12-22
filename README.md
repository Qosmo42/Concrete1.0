# Meeting Room Booking API

![Node.js](https://img.shields.io/badge/Node.js-22%2B-339933?logo=node.js&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-better--sqlite3-003B57?logo=sqlite&logoColor=white)
![License](https://img.shields.io/badge/License-MIT-blue)

A reliable REST API for booking **3 meeting rooms in 1-hour slots** (`09:00–18:00` by default). Designed with database-enforced concurrency safety so the same slot can never be double-booked, even under simultaneous requests.

---

## Features

- **Zero double bookings** — enforced at the SQLite layer via a partial unique index, not a racy read-before-write check.
- **Full booking lifecycle** — list rooms, query free slots, create bookings, inspect active bookings, and cancel while preserving history.
- **Strict input validation & security** — allowlisted JSON fields, calendar/leap-year date validation, parameterized SQL, `nosniff`, HTML-safe JSON escaping, and consistent JSON errors without stack traces.
- **Production-ready lifecycle** — startup environment validation, DB-aware `/health` checks (`200`/`503`), and graceful `SIGTERM`/`SIGINT` shutdown draining in-flight requests.
- **Zero external infrastructure** — embedded SQLite in WAL mode with automatic schema creation and idempotent seeding on first start.

---

## Quick Start

**Prerequisite:** **Node.js 22+** (required by `better-sqlite3@13.2.0`).

```bash
npm install
npm start          # Starts the server at http://localhost:3000
```

Run the test suites:

```bash
npm test           # Full suite: unit + edge tests (48 tests)
npm run test:unit  # Core API tests (10 tests)
npm run test:edge  # Edge-case, concurrency & operational tests (38 tests)
node tests/edge/sql-proofs.js  # Standalone raw SQL constraint & index proofs
```

> **Note:** This repository commits `.npmrc` (`ignore-scripts=true`) so `npm install` uses the bundled prebuilt N-API binary for `better-sqlite3` without requiring local C++ build tools. See [docs/NOTES.md](docs/NOTES.md) for details.

---

## Configuration

All environment variables are optional and validated on startup (invalid values exit immediately with a non-zero code):

| Variable | Default | Valid Range / Values | Description |
|---|---|---|---|
| `PORT` | `3000` | Integer `1–65535` | HTTP port to bind |
| `DB_FILE` | `bookings.db` | Non-empty file path | SQLite database file path |
| `OPEN_HOUR` | `9` | Integer `0–23` | First bookable slot start hour |
| `CLOSE_HOUR` | `18` | Integer `1–24` (`> OPEN_HOUR`) | End of last bookable slot |
| `ALLOW_PAST` | `false` | `"true"` or `"false"` | Allow booking slots that have already started |

Three rooms (`Room A`, `Room B`, `Room C`, IDs `1–3`) are seeded automatically and idempotently on startup.

---

## API Reference

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/health` | Health and DB readiness check (`200` or `503`) |
| `GET` | `/rooms` | List all 3 meeting rooms |
| `GET` | `/slots?date=YYYY-MM-DD[&room_id=1]` | List available 1-hour slots per room for a date |
| `POST` | `/bookings` | Book a 1-hour slot |
| `GET` | `/bookings[?date=YYYY-MM-DD][&room_id=1]` | List active bookings (filterable by date and/or room) |
| `GET` | `/bookings/:id` | Retrieve a single active booking |
| `DELETE` | `/bookings/:id` | Cancel a booking (keeps history, frees the slot) |

### Example Workflow

```bash
# 1. List free slots for a date
curl "http://localhost:3000/slots?date=2099-06-15"

# 2. Book Room B, 14:00-15:00
curl -X POST http://localhost:3000/bookings \
  -H "Content-Type: application/json" \
  -d '{"room_id":2,"date":"2099-06-15","start_time":"14:00","booked_by":"Siva"}'
```

Response (`201 Created`):

```json
{
  "id": 1,
  "room_id": 2,
  "room_name": "Room B",
  "date": "2099-06-15",
  "start_time": "14:00",
  "end_time": "15:00",
  "booked_by": "Siva"
}
```

Booking the same slot again returns `409 Conflict`:

```json
{ "error": "That slot is already booked" }
```

Cancel the booking to free the slot again:

```bash
# 3. Cancel booking #1
curl -X DELETE http://localhost:3000/bookings/1
```

Response (`200 OK`):

```json
{
  "message": "Booking cancelled",
  "booking": {
    "id": 1,
    "room_id": 2,
    "room_name": "Room B",
    "date": "2099-06-15",
    "start_time": "14:00",
    "end_time": "15:00",
    "booked_by": "Siva"
  }
}
```

### Status Codes

| Code | Meaning |
|---|---|
| `200` | OK (read or cancelled) |
| `201` | Booking created |
| `400` | Invalid input, malformed URL/JSON, or unexpected body field |
| `404` | Route, room, or active booking not found |
| `405` | HTTP method not allowed (`Allow` header included) |
| `409` | Slot already booked or booking already cancelled |
| `413` | JSON request body exceeds 100 KB |
| `503` | Database unavailable |

All error responses share a consistent JSON shape: `{ "error": "<message>" }`.

---

## How Double Booking Is Prevented

Checking "is this slot free?" in application code before inserting leaves a race window under concurrent traffic. Instead, the database itself enforces uniqueness with a partial index:

```sql
CREATE UNIQUE INDEX IF NOT EXISTS uniq_active_slot
  ON bookings (room_id, date, hour) WHERE status = 'active';
```

When multiple requests target the same `(room_id, date, hour)` at the same time, SQLite lets exactly one `INSERT` succeed (`201`) and rejects every other request with `SQLITE_CONSTRAINT_UNIQUE`, which the API maps cleanly to `409`. Cancelling updates `status` to `'cancelled'` (inside a transaction) so audit history is retained while immediately freeing the slot for rebooking.

A companion partial index (`idx_bookings_date_active`) accelerates date-scoped slot queries via an indexed `SEARCH` rather than a table scan.

---

## Project Structure

```text
room-booking-api/
├── src/
│   ├── server.js          # Startup, env validation, graceful shutdown
│   ├── app.js             # Express 5 routes, validation & error handling
│   └── db.js              # SQLite setup, WAL mode, schema, indexes & seed
├── test/
│   └── api.test.js        # Core integration tests (10 tests)
├── tests/edge/
│   ├── 01-happy-double-concurrency.test.js
│   ├── 02-validation-time-cancel.test.js
│   ├── 03-security-http-db.test.js
│   ├── 04-operational.test.js
│   ├── helper.js
│   └── sql-proofs.js      # Raw SQL constraint & EXPLAIN QUERY PLAN proofs
├── docs/
│   └── NOTES.md           # Deep technical notes, coverage & trade-offs
├── .npmrc                 # Ensures prebuilt better-sqlite3 binary installs
├── .gitignore
├── package.json
└── package-lock.json
```

---

## Testing & Design Notes

- Slots run `09:00–18:00` on the hour; `"9:00"` and `"09:00"` (trimmed) resolve to the same slot.
- Past slots and slots already started are rejected (`400`) and hidden from `/slots`.
- Slot checks compare against server local wall-clock time; `created_at` and `cancelled_at` store UTC timestamps (`datetime('now')`).
- **48/48 tests pass** with **96.05% line / 91.24% branch / 93.94% function coverage** (`src/db.js` at 100%, `src/app.js` at 98.66%).

For complete validation rules, schema constraints, security headers, graceful shutdown internals, and architectural trade-offs, see **[docs/NOTES.md](docs/NOTES.md)**.

---

## License

MIT
