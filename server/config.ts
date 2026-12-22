import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import type { AppMode, ServerConfigStatus } from '../src/types';

dotenv.config();

const isWindows = process.platform === 'win32';
export const APP_MODE: AppMode = isWindows ? 'LIVE' : 'DEMO';

export const BIND_HOST = isWindows ? '127.0.0.1' : '0.0.0.0';
export const PORT = isWindows
  ? Number(process.env.JARVIS_PORT) || 8765
  : Number(process.env.PORT) || 3000;

export const GEMINI_API_KEY = (process.env.GEMINI_API_KEY || '').trim();
export const GEMINI_MODEL = 'gemini-helium';

export const GMAIL_USER = (process.env.GMAIL_USER || '').trim();
export const GMAIL_APP_PASSWORD = (process.env.GMAIL_APP_PASSWORD || '')
  .replace(/\s+/g, '')
  .trim();

export const JARVIS_PIN_ENV = (process.env.JARVIS_PIN || '').trim();

export const DATA_DIR = path.resolve(process.cwd(), 'data');
export const MEMORY_FILE = path.resolve(process.cwd(), 'memory.json');
export const AUDIT_LOG_FILE = path.resolve(process.cwd(), 'audit.log');

export function getAllowedFolders(): string[] {
  const raw = (process.env.ALLOWED_FOLDERS || '').trim();
  if (!raw) {
    return [];
  }
  return raw
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => path.resolve(p))
    .filter((p) => {
      try {
        return fs.existsSync(p) && fs.statSync(p).isDirectory();
      } catch {
        return false;
      }
    });
}

export function buildConfigWarnings(pinClaimed: boolean): string[] {
  const warnings: string[] = [];
  if (APP_MODE === 'DEMO') {
    warnings.push(
      'Running in DEMO MODE because process.platform is not win32. PC actions, files, and emails are simulated.'
    );
  }
  if (!GEMINI_API_KEY) {
    warnings.push(
      'GEMINI_API_KEY is missing in .env. Voice/text commands will report an error until configured.'
    );
  }
  if (APP_MODE === 'LIVE' && (!GMAIL_USER || !GMAIL_APP_PASSWORD)) {
    warnings.push(
      'GMAIL_USER or GMAIL_APP_PASSWORD is missing. Inbox and send_email require a Gmail App Password in .env.'
    );
  }
  if (!JARVIS_PIN_ENV && !pinClaimed) {
    warnings.push(
      'JARVIS_PIN is not set in .env. Set a temporary session PIN on the login screen (or configure JARVIS_PIN in .env).'
    );
  }
  if (APP_MODE === 'LIVE' && getAllowedFolders().length === 0) {
    warnings.push(
      'ALLOWED_FOLDERS is empty or invalid in .env. File search and editing are locked until folders are configured.'
    );
  }
  return warnings;
}

export function getConfigStatus(pinClaimed: boolean): ServerConfigStatus {
  return {
    mode: APP_MODE,
    platform: process.platform,
    host: BIND_HOST,
    port: PORT,
    geminiConfigured: Boolean(GEMINI_API_KEY),
    gmailConfigured: Boolean(GMAIL_USER && GMAIL_APP_PASSWORD),
    pinConfiguredInEnv: Boolean(JARVIS_PIN_ENV),
    pinClaimed,
    allowedFoldersCount: getAllowedFolders().length,
    warnings: buildConfigWarnings(pinClaimed),
  };
}
