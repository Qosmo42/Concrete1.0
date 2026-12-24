# Getting started

OpenModmail is a self-hosted Discord modmail and support platform. Members DM your bot, staff answer from Discord, the web dashboard or the HTTP API, and each conversation becomes a thread with a full history.

## 1. Pick how to run it

| Option                                      | Best for                                    |
| ------------------------------------------- | ------------------------------------------- |
| [Docker Compose](../installation/docker.md) | Most people: one command, all services      |
| [Manual](../installation/manual.md)         | Development, or when you manage your own DB |

## 2. Create the Discord application

Follow [Discord setup](../configuration/discord.md): create the application, enable the intents it lists, copy the token, client id and client secret into `.env`.

## 3. Configure

Copy `.env.example` to `.env` and fill the values. Every setting is explained in [Environment variables](../configuration/environment.md).

## 4. Start and sign in

Open the dashboard (default `http://localhost:8080` with Docker). The **first account you register becomes the Owner**.

## 5. Try it

Invite the bot to a test server, set a modmail category (dashboard Discord page, or `DISCORD_TICKET_CATEGORY_ID` in `.env`), then send the bot a direct message. A thread appears in the inbox.

## Next steps

- [Roles and permissions](../configuration/permissions.md)
- [Integrate with your own app](../integrations/README.md)
- [Troubleshooting](../troubleshooting.md)
