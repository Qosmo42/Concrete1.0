import { Client, Collection, REST, Routes } from 'discord.js';
import { readdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { CLIENT_ID, BOT_TOKEN } from '../config.js';
import { logger } from '../utils/logger.js';

interface CommandModule {
    data: { name: string; toJSON(): unknown };
    execute: (...args: unknown[]) => Promise<void>;
}

const __dirname = dirname(fileURLToPath(import.meta.url));

export async function loadCommands(client: Client): Promise<Collection<string, CommandModule>> {
    const collection = new Collection<string, CommandModule>();
    const commandsDir = join(__dirname, '..', 'commands');
    const files = readdirSync(commandsDir).filter(f => f.endsWith('.js'));

    for (const file of files) {
        const fileUrl = pathToFileURL(join(commandsDir, file)).href;
        const mod = await import(fileUrl) as CommandModule;

        if (!mod.data || !mod.execute) {
            logger.warn(`[Command] ${file} has invalid format (missing data or execute).`);
            continue;
        }

        collection.set(mod.data.name, mod);
        logger.info(`[Command] Loaded /${mod.data.name}.`);
    }

    (client as Client & { commands: Collection<string, CommandModule> }).commands = collection;

    return collection;
}

function normalizeCommand(cmd: any) {
    return {
        name: cmd.name,
        description: cmd.description,
        type: cmd.type ?? 1,
        options: (cmd.options ?? []).map((o: any) => ({
            name: o.name,
            description: o.description,
            type: o.type,
            required: Boolean(o.required),
        })),
    };
}

export async function registerCommands(collection: Collection<string, CommandModule>): Promise<void> {
    const rest = new REST().setToken(BOT_TOKEN);
    const commandJSON = [...collection.values()].map(c => c.data.toJSON());

    try {
        const existing = await rest.get(Routes.applicationCommands(CLIENT_ID)) as any[];
        const localNorm = commandJSON.map(normalizeCommand).sort((a, b) => a.name.localeCompare(b.name));
        const remoteNorm = existing.map(normalizeCommand).sort((a, b) => a.name.localeCompare(b.name));

        if (JSON.stringify(localNorm) === JSON.stringify(remoteNorm)) {
            logger.info(`[Register] All ${commandJSON.length} commands are already up to date.`);
            return;
        }

        logger.info(`[Register] Registering ${commandJSON.length} slash commands with Discord...`);
        await rest.put(Routes.applicationCommands(CLIENT_ID), { body: commandJSON });
        logger.success(`[Register] Registered ${commandJSON.length} commands successfully.`);
    } catch (e) {
        logger.error('[Register] Command registration failed:', e);
        throw e;
    }
}
