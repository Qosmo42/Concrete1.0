import { EmbedBuilder } from 'discord.js';

export const name = 'userinfo';
export const description = 'Shows information about a user';

export function execute(message, args) {
  const user = message.mentions.users.first() || message.author;
  const member = message.guild?.members.cache.get(user.id);

  const embed = new EmbedBuilder()
    .setTitle(user.tag)
    .setThumbnail(user.displayAvatarURL())
    .addFields(
      { name: 'ID', value: user.id },
      { name: 'Account created', value: `<t:${Math.floor(user.createdTimestamp / 1000)}:D>`, inline: true },
      { name: 'Joined server', value: member ? `<t:${Math.floor(member.joinedTimestamp / 1000)}:D>` : 'N/A', inline: true }
    )
    .setColor(0x5865f2);

  message.channel.send({ embeds: [embed] });
}
