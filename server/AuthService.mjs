import crypto from 'node:crypto';
import { JOURNEY_TITLES } from '../src/game/CityNotes.js';
import path from 'node:path';
import { promisify } from 'node:util';
import {
  AUTHOR_INFINITE_COINS,
  DEFAULT_SESSION_TTL_MS,
  createSqliteStore,
  getSaveReceipt,
  isAuthorAccount,
  normalizeProfile,
} from './SqliteStore.mjs';
import { createContentModerator, makeSafeResidentName } from './ContentModeration.mjs';

const scryptAsync = promisify(crypto.scrypt);

/**
 * 网上柳州 · SQLite WAL 服务端账号 / 邀请码 / 递增居民编号 / 实时云存档服务（AuthService）
 *
 * - 底层由 SqliteStore（Node.js 内置 node:sqlite WAL 模式）提供事务与高并发持久化
 * - 密码采用异步 scrypt(64B) + 随机盐 + timingSafeEqual（绝不阻塞主事件循环）
 * - 唯一递增居民编号：45020220260001, 45020220260002, ...
 * - 每位新居民自动分配 1 个 3 次好友裂变邀请码（LZ-XXXXX）
 * - 内置每 IP 令牌桶限流（登录 12/min、注册 6/min）
 * - 同时为 MultiplayerServer 提供毫秒级轻量化会话鉴权与批量实时坐标存档接口
 */

const MAX_BODY_BYTES = 2 * 1024 * 1024; // 2MB（支持 3D 蓝底证件照 PNG base64）
const SESSION_TTL_MS = DEFAULT_SESSION_TTL_MS; // 30 天持久化会话
const USERNAME_RE = /^[\u4e00-\u9fa5A-Za-z0-9_-]{3,20}$/;
const TOKEN_RE = /^[A-Za-z0-9_-]{16,256}$/;
const REFERRAL_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const LOGIN_IP_RATE_CAPACITY = 60;
const LOGIN_ACCOUNT_RATE_CAPACITY = 12;
const LOGIN_RATE_WINDOW_MS = 60 * 1000;
const REGISTER_IP_RATE_CAPACITY = 30;
const REGISTER_ACCOUNT_RATE_CAPACITY = 6;
const REGISTER_RATE_WINDOW_MS = 60 * 1000;
const BOOTSTRAP_PUBLIC_CACHE_TTL_MS = 3000;
const LEADERBOARD_SUMMARY_CACHE_TTL_MS = 4000;
const MAX_LB_SUMMARY_CACHE_ENTRIES = 512;
const NAME_CHECK_RATE_CAPACITY = 20;
const NAME_CHECK_RATE_WINDOW_MS = 60 * 1000;
const LEADERBOARD_SUBMIT_RATE_CAPACITY = 30;
const LEADERBOARD_SUBMIT_RATE_WINDOW_MS = 60 * 1000;
const REPORT_RATE_CAPACITY = 6;
const REPORT_RATE_WINDOW_MS = 60 * 1000;
const CLIENT_ERROR_RATE_CAPACITY = 20;
const CLIENT_ERROR_RATE_WINDOW_MS = 60 * 1000;
const O2O_ANALYTICS_RATE_CAPACITY = 30;
const O2O_ANALYTICS_RATE_WINDOW_MS = 60 * 1000;
const FRIEND_REQUEST_RATE_CAPACITY = 20;
const FRIEND_REQUEST_RATE_WINDOW_MS = 60 * 1000;
const RECOVERY_LOOKUP_IP_RATE_CAPACITY = 16;
const RECOVERY_LOOKUP_ACCOUNT_RATE_CAPACITY = 8;
const RECOVERY_LOOKUP_RATE_WINDOW_MS = 5 * 60 * 1000;
const RECOVERY_RESET_IP_RATE_CAPACITY = 10;
const RECOVERY_RESET_ACCOUNT_RATE_CAPACITY = 5;
const RECOVERY_RESET_RATE_WINDOW_MS = 15 * 60 * 1000;
const MAX_RATE_BUCKETS = 4096;

// 系统预置称号白名单（由游戏进度/里程碑自动颁发，无需送去腾讯云 TMS 重复计费审核）
const SYSTEM_PRESET_TITLES = new Set([
  ...JOURNEY_TITLES.map(t=>t.title),
  '柳州新市民',
  '龙城千人见证官',
  '街头主理人',
  '龙城潮玩客',
  '柳江合伙人',
  '百里柳江大亨',
  '龙城置业领袖',
  '百里柳江巨擘',
  '龙城首席传奇',
  '柳江新锐玩家',
  '东门夜潮达人',
  '风情港主理人',
  '百里柳江领航员',
  '窑埠华灯掌柜',
  '龙城名流典范',
  '紫荆荣耀巨子',
  '柳州传奇大亨',
]);

function normalizeIp(raw) {
  if (typeof raw !== 'string') return '';
  let ip = raw.trim();
  if (!ip) return '';
  if (ip.startsWith('::ffff:')) ip = ip.slice(7);
  return ip;
}

export function isLoopbackIp(ip) {
  const clean = normalizeIp(ip);
  return clean === '127.0.0.1' || clean === '::1' || clean === 'localhost';
}

export function getClientIp(req) {
  const peerIp = normalizeIp(req?.socket?.remoteAddress || '');
  // 仅当直连来源是本机反代（Caddy）时信任 X-Real-IP / X-Forwarded-For，防外网伪造
  if (isLoopbackIp(peerIp)) {
    const xReal = normalizeIp(req?.headers?.['x-real-ip'] || '');
    if (xReal) return xReal;
    const xff = req?.headers?.['x-forwarded-for'];
    if (typeof xff === 'string' && xff.trim()) {
      // 取最右侧由可信反代追加的跳点，避免客户端在左侧伪造 X-Forwarded-For 绕过限流与风控
      const parts = xff.split(',').map((p) => normalizeIp(p)).filter(Boolean);
      const last = parts.length > 0 ? parts[parts.length - 1] : '';
      if (last) return last;
    }
  }
  return peerIp || 'unknown';
}

export function isLoopbackRateExempt(clientIp) {
  if (!isLoopbackIp(clientIp)) return false;
  if (process.env.ALLOW_LOCAL_STRESS === '0') return false;
  return process.env.ALLOW_LOCAL_STRESS === '1' || process.env.NODE_ENV !== 'production';
}

function createIpTokenBucketLimiter({ capacity, windowMs }) {
  const buckets = new Map();
  const refillPerMs = capacity / windowMs;

  return function consume(ip, now = Date.now()) {
    if (isLoopbackRateExempt(ip)) {
      return { allowed: true, retryAfterSec: 0 };
    }
    let entry = buckets.get(ip);
    if (!entry) {
      if (buckets.size >= MAX_RATE_BUCKETS) {
        const cutoff = now - windowMs * 2;
        for (const [k, v] of buckets) {
          if (v.lastMs < cutoff) buckets.delete(k);
        }
        if (buckets.size >= MAX_RATE_BUCKETS) {
          const oldestKey = buckets.keys().next().value;
          if (oldestKey !== undefined) buckets.delete(oldestKey);
        }
      }
      entry = { tokens: capacity - 1, lastMs: now };
      buckets.set(ip, entry);
      return { allowed: true, retryAfterSec: 0 };
    }

    const elapsed = Math.max(0, now - entry.lastMs);
    entry.tokens = Math.min(capacity, entry.tokens + elapsed * refillPerMs);
    entry.lastMs = now;

    if (entry.tokens < 1) {
      const neededMs = Math.ceil((1 - entry.tokens) / refillPerMs);
      return { allowed: false, retryAfterSec: Math.max(1, Math.ceil(neededMs / 1000)) };
    }

    entry.tokens -= 1;
    return { allowed: true, retryAfterSec: 0 };
  };
}

function createUserTokenBucketLimiter({ capacity, windowMs }) {
  const buckets = new Map();
  const refillPerMs = capacity / windowMs;

  return function consume(userKey, clientIp = '', now = Date.now()) {
    if (isLoopbackRateExempt(clientIp)) {
      return { allowed: true, retryAfterSec: 0 };
    }
    let entry = buckets.get(userKey);
    if (!entry) {
      if (buckets.size >= MAX_RATE_BUCKETS) {
        const cutoff = now - windowMs * 2;
        for (const [k, v] of buckets) {
          if (v.lastMs < cutoff) buckets.delete(k);
        }
        if (buckets.size >= MAX_RATE_BUCKETS) {
          const oldestKey = buckets.keys().next().value;
          if (oldestKey !== undefined) buckets.delete(oldestKey);
        }
      }
      entry = { tokens: capacity - 1, lastMs: now };
      buckets.set(userKey, entry);
      return { allowed: true, retryAfterSec: 0 };
    }

    const elapsed = Math.max(0, now - entry.lastMs);
    entry.tokens = Math.min(capacity, entry.tokens + elapsed * refillPerMs);
    entry.lastMs = now;

    if (entry.tokens < 1) {
      const neededMs = Math.ceil((1 - entry.tokens) / refillPerMs);
      return { allowed: false, retryAfterSec: Math.max(1, Math.ceil(neededMs / 1000)) };
    }

    entry.tokens -= 1;
    return { allowed: true, retryAfterSec: 0 };
  };
}

function stripCleanText(raw, maxLen = 200) {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f<>]/g, '')
    .trim()
    .slice(0, maxLen);
}

function parseQueryParams(rawUrl) {
  const qIndex = typeof rawUrl === 'string' ? rawUrl.indexOf('?') : -1;
  if (qIndex === -1) return new URLSearchParams();
  try {
    return new URLSearchParams(rawUrl.slice(qIndex + 1));
  } catch {
    return new URLSearchParams();
  }
}

export async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await scryptAsync(password, salt, 64);
  return { salt, hash: derived.toString('hex') };
}

export function normalizeSecurityAnswer(raw) {
  if (typeof raw !== 'string') return '';
  return raw.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, '');
}

