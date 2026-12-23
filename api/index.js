import app from '../backend/server.js';
import { getDb } from '../backend/lib/db.js';
import { seedDatabase } from '../database/seed.js';

let seeded = false;

export default function handler(req, res) {
  if (!seeded) {
    try {
      const db = getDb();
      const row = db.prepare('SELECT COUNT(*) AS cnt FROM users').get();
      if (!row || row.cnt === 0) {
        seedDatabase({ reset: false });
      }
      seeded = true;
    } catch (err) {
      console.error('[vercel-api] Seed check error:', err);
    }
  }
  return app(req, res);
}
