const config = require("../../../config");
const { isValidId } = require("../../utils/discord");
const { t, bilingualKey } = require("../../utils/i18n");
const {
    IGNORED_INTERACTION_CODES,
    safeRespond,
    resolveMember,
} = require("../../utils/interaction");
const { buildLanguageRow } = require("../../components/buttons");

const LANGUAGE_MENU_TEXT = `🌐 **Choose Language**\n\n${bilingualKey("language.menuHint")}`;

const VERIFY_FIRST_TEXT = `${t("id", "verify.verifyFirst")}\n${t("en", "verify.verifyFirst")}`;

async function handleOpenLanguageMenu(interaction) {
    try {
        // Live role IDs straight from Discord's interaction payload (0ms extra REST delay)
        const member = await resolveMember(interaction);

        if (
            isValidId(config.memberRoleId) &&
            !member.roles.cache.has(config.memberRoleId)
        ) {
            await interaction.reply({
                content: VERIFY_FIRST_TEXT,
                ephemeral: true,
            });
            return;
        }

        const hasId =
            isValidId(config.idRoleId) &&
            member.roles.cache.has(config.idRoleId);
        const hasEn =
            isValidId(config.enRoleId) &&
            member.roles.cache.has(config.enRoleId);

        await interaction.reply({
            content: LANGUAGE_MENU_TEXT,
            components: [buildLanguageRow({ hasId, hasEn })],
            ephemeral: true,
        });
    } catch (error) {
        if (!IGNORED_INTERACTION_CODES.has(error.code)) {
            console.error(
                `[LANG] Failed to open language menu for ${interaction.user.tag}:`,
                error,
            );
            await safeRespond(interaction, {
                content: "Failed to load language options. Please try again.",
                ephemeral: true,
            });
        }
    }
}

async function handleLanguageSelect(interaction, lang) {
    const targetRoleId = lang === "id" ? config.idRoleId : config.enRoleId;
    const label = lang === "id" ? "INDONESIAN" : "ENGLISH";

    if (!isValidId(targetRoleId)) {
        return safeRespond(interaction, {
            content: `Language role for **${lang.toUpperCase()}** is not configured yet in \`config.js\`.`,
            ephemeral: true,
        });
    }

    let member = null;
    let mutated = false;
    let previouslyHad = false;

    try {
        member = await resolveMember(interaction);

        if (
            isValidId(config.memberRoleId) &&
            !member.roles.cache.has(config.memberRoleId)
        ) {
            await interaction.reply({
                content: VERIFY_FIRST_TEXT,
                ephemeral: true,
            });
            return;
        }

        let hasId =
            isValidId(config.idRoleId) &&
            member.roles.cache.has(config.idRoleId);
        let hasEn =
            isValidId(config.enRoleId) &&
            member.roles.cache.has(config.enRoleId);

        previouslyHad = lang === "id" ? hasId : hasEn;
        if (previouslyHad) {
            await member.roles.remove(targetRoleId);
        } else {
            await member.roles.add(targetRoleId);
        }
        mutated = true;

        // Explicitly flip state so button color never depends on stale roles.cache
        if (lang === "id") {
            hasId = !previouslyHad;
        } else {
            hasEn = !previouslyHad;
        }

        const actionText = previouslyHad
            ? `❌ **${label}** removed / dinonaktifkan.`
            : `✅ **${label}** enabled / diaktifkan.`;

        // Single-step update(): stops button spinner AND updates text + button color in the exact same instant
        await interaction.update({
            content: `${actionText}\n\n${LANGUAGE_MENU_TEXT}`,
            components: [buildLanguageRow({ hasId, hasEn })],
        });

        console.log(
            `[LANG] ${interaction.user.tag} ${previouslyHad ? "removed" : "added"} ${lang.toUpperCase()}`,
        );
    } catch (error) {
        // Rollback role change if update() failed (e.g. 10062 timeout) so role & button color always match
        if (mutated && member) {
            const rollback = previouslyHad
                ? member.roles.add(targetRoleId)
                : member.roles.remove(targetRoleId);
            await rollback.catch((rollbackErr) => {
                console.error(
                    `[LANG] Rollback failed for ${interaction.user.tag}:`,
                    rollbackErr.message,
                );
            });
            console.warn(
                `[LANG] Rolled back ${lang.toUpperCase()} role for ${interaction.user.tag} due to error.`,
            );
        }

        if (!IGNORED_INTERACTION_CODES.has(error.code)) {
            console.error(
                `[LANG] Failed to toggle ${lang.toUpperCase()} role for ${interaction.user.tag}:`,
                error,
            );
            await safeRespond(interaction, {
                content: "Failed to update language role. Please try again.",
                ephemeral: true,
            });
        } else {
            console.warn(
                `[LANG] Dropped expired/duplicate interaction (${error.code}) for ${interaction.user.tag}.`,
            );
        }
    }
}

module.exports = {
    handleOpenLanguageMenu,
    handleLanguageSelect,
};
