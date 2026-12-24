const config = require("../../../config");
const { isValidId } = require("../../utils/discord");
const { t, bilingualKey } = require("../../utils/i18n");
const {
    IGNORED_INTERACTION_CODES,
    safeRespond,
    resolveMember,
} = require("../../utils/interaction");
const { buildVerifiedButton } = require("../../components/buttons");

async function handleVerifyMember(interaction) {
    if (!isValidId(config.memberRoleId)) {
        return safeRespond(interaction, {
            content: "Configuration `memberRoleId` is not set properly.",
            ephemeral: true,
        });
    }

    let roleAdded = false;
    let member = null;

    try {
        member = await resolveMember(interaction);

        // Already verified: return explicit error immediately (single-step reply stops spinner instantly)
        if (member.roles.cache.has(config.memberRoleId)) {
            await interaction.reply({
                content: t("en", "verify.alreadyVerified"),
                components: [buildVerifiedButton("verify_already_done")],
                ephemeral: true,
            });
            return;
        }

        await member.roles.add(config.memberRoleId);
        roleAdded = true;

        // Single-step reply stops the button spinner at the exact moment confirmation appears
        await interaction.reply({
            content: bilingualKey("verify.success"),
            components: [buildVerifiedButton("verify_done")],
            ephemeral: true,
        });

        console.log(`[VERIFY] ${interaction.user.tag} verified`);
    } catch (error) {
        // Rollback role if reply failed (e.g. 10062 timeout on bad network) so role & UI stay 100% consistent
        if (roleAdded && member) {
            await member.roles
                .remove(config.memberRoleId)
                .catch((rollbackErr) => {
                    console.error(
                        `[VERIFY] Rollback failed for ${interaction.user.tag}:`,
                        rollbackErr.message,
                    );
                });
            console.warn(
                `[VERIFY] Rolled back role for ${interaction.user.tag} due to error.`,
            );
        }

        if (!IGNORED_INTERACTION_CODES.has(error.code)) {
            console.error(
                `[VERIFY] Failed to verify ${interaction.user.tag}:`,
                error,
            );
            const reason =
                error.code === 50013
                    ? "Bot is missing Manage Roles permission or its role is below the Client role."
                    : "Please try again.";
            await safeRespond(interaction, {
                content: `Verification failed. ${reason}`,
                ephemeral: true,
            });
        } else {
            console.warn(
                `[VERIFY] Dropped expired/duplicate interaction (${error.code}) for ${interaction.user.tag}.`,
            );
        }
    }
}

module.exports = { handleVerifyMember };