async function verifyPassword(password, salt, expectedHashHex) {
  if (typeof password !== 'string' || !salt || !expectedHashHex) return false;
  try {
    const derived = await scryptAsync(password, salt, 64);
    const expected = Buffer.from(expectedHashHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function generateReferralCode(existsFn) {
  for (let attempt = 0; attempt < 64; attempt++) {
    const bytes = crypto.randomBytes(5);
    let suffix = '';
    for (let i = 0; i < 5; i++) {
      suffix += REFERRAL_ALPHABET[bytes[i] % REFERRAL_ALPHABET.length];
    }
    const code = `LZ-${suffix}`;
    if (!existsFn(code)) return code;
  }
  return `LZ-${crypto.randomBytes(3).toString('hex').toUpperCase().slice(0, 5)}`;
}

function sendJson(res, statusCode, payload, extraHeaders = null) {
  if (!res || res.headersSent || res.writableEnded || res.destroyed) {
    try {
      if (res && !res.writableEnded && !res.destroyed) res.destroy();
    } catch {}
    return;
  }
  const body = Buffer.from(JSON.stringify(payload), 'utf8');
  try {
    res.writeHead(statusCode, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Length': String(body.byteLength),
      ...(extraHeaders || {}),
    });
    res.end(body);
  } catch {
    try {
      res.destroy();
    } catch {}
  }
}

function readJsonBody(req, maxBytes = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let settled = false;

    const cleanup = () => {
      req.off('data', onData);
      req.off('end', onEnd);
      req.off('error', onError);
      req.off('aborted', onAborted);
      req.off('close', onClose);
      chunks.length = 0;
    };

    const fail = (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };

    const onData = (chunk) => {
      if (settled) return;
      total += chunk.length;
      if (total > maxBytes) {
        const err = new Error('请求体过大（上限 2MB）');
        err.statusCode = 413;
        fail(err);
        req.resume();
        return;
      }
      chunks.push(chunk);
    };

    const onEnd = () => {
      if (settled) return;
      settled = true;
      const raw = total === 0 ? '' : Buffer.concat(chunks).toString('utf8');
      cleanup();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(raw);
        resolve(parsed && typeof parsed === 'object' ? parsed : {});
      } catch {
        const err = new Error('无效的 JSON 请求体');
        err.statusCode = 400;
        reject(err);
      }
    };

    const onError = (err) => {
      fail(err);
    };

    const onAborted = () => {
      const err = new Error('客户端中断请求');
      err.statusCode = 400;
      err.code = 'ECONNRESET';
      fail(err);
    };

    const onClose = () => {
      if (!settled && !req.complete) {
        const err = new Error('客户端连接提前关闭');
        err.statusCode = 400;
        err.code = 'ECONNRESET';
        fail(err);
      }
    };

    req.on('data', onData);
    req.on('end', onEnd);
    req.on('error', onError);
    req.on('aborted', onAborted);
    req.on('close', onClose);
  });
}

function normalizeToken(raw) {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  return TOKEN_RE.test(trimmed) ? trimmed : '';
}

function extractBearerToken(req) {
  const auth = req.headers && (req.headers.authorization || req.headers.Authorization);
  if (!auth || typeof auth !== 'string') return '';
  const m = auth.match(/^Bearer\s+([A-Za-z0-9_-]{16,256})$/i);
  return m ? m[1] : '';
}

function extractQueryToken(req) {
  const rawUrl = req.url || '';
  const qIndex = rawUrl.indexOf('?');
  if (qIndex === -1) return '';
  try {
    const params = new URLSearchParams(rawUrl.slice(qIndex + 1));
    return normalizeToken(params.get('token') || '');
  } catch {
    return '';
  }
}

