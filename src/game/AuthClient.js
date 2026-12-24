/**
 * 网上柳州（LIUZHOU ONLINE）· 前端居民认证与云存档客户端（AuthClient）
 *
 * - 持久化键：localStorage['lz_auth_token_v1']
 * - 负责内测邀请码注册、账号登录、会话恢复（/api/auth/me）、安全登出与云端档案保存（/api/profile/save）。
 * - 所有网络异常与 401 均安全降级，绝不抛出未捕获异常。
 */

export const AUTH_TOKEN_KEY = 'lz_auth_token_v1';
const BEACON_PHOTO_STRIP_BYTES = 48 * 1024;
const BEACON_HARD_MAX_BYTES = 60 * 1024;

function measureUtf8Bytes(str) {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(str).byteLength;
  }
  return str.length * 2;
}

function serializeBeaconPayload(bodyObj) {
  let serialized = JSON.stringify(bodyObj);
  if (measureUtf8Bytes(serialized) <= BEACON_PHOTO_STRIP_BYTES) {
    return serialized;
  }
  // 省略大图字段时由服务端按补丁合并，不能为了照片丢掉整份未保存的奖励。
  if (!bodyObj.profile) return serialized;
  const profile = { ...bodyObj.profile };
  if (profile.idCard) {
    profile.idCard = { ...profile.idCard };
    delete profile.idCard.photoDataUrl;
  }
  const trimmed = { ...bodyObj, profile };
  serialized = JSON.stringify(trimmed);
  if (measureUtf8Bytes(serialized) <= BEACON_HARD_MAX_BYTES) return serialized;
  delete profile.savedPhotos;
  delete profile.coupons; // 券包由服务器保管
  serialized = JSON.stringify(trimmed);
  if (measureUtf8Bytes(serialized) <= BEACON_HARD_MAX_BYTES) return serialized;
  // 极大的旧存档优先传余额及其对应的奖励标记，再按剩余字节尽量装入其他字段。
  const core = {};
  const keys = ['coins', 'xp', 'level', 'firstOuting', 'day1', 'levelMilestones', 'scenicStamps', 'dailyBounties', 'cityNotes'];
  const compact = { ...bodyObj, profile: core };
  for (const key of new Set([...keys, ...Object.keys(profile)])) {
    if (profile[key] === undefined) continue;
    core[key] = profile[key];
    if (measureUtf8Bytes(JSON.stringify(compact)) > BEACON_HARD_MAX_BYTES) delete core[key];
  }
  return JSON.stringify(compact);
}

function safeReadToken(key) {
  try {
    if (typeof globalThis.localStorage === 'undefined') return '';
    const val = globalThis.localStorage.getItem(key);
    return typeof val === 'string' ? val.trim() : '';
  } catch {
    return '';
  }
}

function safeWriteToken(key, token) {
  try {
    if (typeof globalThis.localStorage === 'undefined') return false;
    if (token) {
      globalThis.localStorage.setItem(key, token);
    } else {
      globalThis.localStorage.removeItem(key);
    }
    return true;
  } catch {
    return false;
  }
}

function normalizeUser(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const username = typeof raw.username === 'string' ? raw.username : '';
  const residentNo = typeof raw.residentNo === 'string' ? raw.residentNo : '';
  if (!username && !residentNo) return null;
  const maxUses = Number.isFinite(Number(raw.personalInviteMax))
    ? Math.max(0, Math.floor(Number(raw.personalInviteMax)))
    : 3;
  const remaining = Number.isFinite(Number(raw.personalInviteRemaining))
    ? Math.max(0, Math.floor(Number(raw.personalInviteRemaining)))
    : 0;
  return {
    id: typeof raw.id === 'string' ? raw.id : '',
    username,
    nickname: typeof raw.nickname === 'string' ? raw.nickname : '',
    residentNo,
    role: typeof raw.role === 'string' ? raw.role : 'resident',
    infiniteCoins: raw.infiniteCoins === true,
    personalInviteCode: typeof raw.personalInviteCode === 'string' ? raw.personalInviteCode : '',
    personalInviteMax: maxUses,
    personalInviteRemaining: remaining,
    renameChances: Number.isFinite(Number(raw.renameChances)) ? Math.max(0, Math.floor(Number(raw.renameChances))) : 0,
    nameModeratedAt: Number.isFinite(Number(raw.nameModeratedAt)) ? Number(raw.nameModeratedAt) : 0,
    nameModerationReason: typeof raw.nameModerationReason === 'string' ? raw.nameModerationReason : '',
    mutedUntil: Number.isFinite(Number(raw.mutedUntil)) ? Number(raw.mutedUntil) : 0,
    bannedUntil: Number.isFinite(Number(raw.bannedUntil)) ? Number(raw.bannedUntil) : 0,
    banReason: typeof raw.banReason === 'string' ? raw.banReason : '',
    usernameFlagged: raw.usernameFlagged === true,
    hasSecurityQuestion: raw.hasSecurityQuestion === true || Boolean(typeof raw.securityQuestion === 'string' && raw.securityQuestion.trim()),
    securityQuestion: typeof raw.securityQuestion === 'string' ? raw.securityQuestion : '',
    createdAt: Number.isFinite(Number(raw.createdAt)) ? Number(raw.createdAt) : 0,
  };
}

