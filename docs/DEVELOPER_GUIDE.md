# Developer & Contributor Guide

This bot is deliberately kept **stateless** (no database) and tuned to sit comfortably inside **256 MB of RAM**. Below is how the pieces fit together and how to extend things without breaking that balance.

## 1. How the Code Is Organized

- `index.js` sets strict `Options.cacheWithLimits` (disabling `PresenceManager`, `ThreadManager`, `ReactionManager`, and `ReactionUserManager`; capping `MessageManager: 25`, `GuildMemberManager: 100`, and `UserManager: 100`) along with periodic `sweepers`.
- `index.js` auto-loads every `.js` file inside `src/commands/` and `src/events/`.
- Event files in `src/events/` stay thin and pass real work off to `src/handlers/`.
- Shared Discord UI builders live in `src/components/`.
- Bilingual text lives in `src/locales/id.json` and `src/locales/en.json`.
- `src/utils/config.js` wraps `require('../../config')` in a `try/catch`, so forgetting to copy `config.example.js` to `config.js` prints a clear warning instead of crashing with `MODULE_NOT_FOUND`.

## 2. Design Rules Worth Knowing Before You Edit

### Interaction Speed & Rollbacks

- **Single-step replies (`verify` & `languageMenu`)**: These call `interaction.reply()` or `interaction.update()` directly without deferring. That way Discord's button spinner stops at the exact moment the UI updates—no awkward dead gap where users think it failed and click twice. If the response fails (for example, a `10062` timeout), the `catch` block **rolls back** the role change so Discord and the UI stay in sync.
- **Deferred actions (`createTicket` & `closeTicket`)**: Creating channels and archiving transcripts can take longer than Discord's 3-second limit, so these call `requireAck()` first. If `requireAck()` returns `false`, stop immediately and don't touch roles or channels.
- **Double-click guards**: `activeActions` locks repeat clicks per `(customId, userId)`. `closingChannels` prevents two people from closing the same ticket at once and silences false-positive `channelDelete` alerts (channel IDs stay in the set for 5 seconds after deletion finishes).

### Memory & Backup Buffers

- `ticketBuffers` in `src/utils/ticketState.js` only holds messages since the last flushed batch (`backupBatchSize`, default `10`).
- As soon as a batch lands in `ticketBackupChatChannelId`, `splice(0, batch.length)` clears it from memory.
- Buffers are also wiped when a ticket closes normally (`closeTicket.js`) or gets force-deleted (`channelDelete.js`).

### One Trade-Off: Bot Restarts

Because there's no database, any messages sent in an open ticket _before_ a restart that haven't reached `backupBatchSize` yet live only in memory and will be lost if the process restarts. Flushed batches and closed ticket transcripts are already safe inside Discord.

## 3. Common Dev Tasks

### Changing or Adding Bilingual Text

1. Add the same dot-notation key to both `src/locales/id.json` and `src/locales/en.json`.
2. Use `t('en', 'section.key', { varName: value })` for a single language, or `bilingualKey('section.key', { varName: value })` for a ready-made `INDONESIAN` / `ENGLISH` block.

### Adding a Slash Command

1. Drop a new file at `src/commands/<name>.js` exporting `{ data: new SlashCommandBuilder()..., async execute(interaction) {} }`.
2. Register it with `npm run register` (or `npm run docker:register`).
3. Restart the bot—`index.js` picks it up automatically.

### Adding a Button

1. Add the builder helper in `src/components/buttons.js`.
2. Write the handler in `src/handlers/<feature>/<action>.js`.
3. Map its `customId` in `BUTTON_HANDLERS` inside `src/events/interactionCreate.js`.

## 4. Compatibility & Config Notes

- **Node.js**: Requires `>= 20.0.0`. Docker runs on `node:24-alpine` as the non-root `USER node`.
- **`.env` vs `config.js`**: Keep `.env` strictly for `DISCORD_TOKEN`. All Discord IDs (`clientId`, `guildId`, roles, channels) and limits live in `config.js` so hosts like Wispbyte only need one environment variable.
- **`ephemeral: true`**: Works cleanly on `discord.js ^14.16.3`. If you bump to `>= 14.18` or `v15`, switch ephemeral replies over to `flags: MessageFlags.Ephemeral` to clear deprecation warnings.
- **Quick syntax check**: Run `node --check <file>` before committing.

## 5. Before You Open a PR

- Reuse helpers from `src/utils/` and builders from `src/components/` rather than duplicating logic.
- Don't commit `.env` or a real `config.js` (both are in `.gitignore`).
- If you add a config key or user-facing message, update `config.example.js`, `src/locales/*.json`, and `docs/` in the same change.
