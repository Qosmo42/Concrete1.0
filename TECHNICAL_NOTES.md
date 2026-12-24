# Technical notes

Findings and decisions that are not obvious from the code, with the recommended approach.

| Topic                       | Finding                                                                                             | Approach                                                                                                                                                    |
| --------------------------- | --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| pnpm 11 build scripts       | pnpm blocks dependency install scripts by default.                                                  | `pnpm-workspace.yaml` lists `allowBuilds` for `esbuild`, `@prisma/client`, `@prisma/engines`, `prisma` and `argon2`.                                        |
| Prisma enums                | Prisma schema enums need one value per line.                                                        | Keep enum members on separate lines.                                                                                                                        |
| Prisma engine on Windows    | `prisma generate` fails with `EPERM` while a dev server holds `query_engine-windows.dll.node` open. | Stop `pnpm dev`, run `prisma generate`, start again.                                                                                                        |
| Fastify 5 `trustProxy`      | A numeric value is rejected by the types, and `hop <= n` trusts one hop too many.                   | Use the function form `(_addr, hop) => hop < TRUST_PROXY`; nginx overwrites `X-Forwarded-For`.                                                              |
| Rate limiting               | A custom key generator based on a Bearer token let attackers bypass limits with fake keys.          | Key by client IP only.                                                                                                                                      |
| Discord avatar and banner   | Discord accepts PNG, JPEG and GIF for bot avatar and banner, not SVG.                               | The bot downloads the image, rejects anything over 8 MB or not PNG, JPEG or GIF (checked by magic bytes), and records the error on the Discord integration. |
| Discord presence            | The bot sets a presence and optional status line; it does not use Rich Presence.                    | `workspace.settings.botStatus` with `{open}` and `{servers}` placeholders, refreshed every 10 minutes.                                                      |
| Redis in dev                | Port 6379 is often taken locally.                                                                   | `docker-compose.dev.yml` publishes Redis on host port 6390.                                                                                                 |
| Test database               | The integration suite truncates every table.                                                        | Tests run only when `TEST_DATABASE_URL` ends in `_test`.                                                                                                    |
| Idle bot                    | The bot should not crash a stack that has no Discord token.                                         | Without `DISCORD_TOKEN` the bot logs that it is idle and keeps running.                                                                                     |
| Email-based Discord linking | Unverified emails allow account takeover by pre-registration.                                       | Link by Discord id only, and only from a signed-in session.                                                                                                 |
| Timing side channel         | Password reset responses can reveal whether an account exists.                                      | Do the work in the background and return the same response.                                                                                                 |

## See also

- [ARCHITECTURE.md](ARCHITECTURE.md)
- [docs/troubleshooting.md](docs/troubleshooting.md)
