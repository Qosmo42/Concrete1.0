import { EmbedBuilder } from 'discord.js';
import { VERSION } from '../config.js';
import { ICONS } from './icons.js';

const COLOR_INFO = 0x5865F2;
const COLOR_SUCCESS = 0x57F287;
const COLOR_ERROR = 0xED4245;
const COLOR_WARNING = 0xFEE75C;

export function infoEmbed(title: string, description: string): EmbedBuilder {
    return new EmbedBuilder()
        .setColor(COLOR_INFO)
        .setAuthor({ name: title, iconURL: ICONS.info })
        .setDescription(description)
        .setFooter({ text: `AegisVM v${VERSION}`, iconURL: ICONS.shield })
        .setTimestamp();
}

export function successEmbed(title: string, description: string): EmbedBuilder {
    return new EmbedBuilder()
        .setColor(COLOR_SUCCESS)
        .setAuthor({ name: title, iconURL: ICONS.success })
        .setDescription(description)
        .setFooter({ text: `AegisVM v${VERSION}`, iconURL: ICONS.shield })
        .setTimestamp();
}

export function errorEmbed(title: string, description: string): EmbedBuilder {
    return new EmbedBuilder()
        .setColor(COLOR_ERROR)
        .setAuthor({ name: title, iconURL: ICONS.error })
        .setDescription(description)
        .setFooter({ text: `AegisVM v${VERSION}`, iconURL: ICONS.shield })
        .setTimestamp();
}

export function warningEmbed(title: string, description: string): EmbedBuilder {
    return new EmbedBuilder()
        .setColor(COLOR_WARNING)
        .setAuthor({ name: title, iconURL: ICONS.warning })
        .setDescription(description)
        .setFooter({ text: `AegisVM v${VERSION}`, iconURL: ICONS.shield })
        .setTimestamp();
}

export function resultEmbed(
    mode: string,
    inputSize: number,
    outputSize: number,
    durationMs: number
): EmbedBuilder {
    const ratio = outputSize > 0 ? (outputSize / inputSize).toFixed(2) : '?';
    return new EmbedBuilder()
        .setColor(COLOR_SUCCESS)
        .setAuthor({ name: 'Protection Completed', iconURL: ICONS.protect })
        .addFields(
            { name: 'Mode', value: mode, inline: true },
            { name: 'Input Size', value: `${(inputSize / 1024).toFixed(1)} KB`, inline: true },
            { name: 'Output Size', value: `${(outputSize / 1024).toFixed(1)} KB`, inline: true },
            { name: 'Expansion Ratio', value: `${ratio}x`, inline: true },
            { name: 'Duration', value: `${durationMs} ms`, inline: true },
        )
        .setDescription('Protected files are attached below.')
        .setFooter({ text: `AegisVM v${VERSION}`, iconURL: ICONS.shield })
        .setTimestamp();
}
