import { SlashCommandBuilder } from 'discord.js';

export const data = new SlashCommandBuilder()
  .setName('ping')
  .setDescription('Replies with Pong! and the latency');

export async function execute(interaction) {
  await interaction.reply(`Pong! 🏓 API: ${interaction.client.ws.ping}ms`);
}
