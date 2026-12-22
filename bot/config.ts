import 'dotenv/config';

function requireEnv(key: string): string {
    const value = process.env[key];
    if (!value) {
        console.error(`[ERROR] "${key}" is missing or empty in .env.`);
        process.exit(1);
    }
    return value;
}

export const BOT_TOKEN = requireEnv('BOT_TOKEN');
export const CLIENT_ID = requireEnv('CLIENT_ID');

export const ADMIN_IDS: ReadonlySet<string> = new Set(
    (process.env.ADMIN_IDS ?? '')
        .split(',')
        .map(s => s.trim())
        .filter(Boolean)
);

export const CEO_IDS: ReadonlySet<string> = ADMIN_IDS;

export const MAX_FILE_SIZE = 512 * 1024;
export const MAX_CODE_LENGTH = 500_000;
export const VERSION = '1.0.0';
