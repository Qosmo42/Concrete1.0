/**
 * 网上柳州（LIUZHOU ONLINE）· 全城真实排行榜客户端（LeaderboardClient）
 *
 * - 对接服务端真实 SQLite 排行榜 API：
 *   * GET  /api/leaderboard?board=...&period=all|weekly&scope=global|friends&subKey=...&limit=...
 *   * GET  /api/leaderboard/summary?period=all|weekly
 *   * POST /api/leaderboard/submit
 * - 15 秒内存 TTL 读缓存（支持 force: true 强刷，成绩提交成功与登录状态变更时立即失效）
 * - 所有网络/解析/HTTP 异常均安全降级，绝不抛出未捕获异常
 * - 100% 真实注册玩家数据，零虚拟 NPC
 */

const CACHE_TTL_MS = 15_000;
const MAX_CACHE_ENTRIES = 128;

export const SPEED_TRAP_SUBKEYS = Object.freeze([
  Object.freeze({
    id: '',
    label: '全城极速',
    shortLabel: '全城极速',
    fullName: '六桥全城极速榜',
    subLabel: 'ALL 6 SPEED TRAPS',
  }),
  Object.freeze({
    id: 'dongmen-riverside',
    label: '东门滨江',
    shortLabel: '东门滨江',
    fullName: '东门滨江起点测速门',
    subLabel: '滨江东路',
  }),
  Object.freeze({
    id: 'wenhui-bridge',
    label: '文惠桥',
    shortLabel: '文惠桥',
    fullName: '文惠双红拱大桥测速门',
    subLabel: '双红拱主跨',
  }),
  Object.freeze({
    id: 'fengqing-ave',
    label: '风情港',
    shortLabel: '风情港',
    fullName: '风情港滨江大道测速门',
    subLabel: '柳江路',
  }),
  Object.freeze({
    id: 'wenchang-bridge',
    label: '文昌桥',
    shortLabel: '文昌桥',
    fullName: '文昌大桥测速门',
    subLabel: '城市中轴跨江',
  }),
  Object.freeze({
    id: 'hongguang-bridge',
    label: '红光桥',
    shortLabel: '红光桥',
    fullName: '红光大桥测速门',
    subLabel: '西岸悬索跨江',
  }),
  Object.freeze({
    id: 'yaobu-embankment',
    label: '窑埠古镇',
    shortLabel: '窑埠古镇',
    fullName: '窑埠古镇江堤测速门',
    subLabel: '蟠龙路',
  }),
]);

