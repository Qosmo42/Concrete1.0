import * as THREE from 'three';
import { atMerchantLevel, createO2OAnalytics } from './O2OAnalytics.js';

/**
 * 网上柳州（LIUZHOU ONLINE）· 线下合作商户与空间客流分析系统（O2OMerchantSystem）
 *
 * - 实时同步服务端活跃 O2O 商户列表（/api/o2o/merchants 与 WS ops_merchants）
 * - 在每家合作商户门店坐标渲染轻量化非碰撞光环信标与 Neo-Pop 招牌精灵：
 *   * 严格遵守 .agents/rules/collision-contract.md：
 *     mesh.userData.obstacle = false; // collision-allow-passthrough: O2O merchant marker
 *     castShadow = false; receiveShadow = false; skipAnimeOutline = true; 0 PointLight/SpotLight
 * - 提供 F 键交互探测 getNearestInteractable(playerPos)（受 feature flag `o2o_coupons` 控制）
 * - 提供大地图 POI 列表 getMapPois()
 * - 内置 15s 节流批量上报空间客流与广告/领券转化分析事件（POST /api/o2o/analytics）
 * - 全文件 0 系统 Emoji
 */

const MARKER_CULL_RANGE_M = 140.0;

let sharedMarkerGeo = null;
function getSharedMarkerGeometries() {
  if (sharedMarkerGeo) return sharedMarkerGeo;
  const ringGeo = new THREE.RingGeometry(0.95, 1.38, 24);
  ringGeo.rotateX(-Math.PI * 0.5);
  const innerRingGeo = new THREE.RingGeometry(0.42, 0.58, 20);
  innerRingGeo.rotateX(-Math.PI * 0.5);
  const beamGeo = new THREE.CylinderGeometry(0.32, 0.92, 4.2, 12, 1, true);
  beamGeo.translate(0, 2.1, 0);
  const diamondGeo = new THREE.OctahedronGeometry(0.36, 0);
  sharedMarkerGeo = { ringGeo, innerRingGeo, beamGeo, diamondGeo };
  return sharedMarkerGeo;
}

function normalizeColorHex(hex, fallback = '#ff5c35') {
  const s = typeof hex === 'string' ? hex.trim() : '';
  if (/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(s)) return s;
  return fallback;
}

function normalizeCoupon(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = String(raw.id || '').trim();
  if (!id) return null;
  const totalStock = Math.max(0, Number(raw.totalStock ?? raw.total_stock ?? 0) || 0);
  const claimedCount = Math.max(0, Number(raw.claimedCount ?? raw.claimed_count ?? 0) || 0);
  const remainingRaw = raw.remainingStock ?? raw.remaining_stock;
  const remainingStock =
    Number.isFinite(Number(remainingRaw))
      ? Number(remainingRaw)
      : totalStock > 0
        ? Math.max(0, totalStock - claimedCount)
        : -1;
  return {
    id,
    merchantId: String(raw.merchantId || raw.merchant_id || '').trim(),
    offerRevision: typeof raw.offerRevision === 'string' ? raw.offerRevision : '',
    title: String(raw.title || '合作商户专属券').trim(),
    subtitle: String(raw.subtitle || '').trim(),
    discountText: String(raw.discountText || raw.discount_text || '').trim(),
    minSpendText: String(raw.minSpendText || raw.min_spend_text || '').trim(),
    totalStock,
    claimedCount,
    redeemedCount: Math.max(0, Number(raw.redeemedCount ?? raw.redeemed_count ?? 0) || 0),
    remainingStock,
    coinCost: Math.max(0, Math.floor(Number(raw.coinCost ?? raw.coin_cost ?? 0) || 0)),
    minActiveMin: Math.max(0, Math.floor(Number(raw.minActiveMin ?? raw.min_active_min ?? 0) || 0)),
    perUserLimit: Math.max(1, Number(raw.perUserLimit ?? raw.per_user_limit ?? 1) || 1),
    expiresAt: Number(raw.expiresAt ?? raw.expires_at ?? 0) || 0,
    active: raw.active !== false && raw.active !== 0,
  };
}

