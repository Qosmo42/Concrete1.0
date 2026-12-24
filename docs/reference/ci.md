# Continuous integration

All workflows are in `.github/workflows/`. Third-party actions are pinned to a full commit SHA
(with the version in a comment), so a hijacked tag can't change what runs. Dependabot proposes
updates to the pins.

## `ci.yml`: on every push and pull request

| Job                                                | Checks                                                                                                     |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Web (lint, types, tests, build)                    | ESLint, TypeScript, Prettier, Vitest, production build, `npm audit` (high+, production deps)               |
| Database (migrations, RLS tests, types up to date) | Applies every migration to a fresh Postgres, runs pgTAP tests, fails if `database.types.ts` is out of date |
| Desktop (Rust check)                               | `cargo clippy` with warnings as errors                                                                     |
| Secret scan (gitleaks)                             | Scans the full git history for keys and tokens                                                             |

The web build uses placeholder values; CI never connects to a real project.

## `codeql.yml`: weekly and on pull requests

GitHub CodeQL with the `security-extended` queries for JavaScript/TypeScript. Results appear
under **Security → Code scanning**.

## `backup.yml`: daily, off until configured

Encrypted data backup of the hosted database. Skips itself unless the `SUPABASE_DB_URL` and
`BACKUP_PASSPHRASE` secrets exist. See [Back up and restore](../how-to/back-up-and-restore.md).

## `dependabot.yml`

Weekly pull requests for npm (minor and patch grouped), Cargo and GitHub Actions. TypeScript
major versions are ignored until `typescript-eslint` supports them.

## Permissions

Every workflow sets `permissions: contents: read` (CodeQL also gets `security-events: write`), so
a compromised step can't push code or change the repository.
