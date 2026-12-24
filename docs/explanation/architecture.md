# Architecture

## The short version

There is **no backend server of our own**. The app (in a browser or a desktop window) talks
straight to Supabase, and **Postgres decides what each request may do** through Row Level
Security policies written in SQL.

```
 Web app (browser)    Desktop app (Tauri)    Mobile app (later)
        └──────────────────────┼──────────────────────┘
                   HTTPS + login token (JWT)
                               ▼
 Supabase (local in Docker, or hosted)
   Auth ............. sign-in, two-factor, tokens
   REST API ......... generated from your tables
   Storage .......... files
   Edge Functions ... optional server code
                               ▼
   Postgres ......... tables + Row Level Security policies
                      (decides what each request may do)
```

The web app and the desktop app are **the same build**. Tauri wraps it in a native window using
the operating system's WebView, so there is one codebase, one set of tests and one set of rules.

## What happens on a request

Take "show my tasks" from the [first-feature tutorial](../tutorials/your-first-feature.md):

1. The page calls `useTasks()`, a TanStack Query hook in `features/tasks/api.ts`.
2. The hook calls `supabase.from('tasks').select('*')`. supabase-js turns that into
   `GET /rest/v1/tasks?select=*` and attaches the user's JWT (from sign-in).
3. Supabase's API layer (PostgREST) checks the JWT signature, then runs the query in Postgres
   **as the `authenticated` role, with the user's id available as `auth.uid()`**.
4. Postgres applies the `tasks` policies: only rows where `owner_id = auth.uid()` come back.
   Rows the user can't see simply don't exist for them.
5. TanStack Query caches the result. Adding a task calls a mutation that invalidates the cache,
   so the list refetches.

Nothing in the React code decides who sees what. If someone skips the app and calls the API
directly with their token, they get exactly the same answer.

## Why not GraphQL (Hasura) or a custom API (REST, gRPC)?

They all answer the same question, "how does a client ask for data, and who checks
permission?", differently:

|                     | This template (Supabase)         | GraphQL (e.g. Hasura + Apollo)         | Custom server (REST / gRPC) |
| ------------------- | -------------------------------- | -------------------------------------- | --------------------------- |
| API                 | Generated from tables            | Generated from tables                  | Hand-written endpoints      |
| Client calls        | `from('tasks').select()` (typed) | GraphQL query strings + codegen        | HTTP / generated stubs      |
| Permissions live in | Postgres (RLS), with the data    | Hasura metadata (YAML/console)         | Server code                 |
| Servers to run      | None (hosted)                    | Hasura + often an auth/webhook service | Your server(s)              |
| Other clients       | Same rules apply automatically   | Same rules via Hasura                  | Must call the same server   |
| Cost at small scale | Free tier                        | Containers to host                     | Containers to host          |

The decisive point is where permissions live. In Postgres they apply to **every** path into the
data (API, Studio, Edge Functions using the user's token, a future mobile app), and they are
plain SQL you can test with pgTAP.

When you do need server code (secret API keys, payments, webhooks), add an
[Edge Function](../how-to/add-server-side-code.md). It's the exception, not the default.

## Authentication flow

1. Sign-in sends email and password to Supabase Auth, which returns a short-lived **access token**
   (JWT, 1 hour) and a **refresh token**. supabase-js stores them and refreshes automatically.
2. The JWT carries the user id (`sub`) and the **authenticator assurance level** (`aal`):
   `aal1` after a password, `aal2` after also passing two-factor.
3. `AuthProvider` listens for changes, loads the user's profile (with their role) and clears
   cached data whenever the user changes, so one user never sees another's data.
4. `RequireAuth` redirects pages: not signed in → sign-in page; admin page without `aal2` → the
   two-factor page. These redirects are for convenience; the database checks the same things.

## Where code goes

| You need…                                      | Put it in                                         |
| ---------------------------------------------- | ------------------------------------------------- |
| A table, a rule about who can do what          | A new migration in `supabase/migrations/`         |
| Multi-step logic on your own data              | A Postgres function, called with `supabase.rpc()` |
| Reading / writing data from the UI             | A hook in `src/features/<feature>/api.ts`         |
| A screen                                       | `src/features/<feature>/`, a route in `App.tsx`   |
| Secret keys, payments, webhooks, emails        | An Edge Function                                  |
| Files, notifications, OS integration (desktop) | A Tauri plugin, scoped in `capabilities/`         |

## The technology, briefly

- **React + TypeScript + Vite**: UI, type safety, fast dev server.
- **HeroUI + Tailwind CSS**: accessible ready-made components (built on React Aria) and utility
  styling.
- **TanStack Query**: caching, loading and error states, refetching. It stores server data so
  components don't manage it themselves.
- **supabase-js**: the client for Auth, the database API and Storage, with types generated from
  the schema.
- **Tauri**: native window, installers and (optionally) native features, with a Rust core and a
  permission system.
- **Supabase**: hosted Postgres plus Auth, Storage, Edge Functions and the generated API. The same
  stack runs locally in Docker.

Decisions and alternatives considered are recorded in the [ADRs](../adr/README.md).
