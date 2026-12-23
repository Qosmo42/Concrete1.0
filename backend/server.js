import express from 'express';
import cors from 'cors';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { config, roles, VALID_CATEGORIES, VALID_STATUSES } from './config.js';
import { genId, getDb, parseJson, safeUser } from './lib/db.js';
import {
  calculateContractorScore,
  getLevelForXp,
  getLevelProgress,
  LEVELS,
  XP_REWARDS,
} from './lib/gamification.js';
import {
  findNearestWard,
  GEO_HIERARCHY,
  haversineMeters,
  HYDERABAD_CENTER,
  HYDERABAD_WARDS,
  resolveAuthorityChain,
} from './lib/hyderabad.js';
import { analyzeMedia } from './services/ai.js';
import { buildAnalytics } from './services/analytics.js';
import { ingestUploadedDataset } from './services/datasets.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const uploadsDir = process.env.VERCEL ? '/tmp/uploads' : path.join(rootDir, 'uploads');
fs.mkdirSync(uploadsDir, { recursive: true });

const app = express();
const db = getDb();

// CORS restricted to frontend origin
app.use(
  cors({
    origin: [config.frontendOrigin, 'http://127.0.0.1:5173', 'https://sadhaksathi.vercel.app'],
    credentials: true,
  })
);
app.use(express.json({ limit: '15mb' }));
app.use('/uploads', express.static(uploadsDir));

// Multer for /uploads (images & videos up to 15MB)
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadsDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase() || '.jpg';
    cb(null, `${Date.now()}_${Math.random().toString(36).slice(2, 8)}${ext}`);
  },
});
const upload = multer({
  storage,
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ok =
      file.mimetype.startsWith('image/') ||
      file.mimetype.startsWith('video/') ||
      /\.(csv|xlsx)$/i.test(file.originalname);
    if (!ok) return cb(new Error('Unsupported file type'));
    cb(null, true);
  },
});

// Rate limiter for login
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'too_many_requests', message: 'Too many login attempts. Please wait 15 minutes.' },
});

// ─── Auth Helpers ─────────────────────────────────────────────────────────────
function signToken(user) {
  return jwt.sign({ sub: user.id, email: user.email, role: user.role }, config.jwtSecret, {
    expiresIn: '7d',
  });
}

function authOptional(req, _res, next) {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) {
    const token = header.slice(7).trim();
    try {
      const payload = jwt.verify(token, config.jwtSecret);
      const user = db.prepare('SELECT * FROM users WHERE id = ? AND status != ?').get(payload.sub, 'suspended');
      if (user) req.user = user;
    } catch {
      // ignore invalid token for optional auth
    }
  }
  next();
}

function requireAuth(req, res, next) {
  authOptional(req, res, () => {
    if (!req.user) return res.status(401).json({ error: 'unauthenticated' });
    next();
  });
}

function hasPermission(user, perm) {
  if (!user) return false;
  const perms = roles[user.role] || [];
  return perms.includes('*') || perms.includes(perm);
}

function requirePermission(perm) {
  return (req, res, next) => {
    requireAuth(req, res, () => {
      if (!hasPermission(req.user, perm)) {
        return res.status(403).json({ error: 'forbidden', required_permission: perm });
      }
      next();
    });
  };
}

function awardXp(userId, action, points, referenceId, description) {
  if (!userId || !points) return;
  const user = db.prepare('SELECT id, email, xp FROM users WHERE id = ?').get(userId);
  if (!user) return;
  const newXp = Math.max(0, (user.xp || 0) + points);
  const newLevel = getLevelForXp(newXp).name;
  const ts = new Date().toISOString();
  db.prepare('UPDATE users SET xp = ?, level = ?, updated_at = ? WHERE id = ?').run(newXp, newLevel, ts, userId);
  db.prepare(
    'INSERT INTO xp_events (id, user_id, user_email, action, points, reference_id, description, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(genId('xp'), userId, user.email, action, points, referenceId || null, description || action, ts);
}

function createNotification({ userId, userEmail, title, message, type = 'system_alert', link = '/complaints' }) {
  db.prepare(
    'INSERT INTO notifications (id, user_id, user_email, title, message, type, link, is_read, created_date) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)'
  ).run(genId('not'), userId || null, userEmail || null, title, message, type, link, new Date().toISOString());
}

function writeAudit({ actor, action, entityType, entityId, oldValue, newValue, notes }) {
  db.prepare(
    'INSERT INTO audit_logs (id, actor_id, actor_email, actor_role, action, entity_type, entity_id, old_value, new_value, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(
    genId('aud'),
    actor?.id || null,
    actor?.email || 'system',
    actor?.role || 'system',
    action,
    entityType,
    entityId,
    oldValue ?? null,
    newValue ?? null,
    notes || '',
    new Date().toISOString()
  );
}

function recalculateContractorScore(contractorId) {
  if (!contractorId) return;
  const con = db.prepare('SELECT * FROM contractors WHERE id = ?').get(contractorId);
  if (!con) return;
  const complaints = db.prepare('SELECT status FROM complaints WHERE contractor_id = ?').all(contractorId);
  const openComplaints = complaints.filter((c) => c.status !== 'Resolved' && c.status !== 'Rejected').length;
  const resolvedCount = complaints.filter((c) => c.status === 'Resolved').length;
  const totalAssigned = complaints.length;
  const resolutionRate = totalAssigned ? Math.round((resolvedCount / totalAssigned) * 100) : con.resolution_rate;
  const roads = db.prepare('SELECT health_score FROM roads WHERE contractor_id = ?').all(contractorId);
  const avgRoadHealth = roads.length
    ? roads.reduce((s, r) => s + Number(r.health_score || 70), 0) / roads.length
    : con.reliability_score;

  const score = calculateContractorScore({
    avgRoadHealth,
    openComplaints,
    resolutionRate,
    citizenRating: con.citizen_rating,
    repairCompletionRate: con.repair_completion_rate,
  });

  db.prepare(
    'UPDATE contractors SET open_complaints = ?, resolution_rate = ?, accountability_score = ?, updated_at = ? WHERE id = ?'
  ).run(openComplaints, resolutionRate, score, new Date().toISOString(), contractorId);
}

function hydrateComplaint(row) {
  if (!row) return null;
  return {
    ...row,
    authority_chain: parseJson(row.authority_chain_json, []),
    media_urls: parseJson(row.media_urls_json, []),
    upvoted_by: parseJson(row.upvoted_by_json, []),
    verified_by: parseJson(row.verified_by_json, []),
    is_duplicate: Boolean(row.is_duplicate),
  };
}

function hydrateRoad(row) {
  if (!row) return null;
  return {
    ...row,
    coordinates: parseJson(row.coordinates_json, []),
  };
}

function hydrateForum(row) {
  if (!row) return null;
  return {
    ...row,
    voted_by: parseJson(row.voted_by_json, {}),
    comments: parseJson(row.comments_json, []),
  };
}

// ─── Health & Geo ─────────────────────────────────────────────────────────────
app.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'sadak-saathi-api', city: 'Hyderabad' });
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'sadak-saathi-api', city: 'Hyderabad' });
});

