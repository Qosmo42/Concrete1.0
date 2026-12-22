// Registers the slash commands with Discord.
// Usage: npm run deploy
// If GUILD_ID is set in .env, commands are registered only in that server (instant).
// Otherwise they are registered globally (can take up to 1 hour to appear).

import { REST, Routes } from 'discord.js';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';

dotenv.config();

const { TOKEN, CLIENT_ID, GUILD_ID } = process.env;
if (!TOKEN || !CLIENT_ID) {
  console.error('TOKEN or CLIENT_ID missing in the .env file');
  process.exit(1);
}

const slashPath = path.resolve('./commands/slashcommands');
const files = fs.readdirSync(slashPath).filter(f => f.endsWith('.js'));

const body = [];
for (const file of files) {
  const command = await import(pathToFileURL(path.join(slashPath, file)).href);
  if (command.data && command.execute) body.push(command.data.toJSON());
  else console.warn(`[WARNING] ${file} is missing "data" or "execute".`);
}

const rest = new REST({ version: '10' }).setToken(TOKEN);

try {
  const route = GUILD_ID
    ? Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID)
    : Routes.applicationCommands(CLIENT_ID);
  await rest.put(route, { body });
  console.log(`✅ ${body.length} slash command(s) registered ${GUILD_ID ? 'in the server' : 'globally'}.`);
} catch (error) {
  console.error(error);
}
