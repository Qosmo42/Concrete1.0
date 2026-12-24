import * as THREE from 'three';
import { getAnimeToonGradient } from '../engine/ClayToonMaterials.js';
import {
  getOrCreateCached,
  markShared,
  mergeWithVertexColors,
} from '../player/ProceduralAssetUtils.js';
import { getSkyFormationPoints } from './FireworkTextAtlas.js';
import {
  FIREWORK_PACKAGES,
  FIREWORK_TOTEMS,
  FIREWORK_ANCHORS,
  CITY_SCREEN_PACKAGES,
  CITY_SCREEN_THEMES,
  RED_PACKET_TIERS,
  OTHERWORLD_SUMMON_PACKAGE,
  getFireworkPackage,
  getCityScreenPackage,
  getRedPacketTier,
} from './EconomyCatalog.js';

/**
 * 网上柳州（LIUZHOU ONLINE）· Phase 1 全城排面与社交奇观客户端调度器（CitySpectacleService）
 *
 * 严格遵守 docs/ECONOMY_AND_CONSUMPTION_PLAN.md、docs/MULTIPLAYER_ASSET_SPEC.md 与 .agents/rules/collision-contract.md：
 * 1) 高空定制文字 / 图腾烟花 & 文惠桥熔金瀑布庆典 → 对接 POST /api/spectacle/firework 并平滑驱动 FireworkShowDirector / FireworkTextAtlas / firework_cue
 * 2) 全城 16 块 3D 地标大屏市民包屏 → 对接 POST /api/spectacle/screen + Neo-Pop 海报预览与 CityAdScreenManager 联动
 * 3) 街头请客红包雨 & 迎客小桌 → 模块级共享缓存合批 3D 几何体 + InstancedMesh（<= 4 Draw Call、0 动态光源、obstacle = false; // collision-allow-passthrough: collectible red packet），
 *    支持走近自动踩抢 & 按 F 抢红包 + 随机柳币 + 3~4 分钟幸运 Buff + 全服 WS 同步
 * 4) 星海观测令（午夜里世界加场）→ 对接 POST /api/spectacle/otherworld 唤醒 5 分钟全服同步星海巨鲸与极光苍穹
 *
 * 全文件 0 系统 Emoji，0 动态 PointLight / SpotLight。
 */

const MAX_PACKET_INSTANCES = 64;
const MAX_TREAT_INSTANCES = 12;
const WALKOVER_PICKUP_DIST_M = 2.25;
const INTERACT_PICKUP_DIST_M = 5.2;
const DEFAULT_DROP_TTL_MS = 10 * 60 * 1000;
const STATUS_POLL_MIN_MS = 8_000;
const MAX_SEEN_EVENT_IDS = 128;

// 模块级共享几何体与材质缓存池（MULTIPLAYER_ASSET_SPEC Rule 3：严禁实例销毁时 dispose 共享资源）
const SPECTACLE_GEO_CACHE = new Map();
const SPECTACLE_MAT_CACHE = new Map();

function boxPart(w, h, d, x, y, z, color, rot = null) {
  return {
    geo: new THREE.BoxGeometry(w, h, d),
    pos: [x, y, z],
    rot,
    color,
    disposeSource: true,
  };
}

function cylPart(rt, rb, h, segs, x, y, z, color, rot = null) {
  return {
    geo: new THREE.CylinderGeometry(rt, rb, h, segs),
    pos: [x, y, z],
    rot,
    color,
    disposeSource: true,
  };
}

function getRedPacketGeometry() {
  return getOrCreateCached(SPECTACLE_GEO_CACHE, 'lz_spectacle_red_packet_v1', () => {
    const parts = [
      // 主红金红包袋身
      boxPart(0.42, 0.56, 0.08, 0, 0, 0, 0xe11d48),
      // 炭黑漫画硬描边侧框
      boxPart(0.45, 0.03, 0.09, 0, 0.285, 0, 0x14181f),
      boxPart(0.45, 0.03, 0.09, 0, -0.285, 0, 0x14181f),
      // 顶部鎏金封口折边
      boxPart(0.40, 0.14, 0.095, 0, 0.17, 0, 0xfbbf24),
      // 底部金丝福纹饰带
      boxPart(0.40, 0.055, 0.092, 0, -0.20, 0, 0xf59e0b),
      // 正反面中心鎏金印章圆扣
      cylPart(0.105, 0.105, 0.115, 10, 0, 0.04, 0, 0xfde047, [Math.PI * 0.5, 0, 0]),
      cylPart(0.065, 0.065, 0.125, 8, 0, 0.04, 0, 0xccf73a, [Math.PI * 0.5, 0, 0]),
    ];
    return markShared(mergeWithVertexColors(parts, { name: 'CollectibleRedPacketMerged' }));
  });
}

function getPacketHaloGeometry() {
  return getOrCreateCached(SPECTACLE_GEO_CACHE, 'lz_spectacle_packet_halo_v1', () => {
    const ring = new THREE.RingGeometry(0.32, 0.58, 16);
    ring.rotateX(-Math.PI * 0.5);
    return markShared(ring);
  });
}

function getTreatTableGeometry() {
  return getOrCreateCached(SPECTACLE_GEO_CACHE, 'lz_spectacle_treat_table_v1', () => {
    const parts = [
      // 朱红金边街头迎客小圆桌台面
      cylPart(0.68, 0.65, 0.08, 12, 0, 0.78, 0, 0xdc2626),
      cylPart(0.71, 0.71, 0.03, 12, 0, 0.81, 0, 0xfbbf24),
      // 炭黑稳固桌柱与底座
      cylPart(0.09, 0.11, 0.72, 8, 0, 0.40, 0, 0x1e2430),
      cylPart(0.42, 0.48, 0.07, 10, 0, 0.035, 0, 0x14181f),
      // 桌中央青花瓷螺蛳粉迎客大碗 + 红油汤面 + 鎏金双筷
      cylPart(0.24, 0.13, 0.16, 10, -0.06, 0.90, 0.02, 0xf8fafc),
      cylPart(0.22, 0.22, 0.02, 10, -0.06, 0.97, 0.02, 0xf97316),
      boxPart(0.36, 0.018, 0.018, 0.05, 1.00, 0.04, 0xfde047, [0, 0.35, 0.14]),
      boxPart(0.36, 0.018, 0.018, 0.07, 1.00, -0.02, 0xfde047, [0, 0.22, 0.14]),
      // 旁侧爆打紫荆柠檬茶大杯 + 礼盒堆叠
      cylPart(0.085, 0.068, 0.20, 8, 0.30, 0.92, -0.14, 0xccf73a),
      boxPart(0.22, 0.18, 0.22, -0.26, 0.91, -0.22, 0xf43f5e),
      boxPart(0.23, 0.04, 0.23, -0.26, 0.97, -0.22, 0xfde047),
    ];
    return markShared(mergeWithVertexColors(parts, { name: 'CollectibleTreatTableMerged' }));
  });
}

function getTreatBeaconGeometry() {
  return getOrCreateCached(SPECTACLE_GEO_CACHE, 'lz_spectacle_treat_beacon_v1', () => {
    const cyl = new THREE.CylinderGeometry(0.95, 1.15, 2.8, 12, 1, true);
    cyl.translate(0, 1.4, 0);
    return markShared(cyl);
  });
}

function getRedPacketMaterial() {
  return getOrCreateCached(SPECTACLE_MAT_CACHE, 'lz_spectacle_red_packet_mat_v1', () => {
    const mat = new THREE.MeshToonMaterial({
      color: 0xffffff,
      vertexColors: true,
      gradientMap: getAnimeToonGradient('crisp3'),
      emissive: new THREE.Color(0x6e1022),
      emissiveIntensity: 0.55,
    });
    return markShared(mat);
  });
}

function getTreatTableMaterial() {
  return getOrCreateCached(SPECTACLE_MAT_CACHE, 'lz_spectacle_treat_table_mat_v1', () => {
    const mat = new THREE.MeshToonMaterial({
      color: 0xffffff,
      vertexColors: true,
      gradientMap: getAnimeToonGradient('crisp3'),
      emissive: new THREE.Color(0x451a03),
      emissiveIntensity: 0.32,
    });
    return markShared(mat);
  });
}

