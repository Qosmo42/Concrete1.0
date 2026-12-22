import { ActivityType, Client, Events, GatewayIntentBits } from 'discord.js';
import config from '../config.js';
import { deployCommands } from './deploy.js';
import { onInteraction } from './interactions.js';
import { startAutoClose } from './lib/tickets.js';

if (!config.token || !config.clientId) {
  console.error('✖ Missing DISCORD_TOKEN or CLIENT_ID. Copy .env.example to .env and fill it in.');
  process.exit(1);
}

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent],
});

client.once(Events.ClientReady, async (c) => {
  console.log(`\n  ╦ ╦╔╗╔╦╔═╗╦ ╦╔═╗  ╔╦╗╦╔═╗╦╔═╔═╗╔╦╗╔═╗\n  ║ ║║║║║║═╬╗║ ║║╣    ║ ║║  ╠╩╗║╣  ║ ╚═╗\n  ╚═╝╝╚╝╩╚═╝╚╚═╝╚═╝   ╩ ╩╚═╝╩ ╩╚═╝ ╩ ╚═╝\n  Logged in as ${c.user.tag}\n`);
  await deployCommands().catch((e) => console.error('Command registration failed:', e));
  startAutoClose(c);
  c.user.setPresence({ activities: [{ name: '🎫 Unique Tickets', type: ActivityType.Watching }] });
});

client.on(Events.InteractionCreate, onInteraction);
process.on('unhandledRejection', (e) => console.error('Unhandled rejection:', e));

client.login(config.token);
