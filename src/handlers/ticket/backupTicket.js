const { AttachmentBuilder } = require("discord.js");
const config = require("../../../config");
const {
    MAX_FILE_BYTES,
    isValidId,
    formatTimestamp,
    getTextChannel,
    extractTicketOwnerId,
    formatOwnerMention,
    buildJsonLogPayload,
} = require("../../utils/discord");
const {
    BACKUP_BATCH_SIZE,
    recordTicketMessage,
} = require("../../utils/ticketState");
const {
    COLORS,
    buildMediaLinksField,
    buildTicketLogEmbed,
} = require("../../components/embeds");

async function forwardAttachments(message, timestamp) {
    const fileLinks = [];
    if (message.attachments.size === 0) return fileLinks;

    const mediaChannel = await getTextChannel(
        message.guild,
        config.ticketBackupMediaChannelId,
    );

    for (const att of message.attachments.values()) {
        const fileName = att.name || "file";

        if (mediaChannel && att.size <= MAX_FILE_BYTES) {
            try {
                const uploaded = await mediaChannel.send({
                    content: `📎 **#${message.channel.name}** • \`${message.author.tag}\` (ID: \`${message.author.id}\`) • ${timestamp}`,
                    files: [new AttachmentBuilder(att.url, { name: fileName })],
                });
                fileLinks.push(uploaded.url);
            } catch (error) {
                console.error(
                    `[TICKET-MEDIA] Failed to forward ${fileName}:`,
                    error.message,
                );
                fileLinks.push(`${att.url} (forward failed)`);
            }
        } else {
            const reason = !mediaChannel
                ? " (backup media channel not configured)"
                : att.size > MAX_FILE_BYTES
                  ? " (exceeds 8 MB)"
                  : "";
            fileLinks.push(`${att.url}${reason}`);
        }
    }

    return fileLinks;
}

async function flushBackupBatch(channel, state) {
    if (state.flushing || state.messages.length < BACKUP_BATCH_SIZE) return;
    if (!isValidId(config.ticketBackupChatChannelId)) return;

    state.flushing = true;
    const batch = state.messages.slice(0, BACKUP_BATCH_SIZE);
    const nextBatchIndex = state.batchIndex + 1;
    const startMsg = state.batchIndex * BACKUP_BATCH_SIZE + 1;
    const endMsg = startMsg + batch.length - 1;

    try {
        const backupChannel = await getTextChannel(
            channel.guild,
            config.ticketBackupChatChannelId,
        );
        if (!backupChannel) {
            console.warn(
                "[TICKET-BACKUP] ticketBackupChatChannelId not found or not a text channel.",
            );
            return;
        }

        const mediaLinks = [];
        for (const item of batch) {
            if (item.File?.length) {
                for (const link of item.File) {
                    mediaLinks.push(`\`${item.Username}\` — ${link}`);
                }
            }
        }

        const embed = buildTicketLogEmbed({
            color: COLORS.INFO,
            title: `💾 Ticket Backup #${nextBatchIndex}: #${channel.name}`,
            fields: [
                {
                    name: "Messages",
                    value: `${startMsg}–${endMsg} (${batch.length} msgs)`,
                    inline: true,
                },
                {
                    name: "Ticket Owner",
                    value: formatOwnerMention(
                        extractTicketOwnerId(channel.topic),
                    ),
                    inline: true,
                },
            ],
            mediaField: buildMediaLinksField("📎 Media Links", mediaLinks),
        });

        const fileName = `${channel.name}-backup-${startMsg}-${endMsg}.json`;
        await backupChannel.send(buildJsonLogPayload(batch, fileName, embed));

        // Remove only the successfully backed-up batch to keep memory flat
        state.messages.splice(0, batch.length);
        state.batchIndex = nextBatchIndex;
        console.log(
            `[TICKET-BACKUP] Saved batch #${nextBatchIndex} (${startMsg}–${endMsg}) for #${channel.name}`,
        );
    } catch (error) {
        console.error(
            `[TICKET-BACKUP] Failed to flush batch for #${channel.name}:`,
            error.message,
        );
    } finally {
        state.flushing = false;
    }
}

async function handleTicketMessageBackup(message) {
    const timestamp = formatTimestamp(message.createdAt);
    const fileLinks = await forwardAttachments(message, timestamp);

    const entry = {
        Username: message.author.tag,
        UserID: message.author.id,
        Message: message.content || (message.embeds.length ? "[Embed]" : ""),
    };
    if (fileLinks.length > 0) {
        entry.File = fileLinks;
    }
    entry.Timestamp = timestamp;

    const state = recordTicketMessage(message.channel.id, entry);

    if (state.messages.length >= BACKUP_BATCH_SIZE) {
        await flushBackupBatch(message.channel, state);
    }
}

module.exports = { handleTicketMessageBackup };