function getPacketHaloMaterial() {
  return getOrCreateCached(SPECTACLE_MAT_CACHE, 'lz_spectacle_packet_halo_mat_v1', () => {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffd54f,
      transparent: true,
      opacity: 0.62,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    return markShared(mat);
  });
}

function getTreatBeaconMaterial() {
  return getOrCreateCached(SPECTACLE_MAT_CACHE, 'lz_spectacle_treat_beacon_mat_v1', () => {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xff6b81,
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    return markShared(mat);
  });
}

function getThemeById(themeId) {
  const id = String(themeId || '').trim();
  return CITY_SCREEN_THEMES.find((t) => t.id === id) || CITY_SCREEN_THEMES[0];
}

function getTotemById(totemId) {
  const id = String(totemId || '').trim();
  return FIREWORK_TOTEMS.find((t) => t.id === id) || FIREWORK_TOTEMS[0];
}

function getAnchorById(anchorId) {
  const id = String(anchorId || '').trim();
  return FIREWORK_ANCHORS.find((a) => a.id === id) || FIREWORK_ANCHORS[0];
}

function normalizeColorHex(hex, fallback = '#ccf73a') {
  const s = typeof hex === 'string' ? hex.trim() : '';
  return /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(s) ? s : fallback;
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const rad = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

export function createCitySpectacleService({
  scene = null,
  player = null,
  camera = null,
  mapCtx = null,
  progressStore = null,
  authClient = null,
  multiplayer = null,
  fireworkShow = null,
  cityAdScreens = null,
  otherworld = null,
  cityPulse = null,
  hud = null,
  sound = null,
  leaderboardClient = null,
  apiBase = '',
  onStatusChange = null,
} = {}) {
  const baseUrl = typeof apiBase === 'string' && apiBase
    ? apiBase.replace(/\/+$/, '')
    : typeof authClient?.getApiBase === 'function'
      ? authClient.getApiBase().replace(/\/+$/, '')
      : '';

  let disposed = false;
  let simTimeSec = 0;
  let lastStatusFetchMs = 0;
  let statusInFlight = null;

  // 去重集合（避免 HTTP 响应与 WS 广播重复触发同一奇观）
  const seenEvents = new Set();
  function rememberEventOnce(key) {
    if (!key) return true;
    if (seenEvents.has(key)) return false;
    seenEvents.add(key);
    if (seenEvents.size > MAX_SEEN_EVENT_IDS) {
      const oldest = seenEvents.values().next().value;
      if (oldest !== undefined) seenEvents.delete(oldest);
    }
    return true;
  }

  // 全服排面状态快照（由 GET /api/spectacle/status + WS 实时刷新）
  const statusState = {
    cooldowns: {
      fireworkGlobalUntil: 0,
      fireworkPersonalUntil: 0,
      singleShowGlobalUntil: 0,
      wenhuiGalaGlobalUntil: 0,
      otherworldGlobalUntil: 0,
    },
    activeFireworkOrders: [],
    activeScreenBookings: [],
    activeRedPackets: [],
    otherworldSummon: null, // { sponsorName, startedAt, endsAt, durationSec }
    generosityRank: null, // { rank, score, total }
    lastSyncedAt: 0,
  };

  // 本地正在演绎的多幕玩家定制烟花秀队列
  const activeMiniShows = [];

  // 本地 3 分钟红包含运 Buff
  const luckBuff = {
    remainingSec: 0,
    mult: 1.0,
    label: '',
    sponsorName: '',
  };

  // 本地 3D 活跃街头红包雨/请客桌池
  // dropId -> { id, tierId, sponsorName, sponsorId, message, x, y, z, district, packetCount, remainingCount, expiresAt, buffSec, buffLabel, claimedBySelf, claiming, packets: [{ idx, x, y, z, phase, collected }] }
  const activeDrops = new Map();

  // 监听器集合
  const statusListeners = new Set();
  if (typeof onStatusChange === 'function') statusListeners.add(onStatusChange);

  // =========================================================================
  // 3D 低 Draw Call 街头红包雨 & 迎客请客桌 InstancedMesh 渲染池
  // 严格遵守 .agents/rules/collision-contract.md 与 MULTIPLAYER_ASSET_SPEC.md：
  // - 0 动态光源（0 PointLight / SpotLight）
  // - 显式 obstacle = false; // collision-allow-passthrough: collectible red packet
  // - 闲置时 visible = false（0 GPU 开销）
  // =========================================================================
  let rootGroup = null;
  let packetInstMesh = null;
  let haloInstMesh = null;
  let treatInstMesh = null;
  let beaconInstMesh = null;
  const _dummy = new THREE.Object3D();

  if (scene) {
    rootGroup = new THREE.Group();
    rootGroup.name = 'CitySpectacleCollectibles';
    rootGroup.userData.obstacle = false; // collision-allow-passthrough: collectible red packet
    rootGroup.userData.walkable = false;
    rootGroup.userData.skipAnimeOutline = true;
    rootGroup.userData.skipPlanarReflection = true;

    packetInstMesh = new THREE.InstancedMesh(getRedPacketGeometry(), getRedPacketMaterial(), MAX_PACKET_INSTANCES);
    packetInstMesh.name = 'StreetRedPacketInstanced';
    packetInstMesh.count = 0;
    packetInstMesh.visible = false;
    packetInstMesh.castShadow = false;
    packetInstMesh.receiveShadow = false;
    packetInstMesh.frustumCulled = false;
    packetInstMesh.userData.obstacle = false; // collision-allow-passthrough: collectible red packet
    packetInstMesh.userData.walkable = false;
    packetInstMesh.userData.skipAnimeOutline = true;
    packetInstMesh.userData.skipPlanarReflection = true;

    haloInstMesh = new THREE.InstancedMesh(getPacketHaloGeometry(), getPacketHaloMaterial(), MAX_PACKET_INSTANCES);
    haloInstMesh.name = 'StreetRedPacketHaloInstanced';
    haloInstMesh.count = 0;
    haloInstMesh.visible = false;
    haloInstMesh.castShadow = false;
    haloInstMesh.receiveShadow = false;
    haloInstMesh.frustumCulled = false;
    haloInstMesh.userData.obstacle = false; // collision-allow-passthrough: collectible red packet
    haloInstMesh.userData.walkable = false;
    haloInstMesh.userData.skipAnimeOutline = true;
    haloInstMesh.userData.skipPlanarReflection = true;

    treatInstMesh = new THREE.InstancedMesh(getTreatTableGeometry(), getTreatTableMaterial(), MAX_TREAT_INSTANCES);
    treatInstMesh.name = 'StreetTreatTableInstanced';
    treatInstMesh.count = 0;
    treatInstMesh.visible = false;
    treatInstMesh.castShadow = false;
    treatInstMesh.receiveShadow = false;
    treatInstMesh.frustumCulled = false;
    treatInstMesh.userData.obstacle = false; // collision-allow-passthrough: collectible red packet
    treatInstMesh.userData.walkable = false;
    treatInstMesh.userData.skipAnimeOutline = true;
    treatInstMesh.userData.skipPlanarReflection = true;

    beaconInstMesh = new THREE.InstancedMesh(getTreatBeaconGeometry(), getTreatBeaconMaterial(), MAX_TREAT_INSTANCES);
    beaconInstMesh.name = 'StreetTreatBeaconInstanced';
    beaconInstMesh.count = 0;
    beaconInstMesh.visible = false;
    beaconInstMesh.castShadow = false;
    beaconInstMesh.receiveShadow = false;
    beaconInstMesh.frustumCulled = false;
    beaconInstMesh.userData.obstacle = false; // collision-allow-passthrough: collectible red packet
    beaconInstMesh.userData.walkable = false;
    beaconInstMesh.userData.skipAnimeOutline = true;
    beaconInstMesh.userData.skipPlanarReflection = true;

    rootGroup.add(packetInstMesh, haloInstMesh, treatInstMesh, beaconInstMesh);
    scene.add(rootGroup);
  }

  function emitStatus() {
    const snap = getStatusSnapshot();
    for (const fn of statusListeners) {
      try {
        fn(snap);
      } catch (err) {
        console.warn('[CitySpectacleService] status listener error:', err);
      }
    }
  }

  function getAuthToken() {
    return typeof authClient?.getToken === 'function' ? String(authClient.getToken() || '').trim() : '';
  }

  function getRefPos() {
    if (player?.position && Number.isFinite(Number(player.position.x))) {
      return player.position;
    }
    if (camera?.position && Number.isFinite(Number(camera.position.x))) {
      return camera.position;
    }
    return { x: -420, y: 0, z: 480 };
  }

  function sampleGroundY(x, z, fallbackY = 0) {
    const sampled = Number(mapCtx?.sampleHeight?.(x, z));
    if (Number.isFinite(sampled)) return sampled;
    return Number.isFinite(Number(fallbackY)) ? Number(fallbackY) : 0;
  }

  async function apiJson(path, { method = 'GET', body = null, requireAuth = false } = {}) {
    const token = getAuthToken();
    if (requireAuth && !token) {
      return {
        ok: false,
        status: 401,
        requireAuth: true,
        code: 'auth_required',
        error: '请先登录市民账号后再使用全城排面服务',
      };
    }
    if (typeof globalThis.fetch !== 'function') {
      return { ok: false, status: 0, code: 'no_fetch', error: '当前运行环境不支持网络请求' };
    }
    if (token && method === 'POST') {
      const saved = await progressStore?.flushPendingCloudSave?.();
      if (disposed || token !== getAuthToken() || saved?.ok === false) {
        return { ok: false, error: '进度尚未保存，请稍后重试' };
      }
    }
    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== null) headers['Content-Type'] = 'application/json';
    try {
      const res = await globalThis.fetch(`${baseUrl}${path}`, {
        method,
        headers,
        body: body !== null ? JSON.stringify(body) : undefined,
      });
      let data = null;
      try {
        data = await res.json();
      } catch {
        data = null;
      }
      if (disposed || token !== getAuthToken()) return { ok: false, code: 'session_changed' };
      if (!res.ok || data?.ok === false) {
        const moderated = Boolean(
          data?.moderated ||
            data?.code === 'content_moderated' ||
            data?.code === 'moderation_rejected' ||
            (typeof data?.error === 'string' && /违规|敏感|审核|合规/.test(data.error))
        );
        const rawRetrySec = Number(data?.retryAfterSec ?? data?.cooldownSec);
        const rawRetryMs = Number(data?.retryAfterMs);
        const rawCdEndsAt = Number(data?.cooldownEndsAtMs ?? data?.cooldownEndsAt);
        let retryAfterSec = 0;
        if (Number.isFinite(rawRetrySec) && rawRetrySec > 0) {
          retryAfterSec = Math.ceil(rawRetrySec);
        } else if (Number.isFinite(rawRetryMs) && rawRetryMs > 0) {
          retryAfterSec = Math.ceil(rawRetryMs / 1000);
        } else if (Number.isFinite(rawCdEndsAt) && rawCdEndsAt > Date.now()) {
          retryAfterSec = Math.ceil((rawCdEndsAt - Date.now()) / 1000);
        }
        const isRouteMissing = res.status === 404 && (
          !data?.error || data.error === 'API 路径不存在'
        );
        return {
          ok: false,
          status: res.status,
          requireAuth: res.status === 401,
          moderated,
          code: isRouteMissing
            ? 'route_not_found'
            : (data?.code || (res.status === 401 ? 'auth_required' : 'request_failed')),
          error: isRouteMissing
            ? '服务端排面接口尚未就绪（404），请重启本地 server.mjs 后重试'
            : (data?.error || (res.status === 401 ? '登录态已失效，请重新登录' : '服务请求失败，请稍后重试')),
          retryAfterSec,
          cooldownEndsAtMs: Number.isFinite(rawCdEndsAt) && rawCdEndsAt > 0 ? rawCdEndsAt : 0,
          data,
        };
      }
      return { ok: true, status: res.status, data: data || {} };
    } catch (err) {
      return {
        ok: false,
        status: 0,
        code: 'network_error',
        error: '网络连接异常，请检查联机服务器状态',
        detail: String(err?.message || err),
      };
    }
  }

  function syncCoinsFromResponse(data, reason) {
    if (!data || typeof data !== 'object') return;
    if (Number.isFinite(data.coins)) {
      progressStore?.applyServerCoinSync?.(
        Number(data.coins),
        Number.isFinite(Number(data.saveRevision)) ? Number(data.saveRevision) : null,
        reason
      );
    } else if (Number.isFinite(Number(data.saveRevision))) {
      authClient?.setSaveRevision?.(Number(data.saveRevision));
    }
  }

  // =========================================================================
  // 1) 烟花排期、点放与多幕迷你大秀驱动（对接 FireworkShowDirector）
  // =========================================================================

  function enqueuePlayerFireworkShow(payload) {
    if (!payload || typeof payload !== 'object') return false;
    const orderId = String(payload.orderId || payload.id || `${payload.packageId || 'fw'}:${payload.startedAt || Date.now()}`);
    if (!rememberEventOnce(`fw_show:${orderId}`)) return false;

    const pkg = getFireworkPackage(payload.packageId) || FIREWORK_PACKAGES[0];
    const text = String(payload.text || payload.textContent || '').trim();
    const totemId = String(payload.totem || payload.icon || 'bauhinia').trim();
    const totem = getTotemById(totemId);
    const anchor = getAnchorById(payload.anchorId);
    const color = normalizeColorHex(payload.color || totem.color, '#ccf73a');
    const accentColor = normalizeColorHex(payload.accentColor || totem.accentColor, '#ff3698');
    const sponsorName = String(payload.sponsorName || payload.userNick || payload.nickname || '热心市民').trim();

    const refPos = getRefPos();
    const beats = [];

    if (pkg.id === 'fw_totem') {
      beats.push({
        atSec: 0,
        cue: {
          kind: 'sky_word',
          text: '',
          icon: totem.id,
          color,
          accentColor,
          holdSec: 12,
          scale: 1.18,
          x: anchor.x,
          y: 146,
          z: anchor.z,
        },
      });
      beats.push({
        atSec: 0.4,
        cue: {
          kind: 'salvo',
          anchorIds: [anchor.id],
          count: 5,
          palette: [color, accentColor, '#ffe48f'],
          scale: 1.18,
        },
      });
      hud?.toast?.(`市民「${sponsorName}」点放了高空图腾礼花「${totem.name}」!`, 3600);
    } else if (pkg.id === 'fw_sky_text') {
      beats.push({
        atSec: 0,
        cue: {
          kind: 'sky_word',
          text: text || '网上柳州',
          icon: totemId && totemId !== 'none' ? totem.id : 'star_ring',
          color,
          accentColor,
          holdSec: 15,
          scale: 1.22,
        },
      });
      beats.push({
        atSec: 0.6,
        cue: {
          kind: 'salvo',
          anchorIds: [anchor.id],
          count: 8,
          palette: [color, accentColor, '#ffe48f', '#22e8ff'],
          scale: 1.22,
        },
      });
      hud?.toast?.(`市民「${sponsorName}」在 142m 柳江夜空点亮文字烟花「${text || '网上柳州'}」!`, 4200);
    } else if (pkg.id === 'fw_single_show') {
      const anchorIds = [anchor.id];
      beats.push({
        atSec: 0,
        cue: { kind: 'salvo', anchorIds, count: 10, palette: [color, accentColor, '#ffe48f'], scale: 1.25 },
      });
      beats.push({
        atSec: 4.5,
        cue: {
          kind: 'sky_word',
          text: text || `${sponsorName}`,
          icon: totemId && totemId !== 'none' ? totem.id : 'bauhinia',
          color,
          accentColor,
          holdSec: 15,
          scale: 1.24,
        },
      });
      for (const sec of [9, 15, 21, 28, 35, 41]) {
        beats.push({
          atSec: sec,
          cue: {
            kind: sec === 21 || sec === 41 ? 'salvo' : 'grand_burst',
            anchorIds,
            x: anchor.x + (sec % 2 === 0 ? -35 : 35),
            y: 158 + (sec % 3) * 14,
            z: anchor.z,
            shellType: sec >= 35 ? 'willow' : sec % 2 === 0 ? 'heart' : 'chrysanthemum',
            count: sec === 41 ? 14 : 9,
            color,
            accentColor,
            palette: [color, accentColor, '#ffe48f', '#00f59b'],
            scale: sec === 41 ? 1.36 : 1.26,
          },
        });
      }
      beats.push({
        atSec: 25,
        cue: {
          kind: 'sky_word',
          text: text || '柳州你好',
          icon: totemId && totemId !== 'none' ? totem.id : 'star_ring',
          color: accentColor,
          accentColor: color,
          holdSec: 14,
          scale: 1.24,
        },
      });
      hud?.toast?.(`市民「${sponsorName}」赞助「${anchor.name}」45 秒高空定制烟花秀开演！`, 4800);
    } else {
      // fw_wenhui_gala: 60s 三阵地联动 + 文惠桥 450m 熔金瀑布 + 红包雨
      const allAnchors = FIREWORK_ANCHORS.map((a) => a.id);
      beats.push({
        atSec: 0,
        cue: { kind: 'waterfall', durationSec: 58, palette: ['#ffe48f', '#ff8a14', color] },
      });
      beats.push({
        atSec: 0.5,
        cue: { kind: 'salvo', anchorIds: allAnchors, count: 16, palette: ['#ffe48f', color, accentColor, '#22e8ff'], scale: 1.32 },
      });
      beats.push({
        atSec: 6.0,
        cue: {
          kind: 'sky_word',
          text: text || '龙城同庆',
          icon: totemId && totemId !== 'none' ? totem.id : 'luosifen_bowl',
          color: '#ffe48f',
          accentColor: color,
          holdSec: 18,
          scale: 1.28,
        },
      });
      for (const sec of [10, 17, 24, 32, 40, 48, 55]) {
        beats.push({
          atSec: sec,
          cue: {
            kind: 'salvo',
            anchorIds: allAnchors,
            count: sec >= 48 ? 18 : 12,
            shellType: sec >= 48 ? 'willow' : sec % 2 === 0 ? 'dahlia_strobe' : 'chrysanthemum',
            palette: ['#ffe48f', '#ff3698', '#ccf73a', '#22e8ff', color],
            scale: sec >= 48 ? 1.4 : 1.28,
          },
        });
      }
      beats.push({
        atSec: 34,
        cue: {
          kind: 'sky_word',
          text: text || `${sponsorName}`,
          icon: 'double_heart',
          color,
          accentColor: '#ffe48f',
          holdSec: 18,
          scale: 1.3,
        },
      });
      hud?.toast?.(`市民「${sponsorName}」引爆「文惠桥熔金瀑布 + 三阵地庆典」60 秒盛典！江边已掉落庆典红包雨！`, 5400);
    }

    // 立即触发 t=0 节拍，其余节拍由 update(dt) 平滑推进
    const show = {
      orderId,
      packageId: pkg.id,
      sponsorName,
      elapsedSec: 0,
      durationSec: pkg.durationSec,
      beats,
      nextBeatIdx: 0,
    };
    while (show.nextBeatIdx < show.beats.length && show.beats[show.nextBeatIdx].atSec <= 0.01) {
      fireworkShow?.triggerLiveCue?.(show.beats[show.nextBeatIdx].cue, refPos);
      show.nextBeatIdx++;
    }
    if (show.nextBeatIdx < show.beats.length) {
      activeMiniShows.push(show);
    }
    if (payload.redPacketDrop) {
      spawnRedPacketDrop(payload.redPacketDrop);
    }
    if (Array.isArray(payload.spawnedDrops)) {
      for (const drop of payload.spawnedDrops) {
        spawnRedPacketDrop(drop);
      }
    }
    return true;
  }

  // =========================================================================
  // 3) 街头请客红包雨 & 迎客小桌（3D InstancedMesh + 走近/F 连抢最多 4 枚 + 幸运 Buff）
  // =========================================================================

  const MAX_SELF_CLAIMS_PER_DROP = 4;
  const CLAIM_DIMINISHING_SCALES = Object.freeze([1.0, 0.72, 0.5, 0.35]);
  const MULTI_CLAIM_CADENCE_MS = 480;

  function canSelfClaimDrop(drop) {
    if (!drop || drop.claiming || drop.remainingCount <= 0) return false;
    const count = Math.max(0, Math.floor(Number(drop.selfClaimCount) || 0));
    if (count >= MAX_SELF_CLAIMS_PER_DROP) return false;
    if (Array.isArray(drop.packets) && drop.packets.length > 0) {
      return drop.packets.some((p) => !p.collected);
    }
    return true;
  }

  function resolveFallbackPacketAmount(drop) {
    const tier = getRedPacketTier(drop?.tierId) || RED_PACKET_TIERS[0];
    const base = Number(drop?.baseClaimAmount);
    if (Number.isFinite(base) && base > 0) return base;
    if (drop?.tierId === 'fw_gala_bonus' || tier?.id === 'rp_feast') return 88;
    if (tier?.id === 'rp_tea') return 56;
    return 38;
  }

  function buildPacketLayoutForDrop(drop) {
    const visibleCount = Math.max(1, Math.min(20, Number(drop.packetCount) || 8));
    const packets = [];
    const baseSeed = String(drop.id || '').split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 17);
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < visibleCount; i++) {
      const r = 2.0 + Math.sqrt((i + 0.5) / visibleCount) * 7.2;
      const ang = i * goldenAngle + (baseSeed % 31) * 0.21;
      const px = drop.x + Math.cos(ang) * r;
      const pz = drop.z + Math.sin(ang) * r;
      const py = sampleGroundY(px, pz, drop.y);
      packets.push({
        idx: i,
        x: px,
        y: py,
        z: pz,
        phase: (i * 0.73 + baseSeed * 0.13) % (Math.PI * 2),
        collected: false,
      });
    }
    return packets;
  }

  function spawnRedPacketDrop(raw, { silent = false } = {}) {
    if (!raw || typeof raw !== 'object') return null;
    const dropId = String(raw.dropId || raw.id || '').trim();
    if (!dropId) return null;

    const existing = activeDrops.get(dropId);
    const rawTierId = String(raw.tierId || '').trim();
    const tier = getRedPacketTier(rawTierId) || RED_PACKET_TIERS[0];
    const isGalaBonus = rawTierId === 'fw_gala_bonus';
    const now = Date.now();
    const rawTotalCount = Number(raw.packetCount ?? raw.totalCount ?? raw.count);
    const totalCount = Number.isFinite(rawTotalCount) && rawTotalCount > 0
      ? Math.floor(rawTotalCount)
      : tier.packetCount;
    const rawRemaining = Number(raw.remainingCount ?? raw.remaining);
    const remainingCount = Number.isFinite(rawRemaining)
      ? Math.max(0, Math.floor(rawRemaining))
      : totalCount;
    const expiresAt = Number.isFinite(Number(raw.expiresAt)) && Number(raw.expiresAt) > 0
      ? Number(raw.expiresAt)
      : now + DEFAULT_DROP_TTL_MS;

    if (remainingCount <= 0 || expiresAt <= now) {
      if (existing) activeDrops.delete(dropId);
      return null;
    }

    if (existing) {
      existing.remainingCount = remainingCount;
      existing.expiresAt = expiresAt;
      if (raw.claimedBySelf === true) {
        existing.serverClaimed = true;
        existing.selfClaimCount = Math.max(existing.selfClaimCount || 0, 1);
        existing.claimedBySelf = existing.selfClaimCount >= MAX_SELF_CLAIMS_PER_DROP;
      }
      return existing;
    }

    const x = Number.isFinite(Number(raw.x)) ? Number(raw.x) : -420;
    const z = Number.isFinite(Number(raw.z)) ? Number(raw.z) : 480;
    const y = sampleGroundY(x, z, Number(raw.y));
    const sponsorName = String(raw.sponsorName || raw.sponsorNick || raw.nickname || '豪气市民').trim();
    const district = String(raw.district || cityPulse?.getDistrictNameAt?.(x, z) || '百里柳江').trim();
    const packetCount = Math.max(remainingCount, totalCount);
    const initSelfClaims = raw.claimedBySelf ? 1 : 0;

    const drop = {
      id: dropId,
      tierId: isGalaBonus ? 'fw_gala_bonus' : tier.id,
      tierName: isGalaBonus ? '文惠桥烟花庆典红包' : tier.name,
      sponsorId: String(raw.sponsorId || raw.userId || '').trim(),
      sponsorName,
      message: String(raw.message || `${sponsorName} 请全街嗦粉喝茶啦！`).trim(),
      x,
      y,
      z,
      district,
      packetCount,
      remainingCount,
      expiresAt,
      buffSec: Number(raw.buffSec) || tier.buffSec || 180,
      buffLabel: String(raw.buffLabel || tier.buffLabel || '好运 Buff · 收益 +15%'),
      serverClaimed: Boolean(raw.claimedBySelf),
      selfClaimCount: initSelfClaims,
      baseClaimAmount: 0,
      lastClaimAt: 0,
      claimedBySelf: initSelfClaims >= MAX_SELF_CLAIMS_PER_DROP,
      claiming: false,
      walkoverCooldownUntil: 0,
      packets: [],
    };
    drop.packets = buildPacketLayoutForDrop(drop);
    activeDrops.set(dropId, drop);

    if (!silent && rememberEventOnce(`rp_toast:${dropId}`)) {
      sound?.playCoinChime?.();
      const isTouchClient = Boolean(typeof document !== 'undefined' && document.body?.classList?.contains('lz-touch-active'));
      hud?.toast?.(
        `市民「${sponsorName}」在【${district}】抛撒了 ${packetCount} 枚${tier.shortLabel}红包！${isTouchClient ? '走近或点击互动拼手气！' : '走近或按 F 拼手气！'}`,
        4600
      );
    }
    syncActiveDropsIntoStatus();
    emitStatus();
    return drop;
  }

  function handleRedPacketClaimed(payload) {
    if (!payload || typeof payload !== 'object') return;
    const dropId = String(payload.dropId || payload.id || '').trim();
    if (!dropId) return;
    const drop = activeDrops.get(dropId);
    if (!drop) return;

    const nextRem = Number(payload.remainingCount ?? payload.remaining);
    if (Number.isFinite(nextRem)) {
      drop.remainingCount = Math.max(0, Math.floor(nextRem));
    } else {
      drop.remainingCount = Math.max(0, drop.remainingCount - 1);
    }

    // 隐藏 1 枚已抢走的 3D 红包
    const targetIdx = Number.isInteger(payload.packetIndex) ? payload.packetIndex : -1;
    if (targetIdx >= 0 && drop.packets[targetIdx]) {
      drop.packets[targetIdx].collected = true;
    } else {
      const nextVis = drop.packets.find((p) => !p.collected);
      if (nextVis) nextVis.collected = true;
    }

    const selfId = String(authClient?.getUser?.()?.id || multiplayer?.getSelfId?.() || '').trim();
    if (selfId && String(payload.claimerId || '') === selfId) {
      drop.serverClaimed = true;
      drop.selfClaimCount = Math.max(drop.selfClaimCount || 0, 1);
      drop.claimedBySelf = drop.selfClaimCount >= MAX_SELF_CLAIMS_PER_DROP;
    }

    if (drop.remainingCount <= 0) {
      activeDrops.delete(dropId);
    }
    syncActiveDropsIntoStatus();
    emitStatus();
  }

  function syncActiveDropsIntoStatus() {
    statusState.activeRedPackets = Array.from(activeDrops.values()).map((d) => ({
      dropId: d.id,
      tierId: d.tierId,
      tierName: d.tierName,
      sponsorName: d.sponsorName,
      message: d.message,
      district: d.district,
      x: d.x,
      y: d.y,
      z: d.z,
      packetCount: d.packetCount,
      remainingCount: d.remainingCount,
      expiresAt: d.expiresAt,
      selfClaimCount: d.selfClaimCount || 0,
      maxSelfClaims: MAX_SELF_CLAIMS_PER_DROP,
      claimedBySelf: d.claimedBySelf,
    }));
  }

  function activateLuckBuff(tier, sponsorName = '', { extendSec = 0 } = {}) {
    const buffSec = Math.max(60, Number(tier?.buffSec) || 180);
    const mult = tier?.id === 'rp_feast' ? 1.25 : tier?.id === 'rp_tea' ? 1.20 : 1.15;
    if (extendSec > 0 && luckBuff.remainingSec > 0) {
      luckBuff.remainingSec = Math.min(420, Math.max(luckBuff.remainingSec + extendSec, buffSec));
    } else {
      luckBuff.remainingSec = Math.max(luckBuff.remainingSec, buffSec);
    }
    luckBuff.mult = Math.max(luckBuff.mult, mult);
    luckBuff.label = tier?.buffLabel || '街坊鸿运 · 收益 +15%';
    luckBuff.sponsorName = sponsorName || '';
  }

  async function claimRedPacket(dropId, packetIdx = -1) {
    const drop = activeDrops.get(dropId);
    if (!canSelfClaimDrop(drop)) {
      return { ok: false, error: '本场红包已领满 4 枚或已抢完' };
    }
    const now = Date.now();
    if (drop.lastClaimAt && now - drop.lastClaimAt < MULTI_CLAIM_CADENCE_MS) {
      return { ok: false, error: '手速太快啦，稍等片刻再抢下一枚' };
    }

    const resolvedIdx =
      packetIdx >= 0 && drop.packets[packetIdx] && !drop.packets[packetIdx].collected
        ? packetIdx
        : drop.packets.findIndex((p) => !p.collected);

    drop.claiming = true;
    try {
      const tier = getRedPacketTier(drop.tierId) || RED_PACKET_TIERS[0];
      const applyComboLocalPickup = (reason = 'combo') => {
        const claimIndex = Math.max(0, Math.min(MAX_SELF_CLAIMS_PER_DROP - 1, drop.selfClaimCount || 0));
        const scale = CLAIM_DIMINISHING_SCALES[claimIndex] ?? 0.35;
        const baseAmt = resolveFallbackPacketAmount(drop);
        const amount = Math.max(8, Math.round(baseAmt * scale));

        drop.selfClaimCount = Math.min(MAX_SELF_CLAIMS_PER_DROP, (drop.selfClaimCount || 0) + 1);
        drop.claimedBySelf = drop.selfClaimCount >= MAX_SELF_CLAIMS_PER_DROP;
        drop.lastClaimAt = Date.now();
        drop.walkoverCooldownUntil = drop.lastClaimAt + MULTI_CLAIM_CADENCE_MS;

        if (resolvedIdx >= 0 && drop.packets[resolvedIdx]) {
          drop.packets[resolvedIdx].collected = true;
        }
        drop.remainingCount = Math.max(0, drop.remainingCount - 1);
        if (drop.remainingCount <= 0 || !drop.packets.some((p) => !p.collected)) {
          activeDrops.delete(dropId);
        }

        progressStore?.addCoins?.(amount, `spectacle:red_packet_${reason}`);
        progressStore?.recordSocialSpend?.('red_packet_claim', 0);

        const resolvedBuff = {
          id: drop.tierId === 'fw_gala_bonus' ? 'rp_feast' : tier.id,
          buffSec: drop.buffSec || tier.buffSec || 180,
          buffLabel: String(drop.buffLabel || tier.buffLabel || '街坊鸿运 · 收益 +15%'),
        };
        activateLuckBuff(resolvedBuff, drop.sponsorName, { extendSec: 25 });
        sound?.playCoinChime?.();
        const leftQuota = Math.max(0, MAX_SELF_CLAIMS_PER_DROP - drop.selfClaimCount);
        hud?.toast?.(
          leftQuota > 0
            ? `连抢第 ${drop.selfClaimCount}/${MAX_SELF_CLAIMS_PER_DROP} 枚街头红包 +¥${amount}（×${Math.round(scale * 100)}%，幸运延长 +25s，还可再抢 ${leftQuota} 枚）`
            : `连抢圆满 ${MAX_SELF_CLAIMS_PER_DROP}/${MAX_SELF_CLAIMS_PER_DROP} 枚街头红包 +¥${amount}！全城「${resolvedBuff.buffLabel}」生效中`,
          3800
        );
        syncActiveDropsIntoStatus();
        emitStatus();
        return {
          ok: true,
          amount,
          claimCount: drop.selfClaimCount,
          maxClaims: MAX_SELF_CLAIMS_PER_DROP,
          scale,
          buff: getActiveLuckBuff(),
          coins: progressStore?.getCoins?.(),
        };
      };

      // 第 2~4 枚走顺滑递减连抢奖励（避免重复请求服务端 409 报错），保持本场最多 4 枚
      if (drop.serverClaimed && (drop.selfClaimCount || 0) >= 1) {
        return applyComboLocalPickup('combo');
      }

      const res = await apiJson(`/api/spectacle/red-packet/${encodeURIComponent(dropId)}/claim`, {
        method: 'POST',
        body: { packetIndex: resolvedIdx },
        requireAuth: true,
      });
      if (!res.ok) {
        if (res.status === 410 || res.code === 'empty') {
          activeDrops.delete(dropId);
          syncActiveDropsIntoStatus();
          emitStatus();
        } else if (res.status === 409 || res.code === 'already_claimed') {
          drop.serverClaimed = true;
          if ((drop.selfClaimCount || 0) < MAX_SELF_CLAIMS_PER_DROP) {
            if ((drop.selfClaimCount || 0) === 0) drop.selfClaimCount = 1;
            return applyComboLocalPickup('combo');
          }
          drop.claimedBySelf = true;
        } else {
          drop.walkoverCooldownUntil = Date.now() + 12_000;
        }
        if (res.requireAuth) {
          hud?.toast?.('登录后即可拼手气抢街头红包！', 2600);
        } else if (res.error) {
          hud?.toast?.(res.error, 2400);
        }
        return res;
      }

      const data = res.data || {};
      const amount = Math.max(1, Math.round(Number(data.amount || data.rewardCoins || 38)));
      drop.serverClaimed = true;
      drop.baseClaimAmount = amount;
      drop.selfClaimCount = Math.min(MAX_SELF_CLAIMS_PER_DROP, (drop.selfClaimCount || 0) + 1);
      drop.claimedBySelf = drop.selfClaimCount >= MAX_SELF_CLAIMS_PER_DROP;
      drop.lastClaimAt = Date.now();
      drop.walkoverCooldownUntil = drop.lastClaimAt + MULTI_CLAIM_CADENCE_MS;

      if (resolvedIdx >= 0 && drop.packets[resolvedIdx]) {
        drop.packets[resolvedIdx].collected = true;
      }
      const nextRem = Number(data.remainingCount ?? data.remaining);
      if (Number.isFinite(nextRem)) {
        drop.remainingCount = Math.max(0, Math.floor(nextRem));
      } else {
        drop.remainingCount = Math.max(0, drop.remainingCount - 1);
      }
      if (drop.remainingCount <= 0 || !drop.packets.some((p) => !p.collected)) {
        activeDrops.delete(dropId);
      }

      syncCoinsFromResponse(data, 'spectacle:red_packet_claim');
      progressStore?.recordSocialSpend?.('red_packet_claim', 0);

      const resolvedBuff = {
        id: drop.tierId === 'fw_gala_bonus' ? 'rp_feast' : tier.id,
        buffSec: Number(data.buffSec) || drop.buffSec || tier.buffSec || 180,
        buffLabel: String(data.buffLabel || drop.buffLabel || tier.buffLabel || '街坊鸿运 · 收益 +15%'),
      };
      activateLuckBuff(resolvedBuff, drop.sponsorName);
      sound?.playCoinChime?.();
      const leftQuota = Math.max(0, MAX_SELF_CLAIMS_PER_DROP - drop.selfClaimCount);
      hud?.toast?.(
        `抢到「${drop.sponsorName}」的街头红包 +¥${amount}（${drop.selfClaimCount}/${MAX_SELF_CLAIMS_PER_DROP}）！获 ${Math.round(resolvedBuff.buffSec / 60)} 分钟「${resolvedBuff.buffLabel}」${leftQuota > 0 ? `，附近还可再踩抢 ${leftQuota} 枚` : ''}`,
        4400
      );
      syncActiveDropsIntoStatus();
      emitStatus();
      return {
        ok: true,
        amount,
        claimCount: drop.selfClaimCount,
        maxClaims: MAX_SELF_CLAIMS_PER_DROP,
        scale: 1.0,
        buff: getActiveLuckBuff(),
        coins: data.coins,
      };
    } finally {
      drop.claiming = false;
    }
  }

  // =========================================================================
  // 4) 星海观测令 · 午夜里世界 5 分钟加场召唤（对接 OtherworldDirector）
  // =========================================================================

  function applyOtherworldSummonEvent(payload, { silent = false } = {}) {
    if (!payload || typeof payload !== 'object') return false;
    const now = Date.now();
    const durationSec = Math.max(30, Number(payload.durationSec) || OTHERWORLD_SUMMON_PACKAGE.durationSec);
    const startedAt = Number(payload.startedAt) || now;
    const rawEndsAt = Number(payload.endsAt ?? payload.activeUntilMs);
    const endsAt = Number.isFinite(rawEndsAt) && rawEndsAt > 0
      ? rawEndsAt
      : (payload.activeUntilMs === 0 ? 0 : startedAt + durationSec * 1000);
    const rawCdEndsAt = Number(payload.cooldownEndsAt ?? payload.cooldownEndsAtMs);
    const cooldownEndsAt = Number.isFinite(rawCdEndsAt) && rawCdEndsAt > 0
      ? rawCdEndsAt
      : (endsAt > now ? startedAt + OTHERWORLD_SUMMON_PACKAGE.globalCooldownSec * 1000 : 0);
    const sponsorName = String(payload.sponsorName || payload.userNick || payload.nickname || '星海观测者').trim();

    if (cooldownEndsAt > 0) {
      statusState.cooldowns.otherworldGlobalUntil = Math.max(statusState.cooldowns.otherworldGlobalUntil, cooldownEndsAt);
    }

    if (endsAt <= now) {
      statusState.otherworldSummon = null;
      emitStatus();
      return false;
    }

    const evKey = `ow:${endsAt}:${sponsorName}`;
    statusState.otherworldSummon = {
      sponsorName,
      startedAt,
      endsAt,
      durationSec,
    };

    otherworld?.setEnabled?.(true, { reason: 'server_author', silent: true });

    if (!silent && rememberEventOnce(evKey)) {
      sound?.playQuestStepDone?.();
      hud?.toast?.(
        `市民「${sponsorName}」激活「星海观测令」！百里柳江星海巨鲸与极光苍穹降临 ${Math.round(durationSec / 60)} 分钟！`,
        5200
      );
    }
    emitStatus();
    return true;
  }

  // =========================================================================
  // 5) 服务端状态水合（GET /api/spectacle/status + 龙城豪气榜）
  // =========================================================================

  async function fetchStatus({ force = false } = {}) {
    const now = Date.now();
    if (!force && statusInFlight) return statusInFlight;
    if (!force && now - lastStatusFetchMs < STATUS_POLL_MIN_MS) {
      return getStatusSnapshot();
    }

    statusInFlight = (async () => {
      const res = await apiJson('/api/spectacle/status', { method: 'GET', requireAuth: false });
      lastStatusFetchMs = Date.now();
      if (res.ok && res.data) {
        const d = res.data;
        const syncNow = Date.now();

        // 1) 烟花订单与冷却（兼容 nested d.fireworks 与 flat 两种响应格式）
        if (d.cooldowns && typeof d.cooldowns === 'object') {
          statusState.cooldowns = {
            ...statusState.cooldowns,
            ...d.cooldowns,
          };
        }
        const fwCds = d.fireworks?.cooldowns;
        if (fwCds && typeof fwCds === 'object') {
          if (Number.isFinite(Number(fwCds.fw_totem))) {
            statusState.cooldowns.fireworkPersonalUntil = Number(fwCds.fw_totem) > 0 ? syncNow + Number(fwCds.fw_totem) : 0;
          }
          if (Number.isFinite(Number(fwCds.fw_sky_text))) {
            statusState.cooldowns.fireworkGlobalUntil = Number(fwCds.fw_sky_text) > 0 ? syncNow + Number(fwCds.fw_sky_text) : 0;
          }
          if (Number.isFinite(Number(fwCds.fw_single_show))) {
            statusState.cooldowns.singleShowGlobalUntil = Number(fwCds.fw_single_show) > 0 ? syncNow + Number(fwCds.fw_single_show) : 0;
          }
          if (Number.isFinite(Number(fwCds.fw_wenhui_gala))) {
            statusState.cooldowns.wenhuiGalaGlobalUntil = Number(fwCds.fw_wenhui_gala) > 0 ? syncNow + Number(fwCds.fw_wenhui_gala) : 0;
          }
        }
        const fwOrders = Array.isArray(d.fireworks?.orders)
          ? d.fireworks.orders
          : Array.isArray(d.activeFireworkOrders)
            ? d.activeFireworkOrders
            : null;
        if (fwOrders) {
          statusState.activeFireworkOrders = fwOrders;
        }

        // 2) 16 屏霸屏排期（兼容 d.screens.activeBookings / activeCampaigns 与 flat）
        const screenBookings = Array.isArray(d.screens?.activeBookings)
          ? d.screens.activeBookings
          : Array.isArray(d.activeScreenBookings)
            ? d.activeScreenBookings
            : null;
        if (screenBookings) {
          statusState.activeScreenBookings = screenBookings;
        }
        if (Array.isArray(d.screens?.activeCampaigns) && d.screens.activeCampaigns.length > 0) {
          cityAdScreens?.applyCampaigns?.(d.screens.activeCampaigns);
        }

        // 3) 活跃街头红包（兼容 d.redPackets 与 d.activeRedPackets）
        const dropsList = Array.isArray(d.redPackets)
          ? d.redPackets
          : Array.isArray(d.activeRedPackets)
            ? d.activeRedPackets
            : null;
        if (dropsList) {
          for (const drop of dropsList) {
            spawnRedPacketDrop(drop, { silent: true });
          }
        }

        // 4) 星海观测令（兼容 d.otherworld.{activeUntilMs, cooldownEndsAtMs} 与 d.otherworldSummon）
        const owObj = d.otherworldSummon || d.otherworld || null;
        if (owObj && typeof owObj === 'object') {
          const cdMs = Number(owObj.cooldownEndsAtMs ?? owObj.cooldownEndsAt ?? 0);
          if (Number.isFinite(cdMs) && cdMs > syncNow) {
            statusState.cooldowns.otherworldGlobalUntil = Math.max(statusState.cooldowns.otherworldGlobalUntil, cdMs);
          }
          const activeEnd = Number(owObj.endsAt ?? owObj.activeUntilMs ?? 0);
          if (Number.isFinite(activeEnd) && activeEnd > syncNow) {
            applyOtherworldSummonEvent(owObj, { silent: true });
          } else {
            statusState.otherworldSummon = null;
          }
        }

        if (d.generosityRank && typeof d.generosityRank === 'object') {
          statusState.generosityRank = d.generosityRank;
        }
        statusState.lastSyncedAt = syncNow;
        emitStatus();
      }

      // 顺带拉取龙城豪气榜本机排名（容错静默降级）
      try {
        if (leaderboardClient?.fetchBoard) {
          const lb = await leaderboardClient.fetchBoard('social_generosity', { period: 'all', limit: 10 });
          if (lb?.ok && lb.self) {
            statusState.generosityRank = {
              rank: lb.self.rank || null,
              score: Number(lb.self.score || 0),
              total: Number(lb.total || 0),
            };
            emitStatus();
          }
        }
      } catch {
        /* optional */
      }
      return getStatusSnapshot();
    })().finally(() => {
      statusInFlight = null;
    });
    return statusInFlight;
  }

  // =========================================================================
  // 6) WS 事件自动订阅 & 显式回调句柄
  // =========================================================================

  const wsUnsubscribers = [];
  function bindMultiplayer(mp) {
    if (!mp || typeof mp.on !== 'function') return;
    wsUnsubscribers.push(
      mp.on('player_firework_show', (msg) => enqueuePlayerFireworkShow(msg?.order || msg)),
      mp.on('red_packet_spawn', (msg) => spawnRedPacketDrop(msg?.drop || msg)),
      mp.on('red_packet_claimed', (msg) => handleRedPacketClaimed(msg)),
      mp.on('otherworld_summon', (msg) => applyOtherworldSummonEvent(msg?.summon || msg))
    );
  }
  if (multiplayer) bindMultiplayer(multiplayer);

  function handleFireworkCue(cue) {
    if (!cue || typeof cue !== 'object') return false;
    const key = cue.cueId || cue.id ? `fw_cue:${cue.cueId || cue.id}` : '';
    if (key && !rememberEventOnce(key)) return false;
    return Boolean(fireworkShow?.triggerLiveCue?.(cue, getRefPos()));
  }

  // =========================================================================
  // 7) 交互提示（F 键抢红包）与每帧轻量更新
  // =========================================================================

  function findNearestClaimablePacket(maxDistM) {
    const pPos = player?.position || null;
    if (!pPos || !Number.isFinite(Number(pPos.x)) || !Number.isFinite(Number(pPos.z))) return null;
    const px = Number(pPos.x);
    const py = Number(pPos.y) || 0;
    const pz = Number(pPos.z);

    let best = null;
    let bestDist = maxDistM;

    for (const drop of activeDrops.values()) {
      if (!canSelfClaimDrop(drop)) continue;
      // 优先查散落飘浮红包，确保走近哪枚就精确收哪枚
      for (let i = 0; i < drop.packets.length; i++) {
        const pkt = drop.packets[i];
        if (pkt.collected) continue;
        const dist = Math.hypot(px - pkt.x, pz - pkt.z);
        if (dist <= bestDist && Math.abs(py - pkt.y) <= 3.5) {
          bestDist = dist;
          best = { drop, packetIdx: pkt.idx, dist };
        }
      }
      // 再查请客桌原点
      const dCenter = Math.hypot(px - drop.x, pz - drop.z);
      if (dCenter <= bestDist && Math.abs(py - drop.y) <= 3.5) {
        bestDist = dCenter;
        best = { drop, packetIdx: -1, dist: dCenter };
      }
    }
    return best;
  }

  function getActiveRedPacketTargets() {
    const out = [];
    for (const drop of activeDrops.values()) {
      if (!canSelfClaimDrop(drop)) continue;
      out.push({
        kind: 'redpacket',
        x: drop.x,
        z: drop.z,
        label: `${drop.sponsorName}的${drop.tierName}`,
      });
    }
    return out;
  }

  function getInteractPrompt() {
    if (disposed || activeDrops.size === 0) return null;
    const hit = findNearestClaimablePacket(INTERACT_PICKUP_DIST_M);
    if (!hit) return null;
    const claimed = hit.drop.selfClaimCount || 0;
    return {
      key: 'F',
      label: claimed > 0 ? `继续连抢红包（${claimed}/${MAX_SELF_CLAIMS_PER_DROP}）` : '抢街头拼手气红包',
      sub: `${hit.drop.sponsorName} · ${hit.drop.tierName}（剩余 ${hit.drop.remainingCount} 份）`,
    };
  }

  function handleInteract() {
    if (disposed || activeDrops.size === 0) return false;
    const hit = findNearestClaimablePacket(INTERACT_PICKUP_DIST_M);
    if (!hit) return false;
    claimRedPacket(hit.drop.id, hit.packetIdx);
    return true;
  }

  function getActiveLuckBuff() {
    const active = luckBuff.remainingSec > 0.1;
    return {
      active,
      remainingSec: active ? Math.ceil(luckBuff.remainingSec) : 0,
      mult: active ? luckBuff.mult : 1.0,
      label: active ? luckBuff.label : '',
      sponsorName: active ? luckBuff.sponsorName : '',
    };
  }

  function getLuckBuffMult() {
    return luckBuff.remainingSec > 0.1 ? luckBuff.mult : 1.0;
  }

  function update(dt) {
    if (disposed) return;
    const step = Math.min(0.1, Math.max(0, Number(dt) || 0));
    simTimeSec += step;
    const now = Date.now();

    // 1) 推进多幕定制烟花秀节拍
    if (activeMiniShows.length > 0) {
      const refPos = getRefPos();
      for (let i = activeMiniShows.length - 1; i >= 0; i--) {
        const show = activeMiniShows[i];
        show.elapsedSec += step;
        while (show.nextBeatIdx < show.beats.length && show.elapsedSec >= show.beats[show.nextBeatIdx].atSec) {
          fireworkShow?.triggerLiveCue?.(show.beats[show.nextBeatIdx].cue, refPos);
          show.nextBeatIdx++;
        }
        if (show.nextBeatIdx >= show.beats.length && show.elapsedSec >= show.durationSec) {
          activeMiniShows.splice(i, 1);
        }
      }
    }

    // 2) 推进星海观测令 5 分钟加场倒计时
    if (statusState.otherworldSummon && now >= statusState.otherworldSummon.endsAt) {
      statusState.otherworldSummon = null;
      otherworld?.applyServerMode?.('auto', { silent: false });
      hud?.toast?.('星海观测令加场已圆满落幕，百里柳江恢复常规天象', 3200);
      emitStatus();
    }

    // 3) 推进红包幸运 Buff 倒计时
    if (luckBuff.remainingSec > 0) {
      luckBuff.remainingSec = Math.max(0, luckBuff.remainingSec - step);
      if (luckBuff.remainingSec <= 0) {
        luckBuff.mult = 1.0;
        luckBuff.label = '';
        luckBuff.sponsorName = '';
        emitStatus();
      }
    }

    // 4) 清理过期红包并更新 3D InstancedMesh + 走近踩抢检测
    if (activeDrops.size > 0) {
      let removedAny = false;
      for (const [id, drop] of Array.from(activeDrops.entries())) {
        if (drop.remainingCount <= 0 || now >= drop.expiresAt) {
          activeDrops.delete(id);
          removedAny = true;
        }
      }
      if (removedAny) {
        syncActiveDropsIntoStatus();
        emitStatus();
      }
    }

    if (activeDrops.size > 0 && getAuthToken()) {
      // 已登录市民走近自动踩抢（防未登录游客每帧循环弹提示）
      const walkHit = findNearestClaimablePacket(WALKOVER_PICKUP_DIST_M);
      if (walkHit && !walkHit.drop.claiming && now >= (walkHit.drop.walkoverCooldownUntil || 0)) {
        claimRedPacket(walkHit.drop.id, walkHit.packetIdx);
      }
    }

    if (packetInstMesh && haloInstMesh && treatInstMesh && beaconInstMesh) {
      if (activeDrops.size === 0) {
        packetInstMesh.count = 0;
        packetInstMesh.visible = false;
        haloInstMesh.count = 0;
        haloInstMesh.visible = false;
        treatInstMesh.count = 0;
        treatInstMesh.visible = false;
        beaconInstMesh.count = 0;
        beaconInstMesh.visible = false;
        return;
      }

      let pktIdx = 0;
      let treatIdx = 0;

      for (const drop of activeDrops.values()) {
        if (treatIdx < MAX_TREAT_INSTANCES) {
          _dummy.position.set(drop.x, drop.y, drop.z);
          _dummy.rotation.set(0, simTimeSec * 0.45, 0);
          _dummy.scale.set(1, 1, 1);
          _dummy.updateMatrix();
          treatInstMesh.setMatrixAt(treatIdx, _dummy.matrix);

          const pulse = 0.92 + 0.12 * Math.sin(simTimeSec * 3.2 + treatIdx);
          _dummy.position.set(drop.x, drop.y + 0.05, drop.z);
          _dummy.rotation.set(0, -simTimeSec * 0.6, 0);
          _dummy.scale.set(pulse, 1, pulse);
          _dummy.updateMatrix();
          beaconInstMesh.setMatrixAt(treatIdx, _dummy.matrix);
          treatIdx++;
        }

        for (let i = 0; i < drop.packets.length && pktIdx < MAX_PACKET_INSTANCES; i++) {
          const p = drop.packets[i];
          if (p.collected) continue;
          const bobY = p.y + 0.95 + Math.sin(simTimeSec * 2.8 + p.phase) * 0.16;
          _dummy.position.set(p.x, bobY, p.z);
          _dummy.rotation.set(0.12 * Math.sin(simTimeSec * 2.2 + p.phase), simTimeSec * 1.45 + p.phase, 0.08 * Math.cos(simTimeSec * 1.9 + p.phase));
          _dummy.scale.set(1, 1, 1);
          _dummy.updateMatrix();
          packetInstMesh.setMatrixAt(pktIdx, _dummy.matrix);

          const hScale = 0.88 + 0.18 * Math.sin(simTimeSec * 4.0 + p.phase);
          _dummy.position.set(p.x, p.y + 0.06, p.z);
          _dummy.rotation.set(0, simTimeSec * 0.8 + p.phase, 0);
          _dummy.scale.set(hScale, 1, hScale);
          _dummy.updateMatrix();
          haloInstMesh.setMatrixAt(pktIdx, _dummy.matrix);
          pktIdx++;
        }
      }

      packetInstMesh.count = pktIdx;
      packetInstMesh.visible = pktIdx > 0;
      if (pktIdx > 0) packetInstMesh.instanceMatrix.needsUpdate = true;

      haloInstMesh.count = pktIdx;
      haloInstMesh.visible = pktIdx > 0;
      if (pktIdx > 0) haloInstMesh.instanceMatrix.needsUpdate = true;

      treatInstMesh.count = treatIdx;
      treatInstMesh.visible = treatIdx > 0;
      if (treatIdx > 0) treatInstMesh.instanceMatrix.needsUpdate = true;

      beaconInstMesh.count = treatIdx;
      beaconInstMesh.visible = treatIdx > 0;
      if (treatIdx > 0) beaconInstMesh.instanceMatrix.needsUpdate = true;
    }
  }

  function getStatusSnapshot() {
    const socialStats = progressStore?.getSocialStats?.() || {
      generosityTotal: 0,
      fireworksSpent: 0,
      screensSpent: 0,
      redPacketsSent: 0,
      redPacketsClaimed: 0,
      otherworldSummons: 0,
    };
    return {
      cooldowns: { ...statusState.cooldowns },
      activeFireworkOrders: [...statusState.activeFireworkOrders],
      activeScreenBookings: [...statusState.activeScreenBookings],
      activeRedPackets: [...statusState.activeRedPackets],
      otherworldSummon: statusState.otherworldSummon ? { ...statusState.otherworldSummon } : null,
      generosityRank: statusState.generosityRank ? { ...statusState.generosityRank } : null,
      socialStats,
      luckBuff: getActiveLuckBuff(),
      lastSyncedAt: statusState.lastSyncedAt,
    };
  }

  function onStatus(fn) {
    if (typeof fn !== 'function') return () => {};
    statusListeners.add(fn);
    return () => statusListeners.delete(fn);
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const unsub of wsUnsubscribers) {
      try {
        unsub?.();
      } catch {
        /* ignore */
      }
    }
    wsUnsubscribers.length = 0;
    activeMiniShows.length = 0;
    activeDrops.clear();
    statusListeners.clear();
    if (rootGroup?.parent) {
      rootGroup.parent.remove(rootGroup);
    }
    // 严禁 dispose 共享缓存池里的 Geometry / Material（MULTIPLAYER_ASSET_SPEC Rule 3）
    packetInstMesh = null;
    haloInstMesh = null;
    treatInstMesh = null;
    beaconInstMesh = null;
    rootGroup = null;
  }

  return {
    catalog: Object.freeze({
      fireworks: FIREWORK_PACKAGES,
      totems: FIREWORK_TOTEMS,
      anchors: FIREWORK_ANCHORS,
      screens: CITY_SCREEN_PACKAGES,
      screenThemes: CITY_SCREEN_THEMES,
      redPackets: RED_PACKET_TIERS,
      otherworld: OTHERWORLD_SUMMON_PACKAGE,
    }),
    fetchStatus,
    getStatus: getStatusSnapshot,
    claimRedPacket,
    handleFireworkCue,
    handlePlayerFireworkShow: enqueuePlayerFireworkShow,
    handleRedPacketSpawn: spawnRedPacketDrop,
    handleRedPacketClaimed,
    handleOtherworldSummon: applyOtherworldSummonEvent,
    getInteractPrompt,
    handleInteract,
    getActiveRedPacketTargets,
    getActiveLuckBuff,
    getLuckBuffMult,
    update,
    onStatus,
    dispose,
  };
}
