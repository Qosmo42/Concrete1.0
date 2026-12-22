import { Interaction, MessageFlags } from 'discord.js';
import { logger } from '../utils/logger.js';
import { errorEmbed } from '../utils/embed.js';

export async function handleError(error: unknown, interaction?: Interaction): Promise<void> {
    logger.error('Unexpected error occurred:', error);

    if (!interaction) return;
    if (!interaction.isRepliable()) return;

    try {
        const payload = {
            embeds: [errorEmbed(
                'System Error',
                'An unexpected error occurred while processing your request. Please try again later.'
            )],
        };

        if (interaction.replied || interaction.deferred) {
            await interaction.followUp({ ...payload, flags: MessageFlags.Ephemeral });
        } else {
            await interaction.reply({ ...payload, flags: MessageFlags.Ephemeral });
        }
    } catch (e) {
        logger.error('Error while notifying user of system error:', e);
    }
}

process.on('unhandledRejection', (reason) => {
    logger.error('UNHANDLED PROMISE REJECTION:', reason);
});

process.on('uncaughtException', (err) => {
    logger.error('UNCAUGHT EXCEPTION:', err);
});
