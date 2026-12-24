# 0005. supabase-js + TanStack Query for data access

- **Status:** Accepted
- **Date:** 2026-12-20

## Context

Components need server data with loading and error states, caching, refetching after changes, and
type safety, without hand-written API layers.

## Decision

- Use [supabase-js](https://supabase.com/docs/reference/javascript) with types generated from the
  schema (`npm run db:types`; CI fails if they are stale).
- Wrap each read in a `useQuery` hook and each write in a `useMutation` hook, in
  `src/features/<feature>/api.ts`. Mutations invalidate the queries they affect.
- Clear the whole query cache when the signed-in user changes.

## Alternatives considered

- **GraphQL (Apollo / urql)**: flexible queries, but needs a GraphQL server (Hasura or pg_graphql)
  and codegen.
- **Plain `useEffect` + `useState`**: no dependency, but every component re-implements caching,
  races and errors.
- **SWR**: similar, but TanStack Query's mutations and invalidation are more complete.

## Consequences

- Typos in table or column names are compile errors.
- Components stay small; data logic is in one file per feature, easy to test or mock.
- Server state lives in TanStack Query; there is no global store (Redux, Zustand) for it.
