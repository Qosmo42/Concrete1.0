<div align="center">

<img src="docs/assets/banner.svg" alt="OpenModmail banner" width="100%">

<br>

[![License: Attribution / No-Resale](https://img.shields.io/badge/license-Attribution%20%2F%20No--Resale-6c7cff)](LICENSE)
[![Node >= 20](https://img.shields.io/badge/node-%3E%3D20-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org)
[![TypeScript strict](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)](tsconfig.base.json)
[![pnpm workspaces](https://img.shields.io/badge/pnpm-workspaces-F69220?logo=pnpm&logoColor=white)](pnpm-workspace.yaml)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)](docs/installation/docker.md)
[![Redis](https://img.shields.io/badge/Redis-7-DC382D?logo=redis&logoColor=white)](docs/installation/docker.md)
[![discord.js](https://img.shields.io/badge/discord.js-powered-5865F2?logo=discord&logoColor=white)](docs/configuration/discord.md)
[![Docker ready](https://img.shields.io/badge/Docker-ready-2496ED?logo=docker&logoColor=white)](docs/installation/docker.md)
[![Support on Ko-fi](https://img.shields.io/badge/Ko--fi-support-FF5E5B?logo=kofi&logoColor=white)](https://ko-fi.com/derechtealec)
[![CI](https://github.com/Rathio12/OpenModmail/actions/workflows/ci.yml/badge.svg)](https://github.com/Rathio12/OpenModmail/actions/workflows/ci.yml)
[![Docs](https://img.shields.io/badge/docs-read-6c7cff)](docs/README.md)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome%20via%20fork-brightgreen)](CONTRIBUTING.md)
[![GitHub stars](https://img.shields.io/github/stars/Rathio12/OpenModmail?style=flat&logo=github&label=Stars)](https://github.com/Rathio12/OpenModmail)

<h3>Open-source Discord modmail &amp; support platform</h3>

<p>
  <a href="#quick-start">Quick start</a> ·
  <a href="docs/README.md">Documentation</a> ·
  <a href="docs/api/README.md">API</a> ·
  <a href="CONTRIBUTING.md">Contributing</a> ·
  <a href="SECURITY.md">Security</a>
</p>

</div>

---

OpenModmail is a self-hostable modmail and support platform for Discord communities. Members message your bot in a direct message, staff answer from Discord, the web dashboard or the HTTP API, and every conversation is kept as one complete thread history. You run it yourself with Docker Compose, and you own the data.

Looking for a **free, self-hosted Discord modmail and support platform** with a web dashboard and an HTTP API? OpenModmail keeps every conversation as one thread with a full history, staff roles and hidden staff names, analytics, an audit log, a REST API with signed webhooks, and real-time sync, all on your own server.

> [!NOTE]
> Test coverage: 112+ automated tests (API integration tests against real PostgreSQL, dashboard, and the Discord adapter driven with simulated Discord objects), and direct-message threads and dashboard replies were also confirmed on a live Discord server. See [Project status](#project-status) for exactly what is and is not covered.

## Contents

- [Features](#features) · [How it works](#how-it-works) · [Quick start](#quick-start) · [Configuration](#configuration)
- [Dashboard](#dashboard) · [Discord bot](#discord-bot) · [Roles and permissions](#roles-and-permissions) · [API and webhooks](#api-and-webhooks)
- [Architecture](#architecture) · [Security](#security) · [Project structure](#project-structure) · [Development](#development)
- [Project status](#project-status) · [Documentation](#documentation) · [Credits](#credits) · [License](#license) · [Contributing](#contributing) · [Support & author](#support--author)

## Features

| Area                     | What you get                                                                                                                                                  |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Threads**              | One thread per conversation, with status (open, pending, waiting for user, resolved, closed), priority, tags, assignee, team, claim and reopen.               |
| **Categories and forms** | Customers pick a category in Discord, and can be asked up to five form questions in a modal. Answers are stored with the thread.                              |
| **One message history**  | Discord, dashboard and API messages all go through one message service. Internal notes are never delivered to Discord.                                        |
| **Reliable delivery**    | Replies to Discord are queued in a database outbox with leases, retries and exponential backoff. Failed deliveries can be retried from the dashboard.         |
| **Staff tools**          | Staff, teams, custom roles, per-staff **hidden name** (alias shown to customers), and a linked **Discord username** for tracking.                             |
| **Analytics**            | Overview statistics, time series, workload per staff member and category breakdowns, plus a searchable **audit log**.                                         |
| **Realtime**             | Socket.IO pushes thread and message updates to the dashboard, with presence.                                                                                  |
| **Integrations**         | Scoped **API keys** (`omk_...`), HMAC-signed **webhooks** with retries, and an OpenAPI reference at `/api/docs`.                                              |
| **Branding**             | Workspace name, accent colour, logo and banner from the dashboard. The bot avatar, banner and DM embeds follow them, and the bot status line is configurable. |
| **Operations**           | Hourly maintenance (auto-close, retention, cleanup), optional SMTP for password resets, uploads with capability URLs, and Docker Compose packaging.           |

## How it works

```mermaid
flowchart LR
    U["Member (Discord DM)"] --> BOT["Bot adapter"]
    ST["Staff (Discord)"] --> BOT
    DASH["Dashboard (React)"] --> API["API (Fastify)"]
    EXT["Your scripts"] --> API
    BOT --> CORE["Message service (packages/core)"]
    API --> CORE
    CORE --> PG[("PostgreSQL")]
    CORE --> RD[("Redis event bus")]
    RD --> API
    RD --> BOT
    API -. Socket.IO .-> DASH
    CORE -. signed POST .-> WH["Your webhooks"]
```

1. A member sends a DM to the bot. The bot creates or continues a thread through the message service (asking for a category and form answers if you configured them).
2. The thread appears in the dashboard inbox in real time, and in a staff channel in Discord if you linked a server.
3. Staff reply from any surface. Replies are stored first, then delivered to the member's DM by the bot's delivery worker.
4. Internal notes stay inside OpenModmail and are never sent to the member.

Details are in [Architecture](ARCHITECTURE.md).

## Quick start

### Docker Compose

**Requirements:** Docker with the Compose plugin. A Discord application is only needed once you connect the bot (see [Discord setup](docs/configuration/discord.md)); the dashboard and API run without it.

```bash
cp .env.example .env
# Set POSTGRES_PASSWORD and SESSION_SECRET (openssl rand -hex 32).
# Add DISCORD_TOKEN, DISCORD_CLIENT_ID and DISCORD_CLIENT_SECRET when you are ready.
docker compose up -d --build
```

Open **http://localhost:8080** and register the first account. That account becomes the **Owner**. Set `REGISTRATION_ENABLED=false` afterwards if you do not want public sign-ups.

> [!NOTE]
> The Compose project is named `openmail`. Containers and volumes carry that prefix, and data persists in `openmail_postgres_data`, `openmail_redis_data` and `openmail_uploads`.

<details>
<summary><strong>Services started by Compose</strong></summary>

| Service     | Container            | Purpose                                                       |
| ----------- | -------------------- | ------------------------------------------------------------- |
| `postgres`  | `openmail-postgres`  | PostgreSQL 16 database                                        |
| `redis`     | `openmail-redis`     | Redis 7 with append-only persistence                          |
| `migrate`   | `openmail-migrate`   | Applies Prisma migrations, then exits                         |
| `api`       | `openmail-api`       | HTTP API on port 3000 inside the network                      |
| `bot`       | `openmail-bot`       | Discord bot adapter; stays idle without `DISCORD_TOKEN`       |
| `dashboard` | `openmail-dashboard` | nginx serving the dashboard and proxying `/api` and Socket.IO |

</details>

Next: [Docker guide](docs/installation/docker.md), [backups](docs/installation/backups.md), [manual installation](docs/installation/manual.md), [troubleshooting](docs/troubleshooting.md).

## Configuration

Docker Compose and local development share **one** root `.env` file, created from [`.env.example`](.env.example). It is gitignored; never commit it.

| Variable                                                      | Purpose                                                          |
| ------------------------------------------------------------- | ---------------------------------------------------------------- |
| `SESSION_SECRET`                                              | At least 32 random characters. Required in production.           |
| `POSTGRES_PASSWORD`, `APP_URL`, `DASHBOARD_PORT`              | Docker Compose database password, public URL and published port. |
| `DATABASE_URL`, `REDIS_URL`                                   | Used by `pnpm dev` (Compose wires its own internally).           |
| `DISCORD_TOKEN`, `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` | Optional Discord bot token and OAuth credentials.                |
| `REGISTRATION_ENABLED`                                        | Allow or block public sign-ups (default `true`).                 |

The full list, including `SMTP_URL`, `TRUST_PROXY`, `ALLOWED_ORIGINS` and upload limits, is in [Environment variables](docs/configuration/environment.md).

## Dashboard

| Section           | Pages                                                                                                                          |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| **Workspace**     | Overview, Inbox, Threads (with thread view), Customers (with thread history)                                                   |
| **Management**    | Staff, Teams, Roles                                                                                                            |
| **Analytics**     | Analytics, Activity logs (audit)                                                                                               |
| **Configuration** | General settings and thread categories, Discord integration and bot status, API management, Webhooks, Customization (branding) |
| **Account**       | Profile (display name, hidden name, Discord link), Security (password, sessions), Preferences                                  |

<table>
  <tr>
    <td width="50%"><a href="docs/assets/screenshots/ticket.png"><img src="docs/assets/screenshots/ticket.png" alt="Ticket conversation with internal note, hidden staff name and delivery status"></a><br><sub><b>Thread.</b> Customer messages, staff replies with delivery status, internal notes, and the "Sent as" badge for hidden names.</sub></td>
    <td width="50%"><a href="docs/assets/screenshots/inbox.png"><img src="docs/assets/screenshots/inbox.png" alt="Inbox with filters"></a><br><sub><b>Inbox.</b> Search and filter by status, priority and assignee.</sub></td>
  </tr>
  <tr>
    <td width="50%"><a href="docs/assets/screenshots/overview.png"><img src="docs/assets/screenshots/overview.png" alt="Overview with live statistics"></a><br><sub><b>Overview.</b> Thread counts, recent activity and staff workload.</sub></td>
    <td width="50%"><a href="docs/assets/screenshots/analytics.png"><img src="docs/assets/screenshots/analytics.png" alt="Analytics charts"></a><br><sub><b>Analytics.</b> Thread volume, first response and resolution time.</sub></td>
  </tr>
  <tr>
    <td width="50%"><a href="docs/assets/screenshots/staff.png"><img src="docs/assets/screenshots/staff.png" alt="Staff list with roles and linked Discord accounts"></a><br><sub><b>Staff.</b> Roles, teams, hidden names and linked Discord usernames.</sub></td>
    <td width="50%"><a href="docs/assets/screenshots/tickets.png"><img src="docs/assets/screenshots/tickets.png" alt="Tickets table"></a><br><sub><b>Threads.</b> Every conversation in one filterable table.</sub></td>
  </tr>
</table>

<sub>Screenshots show the dark theme with demo data. The dashboard also has a light theme.</sub>

## Discord bot

- **DM to thread:** members message the bot; the first message opens a thread, later messages continue it.
- **Slash commands:** `/claim`, `/unclaim`, `/close`, `/reopen`, `/note`, `/priority`, `/assign`.
- **Staff channels:** per-thread channels mirror the conversation for staff who work in Discord. Replies typed there are sent to the member.
- **Role mapping:** map Discord roles to OpenModmail roles in **Discord integration**.
- **Branding sync:** the workspace logo and banner are applied to the bot's avatar and banner; the accent colour and logo appear on DM embeds.
- **Status line:** set the bot's presence and a status text in **Discord integration**. `{open}` and `{servers}` are replaced with live counts and refreshed every 10 minutes.
- **Hidden names:** a staff member can set an optional alias. Members see the alias instead of the staff member's real name, including when the reply is sent from Discord. Your team always sees the real name.

Setup steps are in [Discord setup](docs/configuration/discord.md).

## Roles and permissions

Every operation is checked on the server against the caller's permissions, whichever surface it came from. You can only grant or manage roles whose permissions you hold yourself.

| Permission            | Owner | Admin | Staff | Viewer |
| --------------------- | :---: | :---: | :---: | :----: |
| `tickets.read`        |  Yes  |  Yes  |  Yes  |  Yes   |
| `tickets.reply`       |  Yes  |  Yes  |  Yes  |        |
| `tickets.note`        |  Yes  |  Yes  |  Yes  |        |
| `tickets.claim`       |  Yes  |  Yes  |  Yes  |        |
| `tickets.close`       |  Yes  |  Yes  |  Yes  |        |
| `tickets.assign`      |  Yes  |  Yes  |       |        |
| `tickets.delete`      |  Yes  |       |       |        |
| `customers.read`      |  Yes  |  Yes  |  Yes  |  Yes   |
| `staff.read`          |  Yes  |  Yes  |  Yes  |  Yes   |
| `staff.manage`        |  Yes  |  Yes  |       |        |
| `roles.manage`        |  Yes  |  Yes  |       |        |
| `settings.manage`     |  Yes  |  Yes  |       |        |
| `integrations.manage` |  Yes  |  Yes  |       |        |
| `analytics.read`      |  Yes  |  Yes  |  Yes  |  Yes   |
| `audit.read`          |  Yes  |  Yes  |       |        |

Custom roles can combine any of these permissions. See [Permissions](docs/configuration/permissions.md).

## API and webhooks

- **Base path:** `/api/v1`. Interactive reference at `/api/docs` on your instance.
- **Authentication:** `Authorization: Bearer omk_...` for integrations, or a session cookie plus CSRF token for the dashboard.
- **Errors:** `{ "error": { "code": "...", "message": "..." } }` with codes `bad_request`, `unauthorized`, `forbidden`, `not_found`, `conflict`, `rate_limited` and `internal`.
- **Idempotency:** replies accept an `Idempotency-Key` header.

```bash
curl -s -H "Authorization: Bearer $OMK_KEY" "$APP_URL/api/v1/tickets?status=OPEN&pageSize=10"
```

Webhooks send `ticket.created`, `ticket.updated`, `ticket.assigned`, `ticket.closed`, `ticket.deleted` and `message.created`, signed with HMAC SHA-256 and retried up to six times. See the [API reference](docs/api/README.md) and [Webhooks](docs/api/webhooks.md).

## Architecture

A pnpm monorepo of three apps and several packages. Adapters (bot, API, dashboard) never contain thread logic; they call `packages/core`, which owns messages, threads, permissions, delivery and webhooks.

```mermaid
flowchart TB
    subgraph apps
      API["apps/api"]
      BOT["apps/bot"]
      DASH["apps/dashboard"]
    end
    subgraph packages
      CORE["core"]
      DB["database (Prisma)"]
      PERM["permissions"]
      CFG["config"]
      INT["integrations"]
      UI["ui"]
    end
    API --> CORE
    BOT --> CORE
    DASH --> UI
    CORE --> DB
    CORE --> PERM
    API --> CFG
    BOT --> CFG
    API --> INT
```

Design decisions and data flows are written up in [ARCHITECTURE.md](ARCHITECTURE.md) and [docs/development/architecture.md](docs/development/architecture.md).

## Security

- Passwords are hashed with Argon2id; sessions use random tokens stored as SHA-256 hashes.
- State-changing cookie requests need a per-session CSRF token and a trusted `Origin`.
- Login lockout after repeated failures, and rate limiting keyed by client IP.
- API keys are hashed at rest, shown once, and limited to the scopes you choose (never more than you hold).
- Webhook targets are checked against private addresses (SSRF guard) unless `ALLOW_PRIVATE_WEBHOOKS=true`.
- Discord login matches by Discord ID only, never by email. Linking is an explicit action from a signed-in session.
- Report vulnerabilities privately through [SECURITY.md](SECURITY.md).

## Project structure

| Path                    | Description                                                   |
| ----------------------- | ------------------------------------------------------------- |
| `apps/api`              | Fastify HTTP API: REST v1, sessions, API keys, Socket.IO      |
| `apps/bot`              | discord.js adapter for DMs, staff channels and slash commands |
| `apps/dashboard`        | React + Vite web dashboard                                    |
| `packages/core`         | Thread, message, delivery, webhook and maintenance services   |
| `packages/database`     | Prisma schema, migrations and client (PostgreSQL)             |
| `packages/shared`       | Shared thread, message and delivery enums                     |
| `packages/permissions`  | Permission list, default role matrix and check helpers        |
| `packages/integrations` | Integration registry and catalog                              |
| `packages/config`       | Environment validation                                        |
| `packages/ui`           | Design system components and tokens                           |
| `infrastructure/`       | Dockerfile and nginx configuration                            |
| `docs/`                 | Documentation and the GitHub Pages landing page               |

## Development

**Requirements:** Node.js 20 or newer, pnpm, Docker (for PostgreSQL and Redis).

```bash
pnpm install
cp .env.example .env                                   # same file Docker uses
docker compose -f docker-compose.dev.yml up -d          # Postgres :5432, Redis :6390
pnpm --filter @openmodmail/database exec prisma migrate deploy
pnpm dev                                                # api + bot + dashboard (tsx watch, vite)
```

The dashboard runs at http://localhost:5173 and proxies `/api` and `/socket.io` to the API on port 3000.

| Script            | Purpose                                             |
| ----------------- | --------------------------------------------------- |
| `pnpm dev`        | Run the API, bot and dashboard in watch mode        |
| `pnpm typecheck`  | Strict TypeScript check across the workspace        |
| `pnpm lint`       | ESLint                                              |
| `pnpm test`       | Vitest (integration tests need `TEST_DATABASE_URL`) |
| `pnpm build`      | Production builds                                   |
| `pnpm db:migrate` | Create a Prisma migration                           |

Integration tests run only when `TEST_DATABASE_URL` points at a database whose name ends in `_test`, because the suite truncates its tables. See [Contributing code](docs/development/contributing-code.md).

## Project status

| Area                         | Status                                                                                                                                                                                                                     |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Core services, API, database | Implemented; integration tests run against a real PostgreSQL database                                                                                                                                                      |
| Dashboard                    | All pages implemented; checked in a browser against the real API                                                                                                                                                           |
| Docker Compose stack         | Built and smoke-tested: all services healthy, first user becomes Owner                                                                                                                                                     |
| Discord bot                  | Unit and adapter tests (slash commands, staff channels, delivery, status); DM threads and dashboard replies confirmed live. Staff-channel creation and slash commands in a real server are covered by simulated tests only |
| Known limits                 | At-least-once DM delivery, no sortable thread columns, no focus trap in the mobile drawer                                                                                                                                  |

Progress and open work are tracked in [DEVELOPMENT.md](DEVELOPMENT.md) and [TODO.md](TODO.md).

## Documentation

| Topic                 | Link                                                                           |
| --------------------- | ------------------------------------------------------------------------------ |
| Index                 | [docs/README.md](docs/README.md)                                               |
| Docker installation   | [docs/installation/docker.md](docs/installation/docker.md)                     |
| Manual installation   | [docs/installation/manual.md](docs/installation/manual.md)                     |
| Backups and restore   | [docs/installation/backups.md](docs/installation/backups.md)                   |
| Environment variables | [docs/configuration/environment.md](docs/configuration/environment.md)         |
| Discord setup         | [docs/configuration/discord.md](docs/configuration/discord.md)                 |
| Permissions           | [docs/configuration/permissions.md](docs/configuration/permissions.md)         |
| Branding              | [docs/configuration/branding.md](docs/configuration/branding.md)               |
| API reference         | [docs/api/README.md](docs/api/README.md)                                       |
| Webhooks              | [docs/api/webhooks.md](docs/api/webhooks.md)                                   |
| Architecture          | [ARCHITECTURE.md](ARCHITECTURE.md)                                             |
| Troubleshooting       | [docs/troubleshooting.md](docs/troubleshooting.md)                             |
| FAQ                   | [docs/faq.md](docs/faq.md)                                                     |
| Code contributions    | [docs/development/contributing-code.md](docs/development/contributing-code.md) |

## Credits

Based on OpenModmail - https://github.com/Rathio12/OpenModmail

OpenModmail is an independent project created by [Rathio12](https://github.com/Rathio12). Attribution files: [LICENSE](LICENSE), [NOTICE](NOTICE), [COPYRIGHT](COPYRIGHT), [BRANDING.md](BRANDING.md), [ATTRIBUTION.json](ATTRIBUTION.json). Original source files carry a copyright header; check them with `node scripts/attribution.mjs`.

If you run OpenModmail or build on it, keep this credit in your documentation and show it in your deployment (for example, in an About or footer section).

## License

OpenModmail is released under the **OpenModmail License (Attribution, No-Resale)**. See [LICENSE](LICENSE) for the full text.

In short:

- **Free to use:** you may use, copy, modify, run, host, and distribute the software for any purpose, including commercial purposes.
- **Attribution required:** copies, forks, modified versions, and public deployments must credit "Based on OpenModmail - https://github.com/Rathio12/OpenModmail" in the README or main documentation and in a visible place in the running product.
- **No resale:** you may not sell the software itself, or a modified version of it, as a product (for example, paid downloads, paid license keys, or marketplace listings of the code). Services, custom work, support, and hosting you operate are allowed.
- **No warranty:** the software is provided "as is".

This is a source-available license. It is not an MIT license and it is not an OSI-approved open source license.

## Contributing

Contributions are welcome through forks and pull requests:

1. Fork the repository and create your own branch.
2. Commit your own work and open a pull request.

Maintainers cannot guarantee that any change or idea will be merged. See [CONTRIBUTING.md](CONTRIBUTING.md) for setup, scripts, and the pull request checklist. Please also read the [Code of Conduct](CODE_OF_CONDUCT.md) and report vulnerabilities through [SECURITY.md](SECURITY.md).

## Support & author

OpenModmail is built and maintained by [Rathio12](https://github.com/Rathio12). If it helps you, you can [support the project on Ko-fi](https://ko-fi.com/derechtealec).

Also from the author: [CorlBot](https://corlbot.net).
