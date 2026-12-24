# Contributing to OpenModmail

Thanks for your interest in OpenModmail. This guide covers how to propose changes, set up a development environment, and get a pull request reviewed.

> [!IMPORTANT]
> Contributions use a **fork and pull request** workflow. Fork the repository, commit your own work in your fork, and open a pull request from your fork. Maintainers cannot guarantee that any idea or change will be merged.

By participating, you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md). Security issues must be reported privately as described in [SECURITY.md](SECURITY.md), not in public issues.

## Attribution and copyright

- Contributions are welcome and original authorship stays attributed. You keep the rights you hold in your own work; it is distributed under the repository [LICENSE](LICENSE). No CLA or copyright transfer is required.
- Never remove existing copyright notices or the OpenModmail header from source files, and keep third-party notices intact.
- New original source files need the header; run `node scripts/attribution.mjs --fix` to add it. CI checks this on pull requests.

## Ways to contribute

- **Report a bug** using the [bug report form](https://github.com/Rathio12/OpenModmail/issues/new?template=bug_report.yml).
- **Suggest a feature** using the [feature request form](https://github.com/Rathio12/OpenModmail/issues/new?template=feature_request.yml).
- **Improve the documentation** in `README.md` or `docs/`.
- **Submit code** through a pull request from your fork.

For anything larger than a small fix, open an issue first so the approach can be discussed before you invest time in it.

## Fork and pull request workflow

1. Fork [Rathio12/OpenModmail](https://github.com/Rathio12/OpenModmail) on GitHub.
2. Clone your fork and create a branch from `main`:

   ```bash
   git clone https://github.com/<your-username>/OpenModmail.git
   cd OpenModmail
   git checkout -b feat/short-description
   ```

3. Make your changes and commit them in your fork.
4. Push the branch to your fork and open a pull request against `Rathio12/OpenModmail:main`.
5. Fill in the pull request template and make sure CI passes.

## Development setup

**Requirements:** Node.js 20 or newer, pnpm, and Docker.

```bash
pnpm install
docker compose -f docker-compose.dev.yml up -d
pnpm --filter @openmodmail/database exec prisma migrate deploy
pnpm dev
```

The development infrastructure exposes PostgreSQL on `5432` and Redis on host port `6390`. Full details are in [docs/development/contributing-code.md](docs/development/contributing-code.md).

## Scripts

Run these from the repository root before opening a pull request:

| Command          | Purpose                                                |
| ---------------- | ------------------------------------------------------ |
| `pnpm typecheck` | TypeScript type checking across all workspace packages |
| `pnpm lint`      | ESLint over the repository                             |
| `pnpm test`      | Unit tests with Vitest                                 |
| `pnpm build`     | Build all workspace packages                           |
| `pnpm format`    | Format the repository with Prettier                    |

## Code style

- **TypeScript strict mode** is required. Avoid `any`; ESLint enforces `no-explicit-any`.
- **Formatting** is handled by Prettier. Run `pnpm format` before committing.
- **Linting** is handled by ESLint (flat config). Fix warnings in code you touch.
- **Layering:** `packages/core` must not depend on discord.js or React. Adapters (bot, API, dashboard) call core services; thread logic does not belong in Discord event handlers.
- **Permissions:** every server-side operation must check permissions. See [Permissions](docs/configuration/permissions.md).
- **Scripts:** run TypeScript with `tsx`, not a separate compile step, during development.

## Commit style

Use short, imperative commit messages, with an optional type prefix:

```text
feat: add ticket assignment endpoint
fix: prevent duplicate delivery on webhook retry
docs: clarify Discord intent setup
```

Keep each commit focused on one logical change.

## Pull request checklist

Before requesting review, confirm that:

- [ ] The change is focused, and the description explains what changed and why.
- [ ] `pnpm typecheck`, `pnpm lint`, `pnpm test`, and `pnpm build` pass locally.
- [ ] New behavior has tests, or the pull request explains why tests are not needed.
- [ ] Documentation is updated when behavior, configuration, or the API changes.
- [ ] No secrets, tokens, or `.env` files are committed.
- [ ] Permission checks are in place for any new server-side operation.

The pull request template contains the same checklist.

## Review and merging

Maintainers review pull requests as time allows. Reviews may request changes. A pull request can be closed without merging if it does not fit the project's direction.

Maintainers cannot guarantee that any change, idea, or contribution will be merged, and they are under no obligation to accept, credit in code, or maintain a contribution. By submitting a pull request, you agree that your contribution may be distributed under the project's license ([LICENSE](LICENSE)).

Your fork is yours: you are free to keep, extend, or publish your own version under the same license terms.
