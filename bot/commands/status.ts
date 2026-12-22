import {
    SlashCommandBuilder,
    ChatInputCommandInteraction,
    EmbedBuilder,
    MessageFlags,
} from 'discord.js';
import { MembershipRepository } from '../membership/membershipRepository.js';
import { CEO_IDS, VERSION } from '../config.js';
import { ICONS } from '../utils/icons.js';
import { protectSessions } from './protect.js';

export const data = new SlashCommandBuilder()
    .setName('status')
    .setDescription('Displays bot status and performance statistics.');

const startTime = Date.now();

export let totalOperations = 0;
export function incrementOperationCount(): void {
    totalOperations++;
}

function formatDuration(ms: number): string {
    const seconds = Math.floor(ms / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);

    if (days > 0) return `${days}d, ${hours % 24}h, ${minutes % 60}m`;
    if (hours > 0) return `${hours}h, ${minutes % 60}m`;
    if (minutes > 0) return `${minutes}m, ${seconds % 60}s`;
    return `${seconds}s`;
}

function formatMemory(): string {
    const usage = process.memoryUsage();
    return `${(usage.heapUsed / 1024 / 1024).toFixed(1)} MB / ${(usage.heapTotal / 1024 / 1024).toFixed(1)} MB`;
}

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const client = interaction.client;
    const latency = client.ws.ping;
    const uptime = Date.now() - startTime;
    const activeMembers = MembershipRepository.getAllMemberships().filter(m => m.membershipType !== 'FREE').length;
    const activeSessions = protectSessions.size;

    const embed = new EmbedBuilder()
        .setColor(latency < 100 ? 0x57F287 : latency < 250 ? 0xFEE75C : 0xED4245)
        .setAuthor({ name: 'Bot Status Report', iconURL: ICONS.status })
        .setThumbnail(client.user?.displayAvatarURL() ?? null)
        .addFields(
            {
                name: 'General',
                value: [
                    `Version:         v${VERSION}`,
                    `Uptime:          ${formatDuration(uptime)}`,
                    `Bot Name:        ${client.user?.tag ?? 'Unknown'}`,
                ].join('\n'),
                inline: false,
            },
            {
                name: 'Connection',
                value: [
                    `API Latency:     ${latency >= 0 ? `${latency} ms` : 'Measuring...'}`,
                    `Status:          ${latency < 100 ? 'Excellent' : latency < 250 ? 'Normal' : 'Slow'}`,
                ].join('\n'),
                inline: true,
            },
            {
                name: 'Resource Usage',
                value: [
                    `Memory:          ${formatMemory()}`,
                    `Node:            ${process.version}`,
                ].join('\n'),
                inline: true,
            },
            {
                name: 'Memberships',
                value: [
                    `Founders (CEO):  ${CEO_IDS.size}`,
                    `Active Plans:    ${activeMembers}`,
                ].join('\n'),
                inline: true,
            },
            {
                name: 'Operations',
                value: [
                    `Total Obfuscations: ${totalOperations}`,
                    `Active Sessions:    ${activeSessions}`,
                ].join('\n'),
                inline: false,
            }
        )
        .setFooter({ text: `AegisVM v${VERSION}`, iconURL: ICONS.shield })
        .setTimestamp();

    await interaction.editReply({ embeds: [embed] });
}
