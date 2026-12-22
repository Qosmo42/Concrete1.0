import 'dotenv/config';
import { Client, GatewayIntentBits } from 'discord.js';
import { register } from './events.js';

if (!process.env.DISCORD_TOKEN) {
  console.error('Missing DISCORD_TOKEN. Copy .env.example to .env and fill it in.');
  process.exit(1);
}

const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers] });
register(client);
client.login(process.env.DISCORD_TOKEN);
