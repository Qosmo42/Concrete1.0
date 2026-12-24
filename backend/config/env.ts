import crypto from 'crypto';
import path from 'path';
import fs from 'fs';

// Use env var in production, fallback to cryptographically strong runtime secret
export const JWT_SECRET =
  process.env.JWT_SECRET && process.env.JWT_SECRET.trim().length > 0
    ? process.env.JWT_SECRET
    : crypto.randomBytes(32).toString('hex');

export const JWT_EXPIRES_IN = '24h';
export const PORT = Number(process.env.PORT || 3000);

export const BACKEND_ROOT = path.resolve(process.cwd(), 'backend');
export const DB_DIR = path.join(BACKEND_ROOT, 'database');
export const DB_PATH = path.join(DB_DIR, 'edusage.sqlite');
export const SCHEMA_PATH = path.join(DB_DIR, 'schema.sql');
export const UPLOADS_DIR = path.join(BACKEND_ROOT, 'uploads');

// Ensure required runtime directories exist
if (!fs.existsSync(DB_DIR)) {
  fs.mkdirSync(DB_DIR, { recursive: true });
}
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}
