/**
 * 网上柳州（LIUZHOU ONLINE）· 实时多人联机 WebSocket 客户端（MultiplayerClient）
 *
 * 协议严格对齐 server/MultiplayerServer.mjs (/ws):
 * - 自动连接 ws(s)://<host>/ws?token=<authToken>，支持游客免登进入与登录/登出无缝重连切换
 * - 指数退避重连（1s -> 2s -> 4s -> 8s -> 10s），5s 心跳 Ping/Pong RTT 追踪
 * - 10–12Hz 状态增量同步（位移/朝向/动作变化立即发，静止 2s 心跳保活）
 * - 支持聊天（附近/全城）、表情动作广播、近距互动、外观同步与即时云端存盘
 * - pagehide / beforeunload 双通道刷盘：WS save + navigator.sendBeacon('/api/save')
 * - 暴露 window.__LZ_MP__ 轻量联机调试与自动化验证句柄
 */

import { WEATHER_ORDER, isWeatherLine } from '../engine/weather/WeatherTimeline.js';

const MIN_RECONNECT_MS = 1000;
const MAX_RECONNECT_MS = 8000;
const PING_INTERVAL_MS = 5000;
const PONG_TIMEOUT_MS = 15000;
const MAX_MOVE_BUFFERED_BYTES = 64 * 1024;
const MOVE_HEARTBEAT_MS = 2000;
const MOVE_INTERVAL_MS = 90; // ~11.1 Hz
const HIGH_RATE_MOVE_INTERVAL_MS = 45; // ~22.2 Hz（车上有乘客时高频直推）
const BEACON_PHOTO_STRIP_BYTES = 48 * 1024;
const BEACON_HARD_MAX_BYTES = 60 * 1024;

function normalizeDeviceTier(tier) {
  if (tier === 'mobile' || tier === 'balanced' || tier === 'high') return tier;
  return null;
}

function detectDefaultDeviceTier() {
  if (typeof navigator === 'undefined' || typeof window === 'undefined') return 'high';
  const ua = navigator.userAgent || '';
  const isIpad = /iPad/i.test(ua) || ((navigator.maxTouchPoints || 0) > 1 && /Macintosh/i.test(ua));
  if (isIpad) return 'balanced';
  if (/Android|webOS|iPhone|iPod|BlackBerry|IEMobile|Opera Mini|HarmonyOS|Mobile|Tablet/i.test(ua)) {
    return 'mobile';
  }
  const shortEdge = Math.min(window.innerWidth || 0, window.innerHeight || 0);
  if (shortEdge > 0 && shortEdge <= 820 && (navigator.maxTouchPoints || 0) > 0) {
    return 'mobile';
  }
  return 'high';
}

function measureUtf8Bytes(str) {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(str).byteLength;
  }
  return str.length * 2;
}

function serializeUnloadBeacon(bodyObj) {
  let serialized = JSON.stringify(bodyObj);
  if (measureUtf8Bytes(serialized) <= BEACON_PHOTO_STRIP_BYTES) {
    return serialized;
  }
  if (bodyObj.profile && bodyObj.profile.idCard && bodyObj.profile.idCard.photoDataUrl) {
    const trimmedIdCard = { ...bodyObj.profile.idCard };
    delete trimmedIdCard.photoDataUrl;
    const trimmedBody = {
      ...bodyObj,
      profile: { ...bodyObj.profile, idCard: trimmedIdCard },
    };
    serialized = JSON.stringify(trimmedBody);
    if (measureUtf8Bytes(serialized) <= BEACON_HARD_MAX_BYTES) {
      return serialized;
    }
  }
  if (measureUtf8Bytes(serialized) > BEACON_HARD_MAX_BYTES && bodyObj.profile) {
    const minimalBody = { ...bodyObj };
    delete minimalBody.profile;
    return JSON.stringify(minimalBody);
  }
  return serialized;
}

const VALID_WORLD_WEATHERS = new Set(WEATHER_ORDER);

function normalizeWorldEnv(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (raw.timeHours === undefined || raw.timeHours === null || raw.timeHours === '') return null;
  const rawHours = Number(raw.timeHours);
  if (!Number.isFinite(rawHours)) return null;
  const timeHours = ((rawHours % 24) + 24) % 24;
  const weatherId =
    typeof raw.weatherId === 'string' && VALID_WORLD_WEATHERS.has(raw.weatherId)
      ? raw.weatherId
      : 'clear';
  const rawCycle = Number(raw.cycleDurationSec);
  const cycleDurationSec = Number.isFinite(rawCycle) && rawCycle >= 10 ? rawCycle : 2880;
  const rawServerMs = Number(raw.serverTimeMs);
  const serverTimeMs = Number.isFinite(rawServerMs) && rawServerMs > 0 ? rawServerMs : Date.now();
  const otherworldMode =
    raw.otherworldMode === 'force_on' || raw.otherworldMode === 'force_off' || raw.otherworldMode === 'auto'
      ? raw.otherworldMode
      : raw.manualOtherworld
        ? (raw.otherworldActive ? 'force_on' : 'force_off')
        : 'auto';
  const pulseOverride =
    raw.pulseOverride && typeof raw.pulseOverride === 'object' ? { ...raw.pulseOverride } : null;
  const holidayPreset =
    typeof raw.holidayPreset === 'string' && raw.holidayPreset.trim() ? raw.holidayPreset.trim() : null;
  return {
    timeHours,
    weatherId,
    weatherLocked: Boolean(raw.weatherLocked),
    weatherLine: isWeatherLine(raw.weatherLine) && raw.weatherLine.id === weatherId ? raw.weatherLine : null,
    weatherEndsAtMs: Number.isSafeInteger(raw.weatherEndsAtMs) ? raw.weatherEndsAtMs : null,
    weatherDurationMin: Number.isInteger(raw.weatherDurationMin) ? raw.weatherDurationMin : null,
    winterRotation: raw.winterRotation === true,
    snowEnabled: raw.snowEnabled !== false,
    timePaused: Boolean(raw.timePaused),
    otherworldActive: Boolean(raw.otherworldActive),
    otherworldMode,
    manualOtherworld: Boolean(raw.manualOtherworld),
    changedBy: typeof raw.changedBy === 'string' ? raw.changedBy : '',
    actor: typeof raw.actor === 'string' ? raw.actor : '',
    weatherChanged: raw.weatherChanged === true,
    otherworldChanged: raw.otherworldChanged === true,
    timeChanged: raw.timeChanged === true,
    cycleDurationSec,
    pulseOverride,
    holidayPreset,
    serverTimeMs,
  };
}

function round2(v) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
}

function round3(v) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n * 1000) / 1000 : 0;
}

function normalizeHomeKey(raw) {
  if (typeof raw !== 'string') return null;
  const clean = raw.trim().slice(0, 64);
  return clean || null;
}

function normalizeWcPayload(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = typeof raw.id === 'string' ? raw.id.trim().slice(0, 24) : typeof raw.watercraftId === 'string' ? raw.watercraftId.trim().slice(0, 24) : '';
  if (!id || raw.active === false) return null;
  return {
    id,
    x: round2(raw.x),
    y: round2(raw.y),
    z: round2(raw.z),
    yaw: round3(raw.yaw),
    spd: round2(Math.max(0, Number(raw.spd ?? raw.speed) || 0)),
    ap: raw.ap || raw.autopilot ? 1 : 0,
  };
}

function wcChanged(a, b) {
  if (!a && !b) return false;
  if (!a || !b) return true;
  return (
    a.id !== b.id ||
    a.ap !== b.ap ||
    Math.hypot(a.x - b.x, a.z - b.z) > 0.04 ||
    Math.abs(a.y - b.y) > 0.03 ||
    angleDiffAbs(a.yaw, b.yaw) > 0.02 ||
    Math.abs(a.spd - b.spd) > 0.15
  );
}

function angleDiffAbs(a, b) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return Math.abs(d);
}

// A suspended tab or a stalled renderer can miss the entire ping interval.
// After such a gap send one live probe before closing a healthy connection.
// Only a reply can earn another probe. Match clocks stay on the server.
export function createPingWatchdog() {
  let lastReply = 0, lastCheck = 0, probing = false;
  return {
    reset(now) {
      lastReply = lastCheck = now;
      probing = false;
    },
    timedOut(now) {
      const missedTick = now - lastCheck >= 2 * PING_INTERVAL_MS;
      lastCheck = now;
      if (now - lastReply <= PONG_TIMEOUT_MS) return false;
      if (!missedTick || probing) return true;
      probing = true;
      return false;
    },
  };
}

