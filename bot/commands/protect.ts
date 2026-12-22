import {
    SlashCommandBuilder,
    ChatInputCommandInteraction,
    ActionRowBuilder,
    StringSelectMenuBuilder,
    StringSelectMenuOptionBuilder,
    ButtonBuilder,
    ButtonStyle,
    EmbedBuilder,
    MessageFlags,
} from 'discord.js';
import { MembershipService } from '../membership/membershipService.js';
import { MembershipTier } from '../membership/types.js';
import { getTierPermissions } from '../membership/permissionService.js';
import { MAX_FILE_SIZE, MAX_CODE_LENGTH, VERSION } from '../config.js';
import { type ProtectionOptions } from '../core/obfuscator.js';
import { errorEmbed } from '../utils/embed.js';
import { ICONS } from '../utils/icons.js';
import { logger } from '../utils/logger.js';

export interface ProtectSession {
    code: string;
    fileName: string;
    fileSize: number;
    options: ProtectionOptions;
    tier: MembershipTier;
    timestamp: number;
}

export const protectSessions = new Map<string, ProtectSession>();

interface Recommendation {
    level: 'info' | 'tip' | 'warning';
    message: string;
}

function getRecommendations(options: ProtectionOptions, tier: MembershipTier): Recommendation[] {
    const recommendations: Recommendation[] = [];
    const noneEnabled = !options.renameIdentifiers && !options.encodeStrings && !options.scrambleControlFlow;

    if (options.vmArchitecture === 'none') {
        if (tier === 'FREE' || tier === 'BASIC') {
            recommendations.push({
                level: 'info',
                message: `[${tier}] plan active. Basic AST protection enabled. Upgrade to PRO or PREMIUM for Virtual Machine protection.`,
            });
        } else {
            recommendations.push({
                level: 'warning',
                message: 'Protection is weaker without a VM. Stack or Register VM is strongly recommended.',
            });
        }
    }

    if (options.vmArchitecture === 'register') {
        recommendations.push({
            level: 'info',
            message: 'Register VM selected. Polymorphic Seed will produce entirely unique bytecode on every build.',
        });
    }

    if (options.vmArchitecture === 'stack' && options.nestingLayers === 1 && (tier === 'PRO' || tier === 'PREMIUM')) {
        recommendations.push({
            level: 'tip',
            message: 'Increasing nesting layers to 2x will significantly boost reverse-engineering difficulty.',
        });
    }

    if (options.nestingLayers === 3) {
        recommendations.push({
            level: 'warning',
            message: '3-layer VM selected. Output size will increase and processing will take longer.',
        });
    }

    if (options.vmArchitecture !== 'none' && options.vmLevel === 'debug') {
        recommendations.push({
            level: 'warning',
            message: 'Debug mode is for development only. Use Normal or Maximum mode for production scripts.',
        });
    }

    if (options.antiTamper) {
        recommendations.push({
            level: 'info',
            message: 'Anti-Tamper active: Script self-destructs if modified.',
        });
    }

    if (options.antiDebug) {
        recommendations.push({
            level: 'info',
            message: 'Anti-Debug active: Enters infinite loop if debugger or hook is detected.',
        });
    }

    if (options.opaquePredicates) {
        recommendations.push({
            level: 'tip',
            message: 'Opaque Predicates active: Fake branching confuses static decompilers.',
        });
    }

    if (noneEnabled) {
        recommendations.push({
            level: 'warning',
            message: 'No core features enabled. At least Name Obfuscation should be active.',
        });
    }

    return recommendations;
}

