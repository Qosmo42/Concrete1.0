const { Events } = require("discord.js");
const { safeRespond } = require("../utils/interaction");
const { handleCreateTicket } = require("../handlers/ticket/createTicket");
const { handleCloseTicket } = require("../handlers/ticket/closeTicket");
const { handleVerifyMember } = require("../handlers/verify/verifyMember");
const {
    handleOpenLanguageMenu,
    handleLanguageSelect,
} = require("../handlers/verify/languageMenu");

// Transient in-flight locks to prevent double-clicks / duplicate actions on slow networks
const activeActions = new Set();

const BUTTON_HANDLERS = {
    create_ticket: handleCreateTicket,
    close_ticket: handleCloseTicket,
    verify_member: handleVerifyMember,
    open_language_menu: handleOpenLanguageMenu,
    lang_id: (interaction) => handleLanguageSelect(interaction, "id"),
    lang_en: (interaction) => handleLanguageSelect(interaction, "en"),
};

module.exports = {
    name: Events.InteractionCreate,
    async execute(interaction, client) {
        if (!interaction.guild) {
            if (interaction.isRepliable()) {
                await safeRespond(interaction, {
                    content:
                        "This command or button can only be used inside a server.",
                    ephemeral: true,
                });
            }
            return;
        }

        // Slash Command Handler
        if (interaction.isChatInputCommand()) {
            const command = client.commands.get(interaction.commandName);
            if (!command) return;

            try {
                await command.execute(interaction);
            } catch (error) {
                console.error(
                    `[CMD] Error on /${interaction.commandName}:`,
                    error,
                );
                await safeRespond(interaction, {
                    content:
                        "An error occurred while running this command. Please try again.",
                    ephemeral: true,
                });
            }
            return;
        }

        // Button Handler
        if (!interaction.isButton()) return;

        const handler = BUTTON_HANDLERS[interaction.customId];
        if (!handler) return;

        const actionKey = `${interaction.customId}:${interaction.user.id}`;
        if (interaction.customId !== "close_ticket") {
            if (activeActions.has(actionKey)) {
                return safeRespond(interaction, {
                    content:
                        "Your previous request is still processing, please wait a moment...",
                    ephemeral: true,
                });
            }
            activeActions.add(actionKey);
        }

        try {
            await handler(interaction);
        } finally {
            activeActions.delete(actionKey);
        }
    },
};
