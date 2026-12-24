const { Events } = require("discord.js");
const config = require("../../config");
const { isValidId } = require("../utils/discord");

module.exports = {
    name: Events.GuildMemberUpdate,
    async execute(oldMember, newMember) {
        if (!newMember.guild || !isValidId(config.memberRoleId)) return;

        // Only react when the verified Client role was actually removed
        const hadClient = oldMember.roles?.cache?.has(config.memberRoleId);
        const hasClient = newMember.roles?.cache?.has(config.memberRoleId);
        if (!hadClient || hasClient) return;

        const rolesToRemove = [];
        if (
            isValidId(config.idRoleId) &&
            newMember.roles.cache.has(config.idRoleId)
        ) {
            rolesToRemove.push(config.idRoleId);
        }
        if (
            isValidId(config.enRoleId) &&
            newMember.roles.cache.has(config.enRoleId)
        ) {
            rolesToRemove.push(config.enRoleId);
        }

        if (rolesToRemove.length === 0) return;

        try {
            await newMember.roles.remove(
                rolesToRemove,
                "Verified Client role removed — automatically cleared language role(s)",
            );
            console.log(
                `[VERIFY] Client role removed from ${newMember.user.tag}; cleared ${rolesToRemove.length} language role(s).`,
            );
        } catch (error) {
            if (error.code === 50013) {
                console.error(
                    `[VERIFY] Cannot clear language role(s) for ${newMember.user.tag}: missing Manage Roles permission or bot role is below language roles.`,
                );
            } else {
                console.error(
                    `[VERIFY] Failed to clear language role(s) for ${newMember.user.tag}:`,
                    error.message,
                );
            }
        }
    },
};
