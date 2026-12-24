const { AttachmentBuilder } = require("discord.js");
const config = require("./config");

const MAX_FILE_BYTES =
    Number.isFinite(config.maxFileBytes) && config.maxFileBytes > 0
        ? config.maxFileBytes
        : 8 * 1024 * 1024; // safe 8 MB upload limit per file

const DEFAULT_TIMEZONE = config.timezone || "Asia/Makassar";

function isValidId(value) {
    return typeof value === "string" && /^\d{17,20}$/.test(value);
}

function formatTimestamp(date, timeZone = DEFAULT_TIMEZONE) {
    const parts = new Intl.DateTimeFormat("en-GB", {
        timeZone,
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour12: false,
    }).formatToParts(date);

    const get = (type) => parts.find((p) => p.type === type)?.value || "00";
    return `${get("hour")}:${get("minute")}:${get("second")} | ${get("day")}/${get("month")}/${get("year")}`;
}

async function getTextChannel(guild, channelId) {
    if (!isValidId(channelId)) return null;
    const channel =
        guild.channels.cache.get(channelId) ||
        (await guild.channels.fetch(channelId).catch(() => null));

    return channel && channel.isTextBased?.() ? channel : null;
}

function extractTicketOwnerId(topic) {
    const match = topic?.match(/Ticket Owner ID:\s*(\d{17,20})/);
    return match ? match[1] : null;
}

function formatOwnerMention(ownerId) {
    return ownerId ? `<@${ownerId}> (\`${ownerId}\`)` : "Unknown";
}

function formatTranscriptPreview(entries, maxLength = 1800) {
    if (!entries.length) return "(No messages)";

    const textLines = entries
        .map((item) => {
            const lines = [`Username: ${item.Username}`];
            if (item.UserID) {
                lines.push(`User ID: ${item.UserID}`);
            }
            lines.push(`Message: ${item.Message || "-"}`);
            if (item.File?.length) {
                lines.push(`File: ${item.File.join("\n")}`);
            }
            lines.push(`Timestamp: ${item.Timestamp}`);
            return lines.join("\n");
        })
        .join("\n\n");

    return textLines.length > maxLength
        ? `${textLines.slice(0, maxLength)}\n\n...(truncated, see full log in the .json file)`
        : textLines;
}

/**
 * Builds a Discord message payload with a code-block preview, embed, and .json attachment.
 * Reused across ticket close transcripts, 50-message auto-backups, and force-delete dumps.
 */
function buildJsonLogPayload(entries, fileName, embed) {
    const preview = formatTranscriptPreview(entries);
    const buffer = Buffer.from(JSON.stringify(entries, null, 2), "utf8");
    return {
        content: `\`\`\`\n${preview}\n\`\`\``,
        embeds: [embed],
        files: [new AttachmentBuilder(buffer, { name: fileName })],
    };
}

module.exports = {
    MAX_FILE_BYTES,
    isValidId,
    formatTimestamp,
    getTextChannel,
    extractTicketOwnerId,
    formatOwnerMention,
    formatTranscriptPreview,
    buildJsonLogPayload,
};
