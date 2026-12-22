# mediateka-api

REST API for a personal list of books, movies, series and games. No frontend. Runs locally only.

## Docs

- `PRD.md`: read before changing behavior, adding a feature or field, or deciding a product question. It lists the business rules and the questions that are still open. Ask the user about an open question; do not pick an answer yourself.
- `ROADMAP.md`: read before picking up a new task. It lists the planned tasks in priority order.
- `specs/`: read a feature's spec before implementing or changing that feature.

## Checks

A code change is done when all four pass:

- `npm test` (recreates `test.db`; `dev.db` is left alone)
- `npm run typecheck`
- `npm run lint`
- `npm run format:check` (covers Markdown too)

## Reuse before writing new

Request flow: router (`validate`) → controller → service → `prisma`.

Validation and errors:

- `validate({ body, query, params })` in `src/middleware/validate.ts`: the only place requests are parsed. The parsed body replaces `req.body`; parsed query and params are in `res.locals.query` and `res.locals.params`.
- Errors: throw `createError(status, message)` from `http-errors`, or a `ZodError` for a field error. `errorHandler` in `src/middleware/error-handler.ts` formats both, and Express 5 forwards rejected async handlers to it.

Schemas (extend these):

- `src/auth/auth.schema.ts`: `registerSchema`, `loginSchema`. Both use the private `emailSchema`, which lowercases.
- `src/media/media.schema.ts`: `createMediaSchema`, `updateMediaSchema`, `listMediaQuerySchema`, `mediaIdParamsSchema`, `ratingSchema`, `mediaTypeSchema`, `mediaStatusSchema`, plus the private `titleSchema`. Input types are exported beside them. Enums come from the Prisma schema.
- Environment variables: add to `envSchema` in `src/config/env.ts` and to `.env.example`, then read them through `env`.

Helpers:

- `applyCompletionRule` (`src/media/completion-rule.ts`): computes `status`, `rating` and `completedAt`. Every write of these fields goes through it.
- `authenticate`, `getAuthUser(res)` (`src/middleware/authenticate.ts`): session check and current user.
- `setSessionCookie`, `readSessionToken`, `clearSessionCookie` (same file).
- `hashToken` (`src/helpers/hash-token.ts`): the database stores only hashes of session tokens.
- `mediaSelect` (`src/media/media.service.ts`, private): the public shape of a media item. Select fields explicitly so `userId` and `passwordHash` stay out of responses.
- `prisma` (`src/db/prisma.ts`), `logger` (`src/logger.ts`).

## Pitfalls

- A change to an endpoint updates `docs/openapi.yaml` in the same change. No check compares them.
- Scope every media query by `userId`. Another user's item answers 404, the same as a missing one.
- SQLite has no CHECK constraints here: enums and the rating range are enforced only by the application.
- The rating-only-when-completed rule lives in `applyCompletionRule`, not in the Zod schemas. `prisma/seed.ts` writes rows directly and bypasses it.
- TypeScript runs directly in Node, without a build: relative imports end in `.ts`, type imports use `import type`, and syntax must be erasable (no `enum`, no constructor parameter properties).
- `generated/prisma/` is generated and gitignored. Change `prisma/schema.prisma` instead.
- `npm run db:reset` deletes all data in `dev.db`. Ask the user before running it.
- Tests sit beside the sources as `*.test.ts`. They use `test.db`, which `vitest.global-setup.ts` deletes and migrates on each run, and they delete all users between cases.
- bcrypt reads only the first 72 bytes of a password, and the schemas set no maximum length.