export const LEADERBOARD_BOARDS = Object.freeze([
  Object.freeze({
    id: 'river_rush',
    boardId: 'river_rush',
    label: '水上大冲关',
    shortLabel: '水上冲关',
    enTag: 'RIVER RUSH',
    subtitle: '柳江冲冲冲实景竞速 · 完赛用时越短排名越高',
    sortOrder: 'asc',
    icon: 'waves',
    unit: '用时',
    supportsSubKeys: false,
    subKeys: null,
    subBoards: null,
    authorAllowed: true,
    notice: '',
  }),
  Object.freeze({
    id: 'speed_trap',
    boardId: 'speed_trap',
    label: '六桥测速门',
    shortLabel: '六桥测速',
    enTag: 'SPEED TRAPS',
    subtitle: '全城 6 座跨江测速龙门架 · 抓拍瞬时极速排行',
    sortOrder: 'desc',
    icon: 'gauge',
    unit: 'km/h',
    supportsSubKeys: true,
    subKeys: SPEED_TRAP_SUBKEYS,
    subBoards: null,
    authorAllowed: true,
    notice: '',
  }),
  Object.freeze({
    id: 'fishing',
    boardId: 'fishing_weight',
    label: '柳江钓王榜',
    shortLabel: '柳江钓王',
    enTag: 'LIUJIANG FISHING',
    subtitle: '百里柳江亲水垂钓 · 最大单尾巨物与累计渔获',
    sortOrder: 'desc',
    icon: 'fish',
    unit: 'kg',
    supportsSubKeys: false,
    subKeys: null,
    subBoards: Object.freeze([
      Object.freeze({ id: 'fishing_weight', label: '最大单尾', unit: 'kg', sortOrder: 'desc' }),
      Object.freeze({ id: 'fishing_count', label: '总钓获尾数', unit: '尾', sortOrder: 'desc' }),
    ]),
    authorAllowed: true,
    notice: '',
  }),
  Object.freeze({
    id: 'basketball',
    boardId: 'basketball',
    label: '双筐投篮',
    shortLabel: '电玩城投篮',
    enTag: 'STREET HOOP',
    subtitle: '45 秒街机投篮挑战 · 单局最高得分与连击纪录',
    sortOrder: 'desc',
    icon: 'basketball',
    unit: '分',
    supportsSubKeys: false,
    subKeys: null,
    subBoards: null,
    authorAllowed: true,
    notice: '',
  }),
  Object.freeze({
    id: 'busking',
    boardId: 'busking',
    label: '街头弹唱卖艺',
    shortLabel: '街头弹唱',
    enTag: 'STREET BUSKING',
    subtitle: '4 轨原声吉他街头演出 · 单场得分与最高连击',
    sortOrder: 'desc',
    icon: 'music',
    unit: '分',
    supportsSubKeys: false,
    subKeys: null,
    subBoards: null,
    authorAllowed: true,
    notice: '',
  }),
  Object.freeze({
    id: 'net_worth',
    boardId: 'net_worth',
    label: '龙城富豪榜',
    shortLabel: '龙城富豪',
    enTag: 'NET WORTH 2.0',
    subtitle: '现金 + 车库潮改 + 房产摆件 + 高定萌宠 + 游艇旺铺 · 8 档百万身价',
    sortOrder: 'desc',
    icon: 'wealth',
    unit: '¥',
    supportsSubKeys: false,
    subKeys: null,
    subBoards: null,
    authorAllowed: false,
    notice: '无限币作者号不参与富豪身价榜排名',
  }),
  Object.freeze({
    id: 'social_generosity',
    boardId: 'social_generosity',
    label: '龙城豪气榜',
    shortLabel: '龙城豪气',
    enTag: 'GENEROSITY',
    subtitle: '定制高空烟花 + 全城 16 屏霸屏 + 请客红包雨 + 星海观测令 1:1 计入',
    sortOrder: 'desc',
    icon: 'spark',
    unit: '¥',
    supportsSubKeys: false,
    subKeys: null,
    subBoards: null,
    authorAllowed: true,
    notice: '定制烟花、16 屏霸屏、发请客红包与星海召唤 1:1 累计豪气值',
  }),
]);

const SPEED_TRAP_MAP = new Map(SPEED_TRAP_SUBKEYS.map((item) => [item.id, item]));

export function getSpeedTrapMeta(subKey = '') {
  const key = typeof subKey === 'string' ? subKey.trim() : '';
  return SPEED_TRAP_MAP.get(key) || null;
}

export function normalizeBoardId(board = '') {
  const raw = typeof board === 'string' ? board.trim() : '';
  if (raw === 'fishing') return 'fishing_weight';
  return raw;
}

