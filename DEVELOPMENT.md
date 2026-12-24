# Development Progress

_Last updated: 2026-12-21_

## Completed and verified

- Monorepo (pnpm workspaces, strict TS, ESLint, Prettier, Vitest, `tsx` as the TS runner). 97 tests across 19 files pass.
- `@openmodmail/database`: Prisma schema + migrations (users, sessions, workspaces, roles, tickets, messages with idempotency keys, delivery outbox, API keys, webhooks, notifications, audit log).
- `@openmodmail/core`: ticket service, central message service (idempotent, internal notes never deliverable), delivery outbox with leases (`FOR UPDATE SKIP LOCKED`), webhooks (HMAC-signed, retries, SSRF guard), notifications (deduped), staff/roles/teams with `assertOutranks`, API keys, analytics, audit, event bus (Redis), maintenance job (auto-close, retention, purge).
- `@openmodmail/integrations`: integration registry and catalog.
- `apps/api`: Fastify, cookie sessions (hashed tokens), CSRF + Origin checks, Argon2id, login lockout, rate limiting, API-key auth with scopes, Socket.IO, uploads, OpenAPI at `/api/docs`, optional SMTP for password reset. 11 integration tests against real Postgres.
- `apps/bot`: discord.js adapter (DM -> ticket, categories and form modals, staff channels, slash commands, delivery worker, branding sync). 36 unit tests for pure logic. **Not tested against real Discord.** Idles cleanly without `DISCORD_TOKEN`.
- `apps/dashboard` + `packages/ui`: every page implemented (overview, inbox, tickets, customers, staff, teams, roles, analytics, activity, settings incl. categories/forms, Discord, API keys, webhooks, customization, account). Browser-checked against the real API: all pages load without console or API errors, settings save works.
- Docker Compose (project `openmail`) built and smoke-tested: all 5 services healthy, nginx proxies API, first registered user becomes Owner.
- GitHub Pages landing page with SEO metadata, JSON-LD, robots.txt, sitemap.xml.

## Known issues / limits

- Message delivery to Discord is at-least-once; a crash between sending a DM and marking it delivered can duplicate it.
- Uploads are served by capability URL (unguessable name) so Discord users can open them.
- The bot needs the Message Content and Server Members privileged intents.
- Webhook SSRF check resolves DNS at send time; it does not pin the resolved IP.
- Mobile nav drawer has no focus trap; ticket list has no sortable columns (API has no sort).
- `message.created` realtime payload lacks author/attachment data, so the UI refetches.
- Branch protection and GitHub Pages are unavailable while the repo is private on the free plan.

## Next

1. Real-Discord end-to-end test of the bot.
2. Make the repo public, then enable branch protection and Pages (`PAGES_ENABLED=true`).
3. README screenshots.
