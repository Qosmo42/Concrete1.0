#!/usr/bin/env node
/**
 * 圣诞树许愿小纸条轻量后端服务（基于 Node 22 内置 node:sqlite 单文件数据库，零外部依赖）
 *
 * 数据库文件：/var/lib/christmas-tree-notes/notes.db（WAL 模式，千条纸条仅约 200~300KB）
 * 启动时若检测到历史 notes.json 且数据库为空，自动无损迁移所有历史小纸条！
 *
 * 多重防刷 / 防脚本刷新机制：
 * 1. HMAC-SHA256 签名一次性算术挑战令牌（绑定客户端 IP + 最小人类停留 1.5s + 5 分钟过期 + SQLite 持久化防重放 Nonce）
 * 2. 隐藏蜜罐字段 (website) 拦截自动表单脚本
 * 3. SQLite 持久化多时间窗 IP 写频控：冷却 30s、每小时最多 5 条、每天最多 15 条；读接口每分钟 25 次；验证码每 5 分钟 12 次
 * 4. SQLite 15 分钟相同内容哈希去重、长度与非法字符过滤、请求体上限 4KB
 * 5. GET /api/notes 支持 ETag / 304 缓存协商，避免高频刷新消耗 I/O
 */

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT || 18920);
const DATA_DIR = process.env.DATA_DIR || '/var/lib/christmas-tree-notes';
const DB_FILE = path.join(DATA_DIR, 'notes.db');
const LEGACY_JSON_FILE = path.join(DATA_DIR, 'notes.json');
const SECRET_FILE = path.join(DATA_DIR, '.hmac-secret');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const UPLOAD_SCOPES = {
  notes: path.join(UPLOADS_DIR, 'notes'),
  santa: path.join(UPLOADS_DIR, 'santa'),
  sleigh: path.join(UPLOADS_DIR, 'sleigh'),
  album: path.join(UPLOADS_DIR, 'album'),
  frame: path.join(UPLOADS_DIR, 'frame'),
};
const SANTA_LETTER_FILE = path.join(DATA_DIR, 'santa-letter.json');
const SLEIGH_LETTER_FILE = path.join(DATA_DIR, 'sleigh-letter.json');
const ALBUM_FILE = path.join(DATA_DIR, 'memory-album.json');
const GROUND_FRAME_FILE = path.join(DATA_DIR, 'ground-frame.json');

const MAX_STORED_NOTES = 2000;   // 单文件 SQLite 最多保留 2000 份历史小纸条/许愿袜
const MAX_RETURN_NOTES = 120;    // 前端每次拉取最新 120 份（树上挂 48 个，弹窗可翻阅 120 份）
const MAX_BODY_BYTES = 65536;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_VIDEO_BYTES = 24 * 1024 * 1024;

const ALLOWED_THEMES = new Set(['pink', 'cream', 'sky', 'red']);
const ALLOWED_STICKERS = new Set(['kitty', 'ribbon', 'snowman', 'star', 'tree', 'bear']);
const ALLOWED_KINDS = new Set(['note', 'sock']);

const MIME_TO_EXT = {
  'image/jpeg': { ext: 'jpg', mediaType: 'image' },
  'image/jpg': { ext: 'jpg', mediaType: 'image' },
  'image/png': { ext: 'png', mediaType: 'image' },
  'image/webp': { ext: 'webp', mediaType: 'image' },
  'image/gif': { ext: 'gif', mediaType: 'image' },
  'video/mp4': { ext: 'mp4', mediaType: 'video' },
  'video/webm': { ext: 'webm', mediaType: 'video' },
  'video/quicktime': { ext: 'mov', mediaType: 'video' },
};
const EXT_TO_MIME = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
};

const DEFAULT_SANTA_LETTER = {
  title: '来自圣诞老人的冬夜来信',
  greeting: '亲爱的你：',
  body: '雪花悄悄落在屋檐上，我刚刚顺着烟囱把满载祝福的礼物袋轻轻放在圣诞树下。\n\n愿你在这个浪漫的冬夜里被温柔包裹，新的一年平安顺遂、所念皆如愿，每天都有像今晚漫天星云与流星一样闪耀的小确幸！\n\n（你可以在页面底部的「圣诞来信」按钮里自定义这封信的文字，并上传专属照片或祝福视频哦～）',
  signature: '踏雪而来的 圣诞老人 🎅',
  photos: [],
  videos: [],
  updatedAt: new Date().toISOString(),
};

const DEFAULT_SLEIGH_LETTER = {
  title: '雪橇旁遗落的浪漫信封',
  greeting: '见字如晤：',
  body: '驯鹿鲁道夫拉着雪橇跑过这片雪地时，一封系着红丝带、封着爱心火漆的信悄悄滑落在了圣诞树旁。\n\n如果今晚抬头看见流星划过、远处群山烟花盛放，请记得——这漫天温柔星光，都是为你准备的冬日浪漫。\n\n（点击下方「自定义信封」即可写下你的专属告白，还能放进珍藏照片与视频哦～）',
  signature: '在雪夜里思念你的人 💌',
  photos: [],
  videos: [],
  updatedAt: new Date().toISOString(),
};