export function buildPanelEmbed(
    fileName: string,
    fileSize: number,
    codeLength: number,
    options: ProtectionOptions,
    tier: MembershipTier
): EmbedBuilder {
    const recommendations = getRecommendations(options, tier);

    const labels: Record<Recommendation['level'], string> = {
        info: '[Info]',
        tip: '[Tip]',
        warning: '[Warning]',
    };

    const colors: Record<Recommendation['level'], number> = {
        info: 0x5865F2,
        tip: 0x57F287,
        warning: 0xFEE75C,
    };

    let color = 0x5865F2;
    if (recommendations.some(r => r.level === 'warning')) color = colors.warning;
    else if (recommendations.some(r => r.level === 'tip')) color = colors.tip;

    const embed = new EmbedBuilder()
        .setColor(color)
        .setAuthor({ name: `Advanced Protection Control Panel [${tier}]`, iconURL: ICONS.protect })
        .setFooter({ text: `AegisVM v${VERSION} | Plan: ${tier}`, iconURL: ICONS.shield })
        .setTimestamp();

    embed.addFields(
        { name: 'File', value: fileName, inline: true },
        { name: 'Size', value: `${(fileSize / 1024).toFixed(1)} KB`, inline: true },
        { name: 'Characters', value: codeLength.toLocaleString('en-US'), inline: true },
    );

    const vmInfo = options.vmArchitecture === 'none'
        ? 'No VM (AST Obfuscation)'
        : options.vmArchitecture === 'stack'
            ? `Stack VM - ${options.vmLevel.toUpperCase()} - ${options.nestingLayers}x Layer`
            : `Register VM - ${options.vmLevel.toUpperCase()}`;

    const features = [
        `Name Obfuscation: ${options.renameIdentifiers ? 'ON' : 'OFF'}`,
        `String Encryption: ${options.encodeStrings ? 'ON' : 'OFF'}`,
        `Control Flow: ${options.scrambleControlFlow ? 'ON' : 'OFF'}`,
        `Polymorphic Seed: ${options.polymorphic ? 'ON' : 'OFF'}`,
        `Watermark: ${options.watermark ? 'ON' : 'OFF'}`,
        `Anti-Tamper: ${options.antiTamper ? 'ON' : 'OFF'}`,
        `Anti-Debug: ${options.antiDebug ? 'ON' : 'OFF'}`,
        `Opaque Predicates: ${options.opaquePredicates ? 'ON' : 'OFF'}`,
    ].join('\n');

    embed.addFields(
        { name: 'VM Architecture', value: vmInfo, inline: false },
        { name: 'Active Features', value: `\`\`\`\n${features}\n\`\`\``, inline: false },
    );

    if (recommendations.length > 0) {
        const text = recommendations
            .map(r => `${labels[r.level]} ${r.message}`)
            .join('\n\n');
        embed.addFields({ name: 'Recommendations & Notifications', value: text, inline: false });
    }

    embed.setDescription('When ready, click **Start Protection**. The output files will be delivered via Direct Message.');

    return embed;
}

setInterval(() => {
    const cutoff = Date.now() - 15 * 60 * 1000;
    for (const [id, session] of protectSessions) {
        if (session.timestamp < cutoff) protectSessions.delete(id);
    }
}, 5 * 60 * 1000);

export const data = new SlashCommandBuilder()
    .setName('protect')
    .setDescription('Opens the Advanced Lua Obfuscator Control Panel.')
    .addAttachmentOption(opt =>
        opt
            .setName('file')
            .setDescription('.lua or .txt source file')
            .setRequired(true)
    );

