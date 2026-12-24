const {
    SlashCommandBuilder,
    PermissionFlagsBits,
    EmbedBuilder,
} = require("discord.js");
const { COLORS } = require("../components/embeds");
const { buildCreateTicketRow } = require("../components/buttons");
const { bilingualKey } = require("../utils/i18n");

module.exports = {
    data: new SlashCommandBuilder()
        .setName("setup-ticket")
        .setDescription(
            "Send the support ticket creation panel to this channel",
        )
        .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),

    async execute(interaction) {
        const embed = new EmbedBuilder()
            .setColor(COLORS.PRIMARY)
            .setTitle("🎫 Pusat Bantuan & Ticket / Support & Ticket")
            .setDescription(bilingualKey("ticket.panelDescription"))
            .setFooter({
                text: "Harap buat ticket hanya jika diperlukan. / Please only open a ticket if needed.",
            });

        await interaction.channel.send({
            embeds: [embed],
            components: [buildCreateTicketRow()],
        });
        await interaction.reply({
            content: "Ticket panel sent to this channel.",
            ephemeral: true,
        });
    },
};
