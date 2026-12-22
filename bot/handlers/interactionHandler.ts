import {
    Interaction,
    StringSelectMenuInteraction,
    UserSelectMenuInteraction,
    ButtonInteraction,
    ModalSubmitInteraction,
    ModalBuilder,
    TextInputBuilder,
    TextInputStyle,
    ActionRowBuilder,
    AttachmentBuilder,
    MessageFlags,
} from 'discord.js';
import {
    protectSessions,
    buildPanelComponents,
    buildPanelEmbed,
    getDefaultSettings,
    type ProtectSession,
} from '../commands/protect.js';
import {
    managementSessions,
    buildManagementEmbed,
    buildManagementComponents,
} from '../commands/manage-membership.js';
import { incrementOperationCount } from '../commands/status.js';
import { protectCode } from '../core/obfuscator.js';
import { resultEmbed, errorEmbed, infoEmbed, warningEmbed, successEmbed } from '../utils/embed.js';
import { logger } from '../utils/logger.js';
import { MembershipService } from '../membership/membershipService.js';
import { validateSettingsPermissions, getFeatureList } from '../membership/permissionService.js';
import { formatDateUTC } from '../membership/membershipNotifier.js';
import { MembershipTier } from '../membership/types.js';

export async function handleInteraction(interaction: Interaction): Promise<void> {
    if (interaction.isUserSelectMenu()) {
        await handleUserSelectMenu(interaction);
    } else if (interaction.isStringSelectMenu()) {
        await handleStringSelectMenu(interaction);
    } else if (interaction.isButton()) {
        await handleButton(interaction);
    } else if (interaction.isModalSubmit()) {
        await handleModalSubmit(interaction);
    }
}

async function getProtectSession(interaction: StringSelectMenuInteraction | ButtonInteraction): Promise<ProtectSession | null> {
    const session = protectSessions.get(interaction.user.id);
    if (!session) {
        await interaction.reply({
            embeds: [errorEmbed('Session Expired', 'Your session has expired. Please run `/protect` again.')],
            flags: MessageFlags.Ephemeral,
        });
        return null;
    }
    return session;
}

async function updateProtectPanel(
    interaction: StringSelectMenuInteraction | ButtonInteraction,
    session: ProtectSession
): Promise<void> {
    const liveMembership = MembershipService.getMembership(interaction.user.id);
    session.tier = liveMembership.membershipType;

    await interaction.update({
        embeds: [buildPanelEmbed(session.fileName, session.fileSize, session.code.length, session.options, session.tier)],
        components: buildPanelComponents(session.options, session.tier),
    });
}

async function handleUserSelectMenu(interaction: UserSelectMenuInteraction): Promise<void> {
    if (interaction.customId === 'manage_user_select') {
        if (!MembershipService.hasAdminAccess(interaction.user.id)) {
            await interaction.reply({
                embeds: [errorEmbed('Permission Error', 'You must have administrator privileges to perform this action.')],
                flags: MessageFlags.Ephemeral,
            });
            return;
        }

        const selectedId = interaction.values[0];

        try {
            const targetUser = await interaction.client.users.fetch(selectedId);
            if (targetUser.bot) {
                await interaction.reply({
                    embeds: [errorEmbed('Invalid User', 'Memberships cannot be assigned to bot accounts.')],
                    flags: MessageFlags.Ephemeral,
                });
                return;
            }
        } catch {
        }

        let session = managementSessions.get(interaction.user.id);
        if (!session) {
            session = { mode: 'PANEL', selectedTier: 'PRO', selectedDuration: 30, listPage: 1, timestamp: Date.now() };
            managementSessions.set(interaction.user.id, session);
        }

        session.targetUserId = selectedId;
        session.pendingConfirmation = undefined;
        session.mode = 'PANEL';

        await interaction.update({
            embeds: [buildManagementEmbed(session, interaction.user.id)],
            components: buildManagementComponents(session, interaction.user.id),
        });
    }
}

