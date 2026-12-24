import { createRequire } from 'module';
import fs from 'fs';
import { DB_PATH, SCHEMA_PATH } from '../config/env.ts';

interface SqliteStatement {
  run: (...params: unknown[]) => { lastInsertRowid: number | bigint; changes: number | bigint };
  get: (...params: unknown[]) => unknown;
  all: (...params: unknown[]) => unknown[];
}

interface SqliteDatabase {
  exec: (sql: string) => void;
  prepare: (sql: string) => SqliteStatement;
}

const require = createRequire(import.meta.url);
const { DatabaseSync } = require('node:sqlite') as { DatabaseSync: new (path: string) => SqliteDatabase };

let dbInstance: SqliteDatabase | null = null;

export function getDb(): SqliteDatabase {
  if (!dbInstance) {
    dbInstance = new DatabaseSync(DB_PATH);
    dbInstance.exec('PRAGMA foreign_keys = ON;');
    dbInstance.exec('PRAGMA journal_mode = WAL;');
  }
  return dbInstance;
}

function normalizeParams(params: unknown[]): unknown[] {
  return params.map((p) => {
    if (p === undefined) return null;
    if (typeof p === 'boolean') return p ? 1 : 0;
    return p;
  });
}

export async function run(sql: string, params: unknown[] = []): Promise<{ lastID: number; changes: number }> {
  const db = getDb();
  const stmt = db.prepare(sql);
  const res = stmt.run(...normalizeParams(params));
  return {
    lastID: Number(res.lastInsertRowid),
    changes: Number(res.changes),
  };
}

export async function get<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | undefined> {
  const db = getDb();
  const stmt = db.prepare(sql);
  const row = stmt.get(...normalizeParams(params));
  return row ? ({ ...(row as object) } as T) : undefined;
}

export async function all<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  const db = getDb();
  const stmt = db.prepare(sql);
  const rows = stmt.all(...normalizeParams(params));
  return (rows || []).map((row) => ({ ...(row as object) }) as T);
}

export async function exec(sql: string): Promise<void> {
  const db = getDb();
  db.exec(sql);
}

export async function initDatabase(): Promise<void> {
  const db = getDb();
  db.exec('PRAGMA foreign_keys = ON;');
  const schemaSql = fs.readFileSync(SCHEMA_PATH, 'utf-8');
  db.exec(schemaSql);
}
