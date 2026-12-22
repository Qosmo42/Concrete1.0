import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { seedDemoData, DEMO_USERNAME } from './seed.js';

export { createDefaultCategories, withTransaction, DEFAULT_CATEGORIES } from './helpers.js';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT    NOT NULL UNIQUE,
  password_hash TEXT    NOT NULL,
  nickname      TEXT    NOT NULL DEFAULT '',
  created_at    TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS transactions (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type         TEXT    NOT NULL CHECK (type IN ('income', 'expense')),
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  category     TEXT    NOT NULL,
  note         TEXT    NOT NULL DEFAULT '',
  occurred_at  TEXT    NOT NULL,
  created_at   TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_tx_user_date ON transactions(user_id, occurred_at);

CREATE TABLE IF NOT EXISTS budgets (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  month       TEXT    NOT NULL,
  category    TEXT    NOT NULL,
  limit_cents INTEGER NOT NULL CHECK (limit_cents >= 0),
  UNIQUE (user_id, month, category)
);

CREATE TABLE IF NOT EXISTS categories (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type    TEXT    NOT NULL CHECK (type IN ('income', 'expense')),
  name    TEXT    NOT NULL,
  color   TEXT    NOT NULL DEFAULT '#4F46E5',
  UNIQUE (user_id, type, name)
);
`;

/**
 * 打开数据库、建表，并在演示账号不存在时自动预置数据。
 * 云端免费实例重启导致文件系统重置后，演示数据会被自动恢复。
 */
export function initDbAndSeed(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON;');
  if (file !== ':memory:') db.exec('PRAGMA journal_mode = WAL;');
  db.exec(SCHEMA);

  const demo = db.prepare('SELECT id FROM users WHERE username = ?').get(DEMO_USERNAME);
  if (!demo) seedDemoData(db);
  return db;
}