async function handleModalSubmit(interaction: ModalSubmitInteraction): Promise<void> {
    if (interaction.customId === 'manage_modal_custom_days') {
        if (!MembershipService.hasAdminAccess(interaction.user.id)) {
            await interaction.reply({
                embeds: [errorEmbed('Permission Error', 'You must have administrator privileges to perform this action.')],
                flags: MessageFlags.Ephemeral,
            });
            return;
        }

        const rawVal = interaction.fields.getTextInputValue('input_days').trim();
        const parsed = parseInt(rawVal, 10);

        if (isNaN(parsed) || parsed <= 0) {
            await interaction.reply({
                embeds: [errorEmbed('Invalid Duration', 'Please enter a valid positive number of days (e.g., 45).')],
                flags: MessageFlags.Ephemeral,
            });
            return;
        }

        let session = managementSessions.get(interaction.user.id);
        if (!session) {
            session = { mode: 'PANEL', selectedTier: 'PRO', selectedDuration: parsed, listPage: 1, timestamp: Date.now() };
            managementSessions.set(interaction.user.id, session);
        } else {
            session.selectedDuration = parsed;
        }

        if (interaction.isFromMessage()) {
            await interaction.update({
                embeds: [buildManagementEmbed(session, interaction.user.id)],
                components: buildManagementComponents(session, interaction.user.id),
            });
        } else {
            await (interaction as any).update({
                embeds: [buildManagementEmbed(session, interaction.user.id)],
                components: buildManagementComponents(session, interaction.user.id),
            });
        }
    }
}

async function handleStringSelectMenu(interaction: StringSelectMenuInteraction): Promise<void> {
    if (interaction.customId.startsWith('manage_')) {
        if (!MembershipService.hasAdminAccess(interaction.user.id)) {
            await interaction.reply({
                embeds: [errorEmbed('Permission Error', 'You must have administrator privileges to perform this action.')],
                flags: MessageFlags.Ephemeral,
            });
            return;
        }

        let session = managementSessions.get(interaction.user.id);
        if (!session) {
            session = { mode: 'PANEL', selectedTier: 'PRO', selectedDuration: 30, listPage: 1, timestamp: Date.now() };
            managementSessions.set(interaction.user.id, session);
        }

        if (interaction.customId === 'manage_tier_select') {
            const selectedTier = interaction.values[0] as MembershipTier;
            if (selectedTier === 'ADMIN' && !MembershipService.isCeo(interaction.user.id)) {
                await interaction.reply({
                    embeds: [errorEmbed('Permission Error', 'ADMIN role can only be granted by the Founder (CEO).')],
                    flags: MessageFlags.Ephemeral,
                });
                return;
            }
            session.selectedTier = selectedTier;
        } else if (interaction.customId === 'manage_duration_select') {
            const val = interaction.values[0];
            session.selectedDuration = val === 'LIFETIME' ? 'LIFETIME' : parseInt(val, 10);
        }

        await interaction.update({
            embeds: [buildManagementEmbed(session, interaction.user.id)],
            components: buildManagementComponents(session, interaction.user.id),
        });
        return;
    }

    const session = await getProtectSession(interaction);
    if (!session) return;

    const liveMembership = MembershipService.getMembership(interaction.user.id);
    const tier = liveMembership.membershipType;
    session.tier = tier;

    switch (interaction.customId) {
        case 'vm_select': {
            const selected = interaction.values[0] as 'none' | 'stack' | 'register';
            const candidate = { ...session.options, vmArchitecture: selected };
            const check = validateSettingsPermissions(candidate, tier);

            if (!check.valid) {
                await interaction.reply({
                    embeds: [errorEmbed('Insufficient Permissions', `${check.errorMessage}`)],
                    flags: MessageFlags.Ephemeral,
                });
                return;
            }

            session.options.vmArchitecture = selected;
            if (selected === 'none') {
                session.options.nestingLayers = 1;
                session.options.polymorphic = false;
            }
            if (selected === 'register') {
                session.options.nestingLayers = 1;
            }
            break;
        }
        case 'level_select': {
            session.options.vmLevel = interaction.values[0] as 'debug' | 'normal' | 'max';
            break;
        }
        case 'layers_select': {
            const layers = parseInt(interaction.values[0], 10);
            const candidate = { ...session.options, nestingLayers: layers };
            const check = validateSettingsPermissions(candidate, tier);

            if (!check.valid) {
                await interaction.reply({
                    embeds: [errorEmbed('Insufficient Permissions', `${check.errorMessage}`)],
                    flags: MessageFlags.Ephemeral,
                });
                return;
            }

            session.options.nestingLayers = layers;
            break;
        }
        case 'features_select': {
            const val = interaction.values;
            const nextOptions = {
                ...session.options,
                renameIdentifiers: val.includes('rename'),
                encodeStrings: val.includes('strings'),
                scrambleControlFlow: val.includes('controlflow'),
                polymorphic: val.includes('polymorphic'),
                watermark: val.includes('watermark'),
                antiTamper: val.includes('tamper'),
                antiDebug: val.includes('debug'),
                opaquePredicates: val.includes('opaque'),
            };

            const check = validateSettingsPermissions(nextOptions, tier);
            if (!check.valid) {
                await interaction.reply({
                    embeds: [errorEmbed('Insufficient Permissions', `${check.errorMessage}`)],
                    flags: MessageFlags.Ephemeral,
                });
                return;
            }

            session.options = nextOptions;
            break;
        }
    }

    await updateProtectPanel(interaction, session);
}

