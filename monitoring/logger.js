/**
 * logger.js — Monitoring & query logging ke PostgreSQL
 * Setiap query dari semua platform (web/whatsapp/telegram) dicatat
 * Endpoint GET /api/stats untuk melihat statistik penggunaan
 */

const { Pool } = require('pg');
require('dotenv').config({ path: require('path').join(__dirname, '../.env') });

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

/**
 * Inisialisasi tabel query_logs jika belum ada
 * Dipanggil sekali saat server startup
 */
async function initLogsTable() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS query_logs (
      id               SERIAL PRIMARY KEY,
      query            TEXT NOT NULL,
      response_time_ms INTEGER,
      cache_hit        BOOLEAN DEFAULT FALSE,
      platform         VARCHAR(20) DEFAULT 'web',
      created_at       TIMESTAMP DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_query_logs_created_at
      ON query_logs (created_at DESC);
  `);
  console.log('✓ Tabel query_logs siap di PostgreSQL.');
}

/**
 * Simpan log satu query ke database
 * @param {string} query - Query yang dikirim pengguna
 * @param {number} responseTimeMs - Waktu respons dalam ms
 * @param {boolean} cacheHit - Apakah diambil dari cache
 * @param {'web'|'whatsapp'|'telegram'} platform - Platform asal query
 */
async function logQuery(query, responseTimeMs, cacheHit = false, platform = 'web') {
  try {
    await pool.query(
      `INSERT INTO query_logs (query, response_time_ms, cache_hit, platform)
       VALUES ($1, $2, $3, $4)`,
      [query, responseTimeMs, cacheHit, platform]
    );
  } catch (err) {
    // Jangan crash server hanya karena log gagal
    console.error('[LOGGER ERROR]', err.message);
  }
}

/**
 * Ambil statistik penggunaan dari database
 * Dipakai oleh endpoint GET /api/stats
 * @returns {object} Statistik lengkap penggunaan sistem
 */
async function getStats() {
  const [
    totalRes,
    avgRes,
    cacheRes,
    todayRes,
    topRes,
    platformRes,
  ] = await Promise.all([
    // Total semua query
    pool.query('SELECT COUNT(*) AS total FROM query_logs'),

    // Rata-rata response time
    pool.query('SELECT ROUND(AVG(response_time_ms)) AS avg_ms FROM query_logs'),

    // Cache hit rate
    pool.query(`
      SELECT
        COUNT(*) FILTER (WHERE cache_hit = TRUE) AS hits,
        COUNT(*) AS total
      FROM query_logs
    `),

    // Query hari ini
    pool.query(`
      SELECT COUNT(*) AS today
      FROM query_logs
      WHERE created_at >= CURRENT_DATE
    `),

    // Top 5 query terbanyak
    pool.query(`
      SELECT query, COUNT(*) AS count
      FROM query_logs
      GROUP BY query
      ORDER BY count DESC
      LIMIT 5
    `),

    // Breakdown per platform
    pool.query(`
      SELECT platform, COUNT(*) AS count
      FROM query_logs
      GROUP BY platform
    `),
  ]);

  const total = parseInt(totalRes.rows[0].total, 10);
  const cacheHits = parseInt(cacheRes.rows[0].hits, 10);
  const cacheTotal = parseInt(cacheRes.rows[0].total, 10);
  const cacheRate = cacheTotal > 0
    ? `${((cacheHits / cacheTotal) * 100).toFixed(1)}%`
    : '0%';

  return {
    total_queries: total,
    avg_response_time_ms: parseInt(avgRes.rows[0].avg_ms || 0, 10),
    cache_hit_rate: cacheRate,
    queries_today: parseInt(todayRes.rows[0].today, 10),
    top_5_queries: topRes.rows.map(r => ({
      query: r.query.substring(0, 80),
      count: parseInt(r.count, 10),
    })),
    platform_breakdown: Object.fromEntries(
      platformRes.rows.map(r => [r.platform, parseInt(r.count, 10)])
    ),
  };
}

module.exports = { initLogsTable, logQuery, getStats };
