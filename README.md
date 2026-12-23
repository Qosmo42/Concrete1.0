# Assignment 1: Tasks API

**Student:** Takhirov Sanzharbek  
**Group:** SE-2531  
**Student ID last digit / variant:** 0  
**Resource:** Tasks (`/api/tasks`)

This project implements a JSON API using only Node.js built-in modules. Records persist in `data/tasks.json`.

## Run

Requires Node.js 22 or newer.

```bash
npm install
npm start
```

For development, use `npm run dev`. The default port is 3000; set `PORT` to override it. No runtime dependencies are installed.

In PowerShell, use `npm.cmd install`, `npm.cmd start`, or `npm.cmd test` if the `npm.ps1` script is blocked by the execution policy.

Run the API checks with `npm test`. They use a temporary copy of the data, so the five sample records remain intact.

The examples below use `http://localhost:3000`. Replace `:id` with a real task ID from the list response.

## Endpoints

| Method | Path | Action | curl example |
| --- | --- | --- | --- |
| GET | `/` | API and student info | `curl http://localhost:3000/` |
| GET | `/api/tasks` | List tasks; optionally filter by status | `curl "http://localhost:3000/api/tasks?status=todo"` |
| GET | `/api/tasks/:id` | Get one task | `curl http://localhost:3000/api/tasks/79095025-a024-450b-b057-28f222727d01` |
| POST | `/api/tasks` | Create task | `curl -X POST http://localhost:3000/api/tasks -H "Content-Type: application/json" -d '{"title":"Study Node.js","status":"todo"}'` |
| PUT | `/api/tasks/:id` | Replace task fields | `curl -X PUT http://localhost:3000/api/tasks/79095025-a024-450b-b057-28f222727d01 -H "Content-Type: application/json" -d '{"title":"Study streams","status":"in-progress"}'` |
| PATCH | `/api/tasks/:id` | Update supplied fields | `curl -X PATCH http://localhost:3000/api/tasks/79095025-a024-450b-b057-28f222727d01 -H "Content-Type: application/json" -d '{"status":"done"}'` |
| DELETE | `/api/tasks/:id` | Delete task | `curl -X DELETE http://localhost:3000/api/tasks/79095025-a024-450b-b057-28f222727d01` |

PUT and DELETE examples modify sample data. Work on a copy if you want to keep the five initial records.

## Task fields

`title` (required string, 1–100 characters), `status` (required: `todo`, `in-progress`, or `done`), `description` (optional string), and `dueDate` (optional valid `YYYY-MM-DD` date). The server sets `id`, `createdAt`, and `updatedAt`; client-supplied values for them are ignored. Other fields are ignored.

Successful single-record responses use `{ "data": { ... } }`; list responses use `{ "count": 5, "data": [ ... ] }`. Errors use `{ "error": { "status": 400, "message": "..." } }`; validation errors also contain `details` with all field problems.

## Code walkthrough

1. `src/server.js` creates the HTTP server, logs finished requests, and catches unexpected errors.
2. `src/router.js` parses the URL and chooses a handler by path and method.
3. `src/handlers.js` implements info, CRUD, and filtering.
4. `src/utils.js` parses the request stream and formats JSON responses.
5. `src/validate.js` checks task fields; `src/config.js` declares the variant.
6. `src/storage.js` reads and writes the JSON file asynchronously.

The `postman/` folder contains a Postman Collection v2.1 with seven endpoint requests and four error examples.

## AI Usage

- **Tools used:** Gemini (Google AI)
- **How it was used:**
  - Reviewing the assignment requirements, status codes, and variant validation rules (`Assignment 1 — Server-Side Programming Fundamentals with Node.js`).
  - Structuring module responsibilities (`server`, `router`, `handlers`, `storage`, `validate`, `utils`) and drafting documentation/examples.
  - Debugging edge cases (stream body parsing, `400`/`404`/`405` handling, `fs/promises` persistence, and Postman test scenarios).
- **Verification & ownership:** All code, tests, Git commits, and explanations were manually reviewed, run, and verified locally before submission so that I can explain every module and perform live modifications during the in-person defense.