export function buildPanelComponents(options: ProtectionOptions, tier: MembershipTier) {
    const perms = getTierPermissions(tier);

    const vmOptions = [
        new StringSelectMenuOptionBuilder()
            .setLabel('No Virtual Machine [AST Obfuscation]')
            .setDescription('AST encryption only, zero VM overhead.')
            .setValue('none')
            .setDefault(options.vmArchitecture === 'none'),
        new StringSelectMenuOptionBuilder()
            .setLabel(perms.stackVm ? 'Stack VM [Standard]' : 'Stack VM [Locked: PRO Required]')
            .setDescription(perms.stackVm ? 'Stack-based virtual machine.' : 'Requires PRO or PREMIUM membership.')
            .setValue('stack')
            .setDefault(options.vmArchitecture === 'stack'),
        new StringSelectMenuOptionBuilder()
            .setLabel(perms.registerVm ? 'Register VM [Maximum Power]' : 'Register VM [Locked: PREMIUM Required]')
            .setDescription(perms.registerVm ? 'Register-based advanced architecture.' : 'Requires PREMIUM membership.')
            .setValue('register')
            .setDefault(options.vmArchitecture === 'register'),
    ];

    const vmMenu = new StringSelectMenuBuilder()
        .setCustomId('vm_select')
        .setPlaceholder('Select Virtual Machine (VM) Architecture')
        .addOptions(vmOptions);

    const levelMenu = new StringSelectMenuBuilder()
        .setCustomId('level_select')
        .setPlaceholder('Select Protection Level')
        .setDisabled(options.vmArchitecture === 'none')
        .addOptions([
            new StringSelectMenuOptionBuilder()
                .setLabel('Debug Mode')
                .setDescription('For development testing only.')
                .setValue('debug')
                .setDefault(options.vmLevel === 'debug'),
            new StringSelectMenuOptionBuilder()
                .setLabel('Normal Mode')
                .setDescription('Balanced, recommended default protection.')
                .setValue('normal')
                .setDefault(options.vmLevel === 'normal'),
            new StringSelectMenuOptionBuilder()
                .setLabel('Maximum Mode [Aggressive]')
                .setDescription('LZMA compression + polymorphic dispatch.')
                .setValue('max')
                .setDefault(options.vmLevel === 'max'),
        ]);

    const layerOptions = [
        new StringSelectMenuOptionBuilder()
            .setLabel('1 Layer [Standard]')
            .setDescription('Single layer VM, fastest execution.')
            .setValue('1')
            .setDefault(options.nestingLayers === 1),
        new StringSelectMenuOptionBuilder()
            .setLabel(perms.maxNesting >= 2 ? '2 Layers [Matryoshka - Deep]' : '2 Layers [Locked: PRO Required]')
            .setDescription(perms.maxNesting >= 2 ? 'VM inside VM. Very hard to analyze.' : 'Requires PRO membership.')
            .setValue('2')
            .setDefault(options.nestingLayers === 2),
        new StringSelectMenuOptionBuilder()
            .setLabel(perms.maxNesting >= 3 ? '3 Layers [Extreme - Irreversible]' : '3 Layers [Locked: PREMIUM Required]')
            .setDescription(perms.maxNesting >= 3 ? '3 nested VM layers.' : 'Requires PREMIUM membership.')
            .setValue('3')
            .setDefault(options.nestingLayers === 3),
    ];

    const layersMenu = new StringSelectMenuBuilder()
        .setCustomId('layers_select')
        .setPlaceholder('VM Nesting Layers (Stack VM Only)')
        .setDisabled(options.vmArchitecture !== 'stack')
        .addOptions(layerOptions);

    const selectedFeatures: string[] = [];
    if (options.renameIdentifiers) selectedFeatures.push('rename');
    if (options.encodeStrings) selectedFeatures.push('strings');
    if (options.scrambleControlFlow) selectedFeatures.push('controlflow');
    if (options.polymorphic) selectedFeatures.push('polymorphic');
    if (options.watermark) selectedFeatures.push('watermark');
    if (options.antiTamper) selectedFeatures.push('tamper');
    if (options.antiDebug) selectedFeatures.push('debug');
    if (options.opaquePredicates) selectedFeatures.push('opaque');

    const featureOptions = [
        new StringSelectMenuOptionBuilder()
            .setLabel('Name Obfuscation')
            .setValue('rename')
            .setDefault(selectedFeatures.includes('rename')),
        new StringSelectMenuOptionBuilder()
            .setLabel(perms.stringEncryption ? 'String Encryption' : 'String Encryption [Locked: BASIC Required]')
            .setValue('strings')
            .setDefault(selectedFeatures.includes('strings')),
        new StringSelectMenuOptionBuilder()
            .setLabel(perms.controlFlow ? 'Control Flow Obfuscation' : 'Control Flow [Locked: BASIC Required]')
            .setValue('controlflow')
            .setDefault(selectedFeatures.includes('controlflow')),
        new StringSelectMenuOptionBuilder()
            .setLabel('Polymorphic Seed')
            .setValue('polymorphic')
            .setDefault(selectedFeatures.includes('polymorphic')),
        new StringSelectMenuOptionBuilder()
            .setLabel('Watermark')
            .setValue('watermark')
            .setDefault(selectedFeatures.includes('watermark')),
        new StringSelectMenuOptionBuilder()
            .setLabel(perms.antiTamper ? 'Anti-Tamper' : 'Anti-Tamper [Locked: PRO Required]')
            .setValue('tamper')
            .setDescription('Script self-destructs if modified')
            .setDefault(selectedFeatures.includes('tamper')),
        new StringSelectMenuOptionBuilder()
            .setLabel(perms.antiDebug ? 'Anti-Debug' : 'Anti-Debug [Locked: PRO Required]')
            .setValue('debug')
            .setDescription('Crashes debuggers and inspection tools')
            .setDefault(selectedFeatures.includes('debug')),
        new StringSelectMenuOptionBuilder()
            .setLabel(perms.opaquePredicates ? 'Opaque Predicates' : 'Opaque Predicates [Locked: PRO Required]')
            .setValue('opaque')
            .setDescription('Fake conditional branching prevents static analysis')
            .setDefault(selectedFeatures.includes('opaque')),
    ];

    const featuresMenu = new StringSelectMenuBuilder()
        .setCustomId('features_select')
        .setPlaceholder('Select Features to Enable')
        .setMinValues(0)
        .setMaxValues(8)
        .addOptions(featureOptions);

    const startButton = new ButtonBuilder()
        .setCustomId('protect_start')
        .setLabel('Start Protection')
        .setStyle(ButtonStyle.Primary);

    const resetButton = new ButtonBuilder()
        .setCustomId('protect_reset')
        .setLabel('Reset Settings')
        .setStyle(ButtonStyle.Secondary);

    return [
        new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(vmMenu),
        new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(levelMenu),
        new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(layersMenu),
        new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(featuresMenu),
        new ActionRowBuilder<ButtonBuilder>().addComponents(startButton, resetButton),
    ];
}

