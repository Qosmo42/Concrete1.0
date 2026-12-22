import {
    SlashCommandBuilder,
    ChatInputCommandInteraction,
    ActionRowBuilder,
    UserSelectMenuBuilder,
    StringSelectMenuBuilder,
    StringSelectMenuOptionBuilder,
    ButtonBuilder,
    ButtonStyle,
    EmbedBuilder,
    MessageFlags,
} from 'discord.js';
import { MembershipTier } from '../membership/types.js';
import { MembershipService } from '../membership/membershipService.js';
import { VERSION } from '../config.js';
import { errorEmbed } from '../utils/embed.js';
import { ICONS } from '../utils/icons.js';
import { formatDateUTC } from '../membership/membershipNotifier.js';

export interface ManagementSession {
    mode: 'PANEL' | 'LIST';
    targetUserId?: string;
    selectedTier: MembershipTier;
    selectedDuration: number | 'LIFETIME';
    pendingConfirmation?: 'CANCEL';
    listPage: number;
    timestamp: number;
}

export const managementSessions = new Map<string, ManagementSession>();

export const data = new SlashCommandBuilder()
    .setName('manage-membership')
    .setDescription('[Admin] Opens the interactive membership management control panel.');

export function buildManagementEmbed(session: ManagementSession, callerId: string): EmbedBuilder {
    if (session.mode === 'LIST') {
        return buildMembershipListEmbed(session.listPage);
    }

    const embed = new EmbedBuilder()
        .setColor(0xFFFFFF)
        .setAuthor({ name: 'AegisVM Membership Management Panel', iconURL: ICONS.manage })
        .setDescription(
            'Use the menus and buttons below to manage user memberships and licenses from a single centralized interface.'
        )
        .setFooter({ text: `AegisVM v${VERSION}`, iconURL: ICONS.shield })
        .setTimestamp();

    let targetText = 'None Selected';
    let currentStatusText = '-';
    const isCallerCeo = MembershipService.isCeo(callerId);
    const isTargetCeo = session.targetUserId ? MembershipService.isCeo(session.targetUserId) : false;
    const targetMembership = session.targetUserId ? MembershipService.getMembership(session.targetUserId) : null;
    const isTargetAdmin = targetMembership?.membershipType === 'ADMIN';

    if (session.targetUserId && targetMembership) {
        targetText = `<@${session.targetUserId}> (\`${session.targetUserId}\`)`;
        const expiresStr = (targetMembership.isLifetime || targetMembership.membershipType === 'ADMIN')
            ? 'Permanent (Lifetime)'
            : targetMembership.expiresAt ? formatDateUTC(targetMembership.expiresAt) : '-';
        const roleTag = isTargetCeo ? ' [CEO]' : isTargetAdmin ? ' [Admin]' : '';
        currentStatusText = `**${targetMembership.membershipType}${roleTag}** (Expires: ${expiresStr})`;
    }

    const durationText = session.selectedDuration === 'LIFETIME'
        ? 'Permanent (Lifetime)'
        : `${session.selectedDuration} Days (Custom / Standard)`;

    embed.addFields(
        { name: 'Selected User', value: targetText, inline: false },
        { name: 'Current Membership Status', value: currentStatusText, inline: false },
        { name: 'Selected Plan', value: `**${session.selectedTier}**`, inline: true },
        { name: 'Selected Duration', value: `\`${durationText}\``, inline: true },
    );

    if (isTargetCeo) {
        embed.addFields({
            name: '[INFO] FOUNDER (CEO) ACCOUNT',
            value: 'This user is a system Founder (.env). Permissions and plans cannot be modified or revoked.',
            inline: false,
        });
    } else if (isTargetAdmin && !isCallerCeo) {
        embed.addFields({
            name: '[INFO] ADMINISTRATOR ACCOUNT',
            value: 'This user is an Administrator. Only the Founder (CEO) can modify or revoke Admin permissions.',
            inline: false,
        });
    } else if (session.pendingConfirmation === 'CANCEL') {
        embed.addFields({
            name: '[CONFIRMATION REQUIRED] CANCEL MEMBERSHIP',
            value: `You are about to revoke all permissions for **<@${session.targetUserId}>** and downgrade to **FREE**. Do you confirm?`,
            inline: false,
        });
    }

    return embed;
}

