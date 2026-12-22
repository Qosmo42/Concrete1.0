export const name = 'ping';
export const description = 'Replies with Pong! and shows the latency';

export async function execute(message, args) {
  const sent = await message.channel.send('Pong!');
  sent.edit(`Pong! 🏓 ${sent.createdTimestamp - message.createdTimestamp}ms | API: ${message.client.ws.ping}ms`);
}
