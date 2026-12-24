# Manual installation

Use this guide to run OpenModmail without Docker for the application services. PostgreSQL and Redis are still required.

## Requirements

- Node.js 20 or newer (Node.js 22 is used in CI)
- pnpm (the version is pinned by the `packageManager` field in `package.json`)
- PostgreSQL 16
- Redis 7
- A Discord application. See [Discord setup](../configuration/discord.md).

## Steps

1. **Install dependencies.**

   ```bash
   pnpm install
   ```

2. **Create your environment file** from `.env.example` and set the values listed in [Environment variables](../configuration/environment.md). Point `DATABASE_URL` and `REDIS_URL` at your PostgreSQL and Redis instances.

3. **Generate the Prisma client and apply migrations.**

   ```bash
   pnpm --filter @openmodmail/database exec prisma generate
   pnpm --filter @openmodmail/database exec prisma migrate deploy
   ```

4. **Build the workspace.**

   ```bash
   pnpm build
   ```

5. **Start the services.** `pnpm dev` runs the API, bot, and dashboard from TypeScript source using `tsx`:

   ```bash
   pnpm dev
   ```

6. **Open the dashboard** and register the first account. That account becomes the **Owner**.

## Notes

- The API listens on `PORT` (default `3000`).
- Keep `APP_URL` set to the URL users open in their browser.
- Run `prisma migrate deploy` after every update, before starting the new code.
- For production process management (systemd, pm2, or similar), the Docker Compose setup shows how each service is started and which environment it needs.

## Related

- [Docker Compose installation](docker.md)
- [Backups and restore](backups.md)
