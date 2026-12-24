/**
 * 网上柳州（LIUZHOU ONLINE）· 好友与 1v1 私聊客户端（FriendsClient）
 *
 * - 对接服务端 /api/friends/* REST 接口与 MultiplayerClient.onSocialEvent 实时推送
 * - 缓存好友列表、收到/发出申请、市民目录搜索、未读计数与 1v1 私聊记录
 * - 游客 / 未登录态静默降级返回空数据，零报错零无效请求
 */

export { outdoorFriend, findFriendLanding } from './FriendTravel.js';
export { createWalkInvites } from './WalkInvites.js';

function toCleanStr(v, maxLen = 200) {
  if (typeof v !== 'string') return '';
  return v.trim().slice(0, maxLen);
}

function toFiniteOrNull(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function toNonNegInt(v) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

function normalizeUserItem(raw, fallbackRelation = '') {
  if (!raw || typeof raw !== 'object') return null;
  const userId = toCleanStr(raw.userId || raw.id || '', 64);
  if (!userId) return null;
  const nick = toCleanStr(raw.nick || raw.nickname || raw.username || '柳州市民', 40) || '柳州市民';
  const residentNo = toCleanStr(raw.residentNo || '', 40);
  const title = toCleanStr(raw.title || '', 40);
  const online = Boolean(raw.online);
  const peerId = toCleanStr(raw.peerId || '', 40);
  const x = toFiniteOrNull(raw.x);
  const y = toFiniteOrNull(raw.y);
  const z = toFiniteOrNull(raw.z);
  const vehicle = toCleanStr(raw.vehicle || raw.veh || '', 48);
  const watercraftId = toCleanStr(raw.watercraftId || '', 32);
  const activeYacht = Boolean(raw.activeYacht || watercraftId === 'party_yacht' || watercraftId === 'yaobu_huafang');
  const homeKey = toCleanStr(raw.homeKey || '', 96);
  const openHomePropertyId = toCleanStr(raw.openHomePropertyId || raw.partyPropertyId || '', 40);
  const friendCard = toCleanStr(raw.friendCard || raw.cardSkin || '', 40);
  const titleFrame = toCleanStr(raw.titleFrame || '', 40);
  const unreadCount = toNonNegInt(raw.unreadCount ?? raw.unreadDmCount);
  const lastMessage = toCleanStr(raw.lastMessage || '', 300);
  const lastMessageAt = toNonNegInt(raw.lastMessageAt);
  const sinceAt = toNonNegInt(raw.sinceAt || raw.requestedAt || raw.createdAt);
  const relation = toCleanStr(raw.relation || fallbackRelation || 'none', 24) || 'none';
  return {
    userId,
    peerId,
    nick,
    residentNo,
    title,
    online,
    x,
    y,
    z,
    vehicle,
    watercraftId,
    activeYacht,
    homeKey,
    openHomePropertyId,
    friendCard,
    titleFrame,
    unreadCount,
    lastMessage,
    lastMessageAt,
    relation,
    sinceAt,
  };
}

function normalizeUserList(list, fallbackRelation = '') {
  if (!Array.isArray(list)) return [];
  const out = [];
  const seen = new Set();
  for (let i = 0; i < list.length; i++) {
    const item = normalizeUserItem(list[i], fallbackRelation);
    if (!item || seen.has(item.userId)) continue;
    seen.add(item.userId);
    out.push(item);
  }
  return out;
}

function normalizeDmMessage(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const fromId = toCleanStr(raw.fromId || raw.fromUserId || '', 64);
  const toId = toCleanStr(raw.toId || raw.toUserId || '', 64);
  const text = typeof raw.text === 'string' ? raw.text : '';
  if (!fromId && !toId && !text) return null;
  const createdAt = toNonNegInt(raw.createdAt || raw.ts) || Date.now();
  const id =
    raw.id !== undefined && raw.id !== null && String(raw.id).trim()
      ? String(raw.id).trim()
      : `${fromId}:${toId}:${createdAt}:${text.slice(0, 12)}`;
  return {
    id,
    fromId,
    fromNick: toCleanStr(raw.fromNick || '', 40) || '柳州市民',
    toId,
    text,
    readAt: toNonNegInt(raw.readAt),
    createdAt,
  };
}

function createEmptyUnread() {
  return {
    dm: 0,
    dmUnread: 0,
    friends: 0,
    friendRequests: 0,
    byPeer: {},
    total: 0,
  };
}

function cloneUnread(u) {
  return {
    dm: toNonNegInt(u?.dm),
    dmUnread: toNonNegInt(u?.dmUnread ?? u?.dm),
    friends: toNonNegInt(u?.friends),
    friendRequests: toNonNegInt(u?.friendRequests ?? u?.friends),
    byPeer: u?.byPeer && typeof u.byPeer === 'object' ? { ...u.byPeer } : {},
    total: toNonNegInt(u?.total),
  };
}

function cloneUserList(list) {
  return Array.isArray(list) ? list.map((item) => ({ ...item })) : [];
}

function extractMatchKeys(target) {
  if (typeof target === 'string') {
    const clean = target.trim();
    return { userId: clean, residentNo: '' };
  }
  if (target && typeof target === 'object') {
    return {
      userId: toCleanStr(target.userId || '', 64),
      residentNo: toCleanStr(target.residentNo || '', 40),
    };
  }
  return { userId: '', residentNo: '' };
}

function matchesItem(item, keys) {
  if (!item) return false;
  if (keys.userId && item.userId === keys.userId) return true;
  if (keys.residentNo && item.residentNo && item.residentNo === keys.residentNo) return true;
  return false;
}

export function createFriendsClient({ authClient = null, apiBase = '' } = {}) {
  let friends = [];
  let incomingRequests = [];
  let outgoingRequests = [];
  let directory = [];
  let lastQuery = '';
  let unread = createEmptyUnread();
  const dmByPeer = new Map(); // peerId -> Message[]
  let loaded = false;
  let loading = false;
  let disposed = false;

  const changeListeners = new Set();
  const socialEventListeners = new Set();
  let unsubMp = null;
  let pendingRefreshTimer = null;

  function resolveApiBase() {
    if (typeof apiBase === 'string' && apiBase.trim()) {
      return apiBase.trim().replace(/\/+$/, '');
    }
    const fromAuth = typeof authClient?.getApiBase === 'function' ? authClient.getApiBase() : '';
    return typeof fromAuth === 'string' ? fromAuth.replace(/\/+$/, '') : '';
  }

  function getToken() {
    return typeof authClient?.getToken === 'function' ? String(authClient.getToken() || '').trim() : '';
  }

  function getSelfUserId() {
    const user = typeof authClient?.getUser === 'function' ? authClient.getUser() : null;
    return toCleanStr(user?.id || '', 64);
  }

  function isAuthed() {
    const token = getToken();
    if (!token) return false;
    if (typeof authClient?.isLoggedIn === 'function') {
      return Boolean(authClient.isLoggedIn());
    }
    return true;
  }

  function getSnapshot() {
    return {
      loaded,
      loading,
      authed: isAuthed(),
      friends: cloneUserList(friends),
      incomingRequests: cloneUserList(incomingRequests),
      outgoingRequests: cloneUserList(outgoingRequests),
      directory: cloneUserList(directory),
      lastQuery,
      unread: cloneUnread(unread),
    };
  }

  function notifyChange(reason = 'update') {
    if (disposed) return;
    const snap = getSnapshot();
    for (const fn of changeListeners) {
      try {
        fn(snap, reason);
      } catch (err) {
        console.warn('[FriendsClient] onChange listener error:', err);
      }
    }
  }

  function onChange(fn) {
    if (typeof fn !== 'function') return () => {};
    changeListeners.add(fn);
    return () => changeListeners.delete(fn);
  }

  function onSocialEvent(fn) {
    if (typeof fn !== 'function') return () => {};
    socialEventListeners.add(fn);
    return () => socialEventListeners.delete(fn);
  }

  function syncUnreadFromLists() {
    const byPeer = {};
    let dmTotal = 0;
    for (let i = 0; i < friends.length; i++) {
      const f = friends[i];
      const cnt = toNonNegInt(f.unreadCount);
      if (cnt > 0) {
        byPeer[f.userId] = cnt;
        dmTotal += cnt;
      }
    }
    const reqCount = incomingRequests.length;
    unread = {
      dm: dmTotal,
      dmUnread: dmTotal,
      friends: reqCount,
      friendRequests: reqCount,
      byPeer,
      total: dmTotal + reqCount,
    };
  }

  function applyUnreadPayload(data) {
    if (!data || typeof data !== 'object') return;
    const rawByPeer = data.byPeer && typeof data.byPeer === 'object' ? data.byPeer : {};
    const byPeer = {};
    let sumPeer = 0;
    for (const [pid, val] of Object.entries(rawByPeer)) {
      const cnt = toNonNegInt(val);
      if (pid && cnt > 0) {
        byPeer[pid] = cnt;
        sumPeer += cnt;
      }
    }
    const dmVal = data.dmUnread !== undefined ? toNonNegInt(data.dmUnread) : data.dm !== undefined ? toNonNegInt(data.dm) : sumPeer;
    const reqVal =
      data.friendRequests !== undefined
        ? toNonNegInt(data.friendRequests)
        : data.friends !== undefined
          ? toNonNegInt(data.friends)
          : incomingRequests.length;
    const totalVal = data.total !== undefined ? toNonNegInt(data.total) : dmVal + reqVal;

    unread = {
      dm: dmVal,
      dmUnread: dmVal,
      friends: reqVal,
      friendRequests: reqVal,
      byPeer,
      total: totalVal,
    };

    for (let i = 0; i < friends.length; i++) {
      const f = friends[i];
      f.unreadCount = toNonNegInt(byPeer[f.userId]);
    }
  }

  async function requestJson(path, { method = 'GET', body } = {}) {
    if (!isAuthed()) {
      return { ok: false, status: 401, requiresAuth: true, data: null, error: '请先登录柳州居民账号' };
    }
    const fetchFn = globalThis.fetch;
    if (typeof fetchFn !== 'function') {
      return { ok: false, status: 0, data: null, error: '当前环境不支持网络请求' };
    }
    const token = getToken();
    const headers = { Authorization: `Bearer ${token}` };
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timeoutId = controller ? setTimeout(() => controller.abort(), 10000) : null;
    try {
      const res = await fetchFn(`${resolveApiBase()}${path}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        ...(controller ? { signal: controller.signal } : {}),
      });
      if (timeoutId) clearTimeout(timeoutId);
      let data = null;
      try {
        data = await res.json();
      } catch {
        data = null;
      }
      const ok = Boolean(res.ok && data && data.ok !== false);
      return {
        ok,
        status: res.status,
        data,
        code: data && typeof data.code === 'string' ? data.code : '',
        mutedUntil: data && Number.isFinite(Number(data.mutedUntil)) ? Number(data.mutedUntil) : 0,
        error:
          data && typeof data.error === 'string'
            ? data.error
            : data && typeof data.message === 'string' && !ok
              ? data.message
              : ok
                ? ''
                : '请求失败，请稍后重试',
      };
    } catch (err) {
      if (timeoutId) clearTimeout(timeoutId);
      const isTimeout = err && err.name === 'AbortError';
      return {
        ok: false,
        status: 0,
        data: null,
        error: isTimeout ? '网络请求超时，请稍后重试' : '网络连接异常，请稍后重试',
      };
    }
  }

  function applyFriendsListResponse(data, { updateDirectory = true } = {}) {
    if (!data || typeof data !== 'object') return;
    friends = normalizeUserList(data.friends, 'friend');
    incomingRequests = normalizeUserList(data.incomingRequests, 'pending_in');
    outgoingRequests = normalizeUserList(data.outgoingRequests, 'pending_out');
    if (updateDirectory && Array.isArray(data.directory)) {
      directory = normalizeUserList(data.directory, 'none');
    }
    loaded = true;
    syncUnreadFromLists();
  }

  async function refresh({ q } = {}) {
    if (disposed) {
      return { ok: false, friends: [], incomingRequests: [], outgoingRequests: [], directory: [] };
    }
    if (!isAuthed()) {
      clear({ silent: false });
      return {
        ok: true,
        guest: true,
        friends: [],
        incomingRequests: [],
        outgoingRequests: [],
        directory: [],
      };
    }
    loading = true;
    const queryStr = typeof q === 'string' ? q.trim() : lastQuery;
    const qs = queryStr ? `?q=${encodeURIComponent(queryStr)}` : '';
    const res = await requestJson(`/api/friends${qs}`, { method: 'GET' });
    loading = false;
    if (disposed) return { ok: false, friends: [], incomingRequests: [], outgoingRequests: [], directory: [] };

    if (res.ok && res.data) {
      if (typeof q === 'string') lastQuery = queryStr;
      applyFriendsListResponse(res.data, { updateDirectory: true });
      notifyChange('refresh');
      return {
        ok: true,
        friends: cloneUserList(friends),
        incomingRequests: cloneUserList(incomingRequests),
        outgoingRequests: cloneUserList(outgoingRequests),
        directory: cloneUserList(directory),
      };
    }
    return {
      ok: false,
      status: res.status,
      error: res.error || '加载好友列表失败',
      friends: cloneUserList(friends),
      incomingRequests: cloneUserList(incomingRequests),
      outgoingRequests: cloneUserList(outgoingRequests),
      directory: cloneUserList(directory),
    };
  }

  async function searchDirectory(q = '') {
    const cleanQ = typeof q === 'string' ? q.trim().slice(0, 40) : '';
    lastQuery = cleanQ;
    if (!isAuthed()) {
      directory = [];
      return { ok: true, guest: true, directory: [], friends: [], incomingRequests: [], outgoingRequests: [] };
    }
    const qs = cleanQ ? `?q=${encodeURIComponent(cleanQ)}` : '';
    const res = await requestJson(`/api/friends${qs}`, { method: 'GET' });
    if (disposed) return { ok: false, directory: [] };
    if (res.ok && res.data) {
      applyFriendsListResponse(res.data, { updateDirectory: true });
      notifyChange('search');
      return {
        ok: true,
        directory: cloneUserList(directory),
        friends: cloneUserList(friends),
        incomingRequests: cloneUserList(incomingRequests),
        outgoingRequests: cloneUserList(outgoingRequests),
      };
    }
    return {
      ok: false,
      status: res.status,
      error: res.error || '搜索市民失败',
      directory: cloneUserList(directory),
    };
  }

  async function refreshUnread() {
    if (disposed) return cloneUnread(unread);
    if (!isAuthed()) {
      unread = createEmptyUnread();
      return cloneUnread(unread);
    }
    const res = await requestJson('/api/friends/unread', { method: 'GET' });
    if (disposed) return cloneUnread(unread);
    if (res.ok && res.data) {
      applyUnreadPayload(res.data);
      notifyChange('unread');
    }
    return cloneUnread(unread);
  }

  async function requestFriend({ targetUserId = '', residentNo = '' } = {}) {
    if (!isAuthed()) {
      return { ok: false, requiresAuth: true, error: '请先登录柳州居民账号' };
    }
    const body = {};
    const uid = toCleanStr(targetUserId, 64);
    const resNo = toCleanStr(residentNo, 40);
    if (uid) body.targetUserId = uid;
    if (resNo) body.residentNo = resNo;
    if (!body.targetUserId && !body.residentNo) {
      return { ok: false, error: '缺少目标玩家信息' };
    }
    const res = await requestJson('/api/friends/request', { method: 'POST', body });
    if (res.ok) {
      await refresh();
      return {
        ok: true,
        status: res.data?.status || 'pending',
        alreadyFriends: Boolean(res.data?.alreadyFriends),
        alreadyPending: Boolean(res.data?.alreadyPending),
      };
    }
    return {
      ok: false,
      status: res.status,
      error: res.error || '发送好友申请失败',
    };
  }

  async function respondFriend(requesterId, accept) {
    if (!isAuthed()) {
      return { ok: false, requiresAuth: true, error: '请先登录柳州居民账号' };
    }
    const rid = toCleanStr(requesterId, 64);
    if (!rid) return { ok: false, error: '缺少申请者信息' };
    const res = await requestJson('/api/friends/respond', {
      method: 'POST',
      body: { requesterId: rid, accept: Boolean(accept) },
    });
    if (res.ok) {
      await refresh();
      return {
        ok: true,
        status: res.data?.status || (accept ? 'accepted' : 'declined'),
      };
    }
    return {
      ok: false,
      status: res.status,
      error: res.error || '处理好友申请失败',
    };
  }

  async function removeFriend(targetUserId) {
    if (!isAuthed()) {
      return { ok: false, requiresAuth: true, error: '请先登录柳州居民账号' };
    }
    const tid = toCleanStr(targetUserId, 64);
    if (!tid) return { ok: false, error: '缺少好友 ID' };
    const res = await requestJson('/api/friends/remove', {
      method: 'POST',
      body: { targetUserId: tid },
    });
    if (res.ok) {
      dmByPeer.delete(tid);
      await refresh();
      return { ok: true, removed: true };
    }
    return {
      ok: false,
      status: res.status,
      error: res.error || '删除好友失败',
    };
  }

  function appendDmMessageLocal(peerId, msg) {
    if (!peerId || !msg) return false;
    let list = dmByPeer.get(peerId);
    if (!list) {
      list = [];
      dmByPeer.set(peerId, list);
    }
    if (list.some((m) => m.id === msg.id)) {
      return false;
    }
    list.push(msg);
    if (list.length > 120) {
      list.splice(0, list.length - 120);
    }
    const friend = friends.find((f) => f.userId === peerId);
    if (friend) {
      friend.lastMessage = msg.text;
      friend.lastMessageAt = msg.createdAt;
    }
    return true;
  }

  async function loadDm(peerId, limit = 60) {
    const pid = toCleanStr(peerId, 64);
    if (!pid) return { ok: false, peerId: '', messages: [], error: '缺少好友 ID' };
    if (!isAuthed()) {
      return { ok: true, guest: true, peerId: pid, messages: [] };
    }
    const safeLimit = Math.max(10, Math.min(100, Math.floor(Number(limit) || 60)));
    const res = await requestJson(`/api/friends/dm?peerId=${encodeURIComponent(pid)}&limit=${safeLimit}`, {
      method: 'GET',
    });
    if (disposed) return { ok: false, peerId: pid, messages: [] };
    if (res.ok && res.data) {
      const rawMsgs = Array.isArray(res.data.messages) ? res.data.messages : [];
      const parsed = rawMsgs.map(normalizeDmMessage).filter(Boolean);
      dmByPeer.set(pid, parsed);

      // 服务端拉取私聊即标记已读，同步本地未读计数
      const friend = friends.find((f) => f.userId === pid);
      if (friend && friend.unreadCount > 0) {
        friend.unreadCount = 0;
      }
      if (unread.byPeer && unread.byPeer[pid]) {
        delete unread.byPeer[pid];
        let dmSum = 0;
        for (const v of Object.values(unread.byPeer)) dmSum += toNonNegInt(v);
        unread.dm = dmSum;
        unread.dmUnread = dmSum;
        unread.total = dmSum + toNonNegInt(unread.friendRequests);
      }
      notifyChange('dm_load');
      void refreshUnread();
      return { ok: true, peerId: pid, messages: parsed.map((m) => ({ ...m })) };
    }
    return {
      ok: false,
      status: res.status,
      peerId: pid,
      messages: getDmMessages(pid),
      error: res.error || '加载聊天记录失败',
    };
  }

  async function sendDm(toUserId, text) {
    if (!isAuthed()) {
      return { ok: false, requiresAuth: true, error: '请先登录柳州居民账号' };
    }
    const tid = toCleanStr(toUserId, 64);
    const cleanText = typeof text === 'string' ? text.trim().slice(0, 300) : '';
    if (!tid) return { ok: false, error: '请选择好友' };
    if (!cleanText) return { ok: false, error: '消息内容不能为空' };

    const res = await requestJson('/api/friends/dm', {
      method: 'POST',
      body: { toUserId: tid, text: cleanText },
    });
    if (res.ok && res.data) {
      const msg = normalizeDmMessage(res.data.message || {
        id: `local_${Date.now()}`,
        fromId: getSelfUserId(),
        toId: tid,
        text: cleanText,
        createdAt: Date.now(),
      });
      if (msg) {
        appendDmMessageLocal(tid, msg);
        notifyChange('dm_send');
      }
      return { ok: true, message: msg ? { ...msg } : null };
    }
    return {
      ok: false,
      status: res.status,
      code: res.code || '',
      mutedUntil: res.mutedUntil || 0,
      error: res.error || '发送私信失败',
    };
  }

  function isFriend(target) {
    const keys = extractMatchKeys(target);
    if (!keys.userId && !keys.residentNo) return false;
    return friends.some((f) => matchesItem(f, keys));
  }

  function getRelation(target) {
    const keys = extractMatchKeys(target);
    if (!keys.userId && !keys.residentNo) return 'none';
    if (friends.some((f) => matchesItem(f, keys))) return 'friend';
    if (incomingRequests.some((r) => matchesItem(r, keys))) return 'pending_in';
    if (outgoingRequests.some((r) => matchesItem(r, keys))) return 'pending_out';
    return 'none';
  }

  function getFriendById(userId) {
    const uid = toCleanStr(userId, 64);
    if (!uid) return null;
    const found = friends.find((f) => f.userId === uid);
    return found ? { ...found } : null;
  }

  function getDmMessages(peerId) {
    const pid = toCleanStr(peerId, 64);
    const list = pid ? dmByPeer.get(pid) : null;
    return Array.isArray(list) ? list.map((m) => ({ ...m })) : [];
  }

  function getUnread() {
    return cloneUnread(unread);
  }

  function scheduleDebouncedRefresh(delayMs = 180) {
    if (disposed || !isAuthed()) return;
    if (pendingRefreshTimer !== null) clearTimeout(pendingRefreshTimer);
    pendingRefreshTimer = setTimeout(() => {
      pendingRefreshTimer = null;
      void refresh();
    }, delayMs);
  }

  function bindMultiplayer(multiplayer, { onEvent = null } = {}) {
    if (unsubMp) {
      unsubMp();
      unsubMp = null;
    }
    if (!multiplayer || typeof multiplayer.onSocialEvent !== 'function') {
      return () => {};
    }
    unsubMp = multiplayer.onSocialEvent((rawMsg) => {
      if (disposed || !rawMsg || typeof rawMsg !== 'object') return;
      const evName = String(rawMsg.event || '').trim();
      if (!evName) return;

      if (evName === 'dm_new') {
        const msg = normalizeDmMessage(rawMsg.message || rawMsg);
        if (msg) {
          const selfId = getSelfUserId();
          const peerId = msg.fromId && msg.fromId !== selfId ? msg.fromId : msg.toId;
          if (peerId) {
            appendDmMessageLocal(peerId, msg);
            if (msg.fromId && msg.fromId !== selfId) {
              const prevPeer = toNonNegInt(unread.byPeer[peerId]);
              unread.byPeer[peerId] = prevPeer + 1;
              let dmSum = 0;
              for (const v of Object.values(unread.byPeer)) dmSum += toNonNegInt(v);
              unread.dm = dmSum;
              unread.dmUnread = dmSum;
              unread.total = dmSum + toNonNegInt(unread.friendRequests);
              const friend = friends.find((f) => f.userId === peerId);
              if (friend) friend.unreadCount = unread.byPeer[peerId];
            }
            notifyChange('dm_new');
          }
        }
        void refreshUnread();
      } else if (
        evName === 'friend_request' ||
        evName === 'friend_accepted' ||
        evName === 'friend_declined' ||
        evName === 'friend_removed'
      ) {
        if (evName === 'friend_removed') {
          const fromId = toCleanStr(rawMsg.fromId || rawMsg.targetUserId || '', 64);
          if (fromId) dmByPeer.delete(fromId);
        }
        scheduleDebouncedRefresh(120);
        void refreshUnread();
      }

      if (typeof onEvent === 'function') {
        try {
          onEvent(rawMsg);
        } catch (err) {
          console.warn('[FriendsClient] bindMultiplayer onEvent error:', err);
        }
      }
      for (const fn of socialEventListeners) {
        try {
          fn(rawMsg);
        } catch (err) {
          console.warn('[FriendsClient] onSocialEvent listener error:', err);
        }
      }
    });
    return () => {
      if (unsubMp) {
        unsubMp();
        unsubMp = null;
      }
    };
  }

  function clear({ silent = false } = {}) {
    const hadAny =
      friends.length > 0 ||
      incomingRequests.length > 0 ||
      outgoingRequests.length > 0 ||
      directory.length > 0 ||
      dmByPeer.size > 0 ||
      unread.total > 0 ||
      loaded;
    friends = [];
    incomingRequests = [];
    outgoingRequests = [];
    directory = [];
    lastQuery = '';
    unread = createEmptyUnread();
    dmByPeer.clear();
    loaded = false;
    loading = false;
    if (pendingRefreshTimer !== null) {
      clearTimeout(pendingRefreshTimer);
      pendingRefreshTimer = null;
    }
    if (!silent && hadAny) {
      notifyChange('clear');
    }
  }

  function dispose() {
    disposed = true;
    if (unsubMp) {
      unsubMp();
      unsubMp = null;
    }
    if (pendingRefreshTimer !== null) {
      clearTimeout(pendingRefreshTimer);
      pendingRefreshTimer = null;
    }
    changeListeners.clear();
    socialEventListeners.clear();
    clear({ silent: true });
  }

  return {
    isAuthed,
    isFriend,
    getRelation,
    getFriendById,
    getDmMessages,
    refresh,
    searchDirectory,
    requestFriend,
    respondFriend,
    removeFriend,
    loadDm,
    sendDm,
    refreshUnread,
    getUnread,
    getSnapshot,
    onChange,
    onSocialEvent,
    bindMultiplayer,
    clear,
    dispose,
  };
}
