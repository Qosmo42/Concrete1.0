import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../..');
const dbPath = process.env.VERCEL
  ? '/tmp/sadaksaathi.db'
  : path.join(rootDir, 'database', 'sadaksaathi.db');
const schemaPath = path.join(rootDir, 'database', 'schema.sql');

let dbInstance = null;

function openSqlite(filePath) {
  try {
    const BetterSqlite3 = require('better-sqlite3');
    return new BetterSqlite3(filePath);
  } catch {
    const { DatabaseSync } = require('node:sqlite');
    const raw = new DatabaseSync(filePath);
    raw.pragma = (str) => raw.exec(`PRAGMA ${str}`);
    return raw;
  }
}

export function getDb() {
  if (dbInstance) return dbInstance;
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  dbInstance = openSqlite(dbPath);
  dbInstance.pragma('journal_mode = WAL');
  dbInstance.pragma('foreign_keys = ON');
  const schema = fs.readFileSync(schemaPath, 'utf8');
  dbInstance.exec(schema);
  return dbInstance;
}

export function genId(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function parseJson(str, fallback = null) {
  if (str == null) return fallback;
  if (typeof str !== 'string') return str;
  try {
    return JSON.parse(str);
  } catch {
    return fallback;
  }
}

export function safeUser(row) {
  if (!row) return null;
  const { password_hash, reset_token, reset_token_expires, ...rest } = row;
  return rest;
}