export function createAuthService({
  dataDir,
  moderator: injectedModerator = null,
  buildVersion: initialBuildVersion = 'dev',
  getBuildVersion: getBuildVersionFn = null,
}) {
  const dir = path.resolve(dataDir);
  const store = createSqliteStore({ dataDir: dir });
  const moderator = injectedModerator || createContentModerator({ dataDir: dir });
  let multiplayer = null;
  let storeClosed = false;
  let currentBuildVersion = typeof initialBuildVersion === 'string' && initialBuildVersion.trim()
    ? initialBuildVersion.trim()
    : 'dev';

  function resolveBuildVersion() {
    if (typeof getBuildVersionFn === 'function') {
      try {
        const v = getBuildVersionFn();
        if (typeof v === 'string' && v.trim()) return v.trim();
      } catch {}
    }
    return currentBuildVersion;
  }

  function setBuildVersion(v) {
    if (typeof v === 'string' && v.trim()) {
      currentBuildVersion = v.trim();
    }
  }

  // 启动时将 SQLite 动态敏感词库、审核审计日志监听器与 7 天持久化 TMS 缓存接入 ContentModeration
  moderator.setDynamicWordsProvider?.(() => {
    if (storeClosed) return [];
    try {
      return store.getEnabledModerationWords();
    } catch {
      return [];
    }
  });
  moderator.setPersistentCacheAdapter?.({
    get: (cacheKey, now) => {
      if (storeClosed) return null;
      return store.getModerationCacheEntry(cacheKey, now);
    },
    set: (cacheKey, result, expiresAt, now) => {
      if (storeClosed) return false;
      return store.setModerationCacheEntry(cacheKey, result, expiresAt, now);
    },
  });
  moderator.setLogListener?.((ev) => {
    if (storeClosed || !ev || typeof ev !== 'object') return;
    try {
      store.logModerationEvent({
        scene: ev.scene || 'chat',
        userId: ev.userId || '',
        username: ev.username || '',
        nick: ev.nick || '',
        originalText: ev.originalText || ev.text || '',
        action: ev.action || 'block',
        reason: ev.reason || ev.label || '',
        matchedTerms: Array.isArray(ev.matchedTerms) ? ev.matchedTerms : [],
        source: ev.source || 'local',
        createdAt: ev.createdAt || ev.ts || Date.now(),
      });
    } catch {
      // 审核日志入库异常不阻断主流程
    }
  });

  const loginRateLimit = createIpTokenBucketLimiter({
    capacity: LOGIN_IP_RATE_CAPACITY,
    windowMs: LOGIN_RATE_WINDOW_MS,
  });
  const loginAccountRateLimit = createUserTokenBucketLimiter({
    capacity: LOGIN_ACCOUNT_RATE_CAPACITY,
    windowMs: LOGIN_RATE_WINDOW_MS,
  });
  const registerRateLimit = createIpTokenBucketLimiter({
    capacity: REGISTER_IP_RATE_CAPACITY,
    windowMs: REGISTER_RATE_WINDOW_MS,
  });
  const registerAccountRateLimit = createUserTokenBucketLimiter({
    capacity: REGISTER_ACCOUNT_RATE_CAPACITY,
    windowMs: REGISTER_RATE_WINDOW_MS,
  });
  const recoveryLookupRateLimit = createIpTokenBucketLimiter({
    capacity: RECOVERY_LOOKUP_IP_RATE_CAPACITY,
    windowMs: RECOVERY_LOOKUP_RATE_WINDOW_MS,
  });
  const recoveryLookupAccountRateLimit = createUserTokenBucketLimiter({
    capacity: RECOVERY_LOOKUP_ACCOUNT_RATE_CAPACITY,
    windowMs: RECOVERY_LOOKUP_RATE_WINDOW_MS,
  });
  const recoveryResetRateLimit = createIpTokenBucketLimiter({
    capacity: RECOVERY_RESET_IP_RATE_CAPACITY,
    windowMs: RECOVERY_RESET_RATE_WINDOW_MS,
  });
  const recoveryResetAccountRateLimit = createUserTokenBucketLimiter({
    capacity: RECOVERY_RESET_ACCOUNT_RATE_CAPACITY,
    windowMs: RECOVERY_RESET_RATE_WINDOW_MS,
  });

  // 高频公共接口轻量内存缓存（2–5s TTL，管理端修改配置时主动失效）
  let publicCacheEpoch = 1;
  let bootstrapPublicCache = { ts: 0, data: null };
  const leaderboardSummaryCache = new Map();

  function invalidatePublicCaches(scope = 'all') {
    publicCacheEpoch++;
    if (scope === 'all' || scope === 'bootstrap' || scope === 'ops') {
      bootstrapPublicCache = { ts: 0, data: null };
    }
    if (scope === 'all' || scope === 'leaderboard') {
      leaderboardSummaryCache.clear();
    }
  }

  function getPublicCacheEpoch() {
    return publicCacheEpoch;
  }

  function getCachedBootstrapPublic(now) {
    if (bootstrapPublicCache.data && now - bootstrapPublicCache.ts < BOOTSTRAP_PUBLIC_CACHE_TTL_MS) {
      return bootstrapPublicCache.data;
    }
    const allCfg = store.getAllOpsConfig();
    const activeAnnouncements = store.getActiveAnnouncements(now);
    const activeMarquees = activeAnnouncements.filter((a) => a.type === 'marquee');
    const treasures = store.getActiveDynamicTreasures(now);
    const showO2O = allCfg.feature_flags?.o2o_coupons === true;
    const ads = store.getActiveAdCampaigns(now);
    const merchants = showO2O ? store.getActiveO2OMerchants(now) : [];
    const fireworkShow = typeof store.getActiveFireworkShowPayload === 'function'
      ? store.getActiveFireworkShowPayload(now)
      : null;
    const data = {
      allCfg,
      activeAnnouncements,
      activeMarquees,
      treasures,
      ads,
      merchants,
      fireworkShow,
    };
    bootstrapPublicCache = { ts: now, data };
    return data;
  }
  const nameCheckRateLimit = createIpTokenBucketLimiter({
    capacity: NAME_CHECK_RATE_CAPACITY,
    windowMs: NAME_CHECK_RATE_WINDOW_MS,
  });
  const fishingRateLimit = createUserTokenBucketLimiter({ capacity: 36, windowMs: 30000 });
  const leaderboardSubmitRateLimit = createUserTokenBucketLimiter({
    capacity: LEADERBOARD_SUBMIT_RATE_CAPACITY,
    windowMs: LEADERBOARD_SUBMIT_RATE_WINDOW_MS,
  });
  const reportRateLimit = createIpTokenBucketLimiter({
    capacity: REPORT_RATE_CAPACITY,
    windowMs: REPORT_RATE_WINDOW_MS,
  });
  const reportUserRateLimit = createUserTokenBucketLimiter({
    capacity: REPORT_RATE_CAPACITY,
    windowMs: REPORT_RATE_WINDOW_MS,
  });
  const ALLOWED_REPORT_CATEGORIES = new Set([
    'chat',
    'player',
    'bug',
    'cheating',
    'ad',
    'harassment',
    'o2o',
    'street_game',
    'moment',
    'feedback',
    'other',
  ]);
  const clientErrorRateLimit = createIpTokenBucketLimiter({
    capacity: CLIENT_ERROR_RATE_CAPACITY,
    windowMs: CLIENT_ERROR_RATE_WINDOW_MS,
  });
  const o2oAnalyticsRateLimit = createIpTokenBucketLimiter({
    capacity: O2O_ANALYTICS_RATE_CAPACITY,
    windowMs: O2O_ANALYTICS_RATE_WINDOW_MS,
  });
  const friendRequestRateLimit = createUserTokenBucketLimiter({
    capacity: FRIEND_REQUEST_RATE_CAPACITY,
    windowMs: FRIEND_REQUEST_RATE_WINDOW_MS,
  });

  function isMaintenanceWhitelisted(maint, { user = null, username = '', userId = '', ip = '' } = {}) {
    if (!maint || !maint.enabled) return true;
    if (user && (user.role === 'author' || isAuthorAccount(user))) return true;

    const uid = String(user?.id || userId || '').trim();
    if (uid && Array.isArray(maint.whitelistUserIds)) {
      for (let i = 0; i < maint.whitelistUserIds.length; i++) {
        if (String(maint.whitelistUserIds[i]).trim() === uid) return true;
      }
    }

    const uname = String(user?.usernameKey || user?.username || username || '').trim().toLowerCase();
    if (uname && Array.isArray(maint.whitelistUsernames)) {
      for (let i = 0; i < maint.whitelistUsernames.length; i++) {
        if (String(maint.whitelistUsernames[i]).trim().toLowerCase() === uname) return true;
      }
    }

    const cip = normalizeIp(ip || '');
    if (cip && Array.isArray(maint.whitelistIps)) {
      for (let i = 0; i < maint.whitelistIps.length; i++) {
        if (normalizeIp(String(maint.whitelistIps[i])) === cip) return true;
      }
    }
    return false;
  }

  function buildMaintenanceResponse(maint) {
    const title = String(maint?.title || '系统停服维护中');
    const message = String(maint?.message || '正在进行版本更新与优化，请稍后再试。');
    const etaText = String(maint?.etaText || '');
    return {
      ok: false,
      code: 'maintenance',
      title,
      message,
      etaText,
      error: message || title,
    };
  }

  function buildBanResponse(user) {
    const bannedUntil = Math.max(0, Number(user?.bannedUntil) || 0);
    const reason = user?.banReason || '账号因违反社区规范已被封禁';
    return {
      ok: false,
      code: 'banned',
      bannedUntil,
      reason,
      error: `账号已被封禁：${reason}`,
    };
  }

  function countUnreadMails(userId) {
    if (!userId) return 0;
    try {
      const mails = store.listUserMails(userId);
      let unread = 0;
      for (let i = 0; i < mails.length; i++) {
        if (!mails[i].isRead || mails[i].claimable) unread++;
      }
      return unread;
    } catch {
      return 0;
    }
  }

  function attachMultiplayer(mp) {
    multiplayer = mp || null;
  }

  async function ensureInitialized() {
    // SqliteStore 在创建时已同步建表并完成一次性旧数据迁移
    return Promise.resolve();
  }

  function buildPublicUser(userRec) {
    const code = userRec.personalInviteCode || '';
    const inv = code ? store.getInvite(code) : null;
    const maxUses = inv && Number.isFinite(inv.maxUses) ? inv.maxUses : 3;
    const usedCount = inv && Number.isFinite(inv.usedCount) ? inv.usedCount : 0;
    const author = isAuthorAccount(userRec);
    return {
      id: userRec.id,
      username: userRec.username,
      residentNo: userRec.residentNo,
      role: author ? 'author' : 'resident',
      infiniteCoins: author,
      personalInviteCode: code,
      personalInviteMax: maxUses,
      personalInviteRemaining: Math.max(0, maxUses - usedCount),
      renameChances: Math.max(0, Number(userRec.renameChances) || 0),
      nameModeratedAt: Number(userRec.nameModeratedAt) || 0,
      nameModerationReason: userRec.nameModerationReason || '',
      mutedUntil: Number(userRec.mutedUntil) || 0,
      bannedUntil: Number(userRec.bannedUntil) || 0,
      banReason: userRec.banReason || '',
      leaderboardBanned: Boolean(userRec.leaderboardBanned),
      lastLoginAt: Number(userRec.lastLoginAt) || 0,
      usernameFlagged: Boolean(userRec.usernameFlagged),
      hasSecurityQuestion: Boolean(
        userRec.hasSecurityQuestion || (userRec.securityQuestion && userRec.securityAnswerHash)
      ),
      securityQuestion: typeof userRec.securityQuestion === 'string' ? userRec.securityQuestion : '',
      createdAt: userRec.createdAt,
    };
  }

  function verifySessionToken(token) {
    const clean = normalizeToken(token);
    if (!clean) return null;
    const resolved = store.getSessionAuthLight(clean);
    if (!resolved) return null;
    const { user, nickname, avatar, gender, saveRevision } = resolved;
    return {
      id: user.id,
      username: user.username,
      nickname,
      journeyTitle: resolved.journeyTitle,
      residentNo: user.residentNo,
      role: user.role,
      infiniteCoins: user.infiniteCoins,
      avatar,
      gender,
      personalInviteCode: user.personalInviteCode,
      renameChances: Math.max(0, Number(user.renameChances) || 0),
      nameModeratedAt: Number(user.nameModeratedAt) || 0,
      mutedUntil: Number(user.mutedUntil) || 0,
      bannedUntil: Number(user.bannedUntil) || 0,
      banReason: user.banReason || '',
      leaderboardBanned: Boolean(user.leaderboardBanned),
      saveRevision: Math.max(1, Number(saveRevision) || 1),
      usernameFlagged: Boolean(user.usernameFlagged),
      createdAt: user.createdAt,
    };
  }

  function getUserMuteUntil(userId) {
    const u = store.getUserById(userId);
    return u ? Math.max(0, Number(u.mutedUntil) || 0) : 0;
  }

  function setUserMute(userId, mutedUntilMs) {
    return store.setUserMute(userId, mutedUntilMs);
  }

  function forceModeratePlayerName(userId, opts = {}) {
    return store.forceModeratePlayerName(userId, opts);
  }

  function getModerationStats() {
    return moderator.getStats();
  }

  function getRealtimeState(userId) {
    return store.getRealtimeState(userId);
  }

  function saveRealtimeStatesBatch(entries) {
    return store.batchUpsertRealtimeStates(entries);
  }

  function close() {
    storeClosed = true;
    store.close();
  }

  function getDbStats() {
    return store.getStats();
  }

  async function handleRegister(req, res) {
    const ip = getClientIp(req);
    const rate = registerRateLimit(ip);
    if (!rate.allowed) {
      return sendJson(
        res,
        429,
        { ok: false, error: '注册过于频繁，请稍后再试' },
        { 'Retry-After': String(rate.retryAfterSec) }
      );
    }

    const body = await readJsonBody(req);
    const username = typeof body.username === 'string' ? body.username.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const inviteCode = typeof body.inviteCode === 'string' ? body.inviteCode.trim().toUpperCase() : '';
    const rawSecQ = typeof body.securityQuestion === 'string' ? stripCleanText(body.securityQuestion, 60) : '';
    const rawSecA = typeof body.securityAnswer === 'string' ? body.securityAnswer.trim() : '';
    if ((rawSecQ && !rawSecA) || (!rawSecQ && rawSecA)) {
      return sendJson(res, 400, { ok: false, error: '若需设置密保，请同时填写密保问题与答案' });
    }
    if (rawSecQ && (rawSecQ.length < 2 || rawSecQ.length > 60)) {
      return sendJson(res, 400, { ok: false, error: '密保问题长度需为 2–60 个字' });
    }
    const normSecA = rawSecA ? normalizeSecurityAnswer(rawSecA) : '';
    if (rawSecA && (normSecA.length < 1 || rawSecA.length > 64)) {
      return sendJson(res, 400, { ok: false, error: '密保答案长度需为 1–64 个字符' });
    }

    const maint = store.getOpsConfig('maintenance');
    if (maint?.enabled && !isMaintenanceWhitelisted(maint, { username, ip })) {
      return sendJson(res, 503, buildMaintenanceResponse(maint));
    }

    const regCfg = store.getOpsConfig('registration');
    if (regCfg?.closed) {
      return sendJson(res, 403, {
        ok: false,
        code: 'registration_closed',
        notice: regCfg.notice || '',
        error: regCfg.notice || '当前暂停新账号注册，请稍后再试',
      });
    }
    const openMode = regCfg?.mode === 'open';

    if (!USERNAME_RE.test(username)) {
      return sendJson(res, 400, { ok: false, error: '账号需为 3–20 位中英文、数字、下划线或短横线' });
    }
    if (password.length < 6 || password.length > 128) {
      return sendJson(res, 400, { ok: false, error: '密码长度需至少 6 位' });
    }
    if (!openMode && !inviteCode) {
      return sendJson(res, 400, { ok: false, error: '请输入内测邀请码' });
    }

    const usernameKey = username.toLowerCase();
    const pairRate = registerAccountRateLimit(`${ip}|${usernameKey}`, ip);
    if (!pairRate.allowed) {
      return sendJson(
        res,
        429,
        { ok: false, error: '该账号注册尝试过于频繁，请稍后再试' },
        { 'Retry-After': String(pairRate.retryAfterSec) }
      );
    }
    // 在进入事务前先检查重名/内容安全可避免无意义的 scrypt 计算；真正并发竞争由原子事务兜底
    if (store.getUserByUsernameKey(usernameKey)) {
      return sendJson(res, 409, { ok: false, error: '该账号名已被注册，请换一个或直接登录' });
    }

    const nameMod = await moderator.moderateText(username, { scene: 'username', username, ip });
    if (!nameMod.ok) {
      return sendJson(res, nameMod.transientError ? 503 : 400, {
        ok: false,
        error: nameMod.error || '账号名包含不合规内容，请更换后重试',
      });
    }

    const { salt, hash } = await hashPassword(password);
    let securityAnswerSalt = '';
    let securityAnswerHash = '';
    if (rawSecQ && normSecA) {
      const secHashed = await hashPassword(normSecA);
      securityAnswerSalt = secHashed.salt;
      securityAnswerHash = secHashed.hash;
    }
    const result = store.registerUserAtomic({
      username,
      usernameKey,
      inviteCode,
      passwordSalt: salt,
      passwordHash: hash,
      securityQuestion: rawSecQ,
      securityAnswerSalt,
      securityAnswerHash,
      referralCodeGenerator: generateReferralCode,
      sessionTtlMs: SESSION_TTL_MS,
      skipInviteCheck: openMode,
    });

    if (!result.ok) {
      return sendJson(res, result.status || 400, { ok: false, error: result.error || '注册失败' });
    }

    try {
      store.recordUserLogin(result.user.id, ip);
    } catch {}

    if (result.autoFriendedUserId) {
      try {
        multiplayer?.sendToUser?.(result.autoFriendedUserId, {
          event: 'friend_accepted',
          fromId: result.user.id,
          fromNick: result.user.username,
          residentNo: result.user.residentNo,
          viaInvite: true,
        });
      } catch (err) {
        console.warn('[AuthService] auto-friend WS notify error:', err?.message || err);
      }
    }

    return sendJson(res, 200, {
      ok: true,
      token: result.token,
      user: buildPublicUser(result.user),
      profile: result.profile,
      saveRevision: Math.max(1, Number(result.saveRevision) || 1),
      unreadMailCount: countUnreadMails(result.user.id),
      ...(result.autoFriendedUserId ? { autoFriendedUserId: result.autoFriendedUserId } : {}),
    });
  }

  async function handleLogin(req, res) {
    const ip = getClientIp(req);
    const rate = loginRateLimit(ip);
    if (!rate.allowed) {
      return sendJson(
        res,
        429,
        { ok: false, error: '登录尝试过于频繁，请稍后再试' },
        { 'Retry-After': String(rate.retryAfterSec) }
      );
    }

    const body = await readJsonBody(req);
    const username = typeof body.username === 'string' ? body.username.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if (!username || !password) {
      return sendJson(res, 401, { ok: false, error: '账号或密码错误' });
    }

    const usernameKey = username.toLowerCase();
    const pairRate = loginAccountRateLimit(`${ip}|${usernameKey}`, ip);
    if (!pairRate.allowed) {
      return sendJson(
        res,
        429,
        { ok: false, error: '该账号登录尝试过于频繁，请稍后再试' },
        { 'Retry-After': String(pairRate.retryAfterSec) }
      );
    }
    const userRec = store.getUserByUsernameKey(usernameKey);
    if (!userRec || !(await verifyPassword(password, userRec.passwordSalt, userRec.passwordHash))) {
      return sendJson(res, 401, { ok: false, error: '账号或密码错误' });
    }

    if (Number(userRec.bannedUntil) > Date.now()) {
      return sendJson(res, 403, buildBanResponse(userRec));
    }

    const maint = store.getOpsConfig('maintenance');
    if (maint?.enabled && !isMaintenanceWhitelisted(maint, { user: userRec, ip })) {
      return sendJson(res, 503, buildMaintenanceResponse(maint));
    }

    store.syncAuthorRoleIfNeeded(userRec);
    try {
      store.recordUserLogin(userRec.id, ip);
    } catch {}
    const save = store.getPlayerSave(userRec.id);
    const profile = normalizeProfile(save?.progress, userRec.residentNo, userRec.infiniteCoins);
    if (userRec.infiniteCoins) {
      profile.coins = AUTHOR_INFINITE_COINS;
    }

    const { token } = store.createSession(userRec.id, userRec.usernameKey, SESSION_TTL_MS);
    return sendJson(res, 200, {
      ok: true,
      token,
      user: buildPublicUser(userRec),
      profile,
      saveRevision: save ? save.saveRevision : 1,
      saveReceipt: getSaveReceipt(save),
      unreadMailCount: countUnreadMails(userRec.id),
    });
  }

  async function handleMe(req, res) {
    const token = extractBearerToken(req);
    const resolved = store.getSessionWithUser(token);
    if (!resolved) {
      return sendJson(res, 401, { ok: false, error: '未登录或会话已过期' });
    }
    const { user, profile, saveRevision } = resolved;
    const ip = getClientIp(req);

    if (Number(user.bannedUntil) > Date.now()) {
      return sendJson(res, 403, buildBanResponse(user));
    }

    const maint = store.getOpsConfig('maintenance');
    if (maint?.enabled && !isMaintenanceWhitelisted(maint, { user, ip })) {
      return sendJson(res, 503, buildMaintenanceResponse(maint));
    }

    try {
      store.recordUserDailyActivity(user.id);
    } catch {}

    return sendJson(res, 200, {
      ok: true,
      user: buildPublicUser(user),
      profile,
      saveRevision: Math.max(1, Number(saveRevision) || 1),
      saveReceipt: getSaveReceipt(resolved.save),
      bannedUntil: Number(user.bannedUntil) || 0,
      banReason: user.banReason || '',
      unreadMailCount: countUnreadMails(user.id),
    });
  }

  async function handleLogout(req, res) {
    const token = extractBearerToken(req);
    if (token) {
      const resolved = store.getSessionAuthLight(token);
      if (resolved?.user?.id) {
        const uid = resolved.user.id;
        try {
          multiplayer?.markUserExplicitLogout?.(uid);
        } catch (err) {
          console.warn('[AuthService] markUserExplicitLogout error:', err?.message || err);
        }
        try {
          store.upsertPlayerSave(uid, {
            extraState: { explicitLogout: true, loggedOutAt: Date.now() },
            updatedAt: Date.now(),
          });
        } catch (err) {
          console.warn('[AuthService] logout save flag error:', err?.message || err);
        }
      }
      store.deleteSession(token);
    }
    return sendJson(res, 200, { ok: true });
  }

  async function handleCheckName(req, res) {
    const ip = getClientIp(req);
    const rate = nameCheckRateLimit(ip);
    if (!rate.allowed) {
      return sendJson(
        res,
        429,
        { ok: false, error: '操作过于频繁，请稍后再试' },
        { 'Retry-After': String(rate.retryAfterSec) }
      );
    }
    const body = await readJsonBody(req);
    const rawName = typeof body.name === 'string' ? body.name : '';
    const cleanName = stripCleanText(rawName, 12);
    if (!cleanName) {
      return sendJson(res, 400, { ok: false, error: '请输入 1–12 个字的游戏昵称' });
    }
    const viewer = resolveAuthUserFromReq(req);
    const modRes = await moderator.moderateText(cleanName, {
      scene: 'nickname',
      userId: viewer?.id || '',
      ip,
    });
    if (!modRes.ok) {
      return sendJson(res, modRes.transientError ? 503 : 400, {
        ok: false,
        error: modRes.error || '昵称包含不合规内容，请更换后重试',
      });
    }
    return sendJson(res, 200, { ok: true, name: cleanName });
  }

  async function handleProfileRename(req, res) {
    const viewer = requireAuthUser(req, res);
    if (!viewer) return;
    const ip = getClientIp(req);
    const rate = nameCheckRateLimit(ip);
    if (!rate.allowed) {
      return sendJson(
        res,
        429,
        { ok: false, error: '改名尝试过于频繁，请稍后再试' },
        { 'Retry-After': String(rate.retryAfterSec) }
      );
    }

    const body = await readJsonBody(req);
    const cleanName = stripCleanText(body?.name || '', 12);
    if (!cleanName) {
      return sendJson(res, 400, { ok: false, error: '请输入 1–12 个字的新昵称' });
    }

    const freshUser = store.getUserById(viewer.id);
    if (!freshUser || freshUser.renameChances <= 0) {
      return sendJson(res, 403, { ok: false, error: '当前没有可用的免费改名机会' });
    }

    const modRes = await moderator.moderateText(cleanName, {
      scene: 'nickname',
      userId: viewer.id,
      ip,
    });
    if (!modRes.ok) {
      // 未通过审核不会消耗改名机会
      return sendJson(res, modRes.transientError ? 503 : 400, {
        ok: false,
        error: modRes.error || '昵称包含不合规内容，请更换后重试',
        renameChances: freshUser.renameChances,
      });
    }

    const result = store.consumeRenameChanceAndSetName(viewer.id, cleanName);
    if (!result.ok) {
      return sendJson(res, result.status || 400, { ok: false, error: result.error || '改名失败' });
    }

    try {
      multiplayer?.applyUserNickChange?.(viewer.id, result.name, {
        renameChances: result.renameChances,
      });
    } catch (err) {
      console.warn('[AuthService] applyUserNickChange error:', err?.message || err);
    }

    return sendJson(res, 200, {
      ok: true,
      name: result.name,
      renameChances: result.renameChances,
      user: buildPublicUser(result.user),
      profile: result.profile,
    });
  }

  async function handleProfileSave(req, res) {
    const token = extractBearerToken(req);
    const body = await readJsonBody(req);
    const incoming = body && body.profile && typeof body.profile === 'object' ? body.profile : null;
    if (!incoming) {
      return sendJson(res, 400, { ok: false, error: '缺少有效的 profile 数据' });
    }

    const resolved = store.getSessionAuthLight(token);
    if (!resolved) {
      return sendJson(res, 401, { ok: false, error: '未登录或会话已过期' });
    }

    const ip = getClientIp(req);
    const existingSave = store.getPlayerSave(resolved.user.id, { includePhoto: false });
    const existingProf = existingSave?.progress && typeof existingSave.progress === 'object'
      ? existingSave.progress
      : {};
    const existingName = typeof existingProf.name === 'string' ? existingProf.name.trim() : '';
    const safeProfile = { ...incoming };

    if (typeof incoming.name === 'string') {
      const incomingName = stripCleanText(incoming.name, 12);
      if (existingProf.initialized === true && existingName) {
        // 已完成建档（或已被治理清洗）的账号禁止通过普通进度同步接口静默篡改昵称，必须走 /api/profile/rename
        safeProfile.name = existingName;
      } else if (incomingName) {
        const nameMod = await moderator.moderateText(incomingName, {
          scene: 'nickname',
          userId: resolved.user.id,
          ip,
        });
        if (!nameMod.ok) {
          return sendJson(res, nameMod.transientError ? 503 : 400, {
            ok: false,
            error: nameMod.error || '昵称包含不合规内容，请更换后重试',
          });
        }
        safeProfile.name = incomingName;
      }
    }

    if (incoming.life && typeof incoming.life === 'object') {
      const prevLife = existingProf.life && typeof existingProf.life === 'object' ? existingProf.life : {};
      const nextLife = { ...incoming.life };
      for (const [field, maxLen, fallback] of [
        ['bio', 120, ''],
        ['homeSchool', 40, ''],
        ['title', 24, '柳州新市民'],
      ]) {
        if (typeof nextLife[field] === 'string') {
          const cleanVal = stripCleanText(nextLife[field], maxLen);
          const prevVal = typeof prevLife[field] === 'string' ? prevLife[field] : fallback;
          const isSystemPresetTitle = field === 'title' && SYSTEM_PRESET_TITLES.has(cleanVal);
          if (cleanVal && cleanVal !== prevVal && !isSystemPresetTitle) {
            const mod = await moderator.moderateText(cleanVal, {
              scene: 'profile',
              userId: resolved.user.id,
              ip,
            });
            nextLife[field] = mod.ok ? cleanVal : prevVal;
          } else {
            nextLife[field] = cleanVal;
          }
        }
      }
      safeProfile.life = nextLife;
    }

    const rtState = body.state && typeof body.state === 'object'
      ? body.state
      : (body.realtimeState && typeof body.realtimeState === 'object' ? body.realtimeState : undefined);

    const saved = store.upsertPlayerSave(resolved.user.id, {
      profile: safeProfile,
      writeId: body.writeId,
      state: rtState,
      baseRevision: body.baseRevision,
      force: false,
      ip,
      source: 'profile_save',
    });
    if (saved && saved.staleRevision) {
      return sendJson(res, 409, {
        ok: false,
        code: 'stale_revision',
        staleRevision: true,
        walletOnly: saved.walletOnly === true,
        writtenCoins: saved.writtenCoins,
        saveRevision: saved.saveRevision,
        profile: saved.profile,
        error: '云端存档已被管理员或系统更新，请同步最新存档',
      });
    }
    if (saved && saved.clamped) {
      return sendJson(res, 200, {
        ok: true,
        clamped: true,
        anomalyKind: saved.anomalyKind || 'net_worth_spike',
        savedAt: saved.updatedAt,
        saveRevision: Math.max(1, Number(saved?.saveRevision) || 1),
        profile: saved.profile,
        authoritativeName: saved?.progress?.name || existingName,
        warning: '检测到异常资产或经验变动，已自动回正至服务端权威存档',
      });
    }
    if (saved?.progress && existingProf.life?.title !== saved.progress.life?.title) {
      multiplayer?.applyJourneyTitle?.(resolved.user.id, saved.progress.life?.title);
    }
    const authoritativeNick = saved?.progress?.name || existingName;
    if (existingProf.initialized !== true && authoritativeNick && authoritativeNick !== existingName) {
      try {
        multiplayer?.applyUserNickChange?.(resolved.user.id, authoritativeNick);
      } catch (err) {
        console.warn('[AuthService] onboarding applyUserNickChange error:', err?.message || err);
      }
    }
    return sendJson(res, 200, {
      ok: true,
      savedAt: saved.updatedAt,
      saveRevision: Math.max(1, Number(saved?.saveRevision) || 1),
      authoritativeName: authoritativeNick,
    });
  }

  async function handleSecurityQuestionSet(req, res) {
    const viewer = requireAuthUser(req, res);
    if (!viewer) return;
    const ip = getClientIp(req);
    const rate = nameCheckRateLimit(ip);
    if (!rate.allowed) {
      return sendJson(
        res,
        429,
        { ok: false, error: '操作过于频繁，请稍后再试' },
        { 'Retry-After': String(rate.retryAfterSec) }
      );
    }
    const body = await readJsonBody(req);
    const question = stripCleanText(body?.question || body?.securityQuestion || '', 60);
    const rawAnswer = typeof (body?.answer ?? body?.securityAnswer) === 'string'
      ? String(body?.answer ?? body?.securityAnswer).trim()
      : '';
    const currentPassword = typeof body?.currentPassword === 'string' ? body.currentPassword : '';

    if (question.length < 2 || question.length > 60) {
      return sendJson(res, 400, { ok: false, error: '密保问题长度需为 2–60 个字' });
    }
    const normAnswer = normalizeSecurityAnswer(rawAnswer);
    if (!normAnswer || rawAnswer.length > 64) {
      return sendJson(res, 400, { ok: false, error: '请填写 1–64 位有效的密保答案' });
    }

    const freshUser = store.getUserById(viewer.id);
    if (!freshUser) {
      return sendJson(res, 404, { ok: false, error: '账号不存在' });
    }
    // 已有密保时，修改必须校验当前登录密码；首次补绑免输密码降低老玩家门槛
    if (freshUser.hasSecurityQuestion) {
      if (!currentPassword) {
        return sendJson(res, 400, { ok: false, error: '修改已有密保需要验证当前登录密码' });
      }
      const pwdOk = await verifyPassword(currentPassword, freshUser.passwordSalt, freshUser.passwordHash);
      if (!pwdOk) {
        return sendJson(res, 403, { ok: false, error: '当前登录密码不正确' });
      }
    }

    const { salt: answerSalt, hash: answerHash } = await hashPassword(normAnswer);
    const saved = store.setUserSecurityQuestion(viewer.id, {
      question,
      answerSalt,
      answerHash,
    });
    if (!saved.ok) {
      return sendJson(res, saved.status || 400, { ok: false, error: saved.error || '设置密保失败' });
    }
    return sendJson(res, 200, {
      ok: true,
      hasSecurityQuestion: true,
      securityQuestion: saved.securityQuestion,
      user: buildPublicUser(saved.user),
    });
  }

  async function handleRecoveryQuestionLookup(req, res) {
    const ip = getClientIp(req);
    const ipRate = recoveryLookupRateLimit(ip);
    if (!ipRate.allowed) {
      return sendJson(
        res,
        429,
        { ok: false, error: '查询过于频繁，请稍后再试' },
        { 'Retry-After': String(ipRate.retryAfterSec) }
      );
    }
    const body = await readJsonBody(req);
    const username = typeof body?.username === 'string' ? body.username.trim() : '';
    if (!username || username.length > 32) {
      return sendJson(res, 400, { ok: false, error: '请输入需要找回密码的居民账号名' });
    }
    const usernameKey = username.toLowerCase();
    const pairRate = recoveryLookupAccountRateLimit(`${ip}|${usernameKey}`, ip);
    if (!pairRate.allowed) {
      return sendJson(
        res,
        429,
        { ok: false, error: '该账号查询过于频繁，请稍后再试' },
        { 'Retry-After': String(pairRate.retryAfterSec) }
      );
    }
    const userRec = store.getUserByUsernameKey(usernameKey);
    if (!userRec) {
      return sendJson(res, 404, { ok: false, error: '未找到该居民账号，请核对账号名拼写' });
    }
    if (!userRec.hasSecurityQuestion || !userRec.securityQuestion) {
      return sendJson(res, 200, {
        ok: true,
        username: userRec.username,
        hasSecurityQuestion: false,
        question: '',
        message: '该账号尚未设置密保问题，请联系城主/管理员在后台为你重置密码',
      });
    }
    return sendJson(res, 200, {
      ok: true,
      username: userRec.username,
      hasSecurityQuestion: true,
      question: userRec.securityQuestion,
    });
  }

  async function handleRecoveryResetPassword(req, res) {
    const ip = getClientIp(req);
    const ipRate = recoveryResetRateLimit(ip);
    if (!ipRate.allowed) {
      return sendJson(
        res,
        429,
        { ok: false, error: '密码找回尝试次数过多，请 15 分钟后再试' },
        { 'Retry-After': String(ipRate.retryAfterSec) }
      );
    }
    const body = await readJsonBody(req);
    const username = typeof body?.username === 'string' ? body.username.trim() : '';
    const rawAnswer = typeof (body?.answer ?? body?.securityAnswer) === 'string'
      ? String(body?.answer ?? body?.securityAnswer).trim()
      : '';
    const newPassword = typeof body?.newPassword === 'string' ? body.newPassword : '';

    if (!username) {
      return sendJson(res, 400, { ok: false, error: '请输入居民账号名' });
    }
    const normAnswer = normalizeSecurityAnswer(rawAnswer);
    if (!normAnswer) {
      return sendJson(res, 400, { ok: false, error: '请输入密保答案' });
    }
    if (newPassword.length < 6 || newPassword.length > 128) {
      return sendJson(res, 400, { ok: false, error: '新密码长度需为 6–128 位' });
    }

    const usernameKey = username.toLowerCase();
    const pairRate = recoveryResetAccountRateLimit(`${ip}|${usernameKey}`, ip);
    if (!pairRate.allowed) {
      return sendJson(
        res,
        429,
        { ok: false, error: '该账号密保校验失败次数过多，请 15 分钟后再试' },
        { 'Retry-After': String(pairRate.retryAfterSec) }
      );
    }

    const userRec = store.getUserByUsernameKey(usernameKey);
    if (!userRec || !userRec.hasSecurityQuestion) {
      return sendJson(res, 400, { ok: false, error: '该账号未设置密保，无法自助重置，请联系城主/管理员后台处理' });
    }
    if (Number(userRec.bannedUntil) > Date.now()) {
      return sendJson(res, 403, { ok: false, error: '该账号当前处于封禁状态，暂不支持自助重置密码' });
    }

    const answerOk = await verifyPassword(normAnswer, userRec.securityAnswerSalt, userRec.securityAnswerHash);
    if (!answerOk) {
      return sendJson(res, 400, { ok: false, error: '密保答案不正确，请重新核对' });
    }

    const { salt, hash } = await hashPassword(newPassword);
    const resetRes = store.resetUserPassword(userRec.id, {
      passwordSalt: salt,
      passwordHash: hash,
      revokeSessions: true,
    });
    if (!resetRes.ok) {
      return sendJson(res, resetRes.status || 500, { ok: false, error: resetRes.error || '密码重置失败' });
    }
    try {
      multiplayer?.kickUser?.(userRec.id, {
        code: 'password_reset',
        reason: '账号密码已通过密保重置，请使用新密码重新登录',
      });
    } catch {}
    return sendJson(res, 200, {
      ok: true,
      username: userRec.username,
      message: '密码已重置成功，请使用新密码登录',
    });
  }

  async function handleRealtimeBeaconSave(req, res) {
    const body = await readJsonBody(req);
    const token = extractBearerToken(req)
      || normalizeToken(body && body.token)
      || extractQueryToken(req);
    const resolved = store.getSessionAuthLight(token);
    if (!resolved) {
      return sendJson(res, 401, { ok: false, error: '未登录或会话已过期' });
    }

    let profile = body && body.profile && typeof body.profile === 'object' ? { ...body.profile } : undefined;
    if (profile) {
      const existingSave = store.getPlayerSave(resolved.user.id, { includePhoto: false });
      const existingName = typeof existingSave?.progress?.name === 'string'
        ? existingSave.progress.name.trim()
        : '';
      if (existingName) {
        // 离线 beacon 绝不能用旧标签页缓存覆盖服务端权威昵称
        profile.name = existingName;
      } else if (typeof profile.name === 'string' && profile.name.trim()) {
        const cleanName = stripCleanText(profile.name, 12);
        const localCheck = moderator.checkLocalSync(cleanName, { scene: 'nickname' });
        profile.name = localCheck.ok ? cleanName : makeSafeResidentName(resolved.user.residentNo, resolved.user.id);
      }
    }
    const stateObj = body && body.state && typeof body.state === 'object'
      ? body.state
      : (body && body.realtimeState && typeof body.realtimeState === 'object' ? body.realtimeState : undefined);

    const ip = getClientIp(req);
    const saved = store.upsertPlayerSave(resolved.user.id, {
      profile,
      writeId: body.writeId,
      state: stateObj || body,
      extraState: stateObj && stateObj.extra && typeof stateObj.extra === 'object' ? stateObj.extra : undefined,
      baseRevision: body.baseRevision,
      force: false,
      ip,
      source: 'beacon_save',
    });
    if (saved && saved.staleRevision) {
      return sendJson(res, 409, {
        ok: false,
        code: 'stale_revision',
        staleRevision: true,
        walletOnly: saved.walletOnly === true,
        saveRevision: saved.saveRevision,
        profile: saved.profile,
        error: '云端存档版本较旧，已保留服务端最新存档',
      });
    }
    if (saved && saved.clamped) {
      return sendJson(res, 200, {
        ok: true,
        clamped: true,
        anomalyKind: saved.anomalyKind || 'net_worth_spike',
        savedAt: saved.updatedAt,
        saveRevision: Math.max(1, Number(saved?.saveRevision) || 1),
        profile: saved.profile,
        warning: '检测到异常资产或经验变动，已自动回正至服务端权威存档',
      });
    }
    return sendJson(res, 200, {
      ok: true,
      savedAt: saved.updatedAt,
      saveRevision: Math.max(1, Number(saved?.saveRevision) || 1),
    });
  }

  function resolveAuthUserFromReq(req) {
    const token = extractBearerToken(req) || extractQueryToken(req);
    if (!token) return null;
    return verifySessionToken(token);
  }

  function requireAuthUser(req, res) {
    const viewer = resolveAuthUserFromReq(req);
    if (!viewer) {
      sendJson(res, 401, { ok: false, error: '请先登录后再操作' });
      return null;
    }
    if (Number(viewer.bannedUntil) > Date.now()) {
      sendJson(res, 403, buildBanResponse(viewer));
      return null;
    }
    return viewer;
  }

  // 旧版手机 API 已全面下架（410 Gone，好友/私聊请使用 /api/friends/*）
  function handlePhoneGone(req, res) {
    return sendJson(res, 410, { ok: false, error: '手机功能已下架，请使用好友系统' });
  }

  async function handleFriendsGet(req, res) {
    const viewer = requireAuthUser(req, res);
    if (!viewer) return;
    const params = parseQueryParams(req.url || '');
    const q = stripCleanText(params.get('q') || '', 40);
    const onlineMap = multiplayer?.getOnlineUsersMap?.() || null;
    const data = store.getFriendsData(viewer.id, onlineMap, { query: q });
    return sendJson(res, 200, { ok: true, ...data });
  }

  async function handleFriendRequest(req, res) {
    const viewer = requireAuthUser(req, res);
    if (!viewer) return;
    const ip = getClientIp(req);
    const rate = friendRequestRateLimit(viewer.id, ip);
    if (!rate.allowed) {
      return sendJson(
        res,
        429,
        { ok: false, error: '好友申请过于频繁，请稍后再试' },
        { 'Retry-After': String(rate.retryAfterSec) }
      );
    }

    const body = await readJsonBody(req);
    let targetId = stripCleanText(body.targetUserId || body.targetId || '', 64);
    const residentNo = stripCleanText(body.residentNo || '', 32);
    if (!targetId && residentNo) {
      const byRes = store.getUserByResidentNo(residentNo);
      if (!byRes) {
        return sendJson(res, 404, { ok: false, error: '未找到该居民编号对应的市民' });
      }
      targetId = byRes.id;
    }

    const result = store.requestFriend(viewer.id, targetId);
    if (!result.ok) {
      return sendJson(res, result.status || 400, { ok: false, error: result.error || '好友申请失败' });
    }
    const resolvedTargetId = result.targetId || targetId;
    if (!result.alreadyFriends && !result.alreadyPending && resolvedTargetId) {
      multiplayer?.sendToUser?.(resolvedTargetId, {
        event: result.status === 'accepted' ? 'friend_accepted' : 'friend_request',
        fromId: viewer.id,
        fromNick: viewer.nickname,
        residentNo: viewer.residentNo,
      });
    }
    return sendJson(res, 200, result);
  }

  async function handleFriendRespond(req, res) {
    const viewer = requireAuthUser(req, res);
    if (!viewer) return;
    const body = await readJsonBody(req);
    const requesterId = stripCleanText(body.requesterId || body.fromId || '', 64);
    const accept = Boolean(body.accept);
    const result = store.respondFriend(viewer.id, requesterId, accept);
    if (!result.ok) {
      return sendJson(res, result.status || 400, { ok: false, error: result.error || '处理好友申请失败' });
    }
    if (result.status === 'accepted' || result.status === 'declined') {
      multiplayer?.sendToUser?.(requesterId, {
        event: result.status === 'accepted' ? 'friend_accepted' : 'friend_declined',
        fromId: viewer.id,
        fromNick: viewer.nickname,
        residentNo: viewer.residentNo,
      });
    }
    return sendJson(res, 200, result);
  }

  async function handleFriendRemove(req, res) {
    const viewer = requireAuthUser(req, res);
    if (!viewer) return;
    const body = await readJsonBody(req);
    const targetId = stripCleanText(body.targetUserId || body.targetId || '', 64);
    const result = store.removeFriend(viewer.id, targetId);
    if (!result.ok) {
      return sendJson(res, result.status || 400, { ok: false, error: result.error || '删除好友失败' });
    }
    multiplayer?.sendToUser?.(targetId, {
      event: 'friend_removed',
      fromId: viewer.id,
      fromNick: viewer.nickname,
      residentNo: viewer.residentNo,
    });
    return sendJson(res, 200, result);
  }

  async function handleFriendDmGet(req, res) {
    const viewer = requireAuthUser(req, res);
    if (!viewer) return;
    const params = parseQueryParams(req.url || '');
    const peerId = stripCleanText(params.get('peerId') || '', 64);
    if (!peerId) {
      return sendJson(res, 400, { ok: false, error: '缺少私聊对象 peerId' });
    }
    const limit = Math.max(1, Math.min(120, Math.floor(Number(params.get('limit')) || 60)));
    const messages = store.listDirectMessages(viewer.id, peerId, limit);
    return sendJson(res, 200, { ok: true, peerId, messages });
  }

  async function handleFriendDmSend(req, res) {
    const viewer = requireAuthUser(req, res);
    if (!viewer) return;
    if (viewer.mutedUntil > Date.now()) {
      const remMin = Math.max(1, Math.ceil((viewer.mutedUntil - Date.now()) / 60000));
      return sendJson(res, 403, { ok: false, error: `你当前处于禁言状态（约剩 ${remMin} 分钟），暂无法发送消息` });
    }
    const body = await readJsonBody(req);
    const toId = stripCleanText(body.toUserId || body.toId || body.peerId || '', 64);
    const text = stripCleanText(body.text || '', 300);
    if (!toId || toId === viewer.id) {
      return sendJson(res, 400, { ok: false, error: '无效私聊对象' });
    }
    if (!store.areFriends(viewer.id, toId)) {
      return sendJson(res, 403, { ok: false, error: '仅可与已添加的好友私聊' });
    }
    if (!text) {
      return sendJson(res, 400, { ok: false, error: '消息内容不能为空' });
    }
    const modRes = await moderator.moderateText(text, {
      scene: 'dm',
      userId: viewer.id,
      ip: getClientIp(req),
    });
    if (!modRes.ok) {
      return sendJson(res, modRes.transientError ? 503 : 400, {
        ok: false,
        error: modRes.error || '消息包含不合规内容，未能发送',
      });
    }
    const result = store.sendDirectMessage(viewer.id, viewer.nickname, toId, text);
    if (!result.ok) {
      return sendJson(res, result.status || 400, { ok: false, error: result.error || '发送私聊失败' });
    }
    multiplayer?.sendToUser?.(toId, {
      event: 'dm_new',
      message: result.message,
    });
    return sendJson(res, 200, result);
  }

  async function handleFriendUnreadGet(req, res) {
    const viewer = requireAuthUser(req, res);
    if (!viewer) return;
    const counts = store.getUnreadCounts(viewer.id);
    return sendJson(res, 200, { ok: true, ...counts });
  }

  function getLeaderboardOnlineSource() {
    if (!multiplayer) return null;
    if (typeof multiplayer.getOnlineUsersMap === 'function') {
      return multiplayer.getOnlineUsersMap();
    }
    if (typeof multiplayer.getOnlineUserIds === 'function') {
      const ids = multiplayer.getOnlineUserIds();
      return ids instanceof Set ? ids : new Set(Array.isArray(ids) ? ids : []);
    }
    if (typeof multiplayer.isUserOnline === 'function') {
      return (uid) => Boolean(multiplayer.isUserOnline(uid));
    }
    return null;
  }

  async function handleLeaderboardGet(req, res) {
    const params = parseQueryParams(req.url || '');
    const board = params.get('board') || '';
    const period = params.get('period') || 'all';
    const scope = params.get('scope') || 'global';
    const subKey = params.get('subKey') || '';
    const limitParam = params.get('limit');
    const limit = limitParam !== null && limitParam !== ''
      ? Math.max(1, Math.min(100, Math.floor(Number(limitParam) || 50)))
      : 50;
    const viewer = resolveAuthUserFromReq(req);
    const onlineMap = getLeaderboardOnlineSource();
    const result = store.getLeaderboard({
      board,
      period,
      scope,
      subKey,
      limit,
      viewerId: viewer?.id || '',
      onlineMap,
    });
    if (!result.ok) {
      return sendJson(res, result.status || 400, { ok: false, error: result.error || '查询排行榜失败' });
    }
    return sendJson(res, 200, result);
  }

  async function handleLeaderboardSummaryGet(req, res) {
    const params = parseQueryParams(req.url || '');
    const period = params.get('period') || 'all';
    const viewer = resolveAuthUserFromReq(req);
    const viewerId = viewer?.id || '';
    const cacheKey = `${period}:${viewerId}`;
    const now = Date.now();
    const cached = leaderboardSummaryCache.get(cacheKey);
    if (cached && now - cached.ts < LEADERBOARD_SUMMARY_CACHE_TTL_MS) {
      return sendJson(res, 200, cached.result);
    }
    const onlineMap = getLeaderboardOnlineSource();
    const result = store.getLeaderboardSummary({
      period,
      viewerId,
      onlineMap,
    });
    if (!result.ok) {
      return sendJson(res, result.status || 400, { ok: false, error: result.error || '查询排行榜概览失败' });
    }
    if (leaderboardSummaryCache.size >= MAX_LB_SUMMARY_CACHE_ENTRIES) {
      const oldestKey = leaderboardSummaryCache.keys().next().value;
      if (oldestKey !== undefined) leaderboardSummaryCache.delete(oldestKey);
    }
    leaderboardSummaryCache.set(cacheKey, { ts: now, result });
    return sendJson(res, 200, result);
  }

  async function handleLeaderboardSubmitPost(req, res) {
    const token = extractBearerToken(req);
    const viewer = token ? verifySessionToken(token) : null;
    if (!viewer) {
      return sendJson(res, 401, { ok: false, error: '请先登录后再提交排行榜成绩' });
    }
    const ip = getClientIp(req);
    const rate = leaderboardSubmitRateLimit(viewer.id, ip);
    if (!rate.allowed) {
      return sendJson(
        res,
        429,
        { ok: false, error: '提交成绩过于频繁，请稍后再试' },
        { 'Retry-After': String(rate.retryAfterSec) }
      );
    }
    const body = await readJsonBody(req, 64 * 1024);
    const onlineMap = getLeaderboardOnlineSource();
    const result = store.submitLeaderboardScore(viewer.id, body, { onlineMap });
    if (!result.ok) {
      return sendJson(res, result.status || 400, { ok: false, error: result.error || '提交成绩无效' });
    }
    invalidatePublicCaches('leaderboard');
    return sendJson(res, 200, result);
  }

  async function handleAdminModerationAction(req, res) {
    const viewer = requireAuthUser(req, res);
    if (!viewer) return;
    if (viewer.role !== 'author') {
      return sendJson(res, 403, { ok: false, error: '仅作者管理员可执行内容安全操作' });
    }
    const body = await readJsonBody(req);
    const action = typeof body.action === 'string' ? body.action.trim() : '';

    if (action === 'stats') {
      return sendJson(res, 200, {
        ok: true,
        moderation: moderator.getStats(),
        worldChatLocked: Boolean(multiplayer?.isWorldChatLocked?.()),
      });
    }

    if (action === 'reload_words') {
      const reloaded = moderator.reloadLocalWords();
      return sendJson(res, 200, { ok: true, ...reloaded });
    }

    if (action === 'world_chat_lock') {
      const locked = Boolean(body.locked);
      try {
        store.setMeta('world_chat_locked', locked ? '1' : '0');
      } catch {}
      multiplayer?.setWorldChatLocked?.(locked);
      invalidatePublicCaches('all');
      return sendJson(res, 200, { ok: true, worldChatLocked: locked });
    }

    const targetRaw = stripCleanText(body.targetUserId || body.target || body.residentNo || '', 64);
    const resolveTargetUser = () => {
      if (!targetRaw) return null;
      return store.getUserById(targetRaw)
        || store.getUserByUsernameKey(targetRaw)
        || store.getUserByResidentNo(targetRaw);
    };

    if (action === 'mute') {
      const target = resolveTargetUser();
      if (!target) return sendJson(res, 404, { ok: false, error: '未找到目标居民' });
      const minutes = Number(body.minutes);
      const mutedUntil = Number.isFinite(minutes) && minutes > 0
        ? Date.now() + Math.min(30 * 24 * 60, minutes) * 60 * 1000
        : 0;
      store.setUserMute(target.id, mutedUntil);
      multiplayer?.setOnlineUserMute?.(target.id, mutedUntil);
      return sendJson(res, 200, { ok: true, userId: target.id, mutedUntil });
    }

    if (action === 'force_rename') {
      const target = resolveTargetUser();
      if (!target) return sendJson(res, 404, { ok: false, error: '未找到目标居民' });
      const grantRenameChance = body.grantRenameChance === undefined ? 1 : Math.max(0, Math.floor(Number(body.grantRenameChance) || 0));
      const reason = stripCleanText(
        body.reason || '原昵称触发内容合规治理，已重置为默认市民昵称，系统已赠送 1 次免费改名机会',
        160
      );
      const result = store.forceModeratePlayerName(target.id, {
        reason,
        grantRenameChance,
        flagUsername: Boolean(body.flagUsername),
        cleanCitizenMeta: Boolean(body.cleanCitizenMeta),
      });
      if (!result.ok) {
        return sendJson(res, result.status || 400, { ok: false, error: result.error || '强制改名失败' });
      }
      multiplayer?.applyUserNickChange?.(target.id, result.safeName, {
        forceRenameNotice: true,
        renameChances: result.renameChances,
        reason,
      });
      return sendJson(res, 200, {
        ok: true,
        userId: target.id,
        safeName: result.safeName,
        renameChances: result.renameChances,
      });
    }

    return sendJson(res, 400, { ok: false, error: '不支持的治理操作类型' });
  }

  // =========================================================================
  // 游戏客户端运营接口：Bootstrap、系统邮件、举报、错误上报、O2O 商户/领券/埋点
  // =========================================================================
  async function handleClientBootstrap(req, res) {
    const now = Date.now();
    const ip = getClientIp(req);
    const viewer = resolveAuthUserFromReq(req);
    const pub = getCachedBootstrapPublic(now);
    const allCfg = pub.allCfg;
    const maint = allCfg.maintenance || {};
    const whitelisted = isMaintenanceWhitelisted(maint, { user: viewer, ip });
    const unreadMailCount = viewer ? countUnreadMails(viewer.id) : 0;
    const worldEnv = multiplayer?.getWorldEnv?.(now) || null;

    const runningBuildVersion = resolveBuildVersion();
    const rawVer = allCfg.version && typeof allCfg.version === 'object' ? allCfg.version : {};
    const explicitLatest = String(rawVer.latestVersion || '').trim();
    const effectiveVersion = {
      ...rawVer,
      latestVersion:
        explicitLatest ||
        (runningBuildVersion && runningBuildVersion !== 'dev' ? runningBuildVersion : ''),
      serverBuildVersion: runningBuildVersion,
    };

    const persistedWorldDirector =
      allCfg.world_director && typeof allCfg.world_director === 'object' ? allCfg.world_director : {};
    const liveWorldDirector = worldEnv
      ? {
          ...persistedWorldDirector,
          weatherId: worldEnv.weatherId,
          weatherLocked: Boolean(worldEnv.weatherLocked),
          weatherLine: worldEnv.weatherLine,
          weatherEndsAtMs: worldEnv.weatherEndsAtMs,
          weatherDurationMin: worldEnv.weatherDurationMin,
          winterRotation: worldEnv.winterRotation,
          snowEnabled: worldEnv.snowEnabled,
          serverTimeMs: worldEnv.serverTimeMs,
          timeHours: worldEnv.timeHours,
          timePaused: Boolean(worldEnv.timePaused),
          cycleDurationSec: worldEnv.cycleDurationSec,
          otherworldMode: worldEnv.otherworldMode,
          otherworldActive: Boolean(worldEnv.otherworldActive),
          manualOtherworld: Boolean(worldEnv.manualOtherworld),
          pulseOverride: worldEnv.pulseOverride ?? null,
          holidayPreset: worldEnv.holidayPreset ?? null,
        }
      : persistedWorldDirector;

    return sendJson(res, 200, {
      ok: true,
      serverTimeMs: now,
      buildVersion: runningBuildVersion,
      whitelisted,
      maintenance: {
        enabled: Boolean(maint.enabled),
        title: String(maint.title || ''),
        message: String(maint.message || ''),
        etaText: String(maint.etaText || ''),
        scheduledAtMs: Number(maint.scheduledAtMs) || 0,
        countdownEndsAtMs: Number(maint.countdownEndsAtMs) || 0,
        kickTriggeredAtMs: Number(maint.kickTriggeredAtMs) || 0,
        whitelisted,
      },
      version: effectiveVersion,
      sponsor: allCfg.sponsor || {},
      featureFlags: allCfg.feature_flags || {},
      registration: allCfg.registration || { mode: 'invite', closed: false, notice: '' },
      economy: allCfg.economy || {},
      worldDirector: liveWorldDirector,
      worldEnv,
      fireworkShow: pub.fireworkShow ? { ...pub.fireworkShow, serverNowMs: now } : null,
      announcements: pub.activeAnnouncements,
      activeMarquees: pub.activeMarquees,
      treasures: pub.treasures,
      ads: pub.ads,
      merchants: pub.merchants,
      unreadMailCount,
    });
  }

  async function handleClientMailsGet(req, res) {
    const viewer = requireAuthUser(req, res);
    if (!viewer) return;
    const items = store.listUserMails(viewer.id);
    let unreadCount = 0;
    for (let i = 0; i < items.length; i++) {
      if (!items[i].isRead || items[i].claimable) unreadCount++;
    }
    return sendJson(res, 200, {
      ok: true,
      items,
      mails: items,
      unreadCount,
      unreadMailCount: unreadCount,
    });
  }

  async function handleClientMailRead(req, res, mailId) {
    const viewer = requireAuthUser(req, res);
    if (!viewer) return;
    const result = store.markMailRead(mailId, viewer.id);
    if (!result.ok) {
      return sendJson(res, result.status || 400, { ok: false, error: result.error || '标记已读失败' });
    }
    return sendJson(res, 200, {
      ...result,
      unreadMailCount: countUnreadMails(viewer.id),
    });
  }

  async function handleClientMailClaim(req, res, mailId) {
    const viewer = requireAuthUser(req, res);
    if (!viewer) return;
    const result = store.claimUserMail(mailId, viewer.id);
    if (!result.ok) {
      return sendJson(res, result.status || 400, { ok: false, error: result.error || '领取附件失败' });
    }
    return sendJson(res, 200, {
      ...result,
      unreadMailCount: countUnreadMails(viewer.id),
    });
  }

  async function handleClientReport(req, res) {
    const ip = getClientIp(req);
    const rate = reportRateLimit(ip);
    if (!rate.allowed) {
      return sendJson(
        res,
        429,
        { ok: false, error: '提交举报过于频繁，请稍后再试' },
        { 'Retry-After': String(rate.retryAfterSec) }
      );
    }
    // 安全加固：举报/反馈接口要求登录居民账号，防止未登录脚本批量灌入垃圾/XSS 试探工单
    const viewer = requireAuthUser(req, res);
    if (!viewer) return;
    const userRate = reportUserRateLimit(viewer.id);
    if (!userRate.allowed && !isLoopbackRateExempt(ip)) {
      return sendJson(
        res,
        429,
        { ok: false, error: '提交举报过于频繁，请稍后再试' },
        { 'Retry-After': String(userRate.retryAfterSec) }
      );
    }

    const body = await readJsonBody(req, 32 * 1024);
    const rawCategory = stripCleanText(body.category || 'chat', 32).toLowerCase();
    const category = ALLOWED_REPORT_CATEGORIES.has(rawCategory) ? rawCategory : 'other';
    const reason = stripCleanText(body.reason || body.content || '', 500);
    if (reason.length < 2) {
      return sendJson(res, 400, { ok: false, error: '请至少填写 2 个字的举报或反馈说明' });
    }
    if (/(.)\1{29,}/.test(reason)) {
      return sendJson(res, 400, { ok: false, error: '请填写有效的举报或反馈说明' });
    }
    const targetUserId = stripCleanText(body.targetUserId || '', 64);
    const targetNick = stripCleanText(body.targetNick || '', 48);
    const reporterNick = stripCleanText(viewer.nickname || viewer.username || '柳州市民', 32) || '柳州市民';

    const rawEv = body.evidence && typeof body.evidence === 'object' && !Array.isArray(body.evidence)
      ? body.evidence
      : {};
    const evidence = { ip };
    if (typeof rawEv.snippet === 'string' && rawEv.snippet.trim()) {
      evidence.snippet = stripCleanText(rawEv.snippet, 300);
    }
    if (rawEv.pos && typeof rawEv.pos === 'object') {
      const px = Number(rawEv.pos.x);
      const py = Number(rawEv.pos.y);
      const pz = Number(rawEv.pos.z);
      if (Number.isFinite(px) && Number.isFinite(pz)) {
        evidence.pos = {
          x: Math.round(px * 100) / 100,
          y: Number.isFinite(py) ? Math.round(py * 100) / 100 : 0,
          z: Math.round(pz * 100) / 100,
        };
      }
    }
    if (typeof rawEv.district === 'string' && rawEv.district.trim()) {
      evidence.district = stripCleanText(rawEv.district, 64);
    }
    if (typeof rawEv.buildVersion === 'string' && rawEv.buildVersion.trim()) {
      evidence.buildVersion = stripCleanText(rawEv.buildVersion, 48);
    }
    if (typeof rawEv.quality === 'string' && rawEv.quality.trim()) {
      evidence.quality = stripCleanText(rawEv.quality, 24);
    }
    if (typeof rawEv.mode === 'string' && rawEv.mode.trim()) {
      evidence.mode = stripCleanText(rawEv.mode, 24);
    }

    const report = store.createPlayerReport({
      reporterUserId: viewer.id,
      reporterNick,
      targetUserId,
      targetNick,
      category,
      reason,
      evidence,
    });
    return sendJson(res, 200, { ok: true, report });
  }

  async function handleClientErrorTelemetry(req, res) {
    const ip = getClientIp(req);
    const rate = clientErrorRateLimit(ip);
    if (!rate.allowed) {
      return sendJson(
        res,
        429,
        { ok: false, error: '错误上报过于频繁' },
        { 'Retry-After': String(rate.retryAfterSec) }
      );
    }
    const viewer = resolveAuthUserFromReq(req);
    const body = await readJsonBody(req, 32 * 1024);
    const list = Array.isArray(body.errors) ? body.errors.slice(0, 10) : [body];
    const batch = [];
    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      if (!item || typeof item !== 'object') continue;
      const msg = typeof item.message === 'string' ? item.message.trim().slice(0, 500) : '';
      if (!msg && !item.stack) continue;
      batch.push({
        signature: typeof item.signature === 'string' ? item.signature.slice(0, 160) : '',
        message: msg || 'Client Error',
        stack: typeof item.stack === 'string' ? item.stack.slice(0, 4000) : '',
        buildVersion: typeof item.buildVersion === 'string' ? item.buildVersion.slice(0, 48) : resolveBuildVersion(),
        context: item.context && typeof item.context === 'object' ? item.context : {},
        userId: viewer?.id || '',
      });
    }
    const results = typeof store.logClientErrorsBatch === 'function'
      ? store.logClientErrorsBatch(batch)
      : batch.map((item) => store.logClientError(item));
    return sendJson(res, 200, { ok: true, logged: results.length, items: results });
  }

  async function handleO2OMerchantsPublicGet(req, res) {
    const merchants = store.getOpsConfig('feature_flags')?.o2o_coupons === true
      ? store.getActiveO2OMerchants(Date.now()) : [];
    return sendJson(res, 200, { ok: true, items: merchants, merchants });
  }

  async function handleO2OCouponClaimPost(req, res, couponId) {
    const viewer = requireAuthUser(req, res);
    if (!viewer) return;
    const flags = store.getOpsConfig('feature_flags');
    if (flags?.o2o_coupons !== true) {
      return sendJson(res, 403, { ok: false, code: 'feature_disabled', error: 'O2O 优惠券功能临时维护中' });
    }
    const requestId = req.headers['idempotency-key'] || '';
    const result = store.claimO2OCoupon(couponId, viewer.id, Date.now(), requestId, req.headers['x-coupon-offer']);
    if (!result.ok) {
      return sendJson(res, result.status || 400, {
        ok: false, error: result.error || '领券失败', stock: result.stock,
        code: result.code, coupon: result.coupon,
      });
    }
    return sendJson(res, 200, result);
  }

  async function handleO2OCouponsMineGet(req, res) {
    const viewer = requireAuthUser(req, res);
    if (!viewer) return;
    // 刷新会替换商户券列表，截断会让较早领取的未核销券从背包消失。
    const items = store.listUserCoupons(viewer.id, -1);
    return sendJson(res, 200, { ok: true, items, coupons: items, saveRevision: viewer.saveRevision });
  }

  async function handleO2OAnalyticsPost(req, res) {
    const ip = getClientIp(req);
    const rate = o2oAnalyticsRateLimit(ip);
    if (!rate.allowed) {
      return sendJson(
        res,
        429,
        { ok: false, error: '埋点上报过于频繁' },
        { 'Retry-After': String(rate.retryAfterSec) }
      );
    }
    const viewer = resolveAuthUserFromReq(req);
    if (!viewer && (req.headers?.authorization || extractQueryToken(req))) {
      return sendJson(res, 401, { ok: false, error: '登录已过期' });
    }
    const body = await readJsonBody(req, 64 * 1024);
    const events = Array.isArray(body) ? body : (Array.isArray(body?.events) ? body.events : []);
    if (store.getOpsConfig('feature_flags')?.o2o_coupons !== true) {
      return sendJson(res, 200, { ok: true, inserted: 0 });
    }
    const result = store.recordO2OAnalyticsBatch(events, viewer?.id || '');
    return sendJson(res, 200, result);
  }

  async function handleRequest(req, res) {
    const method = (req.method || 'GET').toUpperCase();
    const pathname = (req.url || '/').split('?')[0];

    if (method === 'OPTIONS') {
      if (!res.headersSent && !res.writableEnded && !res.destroyed) {
        res.writeHead(204, {
          Allow: 'GET, POST, OPTIONS',
        });
        res.end();
      }
      return;
    }

    try {
      if (pathname === '/api/auth/register' && method === 'POST') {
        return await handleRegister(req, res);
      }
      if (pathname === '/api/auth/login' && method === 'POST') {
        return await handleLogin(req, res);
      }
      if (pathname === '/api/auth/me' && method === 'GET') {
        return await handleMe(req, res);
      }
      if (pathname === '/api/auth/logout' && method === 'POST') {
        return await handleLogout(req, res);
      }
      if (pathname === '/api/auth/check-name' && method === 'POST') {
        return await handleCheckName(req, res);
      }
      if (pathname === '/api/auth/security-question' && method === 'POST') {
        return await handleSecurityQuestionSet(req, res);
      }
      if (pathname === '/api/auth/recovery/question' && method === 'POST') {
        return await handleRecoveryQuestionLookup(req, res);
      }
      if (pathname === '/api/auth/recovery/reset' && method === 'POST') {
        return await handleRecoveryResetPassword(req, res);
      }
      if (pathname === '/api/profile/rename' && method === 'POST') {
        return await handleProfileRename(req, res);
      }
      if (pathname === '/api/profile/save' && method === 'POST') {
        return await handleProfileSave(req, res);
      }
      if (pathname === '/api/save' && method === 'POST') {
        return await handleRealtimeBeaconSave(req, res);
      }
      if (pathname === '/api/profile/beacon-save' && method === 'POST') {
        return await handleRealtimeBeaconSave(req, res);
      }
      const fishingMatch = /^\/api\/fishing\/(state|cast|cancel|land|choose|move|buy)$/.exec(pathname);
      if (fishingMatch && method === (fishingMatch[1] === 'state' ? 'GET' : 'POST')) {
        const viewer = requireAuthUser(req, res);
        if (!viewer) return;
        if (!fishingRateLimit(viewer.id, getClientIp(req)).allowed) {
          return sendJson(res, 429, { ok: false, error: '操作太快，请稍后再试' });
        }
        const op = fishingMatch[1];
        const input = method === 'GET' ? {} : await readJsonBody(req, 16 * 1024);
        if (!input || typeof input !== 'object' || Array.isArray(input)) {
          return sendJson(res, 400, { ok: false, error: '无效垂钓操作' });
        }
        const result = store.fishingService.request(viewer.id, op, input, {
          pos: op === 'cast' || op === 'land' ? multiplayer?.getOnlineUsersMap?.().get(viewer.id) : null,
          env: op === 'cast' ? multiplayer?.getWorldEnv?.() : undefined,
        });
        if (result.ok && op === 'land') invalidatePublicCaches('leaderboard');
        return sendJson(res, result.ok ? 200 : result.status || 400, result);
      }
      if (pathname === '/api/leaderboard' && method === 'GET') {
        return await handleLeaderboardGet(req, res);
      }
      if (pathname === '/api/leaderboard/summary' && method === 'GET') {
        return await handleLeaderboardSummaryGet(req, res);
      }
      if (pathname === '/api/leaderboard/submit' && method === 'POST') {
        return await handleLeaderboardSubmitPost(req, res);
      }

      // 游戏客户端运营与 O2O 接口
      if (pathname === '/api/client/bootstrap' && method === 'GET') {
        return await handleClientBootstrap(req, res);
      }
      if (pathname === '/api/client/mails' && method === 'GET') {
        return await handleClientMailsGet(req, res);
      }
      const mailReadMatch = method === 'POST' ? /^\/api\/client\/mails\/([^/]+)\/read$/.exec(pathname) : null;
      if (mailReadMatch) {
        return await handleClientMailRead(req, res, decodeURIComponent(mailReadMatch[1]));
      }
      const mailClaimMatch = method === 'POST' ? /^\/api\/client\/mails\/([^/]+)\/claim$/.exec(pathname) : null;
      if (mailClaimMatch) {
        return await handleClientMailClaim(req, res, decodeURIComponent(mailClaimMatch[1]));
      }
      if (pathname === '/api/client/report' && method === 'POST') {
        return await handleClientReport(req, res);
      }
      if (pathname === '/api/telemetry/client-error' && method === 'POST') {
        return await handleClientErrorTelemetry(req, res);
      }
      if (pathname === '/api/o2o/merchants' && method === 'GET') {
        return await handleO2OMerchantsPublicGet(req, res);
      }
      if (pathname === '/api/o2o/coupons/mine' && method === 'GET') {
        return await handleO2OCouponsMineGet(req, res);
      }
      const couponClaimMatch = method === 'POST' ? /^\/api\/o2o\/coupons\/([^/]+)\/claim$/.exec(pathname) : null;
      if (couponClaimMatch) {
        return await handleO2OCouponClaimPost(req, res, decodeURIComponent(couponClaimMatch[1]));
      }
      if (pathname === '/api/o2o/analytics' && method === 'POST') {
        return await handleO2OAnalyticsPost(req, res);
      }

      if (pathname === '/api/admin/moderation/action' && method === 'POST') {
        return await handleAdminModerationAction(req, res);
      }

      // 旧版手机 API 全面下架（410 Gone）
      if (pathname === '/api/phone' || pathname.startsWith('/api/phone/')) {
        return handlePhoneGone(req, res);
      }

      // 柳州好友系统 REST API
      if (pathname === '/api/friends' && method === 'GET') {
        return await handleFriendsGet(req, res);
      }
      if (pathname === '/api/friends/request' && method === 'POST') {
        return await handleFriendRequest(req, res);
      }
      if (pathname === '/api/friends/respond' && method === 'POST') {
        return await handleFriendRespond(req, res);
      }
      if (pathname === '/api/friends/remove' && method === 'POST') {
        return await handleFriendRemove(req, res);
      }
      if (pathname === '/api/friends/dm' && method === 'GET') {
        return await handleFriendDmGet(req, res);
      }
      if (pathname === '/api/friends/dm' && method === 'POST') {
        return await handleFriendDmSend(req, res);
      }
      if (pathname === '/api/friends/unread' && method === 'GET') {
        return await handleFriendUnreadGet(req, res);
      }

      return sendJson(res, 404, { ok: false, error: 'API 路径不存在' });
    } catch (err) {
      if (err instanceof URIError) {
        return sendJson(res, 400, { ok: false, error: '无效的 URL 编码' });
      }
      const code = err && Number.isInteger(err.statusCode) ? err.statusCode : 500;
      const message = code >= 500 ? '服务器内部错误' : err.message || '请求无效';
      if (code >= 500) console.error('[AuthService] Error:', pathname, err);
      return sendJson(res, code, { ok: false, error: message });
    }
  }

  return {
    handleRequest,
    attachMultiplayer,
    ensureInitialized,
    verifySessionToken,
    getRealtimeState,
    saveRealtimeStatesBatch,
    getUserMuteUntil,
    setUserMute,
    forceModeratePlayerName,
    getModerationStats,
    getStore: () => store,
    getModerator: () => moderator,
    store,
    moderator,
    setBuildVersion,
    isMaintenanceWhitelisted,
    invalidatePublicCaches,
    getPublicCacheEpoch,
    close,
    getDbStats,
    getDbHealth: () => store.getHealth(),
    dataDir: dir,
  };
}
