import { Client, GatewayIntentBits, Partials, Events, ActivityType } from 'discord.js';
import { BOT_TOKEN } from './config.js';
import { loadCommands, registerCommands } from './handlers/commandHandler.js';
import { handleInteraction } from './handlers/interactionHandler.js';
import { handleError } from './handlers/errorHandler.js';
import { startMembershipScheduler } from './membership/membershipScheduler.js';
import { logger } from './utils/logger.js';

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.DirectMessages,
    ],
    partials: [Partials.Channel],
});

client.once(Events.ClientReady, async (readyClient) => {
    logger.success(`Bot logged in as ${readyClient.user.tag}`);
    readyClient.user.setPresence({
        status: 'dnd',
        activities: [
            {
                name: 'AegisVM',
                type: ActivityType.Custom,
                state: 'Protecting Lua & Luau scripts',
            },
        ],
    });

    try {
        const commands = await loadCommands(client);
        await registerCommands(commands);
        startMembershipScheduler(readyClient);
        logger.success('System is fully ready.');
    } catch (e) {
        logger.error('An error occurred while initializing the system:', e);
    }
});

client.on(Events.InteractionCreate, async (interaction) => {
    const start = Date.now();
    const label = interaction.isChatInputCommand()
        ? `/${interaction.commandName}`
        : interaction.isMessageComponent() || interaction.isModalSubmit()
            ? interaction.customId
            : String(interaction.type);
    logger.info(`[Interaction] Received ${label} from ${interaction.user.tag}`);

    try {
        if (interaction.isChatInputCommand()) {
            const commands = (client as Client & { commands?: Map<string, { execute: (i: any) => Promise<void> }> }).commands;
            const command = commands?.get(interaction.commandName);

            if (command) {
                await command.execute(interaction);
            } else {
                logger.warn(`Unknown command executed: /${interaction.commandName}`);
            }
        } else {
            await handleInteraction(interaction);
        }
        logger.info(`[Interaction] Finished ${label} in ${Date.now() - start}ms`);
    } catch (e) {
        logger.error(`[Interaction] Failed ${label} after ${Date.now() - start}ms:`, e);
        await handleError(e, interaction);
    }
});

client.login(BOT_TOKEN).catch(e => {
    logger.error('Failed to connect to Discord API. Check BOT_TOKEN in .env.', e);
    process.exit(1);
});