export function createMultiplayerClient({
  authClient = null,
  getLocalState = null,
  getLocalProfile = null,
  getFullProgressProfile = null,
  getPendingProgressSave = null,
  deviceTier = null,
  getDeviceTier = null,
  wsUrl = null,
  autoConnect = true,
  requireAuth = false,
  onOpsState = null,
  onOpsMaintenance = null,
  onOpsKick = null,
  onOpsFlags = null,
  onOpsEconomy = null,
  onOpsVersion = null,
  onOpsMarquee = null,
  onOpsMailNew = null,
  onGmSaveSync = null,
  onOpsTreasures = null,
  onOpsAds = null,
  onOpsMerchants = null,
  onLeaderboardInvalidated = null,
  onError = null,
} = {}) {
  let ws = null;
  let state = 'disconnected'; // 'disconnected' | 'connecting' | 'connected'
  let selfId = null;
  let selfInfo = null;
  let savedState = null;
  let worldEnv = null;
  let opsState = null;
  let serverTimeOffsetMs = 0; // serverNowMs - Date.now()（用于全员 100% 同步机关时钟）
  let rushState = null;
  const rushListeners = new Set();
  const rushEventListeners = new Set();
  const streetGameListeners = new Set();
  let onlineCount = 1;
  let rttMs = 0;
  const watchdog = createPingWatchdog();
  let currentDeviceTier = normalizeDeviceTier(deviceTier) || detectDefaultDeviceTier();
  let reconnectDelay = MIN_RECONNECT_MS;
  let reconnectTimer = null;
  let pingTimer = null;
  let disposed = false;
  let manualDisconnect = false;
  let connectedToken = '';

  let lastMoveSentAt = 0;
  let lastSent = null;
  let lastParkedSig = null;
  let moveAccumMs = 0;
  let highRateMove = false;
  let lastUnloadFlushAt = 0;

  // Lightweight telemetry for automated Playwright checks
  const recentChats = [];
  const recentInteracts = [];
  let peerCountProvider = () => 0;
  let peersProvider = () => [];

  const listeners = new Map();
  const opsListeners = new Map();
  const socialListeners = new Set();
  const worldEnvListeners = new Set();

  function onOpsEvent(eventName, handler) {
    if (typeof eventName !== 'string' || !eventName || typeof handler !== 'function') {
      return () => {};
    }
    let set = opsListeners.get(eventName);
    if (!set) {
      set = new Set();
      opsListeners.set(eventName, set);
    }
    set.add(handler);
    return () => set.delete(handler);
  }

  function emitOps(eventName, payload, rawMsg) {
    const set = opsListeners.get(eventName);
    if (set) {
      for (const fn of set) {
        try {
          fn(payload, rawMsg);
        } catch (err) {
          console.warn(`[MultiplayerClient] ops listener error (${eventName}):`, err);
        }
      }
    }
    emit(eventName, payload);
  }

  function getOpsState() {
    return opsState ? { ...opsState } : null;
  }

  function onSocialEvent(fn) {
    if (typeof fn !== 'function') return () => {};
    socialListeners.add(fn);
    return () => socialListeners.delete(fn);
  }

  function onWorldEnv(cb) {
    if (typeof cb !== 'function') return () => {};
    worldEnvListeners.add(cb);
    return () => worldEnvListeners.delete(cb);
  }

  function getWorldEnv() {
    return worldEnv ? { ...worldEnv } : null;
  }

  function applyWorldEnv(raw) {
    const normalized = normalizeWorldEnv(raw);
    if (!normalized) return null;
    const rev = worldEnv?.weatherLine?.rev;
    if (
      rev !== undefined &&
      (!normalized.weatherLine ||
        normalized.weatherLine.rev < rev ||
        (normalized.weatherLine.rev === rev && normalized.serverTimeMs < worldEnv.serverTimeMs))
    ) return null;
    worldEnv = normalized;
    const snap = { ...worldEnv };
    for (const fn of worldEnvListeners) {
      try {
        fn(snap);
      } catch (err) {
        console.warn('[MultiplayerClient] world_env listener error:', err);
      }
    }
    emit('world_env', snap);
    return snap;
  }

  function on(event, fn) {
    if (typeof fn !== 'function') return () => {};
    let set = listeners.get(event);
    if (!set) {
      set = new Set();
      listeners.set(event, set);
    }
    set.add(fn);
    return () => set.delete(fn);
  }

  function emit(event, payload) {
    const set = listeners.get(event);
    if (!set) return;
    for (const fn of set) {
      try {
        fn(payload);
      } catch (err) {
        console.warn(`[MultiplayerClient] listener error (${event}):`, err);
      }
    }
  }

  function setStatus(nextState) {
    if (state === nextState) return;
    state = nextState;
    emit('status', getStatus());
  }

  function buildWsUrl() {
    const base = wsUrl
      ? String(wsUrl)
      : typeof location !== 'undefined' && location.host
        ? `${location.protocol === 'https:' ? 'wss://' : 'ws://'}${location.host}/ws`
        : 'ws://127.0.0.1:4200/ws';
    // Token is sent once in `hello` on open (avoids duplicate ?token= + hello auth DB queries and URL token leakage)
    connectedToken = authClient?.getToken?.() || '';
    return base;
  }

  function resolveDeviceTier() {
    if (typeof getDeviceTier === 'function') {
      const fromFn = normalizeDeviceTier(getDeviceTier());
      if (fromFn) {
        currentDeviceTier = fromFn;
        return fromFn;
      }
    }
    return currentDeviceTier;
  }

  function setDeviceTier(tier) {
    const norm = normalizeDeviceTier(tier);
    if (!norm || norm === currentDeviceTier) return;
    currentDeviceTier = norm;
  }

  function sendJson(obj, { droppable = false } = {}) {
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    if (droppable && Number(ws.bufferedAmount || 0) > MAX_MOVE_BUFFERED_BYTES) {
      return false;
    }
    try {
      ws.send(JSON.stringify(obj));
      return true;
    } catch {
      return false;
    }
  }

  function clearTimers() {
    if (reconnectTimer !== null) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (pingTimer !== null) {
      clearInterval(pingTimer);
      pingTimer = null;
    }
  }

  function startPingLoop() {
    if (pingTimer !== null) clearInterval(pingTimer);
    watchdog.reset(Date.now());
    pingTimer = setInterval(() => {
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      const now = Date.now();
      if (watchdog.timedOut(now)) {
        const stale = ws;
        ws = null;
        clearTimers();
        selfId = null;
        try {
          stale.close(4000, 'pong_timeout');
        } catch {
          // ignore close errors
        }
        setStatus('disconnected');
        if (!manualDisconnect && !disposed) {
          scheduleReconnect(false);
        }
        return;
      }
      sendJson({ t: 'ping', ts: now });
    }, PING_INTERVAL_MS);
  }

  function scheduleReconnect(immediate = false) {
    if (disposed || manualDisconnect) return;
    if (reconnectTimer !== null) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    let wait = 30;
    if (!immediate) {
      const jittered = Math.round(reconnectDelay * (0.6 + Math.random() * 0.6));
      wait = Math.max(MIN_RECONNECT_MS, Math.min(MAX_RECONNECT_MS, jittered));
      reconnectDelay = Math.min(MAX_RECONNECT_MS, reconnectDelay * 2);
    }
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      connect();
    }, wait);
  }

  function sendHello() {
    const token = authClient?.getToken?.() || '';
    connectedToken = token;
    const prof = typeof getLocalProfile === 'function' ? getLocalProfile() : null;
    const st = typeof getLocalState === 'function' ? getLocalState('persist') : null;
    const payload = { t: 'hello', deviceTier: resolveDeviceTier(), measuredVy: true, cityWalk: true };
    if (token) payload.token = token;
    if (prof) {
      if (prof.nick) {
        payload.nick = String(prof.nick).slice(0, 24);
        if (!token) payload.guestName = payload.nick;
      }
      if (prof.avatar && typeof prof.avatar === 'object') payload.avatar = prof.avatar;
      if (prof.gender) payload.gender = prof.gender;
      if (prof.ninebotMods && typeof prof.ninebotMods === 'object') payload.ninebotMods = prof.ninebotMods;
      if (prof.cosmetics && typeof prof.cosmetics === 'object') payload.cosmetics = prof.cosmetics;
    }
    if (st) {
      if (Number.isFinite(Number(st.x)) && Number.isFinite(Number(st.z))) {
        payload.x = round2(st.x);
        payload.y = round2(st.y);
        payload.z = round2(st.z);
        payload.yaw = round3(st.yaw);
      }
      payload.ind = st.ind ? 1 : 0;
      const hk = normalizeHomeKey(st.homeKey);
      if (hk) payload.homeKey = hk;
      const wc = normalizeWcPayload(st.wc);
      if (wc) payload.wc = wc;
    }
    sendJson(payload);
  }

  function handleMessage(raw) {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'social_event' || msg.t === 'social_event') {
      for (const fn of socialListeners) {
        try {
          fn(msg);
        } catch (err) {
          console.warn('[MultiplayerClient] social_event listener error:', err);
        }
      }
      emit('social_event', msg);
      return;
    }

    if (msg.type === 'world_env' || msg.t === 'world_env') {
      applyWorldEnv(msg.worldEnv && typeof msg.worldEnv === 'object' ? msg.worldEnv : msg);
      return;
    }

    if (msg.t === 'trade_state' || msg.t === 'trade_meter' || msg.t === 'trade_city' || msg.t === 'trade_actor') {
      emit(msg.t, msg);
      return;
    }

    if (msg.t === 'rush_state') {
      rushState = msg;
      if (Number.isFinite(Number(msg.st))) {
        const est = Number(msg.st) - Date.now();
        serverTimeOffsetMs = serverTimeOffsetMs === 0 ? est : serverTimeOffsetMs * 0.7 + est * 0.3;
      }
      for (const fn of rushListeners) {
        try { fn(rushState); } catch {}
      }
      emit('rush_state', rushState);
      return;
    }

    if (msg.t === 'rush_event') {
      for (const fn of rushEventListeners) {
        try { fn(msg); } catch {}
      }
      emit('rush_event', msg);
      return;
    }

    if (msg.t === 'sg') {
      for (const fn of streetGameListeners) {
        try {
          fn(msg);
        } catch (err) {
          console.warn('[MultiplayerClient] sg listener error:', err);
        }
      }
      emit('sg', msg);
      return;
    }

    switch (msg.t) {
      case 'welcome': {
        watchdog.reset(Date.now());
        selfId = typeof msg.id === 'string' ? msg.id : null;
        selfInfo = msg.self && typeof msg.self === 'object' ? msg.self : null;
        savedState = msg.savedState && typeof msg.savedState === 'object' ? msg.savedState : null;
        if (Number.isFinite(Number(msg.onlineCount))) {
          onlineCount = Math.max(1, Math.floor(Number(msg.onlineCount)));
        }
        reconnectDelay = MIN_RECONNECT_MS;
        lastSent = null;
        lastParkedSig = null;
        setStatus('connected');
        // Send an immediate ping to get RTT right away
        sendJson({ t: 'ping', ts: Date.now() });
        if (Number.isFinite(Number(msg.serverTime))) {
          serverTimeOffsetMs = Number(msg.serverTime) - Date.now();
        }
        if (msg.rushState && typeof msg.rushState === 'object') {
          rushState = msg.rushState;
          for (const fn of rushListeners) {
            try { fn(rushState); } catch {}
          }
        }
        const welcomeWorldEnv = msg.worldEnv ? applyWorldEnv(msg.worldEnv) : getWorldEnv();
        if (msg.opsState && typeof msg.opsState === 'object') {
          opsState = msg.opsState;
          try {
            onOpsState?.(msg.opsState);
          } catch (err) {
            console.warn('[MultiplayerClient] onOpsState error:', err);
          }
          emitOps('ops_state', msg.opsState, msg);
        }
        emit('welcome', {
          id: selfId,
          self: selfInfo,
          savedState,
          onlineCount,
          serverTime: Number(msg.serverTime) || Date.now(),
          worldEnv: welcomeWorldEnv,
          opsState: opsState ? { ...opsState } : null,
        });
        emit('count', onlineCount);
        // Push initial position right after welcome so server AOI registers us immediately
        const st = typeof getLocalState === 'function' ? getLocalState() : null;
        if (st) sendMoveState(st, true);
        break;
      }
      case 'join': {
        if (Array.isArray(msg.peers) && msg.peers.length > 0) {
          emit('join', msg.peers);
        }
        break;
      }
      case 's': {
        if (Array.isArray(msg.d) && msg.d.length > 0) {
          emit('state', { st: Number(msg.st) || Date.now(), direct: Boolean(msg.direct), d: msg.d });
        }
        break;
      }
      case 'leave': {
        if (Array.isArray(msg.ids) && msg.ids.length > 0) {
          emit('leave', msg.ids);
        }
        break;
      }
      case 'p': {
        if (msg.id) {
          emit('profile', msg);
        }
        break;
      }
      case 'e': {
        if (msg.id && msg.emote) {
          emit('emote', {
            id: msg.id,
            emote: String(msg.emote),
            ts: Number(msg.ts) || Date.now(),
          });
        }
        break;
      }
      case 'horn': {
        if (msg.id) {
          emit('horn', {
            id: String(msg.id),
            x: Number(msg.x) || 0,
            y: Number(msg.y) || 0,
            z: Number(msg.z) || 0,
            isCar: Boolean(msg.isCar),
            hornId: typeof msg.hornId === 'string' ? msg.hornId : 'stock',
            ts: Number(msg.ts) || Date.now(),
          });
        }
        break;
      }
      case 'pv': {
        if (msg.id) {
          emit('parked_vehicles', {
            id: String(msg.id),
            v: Array.isArray(msg.v) ? msg.v : [],
          });
        }
        break;
      }
      case 'ride_req':
      case 'ride_req_sent':
      case 'ride_start':
      case 'ride_denied':
      case 'ride_boarded':
      case 'ride_unboarded':
      case 'ride_end':
      case 'ride_sync':
      case 'city_walk': {
        emit(msg.t, msg);
        break;
      }
      case 'self_profile': {
        emit('self_profile', {
          nick: typeof msg.nick === 'string' ? msg.nick : '',
          renameChances: msg.renameChances !== undefined ? Number(msg.renameChances) : undefined,
          forceRenameNotice: Boolean(msg.forceRenameNotice),
          reason: typeof msg.reason === 'string' ? msg.reason : '',
        });
        break;
      }
      case 'c': {
        const entry = {
          id: String(msg.id || ''),
          userId: String(msg.userId || msg.id || ''),
          nick: String(msg.nick || '柳州市民'),
          residentNo: String(msg.residentNo || ''),
          guest: msg.guest !== undefined ? Boolean(msg.guest) : !msg.residentNo,
          scope: msg.scope === 'world' ? 'world' : 'nearby',
          text: String(msg.text || ''),
          ts: Number(msg.ts) || Date.now(),
          isSelf: Boolean(selfId && msg.id === selfId),
        };
        recentChats.push(entry);
        if (recentChats.length > 50) recentChats.shift();
        emit('chat', entry);
        break;
      }
      case 'i': {
        const ev = {
          fromId: String(msg.fromId || ''),
          fromNick: String(msg.fromNick || '柳州市民'),
          targetId: String(msg.targetId || ''),
          targetNick: String(msg.targetNick || '柳州市民'),
          kind: String(msg.kind || 'wave'),
          ts: Number(msg.ts) || Date.now(),
          isFromSelf: Boolean(selfId && msg.fromId === selfId),
          isTargetSelf: Boolean(selfId && msg.targetId === selfId),
        };
        recentInteracts.push(ev);
        if (recentInteracts.length > 50) recentInteracts.shift();
        emit('interact', ev);
        break;
      }
      case 'count': {
        if (Number.isFinite(Number(msg.n))) {
          onlineCount = Math.max(1, Math.floor(Number(msg.n)));
          emit('count', onlineCount);
          emit('status', getStatus());
        }
        break;
      }
      case 'pong': {
        watchdog.reset(Date.now());
        const sentTs = Number(msg.ts);
        if (Number.isFinite(sentTs) && sentTs > 0) {
          const nowLocal = Date.now();
          const sample = Math.max(1, Math.min(9999, nowLocal - sentTs));
          rttMs = rttMs > 0 ? Math.round(rttMs * 0.7 + sample * 0.3) : Math.round(sample);
          if (Number.isFinite(Number(msg.st))) {
            const estOffset = Number(msg.st) - (sentTs + sample * 0.5);
            serverTimeOffsetMs = serverTimeOffsetMs === 0 ? estOffset : serverTimeOffsetMs * 0.75 + estOffset * 0.25;
          }
          emit('rtt', rttMs);
          emit('status', getStatus());
        }
        break;
      }
      case 'saved': {
        emit('saved', { ok: Boolean(msg.ok), ts: Number(msg.ts) || Date.now() });
        break;
      }
      case 'ops_maintenance': {
        try {
          onOpsMaintenance?.(msg);
        } catch (err) {
          console.warn('[MultiplayerClient] onOpsMaintenance error:', err);
        }
        emitOps('ops_maintenance', msg, msg);
        break;
      }
      case 'ops_kick': {
        if (msg.code === 'banned' || msg.code === 'maintenance') {
          manualDisconnect = true;
          if (reconnectTimer !== null) {
            clearTimeout(reconnectTimer);
            reconnectTimer = null;
          }
        }
        try {
          onOpsKick?.(msg);
        } catch (err) {
          console.warn('[MultiplayerClient] onOpsKick error:', err);
        }
        emitOps('ops_kick', msg, msg);
        break;
      }
      case 'ops_flags': {
        const flags = msg.flags && typeof msg.flags === 'object' ? msg.flags : {};
        try {
          onOpsFlags?.(flags);
        } catch (err) {
          console.warn('[MultiplayerClient] onOpsFlags error:', err);
        }
        emitOps('ops_flags', flags, msg);
        break;
      }
      case 'ops_economy': {
        const economy = msg.economy && typeof msg.economy === 'object' ? msg.economy : {};
        try {
          onOpsEconomy?.(economy);
        } catch (err) {
          console.warn('[MultiplayerClient] onOpsEconomy error:', err);
        }
        emitOps('ops_economy', economy, msg);
        break;
      }
      case 'ops_version': {
        try {
          onOpsVersion?.(msg);
        } catch (err) {
          console.warn('[MultiplayerClient] onOpsVersion error:', err);
        }
        emitOps('ops_version', msg, msg);
        break;
      }
      case 'ops_sponsor': {
        const sp = msg.sponsor && typeof msg.sponsor === 'object' ? msg.sponsor : msg;
        if (opsState && typeof opsState === 'object') {
          opsState.sponsor = sp;
        }
        emitOps('ops_sponsor', sp, msg);
        break;
      }
      case 'ops_marquee': {
        try {
          onOpsMarquee?.(msg);
        } catch (err) {
          console.warn('[MultiplayerClient] onOpsMarquee error:', err);
        }
        emitOps('ops_marquee', msg, msg);
        break;
      }
      case 'ops_mail_new': {
        try {
          onOpsMailNew?.(msg);
        } catch (err) {
          console.warn('[MultiplayerClient] onOpsMailNew error:', err);
        }
        emitOps('ops_mail_new', msg, msg);
        break;
      }
      case 'gm_save_sync': {
        try {
          onGmSaveSync?.(msg);
        } catch (err) {
          console.warn('[MultiplayerClient] onGmSaveSync error:', err);
        }
        emitOps('gm_save_sync', msg, msg);
        break;
      }
      case 'ops_treasures': {
        const treasures = Array.isArray(msg.treasures) ? msg.treasures : [];
        try {
          onOpsTreasures?.(treasures);
        } catch (err) {
          console.warn('[MultiplayerClient] onOpsTreasures error:', err);
        }
        emitOps('ops_treasures', treasures, msg);
        break;
      }
      case 'ops_ads': {
        const campaigns = Array.isArray(msg.campaigns) ? msg.campaigns : [];
        try {
          onOpsAds?.(campaigns);
        } catch (err) {
          console.warn('[MultiplayerClient] onOpsAds error:', err);
        }
        emitOps('ops_ads', campaigns, msg);
        break;
      }
      case 'ops_merchants': {
        const merchants = Array.isArray(msg.merchants) ? msg.merchants : [];
        try {
          onOpsMerchants?.(merchants);
        } catch (err) {
          console.warn('[MultiplayerClient] onOpsMerchants error:', err);
        }
        emitOps('ops_merchants', merchants, msg);
        break;
      }
      case 'leaderboard_invalidated': {
        const boardId = typeof msg.boardId === 'string' && msg.boardId ? msg.boardId : 'all';
        try {
          onLeaderboardInvalidated?.(boardId);
        } catch (err) {
          console.warn('[MultiplayerClient] onLeaderboardInvalidated error:', err);
        }
        emitOps('leaderboard_invalidated', boardId, msg);
        break;
      }
      case 'ops_fireworks': {
        const fw = msg.fireworkShow && typeof msg.fireworkShow === 'object' ? msg.fireworkShow : null;
        if (fw && opsState && typeof opsState === 'object') {
          opsState.fireworkShow = fw;
        }
        emitOps('ops_fireworks', fw, msg);
        break;
      }
      case 'firework_cue': {
        const cue = msg.cue && typeof msg.cue === 'object' ? msg.cue : null;
        if (cue) {
          emitOps('firework_cue', cue, msg);
          emit('firework_cue', { cue, serverNowMs: Number(msg.serverNowMs) || Date.now() });
        }
        break;
      }
      case 'player_firework_show': {
        emit('player_firework_show', {
          order: msg.order || null,
          cue: msg.cue || null,
          serverNowMs: Number(msg.serverNowMs) || Date.now(),
        });
        break;
      }
      case 'red_packet_spawn': {
        if (msg.drop && typeof msg.drop === 'object') {
          emit('red_packet_spawn', { drop: msg.drop, serverNowMs: Number(msg.serverNowMs) || Date.now() });
        }
        break;
      }
      case 'red_packet_claimed': {
        emit('red_packet_claimed', {
          dropId: String(msg.dropId || ''),
          claimerNick: String(msg.claimerNick || '柳州市民'),
          amount: Number(msg.amount) || 0,
          remaining: Math.max(0, Math.floor(Number(msg.remaining) || 0)),
          serverNowMs: Number(msg.serverNowMs) || Date.now(),
        });
        break;
      }
      case 'otherworld_summon': {
        emit('otherworld_summon', {
          sponsorName: String(msg.sponsorName || '柳州市民'),
          activeUntilMs: Number(msg.activeUntilMs) || 0,
          durationSec: Number(msg.durationSec) || 300,
          cooldownEndsAtMs: Number(msg.cooldownEndsAtMs) || 0,
          serverNowMs: Number(msg.serverNowMs) || Date.now(),
        });
        break;
      }
      case 'plate_auction_update': {
        if (msg.plate && typeof msg.plate === 'object') {
          emit('plate_auction_update', { plate: msg.plate, serverNowMs: Number(msg.serverNowMs) || Date.now() });
        }
        break;
      }
      case 'shop_updated': {
        if (msg.shop && typeof msg.shop === 'object') {
          emit('shop_updated', { shop: msg.shop, serverNowMs: Number(msg.serverNowMs) || Date.now() });
        }
        break;
      }
      case 'party_invite': {
        if (msg.invite && typeof msg.invite === 'object') {
          emit('party_invite', { invite: msg.invite, serverNowMs: Number(msg.serverNowMs) || Date.now() });
        }
        break;
      }
      case 'yacht_invite': {
        const invite = msg.invite && typeof msg.invite === 'object' ? msg.invite : msg;
        emit('yacht_invite', { invite, serverNowMs: Number(msg.serverNowMs) || Date.now() });
        break;
      }
      case 'yacht_invite_ack': {
        emit('yacht_invite_ack', {
          ok: Boolean(msg.ok),
          delivered: Math.max(0, Math.floor(Number(msg.delivered) || 0)),
          invite: msg.invite && typeof msg.invite === 'object' ? msg.invite : null,
        });
        break;
      }
      case 'yacht_board_ok': {
        emit('yacht_board_ok', {
          hostId: String(msg.hostId || ''),
          hostUserId: String(msg.hostUserId || ''),
          hostNick: String(msg.hostNick || '柳州好友'),
          wc: msg.wc && typeof msg.wc === 'object' ? msg.wc : null,
          hostPeer: msg.hostPeer && typeof msg.hostPeer === 'object' ? msg.hostPeer : null,
          guestCount: Math.max(0, Math.floor(Number(msg.guestCount) || 0)),
        });
        break;
      }
      case 'yacht_board_denied': {
        emit('yacht_board_denied', {
          hostId: String(msg.hostId || ''),
          hostUserId: String(msg.hostUserId || ''),
          hostNick: String(msg.hostNick || ''),
          reason: String(msg.reason || 'denied'),
          msg: String(msg.msg || '暂时无法登上好友游艇'),
        });
        break;
      }
      case 'yacht_ended': {
        emit('yacht_ended', {
          hostId: String(msg.hostId || ''),
          hostNick: String(msg.hostNick || ''),
          reason: String(msg.reason || 'yacht_recalled'),
        });
        break;
      }
      case 'yacht_guest_joined': {
        emit('yacht_guest_joined', {
          guestId: String(msg.guestId || ''),
          guestUserId: String(msg.guestUserId || ''),
          guestNick: String(msg.guestNick || '柳州好友'),
          guestCount: Math.max(0, Math.floor(Number(msg.guestCount) || 0)),
        });
        break;
      }
      case 'yacht_guest_left': {
        emit('yacht_guest_left', {
          guestId: String(msg.guestId || ''),
          guestUserId: String(msg.guestUserId || ''),
          guestNick: String(msg.guestNick || ''),
          guestCount: Math.max(0, Math.floor(Number(msg.guestCount) || 0)),
          reason: String(msg.reason || 'guest_left'),
        });
        break;
      }
      case 'peer_wc': {
        if (msg.id) {
          emit('peer_wc', {
            id: String(msg.id),
            wc: msg.wc && typeof msg.wc === 'object' ? msg.wc : null,
          });
        }
        break;
      }
      case 'peer_home': {
        if (msg.id) {
          emit('peer_home', {
            id: String(msg.id),
            homeKey: typeof msg.homeKey === 'string' ? msg.homeKey.trim() : '',
          });
        }
        break;
      }
      case 'home_state_update': {
        if (msg.homeKey && msg.snapshot && typeof msg.snapshot === 'object') {
          emit('home_state_update', {
            homeKey: String(msg.homeKey).trim(),
            snapshot: msg.snapshot,
          });
        }
        break;
      }
      case 'player_cosmetics': {
        if (msg.id && msg.cosmetics && typeof msg.cosmetics === 'object') {
          emit('player_cosmetics', { id: String(msg.id), cosmetics: msg.cosmetics });
        }
        break;
      }
      case 'player_vehicle_mods': {
        if (msg.id && msg.vehicleMods && typeof msg.vehicleMods === 'object') {
          emit('player_vehicle_mods', {
            id: String(msg.id),
            vehicleId: String(msg.vehicleId || msg.vehicleMods.vehicleId || ''),
            vehicleMods: msg.vehicleMods,
          });
        }
        break;
      }
      case 'prop_fx': {
        const kind = typeof msg.kind === 'string' ? msg.kind.trim() : '';
        if (kind) {
          const fxPayload = {
            id: String(msg.id || ''),
            nick: String(msg.nick || '柳州市民'),
            kind,
            x: Number(msg.x) || 0,
            y: Number(msg.y) || 0,
            z: Number(msg.z) || 0,
            yaw: Number(msg.yaw) || 0,
            paletteIdx: Number(msg.paletteIdx) || 0,
            ts: Number(msg.ts) || Date.now(),
          };
          if (kind === 'bball_shot') {
            fxPayload.vx = Number(msg.vx) || 0;
            fxPayload.vy = Number(msg.vy) || 0;
            fxPayload.vz = Number(msg.vz) || 0;
            fxPayload.moneyball = Boolean(msg.moneyball);
            fxPayload.swish = Boolean(msg.swish);
            fxPayload.side = msg.side === 1 ? 1 : 0;
            if (typeof msg.hoopId === 'string' && msg.hoopId) {
              fxPayload.hoopId = msg.hoopId;
            }
          }
          emit('prop_fx', fxPayload);
        }
        break;
      }
      case 'bar_drink': {
        emit('bar_drink', {
          id: String(msg.id || msg.clientId || ''),
          userId: String(msg.userId || msg.playerId || ''),
          nick: String(msg.nick || '柳州旅人'),
          drinkId: typeof msg.drinkId === 'string' && msg.drinkId ? msg.drinkId : null,
          sipsLeft: Math.max(0, Math.floor(Number(msg.sipsLeft) || 0)),
          sipsMax: Math.max(1, Math.floor(Number(msg.sipsMax) || 5)),
          tipsyLevel: Math.max(0, Math.min(100, Number(msg.tipsyLevel) || 0)),
          bartenderActive: typeof msg.bartenderActive === 'boolean' ? msg.bartenderActive : undefined,
          ts: Number(msg.ts) || Date.now(),
        });
        break;
      }
      case 'bar_toast': {
        emit('bar_toast', {
          id: String(msg.id || msg.clientId || ''),
          userId: String(msg.userId || msg.playerId || ''),
          nick: String(msg.nick || '柳州旅人'),
          drinkId: typeof msg.drinkId === 'string' && msg.drinkId ? msg.drinkId : null,
          x: Number(msg.x) || 0,
          y: Number(msg.y) || 0,
          z: Number(msg.z) || 0,
          mutualNicks: Array.isArray(msg.mutualNicks) ? msg.mutualNicks : [],
          ts: Number(msg.ts) || Date.now(),
        });
        break;
      }
      case 'bar_bartenders': {
        emit('bar_bartenders', {
          bartenders: Array.isArray(msg.bartenders) ? msg.bartenders : [],
          ts: Number(msg.ts) || Date.now(),
        });
        break;
      }
      case 'bar_order_queued': {
        emit('bar_order_queued', {
          order: msg.order && typeof msg.order === 'object' ? msg.order : null,
          pendingOrders: Array.isArray(msg.pendingOrders) ? msg.pendingOrders : null,
          ts: Number(msg.ts) || Date.now(),
        });
        break;
      }
      case 'bar_order_served': {
        emit('bar_order_served', {
          orderId: String(msg.orderId || ''),
          targetUserId: String(msg.targetUserId || msg.guestUserId || ''),
          targetClientId: String(msg.targetClientId || ''),
          bartenderUserId: String(msg.bartenderUserId || ''),
          bartenderNick: String(msg.bartenderNick || '驻场调酒师'),
          drinkId: typeof msg.drinkId === 'string' && msg.drinkId ? msg.drinkId : null,
          grade: String(msg.grade || 'good'),
          sipsLeft: Math.max(1, Math.floor(Number(msg.sipsLeft) || 5)),
          ts: Number(msg.ts) || Date.now(),
        });
        break;
      }
      case 'bar_shenlong': {
        emit('bar_shenlong', {
          id: String(msg.id || msg.paradeId || ''),
          packageId: String(msg.packageId || 'gold_champagne_6'),
          tier: Number(msg.tier) || 1,
          bottleCount: Number(msg.bottleCount) || 6,
          hostUserId: String(msg.hostUserId || ''),
          hostClientId: String(msg.hostClientId || ''),
          hostNick: String(msg.hostNick || '龙城大老板'),
          x: Number(msg.x) || 0,
          z: Number(msg.z) || 0,
          freeFlutes: Number(msg.freeFlutes) || 12,
          remainingFlutes: Number(msg.remainingFlutes ?? msg.freeFlutes) || 12,
          expiresAt: Number(msg.expiresAt) || Date.now() + 45000,
          ts: Number(msg.ts) || Date.now(),
        });
        break;
      }
      case 'bar_shenlong_update': {
        emit('bar_shenlong_update', {
          id: String(msg.id || msg.paradeId || ''),
          remainingFlutes: Math.max(0, Math.floor(Number(msg.remainingFlutes) || 0)),
          totalFlutes: Math.max(0, Math.floor(Number(msg.totalFlutes ?? msg.freeFlutes) || 0)),
          expiresAt: Number(msg.expiresAt) || 0,
          ts: Number(msg.ts) || Date.now(),
        });
        break;
      }
      case 'bar_dj': {
        emit('bar_dj', {
          ...msg,
          djUserId: msg.djUserId ? String(msg.djUserId) : null,
          djClientId: msg.djClientId ? String(msg.djClientId) : null,
          djNick: msg.djNick ? String(msg.djNick) : null,
          action: typeof msg.action === 'string' ? msg.action : null,
          deck: msg.deck === 'B' ? 'B' : msg.deck === 'A' ? 'A' : null,
          trackId: typeof msg.trackId === 'string' && msg.trackId ? msg.trackId : null,
          fxType: typeof msg.fxType === 'string' && msg.fxType ? msg.fxType : null,
          padId: typeof msg.padId === 'string' && msg.padId ? msg.padId : null,
          mixer: msg.mixer && typeof msg.mixer === 'object' ? msg.mixer : null,
          scratch: msg.scratch && typeof msg.scratch === 'object' ? msg.scratch : null,
          hype: Number.isFinite(Number(msg.hype)) ? Number(msg.hype) : undefined,
          fxNonce: Number(msg.fxNonce) || 0,
          serverNow: Number(msg.serverNow) || Date.now(),
          ts: Number(msg.ts) || Date.now(),
        });
        break;
      }
      case 'bar_banter': {
        emit('bar_banter', {
          id: String(msg.id || msg.clientId || ''),
          userId: String(msg.userId || msg.playerId || ''),
          nick: String(msg.nick || '柳州旅人'),
          text: String(msg.text || ''),
          ts: Number(msg.ts) || Date.now(),
        });
        break;
      }
      case 'arcade':
      case 'pool':
      case 'pool_access':
      case 'pool_error':
      case 'rest_taken':
        emit(msg.t, msg);
        break;
      case 'bar_dice_public':
      case 'bar_dice_update': {
        emit('bar_dice_update', msg);
        break;
      }
      case 'bar_dice_fx': {
        emit('bar_dice_fx', msg);
        break;
      }
      case 'err': {
        const errPayload = {
          code: String(msg.code || 'err'),
          msg: String(msg.msg || msg.message || '操作受限'),
          message: String(msg.message || msg.msg || '操作受限'),
          ...(msg.mutedUntil !== undefined && Number.isFinite(Number(msg.mutedUntil))
            ? { mutedUntil: Number(msg.mutedUntil) }
            : {}),
        };
        try {
          onError?.(errPayload);
        } catch (err) {
          console.warn('[MultiplayerClient] onError handler error:', err);
        }
        emit('error', errPayload);
        break;
      }
      default:
        break;
    }
  }

  function connect() {
    if (disposed || typeof WebSocket === 'undefined') return;
    if (requireAuth && !(authClient?.getToken?.() || '')) {
      manualDisconnect = true;
      clearTimers();
      setStatus('disconnected');
      return;
    }
    manualDisconnect = false;
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    clearTimers();
    setStatus('connecting');

    let socket;
    try {
      socket = new WebSocket(buildWsUrl());
    } catch {
      setStatus('disconnected');
      scheduleReconnect(false);
      return;
    }
    ws = socket;

    socket.addEventListener('open', () => {
      if (ws !== socket) return;
      startPingLoop();
      sendHello();
    });

    socket.addEventListener('message', (event) => {
      if (ws !== socket) return;
      if (typeof event.data === 'string') {
        handleMessage(event.data);
      }
    });

    socket.addEventListener('close', (event) => {
      if (ws !== socket) return;
      ws = null;
      clearTimers();
      selfId = null;
      if (event && (event.code === 4004 || event.code === 4005 || (event.code === 4001 && (event.reason === 'auth_required' || event.reason === 'session_replaced')))) {
        manualDisconnect = true;
      }
      setStatus('disconnected');
      if (!manualDisconnect && !disposed) {
        scheduleReconnect(false);
      }
    });

    socket.addEventListener('error', () => {
      // Close event will handle state transition & backoff reconnect
    });
  }

  function disconnect({ allowReconnect = false } = {}) {
    manualDisconnect = !allowReconnect;
    clearTimers();
    const cur = ws;
    ws = null;
    if (cur) {
      try {
        cur.close(1000, 'client_disconnect');
      } catch {
        /* ignore */
      }
    }
    selfId = null;
    setStatus('disconnected');
  }

  function reconnectNow() {
    if (disposed) return;
    reconnectDelay = MIN_RECONNECT_MS;
    disconnect({ allowReconnect: true });
    scheduleReconnect(true);
  }

  function sendParkedVehicles(list, force = false) {
    if (state !== 'connected') return false;
    const raw = Array.isArray(list) ? list : [];
    const compact = [];
    for (let i = 0; i < raw.length && compact.length < 2; i++) {
      const item = raw[i];
      if (!item || typeof item.id !== 'string' || !item.id.trim()) continue;
      const pf = Number.isFinite(Number(item.pf)) ? (Math.floor(Number(item.pf)) >>> 0) & 0xff : 0;
      const tuple = [
        item.id.trim(),
        round2(item.x),
        round2(item.y),
        round2(item.z),
        round2(item.yaw),
      ];
      if (pf > 0) tuple.push(pf);
      compact.push(tuple);
    }
    const sig = JSON.stringify(compact);
    if (!force && sig === lastParkedSig) return false;
    const ok = sendJson({ t: 'pv', v: compact });
    if (ok) lastParkedSig = sig;
    return ok;
  }

  function sendMoveState(st, force = false) {
    if (!st || state !== 'connected') return false;
    const x = round2(st.x);
    const y = round2(st.y);
    const z = round2(st.z);
    const yaw = round3(st.yaw);
    const vy = round2(st.vy);
    const spd = round2(Math.max(0, Number(st.spd) || 0));
    const act = typeof st.act === 'string' && st.act ? st.act : 'idle';
    const veh = typeof st.veh === 'string' && st.veh ? st.veh : null;
    const seat = Number.isFinite(Number(st.seat)) ? Math.floor(Number(st.seat)) : 0;
    const f = Number.isFinite(Number(st.f)) ? (Math.floor(Number(st.f)) >>> 0) & 0x3fffffff : 0;
    const ind = st.ind ? 1 : 0;
    const homeKey = normalizeHomeKey(st.homeKey);
    const wc = normalizeWcPayload(st.wc);

    const hasPv = Array.isArray(st.pv);
    // 顺序保证：下车/停放时先发 pv 再发 m(veh=null)，上车驾驶时先发 m(veh) 再发 pv([])，确保服务端永不误判车辆已收回
    if (hasPv && !veh) {
      sendParkedVehicles(ind ? [] : st.pv, force);
    }

    const now = performance.now();
    const heartbeatDue = now - lastMoveSentAt >= MOVE_HEARTBEAT_MS;
    const posThresh = highRateMove ? 0.01 : 0.03;
    const yThresh = highRateMove ? 0.01 : 0.03;
    const yawThresh = highRateMove ? 0.006 : 0.02;
    const spdThresh = highRateMove ? 0.08 : 0.15;
    const wcDiff = wcChanged(lastSent?.wc || null, wc);
    const homeDiff = (lastSent?.homeKey || null) !== homeKey;
    const changed =
      !lastSent ||
      Math.hypot(x - lastSent.x, z - lastSent.z) > posThresh ||
      Math.abs(y - lastSent.y) > yThresh ||
      angleDiffAbs(lastSent.yaw, yaw) > yawThresh ||
      Math.abs(vy - lastSent.vy) > spdThresh ||
      Math.abs(spd - lastSent.spd) > spdThresh ||
      act !== lastSent.act ||
      veh !== lastSent.veh ||
      seat !== lastSent.seat ||
      f !== lastSent.f ||
      ind !== lastSent.ind ||
      wcDiff ||
      homeDiff;

    let ok = false;
    if (force || changed || heartbeatDue) {
      const newStop = st.railStop && st.railStop !== lastSent?.railStop;
      const isCriticalTransition =
        force || newStop ||
        !lastSent ||
        veh !== lastSent.veh ||
        seat !== lastSent.seat ||
        ind !== lastSent.ind ||
        homeDiff ||
        Boolean(wc) !== Boolean(lastSent.wc) ||
        (wc && lastSent.wc && wc.id !== lastSent.wc.id);
      const packet = { t: 'm', x, y, z, yaw, vy, spd, act, veh, seat, f, ind };
      // Only on sitting down or arriving at the next station. Never relay
      // this persistence hint as part of the public movement snapshot.
      if (newStop) {
        const { x, y, z, yaw } = st.railStop;
        packet.railStop = [round2(x), round2(y), round2(z), round3(yaw)];
      }
      if (wc || lastSent?.wc) packet.wc = wc;
      if (homeKey || lastSent?.homeKey) packet.homeKey = homeKey;
      ok = sendJson(packet, { droppable: !isCriticalTransition });
      if (ok) {
        lastMoveSentAt = now;
        lastSent = { x, y, z, yaw, vy, spd, act, veh, seat, f, ind, wc, homeKey, railStop: st.railStop };
      }
    }

    if (hasPv && veh) {
      sendParkedVehicles(ind ? [] : st.pv, force);
    }
    return ok;
  }

  function setHighRateMove(on) {
    const next = Boolean(on);
    if (highRateMove === next) return;
    highRateMove = next;
    if (highRateMove) {
      moveAccumMs = Math.min(moveAccumMs, HIGH_RATE_MOVE_INTERVAL_MS);
    }
  }

  function tick(dt) {
    if (state !== 'connected' || typeof getLocalState !== 'function') return;
    const intervalMs = highRateMove ? HIGH_RATE_MOVE_INTERVAL_MS : MOVE_INTERVAL_MS;
    moveAccumMs += Math.min(0.25, Math.max(0, Number(dt) || 0.016)) * 1000;
    if (moveAccumMs < intervalMs) return;
    moveAccumMs %= intervalMs;
    const st = getLocalState();
    if (st) sendMoveState(st, false);
  }

  function sendChat(text, scope = 'nearby') {
    const clean = String(text || '').trim().slice(0, 120);
    if (!clean) return false;
    return sendJson({
      t: 'c',
      text: clean,
      scope: scope === 'world' ? 'world' : 'nearby',
    });
  }

  function sendEmote(emote) {
    const id = String(emote || '').trim();
    if (!id) return false;
    return sendJson({ t: 'e', emote: id });
  }

  function sendHorn(isCar = false, hornId = 'stock') {
    if (state !== 'connected') return false;
    return sendJson({
      t: 'horn',
      isCar: Boolean(isCar),
      hornId: typeof hornId === 'string' && hornId.trim() ? hornId.trim().slice(0, 24) : 'stock',
    });
  }

  function sendCosmeticsSync(cosmetics) {
    if (state !== 'connected' || !cosmetics || typeof cosmetics !== 'object') return false;
    return sendJson({ t: 'cosmetics_sync', cosmetics });
  }

  function sendVehicleModsSync(vehicleId, vehicleMods) {
    if (state !== 'connected' || !vehicleMods || typeof vehicleMods !== 'object') return false;
    return sendJson({
      t: 'vehicle_mods_sync',
      vehicleId: typeof vehicleId === 'string' ? vehicleId.trim().slice(0, 32) : '',
      vehicleMods,
    });
  }

  function sendPartyInvite({ targetUserId = '', propertyId = 'apt_1802', propertyName = '', mode = 'home', themeId = '', aquariumTier = '', snapshot = null, x = 0, y = 0, z = 0 } = {}) {
    if (state !== 'connected') return false;
    const payload = {
      t: 'party_invite',
      targetUserId: String(targetUserId || '').trim(),
      propertyId: String(propertyId || 'apt_1802').trim(),
      propertyName: String(propertyName || '').trim(),
      themeId: String(themeId || '').trim(),
      aquariumTier: String(aquariumTier || '').trim(),
      mode: mode === 'yacht' ? 'yacht' : 'home',
      x: round2(x),
      y: round2(y),
      z: round2(z),
    };
    if (snapshot && typeof snapshot === 'object') payload.snapshot = snapshot;
    return sendJson(payload);
  }

  function sendWcSync(rawWc = null) {
    if (state !== 'connected') return false;
    const wc = normalizeWcPayload(rawWc);
    const ok = sendJson({ t: 'wc_sync', wc });
    if (ok && lastSent) {
      lastSent.wc = wc;
    }
    return ok;
  }

  function sendYachtInvite({ targetUserId = '', wcId = 'party_yacht', craftId = '', yachtName = '', x = 0, y = 0, z = 0, yaw = 0, spd = 0, ap = true, wc = null } = {}) {
    if (state !== 'connected') return false;
    const resolvedId = String(wcId || craftId || 'party_yacht').trim().slice(0, 24) || 'party_yacht';
    const cleanWc = normalizeWcPayload(wc);
    const payload = {
      t: 'yacht_invite',
      targetUserId: String(targetUserId || '').trim(),
      wcId: resolvedId,
      yachtName: String(yachtName || '').trim().slice(0, 32),
      x: round2(x),
      y: round2(y),
      z: round2(z),
      yaw: round3(yaw),
      spd: round2(Math.max(0, Number(spd) || 0)),
      ap: Boolean(ap),
    };
    if (cleanWc) payload.wc = cleanWc;
    return sendJson(payload);
  }

  function sendYachtBoard({ hostId = '', hostUserId = '', watercraftId = '' } = {}) {
    if (state !== 'connected') return false;
    return sendJson({
      t: 'yacht_board',
      hostId: String(hostId || '').trim().slice(0, 64),
      hostUserId: String(hostUserId || '').trim().slice(0, 64),
      watercraftId: String(watercraftId || '').trim().slice(0, 32),
    });
  }

  function sendYachtLeave() {
    if (state !== 'connected') return false;
    return sendJson({ t: 'yacht_leave' });
  }

  function setHomeKey(homeKey = null, indoors = undefined) {
    if (state !== 'connected') return false;
    const hk = normalizeHomeKey(homeKey);
    const nextInd = indoors !== undefined ? Boolean(indoors) : Boolean(hk);
    const ok = sendJson({ t: 'home_sync', homeKey: hk, ind: nextInd });
    if (ok && lastSent) {
      lastSent.homeKey = hk;
      lastSent.ind = nextInd ? 1 : 0;
    }
    return ok;
  }

  function sendHomeStateSync(homeKey = '', snapshot = null) {
    if (state !== 'connected' || !snapshot || typeof snapshot !== 'object') return false;
    const hk = normalizeHomeKey(homeKey);
    if (!hk) return false;
    return sendJson({ t: 'home_state_sync', homeKey: hk, snapshot });
  }

  function sendPropFx({ kind = 'firework', x = 0, y = 0, z = 0, yaw = 0, paletteIdx = 0, vx = 0, vy = 0, vz = 0, moneyball = false, swish = false, hoopId = '', side = 0 } = {}) {
    if (state !== 'connected') return false;
    const cleanKind = String(kind || '').trim();
    if (cleanKind !== 'firework' && cleanKind !== 'sky_lantern' && cleanKind !== 'sparkler' && cleanKind !== 'bball_shot') return false;
    const payload = {
      t: 'prop_fx',
      kind: cleanKind,
      x: Number.isFinite(Number(x)) ? Number(x) : 0,
      y: Number.isFinite(Number(y)) ? Number(y) : 0,
      z: Number.isFinite(Number(z)) ? Number(z) : 0,
      yaw: Number.isFinite(Number(yaw)) ? Number(yaw) : 0,
      paletteIdx: Math.max(0, Math.min(11, Math.floor(Number(paletteIdx) || 0))),
    };
    if (cleanKind === 'bball_shot') {
      payload.vx = Number.isFinite(Number(vx)) ? round2(vx) : 0;
      payload.vy = Number.isFinite(Number(vy)) ? round2(vy) : 0;
      payload.vz = Number.isFinite(Number(vz)) ? round2(vz) : 0;
      payload.moneyball = Boolean(moneyball);
      payload.swish = Boolean(swish);
      payload.side = side === 1 ? 1 : 0;
      if (typeof hoopId === 'string' && hoopId.trim()) {
        payload.hoopId = hoopId.trim().slice(0, 48);
      }
    }
    return sendJson(payload);
  }

  function sendInteract(targetId, kind = 'wave') {
    const tid = String(targetId || '').trim();
    if (!tid) return false;
    const normalizedKind =
      kind === 'greet'
        ? 'wave'
        : kind === 'heart'
          ? 'like'
          : kind === 'luosifen'
            ? 'noodle'
            : kind === 'horn'
              ? 'honk'
              : String(kind || 'wave');
    return sendJson({ t: 'i', targetId: tid, kind: normalizedKind });
  }

  function sendRideRequest(hostId, vehId = null) {
    const hid = String(hostId || '').trim();
    if (!hid || state !== 'connected') return false;
    return sendJson({ t: 'ride_req', hostId: hid, vehId: vehId ? String(vehId) : undefined });
  }

  function sendRideResponse(reqId, accept) {
    const rid = String(reqId || '').trim();
    if (!rid || state !== 'connected') return false;
    return sendJson({ t: 'ride_resp', reqId: rid, accept: Boolean(accept) });
  }

  function sendRideLeave() {
    if (state !== 'connected') return false;
    return sendJson({ t: 'ride_leave' });
  }

  function sendRideKick(passengerId = null) {
    if (state !== 'connected') return false;
    return sendJson({ t: 'ride_kick', passengerId: passengerId ? String(passengerId) : undefined });
  }

  function sendCityWalk({op,id,owner,place,target}) {
    if (state !== 'connected' || !owner || owner !== selfInfo?.userId || !selfInfo.cityWalk) return false;
    return sendJson({t:'city_walk',op,id,owner,place,target});
  }

  function sendProfile(profile = {}) {
    if (!profile || typeof profile !== 'object') return false;
    const payload = { t: 'p' };
    if (typeof profile.nick === 'string') payload.nick = profile.nick.trim().slice(0, 24);
    else if (typeof profile.name === 'string') payload.nick = profile.name.trim().slice(0, 24);
    if (profile.avatar && typeof profile.avatar === 'object') payload.avatar = profile.avatar;
    else if (profile.avatarLook && typeof profile.avatarLook === 'object') payload.avatar = profile.avatarLook;
    if (typeof profile.residentNo === 'string') payload.residentNo = profile.residentNo.trim();
    if (profile.gender === 'female' || profile.gender === 'male') payload.gender = profile.gender;
    if (profile.ninebotMods && typeof profile.ninebotMods === 'object') payload.ninebotMods = profile.ninebotMods;
    return sendJson(payload);
  }

  function buildSavePayload(stateOverride = null) {
    const st = stateOverride || (typeof getLocalState === 'function' ? getLocalState('persist') : null);
    const out = {};
    if (st && Number.isFinite(Number(st.x)) && Number.isFinite(Number(st.z))) {
      out.x = round2(st.x);
      out.y = round2(st.y);
      out.z = round2(st.z);
      out.yaw = round3(st.yaw);
      out.vehicleId = st.veh ?? st.vehicleId ?? null;
      out.mode = st.mode || (out.vehicleId ? 'drive' : 'foot');
    }
    if (stateOverride && stateOverride.progressPatch) {
      out.progressPatch = stateOverride.progressPatch;
      out.baseRevision = stateOverride.baseRevision ?? authClient?.getSaveRevision?.();
    }
    return out;
  }

  function sendSaveNow(stateOverride = null) {
    const saveState = buildSavePayload(stateOverride);
    return sendJson({ t: 'save', state: saveState });
  }

  function flushUnloadSave() {
    const now = Date.now();
    if (now - lastUnloadFlushAt < 250) return;
    lastUnloadFlushAt = now;

    const st = buildSavePayload();
    if (ws && ws.readyState === WebSocket.OPEN && Number.isFinite(st.x)) {
      sendJson({ t: 'save', state: st });
    }

    const token = authClient?.getToken?.() || '';
    if (!token) return;

    // 档案、基准版本和本次写入编号必须来自同一保存队列。
    const beaconBody = { ...st, state: st, token };
    if (typeof getPendingProgressSave === 'function') {
      Object.assign(beaconBody, getPendingProgressSave());
    } else if (typeof getFullProgressProfile === 'function') {
      const profile = getFullProgressProfile();
      if (profile && typeof profile === 'object') beaconBody.profile = profile;
    }

    if (typeof authClient?.sendBeaconSave === 'function') {
      authClient.sendBeaconSave(beaconBody);
    } else if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      try {
        const serialized = serializeUnloadBeacon(beaconBody);
        const blob = new Blob([serialized], { type: 'application/json' });
        navigator.sendBeacon('/api/save', blob);
      } catch {
        /* ignore */
      }
    }
  }

  const onPageHide = () => flushUnloadSave();
  const onBeforeUnload = () => flushUnloadSave();
  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('beforeunload', onBeforeUnload);
  }

  let unsubAuth = null;
  if (authClient && typeof authClient.onAuthChange === 'function') {
    unsubAuth = authClient.onAuthChange(() => {
      const nextToken = authClient.getToken?.() || '';
      if (requireAuth && !nextToken) {
        connectedToken = '';
        disconnect({ allowReconnect: false });
        return;
      }
      if (nextToken !== connectedToken || (requireAuth && nextToken && state === 'disconnected' && !ws)) {
        reconnectNow();
      }
    });
  }

  function getStatus() {
    return {
      state,
      connected: state === 'connected',
      selfId,
      self: selfInfo ? { ...selfInfo } : null,
      onlineCount,
      rttMs,
      peerCount: peerCountProvider(),
    };
  }

  function attachDebugProviders({ getPeerCount, getPeers } = {}) {
    if (typeof getPeerCount === 'function') peerCountProvider = getPeerCount;
    if (typeof getPeers === 'function') peersProvider = getPeers;
  }

  function sendRush(action, payload = {}) {
    if (!action || typeof action !== 'string') return false;
    return sendJson({ t: 'rush', action, ...payload });
  }

  function onRushState(cb) {
    if (typeof cb !== 'function') return () => {};
    rushListeners.add(cb);
    if (rushState) {
      try { cb(rushState); } catch {}
    }
    return () => rushListeners.delete(cb);
  }

  function onRushEvent(cb) {
    if (typeof cb !== 'function') return () => {};
    rushEventListeners.add(cb);
    return () => rushEventListeners.delete(cb);
  }

  function sendStreetGame(payload = {}) {
    if (state !== 'connected' || !payload || typeof payload !== 'object') return false;
    return sendJson({ ...payload, t: 'sg' });
  }

  function onStreetGame(cb) {
    if (typeof cb !== 'function') return () => {};
    streetGameListeners.add(cb);
    return () => streetGameListeners.delete(cb);
  }

  function getServerNowMs() {
    return Date.now() + serverTimeOffsetMs;
  }

  function getRushState() {
    return rushState ? { ...rushState } : null;
  }

  function sendAdminEnv({ weatherId = null, otherworldActive = null, timeHours = null } = {}) {
    const payload = { t: 'admin_env' };
    let hasField = false;
    if (typeof weatherId === 'string' && VALID_WORLD_WEATHERS.has(weatherId)) {
      payload.weatherId = weatherId;
      hasField = true;
    }
    if (typeof otherworldActive === 'boolean') {
      payload.otherworldActive = otherworldActive;
      hasField = true;
    }
    if (timeHours !== null && timeHours !== undefined && Number.isFinite(Number(timeHours))) {
      payload.timeHours = ((Number(timeHours) % 24) + 24) % 24;
      hasField = true;
    }
    if (!hasField) return false;
    return sendJson(payload);
  }

  let mpDebugHandle = null;

  function dispose() {
    disposed = true;
    listeners.clear();
    opsListeners.clear();
    socialListeners.clear();
    worldEnvListeners.clear();
    rushListeners.clear();
    rushEventListeners.clear();
    streetGameListeners.clear();
    disconnect({ allowReconnect: false });
    if (unsubAuth) {
      unsubAuth();
      unsubAuth = null;
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('beforeunload', onBeforeUnload);
      if (mpDebugHandle && window.__LZ_MP__ === mpDebugHandle) {
        delete window.__LZ_MP__;
      }
    }
    mpDebugHandle = null;
  }

  const api = {
    connect,
    disconnect,
    reconnectNow,
    tick,
    setDeviceTier,
    getDeviceTier: resolveDeviceTier,
    setHighRateMove,
    isHighRateMove: () => highRateMove,
    sendMoveState,
    sendParkedVehicles,
    sendChat,
    sendEmote,
    sendHorn,
    sendInteract,
    sendRideRequest,
    sendRideResponse,
    sendRideLeave,
    sendRideKick,
    sendCityWalk,
    sendArcade: payload => state === 'connected' && sendJson({ ...payload, t: 'arcade' }),
    sendPool: payload => state === 'connected' && sendJson({ ...payload, t: 'pool' }),
    sendTrade: payload => state === 'connected' && sendJson({ ...payload, t: 'trade' }),
    sendProfile,
    sendCosmeticsSync,
    sendVehicleModsSync,
    sendPartyInvite,
    sendWcSync,
    sendYachtInvite,
    sendYachtBoard,
    sendYachtLeave,
    setHomeKey,
    sendHomeStateSync,
    sendPropFx,
    sendSaveNow,
    sendAdminEnv,
    sendRush,
    onRushState,
    onRushEvent,
    getRushState,
    sendStreetGame,
    onStreetGame,
    getServerNowMs,
    flushUnloadSave,
    on,
    onOpsEvent,
    getOpsState,
    onSocialEvent,
    onWorldEnv,
    getWorldEnv,
    getStatus,
    getSavedState: () => (savedState ? { ...savedState } : null),
    getSelfId: () => selfId,
    getSelf: () => (selfInfo ? { ...selfInfo } : null),
    getOnlineCount: () => onlineCount,
    getRttMs: () => rttMs,
    isConnected: () => state === 'connected',
    attachDebugProviders,
    dispose,
  };

  if (typeof window !== 'undefined') {
    const host = String(window.location?.hostname || '').toLowerCase();
    const isLocalDebugHost =
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '[::1]' ||
      host.endsWith('.local');
    const readOnlyHandle = {
      get state() { return state; },
      get connected() { return state === 'connected'; },
      get selfId() { return selfId; },
      get self() { return selfInfo; },
      get savedState() { return savedState; },
      get worldEnv() { return getWorldEnv(); },
      get onlineCount() { return onlineCount; },
      get rttMs() { return rttMs; },
      get peerCount() { return peerCountProvider(); },
      get peers() { return peersProvider(); },
      get recentChats() { return [...recentChats]; },
      get recentInteracts() { return [...recentInteracts]; },
      getOpsState,
      getWorldEnv,
      getStatus,
    };
    mpDebugHandle = isLocalDebugHost
      ? Object.defineProperties(
          {
            setHighRateMove,
            sendChat,
            sendEmote,
            sendHorn,
            sendInteract,
            sendRideRequest,
            sendRideResponse,
            sendRideLeave,
            sendRideKick,
            sendProfile,
            sendSaveNow,
            sendWcSync,
            sendYachtInvite,
            sendYachtBoard,
            sendYachtLeave,
            setHomeKey,
            sendHomeStateSync,
            sendAdminEnv,
            sendStreetGame,
            onStreetGame,
            flushUnloadSave,
            reconnect: reconnectNow,
            disconnect,
            onSocialEvent,
            onOpsEvent,
            onWorldEnv,
          },
          {
            ...Object.getOwnPropertyDescriptors(readOnlyHandle),
            highRateMove: { get: () => highRateMove, enumerable: true },
          }
        )
      : readOnlyHandle;
    window.__LZ_MP__ = mpDebugHandle;
  }

  if (autoConnect) {
    connect();
  }

  return api;
}
