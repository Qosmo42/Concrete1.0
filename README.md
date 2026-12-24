# Grownie Studio Discord Bot

A lightweight, stateless **Discord.js v14** bot built to stay well inside **256 MB of RAM**. It handles bilingual (`INDONESIAN` / `ENGLISH`) verification, multi-select language roles, private tickets with transcripts and media archiving, real-time backup mirroring, force-delete alerts for auditors, welcome/leave embeds, and a live member counter.

**Language:** English · [Bahasa Indonesia](./README.id.md)  
**License:** [MIT](./LICENSE) · **Runtime:** Node.js `>= 20` (tested on `node:24-alpine`)

**Guides:**

- English: [User & Server Admin Guide](./docs/USER_GUIDE.md) · [Developer & Contributor Guide](./docs/DEVELOPER_GUIDE.md)
- Bahasa Indonesia: [Panduan Pengguna & Admin](./docs/USER_GUIDE.id.md) · [Panduan Developer & Kontributor](./docs/DEVELOPER_GUIDE.id.md)

## What It Does

- **Verification & Language Roles (`/setup-verify`)**
    - Single-step **Verify Me** button that rolls back automatically if a reply fails or times out.
    - Personal **Choose Language** menu (`INDONESIAN` / `ENGLISH`) where members can toggle one or both roles.
    - Automatically clears language roles if staff manually remove the verified `Client` role.
    - Keeps a legacy emoji-reaction fallback (`messageReactionAdd`).
- **Private Tickets (`/setup-ticket`)**
    - One open ticket per Discord User ID—trying to open a second one points straight to the active channel.
    - Hidden from `@everyone` and `Client` (`ViewChannel: false`), and locked against manual deletion by users and non-admin staff (`ManageChannels: false`).
    - Saves transcripts (`.json` + text preview) and archives attachments (up to `maxFileBytes`) with permanent message links when closed via **Close Ticket**.
- **Backups & Auditor Alerts**
    - Copies every attachment in real time to a dedicated backup media channel so links survive channel deletion.
    - Flushes automatic chat backups every **`backupBatchSize`** messages (default **`10`**) with `Username` and `User ID`.
    - Sends a red alert to an auditor-only channel whenever a ticket is force-deleted without **Close Ticket**, including who deleted it (via Audit Log) and any unsaved messages left in memory.
- **Welcome, Leave & Live Counter**
    - Welcome and leave embeds with member avatars and a clickable verification channel link.
    - Debounced voice channel member counter (`guild.memberCount`, 15 s debounce).
    - `/test-member` (`ManageGuild`) to preview join/leave embeds without needing another account.
- **Clean Config & Separate Dictionaries**
    - `.env` holds only `DISCORD_TOKEN`.
    - Every Discord ID (`clientId`, `guildId`, roles, channels) and technical limit (`timezone`, `backupBatchSize`, `maxTranscriptMessages`, `maxFileBytes`) lives in `config.js`.
    - All bilingual text lives in `src/locales/id.json` and `src/locales/en.json`.

## Project Structure

```text
.
├── config.example.js           # Safe template (copy to config.js)
├── index.js                    # Entry point, cache limits, sweepers, loaders
├── register-commands.js        # REST v10 slash command registrar
├── package.json
├── Dockerfile
├── docker-compose.yml
├── .env.example                # Contains only DISCORD_TOKEN
├── .gitignore
├── LICENSE                     # MIT License
├── README.md
├── README.id.md
├── docs/
│   ├── USER_GUIDE.md
│   ├── USER_GUIDE.id.md
│   ├── DEVELOPER_GUIDE.md
│   └── DEVELOPER_GUIDE.id.md
└── src/
    ├── commands/               # Auto-loaded slash commands
    │   ├── setup-ticket.js
    │   ├── setup-verify.js
    │   └── test-member.js
    ├── components/             # Reusable Discord UI builders
    │   ├── buttons.js
    │   └── embeds.js
    ├── events/                 # Thin auto-loaded gateway listeners
    │   ├── ready.js
    │   ├── interactionCreate.js
    │   ├── messageCreate.js
    │   ├── channelDelete.js
    │   ├── guildMemberAdd.js
    │   ├── guildMemberRemove.js
    │   ├── guildMemberUpdate.js
    │   └── messageReactionAdd.js
    ├── handlers/               # Feature logic
    │   ├── verify/
    │   │   ├── verifyMember.js
    │   │   └── languageMenu.js
    │   └── ticket/
    │       ├── createTicket.js
    │       ├── closeTicket.js
    │       └── backupTicket.js
    ├── locales/                # JSON translation dictionaries
    │   ├── en.json
    │   └── id.json
    └── utils/                  # Shared helpers & lightweight state
        ├── config.js           # Safe config loader with clear missing-file warning
        ├── discord.js          # ID check, timestamps, channel fetch, log payloads
        ├── i18n.js             # t(), bilingual(), bilingualKey()
        ├── interaction.js      # requireAck(), safeRespond(), resolveMember()
        ├── ticketState.js      # closingChannels & per-ticket backup buffer
        └── updateCounter.js    # Debounced voice channel counter updater
```

## Discord Developer Portal Setup

Turn on both **Privileged Gateway Intents** under **Bot**:

- **Server Members Intent**
- **Message Content Intent**

Make sure the bot role sits **above** the verified `Client` and language roles, with these permissions:

- **Manage Roles**
- **Manage Channels**
- **Send Messages**
- **Embed Links**
- **Attach Files**
- **Read Message History**
- **View Audit Log**

## Quick Start

### 1. Copy Config Files

```bash
cp .env.example .env
cp config.example.js config.js
```

Then fill in:

- `.env`: `DISCORD_TOKEN` only.
- `config.js`: all Discord IDs (`clientId`, `guildId`, roles, channels) and optional technical defaults (`timezone`, `backupBatchSize`, `maxTranscriptMessages`, `maxFileBytes`).

### 2. Run Without Docker (Local Node.js)

```bash
npm install
npm run register
npm start
```

### 3. Run With Docker

> Make sure `config.js` and `.env` exist before building—`Dockerfile` copies `config.js` into the image.

```bash
npm run docker:up
npm run docker:register
npm run docker:logs
```

Other handy scripts: `npm run docker:restart`, `npm run docker:down`, and `npm run docker:stats`.

## Hosting on Wispbyte / Pterodactyl

1. Upload only `src/`, `index.js`, `config.js`, and `package.json`.
2. Add `DISCORD_TOKEN` in the panel's environment variables.
3. Start the bot with `npm start`.
