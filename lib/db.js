/**
 * SQLite access layer (better-sqlite3).
 * The database file is created and seeded on first use, so `next dev` works
 * on a fresh clone without extra steps. Run `npm run db:seed` to reset it.
 */
import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { SCHEMA, seed } from './seed.js';

const DB_DIR = path.join(process.cwd(), 'data');
const DB_FILE = path.join(DB_DIR, 'papyrus.db');

let conn = null;

function open() {
  if (conn) return conn;
  fs.mkdirSync(DB_DIR, { recursive: true });
  const db = new Database(DB_FILE);
  db.pragma('journal_mode = WAL');
  db.exec(SCHEMA);
  const count = db.prepare('SELECT COUNT(*) AS n FROM products').get().n;
  if (!count) seed(db);
  conn = db;
  return conn;
}

const parse = (row) => (row ? JSON.parse(row.data) : null);

export function resetDb() {
  if (conn) {
    conn.close();
    conn = null;
  }
  for (const file of [DB_FILE, `${DB_FILE}-wal`, `${DB_FILE}-shm`]) {
    if (fs.existsSync(file)) fs.rmSync(file);
  }
}

export function getCategories() {
  return open().prepare('SELECT data FROM categories ORDER BY position').all().map(parse);
}

export function getCategory(slug) {
  return parse(open().prepare('SELECT data FROM categories WHERE slug = ?').get(slug));
}

export function getProducts() {
  return open().prepare('SELECT data FROM products ORDER BY position').all().map(parse);
}

export function getProductsByCategory(slug) {
  return open().prepare('SELECT data FROM products WHERE category = ? ORDER BY position').all(slug).map(parse);
}

export function getProduct(slug) {
  return parse(open().prepare('SELECT data FROM products WHERE slug = ?').get(slug));
}

export function getPosts() {
  return open().prepare('SELECT data FROM posts ORDER BY position').all().map(parse);
}

export function getPost(slug) {
  return parse(open().prepare('SELECT data FROM posts WHERE slug = ?').get(slug));
}

export function getOrders() {
  return open().prepare('SELECT data FROM orders ORDER BY created_at DESC, rowid DESC').all().map(parse);
}

export function getOrder(id) {
  return parse(open().prepare('SELECT data FROM orders WHERE id = ?').get(id));
}

export function insertOrder(order) {
  open()
    .prepare('INSERT OR REPLACE INTO orders (id, created_at, status, total, data) VALUES (?, ?, ?, ?, ?)')
    .run(order.id, order.createdAt || order.date, order.status, order.total, JSON.stringify(order));
  return order;
}

export function insertMessage(message) {
  const result = open()
    .prepare('INSERT INTO messages (type, name, phone, email, subject, body, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(
      message.type || 'contact',
      message.name || '',
      message.phone || '',
      message.email || '',
      message.subject || '',
      message.body || '',
      new Date().toISOString(),
    );
  return { id: Number(result.lastInsertRowid) };
}

export function getMessages() {
  return open().prepare('SELECT * FROM messages ORDER BY id DESC').all();
}
