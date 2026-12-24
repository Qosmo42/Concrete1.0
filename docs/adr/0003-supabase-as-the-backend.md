# 0003. Supabase as the whole backend

- **Status:** Accepted
- **Date:** 2026-12-20

## Context

Small teams need a database, authentication, file storage and an API without running and paying
for servers. A typical alternative stack (Postgres + Hasura + an auth provider + an object store +
a custom API server, in containers) is expensive to host and has many moving parts.

## Decision

Use [Supabase](https://supabase.com): Postgres, Auth (including two-factor), Storage, a generated
REST API and optional Edge Functions. Develop against the identical local stack (`supabase start`
in Docker); deploy to the hosted free tier.

## Alternatives considered

- **Firebase**: great developer experience, but NoSQL with its own rules language, and harder to
  move away from.
- **Hasura + Postgres + a separate auth provider and object store**: powerful GraphQL, but
  several services to host and configure, and permissions split between them.
- **Custom API server (Node, Go, Python)**: full control, but we'd write and host the auth,
  permissions and CRUD that Supabase provides.
- **PocketBase / Appwrite (self-hosted)**: simple, but we'd run the server ourselves.

## Consequences

- No backend server to write, host or patch. The free tier costs $0.
- Everything is standard Postgres, so data and schema can move elsewhere.
- Free projects pause after a week of inactivity and have no backups. We add our own backup
  workflow and upgrade when there are real users.
- Custom server logic goes in Edge Functions (Deno), which is a different runtime from the app.