app.get('/api/geo/hierarchy', (_req, res) => {
  const wards = db.prepare('SELECT * FROM wards ORDER BY name ASC').all();
  res.json({
    center: HYDERABAD_CENTER,
    hierarchy: GEO_HIERARCHY,
    wards,
  });
});

app.get('/api/gamification/rules', (_req, res) => {
  res.json({ xp_rewards: XP_REWARDS, levels: LEVELS });
});

app.get('/api/leaderboard', (_req, res) => {
  const rows = db
    .prepare('SELECT id, full_name, role, xp, level, ward, zone FROM users ORDER BY xp DESC LIMIT 25')
    .all();
  res.json(rows.map((u, idx) => ({ ...u, rank: idx + 1, progress: getLevelProgress(u.xp) })));
});

app.get('/api/xp-events', requireAuth, (req, res) => {
  const targetId = req.query.user_id || req.user.id;
  const rows = db
    .prepare('SELECT * FROM xp_events WHERE user_id = ? ORDER BY created_at DESC LIMIT 50')
    .all(targetId);
  res.json(rows);
});

// ─── Auth Routes ──────────────────────────────────────────────────────────────
const registerSchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(6).max(128),
  full_name: z.string().min(2).max(100),
  ward: z.string().max(100).optional(),
});

app.post('/api/auth/register', async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'invalid_input', details: parsed.error.flatten() });

  const email = parsed.data.email.toLowerCase();
  const existing = db.prepare('SELECT id FROM users WHERE LOWER(email) = ?').get(email);
  if (existing) return res.status(409).json({ error: 'email_exists', message: 'An account with this email already exists.' });

  const wardObj =
    HYDERABAD_WARDS.find((w) => w.name.toLowerCase() === String(parsed.data.ward || '').toLowerCase()) ||
    HYDERABAD_WARDS[9]; // Madhapur default

  const ts = new Date().toISOString();
  const id = genId('usr');
  const passwordHash = await bcrypt.hash(parsed.data.password, 10);

  db.prepare(`
    INSERT INTO users (id, email, password_hash, full_name, role, status, xp, level, ward, zone, district, state, country, created_at, updated_at)
    VALUES (?, ?, ?, ?, 'citizen', 'active', 0, 'Road Scout', ?, ?, ?, 'Telangana', 'India', ?, ?)
  `).run(id, email, passwordHash, parsed.data.full_name, wardObj.name, wardObj.zone, wardObj.district, ts, ts);

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  const token = signToken(user);
  res.status(201).json({ token, user: safeUser(user) });
});

const loginSchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(1).max(128),
});

app.post('/api/auth/login', loginLimiter, async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'invalid_input' });

  const email = parsed.data.email.toLowerCase();
  const user = db.prepare('SELECT * FROM users WHERE LOWER(email) = ? AND status != ?').get(email, 'suspended');
  const valid = user ? await bcrypt.compare(parsed.data.password, user.password_hash) : false;

  if (!user || !valid) {
    return res.status(401).json({ error: 'invalid_credentials', message: 'Invalid email or password.' });
  }

  const token = signToken(user);
  res.json({ token, user: safeUser(user) });
});

app.post('/api/auth/google', async (req, res) => {
  let email = String(req.body?.email || '').toLowerCase().trim();
  let fullName = String(req.body?.full_name || '').trim();
  let avatarUrl = String(req.body?.avatar_url || '').trim();

  if (req.body?.id_token) {
    try {
      const infoRes = await fetch(
        `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(req.body.id_token)}`
      );
      if (!infoRes.ok) return res.status(401).json({ error: 'invalid_google_token' });
      const info = await infoRes.json();
      if (!info.email) return res.status(401).json({ error: 'invalid_google_token' });
      email = String(info.email).toLowerCase();
      fullName = info.name || email.split('@')[0];
      avatarUrl = info.picture || '';
    } catch {
      return res.status(401).json({ error: 'google_verification_failed' });
    }
  }

  if (!email || !email.includes('@')) {
    return res.status(400).json({ error: 'invalid_input', message: 'Valid Google email is required.' });
  }

  let user = db.prepare('SELECT * FROM users WHERE LOWER(email) = ?').get(email);
  if (user && user.status === 'suspended') {
    return res.status(403).json({ error: 'account_suspended' });
  }

  const ts = new Date().toISOString();
  if (!user) {
    const id = genId('usr');
    const randomHash = await bcrypt.hash(genId('gauth'), 10);
    const defaultWard = HYDERABAD_WARDS[9]; // Madhapur
    db.prepare(`
      INSERT INTO users (id, email, password_hash, full_name, role, status, xp, level, ward, zone, district, state, country, avatar_url, created_at, updated_at)
      VALUES (?, ?, ?, ?, 'citizen', 'active', 0, 'Road Scout', ?, ?, ?, 'Telangana', 'India', ?, ?, ?)
    `).run(id, email, randomHash, fullName || email.split('@')[0], defaultWard.name, defaultWard.zone, defaultWard.district, avatarUrl, ts, ts);
    user = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  } else if (avatarUrl && !user.avatar_url) {
    db.prepare('UPDATE users SET avatar_url = ?, updated_at = ? WHERE id = ?').run(avatarUrl, ts, user.id);
    user = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
  }

  const token = signToken(user);
  res.json({ token, user: safeUser(user) });
});

