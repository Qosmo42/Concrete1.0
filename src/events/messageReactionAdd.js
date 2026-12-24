const { Events } = require("discord.js");
const config = require("../utils/config");
const { isValidId } = require("../utils/discord");

module.exports = {
    name: Events.MessageReactionAdd,
    async execute(reaction, user) {
        if (user.bot || !isValidId(config.memberRoleId)) return;

        // Fetch partial so the bot can read reactions on older messages
        if (reaction.partial) {
            try {
                await reaction.fetch();
            } catch (error) {
                console.error(
                    "[VERIFY] Failed to fetch partial reaction:",
                    error.message,
                );
                return;
            }
        }

        if (reaction.message.partial) {
            try {
                await reaction.message.fetch();
            } catch (error) {
                console.error(
                    "[VERIFY] Failed to fetch partial message:",
                    error.message,
                );
                return;
            }
        }

        const message = reaction.message;
        if (!message.guild) return;

        if (
            isValidId(config.verifyChannelId) &&
            message.channel.id !== config.verifyChannelId
        ) {
            return;
        }

        if (
            isValidId(config.verifyMessageId) &&
            message.id !== config.verifyMessageId
        ) {
            return;
        }

        const targetEmoji = config.verifyEmoji || "✅";
        if (reaction.emoji.name !== targetEmoji) {
            return;
        }

        try {
            const member = await message.guild.members.fetch(user.id);
            if (!member.roles.cache.has(config.memberRoleId)) {
                await member.roles.add(config.memberRoleId);
                console.log(`[VERIFY] Member role assigned to ${user.tag}`);
            }
        } catch (error) {
            if (error.code === 50013) {
                console.error(
                    `[VERIFY] Cannot assign member role to ${user.tag}: missing Manage Roles permission or role hierarchy issue.`,
                );
            } else {
                console.error(
                    `[VERIFY] Failed to assign member role to ${user.tag}:`,
                    error.message,
                );
            }
        }
    },
};
