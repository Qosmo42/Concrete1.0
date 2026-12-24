const { ChannelType } = require("discord.js");
const config = require("./config");
const { isValidId, formatTimestamp } = require("./discord");

// Shared in-flight set of ticket channel IDs being closed via the Close Ticket button
const closingChannels = new Set();

// Lightweight per-ticket pending message buffers (flushed every backupBatchSize messages to keep RAM tiny)
// Map<channelId, { messages: Array, totalCount: number, batchIndex: number, flushing: boolean }>
const ticketBuffers = new Map();

const BACKUP_BATCH_SIZE =
    Number.isInteger(config.backupBatchSize) && config.backupBatchSize > 0
        ? config.backupBatchSize
        : 10;

function isTicketChannel(channel) {
    if (!channel || channel.type !== ChannelType.GuildText) return false;
    return Boolean(
        (channel.topic && channel.topic.includes("Ticket Owner ID:")) ||
        channel.name.startsWith("ticket-"),
    );
}

function getOrCreateBuffer(channelId) {
    let state = ticketBuffers.get(channelId);
    if (!state) {
        state = {
            messages: [],
            totalCount: 0,
            batchIndex: 0,
            flushing: false,
        };
        ticketBuffers.set(channelId, state);
    }
    return state;
}

function recordTicketMessage(channelId, entry) {
    const state = getOrCreateBuffer(channelId);
    state.messages.push(entry);
    state.totalCount += 1;
    return state;
}

function getPendingMessages(channelId) {
    return ticketBuffers.get(channelId)?.messages || [];
}

function clearTicketBuffer(channelId) {
    ticketBuffers.delete(channelId);
}

module.exports = {
    closingChannels,
    BACKUP_BATCH_SIZE,
    isTicketChannel,
    isValidId,
    formatTimestamp,
    recordTicketMessage,
    getPendingMessages,
    clearTicketBuffer,
};