const DEFAULT_ALBUM = {
  title: '冬夜浪漫涂鸦纪念册',
  subtitle: '写给最特别的你 · 我们的星光手账',
  pages: [
    {
      id: 'pg-1',
      title: '✦ 初遇冬夜',
      text: '在漫天飘雪的圣诞树下，每一帧闪亮的瞬间都值得被写进这本涂鸦纪念书里。\n点击右上角「编辑/涂鸦」即可上传照片、手绘涂鸦或自由增减页数哦～',
      bgStyle: 'cream',
      photos: [],
      doodleUrl: '',
    },
    {
      id: 'pg-2',
      title: '🎀 浪漫告白页',
      text: '喜欢和你一起看远山的烟花、听叮当的八音盒，愿以后每一个冬天，我们都像今晚一样温暖相伴。',
      bgStyle: 'pink',
      photos: [],
      doodleUrl: '',
    },
    {
      id: 'pg-3',
      title: '📸 珍藏回忆墙',
      text: '把一起拍下的可爱照片贴在这里，再用画笔和贴纸在周围画满小星星与爱心吧！',
      bgStyle: 'sky',
      photos: [],
      doodleUrl: '',
    },
    {
      id: 'pg-4',
      title: '🌟 新年约定',
      text: '约定好啦：未来要一起去更多地方看烟花、拍更多照片，把这本纪念册一页页填满！',
      bgStyle: 'lavender',
      photos: [],
      doodleUrl: '',
    },
  ],
  updatedAt: new Date().toISOString(),
};

const SEED_NOTES = [
  {
    id: 'seed-1',
    author: '凯蒂小猫',
    content: '愿这个冬夜的每一盏小红灯和小绿灯，都为你照亮温柔闪亮的新一年！',
    theme: 'pink',
    sticker: 'kitty',
    createdAt: '2026-12-24T20:00:00+08:00',
  },
  {
    id: 'seed-2',
    author: '雪夜邮差',
    content: '圣诞快乐呀～记得早点休息，喝一杯热可可，所有好消息都在路上啦！',
    theme: 'cream',
    sticker: 'ribbon',
    createdAt: '2026-12-24T20:15:00+08:00',
  },
  {
    id: 'seed-3',
    author: '小雪人',
    content: '希望新的一年平安喜乐、万事顺意，每天都有像今晚一样璀璨的好心情。',
    theme: 'sky',
    sticker: 'snowman',
    createdAt: '2026-12-24T20:30:00+08:00',
  },
  {
    id: 'seed-4',
    author: '星愿守护者',
    content: '把心愿悄悄挂在圣诞树上吧，点击每一张小纸条都能看到别人的温暖祝福。',
    theme: 'red',
    sticker: 'star',
    createdAt: '2026-12-24T20:45:00+08:00',
  },
  {
    id: 'seed-5',
    author: '焦糖小熊',
    content: 'Merry Christmas! 愿所念皆如愿，所行皆坦途，好运一直伴你左右 ✦',
    theme: 'cream',
    sticker: 'bear',
    createdAt: '2026-12-24T21:00:00+08:00',
  },
];

fs.mkdirSync(DATA_DIR, { recursive: true });
Object.values(UPLOAD_SCOPES).forEach((dir) => fs.mkdirSync(dir, { recursive: true }));

let HMAC_SECRET;
if (fs.existsSync(SECRET_FILE)) {
  HMAC_SECRET = fs.readFileSync(SECRET_FILE, 'utf8').trim();
} else {
  HMAC_SECRET = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(SECRET_FILE, HMAC_SECRET, { mode: 0o600 });
}

