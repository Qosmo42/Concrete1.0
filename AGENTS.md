# AGENTS.md

Guidance for AI coding agents working on this repository.

## Layout

- `packages/contracts` — zod schemas and types shared by server and web. Change the contract
  here first; both sides import it.
- `apps/server` — Node HTTP server. `board/service.ts` is the only code that writes data.
  `http/app.ts` (REST + SSE) and `mcp/tools.ts` (MCP) are thin adapters over it.
- `apps/web` — React app. Server state lives in TanStack Query (`hooks/board.ts`); the live
  stream invalidates it.

## Commands

```sh
bun install
bun run dev        # server :7420 + web :5173
bun run check      # typecheck, lint, format check, tests — run before finishing
```

## Rules

- TypeScript strict. No `any`; validate unknown data with zod at the edges.
- Every data change goes through `BoardService` and must append exactly one history event
  that can be undone (or is explicitly not undoable).
- Add or update tests with behaviour changes (`*.test.ts` next to the code).
- Schema changes: append a new entry to `apps/server/src/db/migrations.ts`; never edit a
  shipped migration.
- Keep the MCP tool output and the outline importer in the same Markdown format.
- Never commit personal data, real project names, hostnames, IPs or tokens. Use neutral
  examples (`WEB`, `Demo Website`).
