import { SlashCommandBuilder } from 'discord.js';

export const data = new SlashCommandBuilder()
  .setName('say')
  .setDescription('Makes the bot repeat your message')
  .addStringOption(o => o.setName('text').setDescription('What you want me to say').setRequired(true));

export async function execute(interaction) {
  await interaction.reply({
    content: interaction.options.getString('text'),
    allowedMentions: { parse: [] }
  });
}
