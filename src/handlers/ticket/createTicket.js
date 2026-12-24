const {
    ChannelType,
    OverwriteType,
    PermissionFlagsBits,
    EmbedBuilder,
} = require("discord.js");
const config = require("../../../config");
const { isValidId } = require("../../utils/discord");
const { bilingualKey } = require("../../utils/i18n");
const { requireAck, safeRespond } = require("../../utils/interaction");
const { COLORS } = require("../../components/embeds");
const { buildCloseTicketRow } = require("../../components/buttons");

async function handleCreateTicket(interaction) {
    // Atomic gate: abort immediately if Discord fails to acknowledge within 3s
    const acked = await requireAck(interaction, "deferReply", {
        ephemeral: true,
    });
    if (!acked) return;

    const guild = interaction.guild;
    const user = interaction.user;
    const safeName =
        user.username
            .toLowerCase()
            .replace(/[^a-z0-9]/g, "")
            .slice(0, 20) || "user";
    const channelName = `ticket-${safeName}-${user.id.slice(-4)}`;

    // Fetch channels to ensure accurate user.id validation even after restarts
    let channels;
    try {
        channels = await guild.channels.fetch();
    } catch (error) {
        console.warn(
            "[TICKET] Failed to fetch channels, falling back to cache:",
            error.message,
        );
        channels = guild.channels.cache;
    }

    const existing = channels.find(
        (ch) =>
            ch &&
            ch.type === ChannelType.GuildText &&
            ((ch.topic && ch.topic.includes(`Ticket Owner ID: ${user.id}`)) ||
                (ch.name.startsWith("ticket-") && ch.name === channelName)),
    );

    if (existing) {
        return safeRespond(interaction, {
            content: bilingualKey("ticket.alreadyActive", {
                channel: existing,
                userId: user.id,
            }),
            ephemeral: true,
        });
    }

    const ticketTextPerms = [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.AttachFiles,
        PermissionFlagsBits.EmbedLinks,
    ];

    const permissionOverwrites = [
        {
            id: guild.id, // @everyone always equals guild.id
            type: OverwriteType.Role,
            deny: [PermissionFlagsBits.ViewChannel],
        },
        {
            id: user.id,
            type: OverwriteType.Member,
            allow: ticketTextPerms,
            deny: [PermissionFlagsBits.ManageChannels],
        },
        {
            id: interaction.client.user.id,
            type: OverwriteType.Member,
            allow: [
                PermissionFlagsBits.ViewChannel,
                PermissionFlagsBits.SendMessages,
                PermissionFlagsBits.ManageChannels,
                PermissionFlagsBits.AttachFiles,
                PermissionFlagsBits.EmbedLinks,
            ],
        },
    ];

    // Explicitly deny verified Member role to prevent inherited ViewChannel access
    if (
        isValidId(config.memberRoleId) &&
        config.memberRoleId !== guild.id &&
        config.memberRoleId !== config.staffRoleId
    ) {
        permissionOverwrites.push({
            id: config.memberRoleId,
            type: OverwriteType.Role,
            deny: [PermissionFlagsBits.ViewChannel],
        });
    }

    if (isValidId(config.staffRoleId) && config.staffRoleId !== guild.id) {
        permissionOverwrites.push({
            id: config.staffRoleId,
            type: OverwriteType.Role,
            allow: ticketTextPerms,
            deny: [PermissionFlagsBits.ManageChannels],
        });
    }

    let ticketChannel = null;

    try {
        const channelOptions = {
            name: channelName,
            type: ChannelType.GuildText,
            topic: `Ticket Owner ID: ${user.id}`,
            permissionOverwrites,
        };

        if (isValidId(config.ticketCategoryId)) {
            const parentCategory =
                channels.get(config.ticketCategoryId) ||
                guild.channels.cache.get(config.ticketCategoryId);
            if (
                parentCategory &&
                parentCategory.type === ChannelType.GuildCategory
            ) {
                channelOptions.parent = config.ticketCategoryId;
            } else {
                console.warn(
                    "[TICKET] ticketCategoryId not found or not a category; creating without parent.",
                );
            }
        }

        ticketChannel = await guild.channels.create(channelOptions);

        // Double-check @everyone ViewChannel is denied at Discord API level
        const everyoneOverwrite = ticketChannel.permissionOverwrites.cache.get(
            guild.id,
        );
        if (!everyoneOverwrite?.deny.has(PermissionFlagsBits.ViewChannel)) {
            await ticketChannel.permissionOverwrites.edit(guild.id, {
                ViewChannel: false,
            });
        }

        const overwriteSummary = ticketChannel.permissionOverwrites.cache
            .map(
                (ow) =>
                    `${ow.id}(type=${ow.type},allowView=${ow.allow.has(PermissionFlagsBits.ViewChannel)},denyView=${ow.deny.has(PermissionFlagsBits.ViewChannel)})`,
            )
            .join(", ");
        console.log(
            `[TICKET] Channel created: #${ticketChannel.name} | Overwrites: ${overwriteSummary}`,
        );

        const embed = new EmbedBuilder()
            .setColor(COLORS.PRIMARY)
            .setTitle("Ticket Dibuka / Ticket Opened")
            .setDescription(bilingualKey("ticket.opened", { user }))
            .setTimestamp();

        const staffPing = isValidId(config.staffRoleId)
            ? `<@&${config.staffRoleId}>`
            : "";

        await ticketChannel.send({
            content: `${user} ${staffPing}`.trim(),
            embeds: [embed],
            components: [buildCloseTicketRow()],
        });

        await safeRespond(interaction, {
            content: bilingualKey("ticket.created", { channel: ticketChannel }),
            ephemeral: true,
        });
    } catch (error) {
        // Cleanup orphan channel if welcome message failed after channel creation
        if (ticketChannel) {
            await ticketChannel
                .delete("Cleanup after failed ticket initialization")
                .catch(() => null);
            console.warn(
                `[TICKET] Rolled back empty channel #${ticketChannel.name} due to error.`,
            );
        }

        console.error("[TICKET] Failed to create ticket channel:", error);
        let reason = "Please try again in a moment.";
        if (error.code === 50013) {
            reason =
                "Bot is missing Manage Channels / Manage Roles / Send Messages permission.";
        } else if (error.code === 30013) {
            reason = "Server has reached the maximum number of channels.";
        }

        await safeRespond(interaction, {
            content: `Failed to create ticket. ${reason}`,
            ephemeral: true,
        });
    }
}

module.exports = { handleCreateTicket };
