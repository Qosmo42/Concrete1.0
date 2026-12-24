# Docker Compose installation

This guide runs the full OpenModmail stack with Docker Compose. The Compose project is named `openmail`.

## Requirements

- Docker Engine with the Compose plugin (`docker compose version`)
- A Discord application with a bot token and OAuth2 credentials. See [Discord setup](../configuration/discord.md).

## Services

| Service     | Container            | Purpose                                      |
| ----------- | -------------------- | -------------------------------------------- |
| `postgres`  | `openmail-postgres`  | PostgreSQL 16 database                       |
| `redis`     | `openmail-redis`     | Redis 7 with append-only persistence         |
| `migrate`   | `openmail-migrate`   | Applies database migrations, then exits      |
| `api`       | `openmail-api`       | HTTP API (`/api/v1`)                         |
| `bot`       | `openmail-bot`       | Discord bot adapter                          |
| `dashboard` | `openmail-dashboard` | Web dashboard, published on `DASHBOARD_PORT` |

The `migrate` service runs before `api` and `bot` start. `api` must be healthy before `dashboard` starts.

## Steps

1. **Create your environment file.**

   ```bash
   cp .env.example .env
   ```

2. **Set the required values** in `.env`:

   - `POSTGRES_PASSWORD`
   - `SESSION_SECRET`
   - `DISCORD_TOKEN`
   - `DISCORD_CLIENT_ID`
   - `DISCORD_CLIENT_SECRET`
   - `APP_URL`

   The full list is in [Environment variables](../configuration/environment.md).

3. **Start the stack.**

   ```bash
   docker compose up -d --build
   ```

4. **Check the status.**

   ```bash
   docker compose ps
   docker compose logs -f api bot
   ```

5. **Open the dashboard** at `http://localhost:8080` (or the value of `DASHBOARD_PORT`). Register the first account; it becomes the **Owner**.

## Changing the port

Set `DASHBOARD_PORT` in `.env`, then recreate the dashboard container:

```bash
docker compose up -d dashboard
```

When you expose the dashboard publicly, set `APP_URL` to the public URL so that OAuth redirects and links work.

## Updating

```bash
git pull
docker compose up -d --build
```

The `migrate` service applies any new migrations before the API and bot restart.

## Stopping

```bash
docker compose down
```

`docker compose down` keeps the named volumes. Add `-v` only if you intend to delete all data.

## Related

- [Backups and restore](backups.md)
- [Manual installation](manual.md)
