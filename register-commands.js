require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");
const { REST, Routes } = require("discord.js");
const config = require("./src/utils/config");
const { isValidId } = require("./src/utils/discord");

const token = process.env.DISCORD_TOKEN;
const clientId = config.clientId;
const guildId = config.guildId;

if (!token) {
    console.error("[ERROR] Environment variable DISCORD_TOKEN is not set.");
    process.exit(1);
}

if (!isValidId(clientId)) {
    console.error("[ERROR] clientId is not set properly in config.js.");
    process.exit(1);
}

const commands = [];
const commandsPath = path.join(__dirname, "src", "commands");

if (fs.existsSync(commandsPath)) {
    const commandFiles = fs
        .readdirSync(commandsPath)
        .filter((file) => file.endsWith(".js"));

    for (const file of commandFiles) {
        const filePath = path.join(commandsPath, file);
        const command = require(filePath);
        if ("data" in command && "execute" in command) {
            commands.push(command.data.toJSON());
            console.log(`[REGISTER] Found command: /${command.data.name}`);
        } else {
            console.warn(
                `[WARN] Skipped ${file} (missing "data" or "execute").`,
            );
        }
    }
} else {
    console.error("[ERROR] Folder src/commands not found.");
    process.exit(1);
}

const rest = new REST({ version: "10" }).setToken(token);

(async () => {
    try {
        console.log(
            `[REGISTER] Registering ${commands.length} slash command(s)...`,
        );

        const route = isValidId(guildId)
            ? Routes.applicationGuildCommands(clientId, guildId)
            : Routes.applicationCommands(clientId);

        const data = await rest.put(route, { body: commands });

        const scope = isValidId(guildId) ? `guild ${guildId}` : "global";
        console.log(
            `[REGISTER] Successfully registered ${data.length} command(s) (${scope}).`,
        );
    } catch (error) {
        console.error("[ERROR] Failed to register slash commands:", error);
        process.exit(1);
    }
})();
