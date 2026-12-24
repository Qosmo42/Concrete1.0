const { EmbedBuilder } = require("discord.js");

const COLORS = {
    SUCCESS: 0x57f287,
    DANGER: 0xed4245,
    PRIMARY: 0x5865f2,
    INFO: 0x3498db,
};

/**
 * Safely truncates a list of media archive links to fit Discord's 1024-char embed field limit.
 */
function buildMediaLinksField(title, links, maxLength = 980) {
    if (!links.length) return null;

    let value = "";
    let shownCount = 0;

    for (const line of links) {
        const next = value ? `${value}\n${line}` : line;
        if (next.length > maxLength) break;
        value = next;
        shownCount += 1;
    }

    if (shownCount < links.length) {
        value += `\n...and ${links.length - shownCount} more file(s) (see .json)`;
    }

    return {
        name: `${title} (${links.length})`,
        value,
    };
}

function buildMemberEmbed({ color, title, description, member, footerText }) {
    return new EmbedBuilder()
        .setColor(color)
        .setTitle(title)
        .setDescription(description)
        .setThumbnail(member.user.displayAvatarURL({ size: 128 }))
        .setFooter({ text: footerText })
        .setTimestamp();
}

function buildTicketLogEmbed({
    color,
    title,
    fields = [],
    mediaField = null,
    description = null,
}) {
    const embed = new EmbedBuilder()
        .setColor(color)
        .setTitle(title)
        .setTimestamp();

    if (description) {
        embed.setDescription(description);
    }
    if (fields.length > 0) {
        embed.addFields(...fields);
    }
    if (mediaField) {
        embed.addFields(mediaField);
    }

    return embed;
}

module.exports = {
    COLORS,
    buildMediaLinksField,
    buildMemberEmbed,
    buildTicketLogEmbed,
};
