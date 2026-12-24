const { Events } = require("discord.js");
const config = require("../../config");
const { updateCounter } = require("../utils/updateCounter");
const { isValidId, getTextChannel } = require("../utils/discord");
const { COLORS, buildMemberEmbed } = require("../components/embeds");

module.exports = {
    name: Events.GuildMemberAdd,
    async execute(member) {
        // Sync member counter with debounce
        updateCounter(member.guild);

        try {
            const channel = await getTextChannel(
                member.guild,
                config.welcomeChannelId,
            );
            if (!channel) return;

            const verifyText = isValidId(config.verifyChannelId)
                ? `Please complete verification in <#${config.verifyChannelId}> to access all channels.`
                : "Please complete verification to access all channels.";

            const embed = buildMemberEmbed({
                color: COLORS.SUCCESS,
                title: "Welcome! 👋",
                description: `Hello ${member}, welcome to **${member.guild.name}**!\n${verifyText}`,
                member,
                footerText: `Member #${member.guild.memberCount}`,
            });

            await channel.send({ embeds: [embed] });
        } catch (error) {
            console.error("[WELCOME] Failed to send welcome message:", error);
        }
    },
};
