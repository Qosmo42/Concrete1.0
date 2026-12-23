/**
 * server.js — Express.js API Gateway untuk NongkrongCek Anywhere
 * Fitur: rate limiting, query caching, compression, monitoring, stats endpoint
 */

const express = require('express');
const cors = require('cors');
const axios = require('axios');
const rateLimit = require('express-rate-limit');
const morgan = require('morgan');
const compression = require('compression');
const { body, validationResult } = require('express-validator');
const { getFromCache, setToCache, getCacheStats } = require('./cache');
const { initLogsTable, logQuery, getStats } = require('./monitoring/logger');
require('dotenv').config({ path: require('path').join(__dirname, '../.env') });

const app = express();
const PORT = process.env.PORT || 3001;
const PYTHON_API_URL = process.env.PYTHON_API_URL || 'http://localhost:8001';
const RATE_LIMIT_MAX = parseInt(process.env.RATE_LIMIT_MAX || '20', 10);
const ALLOWED_STATS_IP = process.env.ALLOWED_STATS_IP || '127.0.0.1';

// --- Middleware Global ---
app.use(cors({ origin: process.env.CORS_ORIGIN || '*' }));
app.use(express.json());
app.use(morgan('combined'));
// Kompres semua respons (gzip) agar lebih cepat di jaringan
app.use(compression());

// --- Rate Limiter: Maksimal N request per menit per IP ---
const limiter = rateLimit({
  windowMs: 60 * 1000,
  max: RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Terlalu banyak request. Silakan coba lagi dalam satu menit.',
    code: 'RATE_LIMIT_EXCEEDED'
  }
});
app.use('/api/', limiter);

// --- Helper: Kirim request ke Python FastAPI dengan timeout ---
async function callRagEngine(query, sessionId) {
  const response = await axios.post(
    `${PYTHON_API_URL}/query`,
    { query, session_id: sessionId },
    { timeout: 300000 }
  );
  return response.data;
}

// ============================================================
// ENDPOINT: GET /api/health
// ============================================================
app.get('/api/health', async (req, res) => {
  // Header cache: jangan cache response health check
  res.set('Cache-Control', 'no-store');
  try {
    const pythonHealth = await axios.get(`${PYTHON_API_URL}/health`, { timeout: 5000 });
    return res.json({
      status: 'ok',
      model: pythonHealth.data.model || 'llama3',
      db: pythonHealth.data.db || 'unknown',
      rag_api: 'connected',
      timestamp: new Date().toISOString()
    });
  } catch (err) {
    return res.status(503).json({
      status: 'degraded',
      model: 'llama3',
      db: 'unknown',
      rag_api: 'disconnected',
      error: 'RAG engine tidak dapat dijangkau.',
      timestamp: new Date().toISOString()
    });
  }
});

// ============================================================
// ENDPOINT: POST /api/query
// Dengan in-memory cache dan query logging
// ============================================================
app.post(
  '/api/query',
  [
    body('query')
      .notEmpty().withMessage('Field "query" wajib diisi.')
      .isString().withMessage('Field "query" harus berupa string.')
      .isLength({ max: 500 }).withMessage('Query maksimal 500 karakter.'),
    body('session_id').optional().isString().isLength({ max: 100 }),
    body('platform').optional().isIn(['web', 'whatsapp', 'telegram']),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        error: 'Input tidak valid.',
        details: errors.array().map(e => e.msg)
      });
    }

    const { query, session_id = 'web_default_session', platform = 'web' } = req.body;
    const startTime = Date.now();

    // Cek cache dulu sebelum hit RAG engine
    const cached = getFromCache(query);
    if (cached) {
      const responseTime = Date.now() - startTime;
      // Log query dengan flag cache_hit = true
      await logQuery(query, responseTime, true, platform);
      // Cache-Control: izinkan browser cache selama 10 menit
      res.set('Cache-Control', 'public, max-age=600');
      return res.json({ ...cached, cache_hit: true });
    }

    try {
      const result = await callRagEngine(query, session_id);
      const responseTime = Date.now() - startTime;

      const payload = {
        answer: result.answer,
        response: result.answer, // Support n8n workflows
        sources: result.sources || [],
        response_time_ms: responseTime,
      };

      // Simpan ke cache untuk query yang sama berikutnya
      setToCache(query, payload);

      // Log query ke PostgreSQL
      await logQuery(query, responseTime, false, platform);

      res.set('Cache-Control', 'no-store'); // Jawaban fresh tidak di-cache browser
      return res.json({
        ...payload,
        cache_hit: false,
      });
    } catch (err) {
      if (err.code === 'ECONNABORTED' || err.code === 'ETIMEDOUT') {
        return res.status(504).json({ error: 'RAG engine timeout setelah 5 menit.', code: 'TIMEOUT' });
      }
      if (err.code === 'ECONNREFUSED') {
        return res.status(503).json({ error: 'RAG engine sedang tidak aktif.', code: 'RAG_UNAVAILABLE' });
      }
      console.error('[ERROR /api/query]', err.message);
      return res.status(500).json({ error: 'Terjadi kesalahan internal.', code: 'INTERNAL_ERROR' });
    }
  }
);

// ============================================================
// ENDPOINT: GET /api/stats
// Hanya bisa diakses dari localhost / IP yang diizinkan
// ============================================================
app.get('/api/stats', async (req, res) => {
  const clientIp = req.ip || req.connection.remoteAddress || '';
  const isAllowed = clientIp === ALLOWED_STATS_IP ||
    clientIp === '::1' ||
    clientIp === '::ffff:127.0.0.1';

  if (!isAllowed) {
    return res.status(403).json({ error: 'Akses stats hanya dari localhost.' });
  }

  res.set('Cache-Control', 'no-store');
  try {
    const stats = await getStats();
    const cacheStats = getCacheStats();
    return res.json({ ...stats, cache_memory: cacheStats });
  } catch (err) {
    return res.status(500).json({ error: 'Gagal mengambil statistik.', detail: err.message });
  }
});

// --- Fallback 404 ---
app.use((req, res) => {
  res.status(404).json({ error: `Endpoint ${req.method} ${req.path} tidak ditemukan.` });
});

// --- Inisialisasi DB dan jalankan server ---
initLogsTable()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`✓ NongkrongCek API Server berjalan di http://localhost:${PORT}`);
      console.log(`✓ Terhubung ke RAG engine di ${PYTHON_API_URL}`);
      console.log(`✓ Rate limit: ${RATE_LIMIT_MAX} req/menit per IP`);
      console.log(`✓ Stats endpoint: GET /api/stats (localhost only)`);
    });
  })
  .catch(console.error);