function normalizeMerchant(raw, getDistrictAt) {
  if (!raw || typeof raw !== 'object') return null;
  const id = String(raw.id || '').trim();
  const name = String(raw.name || '').trim();
  if (!id || !name) return null;
  if (raw.active === false || raw.active === 0) return null;
  const x = Number(raw.x);
  const z = Number(raw.z);
  if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
  const rawCoupons = Array.isArray(raw.coupons) ? raw.coupons : [];
  const now = Date.now();
  const coupons = rawCoupons
    .map(normalizeCoupon)
    .filter((c) => c && c.active && (c.expiresAt === 0 || c.expiresAt > now));

  return {
    id,
    name,
    category: String(raw.category || '本地好店').trim(),
    district: String(raw.district || getDistrictAt?.(x, z) || '柳州城中').trim(),
    address: String(raw.address || '').trim(),
    description: String(raw.description || '').trim(),
    posterUrl: String(raw.posterUrl || raw.poster_url || '').trim(),
    x,
    y: Number.isFinite(Number(raw.y)) ? Number(raw.y) : 0,
    z,
    radius: Math.max(4, Math.min(80, Number(raw.radius) || 14)),
    accentColor: normalizeColorHex(raw.accentColor || raw.accent_color, '#ff5c35'),
    active: true,
    coupons,
  };
}

function drawRoundRectPath(ctx, x, y, w, h, r) {
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, r);
    return;
  }
  const rad = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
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

function createMerchantLabelSprite(merchant) {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
    return null;
  }
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 148;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const accent = merchant.accentColor || '#ff5c35';
  const couponCount = merchant.coupons?.length || 0;
  const topTag = couponCount > 0 ? `合作门店 · ${couponCount} 种优惠券` : '合作门店';

  // 硬轮廓 Neo-Pop 悬浮标牌
  ctx.fillStyle = '#14181f';
  ctx.beginPath();
  drawRoundRectPath(ctx, 14, 14, 490, 126, 20);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#14181f';
  ctx.lineWidth = 6;
  ctx.beginPath();
  drawRoundRectPath(ctx, 6, 6, 490, 126, 20);
  ctx.fill();
  ctx.stroke();

  // 顶部主题条
  ctx.fillStyle = accent;
  ctx.beginPath();
  drawRoundRectPath(ctx, 16, 16, 470, 34, 10);
  ctx.fill();
  ctx.strokeStyle = '#14181f';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 18px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(topTag, 251, 34);

  ctx.fillStyle = '#14181f';
  ctx.font = '900 34px "PingFang SC", "Microsoft YaHei", sans-serif';
  const title = merchant.name.length > 12 ? `${merchant.name.slice(0, 11)}…` : merchant.name;
  ctx.fillText(title, 251, 82);

  ctx.fillStyle = '#5b6675';
  ctx.font = '800 18px "PingFang SC", "Microsoft YaHei", sans-serif';
  const sub = `${merchant.category} · ${merchant.district}`;
  ctx.fillText(sub.slice(0, 26), 251, 114);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;

  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: true,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.name = `O2OMerchantLabel_${merchant.id}`;
  sprite.position.set(0, 3.65, 0);
  sprite.scale.set(4.15, 1.2, 1);
  sprite.castShadow = false;
  sprite.receiveShadow = false;
  sprite.userData.obstacle = false; // collision-allow-passthrough: O2O merchant marker
  sprite.userData.skipAnimeOutline = true;
  sprite.userData.noOutline = true;

  return { sprite, tex, mat };
}

