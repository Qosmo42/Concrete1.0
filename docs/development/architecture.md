# Architecture

This page describes the main design decisions behind OpenModmail. For setup steps, see [Contributing code](contributing-code.md).

## Overview

```mermaid
flowchart LR
    DM["Discord DM"] --> BOT["Bot adapter"]
    DASH["Dashboard"] --> API["API adapter"]
    EXT["HTTP API clients"] --> API
    BOT --> CORE
    API --> CORE
    CORE["Message service<br/>(packages/core)"] --> DB[("PostgreSQL")]
    CORE --> BUS["Event bus"]
    BUS --> OUT["Delivery outbox"]
    OUT --> HOOKS["Webhooks"]
    BUS --> RT["Realtime updates"]
```

Adapters translate external input into calls to the core. They do not contain thread logic.

## Central message service

Every message, from every source, passes through one service in `packages/core`:

- **Discord:** direct messages from users and staff replies from Discord.
- **Dashboard:** replies and internal notes typed in the web UI.
- **API:** messages sent with an API key.

Because all sources share the same path, each thread has one complete history. The service also enforces the rules that must hold for every message, such as never delivering internal notes to Discord.

## Layering

- `packages/core` has no dependency on discord.js or React.
- `apps/bot`, `apps/api`, and `apps/dashboard` call core services.
- Shared enums live in `packages/shared`; permission rules live in `packages/permissions`.

This keeps the business logic testable without Discord or a browser.

## Event bus

When state changes, core publishes an event such as `ticket.created` or `message.created`. Subscribers react to events without coupling to the code that produced them:

- Realtime updates are pushed to connected dashboards (Socket.IO over Redis).
- Webhook deliveries are queued from the same events.

## Delivery outbox with leases

Outgoing deliveries, including webhooks and Discord messages, are written to a delivery outbox in PostgreSQL in the same transaction as the change that caused them. This prevents a state change from being saved without its delivery, or a delivery from being sent for a change that was rolled back.

Workers claim outbox rows with a **lease**: a time-limited claim that other workers respect. If a worker crashes, its lease expires and another worker can pick up the delivery. This gives at-least-once delivery, so receivers must handle duplicates (see [Webhooks](../api/webhooks.md)).

## Idempotency keys

Requests and events that may be retried carry an idempotency key:

- **Source events:** each inbound event from Discord or an integration has a key, so a repeated event does not create a second message.
- **API writes:** `POST` requests accept an `Idempotency-Key` header. A repeated key returns the result of the first request instead of repeating the action.

## Permission model

- Permissions are strings defined in `@openmodmail/permissions`, for example `tickets.reply`.
- Roles (Owner, Admin, Staff, Viewer) are sets of permissions. Owner is a superset of Admin, and only Owner holds `tickets.delete`.
- Every operation is checked on the server against the caller's permissions, whatever the entry point.

See [Permissions and roles](../configuration/permissions.md) for the full matrix.

## Data

PostgreSQL is the source of truth, managed with Prisma. Schema changes are made in `packages/database` as migrations and applied with `prisma migrate deploy`. Redis is used for realtime fan-out and short-lived coordination, not as the system of record.

## Related

- [Contributing code](contributing-code.md)
- [API reference](../api/README.md)
