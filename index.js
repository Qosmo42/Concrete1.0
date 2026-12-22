import { Client, GatewayIntentBits, Collection, Events } from 'discord.js';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';

dotenv.config();

const client = new Client({ 
  intents: [
    GatewayIntentBits.Guilds, 
    GatewayIntentBits.GuildMessages, 
    GatewayIntentBits.MessageContent
  ] 
});

// Read the prefix from the .env file
const prefix = process.env.PREFIX || '!';

// Prefix commands collection
client.commands = new Collection();

// Create the commands folder if it doesn't exist
const commandsPath = path.resolve('./commands');
if (!fs.existsSync(commandsPath)) fs.mkdirSync(commandsPath);

// Load prefix commands
const commandFiles = fs.readdirSync(commandsPath).filter(f => f.endsWith('.js'));

for (const file of commandFiles) {
  const filePath = path.join(commandsPath, file);
  const fileUrl = pathToFileURL(filePath).href; 
  
  const command = await import(fileUrl);
  const cmdProps = command.default || command;

  if (cmdProps.name && cmdProps.execute) {
    client.commands.set(cmdProps.name, cmdProps);
  } else {
    console.warn(`[WARNING] The command in ${file} is missing the "name" or "execute" property.`);
  }
}

// Slash commands collection
client.slashCommands = new Collection();

const slashPath = path.join(commandsPath, 'slashcommands');
if (!fs.existsSync(slashPath)) fs.mkdirSync(slashPath);

const slashFiles = fs.readdirSync(slashPath).filter(f => f.endsWith('.js'));

for (const file of slashFiles) {
  const fileUrl = pathToFileURL(path.join(slashPath, file)).href;
  const command = await import(fileUrl);

  if (command.data && command.execute) {
    client.slashCommands.set(command.data.name, command);
  } else {
    console.warn(`[WARNING] The slash command in ${file} is missing the "data" or "execute" property.`);
  }
}

client.once(Events.ClientReady, () => {
  console.log(`${client.user.tag} is ready!`);
});

client.on('messageCreate', async (message) => {
  if (message.author.bot) return;
  if (!message.content.startsWith(prefix)) return;

  const args = message.content.slice(prefix.length).trim().split(/ +/);
  const commandName = args.shift().toLowerCase();

  const command = client.commands.get(commandName);
  if (!command) return;

  try {
    await command.execute(message, args);
  } catch (error) {
    console.error(error);
    message.channel.send('An error occurred while running the command!');
  }
});

// Slash commands
client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isChatInputCommand()) return;

  const command = client.slashCommands.get(interaction.commandName);
  if (!command) return;

  try {
    await command.execute(interaction);
  } catch (error) {
    console.error(error);
    const msg = { content: 'An error occurred while running the command!', ephemeral: true };
    if (interaction.replied || interaction.deferred) await interaction.followUp(msg);
    else await interaction.reply(msg);
  }
});

client.login(process.env.TOKEN);
