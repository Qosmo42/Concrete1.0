# Commands

All commands run from the repository root.

## App

| Command                 | What it does                                                                   |
| ----------------------- | ------------------------------------------------------------------------------ |
| `npm run dev`           | Web app with hot reload at http://localhost:1420                               |
| `npm run desktop`       | Desktop app with hot reload (starts the web dev server too)                    |
| `npm run build`         | Type-check, then build the web app into `dist/` (uses `.env.production.local`) |
| `npm run preview`       | Serve the built `dist/` locally                                                |
| `npm run desktop:build` | Build desktop installers into `src-tauri/target/release/bundle/`               |
| `npm run tauri -- …`    | Run any Tauri CLI command, e.g. `npm run tauri add opener`                     |

## Local backend

Needs Docker running.

| Command                           | What it does                                                       |
| --------------------------------- | ------------------------------------------------------------------ |
| `npm run db:start`                | Start local Supabase (Postgres, Auth, Storage, Studio, test inbox) |
| `npm run db:stop`                 | Stop it; data is kept                                              |
| `npm run db:reset`                | Delete local data, re-run all migrations and `seed.sql`            |
| `npm run env:local`               | Write `.env.local` with the local URL and publishable key          |
| `npm run db:new-migration <name>` | Create `supabase/migrations/<timestamp>_<name>.sql`                |
| `npm run db:types`                | Regenerate `src/lib/database.types.ts` from the local schema       |
| `npm run db:test`                 | Run the pgTAP database tests in `supabase/tests/database/`         |

Local addresses while it runs:

| Service           | Address                                                   |
| ----------------- | --------------------------------------------------------- |
| API               | http://127.0.0.1:54321                                    |
| Postgres          | `postgresql://postgres:postgres@127.0.0.1:54322/postgres` |
| Studio (admin UI) | http://127.0.0.1:54323                                    |
| Test email inbox  | http://127.0.0.1:54324                                    |

## Admins

Add `--remote` to act on the linked hosted project instead of the local one. See
[Manage admins](../how-to/manage-admins.md).

| Command                              | What it does                                            |
| ------------------------------------ | ------------------------------------------------------- |
| `npm run admin:add -- <email>`       | Add to the admin allowlist (promotes now or at sign-up) |
| `npm run admin:remove -- <email>`    | Remove from the allowlist and demote to `user`          |
| `npm run admin:list`                 | Show the allowlist, sign-up status and roles            |
| `npm run admin:reset-2fa -- <email>` | Remove their authenticator(s) and end their sessions    |

## Quality

| Command                | What it does                                                   |
| ---------------------- | -------------------------------------------------------------- |
| `npm run check`        | lint + typecheck + format:check + test (run before committing) |
| `npm run lint`         | ESLint, including the security rules                           |
| `npm run typecheck`    | TypeScript for the app and the build config                    |
| `npm run format`       | Format everything with Prettier                                |
| `npm run format:check` | Check formatting without changing files                        |
| `npm test`             | Unit tests (Vitest), once                                      |
| `npm run test:watch`   | Unit tests, re-running on change                               |

## Supabase CLI (hosted project)

| Command                                 | What it does                                               |
| --------------------------------------- | ---------------------------------------------------------- |
| `npx supabase login`                    | Sign the CLI in to your Supabase account                   |
| `npx supabase link --project-ref <ref>` | Connect this folder to a hosted project                    |
| `npx supabase db push`                  | Apply new migrations to the hosted project                 |
| `npx supabase db pull`                  | Capture dashboard-made schema changes as a migration       |
| `npx supabase config push`              | Push `config.jsonc` settings (shows a diff and asks first) |
| `npx supabase functions deploy <name>`  | Deploy an Edge Function                                    |