export function buildMembershipListEmbed(page: number = 1): EmbedBuilder {
    const perPage = 8;
    const { items, total, totalPages, currentPage } = MembershipService.listMemberships(page, perPage);

    const embed = new EmbedBuilder()
        .setColor(0xFFFFFF)
        .setAuthor({ name: 'Active AegisVM Membership List', iconURL: ICONS.membership })
        .setFooter({ text: `Page ${currentPage}/${totalPages} | Total ${total} Members | AegisVM v${VERSION}`, iconURL: ICONS.shield })
        .setTimestamp();

    if (items.length === 0) {
        embed.setDescription('_No active paid memberships found._');
    } else {
        const lines = items.map((m, idx) => {
            const index = (currentPage - 1) * perPage + idx + 1;
            let durationText = 'Permanent';
            if (!m.isLifetime && m.expiresAt) {
                const diffMs = new Date(m.expiresAt).getTime() - Date.now();
                if (diffMs > 0) {
                    const days = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
                    durationText = `${days} days left (${formatDateUTC(m.expiresAt)})`;
                } else {
                    durationText = 'Expired';
                }
            }
            const ceoTag = MembershipService.isCeo(m.userId) ? ' [CEO]' : '';
            return `**${index}.** <@${m.userId}> - **${m.membershipType}${ceoTag}** | \`${durationText}\``;
        });

        embed.setDescription(lines.join('\n\n'));
    }

    return embed;
}

