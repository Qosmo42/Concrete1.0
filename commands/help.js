import { EmbedBuilder } from 'discord.js';

export const name = 'help';
export const description = 'Shows the list of commands';

export function execute(message, args) {
  const prefix = process.env.PREFIX || '!';
  const list = [...message.client.commands.values()]
    .map(c => `\`${prefix}${c.name}\` - ${c.description || 'No description'}`)
    .join('\n');

  const embed = new EmbedBuilder()
    .setTitle('📖 Commands')
    .setDescription(list)
    .setColor(0x5865f2);

  message.channel.send({ embeds: [embed] });
}
