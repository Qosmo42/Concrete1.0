import { SlashCommandBuilder, EmbedBuilder } from 'discord.js';

export const data = new SlashCommandBuilder()
  .setName('avatar')
  .setDescription('Shows your avatar or the avatar of another user')
  .addUserOption(o => o.setName('user').setDescription('User'));

export async function execute(interaction) {
  const user = interaction.options.getUser('user') || interaction.user;
  const embed = new EmbedBuilder()
    .setTitle(`${user.username}'s avatar`)
    .setImage(user.displayAvatarURL({ size: 1024 }))
    .setColor(0x5865f2);

  await interaction.reply({ embeds: [embed] });
}
