import {
    SlashCommandBuilder,
    ChatInputCommandInteraction,
    EmbedBuilder,
    MessageFlags,
} from 'discord.js';
import { MembershipService } from '../membership/membershipService.js';
import { getFeatureList } from '../membership/permissionService.js';
import { formatDateUTC } from '../membership/membershipNotifier.js';
import { VERSION } from '../config.js';
import { ICONS } from '../utils/icons.js';

export const data = new SlashCommandBuilder()
    .setName('membership')
    .setDescription('Displays your current AegisVM membership status and feature permissions.');

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const userId = interaction.user.id;
    const membership = MembershipService.getMembership(userId);
    const tier = membership.membershipType;

    const embed = new EmbedBuilder()
        .setAuthor({ name: 'AegisVM Membership Status', iconURL: ICONS.membership })
        .setFooter({ text: `AegisVM v${VERSION}`, iconURL: ICONS.shield })
        .setTimestamp();

    switch (tier) {
        case 'ADMIN':
            embed.setColor(0xE67E22);
            break;
        case 'PREMIUM':
            embed.setColor(0xED4245);
            break;
        case 'PRO':
            embed.setColor(0x9B59B6);
            break;
        case 'BASIC':
            embed.setColor(0x3498DB);
            break;
        default:
            embed.setColor(0x95A5A6);
            break;
    }

    let expiresText = '-';
    let remainingText = '-';
    let statusText = '[Active]';

    if (tier === 'ADMIN') {
        statusText = '[Active - Administrator]';
        expiresText = 'Permanent (Administrator)';
        remainingText = 'Permanent';
    } else if (membership.isLifetime) {
        expiresText = 'Permanent (Lifetime)';
        remainingText = 'Permanent';
    } else if (membership.expiresAt) {
        expiresText = formatDateUTC(membership.expiresAt);
        const diffMs = new Date(membership.expiresAt).getTime() - Date.now();
        if (diffMs > 0) {
            const days = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
            remainingText = `${days} days`;
        } else {
            statusText = '[Expired]';
            remainingText = '0 days';
        }
    }

    embed.addFields(
        { name: 'Plan Tier', value: `**${tier}**`, inline: true },
        { name: 'Status', value: statusText, inline: true },
        { name: 'Start Date', value: formatDateUTC(membership.startDate), inline: true },
        { name: 'Expiration Date', value: expiresText, inline: true },
        { name: 'Remaining Time', value: remainingText, inline: true },
        { name: '\u200B', value: '\u200B', inline: true },
    );

    const { available, locked } = getFeatureList(tier);

    const availableText = available.map(f => `[+] ${f}`).join('\n');
    embed.addFields({
        name: 'Available Features',
        value: availableText.length > 0 ? availableText : 'None',
        inline: false,
    });

    if (locked.length > 0) {
        const lockedText = locked.map(f => `[-] ${f}`).join('\n');
        embed.addFields({
            name: 'Locked Features',
            value: lockedText,
            inline: false,
        });
    }

    await interaction.editReply({ embeds: [embed] });
}
