# 🤖 Discord Bot Template (Node.js + Discord.js v14)

Free, modular Discord bot template with **prefix commands and slash commands**.
*Versión en español: [plantilla-bot-discord-nodejs](https://github.com/qwzx6/plantilla-bot-discord-nodejs)*

![Node](https://img.shields.io/badge/node-%3E%3D18-green)
![discord.js](https://img.shields.io/badge/discord.js-v14-blue)
![License](https://img.shields.io/badge/license-MIT-lightgrey)

## ✨ Features
- Prefix commands (`!ping`) **and** slash commands (`/ping`)
- One file = one command, loaded automatically
- Configurable prefix from `.env`
- ES Modules, short and easy-to-read code
- Built-in `help` command that lists your commands
- MIT license: use and modify it freely

## 🛠 Installation

```bash
git clone https://github.com/qwzx6/discord-bot-template-nodejs.git
cd discord-bot-template-nodejs
npm install
```

Copy `.env.example` to `.env` and fill it in:

```env
TOKEN=YOUR_DISCORD_TOKEN
CLIENT_ID=YOUR_CLIENT_ID
PREFIX=!
GUILD_ID=            # optional: instant slash commands in your server
```

Register the slash commands (first time, and whenever you add a new one):

```bash
npm run deploy
```

Start the bot:

```bash
npm start
```

> ⚠️ In the [Developer Portal](https://discord.com/developers/applications) → Bot,
> enable **Message Content Intent**, or the bot won't read prefix commands.
> When inviting the bot, select the `bot` and `applications.commands` scopes.

## 📜 Included commands

| Prefix | Slash | Description |
|---|---|---|
| `!help` | `/help` | List of commands |
| `!ping` | `/ping` | Pong! and latency |
| `!say <text>` | `/say text:` | Makes the bot repeat your message |
| `!avatar [@user]` | `/avatar` | Shows an avatar |
| `!userinfo [@user]` | `/userinfo` | Info about a user |

## ➕ Add a command

**Prefix command** — `commands/hello.js`:

```js
export const name = 'hello';
export const description = 'Says hello';

export function execute(message, args) {
  message.channel.send(`Hello, ${message.author.username}!`);
}
```

**Slash command** — `commands/slashcommands/hello.js`:

```js
import { SlashCommandBuilder } from 'discord.js';

export const data = new SlashCommandBuilder()
  .setName('hello')
  .setDescription('Says hello');

export async function execute(interaction) {
  await interaction.reply(`Hello, ${interaction.user.username}!`);
}
```

Then run `npm run deploy` and restart the bot.

## 🤝 Contributing
PRs are welcome. If this helped you, leave a ⭐
