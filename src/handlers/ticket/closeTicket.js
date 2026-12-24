const { AttachmentBuilder } = require("discord.js");
const config = require("../../../config");
const {
    MAX_FILE_BYTES,
    isValidId,
    formatTimestamp,
    getTextChannel,
    buildJsonLogPayload,
} = require("../../utils/discord");
const { requireAck, safeRespond } = require("../../utils/interaction");
const {
    closingChannels,
    isTicketChannel,
    clearTicketBuffer,
} = require("../../utils/ticketState");
const {
    COLORS,
    buildMediaLinksField,
    buildTicketLogEmbed,
} = require("../../components/embeds");

const MAX_MESSAGES =
    Number.isInteger(config.maxTranscriptMessages) &&
    config.maxTranscriptMessages > 0
        ? config.maxTranscriptMessages
        : 1000;

async function fetchChannelMessages(channel) {
    const rawMessages = [];
    let lastId;

    while (rawMessages.length < MAX_MESSAGES) {
        const batchSize = Math.min(100, MAX_MESSAGES - rawMessages.length);
        const options = { limit: batchSize };
        if (lastId) options.before = lastId;

        const messages = await channel.messages.fetch(options);
        if (messages.size === 0) break;

        for (const msg of messages.values()) {
            rawMessages.push(msg);
        }

        lastId = messages.last().id;
        if (messages.size < batchSize) break;
    }

    return rawMessages.reverse();
}

async function archiveTicketTranscript(channel, guild, closedBy) {
    const logChannel = await getTextChannel(guild, config.ticketLogChannelId);
    if (!logChannel) {
        console.warn(
            "[TICKET] ticketLogChannelId not found or not a text channel.",
        );
        return false;
    }

    const mediaLogChannel = await getTextChannel(
        guild,
        config.ticketMediaLogChannelId,
    );
    const rawMessages = await fetchChannelMessages(channel);
    const collected = [];
    const archivedLinks = [];

    for (const msg of rawMessages) {
        const fileLinks = [];

        for (const att of msg.attachments.values()) {
            const fileName = att.name || "file";
            if (mediaLogChannel && att.size <= MAX_FILE_BYTES) {
                try {
                    const uploaded = await mediaLogChannel.send({
                        content: `📎 **#${channel.name}** • \`${msg.author.tag}\` • ${formatTimestamp(msg.createdAt)}`,
                        files: [
                            new AttachmentBuilder(att.url, { name: fileName }),
                        ],
                    });
                    fileLinks.push(uploaded.url);
                    archivedLinks.push(
                        `[${fileName}](${uploaded.url}) — \`${msg.author.tag}\``,
                    );
                } catch (uploadError) {
                    console.error(
                        `[TICKET] Failed to archive file ${fileName}:`,
                        uploadError.message,
                    );
                    fileLinks.push(`${att.url} (archive failed)`);
                }
            } else {
                const reason =
                    att.size > MAX_FILE_BYTES ? " (exceeds 8 MB)" : "";
                fileLinks.push(`${att.url}${reason}`);
            }
        }

        const entry = {
            Username: msg.author.tag,
            Message: msg.content || (msg.embeds.length ? "[Embed]" : ""),
        };
        if (fileLinks.length > 0) {
            entry.File = fileLinks;
        }
        entry.Timestamp = formatTimestamp(msg.createdAt);

        collected.push(entry);
    }

    const logEmbed = buildTicketLogEmbed({
        color: COLORS.DANGER,
        title: `📄 Ticket Log: #${channel.name}`,
        fields: [
            {
                name: "Closed by",
                value: `${closedBy} (${closedBy.tag})`,
                inline: true,
            },
            { name: "Messages", value: `${collected.length}`, inline: true },
        ],
        mediaField: buildMediaLinksField("📎 Media Archive", archivedLinks),
    });

    await logChannel.send(
        buildJsonLogPayload(collected, `${channel.name}.json`, logEmbed),
    );
    console.log(
        `[TICKET] Transcript #${channel.name} sent to log (${collected.length} messages).`,
    );
    return true;
}

async function handleCloseTicket(interaction) {
    const channel = interaction.channel;
    const guild = interaction.guild;

    if (!channel || !isTicketChannel(channel)) {
        return safeRespond(interaction, {
            content:
                "Error: This button can only be used inside an active ticket channel.",
            ephemeral: true,
        });
    }

    if (closingChannels.has(channel.id)) {
        return safeRespond(interaction, {
            content: "This ticket is already being closed, please wait...",
            ephemeral: true,
        });
    }
    closingChannels.add(channel.id);

    try {
        // Atomic gate: DO NOT archive or delete ticket if close acknowledgement fails
        const acked = await requireAck(interaction, "reply", {
            content:
                "🔒 Saving transcript & archiving ticket media... this channel will be deleted in **5 seconds**.",
        });
        if (!acked) {
            closingChannels.delete(channel.id);
            return;
        }

        let logFailed = false;
        if (isValidId(config.ticketLogChannelId)) {
            try {
                const ok = await archiveTicketTranscript(
                    channel,
                    guild,
                    interaction.user,
                );
                if (!ok) logFailed = true;
            } catch (error) {
                logFailed = true;
                console.error(
                    "[TICKET] Failed to save ticket transcript:",
                    error,
                );
            }
        }

        if (logFailed) {
            await interaction
                .followUp({
                    content:
                        "⚠️ Failed to save ticket transcript to the log channel. Closing cancelled so messages are not lost — please try again or notify Staff.",
                })
                .catch(() => null);
            closingChannels.delete(channel.id);
            return;
        }

        setTimeout(async () => {
            try {
                await channel.delete("Ticket closed by user/staff");
            } catch (error) {
                if (error.code === 50013) {
                    console.error(
                        "[TICKET] Missing Manage Channels permission to delete channel.",
                    );
                    await channel
                        .send({
                            content:
                                "⚠️ Failed to delete this channel: bot is missing **Manage Channels** permission.",
                        })
                        .catch(() => null);
                } else if (error.code !== 10003) {
                    console.error(
                        "[TICKET] Failed to delete ticket channel:",
                        error.message,
                    );
                }
            } finally {
                clearTicketBuffer(channel.id);
                // Keep ID briefly so the ChannelDelete gateway event recognizes this as a valid close
                setTimeout(() => closingChannels.delete(channel.id), 5_000);
            }
        }, 5_000);
    } catch (error) {
        closingChannels.delete(channel.id);
        console.error("[TICKET] Unexpected error during close:", error);
        await safeRespond(interaction, {
            content:
                "Failed to close ticket due to an unexpected error. Please try again.",
            ephemeral: true,
        });
    }
}

module.exports = { handleCloseTicket };
