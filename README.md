# discord-webhook-cli

Send Discord messages and rich embeds to a webhook straight from the terminal or
your scripts/cron jobs. Zero runtime dependencies — just Node 18+.

Great for "deploy finished", "backup done", "server down" style notifications.

```bash
discord-webhook -t "Backup" -d "Nightly backup OK" --color green --timestamp \
  -f "Host=vps1=inline" -f "Size=4.2 GB=inline"
```

## Features

- Plain messages **and** rich embeds (title, description, color, url, footer, fields).
- Color by name (`green`, `red`, `blurple`, …) or hex (`#57F287`).
- Repeatable fields, inline or stacked.
- Read content/description from **stdin** (pipe logs straight in).
- Attach a file.
- Override username and avatar.
- `--dry-run` prints the exact payload without sending.
- Usable as a library (`buildPayload`, `sendWebhook`).

## Installation

```bash
git clone https://github.com/finnconradtc/discord-webhook-cli.git
cd discord-webhook-cli
npm install
npm run build
npm link   # optional: global `discord-webhook` command
```

## Setup

Create a webhook in Discord (Channel → Edit → Integrations → Webhooks → New
Webhook → Copy URL), then provide it one of three ways:

```bash
discord-webhook -c "hi" --webhook "https://discord.com/api/webhooks/.../..."
# or
export DISCORD_WEBHOOK_URL="https://discord.com/api/webhooks/.../..."
# or copy .env.example to .env and fill DISCORD_WEBHOOK_URL
cp .env.example .env
```

The URL is never hard-coded; it comes from `--webhook`, the environment, or `.env`
(which is git-ignored).

## Usage

```
discord-webhook [options]
```

| Option | Description |
| --- | --- |
| `-c, --content <text>` | Plain message (`-` reads stdin) |
| `-u, --username <name>` | Override display name |
| `--avatar <url>` | Override avatar |
| `-t, --title <text>` | Embed title |
| `-d, --description <text>` | Embed description (`-` reads stdin) |
| `--color <c>` | Embed color (name or hex) |
| `--url <url>` | Make the title a link |
| `--footer <text>` | Embed footer |
| `-f, --field <Name=Value>` | Add a field (repeatable; `=inline` suffix for inline) |
| `--timestamp` | Add current time to the embed |
| `-w, --webhook <url>` | Webhook URL |
| `--file <path>` | Attach a file |
| `--wait` | Wait for Discord to confirm |
| `--dry-run` | Print payload instead of sending |

### Examples

```bash
# Simple notification
discord-webhook -c "Deploy finished :rocket:"

# Pipe a log into an embed description
tail -n 20 app.log | discord-webhook -t "App log" -d - --color orange

# Preview the payload without sending
discord-webhook -t "Test" -d "hello" --color green --dry-run

# Attach a file
discord-webhook -c "Here is today's report" --file report.csv
```

## Use as a library

```ts
import { buildPayload, sendWebhook } from "discord-webhook-cli";

const payload = buildPayload({ title: "Hi", description: "from code", color: "green" });
await sendWebhook(process.env.DISCORD_WEBHOOK_URL, payload);
```

## Development

```bash
npm install
npm test    # builds, then runs the test suite (network is mocked)
```

## License

MIT © finnconradtc