function extractStructuredError(status, data) {
  const out = {};
  if (!data || typeof data !== 'object') return out;
  if (typeof data.code === 'string' && data.code) out.code = data.code;
  if (status === 403 || out.code === 'banned') {
    if (data.bannedUntil !== undefined && Number.isFinite(Number(data.bannedUntil))) {
      out.bannedUntil = Number(data.bannedUntil);
    }
    if (typeof data.reason === 'string') out.reason = data.reason;
    if (typeof data.banReason === 'string' && !out.reason) out.reason = data.banReason;
  }
  if (status === 503 || out.code === 'maintenance') {
    if (typeof data.title === 'string') out.title = data.title;
    if (typeof data.message === 'string') out.message = data.message;
    if (typeof data.etaText === 'string') out.etaText = data.etaText;
    else if (typeof data.eta === 'string') out.etaText = data.eta;
    if (data.maintenance && typeof data.maintenance === 'object') {
      if (!out.title && typeof data.maintenance.title === 'string') out.title = data.maintenance.title;
      if (!out.message && typeof data.maintenance.message === 'string') out.message = data.maintenance.message;
      if (!out.etaText && typeof data.maintenance.etaText === 'string') out.etaText = data.maintenance.etaText;
    }
  }
  if (status === 409 || out.code === 'stale_revision' || data.staleRevision === true) {
    if (data.saveRevision !== undefined && Number.isFinite(Number(data.saveRevision))) {
      out.saveRevision = Math.max(0, Math.floor(Number(data.saveRevision)));
    }
    if (data.profile !== undefined) out.profile = data.profile;
    if (data.staleRevision === true || out.code === 'stale_revision') {
      out.staleRevision = true;
      if (!out.code) out.code = 'stale_revision';
    }
  }
  if (typeof data.notice === 'string') out.notice = data.notice;
  return out;
}

function cloneUser(user) {
  return user ? { ...user } : null;
}

