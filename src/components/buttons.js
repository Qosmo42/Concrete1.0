const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require("discord.js");

function createButton({
    customId,
    label,
    emoji,
    style = ButtonStyle.Primary,
    disabled = false,
}) {
    const button = new ButtonBuilder()
        .setCustomId(customId)
        .setLabel(label)
        .setStyle(style)
        .setDisabled(disabled);

    if (emoji) {
        button.setEmoji(emoji);
    }

    return button;
}

function createButtonRow(...buttons) {
    return new ActionRowBuilder().addComponents(...buttons);
}

function buildVerifiedButton(customId = "verify_done") {
    return createButtonRow(
        createButton({
            customId,
            label: "Verified",
            emoji: "✅",
            style: ButtonStyle.Success,
            disabled: true,
        }),
    );
}

function buildVerifyPanelRows() {
    return [
        createButtonRow(
            createButton({
                customId: "verify_member",
                label: "Verify Me",
                emoji: "✅",
                style: ButtonStyle.Success,
            }),
        ),
        createButtonRow(
            createButton({
                customId: "open_language_menu",
                label: "Choose Language",
                emoji: "🌐",
                style: ButtonStyle.Primary,
            }),
        ),
    ];
}

function buildLanguageRow({ hasId, hasEn }) {
    return createButtonRow(
        createButton({
            customId: "lang_id",
            label: "INDONESIAN",
            emoji: "🇮🇩",
            style: hasId ? ButtonStyle.Success : ButtonStyle.Secondary,
        }),
        createButton({
            customId: "lang_en",
            label: "ENGLISH",
            emoji: "🇬🇧",
            style: hasEn ? ButtonStyle.Success : ButtonStyle.Secondary,
        }),
    );
}

function buildCreateTicketRow() {
    return createButtonRow(
        createButton({
            customId: "create_ticket",
            label: "Create Ticket",
            emoji: "🎫",
            style: ButtonStyle.Primary,
        }),
    );
}

function buildCloseTicketRow() {
    return createButtonRow(
        createButton({
            customId: "close_ticket",
            label: "Close Ticket",
            emoji: "🔒",
            style: ButtonStyle.Danger,
        }),
    );
}

module.exports = {
    createButton,
    createButtonRow,
    buildVerifiedButton,
    buildVerifyPanelRows,
    buildLanguageRow,
    buildCreateTicketRow,
    buildCloseTicketRow,
};
