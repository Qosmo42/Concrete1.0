const IGNORED_INTERACTION_CODES = new Set([
    10062, // Unknown interaction (expired after 3s delay / bad network)
    40060, // Interaction has already been acknowledged
]);

/**
 * Strictly acknowledges an interaction with Discord.
 * Returns true ONLY if acknowledgement succeeds; returns false on timeout/error
 * so callers can abort BEFORE mutating roles, creating tickets, or deleting channels.
 */
async function requireAck(interaction, mode, payload) {
    try {
        if (mode === "deferUpdate") {
            await interaction.deferUpdate();
        } else if (mode === "deferReply") {
            await interaction.deferReply(payload || { ephemeral: true });
        } else if (mode === "reply") {
            await interaction.reply(payload);
        }
        return true;
    } catch (error) {
        if (!IGNORED_INTERACTION_CODES.has(error.code)) {
            console.error(
                `[INTERACTION] Failed to ack (${mode}):`,
                error.message,
            );
        } else {
            console.warn(
                `[INTERACTION] Dropped expired/duplicate interaction (${error.code}).`,
            );
        }
        return false;
    }
}

async function safeRespond(interaction, payload) {
    try {
        if (interaction.deferred && !interaction.replied) {
            return await interaction.editReply(payload);
        }
        if (interaction.replied) {
            return await interaction.followUp(payload);
        }
        return await interaction.reply(payload);
    } catch (error) {
        if (!IGNORED_INTERACTION_CODES.has(error.code)) {
            console.error("[INTERACTION] Failed to respond:", error.message);
        }
        return null;
    }
}

/**
 * Resolves the GuildMember fast using interaction.member when available
 * (live role IDs from Discord's interaction payload, avoiding extra REST latency).
 */
async function resolveMember(interaction) {
    if (interaction.member && interaction.member.roles?.cache) {
        return interaction.member;
    }
    return interaction.guild.members.fetch(interaction.user.id);
}

module.exports = {
    IGNORED_INTERACTION_CODES,
    requireAck,
    safeRespond,
    resolveMember,
};
