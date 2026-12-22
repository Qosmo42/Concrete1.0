const path = require('path');
const fs = require('fs');
const express = require('express');
const cors = require('cors');
require('dotenv').config();
const { query } = require('./db/pool');

const app = express();
const PORT = Number(process.env.PORT || 4020);

app.use(cors({ origin: true }));
app.use(express.json());

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'red-ring-films', time: new Date().toISOString() });
});

app.get('/api/categories', async (_req, res) => {
  try {
    const { rows } = await query('SELECT * FROM film_categories ORDER BY name');
    res.json({ ok: true, categories: rows });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
});

app.get('/api/films', async (req, res) => {
  try {
    const cat = req.query.category;
    const params = [];
    let sql = `SELECT f.*, c.name AS category_name
               FROM films f
               LEFT JOIN film_categories c ON c.id = f.category_id`;
    if (cat && cat !== 'all') {
      params.push(cat);
      sql += ` WHERE f.category_id = $1`;
    }
    sql += ' ORDER BY f.title';
    const { rows } = await query(sql, params);
    res.json({ ok: true, count: rows.length, films: rows });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
});

app.get('/api/films/:id', async (req, res) => {
  try {
    const { rows } = await query(
      `SELECT f.*, c.name AS category_name FROM films f
       LEFT JOIN film_categories c ON c.id = f.category_id
       WHERE f.id = $1`,
      [req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ ok: false, error: 'Not found' });
    res.json({ ok: true, film: rows[0] });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
});

const dist = path.join(__dirname, '../client/dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.join(dist, 'index.html'));
  });
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Films monolith API → http://0.0.0.0:${PORT}/api`);
});
