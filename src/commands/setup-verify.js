const {
    SlashCommandBuilder,
    PermissionFlagsBits,
    EmbedBuilder,
} = require("discord.js");
const { COLORS } = require("../components/embeds");
const { buildVerifyPanelRows } = require("../components/buttons");
const { bilingualKey } = require("../utils/i18n");

module.exports = {
    data: new SlashCommandBuilder()
        .setName("setup-verify")
        .setDescription(
            "Send the member verification and language selection panel",
        )
        .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),

    async execute(interaction) {
        const embed = new EmbedBuilder()
            .setColor(COLORS.SUCCESS)
            .setTitle("✅ Verifikasi Member / Member Verification")
            .setDescription(bilingualKey("verify.panelDescription"));

        await interaction.channel.send({
            embeds: [embed],
            components: buildVerifyPanelRows(),
        });
        await interaction.reply({
            content: "Verification & language panel sent to this channel.",
            ephemeral: true,
        });
    },
};