export function buildManagementComponents(session: ManagementSession, callerId: string) {
    if (session.mode === 'LIST') {
        const { totalPages, currentPage } = MembershipService.listMemberships(session.listPage, 8);
        return [
            new ActionRowBuilder<ButtonBuilder>().addComponents(
                new ButtonBuilder()
                    .setCustomId('manage_list_prev')
                    .setLabel('Previous')
                    .setStyle(ButtonStyle.Secondary)
                    .setDisabled(currentPage <= 1),
                new ButtonBuilder()
                    .setCustomId('manage_list_next')
                    .setLabel('Next')
                    .setStyle(ButtonStyle.Secondary)
                    .setDisabled(currentPage >= totalPages),
                new ButtonBuilder()
                    .setCustomId('manage_list_back')
                    .setLabel('Back to Panel')
                    .setStyle(ButtonStyle.Primary),
            )
        ];
    }

    if (session.pendingConfirmation === 'CANCEL') {
        const confirmButton = new ButtonBuilder()
            .setCustomId('manage_cancel_confirm')
            .setLabel('Yes, Cancel Membership')
            .setStyle(ButtonStyle.Danger);

        const abortButton = new ButtonBuilder()
            .setCustomId('manage_cancel_abort')
            .setLabel('Cancel')
            .setStyle(ButtonStyle.Secondary);

        return [new ActionRowBuilder<ButtonBuilder>().addComponents(confirmButton, abortButton)];
    }

    const isCallerCeo = MembershipService.isCeo(callerId);
    const isTargetCeo = session.targetUserId ? MembershipService.isCeo(session.targetUserId) : false;
    const targetMembership = session.targetUserId ? MembershipService.getMembership(session.targetUserId) : null;
    const isTargetAdmin = targetMembership?.membershipType === 'ADMIN';

    const userSelect = new UserSelectMenuBuilder()
        .setCustomId('manage_user_select')
        .setPlaceholder('Select User to Manage')
        .setMinValues(1)
        .setMaxValues(1);

    const tierOptions = [
        new StringSelectMenuOptionBuilder().setLabel('BASIC').setValue('BASIC').setDefault(session.selectedTier === 'BASIC'),
        new StringSelectMenuOptionBuilder().setLabel('PRO').setValue('PRO').setDefault(session.selectedTier === 'PRO'),
        new StringSelectMenuOptionBuilder().setLabel('PREMIUM').setValue('PREMIUM').setDefault(session.selectedTier === 'PREMIUM'),
    ];

    if (isCallerCeo) {
        tierOptions.push(
            new StringSelectMenuOptionBuilder().setLabel('ADMIN (Full Administrator)').setValue('ADMIN').setDefault(session.selectedTier === 'ADMIN')
        );
    }

    const tierSelect = new StringSelectMenuBuilder()
        .setCustomId('manage_tier_select')
        .setPlaceholder('Select Plan')
        .addOptions(tierOptions);

    const durationSelect = new StringSelectMenuBuilder()
        .setCustomId('manage_duration_select')
        .setPlaceholder('Select Duration')
        .addOptions([
            new StringSelectMenuOptionBuilder().setLabel('1 Day').setValue('1').setDefault(session.selectedDuration === 1),
            new StringSelectMenuOptionBuilder().setLabel('7 Days').setValue('7').setDefault(session.selectedDuration === 7),
            new StringSelectMenuOptionBuilder().setLabel('30 Days').setValue('30').setDefault(session.selectedDuration === 30),
            new StringSelectMenuOptionBuilder().setLabel('90 Days').setValue('90').setDefault(session.selectedDuration === 90),
            new StringSelectMenuOptionBuilder().setLabel('180 Days').setValue('180').setDefault(session.selectedDuration === 180),
            new StringSelectMenuOptionBuilder().setLabel('365 Days').setValue('365').setDefault(session.selectedDuration === 365),
            new StringSelectMenuOptionBuilder().setLabel('Permanent (Lifetime)').setValue('LIFETIME').setDefault(session.selectedDuration === 'LIFETIME'),
        ]);

    const hasUser = !!session.targetUserId;
    let isModifiable = hasUser && !isTargetCeo;

    if (isTargetAdmin && !isCallerCeo) {
        isModifiable = false;
    }

    const grantButton = new ButtonBuilder()
        .setCustomId('manage_btn_grant')
        .setLabel('Assign Membership')
        .setStyle(ButtonStyle.Success)
        .setDisabled(!isModifiable);

    const changeButton = new ButtonBuilder()
        .setCustomId('manage_btn_change')
        .setLabel('Change Plan')
        .setStyle(ButtonStyle.Primary)
        .setDisabled(!isModifiable);

    const isExtendable = isModifiable && !isTargetAdmin && !targetMembership?.isLifetime && targetMembership?.membershipType !== 'FREE';

    const extendButton = new ButtonBuilder()
        .setCustomId('manage_btn_extend')
        .setLabel('Extend Duration')
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(!isExtendable);

    const cancelButton = new ButtonBuilder()
        .setCustomId('manage_btn_cancel')
        .setLabel(isTargetAdmin ? 'Revoke Admin' : 'Cancel Membership')
        .setStyle(ButtonStyle.Danger)
        .setDisabled(!isModifiable);

    const customDaysButton = new ButtonBuilder()
        .setCustomId('manage_btn_custom_days')
        .setLabel('Custom Days')
        .setStyle(ButtonStyle.Primary)
        .setDisabled(!isModifiable || isTargetAdmin);

    const infoButton = new ButtonBuilder()
        .setCustomId('manage_btn_info')
        .setLabel('User Info')
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(!hasUser);

    const listButton = new ButtonBuilder()
        .setCustomId('manage_btn_list')
        .setLabel('List Memberships')
        .setStyle(ButtonStyle.Secondary);

    return [
        new ActionRowBuilder<UserSelectMenuBuilder>().addComponents(userSelect),
        new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(tierSelect),
        new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(durationSelect),
        new ActionRowBuilder<ButtonBuilder>().addComponents(grantButton, changeButton, extendButton, cancelButton),
        new ActionRowBuilder<ButtonBuilder>().addComponents(customDaysButton, infoButton, listButton),
    ];
}

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    if (!MembershipService.hasAdminAccess(interaction.user.id)) {
        await interaction.editReply({
            embeds: [errorEmbed('Permission Error', 'You must have administrator (ADMIN) or founder (CEO) access to use this command.')],
        });
        return;
    }

    const session: ManagementSession = {
        mode: 'PANEL',
        selectedTier: 'PRO',
        selectedDuration: 30,
        listPage: 1,
        timestamp: Date.now(),
    };

    managementSessions.set(interaction.user.id, session);

    await interaction.editReply({
        embeds: [buildManagementEmbed(session, interaction.user.id)],
        components: buildManagementComponents(session, interaction.user.id),
    });
}
