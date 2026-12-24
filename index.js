require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");
const {
    Client,
    Collection,
    Events,
    GatewayIntentBits,
    Partials,
    Options,
} = require("discord.js");

const token = process.env.DISCORD_TOKEN;
if (!token) {
    console.error("[ERROR] Environment variable DISCORD_TOKEN is not set.");
    process.exit(1);
}

const config = require("./src/utils/config");
const { isValidId } = require("./src/utils/discord");

// Validate config.js IDs on startup so missing/placeholder values are spotted immediately
function validateConfig() {
    if (!config || Object.keys(config).length === 0) {
        return;
    }

    const requiredKeys = [
        "guildId",
        "verifyChannelId",
        "memberRoleId",
        "welcomeChannelId",
        "leaveChannelId",
        "counterChannelId",
        "ticketCategoryId",
        "ticketLogChannelId",
        "ticketMediaLogChannelId",
        "ticketAuditLogChannelId",
        "ticketBackupChatChannelId",
        "ticketBackupMediaChannelId",
        "staffRoleId",
        "idRoleId",
        "enRoleId",
    ];

    const invalid = requiredKeys.filter((key) => !isValidId(config[key]));

    if (invalid.length > 0) {
        console.warn(
            `[CONFIG] Placeholder or invalid ID(s) detected: ${invalid.join(", ")}`,
        );
    } else {
        console.log("[CONFIG] All required Discord IDs validated.");
    }
}

validateConfig();

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMembers,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.GuildMessageReactions,
        GatewayIntentBits.MessageContent,
    ],
    partials: [Partials.Message, Partials.Channel, Partials.Reaction],
    makeCache: Options.cacheWithLimits({
        PresenceManager: 0,
        ThreadManager: 0,
        ReactionManager: 0,
        ReactionUserManager: 0,
        MessageManager: 25,
        GuildMemberManager: {
            maxSize: 100,
            keepOverLimit: (member) => member.id === member.client.user?.id,
        },
        UserManager: {
            maxSize: 100,
            keepOverLimit: (user) => user.id === user.client.user?.id,
        },
    }),
    sweepers: {
        messages: {
            interval: 300, // every 5 minutes
            lifetime: 600, // sweep messages older than 10 minutes
        },
        users: {
            interval: 600, // every 10 minutes
            filter: () => (user) => user.id !== user.client.user?.id,
        },
        guildMembers: {
            interval: 600, // every 10 minutes
            filter: () => (member) => member.id !== member.client.user?.id,
        },
    },
});

client.commands = new Collection();

// Dynamic Command Loader
const commandsPath = path.join(__dirname, "src", "commands");
if (fs.existsSync(commandsPath)) {
    const commandFiles = fs
        .readdirSync(commandsPath)
        .filter((file) => file.endsWith(".js"));

    for (const file of commandFiles) {
        const filePath = path.join(commandsPath, file);
        try {
            const command = require(filePath);
            if ("data" in command && "execute" in command) {
                client.commands.set(command.data.name, command);
                console.log(`[CMD] Loaded: /${command.data.name}`);
            } else {
                console.warn(
                    `[WARN] Command ${file} is missing "data" or "execute".`,
                );
            }
        } catch (error) {
            console.error(`[CMD] Failed to load ${file}:`, error);
        }
    }
} else {
    console.warn("[WARN] Folder src/commands not found.");
}

// Dynamic Event Loader
const eventsPath = path.join(__dirname, "src", "events");
if (fs.existsSync(eventsPath)) {
    const eventFiles = fs
        .readdirSync(eventsPath)
        .filter((file) => file.endsWith(".js"));

    for (const file of eventFiles) {
        const filePath = path.join(eventsPath, file);
        try {
            const event = require(filePath);
            if (!event.name || typeof event.execute !== "function") {
                console.warn(
                    `[WARN] Event ${file} is missing "name" or "execute" function.`,
                );
                continue;
            }

            if (event.once) {
                client.once(event.name, (...args) =>
                    event.execute(...args, client),
                );
            } else {
                client.on(event.name, (...args) =>
                    event.execute(...args, client),
                );
            }
            console.log(
                `[EVT] Loaded: ${event.name}${event.once ? " (once)" : ""}`,
            );
        } catch (error) {
            console.error(`[EVT] Failed to load ${file}:`, error);
        }
    }
} else {
    console.warn("[WARN] Folder src/events not found.");
}

// WebSocket & REST connection monitoring (delay, disconnect, rate limit)
client.on(Events.Error, (error) => {
    console.error("[WS] Client error:", error.message);
});

client.on(Events.ShardDisconnect, (event, shardId) => {
    console.warn(
        `[WS] Shard ${shardId} disconnected (code: ${event.code}, reason: ${event.reason || "none"}).`,
    );
});

client.on(Events.ShardReconnecting, (shardId) => {
    console.warn(`[WS] Shard ${shardId} reconnecting...`);
});

client.on(Events.ShardResume, (shardId, replayed) => {
    console.log(`[WS] Shard ${shardId} resumed (replayed ${replayed} events).`);
});

client.rest.on("rateLimited", (info) => {
    console.warn(
        `[REST] Rate limited on ${info.route} | retry in ${info.timeToReset}ms | global: ${info.global}`,
    );
});

// Unexpected error handlers to prevent silent crashes
process.on("unhandledRejection", (error) => {
    console.error("[ERROR] Unhandled Rejection:", error);
});

process.on("uncaughtException", (error) => {
    console.error("[ERROR] Uncaught Exception:", error);
});

// Graceful shutdown for Docker / Pterodactyl
let shuttingDown = false;
const shutdown = (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[BOT] Received ${signal}, closing Discord connection...`);
    client.destroy();
    process.exit(0);
};

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

client.login(token).catch((error) => {
    console.error("[ERROR] Failed to login to Discord:", error.message);
    process.exit(1);
});
