const config = require("./config");
const { isValidId } = require("./discord");

const DEBOUNCE_MS = 15_000; // 15s debounce to prevent Discord API rate limits
const timers = new Map();
const inFlight = new Set();

/**
 * Updates the locked Voice Channel counter name with debounce.
 * Uses guild.memberCount to remain stateless and low-RAM.
 *
 * @param {import('discord.js').Guild} guild
 */
function updateCounter(guild) {
    if (!guild || !isValidId(config.counterChannelId)) {
        return Promise.resolve();
    }

    // Cancel previous pending update for this guild
    if (timers.has(guild.id)) {
        clearTimeout(timers.get(guild.id));
    }

    return new Promise((resolve) => {
        const timer = setTimeout(async () => {
            timers.delete(guild.id);

            if (inFlight.has(guild.id)) return resolve();
            inFlight.add(guild.id);

            try {
                const channel =
                    guild.channels.cache.get(config.counterChannelId) ||
                    (await guild.channels
                        .fetch(config.counterChannelId)
                        .catch(() => null));

                if (!channel || !channel.isVoiceBased?.()) {
                    console.warn(
                        "[COUNTER] Counter voice channel not found or invalid.",
                    );
                    return resolve();
                }

                const prefix = config.counterPrefix || "👥 Total Member: ";
                const newName = `${prefix}${guild.memberCount}`;

                if (channel.name !== newName) {
                    await channel.setName(newName);
                    console.log(`[COUNTER] Updated to "${newName}"`);
                }
            } catch (error) {
                if (error.code === 50013) {
                    console.error(
                        "[COUNTER] Missing Manage Channels permission on counter voice channel.",
                    );
                } else {
                    console.error(
                        "[COUNTER] Failed to update voice channel name:",
                        error.message,
                    );
                }
            } finally {
                inFlight.delete(guild.id);
            }

            resolve();
        }, DEBOUNCE_MS);

        timers.set(guild.id, timer);
    });
}

module.exports = { updateCounter };