// 初始化极简 SQLite 单文件数据库
const db = new DatabaseSync(DB_FILE);
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = NORMAL;
  PRAGMA busy_timeout = 3000;

  CREATE TABLE IF NOT EXISTS notes (
    id TEXT PRIMARY KEY,
    author TEXT NOT NULL,
    content TEXT NOT NULL,
    theme TEXT NOT NULL,
    sticker TEXT NOT NULL,
    content_hash TEXT NOT NULL,
    ip_hash TEXT NOT NULL,
    created_at TEXT NOT NULL,
    created_ms INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_notes_created_ms ON notes(created_ms DESC);
  CREATE INDEX IF NOT EXISTS idx_notes_ip_created ON notes(ip_hash, created_ms DESC);
  CREATE INDEX IF NOT EXISTS idx_notes_hash_created ON notes(content_hash, created_ms DESC);

  CREATE TABLE IF NOT EXISTS used_nonces (
    nonce TEXT PRIMARY KEY,
    expires_ms INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS search_rate (
    ip_hash TEXT PRIMARY KEY,
    last_search_ms INTEGER NOT NULL
  );
`);

// 无损兼容升级：若旧库没有 kind（小纸条/许愿袜）或 photo_url（附带照片）列，自动补齐
const noteCols = new Set(db.prepare('PRAGMA table_info(notes)').all().map((c) => c.name));
if (!noteCols.has('kind')) {
  db.exec("ALTER TABLE notes ADD COLUMN kind TEXT NOT NULL DEFAULT 'note'");
}
if (!noteCols.has('photo_url')) {
  db.exec("ALTER TABLE notes ADD COLUMN photo_url TEXT NOT NULL DEFAULT ''");
}

const stmtCountNotes = db.prepare('SELECT COUNT(*) AS cnt FROM notes');
const stmtSelectNotes = db.prepare(`
  SELECT id, author, content, theme, sticker, kind, photo_url AS photoUrl, created_at AS createdAt
  FROM notes
  ORDER BY created_ms DESC
  LIMIT ?
`);
const stmtSearchByAuthor = db.prepare(`
  SELECT id, author, content, theme, sticker, kind, photo_url AS photoUrl, created_at AS createdAt
  FROM notes
  WHERE author LIKE ? ESCAPE '\\' COLLATE NOCASE
  ORDER BY created_ms DESC
  LIMIT 60
`);
const stmtGetSearchRate = db.prepare('SELECT last_search_ms FROM search_rate WHERE ip_hash = ? LIMIT 1');
const stmtSetSearchRate = db.prepare('INSERT OR REPLACE INTO search_rate (ip_hash, last_search_ms) VALUES (?, ?)');
const stmtPruneSearchRate = db.prepare('DELETE FROM search_rate WHERE last_search_ms < ?');
const stmtInsertNote = db.prepare(`
  INSERT OR IGNORE INTO notes (id, author, content, theme, sticker, kind, photo_url, content_hash, ip_hash, created_at, created_ms)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);
const stmtPruneOldNotes = db.prepare(`
  DELETE FROM notes
  WHERE id NOT IN (
    SELECT id FROM notes ORDER BY created_ms DESC LIMIT ?
  )
`);
const stmtRecentIpWrites = db.prepare(`
  SELECT created_ms FROM notes
  WHERE ip_hash = ? AND created_ms >= ?
  ORDER BY created_ms DESC
`);
const stmtRecentDuplicate = db.prepare(`
  SELECT 1 FROM notes
  WHERE content_hash = ? AND created_ms >= ?
  LIMIT 1
`);
const stmtHasNonce = db.prepare('SELECT 1 FROM used_nonces WHERE nonce = ? LIMIT 1');
const stmtInsertNonce = db.prepare('INSERT OR REPLACE INTO used_nonces (nonce, expires_ms) VALUES (?, ?)');
const stmtPruneNonces = db.prepare('DELETE FROM used_nonces WHERE expires_ms <= ?');

function computeContentHash(text) {
  return crypto.createHash('sha256').update(String(text || '').toLowerCase()).digest('hex');
}

function hashValue(val) {
  return crypto.createHmac('sha256', HMAC_SECRET).update(String(val)).digest('hex').slice(0, 24);
}

/** 首次启动自动从旧版 notes.json 无损迁移至 SQLite（或写入初始示例） */
function initDatabaseData() {
  const { cnt } = stmtCountNotes.get();
  if (cnt > 0) return;

  let initialList = SEED_NOTES;
  let migratedFromLegacy = false;

  if (fs.existsSync(LEGACY_JSON_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(LEGACY_JSON_FILE, 'utf8'));
      if (Array.isArray(parsed) && parsed.length > 0) {
        initialList = parsed;
        migratedFromLegacy = true;
      }
    } catch (err) {
      console.error('[sqlite] failed reading legacy notes.json, using seed:', err.message);
    }
  }

  db.exec('BEGIN');
  try {
    const nowMs = Date.now();
    const baseMs = nowMs - (initialList.length + 2) * 60_000;
    initialList.forEach((n, idx) => {
      const parsedTime = Date.parse(n.createdAt);
      const isSeed = String(n.id || '').startsWith('seed-');
      // 保留历史时间，同时防止未来日期的示例种子排在新留言前面
      let createdMs = Number.isFinite(parsedTime) && !isSeed
        ? Math.min(parsedTime, nowMs - (idx + 1) * 1000)
        : baseMs + (initialList.length - idx) * 60_000;
      const cleanContent = sanitizeText(n.content, 200);
      if (cleanContent.length < 2) return;
      stmtInsertNote.run(
        String(n.id || `migrated-${idx}-${crypto.randomBytes(2).toString('hex')}`),
        sanitizeText(n.author, 20) || '匿名星愿',
        cleanContent,
        ALLOWED_THEMES.has(n.theme) ? n.theme : 'pink',
        ALLOWED_STICKERS.has(n.sticker) ? n.sticker : 'kitty',
        ALLOWED_KINDS.has(n.kind) ? n.kind : (idx === 1 || idx === 3 ? 'sock' : 'note'),
        '',
        computeContentHash(cleanContent),
        'seed',
        n.createdAt || new Date(createdMs).toISOString(),
        createdMs
      );
    });
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  if (migratedFromLegacy) {
    try {
      fs.renameSync(LEGACY_JSON_FILE, `${LEGACY_JSON_FILE}.migrated`);
      console.log(`[sqlite] migrated ${initialList.length} notes from notes.json -> notes.db`);
    } catch (_) {}
  }
}

function sanitizeText(str, maxLen) {
  return String(str || '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function sanitizeMultilineText(str, maxLen) {
  return String(str || '')
    .replace(/\r\n/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, maxLen);
}

function isSafeMediaUrl(url, scope) {
  if (!url || !UPLOAD_SCOPES[scope]) return false;
  const extPattern = (scope === 'santa' || scope === 'sleigh')
    ? '(jpg|jpeg|png|webp|gif|mp4|webm|mov)'
    : '(jpg|jpeg|png|webp|gif)';
  const re = new RegExp(`^\\.\\/api\\/media\\/${scope}\\/[a-zA-Z0-9_-]+\\.${extPattern}$`);
  return re.test(String(url).trim());
}

function readLetterFile(filePath, defaults, scope) {
  try {
    if (fs.existsSync(filePath)) {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      if (parsed && typeof parsed === 'object') {
        return {
          title: sanitizeText(parsed.title, 40) || defaults.title,
          greeting: sanitizeText(parsed.greeting, 40) || defaults.greeting,
          body: sanitizeMultilineText(parsed.body, 2000) || defaults.body,
          signature: sanitizeText(parsed.signature, 40) || defaults.signature,
          photos: Array.isArray(parsed.photos) ? parsed.photos.filter((p) => p && isSafeMediaUrl(p.url, scope)).slice(0, 12) : [],
          videos: Array.isArray(parsed.videos) ? parsed.videos.filter((v) => v && isSafeMediaUrl(v.url, scope)).slice(0, 4) : [],
          updatedAt: parsed.updatedAt || defaults.updatedAt,
        };
      }
    }
  } catch (err) {
    console.error(`[${scope}-letter] read failed:`, err.message);
  }
  return { ...defaults };
}

function writeLetterFile(filePath, raw, defaults, scope) {
  const clean = {
    title: sanitizeText(raw.title, 40) || defaults.title,
    greeting: sanitizeText(raw.greeting, 40) || defaults.greeting,
    body: sanitizeMultilineText(raw.body, 2000) || defaults.body,
    signature: sanitizeText(raw.signature, 40) || defaults.signature,
    photos: Array.isArray(raw.photos)
      ? raw.photos
          .filter((p) => p && isSafeMediaUrl(p.url, scope))
          .slice(0, 12)
          .map((p) => ({ url: String(p.url).trim(), caption: sanitizeText(p.caption, 40) }))
      : [],
    videos: Array.isArray(raw.videos)
      ? raw.videos
          .filter((v) => v && isSafeMediaUrl(v.url, scope))
          .slice(0, 4)
          .map((v) => ({ url: String(v.url).trim(), caption: sanitizeText(v.caption, 40) }))
      : [],
    updatedAt: new Date().toISOString(),
  };
  const tmp = `${filePath}.tmp.${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(clean, null, 2), 'utf8');
  fs.renameSync(tmp, filePath);
  return clean;
}

const ALLOWED_ALBUM_BGS = new Set(['cream', 'pink', 'sky', 'lavender', 'mint']);

function sanitizeAlbum(raw) {
  const src = raw && typeof raw === 'object' ? raw : DEFAULT_ALBUM;
  const rawPages = Array.isArray(src.pages) && src.pages.length > 0 ? src.pages : DEFAULT_ALBUM.pages;
  const pages = rawPages.slice(0, 20).map((pg, idx) => ({
    id: sanitizeText(pg?.id, 24) || `pg-${idx + 1}`,
    title: sanitizeText(pg?.title, 40) || `第 ${idx + 1} 页`,
    text: sanitizeMultilineText(pg?.text, 800),
    bgStyle: ALLOWED_ALBUM_BGS.has(pg?.bgStyle) ? pg.bgStyle : 'cream',
    photos: Array.isArray(pg?.photos)
      ? pg.photos
          .filter((p) => p && isSafeMediaUrl(p.url, 'album'))
          .slice(0, 12)
          .map((p) => ({
            url: String(p.url).trim(),
            caption: sanitizeText(p.caption, 40),
            rot: Math.max(-10, Math.min(10, Number(p.rot) || 0)),
          }))
      : [],
    doodleUrl: isSafeMediaUrl(pg?.doodleUrl, 'album') ? String(pg.doodleUrl).trim() : '',
  }));
  return {
    title: sanitizeText(src.title, 40) || DEFAULT_ALBUM.title,
    subtitle: sanitizeText(src.subtitle, 60) || DEFAULT_ALBUM.subtitle,
    pages,
    updatedAt: new Date().toISOString(),
  };
}

function readAlbumFile() {
  try {
    if (fs.existsSync(ALBUM_FILE)) {
      return sanitizeAlbum(JSON.parse(fs.readFileSync(ALBUM_FILE, 'utf8')));
    }
  } catch (err) {
    console.error('[album] read failed:', err.message);
  }
  return sanitizeAlbum(DEFAULT_ALBUM);
}

function writeAlbumFile(raw) {
  const clean = sanitizeAlbum(raw);
  const tmp = `${ALBUM_FILE}.tmp.${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(clean, null, 2), 'utf8');
  fs.renameSync(tmp, ALBUM_FILE);
  return clean;
}

function readBinaryBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    let aborted = false;
    req.on('data', (chunk) => {
      if (aborted) return;
      size += chunk.length;
      if (size > maxBytes) {
        aborted = true;
        chunks.length = 0;
        reject(Object.assign(new Error(`文件体积超过上限（最大 ${Math.round(maxBytes / 1024 / 1024)} MB）`), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!aborted) resolve(Buffer.concat(chunks));
    });
    req.on('error', (err) => reject(err));
  });
}

const uploadRateMap = new Map();

initDatabaseData();

let notesCache = [];
let totalNotesCount = 0;
let notesEtag = '"xmas-init"';

function refreshCacheFromDb() {
  notesCache = stmtSelectNotes.all(MAX_RETURN_NOTES);
  totalNotesCount = stmtCountNotes.get().cnt;
  const hash = crypto
    .createHash('sha1')
    .update(`${totalNotesCount}:${notesCache.map((n) => n.id).join(',')}`)
    .digest('hex')
    .slice(0, 16);
  notesEtag = `"xmas-${hash}"`;
}

refreshCacheFromDb();

// 内存轻频控表（读接口与验证码接口）
const readRateMap = new Map();
const challengeRateMap = new Map();

function getClientIp(req) {
  const xReal = req.headers['x-real-ip'];
  if (typeof xReal === 'string' && xReal.trim()) return xReal.trim();
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) return xff.split(',')[0].trim();
  return req.socket.remoteAddress || 'unknown';
}