export function createLeaderboardClient({ authClient = null, apiBase = '' } = {}) {
  const baseUrl = typeof apiBase === 'string' ? apiBase.replace(/\/+$/, '') : '';
  const readCache = new Map();
  const inflight = new Map();
  const invalidateListeners = new Set();

  function getToken() {
    try {
      const tok = typeof authClient?.getToken === 'function' ? authClient.getToken() : '';
      return typeof tok === 'string' ? tok.trim() : '';
    } catch {
      return '';
    }
  }

  function isAuthenticated() {
    const token = getToken();
    if (!token) return false;
    try {
      if (typeof authClient?.isAuthenticated === 'function') {
        return Boolean(authClient.isAuthenticated());
      }
      if (typeof authClient?.isLoggedIn === 'function') {
        return Boolean(authClient.isLoggedIn());
      }
      return true;
    } catch {
      return false;
    }
  }

  function getAuthCacheTag() {
    if (!isAuthenticated()) return 'guest';
    try {
      const user = typeof authClient?.getUser === 'function' ? authClient.getUser() : null;
      if (user && (user.id || user.username)) {
        return `u:${user.id || user.username}`;
      }
    } catch {
      /* ignore */
    }
    const tok = getToken();
    return tok ? `t:${tok.slice(0, 8)}` : 'guest';
  }

  function emitInvalidate(boardId = 'all') {
    for (const fn of invalidateListeners) {
      try {
        fn(boardId);
      } catch {
        /* ignore */
      }
    }
  }

  function clearCache() {
    readCache.clear();
    inflight.clear();
    emitInvalidate('all');
  }

  function invalidateBoard(boardId = 'all') {
    const raw = typeof boardId === 'string' ? boardId.trim() : '';
    if (!raw || raw === 'all') {
      clearCache();
      return;
    }
    const targets = raw === 'fishing' ? ['fishing_weight', 'fishing_count'] : [normalizeBoardId(raw)];
    const shouldDrop = (key) => {
      if (key.includes('|summary|')) return true;
      for (let i = 0; i < targets.length; i++) {
        if (key.includes(`|lb|${targets[i]}|`)) return true;
      }
      return false;
    };
    for (const key of Array.from(readCache.keys())) {
      if (shouldDrop(key)) readCache.delete(key);
    }
    for (const key of Array.from(inflight.keys())) {
      if (shouldDrop(key)) inflight.delete(key);
    }
    emitInvalidate(raw);
  }

  function onInvalidate(fn) {
    if (typeof fn !== 'function') return () => {};
    invalidateListeners.add(fn);
    return () => invalidateListeners.delete(fn);
  }

  function getCached(key) {
    const rec = readCache.get(key);
    if (!rec) return null;
    if (Date.now() >= rec.expiresAt) {
      readCache.delete(key);
      return null;
    }
    return rec.value;
  }

  function setCached(key, value) {
    if (readCache.size >= MAX_CACHE_ENTRIES) {
      const now = Date.now();
      for (const [k, v] of readCache) {
        if (now >= v.expiresAt) readCache.delete(k);
      }
      if (readCache.size >= MAX_CACHE_ENTRIES) {
        const oldestKey = readCache.keys().next().value;
        if (oldestKey !== undefined) readCache.delete(oldestKey);
      }
    }
    readCache.set(key, {
      value,
      expiresAt: Date.now() + CACHE_TTL_MS,
    });
  }

  async function requestJson(path, { method = 'GET', body, requireAuth = false, timeoutMs = 10000 } = {}) {
    const fetchFn = globalThis.fetch;
    if (typeof fetchFn !== 'function') {
      return { ok: false, status: 0, data: null, error: '当前环境不支持网络请求' };
    }
    const token = getToken();
    if (requireAuth && (!token || !isAuthenticated())) {
      return {
        ok: false,
        status: 401,
        unauthenticated: true,
        data: null,
        error: '未登录，登录后即可记录成绩并参与全服排行',
      };
    }

    const headers = {};
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    if (token) {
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
      const ok = Boolean(res.ok && data && data.ok !== false);
      const error =
        data && typeof data.error === 'string' && data.error.trim()
          ? data.error.trim()
          : ok
            ? ''
            : res.status === 401
              ? '登录状态已失效，请重新登录'
              : res.status === 429
                ? '请求过于频繁，请稍后再试'
                : '排行榜服务暂不可用，请稍后重试';
      return {
        ok,
        status: res.status,
        unauthenticated: res.status === 401,
        data,
        error,
      };
    } catch (err) {
      const isTimeout = Boolean(err && err.name === 'AbortError');
      return {
        ok: false,
        status: 0,
        unauthenticated: false,
        data: null,
        error: isTimeout ? '排行榜请求超时，请稍后重试' : '网络连接异常，请稍后重试',
      };
    } finally {
      if (timer !== null) clearTimeout(timer);
    }
  }

  async function fetchLeaderboard({
    board,
    period = 'all',
    scope = 'global',
    subKey = '',
    limit = 50,
    force = false,
  } = {}) {
    const normBoard = normalizeBoardId(board);
    const normPeriod = period === 'weekly' ? 'weekly' : 'all';
    const normScope = scope === 'friends' ? 'friends' : 'global';
    const normSubKey = typeof subKey === 'string' ? subKey.trim() : '';
    const rawLimit = Number(limit);
    const normLimit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(100, Math.floor(rawLimit))) : 50;

    if (!normBoard) {
      return {
        ok: false,
        error: '缺少榜单标识',
        board: '',
        subKey: normSubKey,
        period: normPeriod,
        scope: normScope,
        totalPlayers: 0,
        entries: [],
        myEntry: null,
        myExcludedReason: null,
        requiresAuth: false,
      };
    }

    const cacheKey = `${getAuthCacheTag()}|lb|${normBoard}|${normPeriod}|${normScope}|${normSubKey}|${normLimit}`;
    if (!force) {
      const hit = getCached(cacheKey);
      if (hit) return hit;
      const pending = inflight.get(cacheKey);
      if (pending) return pending;
    }

    const params = new URLSearchParams();
    params.set('board', normBoard);
    params.set('period', normPeriod);
    params.set('scope', normScope);
    if (normSubKey) params.set('subKey', normSubKey);
    params.set('limit', String(normLimit));

    const run = (async () => {
      const res = await requestJson(`/api/leaderboard?${params.toString()}`, { method: 'GET' });
      if (res.ok && res.data) {
        const d = res.data;
        const normalized = {
          ...d,
          ok: true,
          board: typeof d.board === 'string' ? d.board : normBoard,
          subKey: typeof d.subKey === 'string' ? d.subKey : normSubKey,
          period: d.period === 'weekly' ? 'weekly' : normPeriod,
          scope: d.scope === 'friends' ? 'friends' : normScope,
          totalPlayers: Number.isFinite(Number(d.totalPlayers)) ? Math.max(0, Math.floor(Number(d.totalPlayers))) : 0,
          entries: Array.isArray(d.entries) ? d.entries : [],
          myEntry: d.myEntry && typeof d.myEntry === 'object' ? d.myEntry : null,
          myExcludedReason: typeof d.myExcludedReason === 'string' ? d.myExcludedReason : null,
          requiresAuth: Boolean(d.requiresAuth),
        };
        setCached(cacheKey, normalized);
        return normalized;
      }
      return {
        ok: false,
        status: res.status,
        error: res.error || '排行榜加载失败',
        board: normBoard,
        subKey: normSubKey,
        period: normPeriod,
        scope: normScope,
        totalPlayers: 0,
        entries: [],
        myEntry: null,
        myExcludedReason: null,
        requiresAuth: Boolean(res.unauthenticated),
      };
    })();

    if (!force) {
      inflight.set(cacheKey, run);
      run.finally(() => {
        if (inflight.get(cacheKey) === run) {
          inflight.delete(cacheKey);
        }
      });
    }
    return run;
  }

  async function fetchSummary({ period = 'all', force = false } = {}) {
    const normPeriod = period === 'weekly' ? 'weekly' : 'all';
    const cacheKey = `${getAuthCacheTag()}|summary|${normPeriod}`;
    if (!force) {
      const hit = getCached(cacheKey);
      if (hit) return hit;
      const pending = inflight.get(cacheKey);
      if (pending) return pending;
    }

    const params = new URLSearchParams();
    params.set('period', normPeriod);

    const run = (async () => {
      const res = await requestJson(`/api/leaderboard/summary?${params.toString()}`, { method: 'GET' });
      if (res.ok && res.data) {
        const d = res.data;
        const normalized = {
          ...d,
          ok: true,
          period: d.period === 'weekly' ? 'weekly' : normPeriod,
          boards: d.boards && typeof d.boards === 'object' ? d.boards : {},
        };
        setCached(cacheKey, normalized);
        return normalized;
      }
      return {
        ok: false,
        status: res.status,
        error: res.error || '榜单汇总加载失败',
        period: normPeriod,
        boards: {},
      };
    })();

    if (!force) {
      inflight.set(cacheKey, run);
      run.finally(() => {
        if (inflight.get(cacheKey) === run) {
          inflight.delete(cacheKey);
        }
      });
    }
    return run;
  }

  async function submitScore(payload = {}) {
    if (!isAuthenticated()) {
      return {
        ok: false,
        unauthenticated: true,
        error: '未登录，登录后即可记录成绩并参与全服排行',
      };
    }
    if (!payload || typeof payload !== 'object') {
      return { ok: false, error: '无效成绩数据' };
    }
    const res = await requestJson('/api/leaderboard/submit', {
      method: 'POST',
      body: payload,
      requireAuth: true,
    });
    if (res.ok && res.data) {
      clearCache();
      return {
        ...res.data,
        ok: true,
      };
    }
    return {
      ok: false,
      status: res.status,
      unauthenticated: Boolean(res.unauthenticated),
      error: res.error || '成绩上传失败',
    };
  }

  if (typeof authClient?.onAuthChange === 'function') {
    try {
      authClient.onAuthChange(() => {
        clearCache();
      });
    } catch {
      /* ignore */
    }
  }

  return {
    isAuthenticated,
    fetchLeaderboard,
    fetchSummary,
    submitScore,
    clearCache,
    invalidateBoard,
    onInvalidate,
  };
}