export function createAuthClient({ apiBase = '' } = {}) {
  const baseUrl = typeof apiBase === 'string' ? apiBase.replace(/\/+$/, '') : '';
  let token = safeReadToken(AUTH_TOKEN_KEY);
  let currentUser = null;
  let saveRevision = 0;
  let saveReceipt = null;
  let unreadMailCount = 0;
  const listeners = new Set();
  const profileSyncListeners = new Set();
  let cloudSaveGuard = null;
  let beforeLogout = null;
  let authAttempt = 0;

  function setBeforeLogout(fn) {
    beforeLogout = typeof fn === 'function' ? fn : null;
  }

  function notifyServerProfileSync(payload) {
    if (!payload || typeof payload !== 'object') return;
    for (const fn of profileSyncListeners) {
      try {
        fn(payload);
      } catch (err) {
        console.warn('[AuthClient] onServerProfileSync listener error:', err);
      }
    }
  }

  function onServerProfileSync(fn) {
    if (typeof fn !== 'function') return () => {};
    profileSyncListeners.add(fn);
    return () => profileSyncListeners.delete(fn);
  }

  function setCloudSaveGuard(fn) {
    cloudSaveGuard = typeof fn === 'function' ? fn : null;
  }

  function isCloudSaveBlocked() {
    if (typeof cloudSaveGuard !== 'function') return false;
    try {
      return Boolean(cloudSaveGuard());
    } catch {
      return false;
    }
  }

  function getApiBase() {
    return baseUrl;
  }

  function getSaveRevision() {
    return saveRevision;
  }

  function setSaveRevision(rev) {
    const n = Number(rev);
    if (Number.isSafeInteger(n) && n >= saveRevision) {
      saveRevision = n;
    }
    return saveRevision;
  }

  function getUnreadMailCount() {
    return unreadMailCount;
  }

  function setUnreadMailCount(n) {
    const v = Number(n);
    if (Number.isFinite(v) && v >= 0) {
      unreadMailCount = Math.floor(v);
    }
    return unreadMailCount;
  }

  function syncMetaFromResponse(data) {
    if (!data || typeof data !== 'object') return;
    saveReceipt = data.saveReceipt || null;
    const rawRev = data.saveRevision ?? data.save?.saveRevision;
    if (rawRev !== undefined && Number.isFinite(Number(rawRev)) && Number(rawRev) >= 0) {
      setSaveRevision(rawRev);
    }
    const rawUnread = data.unreadMailCount ?? data.unreadCount;
    if (rawUnread !== undefined && Number.isFinite(Number(rawUnread)) && Number(rawUnread) >= 0) {
      unreadMailCount = Math.floor(Number(rawUnread));
    }
  }

  function getToken() {
    return token;
  }

  function getUser() {
    return cloneUser(currentUser);
  }

  function isLoggedIn() {
    return Boolean(token && currentUser);
  }

  function notifyAuthChange(reason = 'update') {
    const snap = cloneUser(currentUser);
    const loggedIn = Boolean(token && currentUser);
    for (const fn of listeners) {
      try {
        fn(snap, { loggedIn, reason });
      } catch (err) {
        console.warn('[AuthClient] onAuthChange listener error:', err);
      }
    }
  }

  function onAuthChange(fn) {
    if (typeof fn !== 'function') return () => {};
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function clearLocalAuth(reason = 'clear') {
    ++authAttempt;
    const hadState = Boolean(token || currentUser);
    const previousToken = token;
    token = '';
    currentUser = null;
    saveRevision = 0;
    saveReceipt = null;
    unreadMailCount = 0;
    // 其他标签页可能已经登录另一个居民。
    if (safeReadToken(AUTH_TOKEN_KEY) === previousToken) safeWriteToken(AUTH_TOKEN_KEY, '');
    if (hadState) {
      notifyAuthChange(reason);
    }
  }

  async function requestJson(path, { method = 'GET', body, auth = false, timeoutMs = 10000 } = {}) {
    const requestToken = token;
    const fetchFn = globalThis.fetch;
    if (typeof fetchFn !== 'function') {
      return { ok: false, status: 0, data: null, error: '当前环境不支持网络请求' };
    }
    const headers = {};
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    if (auth && token) {
      headers.Authorization = `Bearer ${token}`;
    }
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const ms = Number.isFinite(Number(timeoutMs)) && Number(timeoutMs) > 0 ? Number(timeoutMs) : 10000;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), ms) : null;
    try {
      const res = await fetchFn(`${baseUrl}${path}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: ctrl?.signal,
      });
      let data = null;
      try {
        data = await res.json();
      } catch {
        data = null;
      }
      if (auth && requestToken !== token) {
        return { ok: false, status: 0, data: null, reason: 'session_changed' };
      }
      const ok = Boolean(res.ok && data && data.ok !== false);
      const structured = !ok ? extractStructuredError(res.status, data) : {};
      return {
        ok,
        status: res.status,
        data,
        error:
          data && typeof data.error === 'string'
            ? data.error
            : data && typeof data.message === 'string' && !ok
              ? data.message
              : '',
        ...structured,
      };
    } catch (err) {
      const isTimeout = Boolean(err && err.name === 'AbortError');
      return {
        ok: false,
        status: 0,
        data: null,
        error: isTimeout ? '网络请求超时，请稍后重试' : '网络连接异常，请稍后重试',
      };
    } finally {
      if (timer !== null) clearTimeout(timer);
    }
  }

  async function restoreSession() {
    if (!token) {
      token = safeReadToken(AUTH_TOKEN_KEY);
    }
    if (!token) {
      currentUser = null;
      return { ok: false };
    }
    const attempt = authAttempt;
    const res = await requestJson('/api/auth/me', { method: 'GET', auth: true });
    if (attempt !== authAttempt || (res.ok && Number(res.data?.saveRevision) < saveRevision)) {
      return { ok: false, skipped: true, reason: 'session_changed' };
    }
    if (res.status === 401) {
      clearLocalAuth('expired');
      return { ok: false, status: 401, expired: true, error: res.error || '登录状态已失效，请重新登录' };
    }
    if (res.status === 403 && res.code === 'banned') {
      return {
        ok: false,
        status: 403,
        code: 'banned',
        bannedUntil: res.bannedUntil ?? 0,
        reason: res.reason || res.error || '',
        error: res.error || '账号已被封禁',
      };
    }
    if (res.status === 503 && res.code === 'maintenance') {
      return {
        ok: false,
        status: 503,
        code: 'maintenance',
        title: res.title || '系统停服维护中',
        message: res.message || res.error || '',
        etaText: res.etaText || '',
        error: res.error || res.message || '系统维护中',
      };
    }
    if (res.ok && res.data?.user) {
      const normalized = normalizeUser(res.data.user);
      if (normalized) {
        currentUser = normalized;
        syncMetaFromResponse(res.data);
        notifyAuthChange('restore');
        return {
          ok: true,
          user: cloneUser(currentUser),
          profile: res.data.profile ?? null,
          saveRevision,
          unreadMailCount,
        };
      }
    }
    return {
      ok: false,
      status: res.status,
      code: res.code || '',
      error: res.error || '无法恢复登录会话',
    };
  }

  async function register({ username, password, inviteCode, securityQuestion = '', securityAnswer = '' } = {}) {
    const payload = {
      username: typeof username === 'string' ? username.trim() : '',
      password: typeof password === 'string' ? password : '',
      inviteCode: typeof inviteCode === 'string' ? inviteCode.trim() : '',
    };
    const cleanQ = typeof securityQuestion === 'string' ? securityQuestion.trim() : '';
    const cleanA = typeof securityAnswer === 'string' ? securityAnswer.trim() : '';
    if (cleanQ || cleanA) {
      payload.securityQuestion = cleanQ;
      payload.securityAnswer = cleanA;
    }
    const attempt = ++authAttempt;
    const res = await requestJson('/api/auth/register', {
      method: 'POST',
      body: payload,
    });
    if (attempt !== authAttempt) return { ok: false, skipped: true, reason: 'session_changed' };
    if (res.ok && typeof res.data?.token === 'string' && res.data.token && res.data.user) {
      const normalized = normalizeUser(res.data.user);
      if (normalized) {
        token = res.data.token;
        saveRevision = 0;
        unreadMailCount = 0;
        currentUser = normalized;
        syncMetaFromResponse(res.data);
        safeWriteToken(AUTH_TOKEN_KEY, token);
        notifyAuthChange('register');
        return {
          ok: true,
          user: cloneUser(currentUser),
          profile: res.data.profile ?? null,
          saveRevision,
          unreadMailCount,
        };
      }
    }
    return {
      ok: false,
      status: res.status,
      code: res.code || '',
      bannedUntil: res.bannedUntil,
      reason: res.reason,
      title: res.title,
      message: res.message,
      etaText: res.etaText,
      notice: res.notice,
      error: res.error || '注册失败，请检查账号或邀请码',
    };
  }

  async function login({ username, password } = {}) {
    const attempt = ++authAttempt;
    const res = await requestJson('/api/auth/login', {
      method: 'POST',
      body: {
        username: typeof username === 'string' ? username.trim() : '',
        password: typeof password === 'string' ? password : '',
      },
    });
    if (attempt !== authAttempt) return { ok: false, skipped: true, reason: 'session_changed' };
    if (res.ok && typeof res.data?.token === 'string' && res.data.token && res.data.user) {
      const normalized = normalizeUser(res.data.user);
      if (normalized) {
        token = res.data.token;
        saveRevision = 0;
        unreadMailCount = 0;
        currentUser = normalized;
        syncMetaFromResponse(res.data);
        safeWriteToken(AUTH_TOKEN_KEY, token);
        notifyAuthChange('login');
        return {
          ok: true,
          user: cloneUser(currentUser),
          profile: res.data.profile ?? null,
          saveRevision,
          unreadMailCount,
        };
      }
    }
    return {
      ok: false,
      status: res.status,
      code: res.code || '',
      bannedUntil: res.bannedUntil,
      reason: res.reason,
      title: res.title,
      message: res.message,
      etaText: res.etaText,
      error: res.error || '账号或密码错误',
    };
  }

  async function logout() {
    const requestToken = token;
    if (requestToken && isLoggedIn() && beforeLogout && !isCloudSaveBlocked()) {
      const saved = await beforeLogout();
      if (requestToken !== token) return { ok: false, reason: 'session_changed' };
      if (!saved?.ok) {
        return { ok: false, reason: 'save_failed', error: saved?.error || '进度尚未保存，请稍后再试' };
      }
    }
    if (requestToken) {
      await requestJson('/api/auth/logout', { method: 'POST', auth: true });
      if (requestToken !== token) return { ok: false, reason: 'session_changed' };
    }
    clearLocalAuth('logout');
    return { ok: true };
  }

  async function saveProfileToCloud(profile, { baseRevision, writeId, force = false } = {}) {
    if (!isLoggedIn()) {
      return { ok: false, staleRevision: false, clamped: false, saveRevision, profile: null, error: '未登录，无法同步云端档案' };
    }
    if (isCloudSaveBlocked()) {
      return {
        ok: false,
        skipped: true,
        reason: 'unlock_all_test_drive',
        staleRevision: false,
        clamped: false,
        saveRevision,
        profile: null,
        error: '',
      };
    }
    const body = { profile, writeId };
    if (force) body.force = true;
    const effectiveRev = baseRevision ?? saveRevision;
    if (Number.isSafeInteger(effectiveRev) && effectiveRev > 0) body.baseRevision = effectiveRev;
    const requestToken = token;
    const res = await requestJson('/api/profile/save', {
      method: 'POST',
      auth: true,
      body,
    });
    // 在云存档请求往返期间可能已经登出或换号。不能用旧响应更新新会话或清空登录。
    if (requestToken !== token) {
      return { ok: false, skipped: true, reason: 'session_changed', staleRevision: false, clamped: false, profile: null };
    }
    if (res.status === 401) {
      clearLocalAuth('expired');
      return { ok: false, status: 401, expired: true, staleRevision: false, clamped: false, saveRevision: 0, profile: null, error: res.error || '登录已过期，请重新登录' };
    }
    if (res.status === 409 || res.staleRevision || res.code === 'stale_revision') {
      const serverRev = Number.isFinite(Number(res.saveRevision ?? res.data?.saveRevision))
        ? Math.max(0, Math.floor(Number(res.saveRevision ?? res.data?.saveRevision)))
        : saveRevision;
      if (serverRev < saveRevision) return { ok: false, skipped: true, reason: 'superseded' };
      setSaveRevision(serverRev);
      const serverProfile = res.profile ?? res.data?.profile ?? null;
      const errMsg = res.error || '云端存档版本较新，已自动拉取最新档案';
      if (serverProfile && typeof serverProfile === 'object') {
        notifyServerProfileSync({
          kind: 'stale_revision',
          staleRevision: true,
          clamped: false,
          anomalyKind: '',
          warning: errMsg,
          saveRevision,
          profile: serverProfile,
        });
      }
      return {
        ok: false,
        status: 409,
        walletOnly: res.data?.walletOnly === true,
        writtenCoins: res.data?.writtenCoins,
        code: 'stale_revision',
        staleRevision: true,
        clamped: false,
        saveRevision,
        profile: serverProfile,
        error: errMsg,
      };
    }
    if (res.ok) {
      // 另一条查询可能已看到较新的扣费。这里要返回本次写入的版本，不能冒充最新版本。
      const committedRevision = res.data?.saveRevision;
      syncMetaFromResponse(res.data);
      const clamped = res.data?.clamped === true;
      const anomalyKind = typeof res.data?.anomalyKind === 'string' ? res.data.anomalyKind : '';
      const warning = typeof res.data?.warning === 'string' ? res.data.warning : '';
      const serverProfile = res.data?.profile ?? null;
      if (clamped && serverProfile && typeof serverProfile === 'object') {
        notifyServerProfileSync({
          kind: 'clamped',
          staleRevision: false,
          clamped: true,
          anomalyKind,
          warning,
          saveRevision: committedRevision,
          profile: serverProfile,
        });
      }
      return {
        ok: true,
        staleRevision: false,
        clamped,
        anomalyKind,
        warning,
        saveRevision: committedRevision,
        profile: serverProfile,
        savedAt: Number.isFinite(Number(res.data?.savedAt)) ? Number(res.data.savedAt) : Date.now(),
        authoritativeName: typeof res.data?.authoritativeName === 'string' ? res.data.authoritativeName : '',
      };
    }
    return {
      ok: false,
      status: res.status,
      code: res.code || '',
      staleRevision: false,
      clamped: false,
      saveRevision,
      profile: null,
      bannedUntil: res.bannedUntil,
      reason: res.reason,
      title: res.title,
      message: res.message,
      etaText: res.etaText,
      error: res.error || '云端保存失败',
    };
  }

  async function saveProfile(profile, opts = {}) {
    return saveProfileToCloud(profile, opts);
  }

  async function checkName(name) {
    const res = await requestJson('/api/auth/check-name', {
      method: 'POST',
      auth: Boolean(token),
      body: { name: typeof name === 'string' ? name.trim() : '' },
    });
    if (res.ok) {
      return { ok: true, name: typeof res.data?.name === 'string' ? res.data.name : String(name || '').trim() };
    }
    return { ok: false, error: res.error || '昵称包含不合规内容，请更换后重试' };
  }

  async function rename(name) {
    if (!isLoggedIn()) {
      return { ok: false, error: '请先登录后再修改昵称' };
    }
    const res = await requestJson('/api/profile/rename', {
      method: 'POST',
      auth: true,
      body: { name: typeof name === 'string' ? name.trim() : '' },
    });
    if (res.status === 401) {
      clearLocalAuth('expired');
      return { ok: false, expired: true, error: res.error || '登录已过期，请重新登录' };
    }
    if (res.ok && res.data?.user) {
      const normalized = normalizeUser(res.data.user);
      syncMetaFromResponse(res.data);
      if (normalized) {
        currentUser = normalized;
        notifyAuthChange('rename');
      }
      return {
        ok: true,
        name: typeof res.data?.name === 'string' ? res.data.name : String(name || '').trim(),
        renameChances: Number.isFinite(Number(res.data?.renameChances)) ? Number(res.data.renameChances) : 0,
        user: cloneUser(currentUser),
        profile: res.data?.profile ?? null,
        saveRevision,
      };
    }
    return { ok: false, error: res.error || '修改昵称失败，请稍后再试' };
  }

  async function setSecurityQuestion({ question, answer, currentPassword = '' } = {}) {
    if (!isLoggedIn()) {
      return { ok: false, error: '请先登录后再设置密保' };
    }
    const res = await requestJson('/api/auth/security-question', {
      method: 'POST',
      auth: true,
      body: {
        question: typeof question === 'string' ? question.trim() : '',
        answer: typeof answer === 'string' ? answer.trim() : '',
        currentPassword: typeof currentPassword === 'string' ? currentPassword : '',
      },
    });
    if (res.status === 401) {
      clearLocalAuth('expired');
      return { ok: false, expired: true, error: res.error || '登录已过期，请重新登录' };
    }
    if (res.ok && res.data?.user) {
      const normalized = normalizeUser(res.data.user);
      if (normalized) {
        currentUser = normalized;
        notifyAuthChange('security_question');
      }
      return {
        ok: true,
        hasSecurityQuestion: true,
        securityQuestion: typeof res.data?.securityQuestion === 'string' ? res.data.securityQuestion : '',
        user: cloneUser(currentUser),
      };
    }
    return { ok: false, error: res.error || '设置密保失败，请稍后重试' };
  }

  async function lookupRecoveryQuestion(username) {
    const res = await requestJson('/api/auth/recovery/question', {
      method: 'POST',
      body: { username: typeof username === 'string' ? username.trim() : '' },
    });
    if (res.ok && res.data) {
      return {
        ok: true,
        username: typeof res.data.username === 'string' ? res.data.username : String(username || '').trim(),
        hasSecurityQuestion: Boolean(res.data.hasSecurityQuestion),
        question: typeof res.data.question === 'string' ? res.data.question : '',
        message: typeof res.data.message === 'string' ? res.data.message : '',
      };
    }
    return { ok: false, status: res.status, error: res.error || '查询账号密保失败' };
  }

  async function resetPasswordWithSecurity({ username, answer, newPassword } = {}) {
    const res = await requestJson('/api/auth/recovery/reset', {
      method: 'POST',
      body: {
        username: typeof username === 'string' ? username.trim() : '',
        answer: typeof answer === 'string' ? answer.trim() : '',
        newPassword: typeof newPassword === 'string' ? newPassword : '',
      },
    });
    if (res.ok) {
      return {
        ok: true,
        username: typeof res.data?.username === 'string' ? res.data.username : String(username || '').trim(),
        message: typeof res.data?.message === 'string' ? res.data.message : '密码重置成功，请使用新密码登录',
      };
    }
    return { ok: false, status: res.status, error: res.error || '密保验证失败，请重试' };
  }

  function applyServerUserPatch(patch = {}) {
    if (!currentUser || !patch || typeof patch !== 'object') return false;
    let changed = false;
    if (patch.renameChances !== undefined && Number.isFinite(Number(patch.renameChances))) {
      const next = Math.max(0, Math.floor(Number(patch.renameChances)));
      if (currentUser.renameChances !== next) {
        currentUser.renameChances = next;
        changed = true;
      }
    }
    if (typeof patch.nameModerationReason === 'string' && currentUser.nameModerationReason !== patch.nameModerationReason) {
      currentUser.nameModerationReason = patch.nameModerationReason;
      changed = true;
    }
    if (patch.mutedUntil !== undefined && Number.isFinite(Number(patch.mutedUntil))) {
      currentUser.mutedUntil = Math.max(0, Math.floor(Number(patch.mutedUntil)));
      changed = true;
    }
    if (changed) notifyAuthChange('moderation_patch');
    return changed;
  }

  async function adminModerationAction(payload = {}) {
    if (!isLoggedIn()) return { ok: false, error: '未登录' };
    const res = await requestJson('/api/admin/moderation/action', {
      method: 'POST',
      auth: true,
      body: payload,
    });
    if (res.ok) return { ok: true, ...(res.data || {}) };
    return { ok: false, error: res.error || '管理操作失败' };
  }

  function sendBeaconSave(payload = {}) {
    if (!token || !payload || typeof payload !== 'object') return false;
    if (isCloudSaveBlocked()) return false;
    // 会话令牌仅放在 POST 请求体中，绝不拼入 URL Query 防止代理与服务器访问日志泄露
    const url = `${baseUrl}/api/save`;
    const bodyObj = { ...payload, token };
    if (bodyObj.baseRevision === undefined && saveRevision > 0) {
      bodyObj.baseRevision = saveRevision;
    }
    const serialized = serializeBeaconPayload(bodyObj);
    try {
      if (typeof globalThis.navigator?.sendBeacon === 'function') {
        const blob = new Blob([serialized], { type: 'application/json' });
        if (globalThis.navigator.sendBeacon(url, blob)) return true;
      }
      if (typeof globalThis.fetch === 'function') {
        void globalThis.fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: serialized,
          keepalive: true,
        }).catch(() => {});
        return true;
      }
    } catch {
      return false;
    }
    return false;
  }

  return {
    getApiBase,
    getToken,
    getUser,
    isLoggedIn,
    onAuthChange,
    onServerProfileSync,
    setCloudSaveGuard,
    setBeforeLogout,
    restoreSession,
    register,
    login,
    logout,
    saveProfile,
    saveProfileToCloud,
    getSaveRevision,
    getSaveReceipt: () => saveReceipt,
    setSaveRevision,
    getUnreadMailCount,
    setUnreadMailCount,
    checkName,
    rename,
    setSecurityQuestion,
    lookupRecoveryQuestion,
    resetPasswordWithSecurity,
    applyServerUserPatch,
    adminModerationAction,
    sendBeaconSave,
  };
}
