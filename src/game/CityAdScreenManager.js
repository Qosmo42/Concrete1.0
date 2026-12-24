import * as THREE from 'three';
import { getBusShelterLightboxApi } from '../map/street/AnimeCityFurniture.js';
import {
  getActiveRiverRushMaterials,
  setRiverRushIdleSponsorBanner,
} from './river-rush/RiverRushMaterials.js';

/**
 * 网上柳州（LIUZHOU ONLINE）· 3D 城市广告大屏热更新管理器（CityAdScreenManager）
 *
 * 覆盖全城 16 处实景广告屏位（零几何/碰撞修改、0 动态光源、0 系统 Emoji）：
 * 1) 华润万象城 3 处图集位（mixc_west_led / mixc_ne_led / mixc_east_posters）
 * 2) 全城共享公交候车亭灯箱（bus_shelter_global）
 * 3) 龙城云轨 8 座车站动态广告灯箱（monorail_station_0 .. monorail_station_7）
 * 4) 风情港柳江冲冲冲场馆主 LED 空闲冠名位（river_rush_led）
 * 5) 3 处薄片贴面展示覆层（bubugao_south_led / bubugao_east_led / wuxing_main_led）
 *    严格遵守 .agents/rules/collision-contract.md：
 *    obstacle = false; castShadow = false; receiveShadow = false; skipAnimeOutline = true; 0 PointLight/SpotLight
 *    无有效投放排期时自动隐藏，零穿模/零空气墙。
 */

const VIDEO_RANGE_M = 120.0;
const IMPRESSION_RANGE_M = 120.0;
const IMPRESSION_DWELL_SEC = 2.0;
const IMPRESSION_COOLDOWN_MS = 60_000;
const VIDEO_ATLAS_FPS = 15;
const MAX_ACTIVE_VIDEOS_MOBILE = 1;
const MAX_ACTIVE_VIDEOS_DESKTOP = 3;

// 华润万象城局部转世界（严格与 LiuzhouMixC.js 锚点一致）
const MIXC_CX = 3461.1;
const MIXC_CZ = -1040.5;
const MIXC_ROT_Y = 0.0944;

function mixcLocalToWorld(lx, ly, lz) {
  const c = Math.cos(MIXC_ROT_Y);
  const s = Math.sin(MIXC_ROT_Y);
  return new THREE.Vector3(
    MIXC_CX + lx * c + lz * s,
    -2.2 + ly,
    MIXC_CZ - lx * s + lz * c
  );
}

const STATIC_SLOT_ANCHORS = Object.freeze({
  mixc_west_led: { pos: mixcLocalToWorld(-97.5, 21.5, -34.5), district: '河东万象城' },
  mixc_ne_led: { pos: mixcLocalToWorld(100.0, 22.0, -34.5), district: '河东万象城' },
  mixc_east_posters: { pos: mixcLocalToWorld(34.0, 16.0, -34.5), district: '河东万象城' },
  river_rush_led: { pos: new THREE.Vector3(-405, 12.0, 540), district: '风情港水上赛道' },
  bubugao_south_led: { pos: new THREE.Vector3(-622.0, 11.3, -774.24), district: '五星/步步高商圈' },
  bubugao_east_led: { pos: new THREE.Vector3(-561.76, 11.3, -793.5), district: '五星/步步高商圈' },
  wuxing_main_led: { pos: new THREE.Vector3(-379.57, 7.68, -206.58), district: '五星步行街' },
});

const OVERLAY_SPECS = Object.freeze([
  Object.freeze({
    slotId: 'bubugao_south_led',
    name: 'CityAdOverlay_BubugaoSouthLED',
    x: -622.0,
    y: 11.3,
    z: -774.24,
    width: 23.2,
    height: 10.6,
    rotY: 0,
    canvasW: 1024,
    canvasH: 512,
    district: '五星/步步高商圈',
  }),
  Object.freeze({
    slotId: 'bubugao_east_led',
    name: 'CityAdOverlay_BubugaoEastLED',
    x: -561.76,
    y: 11.3,
    z: -793.5,
    width: 13.85,
    height: 9.2,
    rotY: Math.PI * 0.5,
    canvasW: 768,
    canvasH: 512,
    district: '五星/步步高商圈',
  }),
  Object.freeze({
    slotId: 'wuxing_main_led',
    name: 'CityAdOverlay_WuxingMainLED',
    x: -379.57,
    y: 7.68,
    z: -206.58,
    width: 7.26,
    height: 3.9,
    rotY: -1.9621,
    canvasW: 768,
    canvasH: 416,
    district: '五星步行街',
  }),
]);

function isMobileTier() {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/Mobi|Android|iPhone|iPad|iPod|MicroMessenger/i.test(ua)) return true;
  if (/Macintosh/i.test(ua) && (navigator.maxTouchPoints || 0) > 1) return true;
  return (navigator.maxTouchPoints || 0) > 0 && window.innerWidth <= 900;
}

