import { REST, Routes } from 'discord.js';
import config from '../config.js';
import { definitions } from './commands.js';

export async function deployCommands() {
  const rest = new REST().setToken(config.token);
  const route = config.guildId
    ? Routes.applicationGuildCommands(config.clientId, config.guildId)
    : Routes.applicationCommands(config.clientId);
  await rest.put(route, { body: definitions });
  console.log(`✔ Registered ${definitions.length} slash commands (${config.guildId ? 'guild' : 'global'})`);
}
