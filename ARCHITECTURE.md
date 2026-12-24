# Architecture

This document records how OpenModmail is put together and why. For a shorter tour aimed at contributors, see [docs/development/architecture.md](docs/development/architecture.md).

**On this page:** [Principles](#principles) · [Components](#components) · [Data flow](#data-flow) · [Delivery and reliability](#delivery-and-reliability) · [Events and realtime](#events-and-realtime) · [Auth model](#auth-model) · [Data model](#data-model) · [Decisions](#decisions)

## Principles

1. **One message service.** Every message, from every surface, is written by `packages/core`. There is exactly one history per ticket.
2. **Adapters stay thin.** The bot, the API and the dashboard contain no ticket logic. `core` has no dependency on discord.js or React.
3. **Permissions on the server.** Each core operation takes an `Actor` and authorizes it. The client never decides what a user may do.
4. **Idempotent and at-least-once.** Inbound events and outbound deliveries are safe to retry.
5. **Internal notes never leave.** Notes are stored with `deliveryStatus = NOT_APPLICABLE` and are never claimed by the delivery worker.

## Components

```mermaid
flowchart LR
    subgraph Clients
      D["Dashboard (React, Vite)"]
      S["Scripts (API keys)"]
      DC["Discord"]
    end
    subgraph Services
      A["apps/api (Fastify, Socket.IO)"]
      B["apps/bot (discord.js)"]
    end
    C["packages/core"]
    P[("PostgreSQL")]
    R[("Redis pub/sub")]
    D --> A
    S --> A
    DC <--> B
    A --> C
    B --> C
    C --> P
    C --> R
    R --> A
    R --> B
```

| Component               | Responsibility                                                                                                  |
| ----------------------- | --------------------------------------------------------------------------------------------------------------- |
| `apps/api`              | REST v1, OpenAPI, sessions, CSRF, API keys, uploads, Socket.IO, maintenance job, webhook worker                 |
| `apps/bot`              | DM intake, category and form prompts, staff channels, slash commands, delivery worker, branding and status sync |
| `apps/dashboard`        | React SPA served by nginx; talks to the API only                                                                |
| `packages/core`         | Tickets, messages, customers, staff and roles, delivery outbox, notifications, webhooks, analytics, audit       |
| `packages/database`     | Prisma schema, migrations and client                                                                            |
| `packages/permissions`  | Permission names and the default role matrix                                                                    |
| `packages/config`       | Validated environment (zod)                                                                                     |
| `packages/integrations` | Integration registry (Discord, HTTP API, webhooks)                                                              |
| `packages/ui`           | Design tokens and components                                                                                    |

Workspace packages export TypeScript source directly (`main: ./src/index.ts`) until a build step is needed.

## Data flow

### Inbound: a member sends a DM

1. The bot receives the DM. If the member has no open ticket it asks for a category (select menu) and form answers (modal) when configured.
2. The bot calls `receiveCustomerMessage` with an idempotency key derived from the Discord message id. A duplicate delivery of the same Discord event returns the existing message.
3. Core creates or continues the ticket in one transaction, stores the message, then emits `ticket.created` and `message.created`.
4. Redis fans the event out. The API pushes it to dashboards over Socket.IO, the bot mirrors it to the staff channel, and matching webhooks are enqueued.

### Outbound: staff reply

1. A dashboard or API request reaches `postStaffMessage`; a staff channel message or slash command reaches the same function through the bot.
2. Core authorizes the actor, stores the message with `authorName` (real name) and `publicName` (hidden name or real name), and sets `deliveryStatus = PENDING` unless it is an internal note.
3. The bot's delivery worker claims pending messages, sends the DM using `publicName`, and marks them `DELIVERED`, or records the error and schedules a retry.

## Delivery and reliability

- **Claiming:** `UPDATE ... WHERE id IN (SELECT ... FOR UPDATE SKIP LOCKED)` sets a 60-second lease and increments the attempt count, so several workers never send the same message at once.
- **Retries:** failures back off exponentially and the message is marked `FAILED` after repeated attempts. Staff can retry from the ticket view.
- **Guarantee:** delivery is **at-least-once**. A crash between sending a DM and marking it delivered can send the message twice. Exactly-once is not possible across Discord and the database without a distributed transaction.
- **Idempotency keys:** `Message.idempotencyKey` is unique. Customer messages use the Discord id; API replies accept an `Idempotency-Key` header.
- **Webhooks:** `WebhookDelivery` rows use the same lease pattern. Up to six attempts with doubling backoff, signed with HMAC SHA-256 over `${timestamp}.${body}`, with an SSRF guard on the target URL.

## Events and realtime

- `emitEvent` publishes a `DomainEvent` on the Redis channel `openmail:events` (a `LocalEventBus` is used in tests or when Redis is not configured) and enqueues webhooks for subscribed endpoints.
- Event types: `ticket.created`, `ticket.updated`, `ticket.assigned`, `ticket.closed`, `ticket.deleted`, `message.created`, `notification.created`, `workspace.branding_updated`.
- Socket.IO authenticates with the session cookie or an API key, checks the `Origin`, and lets a socket join only rooms its permissions allow: `ws:<workspace>`, `ticket:<id>` and `user:<id>`.
- `workspace.branding_updated` also fires when the bot status changes. The bot debounces it and re-applies branding and presence.

> [!NOTE]
> The `message.created` realtime payload does not carry author or attachment details, so the dashboard refetches the conversation.

## Auth model

- **Passwords:** Argon2id. **Lockout:** five failed logins lock the account for 15 minutes.
- **Sessions:** a random token in an HTTP-only cookie; only its SHA-256 hash is stored. Each session has a CSRF token, required in `x-csrf-token` for state-changing cookie requests, together with an `Origin` allow-list.
- **API keys:** `omk_<prefix>_<secret>`, stored hashed, with permission scopes. A key cannot hold a scope its creator lacks.
- **Rate limiting:** keyed by client IP. `TRUST_PROXY` sets how many proxy hops to trust; the bundled nginx overwrites `X-Forwarded-For`.
- **Discord:** login matches by Discord id only. There is no email auto-link, because emails are unverified and linking by email would allow account takeover through pre-registration. Linking is an explicit action from a signed-in session, and unlinking is refused when Discord is the only sign-in.
- **Role escalation:** `assertOutranks` ensures you can only manage or grant roles whose permissions you hold. Only the Owner holds `tickets.delete`.
- **Password reset:** the flow runs in the background so response timing does not reveal whether an account exists. Without `SMTP_URL`, the reset link is written to the API log.

## Data model

Main tables (see `packages/database/prisma/schema.prisma`):

| Group    | Models                                                                                                      |
| -------- | ----------------------------------------------------------------------------------------------------------- |
| Identity | `User`, `Session`, `PasswordResetToken`, `Membership`, `Role`, `Team`                                       |
| Support  | `Customer`, `Category`, `Ticket`, `Message`, `Attachment`, `TicketEvent`, `TicketReadState`                 |
| Platform | `Workspace`, `GuildLink`, `Integration`, `ApiKey`, `Webhook`, `WebhookDelivery`, `Notification`, `AuditLog` |

`User` carries an optional `alias` (hidden name) and `discordUsername`. `Message` carries `authorName` and `publicName`.

## Decisions

| Decision                                                                                  | Why                                                                                                |
| ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Stack: Node, TypeScript, Fastify, discord.js, Prisma, PostgreSQL, Redis, React, Socket.IO | One language across services; proven libraries; matches the product spec.                          |
| Single workspace by default                                                               | Self-hosted deployments serve one community; the default workspace is created lazily.              |
| Database outbox for Discord delivery                                                      | Survives restarts, supports multiple workers, and keeps the API fast and independent of Discord.   |
| Capability URLs for uploads                                                               | Discord users need to open attachments without logging in; names are unguessable.                  |
| Custom license, not MIT                                                                   | Commercial use of things built with it is allowed with credit; selling the software itself is not. |

## See also

- [TECHNICAL_NOTES.md](TECHNICAL_NOTES.md)
- [docs/development/architecture.md](docs/development/architecture.md)
- [DEVELOPMENT.md](DEVELOPMENT.md)

## Horizontal scaling

The API is stateless and can run as many replicas: sessions are in PostgreSQL, events are fanned out over Redis pub/sub (each replica pushes them to its own Socket.IO clients), webhook deliveries are claimed with `FOR UPDATE SKIP LOCKED`, and rate-limit counters are kept in Redis when `REDIS_URL` is set. Uploaded files are on a shared volume. The Discord bot is a singleton because the gateway allows one connection per token. See [Kubernetes](docs/installation/kubernetes.md).

## Database load and performance

Design rules that keep the write/reply path from slowing PostgreSQL down:

- **One short transaction per reply.** A staff reply writes the message (with a unique `idempotencyKey`) and updates the ticket in one transaction; events, webhooks and Discord delivery happen after commit, never inside it.
- **Event-driven delivery.** The bot is woken immediately by the `message.created` event. The idle fallback poll runs only every 10 s, claims at most 10 rows via `FOR UPDATE SKIP LOCKED` (index `[deliveryStatus, nextAttemptAt]`), and sends up to 3 DMs concurrently.
- **Throttled bookkeeping writes.** Session and API-key `lastUsedAt` are written at most once a minute.
- **Bounded maintenance.** Retention and notification cleanup delete in 500-row chunks (max 40 per run, 50 ms apart), so cascades never hold long locks.
- **Indexes on the hot reads.** Inbox ordering (`Ticket [workspaceId, lastMessageAt]`), analytics ranges (`Ticket [workspaceId, createdAt]`, `Message [createdAt]`), thread loading (`Message [ticketId, createdAt]`).
- **Pool sizing.** Prisma's default pool is `num_cpus * 2 + 1` connections per process. With the API, bot and workers sharing one Postgres, set `?connection_limit=10&pool_timeout=10` on `DATABASE_URL` and keep the sum below `max_connections` (100 by default).

Measured on a throwaway PostgreSQL 16 database with 50,000 tickets and 150,000 messages (`EXPLAIN ANALYZE`): the delivery claim query uses `Message_deliveryStatus_nextAttemptAt_idx` (0.03 ms), the inbox page uses `Ticket_workspaceId_lastMessageAt_idx` (0.03 ms), and loading a ticket thread uses `Message_ticketId_createdAt_idx` (0.08 ms). A 30-day analytics count over a table where most rows match is a sequential scan (about 9 ms), which is what the planner should choose there.