async function handleButton(interaction: ButtonInteraction): Promise<void> {
    const customId = interaction.customId;

    if (customId.startsWith('manage_')) {
        await handleManagementButton(interaction);
        return;
    }

    const session = await getProtectSession(interaction);
    if (!session) return;

    switch (customId) {
        case 'protect_reset': {
            const liveMembership = MembershipService.getMembership(interaction.user.id);
            session.tier = liveMembership.membershipType;
            session.options = getDefaultSettings(session.tier);
            await updateProtectPanel(interaction, session);
            break;
        }
        case 'protect_start':
            await startProtection(interaction, session);
            break;
    }
}

async function handleManagementButton(interaction: ButtonInteraction): Promise<void> {
    if (!MembershipService.hasAdminAccess(interaction.user.id)) {
        await interaction.reply({
            embeds: [errorEmbed('Permission Error', 'You must have administrator privileges to perform this action.')],
            flags: MessageFlags.Ephemeral,
        });
        return;
    }

    let session = managementSessions.get(interaction.user.id);
    if (!session) {
        session = { mode: 'PANEL', selectedTier: 'PRO', selectedDuration: 30, listPage: 1, timestamp: Date.now() };
        managementSessions.set(interaction.user.id, session);
    }

    const adminId = interaction.user.id;
    const isCallerCeo = MembershipService.isCeo(adminId);
    const customId = interaction.customId;

    if (customId === 'manage_btn_custom_days') {
        const modal = new ModalBuilder()
            .setCustomId('manage_modal_custom_days')
            .setTitle('Set Custom Membership Duration');

        const input = new TextInputBuilder()
            .setCustomId('input_days')
            .setLabel('Number of Days (e.g. 45, 60, 120)')
            .setStyle(TextInputStyle.Short)
            .setPlaceholder('Enter number of days...')
            .setRequired(true)
            .setMinLength(1)
            .setMaxLength(5);

        const row = new ActionRowBuilder<TextInputBuilder>().addComponents(input);
        modal.addComponents(row);

        await interaction.showModal(modal);
        return;
    }

    if (customId === 'manage_btn_list') {
        session.mode = 'LIST';
        session.listPage = 1;
        await interaction.update({
            embeds: [buildManagementEmbed(session, adminId)],
            components: buildManagementComponents(session, adminId),
        });
        return;
    }

    if (customId === 'manage_list_prev') {
        session.listPage = Math.max(1, session.listPage - 1);
        await interaction.update({
            embeds: [buildManagementEmbed(session, adminId)],
            components: buildManagementComponents(session, adminId),
        });
        return;
    }

    if (customId === 'manage_list_next') {
        session.listPage++;
        await interaction.update({
            embeds: [buildManagementEmbed(session, adminId)],
            components: buildManagementComponents(session, adminId),
        });
        return;
    }

    if (customId === 'manage_list_back') {
        session.mode = 'PANEL';
        await interaction.update({
            embeds: [buildManagementEmbed(session, adminId)],
            components: buildManagementComponents(session, adminId),
        });
        return;
    }

    if (!session.targetUserId) {
        await interaction.reply({
            embeds: [errorEmbed('Missing Selection', 'Please select a user first before performing this action.')],
            flags: MessageFlags.Ephemeral,
        });
        return;
    }

    const targetId = session.targetUserId;
    const isTargetCeo = MembershipService.isCeo(targetId);
    const targetMembership = MembershipService.getMembership(targetId);
    const isTargetAdmin = targetMembership.membershipType === 'ADMIN';

    try {
        const targetUser = await interaction.client.users.fetch(targetId);
        if (targetUser.bot) {
            await interaction.reply({
                embeds: [errorEmbed('Invalid User', 'Memberships cannot be assigned to bot accounts.')],
                flags: MessageFlags.Ephemeral,
            });
            return;
        }
    } catch {
    }

    if (isTargetCeo && customId !== 'manage_btn_info') {
        await interaction.reply({
            embeds: [errorEmbed('Action Blocked', 'Founder (CEO) accounts cannot be modified or revoked.')],
            flags: MessageFlags.Ephemeral,
        });
        return;
    }

    if (isTargetAdmin && !isCallerCeo && customId !== 'manage_btn_info') {
        await interaction.reply({
            embeds: [errorEmbed('Permission Error', 'Administrator accounts can only be modified or revoked by the Founder (CEO).')],
            flags: MessageFlags.Ephemeral,
        });
        return;
    }

    try {
        switch (customId) {
            case 'manage_btn_grant': {
                const updated = MembershipService.grantMembership(
                    adminId,
                    targetId,
                    session.selectedTier,
                    session.selectedDuration
                );
                await interaction.update({
                    embeds: [buildManagementEmbed(session, adminId)],
                    components: buildManagementComponents(session, adminId),
                });
                await interaction.followUp({
                    embeds: [successEmbed('Membership Granted', `Assigned **${updated.membershipType}** plan to <@${targetId}>.`)],
                    flags: MessageFlags.Ephemeral,
                });
                break;
            }
            case 'manage_btn_change': {
                const updated = MembershipService.changeMembership(
                    adminId,
                    targetId,
                    session.selectedTier,
                    session.selectedDuration
                );
                await interaction.update({
                    embeds: [buildManagementEmbed(session, adminId)],
                    components: buildManagementComponents(session, adminId),
                });
                await interaction.followUp({
                    embeds: [successEmbed('Plan Changed', `Updated <@${targetId}>'s plan to **${updated.membershipType}**.`)],
                    flags: MessageFlags.Ephemeral,
                });
                break;
            }
            case 'manage_btn_extend': {
                if (session.selectedDuration === 'LIFETIME') {
                    await interaction.reply({
                        embeds: [errorEmbed('Invalid Duration', 'Please select a specific number of days to extend.')],
                        flags: MessageFlags.Ephemeral,
                    });
                    return;
                }
                MembershipService.extendMembership(adminId, targetId, session.selectedDuration);
                await interaction.update({
                    embeds: [buildManagementEmbed(session, adminId)],
                    components: buildManagementComponents(session, adminId),
                });
                await interaction.followUp({
                    embeds: [successEmbed('Duration Extended', `Extended <@${targetId}>'s membership by +${session.selectedDuration} days.`)],
                    flags: MessageFlags.Ephemeral,
                });
                break;
            }
            case 'manage_btn_cancel': {
                session.pendingConfirmation = 'CANCEL';
                await interaction.update({
                    embeds: [buildManagementEmbed(session, adminId)],
                    components: buildManagementComponents(session, adminId),
                });
                break;
            }
            case 'manage_cancel_confirm': {
                MembershipService.cancelMembership(adminId, targetId);
                session.pendingConfirmation = undefined;
                await interaction.update({
                    embeds: [buildManagementEmbed(session, adminId)],
                    components: buildManagementComponents(session, adminId),
                });
                await interaction.followUp({
                    embeds: [successEmbed('Membership Cancelled', `Revoked all permissions for <@${targetId}> (downgraded to FREE).`)],
                    flags: MessageFlags.Ephemeral,
                });
                break;
            }
            case 'manage_cancel_abort': {
                session.pendingConfirmation = undefined;
                await interaction.update({
                    embeds: [buildManagementEmbed(session, adminId)],
                    components: buildManagementComponents(session, adminId),
                });
                break;
            }
            case 'manage_btn_info': {
                const membership = MembershipService.getMembership(targetId);
                const { available, locked } = getFeatureList(membership.membershipType);
                const expiresStr = (membership.isLifetime || membership.membershipType === 'ADMIN')
                    ? 'Permanent (Lifetime)'
                    : membership.expiresAt ? formatDateUTC(membership.expiresAt) : '-';
                const roleTag = isTargetCeo ? ' [CEO]' : isTargetAdmin ? ' [Admin]' : '';

                const info = [
                    `**User:** <@${targetId}>`,
                    `**Plan / Role:** **${membership.membershipType}${roleTag}**`,
                    `**Start Date:** ${formatDateUTC(membership.startDate)}`,
                    `**Expiration:** ${expiresStr}`,
                    '',
                    '**Available Features:**',
                    available.map(f => `[+] ${f}`).join('\n') || 'None',
                    '',
                    '**Locked Features:**',
                    locked.map(f => `[-] ${f}`).join('\n') || 'None',
                ].join('\n');

                await interaction.reply({
                    embeds: [infoEmbed(`Membership Details - ${targetId}`, info)],
                    flags: MessageFlags.Ephemeral,
                });
                break;
            }
        }
    } catch (err: any) {
        await interaction.reply({
            embeds: [errorEmbed('Operation Error', err.message || 'An error occurred.')],
            flags: MessageFlags.Ephemeral,
        });
    }
}

