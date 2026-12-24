# 0004. Authorization in Postgres (RLS), not app code

- **Status:** Accepted
- **Date:** 2026-12-20

## Context

With no server of our own, clients call the database API directly using a public key. Something
must decide, for every request, which rows a user may read or change.

## Decision

All authorization lives in Postgres:

- Row Level Security on every table, with one policy per operation.
- Explicit `GRANT`s, with `auto_expose_new_tables` off, so new tables are private until granted.
- Column-level `UPDATE` grants for fields users may edit.
- `SECURITY DEFINER` functions (with `search_path = ''`) for privileged actions such as role changes.
- pgTAP tests for both allowed and denied cases, run in CI.

UI checks (`RequireAuth`, hidden buttons) are only for convenience.

## Alternatives considered

- **Checks in a custom API**: familiar, but every client must go through it, and it's another
  server to host.
- **Hasura-style permission metadata**: declarative, but separate from the data and tied to
  Hasura.

## Consequences

- One set of rules applies to every client: web, desktop, a future mobile app, Edge Functions using
  the user's token.
- Rules are SQL in reviewed migrations, and tests prove them.
- Developers need to learn RLS. The first-feature tutorial and the tests show the patterns.
- Mistakes in policies are security bugs, so every new table needs tests.
