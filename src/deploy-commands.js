import 'dotenv/config';
import { REST, Routes } from 'discord.js';
import { data } from './commands/welcome.js';

const { DISCORD_TOKEN, CLIENT_ID, GUILD_ID } = process.env;
if (!DISCORD_TOKEN || !CLIENT_ID) {
  console.error('Set DISCORD_TOKEN and CLIENT_ID in .env');
  process.exit(1);
}

const rest = new REST().setToken(DISCORD_TOKEN);
const route = GUILD_ID ? Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID) : Routes.applicationCommands(CLIENT_ID);
await rest.put(route, { body: [data.toJSON()] });
console.log(`Slash commands registered ${GUILD_ID ? `in guild ${GUILD_ID}` : 'globally (can take up to an hour)'}`);
