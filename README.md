# Tauri + React + Supabase Template

A secure starter for apps that run **in the browser and as a desktop app** from one codebase,
backed by [Supabase](https://supabase.com) (Postgres, Auth, Storage). Everything runs **locally
for free**, and nothing is connected to any cloud account until you choose to.

[![CI](https://github.com/KarlThimm/tauri-react-supabase-template/actions/workflows/ci.yml/badge.svg)](https://github.com/KarlThimm/tauri-react-supabase-template/actions/workflows/ci.yml)
[![CodeQL](https://github.com/KarlThimm/tauri-react-supabase-template/actions/workflows/codeql.yml/badge.svg)](https://github.com/KarlThimm/tauri-react-supabase-template/actions/workflows/codeql.yml)

| Layer          | Tech                                                                                                                              |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| App shell      | [Tauri 2](https://v2.tauri.app) (macOS, Windows, Linux) + any browser                                                             |
| UI             | React 19, TypeScript (strict, `.tsx`), Vite, Tailwind CSS 4, [HeroUI v3](https://heroui.com)                                      |
| Data           | [supabase-js](https://supabase.com/docs/reference/javascript) with generated types + [TanStack Query](https://tanstack.com/query) |
| Database & API | Postgres with Row Level Security; the API is generated from the schema                                                            |
| Auth           | Supabase Auth: email + password, email confirmation, authenticator-app two-factor; OAuth optional                                 |
| Files          | Supabase Storage: private bucket, per-user folders, signed URLs                                                                   |
| Server code    | Optional [Edge Functions](https://supabase.com/docs/guides/functions), only when needed                                           |
| Quality        | Vitest, Testing Library, pgTAP, ESLint, Prettier, GitHub Actions, CodeQL, gitleaks, Dependabot                                    |

There is **no backend server to write or host**. The app talks to Supabase directly and **Postgres
policies decide what each user can read and write**, so any future client (a mobile app in any
language) gets the same rules. [How it fits together](docs/explanation/architecture.md).

## What you get

- **Welcome page and setup screen**: the app starts without a backend and tells you what to do.
- **Accounts**: sign up (with email confirmation), sign in, sign out, protected pages.
- **Roles** (`user`, `admin`) stored in the database. Users can't change their own role.
- **Admins done properly**: created with `npm run admin:add -- you@example.com`, and admin
  powers require two-factor authentication, enforced by the database.
- **Docs in the app**: a **Docs** page renders everything in `docs/`, even with no backend.
- **Profile**: display name and avatar upload to private storage.
- **Security from the start**: Row Level Security on every table, tests that prove it, strict
  Content Security Policy on web and desktop, XSS-safe link helpers, lint rules that block
  dangerous HTML, a guard against shipping secret keys, minimal desktop permissions.
- **CI**: lint, types, unit tests, database tests, Rust checks, secret scanning, CodeQL, dependency
  audit, and an encrypted daily backup workflow (off until you configure it).

## Quick start

You need [Node.js 20+](https://nodejs.org) and [Docker](https://www.docker.com/products/docker-desktop/).
For the desktop app, also the [Rust + Tauri prerequisites](https://v2.tauri.app/start/prerequisites/).

```bash
npm install
npm run db:start      # local Supabase in Docker (first run downloads images)
npm run env:local     # writes .env.local with the LOCAL url + public key
npm run dev           # web app at http://localhost:1420
npm run desktop       # or: the same app in a desktop window
```

Demo accounts, which exist only in your local database:

| Email               | Password      | Role                                  |
| ------------------- | ------------- | ------------------------------------- |
| `admin@example.com` | `password123` | admin (asks you to set up two-factor) |
| `user@example.com`  | `password123` | user                                  |

Local tools: Supabase Studio at http://127.0.0.1:54323, test email inbox at http://127.0.0.1:54324.

New here? Follow the [Getting started tutorial](docs/tutorials/getting-started.md).

## Common commands

| Command                                     | What it does                                              |
| ------------------------------------------- | --------------------------------------------------------- |
| `npm run dev` / `npm run desktop`           | Run the web / desktop app with hot reload                 |
| `npm run build` / `npm run desktop:build`   | Build the website / desktop installers                    |
| `npm run db:start` / `db:stop` / `db:reset` | Start, stop, or rebuild the local backend                 |
| `npm run db:new-migration <name>`           | Create a database migration                               |
| `npm run db:types`                          | Regenerate TypeScript types from the schema               |
| `npm run db:test`                           | Run the database security tests                           |
| `npm run admin:add -- <email>`              | Make someone an admin (`--remote` for the hosted project) |
| `npm run check`                             | Lint, type-check, format check, unit tests                |

All commands: [reference/commands.md](docs/reference/commands.md).

## Documentation

The [docs](docs/README.md) follow [Diátaxis](https://diataxis.fr):

- **Tutorials**: [Getting started](docs/tutorials/getting-started.md) ·
  [Your first feature](docs/tutorials/your-first-feature.md)
- **How-to guides**: [Go live](docs/how-to/go-live.md) ·
  [Hosted Supabase](docs/how-to/create-a-hosted-project.md) ·
  [Deploy the web app](docs/how-to/deploy-the-web-app.md) ·
  [Desktop builds](docs/how-to/build-the-desktop-app.md) ·
  [Manage admins](docs/how-to/manage-admins.md) ·
  [Backups](docs/how-to/back-up-and-restore.md) ·
  [OAuth](docs/how-to/add-oauth-sign-in.md) · [more…](docs/README.md#how-to-guides)
- **Reference**: [Commands](docs/reference/commands.md) ·
  [Project structure](docs/reference/project-structure.md) ·
  [Configuration](docs/reference/configuration.md) · [Database](docs/reference/database.md) ·
  [CI](docs/reference/ci.md)
- **Explanation**: [Architecture](docs/explanation/architecture.md) ·
  [Security model](docs/explanation/security-model.md) ·
  [Roles and admins](docs/explanation/roles-and-admins.md)
- **Decisions**: [ADRs](docs/adr/README.md)

## Using this template

1. Click **Use this template** on GitHub, or clone it.
2. [Rename the app](docs/how-to/rename-the-app.md) and give it your own identifier and icons.
3. Build your features: [Your first feature](docs/tutorials/your-first-feature.md) shows the
   pattern (migration → tests → hooks → screen).
4. When you want it online: [Go live](docs/how-to/go-live.md). Every service used has a free
   tier, and nothing needs a credit card.

Nothing in this repository is connected to a real service. The only credentials in it are the
local demo accounts above and the well-known local-development keys printed by `supabase start`.

## Security

Read the [security model](docs/explanation/security-model.md) before launch. To report a
vulnerability in the template, see [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
