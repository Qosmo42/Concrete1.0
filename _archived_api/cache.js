/**
 * cache.js — In-memory query cache pakai node-cache
 * Key cache: SHA256 hash dari query string
 * TTL default 1 jam (dari .env CACHE_TTL_SECONDS)
 */

const NodeCache = require('node-cache');
const crypto = require('crypto');
require('dotenv').config({ path: require('path').join(__dirname, '../.env') });

// Inisialisasi cache dengan TTL dari environment
const TTL = parseInt(process.env.CACHE_TTL_SECONDS || '3600', 10);
const cache = new NodeCache({
  stdTTL: TTL,
  checkperiod: TTL * 0.2, // Cek expired key setiap 20% dari TTL
  useClones: false,
});

/**
 * Buat cache key dari query string menggunakan SHA256
 * @param {string} query - Query string dari pengguna
 * @returns {string} - Hash 16 karakter hex
 */
function buildCacheKey(query) {
  return crypto
    .createHash('sha256')
    .update(query.trim().toLowerCase())
    .digest('hex')
    .substring(0, 16);
}

/**
 * Ambil hasil dari cache. Return null kalau tidak ada / sudah expired.
 * @param {string} query - Query string asli
 * @returns {object|null} - Data cached atau null
 */
function getFromCache(query) {
  const key = buildCacheKey(query);
  const cached = cache.get(key);
  if (cached) {
    console.log(`[CACHE HIT] query: "${query.substring(0, 60)}..." | saved: ~${cached.response_time_ms}ms`);
    return cached;
  }
  return null;
}

/**
 * Simpan hasil query ke cache
 * @param {string} query - Query string asli sebagai identifier
 * @param {object} data - Data response dari RAG engine
 */
function setToCache(query, data) {
  const key = buildCacheKey(query);
  cache.set(key, data);
}

/**
 * Hapus semua cache (untuk testing atau manual refresh)
 */
function flushCache() {
  cache.flushAll();
  console.log('[CACHE] Semua cache dihapus.');
}

/**
 * Statistik cache saat ini
 * @returns {{ hits: number, misses: number, keys: number }}
 */
function getCacheStats() {
  return cache.getStats();
}

module.exports = { getFromCache, setToCache, flushCache, getCacheStats };
