const { Events } = require("discord.js");
const { isTicketChannel } = require("../utils/ticketState");
const {
    handleTicketMessageBackup,
} = require("../handlers/ticket/backupTicket");

module.exports = {
    name: Events.MessageCreate,
    async execute(message) {
        if (!message.guild || !message.channel) return;
        if (!isTicketChannel(message.channel)) return;

        // Skip the bot's own system/welcome messages so the 50-message backup tracks real chat
        if (message.author.id === message.client.user.id) return;

        await handleTicketMessageBackup(message);
    },
};