function normalizeColor(hex, fallback = '#ccf73a') {
  const s = typeof hex === 'string' ? hex.trim() : '';
  if (/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(s)) return s;
  return fallback;
}

function normalizeCampaign(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const slotId = String(raw.slotId || raw.slot_id || '').trim();
  if (!slotId) return null;
  const rawType = String(raw.mediaType || raw.media_type || 'text').trim().toLowerCase();
  const mediaType =
    rawType === 'image' || rawType === 'video' || rawType === 'text' || rawType === 'canvas'
      ? rawType
      : 'text';
  return {
    id: String(raw.id || `${slotId}_campaign`).trim(),
    slotId,
    title: String(raw.title || '').trim(),
    mediaType,
    mediaUrl: String(raw.mediaUrl || raw.media_url || '').trim(),
    posterUrl: String(raw.posterUrl || raw.poster_url || '').trim(),
    headline: String(raw.headline || raw.title || '').trim(),
    subtitle: String(raw.subtitle || '').trim(),
    accentColor: normalizeColor(raw.accentColor || raw.accent_color, '#ccf73a'),
    merchantId: String(raw.merchantId || raw.merchant_id || '').trim(),
    isPlayerBooking: raw.isPlayerBooking === true,
    priority: Number(raw.priority) || 0,
    active: raw.active !== false && raw.active !== 0,
    startsAt: Number(raw.startsAt ?? raw.starts_at ?? 0) || 0,
    endsAt: Number(raw.endsAt ?? raw.ends_at ?? 0) || 0,
    slotDistrict: String(raw.slotDistrict || raw.slot_district || '').trim(),
  };
}

function isCampaignInWindow(c, now = Date.now()) {
  if (!c || !c.active) return false;
  if (c.startsAt > 0 && c.startsAt > now) return false;
  if (c.endsAt > 0 && c.endsAt < now) return false;
  return true;
}

function campaignSignature(c) {
  if (!c) return '';
  return [
    c.id,
    c.slotId,
    c.mediaType,
    c.mediaUrl,
    c.posterUrl,
    c.headline,
    c.subtitle,
    c.accentColor,
    c.merchantId,
    c.startsAt,
    c.endsAt,
  ].join('|');
}