app.post('/api/auth/forgot-password', (req, res) => {
  const email = String(req.body?.email || '').toLowerCase().trim();
  const user = db.prepare('SELECT id FROM users WHERE LOWER(email) = ?').get(email);
  if (!user) return res.json({ ok: true, message: 'If the email exists, a reset token has been generated.' });

  const resetToken = Math.random().toString(36).slice(2, 10).toUpperCase();
  const expires = new Date(Date.now() + 3600000).toISOString();
  db.prepare('UPDATE users SET reset_token = ?, reset_token_expires = ? WHERE id = ?').run(resetToken, expires, user.id);
  res.json({ ok: true, reset_token: resetToken, message: 'Demo reset token generated.' });
});

app.post('/api/auth/reset-password', async (req, res) => {
  const token = String(req.body?.token || '').trim();
  const newPassword = String(req.body?.password || '');
  if (!token || newPassword.length < 6) {
    return res.status(400).json({ error: 'invalid_input', message: 'Valid token and password (min 6 chars) required.' });
  }
  const user = db.prepare('SELECT * FROM users WHERE reset_token = ?').get(token);
  if (!user || !user.reset_token_expires || new Date(user.reset_token_expires) < new Date()) {
    return res.status(400).json({ error: 'invalid_or_expired_token' });
  }
  const hash = await bcrypt.hash(newPassword, 10);
  db.prepare('UPDATE users SET password_hash = ?, reset_token = NULL, reset_token_expires = NULL, updated_at = ? WHERE id = ?').run(
    hash,
    new Date().toISOString(),
    user.id
  );
  res.json({ ok: true, message: 'Password updated successfully.' });
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  res.json(safeUser(req.user));
});

// ─── File Upload & AI Analyze ─────────────────────────────────────────────────
app.post('/api/upload', requireAuth, upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'no_file' });
  res.status(201).json({
    url: `/uploads/${req.file.filename}`,
    filename: req.file.filename,
    mimeType: req.file.mimetype,
  });
});

app.post('/api/ai/analyze', authOptional, upload.single('file'), async (req, res) => {
  let filePath = req.file ? req.file.path : null;
  let mimeType = req.file ? req.file.mimetype : 'image/jpeg';

  if (!filePath && req.body?.image_url) {
    const cleanName = path.basename(String(req.body.image_url));
    const candidate = path.join(uploadsDir, cleanName);
    if (fs.existsSync(candidate)) filePath = candidate;
  }

  const result = await analyzeMedia({
    filePath,
    mimeType,
    complaint: {
      category: req.body?.category || 'Pothole',
      severity: req.body?.severity || 'Medium',
    },
  });

  // Check duplicate if lat/lng provided
  let duplicate = false;
  let duplicateOfId = null;
  const lat = Number(req.body?.lat);
  const lng = Number(req.body?.lng);
  const category = req.body?.category;
  if (Number.isFinite(lat) && Number.isFinite(lng) && category) {
    const sevenDaysAgo = new Date(Date.now() - 7 * 86400000).toISOString();
    const recent = db
      .prepare('SELECT id, lat, lng FROM complaints WHERE category = ? AND created_date >= ?')
      .all(category, sevenDaysAgo);
    for (const c of recent) {
      if (haversineMeters(lat, lng, c.lat, c.lng) <= 50) {
        duplicate = true;
        duplicateOfId = c.id;
        break;
      }
    }
  }

  res.json({ ...result, duplicate, duplicate_of_id: duplicateOfId });
});

// ─── Complaints ───────────────────────────────────────────────────────────────
app.get('/api/complaints', (req, res) => {
  let rows = db.prepare('SELECT * FROM complaints ORDER BY created_date DESC').all().map(hydrateComplaint);
  const { status, category, severity, zone, ward, district, road_id, reporter_id, search } = req.query;

  if (status && status !== 'all') rows = rows.filter((r) => r.status === status);
  if (category && category !== 'all') rows = rows.filter((r) => r.category === category);
  if (severity && severity !== 'all') rows = rows.filter((r) => r.severity === severity);
  if (zone && zone !== 'all') rows = rows.filter((r) => r.zone === zone);
  if (ward && ward !== 'all') rows = rows.filter((r) => r.ward === ward);
  if (district && district !== 'all') rows = rows.filter((r) => r.district === district);
  if (road_id) rows = rows.filter((r) => r.road_id === road_id);
  if (reporter_id) rows = rows.filter((r) => r.reporter_id === reporter_id);
  if (search) {
    const q = String(search).toLowerCase();
    rows = rows.filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q) ||
        r.ward.toLowerCase().includes(q) ||
        r.road_name.toLowerCase().includes(q)
    );
  }
  res.json(rows);
});

app.get('/api/complaints/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM complaints WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'not_found' });
  const ai = db.prepare('SELECT * FROM ai_analyses WHERE complaint_id = ?').get(req.params.id);
  const timeline = db
    .prepare('SELECT * FROM audit_logs WHERE entity_type = ? AND entity_id = ? ORDER BY created_at ASC')
    .all('complaint', req.params.id);
  res.json({
    ...hydrateComplaint(row),
    ai_analysis: ai
      ? {
          ...ai,
          bounding_boxes: parseJson(ai.bounding_boxes_json, []),
          detection_metadata: parseJson(ai.detection_metadata_json, {}),
        }
      : null,
    timeline,
  });
});

const createComplaintSchema = z.object({
  title: z.string().min(3).max(200),
  description: z.string().min(3).max(2000),
  category: z.enum(VALID_CATEGORIES),
  severity: z.enum(['Low', 'Medium', 'High', 'Critical']),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  address: z.string().max(400).optional(),
  road_id: z.string().optional().nullable(),
  ward: z.string().optional(),
  zone: z.string().optional(),
  district: z.string().optional(),
  media_urls: z.array(z.string()).min(1, 'At least one photo or video is required'),
  ai_confidence: z.number().optional(),
  ai_severity_score: z.number().optional(),
  ai_issue_type: z.string().optional(),
  ai_source: z.string().optional(),
});