function pruneWindow(arr, windowMs, now) {
  const cutoff = now - windowMs;
  let i = 0;
  while (i < arr.length && arr[i] < cutoff) i++;
  return i > 0 ? arr.slice(i) : arr;
}

function checkRateLimit(map, ip, maxHits, windowMs, now) {
  const list = pruneWindow(map.get(ip) || [], windowMs, now);
  if (list.length >= maxHits) {
    const oldest = list[0];
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    map.set(ip, list);
    return { ok: false, retryAfterSec };
  }
  list.push(now);
  map.set(ip, list);
  return { ok: true, retryAfterSec: 0 };
}

function signToken(payloadObj) {
  const payload = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
  const sig = crypto.createHmac('sha256', HMAC_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyToken(token) {
  if (typeof token !== 'string' || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expected = crypto.createHmac('sha256', HMAC_SECRET).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  try {
    return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

function sendJson(res, statusCode, body, extraHeaders = {}) {
  const payload = JSON.stringify(body);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(payload);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(Object.assign(new Error('请求内容过大'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(JSON.parse(raw || '{}'));
      } catch {
        reject(Object.assign(new Error('请求格式不正确'), { status: 400 }));
      }
    });
    req.on('error', (err) => reject(err));
  });
}

// 定期清理过期 Nonce 与内存限流窗口
setInterval(() => {
  const now = Date.now();
  try {
    stmtPruneNonces.run(now);
    stmtPruneSearchRate.run(now - 10 * 60_000);
  } catch (_) {}
  for (const [ip, list] of readRateMap.entries()) {
    const p = pruneWindow(list, 60_000, now);
    if (p.length === 0) readRateMap.delete(ip);
    else readRateMap.set(ip, p);
  }
  for (const [ip, list] of challengeRateMap.entries()) {
    const p = pruneWindow(list, 5 * 60_000, now);
    if (p.length === 0) challengeRateMap.delete(ip);
    else challengeRateMap.set(ip, p);
  }
}, 60_000).unref();

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${HOST}:${PORT}`);
  const pathname = url.pathname;
  const ip = getClientIp(req);
  const ipHash = hashValue(ip);
  const now = Date.now();

  if (req.method === 'GET' && pathname === '/api/health') {
    return sendJson(res, 200, { ok: true, storage: 'sqlite', count: totalNotesCount, uploadsDir: UPLOADS_DIR });
  }

  // 0.1 读取/保存圣诞老人来信与雪地浪漫信封配置（均支持文字、照片与视频）
  if (req.method === 'GET' && pathname === '/api/santa-letter') {
    return sendJson(res, 200, { letter: readLetterFile(SANTA_LETTER_FILE, DEFAULT_SANTA_LETTER, 'santa') });
  }
  if ((req.method === 'PUT' || req.method === 'POST') && pathname === '/api/santa-letter') {
    let body;
    try { body = await readJsonBody(req); } catch (err) { return sendJson(res, err.status || 400, { error: err.message || '请求异常' }); }
    try {
      return sendJson(res, 200, { ok: true, letter: writeLetterFile(SANTA_LETTER_FILE, body, DEFAULT_SANTA_LETTER, 'santa') });
    } catch (err) {
      console.error('[santa-letter] save failed:', err);
      return sendJson(res, 500, { error: '保存圣诞老人来信失败' });
    }
  }

  if (req.method === 'GET' && pathname === '/api/sleigh-letter') {
    return sendJson(res, 200, { letter: readLetterFile(SLEIGH_LETTER_FILE, DEFAULT_SLEIGH_LETTER, 'sleigh') });
  }
  if ((req.method === 'PUT' || req.method === 'POST') && pathname === '/api/sleigh-letter') {
    let body;
    try { body = await readJsonBody(req); } catch (err) { return sendJson(res, err.status || 400, { error: err.message || '请求异常' }); }
    try {
      return sendJson(res, 200, { ok: true, letter: writeLetterFile(SLEIGH_LETTER_FILE, body, DEFAULT_SLEIGH_LETTER, 'sleigh') });
    } catch (err) {
      console.error('[sleigh-letter] save failed:', err);
      return sendJson(res, 500, { error: '保存雪地浪漫信封失败' });
    }
  }

  // 0.15 读取/保存长椅涂鸦电子纪念相册（支持自定义页数、每页照片墙与手绘涂鸦层）
  if (req.method === 'GET' && pathname === '/api/album') {
    return sendJson(res, 200, { album: readAlbumFile() });
  }
  if ((req.method === 'PUT' || req.method === 'POST') && pathname === '/api/album') {
    let body;
    try { body = await readJsonBody(req); } catch (err) { return sendJson(res, err.status || 400, { error: err.message || '请求异常' }); }
    try {
      return sendJson(res, 200, { ok: true, album: writeAlbumFile(body) });
    } catch (err) {
      console.error('[album] save failed:', err);
      return sendJson(res, 500, { error: '保存纪念相册失败' });
    }
  }

  // 0.16 读取/保存雪地掉落大相框的展示照片配置
  if (req.method === 'GET' && pathname === '/api/ground-frame') {
    let frame = { photoUrl: '', caption: '', updatedAt: '' };
    try {
      if (fs.existsSync(GROUND_FRAME_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(GROUND_FRAME_FILE, 'utf8'));
        if (parsed && typeof parsed === 'object') {
          frame = {
            photoUrl: isSafeMediaUrl(parsed.photoUrl, 'frame') ? String(parsed.photoUrl).trim() : '',
            caption: sanitizeText(parsed.caption, 40),
            updatedAt: parsed.updatedAt || '',
          };
        }
      }
    } catch (err) {
      console.error('[ground-frame] read failed:', err.message);
    }
    return sendJson(res, 200, { frame });
  }
  if ((req.method === 'PUT' || req.method === 'POST') && pathname === '/api/ground-frame') {
    let body;
    try { body = await readJsonBody(req); } catch (err) { return sendJson(res, err.status || 400, { error: err.message || '请求异常' }); }
    try {
      const saved = {
        photoUrl: isSafeMediaUrl(body?.photoUrl, 'frame') ? String(body.photoUrl).trim() : '',
        caption: sanitizeText(body?.caption, 40),
        updatedAt: new Date().toISOString(),
      };
      fs.writeFileSync(GROUND_FRAME_FILE, JSON.stringify(saved, null, 2), 'utf8');
      return sendJson(res, 200, { ok: true, frame: saved });
    } catch (err) {
      console.error('[ground-frame] save failed:', err);
      return sendJson(res, 500, { error: '保存雪地相框照片失败' });
    }
  }

  // 0.2 上传照片或视频到圣诞树专属目录（/uploads/{notes,santa,sleigh,album,frame}）
  if (req.method === 'POST' && pathname === '/api/upload') {
    const rawScope = url.searchParams.get('scope') || 'notes';
    const scope = UPLOAD_SCOPES[rawScope] ? rawScope : 'notes';
    const rl = checkRateLimit(uploadRateMap, ip, 60, 10 * 60_000, now);
    if (!rl.ok) {
      return sendJson(res, 429, { error: `上传太频繁啦，请 ${rl.retryAfterSec} 秒后再试` });
    }
    const rawMime = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    const spec = MIME_TO_EXT[rawMime];
    if (!spec) {
      return sendJson(res, 415, { error: '暂仅支持 JPG / PNG / WebP / GIF 图片或 MP4 / WebM / MOV 视频' });
    }
    if ((scope === 'notes' || scope === 'album' || scope === 'frame') && spec.mediaType !== 'image') {
      return sendJson(res, 415, { error: '该区域仅支持上传照片或涂鸦图片哦' });
    }
    const maxBytes = spec.mediaType === 'video' ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
    let buf;
    try {
      buf = await readBinaryBody(req, maxBytes);
    } catch (err) {
      return sendJson(res, err.status || 400, { error: err.message || '上传失败' });
    }
    if (!buf || buf.length < 32) {
      return sendJson(res, 400, { error: '上传文件内容为空' });
    }
    const filename = `${now}-${crypto.randomBytes(5).toString('hex')}.${spec.ext}`;
    const targetDir = UPLOAD_SCOPES[scope];
    const targetPath = path.join(targetDir, filename);
    fs.writeFileSync(targetPath, buf);
    return sendJson(res, 201, {
      ok: true,
      url: `./api/media/${scope}/${filename}`,
      type: spec.mediaType,
      size: buf.length,
    });
  }

  // 0.3 安全读取圣诞树目录下的照片与视频（支持 Range 分段流式播放）
  const mediaMatch = /^\/api\/media\/(notes|santa|sleigh|album|frame)\/([a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp|gif|mp4|webm|mov))$/.exec(pathname);
  if (req.method === 'GET' && mediaMatch) {
    const [, scope, filename, ext] = mediaMatch;
    const targetDir = UPLOAD_SCOPES[scope];
    const fullPath = path.join(targetDir, filename);
    if (!fullPath.startsWith(targetDir) || !fs.existsSync(fullPath)) {
      return sendJson(res, 404, { error: '文件不存在' });
    }
    const st = fs.statSync(fullPath);
    const mime = EXT_TO_MIME[ext.toLowerCase()] || 'application/octet-stream';
    const range = req.headers.range;
    if (range) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (m) {
        const start = m[1] ? Number.parseInt(m[1], 10) : 0;
        const end = m[2] ? Math.min(st.size - 1, Number.parseInt(m[2], 10)) : st.size - 1;
        if (start <= end && start < st.size) {
          res.writeHead(206, {
            'Content-Type': mime,
            'Content-Range': `bytes ${start}-${end}/${st.size}`,
            'Accept-Ranges': 'bytes',
            'Content-Length': String(end - start + 1),
            'Cache-Control': 'public, max-age=604800',
            'X-Content-Type-Options': 'nosniff',
          });
          fs.createReadStream(fullPath, { start, end }).pipe(res);
          return;
        }
      }
    }
    res.writeHead(200, {
      'Content-Type': mime,
      'Content-Length': String(st.size),
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'public, max-age=604800',
      'X-Content-Type-Options': 'nosniff',
    });
    fs.createReadStream(fullPath).pipe(res);
    return;
  }

  // 1. 拉取小纸条列表（带 ETag / 304 与防刷限流）
  if (req.method === 'GET' && pathname === '/api/notes') {
    const rl = checkRateLimit(readRateMap, ip, 25, 60_000, now);
    if (!rl.ok) {
      return sendJson(
        res,
        429,
        { error: `刷新太频繁啦，请 ${rl.retryAfterSec} 秒后再试` },
        { 'Retry-After': String(rl.retryAfterSec) }
      );
    }

    if (req.headers['if-none-match'] === notesEtag) {
      res.writeHead(304, { ETag: notesEtag, 'Cache-Control': 'private, max-age=10' });
      return res.end();
    }

    return sendJson(
      res,
      200,
      { notes: notesCache, total: totalNotesCount },
      { ETag: notesEtag, 'Cache-Control': 'private, max-age=10' }
    );
  }

  // 1.5 按姓名模糊搜索小纸条（同一 IP 每 30 秒仅允许搜索一次，SQLite 持久化限流）
  if (req.method === 'GET' && pathname === '/api/notes/search') {
    const rawKeyword = url.searchParams.get('author') || url.searchParams.get('q') || '';
    const keyword = sanitizeText(rawKeyword, 20);
    if (keyword.length < 1) {
      return sendJson(res, 400, { error: '请输入要搜索的姓名关键词（1~20 字）' });
    }

    const row = stmtGetSearchRate.get(ipHash);
    if (row && now - row.last_search_ms < 30_000) {
      const waitSec = Math.ceil((30_000 - (now - row.last_search_ms)) / 1000);
      return sendJson(
        res,
        429,
        { error: `搜索太频繁啦，请 ${waitSec} 秒后再按姓名搜索`, retryAfter: waitSec },
        { 'Retry-After': String(waitSec) }
      );
    }

    stmtSetSearchRate.run(ipHash, now);
    const escaped = keyword.replace(/[\\%_]/g, '\\$&');
    const matched = stmtSearchByAuthor.all(`%${escaped}%`);
    return sendJson(res, 200, {
      notes: matched,
      total: matched.length,
      query: keyword,
      cooldownSec: 30,
    });
  }

  // 2. 获取一次性防脚本验证题
  if (req.method === 'GET' && pathname === '/api/challenge') {
    const rl = checkRateLimit(challengeRateMap, ip, 12, 5 * 60_000, now);
    if (!rl.ok) {
      return sendJson(
        res,
        429,
        { error: `获取验证题太频繁啦，请 ${rl.retryAfterSec} 秒后再试` },
        { 'Retry-After': String(rl.retryAfterSec) }
      );
    }

    const a = 1 + crypto.randomInt(0, 9);
    const b = 1 + crypto.randomInt(0, 9);
    const nonce = crypto.randomBytes(12).toString('hex');
    const expiresAt = now + 5 * 60_000;
    const token = signToken({
      n: nonce,
      a: hashValue(String(a + b)),
      ip: ipHash,
      iat: now,
      exp: expiresAt,
    });

    return sendJson(res, 200, {
      token,
      question: `${a} + ${b} = ?`,
      minDelayMs: 1500,
    });
  }

  // 3. 写入小纸条到 SQLite（全链路持久化防刷）
  if (req.method === 'POST' && pathname === '/api/notes') {
    const ct = String(req.headers['content-type'] || '').toLowerCase();
    if (!ct.includes('application/json')) {
      return sendJson(res, 415, { error: '请使用 JSON 格式提交' });
    }

    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      return sendJson(res, err.status || 400, { error: err.message || '请求异常' });
    }

    if (body.website && String(body.website).trim() !== '') {
      return sendJson(res, 400, { error: '校验未通过' });
    }

    const claims = verifyToken(body.challengeToken);
    if (!claims) {
      return sendJson(res, 403, { error: '验证凭证无效，请刷新验证码后重试' });
    }
    if (claims.exp < now) {
      return sendJson(res, 403, { error: '验证题已过期，请刷新后重试' });
    }
    if (claims.ip !== ipHash) {
      return sendJson(res, 403, { error: '网络环境发生变化，请重新打开写纸条窗口' });
    }
    if (stmtHasNonce.get(claims.n)) {
      return sendJson(res, 403, { error: '请勿重复提交同一张验证凭证' });
    }
    if (now - Number(claims.iat || 0) < 1500) {
      return sendJson(res, 429, { error: '提交太快啦，请稍等 2 秒再挂上圣诞树' });
    }

    const userAns = String(body.challengeAnswer ?? '').trim();
    if (hashValue(userAns) !== claims.a) {
      return sendJson(res, 400, { error: '验证算术答案不对哦，请重新计算' });
    }

    // 基于 SQLite 持久化记录校验该 IP 的 30s 冷却 / 每小时 5 条 / 每天 15 条上限
    const recentWrites = stmtRecentIpWrites.all(ipHash, now - 24 * 60 * 60_000);
    if (recentWrites.length > 0) {
      const latestMs = recentWrites[0].created_ms;
      if (now - latestMs < 30_000) {
        const waitSec = Math.ceil((30_000 - (now - latestMs)) / 1000);
        return sendJson(
          res,
          429,
          { error: `写得太快啦，请 ${waitSec} 秒后再挂下一张小纸条`, retryAfter: waitSec },
          { 'Retry-After': String(waitSec) }
        );
      }
      const hourCount = recentWrites.filter((r) => r.created_ms >= now - 60 * 60_000).length;
      if (hourCount >= 5) {
        return sendJson(res, 429, { error: '这一小时已经挂了 5 张小纸条啦，休息一下再写吧' });
      }
      if (recentWrites.length >= 15) {
        return sendJson(res, 429, { error: '今天写的小纸条已经达到上限（15 张），明天再来许愿吧' });
      }
    }

    const content = sanitizeText(body.content, 200);
    const author = sanitizeText(body.author, 20) || '匿名星愿';
    const theme = ALLOWED_THEMES.has(body.theme) ? body.theme : 'pink';
    const sticker = ALLOWED_STICKERS.has(body.sticker) ? body.sticker : 'kitty';
    const kind = ALLOWED_KINDS.has(body.kind) ? body.kind : 'note';
    const photoUrl = isSafeMediaUrl(body.photoUrl, 'notes') ? String(body.photoUrl).trim() : '';

    if (content.length < 2) {
      return sendJson(res, 400, { error: '祝福内容至少需要写 2 个字哦' });
    }

    const contentHash = computeContentHash(`${kind}:${content}:${photoUrl}`);
    if (stmtRecentDuplicate.get(contentHash, now - 15 * 60_000)) {
      return sendJson(res, 409, { error: '这条相同的祝福刚刚已经挂上去啦，换一句新的吧' });
    }

    const newNote = {
      id: `note-${now}-${crypto.randomBytes(3).toString('hex')}`,
      author,
      content,
      theme,
      sticker,
      kind,
      photoUrl,
      createdAt: new Date(now).toISOString(),
    };

    db.exec('BEGIN');
    try {
      stmtInsertNonce.run(claims.n, claims.exp);
      stmtInsertNote.run(
        newNote.id,
        newNote.author,
        newNote.content,
        newNote.theme,
        newNote.sticker,
        newNote.kind,
        newNote.photoUrl,
        contentHash,
        ipHash,
        newNote.createdAt,
        now
      );
      stmtPruneOldNotes.run(MAX_STORED_NOTES);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      console.error('[sqlite] write failed:', err);
      return sendJson(res, 500, { error: '保存失败，请稍后重试' });
    }

    refreshCacheFromDb();
    return sendJson(res, 201, { note: newNote, total: totalNotesCount });
  }

  return sendJson(res, 404, { error: 'Not Found' });
});

server.listen(PORT, HOST, () => {
  console.log(`[christmas-tree-notes] SQLite server listening on http://${HOST}:${PORT} (db: ${DB_FILE}, notes: ${totalNotesCount})`);
});
