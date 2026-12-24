const { Events, AuditLogEvent } = require("discord.js");
const config = require("../../config");
const {
    isValidId,
    getTextChannel,
    extractTicketOwnerId,
    formatOwnerMention,
    buildJsonLogPayload,
} = require("../utils/discord");
const {
    closingChannels,
    BACKUP_BATCH_SIZE,
    isTicketChannel,
    getPendingMessages,
    clearTicketBuffer,
} = require("../utils/ticketState");
const { COLORS, buildTicketLogEmbed } = require("../components/embeds");

module.exports = {
    name: Events.ChannelDelete,
    async execute(channel) {
        if (!channel.guild || !isTicketChannel(channel)) return;

        // Ignore normal deletions initiated by the Close Ticket button
        if (closingChannels.has(channel.id)) {
            clearTicketBuffer(channel.id);
            return;
        }

        const guild = channel.guild;
        const pendingMessages = [...getPendingMessages(channel.id)];
        clearTicketBuffer(channel.id);

        const ownerText = formatOwnerMention(
            extractTicketOwnerId(channel.topic),
        );

        let deletedBy =
            "Unknown (check Server Audit Log / ensure bot has View Audit Log permission)";
        try {
            const auditLogs = await guild.fetchAuditLogs({
                type: AuditLogEvent.ChannelDelete,
                limit: 5,
            });

            const now = Date.now();
            const entry = auditLogs.entries.find(
                (log) =>
                    log.target?.id === channel.id &&
                    now - log.createdTimestamp < 15_000,
            );

            if (entry?.executor) {
                deletedBy = `${entry.executor} (${entry.executor.tag} | \`${entry.executor.id}\`)`;
            }
        } catch (error) {
            if (error.code !== 50013) {
                console.warn(
                    "[TICKET] Could not fetch audit log on force delete:",
                    error.message,
                );
            }
        }

        console.warn(
            `[TICKET] Force-deleted ticket channel #${channel.name} | By: ${deletedBy}`,
        );

        if (!isValidId(config.ticketAuditLogChannelId)) {
            console.warn(
                "[TICKET] ticketAuditLogChannelId is not configured; force-delete alert skipped.",
            );
            return;
        }

        try {
            const logChannel = await getTextChannel(
                guild,
                config.ticketAuditLogChannelId,
            );
            if (!logChannel) return;

            const alertEmbed = buildTicketLogEmbed({
                color: COLORS.DANGER,
                title: `⚠️ Ticket Force-Deleted: #${channel.name}`,
                description:
                    pendingMessages.length > 0
                        ? `This ticket channel was deleted manually **without** using the **Close Ticket** button. Any messages recorded since the last ${BACKUP_BATCH_SIZE}-message backup are attached below.`
                        : "This ticket channel was deleted manually **without** using the **Close Ticket** button. Check the backup chat & media channels for archived content.",
                fields: [
                    { name: "Deleted by", value: deletedBy, inline: false },
                    { name: "Ticket Owner", value: ownerText, inline: true },
                    {
                        name: "Channel ID",
                        value: `\`${channel.id}\``,
                        inline: true,
                    },
                    {
                        name: "Unsaved Buffer",
                        value: `${pendingMessages.length} msg(s)`,
                        inline: true,
                    },
                ],
            });

            const payload =
                pendingMessages.length > 0
                    ? buildJsonLogPayload(
                          pendingMessages,
                          `${channel.name}-unsaved.json`,
                          alertEmbed,
                      )
                    : { embeds: [alertEmbed] };

            await logChannel.send(payload);
        } catch (error) {
            console.error(
                "[TICKET] Failed to send force-delete alert:",
                error.message,
            );
        }
    },
};