app.post('/api/complaints', requireAuth, async (req, res) => {
  const parsed = createComplaintSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'invalid_input', details: parsed.error.flatten() });
  }

  const data = parsed.data;
  const nearestWard = findNearestWard(data.lat, data.lng);
  const wardName = data.ward || nearestWard.name;
  const matchedWard =
    HYDERABAD_WARDS.find((w) => w.name.toLowerCase() === wardName.toLowerCase()) || nearestWard;

  let road = data.road_id ? db.prepare('SELECT * FROM roads WHERE id = ?').get(data.road_id) : null;
  if (!road) {
    road = db.prepare('SELECT * FROM roads WHERE LOWER(ward) = LOWER(?) LIMIT 1').get(matchedWard.name);
  }

  const routing = resolveAuthorityChain({ ward: matchedWard.name, category: data.category, road });

  // Duplicate check: same category within 50m and 7 days
  const sevenDaysAgo = new Date(Date.now() - 7 * 86400000).toISOString();
  const candidates = db
    .prepare('SELECT id, lat, lng FROM complaints WHERE category = ? AND created_date >= ?')
    .all(data.category, sevenDaysAgo);
  let isDuplicate = 0;
  let duplicateOfId = null;
  for (const c of candidates) {
    if (haversineMeters(data.lat, data.lng, c.lat, c.lng) <= 50) {
      isDuplicate = 1;
      duplicateOfId = c.id;
      break;
    }
  }

  const ts = new Date().toISOString();
  const id = genId('cmp');
  const aiConf = Number(data.ai_confidence ?? 84);
  const status = aiConf >= 75 ? 'AI Verified' : 'Submitted';

  db.prepare(`
    INSERT INTO complaints (
      id, title, description, category, severity, status, lat, lng, address,
      road_id, road_name, ward, zone, district, state, country,
      authority, authority_chain_json, media_urls_json,
      ai_confidence, ai_severity_score, ai_issue_type, ai_source,
      is_duplicate, duplicate_of_id, upvotes, upvoted_by_json, verified_count, verified_by_json,
      reporter_id, reporter_name, reporter_email, created_date, updated_date
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Telangana', 'India', ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, '[]', 0, '[]', ?, ?, ?, ?, ?)
  `).run(
    id,
    data.title,
    data.description,
    data.category,
    data.severity,
    status,
    data.lat,
    data.lng,
    data.address || `${matchedWard.name}, ${matchedWard.zone} Zone, Hyderabad`,
    road?.id || null,
    road?.name || `${matchedWard.name} Local Road`,
    matchedWard.name,
    data.zone || matchedWard.zone,
    data.district || matchedWard.district,
    routing.primaryAuthority,
    JSON.stringify(routing.chain),
    JSON.stringify(data.media_urls),
    aiConf,
    Number(data.ai_severity_score ?? 6.5),
    data.ai_issue_type || data.category,
    data.ai_source || 'fallback',
    isDuplicate,
    duplicateOfId,
    req.user.id,
    req.user.full_name,
    req.user.email,
    ts,
    ts
  );

  // Store AI analysis
  db.prepare(`
    INSERT INTO ai_analyses (id, complaint_id, road_id, authority, original_image, issue_type, confidence, severity_score, duplicate_detection, detection_metadata_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    genId('ai'),
    id,
    road?.id || null,
    routing.primaryAuthority,
    data.media_urls[0] || null,
    data.ai_issue_type || data.category,
    aiConf,
    Number(data.ai_severity_score ?? 6.5),
    isDuplicate,
    JSON.stringify({ source: data.ai_source || 'fallback' }),
    ts
  );

  // Update road counts
  if (road) {
    db.prepare(
      "UPDATE roads SET total_complaints = total_complaints + 1, active_complaints = active_complaints + 1, updated_at = ? WHERE id = ?"
    ).run(ts, road.id);
  }

  // Gamification XP
  awardXp(req.user.id, 'FILE_COMPLAINT', XP_REWARDS.FILE_COMPLAINT, id, `Filed complaint: ${data.title}`);
  if (status === 'AI Verified') {
    awardXp(req.user.id, 'AI_VERIFIED', XP_REWARDS.AI_VERIFIED, id, `AI verified complaint: ${data.title}`);
  }

  writeAudit({
    actor: req.user,
    action: 'COMPLAINT_CREATED',
    entityType: 'complaint',
    entityId: id,
    newValue: status,
    notes: isDuplicate ? `Flagged as duplicate of ${duplicateOfId}` : 'New complaint filed',
  });

  const created = db.prepare('SELECT * FROM complaints WHERE id = ?').get(id);
  res.status(201).json(hydrateComplaint(created));
});

app.patch('/api/complaints/:id', requireAuth, (req, res) => {
  const existing = db.prepare('SELECT * FROM complaints WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'not_found' });

  const { status, contractor_id, notes } = req.body || {};
  const ts = new Date().toISOString();

  if (status && !VALID_STATUSES.includes(status)) {
    return res.status(400).json({ error: 'invalid_status', valid: VALID_STATUSES });
  }

  // Permission check for status transitions / contractor assignment
  if (status && status !== existing.status) {
    const canVerifyOrReject = hasPermission(req.user, 'complaints:verify') || hasPermission(req.user, 'complaints:reject') || hasPermission(req.user, 'admin:complaints');
    const canAssign = hasPermission(req.user, 'complaints:assign') || hasPermission(req.user, 'contractors:assign') || hasPermission(req.user, 'admin:complaints');
    const canRepair = hasPermission(req.user, 'repairs:write') || hasPermission(req.user, 'repairs:update') || hasPermission(req.user, 'admin:complaints');

    if (['Under Review', 'AI Verified', 'Rejected'].includes(status) && !canVerifyOrReject) {
      return res.status(403).json({ error: 'forbidden' });
    }
    if (status === 'Assigned' && !canAssign) {
      return res.status(403).json({ error: 'forbidden' });
    }
    if (['In Progress', 'Resolved'].includes(status) && !canRepair && !canAssign) {
      return res.status(403).json({ error: 'forbidden' });
    }
  }

  let newContractorId = existing.contractor_id;
  let newContractorName = existing.contractor_name;
  if (contractor_id) {
    if (!hasPermission(req.user, 'contractors:assign') && !hasPermission(req.user, 'admin:complaints')) {
      return res.status(403).json({ error: 'forbidden' });
    }
    const con = db.prepare('SELECT * FROM contractors WHERE id = ?').get(contractor_id);
    if (!con) return res.status(404).json({ error: 'contractor_not_found' });
    newContractorId = con.id;
    newContractorName = con.name;
  }

  const nextStatus = status || (contractor_id ? 'Assigned' : existing.status);
  const resolvedAt = nextStatus === 'Resolved' ? ts : existing.resolved_at;
  const assignedAt = contractor_id ? ts : existing.assigned_at;

  db.prepare(`
    UPDATE complaints
    SET status = ?, contractor_id = ?, contractor_name = ?, assigned_by = ?, assigned_at = ?, resolved_at = ?, updated_date = ?
    WHERE id = ?
  `).run(
    nextStatus,
    newContractorId,
    newContractorName,
    contractor_id ? req.user.full_name : existing.assigned_by,
    assignedAt,
    resolvedAt,
    ts,
    existing.id
  );

  // Audit log
  if (nextStatus !== existing.status || contractor_id) {
    writeAudit({
      actor: req.user,
      action: contractor_id ? 'CONTRACTOR_ASSIGNED' : 'STATUS_CHANGED',
      entityType: 'complaint',
      entityId: existing.id,
      oldValue: existing.status,
      newValue: nextStatus,
      notes: notes || (newContractorName ? `Assigned to ${newContractorName}` : ''),
    });

    // Notify reporter
    if (existing.reporter_id) {
      createNotification({
        userId: existing.reporter_id,
        userEmail: existing.reporter_email,
        title: `Complaint ${nextStatus}`,
        message: `Your report "${existing.title}" is now ${nextStatus}${newContractorName ? ` (${newContractorName})` : ''}.`,
        type: nextStatus === 'Resolved' ? 'repair_completed' : 'authority_update',
        link: `/complaints/${existing.id}`,
      });
    }
  }

  // Award +100 XP if newly resolved
  if (nextStatus === 'Resolved' && existing.status !== 'Resolved' && existing.reporter_id) {
    awardXp(existing.reporter_id, 'COMPLAINT_RESOLVED', XP_REWARDS.COMPLAINT_RESOLVED, existing.id, `Complaint resolved: ${existing.title}`);
  }

  // Update road active count & contractor score
  if (existing.road_id) {
    db.prepare(
      "UPDATE roads SET active_complaints = (SELECT COUNT(*) FROM complaints WHERE road_id = roads.id AND status NOT IN ('Resolved', 'Rejected')), updated_at = ? WHERE id = ?"
    ).run(ts, existing.road_id);
  }
  if (newContractorId) recalculateContractorScore(newContractorId);

  const updated = db.prepare('SELECT * FROM complaints WHERE id = ?').get(existing.id);
  res.json(hydrateComplaint(updated));
});

app.post('/api/complaints/:id/upvote', requireAuth, (req, res) => {
  const row = db.prepare('SELECT * FROM complaints WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'not_found' });
  const list = parseJson(row.upvoted_by_json, []);
  const has = list.includes(req.user.id);
  const next = has ? list.filter((x) => x !== req.user.id) : [...list, req.user.id];
  db.prepare('UPDATE complaints SET upvotes = ?, upvoted_by_json = ?, updated_date = ? WHERE id = ?').run(
    next.length,
    JSON.stringify(next),
    new Date().toISOString(),
    row.id
  );
  res.json(hydrateComplaint(db.prepare('SELECT * FROM complaints WHERE id = ?').get(row.id)));
});

app.post('/api/complaints/:id/verify', requireAuth, (req, res) => {
  const row = db.prepare('SELECT * FROM complaints WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'not_found' });
  const list = parseJson(row.verified_by_json, []);
  if (!list.includes(req.user.id)) {
    const next = [...list, req.user.id];
    db.prepare('UPDATE complaints SET verified_count = ?, verified_by_json = ?, updated_date = ? WHERE id = ?').run(
      next.length,
      JSON.stringify(next),
      new Date().toISOString(),
      row.id
    );
    awardXp(req.user.id, 'COMMUNITY_VERIFICATION', XP_REWARDS.COMMUNITY_VERIFICATION, row.id, `Verified complaint: ${row.title}`);
  }
  res.json(hydrateComplaint(db.prepare('SELECT * FROM complaints WHERE id = ?').get(row.id)));
});

// ─── Roads, Wards, Contractors, Authorities, Repairs ──────────────────────────
app.get('/api/roads', (req, res) => {
  let rows = db.prepare('SELECT * FROM roads ORDER BY health_score ASC').all().map(hydrateRoad);
  if (req.query.zone) rows = rows.filter((r) => r.zone === req.query.zone);
  if (req.query.ward) rows = rows.filter((r) => r.ward === req.query.ward);
  res.json(rows);
});

app.get('/api/roads/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM roads WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'not_found' });
  const complaints = db.prepare('SELECT * FROM complaints WHERE road_id = ? ORDER BY created_date DESC').all(row.id).map(hydrateComplaint);
  const repairs = db.prepare('SELECT * FROM repairs WHERE road_id = ? ORDER BY created_date DESC').all(row.id);
  res.json({ ...hydrateRoad(row), complaints, repairs });
});

app.get('/api/wards', (_req, res) => {
  res.json(db.prepare('SELECT * FROM wards ORDER BY health_score DESC').all());
});

app.get('/api/wards/rankings', (req, res) => {
  let rows = db.prepare('SELECT * FROM wards ORDER BY health_score DESC').all();
  if (req.query.zone) rows = rows.filter((w) => w.zone === req.query.zone);
  if (req.query.district) rows = rows.filter((w) => w.district === req.query.district);
  res.json(rows.map((w, i) => ({ ...w, rank: i + 1 })));
});

app.get('/api/wards/:id', (req, res) => {
  const ward = db.prepare('SELECT * FROM wards WHERE id = ? OR LOWER(name) = LOWER(?)').get(req.params.id, req.params.id);
  if (!ward) return res.status(404).json({ error: 'not_found' });
  const roads = db.prepare('SELECT * FROM roads WHERE ward = ?').all(ward.name).map(hydrateRoad);
  const complaints = db.prepare('SELECT * FROM complaints WHERE ward = ? ORDER BY created_date DESC').all(ward.name).map(hydrateComplaint);
  res.json({ ...ward, roads, complaints });
});

app.get('/api/contractors', (_req, res) => {
  res.json(db.prepare('SELECT * FROM contractors ORDER BY accountability_score DESC').all());
});

app.get('/api/authorities', (_req, res) => {
  res.json(db.prepare('SELECT * FROM authorities ORDER BY accountability_score DESC').all());
});

app.get('/api/repairs', (_req, res) => {
  res.json(db.prepare('SELECT * FROM repairs ORDER BY created_date DESC').all());
});

app.post('/api/repairs', requirePermission('repairs:write'), (req, res) => {
  const { road_id, complaint_id, contractor_id, title, description, estimated_cost } = req.body || {};
  const road = db.prepare('SELECT * FROM roads WHERE id = ?').get(road_id);
  if (!road) return res.status(404).json({ error: 'road_not_found' });
  const con = contractor_id ? db.prepare('SELECT * FROM contractors WHERE id = ?').get(contractor_id) : null;
  const ts = new Date().toISOString();
  const id = genId('rep');
  db.prepare(`
    INSERT INTO repairs (id, road_id, road_name, complaint_id, contractor_id, contractor_name, title, description, status, progress_percent, estimated_cost, spent_cost, started_at, created_by, created_date, updated_date)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Assigned', 10, ?, 0, ?, ?, ?, ?)
  `).run(id, road.id, road.name, complaint_id || null, con?.id || null, con?.name || null, title || `Repair on ${road.name}`, description || '', Number(estimated_cost || 0), ts, req.user.id, ts, ts);
  res.status(201).json(db.prepare('SELECT * FROM repairs WHERE id = ?').get(id));
});

app.patch('/api/repairs/:id', requireAuth, (req, res) => {
  if (!hasPermission(req.user, 'repairs:update') && !hasPermission(req.user, 'repairs:write') && !hasPermission(req.user, 'admin:complaints')) {
    return res.status(403).json({ error: 'forbidden' });
  }
  const rep = db.prepare('SELECT * FROM repairs WHERE id = ?').get(req.params.id);
  if (!rep) return res.status(404).json({ error: 'not_found' });
  const { status, progress_percent, spent_cost } = req.body || {};
  const ts = new Date().toISOString();
  const nextStatus = status || rep.status;
  const nextProg = progress_percent !== undefined ? Number(progress_percent) : rep.progress_percent;
  const nextSpent = spent_cost !== undefined ? Number(spent_cost) : rep.spent_cost;
  db.prepare('UPDATE repairs SET status = ?, progress_percent = ?, spent_cost = ?, completed_at = ?, updated_date = ? WHERE id = ?').run(
    nextStatus,
    nextProg,
    nextSpent,
    nextStatus === 'Resolved' ? ts : rep.completed_at,
    ts,
    rep.id
  );
  if (rep.contractor_id) recalculateContractorScore(rep.contractor_id);
  res.json(db.prepare('SELECT * FROM repairs WHERE id = ?').get(rep.id));
});

// ─── Forums (Community Governance) ────────────────────────────────────────────
app.get('/api/forums', (req, res) => {
  let rows = db.prepare('SELECT * FROM forums ORDER BY created_date DESC').all().map(hydrateForum);
  if (req.query.topic && req.query.topic !== 'All') {
    rows = rows.filter((r) => r.topic === req.query.topic);
  }
  if (req.query.author_id) {
    rows = rows.filter((r) => r.author_id === req.query.author_id);
  }
  res.json(rows);
});

app.get('/api/forums/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM forums WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'not_found' });
  db.prepare('UPDATE forums SET views = views + 1 WHERE id = ?').run(row.id);
  res.json(hydrateForum(db.prepare('SELECT * FROM forums WHERE id = ?').get(row.id)));
});

const createForumSchema = z.object({
  title: z.string().min(3).max(200),
  content: z.string().min(5).max(4000),
  topic: z.enum(['Trending', 'Repair Delay', 'Flooding', 'Streetlights', 'Safety']).default('Trending'),
  road_id: z.string().optional().nullable(),
});

app.post('/api/forums', requireAuth, (req, res) => {
  const parsed = createForumSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'invalid_input', details: parsed.error.flatten() });
  const road = parsed.data.road_id ? db.prepare('SELECT * FROM roads WHERE id = ?').get(parsed.data.road_id) : null;
  const ts = new Date().toISOString();
  const id = genId('frm');
  db.prepare(`
    INSERT INTO forums (id, title, content, topic, road_id, road_name, authority_name, ward, zone, author_id, author_name, author_level, upvotes, downvotes, voted_by_json, views, comments_json, created_date, updated_date)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, '{}', 1, '[]', ?, ?)
  `).run(
    id,
    parsed.data.title,
    parsed.data.content,
    parsed.data.topic,
    road?.id || null,
    road?.name || '',
    road?.authority_name || 'GHMC Engineering (Roads & Maintenance) Department',
    road?.ward || req.user.ward || 'Madhapur',
    road?.zone || req.user.zone || 'Serilingampally',
    req.user.id,
    req.user.full_name,
    getLevelForXp(req.user.xp).name,
    ts,
    ts
  );

  awardXp(req.user.id, 'WRITE_POST', XP_REWARDS.WRITE_POST, id, `Created forum post: ${parsed.data.title}`);
  res.status(201).json(hydrateForum(db.prepare('SELECT * FROM forums WHERE id = ?').get(id)));
});

app.post('/api/forums/:id/vote', requireAuth, (req, res) => {
  const row = db.prepare('SELECT * FROM forums WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'not_found' });
  const dir = req.body?.direction === 'down' ? 'down' : 'up';
  const votedBy = parseJson(row.voted_by_json, {});
  const prev = votedBy[req.user.id];

  if (prev === dir) {
    delete votedBy[req.user.id];
  } else {
    votedBy[req.user.id] = dir;
    if (dir === 'up' && prev !== 'up') {
      awardXp(req.user.id, 'UPVOTE_POST', XP_REWARDS.UPVOTE_POST, row.id, `Upvoted post: ${row.title}`);
    }
  }

  const values = Object.values(votedBy);
  const upvotes = values.filter((v) => v === 'up').length + Math.max(0, row.upvotes - Object.values(parseJson(row.voted_by_json, {})).filter((v) => v === 'up').length);
  const downvotes = values.filter((v) => v === 'down').length + Math.max(0, row.downvotes - Object.values(parseJson(row.voted_by_json, {})).filter((v) => v === 'down').length);

  db.prepare('UPDATE forums SET upvotes = ?, downvotes = ?, voted_by_json = ?, updated_date = ? WHERE id = ?').run(
    upvotes,
    downvotes,
    JSON.stringify(votedBy),
    new Date().toISOString(),
    row.id
  );
  res.json(hydrateForum(db.prepare('SELECT * FROM forums WHERE id = ?').get(row.id)));
});

app.post('/api/forums/:id/comments', requireAuth, (req, res) => {
  const row = db.prepare('SELECT * FROM forums WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'not_found' });
  const content = String(req.body?.content || '').trim();
  if (!content) return res.status(400).json({ error: 'empty_comment' });

  const comments = parseJson(row.comments_json, []);
  const comment = {
    id: genId('cmt'),
    author_id: req.user.id,
    author_name: req.user.full_name,
    author_level: getLevelForXp(req.user.xp).name,
    content,
    upvotes: 0,
    upvoted_by: [],
    created_at: new Date().toISOString(),
  };
  comments.push(comment);
  db.prepare('UPDATE forums SET comments_json = ?, updated_date = ? WHERE id = ?').run(
    JSON.stringify(comments),
    new Date().toISOString(),
    row.id
  );

  if (row.author_id && row.author_id !== req.user.id) {
    createNotification({
      userId: row.author_id,
      title: 'New Reply on Your Post',
      message: `${req.user.full_name} replied to "${row.title}".`,
      type: 'comment_reply',
      link: `/governance`,
    });
  }

  res.status(201).json(hydrateForum(db.prepare('SELECT * FROM forums WHERE id = ?').get(row.id)));
});

app.post('/api/forums/:id/comments/:commentId/upvote', requireAuth, (req, res) => {
  const row = db.prepare('SELECT * FROM forums WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'not_found' });
  const comments = parseJson(row.comments_json, []);
  const target = comments.find((c) => c.id === req.params.commentId);
  if (!target) return res.status(404).json({ error: 'comment_not_found' });

  target.upvoted_by = target.upvoted_by || [];
  if (!target.upvoted_by.includes(req.user.id)) {
    target.upvoted_by.push(req.user.id);
    target.upvotes = (target.upvotes || 0) + 1;
    if (target.author_id) {
      awardXp(target.author_id, 'REPLY_UPVOTED', XP_REWARDS.REPLY_UPVOTED, row.id, 'Reply upvoted by community');
    }
  }
  db.prepare('UPDATE forums SET comments_json = ?, updated_date = ? WHERE id = ?').run(
    JSON.stringify(comments),
    new Date().toISOString(),
    row.id
  );
  res.json(hydrateForum(db.prepare('SELECT * FROM forums WHERE id = ?').get(row.id)));
});

// ─── Notifications ────────────────────────────────────────────────────────────
app.get('/api/notifications', requireAuth, (req, res) => {
  const rows = db
    .prepare('SELECT * FROM notifications WHERE user_id = ? OR user_email = ? ORDER BY created_date DESC LIMIT 50')
    .all(req.user.id, req.user.email);
  res.json(rows.map((r) => ({ ...r, is_read: Boolean(r.is_read) })));
});

app.patch('/api/notifications/:id', requireAuth, (req, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(req.params.id, req.user.id);
  res.json({ ok: true });
});

app.post('/api/notifications/read-all', requireAuth, (req, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.user.id);
  res.json({ ok: true });
});

// ─── Analytics, Search, Budgets, Datasets, Offline Sync, Admin ───────────────
app.get('/api/analytics', (req, res) => {
  const data = {
    complaints: db.prepare('SELECT * FROM complaints').all().map(hydrateComplaint),
    roads: db.prepare('SELECT * FROM roads').all().map(hydrateRoad),
    wards: db.prepare('SELECT * FROM wards').all(),
    contractors: db.prepare('SELECT * FROM contractors').all(),
    authorities: db.prepare('SELECT * FROM authorities').all(),
    aiAnalyses: db.prepare('SELECT * FROM ai_analyses').all(),
    datasets: db.prepare('SELECT * FROM datasets ORDER BY upload_date DESC').all(),
  };
  const filters = {
    country: req.query.country || '',
    state: req.query.state || '',
    district: req.query.district || '',
    zone: req.query.zone || '',
    ward: req.query.ward || '',
  };
  res.json(buildAnalytics(data, filters));
});

app.get('/api/search', (req, res) => {
  const q = String(req.query.q || '').toLowerCase().trim();
  if (!q) return res.json({ complaints: [], roads: [], wards: [], contractors: [] });
  res.json({
    complaints: db.prepare('SELECT * FROM complaints WHERE LOWER(title) LIKE ? OR LOWER(ward) LIKE ? LIMIT 10').all(`%${q}%`, `%${q}%`).map(hydrateComplaint),
    roads: db.prepare('SELECT * FROM roads WHERE LOWER(name) LIKE ? OR LOWER(ward) LIKE ? LIMIT 10').all(`%${q}%`, `%${q}%`).map(hydrateRoad),
    wards: db.prepare('SELECT * FROM wards WHERE LOWER(name) LIKE ? OR LOWER(zone) LIKE ? LIMIT 10').all(`%${q}%`, `%${q}%`),
    contractors: db.prepare('SELECT * FROM contractors WHERE LOWER(name) LIKE ? LIMIT 10').all(`%${q}%`),
  });
});

app.get('/api/budgets/summary', (_req, res) => {
  const roads = db.prepare('SELECT allocated_budget, spent_budget, budget_remaining FROM roads').all();
  const allocated = roads.reduce((s, r) => s + Number(r.allocated_budget || 0), 0);
  const spent = roads.reduce((s, r) => s + Number(r.spent_budget || 0), 0);
  res.json({ allocated, spent, remaining: allocated - spent });
});

app.post('/api/sync/offline', requireAuth, (req, res) => {
  const items = Array.isArray(req.body?.reports) ? req.body.reports : [];
  const synced = [];
  for (const item of items) {
    const nearestWard = findNearestWard(item.lat || 17.385, item.lng || 78.4867);
    const routing = resolveAuthorityChain({ ward: nearestWard.name, category: item.category || 'Pothole' });
    const id = genId('cmp');
    const ts = new Date().toISOString();
    db.prepare(`
      INSERT INTO complaints (id, title, description, category, severity, status, lat, lng, address, ward, zone, district, state, country, authority, authority_chain_json, media_urls_json, ai_confidence, ai_severity_score, ai_source, reporter_id, reporter_name, reporter_email, created_date, updated_date)
      VALUES (?, ?, ?, ?, ?, 'Submitted', ?, ?, ?, ?, ?, ?, 'Telangana', 'India', ?, ?, ?, 80, 5.5, 'offline-sync', ?, ?, ?, ?, ?)
    `).run(
      id,
      item.title || 'Offline Road Hazard Report',
      item.description || 'Submitted via offline queue',
      item.category || 'Pothole',
      item.severity || 'Medium',
      Number(item.lat || nearestWard.lat),
      Number(item.lng || nearestWard.lng),
      item.address || `${nearestWard.name}, Hyderabad`,
      nearestWard.name,
      nearestWard.zone,
      nearestWard.district,
      routing.primaryAuthority,
      JSON.stringify(routing.chain),
      JSON.stringify(item.media_urls || []),
      req.user.id,
      req.user.full_name,
      req.user.email,
      ts,
      ts
    );
    awardXp(req.user.id, 'FILE_COMPLAINT', XP_REWARDS.FILE_COMPLAINT, id, 'Synced offline complaint');
    synced.push(id);
  }
  res.json({ ok: true, synced_count: synced.length, synced_ids: synced });
});

app.get('/api/datasets', (_req, res) => {
  res.json(db.prepare('SELECT * FROM datasets ORDER BY upload_date DESC').all());
});

app.post('/api/datasets/upload', requireAuth, (req, res) => {
  if (!hasPermission(req.user, 'admin:users') && !hasPermission(req.user, 'admin:complaints') && req.user.role !== 'super_admin') {
    return res.status(403).json({ error: 'forbidden' });
  }
  const { name, contentBase64, extension } = req.body || {};
  if (!contentBase64) return res.status(400).json({ error: 'missing_file' });
  const base64 = String(contentBase64).split(',').pop();
  const buffer = Buffer.from(base64, 'base64');
  const ext = extension || path.extname(name || 'data.csv').slice(1) || 'csv';
  const dataset = ingestUploadedDataset(db, { name, buffer, extension: ext });
  res.status(201).json(dataset);
});

app.post('/api/datasets/demo-ingest', requireAuth, (req, res) => {
  const sampleCsv = [
    'ward,zone,road_name,health_score',
    'Uppal,LB Nagar,Uppal Main Road,41',
    'Madhapur,Serilingampally,Hitech City Road (Madhapur),85',
    'Charminar,Charminar,Charminar Road,56',
    'Kukatpally,Kukatpally,KPHB Main Road (Kukatpally),66',
  ].join('\n');
  const dataset = ingestUploadedDataset(db, {
    name: 'hyderabad_demo_wards.csv',
    buffer: Buffer.from(sampleCsv, 'utf8'),
    extension: 'csv',
  });
  res.json([dataset]);
});

app.get('/api/users', requirePermission('admin:users'), (_req, res) => {
  const rows = db.prepare('SELECT * FROM users ORDER BY created_at DESC').all();
  res.json(rows.map(safeUser));
});

app.patch('/api/users/:id', requireAuth, (req, res) => {
  const target = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (!target) return res.status(404).json({ error: 'not_found' });

  const isSelf = req.user.id === target.id;
  const isAdmin = hasPermission(req.user, 'admin:users');
  if (!isSelf && !isAdmin) return res.status(403).json({ error: 'forbidden' });

  const { full_name, ward, phone, role, status } = req.body || {};
  const ts = new Date().toISOString();

  if ((role || status) && !isAdmin) {
    return res.status(403).json({ error: 'forbidden' });
  }

  const nextRole = role && roles[role] ? role : target.role;
  const nextStatus = status || target.status;

  db.prepare('UPDATE users SET full_name = ?, ward = ?, phone = ?, role = ?, status = ?, updated_at = ? WHERE id = ?').run(
    full_name ?? target.full_name,
    ward ?? target.ward,
    phone ?? target.phone,
    nextRole,
    nextStatus,
    ts,
    target.id
  );

  if (nextRole !== target.role) {
    writeAudit({
      actor: req.user,
      action: 'ROLE_UPDATED',
      entityType: 'user',
      entityId: target.id,
      oldValue: target.role,
      newValue: nextRole,
    });
  }

  res.json(safeUser(db.prepare('SELECT * FROM users WHERE id = ?').get(target.id)));
});

app.get('/api/audit-logs', requireAuth, (_req, res) => {
  res.json(db.prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 100').all());
});

if (!process.env.VERCEL) {
  app.listen(config.port, () => {
    console.log(`[sadak-saathi-api] Listening on http://localhost:${config.port}`);
  });
}

export default app;
