import { SlashCommandBuilder, EmbedBuilder } from 'discord.js';

export const data = new SlashCommandBuilder()
  .setName('help')
  .setDescription('Shows the list of commands');

export async function execute(interaction) {
  const list = [...interaction.client.slashCommands.values()]
    .map(c => `\`/${c.data.name}\` - ${c.data.description}`)
    .join('\n');

  const embed = new EmbedBuilder()
    .setTitle('📖 Commands')
    .setDescription(list)
    .setColor(0x5865f2);

  await interaction.reply({ embeds: [embed] });
}
