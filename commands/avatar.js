import { EmbedBuilder } from 'discord.js';

export const name = 'avatar';
export const description = 'Shows your avatar or the avatar of a mentioned user';

export function execute(message, args) {
  const user = message.mentions.users.first() || message.author;
  const embed = new EmbedBuilder()
    .setTitle(`${user.username}'s avatar`)
    .setImage(user.displayAvatarURL({ size: 1024 }))
    .setColor(0x5865f2);

  message.channel.send({ embeds: [embed] });
}