async function startProtection(interaction: ButtonInteraction, session: ProtectSession): Promise<void> {
    const { options } = session;

    const liveMembership = MembershipService.getMembership(interaction.user.id);
    const tier = liveMembership.membershipType;
    session.tier = tier;

    const check = validateSettingsPermissions(options, tier);
    if (!check.valid) {
        logger.warn(`[Security Block] ${interaction.user.tag} (${tier}) attempted unauthorized settings: ${check.errorMessage}`);
        await interaction.reply({
            embeds: [errorEmbed('Permission Error', `${check.errorMessage}`)],
            flags: MessageFlags.Ephemeral,
        });
        return;
    }

    const summaryLines = [
        `Plan: ${tier}`,
        `VM Architecture: ${options.vmArchitecture.toUpperCase()}`,
        `Level: ${options.vmLevel.toUpperCase()}`,
        options.vmArchitecture === 'stack' ? `Layers: ${options.nestingLayers}x` : null,
        `Name Obfuscation: ${options.renameIdentifiers ? 'ON' : 'OFF'}`,
        `String Encryption: ${options.encodeStrings ? 'ON' : 'OFF'}`,
        `Control Flow: ${options.scrambleControlFlow ? 'ON' : 'OFF'}`,
        `Polymorphic Seed: ${options.polymorphic ? 'ON' : 'OFF'}`,
        `Watermark: ${options.watermark ? 'ON' : 'OFF'}`,
        `Anti-Tamper: ${options.antiTamper ? 'ON' : 'OFF'}`,
        `Anti-Debug: ${options.antiDebug ? 'ON' : 'OFF'}`,
        `Opaque Predicates: ${options.opaquePredicates ? 'ON' : 'OFF'}`,
    ].filter(Boolean).join('\n');

    await interaction.update({
        embeds: [infoEmbed('Processing...', `Your code is being protected:\n\`\`\`\n${summaryLines}\n\`\`\``)],
        components: [],
    });

    const startTime = Date.now();
    let protectedCode: string;

    try {
        protectedCode = protectCode(session.code, options);
    } catch (e: any) {
        logger.error(`Obfuscation error (${interaction.user.tag}):`, e);
        const errorTitle = e?.kind === 'syntax' ? 'Lua Syntax Error' : 'Processing Error';
        await interaction.editReply({
            embeds: [errorEmbed(errorTitle, `An error occurred while processing your script:\n\`\`\`\n${e.message}\n\`\`\``)],
        });
        protectSessions.delete(interaction.user.id);
        return;
    }

    const durationMs = Date.now() - startTime;
    const inputSize = Buffer.byteLength(session.code, 'utf8');
    const outputSize = Buffer.byteLength(protectedCode, 'utf8');
    const modeDescription = options.vmArchitecture === 'none'
        ? 'AST Obfuscation'
        : options.vmArchitecture === 'stack'
            ? `Stack VM - ${options.vmLevel.toUpperCase()} - ${options.nestingLayers}x Layer`
            : `${options.vmArchitecture.toUpperCase()} VM - ${options.vmLevel.toUpperCase()}`;

    try {
        const baseName = session.fileName.replace(/\.(txt|lua)$/i, '');

        const originalAttachment = new AttachmentBuilder(
            Buffer.from(session.code, 'utf8'),
            { name: `${baseName}_original.lua` }
        );

        const protectedAttachment = new AttachmentBuilder(
            Buffer.from(protectedCode, 'utf8'),
            { name: `${baseName}_protected.lua` }
        );

        await interaction.user.send({
            embeds: [resultEmbed(modeDescription, inputSize, outputSize, durationMs)],
            files: [originalAttachment, protectedAttachment],
        });

        await interaction.editReply({
            embeds: [infoEmbed(
                'Protection Completed',
                [
                    'Your script was successfully protected and sent to your **Direct Messages (DM)**.',
                    '',
                    '```',
                    summaryLines,
                    '```',
                    '',
                    `Processing Time: ${durationMs} ms`,
                    `Size: ${(inputSize / 1024).toFixed(1)} KB -> ${(outputSize / 1024).toFixed(1)} KB (${(outputSize / inputSize).toFixed(2)}x)`,
                ].join('\n')
            )],
        });

        logger.success(`[/protect] ${interaction.user.tag} [${tier}] - ${modeDescription} - ${durationMs}ms`);
        incrementOperationCount();
    } catch {
        logger.warn(`[DM Error] Could not send DM to ${interaction.user.tag}.`);
        await interaction.editReply({
            embeds: [warningEmbed('DM Error', 'Protection succeeded, but files could not be delivered because your DMs are closed.')],
        });
    }

    protectSessions.delete(interaction.user.id);
}
