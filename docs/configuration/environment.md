# Environment variables

OpenModmail reads its configuration from environment variables. With Docker Compose, put them in a `.env` file next to `docker-compose.yml`. Never commit `.env` to version control.

Create the file from the template:

```bash
cp .env.example .env
```

## Required

| Variable                | Description                                                                                                 |
| ----------------------- | ----------------------------------------------------------------------------------------------------------- |
| `POSTGRES_PASSWORD`     | Password for the PostgreSQL `openmail` user. Compose uses it to build `DATABASE_URL`.                       |
| `SESSION_SECRET`        | Secret used to sign session data. Use a long random value and keep it private.                              |
| `DISCORD_TOKEN`         | Bot token from the Discord Developer Portal.                                                                |
| `DISCORD_CLIENT_ID`     | OAuth2 client ID of your Discord application.                                                               |
| `DISCORD_CLIENT_SECRET` | OAuth2 client secret of your Discord application.                                                           |
| `APP_URL`               | Public URL of the dashboard, for example `https://support.example.com`. Used for OAuth redirects and links. |

Generate a random secret, for example with:

```bash
openssl rand -hex 32
```

## Optional

| Variable                 | Default            | Description                                                                                                                  |
| ------------------------ | ------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| `DASHBOARD_PORT`         | `8080`             | Host port that serves the dashboard.                                                                                         |
| `REGISTRATION_ENABLED`   | `true`             | Allows new accounts to register. The first account always becomes the Owner. Set to `false` after your staff accounts exist. |
| `SESSION_TTL_DAYS`       | Not set            | Session lifetime in days.                                                                                                    |
| `ALLOW_PRIVATE_WEBHOOKS` | Not set (disabled) | Allows webhook targets on private network addresses. Keep disabled unless your receivers run on a private network.           |

## Runtime and internal settings

These are set by Docker Compose. Change them only for a manual installation or a custom deployment.

| Variable       | Compose value                                                      | Description                                   |
| -------------- | ------------------------------------------------------------------ | --------------------------------------------- |
| `NODE_ENV`     | `production`                                                       | Node.js runtime mode.                         |
| `PORT`         | `3000`                                                             | Port the API listens on inside its container. |
| `DATABASE_URL` | `postgresql://openmail:<POSTGRES_PASSWORD>@postgres:5432/openmail` | PostgreSQL connection string.                 |
| `REDIS_URL`    | `redis://redis:6379`                                               | Redis connection string.                      |

## Development defaults

The development infrastructure in `docker-compose.dev.yml` uses these values:

| Service    | Address                                                  |
| ---------- | -------------------------------------------------------- |
| PostgreSQL | `postgresql://openmail:openmail@localhost:5432/openmail` |
| Redis      | `redis://localhost:6390`                                 |

> [!WARNING]
> The development credentials are for local use only. Do not use them on a server that is reachable from the internet.

## Related

- [Discord setup](discord.md)
- [Docker Compose installation](../installation/docker.md)
- [Manual installation](../installation/manual.md)

## Security-related settings

| Variable              | Default | Description                                                                                                                                                                                                                    |
| --------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `TRUST_PROXY`         | `1`     | Number of reverse-proxy hops in front of the API (the bundled nginx is 1). Use `0` if the API is exposed directly. Controls how the client IP is derived for rate limiting. The API must only be reachable through your proxy. |
| `AUTH_RATE_LIMIT_MAX` | `10`    | Maximum login, register and password-reset requests per IP per minute.                                                                                                                                                         |
| `ALLOWED_ORIGINS`     | empty   | Extra browser origins (comma separated) allowed to call the API with cookies. `APP_URL` is always allowed.                                                                                                                     |

## Email and housekeeping

| Variable    | Default                            | Description                                                                                                                                                                      |
| ----------- | ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SMTP_URL`  | unset                              | Optional SMTP connection URL (for example `smtps://user:pass@smtp.example.com:465`). When set, password-reset links are emailed. When unset, the link is written to the API log. |
| `SMTP_FROM` | `OpenModmail <no-reply@localhost>` | From address for outgoing mail.                                                                                                                                                  |

The API runs an hourly maintenance job. It auto-closes threads that have waited on the customer longer than _Settings → General → auto-close days_, deletes closed threads older than the retention period (0 keeps everything), and purges expired sessions, reset tokens and notifications older than 90 days.

## Discord channel setup (optional)

| Variable                     | Purpose                                                                                                                                                              |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DISCORD_TICKET_CATEGORY_ID` | ID of the Discord category in which thread channels are created. Turn on Developer Mode in Discord, right-click the category and choose Copy Channel ID.             |
| `DISCORD_ROLE_MAP`           | Comma-separated `<discordRoleId>:<ROLE>` pairs, where `ROLE` is `OWNER`, `ADMIN`, `STAFF` or `VIEWER`. Example: `111111111111111111:ADMIN,222222222222222222:STAFF`. |

These are applied when the bot starts or joins a server, and only where the dashboard has no value yet, so settings you change in **Discord integration** are never overwritten.
