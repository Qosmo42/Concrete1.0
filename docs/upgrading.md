# Upgrading

Always back up first: see [Backups and restore](installation/backups.md).

## Docker Compose

```bash
git pull
docker compose up -d --build
```

The one-shot `migrate` service applies pending database migrations before the API and bot start. If something fails, check `docker compose logs migrate`.

## Manual installation

```bash
git pull
pnpm install
pnpm db:migrate        # applies pending migrations
pnpm build
```

Restart the API, bot and dashboard afterwards.

## Reading the changelog

Before upgrading, read the entries since your version in [CHANGELOG.md](../CHANGELOG.md). Look for new environment variables (also listed in `.env.example`) and anything marked as breaking.

## Migrations

Database changes live in `packages/database/prisma/migrations` and are forward-only. Never edit a migration that has been applied. If a migration fails, restore your backup and open an issue with the error output.

## Rolling back

Restore the database backup taken before the upgrade, then check out the previous version. Migrations are not reversed automatically.
