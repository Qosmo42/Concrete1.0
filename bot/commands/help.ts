import {
    SlashCommandBuilder,
    ChatInputCommandInteraction,
    EmbedBuilder,
    MessageFlags,
} from 'discord.js';
import { VERSION } from '../config.js';
import { ICONS } from '../utils/icons.js';

export const data = new SlashCommandBuilder()
    .setName('help')
    .setDescription('Displays bot commands and system documentation.');

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const embed = new EmbedBuilder()
        .setColor(0x5865F2)
        .setAuthor({ name: 'AegisVM User Guide', iconURL: ICONS.help })
        .setDescription('Security bot protecting Lua and Luau scripts with advanced Virtual Machine (VM) obfuscation.')
        .addFields(
            {
                name: 'Core Commands',
                value: [
                    '`/protect [file]` - Opens the advanced obfuscator control panel (`.lua` or `.txt`).',
                    '`/membership` - Displays your current membership plan and features.',
                    '`/status` - Shows bot performance and API statistics.',
                    '`/manage-membership` - Administrator management panel (Admins only).',
                ].join('\n'),
                inline: false,
            },
            {
                name: 'Membership Tiers & Permissions',
                value: [
                    '**FREE** - AST Obfuscation, Name Obfuscation, Polymorphic Seed, Watermark.',
                    '**BASIC** - FREE + String Encryption and Control Flow Obfuscation.',
                    '**PRO** - BASIC + Stack VM (1-2x Nesting) and Security Defenses.',
                    '**PREMIUM / ADMIN** - All features, Register VM and 3x Nesting.',
                ].join('\n'),
                inline: false,
            },
            {
                name: 'How to Use',
                value: [
                    '1. Upload your `.lua` or `.txt` script using `/protect`.',
                    '2. Configure protection settings in the interactive panel.',
                    '3. Click **Start Protection**; protected files will be sent via Direct Message.',
                ].join('\n'),
                inline: false,
            }
        )
        .setFooter({ text: `AegisVM v${VERSION}`, iconURL: ICONS.shield })
        .setTimestamp();

    await interaction.editReply({ embeds: [embed] });
}