function drawRoundedRectPath(ctx, x, y, w, h, r) {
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

function truncateCanvasText(ctx, text, maxWidth) {
  const str = String(text || '').trim();
  if (!str) return '';
  if (ctx.measureText(str).width <= maxWidth) return str;
  let out = str;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

/**
 * 现代二次元轻潮 Neo-Pop 文字海报卡片（0 系统 Emoji）
 */
function drawNeoPopPosterCard(ctx, x, y, w, h, campaign) {
  const accent = normalizeColor(campaign?.accentColor, '#ccf73a');
  const headline = campaign?.headline || campaign?.title || '网上柳州 · 城市精选';
  const subtitle = campaign?.subtitle || '百里柳江实景数字生活商圈';

  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  // 轻亮云白/冷白主底 + 顶部轻潮聚光
  const bg = ctx.createLinearGradient(x, y, x + w, y + h);
  bg.addColorStop(0, '#f8fafc');
  bg.addColorStop(1, '#e8eef6');
  ctx.fillStyle = bg;
  ctx.fillRect(x, y, w, h);

  // 轻斜线漫画肌理
  ctx.strokeStyle = 'rgba(20, 24, 31, 0.045)';
  ctx.lineWidth = Math.max(1, Math.round(Math.min(w, h) * 0.006));
  const step = Math.max(22, Math.round(Math.min(w, h) * 0.08));
  for (let gx = x - h; gx < x + w + h; gx += step) {
    ctx.beginPath();
    ctx.moveTo(gx, y);
    ctx.lineTo(gx + h * 0.55, y + h);
    ctx.stroke();
  }

  // 右上色块点缀
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.moveTo(x + w * 0.72, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + h * 0.42);
  ctx.closePath();
  ctx.fill();

  const pad = Math.max(12, Math.round(Math.min(w, h) * 0.06));
  const borderW = Math.max(3, Math.round(Math.min(w, h) * 0.015));

  // 外框硬轮廓炭黑边框
  ctx.strokeStyle = '#14181f';
  ctx.lineWidth = borderW * 2;
  ctx.strokeRect(x + borderW, y + borderW, w - borderW * 2, h - borderW * 2);

  // 顶部主题色条
  const barH = Math.max(24, Math.round(h * 0.16));
  ctx.fillStyle = '#14181f';
  ctx.fillRect(x + pad, y + pad, w - pad * 2, barH);
  ctx.fillStyle = accent;
  ctx.fillRect(x + pad, y + pad, Math.max(10, Math.round(w * 0.025)), barH);

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const kickerSize = Math.max(12, Math.round(barH * 0.48));
  ctx.font = `900 ${kickerSize}px "PingFang SC", "Microsoft YaHei", sans-serif`;
  ctx.fillText(campaign.isPlayerBooking ? 'LIUZHOU · 市民贺词' : 'LIUZHOU · 城市展播', x + pad + Math.max(18, Math.round(w * 0.045)), y + pad + barH * 0.5);

  // 居中主标题卡片
  const cardY = y + pad + barH + Math.max(10, Math.round(h * 0.05));
  const cardH = h - (cardY - y) - pad;
  const cardW = w - pad * 2;
  const shadowOff = Math.max(4, Math.round(Math.min(w, h) * 0.018));

  ctx.fillStyle = '#14181f';
  drawRoundedRectPath(ctx, x + pad + shadowOff, cardY + shadowOff, cardW, cardH, 12);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  drawRoundedRectPath(ctx, x + pad, cardY, cardW, cardH, 12);
  ctx.fill();
  ctx.strokeStyle = '#14181f';
  ctx.lineWidth = Math.max(2, borderW);
  ctx.stroke();

  // 主标题
  const headSize = Math.max(18, Math.min(Math.round(cardH * 0.38), Math.round(cardW * 0.11)));
  ctx.fillStyle = '#14181f';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 ${headSize}px "PingFang SC", "Microsoft YaHei", sans-serif`;
  const titleText = truncateCanvasText(ctx, headline, cardW - pad * 2);
  ctx.fillText(titleText, x + w * 0.5, cardY + cardH * (subtitle ? 0.38 : 0.5));

  // 副标题高亮胶囊
  if (subtitle) {
    const subSize = Math.max(12, Math.min(Math.round(cardH * 0.2), Math.round(cardW * 0.055)));
    ctx.font = `800 ${subSize}px "PingFang SC", "Microsoft YaHei", sans-serif`;
    const subText = truncateCanvasText(ctx, subtitle, cardW - pad * 2.4);
    const pillW = Math.min(cardW - pad * 1.4, ctx.measureText(subText).width + subSize * 2.1);
    const pillH = Math.max(22, Math.round(subSize * 1.85));
    const pillX = x + (w - pillW) * 0.5;
    const pillY = cardY + cardH * 0.72 - pillH * 0.5;

    ctx.fillStyle = accent;
    drawRoundedRectPath(ctx, pillX, pillY, pillW, pillH, pillH * 0.5);
    ctx.fill();
    ctx.strokeStyle = '#14181f';
    ctx.lineWidth = Math.max(1.5, borderW * 0.75);
    ctx.stroke();

    ctx.fillStyle = '#14181f';
    ctx.fillText(subText, x + w * 0.5, pillY + pillH * 0.5);
  }

  ctx.restore();
}

/**
 * cover-fit 绘制图片或视频帧 + 可选底部 Neo-Pop 标题条
 */
function drawMediaCoverWithCaption(ctx, x, y, w, h, mediaSource, srcW, srcH, campaign) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  if (mediaSource && srcW > 0 && srcH > 0) {
    const scale = Math.max(w / srcW, h / srcH);
    const drawW = srcW * scale;
    const drawH = srcH * scale;
    const dx = x + (w - drawW) * 0.5;
    const dy = y + (h - drawH) * 0.5;
    ctx.fillStyle = '#14181f';
    ctx.fillRect(x, y, w, h);
    ctx.drawImage(mediaSource, dx, dy, drawW, drawH);
  } else {
    drawNeoPopPosterCard(ctx, x, y, w, h, campaign);
    ctx.restore();
    return;
  }

  const headline = campaign?.headline || '';
  const subtitle = campaign?.subtitle || '';
  if (headline || subtitle) {
    const accent = normalizeColor(campaign?.accentColor, '#ccf73a');
    const barH = Math.max(30, Math.round(h * 0.22));
    const barY = y + h - barH;
    const grad = ctx.createLinearGradient(x, barY - 12, x, y + h);
    grad.addColorStop(0, 'rgba(20, 24, 31, 0.0)');
    grad.addColorStop(0.28, 'rgba(20, 24, 31, 0.86)');
    grad.addColorStop(1, 'rgba(20, 24, 31, 0.94)');
    ctx.fillStyle = grad;
    ctx.fillRect(x, barY - 12, w, barH + 12);

    ctx.fillStyle = accent;
    ctx.fillRect(x, y + h - Math.max(4, Math.round(h * 0.015)), w, Math.max(4, Math.round(h * 0.015)));

    const padX = Math.max(14, Math.round(w * 0.035));
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const headFont = Math.max(14, Math.min(Math.round(barH * 0.45), Math.round(w * 0.06)));
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 ${headFont}px "PingFang SC", "Microsoft YaHei", sans-serif`;
    const mainLine = truncateCanvasText(ctx, headline || subtitle, w - padX * 2);
    ctx.fillText(mainLine, x + padX, barY + barH * (headline && subtitle ? 0.36 : 0.52));

    if (headline && subtitle) {
      const subFont = Math.max(11, Math.round(headFont * 0.62));
      ctx.fillStyle = accent;
      ctx.font = `800 ${subFont}px "PingFang SC", "Microsoft YaHei", sans-serif`;
      const subLine = truncateCanvasText(ctx, subtitle, w - padX * 2);
      ctx.fillText(subLine, x + padX, barY + barH * 0.76);
    }
  }

  ctx.restore();
}

export function createCityAdScreenManager({
  scene = null,
  mixcLayer = null,
  monorailSystem = null,
  riverRush = null,
  getCamera = null,
  getDistrictAt = null,
  sampleGroundY = null,
  isStartMenuActive = null,
  isCommercialEnabled = null,
  onAnalyticsEvent = null,
} = {}) {
  const mobileTier = isMobileTier();
  let disposed = false;

  // 3 处薄片立面覆层组（严格非实体、0 阴影、0 轮廓、0 动态光）
  const overlayGroup = new THREE.Group();
  overlayGroup.name = 'CityAdScreenOverlays';
  overlayGroup.userData.obstacle = false; // collision-allow-passthrough: thin facade LED screen overlay group
  overlayGroup.userData.skipAnimeOutline = true;
  if (scene) scene.add(overlayGroup);

  const overlays = new Map();
  for (let i = 0; i < OVERLAY_SPECS.length; i++) {
    const spec = OVERLAY_SPECS[i];
    let posY = spec.y;
    if (spec.slotId === 'wuxing_main_led' && typeof sampleGroundY === 'function') {
      const g1 = Number(sampleGroundY(-375.3, -215.7));
      const g2 = Number(sampleGroundY(-382.97, -197.1));
      const g3 = Number(sampleGroundY(-379.14, -206.4));
      const valid = [g1, g2, g3].filter(Number.isFinite);
      if (valid.length > 0) {
        posY = Math.max(...valid) + 0.08 + 9.8;
      }
    }

    // 无活动投放时不预先分配高分 overlay Canvas 与 CanvasTexture，首次命中投放再懒创建
    const geo = new THREE.PlaneGeometry(spec.width, spec.height);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: null,
      side: THREE.FrontSide,
    });
    mat.userData.skipAnimeOutline = true;

    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = spec.name;
    mesh.position.set(spec.x, posY, spec.z);
    mesh.rotation.set(0, spec.rotY, 0);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.visible = false;
    mesh.userData.obstacle = false; // collision-allow-passthrough: thin facade LED screen overlay
    mesh.userData.skipAnimeOutline = true;
    mesh.userData.noOutline = true;
    overlayGroup.add(mesh);

    overlays.set(spec.slotId, {
      spec,
      worldPos: new THREE.Vector3(spec.x, posY, spec.z),
      canvas: null,
      canvasTex: null,
      geo,
      mat,
      mesh,
    });
  }

  function ensureOverlayTexture(ov) {
    if (!ov) return false;
    if (ov.canvas && ov.canvasTex) return true;
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') return false;
    const canvas = document.createElement('canvas');
    canvas.width = mobileTier ? Math.min(512, ov.spec.canvasW) : ov.spec.canvasW;
    canvas.height = mobileTier ? Math.min(256, ov.spec.canvasH) : ov.spec.canvasH;
    const canvasTex = new THREE.CanvasTexture(canvas);
    canvasTex.colorSpace = THREE.SRGBColorSpace;
    canvasTex.anisotropy = mobileTier ? 2 : 4;
    ov.canvas = canvas;
    ov.canvasTex = canvasTex;
    return true;
  }

  function releaseOverlayTexture(ov) {
    if (!ov) return;
    if (ov.mat) {
      ov.mat.map = null;
      ov.mat.needsUpdate = true;
    }
    if (ov.canvasTex) {
      try { ov.canvasTex.dispose(); } catch {}
      ov.canvasTex = null;
    }
    if (ov.canvas) {
      ov.canvas.width = 0;
      ov.canvas.height = 0;
      ov.canvas = null;
    }
  }

  const maxActiveVideos = mobileTier ? MAX_ACTIVE_VIDEOS_MOBILE : MAX_ACTIVE_VIDEOS_DESKTOP;
  let mixcAtlasDirty = false;
  let mixcAtlasUploadAcc = 0;
  const _videoRankScratch = [];

  // 每个激活槽位的运行时状态
  // slotId -> { campaign, sig, img, imgLoaded, video, videoTex, videoError, videoDrawAcc, viewDwellSec, lastImpressionAt }
  const activeSlots = new Map();

  const _frustum = new THREE.Frustum();
  const _projScreenMatrix = new THREE.Matrix4();

  function getMixCApi() {
    return mixcLayer?.adCanvasApi || mixcLayer?.group?.userData?.adCanvasApi || null;
  }

  function getMonorailStationsApi() {
    if (!monorailSystem) return null;
    if (monorailSystem.stations && typeof monorailSystem.stations.setStationAdOverlay === 'function') {
      return monorailSystem.stations;
    }
    if (typeof monorailSystem.setStationAdOverlay === 'function') {
      return monorailSystem;
    }
    if (typeof monorailSystem.stations?.group?.userData?.setStationAdOverlay === 'function') {
      return monorailSystem.stations.group.userData;
    }
    return null;
  }

  function getRiverRushMaterialsApi() {
    return riverRush?.materials || getActiveRiverRushMaterials() || null;
  }

  function parseMonorailSlotIndex(slotId) {
    const m = /^monorail_station_(\d+)$/.exec(slotId);
    if (!m) return -1;
    const idx = Number(m[1]);
    return Number.isInteger(idx) && idx >= 0 && idx < 8 ? idx : -1;
  }

  function getSlotWorldAnchor(slotId) {
    const ov = overlays.get(slotId);
    if (ov) return { pos: ov.worldPos, district: ov.spec.district };

    const stIdx = parseMonorailSlotIndex(slotId);
    if (stIdx >= 0) {
      const meta = monorailSystem?.stations?.stationsMeta?.[stIdx];
      const p = meta?.platformCenter || meta?.groundPadPos || null;
      if (p) {
        return {
          pos: p,
          district: meta?.name || `龙城云轨 ${stIdx + 1} 号站`,
        };
      }
    }

    if (STATIC_SLOT_ANCHORS[slotId]) {
      return STATIC_SLOT_ANCHORS[slotId];
    }
    return null;
  }

  function unmountSlotVideo(state) {
    if (!state) return;
    if (state.video) {
      try {
        state.video.pause();
        state.video.removeAttribute('src');
        state.video.src = '';
        state.video.load();
      } catch {
        /* ignore */
      }
      state.video = null;
    }
    if (state.videoTex) {
      try {
        state.videoTex.dispose();
      } catch {
        /* ignore */
      }
      state.videoTex = null;
    }
  }

  function mountSlotVideo(slotId, state) {
    if (!state || state.video || state.videoError || !state.videoUrl) return false;
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
      state.videoError = true;
      return false;
    }
    const c = state.campaign;
    const video = document.createElement('video');
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    video.crossOrigin = 'anonymous';
    video.preload = 'metadata';
    video.setAttribute('muted', '');
    video.setAttribute('playsinline', '');
    video.setAttribute('webkit-playsinline', '');
    state.video = video;

    if (overlays.has(slotId) && !c.headline && !c.subtitle) {
      const vTex = new THREE.VideoTexture(video);
      vTex.colorSpace = THREE.SRGBColorSpace;
      vTex.minFilter = THREE.LinearFilter;
      vTex.magFilter = THREE.LinearFilter;
      state.videoTex = vTex;
    }

    video.addEventListener('loadeddata', () => {
      if (disposed || activeSlots.get(slotId) !== state || state.video !== video) return;
      paintSlot(slotId, state);
    });
    video.addEventListener('error', () => {
      if (disposed || activeSlots.get(slotId) !== state || state.video !== video) return;
      state.videoError = true;
      unmountSlotVideo(state);
      paintSlot(slotId, state);
    });

    video.src = state.videoUrl;
    return true;
  }

  function teardownSlotMedia(state) {
    if (!state) return;
    unmountSlotVideo(state);
    if (state.img) {
      try {
        state.img.onload = null;
        state.img.onerror = null;
        state.img.src = '';
      } catch {}
      state.img = null;
    }
    state.imgLoaded = false;
    state.videoUrl = '';
  }

  function restoreSlotDefault(slotId) {
    if (slotId === 'mixc_west_led' || slotId === 'mixc_ne_led' || slotId === 'mixc_east_posters') {
      getMixCApi()?.redrawDefaultSlot?.(slotId);
      return;
    }
    if (slotId === 'bus_shelter_global') {
      getBusShelterLightboxApi()?.redrawDefault?.();
      return;
    }
    const stIdx = parseMonorailSlotIndex(slotId);
    if (stIdx >= 0) {
      getMonorailStationsApi()?.setStationAdOverlay?.(stIdx, null);
      return;
    }
    if (slotId === 'river_rush_led') {
      const rrMat = getRiverRushMaterialsApi();
      if (rrMat && typeof rrMat.setIdleSponsorBanner === 'function') {
        rrMat.setIdleSponsorBanner(null);
      } else {
        setRiverRushIdleSponsorBanner(null);
      }
      return;
    }
    const ov = overlays.get(slotId);
    if (ov) {
      ov.mesh.visible = false;
      releaseOverlayTexture(ov);
    }
  }

  function drawStateIntoRect(ctx, x, y, w, h, state) {
    const c = state.campaign;
    if (
      state.video &&
      !state.videoError &&
      state.video.readyState >= 2 &&
      state.video.videoWidth > 0 &&
      state.video.videoHeight > 0
    ) {
      drawMediaCoverWithCaption(
        ctx,
        x,
        y,
        w,
        h,
        state.video,
        state.video.videoWidth,
        state.video.videoHeight,
        c
      );
      return;
    }
    if (state.img && state.imgLoaded && state.img.naturalWidth > 0 && state.img.naturalHeight > 0) {
      drawMediaCoverWithCaption(
        ctx,
        x,
        y,
        w,
        h,
        state.img,
        state.img.naturalWidth,
        state.img.naturalHeight,
        c
      );
      return;
    }
    drawNeoPopPosterCard(ctx, x, y, w, h, c);
  }

  function paintSlot(slotId, state, { deferMixCUpload = false } = {}) {
    if (!state || disposed) return;

    // 1. MixC 3 处图集矩形（同图集多屏支持帧尾合并仅 1 次 needsUpdate，最高 15Hz）
    if (slotId === 'mixc_west_led' || slotId === 'mixc_ne_led' || slotId === 'mixc_east_posters') {
      const api = getMixCApi();
      if (!api || !api.canvas || !api.texture) return;
      const rect = api.slots?.[slotId];
      if (!Array.isArray(rect) || rect.length < 4) return;
      const ctx = api.canvas.getContext?.('2d');
      if (!ctx) return;
      drawStateIntoRect(ctx, rect[0], rect[1], rect[2], rect[3], state);
      if (deferMixCUpload) {
        mixcAtlasDirty = true;
      } else {
        api.texture.needsUpdate = true;
      }
      return;
    }

    // 2. 全城共享公交候车亭灯箱
    if (slotId === 'bus_shelter_global') {
      const api = getBusShelterLightboxApi();
      if (!api || !api.canvas || !api.texture) return;
      const ctx = api.canvas.getContext?.('2d');
      if (!ctx) return;
      drawStateIntoRect(ctx, 0, 0, api.canvas.width, api.canvas.height, state);
      api.texture.needsUpdate = true;
      return;
    }

    // 3. 龙城云轨 8 站独立广告区
    const stIdx = parseMonorailSlotIndex(slotId);
    if (stIdx >= 0) {
      const stApi = getMonorailStationsApi();
      if (!stApi || typeof stApi.setStationAdOverlay !== 'function') return;
      stApi.setStationAdOverlay(stIdx, (ctx, box) => {
        drawStateIntoRect(ctx, box.x, box.y, box.w, box.h, state);
      });
      return;
    }

    // 4. 柳江冲冲冲空闲冠名主 LED
    if (slotId === 'river_rush_led') {
      const banner = {
        headline: state.campaign.headline || state.campaign.title,
        subtitle: state.campaign.subtitle,
        accentColor: state.campaign.accentColor,
        draw(ctx, w, h) {
          drawStateIntoRect(ctx, 0, 0, w, h, state);
        },
      };
      const rrMat = getRiverRushMaterialsApi();
      if (rrMat && typeof rrMat.setIdleSponsorBanner === 'function') {
        rrMat.setIdleSponsorBanner(banner);
      } else {
        setRiverRushIdleSponsorBanner(banner);
      }
      return;
    }

    // 5. 步步高 / 五星街薄片展示覆层（按需懒创建 CanvasTexture）
    const ov = overlays.get(slotId);
    if (ov) {
      ov.mesh.visible = true;
      if (
        state.videoTex &&
        state.video &&
        !state.videoError &&
        state.video.readyState >= 2 &&
        !state.campaign.headline &&
        !state.campaign.subtitle
      ) {
        if (ov.mat.map !== state.videoTex) {
          ov.mat.map = state.videoTex;
          ov.mat.needsUpdate = true;
        }
        return;
      }
      if (!ensureOverlayTexture(ov)) return;
      if (ov.mat.map !== ov.canvasTex) {
        ov.mat.map = ov.canvasTex;
        ov.mat.needsUpdate = true;
      }
      if (ov.canvas && ov.canvasTex) {
        const ctx = ov.canvas.getContext?.('2d');
        if (ctx) {
          drawStateIntoRect(ctx, 0, 0, ov.canvas.width, ov.canvas.height, state);
          ov.canvasTex.needsUpdate = true;
        }
      }
    }
  }

  function loadImageIntoState(slotId, state, url) {
    if (!url || typeof Image === 'undefined') return;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    state.img = img;
    state.imgLoaded = false;
    img.onload = () => {
      if (disposed || activeSlots.get(slotId) !== state) return;
      state.imgLoaded = true;
      paintSlot(slotId, state);
    };
    img.onerror = () => {
      if (disposed || activeSlots.get(slotId) !== state) return;
      state.imgLoaded = false;
      paintSlot(slotId, state);
    };
    img.src = url;
  }

  function setupSlotMedia(slotId, state) {
    const c = state.campaign;

    // 先同步绘制 Neo-Pop 兜底卡片，确保首帧无黑屏
    paintSlot(slotId, state);

    if (c.mediaType === 'image' && c.mediaUrl) {
      loadImageIntoState(slotId, state, c.mediaUrl);
      return;
    }

    if (c.mediaType === 'video' && c.mediaUrl) {
      // 若配置了封面图，先加载封面图作为加载态 & 远距静态兜底
      if (c.posterUrl) {
        loadImageIntoState(slotId, state, c.posterUrl);
      }

      if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
        state.videoError = true;
        return;
      }
      // 懒挂载解码器：不立即创建 <video> 与赋 src，由 update() 按距离与全局上限（移动 <=1 路、PC <=3 路）按需挂载/卸载
      state.videoUrl = c.mediaUrl;
      state.videoError = false;
      return;
    }

    // 'text' / 'canvas' 类型直接显示 Neo-Pop 卡片
  }

  function applyCampaigns(campaigns = []) {
    if (disposed) return 0;
    const now = Date.now();
    const list = Array.isArray(campaigns) ? campaigns : [];
    const nextBySlot = new Map();
    // 活动状态接口也可能携带排期，拒绝在关停后才返回的旧商业素材。
    const commercial = isCommercialEnabled?.() === true;

    for (let i = 0; i < list.length; i++) {
      const c = normalizeCampaign(list[i]);
      if (!c || (!commercial && !c.isPlayerBooking) || !isCampaignInWindow(c, now)) continue;
      const prev = nextBySlot.get(c.slotId);
      if (!prev || c.priority > prev.priority) {
        nextBySlot.set(c.slotId, c);
      }
    }

    // 1. 恢复已撤档的屏位
    for (const [slotId, state] of Array.from(activeSlots.entries())) {
      if (!nextBySlot.has(slotId)) {
        teardownSlotMedia(state);
        activeSlots.delete(slotId);
        restoreSlotDefault(slotId);
      }
    }

    // 2. 新增或更新有效屏位
    for (const [slotId, campaign] of nextBySlot.entries()) {
      const sig = campaignSignature(campaign);
      const existing = activeSlots.get(slotId);
      if (existing && existing.sig === sig) {
        existing.campaign = campaign;
        continue;
      }
      if (existing) {
        teardownSlotMedia(existing);
      }
      const nextState = {
        campaign,
        sig,
        img: null,
        imgLoaded: false,
        videoUrl: '',
        video: null,
        videoTex: null,
        videoError: false,
        videoDrawAcc: 0,
        viewDwellSec: 0,
        lastImpressionAt: 0,
      };
      activeSlots.set(slotId, nextState);
      setupSlotMedia(slotId, nextState);
    }

    return activeSlots.size;
  }

  let expiryCheckAcc = 0;

  function update(dt, cameraArg = null) {
    if (disposed || activeSlots.size === 0) return;
    const safeDt = Math.min(0.1, Math.max(0, Number(dt) || 0));
    const cam = cameraArg || getCamera?.() || null;
    const onStartMenu = Boolean(isStartMenuActive?.());
    const now = Date.now();

    // 每 10 秒检查一次投放排期到期
    expiryCheckAcc += safeDt;
    if (expiryCheckAcc >= 10) {
      expiryCheckAcc = 0;
      for (const [slotId, state] of Array.from(activeSlots.entries())) {
        if (!isCampaignInWindow(state.campaign, now)) {
          teardownSlotMedia(state);
          activeSlots.delete(slotId);
          restoreSlotDefault(slotId);
        }
      }
    }

    let hasFrustum = false;
    if (cam && cam.projectionMatrix && cam.matrixWorldInverse) {
      _projScreenMatrix.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
      _frustum.setFromProjectionMatrix(_projScreenMatrix);
      hasFrustum = true;
    }

    // 第一遍：收集候选视频槽位并按距离排序，严格限制全局活跃硬件解码器数量（移动 <=1、PC <=3）
    _videoRankScratch.length = 0;
    const isCameraOutdoorsStreet = Boolean(
      !onStartMenu && cam && Number.isFinite(cam.position?.y) && cam.position.y < 26.0
    );

    for (const [slotId, state] of activeSlots.entries()) {
      const anchor = getSlotWorldAnchor(slotId);
      let inVideoRange = false;
      let inImpressionView = false;
      let dist = Infinity;

      if (!onStartMenu && cam && anchor?.pos) {
        dist = cam.position.distanceTo(anchor.pos);
        const visibleInFrustum = !hasFrustum || _frustum.containsPoint(anchor.pos);
        if (dist <= VIDEO_RANGE_M && visibleInFrustum) {
          inVideoRange = true;
        }
        if (dist <= IMPRESSION_RANGE_M && visibleInFrustum) {
          inImpressionView = true;
        }
      } else if (slotId === 'bus_shelter_global' && isCameraOutdoorsStreet) {
        // 仅户外街道低空（非室内 1802 高层、非开屏标题）才按较低优先级纳入视频候选，不再无视距离强行 15fps 上传
        const cx = cam.position.x;
        const cz = cam.position.z;
        if (Math.abs(cx) <= 1600 && Math.abs(cz) <= 1600) {
          inVideoRange = true;
          dist = VIDEO_RANGE_M * 0.92;
        }
      }

      if (state.videoUrl && !state.videoError && inVideoRange) {
        _videoRankScratch.push({ slotId, state, dist });
      } else if (state.video) {
        // 离开视距/室内/标题界面立即卸载 src 并 load() 释放硬件解码器
        unmountSlotVideo(state);
        paintSlot(slotId, state, { deferMixCUpload: true });
      }

      // 2. 有效观看曝光埋点（<= 120m 且视锥可见持续 >= 2s，每屏位 60s 冷却）
      if (inImpressionView && !state.campaign.isPlayerBooking) {
        state.viewDwellSec += safeDt;
        if (
          state.viewDwellSec >= IMPRESSION_DWELL_SEC &&
          now - state.lastImpressionAt >= IMPRESSION_COOLDOWN_MS
        ) {
          state.lastImpressionAt = now;
          const district =
            state.campaign.slotDistrict ||
            anchor?.district ||
            (anchor?.pos ? getDistrictAt?.(anchor.pos.x, anchor.pos.z) : '') ||
            '柳州城中';
          onAnalyticsEvent?.({
            eventType: 'ad_impression',
            targetId: slotId,
            campaignId: state.campaign.id,
            merchantId: state.campaign.merchantId || '',
            district,
            dwellMs: Math.round(state.viewDwellSec * 1000),
            ts: now,
          });
        }
      } else {
        state.viewDwellSec = 0;
      }
    }

    // 第二遍：按距离取最近 maxActiveVideos 路挂载播放，其余超额解码器立刻卸载释放
    if (_videoRankScratch.length > 1) {
      _videoRankScratch.sort((a, b) => a.dist - b.dist);
    }
    for (let i = 0; i < _videoRankScratch.length; i++) {
      const { slotId, state } = _videoRankScratch[i];
      if (i >= maxActiveVideos) {
        if (state.video) {
          unmountSlotVideo(state);
          paintSlot(slotId, state, { deferMixCUpload: true });
        }
        continue;
      }
      if (!state.video) {
        mountSlotVideo(slotId, state);
      }
      if (!state.video || state.videoError) continue;

      if (state.video.paused) {
        const playRes = state.video.play();
        if (playRes && typeof playRes.catch === 'function') {
          playRes.catch(() => {
            if (disposed || activeSlots.get(slotId) !== state) return;
            state.videoError = true;
            unmountSlotVideo(state);
            paintSlot(slotId, state, { deferMixCUpload: true });
          });
        }
      }

      // 非直接 VideoTexture 槽位按 <=15fps 节流绘制到 Canvas
      const usesDirectVideoTex =
        Boolean(state.videoTex) &&
        overlays.has(slotId) &&
        !state.campaign.headline &&
        !state.campaign.subtitle;
      if (!usesDirectVideoTex && state.video.readyState >= 2) {
        state.videoDrawAcc += safeDt;
        if (state.videoDrawAcc >= 1 / VIDEO_ATLAS_FPS) {
          state.videoDrawAcc = 0;
          const stIdx = parseMonorailSlotIndex(slotId);
          if (stIdx >= 0) {
            getMonorailStationsApi()?.redrawStationAdOverlayNow?.(stIdx);
          } else if (slotId === 'river_rush_led') {
            getRiverRushMaterialsApi()?.renderIdleSponsorNow?.();
          } else {
            paintSlot(slotId, state, { deferMixCUpload: true });
          }
        }
      }
    }

    // 合并万象城 3 屏共享图集上传：每帧最多触发 1 次 texture.needsUpdate（<=15Hz）
    mixcAtlasUploadAcc += safeDt;
    if (mixcAtlasDirty && mixcAtlasUploadAcc >= 1 / VIDEO_ATLAS_FPS) {
      mixcAtlasDirty = false;
      mixcAtlasUploadAcc = 0;
      const mixcApi = getMixCApi();
      if (mixcApi?.texture) mixcApi.texture.needsUpdate = true;
    }
  }

  function getActiveCampaigns() {
    const out = [];
    for (const state of activeSlots.values()) {
      out.push(state.campaign);
    }
    return out;
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const [slotId, state] of activeSlots.entries()) {
      teardownSlotMedia(state);
      restoreSlotDefault(slotId);
    }
    activeSlots.clear();

    for (const ov of overlays.values()) {
      releaseOverlayTexture(ov);
      ov.geo.dispose();
      ov.mat.dispose();
    }
    overlays.clear();
    if (overlayGroup.parent) {
      overlayGroup.parent.remove(overlayGroup);
    }
  }

  return {
    group: overlayGroup,
    applyCampaigns,
    update,
    getActiveCampaigns,
    dispose,
  };
}