export function getDefaultSettings(tier: MembershipTier): ProtectionOptions {
    const perms = getTierPermissions(tier);

    return {
        vmArchitecture: perms.stackVm ? 'stack' : 'none',
        vmLevel: 'normal',
        renameIdentifiers: true,
        encodeStrings: perms.stringEncryption,
        scrambleControlFlow: perms.controlFlow,
        nestingLayers: 1,
        polymorphic: true,
        watermark: false,
        antiTamper: false,
        antiDebug: false,
        opaquePredicates: false,
    };
}

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
    const userId = interaction.user.id;
    const membership = MembershipService.getMembership(userId);
    const tier = membership.membershipType;

    const attachment = interaction.options.getAttachment('file', true);

    const lowerName = attachment.name.toLowerCase();
    if (!lowerName.endsWith('.txt') && !lowerName.endsWith('.lua')) {
        await interaction.reply({
            embeds: [errorEmbed('Invalid File', 'Only `.lua` and `.txt` files containing Lua source code are accepted.')],
            flags: MessageFlags.Ephemeral,
        });
        return;
    }

    if (attachment.size > MAX_FILE_SIZE) {
        await interaction.reply({
            embeds: [errorEmbed('File Size Exceeded', `Maximum: **512 KB**. Uploaded: **${(attachment.size / 1024).toFixed(1)} KB**`)],
            flags: MessageFlags.Ephemeral,
        });
        return;
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    logger.info(`[/protect] Request received from ${interaction.user.tag} [${tier}] - ${attachment.name} (${(attachment.size / 1024).toFixed(1)} KB)`);

    let source: string;
    try {
        const response = await fetch(attachment.url, { signal: AbortSignal.timeout(10_000) });
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }
        source = await response.text();
    } catch (e) {
        logger.error(`[/protect] Download failed for ${attachment.name}:`, e);
        await interaction.editReply({ embeds: [errorEmbed('Download Error', 'Could not retrieve file from Discord servers. Please try again.')] });
        return;
    }

    if (source.length > MAX_CODE_LENGTH) {
        await interaction.editReply({ embeds: [errorEmbed('Code Length Exceeded', `Maximum: **500,000** characters. Uploaded: **${source.length.toLocaleString('en-US')}** characters`)] });
        return;
    }

    const initialSettings = getDefaultSettings(tier);

    protectSessions.set(userId, {
        code: source,
        fileName: attachment.name,
        fileSize: attachment.size,
        options: initialSettings,
        tier,
        timestamp: Date.now(),
    });

    await interaction.editReply({
        embeds: [buildPanelEmbed(attachment.name, attachment.size, source.length, initialSettings, tier)],
        components: buildPanelComponents(initialSettings, tier),
    });

    logger.info(`[/protect] Control panel opened: ${interaction.user.tag} [${tier}] - ${attachment.name} (${(attachment.size / 1024).toFixed(1)} KB)`);
}
