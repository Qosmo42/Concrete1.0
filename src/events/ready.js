const { Events } = require("discord.js");
const config = require("../utils/config");
const { updateCounter } = require("../utils/updateCounter");

module.exports = {
    name: Events.ClientReady,
    once: true,
    async execute(client) {
        const rssMb = (process.memoryUsage().rss / 1024 / 1024).toFixed(1);
        console.log(
            `[READY] Logged in as ${client.user.tag} | Guilds: ${client.guilds.cache.size} | RSS: ${rssMb} MB`,
        );

        try {
            const targetGuild = config.guildId
                ? client.guilds.cache.get(config.guildId)
                : client.guilds.cache.first();

            if (targetGuild) {
                await updateCounter(targetGuild);
                console.log(
                    `[READY] Initial member counter sync completed for "${targetGuild.name}".`,
                );
            } else {
                console.warn(
                    "[READY] No guild found for initial counter sync.",
                );
            }
        } catch (error) {
            console.error(
                "[READY] Failed initial member counter sync:",
                error.message,
            );
        }
    },
};
