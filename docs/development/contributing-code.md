# Contributing code

This guide covers the local development setup and the conventions used in the codebase. For the general contribution process, see [CONTRIBUTING.md](../../CONTRIBUTING.md).

## Repository layout

```text
apps/
  api/          Fastify HTTP API
  bot/          discord.js adapter
  dashboard/    React + Vite dashboard
packages/
  core/         ticket and message services
  database/     Prisma schema and migrations
  shared/       shared enums
  permissions/  permission list, default roles, check helpers
  integrations/ integration code
  config/       shared configuration
  ui/           shared UI components and design tokens
infrastructure/ Docker and deployment files
docs/           documentation
```

pnpm workspaces link the packages. Workspace packages export TypeScript source directly, and services run it with `tsx`.

## Set up

**Requirements:** Node.js 20 or newer, pnpm, and Docker.

```bash
pnpm install
docker compose -f docker-compose.dev.yml up -d
pnpm --filter @openmodmail/database exec prisma migrate deploy
pnpm dev
```

The development infrastructure provides PostgreSQL on `localhost:5432` (user and database `openmail`, password `openmail`) and Redis on `localhost:6390`.

## Scripts

| Command          | What it does                             |
| ---------------- | ---------------------------------------- |
| `pnpm dev`       | Runs the services from source with `tsx` |
| `pnpm typecheck` | Runs TypeScript checks in every package  |
| `pnpm lint`      | Runs ESLint across the repository        |
| `pnpm test`      | Runs the Vitest suite                    |
| `pnpm build`     | Builds every package                     |
| `pnpm format`    | Formats files with Prettier              |

Run `pnpm typecheck`, `pnpm lint`, `pnpm test`, and `pnpm build` before opening a pull request. CI runs the same checks.

## Database changes

1. Edit `packages/database/prisma/schema.prisma`.
2. Create a migration in development:

   ```bash
   pnpm --filter @openmodmail/database exec prisma migrate dev --name short_description
   ```

3. Commit the schema change and the generated migration together.
4. Apply migrations with `prisma migrate deploy` in other environments.

Never edit an existing migration that has been merged. Add a new one instead.

## Code conventions

- **TypeScript strict.** Avoid `any`. ESLint enforces `no-explicit-any`.
- **Core stays framework-free.** `packages/core` must not import discord.js or React.
- **Adapters are thin.** Bot handlers, API routes, and dashboard components call core services. Thread logic does not belong in Discord event handlers.
- **Check permissions on the server** for every new operation, using `@openmodmail/permissions`.
- **Use idempotency keys** for anything that can be retried, such as inbound events and writes.
- **Keep secrets out of the repository.** Use `.env` locally and never commit it.

## Tests

Tests use Vitest and live next to the code they cover (for example, `packages/permissions/src/index.test.ts`). Test permission rules, message service behavior, and any change to data integrity.

## Commits and pull requests

- Use short, imperative commit messages, such as `fix: prevent duplicate delivery on webhook retry`.
- Keep each pull request focused on one change.
- Update the documentation in `docs/` and `README.md` when behavior, configuration, or the API changes.

## Related

- [Architecture](architecture.md)
- [Contributing guide](../../CONTRIBUTING.md)
