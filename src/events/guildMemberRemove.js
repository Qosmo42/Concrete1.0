const { Events } = require("discord.js");
const config = require("../../config");
const { updateCounter } = require("../utils/updateCounter");
const { getTextChannel } = require("../utils/discord");
const { COLORS, buildMemberEmbed } = require("../components/embeds");

module.exports = {
    name: Events.GuildMemberRemove,
    async execute(member) {
        // Sync member counter with debounce
        updateCounter(member.guild);

        try {
            const channel = await getTextChannel(
                member.guild,
                config.leaveChannelId,
            );
            if (!channel) return;

            const embed = buildMemberEmbed({
                color: COLORS.DANGER,
                title: "Member Left 👋",
                description: `**${member.user.tag}** has left **${member.guild.name}**.`,
                member,
                footerText: `Remaining members: ${member.guild.memberCount}`,
            });

            await channel.send({ embeds: [embed] });
        } catch (error) {
            console.error("[LEAVE] Failed to send leave notification:", error);
        }
    },
};
