export const name = 'say';
export const description = 'Makes the bot repeat your message';

export function execute(message, args) {
  if (!args.length) return message.channel.send('You must write a message for me to say!');
  message.channel.send(args.join(' ').replace(/@(everyone|here)/g, '@\u200b$1'));
}
