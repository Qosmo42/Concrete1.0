# Troubleshooting

Common problems and their fixes. If yours is not here, open an issue with the output of `docker compose logs` (remove secrets first).

**On this page:** [Install and startup](#install-and-startup) · [Discord](#discord) · [Dashboard and sign-in](#dashboard-and-sign-in) · [Development](#development)

## Install and startup

| Symptom                                              | Cause and fix                                                                                                        |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `set POSTGRES_PASSWORD in .env` when running Compose | `.env` is missing or empty. Copy `.env.example` to `.env` and set `POSTGRES_PASSWORD` and `SESSION_SECRET`.          |
| `SESSION_SECRET must be at least 32 characters`      | Generate one with `openssl rand -hex 32`.                                                                            |
| Port `8080` is already in use                        | Change `DASHBOARD_PORT` in `.env` and `APP_URL` to match, then `docker compose up -d`.                               |
| The `migrate` container exited                       | That is normal: it applies migrations and exits. Check `docker compose logs migrate` only if the API will not start. |
| Data disappeared after `docker compose down -v`      | `-v` deletes the named volumes. Use `docker compose down` to keep data, and see [backups](installation/backups.md).  |

## Discord

| Symptom                                                  | Cause and fix                                                                                                                                  |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Log says the bot is idle                                 | `DISCORD_TOKEN` is empty. Set it in `.env` and restart the bot.                                                                                |
| `Discord login failed (check DISCORD_TOKEN and intents)` | The token is wrong, or the **Message Content** and **Server Members** intents are off. See [Discord setup](configuration/discord.md).          |
| Members' DMs do nothing                                  | Message Content intent is disabled, or the bot is not in any server linked to the workspace.                                                   |
| Logo or banner did not change on the bot                 | Discord needs PNG, JPEG or GIF, at most 8 MB. SVG is not accepted. Check **Discord integration** for the last error.                           |
| Discord sign-in redirects to an error page               | The OAuth2 redirect must be exactly `<APP_URL>/api/v1/auth/discord/callback`, and `DISCORD_CLIENT_ID` and `DISCORD_CLIENT_SECRET` must be set. |
| A reply appears twice in a member's DM                   | Delivery is at-least-once; a crash between sending and recording can repeat a message. This is rare and documented.                            |

## Dashboard and sign-in

| Symptom                                          | Cause and fix                                                                                                          |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| "Waiting for an administrator" after registering | Only the first account becomes Owner. An Owner or Admin must add you under **Staff**.                                  |
| `Untrusted origin` or `403` on saves             | The browser origin does not match `APP_URL`. Set `APP_URL` to the URL you use, or add the origin to `ALLOWED_ORIGINS`. |
| Everyone shares one rate limit                   | `TRUST_PROXY` does not match your proxy count. Use `1` behind one proxy, `0` when exposed directly.                    |
| No password reset email                          | `SMTP_URL` is not set. Without it, the reset link is printed in the API log (`docker compose logs api`).               |
| Live updates do not arrive                       | The reverse proxy must forward WebSocket upgrades on `/socket.io`. The bundled nginx already does.                     |

## Development

| Symptom                                           | Cause and fix                                                                                                       |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `Can't reach database server at localhost:5432`   | Start the dev stack: `docker compose -f docker-compose.dev.yml up -d`, then restart `pnpm dev`.                     |
| `ECONNREFUSED` for `/socket.io` right after start | The API was still starting. Reload once it logs that it is listening.                                               |
| Prisma `EPERM` on Windows when generating         | A running dev server holds the engine file. Stop `pnpm dev`, then run `prisma generate`.                            |
| `pnpm dev` ignores my token                       | The root `.env` is loaded by the API and bot dev scripts. Check the file is named `.env` at the repository root.    |
| Integration tests are skipped                     | Set `TEST_DATABASE_URL` to a database whose name ends in `_test`, and run `prisma migrate deploy` against it first. |

## See also

- [Environment variables](configuration/environment.md)
- [Docker installation](installation/docker.md)

## Threads are created but no `modmail-<n>` channel appears

Discord answers `Missing Permissions` (code 50013) when the bot cannot create channels. Give the bot's role **Manage Channels** (plus View Channels, Send Messages, Embed Links, Attach Files and Read Message History). If you set a thread category, make sure the bot can see and manage that category. Direct messages and dashboard replies keep working without it. See [Discord setup](configuration/discord.md#6-invite-the-bot-to-your-server).
