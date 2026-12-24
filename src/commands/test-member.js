const {
    SlashCommandBuilder,
    PermissionFlagsBits,
    Events,
} = require("discord.js");

module.exports = {
    data: new SlashCommandBuilder()
        .setName("test-member")
        .setDescription("Simulate member join or leave event for testing")
        .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
        .addStringOption((option) =>
            option
                .setName("event")
                .setDescription("Event type to simulate")
                .setRequired(true)
                .addChoices(
                    { name: "Join (Welcome)", value: "join" },
                    { name: "Leave", value: "leave" },
                ),
        )
        .addUserOption((option) =>
            option
                .setName("user")
                .setDescription("User to preview (defaults to yourself)")
                .setRequired(false),
        ),

    async execute(interaction) {
        const eventType = interaction.options.getString("event", true);
        const targetUser =
            interaction.options.getUser("user") || interaction.user;

        const targetMember = await interaction.guild.members
            .fetch(targetUser.id)
            .catch(() => null);

        if (!targetMember) {
            return interaction.reply({
                content: "Could not fetch that member from this server.",
                ephemeral: true,
            });
        }

        if (eventType === "join") {
            interaction.client.emit(Events.GuildMemberAdd, targetMember);
            return interaction.reply({
                content: `Simulated **join** event for ${targetUser}. Check your welcome channel.`,
                ephemeral: true,
            });
        }

        interaction.client.emit(Events.GuildMemberRemove, targetMember);
        return interaction.reply({
            content: `Simulated **leave** event for ${targetUser}. Check your leave channel.`,
            ephemeral: true,
        });
    },
};