export function createO2OMerchantSystem({
  scene = null,
  authClient = null,
  sampleGroundY = null,
  getDistrictAt = null,
  isFeatureEnabled = null,
  onMerchantsChanged = null,
  apiBase = '',
} = {}) {
  const baseUrl = typeof apiBase === 'string' ? apiBase.replace(/\/+$/, '') : '';
  let merchantRevision = 0;

  const group = new THREE.Group();
  group.name = 'O2OMerchantMarkers';
  group.userData.obstacle = false; // collision-allow-passthrough: O2O merchant marker group
  group.userData.skipAnimeOutline = true;
  if (scene) scene.add(group);

  let disposed = false;
  let animTime = 0;
  let analytics = null;
  function getAnalytics() {
    if (disposed || !isEnabled()) return null;
    return analytics ??= createO2OAnalytics({ authClient, baseUrl });
  }
  const merchantsById = new Map();
  // id -> { merchant, worldY, root, ringMesh, diamondMesh, mats: [], spriteTex }
  const markersById = new Map();

  function isEnabled() {
    if (typeof isFeatureEnabled === 'function') {
      try {
        return isFeatureEnabled('o2o_coupons') === true;
      } catch {
        return false;
      }
    }
    return false;
  }

  function resolveGroundY(m) {
    if (typeof sampleGroundY === 'function') {
      const y = Number(sampleGroundY(m.x, m.z));
      if (Number.isFinite(y)) return y;
    }
    if (Number.isFinite(m.y) && Math.abs(m.y) > 0.01) return m.y;
    return -2.2;
  }

  function disposeMarkerEntry(entry) {
    if (!entry) return;
    if (entry.root?.parent) entry.root.parent.remove(entry.root);
    for (const mat of entry.mats || []) {
      try {
        mat.dispose();
      } catch {
        /* ignore */
      }
    }
    if (entry.spriteTex) {
      try {
        entry.spriteTex.dispose();
      } catch {
        /* ignore */
      }
    }
  }

  function buildMarkerEntry(merchant, index) {
    const geos = getSharedMarkerGeometries();
    const worldY = resolveGroundY(merchant);
    const root = new THREE.Group();
    root.name = `O2OMerchantMarker_${merchant.id}`;
    root.position.set(merchant.x, worldY, merchant.z);
    root.userData.obstacle = false; // collision-allow-passthrough: O2O merchant marker
    root.userData.skipAnimeOutline = true;

    const accentColor = new THREE.Color(merchant.accentColor || '#ff5c35');
    const ringMat = new THREE.MeshBasicMaterial({
      color: accentColor,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const innerMat = new THREE.MeshBasicMaterial({
      color: 0xccf73a,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const beamMat = new THREE.MeshBasicMaterial({
      color: accentColor,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const diamondMat = new THREE.MeshBasicMaterial({
      color: 0xccf73a,
    });

    const ringMesh = new THREE.Mesh(geos.ringGeo, ringMat);
    ringMesh.position.y = 0.06;
    ringMesh.castShadow = false;
    ringMesh.receiveShadow = false;
    ringMesh.userData.obstacle = false; // collision-allow-passthrough: O2O merchant marker
    ringMesh.userData.skipAnimeOutline = true;
    ringMesh.userData.noOutline = true;

    const innerMesh = new THREE.Mesh(geos.innerRingGeo, innerMat);
    innerMesh.position.y = 0.08;
    innerMesh.castShadow = false;
    innerMesh.receiveShadow = false;
    innerMesh.userData.obstacle = false; // collision-allow-passthrough: O2O merchant marker
    innerMesh.userData.skipAnimeOutline = true;
    innerMesh.userData.noOutline = true;

    const beamMesh = new THREE.Mesh(geos.beamGeo, beamMat);
    beamMesh.position.y = 0.04;
    beamMesh.castShadow = false;
    beamMesh.receiveShadow = false;
    beamMesh.userData.obstacle = false; // collision-allow-passthrough: O2O merchant marker
    beamMesh.userData.skipAnimeOutline = true;
    beamMesh.userData.noOutline = true;

    const diamondMesh = new THREE.Mesh(geos.diamondGeo, diamondMat);
    diamondMesh.position.y = 2.15;
    diamondMesh.castShadow = false;
    diamondMesh.receiveShadow = false;
    diamondMesh.userData.obstacle = false; // collision-allow-passthrough: O2O merchant marker
    diamondMesh.userData.skipAnimeOutline = true;
    diamondMesh.userData.noOutline = true;

    root.add(ringMesh, innerMesh, beamMesh, diamondMesh);

    const mats = [ringMat, innerMat, beamMat, diamondMat];
    let spriteTex = null;
    const labelObj = createMerchantLabelSprite(merchant);
    if (labelObj) {
      root.add(labelObj.sprite);
      mats.push(labelObj.mat);
      spriteTex = labelObj.tex;
    }

    group.add(root);

    return {
      merchant,
      worldY,
      phase: index * 0.91,
      root,
      ringMesh,
      diamondMesh,
      mats,
      spriteTex,
      label: labelObj?.sprite || null,
    };
  }

  function setMerchants(list = []) {
    if (disposed) return 0;
    merchantRevision++;
    group.visible = isEnabled();
    if (!group.visible && analytics) {
      analytics.dispose({ discard: true });
      analytics = null;
    }
    const arr = group.visible && Array.isArray(list) ? list : [];
    const nextMap = new Map();
    for (let i = 0; i < arr.length; i++) {
      const m = normalizeMerchant(arr[i], getDistrictAt);
      if (m) nextMap.set(m.id, m);
    }

    // 清除旧标记并重建（商户列表变更频率极低，重建保证招牌文案/优惠券数实时一致）
    for (const entry of markersById.values()) {
      disposeMarkerEntry(entry);
    }
    markersById.clear();
    merchantsById.clear();

    let idx = 0;
    for (const [id, m] of nextMap.entries()) {
      const marker = buildMarkerEntry(m, idx++);
      m.worldY = marker.worldY;
      merchantsById.set(id, m);
      markersById.set(id, marker);
    }

    onMerchantsChanged?.(getMapPois());
    return merchantsById.size;
  }

  async function fetchMerchants() {
    if (disposed || !isEnabled() || typeof globalThis.fetch !== 'function') return [];
    const revision = ++merchantRevision;
    const headers = {};
    try {
      const tok = typeof authClient?.getToken === 'function' ? authClient.getToken() : '';
      if (tok) headers.Authorization = `Bearer ${tok}`;
    } catch {
      /* ignore */
    }
    try {
      const res = await globalThis.fetch(`${baseUrl}/api/o2o/merchants`, { method: 'GET', headers });
      if (!res.ok) return getMerchants();
      const data = await res.json();
      const list = Array.isArray(data?.merchants)
        ? data.merchants
        : Array.isArray(data?.items)
          ? data.items
          : [];
      if (revision === merchantRevision && isEnabled()) setMerchants(list);
      return getMerchants();
    } catch {
      return getMerchants();
    }
  }

  function getMerchants() {
    return Array.from(merchantsById.values());
  }

  function getMerchantById(id) {
    return merchantsById.get(String(id || '').trim()) || null;
  }

  function getMapPois() {
    if (!isEnabled()) return [];
    const out = [];
    for (const entry of markersById.values()) {
      const m = entry.merchant;
      out.push({
        id: m.id,
        name: m.name,
        category: m.category,
        district: m.district,
        address: m.address,
        x: m.x,
        y: entry.worldY,
        z: m.z,
        radius: m.radius,
        accentColor: m.accentColor,
        couponCount: Array.isArray(m.coupons) ? m.coupons.length : 0,
        merchant: m,
      });
    }
    return out;
  }

  function interactionRadius(merchant) {
    return Math.max(4, Math.min(24, Number(merchant.radius) || 12));
  }

  function getNearestInteractable(playerPos) {
    if (disposed || !isEnabled()) return null;
    if (!playerPos || !Number.isFinite(playerPos.x) || !Number.isFinite(playerPos.z)) return null;

    let best = null;
    let bestDist = Infinity;
    for (const entry of markersById.values()) {
      const m = entry.merchant;
      if (!atMerchantLevel(playerPos, entry.worldY)) continue;
      const dist = Math.hypot(playerPos.x - m.x, playerPos.z - m.z);
      const interactRadius = interactionRadius(m);
      if (dist <= interactRadius && dist < bestDist) {
        bestDist = dist;
        best = entry;
      }
    }
    if (!best) return null;

    const m = best.merchant;
    const couponCount = m.coupons?.length || 0;
    return {
      key: 'F',
      label: couponCount > 0 ? `进入「${m.name}」领券` : `查看「${m.name}」门店`,
      subLabel:
        couponCount > 0
          ? `${m.category} · ${couponCount} 张专属核销券可领`
          : `${m.category} · ${m.district}`,
      merchantId: m.id,
      merchant: m,
      dist: bestDist,
    };
  }

  function update(dt, playerPos = null) {
    if (disposed) return;
    const safeDt = Math.min(0.1, Math.max(0, Number(dt) || 0));
    animTime += safeDt;

    const enabled = isEnabled();
    group.visible = enabled;

    const hasPos = Boolean(playerPos && Number.isFinite(playerPos.x) && Number.isFinite(playerPos.z));

    if (enabled) {
      for (const entry of markersById.values()) {
        const m = entry.merchant;
        const dist = hasPos ? Math.hypot(playerPos.x - m.x, playerPos.z - m.z) : Infinity;
        const inView = dist <= MARKER_CULL_RANGE_M;
        entry.root.visible = inView;
        // 近处由 HUD 显示门店和动作，保留地面光圈与信标，避免浮牌遮挡位置栏。
        if (entry.label) entry.label.visible = dist > interactionRadius(m);

        if (inView) {
          const pulse = 1.0 + Math.sin(animTime * 2.6 + entry.phase) * 0.08;
          entry.ringMesh.scale.set(pulse, 1, pulse);
          entry.diamondMesh.position.y = 2.15 + Math.sin(animTime * 2.2 + entry.phase) * 0.16;
          entry.diamondMesh.rotation.y = animTime * 1.4 + entry.phase;
        }
      }
    }

    if (enabled && (analytics || merchantsById.size)) getAnalytics()?.update(merchantsById, hasPos ? playerPos : null);
  }

  function dispose() {
    if (disposed) return;
    analytics?.dispose();
    disposed = true;
    for (const entry of markersById.values()) {
      disposeMarkerEntry(entry);
    }
    markersById.clear();
    merchantsById.clear();
    if (group.parent) group.parent.remove(group);
  }

  return {
    group,
    setMerchants,
    fetchMerchants,
    getMerchants,
    getMerchantById,
    getMapPois,
    getNearestInteractable,
    getInteractPrompt: getNearestInteractable,
    trackEvent: (event) => getAnalytics()?.trackEvent(event),
    flushAnalytics: (options) => analytics?.flushAnalytics(options) ?? Promise.resolve(0),
    update,
    dispose,
  };
}
