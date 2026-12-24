import { swimStart, swimStep } from '../../game/fishing/AquariumSchool.js';
import { fishSignature } from '../../game/fishing/FishCollection.js';
import * as THREE from 'three';
import { addSeat, addBed } from '../RestSpots.js';
import { placeKeepsake } from '../urban/PaperBoat.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import {
  buildMergedByMaterial,
  createMergedMeshes,
  markShared,
} from '../../player/ProceduralAssetUtils.js';
import { VIEWMODEL_LAYER } from '../../engine/ViewmodelPass.js';
import {
  createExquisiteCatchActor,
  resolveAquariumFishItem,
} from '../../game/ExquisiteFishFactory.js';
import { createScaledCanvas2D, optimizeStaticCanvasTexture } from '../MapTextureUtils.js';
import { buildPlayerApartmentExterior } from './PlayerApartmentExterior.js';
import { createIndoorLightField, injectWarmIndoorLighting } from './ApartmentDaylight.js';

function createBathroomTileTexture() {
  const canvas = makeCanvas(512, 512);
  if (!canvas) return makeFallbackTexture(236, 232, 224);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ede8df';
  ctx.fillRect(0, 0, 512, 512);
  const cell = 128;
  const tones = ['#f5f1ea', '#f0ebe2', '#f7f4ee', '#ece6dc'];
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      ctx.fillStyle = tones[(r * 3 + c * 5) % tones.length];
      ctx.fillRect(c * cell + 3, r * cell + 3, cell - 6, cell - 6);
      // 柔和微石纹
      ctx.strokeStyle = 'rgba(176, 168, 155, 0.16)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(c * cell + 12, r * cell + 34 + (c % 2) * 28);
      ctx.bezierCurveTo(c * cell + 46, r * cell + 20, c * cell + 84, r * cell + 78, c * cell + 116, r * cell + 62);
      ctx.stroke();
    }
  }
  ctx.strokeStyle = 'rgba(164, 156, 144, 0.46)';
  ctx.lineWidth = 3;
  for (let i = 0; i <= 4; i++) {
    ctx.beginPath();
    ctx.moveTo(i * cell, 0);
    ctx.lineTo(i * cell, 512);
    ctx.moveTo(0, i * cell);
    ctx.lineTo(512, i * cell);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2.2, 2.2);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return markShared(optimizeStaticCanvasTexture(tex, { keepCanvas: true, anisotropy: 4 }));
}

/** 江景公寓的首层为门厅，二至十八层为住宅。1802 的窗洞与室内共用一套标高。 */
const SITE_X = -56;
const SITE_Z = 348;
const DEFAULT_GROUND_Y = -2.18;

const TOWER_W = 16.4;
const TOWER_D = 12.6;
const PLINTH_H = 0.24;
const LOBBY_H = 4.5;
const STOREY_H = 3.2;
const PLAYER_FLOOR = 18;
const ROOM_FLOOR_OFFSET_Y = PLINTH_H + LOBBY_H + (PLAYER_FLOOR - 2) * STOREY_H;
const ROOM_W = 10.6;
const ROOM_D = 7.6;
const ROOM_H = 3.05;
const ROOM_CENTER_X = SITE_X;
const ROOM_CENTER_Z = SITE_Z + (TOWER_D - ROOM_D) / 2;

function sampleSiteGroundY(geometryData, mapCtx, x, z) {
  if (mapCtx && typeof mapCtx.sampleGroundY === 'function') {
    const y = mapCtx.sampleGroundY(x, z);
    if (Number.isFinite(y)) return y;
  }
  if (mapCtx?.terrain && typeof mapCtx.terrain.getHeightAt === 'function') {
    const y = mapCtx.terrain.getHeightAt(x, z);
    if (Number.isFinite(y)) return y;
  }
  if (mapCtx && typeof mapCtx.getHeightAt === 'function') {
    const y = mapCtx.getHeightAt(x, z);
    if (Number.isFinite(y)) return y;
  }
  if (geometryData?.terrain?.heights && geometryData?.terrain?.grid) {
    const g = geometryData.terrain.grid;
    const cols = g.cols || g.nx || 0;
    const rows = g.rows || g.nz || 0;
    if (cols > 1 && rows > 1 && Number.isFinite(g.minX) && Number.isFinite(g.maxX)) {
      const u = THREE.MathUtils.clamp((x - g.minX) / (g.maxX - g.minX), 0, 1);
      const v = THREE.MathUtils.clamp((z - g.minZ) / (g.maxZ - g.minZ), 0, 1);
      const c = Math.round(u * (cols - 1));
      const r = Math.round(v * (rows - 1));
      const h = geometryData.terrain.heights[r * cols + c];
      if (Number.isFinite(h)) return h;
    }
  }
  return DEFAULT_GROUND_Y;
}

function makeCanvas(w, h) {
  const surf = createScaledCanvas2D(w, h);
  return surf ? surf.canvas : null;
}

function makeFallbackTexture(r, g, b, a = 255) {
  const data = new Uint8Array([r, g, b, a]);
  const tex = new THREE.DataTexture(data, 1, 1);
  tex.needsUpdate = true;
  return tex;
}

function createSignboardTexture() {
  const canvas = makeCanvas(512, 128);
  if (!canvas) return makeFallbackTexture(36, 44, 56);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#1e2633';
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = '#d4b274';
  ctx.lineWidth = 4;
  ctx.strokeRect(8, 8, 496, 112);

  ctx.fillStyle = '#f8ecd4';
  ctx.font = 'bold 42px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('柳江湾景公寓', 256, 50);

  ctx.fillStyle = '#d4b274';
  ctx.font = '600 18px "Inter", "Helvetica Neue", sans-serif';
  ctx.fillText('LIUJIANG BAYVIEW RESIDENCES', 256, 94);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return optimizeStaticCanvasTexture(tex, { keepCanvas: true, anisotropy: 4 });
}

function createHerringboneFloorTexture() {
  const canvas = makeCanvas(512, 512);
  if (!canvas) return makeFallbackTexture(196, 152, 108);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ba8c5e';
  ctx.fillRect(0, 0, 512, 512);

  // 高清人字拼暖橡木地板贴图（无缝平铺）
  const tones = ['#c89b6e', '#be8f61', '#cda275', '#b48456', '#c39567', '#d1a77c'];
  const colW = 64;
  const rowH = 32;
  let idx = 0;

  for (let col = -1; col <= 8; col++) {
    const dir = col % 2 === 0 ? 1 : -1;
    const x0 = col * colW;
    for (let row = -2; row <= 18; row++) {
      const y0 = row * rowH;
      const tone = tones[(idx * 7 + col * 3 + row * 5 + 99) % tones.length];
      idx++;

      ctx.save();
      ctx.beginPath();
      if (dir === 1) {
        ctx.moveTo(x0, y0);
        ctx.lineTo(x0 + colW, y0 + rowH);
        ctx.lineTo(x0 + colW, y0 + rowH * 2);
        ctx.lineTo(x0, y0 + rowH);
      } else {
        ctx.moveTo(x0, y0 + rowH);
        ctx.lineTo(x0 + colW, y0);
        ctx.lineTo(x0 + colW, y0 + rowH);
        ctx.lineTo(x0, y0 + rowH * 2);
      }
      ctx.closePath();
      ctx.fillStyle = tone;
      ctx.fill();

      // 细腻顺纹木纤维
      ctx.clip();
      ctx.strokeStyle = 'rgba(92, 58, 28, 0.14)';
      ctx.lineWidth = 1.2;
      for (let g = 0; g < 6; g++) {
        const gy = y0 + g * 8 - 4;
        ctx.beginPath();
        if (dir === 1) {
          ctx.moveTo(x0 - 4, gy);
          ctx.lineTo(x0 + colW + 4, gy + rowH);
        } else {
          ctx.moveTo(x0 - 4, gy + rowH);
          ctx.lineTo(x0 + colW + 4, gy);
        }
        ctx.stroke();
      }

      // 木板微倒角缝线
      ctx.strokeStyle = 'rgba(72, 46, 22, 0.36)';
      ctx.lineWidth = 1.3;
      ctx.stroke();
      ctx.restore();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3.6, 2.8);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return optimizeStaticCanvasTexture(tex, { keepCanvas: true, anisotropy: 4 });
}

const HOME_THEME_SPECS = Object.freeze({
  native_oak: Object.freeze({
    id: 'native_oak',
    name: '原木清新江景',
    wallTint: 0xffffff,
    solidTint: 0xffffff,
    fillColorDay: 0xfff8ee,
    fillColorNight: 0xffe8c8,
    fillDay: 0.46,
    fillNight: 0.94,
    lampEmissive: 0xffe4ad,
  }),
  cream_french: Object.freeze({
    id: 'cream_french',
    name: '奶油法式江景',
    wallTint: 0xfffaf3,
    solidTint: 0xfdf6ec,
    fillColorDay: 0xfff6ee,
    fillColorNight: 0xffe6d2,
    fillDay: 0.50,
    fillNight: 0.98,
    lampEmissive: 0xffedd0,
  }),
  industrial_loft: Object.freeze({
    id: 'industrial_loft',
    name: '重工复古 Loft',
    wallTint: 0xb2bac4,
    solidTint: 0xcbc1b6,
    fillColorDay: 0xfff1dc,
    fillColorNight: 0xffd7a3,
    fillDay: 0.48,
    fillNight: 0.96,
    lampEmissive: 0xffc478,
  }),
  bamboo_tea: Object.freeze({
    id: 'bamboo_tea',
    name: '柳州竹木禅意茶室',
    wallTint: 0xf7f0dd,
    solidTint: 0xe6ecd9,
    fillColorDay: 0xfff8e4,
    fillColorNight: 0xffe5b8,
    fillDay: 0.48,
    fillNight: 0.96,
    lampEmissive: 0xffe49e,
  }),
  cyber_esports: Object.freeze({
    id: 'cyber_esports',
    name: '龙城赛博电竞房',
    wallTint: 0x7a8ca8,
    solidTint: 0xb6c4da,
    fillColorDay: 0xe2f7ff,
    fillColorNight: 0xc6eeff,
    fillDay: 0.50,
    fillNight: 0.94,
    lampEmissive: 0xccf73a,
  }),
});

const _themeFloorTexCache = new Map();

function normalizeHomeThemeId(rawId) {
  const s = String(rawId || '').trim().toLowerCase();
  if (s === 'cream_riverside' || s === 'cream_french') return 'cream_french';
  if (s === 'industrial_loft' || s === 'loft') return 'industrial_loft';
  if (s === 'bamboo_tea' || s === 'liuzhou_bamboo') return 'bamboo_tea';
  if (s === 'cyber_esports' || s === 'cyber') return 'cyber_esports';
  return 'native_oak';
}

function getThemeFloorTexture(themeId) {
  const tid = normalizeHomeThemeId(themeId);
  if (_themeFloorTexCache.has(tid)) return _themeFloorTexCache.get(tid);
  if (tid === 'native_oak') {
    const tex = markShared(createHerringboneFloorTexture());
    _themeFloorTexCache.set(tid, tex);
    return tex;
  }
  const canvas = makeCanvas(512, 512);
  if (!canvas) {
    const fb = markShared(makeFallbackTexture(200, 185, 160));
    _themeFloorTexCache.set(tid, fb);
    return fb;
  }
  const ctx = canvas.getContext('2d');
  if (tid === 'cream_french') {
    ctx.fillStyle = '#ece0cd';
    ctx.fillRect(0, 0, 512, 512);
    const tones = ['#f5ece0', '#ede2d0', '#f8f2e8', '#e5d7c1'];
    for (let c = 0; c < 8; c++) {
      for (let r = 0; r < 16; r++) {
        ctx.fillStyle = tones[(c * 3 + r * 5) % tones.length];
        ctx.fillRect(c * 64 + 1, r * 32 + 1, 62, 30);
        ctx.strokeStyle = 'rgba(176, 152, 122, 0.26)';
        ctx.lineWidth = 1;
        ctx.strokeRect(c * 64 + 1, r * 32 + 1, 62, 30);
      }
    }
  } else if (tid === 'industrial_loft') {
    ctx.fillStyle = '#5c6068';
    ctx.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 4; x++) {
        const shade = 86 + ((x * 7 + y * 11) % 16);
        ctx.fillStyle = `rgb(${shade}, ${shade + 3}, ${shade + 7})`;
        ctx.fillRect(x * 128 + 2, y * 128 + 2, 124, 124);
      }
    }
    ctx.strokeStyle = 'rgba(28, 32, 38, 0.45)';
    ctx.lineWidth = 3;
    for (let i = 0; i <= 4; i++) {
      ctx.beginPath();
      ctx.moveTo(i * 128, 0);
      ctx.lineTo(i * 128, 512);
      ctx.moveTo(0, i * 128);
      ctx.lineTo(512, i * 128);
      ctx.stroke();
    }
  } else if (tid === 'bamboo_tea') {
    ctx.fillStyle = '#c8b689';
    ctx.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 512; y += 8) {
      ctx.fillStyle = y % 16 === 0 ? '#d2c297' : '#bea97b';
      ctx.fillRect(0, y, 512, 6);
    }
    ctx.strokeStyle = '#3b4a36';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, 246, 502);
    ctx.strokeRect(261, 5, 246, 502);
  } else {
    // cyber_esports
    ctx.fillStyle = '#1b2230';
    ctx.fillRect(0, 0, 512, 512);
    ctx.strokeStyle = 'rgba(204, 247, 58, 0.22)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= 8; i++) {
      const p = i * 64;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, 512);
      ctx.moveTo(0, p);
      ctx.lineTo(512, p);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.16)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 8; i++) {
      ctx.strokeRect(i * 64 + 8, i * 64 + 8, 48, 48);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3.6, 2.8);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  const opt = markShared(optimizeStaticCanvasTexture(tex, { keepCanvas: true, anisotropy: 4 }));
  _themeFloorTexCache.set(tid, opt);
  return opt;
}

const AQUARIUM_TIER_SPECS = Object.freeze({
  tank_8: Object.freeze({ id: 'tank_8', slots: 8, scaleX: 0.84, tankScaleY: 0.92, centerX: 1.825, halfW: 0.75, swimHalfX: 0.54 }),
  tank_12: Object.freeze({ id: 'tank_12', slots: 12, scaleX: 0.96, tankScaleY: 1.04, centerX: 1.825, halfW: 0.85, swimHalfX: 0.64 }),
  tank_18: Object.freeze({ id: 'tank_18', slots: 18, scaleX: 1.08, tankScaleY: 1.16, centerX: 1.825, halfW: 0.95, swimHalfX: 0.74 }),
  tank_24: Object.freeze({ id: 'tank_24', slots: 24, scaleX: 1.20, tankScaleY: 1.28, centerX: 1.825, halfW: 1.05, swimHalfX: 0.84 }),
});

function normalizeAquariumTier(tierIdOrSlots) {
  if (typeof tierIdOrSlots === 'number') {
    if (tierIdOrSlots >= 24) return 'tank_24';
    if (tierIdOrSlots >= 18) return 'tank_18';
    if (tierIdOrSlots >= 12) return 'tank_12';
    return 'tank_8';
  }
  const s = String(tierIdOrSlots || '').trim().toLowerCase();
  if (s === 'tank_24' || s === '24') return 'tank_24';
  if (s === 'tank_18' || s === '18') return 'tank_18';
  if (s === 'tank_12' || s === '12') return 'tank_12';
  return 'tank_8';
}

const MINI_CAR_PALETTE = Object.freeze({
  countach: Object.freeze({ body: 0xffd12a, cabin: 0x1e2530, trim: 0xff4d5a, sport: true }),
  ae86: Object.freeze({ body: 0xf8f8f5, cabin: 0x1b1e24, trim: 0x14181f, sport: true }),
  porsche911: Object.freeze({ body: 0xe63946, cabin: 0x1c212b, trim: 0xf1faee, sport: true }),
  gtr: Object.freeze({ body: 0x2563eb, cabin: 0x181e28, trim: 0xccf73a, sport: true }),
  rx7: Object.freeze({ body: 0xf97316, cabin: 0x1a1e25, trim: 0xfef08a, sport: true }),
  supra: Object.freeze({ body: 0x10b981, cabin: 0x182026, trim: 0xccf73a, sport: true }),
  civic: Object.freeze({ body: 0xf4f6f9, cabin: 0x1e2430, trim: 0xef4444, sport: true }),
  miniev: Object.freeze({ body: 0xf2aec4, cabin: 0xf8f6ef, trim: 0x3ec47b, sport: false }),
  baojune100: Object.freeze({ body: 0x38bdf8, cabin: 0xf4f6f9, trim: 0xccf73a, sport: false }),
  nightvan: Object.freeze({ body: 0xf59e0b, cabin: 0x222933, trim: 0xff4d5a, sport: false }),
  flowertruck: Object.freeze({ body: 0xf472b6, cabin: 0xfff5f8, trim: 0x00b894, sport: false }),
  yepcamp: Object.freeze({ body: 0x4d7c5c, cabin: 0xf4efe2, trim: 0xf59e0b, sport: false }),
  ninebot: Object.freeze({ body: 0xf4f6f9, cabin: 0x14181f, trim: 0xccf73a, sport: false }),
});

function createDefaultPhotoCardTexture(slotIndex) {
  const canvas = makeCanvas(384, 240);
  if (!canvas) return markShared(makeFallbackTexture(220, 232, 242));
  const ctx = canvas.getContext('2d');
  const palettes = [
    { top: '#78b8d6', mid: '#cde4dc', hill: '#4d7f76', title: '百里柳江 · 航拍展位 01', sub: '使用无人机拍摄明信片即可装裱上墙' },
    { top: '#f0b878', mid: '#f8dfc0', hill: '#6e5c64', title: '文惠晚霞 · 航拍展位 02', sub: '支持一键保存高清无 HUD 实景大片' },
    { top: '#2b4a78', mid: '#4e7ea8', hill: '#1f334d', title: '龙城夜色 · 航拍展位 03', sub: '地王 303m 与窑埠古镇全景留念' },
  ];
  const p = palettes[slotIndex % palettes.length];
  const grad = ctx.createLinearGradient(0, 0, 0, 240);
  grad.addColorStop(0, p.top);
  grad.addColorStop(0.68, p.mid);
  grad.addColorStop(1, '#ffffff');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 384, 240);

  // Stylized karst peaks silhouette
  ctx.fillStyle = p.hill;
  ctx.beginPath();
  ctx.moveTo(0, 178);
  ctx.quadraticCurveTo(64, 92, 128, 152);
  ctx.quadraticCurveTo(192, 74, 260, 146);
  ctx.quadraticCurveTo(324, 98, 384, 154);
  ctx.lineTo(384, 190);
  ctx.lineTo(0, 190);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 184, 384, 56);
  ctx.fillStyle = '#14181f';
  ctx.font = 'bold 18px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(p.title, 14, 208);
  ctx.fillStyle = '#5b6675';
  ctx.font = '600 12px "PingFang SC", sans-serif';
  ctx.fillText(p.sub, 14, 228);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return markShared(optimizeStaticCanvasTexture(tex, { keepCanvas: true }));
}

function createDeskScreenTexture(variant = 'city_map') {
  const canvas = makeCanvas(512, 320);
  if (!canvas) return markShared(makeFallbackTexture(26, 36, 52));
  const ctx = canvas.getContext('2d');
  // 深海炭黑工作室 UI 底色
  const bg = ctx.createLinearGradient(0, 0, 512, 320);
  bg.addColorStop(0, '#0f1622');
  bg.addColorStop(1, '#182436');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 320);

  // 顶部极简任务栏
  ctx.fillStyle = '#141c2a';
  ctx.fillRect(0, 0, 512, 36);
  ctx.fillStyle = '#ccf73a';
  ctx.fillRect(14, 11, 14, 14);
  ctx.fillStyle = '#f1f5f9';
  ctx.font = 'bold 14px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  if (variant === 'city_map') {
    ctx.fillText('网上柳州 · 3D 城建地图与实时江景数据', 38, 18);
    ctx.fillStyle = '#38bdf8';
    ctx.textAlign = 'right';
    ctx.font = 'bold 12px "Inter", monospace';
    ctx.fillText('LIVE 60 FPS · 24.3°N', 496, 18);

    // 左侧：百里柳江 U 形荧光水系雷达地图卡片
    ctx.fillStyle = '#131d2c';
    ctx.fillRect(16, 48, 296, 252);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.lineWidth = 2;
    ctx.strokeRect(16, 48, 296, 252);
    // 网格线
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.10)';
    ctx.lineWidth = 1;
    for (let x = 56; x < 312; x += 40) {
      ctx.beginPath(); ctx.moveTo(x, 48); ctx.lineTo(x, 300); ctx.stroke();
    }
    for (let y = 88; y < 300; y += 40) {
      ctx.beginPath(); ctx.moveTo(16, y); ctx.lineTo(312, y); ctx.stroke();
    }
    // 柳江 U 形河道发光描边
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 18;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(42, 86);
    ctx.bezierCurveTo(78, 255, 246, 255, 286, 86);
    ctx.stroke();
    ctx.strokeStyle = '#8ef0ff';
    ctx.lineWidth = 4;
    ctx.stroke();
    // 3 处地标节点标注
    const pins = [
      [96, 198, '#ccf73a', '风情港'],
      [164, 212, '#ff6b78', '文惠桥'],
      [252, 148, '#f59e0b', '窑埠古镇'],
    ];
    ctx.textAlign = 'left';
    for (const [px, py, col, lbl] of pins) {
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(px, py, 6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 11px "PingFang SC", sans-serif';
      ctx.fillText(lbl, px + 10, py + 1);
    }

    // 右侧：实时数据遥测与柱状图面板
    ctx.fillStyle = '#131d2c';
    ctx.fillRect(326, 48, 170, 118);
    ctx.strokeStyle = 'rgba(204, 247, 58, 0.45)';
    ctx.lineWidth = 2;
    ctx.strokeRect(326, 48, 170, 118);
    ctx.fillStyle = '#ccf73a';
    ctx.font = 'bold 12px "PingFang SC", sans-serif';
    ctx.fillText('1802 气象与江景监测', 338, 68);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 26px "Inter", sans-serif';
    ctx.fillText('24°C', 338, 106);
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 11px "PingFang SC", sans-serif';
    ctx.fillText('海拔 55.9m · 东门滨江', 338, 134);
    ctx.fillText('江风 3.2m/s · 能见度优', 338, 152);

    ctx.fillStyle = '#131d2c';
    ctx.fillRect(326, 178, 170, 122);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.strokeRect(326, 178, 170, 122);
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 12px "PingFang SC", sans-serif';
    ctx.fillText('车库与置业资产趋势', 338, 198);
    const bars = [44, 62, 54, 78, 70, 88, 96];
    for (let i = 0; i < bars.length; i++) {
      const bh = bars[i] * 0.72;
      ctx.fillStyle = i >= 5 ? '#ccf73a' : '#38bdf8';
      ctx.fillRect(338 + i * 21, 286 - bh, 13, bh);
    }
  } else {
    ctx.fillText('柳州黑胶音频播放器 & 潮改工作台', 38, 18);
    ctx.fillStyle = '#ccf73a';
    ctx.textAlign = 'right';
    ctx.font = 'bold 12px "Inter", monospace';
    ctx.fillText('HI-RES 96kHz', 496, 18);

    // 左侧：黑胶唱片封面 + 播控歌单
    ctx.fillStyle = '#131d2c';
    ctx.fillRect(16, 48, 224, 252);
    ctx.strokeStyle = 'rgba(204, 247, 58, 0.40)';
    ctx.lineWidth = 2;
    ctx.strokeRect(16, 48, 224, 252);
    // 唱片圆盘
    ctx.fillStyle = '#0c1018';
    ctx.beginPath(); ctx.arc(128, 132, 62, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#2d3b4e';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(128, 132, 46, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(128, 132, 34, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#f472b6';
    ctx.beginPath(); ctx.arc(128, 132, 22, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ccf73a';
    ctx.beginPath(); ctx.arc(128, 132, 7, 0, Math.PI * 2); ctx.fill();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 15px "PingFang SC", sans-serif';
    ctx.fillText('百里柳江夜航 · Lo-Fi Mix', 128, 218);
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 11px "PingFang SC", sans-serif';
    ctx.fillText('东门老街雨后 · 紫荆花开四月', 128, 240);
    // 播放进度条
    ctx.fillStyle = '#263244';
    ctx.fillRect(36, 266, 184, 8);
    ctx.fillStyle = '#ccf73a';
    ctx.fillRect(36, 266, 122, 8);

    // 右侧：实时霓虹频谱仪 + 车漆潮改色板
    ctx.fillStyle = '#131d2c';
    ctx.fillRect(254, 48, 242, 132);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.strokeRect(254, 48, 242, 132);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 12px "PingFang SC", sans-serif';
    ctx.fillText('STUDIO SPECTRUM EQ', 268, 68);
    const eq = [32, 58, 76, 48, 86, 68, 92, 60, 78, 52, 66, 40];
    for (let i = 0; i < eq.length; i++) {
      const eh = eq[i] * 0.85;
      ctx.fillStyle = i % 3 === 0 ? '#ccf73a' : i % 3 === 1 ? '#38bdf8' : '#f472b6';
      ctx.fillRect(268 + i * 18, 168 - eh, 11, eh);
    }

    ctx.fillStyle = '#131d2c';
    ctx.fillRect(254, 192, 242, 108);
    ctx.strokeStyle = 'rgba(244, 114, 182, 0.38)';
    ctx.strokeRect(254, 192, 242, 108);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 12px "PingFang SC", sans-serif';
    ctx.fillText('桂B 车库潮改涂装预设', 268, 214);
    const swatches = ['#ccf73a', '#f472b6', '#38bdf8', '#f59e0b', '#00b894', '#e11d48'];
    for (let i = 0; i < swatches.length; i++) {
      ctx.fillStyle = swatches[i];
      ctx.fillRect(268 + i * 36, 236, 28, 28);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = i === 0 ? 2.5 : 1;
      ctx.strokeRect(268 + i * 36, 236, 28, 28);
    }
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 11px "PingFang SC", sans-serif';
    ctx.fillText('已同步 1802 车模墙与车库展厅', 268, 284);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return markShared(optimizeStaticCanvasTexture(tex, { keepCanvas: true }));
}

function createRiverPrint() {
  const canvas = makeCanvas(720, 480);
  if (!canvas) return makeFallbackTexture(208, 207, 178);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#f3e4c7';
  ctx.fillRect(0, 0, 720, 480);
  ctx.save();
  ctx.beginPath();
  ctx.rect(28, 24, 664, 360);
  ctx.clip();
  ctx.fillStyle = '#d5ddd1';
  ctx.fillRect(28, 24, 664, 360);
  ctx.fillStyle = '#e0aa69';
  ctx.beginPath();
  ctx.arc(535, 125, 52, 0, Math.PI * 2);
  ctx.fill();
  for (const [base, height, color] of [[253, 73, '#95b1a5'], [293, 49, '#608e85']]) {
    ctx.beginPath();
    ctx.moveTo(28, base);
    for (let x = 28; x <= 692; x += 4) {
      const ridge = Math.pow(0.5 + 0.5 * Math.cos(x / 54 + base), 3);
      ctx.lineTo(x, base - height * ridge - Math.sin(x / 16) * 4);
    }
    ctx.lineTo(692, 380); ctx.lineTo(28, 380); ctx.fillStyle = color; ctx.fill();
  }
  ctx.fillStyle = '#85b9b2'; ctx.fillRect(28, 286, 664, 98);
  ctx.strokeStyle = '#b9694b'; ctx.lineWidth = 7;
  for (const x of [122, 325]) {
    ctx.beginPath(); ctx.moveTo(x, 290); ctx.quadraticCurveTo(x + 102, 167, x + 203, 290); ctx.stroke();
    ctx.lineWidth = 2;
    for (let i = 1; i <= 7; i++) {
      const t = i / 8;
      ctx.beginPath(); ctx.moveTo(x + 203*t, 290 - 246*t*(1-t)); ctx.lineTo(x + 203*t, 288); ctx.stroke();
    }
    ctx.lineWidth = 7;
  }
  ctx.fillStyle = '#855747'; ctx.fillRect(64, 287, 543, 7);
  ctx.restore();
  ctx.fillStyle = '#445d54'; ctx.font = '500 27px "Songti SC", serif'; ctx.fillText('柳 江 · 文 惠 桥', 30, 438);
  ctx.font = '15px Georgia, serif'; ctx.textAlign = 'right'; ctx.fillText('LIUZHOU', 690, 438);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return optimizeStaticCanvasTexture(texture, { keepCanvas: true });
}

function createRaindropTexture() {
  const canvas = makeCanvas(256, 256);
  if (!canvas) {
    const data = new Uint8Array(64 * 64 * 4);
    for (let i = 0; i < 64 * 64; i++) {
      const drop = ((i * 73) % 97) === 0 ? 180 : 0;
      data[i * 4] = 215;
      data[i * 4 + 1] = 232;
      data[i * 4 + 2] = 248;
      data[i * 4 + 3] = drop;
    }
    const tex = new THREE.DataTexture(data, 64, 64);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.needsUpdate = true;
    return tex;
  }
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 256, 256);
  let seed = 180205;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 110; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const r = 1.2 + rand() * 2.6;
    const streak = 6 + rand() * 26;
    const grad = ctx.createLinearGradient(x, y - streak, x, y + r);
    grad.addColorStop(0, 'rgba(220, 238, 255, 0)');
    grad.addColorStop(0.75, 'rgba(220, 238, 255, 0.35)');
    grad.addColorStop(1, 'rgba(245, 252, 255, 0.78)');
    ctx.strokeStyle = grad;
    ctx.lineWidth = r * 0.75;
    ctx.beginPath();
    ctx.moveTo(x, y - streak);
    ctx.lineTo(x, y);
    ctx.stroke();

    ctx.fillStyle = 'rgba(240, 249, 255, 0.72)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3.5, 1.6);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return optimizeStaticCanvasTexture(tex, { keepCanvas: true });
}

function createDefaultIdCardTexture() {
  const canvas = makeCanvas(512, 320);
  if (!canvas) return makeFallbackTexture(242, 236, 224);
  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 512, 320);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(1, '#eef5fb');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 320);

  // 顶部电光青柠 + 炭黑标题栏（Anime Neo-Pop 市民通行证风格）
  ctx.fillStyle = '#ccf73a';
  ctx.fillRect(0, 0, 512, 58);
  ctx.fillStyle = '#14181f';
  ctx.fillRect(0, 56, 512, 4);
  ctx.font = 'bold 22px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('网上柳州 · 市民通行证', 22, 30);

  ctx.fillStyle = '#14181f';
  ctx.fillRect(352, 14, 140, 30);
  ctx.fillStyle = '#ccf73a';
  ctx.font = 'bold 14px "Inter", "PingFang SC", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('LIUZHOU · 桂B', 422, 30);

  // 左侧市民信息
  ctx.textAlign = 'left';
  ctx.fillStyle = '#00a383';
  ctx.font = 'bold 13px "PingFang SC", sans-serif';
  ctx.fillText('姓名 CITIZEN NAME', 24, 92);
  ctx.fillStyle = '#14181f';
  ctx.font = 'bold 26px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('柳州新市民', 24, 122);

  ctx.fillStyle = '#00a383';
  ctx.font = 'bold 13px "PingFang SC", sans-serif';
  ctx.fillText('居民编号 RESIDENT NO.', 24, 160);
  ctx.fillStyle = '#14181f';
  ctx.font = 'bold 20px "Inter", monospace';
  ctx.fillText('45020220260001', 24, 188);

  ctx.fillStyle = '#00a383';
  ctx.font = 'bold 13px "PingFang SC", sans-serif';
  ctx.fillText('住址 RESIDENCE', 24, 224);
  ctx.fillStyle = '#2b3a4a';
  ctx.font = 'bold 17px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('柳江湾景公寓 1802 室', 24, 250);

  // 底部签发胶囊与朱红印章
  ctx.fillStyle = '#e8eef5';
  ctx.fillRect(22, 272, 236, 30);
  ctx.fillStyle = '#475569';
  ctx.font = 'bold 13px "PingFang SC", sans-serif';
  ctx.fillText('签发地：广西柳州 · 1802', 32, 288);

  ctx.strokeStyle = '#d93829';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(298, 252, 28, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#d93829';
  ctx.font = 'bold 12px "PingFang SC", serif';
  ctx.textAlign = 'center';
  ctx.fillText('龙城核准', 298, 253);

  // 右侧晴空蓝证件照人像框
  ctx.fillStyle = '#ccf73a';
  ctx.fillRect(360, 84, 130, 164);
  ctx.fillStyle = '#5aa8e6';
  ctx.fillRect(354, 78, 130, 164);
  // 清晰人物半身像剪影
  ctx.fillStyle = '#ffe2c6';
  ctx.beginPath();
  ctx.arc(419, 136, 26, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.arc(419, 128, 26, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(419, 238, 46, Math.PI, 0);
  ctx.fill();
  ctx.strokeStyle = '#14181f';
  ctx.lineWidth = 3;
  ctx.strokeRect(354, 78, 130, 164);

  // 外炭黑硬描边
  ctx.strokeStyle = '#14181f';
  ctx.lineWidth = 5;
  ctx.strokeRect(3, 3, 506, 314);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return markShared(tex);
}

const AQUARIUM_LIGHT_PRESETS = Object.freeze([
  Object.freeze({
    id: 'daylight',
    label: 'ADA 森系日光',
    topHex: '#7be8db',
    midHex: '#157678',
    botHex: '#07353d',
    mistRgba: 'rgba(198, 255, 245, 0.42)',
    bloomRgba: 'rgba(224, 255, 248, 0.64)',
    ledColor: 0xf0fffb,
    causticColor: 0xc2fff4,
    causticOpacity: 0.20,
    surfaceColor: 0xbafaf0,
    trimColor: 0xccf73a,
    kickColor: 0xffdea6,
  }),
  Object.freeze({
    id: 'deepblue',
    label: '深海幽蓝',
    topHex: '#46baf0',
    midHex: '#0e427c',
    botHex: '#041736',
    mistRgba: 'rgba(148, 224, 255, 0.36)',
    bloomRgba: 'rgba(166, 232, 255, 0.58)',
    ledColor: 0xb8eaff,
    causticColor: 0x86d8ff,
    causticOpacity: 0.23,
    surfaceColor: 0x90deff,
    trimColor: 0x38bdf8,
    kickColor: 0x8ad8ff,
  }),
  Object.freeze({
    id: 'golden',
    label: '锦鲤夕照暖金',
    topHex: '#f6cb78',
    midHex: '#2c6d5c',
    botHex: '#0c2b27',
    mistRgba: 'rgba(255, 232, 168, 0.38)',
    bloomRgba: 'rgba(255, 242, 192, 0.62)',
    ledColor: 0xfff3cc,
    causticColor: 0xffe6a0,
    causticOpacity: 0.22,
    surfaceColor: 0xffe8ae,
    trimColor: 0xf59e0b,
    kickColor: 0xffce7a,
  }),
]);

function createAquariumBackdropTexture(preset) {
  const canvas = makeCanvas(512, 256);
  if (!canvas) {
    const col = new THREE.Color(preset.midHex);
    return markShared(makeFallbackTexture(Math.round(col.r * 255), Math.round(col.g * 255), Math.round(col.b * 255)));
  }
  const g = canvas.getContext('2d');

  // 1) ADA 磨砂背光玻璃膜高阶渐变（上端柔和乳白散射光带 -> 通透水色 -> 沉静水底）
  const bg = g.createLinearGradient(0, 0, 0, 256);
  bg.addColorStop(0, '#eefefb');
  bg.addColorStop(0.11, preset.topHex);
  bg.addColorStop(0.42, preset.midHex);
  bg.addColorStop(0.82, preset.botHex);
  bg.addColorStop(1, '#03151b');
  g.fillStyle = bg;
  g.fillRect(0, 0, 512, 256);

  // 2) ADA Solar RGB 悬浮顶灯宽幅柔光穹顶散射
  const bloom = g.createRadialGradient(256, 10, 24, 256, 56, 295);
  bloom.addColorStop(0, preset.bloomRgba);
  bloom.addColorStop(0.45, preset.mistRgba || 'rgba(210, 255, 248, 0.24)');
  bloom.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = bloom;
  g.fillRect(0, 0, 512, 256);

  // 3) 细腻水下丁达尔光束（7 缕宽窄交错、边缘羽化）
  g.save();
  for (let i = 0; i < 7; i++) {
    const rx = 44 + i * 72;
    const spread = 16 + (i % 3) * 10;
    const beam = g.createLinearGradient(rx, 0, rx - 34, 218);
    beam.addColorStop(0, `rgba(255,255,255,${0.14 + (i % 2) * 0.05})`);
    beam.addColorStop(0.55, 'rgba(225,255,250,0.045)');
    beam.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = beam;
    g.beginPath();
    g.moveTo(rx - spread * 0.5, 0);
    g.lineTo(rx + spread * 0.8, 0);
    g.lineTo(rx - spread * 0.2 - 22, 224);
    g.lineTo(rx - spread * 1.4 - 28, 224);
    g.closePath();
    g.fill();
  }

  // 4) 远景多层喀斯特青龙石山谷虚化剪影（中央明亮留白水径，拉开 3D 景深！）
  g.fillStyle = 'rgba(4, 28, 34, 0.22)';
  g.beginPath();
  g.moveTo(0, 256);
  g.lineTo(0, 146);
  g.bezierCurveTo(54, 118, 126, 132, 188, 182);
  g.bezierCurveTo(234, 212, 282, 214, 330, 178);
  g.bezierCurveTo(388, 134, 456, 116, 512, 148);
  g.lineTo(512, 256);
  g.closePath();
  g.fill();

  // 次远景水草林柔和暗影层
  g.fillStyle = 'rgba(3, 22, 24, 0.30)';
  g.beginPath();
  g.moveTo(0, 256);
  g.lineTo(0, 180);
  g.quadraticCurveTo(84, 152, 168, 206);
  g.quadraticCurveTo(256, 236, 346, 204);
  g.quadraticCurveTo(432, 158, 512, 184);
  g.lineTo(512, 256);
  g.closePath();
  g.fill();

  // 远景柔焦细草影笔触
  g.strokeStyle = 'rgba(110, 230, 190, 0.09)';
  g.lineWidth = 3;
  for (let s = 0; s < 16; s++) {
    const sx = s < 8 ? 16 + s * 22 : 340 + (s - 8) * 22;
    const sh = 64 + (s % 4) * 18;
    g.beginPath();
    g.moveTo(sx, 256);
    g.quadraticCurveTo(sx + ((s % 2) ? 10 : -10), 256 - sh * 0.55, sx + ((s % 3) - 1) * 8, 256 - sh);
    g.stroke();
  }

  // 顶部水面折射微波高光丝带
  const surfShimmer = g.createLinearGradient(0, 0, 0, 28);
  surfShimmer.addColorStop(0, 'rgba(255, 255, 255, 0.42)');
  surfShimmer.addColorStop(1, 'rgba(255, 255, 255, 0)');
  g.fillStyle = surfShimmer;
  g.fillRect(0, 0, 512, 28);

  // 柔和画廊暗角，聚焦游鱼色彩与造景层次
  const vig = g.createRadialGradient(256, 124, 128, 256, 128, 308);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(0, 14, 20, 0.30)');
  g.fillStyle = vig;
  g.fillRect(0, 0, 512, 256);
  g.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return markShared(optimizeStaticCanvasTexture(tex, { keepCanvas: false, anisotropy: 4 }));
}

function createAquariumCausticShaftTexture() {
  const canvas = makeCanvas(128, 256);
  if (!canvas) return markShared(makeFallbackTexture(190, 255, 245, 90));
  const g = canvas.getContext('2d');
  g.clearRect(0, 0, 128, 256);
  for (const [cx, w, a] of [[38, 22, 0.34], [64, 34, 0.46], [92, 20, 0.28]]) {
    const grad = g.createLinearGradient(cx, 0, cx - 10, 256);
    grad.addColorStop(0, `rgba(255,255,255,${a})`);
    grad.addColorStop(0.32, `rgba(228,255,250,${a * 0.62})`);
    grad.addColorStop(0.82, `rgba(180,255,245,${a * 0.10})`);
    grad.addColorStop(1, 'rgba(180,255,245,0)');
    g.fillStyle = grad;
    g.save();
    g.beginPath();
    g.moveTo(cx - w * 0.45, 0);
    g.lineTo(cx + w * 0.45, 0);
    g.lineTo(cx + w * 0.95, 256);
    g.lineTo(cx - w * 1.15, 256);
    g.closePath();
    g.fill();
    g.restore();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return markShared(optimizeStaticCanvasTexture(tex, { keepCanvas: false }));
}

function createAquariumSurfaceTexture() {
  const canvas = makeCanvas(256, 128);
  if (!canvas) return markShared(makeFallbackTexture(180, 248, 245, 110));
  const g = canvas.getContext('2d');
  g.clearRect(0, 0, 256, 128);
  g.fillStyle = 'rgba(214, 254, 250, 0.18)';
  g.fillRect(0, 0, 256, 128);
  // 细密波光焦散网纹 + 柔和同心水波
  g.strokeStyle = 'rgba(255, 255, 255, 0.46)';
  g.lineWidth = 1.6;
  for (let i = 0; i < 22; i++) {
    const rx = ((i * 47 + 11) % 240) + 8;
    const ry = ((i * 31 + 7) % 108) + 10;
    g.beginPath();
    g.ellipse(rx, ry, 20 + (i % 4) * 8, 6 + (i % 3) * 3.5, (i % 5) * 0.25, 0, Math.PI * 2);
    g.stroke();
  }
  g.strokeStyle = 'rgba(220, 255, 248, 0.26)';
  g.lineWidth = 1.0;
  for (let j = 0; j < 10; j++) {
    const y = 8 + j * 12;
    g.beginPath();
    g.moveTo(0, y);
    for (let x = 0; x <= 256; x += 32) {
      g.quadraticCurveTo(x + 16, y + (x % 64 === 0 ? -5 : 5), x + 32, y);
    }
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2.4, 1.3);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return markShared(optimizeStaticCanvasTexture(tex, { keepCanvas: false }));
}

function createAquariumLeafTexture() {
  const canvas = makeCanvas(96, 256);
  if (!canvas) return markShared(makeFallbackTexture(56, 178, 118, 240));
  const g = canvas.getContext('2d');
  g.clearRect(0, 0, 96, 256);

  g.save();
  g.beginPath();
  g.moveTo(48, 256);
  g.bezierCurveTo(10, 206, 8, 86, 48, 4);
  g.bezierCurveTo(88, 86, 86, 206, 48, 256);
  g.closePath();

  const grad = g.createLinearGradient(0, 256, 0, 4);
  grad.addColorStop(0, '#125840');
  grad.addColorStop(0.42, '#27a46b');
  grad.addColorStop(0.80, '#72e388');
  grad.addColorStop(1, '#d2faa8');
  g.fillStyle = grad;
  g.fill();

  g.clip();
  g.strokeStyle = 'rgba(228, 255, 218, 0.58)';
  g.lineWidth = 2.2;
  g.beginPath();
  g.moveTo(48, 254);
  g.lineTo(48, 10);
  g.stroke();
  g.lineWidth = 1.15;
  g.strokeStyle = 'rgba(228, 255, 218, 0.30)';
  for (let y = 30; y < 238; y += 20) {
    g.beginPath();
    g.moveTo(48, y);
    g.quadraticCurveTo(30, y - 9, 13, y - 20);
    g.moveTo(48, y);
    g.quadraticCurveTo(66, y - 9, 83, y - 20);
    g.stroke();
  }
  g.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return markShared(optimizeStaticCanvasTexture(tex, { keepCanvas: false }));
}

function pushBox(entries, matKey, w, h, d, x, y, z, color = null, rot = null, keepUv = false) {
  entries.push({
    geo: new THREE.BoxGeometry(w, h, d),
    matKey,
    pos: [x, y, z],
    rot: rot || undefined,
    color,
    keepUv: keepUv || matKey === 'signCanvas',
  });
}

function pushCyl(entries, matKey, rTop, rBot, h, segs, x, y, z, color = null, rot = null) {
  entries.push({
    geo: new THREE.CylinderGeometry(rTop, rBot, h, segs),
    matKey,
    pos: [x, y, z],
    rot: rot || undefined,
    color,
  });
}

function buildExteriorTower(groundY, roomFloorY) {
  const plinthY = groundY + PLINTH_H;
  const baseY = plinthY;
  const halfW = TOWER_W * 0.5; // 8.2
  const halfD = TOWER_D * 0.5; // 6.3

  // 严格控制室外材质数量 <= 6
  const matFacadeLight = markShared(
    new THREE.MeshStandardMaterial({
      color: 0xefeae0,
      roughness: 0.82,
      metalness: 0.04,
      vertexColors: true,
    })
  );
  const matFacadeDark = markShared(
    new THREE.MeshStandardMaterial({
      color: 0x2f3642,
      roughness: 0.64,
      metalness: 0.2,
      vertexColors: true,
    })
  );
  const matAccentGold = markShared(
    new THREE.MeshStandardMaterial({
      color: 0xc9a86c,
      roughness: 0.36,
      metalness: 0.52,
    })
  );
  const matGlassDay = markShared(
    new THREE.MeshStandardMaterial({
      color: 0x638799,
      roughness: 0.14,
      metalness: 0.38,
      transparent: true,
      opacity: 0.93,
    })
  );
  const matWarmGlow = markShared(
    new THREE.MeshStandardMaterial({
      color: 0xffe0a8,
      emissive: new THREE.Color(0xffbe66),
      emissiveIntensity: 0.0,
      roughness: 0.4,
      metalness: 0.0,
    })
  );
  const signTex = createSignboardTexture();
  const matSignCanvas = markShared(
    new THREE.MeshStandardMaterial({
      map: signTex,
      emissive: new THREE.Color(0xffe6b8),
      emissiveMap: signTex,
      emissiveIntensity: 0.08,
      roughness: 0.45,
      metalness: 0.1,
    })
  );

  // 1) 独立可行走广场基座与大堂入口台阶（walkable: true, obstacle: false）
  const walkableEntries = [];
  pushBox(walkableEntries, 'facadeLight', 20.0, PLINTH_H, 16.8, SITE_X, groundY + PLINTH_H * 0.5, SITE_Z + 0.6, 0xd9d2c5);
  pushBox(walkableEntries, 'facadeLight', 7.6, PLINTH_H * 0.55, 1.4, SITE_X, groundY + PLINTH_H * 0.275, SITE_Z + 9.4, 0xcdc5b6);
  const walkableGeos = buildMergedByMaterial(walkableEntries);
  const walkableGeo = walkableGeos.get('facadeLight');
  const plinthMesh = new THREE.Mesh(walkableGeo, matFacadeLight);
  plinthMesh.name = 'PlayerApartment_PlinthWalkable';
  plinthMesh.receiveShadow = true;
  plinthMesh.userData.walkable = true;
  plinthMesh.userData.obstacle = false;

  // 保持建筑各外立面合批，大堂与真正的住宅窗洞共享楼层标高。
  const bodyEntries = [];
  const glowEntries = [];
  const signEntries = [];

  const front = SITE_Z + halfD;
  const back = SITE_Z - halfD;
  const roofY = roomFloorY + ROOM_H + 0.18;
  const stone = 0xe4dbc8;
  const clay = 0xc08768;
  function pier(w, h, d, x, y, z, tint = stone) {
    pushBox(bodyEntries, 'facadeLight', w, h, d, x, y, z, tint);
  }
  function glazing(w, h, d, x, y, z) {
    pushBox(bodyEntries, 'glassDay', w, h, d, x, y, z);
  }

  // 两翼夹住后退两米的电梯门厅。台阶、柱廊与半室外平台连续。
  pier(TOWER_W, LOBBY_H, TOWER_D - 2.4, SITE_X, baseY + LOBBY_H / 2, SITE_Z - 1.2, 0x917e6b);
  for (const side of [-1, 1]) {
    pier(3.0, LOBBY_H, 2.4, SITE_X + side * (halfW - 1.5), baseY + LOBBY_H / 2, front - 1.2);
    pier(0.52, LOBBY_H, 0.68, SITE_X + side * 3.35, baseY + LOBBY_H / 2, front + 1.65);
    glazing(2.35, 3.35, 0.1, SITE_X + side * 1.23, baseY + 1.73, front - 2.32);
    pushBox(bodyEntries, 'accentGold', 0.055, 0.86, 0.12, SITE_X + side * 0.19, baseY + 1.15, front - 2.18);
    pier(2.5, 0.48, 0.8, SITE_X + side * 6, baseY + 0.24, front + 1.15, clay);
    pier(2.32, 0.32, 0.64, SITE_X + side * 6, baseY + 0.61, front + 1.15, 0x738b63);
  }
  pier(9.6, 0.36, 4.6, SITE_X, baseY + 3.87, front - 0.03);
  pushBox(bodyEntries, 'accentGold', 9.56, 0.10, 4.6, SITE_X, baseY + 3.66, front - 0.03);
  pushBox(signEntries, 'signCanvas', 4.5, 0.68, 0.08, SITE_X, baseY + 4.03, front + 2.3);

  const towerBase = baseY + LOBBY_H;
  const occupiedHeight = roomFloorY - towerBase - 0.16;
  pier(TOWER_W, occupiedHeight, TOWER_D, SITE_X, towerBase + occupiedHeight / 2, SITE_Z);
  const backD = TOWER_D - ROOM_D;
  const wingW = (TOWER_W - ROOM_W) / 2;
  pier(TOWER_W, ROOM_H, backD, SITE_X, roomFloorY + ROOM_H / 2, back + backD / 2);
  for (const side of [-1, 1]) {
    pier(wingW, ROOM_H, ROOM_D, SITE_X + side * (halfW - wingW / 2), roomFloorY + ROOM_H / 2, front - ROOM_D / 2);
  }
  // 两列转角阳台、中央起居窗与背面的楼梯间各有自己的立面节奏。
  for (let floor = 2; floor <= PLAYER_FLOOR; floor++) {
    const y = towerBase + (floor - 2) * STOREY_H;
    for (const side of [-1, 1]) {
      const bayX = SITE_X + side * (halfW - 1.38);
      glazing(2.36, 2.38, 0.12, bayX, y + 1.34, front + 0.08);
      pier(2.9, 0.17, 1.4, bayX, y + 0.02, front + 0.62);
      pier(2.82, 0.56, 0.14, bayX, y + 0.39, front + 1.22, clay);
      pushBox(bodyEntries, 'facadeDark', 2.9, 0.055, 0.08, bayX, y + 1.04, front + 1.22);
      for (const edge of [-1, 1]) {
        pier(0.13, 0.94, 1.28, bayX + edge * 1.33, y + 0.55, front + 0.62);
      }
      const sideX = SITE_X + side * (halfW + 0.055);
      for (const dz of [-3.7, 0, 3.7]) {
        glazing(0.12, 1.76, 2.35, sideX, y + 1.62, SITE_Z + dz);
        pier(0.16, 0.12, 2.55, sideX, y + 0.73, SITE_Z + dz);
      }
      glazing(4.5, 1.7, 0.12, SITE_X + side * 4.6, y + 1.6, back - 0.065);
      if (floor !== PLAYER_FLOOR) {
        glazing(4.53, 2.22, 0.12, SITE_X + side * 2.43, y + 1.57, front + 0.07);
        pier(0.1, 2.24, 0.18, SITE_X + side * 2.9, y + 1.57, front + 0.15);
      }
    }
    glazing(1.15, 1.98, 0.12, SITE_X, y + 1.5, back - 0.08);
    pier(ROOM_W - 0.1, 0.17, 0.55, SITE_X, y - 0.08, front + 0.16);
    if (floor % 3 === 0 && floor !== PLAYER_FLOOR) {
      pushBox(glowEntries, 'warmGlow', 1.36, 1.9, 0.03, SITE_X + (floor % 2 ? -1 : 1) * 1.23, y + 1.58, front + 0.15);
    }
  }

  // 顶层屋檐遮住楼板接缝，楼梯间与水箱退后，保留临江轮廓。
  pier(TOWER_W + 0.64, 0.3, TOWER_D + 0.76, SITE_X, roofY, SITE_Z);
  pier(TOWER_W - 0.4, 0.6, 0.16, SITE_X, roofY + 0.42, front - 0.25);
  pier(5.2, 2.2, 3.9, SITE_X - 2.1, roofY + 1.24, SITE_Z - 2.25, clay);
  pier(5.6, 0.18, 4.24, SITE_X - 2.1, roofY + 2.41, SITE_Z - 2.25);

  const exteriorGroup = new THREE.Group();
  exteriorGroup.name = 'PlayerApartment_Exterior';
  exteriorGroup.add(plinthMesh);

  const bodyMats = {
    facadeLight: matFacadeLight,
    facadeDark: matFacadeDark,
    accentGold: matAccentGold,
    glassDay: matGlassDay,
  };
  const bodyMeshes = createMergedMeshes(bodyEntries, bodyMats, {
    namePrefix: 'PlayerApartment_Body',
    castShadow: true,
    receiveShadow: true,
  });
  for (const m of bodyMeshes) {
    m.userData.walkable = false;
    m.userData.obstacle = true;
    if (m.name.includes('accentGold')) m.castShadow = false;
    if (m.name.includes('glassDay')) {
      m.castShadow = false;
      m.userData.skipAnimeOutline = true;
    }
    exteriorGroup.add(m);
  }

  const glowMeshes = createMergedMeshes(glowEntries, { warmGlow: matWarmGlow }, {
    namePrefix: 'PlayerApartment_NightGlow',
    castShadow: false,
    receiveShadow: false,
  });
  for (const m of glowMeshes) {
    m.userData.walkable = false;
    m.userData.obstacle = false;
    m.userData.skipAnimeOutline = true;
    exteriorGroup.add(m);
  }

  const signMeshes = createMergedMeshes(signEntries, { signCanvas: matSignCanvas }, {
    namePrefix: 'PlayerApartment_Sign',
    castShadow: false,
    receiveShadow: false,
  });
  for (const m of signMeshes) {
    m.userData.walkable = false;
    m.userData.obstacle = false;
    m.userData.skipAnimeOutline = true;
    exteriorGroup.add(m);
  }

  const closedWindow = new THREE.Mesh(new THREE.BoxGeometry(ROOM_W - 0.16, ROOM_H - 0.24, 0.09), matGlassDay);
  closedWindow.name = 'Apartment1802_ExteriorGlazing';
  closedWindow.position.set(SITE_X, roomFloorY + ROOM_H * 0.5, front - 0.03);
  closedWindow.userData.skipAnimeOutline = true;
  closedWindow.userData.obstacle = false;
  // 室内激活由父组控制，即使距离裁剪器更新窗片可见性也不会挡住江景。
  const windowGroup = new THREE.Group();
  windowGroup.add(closedWindow);
  exteriorGroup.add(windowGroup);
  return {
    exteriorGroup,
    windowGroup,
    plinthY,
    matWarmGlow,
    matSignCanvas,
  };
}

/** 局部平面以户型中心为原点，+Z 朝江。家具与阻挡范围共用这组坐标。 */
function buildInteriorRoom(y0, riverPrintTex, materials) {
  const cx = ROOM_CENTER_X,
    cz = ROOM_CENTER_Z;
  const halfW = ROOM_W / 2,
    halfD = ROOM_D / 2;
  const north = -halfD,
    south = halfD,
    west = -halfW,
    east = halfW;
  const partition = -1.55;
  const oak = 0xaa7751,
    walnut = 0x754f3c,
    cream = 0xf0e5ce;
  const jade = 0x74998c,
    forest = 0x45685d,
    clay = 0xc68063,
    iron = 0x414a48;
  const pieces = [];
  const wallPieces = [];
  const lampShadePieces = [];
  const obstacles = [];
  const point = (x, z) => [cx + x, y0, cz + z];
  function block(x, z, width, depth, tag = null) {
    const bounds = {
      minX: cx + x - width / 2,
      maxX: cx + x + width / 2,
      minZ: cz + z - depth / 2,
      maxZ: cz + z + depth / 2,
    };
    if (tag) bounds.tag = tag;
    obstacles.push(bounds);
    return bounds;
  }
  function box(x, y, z, w, h, d, color, rot = null) {
    pushBox(pieces, 'solid', w, h, d, cx + x, y0 + y, cz + z, color, rot);
  }
  function wallBox(x, y, z, w, h, d, color, rot = null) {
    pushBox(wallPieces, 'wall', w, h, d, cx + x, y0 + y, cz + z, color, rot);
  }
  function lampBox(x, y, z, w, h, d, color, rot = null) {
    pushBox(lampShadePieces, 'lamp', w, h, d, cx + x, y0 + y, cz + z, color, rot);
  }
  function cushion(x, y, z, w, h, d, radius, color, tilt = 0) {
    pieces.push({
      matKey: 'solid',
      geo: new RoundedBoxGeometry(w, h, d, 1, radius),
      pos: [cx + x, y0 + y, cz + z],
      rot: [tilt, 0, 0],
      color,
      disposeSource: true,
    });
  }
  function cyl(x, y, z, top, bottom, h, color, sides = 12, rot = null) {
    pushCyl(pieces, 'solid', top, bottom, h, sides, cx + x, y0 + y, cz + z, color, rot);
  }
  function lampCyl(x, y, z, top, bottom, h, color, sides = 14, rot = null) {
    pushCyl(lampShadePieces, 'lamp', top, bottom, h, sides, cx + x, y0 + y, cz + z, color, rot);
  }

  wallBox(0, ROOM_H / 2, north, ROOM_W, ROOM_H, 0.14, cream);
  for (const x of [west, east]) {
    wallBox(x, ROOM_H / 2, 0, 0.14, ROOM_H, ROOM_D, cream);
    box(x - Math.sign(x) * 0.08, 0.06, 0, 0.04, 0.12, ROOM_D, oak);
  }
  wallBox(0, ROOM_H + 0.06, 0, ROOM_W, 0.12, ROOM_D, 0xfff4dc);
  wallBox(0, ROOM_H - 0.12, south - 0.17, ROOM_W, 0.24, 0.4, cream);
  box(0, 0.19, south - 0.19, ROOM_W, 0.38, 0.42, 0xbca88c);
  box(0, 0.405, south - 0.19, ROOM_W, 0.05, 0.46, 0xf1dfbd);
  for (const x of [west + 0.12, partition, 2.75, east - 0.12]) {
    box(x, 1.55, south - 0.1, 0.07, 2.42, 0.1, iron);
  }
  box(0, 2.49, south - 0.1, ROOM_W, 0.042, 0.1, iron);

  // 布帘是一张连续折面，上端收褶、下摆放宽。
  function curtain(x, width, color) {
    const positions = [],
      indices = [];
    const folds = 24;
    for (let i = 0; i <= folds; i++) {
      const u = i / folds - 0.5,
        wave = Math.cos((i * Math.PI) / 2);
      positions.push(
        x + u * width,
        0.09 + wave * 0.018,
        south - 0.31 + wave * 0.085,
        x + u * width * 0.84,
        ROOM_H - 0.19,
        south - 0.3 + wave * 0.055,
      );
      if (i < folds) indices.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    pieces.push({ geo, matKey: 'solid', pos: [cx, y0, cz], color, disposeSource: true });
  }
  curtain(west + 0.56, 0.96, 0xcfb89a);
  curtain(east - 0.55, 0.95, 0xdcc9ac);
  curtain(partition + 0.29, 0.52, 0xf2e7d3);

  // 木质收边沿窗转入卧室，细部高度取自实际踢脚板与帘盒。
  box(0, ROOM_H - 0.11, south - 0.39, ROOM_W, 0.052, 0.055, oak);
  for (const x of [partition + 0.2, 2.92]) {
    box(x, 1.18, south - 0.16, 0.035, 0.17, 0.08, iron);
  }
  // 客厅的扁圆纸灯置于沙发上方，最低点保持在眼平线以上（夜晚柔和透光）。
  cyl(0.84, 2.95, 0.52, 0.014, 0.014, 0.22, iron, 8);
  for (const [y, top, bottom, h] of [
    [2.8, 0.18, 0.35, 0.13],
    [2.69, 0.35, 0.41, 0.1],
    [2.59, 0.41, 0.34, 0.1],
    [2.49, 0.34, 0.16, 0.1],
  ]) {
    lampCyl(0.84, y, 0.52, top, bottom, h, 0xffebc6, 16);
  }
  cyl(0.84, 2.435, 0.52, 0.16, 0.16, 0.016, oak, 18);

  // 卧室暖光布艺扁圆吊灯（与客厅纸灯呼应，夜间柔和点亮卧室与江景窗边）。
  const bedLampX = (west + partition) * 0.5;
  const bedLampZ = 0.28;
  cyl(bedLampX, 2.96, bedLampZ, 0.014, 0.014, 0.18, iron, 8);
  for (const [y, top, bottom, h] of [
    [2.83, 0.16, 0.31, 0.11],
    [2.73, 0.31, 0.36, 0.09],
    [2.64, 0.36, 0.29, 0.09],
    [2.56, 0.29, 0.14, 0.08],
  ]) {
    lampCyl(bedLampX, y, bedLampZ, top, bottom, h, 0xffebc6, 16);
  }
  cyl(bedLampX, 2.515, bedLampZ, 0.14, 0.14, 0.015, oak, 16);
  // 卧室口留 1.72m 净宽，推扇停靠在南段墙旁。
  const doorStart = -1.48,
    doorEnd = 0.24,
    leafWidth = doorEnd - doorStart;
  for (const [start, end] of [
    [north, doorStart],
    [doorEnd, south],
  ]) {
    const middle = (start + end) / 2;
    wallBox(partition, ROOM_H / 2, middle, 0.13, ROOM_H, end - start, cream);
    box(partition, 0.06, middle, 0.17, 0.12, end - start, oak);
    block(partition, middle, 0.13, end - start);
  }
  wallBox(partition, 2.76, (doorStart + doorEnd) / 2, 0.16, 0.58, leafWidth, cream);
  box(partition, 2.44, doorEnd, 0.23, 0.085, leafWidth * 2 + 0.12, walnut);
  for (const z of [doorStart, doorEnd]) box(partition, 1.22, z, 0.17, 2.46, 0.055, oak);

  const bedX = west + 1.29,
    bedZ = 1.04;
  box(bedX, 0.24, bedZ, 2.18, 0.33, 1.62, walnut);
  cushion(bedX, 0.48, bedZ, 2.12, 0.24, 1.62, 0.075, 0xece3cd);
  cushion(bedX + 0.24, 0.642, bedZ, 1.63, 0.16, 1.67, 0.075, 0xdbd0ba);
  box(bedX + 0.71, 0.73, bedZ, 0.49, 0.032, 1.68, clay);
  box(west + 0.12, 0.72, bedZ, 0.14, 1.38, 2.66, oak);
  for (const dz of [-0.43, 0.43]) cushion(bedX - 0.71, 0.72, bedZ + dz, 0.4, 0.19, 0.66, 0.09, 0xf9eed4);
  block(bedX, bedZ, 2.18, 1.68);
  // 床脚折毯的织边、床头小版画和壁灯均以角色平视时的尺度制作。
  for (const dx of [0.54, 0.59, 0.86]) box(bedX + dx, 0.752, bedZ, 0.014, 0.012, 1.65, 0xf1c59d);
  for (let i = 0; i < 2; i++) {
    const artZ = bedZ - 0.36 + i * 0.71;
    box(west + 0.108, 1.94, artZ, 0.052, 0.69, 0.49, walnut);
    box(west + 0.14, 1.94, artZ, 0.018, 0.61, 0.41, 0xf1dfbc);
    cyl(west + 0.157, 2.03, artZ, 0.105, 0.105, 0.016, i ? clay : jade, 16, [0, 0, Math.PI / 2]);
    box(west + 0.17, 1.81, artZ, 0.016, 0.046, 0.27, i ? jade : clay);
  }
  const nightZ = bedZ + 1.2;
  box(west + 0.39, 0.34, nightZ, 0.48, 0.38, 0.53, walnut);
  cyl(west + 0.39, 0.68, nightZ, 0.08, 0.13, 0.29, jade);
  lampCyl(west + 0.39, 0.91, nightZ, 0.14, 0.23, 0.27, 0xffe8bd, 16);
  // 床头橡木护墙板顶沿隐藏暖光灯带，夜晚营造温馨江景酒店氛围。
  lampBox(west + 0.145, 1.425, bedZ, 0.032, 0.028, 2.58, 0xffe4b0);
  block(west + 0.39, nightZ, 0.48, 0.53);
  const wardrobeZ = north + 1.39;
  box(west + 0.4, 1.26, wardrobeZ, 0.64, 2.52, 2.46, walnut);
  for (const dz of [-0.78, 0, 0.78]) {
    box(west + 0.74, 1.3, wardrobeZ + dz, 0.07, 2.33, 0.76, 0xc6a582);
    box(west + 0.79, 1.19, wardrobeZ + dz - 0.24, 0.045, 0.39, 0.028, iron);
  }
  block(west + 0.41, wardrobeZ, 0.76, 2.46);

  // 全屋天花板嵌入式暖白 LED 筒灯圆盘 + 窗帘盒暗藏灯带（0 动态光源，彻底点亮客厅/卧室/厨房/玄关/卫生间）
  lampBox(0, ROOM_H - 0.16, south - 0.34, ROOM_W - 0.5, 0.025, 0.035, 0xffe8be);
  for (const [lx, lz] of [
    [-0.40, -1.85], // 厨房过道筒灯
    [0.85, -0.55], // 客厅北侧筒灯
    [3.55, -2.55], // 玄关入户筒灯
    [3.85, -0.45], // 东墙证件照画廊筒灯
    [3.55, 1.55], // 书桌阅读筒灯
    [-3.45, -2.15], // 卧室衣柜筒灯
    [-3.45, 2.25], // 卧室窗边筒灯
    [1.35, north + 1.05], // 卫生间洗漱区筒灯
    [2.32, north + 1.05], // 卫生间主筒灯
  ]) {
    cyl(lx, ROOM_H - 0.008, lz, 0.088, 0.088, 0.014, 0x2a303a, 12);
    lampCyl(lx, ROOM_H - 0.018, lz, 0.072, 0.072, 0.010, 0xfff0cc, 12);
  }

  // 厨卫共用北侧湿区。全面重塑为现代轻奢设计师卫生间 + 精工厨房。
  const bathLeft = 0.76,
    bathRight = 2.89,
    bathFront = north + 2.14;
  const bathTileWarm = 0xf4efe6;
  const bathTileGrout = 0xd6cfc2;
  const chrome = 0xd8e0e8;
  const brass = 0xd9b563;
  const porcelain = 0xfaf8f4;
  wallBox(bathLeft, ROOM_H / 2, north + 1.05, 0.13, ROOM_H, 2.14, cream);
  block(bathLeft, north + 1.05, 0.13, 2.14);
  wallBox(1.82, ROOM_H / 2, bathFront, 2.26, ROOM_H, 0.14, 0xe6d9bf);
  block(1.82, bathFront, 2.26, 0.14);
  wallBox(bathRight, ROOM_H / 2, north + 0.31, 0.13, ROOM_H, 0.62, cream);
  block(bathRight, north + 0.31, 0.13, 0.62);
  wallBox(bathRight, ROOM_H / 2, bathFront - 0.2, 0.13, ROOM_H, 0.4, cream);
  block(bathRight, bathFront - 0.2, 0.13, 0.4);
  wallBox(bathRight, 2.71, north + 1.14, 0.15, 0.68, 1.27, cream);

  // 卫生间三面暖白亮釉大理石瓷砖护墙 + 香槟金收边腰线（y=0..2.42m）
  box(1.83, 1.22, north + 0.09, 2.04, 2.42, 0.04, bathTileWarm);
  box(bathLeft + 0.088, 1.22, north + 1.07, 0.04, 2.42, 1.98, bathTileWarm);
  box(1.83, 1.22, bathFront - 0.09, 2.04, 2.42, 0.04, bathTileWarm);
  box(1.83, 2.44, north + 0.105, 2.04, 0.022, 0.025, brass);
  box(bathLeft + 0.105, 2.44, north + 1.07, 0.025, 0.022, 1.98, brass);
  for (let i = 1; i <= 5; i++) {
    box(bathLeft + 0.10 + i * 0.34, 1.22, north + 0.114, 0.010, 2.40, 0.008, bathTileGrout);
  }
  for (const ty of [0.60, 1.20, 1.80]) {
    box(1.83, ty, north + 0.114, 2.04, 0.010, 0.008, bathTileGrout);
    box(bathLeft + 0.112, ty, north + 1.07, 0.008, 0.010, 1.96, bathTileGrout);
  }

  // 1) 悬浮胡桃格栅浴室柜 + 白色岩板台面 + 雕塑感陶瓷台上盆 + 弯管镀铬鹅颈龙头 + 暖光背光圆镜
  const vanX = 1.32;
  const vanZ = north + 0.36;
  box(vanX, 0.68, vanZ, 0.86, 0.34, 0.48, walnut);
  for (let i = 0; i < 9; i++) {
    box(vanX - 0.36 + i * 0.09, 0.68, vanZ + 0.248, 0.045, 0.28, 0.018, oak);
  }
  box(vanX, 0.78, vanZ + 0.264, 0.26, 0.016, 0.020, brass);
  lampBox(vanX, 0.50, vanZ + 0.12, 0.78, 0.018, 0.028, 0xffe7b8); // 悬浮底隐藏暖光灯带
  box(vanX, 0.87, vanZ, 0.90, 0.048, 0.51, porcelain); // 白色岩板台面
  // 雕塑陶瓷台上盆（LatheGeometry 柔和弧形盆身 + 内部盆底 + 镀铬下水盖）
  {
    const basinPts = [
      new THREE.Vector2(0.11, 0),
      new THREE.Vector2(0.18, 0.03),
      new THREE.Vector2(0.22, 0.08),
      new THREE.Vector2(0.225, 0.135),
      new THREE.Vector2(0.20, 0.138),
      new THREE.Vector2(0.185, 0.06),
      new THREE.Vector2(0.08, 0.025),
      new THREE.Vector2(0.0, 0.025),
    ];
    pieces.push({
      geo: new THREE.LatheGeometry(basinPts, 18),
      matKey: 'solid',
      pos: [cx + vanX - 0.04, y0 + 0.892, cz + vanZ + 0.02],
      color: porcelain,
      disposeSource: true,
    });
  }
  cyl(vanX - 0.04, 0.922, vanZ + 0.02, 0.032, 0.032, 0.010, chrome, 12);
  // 弯曲镀铬鹅颈龙头（TubeGeometry）+ 调温拨杆
  {
    const faucetCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0.16, 0),
      new THREE.Vector3(0, 0.24, 0.055),
      new THREE.Vector3(0, 0.22, 0.135),
      new THREE.Vector3(0, 0.17, 0.155),
    ]);
    pieces.push({
      geo: new THREE.TubeGeometry(faucetCurve, 12, 0.012, 8, false),
      matKey: 'solid',
      pos: [cx + vanX - 0.04, y0 + 0.895, cz + vanZ - 0.18],
      color: chrome,
      disposeSource: true,
    });
  }
  cyl(vanX - 0.04, 0.915, vanZ - 0.18, 0.026, 0.028, 0.04, chrome, 10);
  box(vanX + 0.01, 0.94, vanZ - 0.18, 0.075, 0.014, 0.016, chrome);
  // 琥珀洗手液泵瓶 + 陶瓷漱口杯 + 折叠擦手巾
  cyl(vanX + 0.26, 0.96, vanZ - 0.04, 0.036, 0.038, 0.13, 0xb87638, 10);
  cyl(vanX + 0.26, 1.045, vanZ - 0.04, 0.012, 0.012, 0.04, iron, 8);
  cyl(vanX + 0.35, 0.945, vanZ + 0.04, 0.030, 0.026, 0.095, jade, 10);
  cushion(vanX + 0.31, 0.92, vanZ + 0.15, 0.16, 0.045, 0.11, 0.018, 0xeef2ee);
  // 暖光 LED 背光圆镜（香槟金外框 + 亮净镜面 + 背后整圈发光灯环，0 动态灯！）
  pieces.push({
    geo: new THREE.TorusGeometry(0.35, 0.018, 8, 28),
    matKey: 'solid',
    pos: [cx + vanX, y0 + 1.56, cz + north + 0.145],
    color: brass,
    disposeSource: true,
  });
  cyl(vanX, 1.56, north + 0.142, 0.335, 0.335, 0.016, 0xdbe9f2, 24, [Math.PI / 2, 0, 0]);
  lampShadePieces.push({
    geo: new THREE.TorusGeometry(0.365, 0.024, 8, 28),
    matKey: 'lamp',
    pos: [cx + vanX, y0 + 1.56, cz + north + 0.122],
    color: 0xffebc2,
    disposeSource: true,
  });
  block(vanX, vanZ, 0.90, 0.52, 'bath_vanity');

  // 2) 雕塑流线一体化陶瓷坐便器（弯弧底座 + 座圈盖板 + 纤薄水箱 + 双镀铬冲水键 + 纸巾架）
  const wcX = 2.28;
  const wcZ = north + 0.44;
  {
    const bowlPts = [
      new THREE.Vector2(0.12, 0),
      new THREE.Vector2(0.13, 0.14),
      new THREE.Vector2(0.195, 0.28),
      new THREE.Vector2(0.205, 0.39),
      new THREE.Vector2(0.18, 0.405),
      new THREE.Vector2(0.0, 0.405),
    ];
    pieces.push({
      geo: new THREE.LatheGeometry(bowlPts, 16),
      matKey: 'solid',
      pos: [cx + wcX, y0 + 0.01, cz + wcZ + 0.08],
      scale: [0.95, 1, 1.22],
      color: porcelain,
      disposeSource: true,
    });
  }
  cushion(wcX, 0.43, wcZ + 0.08, 0.37, 0.045, 0.46, 0.02, 0xffffff); // 座圈
  cushion(wcX, 0.462, wcZ + 0.06, 0.36, 0.028, 0.44, 0.014, porcelain); // 盖板
  cushion(wcX, 0.54, wcZ - 0.18, 0.39, 0.64, 0.18, 0.035, porcelain); // 一体化水箱
  cyl(wcX - 0.028, 0.872, wcZ - 0.18, 0.018, 0.018, 0.016, chrome, 10); // 镀铬双冲水键
  cyl(wcX + 0.028, 0.872, wcZ - 0.18, 0.018, 0.018, 0.016, chrome, 10);
  // 右侧纸巾卷架
  box(wcX + 0.32, 0.64, wcZ - 0.06, 0.03, 0.03, 0.14, chrome);
  cyl(wcX + 0.32, 0.64, wcZ + 0.02, 0.052, 0.052, 0.11, 0xffffff, 12, [0, 0, Math.PI / 2]);
  block(wcX, wcZ, 0.44, 0.68, 'bath_toilet');

  // 3) 西南角步入式玻璃淋浴间（挡水石基 + 线性地漏 + 黑框玻璃立柱 + 镀铬顶喷雨淋花洒 + 手持花洒 + 背光洗发水壁龛）
  const shX = bathLeft + 0.54;
  const shZ = bathFront - 0.50;
  box(shX, 0.032, shZ, 0.94, 0.048, 0.84, 0xded9cf); // 防滑石材淋浴底盘
  box(1.80, 0.042, shZ, 0.055, 0.068, 0.88, porcelain); // 挡水条
  box(shX + 0.32, 0.058, shZ, 0.065, 0.008, 0.52, chrome); // 线性镀铬地漏
  // 极窄哑黑钢化玻璃淋浴隔断边框（玻璃本体在下方独立透明网格 showerGlassMesh）
  box(1.80, 1.07, bathFront - 0.09, 0.035, 2.04, 0.035, iron);
  box(1.80, 1.07, bathFront - 0.92, 0.035, 2.04, 0.035, iron);
  box(1.80, 2.09, shZ, 0.035, 0.035, 0.86, iron);
  // 镀铬顶喷花洒立杆 + 宽幅雨淋顶喷 + 恒温混水阀 + 手持花洒
  const swX = bathLeft + 0.14;
  cyl(swX + 0.04, 1.54, shZ, 0.012, 0.012, 1.24, chrome, 10);
  box(swX + 0.19, 2.16, shZ, 0.32, 0.020, 0.020, chrome);
  box(swX + 0.35, 2.13, shZ, 0.24, 0.022, 0.24, chrome); // 24cm 宽幅雨淋顶喷
  box(swX + 0.06, 1.06, shZ, 0.06, 0.045, 0.24, chrome); // 恒温阀体
  cyl(swX + 0.06, 1.06, shZ - 0.12, 0.024, 0.024, 0.04, chrome, 10, [Math.PI / 2, 0, 0]);
  cyl(swX + 0.06, 1.06, shZ + 0.12, 0.024, 0.024, 0.04, chrome, 10, [Math.PI / 2, 0, 0]);
  cyl(swX + 0.09, 1.38, shZ + 0.14, 0.014, 0.012, 0.18, chrome, 8, [0.22, 0, 0]); // 手持花洒
  // 嵌入式暖光洗发水壁龛（0 动态灯）
  box(swX - 0.01, 1.30, shZ - 0.26, 0.06, 0.30, 0.34, 0x3b424c);
  lampBox(swX + 0.015, 1.43, shZ - 0.26, 0.024, 0.018, 0.30, 0xffe8bc);
  cyl(swX + 0.015, 1.23, shZ - 0.32, 0.026, 0.028, 0.14, 0x2c6e5f, 8);
  cyl(swX + 0.015, 1.22, shZ - 0.20, 0.024, 0.026, 0.12, 0xd48c46, 8);

  // 4) 南墙拉丝香槟金双层毛巾架 + 叠放亚麻浴巾
  box(2.30, 1.34, bathFront - 0.15, 0.56, 0.022, 0.022, brass);
  box(2.04, 1.34, bathFront - 0.12, 0.024, 0.036, 0.08, brass);
  box(2.56, 1.34, bathFront - 0.12, 0.024, 0.036, 0.08, brass);
  cushion(2.18, 1.19, bathFront - 0.155, 0.22, 0.32, 0.048, 0.018, 0xf7f2e6);
  cushion(2.43, 1.21, bathFront - 0.155, 0.20, 0.28, 0.048, 0.018, jade);

  // 厨房：北侧亮白防油地铁瓷砖墙 + 吸油烟机 + 弯管镀铬水龙头 + 隐藏灯带
  const kitchenX = -0.41,
    counterZ = north + 0.42;
  box(kitchenX, 0.47, counterZ, 2.09, 0.84, 0.64, forest);
  box(kitchenX, 0.91, counterZ, 2.15, 0.065, 0.69, cream);
  // 亮白地铁瓷砖防溅墙（y = 0.94..1.66m）
  box(kitchenX, 1.30, north + 0.088, 2.12, 0.72, 0.028, 0xf6f3ec);
  for (const ty of [1.12, 1.30, 1.48]) {
    box(kitchenX, ty, north + 0.105, 2.10, 0.008, 0.008, 0xd5cfc4);
  }
  for (const dx of [-0.69, 0, 0.69]) {
    box(kitchenX + dx, 0.5, counterZ + 0.33, 0.65, 0.69, 0.044, jade);
    box(kitchenX + dx, 0.77, counterZ + 0.36, 0.19, 0.026, 0.035, brass);
    if (dx !== -0.69) {
      box(kitchenX + dx, 1.99, north + 0.25, 0.67, 0.67, 0.36, 0xc9ab88);
    }
  }
  // 灶台上方现代纤薄吸油烟机 + 暖光烹饪灯条
  box(-0.84, 2.38, north + 0.22, 0.34, 0.92, 0.28, 0x262d36);
  box(-0.84, 1.84, north + 0.34, 0.78, 0.16, 0.52, 0x1e242d);
  box(-0.84, 1.84, north + 0.605, 0.76, 0.04, 0.015, chrome);
  lampBox(-0.84, 1.755, north + 0.36, 0.62, 0.018, 0.06, 0xfff0cc);
  box(-0.84, 0.954, counterZ, 0.65, 0.018, 0.43, iron);
  for (const x of [-0.99, -0.69]) cyl(x, 0.969, counterZ, 0.105, 0.105, 0.015, 0x81827a);
  box(0.21, 0.954, counterZ, 0.53, 0.02, 0.43, 0xb8c4bc);
  box(0.21, 0.967, counterZ, 0.4, 0.015, 0.29, 0x5c726e);
  // 弯管厨房镀铬水龙头（TubeGeometry）
  {
    const kTapCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0.20, 0),
      new THREE.Vector3(0, 0.29, 0.07),
      new THREE.Vector3(0, 0.26, 0.17),
      new THREE.Vector3(0, 0.20, 0.19),
    ]);
    pieces.push({
      geo: new THREE.TubeGeometry(kTapCurve, 12, 0.013, 8, false),
      matKey: 'solid',
      pos: [cx + 0.22, y0 + 0.95, cz + counterZ - 0.20],
      color: chrome,
      disposeSource: true,
    });
  }
  // 灶台的珐琅锅、砧板、调味罐与毛巾
  cyl(-0.99, 1.039, counterZ, 0.128, 0.112, 0.135, clay);
  cyl(-0.99, 1.113, counterZ, 0.132, 0.13, 0.022, cream);
  cyl(-0.99, 1.14, counterZ, 0.031, 0.033, 0.036, walnut);
  box(-0.41, 1.14, north + 0.14, 0.29, 0.36, 0.035, oak, [-0.14, 0, 0.04]);
  cyl(-0.18, 1.01, north + 0.18, 0.032, 0.034, 0.11, porcelain, 10);
  cyl(-0.08, 1.00, north + 0.18, 0.028, 0.030, 0.095, jade, 10);
  box(-0.24, 0.67, counterZ + 0.38, 0.16, 0.29, 0.018, 0xe6d6ae);
  // 厨柜底隐藏操作灯带（明亮暖白照亮台面）
  lampBox(kitchenX + 0.35, 1.645, north + 0.30, 1.32, 0.024, 0.04, 0xfff0cc);
  block(kitchenX, counterZ, 2.15, 0.69);

  const doorX = east - 0.97;
  box(doorX, 1.15, north + 0.098, 1.19, 2.3, 0.11, walnut);
  box(doorX, 1.11, north + 0.165, 1.02, 2.16, 0.048, oak);
  box(doorX - 0.36, 1.02, north + 0.21, 0.15, 0.045, 0.08, iron);
  // 玄关柜和居民证画廊框沿东墙布置，配独立香槟金画灯条，昼夜皆清晰明亮！
  const consoleZ = -0.64;
  box(east - 0.30, 0.53, consoleZ, 0.44, 1.0, 1.20, 0xc29971);
  box(east - 0.30, 1.055, consoleZ, 0.49, 0.055, 1.25, cream);
  for (let i = 0; i < 8; i++) box(east - 0.53, 0.53, consoleZ - 0.51 + i * 0.143, 0.032, 0.78, 0.035, oak);
  cyl(east - 0.31, 1.12, consoleZ - 0.32, 0.105, 0.07, 0.065, clay);
  block(east - 0.30, consoleZ, 0.49, 1.25);
  const idZ = consoleZ;
  box(east - 0.09, 1.57, idZ, 0.068, 0.58, 0.89, walnut);
  // 居民证相框正上方精工黄铜画灯条（0 动态灯）
  box(east - 0.13, 1.93, idZ, 0.09, 0.022, 0.46, brass);
  lampBox(east - 0.15, 1.915, idZ, 0.04, 0.014, 0.42, 0xfff0cc);

  // 玄关的小坐凳、挂钩和亚麻手提袋标明日常进出的这一侧。
  box(east - 0.31, 0.42, north + 1.5, 0.46, 0.1, 0.82, oak);
  for (const offset of [-0.3, 0.3]) box(east - 0.31, 0.2, north + 1.5 + offset, 0.34, 0.4, 0.055, walnut);
  block(east - 0.31, north + 1.5, 0.46, 0.82);
  box(east - 0.085, 1.63, north + 2.31, 0.04, 0.1, 0.67, oak);
  for (const dz of [-0.22, 0, 0.22])
    cyl(east - 0.13, 1.63, north + 2.31 + dz, 0.032, 0.032, 0.09, walnut, 8, [0, 0, Math.PI / 2]);
  box(east - 0.16, 1.25, north + 2.37, 0.1, 0.34, 0.34, 0xc6ae84, [0.05, 0, 0]);
  // 江岸装饰画高悬于 y = 2.44m（底沿 y = 2.16m），即便升级至 24 槽整墙鱼缸（顶罩 1.77m）仍留有 39cm 优雅留白，零穿模！
  const artZ = bathFront + 0.12;
  box(1.825, 2.44, artZ, 1.24, 0.56, 0.045, walnut);
  box(1.825, 2.44, artZ + 0.028, 1.14, 0.46, 0.022, 0xf2dfbe);
  cyl(2.14, 2.54, artZ + 0.050, 0.075, 0.075, 0.014, clay, 16, [Math.PI / 2, 0, 0]);
  for (const [x, y, w, h, col] of [
    [1.56, 2.38, 0.28, 0.15, jade],
    [1.82, 2.37, 0.22, 0.12, forest],
    [2.05, 2.36, 0.16, 0.10, jade],
  ]) {
    pieces.push({
      geo: new THREE.ConeGeometry(w / 2, h, 3),
      matKey: 'solid',
      pos: [cx + x, y0 + y, cz + artZ + 0.062],
      color: col,
      disposeSource: true,
    });
  }
  for (const [y, w] of [
    [2.29, 0.68],
    [2.25, 0.46],
  ])
    box(1.825, y, artZ + 0.056, w, 0.016, 0.016, jade);

  const sofaX = 0.65,
    sofaZ = 0.49;
  box(sofaX, 0.18, sofaZ, 2.46, 0.19, 0.84, walnut);
  for (const dx of [-0.55, 0.55]) {
    cushion(sofaX + dx, 0.4, sofaZ + 0.07, 1.07, 0.24, 0.78, 0.08, 0x9baf94);
    cushion(sofaX + dx, 0.71, sofaZ - 0.32, 1.08, 0.55, 0.21, 0.09, 0x849d89, -0.08);
  }
  for (const side of [-1, 1]) cushion(sofaX + side * 1.18, 0.48, sofaZ, 0.18, 0.44, 0.88, 0.065, forest);
  cushion(sofaX + 0.77, 0.67, sofaZ - 0.12, 0.39, 0.37, 0.16, 0.065, clay, -0.18);
  block(sofaX, sofaZ, 2.54, 0.89, 'living_sofa');
  box(0.87, 0.016, 1.45, 3.36, 0.032, 2.07, 0xd9c8a9);
  for (const z of [0.52, 0.58, 2.31, 2.37]) box(0.87, 0.037, z, 3.19, 0.008, 0.023, 0x987f69);
  cyl(0.84, 0.19, 1.77, 0.25, 0.29, 0.31, walnut);
  cyl(0.84, 0.37, 1.77, 0.5, 0.47, 0.065, 0xc29570, 24);
  box(0.7, 0.423, 1.75, 0.28, 0.04, 0.2, 0x557d77, [0, 0.18, 0]);
  cyl(1.02, 0.47, 1.81, 0.066, 0.057, 0.13, cream);
  cyl(1.02, 0.542, 1.81, 0.052, 0.052, 0.012, walnut);
  box(1.12, 0.417, 1.63, 0.24, 0.03, 0.16, clay, [0, -0.22, 0]);
  box(1.12, 0.441, 1.63, 0.22, 0.018, 0.15, cream, [0, -0.19, 0]);
  block(0.84, 1.77, 0.94, 0.94, 'living_coffee_table');
  // 短灯杆与布罩收在沙发背后，窗景中线保持通透（夜晚暖光透亮）。
  cyl(-0.65, 0.055, -0.19, 0.18, 0.2, 0.08, iron);
  cyl(-0.65, 0.76, -0.19, 0.018, 0.024, 1.36, walnut);
  lampCyl(-0.65, 1.53, -0.19, 0.18, 0.29, 0.34, 0xffe5b0, 18);
  block(-0.65, -0.19, 0.42, 0.42, 'living_floor_lamp');

  // 东窗现代工作室创作者书桌 + 5 星人体工学旋转椅（桌面标高精确 0.80m，兼容车模/黑胶机与双屏电竞升级！）
  const deskX = east - 0.52;
  const deskZ = 1.43;
  const steelMatte = 0x242a34;
  const chromeChair = 0xcfd8e2;
  const chairSlate = 0x2a3240;
  // 圆角倒角厚实橡木桌面（1.74m 宽 × 0.82m 深，顶面精确 y = 0.80m）
  cushion(deskX, 0.778, deskZ, 0.82, 0.044, 1.74, 0.012, 0xb6865c);
  // 现代炭黑钢结构 U 型工字支架桌腿 + 底部防滑黄铜脚垫 + 后置理线槽
  for (const lz of [deskZ - 0.77, deskZ + 0.77]) {
    box(deskX, 0.736, lz, 0.72, 0.036, 0.042, steelMatte); // 顶承重梁
    box(deskX, 0.032, lz, 0.72, 0.036, 0.044, steelMatte); // 底落地横梁
    for (const dx of [-0.30, 0.30]) {
      box(deskX + dx, 0.384, lz, 0.042, 0.68, 0.042, steelMatte); // 前后立柱
      cyl(deskX + dx, 0.008, lz, 0.022, 0.024, 0.016, brass, 10); // 黄铜调平脚垫
    }
  }
  box(deskX + 0.24, 0.66, deskZ, 0.032, 0.045, 1.50, steelMatte); // 后横向加强梁
  box(deskX + 0.28, 0.64, deskZ, 0.12, 0.08, 1.12, 0x1c212a); // 后置金属理线篮
  // 宽幅深炭灰车线大桌垫（平贴于 y = 0.804m）
  box(deskX - 0.08, 0.804, deskZ, 0.44, 0.008, 0.90, 0x222934);
  box(deskX - 0.08, 0.809, deskZ - 0.445, 0.43, 0.003, 0.006, 0x45566a);
  box(deskX - 0.08, 0.809, deskZ + 0.445, 0.43, 0.003, 0.006, 0x45566a);

  // 5 星脚人体工学旋转办公/电竞椅（朝向 +X 面对书桌，彻底告别四根木棍板凳！）
  const chX = east - 1.24;
  const chZ = deskZ;
  // 5 爪星型脚架 + 5 枚双轮万向滑轮（稳踩地板 y = 0）
  cyl(chX, 0.095, chZ, 0.042, 0.046, 0.055, steelMatte, 12);
  for (let i = 0; i < 5; i++) {
    const ang = (i * Math.PI * 2) / 5 + 0.22;
    const dx = Math.cos(ang);
    const dz = Math.sin(ang);
    box(chX + dx * 0.145, 0.082, chZ + dz * 0.145, 0.27, 0.028, 0.036, steelMatte, [0, -ang, 0]);
    cyl(chX + dx * 0.275, 0.052, chZ + dz * 0.275, 0.012, 0.012, 0.044, chromeChair, 8);
    cyl(chX + dx * 0.275, 0.024, chZ + dz * 0.275, 0.024, 0.024, 0.036, 0x161a22, 10, [Math.PI / 2, -ang, 0]);
  }
  // 镀铬气压升降杆 + 倾仰底盘机构
  cyl(chX, 0.255, chZ, 0.024, 0.028, 0.29, chromeChair, 12);
  box(chX, 0.405, chZ, 0.22, 0.055, 0.20, steelMatte);
  // 丰满包裹式人体工学坐垫 + 两侧翡翠护翼
  cushion(chX + 0.02, 0.468, chZ, 0.48, 0.085, 0.50, 0.035, chairSlate);
  for (const side of [-1, 1]) {
    cushion(chX + 0.02, 0.492, chZ + side * 0.225, 0.44, 0.065, 0.075, 0.025, jade);
  }
  // S 型弧线椅背钢脊 + 宽大透气靠背 + 侧翼包裹 + 奶油腰靠枕 + 可调头枕
  box(chX - 0.24, 0.58, chZ, 0.045, 0.34, 0.10, steelMatte, [0, 0, 0.16]);
  cushion(chX - 0.22, 0.77, chZ, 0.075, 0.54, 0.44, 0.032, chairSlate, 0);
  for (const side of [-1, 1]) {
    cushion(chX - 0.19, 0.77, chZ + side * 0.215, 0.095, 0.48, 0.068, 0.026, jade);
  }
  cushion(chX - 0.165, 0.61, chZ, 0.068, 0.14, 0.32, 0.028, cream); // 奶油护腰枕
  box(chX - 0.23, 1.05, chZ, 0.035, 0.09, 0.07, chromeChair);
  cushion(chX - 0.195, 1.115, chZ, 0.075, 0.12, 0.28, 0.032, chairSlate); // 舒适头枕
  // 双侧 T 型软包扶手
  for (const side of [-1, 1]) {
    box(chX - 0.01, 0.54, chZ + side * 0.275, 0.034, 0.18, 0.034, steelMatte);
    box(chX - 0.01, 0.455, chZ + side * 0.23, 0.034, 0.032, 0.10, steelMatte);
    cushion(chX + 0.02, 0.642, chZ + side * 0.275, 0.26, 0.036, 0.068, 0.014, 0x1b2029);
  }
  block(east - 0.54, deskZ, 0.94, 1.76, 'living_creator_desk');
  block(chX, chZ, 0.56, 0.56, 'living_ergo_chair');
  const plantX = east - 0.54,
    plantZ = south - 0.7;
  cyl(plantX, 0.28, plantZ, 0.23, 0.17, 0.52, clay);
  for (let i = 0; i < 7; i++) {
    const angle = i * 2.4,
      dx = Math.cos(angle),
      dz = Math.sin(angle),
      h = 0.77 + (i % 3) * 0.22;
    cyl(plantX + dx * 0.11, h - 0.16, plantZ + dz * 0.11, 0.012, 0.015, h - 0.35, forest, 5, [
      dz * 0.23,
      0,
      -dx * 0.23,
    ]);
    pieces.push({
      geo: new THREE.OctahedronGeometry(0.26),
      matKey: 'solid',
      pos: [cx + plantX + dx * 0.21, y0 + h + 0.1, cz + plantZ + dz * 0.21],
      scale: [1, 0.27, 0.56],
      rot: [0.12, -angle, 0.22],
      color: i % 2 ? jade : forest,
      disposeSource: true,
    });
  }
  block(plantX, plantZ, 0.42, 0.42, 'living_monstera');

  box(east - 0.086, 1.94, 1.44, 0.045, 0.8, 1.2, walnut);
  const interiorGroup = new THREE.Group();
  interiorGroup.visible = false;
  const home = { zone: 'player-apartment' };
  for (const dx of [-0.55, 0.55]) {
    addSeat(interiorGroup, cx + sofaX + dx, y0 + 0.52, cz + sofaZ + 0.199, 0, '观江沙发', {
      ...home,
      trigger: 'apt-sofa-lounge',
      range: 1.84,
    });
  }
  for (const dz of [-0.43, 0.43]) {
    addBed(interiorGroup, cx + bedX, y0 + 0.724, cz + bedZ + dz, Math.PI / 2, '江景大床', home);
  }
  addSeat(interiorGroup, cx + chX + 0.03, y0 + 0.511, cz + chZ, Math.PI / 2, '书桌椅', {
    ...home,
    desk: true,
    range: 1.06,
  });
  addSeat(interiorGroup, cx + east - 0.34, y0 + 0.47, cz + north + 1.5, -Math.PI / 2, '换鞋凳', {
    ...home,
    range: 1.04,
  });
  const print = new THREE.Mesh(
    new THREE.PlaneGeometry(1.15, 0.75),
    new THREE.MeshStandardMaterial({
      map: riverPrintTex,
      emissive: 0xffffff,
      emissiveMap: riverPrintTex,
      emissiveIntensity: 0.08,
      roughness: 0.72,
    }),
  );
  print.name = 'Apt1802_WenhuiBridgePrint';
  print.position.set(cx + east - 0.113, y0 + 1.94, cz + 1.44);
  print.rotation.y = -Math.PI / 2;
  interiorGroup.add(print);
  interiorGroup.name = 'PlayerApartment_1802_Interior';
  // 室内统一 0 动态光源建筑级柔和漫反射补光 Uniform（昼夜与 5 套主题实时平滑驱动）
  const indoorFillUniforms = {
    uIndoorFillColor: { value: new THREE.Color(0xfff8ee) },
    uIndoorFillStrength: { value: 0.46 },
    uIndoorFloorY: { value: y0 },
    uIndoorRoomH: { value: ROOM_H },
    ...createIndoorLightField(materials, obstacles, cx, cz, ROOM_W, ROOM_D),
  };
  const wallMaterial = injectWarmIndoorLighting(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.84,
      side: THREE.DoubleSide,
    }),
    indoorFillUniforms
  );
  const solidMaterial = injectWarmIndoorLighting(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.72,
      metalness: 0.08,
      side: THREE.DoubleSide,
    }),
    indoorFillUniforms
  );
  const lampShadeMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.36,
    emissive: new THREE.Color(0xffe4ad),
    emissiveIntensity: 0.85,
    side: THREE.DoubleSide,
  });
  const [wallShell] = createMergedMeshes(
    wallPieces,
    { wall: wallMaterial },
    { namePrefix: 'Apt1802_Walls', receiveShadow: true },
  );
  if (wallShell) {
    wallShell.userData.obstacle = true;
    interiorGroup.add(wallShell);
  }
  const [shell] = createMergedMeshes(
    pieces,
    { solid: solidMaterial },
    { namePrefix: 'Apt1802_Room', receiveShadow: true },
  );
  shell.userData.obstacle = true;
  interiorGroup.add(shell);
  const [lampShades] = createMergedMeshes(
    lampShadePieces,
    { lamp: lampShadeMaterial },
    { namePrefix: 'Apt1802_WarmLamps', receiveShadow: false },
  );
  if (lampShades) {
    lampShades.userData.skipAnimeOutline = true;
    lampShades.userData.obstacle = false; // collision-allow-passthrough: overhead ceiling lamp shade
    interiorGroup.add(lampShades);
  }
  // 严格遵守 0 动态光源红线：保留空组兼容旧接口，全室内采用建筑级自反照补光 + HDR 发光灯槽/射灯（0 PointLight/SpotLight）
  const indoorLightsGroup = new THREE.Group();
  indoorLightsGroup.name = 'Apt1802_IndoorLights';
  const floorTexture = getThemeFloorTexture('native_oak');
  const floorMaterial = injectWarmIndoorLighting(
    new THREE.MeshStandardMaterial({
      map: floorTexture,
      roughness: 0.76,
      color: 0xffffff,
    }),
    indoorFillUniforms
  );
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(ROOM_W, ROOM_D), floorMaterial);
  floor.position.set(cx, y0, cz);
  floor.rotation.x = -Math.PI / 2;
  floor.name = 'Apt1802_OakFloor';
  floor.receiveShadow = true;
  floor.userData.walkable = true;
  floor.userData.obstacle = false; // collision-allow-passthrough: walkable oak floor slab
  interiorGroup.add(floor);

  // 卫生间专属：暖白瓷砖铺装地板（独立于客厅人字橡木，干净明亮高级）
  const bathTileTex = createBathroomTileTexture();
  const bathFloorMaterial = injectWarmIndoorLighting(
    new THREE.MeshStandardMaterial({
      map: bathTileTex,
      roughness: 0.45,
      metalness: 0.05,
      color: 0xffffff,
    }),
    indoorFillUniforms
  );
  const bathFloorMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.04, 2.02), bathFloorMaterial);
  bathFloorMesh.position.set(cx + 1.83, y0 + 0.016, cz + north + 1.08);
  bathFloorMesh.rotation.x = -Math.PI / 2;
  bathFloorMesh.name = 'Apt1802_BathroomPorcelainFloor';
  bathFloorMesh.receiveShadow = true;
  bathFloorMesh.userData.walkable = true;
  bathFloorMesh.userData.obstacle = false; // collision-allow-passthrough: walkable bathroom tile floor
  interiorGroup.add(bathFloorMesh);

  // 卫生间步入式无框黑边淋浴钢化玻璃隔断（高通透、不阻挡门洞、0 动态灯）
  const bathGlassMat = markShared(
    new THREE.MeshStandardMaterial({
      color: 0xe6f5fb,
      transparent: true,
      opacity: 0.22,
      roughness: 0.10,
      metalness: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  const showerGlassMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.84, 2.04), bathGlassMat);
  showerGlassMesh.name = 'Apt1802_ShowerGlassScreen';
  showerGlassMesh.position.set(cx + 1.80, y0 + 1.07, cz + bathFront - 0.50);
  showerGlassMesh.rotation.y = Math.PI / 2;
  showerGlassMesh.userData.obstacle = false; // collision-allow-passthrough: frameless walk-in shower glass
  showerGlassMesh.userData.skipAnimeOutline = true;
  interiorGroup.add(showerGlassMesh);

  // ---------- 5 套 1802 精装主题专属装饰组（按主题一键切换，0 动态光源） ----------
  const themeAccentGroups = {};
  {
    // 奶油法式：石膏线金边顶角框 + 暖白暗藏天花灯槽（0 动态灯）
    const gCream = new THREE.Group();
    gCream.name = 'Apt1802_ThemeAccent_CreamFrench';
    const cEntries = [];
    pushBox(cEntries, 'solid', ROOM_W - 0.3, 0.09, 0.09, cx, y0 + ROOM_H - 0.08, cz + north + 0.11, 0xead6b0);
    pushBox(cEntries, 'solid', 0.09, 0.09, ROOM_D - 0.3, cx + east - 0.11, y0 + ROOM_H - 0.08, cz, 0xead6b0);
    pushBox(cEntries, 'solid', 0.09, 0.09, ROOM_D - 0.3, cx + west + 0.11, y0 + ROOM_H - 0.08, cz, 0xead6b0);
    const [cm] = createMergedMeshes(cEntries, { solid: solidMaterial }, { namePrefix: 'Apt1802_CreamTrim' });
    if (cm) { cm.userData.obstacle = false; // collision-allow-passthrough: ceiling crown trim
      gCream.add(cm); }
    const creamGlowMat = markShared(new THREE.MeshBasicMaterial({ color: 0xfff0d2 }));
    const cgEntries = [];
    pushBox(cgEntries, 'g', ROOM_W - 0.6, 0.025, 0.03, cx, y0 + ROOM_H - 0.12, cz + north + 0.18);
    pushBox(cgEntries, 'g', 0.03, 0.025, ROOM_D - 0.6, cx + east - 0.18, y0 + ROOM_H - 0.12, cz);
    pushBox(cgEntries, 'g', 0.03, 0.025, ROOM_D - 0.6, cx + west + 0.18, y0 + ROOM_H - 0.12, cz);
    const [cgm] = createMergedMeshes(cgEntries, { g: creamGlowMat }, { namePrefix: 'Apt1802_CreamCove' });
    if (cgm) { cgm.userData.obstacle = false; // collision-allow-passthrough: ceiling light cove
      cgm.userData.skipAnimeOutline = true; gCream.add(cgm); }
    gCream.visible = false;
    interiorGroup.add(gCream);
    themeAccentGroups.cream_french = gCream;

    // 工业风 Loft：顶部暴露黑钢横梁 + 轨道爱迪生暖琥珀球灯（0 动态灯）
    const gLoft = new THREE.Group();
    gLoft.name = 'Apt1802_ThemeAccent_IndustrialLoft';
    const lEntries = [];
    for (const bx of [-3.4, -0.5, 2.4, 4.4]) {
      pushBox(lEntries, 'solid', 0.16, 0.18, ROOM_D - 0.3, cx + bx, y0 + ROOM_H - 0.11, cz, 0x262a30);
    }
    pushBox(lEntries, 'solid', ROOM_W - 0.3, 0.10, 0.14, cx, y0 + ROOM_H - 0.12, cz + 0.4, 0x2f343c);
    const [lm] = createMergedMeshes(lEntries, { solid: solidMaterial }, { namePrefix: 'Apt1802_LoftBeams' });
    if (lm) { lm.userData.obstacle = false; // collision-allow-passthrough: overhead ceiling beam
      gLoft.add(lm); }
    const edisonMat = markShared(new THREE.MeshBasicMaterial({ color: 0xffd282 }));
    const lgEntries = [];
    for (const bx of [-3.4, -0.5, 2.4, 4.4]) {
      for (const bz of [-1.2, 1.4]) {
        lgEntries.push({ geo: new THREE.SphereGeometry(0.068, 10, 8), matKey: 'e', pos: [cx + bx, y0 + ROOM_H - 0.25, cz + bz], disposeSource: true });
      }
    }
    const [lgm] = createMergedMeshes(lgEntries, { e: edisonMat }, { namePrefix: 'Apt1802_LoftBulbs' });
    if (lgm) { lgm.userData.obstacle = false; // collision-allow-passthrough: overhead edison bulb
      lgm.userData.skipAnimeOutline = true; gLoft.add(lgm); }
    gLoft.visible = false;
    interiorGroup.add(gLoft);
    themeAccentGroups.industrial_loft = gLoft;

    // 柳州竹木茶室：禅意竹格栅饰条 + 吊顶木格 + 暖金天花宣纸灯条（0 动态灯）
    const gBamboo = new THREE.Group();
    gBamboo.name = 'Apt1802_ThemeAccent_BambooTea';
    const bEntries = [];
    for (let i = 0; i < 9; i++) {
      pushBox(bEntries, 'solid', 0.05, 0.06, ROOM_D - 0.4, cx - 4.2 + i * 1.05, y0 + ROOM_H - 0.06, cz, 0x7b5c3b);
    }
    for (let i = 0; i < 6; i++) {
      pushCyl(bEntries, 'solid', 0.025, 0.025, ROOM_H - 0.2, 6, cx + east - 0.14, y0 + ROOM_H * 0.5, cz - 2.1 + i * 0.16, 0x6b8c59);
    }
    const [bm] = createMergedMeshes(bEntries, { solid: solidMaterial }, { namePrefix: 'Apt1802_BambooTrim' });
    if (bm) { bm.userData.obstacle = false; // collision-allow-passthrough: ceiling bamboo trim
      gBamboo.add(bm); }
    const teaGlowMat = markShared(new THREE.MeshBasicMaterial({ color: 0xffe4a0 }));
    const bgEntries = [];
    pushBox(bgEntries, 't', ROOM_W - 0.8, 0.024, 0.04, cx, y0 + ROOM_H - 0.09, cz + 0.55);
    pushBox(bgEntries, 't', ROOM_W - 0.8, 0.024, 0.04, cx, y0 + ROOM_H - 0.09, cz - 1.45);
    const [bgm] = createMergedMeshes(bgEntries, { t: teaGlowMat }, { namePrefix: 'Apt1802_BambooGlow' });
    if (bgm) { bgm.userData.obstacle = false; // collision-allow-passthrough: ceiling tea light strip
      bgm.userData.skipAnimeOutline = true; gBamboo.add(bgm); }
    gBamboo.visible = false;
    interiorGroup.add(gBamboo);
    themeAccentGroups.bamboo_tea = gBamboo;

    // 龙城赛博电竞房：荧光青柠 & 冰蓝 HDR 自发光灯带（0 动态灯）
    const gCyber = new THREE.Group();
    gCyber.name = 'Apt1802_ThemeAccent_CyberEsports';
    const cyberLimeMat = markShared(new THREE.MeshBasicMaterial({ color: 0xccf73a }));
    const cyberCyanMat = markShared(new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
    const cyEntries = [];
    pushBox(cyEntries, 'lime', ROOM_W - 0.4, 0.035, 0.035, cx, y0 + ROOM_H - 0.06, cz + north + 0.12);
    pushBox(cyEntries, 'lime', 0.035, 0.035, ROOM_D - 0.4, cx + east - 0.12, y0 + ROOM_H - 0.06, cz);
    pushBox(cyEntries, 'cyan', 0.035, 0.035, ROOM_D - 0.4, cx + west + 0.12, y0 + ROOM_H - 0.06, cz);
    pushBox(cyEntries, 'cyan', ROOM_W - 0.4, 0.025, 0.025, cx, y0 + 0.06, cz + north + 0.12);
    const cyMeshes = createMergedMeshes(cyEntries, { lime: cyberLimeMat, cyan: cyberCyanMat }, { namePrefix: 'Apt1802_CyberNeon' });
    for (const m of cyMeshes) {
      m.userData.obstacle = false;
      m.userData.skipAnimeOutline = true;
      gCyber.add(m);
    }
    gCyber.visible = false;
    interiorGroup.add(gCyber);
    themeAccentGroups.cyber_esports = gCyber;
  }

  let currentThemeId = 'native_oak';
  let appliedThemeId = '';
  function setTheme(themeId) {
    const tid = normalizeHomeThemeId(themeId);
    if (tid === appliedThemeId) return tid;
    appliedThemeId = tid;
    currentThemeId = tid;
    const spec = HOME_THEME_SPECS[tid] || HOME_THEME_SPECS.native_oak;
    wallMaterial.color.setHex(spec.wallTint);
    solidMaterial.color.setHex(spec.solidTint);
    lampShadeMaterial.emissive.setHex(spec.lampEmissive);
    const nextFloorTex = getThemeFloorTexture(tid);
    floorMaterial.map = nextFloorTex;
    floorMaterial.needsUpdate = true;
    for (const [k, grp] of Object.entries(themeAccentGroups)) {
      grp.visible = k === tid;
    }
    syncIndoorLights();
    return tid;
  }
  function getTheme() {
    return currentThemeId;
  }

  const leaf = [],
    midDoor = (doorStart + doorEnd) / 2;
  function leafPiece(y, z, w, h, d, color) {
    pushBox(leaf, 'solid', w, h, d, cx + partition - 0.11, y0 + y, cz + midDoor + z, color);
  }
  leafPiece(0.41, 0, 0.07, 0.82, leafWidth, oak);
  leafPiece(1.05, -leafWidth / 2 + 0.14, 0.115, 0.23, 0.055, iron);
  for (const z of [-leafWidth / 2 + 0.025, leafWidth / 2 - 0.025]) leafPiece(1.21, z, 0.072, 2.42, 0.052, walnut);
  for (const y of [0.83, 1.62, 2.4]) leafPiece(y, 0, 0.07, 0.054, leafWidth, walnut);
  for (let i = 1; i < 6; i++) leafPiece(1.61, -leafWidth / 2 + (i * leafWidth) / 6, 0.045, 1.56, 0.035, oak);
  const [slider] = createMergedMeshes(leaf, { solid: solidMaterial }, { namePrefix: 'Apt1802_SlidingDoor' });
  interiorGroup.add(slider);
  const sliderBounds = block(partition - 0.11, midDoor, 0.08, leafWidth);
  let doorOpen;
  function setDoorOpen(open) {
    doorOpen = open;
    slider.position.z = open ? leafWidth + 0.055 : 0;
    sliderBounds.minZ = cz + doorStart + slider.position.z;
    sliderBounds.maxZ = cz + doorEnd + slider.position.z;
  }
  setDoorOpen(true);
  function toggleDoor(pos) {
    if (
      doorOpen &&
      Math.abs(pos.x - (cx + partition - 0.11)) < 0.42 &&
      pos.z > cz + doorStart - 0.34 &&
      pos.z < cz + doorEnd + 0.34
    )
      return false;
    setDoorOpen(!doorOpen);
    return true;
  }

  const fallbackCard = createDefaultIdCardTexture();
  let customIdCardTex = null;
  const cardMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: fallbackCard,
    emissive: 0xffffff,
    emissiveMap: fallbackCard,
    emissiveIntensity: 0.84,
    roughness: 0.48,
  });
  const card = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 0.47), cardMaterial);
  card.position.set(cx + east - 0.132, y0 + 1.57, cz + idZ);
  card.rotation.y = -Math.PI / 2;
  card.name = 'Apartment1802_IdCardFrame';
  card.userData.skipAnimeOutline = true;
  card.userData.obstacle = false; // collision-allow-passthrough: wall framed resident ID card
  interiorGroup.add(card);
  const rainMaterial = new THREE.MeshBasicMaterial({
    map: createRaindropTexture(),
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const rain = new THREE.Mesh(new THREE.PlaneGeometry(ROOM_W - 0.19, 2.5), rainMaterial);
  rain.name = 'Apartment1802_RainGlass';
  rain.position.set(cx, y0 + 1.64, cz + south - 0.15);
  rain.userData.skipAnimeOutline = true;
  interiorGroup.add(rain);

  // ---------- 1802 室 3 件真 3D 实景公寓收藏摆件（默认隐藏，按拥有态显示，0 动态灯） ----------
  const decorAcrylicMat = markShared(
    new THREE.MeshStandardMaterial({
      color: 0xeaf6ff,
      roughness: 0.12,
      metalness: 0.15,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );

  // 1) 1:18 紫荆粉五菱宏光 MINIEV 车模 + 炭黑展台 + 透明亚克力罩（东窗写字台）
  const wulingPos = [cx + east - 0.54, y0 + 0.80, cz + 0.96];
  const decorWulingGroup = new THREE.Group();
  decorWulingGroup.name = 'Apt1802_Decor_WulingModel';
  decorWulingGroup.position.set(...wulingPos);
  decorWulingGroup.visible = false;
  {
    const wEntries = [];
    // 炭黑展台底座 + 金色铭牌条
    pushBox(wEntries, 'solid', 0.36, 0.026, 0.22, 0, 0.013, 0, 0x181c24);
    pushBox(wEntries, 'solid', 0.11, 0.014, 0.012, 0, 0.014, 0.112, 0xd8b464);
    // 车模主体（紫荆粉方盒子 + 奶油白车顶 + 深色玻璃 + 四轮 + 银红五菱标 + 绿牌）
    pushBox(wEntries, 'solid', 0.23, 0.068, 0.115, 0, 0.072, 0, 0xf2aec4);
    pushBox(wEntries, 'solid', 0.165, 0.056, 0.106, -0.012, 0.128, 0, 0xf8f6ef);
    pushBox(wEntries, 'solid', 0.17, 0.044, 0.109, -0.012, 0.124, 0, 0x2b3644);
    pushBox(wEntries, 'solid', 0.172, 0.012, 0.11, -0.012, 0.156, 0, 0xf8f6ef);
    // 前后 LED 灯组 + 五菱红标 + 绿牌
    pushBox(wEntries, 'solid', 0.01, 0.018, 0.024, 0.116, 0.078, 0.036, 0xfff7dc);
    pushBox(wEntries, 'solid', 0.01, 0.018, 0.024, 0.116, 0.078, -0.036, 0xfff7dc);
    pushBox(wEntries, 'solid', 0.012, 0.014, 0.018, 0.116, 0.078, 0, 0xe84a4a);
    pushBox(wEntries, 'solid', 0.01, 0.013, 0.036, 0.116, 0.052, 0, 0x3ec47b);
    pushBox(wEntries, 'solid', 0.01, 0.018, 0.024, -0.116, 0.078, 0.036, 0xe85a50);
    pushBox(wEntries, 'solid', 0.01, 0.018, 0.024, -0.116, 0.078, -0.036, 0xe85a50);
    // 4 只轮子
    for (const wx of [-0.072, 0.072]) {
      for (const wz of [-0.056, 0.056]) {
        pushCyl(wEntries, 'solid', 0.024, 0.024, 0.016, 10, wx, 0.048, wz, 0x1d222a, [Math.PI / 2, 0, 0]);
        pushCyl(wEntries, 'solid', 0.013, 0.013, 0.018, 8, wx, 0.048, wz, 0xf2f0ea, [Math.PI / 2, 0, 0]);
      }
    }
    const [wMesh] = createMergedMeshes(wEntries, { solid: solidMaterial }, { namePrefix: 'Apt1802_WulingBody' });
    wMesh.rotation.y = 0.26;
    decorWulingGroup.add(wMesh);
    // 透明亚克力防尘罩
    const cover = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.175, 0.20), decorAcrylicMat);
    cover.name = 'Apt1802_WulingAcrylic';
    cover.position.set(0, 0.026 + 0.0875, 0);
    cover.userData.skipAnimeOutline = true;
    decorWulingGroup.add(cover);
  }
  interiorGroup.add(decorWulingGroup);

  // 2) 柳州青瓷细颈洋紫荆插花（南落地窗窗台正对柳江）
  const vasePos = [cx + 0.84, y0 + 0.43, cz + south - 0.19];
  const decorVaseGroup = new THREE.Group();
  decorVaseGroup.name = 'Apt1802_Decor_BauhiniaVase';
  decorVaseGroup.position.set(...vasePos);
  decorVaseGroup.visible = false;
  {
    const vEntries = [];
    // 青瓷瓶足 + 圆腹 + 细颈 + 敞口
    pushCyl(vEntries, 'solid', 0.055, 0.046, 0.03, 12, 0, 0.015, 0, 0x629e8e);
    pushCyl(vEntries, 'solid', 0.082, 0.056, 0.12, 12, 0, 0.085, 0, 0x7bc0ae);
    pushCyl(vEntries, 'solid', 0.046, 0.082, 0.09, 12, 0, 0.185, 0, 0x8ad0be);
    pushCyl(vEntries, 'solid', 0.032, 0.044, 0.11, 12, 0, 0.28, 0, 0x8ad0be);
    pushCyl(vEntries, 'solid', 0.045, 0.032, 0.025, 12, 0, 0.345, 0, 0xa2dfd0);
    // 3 支优雅花枝
    const branches = [
      { pos: [0.02, 0.44, 0.01], rot: [0.12, 0, -0.26], len: 0.26 },
      { pos: [-0.03, 0.43, -0.02], rot: [-0.15, 0.4, 0.32], len: 0.24 },
      { pos: [0.0, 0.46, 0.025], rot: [0.22, -0.2, 0.06], len: 0.28 },
    ];
    for (const br of branches) {
      pushCyl(vEntries, 'solid', 0.005, 0.008, br.len, 6, br.pos[0], br.pos[1], br.pos[2], 0x5c4030, br.rot);
    }
    // 盛放粉白洋紫荆花簇与嫩叶
    const blooms = [
      [0.065, 0.56, 0.02, 0.046, 0xff9bc5],
      [0.095, 0.51, 0.04, 0.038, 0xffd2e5],
      [-0.075, 0.54, -0.03, 0.044, 0xff8ab9],
      [-0.045, 0.59, 0.01, 0.036, 0xfff4f8],
      [0.015, 0.61, 0.05, 0.048, 0xff9bc5],
      [0.03, 0.49, -0.04, 0.036, 0xffc6df],
      [-0.02, 0.51, 0.06, 0.034, 0xffa8cc],
    ];
    for (const [bx, by, bz, r, col] of blooms) {
      vEntries.push({
        geo: new THREE.IcosahedronGeometry(r, 1),
        matKey: 'solid',
        pos: [bx, by, bz],
        color: col,
        disposeSource: true,
      });
    }
    for (const [lx, ly, lz, ry] of [
      [0.05, 0.45, 0.04, 0.4],
      [-0.06, 0.44, -0.02, -0.8],
      [0.01, 0.47, -0.05, 1.2],
    ]) {
      pushBox(vEntries, 'solid', 0.052, 0.008, 0.034, lx, ly, lz, 0x4f8c63, [0.2, ry, 0.25]);
    }
    const [vMesh] = createMergedMeshes(vEntries, { solid: solidMaterial }, { namePrefix: 'Apt1802_BauhiniaVase' });
    decorVaseGroup.add(vMesh);
  }
  interiorGroup.add(decorVaseGroup);

  // 3) 胡桃木复古黑胶唱片机（东窗写字台，支持唱片匀速旋转 + 唱臂轻摆）
  const vinylPos = [cx + east - 0.54, y0 + 0.80, cz + 1.86];
  const decorVinylGroup = new THREE.Group();
  decorVinylGroup.name = 'Apt1802_Decor_VinylPlayer';
  decorVinylGroup.position.set(...vinylPos);
  decorVinylGroup.visible = false;
  let vinylDiscMesh = null;
  let tonearmPivot = null;
  {
    const baseEntries = [];
    // 4 只防震胶脚 + 胡桃木主箱体 + 金属面板 + 旋钮
    for (const fx of [-0.15, 0.15]) {
      for (const fz of [-0.13, 0.13]) {
        pushCyl(baseEntries, 'solid', 0.016, 0.018, 0.014, 8, fx, 0.007, fz, 0x22262e);
      }
    }
    pushBox(baseEntries, 'solid', 0.36, 0.062, 0.32, 0, 0.045, 0, 0x6b442e);
    pushBox(baseEntries, 'solid', 0.33, 0.008, 0.29, 0, 0.079, 0, 0x2b3038);
    // 铜色调节旋钮与唱臂底座
    pushCyl(baseEntries, 'solid', 0.016, 0.016, 0.016, 10, -0.125, 0.088, 0.115, 0xd4b274);
    pushCyl(baseEntries, 'solid', 0.012, 0.012, 0.014, 10, -0.125, 0.087, 0.072, 0xd4b274);
    pushCyl(baseEntries, 'solid', 0.024, 0.028, 0.024, 10, 0.12, 0.092, -0.105, 0xcfd6de);
    const [baseMesh] = createMergedMeshes(baseEntries, { solid: solidMaterial }, { namePrefix: 'Apt1802_VinylBase' });
    decorVinylGroup.add(baseMesh);

    // 可匀速旋转的黑胶碟片 + 橙红唱标 + 银色中心轴
    const discEntries = [];
    pushCyl(discEntries, 'solid', 0.122, 0.124, 0.008, 20, 0, 0.004, 0, 0x161920);
    pushCyl(discEntries, 'solid', 0.044, 0.044, 0.010, 14, 0, 0.005, 0, 0xe85a3c);
    pushCyl(discEntries, 'solid', 0.006, 0.006, 0.022, 8, 0, 0.012, 0, 0xe2e8f0);
    // 唱标微色块方便肉眼看清旋转节奏
    pushBox(discEntries, 'solid', 0.022, 0.003, 0.008, 0.02, 0.011, 0, 0xfff2d6);
    [vinylDiscMesh] = createMergedMeshes(discEntries, { solid: solidMaterial }, { namePrefix: 'Apt1802_VinylDisc' });
    vinylDiscMesh.position.set(-0.02, 0.083, 0.01);
    decorVinylGroup.add(vinylDiscMesh);

    // 可轻摆的银色唱臂
    tonearmPivot = new THREE.Group();
    tonearmPivot.name = 'Apt1802_VinylTonearm';
    tonearmPivot.position.set(0.12, 0.105, -0.105);
    const armEntries = [];
    pushCyl(armEntries, 'solid', 0.0045, 0.0045, 0.19, 6, 0, 0, 0.095, 0xd8dfe8, [Math.PI / 2, 0, 0]);
    pushBox(armEntries, 'solid', 0.018, 0.012, 0.032, -0.006, -0.003, 0.195, 0x1d222a, [0, 0.25, 0]);
    const [armMesh] = createMergedMeshes(armEntries, { solid: solidMaterial }, { namePrefix: 'Apt1802_TonearmMesh' });
    tonearmPivot.add(armMesh);
    decorVinylGroup.add(tonearmPivot);
  }
  interiorGroup.add(decorVinylGroup);

  // 4) 《柳江冲冲冲》双门冠军大冰箱（紧贴卧室隔墙客厅侧，绝不与沙发/茶几/写字台/玄关重叠，0 动态灯）
  const fridgePos = [cx + partition + 0.40, y0, cz + 1.68];
  const decorFridgeGroup = new THREE.Group();
  decorFridgeGroup.name = 'Apt1802_Decor_ChampionFridge';
  decorFridgeGroup.position.set(...fridgePos);
  decorFridgeGroup.rotation.y = Math.PI / 2; // 正面朝 +X 面向客厅
  decorFridgeGroup.visible = false;
  {
    const fEntries = [];
    const pearlWhite = 0xf6f8fb;
    const brushedSilver = 0xe1e7ee;
    const chrome = 0xd2dae4;
    const darkTrim = 0x262d38;
    const crimson = 0xd8212b;
    const crimsonDark = 0xb01822;
    const goldPlaque = 0xe8b948;

    // 底部防震脚与主箱体（0.88m 宽 × 1.84m 高 × 0.66m 深）
    for (const fx of [-0.36, 0.36]) {
      for (const fz of [-0.25, 0.25]) {
        pushCyl(fEntries, 'solid', 0.032, 0.036, 0.035, 8, fx, 0.0175, fz, darkTrim);
      }
    }
    pushBox(fEntries, 'solid', 0.88, 1.80, 0.60, 0, 0.935, -0.025, pearlWhite);
    // 左右拉丝银双开门板（带门缝倒角间隙）
    pushBox(fEntries, 'solid', 0.422, 1.76, 0.055, -0.222, 0.935, 0.30, brushedSilver);
    pushBox(fEntries, 'solid', 0.422, 1.76, 0.055, 0.222, 0.935, 0.30, brushedSilver);
    // 门缝暗槽与冷藏/冷冻装饰腰线
    pushBox(fEntries, 'solid', 0.018, 1.75, 0.04, 0, 0.935, 0.298, darkTrim);
    pushBox(fEntries, 'solid', 0.86, 0.016, 0.058, 0, 0.72, 0.302, 0xc4ccd6);
    // 竖向镀铬双把手（含上下支座）
    for (const hx of [-0.048, 0.048]) {
      pushCyl(fEntries, 'solid', 0.012, 0.012, 0.74, 10, hx, 1.12, 0.355, chrome);
      pushBox(fEntries, 'solid', 0.022, 0.024, 0.042, hx, 1.44, 0.335, chrome);
      pushBox(fEntries, 'solid', 0.022, 0.024, 0.042, hx, 0.80, 0.335, chrome);
    }
    // 左侧门嵌入式冰水饮水机凹槽 + 出水嘴 + 接水盘
    pushBox(fEntries, 'solid', 0.19, 0.28, 0.022, -0.23, 1.12, 0.326, darkTrim);
    pushBox(fEntries, 'solid', 0.16, 0.018, 0.036, -0.23, 0.995, 0.338, chrome);
    pushCyl(fEntries, 'solid', 0.012, 0.010, 0.045, 8, -0.23, 1.21, 0.336, chrome);

    // 3D 大红绸缎十字丝带（包覆正面与箱体侧面）
    pushBox(fEntries, 'solid', 0.088, 1.81, 0.016, 0, 0.935, 0.335, crimson);
    pushBox(fEntries, 'solid', 0.088, 0.016, 0.67, 0, 1.842, 0.005, crimson);
    pushBox(fEntries, 'solid', 0.90, 0.088, 0.016, 0, 1.32, 0.336, crimson);
    pushBox(fEntries, 'solid', 0.016, 0.088, 0.67, -0.448, 1.32, 0.005, crimson);
    pushBox(fEntries, 'solid', 0.016, 0.088, 0.67, 0.448, 1.32, 0.005, crimson);

    // 3D 立体双耳蝴蝶结 + 中心绸结 + 飘逸丝带尾
    pushBox(fEntries, 'solid', 0.095, 0.095, 0.055, 0, 1.32, 0.365, crimsonDark);
    for (const side of [-1, 1]) {
      pushBox(fEntries, 'solid', 0.21, 0.125, 0.052, side * 0.135, 1.345, 0.365, crimson, [0, side * -0.22, side * 0.22]);
      pushBox(fEntries, 'solid', 0.14, 0.068, 0.032, side * 0.125, 1.345, 0.382, crimsonDark, [0, side * -0.22, side * 0.22]);
      // 下垂燕尾丝带
      pushBox(fEntries, 'solid', 0.072, 0.27, 0.018, side * 0.085, 1.16, 0.352, crimson, [0, 0, side * -0.24]);
    }
    // 金色「柳江冲冲冲冠军」荣誉铭牌底托（右侧门上沿）
    pushBox(fEntries, 'solid', 0.30, 0.14, 0.016, 0.225, 1.56, 0.334, goldPlaque);

    const [fridgeBodyMesh] = createMergedMeshes(
      fEntries,
      { solid: solidMaterial },
      { namePrefix: 'Apt1802_ChampionFridgeBody' },
    );
    decorFridgeGroup.add(fridgeBodyMesh);

    // 青色 LED 温控条（纯自发光无实时光源）
    const ledStripMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.15, 0.026),
      new THREE.MeshBasicMaterial({ color: 0x3ef2ff }),
    );
    ledStripMesh.name = 'Apt1802_ChampionFridgeLed';
    ledStripMesh.position.set(-0.23, 1.29, 0.338);
    ledStripMesh.userData.skipAnimeOutline = true;
    decorFridgeGroup.add(ledStripMesh);

    // 金色荣誉铭牌 Canvas 贴图（「柳江冲冲冲冠军」）
    let plaqueTex = null;
    const pCanvas = makeCanvas(256, 112);
    if (pCanvas) {
      const pCtx = pCanvas.getContext('2d');
      const grad = pCtx.createLinearGradient(0, 0, 256, 112);
      grad.addColorStop(0, '#f7d66b');
      grad.addColorStop(0.5, '#e4ae34');
      grad.addColorStop(1, '#f4cf5c');
      pCtx.fillStyle = grad;
      pCtx.fillRect(0, 0, 256, 112);
      pCtx.strokeStyle = '#7a4d08';
      pCtx.lineWidth = 5;
      pCtx.strokeRect(5, 5, 246, 102);
      pCtx.fillStyle = '#3b1d04';
      pCtx.font = 'bold 26px "PingFang SC", "Microsoft YaHei", sans-serif';
      pCtx.textAlign = 'center';
      pCtx.textBaseline = 'middle';
      pCtx.fillText('柳江冲冲冲冠军', 128, 44);
      pCtx.font = 'bold 14px "Inter", sans-serif';
      pCtx.fillStyle = '#5c3108';
      pCtx.fillText('CHAMPION EDITION · 1802', 128, 82);
      plaqueTex = new THREE.CanvasTexture(pCanvas);
      plaqueTex.colorSpace = THREE.SRGBColorSpace;
      plaqueTex.needsUpdate = true;
      optimizeStaticCanvasTexture(plaqueTex, { keepCanvas: true });
    } else {
      plaqueTex = makeFallbackTexture(232, 185, 72);
    }
    const plaqueMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.28, 0.122),
      new THREE.MeshBasicMaterial({ map: plaqueTex }),
    );
    plaqueMesh.name = 'Apt1802_ChampionFridgePlaque';
    plaqueMesh.position.set(0.225, 1.56, 0.344);
    plaqueMesh.userData.skipAnimeOutline = true;
    decorFridgeGroup.add(plaqueMesh);
  }
  interiorGroup.add(decorFridgeGroup);

  // 5) 《男生女生向前冲》里程碑摆件：柳江黄金铜钟摆件 (trophy_river_bell，玄关柜右侧)
  const bellTrophyPos = [cx + east - 0.30, y0 + 1.083, cz + consoleZ + 0.28];
  const decorBellTrophyGroup = new THREE.Group();
  decorBellTrophyGroup.name = 'Apt1802_Decor_RiverBellTrophy';
  decorBellTrophyGroup.position.set(...bellTrophyPos);
  decorBellTrophyGroup.rotation.y = -Math.PI / 2;
  decorBellTrophyGroup.visible = false;
  {
    const bEntries = [];
    // 胡桃木展台底座 + 金铭牌
    pushBox(bEntries, 'solid', 0.26, 0.032, 0.18, 0, 0.016, 0, 0x3b2618);
    pushBox(bEntries, 'solid', 0.14, 0.016, 0.012, 0, 0.016, 0.092, 0xf2c94c);
    // 红金双柱微型龙门架
    for (const sx of [-0.095, 0.095]) {
      pushCyl(bEntries, 'solid', 0.012, 0.014, 0.26, 8, sx, 0.16, 0, 0xd8212b);
    }
    pushBox(bEntries, 'solid', 0.24, 0.022, 0.032, 0, 0.295, 0, 0xf2c94c);
    // 铸铜黄金大钟主体（顶部钟钮 + 钟身 + 宽裙边 + 钟锤）
    pushCyl(bEntries, 'solid', 0.016, 0.018, 0.03, 10, 0, 0.265, 0, 0xd49a2a);
    pushCyl(bEntries, 'solid', 0.032, 0.056, 0.11, 14, 0, 0.195, 0, 0xf5c842);
    pushCyl(bEntries, 'solid', 0.056, 0.072, 0.032, 14, 0, 0.125, 0, 0xe8b024);
    pushCyl(bEntries, 'solid', 0.012, 0.012, 0.035, 8, 0, 0.102, 0, 0x7a4d08);
    const [bellMesh] = createMergedMeshes(bEntries, { solid: solidMaterial }, { namePrefix: 'Apt1802_RiverBellTrophyBody' });
    decorBellTrophyGroup.add(bellMesh);
  }
  interiorGroup.add(decorBellTrophyGroup);

  // 6) 《男生女生向前冲》双道全金牌里程碑：五菱冲冲冲定制车模摆件 (decor_rush_wuling_trophy，南落地窗窗台)
  const rushWulingPos = [cx + 2.05, y0 + 0.43, cz + south - 0.19];
  const decorRushWulingGroup = new THREE.Group();
  decorRushWulingGroup.name = 'Apt1802_Decor_RushWulingTrophy';
  decorRushWulingGroup.position.set(...rushWulingPos);
  decorRushWulingGroup.rotation.y = -0.28;
  decorRushWulingGroup.visible = false;
  {
    const rwEntries = [];
    // 冠军双层黑金荧光青柠奖杯底座
    pushBox(rwEntries, 'solid', 0.40, 0.028, 0.24, 0, 0.014, 0, 0x14181f);
    pushBox(rwEntries, 'solid', 0.36, 0.014, 0.20, 0, 0.035, 0, 0xccf73a);
    pushBox(rwEntries, 'solid', 0.15, 0.016, 0.012, 0, 0.015, 0.122, 0xfbbf24);
    // 涂装定制电光蓝+荧光青柠五菱冲冲冲冠军赛车模 + 尾翼
    pushBox(rwEntries, 'solid', 0.25, 0.070, 0.122, 0, 0.095, 0, 0x2563eb);
    pushBox(rwEntries, 'solid', 0.175, 0.056, 0.112, -0.012, 0.152, 0, 0xccf73a);
    pushBox(rwEntries, 'solid', 0.18, 0.044, 0.115, -0.012, 0.148, 0, 0x1e293b);
    pushBox(rwEntries, 'solid', 0.182, 0.012, 0.114, -0.012, 0.180, 0, 0xf8fafc);
    // 竞赛尾翼 + 五菱红标 + 黄金冠军杯小饰
    pushBox(rwEntries, 'solid', 0.035, 0.010, 0.126, -0.12, 0.176, 0, 0xff4d5a);
    pushBox(rwEntries, 'solid', 0.014, 0.016, 0.020, 0.126, 0.098, 0, 0xe84a4a);
    for (const wx of [-0.078, 0.078]) {
      for (const wz of [-0.060, 0.060]) {
        pushCyl(rwEntries, 'solid', 0.026, 0.026, 0.018, 10, wx, 0.070, wz, 0x14181f, [Math.PI / 2, 0, 0]);
        pushCyl(rwEntries, 'solid', 0.014, 0.014, 0.020, 8, wx, 0.070, wz, 0xfbbf24, [Math.PI / 2, 0, 0]);
      }
    }
    const [rwMesh] = createMergedMeshes(rwEntries, { solid: solidMaterial }, { namePrefix: 'Apt1802_RushWulingTrophyBody' });
    decorRushWulingGroup.add(rwMesh);
    const rwCover = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.19, 0.21), decorAcrylicMat);
    rwCover.name = 'Apt1802_RushWulingAcrylic';
    rwCover.position.set(0, 0.042 + 0.095, 0);
    rwCover.userData.skipAnimeOutline = true;
    decorRushWulingGroup.add(rwCover);
  }
  interiorGroup.add(decorRushWulingGroup);

  // 7) 开服破千纪念限定摆件：柳江烟花纪念水晶球 (decor_firework_globe，南落地窗窗台)
  const fwGlobePos = [cx + 1.42, y0 + 0.43, cz + south - 0.19];
  const decorFireworkGlobeGroup = new THREE.Group();
  decorFireworkGlobeGroup.name = 'Apt1802_Decor_FireworkGlobe';
  decorFireworkGlobeGroup.position.set(...fwGlobePos);
  decorFireworkGlobeGroup.visible = false;
  {
    const fgEntries = [];
    // 黑金纪念圆台底座 + 金铭牌
    pushCyl(fgEntries, 'solid', 0.105, 0.12, 0.036, 16, 0, 0.018, 0, 0x14181f);
    pushCyl(fgEntries, 'solid', 0.095, 0.102, 0.014, 16, 0, 0.042, 0, 0xf5c842);
    pushBox(fgEntries, 'solid', 0.082, 0.018, 0.010, 0, 0.018, 0.114, 0xfbbf24);
    // 球内微缩柳江双红拱桥
    pushBox(fgEntries, 'solid', 0.115, 0.010, 0.022, 0, 0.068, 0, 0xe8edf5);
    pushBox(fgEntries, 'solid', 0.044, 0.024, 0.014, -0.028, 0.084, 0, 0xd8323c);
    pushBox(fgEntries, 'solid', 0.044, 0.024, 0.014, 0.028, 0.084, 0, 0xd8323c);
    const [fgBaseMesh] = createMergedMeshes(fgEntries, { solid: solidMaterial }, { namePrefix: 'Apt1802_FireworkGlobeBase' });
    fgBaseMesh.userData.obstacle = false;
    fgBaseMesh.userData.walkable = false;
    fgBaseMesh.userData.skipAnimeOutline = true;
    fgBaseMesh.castShadow = false;
    fgBaseMesh.receiveShadow = false;
    decorFireworkGlobeGroup.add(fgBaseMesh);

    // 球内发光微缩金色与紫荆粉烟花星芒（纯 MeshBasicMaterial，0 光源）
    const starGlowMat = new THREE.MeshBasicMaterial({ color: 0xffdf78 });
    const pinkGlowMat = new THREE.MeshBasicMaterial({ color: 0xff8ec4 });
    const starCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.026, 0), starGlowMat);
    starCore.name = 'Apt1802_FireworkGlobeStarMain';
    starCore.position.set(-0.018, 0.145, 0);
    starCore.userData.obstacle = false;
    starCore.userData.walkable = false;
    starCore.userData.skipAnimeOutline = true;
    const starSub = new THREE.Mesh(new THREE.OctahedronGeometry(0.020, 0), pinkGlowMat);
    starSub.name = 'Apt1802_FireworkGlobeStarSub';
    starSub.position.set(0.028, 0.132, 0.012);
    starSub.userData.obstacle = false;
    starSub.userData.walkable = false;
    starSub.userData.skipAnimeOutline = true;
    decorFireworkGlobeGroup.add(starCore, starSub);

    // 透明水晶玻璃球罩
    const domeMesh = new THREE.Mesh(new THREE.SphereGeometry(0.095, 16, 12), decorAcrylicMat);
    domeMesh.name = 'Apt1802_FireworkGlobeDome';
    domeMesh.position.set(0, 0.125, 0);
    domeMesh.userData.obstacle = false;
    domeMesh.userData.walkable = false;
    domeMesh.userData.skipAnimeOutline = true;
    domeMesh.castShadow = false;
    domeMesh.receiveShadow = false;
    decorFireworkGlobeGroup.add(domeMesh);
  }
  interiorGroup.add(decorFireworkGlobeGroup);

  // 8) 城市典藏摆件：文惠双红拱流光台灯 (decor_wenhui_lamp，南落地窗窗台左段，0 动态灯)
  const wenhuiLampPos = [cx + 0.14, y0 + 0.43, cz + south - 0.19];
  const decorWenhuiLampGroup = new THREE.Group();
  decorWenhuiLampGroup.name = 'Apt1802_Decor_WenhuiLamp';
  decorWenhuiLampGroup.position.set(...wenhuiLampPos);
  decorWenhuiLampGroup.visible = false;
  {
    const wlEntries = [];
    // 胡桃木黑金长条基座 + 柳江微缩水波槽 + 桥面钢梁 + 双红钢拱桥拱与拉索
    pushBox(wlEntries, 'solid', 0.42, 0.032, 0.14, 0, 0.016, 0, 0x1a1f28);
    pushBox(wlEntries, 'solid', 0.38, 0.012, 0.10, 0, 0.038, 0, 0x226875);
    pushBox(wlEntries, 'solid', 0.36, 0.014, 0.044, 0, 0.088, 0, 0xe8edf5);
    for (const px of [-0.14, 0, 0.14]) {
      pushBox(wlEntries, 'solid', 0.022, 0.048, 0.038, px, 0.062, 0, 0xcad3dc);
    }
    // 两侧经典文惠双红钢拱（圆弧管）+ 竖直吊索
    for (const archX of [-0.072, 0.072]) {
      const archCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(archX - 0.068, 0.09, 0),
        new THREE.Vector3(archX - 0.040, 0.165, 0),
        new THREE.Vector3(archX, 0.192, 0),
        new THREE.Vector3(archX + 0.040, 0.165, 0),
        new THREE.Vector3(archX + 0.068, 0.09, 0),
      ]);
      wlEntries.push({ geo: new THREE.TubeGeometry(archCurve, 12, 0.008, 6, false), matKey: 'solid', pos: [0, 0, 0.018], color: 0xd92d36, disposeSource: true });
      wlEntries.push({ geo: new THREE.TubeGeometry(archCurve, 12, 0.008, 6, false), matKey: 'solid', pos: [0, 0, -0.018], color: 0xd92d36, disposeSource: true });
      for (const sx of [-0.036, 0, 0.036]) {
        const h = sx === 0 ? 0.098 : 0.072;
        pushCyl(wlEntries, 'solid', 0.0022, 0.0022, h, 5, archX + sx, 0.09 + h * 0.5, 0.018, 0xf2c94c);
        pushCyl(wlEntries, 'solid', 0.0022, 0.0022, h, 5, archX + sx, 0.09 + h * 0.5, -0.018, 0xf2c94c);
      }
    }
    const [wlMesh] = createMergedMeshes(wlEntries, { solid: solidMaterial }, { namePrefix: 'Apt1802_WenhuiLampBody' });
    wlMesh.userData.obstacle = false; // collision-allow-passthrough: windowsill ornament
    wlMesh.userData.skipAnimeOutline = true;
    decorWenhuiLampGroup.add(wlMesh);

    // 熔金瀑布流光条（纯自发光 MeshBasicMaterial，0 动态光）
    const glowBar = new THREE.Mesh(
      new THREE.BoxGeometry(0.34, 0.036, 0.016),
      markShared(new THREE.MeshBasicMaterial({ color: 0xffd166 }))
    );
    glowBar.name = 'Apt1802_WenhuiLampWaterfallGlow';
    glowBar.position.set(0, 0.065, 0.022);
    glowBar.userData.obstacle = false; // collision-allow-passthrough: windowsill ornament
    glowBar.userData.skipAnimeOutline = true;
    decorWenhuiLampGroup.add(glowBar);
  }
  interiorGroup.add(decorWenhuiLampGroup);

  // 9) 车迷限定摆件：鎏金剪刀门超跑雕塑 (decor_countach_gold_statue，玄关柜左中位，0 动态灯)
  const countachStatuePos = [cx + east - 0.30, y0 + 1.083, cz + consoleZ - 0.14];
  const decorCountachGoldGroup = new THREE.Group();
  decorCountachGoldGroup.name = 'Apt1802_Decor_CountachGoldStatue';
  decorCountachGoldGroup.position.set(...countachStatuePos);
  decorCountachGoldGroup.rotation.y = -Math.PI / 2 + 0.18;
  decorCountachGoldGroup.visible = false;
  {
    const cgEntries = [];
    const goldBright = 0xf4c84c;
    const goldDeep = 0xc99628;
    // 曜石黑大理石底座 + 黄铜铭牌
    pushBox(cgEntries, 'solid', 0.34, 0.032, 0.18, 0, 0.016, 0, 0x161a22);
    pushBox(cgEntries, 'solid', 0.14, 0.014, 0.010, 0, 0.016, 0.092, goldBright);
    // 经典 Countach 楔形鎏金车身 + 抬起双剪刀门 + 大型楔形尾翼 + 4 只黄铜宽轮
    pushBox(cgEntries, 'solid', 0.25, 0.042, 0.118, 0, 0.062, 0, goldBright);
    pushBox(cgEntries, 'solid', 0.12, 0.032, 0.104, -0.01, 0.096, 0, goldDeep, [0, 0, -0.18]);
    pushBox(cgEntries, 'solid', 0.078, 0.022, 0.114, 0.092, 0.072, 0, goldBright, [0, 0, -0.26]);
    // 双侧上扬剪刀门
    for (const side of [-1, 1]) {
      pushBox(cgEntries, 'solid', 0.105, 0.044, 0.014, 0.02, 0.125, side * 0.064, goldBright, [side * -0.45, 0, 0.52]);
    }
    // 经典 V 形支架与宽尾翼
    pushBox(cgEntries, 'solid', 0.036, 0.008, 0.124, -0.108, 0.128, 0, goldBright);
    for (const sz of [-0.046, 0.046]) {
      pushBox(cgEntries, 'solid', 0.012, 0.046, 0.008, -0.105, 0.104, sz, goldDeep);
    }
    for (const wx of [-0.078, 0.078]) {
      for (const wz of [-0.056, 0.056]) {
        pushCyl(cgEntries, 'solid', 0.022, 0.022, 0.016, 10, wx, 0.054, wz, 0x1e222b, [Math.PI / 2, 0, 0]);
        pushCyl(cgEntries, 'solid', 0.012, 0.012, 0.018, 8, wx, 0.054, wz, goldBright, [Math.PI / 2, 0, 0]);
      }
    }
    const [cgMesh] = createMergedMeshes(cgEntries, { solid: solidMaterial }, { namePrefix: 'Apt1802_CountachGoldBody' });
    cgMesh.userData.obstacle = false; // collision-allow-passthrough: console ornament
    cgMesh.userData.skipAnimeOutline = true;
    decorCountachGoldGroup.add(cgMesh);
  }
  interiorGroup.add(decorCountachGoldGroup);

  // 10) 季度限定摆件：龙城阁飞檐铜雕摆件 (decor_longcheng_dragon，南落地窗窗台右段，0 动态灯)
  const longchengPos = [cx + 2.66, y0 + 0.43, cz + south - 0.19];
  const decorLongchengGroup = new THREE.Group();
  decorLongchengGroup.name = 'Apt1802_Decor_LongchengDragon';
  decorLongchengGroup.position.set(...longchengPos);
  decorLongchengGroup.visible = false;
  {
    const lcEntries = [];
    const bronze = 0x8f6b43;
    const bronzeHi = 0xc79d5a;
    const roofDark = 0x4b3b2c;
    // 红木雕花台座 + 三重飞檐微缩龙城阁 + 金顶宝刹
    pushBox(lcEntries, 'solid', 0.24, 0.032, 0.20, 0, 0.016, 0, 0x3b2218);
    pushBox(lcEntries, 'solid', 0.18, 0.028, 0.15, 0, 0.046, 0, bronzeHi);
    const tiers = [
      { y: 0.085, w: 0.135, d: 0.115, h: 0.055, rw: 0.195, rd: 0.165 },
      { y: 0.158, w: 0.108, d: 0.092, h: 0.050, rw: 0.162, rd: 0.138 },
      { y: 0.224, w: 0.082, d: 0.070, h: 0.046, rw: 0.132, rd: 0.112 },
    ];
    for (const t of tiers) {
      pushBox(lcEntries, 'solid', t.w, t.h, t.d, 0, t.y, 0, bronze);
      pushBox(lcEntries, 'solid', t.rw, 0.016, t.rd, 0, t.y + t.h * 0.5 + 0.006, 0, roofDark);
      pushBox(lcEntries, 'solid', t.rw * 0.78, 0.014, t.rd * 0.78, 0, t.y + t.h * 0.5 + 0.018, 0, bronzeHi);
    }
    // 顶层攒尖屋顶与金色宝瓶刹顶
    lcEntries.push({ geo: new THREE.ConeGeometry(0.068, 0.052, 4), matKey: 'solid', pos: [0, 0.282, 0], rot: [0, Math.PI / 4, 0], color: roofDark, disposeSource: true });
    pushCyl(lcEntries, 'solid', 0.006, 0.014, 0.042, 8, 0, 0.322, 0, 0xf5c842);
    const [lcMesh] = createMergedMeshes(lcEntries, { solid: solidMaterial }, { namePrefix: 'Apt1802_LongchengBronzeBody' });
    lcMesh.userData.obstacle = false; // collision-allow-passthrough: windowsill ornament
    lcMesh.userData.skipAnimeOutline = true;
    decorLongchengGroup.add(lcMesh);
  }
  interiorGroup.add(decorLongchengGroup);

  // 11) 臻藏绝版摆件：四月洋紫荆永恒晶簇 (decor_bauhinia_crystal，南落地窗窗台最右位，0 动态灯)
  const crystalPos = [cx + 3.22, y0 + 0.43, cz + south - 0.19];
  const decorCrystalGroup = new THREE.Group();
  decorCrystalGroup.name = 'Apt1802_Decor_BauhiniaCrystal';
  decorCrystalGroup.position.set(...crystalPos);
  decorCrystalGroup.visible = false;
  {
    const bcEntries = [];
    // 黑金八角展示座 + 5 瓣立体盛放粉金洋紫荆花蕊
    pushCyl(bcEntries, 'solid', 0.095, 0.112, 0.038, 8, 0, 0.019, 0, 0x14181f);
    pushCyl(bcEntries, 'solid', 0.088, 0.094, 0.012, 8, 0, 0.044, 0, 0xf5c842);
    pushCyl(bcEntries, 'solid', 0.008, 0.012, 0.09, 6, 0, 0.092, 0, 0x6b4a34);
    for (let i = 0; i < 5; i++) {
      const ang = (i / 5) * Math.PI * 2;
      const px = Math.cos(ang) * 0.036;
      const pz = Math.sin(ang) * 0.036;
      bcEntries.push({
        geo: new THREE.SphereGeometry(0.026, 7, 5),
        matKey: 'solid',
        pos: [px, 0.145, pz],
        scale: [1.3, 0.45, 0.9],
        rot: [0.25, -ang, 0.3],
        color: i % 2 === 0 ? 0xff7bb5 : 0xffb3d6,
        disposeSource: true,
      });
    }
    bcEntries.push({ geo: new THREE.SphereGeometry(0.016, 6, 5), matKey: 'solid', pos: [0, 0.155, 0], color: 0xfde047, disposeSource: true });
    const [bcBase] = createMergedMeshes(bcEntries, { solid: solidMaterial }, { namePrefix: 'Apt1802_BauhiniaFlowerCore' });
    bcBase.userData.obstacle = false; // collision-allow-passthrough: windowsill ornament
    bcBase.userData.skipAnimeOutline = true;
    decorCrystalGroup.add(bcBase);

    // 透明棱柱矿晶簇（围绕紫荆花盛放，0 动态光）
    const crystalMat = markShared(
      new THREE.MeshStandardMaterial({
        color: 0xffd6ec,
        emissive: new THREE.Color(0xf472b6),
        emissiveIntensity: 0.25,
        roughness: 0.08,
        metalness: 0.2,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
      })
    );
    const shardEntries = [
      { geo: new THREE.CylinderGeometry(0.004, 0.056, 0.23, 6), matKey: 'crys', pos: [0, 0.165, 0], disposeSource: true },
      { geo: new THREE.CylinderGeometry(0.004, 0.032, 0.15, 6), matKey: 'crys', pos: [-0.048, 0.115, 0.024], rot: [0.2, 0, 0.32], disposeSource: true },
      { geo: new THREE.CylinderGeometry(0.004, 0.030, 0.14, 6), matKey: 'crys', pos: [0.050, 0.110, -0.020], rot: [-0.18, 0, -0.34], disposeSource: true },
      { geo: new THREE.CylinderGeometry(0.004, 0.026, 0.12, 6), matKey: 'crys', pos: [0.012, 0.100, 0.048], rot: [-0.32, 0, 0.08], disposeSource: true },
    ];
    const [shardMesh] = createMergedMeshes(shardEntries, { crys: crystalMat }, { namePrefix: 'Apt1802_BauhiniaCrystalShards' });
    shardMesh.userData.obstacle = false; // collision-allow-passthrough: windowsill ornament
    shardMesh.userData.skipAnimeOutline = true;
    decorCrystalGroup.add(shardMesh);
  }
  interiorGroup.add(decorCrystalGroup);

  const decorMap = {
    decor_wuling_model: decorWulingGroup,
    decor_bauhinia_vase: decorVaseGroup,
    decor_vinyl_player: decorVinylGroup,
    decor_champion_fridge: decorFridgeGroup,
    trophy_river_bell: decorBellTrophyGroup,
    decor_rush_wuling_trophy: decorRushWulingGroup,
    decor_firework_globe: decorFireworkGlobeGroup,
    decor_wenhui_lamp: decorWenhuiLampGroup,
    decor_countach_gold_statue: decorCountachGoldGroup,
    decor_longcheng_dragon: decorLongchengGroup,
    decor_bauhinia_crystal: decorCrystalGroup,
  };

  const fridgeObstacle = {
    minX: fridgePos[0] - 0.34,
    maxX: fridgePos[0] + 0.34,
    minZ: fridgePos[2] - 0.45,
    maxZ: fridgePos[2] + 0.45,
    tag: 'decor_champion_fridge',
  };

  let lastOwnedDecorSig = '';
  function setOwnedDecor(ownedIds) {
    const ownedSet = new Set();
    if (ownedIds instanceof Set) {
      for (const id of ownedIds) ownedSet.add(id);
    } else if (Array.isArray(ownedIds)) {
      for (const id of ownedIds) ownedSet.add(id);
    } else if (ownedIds && typeof ownedIds === 'object') {
      for (const [k, v] of Object.entries(ownedIds)) {
        if (Number(v) > 0 || v === true) ownedSet.add(k);
      }
    }
    let sig = '';
    for (const id of Object.keys(decorMap)) {
      sig += ownedSet.has(id) ? '1' : '0';
    }
    if (sig === lastOwnedDecorSig) return;
    lastOwnedDecorSig = sig;
    for (const [id, grp] of Object.entries(decorMap)) {
      grp.visible = ownedSet.has(id);
    }
    const hasFridge = ownedSet.has('decor_champion_fridge');
    const idx = obstacles.indexOf(fridgeObstacle);
    if (hasFridge && idx === -1) {
      obstacles.push(fridgeObstacle);
    } else if (!hasFridge && idx !== -1) {
      obstacles.splice(idx, 1);
    }
  }

  let tonearmAngle = 0;
  let vinylPhase = 0;
  function updateDecor(dt, isVinylPlaying = false) {
    const safeDt = Math.min(0.1, Math.max(0.001, Number(dt) || 0.016));
    if (!decorVinylGroup.visible) return;
    if (isVinylPlaying && vinylDiscMesh) {
      vinylDiscMesh.rotation.y -= safeDt * 1.95;
      vinylPhase += safeDt * 3.2;
    }
    const targetArm = isVinylPlaying ? 0.36 + Math.sin(vinylPhase) * 0.015 : 0.0;
    tonearmAngle += (targetArm - tonearmAngle) * Math.min(1, safeDt * 6);
    if (tonearmPivot) {
      tonearmPivot.rotation.y = tonearmAngle;
    }
  }

  function getVinylWorldPos() {
    return { x: vinylPos[0], y: vinylPos[1], z: vinylPos[2] };
  }

  function getFridgeWorldPos() {
    return { x: fridgePos[0], y: fridgePos[1], z: fridgePos[2] };
  }

  // ---------- 1802 室「柳江鱼王生态缸」ADA 自然水景活体水族箱（0 动态光源，最多 8 条精雕 3D 活体游鱼） ----------
  const aquariumPos = [cx + 1.82, y0, cz + bathFront + 0.29];
  const aquariumInteractPos = new THREE.Vector3(
    aquariumPos[0],
    y0,
    aquariumPos[2] + 0.85
  );
  const aquariumGroup = new THREE.Group();
  aquariumGroup.name = 'Apt1802_LivingAquarium';
  aquariumGroup.userData.isDynamicOutlineRoot = true;
  aquariumGroup.position.set(...aquariumPos);

  // ---------- 1) 设计师胡桃木竖棱格栅 + 暖米洞石台面底柜（独立为 aquariumCabinetMesh，仅柜体保留干净描边，obstacle = true） ----------
  const aqCabinetEntries = [];
  {
    const plinthBronze = 0x191d24;
    const cabWalnutDeep = 0x4f3222;
    const cabWalnut = 0x623f2b;
    const cabFluteA = 0x714a34;
    const cabFluteB = 0x7e543b;
    const brassTrim = 0xdab76e;
    const travertine = 0xe7decb;
    const travertineEdge = 0xd8ccb5;
    const foamMat = 0x1a1f26;

    // 内退炭铜阴影踢脚底座（预留底沿暖光洗地灯槽）
    pushBox(aqCabinetEntries, 'solid', 1.62, 0.056, 0.36, 0, 0.028, 0, plinthBronze);
    // 主胡桃实木柜身（y = 0.056..0.704）
    pushBox(aqCabinetEntries, 'solid', 1.72, 0.648, 0.436, 0, 0.380, 0, cabWalnut);
    // 3 扇平齐隐框竖纹胡桃木格栅柜门 + 顶部拉丝黄铜内嵌长拉手槽 + 纤细黄铜分缝嵌条
    for (let dIdx = 0; dIdx < 3; dIdx++) {
      const dx = (dIdx - 1) * 0.562;
      pushBox(aqCabinetEntries, 'solid', 0.542, 0.596, 0.018, dx, 0.380, 0.220, cabWalnutDeep);
      // 每扇门 8 条精工竖向微浮雕实木格栅（24 条连续节奏，彻底告别死板平面柜！）
      for (let f = 0; f < 8; f++) {
        const fx = dx - 0.238 + f * 0.068;
        pushBox(
          aqCabinetEntries,
          'solid',
          0.044,
          0.542,
          0.014,
          fx,
          0.362,
          0.231,
          f % 2 === 0 ? cabFluteA : cabFluteB
        );
      }
      // 顶部齐平拉丝黄铜隐形暗拉手凹槽
      pushBox(aqCabinetEntries, 'solid', 0.47, 0.018, 0.016, dx, 0.662, 0.230, brassTrim);
    }
    for (const seamX of [-0.281, 0.281]) {
      pushBox(aqCabinetEntries, 'solid', 0.008, 0.594, 0.012, seamX, 0.380, 0.227, brassTrim);
    }
    // 温润磨砂意大利米白洞石承重台面 + 黄铜收边线 + ADA 超平防震黑垫（y = 0.704..0.755，零重叠 Z-fighting）
    pushBox(aqCabinetEntries, 'solid', 1.742, 0.036, 0.456, 0, 0.722, 0, travertine);
    pushBox(aqCabinetEntries, 'solid', 1.744, 0.008, 0.012, 0, 0.706, 0.226, brassTrim);
    pushBox(aqCabinetEntries, 'solid', 1.706, 0.015, 0.428, 0, 0.7475, 0, foamMat);
  }
  const [aquariumCabinetMesh] = createMergedMeshes(
    aqCabinetEntries,
    { solid: solidMaterial },
    { namePrefix: 'Apt1802_AquariumCabinet', receiveShadow: true }
  );
  aquariumGroup.add(aquariumCabinetMesh);

  // 柜底内退悬浮暖光踢脚氛围灯条（0 动态光源，skipAnimeOutline = true）
  const aqKickGlowMat = new THREE.MeshBasicMaterial({
    color: AQUARIUM_LIGHT_PRESETS[0].kickColor,
  });
  const aqKickGlowMesh = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.014, 0.018), aqKickGlowMat);
  aqKickGlowMesh.name = 'Apt1802_AquariumKickGlow';
  aqKickGlowMesh.position.set(0, 0.050, 0.186);
  aqKickGlowMesh.userData.obstacle = false; // collision-allow-passthrough: aquarium plinth accent glow
  aqKickGlowMesh.userData.skipAnimeOutline = true;
  aquariumGroup.add(aqKickGlowMesh);

  // ---------- 2) ADA 自然水景大师造景层（独立为 aquariumScapeMesh，skipAnimeOutline = true，零粗黑描边污染石木质感！） ----------
  const aqScapeEntries = [];
  {
    // A. 优雅 S 型柳江白化妆沙溪谷 + 两侧深色火山水草泥阶梯坡地 + 玻璃前切面地层
    const subW = 1.66;
    const subD = 0.386;
    const subGeo = new THREE.PlaneGeometry(subW, subD, 26, 8);
    subGeo.rotateX(-Math.PI / 2);
    const sPos = subGeo.attributes.position;
    const sCols = new Float32Array(sPos.count * 3);
    const colCosmeticSand = new THREE.Color(0xefe4cc);
    const colSandShadow = new THREE.Color(0xd7c5a1);
    const colAquaSoil = new THREE.Color(0x2c241e);
    const colSoilSlope = new THREE.Color(0x41362d);
    const colTmp = new THREE.Color();
    for (let i = 0; i < sPos.count; i++) {
      const px = sPos.getX(i);
      const pz = sPos.getZ(i);
      const backFrac = THREE.MathUtils.clamp((-pz + subD * 0.5) / subD, 0, 1);
      // 透视收窄的 S 形白色化妆沙溪谷（前宽后窄，形成深邃山水纵深！）
      const pathCenter = -0.03 + Math.sin(backFrac * Math.PI * 1.15 + 0.35) * 0.12;
      const pathHalfW = THREE.MathUtils.lerp(0.19, 0.085, backFrac);
      const distPath = Math.abs(px - pathCenter);
      const bankFactor = THREE.MathUtils.smoothstep(distPath, pathHalfW * 0.62, pathHalfW * 1.55);
      const sideLift = Math.pow(Math.abs(px) / (subW * 0.5), 1.45) * 0.085 * (0.35 + backFrac * 0.65);
      const ripple = Math.sin(px * 13.0 + pz * 9.5) * 0.0045;
      const py = 0.778 + backFrac * 0.032 + bankFactor * (0.044 + backFrac * 0.048) + sideLift + ripple;
      sPos.setY(i, py);

      if (bankFactor < 0.45) {
        colTmp.copy(colCosmeticSand).lerp(colSandShadow, backFrac * 0.42 + bankFactor * 0.45);
      } else {
        colTmp.copy(colSandShadow).lerp(colSoilSlope, THREE.MathUtils.clamp((bankFactor - 0.45) / 0.35, 0, 1));
        colTmp.lerp(colAquaSoil, THREE.MathUtils.clamp(backFrac * 0.55 + sideLift * 4.2, 0, 0.85));
      }
      sCols[i * 3] = colTmp.r;
      sCols[i * 3 + 1] = colTmp.g;
      sCols[i * 3 + 2] = colTmp.b;
    }
    subGeo.setAttribute('color', new THREE.BufferAttribute(sCols, 3));
    subGeo.computeVertexNormals();
    aqScapeEntries.push({ geo: subGeo, matKey: 'solid', pos: [0, 0, 0], disposeSource: true });

    // 前玻璃底床断面（展现两侧深黑水草泥 + 中央暖白细沙剖面质感）
    pushBox(aqScapeEntries, 'solid', 0.61, 0.042, 0.014, -0.525, 0.776, 0.194, 0x332922);
    pushBox(aqScapeEntries, 'solid', 0.44, 0.034, 0.015, -0.02, 0.772, 0.194, 0xe2d3b4);
    pushBox(aqScapeEntries, 'solid', 0.61, 0.042, 0.014, 0.525, 0.776, 0.194, 0x332922);

    // B. 雕刻感层理青龙石（Seiryu Dragon-Stone）：倾斜沉积岩解理面 + 方解石白纹着色（绝非圆润土豆块！）
    function createCarvedSeiryuStoneGeo(rad, seed) {
      const geo = new THREE.IcosahedronGeometry(rad, 2);
      const pos = geo.attributes.position;
      const cols = new Float32Array(pos.count * 3);
      const cDark = new THREE.Color(0x36424a);
      const cMid = new THREE.Color(0x5f707a);
      const cVein = new THREE.Color(0xc4d0d4);
      const cWork = new THREE.Color();
      for (let vi = 0; vi < pos.count; vi++) {
        let vx = pos.getX(vi);
        let vy = pos.getY(vi);
        let vz = pos.getZ(vi);
        // 沿倾斜 34° 岩层方向雕出硬朗青龙石节理沟槽与阶梯棱线
        const strataCoord = (vx * 0.82 + vy * 0.57) / Math.max(0.02, rad);
        const ridge = Math.sin(strataCoord * 7.4 + seed * 2.1);
        const step = Math.floor(strataCoord * 3.8 + 0.5) * 0.045;
        const chisel = 0.82 + 0.24 * Math.abs(ridge) + step + 0.10 * Math.cos((vz / Math.max(0.02, rad)) * 6.5 - seed);
        // 顶部略收尖、底部微平贴地，呈山峰岩势
        const heightT = THREE.MathUtils.clamp((vy / Math.max(0.02, rad) + 1) * 0.5, 0, 1);
        const taper = THREE.MathUtils.lerp(1.16, 0.62, Math.pow(heightT, 1.35));
        vx *= chisel * taper;
        vz *= (0.76 + 0.26 * Math.abs(Math.sin(strataCoord * 5.2 + seed))) * taper;
        vy = vy < 0 ? vy * 0.68 : vy * (1.02 + 0.18 * Math.abs(ridge));
        pos.setXYZ(vi, vx, vy, vz);

        const veinMask = Math.pow(Math.max(0, Math.sin(strataCoord * 11.5 + seed * 3.7)), 6);
        cWork.copy(cDark).lerp(cMid, THREE.MathUtils.clamp(heightT * 0.72 + Math.abs(ridge) * 0.35, 0, 1));
        if (veinMask > 0.25) cWork.lerp(cVein, veinMask * 0.78);
        cols[vi * 3] = cWork.r;
        cols[vi * 3 + 1] = cWork.g;
        cols[vi * 3 + 2] = cWork.b;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      geo.computeVertexNormals();
      return geo;
    }

    // 黄金比例石组（左主峰 Oyaishi + 左副石 + 右呼应副峰 Fukuishi + 溪畔过渡石）
    const seiryuSpecs = [
      // 左主山峰石组
      [-0.53, 0.965, -0.088, 0.155, [1.18, 1.62, 0.76], [0.06, 0.30, -0.26], 1.1],
      [-0.36, 0.905, -0.052, 0.115, [1.26, 1.18, 0.80], [-0.08, -0.22, -0.20], 2.4],
      [-0.68, 0.885, -0.042, 0.092, [1.14, 0.96, 0.84], [0.10, 0.55, -0.14], 3.7],
      [-0.24, 0.836, 0.015, 0.066, [1.32, 0.68, 0.88], [0.04, 0.38, -0.10], 4.8],
      // 右呼应副峰石组
      [0.52, 0.945, -0.085, 0.142, [1.20, 1.48, 0.74], [-0.07, -0.36, 0.24], 5.3],
      [0.36, 0.882, -0.048, 0.102, [1.22, 1.02, 0.78], [0.08, 0.26, 0.18], 6.5],
      [0.67, 0.875, -0.036, 0.084, [1.08, 0.88, 0.80], [-0.05, 0.44, 0.14], 7.2],
      [0.23, 0.832, 0.022, 0.060, [1.28, 0.64, 0.86], [0.03, -0.35, 0.10], 8.1],
    ];
    for (const [rx, ry, rz, rad, sc, rot, seed] of seiryuSpecs) {
      aqScapeEntries.push({
        geo: createCarvedSeiryuStoneGeo(rad, seed),
        matKey: 'solid',
        pos: [rx, ry, rz],
        scale: sc,
        rot,
        disposeSource: true,
      });
    }

    // 溪谷砂石过渡带圆润河卵石点缀（12 枚，沿白沙谷边缘自然散落）
    const pebbleSpecs = [
      [-0.17, 0.794, 0.072, 0.028, 0.4, 0x7a888e],
      [-0.12, 0.789, 0.125, 0.021, -0.6, 0x9aa4a0],
      [-0.28, 0.804, 0.088, 0.034, 0.8, 0x627078],
      [-0.45, 0.816, 0.095, 0.036, -0.3, 0x58666e],
      [-0.08, 0.795, -0.022, 0.024, 1.1, 0x859092],
      [0.14, 0.792, 0.092, 0.026, -0.5, 0x8d9794],
      [0.19, 0.798, 0.048, 0.032, 0.7, 0x6d7c82],
      [0.09, 0.790, 0.142, 0.019, 0.2, 0xa8ad9e],
      [0.32, 0.808, 0.082, 0.035, -0.9, 0x5b6a72],
      [0.48, 0.818, 0.090, 0.032, 0.5, 0x65747c],
      [-0.02, 0.804, -0.105, 0.022, -0.2, 0x768388],
      [0.12, 0.805, -0.088, 0.025, 0.9, 0x6e7c82],
    ];
    for (const [px, py, pz, pr, ry, col] of pebbleSpecs) {
      aqScapeEntries.push({
        geo: new THREE.DodecahedronGeometry(pr, 1),
        matKey: 'solid',
        pos: [px, py, pz],
        scale: [1.35, 0.46, 0.92],
        rot: [0, ry, 0],
        color: col,
        disposeSource: true,
      });
    }

    // C. 自然渐变粗细的盘根沉木流木树根（自定义 Tapered TubeGeometry：粗根座 -> 纤细末梢，彻底告别等粗木棍！）
    function createTaperedBranchGeo(points, rStart, rEnd, tubularSegs = 14, radialSegs = 6, colBase = 0x3f2617, colTip = 0x784e32) {
      const curve = new THREE.CatmullRomCurve3(points);
      const frames = curve.computeFrenetFrames(tubularSegs, false);
      const positions = [];
      const colors = [];
      const indices = [];
      const cA = new THREE.Color(colBase);
      const cB = new THREE.Color(colTip);
      const cCur = new THREE.Color();
      const pt = new THREE.Vector3();
      const v = new THREE.Vector3();

      for (let i = 0; i <= tubularSegs; i++) {
        const u = i / tubularSegs;
        curve.getPointAt(u, pt);
        const N = frames.normals[i];
        const B = frames.binormals[i];
        // 自然指数渐细 + 轻微树节起伏
        const r = THREE.MathUtils.lerp(rStart, rEnd, Math.pow(u, 0.78)) * (1 + Math.sin(u * Math.PI * 5) * 0.07);
        cCur.copy(cA).lerp(cB, u);
        for (let j = 0; j <= radialSegs; j++) {
          const theta = (j / radialSegs) * Math.PI * 2;
          const sinT = Math.sin(theta);
          const cosT = -Math.cos(theta);
          v.x = pt.x + r * (cosT * N.x + sinT * B.x);
          v.y = pt.y + r * (cosT * N.y + sinT * B.y);
          v.z = pt.z + r * (cosT * N.z + sinT * B.z);
          positions.push(v.x, v.y, v.z);
          colors.push(cCur.r, cCur.g, cCur.b);
        }
      }
      const stride = radialSegs + 1;
      for (let i = 0; i < tubularSegs; i++) {
        for (let j = 0; j < radialSegs; j++) {
          const a = i * stride + j;
          const b = (i + 1) * stride + j;
          const c = (i + 1) * stride + (j + 1);
          const d = i * stride + (j + 1);
          indices.push(a, b, d, b, c, d);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      return geo;
    }

    const gnarledRoots = [
      // 左主盘根大枝（从左山峰背后盘旋探出，凌空悬垂至水体中上层）
      {
        pts: [
          new THREE.Vector3(-0.68, 0.83, -0.115),
          new THREE.Vector3(-0.50, 0.97, -0.068),
          new THREE.Vector3(-0.30, 1.09, -0.036),
          new THREE.Vector3(-0.14, 1.18, -0.048),
          new THREE.Vector3(-0.02, 1.24, -0.072),
        ],
        r0: 0.030,
        r1: 0.0055,
      },
      // 左主枝上挑分叉细枝
      {
        pts: [
          new THREE.Vector3(-0.38, 1.04, -0.048),
          new THREE.Vector3(-0.27, 1.17, -0.072),
          new THREE.Vector3(-0.19, 1.29, -0.095),
          new THREE.Vector3(-0.12, 1.36, -0.105),
        ],
        r0: 0.015,
        r1: 0.0038,
      },
      // 左主枝中段侧伸小枝
      {
        pts: [
          new THREE.Vector3(-0.26, 1.11, -0.036),
          new THREE.Vector3(-0.16, 1.09, 0.012),
          new THREE.Vector3(-0.07, 1.06, 0.026),
        ],
        r0: 0.012,
        r1: 0.0035,
      },
      // 左前方抓石锚定树根（绕过青龙石自然落入白沙溪岸！）
      {
        pts: [
          new THREE.Vector3(-0.52, 0.96, -0.055),
          new THREE.Vector3(-0.42, 0.90, 0.015),
          new THREE.Vector3(-0.31, 0.84, 0.068),
          new THREE.Vector3(-0.21, 0.80, 0.096),
        ],
        r0: 0.018,
        r1: 0.0045,
      },
      {
        pts: [
          new THREE.Vector3(-0.58, 0.92, -0.042),
          new THREE.Vector3(-0.56, 0.86, 0.045),
          new THREE.Vector3(-0.50, 0.815, 0.115),
        ],
        r0: 0.016,
        r1: 0.0042,
      },
      // 右侧呼应盘根流木主枝
      {
        pts: [
          new THREE.Vector3(0.66, 0.84, -0.112),
          new THREE.Vector3(0.50, 0.96, -0.068),
          new THREE.Vector3(0.32, 1.06, -0.052),
          new THREE.Vector3(0.18, 1.13, -0.076),
        ],
        r0: 0.024,
        r1: 0.0048,
      },
      // 右侧上扬细枝
      {
        pts: [
          new THREE.Vector3(0.42, 1.01, -0.062),
          new THREE.Vector3(0.34, 1.14, -0.088),
          new THREE.Vector3(0.28, 1.26, -0.104),
        ],
        r0: 0.012,
        r1: 0.0035,
      },
      // 右前抓石垂根
      {
        pts: [
          new THREE.Vector3(0.49, 0.95, -0.055),
          new THREE.Vector3(0.40, 0.88, 0.020),
          new THREE.Vector3(0.30, 0.825, 0.075),
          new THREE.Vector3(0.22, 0.800, 0.105),
        ],
        r0: 0.015,
        r1: 0.0040,
      },
    ];
    for (const br of gnarledRoots) {
      aqScapeEntries.push({
        geo: createTaperedBranchGeo(br.pts, br.r0, br.r1, 13, 6),
        matKey: 'solid',
        pos: [0, 0, 0],
        disposeSource: true,
      });
    }

    // D. 天鹅绒爪哇莫斯（Java Moss）枝干抱团软垫 + 前景矮珍珠草皮丛 + 岩缝小水榕圆叶丛
    const mossPads = [
      // 沉木枝干与石缝莫斯软垫
      [-0.48, 0.985, -0.058, 0.055, [1.45, 0.52, 0.95], 0x2f9449],
      [-0.32, 1.085, -0.032, 0.046, [1.55, 0.48, 0.88], 0x4bc25c],
      [-0.20, 1.165, -0.046, 0.036, [1.40, 0.45, 0.85], 0x6ce068],
      [-0.38, 0.920, 0.010, 0.044, [1.35, 0.46, 0.96], 0x257c3e],
      [-0.60, 0.935, -0.065, 0.050, [1.28, 0.55, 0.92], 0x3aa854],
      [0.48, 0.975, -0.058, 0.052, [1.40, 0.50, 0.92], 0x349c4e],
      [0.34, 1.055, -0.050, 0.042, [1.50, 0.46, 0.86], 0x56cb62],
      [0.42, 0.895, 0.012, 0.040, [1.30, 0.48, 0.94], 0x278042],
      // 前景两侧矮珍珠（HC Cuba）细腻草毯团簇（紧贴白沙谷左右岸！）
      [-0.66, 0.818, 0.088, 0.056, [1.65, 0.34, 1.15], 0x56d868],
      [-0.52, 0.812, 0.122, 0.048, [1.55, 0.32, 1.08], 0x76e874],
      [-0.36, 0.806, 0.118, 0.042, [1.45, 0.30, 0.98], 0x45c45e],
      [-0.24, 0.798, 0.132, 0.032, [1.35, 0.28, 0.92], 0x6ae070],
      [0.65, 0.816, 0.085, 0.054, [1.62, 0.34, 1.12], 0x52d466],
      [0.50, 0.810, 0.120, 0.046, [1.52, 0.32, 1.04], 0x72e472],
      [0.34, 0.804, 0.115, 0.040, [1.42, 0.30, 0.96], 0x42be5b],
      [0.22, 0.798, 0.128, 0.030, [1.30, 0.28, 0.90], 0x66dc6c],
    ];
    for (let mIdx = 0; mIdx < mossPads.length; mIdx++) {
      const [mx, my, mz, mr, msc, mcol] = mossPads[mIdx];
      const mGeo = new THREE.SphereGeometry(mr, 8, 6);
      const mp = mGeo.attributes.position;
      for (let vi = 0; vi < mp.count; vi++) {
        const vx = mp.getX(vi);
        const vy = mp.getY(vi);
        const vz = mp.getZ(vi);
        const puff = 0.88 + 0.20 * Math.sin(vx * 54 + mIdx * 1.7) * Math.cos(vz * 48 - vy * 42);
        mp.setXYZ(vi, vx * puff, vy * puff, vz * puff);
      }
      mGeo.computeVertexNormals();
      aqScapeEntries.push({
        geo: mGeo,
        matKey: 'solid',
        pos: [mx, my, mz],
        scale: msc,
        color: mcol,
        disposeSource: true,
      });
    }

    // E. 岩缝深翠小水榕（Anubias nana petite）簇生圆叶
    for (const [ax, ay, az] of [
      [-0.41, 0.875, 0.028],
      [-0.27, 0.848, 0.038],
      [0.39, 0.868, 0.025],
      [0.26, 0.842, 0.042],
    ]) {
      for (let l = 0; l < 5; l++) {
        const ang = (l / 5) * Math.PI * 2 + ax * 4.0;
        aqScapeEntries.push({
          geo: new THREE.SphereGeometry(0.022, 6, 5),
          matKey: 'solid',
          pos: [ax + Math.cos(ang) * 0.024, ay + 0.010 + (l % 2) * 0.008, az + Math.sin(ang) * 0.020],
          scale: [1.35, 0.26, 0.85],
          rot: [0.22, -ang, 0.28],
          color: l % 2 === 0 ? 0x166844 : 0x1e8456,
          disposeSource: true,
        });
      }
    }

    // F. 右侧精致 ADA 白色陶瓷细化片（CO2 细化器核心）
    pushCyl(aqScapeEntries, 'solid', 0.018, 0.018, 0.012, 12, 0.745, 0.862, -0.105, 0xf7fafc);
  }
  const [aquariumScapeMesh] = createMergedMeshes(
    aqScapeEntries,
    { solid: solidMaterial },
    { namePrefix: 'Apt1802_AquariumScape', receiveShadow: false }
  );
  aquariumScapeMesh.userData.obstacle = false; // collision-allow-passthrough: aquascape inside glass tank
  aquariumScapeMesh.userData.skipAnimeOutline = true;
  aquariumGroup.add(aquariumScapeMesh);

  // ---------- 3) 三档可切换 ADA 磨砂背光水景玻璃膜（0 动态光源） ----------
  const aqBackdropTextures = AQUARIUM_LIGHT_PRESETS.map((p) => createAquariumBackdropTexture(p));
  let aqLightPresetIdx = 0;
  const aqBackdropMat = new THREE.MeshBasicMaterial({
    map: aqBackdropTextures[0],
  });
  const aqBackdropMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.69, 0.76), aqBackdropMat);
  aqBackdropMesh.name = 'Apt1802_AquariumBackdrop';
  aqBackdropMesh.position.set(0, 1.135, -0.205);
  aqBackdropMesh.userData.skipAnimeOutline = true;
  aquariumGroup.add(aqBackdropMesh);

  // ---------- 4) 无边超白缸专属 ADA Solar RGB 极简悬浮吊灯 + 双侧拉丝不锈钢弧形夹缸支架（零悬空、四档位无缝咬合！） ----------
  const aqHoodGroup = new THREE.Group();
  aqHoodGroup.name = 'Apt1802_AquariumHoodGroup';
  aqHoodGroup.position.set(0, 1.515, 0);

  // 中央超薄拉丝香槟铝灯盘组（随 tier scaleX 宽幅伸缩）
  const aqPendantBarGroup = new THREE.Group();
  aqPendantBarGroup.name = 'Apt1802_AquariumPendantBar';
  {
    const barEntries = [];
    const champagneAlu = 0xd6cbb8;
    const finGraphite = 0x2a313c;
    const brassCap = 0xd9b563;
    // 超薄斜切航空铝主灯体（仅 2.2cm 厚！）+ 顶部细腻散热鳍片 + 双侧端盖
    barEntries.push({
      geo: new RoundedBoxGeometry(1.56, 0.022, 0.145, 1, 0.006),
      matKey: 'solid',
      pos: [0, 0.148, -0.01],
      color: champagneAlu,
      disposeSource: true,
    });
    for (let f = -2; f <= 2; f++) {
      pushBox(barEntries, 'solid', 1.48, 0.008, 0.010, 0, 0.162, -0.01 + f * 0.024, finGraphite);
    }
    for (const side of [-1, 1]) {
      pushBox(barEntries, 'solid', 0.018, 0.024, 0.148, side * 0.78, 0.148, -0.01, brassCap);
    }
    const [barMesh] = createMergedMeshes(barEntries, { solid: solidMaterial }, { namePrefix: 'Apt1802_AquariumPendantHousing' });
    barMesh.userData.obstacle = false; // collision-allow-passthrough: aquarium suspended led housing
    barMesh.userData.skipAnimeOutline = true;
    aqPendantBarGroup.add(barMesh);
  }
  const aqLedDiffuserMat = new THREE.MeshBasicMaterial({
    color: AQUARIUM_LIGHT_PRESETS[0].ledColor,
  });
  const aqLedDiffuserMesh = new THREE.Mesh(new THREE.BoxGeometry(1.50, 0.007, 0.112), aqLedDiffuserMat);
  aqLedDiffuserMesh.name = 'Apt1802_AquariumLedBar';
  aqLedDiffuserMesh.position.set(0, 0.135, -0.01);
  aqLedDiffuserMesh.userData.obstacle = false; // collision-allow-passthrough: aquarium led diffuser
  aqLedDiffuserMesh.userData.skipAnimeOutline = true;
  aqPendantBarGroup.add(aqLedDiffuserMesh);

  const aqTrimGlowMat = new THREE.MeshBasicMaterial({
    color: AQUARIUM_LIGHT_PRESETS[0].trimColor,
  });
  const aqTrimGlowMesh = new THREE.Mesh(new THREE.BoxGeometry(1.50, 0.005, 0.008), aqTrimGlowMat);
  aqTrimGlowMesh.name = 'Apt1802_AquariumTrimAccent';
  aqTrimGlowMesh.position.set(0, 0.148, 0.064);
  aqTrimGlowMesh.userData.obstacle = false; // collision-allow-passthrough: aquarium pendant hairline glow
  aqTrimGlowMesh.userData.skipAnimeOutline = true;
  aqPendantBarGroup.add(aqTrimGlowMesh);
  aqHoodGroup.add(aqPendantBarGroup);

  // 左右独立拉丝不锈钢弯管夹缸灯臂（TubeGeometry 严丝合缝夹住无边玻璃顶沿，随 tier 精确平移绝不拉粗！）
  function createAquariumMountArm(sideSign) {
    const entries = [];
    const steel = 0xcad4de;
    const clampDark = 0x262d38;
    // 直接咬合玻璃上沿的精致不锈钢缸边夹具（y = -0.024..+0.008）
    pushBox(entries, 'solid', 0.026, 0.032, 0.056, 0, -0.008, -0.01, clampDark);
    pushCyl(entries, 'solid', 0.008, 0.008, 0.012, 8, sideSign * 0.016, -0.010, -0.01, steel, [0, 0, Math.PI / 2]);
    // 流畅弧形不锈钢悬臂管（从缸沿向上优雅弯折并精准插入灯盘端头！）
    const armCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.004, -0.01),
      new THREE.Vector3(sideSign * 0.006, 0.098, -0.01),
      new THREE.Vector3(-sideSign * 0.022, 0.148, -0.01),
      new THREE.Vector3(-sideSign * 0.120, 0.148, -0.01),
    ]);
    entries.push({
      geo: new THREE.TubeGeometry(armCurve, 12, 0.0062, 7, false),
      matKey: 'solid',
      pos: [0, 0, 0],
      color: steel,
      disposeSource: true,
    });
    const [armMesh] = createMergedMeshes(
      entries,
      { solid: solidMaterial },
      { namePrefix: sideSign < 0 ? 'Apt1802_AquariumArmLeft' : 'Apt1802_AquariumArmRight' }
    );
    armMesh.userData.obstacle = false; // collision-allow-passthrough: aquarium rim led bracket arm
    armMesh.userData.skipAnimeOutline = true;
    armMesh.position.set(sideSign * 0.854, 0, 0);
    return armMesh;
  }
  const aqMountArmLeft = createAquariumMountArm(-1);
  const aqMountArmRight = createAquariumMountArm(1);
  aqHoodGroup.add(aqMountArmLeft, aqMountArmRight);
  aquariumGroup.add(aqHoodGroup);

  // ---------- 5) 多层次自然摇曳水草群（后景苦草丝带 + 中景红宫廷暖梢 + 漂浮水芙蓉莲座与垂根，精简 6 个 Draw Call！） ----------
  const aqLeafTex = createAquariumLeafTexture();
  const aqPlantMat = new THREE.MeshStandardMaterial({
    map: aqLeafTex,
    color: 0xffffff,
    vertexColors: true,
    transparent: true,
    alphaTest: 0.12,
    roughness: 0.48,
    metalness: 0.04,
    side: THREE.DoubleSide,
    emissive: new THREE.Color(0x0c3d2d),
    emissiveIntensity: 0.24,
  });
  const aqSwayingPlants = [];
  {
    function createCurvedBladeGeo(w, h, bend, twist) {
      const geo = new THREE.PlaneGeometry(w, h, 1, 5);
      geo.translate(0, h * 0.5, 0);
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const py = p.getY(i);
        const t = THREE.MathUtils.clamp(py / Math.max(0.01, h), 0, 1);
        const px = p.getX(i);
        const archX = Math.sin(t * Math.PI * 0.85) * bend * h;
        const archZ = Math.pow(t, 1.45) * twist * h;
        p.setXYZ(i, px + archX, py, archZ);
      }
      geo.computeVertexNormals();
      return geo;
    }

    const plantClusters = [
      // 左侧后景高大丝带苦草群（Vallisneria）
      { pos: [-0.71, 0.835, -0.142], count: 10, hMin: 0.36, hMax: 0.57, w: 0.036, spreadX: 0.11, cols: [0x2bc478, 0x52e28e, 0x1ea464], phase: 0.2, amp: 0.078 },
      // 左侧中景红宫廷（Rotala H'ra）暖色焦点嫩顶 + 翠绿有茎草冠层
      { pos: [-0.46, 0.855, -0.128], count: 9, hMin: 0.24, hMax: 0.42, w: 0.038, spreadX: 0.11, cols: [0xee7452, 0xf6a65a, 0x4fd47a, 0xe25c48], phase: 1.5, amp: 0.064 },
      // 左中岩畔清新细叶铁皇冠点缀
      { pos: [-0.26, 0.830, -0.088], count: 6, hMin: 0.15, hMax: 0.26, w: 0.044, spreadX: 0.06, cols: [0x22925e, 0x42c47c, 0x76e88e], phase: 2.6, amp: 0.046 },
      // 右侧后景高大苦草群
      { pos: [0.69, 0.832, -0.138], count: 10, hMin: 0.34, hMax: 0.55, w: 0.036, spreadX: 0.11, cols: [0x28ba74, 0x56e48c, 0x1da064], phase: 3.5, amp: 0.075 },
      // 右侧中景夕阳橙红宫廷 + 椒草玫瑰丛
      { pos: [0.43, 0.850, -0.122], count: 9, hMin: 0.22, hMax: 0.41, w: 0.038, spreadX: 0.11, cols: [0xf08454, 0xf8b864, 0x4ad078, 0x269c66], phase: 4.7, amp: 0.062 },
    ];

    for (let cIdx = 0; cIdx < plantClusters.length; cIdx++) {
      const cl = plantClusters[cIdx];
      const bladeEntries = [];
      for (let b = 0; b < cl.count; b++) {
        const frac = cl.count > 1 ? b / (cl.count - 1) : 0.5;
        const ang = (frac - 0.5) * 2.7 + cIdx * 0.7;
        const h = THREE.MathUtils.lerp(cl.hMin, cl.hMax, Math.sin(b * 2.3 + cIdx) * 0.5 + 0.5);
        const bGeo = createCurvedBladeGeo(cl.w, h, (frac - 0.5) * 0.30, (b % 2 === 0 ? 1 : -1) * 0.14);
        bladeEntries.push({
          geo: bGeo,
          matKey: 'plant',
          pos: [(frac - 0.5) * (cl.spreadX || 0.09), 0, Math.sin(ang) * 0.032],
          rot: [(frac - 0.5) * 0.20, ang * 0.82, (frac - 0.5) * 0.34],
          color: cl.cols[b % cl.cols.length],
          keepUv: true,
          disposeSource: true,
        });
      }
      const [clusterMesh] = createMergedMeshes(
        bladeEntries,
        { plant: aqPlantMat },
        { namePrefix: `Apt1802_AquariumPlant_${cIdx}` }
      );
      if (clusterMesh) {
        clusterMesh.position.set(cl.pos[0], cl.pos[1], cl.pos[2]);
        clusterMesh.castShadow = false;
        clusterMesh.receiveShadow = false;
        clusterMesh.userData.skipAnimeOutline = true;
        aquariumGroup.add(clusterMesh);
        aqSwayingPlants.push({ mesh: clusterMesh, baseX: cl.pos[0], phase: cl.phase, amp: cl.amp });
      }
    }
  }

  // 漂浮水面水芙蓉 / 浮萍莲座与柔美垂须根（左右角落漂浮，中央留白透光，随水面高度同步升降！）
  const aqFloatingEntries = [];
  {
    const rosetteAnchors = [
      [-0.66, -0.08, 1.05],
      [-0.55, -0.12, 0.86],
      [-0.46, -0.05, 0.72],
      [0.64, -0.08, 1.00],
      [0.53, -0.13, 0.82],
      [0.44, -0.06, 0.70],
    ];
    for (let r = 0; r < rosetteAnchors.length; r++) {
      const [fx, fz, sc] = rosetteAnchors[r];
      for (let p = 0; p < 5; p++) {
        const ang = (p / 5) * Math.PI * 2 + r * 0.9;
        aqFloatingEntries.push({
          geo: new THREE.SphereGeometry(0.026 * sc, 6, 5),
          matKey: 'solid',
          pos: [fx + Math.cos(ang) * 0.022 * sc, 0.004, fz + Math.sin(ang) * 0.022 * sc],
          scale: [1.35, 0.24, 0.88],
          rot: [0.10, -ang, 0.14],
          color: p % 2 === 0 ? 0x76e66e : 0x52c85c,
          disposeSource: true,
        });
      }
      // 3 条细腻飘逸的浅白垂须根
      for (let k = 0; k < 3; k++) {
        const ka = k * 2.1 + r;
        const rLen = (0.065 + (k % 3) * 0.024) * sc;
        pushCyl(
          aqFloatingEntries,
          'solid',
          0.0022,
          0.0012,
          rLen,
          4,
          fx + Math.cos(ka) * 0.012,
          -rLen * 0.5,
          fz + Math.sin(ka) * 0.012,
          0xd6e8c8,
          [0.08 * Math.sin(ka), 0, 0.08 * Math.cos(ka)]
        );
      }
    }
  }
  const [aqFloatingPlantsMesh] = createMergedMeshes(
    aqFloatingEntries,
    { solid: solidMaterial },
    { namePrefix: 'Apt1802_AquariumFloatingPlants' }
  );
  aqFloatingPlantsMesh.position.set(0, 1.482, 0);
  aqFloatingPlantsMesh.userData.obstacle = false; // collision-allow-passthrough: floating aquatic plants
  aqFloatingPlantsMesh.userData.skipAnimeOutline = true;
  aquariumGroup.add(aqFloatingPlantsMesh);

  // ---------- 6) 顶面波光水膜 + 4 束柔和飘动水下丁达尔光带（AdditiveBlending，0 动态光源） ----------
  const aqSurfaceTex = createAquariumSurfaceTexture();
  const aqSurfaceMat = new THREE.MeshBasicMaterial({
    map: aqSurfaceTex,
    color: AQUARIUM_LIGHT_PRESETS[0].surfaceColor,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const aqSurfaceMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.68, 0.40), aqSurfaceMat);
  aqSurfaceMesh.name = 'Apt1802_AquariumSurface';
  aqSurfaceMesh.position.set(0, 1.485, 0.0);
  aqSurfaceMesh.rotation.x = -Math.PI * 0.5;
  aqSurfaceMesh.userData.skipAnimeOutline = true;
  aquariumGroup.add(aqSurfaceMesh);

  const aqCausticTex = createAquariumCausticShaftTexture();
  const aqCausticMat = new THREE.MeshBasicMaterial({
    map: aqCausticTex,
    color: AQUARIUM_LIGHT_PRESETS[0].causticColor,
    transparent: true,
    opacity: AQUARIUM_LIGHT_PRESETS[0].causticOpacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const aqCausticRays = [];
  for (let i = 0; i < 4; i++) {
    const baseX = -0.51 + i * 0.34;
    const rayMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.66), aqCausticMat);
    rayMesh.name = `Apt1802_AquariumCaustic_${i}`;
    rayMesh.position.set(baseX, 1.19, -0.085 + (i % 2) * 0.055);
    rayMesh.rotation.set(0.06, (i - 1.5) * 0.05, -0.12 + (i % 2) * 0.05);
    rayMesh.userData.skipAnimeOutline = true;
    aquariumGroup.add(rayMesh);
    aqCausticRays.push({ mesh: rayMesh, baseX, baseRotZ: rayMesh.rotation.z, phase: i * 1.55 });
  }

  // ---------- 7) 博物馆级无边超白 Opti-White 玻璃三面缸壁 + 45° 斜切晶莹玻璃棱边 + 玻璃百合进出水口/CO2 管件 ----------
  const aqGlassMat = markShared(
    new THREE.MeshStandardMaterial({
      color: 0xdcfaf8,
      roughness: 0.04,
      metalness: 0.12,
      transparent: true,
      opacity: 0.075,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const aqGlassEntries = [
    { matKey: 'glass', geo: new THREE.PlaneGeometry(1.70, 0.76), pos: [0, 1.135, 0.214], disposeSource: true },
    { matKey: 'glass', geo: new THREE.PlaneGeometry(0.425, 0.76), pos: [-0.854, 1.135, 0], rot: [0, -Math.PI / 2, 0], disposeSource: true },
    { matKey: 'glass', geo: new THREE.PlaneGeometry(0.425, 0.76), pos: [0.854, 1.135, 0], rot: [0, Math.PI / 2, 0], disposeSource: true },
  ];
  const [aquariumGlassMesh] = createMergedMeshes(
    aqGlassEntries,
    { glass: aqGlassMat },
    { namePrefix: 'Apt1802_AquariumGlass' }
  );
  aquariumGlassMesh.userData.skipAnimeOutline = true;
  aquariumGroup.add(aquariumGlassMesh);

  // 超白玻璃无边翠绿棱光 + 右壁玻璃 CO2 细化器 J 形管 + 左壁玻璃百合出水喇叭管（Lily Pipe）
  const aqGlintMat = markShared(
    new THREE.MeshBasicMaterial({
      color: 0xd8fff8,
      transparent: true,
      opacity: 0.30,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const aqGlintEntries = [
    { matKey: 'glint', geo: new THREE.PlaneGeometry(0.011, 0.755), pos: [-0.848, 1.135, 0.216], disposeSource: true },
    { matKey: 'glint', geo: new THREE.PlaneGeometry(0.011, 0.755), pos: [0.848, 1.135, 0.216], disposeSource: true },
    { matKey: 'glint', geo: new THREE.PlaneGeometry(1.704, 0.010), pos: [0, 1.512, 0.216], disposeSource: true },
    { matKey: 'glint', geo: new THREE.PlaneGeometry(0.425, 0.010), pos: [-0.855, 1.512, 0], rot: [0, -Math.PI / 2, 0], disposeSource: true },
    { matKey: 'glint', geo: new THREE.PlaneGeometry(0.425, 0.010), pos: [0.855, 1.512, 0], rot: [0, Math.PI / 2, 0], disposeSource: true },
    // 右侧玻璃 CO2 细化器 J 型玻管 + 杯体
    {
      matKey: 'glint',
      geo: new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3([
          new THREE.Vector3(0.835, 1.505, -0.105),
          new THREE.Vector3(0.815, 1.24, -0.105),
          new THREE.Vector3(0.805, 0.855, -0.105),
          new THREE.Vector3(0.768, 0.835, -0.105),
          new THREE.Vector3(0.745, 0.858, -0.105),
        ]),
        14,
        0.0055,
        6,
        false
      ),
      pos: [0, 0, 0],
      disposeSource: true,
    },
    { matKey: 'glint', geo: new THREE.CylinderGeometry(0.021, 0.016, 0.028, 10, 1, true), pos: [0.745, 0.864, -0.105], disposeSource: true },
    // 左侧玻璃百合出水口（Lily Pipe）
    {
      matKey: 'glint',
      geo: new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3([
          new THREE.Vector3(-0.835, 1.505, -0.092),
          new THREE.Vector3(-0.810, 1.43, -0.092),
          new THREE.Vector3(-0.770, 1.385, -0.088),
          new THREE.Vector3(-0.720, 1.388, -0.075),
        ]),
        10,
        0.0085,
        6,
        false
      ),
      pos: [0, 0, 0],
      disposeSource: true,
    },
    {
      matKey: 'glint',
      geo: new THREE.CylinderGeometry(0.024, 0.010, 0.042, 10, 1, true),
      pos: [-0.706, 1.390, -0.072],
      rot: [0, 0, -Math.PI * 0.46],
      disposeSource: true,
    },
  ];
  const [aquariumGlintMesh] = createMergedMeshes(
    aqGlintEntries,
    { glint: aqGlintMat },
    { namePrefix: 'Apt1802_AquariumGlassEdge' }
  );
  aquariumGlintMesh.userData.skipAnimeOutline = true;
  aquariumGroup.add(aquariumGlintMesh);

  // ---------- 8) 双气柱 + 右侧 CO2 细化器雾化微泡 InstancedMesh（32 颗晶莹细腻微泡，0 动态光源） ----------
  const BUBBLE_COUNT = 32;
  const bubbleGeo = markShared(new THREE.SphereGeometry(0.0072, 6, 5));
  const bubbleMat = markShared(
    new THREE.MeshBasicMaterial({
      color: 0xf2feff,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    })
  );
  const aquariumBubbles = new THREE.InstancedMesh(bubbleGeo, bubbleMat, BUBBLE_COUNT);
  aquariumBubbles.name = 'Apt1802_AquariumBubbles';
  aquariumBubbles.castShadow = false;
  aquariumBubbles.receiveShadow = false;
  aquariumBubbles.userData.skipAnimeOutline = true;
  aquariumGroup.add(aquariumBubbles);

  // 10) 投喂浮沉黄金鱼食颗粒 InstancedMesh（最多 14 粒，投喂后游鱼兴奋追食！）
  const MAX_PELLETS = 14;
  const pelletGeo = markShared(new THREE.SphereGeometry(0.0095, 6, 5));
  const pelletMat = markShared(
    new THREE.MeshStandardMaterial({
      color: 0xf7c948,
      emissive: new THREE.Color(0xd98a12),
      emissiveIntensity: 0.55,
      roughness: 0.35,
      metalness: 0.15,
    })
  );
  const aquariumPelletsMesh = new THREE.InstancedMesh(pelletGeo, pelletMat, MAX_PELLETS);
  aquariumPelletsMesh.name = 'Apt1802_AquariumFoodPellets';
  aquariumPelletsMesh.castShadow = false;
  aquariumPelletsMesh.receiveShadow = false;
  aquariumPelletsMesh.visible = false;
  aquariumPelletsMesh.userData.skipAnimeOutline = true;
  aquariumGroup.add(aquariumPelletsMesh);

  const foodPellets = [];
  for (let i = 0; i < MAX_PELLETS; i++) {
    foodPellets.push({
      active: false,
      x: 0,
      y: 1.47,
      z: 0,
      age: 0,
      life: 6.5,
      sinkDelay: 0.9,
      driftPhase: i * 1.1,
    });
  }
  let activePelletCount = 0;

  // 11) 动态扩容生态鱼缸（8 -> 12 -> 18 -> 24 槽全墙柳江水族壁，ExquisiteFishFactory 活体群游）
  let currentAquariumTier = 'tank_8';
  let maxAquariumFish = AQUARIUM_TIER_SPECS.tank_8.slots;
  let aqSwimHalfX = AQUARIUM_TIER_SPECS.tank_8.swimHalfX;
  let aqSwimMaxY = 1.298;
  const aquariumFishRoot = new THREE.Group();
  aquariumFishRoot.name = 'Apt1802_AquariumFishSwarm';
  aquariumGroup.add(aquariumFishRoot);

  let syncedAquariumFish = [];
  let rawProvidedFishList = [];
  let syncedFishSignature = '';
  const activeFishAgents = [];

  function computeAquariumFishScale(resolved) {
    const w = Number(resolved.weightKg);
    const crowdScale = maxAquariumFish >= 18 ? 0.88 : maxAquariumFish >= 12 ? 0.94 : 1.0;
    if (resolved.artType === 'shrimp' || resolved.artType === 'snail' || resolved.artType === 'turtle' || resolved.rarity === 'curio') {
      return (resolved.artType === 'turtle' ? 0.36 : 0.38) * crowdScale;
    }
    if (resolved.rarity === 'boss') {
      const bonus = Number.isFinite(w) && w > 0 ? Math.min(0.06, Math.sqrt(w) * 0.015) : 0.03;
      return THREE.MathUtils.clamp(0.30 + bonus, 0.30, 0.37) * crowdScale;
    }
    if (resolved.rarity === 'rare') {
      const bonus = Number.isFinite(w) && w > 0 ? Math.min(0.07, Math.sqrt(w) * 0.028) : 0.03;
      return THREE.MathUtils.clamp(0.30 + bonus, 0.29, 0.38) * crowdScale;
    }
    const bonus = Number.isFinite(w) && w > 0 ? Math.min(0.07, Math.sqrt(w) * 0.032) : 0.02;
    return THREE.MathUtils.clamp(0.27 + bonus, 0.26, 0.36) * crowdScale;
  }

  function clearActiveFishAgents() {
    while (activeFishAgents.length > 0) {
      const ag = activeFishAgents.pop();
      if (ag?.actor?.group?.parent) {
        ag.actor.group.parent.remove(ag.actor.group);
      }
      try {
        ag?.actor?.dispose?.();
      } catch {
        /* ignore */
      }
    }
  }

  let aquariumFishDirty = false;
  let pendingFishSignature = '';

  function rebuildAquariumFishActors() {
    if (!aquariumFishDirty && pendingFishSignature === syncedFishSignature) return;
    aquariumFishDirty = false;
    syncedFishSignature = pendingFishSignature;
    clearActiveFishAgents();

    for (let i = 0; i < syncedAquariumFish.length; i++) {
      const raw = syncedAquariumFish[i];
      if (!raw) continue;
      const resolved = resolveAquariumFishItem(raw);
      const scale = computeAquariumFishScale(resolved);
      const actor = createExquisiteCatchActor(resolved, { mode: 'aquarium', scale });
      actor.group.name = `Apt1802_AquariumFish_${i}_${resolved.id}`;
      // 同种鱼可以同时入缸，保留这尾鱼的独立编号供场景交互识别。
      actor.group.userData.catchId = raw.catchId;
      actor.group.rotation.order = 'YZX';
      actor.group.traverse((o) => {
        o.userData.obstacle = false; // collision-allow-passthrough: aquarium swimming fish
        o.userData.walkable = false;
        if (o.isMesh) {
          o.userData.skipAnimeOutline = true;
          o.userData.skipPlanarReflection = true;
        }
      });
      aquariumFishRoot.add(actor.group);

      const isBottom = resolved.artType === 'snail';
      const isSlow = resolved.artType === 'turtle' || resolved.artType === 'snail' || resolved.rarity === 'curio';
      const start = swimStart(i, syncedAquariumFish.length, aqSwimHalfX, 0.905, aqSwimMaxY);
      const startY = isBottom ? 0.84 : start.y;
      const initDir = start.dir;
      const cruiseSpeed = isBottom ? 0.045 : isSlow ? 0.13 : resolved.rarity === 'boss' ? 0.21 : 0.24 + (i % 3) * 0.035;

      const agent = {
        slot: i,
        data: raw,
        resolved,
        artType: resolved.artType || 'carp',
        actor,
        pos: new THREE.Vector3(start.x, startY, start.z),
        vel: new THREE.Vector3(initDir * cruiseSpeed, 0, 0.01),
        target: new THREE.Vector3(-initDir * Math.min(0.55, aqSwimHalfX * 0.7), startY, start.z),
        preferredY: startY,
        cruiseSpeed,
        yaw: initDir > 0 ? 0 : Math.PI,
        pitch: 0,
        roll: 0,
        retargetTimer: 0,
        excitement: 0,
      };
      actor.group.position.copy(agent.pos);
      actor.group.rotation.set(0, agent.yaw, 0);
      activeFishAgents.push(agent);
    }
  }

  function syncAquariumFish(fishList = []) {
    rawProvidedFishList = Array.isArray(fishList) ? fishList.slice() : [];
    const list = rawProvidedFishList.slice(0, maxAquariumFish);
    const sig = fishSignature(currentAquariumTier, list);
    if (sig === pendingFishSignature && (!interiorGroup.visible || !aquariumFishDirty)) {
      return syncedAquariumFish.length;
    }

    syncedAquariumFish = list.map((f) => (f && typeof f === 'object' ? { ...f } : f));
    pendingFishSignature = sig;
    aquariumFishDirty = true;

    // 室外隐藏期间延迟创建 3D 活体鱼与贴图（进 1802 瞬间自动 flush），0 启动/室外内存开销！
    if (interiorGroup.visible) {
      rebuildAquariumFishActors();
      updateInterior(0.016);
    }
    return syncedAquariumFish.length;
  }

  function getAquariumFish() {
    return syncedAquariumFish.map((f) => (f && typeof f === 'object' ? { ...f } : f));
  }

  function applyAquariumLightPreset(idx) {
    aqLightPresetIdx = ((idx % AQUARIUM_LIGHT_PRESETS.length) + AQUARIUM_LIGHT_PRESETS.length) % AQUARIUM_LIGHT_PRESETS.length;
    const preset = AQUARIUM_LIGHT_PRESETS[aqLightPresetIdx];
    aqBackdropMat.map = aqBackdropTextures[aqLightPresetIdx];
    aqBackdropMat.needsUpdate = true;
    aqLedDiffuserMat.color.setHex(preset.ledColor);
    aqCausticMat.color.setHex(preset.causticColor);
    aqCausticMat.opacity = preset.causticOpacity;
    aqSurfaceMat.color.setHex(preset.surfaceColor);
    aqTrimGlowMat.color.setHex(preset.trimColor);
    aqKickGlowMat.color.setHex(preset.kickColor || 0xffdea6);
    return { id: preset.id, label: preset.label };
  }

  function cycleAquariumLight() {
    return applyAquariumLightPreset(aqLightPresetIdx + 1);
  }

  function getAquariumLightPreset() {
    const p = AQUARIUM_LIGHT_PRESETS[aqLightPresetIdx];
    return { id: p.id, label: p.label };
  }

  function feedAquariumFish() {
    if (aquariumFishDirty) rebuildAquariumFishActors();
    activePelletCount = MAX_PELLETS;
    aquariumPelletsMesh.visible = true;
    const spanX = Math.max(0.46, aqSwimHalfX - 0.06);
    const surfY = (typeof curAquariumGlassTopY === 'number' ? curAquariumGlassTopY : 1.515) - 0.046;
    for (let i = 0; i < MAX_PELLETS; i++) {
      const p = foodPellets[i];
      const frac = i / Math.max(1, MAX_PELLETS - 1);
      const jitter = Math.sin(aquariumTime * 7.1 + i * 2.4);
      p.active = true;
      p.x = THREE.MathUtils.clamp(-spanX + frac * spanX * 2 + jitter * 0.06, -spanX, spanX);
      p.y = surfY + Math.cos(i * 1.9) * 0.010;
      p.z = THREE.MathUtils.clamp(-0.04 + Math.sin(i * 2.7 + aquariumTime) * 0.095, -0.09, 0.11);
      p.age = 0;
      p.life = 6.2 + (i % 4) * 0.45;
      p.sinkDelay = 0.75 + (i % 5) * 0.28;
      p.driftPhase = i * 1.37 + aquariumTime;
    }
    for (let i = 0; i < activeFishAgents.length; i++) {
      activeFishAgents[i].excitement = 1.0;
    }
    updateInterior(0.016);
    return { ok: true, pellets: MAX_PELLETS, fishCount: activeFishAgents.length };
  }

  function getAquariumViewCamera() {
    // 精确正面全景取景：机位在沙发前过道净空内（z = aquariumPos[2] + 1.38 < sofa minZ），零遮挡零穿模！
    return {
      pos: new THREE.Vector3(aquariumPos[0], y0 + 1.17, aquariumPos[2] + 1.38),
      lookAt: new THREE.Vector3(aquariumPos[0], y0 + (0.88 + aqSwimMaxY) / 2, aquariumPos[2]),
      halfWidth: aqSwimHalfX + 0.22,
      fov: 39 + maxAquariumFish * 0.58,
    };
  }

  // 全量标记鱼缸内水体/玻璃/气泡/水草/光束/顶灯跳过描边与水面反射（保留木柜自身轮廓），大幅削减 1802 室内 Outline Draw Calls！
  aquariumGroup.traverse((o) => {
    if (!o.isMesh) return;
    o.userData.skipPlanarReflection = true;
    if (o !== aquariumCabinetMesh) {
      o.userData.skipAnimeOutline = true;
    }
  });
  interiorGroup.add(aquariumGroup);

  // 碰撞契约强制注册：将鱼缸柜体精确 AABB 写入 roomBounds.obstacles（随扩容档位实时同步）
  const aquariumObstacle = {
    minX: aquariumPos[0] - 0.88,
    maxX: aquariumPos[0] + 0.88,
    minZ: aquariumPos[2] - 0.24,
    maxZ: aquariumPos[2] + 0.24,
    tag: 'aquarium_1802',
  };
  obstacles.push(aquariumObstacle);

  let appliedAquariumTier = '';
  let curAquariumScaleX = AQUARIUM_TIER_SPECS.tank_8.scaleX;
  let curAquariumGlassTopY = 0.755 + 0.76 * AQUARIUM_TIER_SPECS.tank_8.tankScaleY;
  function setAquariumTier(tierIdOrSlots) {
    const tid = normalizeAquariumTier(tierIdOrSlots);
    const spec = AQUARIUM_TIER_SPECS[tid] || AQUARIUM_TIER_SPECS.tank_8;
    if (tid === appliedAquariumTier) {
      return { tierId: tid, slots: spec.slots };
    }
    appliedAquariumTier = tid;
    currentAquariumTier = tid;
    maxAquariumFish = spec.slots;
    aqSwimHalfX = spec.swimHalfX;
    curAquariumScaleX = spec.scaleX;

    const worldX = cx + spec.centerX;
    aquariumPos[0] = worldX;
    aquariumGroup.position.x = worldX;
    aquariumInteractPos.x = worldX;

    // 同步缩放胡桃木洞石柜体、自然水景、超白玻璃、背板、漂浮水草与 ADA 悬浮吊灯（左右夹缸灯臂精确平移咬合玻璃边沿，零悬空零拉粗！）
    const glassTopY = 0.755 + 0.76 * spec.tankScaleY;
    curAquariumGlassTopY = glassTopY;
    aqSwimMaxY = glassTopY - 0.032 - 0.124;
    aquariumCabinetMesh.scale.set(spec.scaleX, 1, 1);
    aqKickGlowMesh.scale.set(spec.scaleX, 1, 1);
    aquariumScapeMesh.scale.set(spec.scaleX, 1, 1);
    aquariumGlassMesh.scale.set(spec.scaleX, spec.tankScaleY, 1);
    aquariumGlassMesh.position.y = (1 - spec.tankScaleY) * 0.755;
    aquariumGlintMesh.scale.set(spec.scaleX, spec.tankScaleY, 1);
    aquariumGlintMesh.position.y = (1 - spec.tankScaleY) * 0.755;
    aqBackdropMesh.scale.set(spec.scaleX, spec.tankScaleY, 1);
    aqBackdropMesh.position.y = 0.755 + (1.135 - 0.755) * spec.tankScaleY;
    aqSurfaceMesh.scale.set(spec.scaleX, 1, 1);
    aqSurfaceMesh.position.y = glassTopY - 0.032;
    aqFloatingPlantsMesh.scale.set(spec.scaleX, 1, 1);
    aqFloatingPlantsMesh.position.y = glassTopY - 0.032;
    aqHoodGroup.position.y = glassTopY;
    aqPendantBarGroup.scale.set(spec.scaleX, 1, 1);
    aqMountArmLeft.position.x = -0.854 * spec.scaleX;
    aqMountArmRight.position.x = 0.854 * spec.scaleX;
    for (let i = 0; i < aqSwayingPlants.length; i++) {
      aqSwayingPlants[i].mesh.position.x = aqSwayingPlants[i].baseX * spec.scaleX;
    }
    for (let i = 0; i < aqCausticRays.length; i++) {
      aqCausticRays[i].mesh.scale.set(spec.scaleX, spec.tankScaleY, 1);
    }

    // 精确同步 roomBounds.obstacles 中的鱼缸碰撞包络
    aquariumObstacle.minX = worldX - spec.halfW;
    aquariumObstacle.maxX = worldX + spec.halfW;

    if (rawProvidedFishList.length > 0) {
      syncAquariumFish(rawProvidedFishList);
    }
    return { tierId: tid, slots: spec.slots };
  }
  setAquariumTier('tank_8');
  function getAquariumTier() {
    return currentAquariumTier;
  }
  function getAquariumCapacity() {
    return maxAquariumFish;
  }

  // ---------- 1802 室 Phase 3 升级：1:18 超跑车模墙 / 排行榜奖杯柜 / 客厅实景照片墙 / 家具库（全量 0 动态灯 + 严格碰撞注册） ----------
  function syncDynamicObstacle(obs, active) {
    const idx = obstacles.indexOf(obs);
    if (active && idx === -1) obstacles.push(obs);
    else if (!active && idx !== -1) obstacles.splice(idx, 1);
  }

  // A) 1:18 超跑车模展墙（卧室隔墙客厅南段，x = partition + 0.19, z = 2.86，完全避开冠军冰箱与落地窗）
  const carWallPos = [cx + partition + 0.19, y0, cz + 2.86];
  const carWallGroup = new THREE.Group();
  carWallGroup.name = 'Apt1802_SupercarModelWall';
  carWallGroup.position.set(...carWallPos);
  carWallGroup.visible = false;
  let carWallModelsMesh = null;
  let ownedVehicleIdsForWall = ['ninebot'];
  {
    const cwEntries = [];
    // 炭黑胡桃木三层展柜背板 + 3 块展示层板 + 青柠装饰灯条（纯自发光，0 光源）
    pushBox(cwEntries, 'solid', 0.04, 1.38, 1.12, -0.10, 1.56, 0, 0x1e242e);
    pushBox(cwEntries, 'solid', 0.26, 0.036, 1.14, 0.02, 0.88, 0, 0x5c3c28);
    for (const sy of [1.18, 1.54, 1.90]) {
      pushBox(cwEntries, 'solid', 0.24, 0.024, 1.08, 0.01, sy, 0, 0x2c3442);
    }
    pushBox(cwEntries, 'solid', 0.26, 0.04, 1.14, 0.02, 2.25, 0, 0x14181f);
    for (const sz of [-0.55, 0.55]) {
      pushBox(cwEntries, 'solid', 0.25, 1.38, 0.03, 0.015, 1.56, sz, 0x14181f);
    }
    const [cwCab] = createMergedMeshes(cwEntries, { solid: solidMaterial }, { namePrefix: 'Apt1802_CarWallCabinet' });
    cwCab.userData.obstacle = true;
    cwCab.userData.isThinBarrier = true;
    carWallGroup.add(cwCab);

    const stripMat = markShared(new THREE.MeshBasicMaterial({ color: 0xccf73a }));
    const shelfLedMat = markShared(new THREE.MeshBasicMaterial({ color: 0xfff0cc }));
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.014, 1.06), stripMat);
    strip.name = 'Apt1802_CarWallLed';
    strip.position.set(0.12, 2.22, 0);
    strip.userData.obstacle = false; // collision-allow-passthrough: cabinet accent strip
    strip.userData.skipAnimeOutline = true;
    carWallGroup.add(strip);
    for (const sy of [1.515, 1.875, 2.225]) {
      const sLed = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.010, 1.04), shelfLedMat);
      sLed.position.set(0.08, sy, 0);
      sLed.userData.obstacle = false; // collision-allow-passthrough: shelf display light strip
      sLed.userData.skipAnimeOutline = true;
      carWallGroup.add(sLed);
    }
  }
  interiorGroup.add(carWallGroup);
  const carWallObstacle = {
    minX: carWallPos[0] - 0.14,
    maxX: carWallPos[0] + 0.16,
    minZ: carWallPos[2] - 0.58,
    maxZ: carWallPos[2] + 0.58,
    tag: 'furn_car_model_wall',
  };

  function rebuildCarWallModels() {
    if (carWallModelsMesh) {
      if (carWallModelsMesh.parent) carWallModelsMesh.parent.remove(carWallModelsMesh);
      carWallModelsMesh.geometry?.dispose?.();
      carWallModelsMesh = null;
    }
    const list = (Array.isArray(ownedVehicleIdsForWall) && ownedVehicleIdsForWall.length > 0
      ? ownedVehicleIdsForWall
      : ['ninebot']
    ).slice(0, 9);
    const entries = [];
    const shelfYs = [1.915, 1.555, 1.195];
    const slotZs = [-0.34, 0, 0.34];
    for (let i = 0; i < list.length; i++) {
      const vid = String(list[i] || '').toLowerCase();
      const pal = MINI_CAR_PALETTE[vid] || { body: 0xccf73a, cabin: 0x14181f, trim: 0xf59e0b, sport: true };
      const row = Math.floor(i / 3);
      const col = i % 3;
      const sy = shelfYs[row];
      const sz = slotZs[col];
      // 微缩展台 + 金铭牌 + 1:18 雕塑感超跑车模（楔形车头 + 流线玻璃座舱 + 前大灯/尾灯 + 大尾翼 + 亮银轮毂四轮）
      pushBox(entries, 'solid', 0.145, 0.014, 0.26, 0.02, sy + 0.007, sz, 0x161b24);
      pushBox(entries, 'solid', 0.010, 0.008, 0.08, 0.092, sy + 0.008, sz, 0xd8b464);
      pushBox(entries, 'solid', 0.098, 0.032, 0.21, 0.02, sy + 0.034, sz, pal.body);
      // 倾斜楔形车头与座舱
      pushBox(entries, 'solid', 0.094, 0.020, 0.068, 0.02, sy + 0.044, sz + 0.072, pal.body, [0.22, 0, 0]);
      pushBox(entries, 'solid', 0.078, 0.028, pal.sport ? 0.105 : 0.14, 0.02, sy + 0.062, sz - 0.008, pal.cabin);
      // 前灯白光 + 后贯穿尾灯红条
      pushBox(entries, 'solid', 0.022, 0.009, 0.008, -0.008, sy + 0.038, sz + 0.106, 0xfff8dc);
      pushBox(entries, 'solid', 0.022, 0.009, 0.008, 0.048, sy + 0.038, sz + 0.106, 0xfff8dc);
      pushBox(entries, 'solid', 0.086, 0.008, 0.008, 0.02, sy + 0.042, sz - 0.106, 0xe83838);
      if (pal.sport) {
        pushBox(entries, 'solid', 0.098, 0.007, 0.024, 0.02, sy + 0.070, sz - 0.092, pal.trim);
        pushBox(entries, 'solid', 0.008, 0.020, 0.010, -0.016, sy + 0.058, sz - 0.090, 0x181c24);
        pushBox(entries, 'solid', 0.008, 0.020, 0.010, 0.056, sy + 0.058, sz - 0.090, 0x181c24);
      }
      for (const wx of [-0.048, 0.048]) {
        for (const wz of [-0.062, 0.062]) {
          pushCyl(entries, 'solid', 0.016, 0.016, 0.014, 10, 0.02 + wx, sy + 0.023, sz + wz, 0x181c24, [0, 0, Math.PI / 2]);
          pushCyl(entries, 'solid', 0.009, 0.009, 0.016, 8, 0.02 + wx, sy + 0.023, sz + wz, 0xd8e2ec, [0, 0, Math.PI / 2]);
        }
      }
    }
    if (entries.length > 0) {
      const [mesh] = createMergedMeshes(entries, { solid: solidMaterial }, { namePrefix: 'Apt1802_SupercarModels' });
      mesh.userData.obstacle = false; // collision-allow-passthrough: display shelf miniature inside cabinet
      carWallModelsMesh = mesh;
      carWallGroup.add(mesh);
    }
  }
  let carWallDirty = true;
  let lastCarWallSig = 'ninebot';

  function setOwnedVehicles(vehicleIds = []) {
    const clean = Array.isArray(vehicleIds) ? Array.from(new Set(vehicleIds.filter(Boolean))) : [];
    const nextList = clean.length > 0 ? clean : ['ninebot'];
    const sig = nextList.slice(0, 9).join('|');
    if (sig === lastCarWallSig && (!interiorGroup.visible || !carWallDirty)) {
      return ownedVehicleIdsForWall.length;
    }
    ownedVehicleIdsForWall = nextList;
    lastCarWallSig = sig;
    carWallDirty = true;
    if (interiorGroup.visible && carWallGroup.visible) {
      carWallDirty = false;
      rebuildCarWallModels();
    }
    return ownedVehicleIdsForWall.length;
  }

  // B) 暖胡桃木×拉丝黄铜博物馆级荣耀奖杯展柜（与 1802 暖木审美高度统一，零突兀蓝黑方块、零悬浮错位玻璃、0 动态光源）
  const trophyPos = [cx + partition + 0.19, y0, cz + 0.74];
  const trophyGroup = new THREE.Group();
  trophyGroup.name = 'Apt1802_LeaderboardTrophyCabinet';
  trophyGroup.position.set(...trophyPos);
  trophyGroup.visible = false;
  let trophyItemsMesh = null;
  let trophyStats = { netWorthTier: 1, fishCount: 0, rushWins: 0, driftBest: 0, generosityTotal: 0 };
  {
    const tEntries = [];
    const cabWalnut = 0x674331;
    const cabOak = 0xa97b53;
    const cabIvory = 0xf4ede0;
    const cabBrass = 0xd9b563;
    const cabPlinth = 0x1e242e;

    // 1) 下层暖胡桃木格栅收纳底柜（y = 0.00..0.79m，配炭黑内退踢脚与双开黄铜拉手）
    pushBox(tEntries, 'solid', 0.26, 0.06, 0.74, -0.01, 0.03, 0, cabPlinth);
    pushBox(tEntries, 'solid', 0.32, 0.70, 0.80, 0.01, 0.41, 0, cabWalnut);
    // 前立面双开格栅门板（+X 面）与对称黄铜竖拉手
    for (let i = 0; i < 10; i++) {
      pushBox(tEntries, 'solid', 0.018, 0.58, 0.044, 0.174, 0.41, -0.33 + i * 0.073, cabOak);
    }
    pushBox(tEntries, 'solid', 0.018, 0.16, 0.014, 0.188, 0.48, -0.04, cabBrass);
    pushBox(tEntries, 'solid', 0.018, 0.16, 0.014, 0.188, 0.48, 0.04, cabBrass);
    // 柜腰暖橡木厚实台面
    pushBox(tEntries, 'solid', 0.34, 0.036, 0.82, 0.015, 0.778, 0, cabOak);

    // 2) 上层四面合围暖胡桃展柜框架 + 明亮米白亚麻画廊背板（确保所有奖杯高对比闪耀！）
    pushBox(tEntries, 'solid', 0.034, 1.40, 0.80, -0.133, 1.495, 0, cabWalnut); // 外背结构板
    pushBox(tEntries, 'solid', 0.014, 1.34, 0.74, -0.109, 1.495, 0, cabIvory); // 明亮米白画廊内背板
    for (const side of [-1, 1]) {
      pushBox(tEntries, 'solid', 0.32, 1.40, 0.034, 0.01, 1.495, side * 0.383, cabWalnut); // 左右胡桃实木侧板
    }
    // 顶檐暖胡桃实木冠饰 + 细拉丝黄铜镶边
    pushBox(tEntries, 'solid', 0.34, 0.044, 0.82, 0.015, 2.195, 0, cabWalnut);
    pushBox(tEntries, 'solid', 0.012, 0.016, 0.80, 0.186, 2.195, 0, cabBrass);

    // 3) 齐平嵌入式纤细拉丝黄铜双开玻璃门边框 + 门执手（零悬浮错位！）
    const doorX = 0.168;
    for (const dz of [-0.362, -0.008, 0.008, 0.362]) {
      pushBox(tEntries, 'solid', 0.016, 1.37, 0.014, doorX, 1.485, dz, cabBrass);
    }
    for (const dy of [0.804, 2.166]) {
      pushBox(tEntries, 'solid', 0.016, 0.016, 0.74, doorX, dy, 0, cabBrass);
    }
    pushCyl(tEntries, 'solid', 0.010, 0.010, 0.022, 8, doorX + 0.014, 1.46, -0.038, cabBrass, [0, 0, Math.PI / 2]);
    pushCyl(tEntries, 'solid', 0.010, 0.010, 0.022, 8, doorX + 0.014, 1.46, 0.038, cabBrass, [0, 0, Math.PI / 2]);

    // 2 层钢化层板胡桃前包边 + 黄铜托扣
    for (const sy of [1.24, 1.69]) {
      pushBox(tEntries, 'solid', 0.020, 0.018, 0.72, 0.125, sy, 0, cabBrass);
      for (const sz of [-0.355, 0.355]) {
        pushBox(tEntries, 'solid', 0.24, 0.018, 0.016, 0.01, sy, sz, cabBrass);
      }
    }

    const [tCab] = createMergedMeshes(tEntries, { solid: solidMaterial }, { namePrefix: 'Apt1802_TrophyCabinetBody' });
    tCab.userData.obstacle = true;
    trophyGroup.add(tCab);

    // 齐平内嵌透明双开玻璃门 + 2 块透明钢化玻璃层板
    const glassDoor = new THREE.Mesh(new THREE.PlaneGeometry(0.71, 1.34), decorAcrylicMat);
    glassDoor.name = 'Apt1802_TrophyGlass';
    glassDoor.position.set(doorX - 0.004, 1.485, 0);
    glassDoor.rotation.y = Math.PI / 2;
    glassDoor.userData.obstacle = false; // collision-allow-passthrough: flush trophy cabinet glass door
    glassDoor.userData.skipAnimeOutline = true;
    trophyGroup.add(glassDoor);

    for (const sy of [1.24, 1.69]) {
      const shelfGlass = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.010, 0.72), decorAcrylicMat);
      shelfGlass.position.set(0.01, sy, 0);
      shelfGlass.userData.obstacle = false; // collision-allow-passthrough: glass display shelf
      shelfGlass.userData.skipAnimeOutline = true;
      trophyGroup.add(shelfGlass);
    }

    // 3 条内置暖白博物馆展柜暗藏 LED 灯带（顶檐 + 2 块层板底部，0 动态光源！）
    const vitrineLedMat = markShared(new THREE.MeshBasicMaterial({ color: 0xffefc8 }));
    for (const ly of [2.164, 1.678, 1.228]) {
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.010, 0.70), vitrineLedMat);
      led.position.set(0.105, ly, 0);
      led.userData.obstacle = false; // collision-allow-passthrough: cabinet museum led strip
      led.userData.skipAnimeOutline = true;
      trophyGroup.add(led);
    }
  }
  interiorGroup.add(trophyGroup);
  const trophyObstacle = {
    minX: trophyPos[0] - 0.16,
    maxX: trophyPos[0] + 0.19,
    minZ: trophyPos[2] - 0.42,
    maxZ: trophyPos[2] + 0.42,
    tag: 'furn_trophy_cabinet',
  };

  function rebuildTrophyCabinetItems() {
    if (trophyItemsMesh) {
      if (trophyItemsMesh.parent) trophyItemsMesh.parent.remove(trophyItemsMesh);
      trophyItemsMesh.geometry?.dispose?.();
      trophyItemsMesh = null;
    }
    const entries = [];
    const gold = 0xf5c542;
    const champGold = 0xffd55a;
    const silver = 0xdce5ee;
    const limeGold = 0xc9ee42;
    const jade = 0x10b981;
    const roseGold = 0xf294b4;
    const satinPewter = 0x8a95a5;
    const marbleBase = 0x1c222d;
    const brassPlaque = 0xd9b563;

    // 精雕 LatheGeometry 双耳冠军圣杯轮廓（阶梯足座 -> 细茎节环 -> 优雅郁金香敞口杯身 -> 卷边杯口）
    const cupProfile = [
      new THREE.Vector2(0.036, 0.000),
      new THREE.Vector2(0.034, 0.012),
      new THREE.Vector2(0.014, 0.026),
      new THREE.Vector2(0.010, 0.052),
      new THREE.Vector2(0.018, 0.066),
      new THREE.Vector2(0.011, 0.080),
      new THREE.Vector2(0.024, 0.102),
      new THREE.Vector2(0.046, 0.145),
      new THREE.Vector2(0.052, 0.192),
      new THREE.Vector2(0.056, 0.204),
      new THREE.Vector2(0.044, 0.204),
      new THREE.Vector2(0.038, 0.155),
      new THREE.Vector2(0.000, 0.130),
    ];

    const slots = [
      { y: 1.70, z: -0.22, col: champGold, scale: 1.06, unlocked: true },
      { y: 1.70, z: 0.00, col: limeGold, scale: 1.12, unlocked: (trophyStats.netWorthTier || 1) >= 2 },
      { y: 1.70, z: 0.22, col: jade, scale: 1.02, unlocked: (trophyStats.fishCount || 0) >= 1 },
      { y: 1.25, z: -0.22, col: gold, scale: 1.04, unlocked: (trophyStats.rushWins || 0) >= 1 },
      { y: 1.25, z: 0.00, col: silver, scale: 1.08, unlocked: (trophyStats.driftBest || 0) >= 1 },
      { y: 1.25, z: 0.22, col: roseGold, scale: 1.00, unlocked: (trophyStats.generosityTotal || 0) >= 300 },
    ];
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i];
      const tint = s.unlocked ? s.col : satinPewter;
      const sc = s.scale;
      // 双层黑金大理石底座 + 正面黄铜铭牌
      pushBox(entries, 'solid', 0.105, 0.026, 0.105, 0.01, s.y + 0.013, s.z, marbleBase);
      pushBox(entries, 'solid', 0.086, 0.020, 0.086, 0.01, s.y + 0.036, s.z, 0x262e3c);
      pushBox(entries, 'solid', 0.008, 0.016, 0.058, 0.064, s.y + 0.014, s.z, brassPlaque);
      // 车削双耳圣杯主体
      entries.push({
        geo: new THREE.LatheGeometry(cupProfile, 14),
        matKey: 'solid',
        pos: [0.01, s.y + 0.046, s.z],
        scale: [sc, sc, sc],
        color: tint,
        disposeSource: true,
      });
      // 两侧经典 S 型卷耳双把手（严格位于 YZ 展示平面内，与杯口与杯腹无缝衔接！）
      for (const side of [-1, 1]) {
        const handleCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, 0.188 * sc, side * 0.048 * sc),
          new THREE.Vector3(0, 0.196 * sc, side * 0.074 * sc),
          new THREE.Vector3(0, 0.156 * sc, side * 0.072 * sc),
          new THREE.Vector3(0, 0.124 * sc, side * 0.034 * sc),
        ]);
        entries.push({
          geo: new THREE.TubeGeometry(handleCurve, 10, 0.0052 * sc, 6, false),
          matKey: 'solid',
          pos: [0.01, s.y + 0.046, s.z],
          color: tint,
          disposeSource: true,
        });
      }
      // 杯顶冠冕星芒饰件
      entries.push({
        geo: new THREE.OctahedronGeometry(0.016 * sc, 0),
        matKey: 'solid',
        pos: [0.01, s.y + 0.046 + 0.222 * sc, s.z],
        color: s.unlocked ? 0xfff0b0 : brassPlaque,
        disposeSource: true,
      });
    }

    // 底层展台（y = 0.796m）：精装建筑画册叠放 + 黄铜球饰 + 微缩文惠双红拱桥典藏雕件
    const deckY = 0.796;
    pushBox(entries, 'solid', 0.15, 0.034, 0.21, 0.01, deckY + 0.017, -0.22, 0x2d6253);
    pushBox(entries, 'solid', 0.14, 0.030, 0.19, 0.01, deckY + 0.049, -0.21, 0xf3ece0);
    pushBox(entries, 'solid', 0.13, 0.026, 0.17, 0.01, deckY + 0.077, -0.22, 0xc66b4e);
    entries.push({
      geo: new THREE.SphereGeometry(0.042, 12, 10),
      matKey: 'solid',
      pos: [0.01, deckY + 0.132, -0.22],
      color: brassPlaque,
      disposeSource: true,
    });
    // 右侧微缩柳江文惠双红拱桥雕塑摆件
    const brZ = 0.14;
    pushBox(entries, 'solid', 0.12, 0.024, 0.34, 0.01, deckY + 0.012, brZ, marbleBase);
    pushBox(entries, 'solid', 0.06, 0.010, 0.30, 0.01, deckY + 0.029, brZ, 0x2a8da4);
    pushBox(entries, 'solid', 0.042, 0.012, 0.28, 0.01, deckY + 0.070, brZ, 0xf2f4f8);
    for (const az of [-0.065, 0.065]) {
      const miniArch = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.07, az - 0.062),
        new THREE.Vector3(0, 0.145, az),
        new THREE.Vector3(0, 0.07, az + 0.062),
      ]);
      entries.push({
        geo: new THREE.TubeGeometry(miniArch, 10, 0.007, 6, false),
        matKey: 'solid',
        pos: [0.01, deckY, brZ],
        color: 0xd92d36,
        disposeSource: true,
      });
    }

    const [mesh] = createMergedMeshes(entries, { solid: solidMaterial }, { namePrefix: 'Apt1802_TrophyCups' });
    mesh.userData.obstacle = false; // collision-allow-passthrough: trophy inside cabinet
    trophyItemsMesh = mesh;
    trophyGroup.add(mesh);
  }
  let trophyDirty = true;
  let lastTrophySig = '';
  function computeTrophySig(s) {
    return [
      (s.netWorthTier || 1) >= 2 ? '1' : '0',
      (s.fishCount || 0) >= 1 ? '1' : '0',
      (s.rushWins || 0) >= 1 ? '1' : '0',
      (s.driftBest || 0) >= 1 ? '1' : '0',
      (s.generosityTotal || 0) >= 300 ? '1' : '0',
    ].join('');
  }
  lastTrophySig = computeTrophySig(trophyStats);

  const showBoat=placeKeepsake(interiorGroup,solidMaterial,{
    x:cx+east-.325,y:y0+1.0825,z:cz+consoleZ+.176,yaw:-Math.PI/2,scale:.267,
  });
  function setTrophyStats(stats = {}) {
    showBoat(stats?.letterBoat);
    const nextStats = { ...trophyStats, ...(stats && typeof stats === 'object' ? stats : {}) };
    const sig = computeTrophySig(nextStats);
    trophyStats = nextStats;
    if (sig === lastTrophySig && (!interiorGroup.visible || !trophyDirty)) return;
    lastTrophySig = sig;
    trophyDirty = true;
    if (interiorGroup.visible && trophyGroup.visible) {
      trophyDirty = false;
      rebuildTrophyCabinetItems();
    }
  }

  // C) 客厅实景照片墙（东墙 3 联高清画框，自动展示玩家航拍保存的柳州明信片！）
  const photoWallGroup = new THREE.Group();
  photoWallGroup.name = 'Apt1802_LivePhotoWall';
  photoWallGroup.visible = false;
  const photoFrameSlots = [];
  const photoWallInteractPos = point(east - 1.1, 0.56);
  {
    const frameZs = [0.46, 2.38];
    const frameEntries = [];
    for (let i = 0; i < frameZs.length; i++) {
      const fz = frameZs[i];
      pushBox(frameEntries, 'solid', 0.042, 0.58, 0.84, cx + east - 0.09, y0 + 1.94, cz + fz, 0x14181f);
      pushBox(frameEntries, 'solid', 0.018, 0.52, 0.78, cx + east - 0.112, y0 + 1.94, cz + fz, 0xf8f6f0);
      const defTex = createDefaultPhotoCardTexture(i);
      const mat = new THREE.MeshStandardMaterial({
        map: defTex,
        emissive: 0xffffff,
        emissiveMap: defTex,
        emissiveIntensity: 0.14,
        roughness: 0.65,
      });
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(0.74, 0.48), mat);
      plane.name = `Apt1802_PhotoWallCanvas_${i}`;
      plane.position.set(cx + east - 0.124, y0 + 1.94, cz + fz);
      plane.rotation.y = -Math.PI / 2;
      plane.userData.obstacle = false; // collision-allow-passthrough: wall photo canvas
      photoWallGroup.add(plane);
      photoFrameSlots.push({ mat, defaultTex: defTex, customTex: null, lastUrl: '' });
    }
    const [frameMesh] = createMergedMeshes(frameEntries, { solid: solidMaterial }, { namePrefix: 'Apt1802_PhotoWallFrames' });
    frameMesh.userData.obstacle = true;
    photoWallGroup.add(frameMesh);
  }
  interiorGroup.add(photoWallGroup);
  // 中央主画框也联动为照片墙第 1 槽位（有航拍实景照片时直接装裱展示，无照片时保留文惠桥版画）
  const mainPhotoSlot = { mat: print.material, defaultTex: riverPrintTex, customTex: null, lastUrl: '' };

  function applyPhotoDataUrlToSlot(slot, dataUrl) {
    const url = typeof dataUrl === 'string' && dataUrl.startsWith('data:image/') ? dataUrl : '';
    if (url === slot.lastUrl) return;
    slot.lastUrl = url;
    if (!url) {
      if (slot.customTex) {
        slot.customTex.dispose();
        slot.customTex = null;
      }
      slot.mat.map = slot.defaultTex;
      slot.mat.emissiveMap = slot.defaultTex;
      slot.mat.needsUpdate = true;
      return;
    }
    if (typeof Image === 'undefined') return;
    const img = new Image();
    img.onload = () => {
      const tex = new THREE.Texture(img);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      if (slot.customTex) slot.customTex.dispose();
      slot.customTex = tex;
      slot.mat.map = tex;
      slot.mat.emissiveMap = tex;
      slot.mat.needsUpdate = true;
    };
    img.src = url;
  }

  let savedPhotosList = [];
  let lastSavedPhotosSig = '';
  function setSavedPhotos(photos = []) {
    const list = Array.isArray(photos) ? photos.filter((p) => p && typeof p.dataUrl === 'string') : [];
    const u0 = list[0]?.dataUrl || '';
    const u1 = list[1]?.dataUrl || u0;
    const u2 = list[2]?.dataUrl || '';
    const sig = `${u0.length}:${u0.slice(0, 32)}:${u0.slice(-16)}|${u1.length}:${u1.slice(0, 32)}:${u1.slice(-16)}|${u2.length}:${u2.slice(0, 32)}:${u2.slice(-16)}|${list.length > 0 && ownedFurnitureSet.has('furn_photo_wall') ? 1 : 0}`;
    if (sig === lastSavedPhotosSig) return savedPhotosList.length;
    lastSavedPhotosSig = sig;
    savedPhotosList = list;
    applyPhotoDataUrlToSlot(mainPhotoSlot, u0);
    applyPhotoDataUrlToSlot(photoFrameSlots[0], u1);
    applyPhotoDataUrlToSlot(photoFrameSlots[1], u2);
    if (savedPhotosList.length > 0 && ownedFurnitureSet.has('furn_photo_wall')) {
      photoWallGroup.visible = true;
    }
    return savedPhotosList.length;
  }

  // D) 可解锁 1802 实心家具库（奶油云朵豆袋沙发 / 手冲意式咖啡角 / 双屏霓虹电竞桌）
  // 1) 奶油云朵豆袋沙发（西南窗边，x = -0.45, z = 2.66）
  const beanbagPos = [cx - 0.45, y0, cz + 2.66];
  const furnBeanbagGroup = new THREE.Group();
  furnBeanbagGroup.name = 'Apt1802_Furn_Beanbag';
  furnBeanbagGroup.position.set(...beanbagPos);
  furnBeanbagGroup.visible = false;
  addSeat(furnBeanbagGroup, 0, 0.44, 0.125, 0, '懒人沙发', home);
  {
    const bbEntries = [];
    bbEntries.push({ geo: new THREE.SphereGeometry(0.42, 10, 8), matKey: 'solid', pos: [0, 0.24, 0], scale: [1.05, 0.62, 1.08], color: 0xf7f1e3, disposeSource: true });
    bbEntries.push({ geo: new THREE.SphereGeometry(0.32, 9, 6), matKey: 'solid', pos: [0, 0.46, -0.18], scale: [1.0, 0.85, 0.72], color: 0xefe6d4, disposeSource: true });
    pushBox(bbEntries, 'solid', 0.28, 0.14, 0.12, 0.04, 0.44, -0.05, 0xccf73a, [-0.25, 0.2, 0.1]);
    const [bbMesh] = createMergedMeshes(bbEntries, { solid: solidMaterial }, { namePrefix: 'Apt1802_BeanbagMesh' });
    bbMesh.userData.obstacle = true;
    bbMesh.userData.isThinBarrier = true;
    furnBeanbagGroup.add(bbMesh);
  }
  interiorGroup.add(furnBeanbagGroup);
  const beanbagObstacle = {
    minX: beanbagPos[0] - 0.38,
    maxX: beanbagPos[0] + 0.38,
    minZ: beanbagPos[2] - 0.38,
    maxZ: beanbagPos[2] + 0.38,
    tag: 'furn_beanbag',
  };

  // 2) 车库精工级手冲与意式半自动咖啡角（卫生间西墙侧 x = bathLeft - 0.30 = 0.46, z = -2.46，正面朝 -X 面向客厅主通道）
  const coffeeBarPos = [cx + bathLeft - 0.30, y0, cz - 2.46];
  const furnCoffeeBarGroup = new THREE.Group();
  furnCoffeeBarGroup.name = 'Apt1802_Furn_CoffeeBar';
  furnCoffeeBarGroup.position.set(...coffeeBarPos);
  furnCoffeeBarGroup.visible = false;
  {
    const cbEntries = [];
    const matteBlack = 0x1e242d;
    const steel = 0xd4dde6;
    const steelDark = 0x9aa6b4;
    const brassC = 0xd9b563;
    const wal = 0x5c3824;
    const oakC = 0x9c6e46;
    const cupWhite = 0xfaf7f0;
    const copper = 0xc87444;
    const beanDark = 0x3b2214;

    // 精工格栅胡桃木咖啡边柜 + 阴影踢脚 + 白色岩板水磨石台面 + 下层开放陈列格
    pushBox(cbEntries, 'solid', 0.38, 0.06, 0.86, 0.01, 0.03, 0, 0x181c24);
    pushBox(cbEntries, 'solid', 0.44, 0.82, 0.92, 0, 0.47, 0, wal);
    // 前立面胡桃竖条格栅 + 2 枚拉丝黄铜把手
    for (let i = 0; i < 11; i++) {
      pushBox(cbEntries, 'solid', 0.022, 0.56, 0.044, -0.226, 0.36, -0.40 + i * 0.08, oakC);
    }
    pushBox(cbEntries, 'solid', 0.018, 0.14, 0.016, -0.242, 0.56, -0.05, brassC);
    pushBox(cbEntries, 'solid', 0.018, 0.14, 0.016, -0.242, 0.56, 0.05, brassC);
    // 台面与上方咖啡豆隔板（正面朝 -X）
    pushBox(cbEntries, 'solid', 0.48, 0.048, 0.96, -0.01, 0.904, 0, 0xf5efe2);
    pushBox(cbEntries, 'solid', 0.24, 0.032, 0.88, 0.10, 1.66, 0, oakC);
    // 隔板上 2 袋精品咖啡豆 + 叠放瓷杯碟
    pushBox(cbEntries, 'solid', 0.10, 0.18, 0.11, 0.10, 1.765, -0.26, 0x2d6253);
    pushBox(cbEntries, 'solid', 0.10, 0.16, 0.11, 0.10, 1.755, -0.11, 0xc86442);
    pushCyl(cbEntries, 'solid', 0.042, 0.036, 0.055, 10, 0.09, 1.705, 0.18, cupWhite);
    pushCyl(cbEntries, 'solid', 0.040, 0.034, 0.055, 10, 0.09, 1.762, 0.18, cupWhite);

    // ===== A. 一眼可辨的 La Marzocco / E61 意式半自动咖啡机（位于 z = -0.18，正面朝 -X！） =====
    const emZ = -0.18;
    const emY = 0.928;
    // 机身主壳（哑黑上身 + 拉丝不锈钢背板 + 弧形圆角顶壳）
    cbEntries.push({ geo: new RoundedBoxGeometry(0.24, 0.30, 0.30, 1, 0.022), matKey: 'solid', pos: [0.06, emY + 0.16, emZ], color: matteBlack, disposeSource: true });
    // 前额冲煮头悬臂上檐（突出向 -X，形成经典凹陷冲煮区）
    cbEntries.push({ geo: new RoundedBoxGeometry(0.14, 0.11, 0.28, 1, 0.016), matKey: 'solid', pos: [-0.08, emY + 0.255, emZ], color: steel, disposeSource: true });
    // 不锈钢防溅后挡板（凹陷冲煮区背景）
    pushBox(cbEntries, 'solid', 0.016, 0.19, 0.24, -0.058, emY + 0.125, emZ, steelDark);
    // 底部拉丝不锈钢接水盘 + 镂空金属滤栅条
    pushBox(cbEntries, 'solid', 0.14, 0.038, 0.27, -0.08, emY + 0.020, emZ, steel);
    for (let g = -4; g <= 4; g++) {
      pushBox(cbEntries, 'solid', 0.11, 0.008, 0.012, -0.082, emY + 0.042, emZ + g * 0.026, matteBlack);
    }
    // 经典 E61 镀铬圆柱冲煮头 + 锁定式实木手柄 Portafilter + 双流嘴
    pushCyl(cbEntries, 'solid', 0.036, 0.034, 0.056, 14, -0.10, emY + 0.182, emZ, steel);
    pushCyl(cbEntries, 'solid', 0.040, 0.038, 0.028, 14, -0.10, emY + 0.148, emZ, steelDark);
    // 向下双分流嘴
    pushCyl(cbEntries, 'solid', 0.006, 0.005, 0.026, 6, -0.10, emY + 0.125, emZ - 0.016, steel);
    pushCyl(cbEntries, 'solid', 0.006, 0.005, 0.026, 6, -0.10, emY + 0.125, emZ + 0.016, steel);
    // 斜向前伸出的胡桃木实木冲煮手柄（从冲煮头向 -X 伸出！）
    pushCyl(cbEntries, 'solid', 0.011, 0.014, 0.115, 10, -0.17, emY + 0.145, emZ + 0.018, wal, [0, -0.22, Math.PI * 0.5]);
    pushCyl(cbEntries, 'solid', 0.015, 0.015, 0.014, 8, -0.225, emY + 0.145, emZ + 0.030, brassC, [0, -0.22, Math.PI * 0.5]);
    // 复古指针式圆形压力表（白表盘 + 镀铬表圈 + 红指针！）+ 拨动开关
    pushCyl(cbEntries, 'solid', 0.030, 0.030, 0.014, 14, -0.152, emY + 0.258, emZ, steel, [0, 0, Math.PI * 0.5]);
    pushCyl(cbEntries, 'solid', 0.024, 0.024, 0.016, 14, -0.155, emY + 0.258, emZ, 0xffffff, [0, 0, Math.PI * 0.5]);
    pushBox(cbEntries, 'solid', 0.005, 0.020, 0.004, -0.164, emY + 0.262, emZ + 0.004, 0xd8212b, [0.45, 0, 0]);
    pushCyl(cbEntries, 'solid', 0.012, 0.012, 0.024, 10, -0.152, emY + 0.258, emZ - 0.088, matteBlack, [0, 0, Math.PI * 0.5]); // 蒸汽旋钮
    pushCyl(cbEntries, 'solid', 0.010, 0.010, 0.020, 10, -0.152, emY + 0.258, emZ + 0.088, brassC, [0, 0, Math.PI * 0.5]); // 萃取开关
    // 左侧弯管镀铬蒸汽打奶棒（TubeGeometry）+ 防烫胶套
    {
      const wandCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(-0.025, -0.04, -0.018),
        new THREE.Vector3(-0.048, -0.115, -0.028),
      ]);
      cbEntries.push({
        geo: new THREE.TubeGeometry(wandCurve, 8, 0.0055, 6, false),
        matKey: 'solid',
        pos: [-0.095, emY + 0.205, emZ - 0.092],
        color: steel,
        disposeSource: true,
      });
    }
    pushCyl(cbEntries, 'solid', 0.009, 0.009, 0.032, 8, -0.122, emY + 0.160, emZ - 0.110, matteBlack, [0.22, 0, -0.35]);
    // 顶面温杯镀铬护栏 + 叠放白瓷浓缩杯碟
    pushBox(cbEntries, 'solid', 0.20, 0.008, 0.008, 0.06, emY + 0.34, emZ - 0.13, steel);
    pushBox(cbEntries, 'solid', 0.20, 0.008, 0.008, 0.06, emY + 0.34, emZ + 0.13, steel);
    pushBox(cbEntries, 'solid', 0.008, 0.008, 0.26, 0.156, emY + 0.34, emZ, steel);
    for (const czOff of [-0.065, 0.055]) {
      pushCyl(cbEntries, 'solid', 0.034, 0.024, 0.046, 12, 0.04, emY + 0.335, emZ + czOff, cupWhite);
      pushCyl(cbEntries, 'solid', 0.042, 0.034, 0.008, 12, 0.04, emY + 0.312, emZ + czOff, cupWhite);
    }
    // 接水盘上正在萃取的拉花陶瓷拿铁杯（奶泡 + 咖啡棕心形！）
    pushCyl(cbEntries, 'solid', 0.034, 0.026, 0.062, 12, -0.10, emY + 0.076, emZ, 0x00b894);
    pushCyl(cbEntries, 'solid', 0.030, 0.030, 0.006, 12, -0.10, emY + 0.106, emZ, 0x9b663e);
    pushCyl(cbEntries, 'solid', 0.015, 0.015, 0.007, 10, -0.10, emY + 0.108, emZ, 0xfff8ed);

    // ===== B. 配套锥刀磨豆机（透明豆仓满载深焙咖啡豆 + 粉嘴） =====
    const grZ = 0.14;
    pushCyl(cbEntries, 'solid', 0.055, 0.065, 0.16, 12, 0.04, emY + 0.08, grZ, matteBlack);
    pushBox(cbEntries, 'solid', 0.06, 0.035, 0.045, -0.02, emY + 0.105, grZ, steel); // 出粉槽
    pushCyl(cbEntries, 'solid', 0.072, 0.042, 0.078, 12, 0.04, emY + 0.20, grZ, beanDark); // 深焙咖啡豆堆
    pushCyl(cbEntries, 'solid', 0.078, 0.078, 0.016, 12, 0.04, emY + 0.275, grZ, matteBlack); // 豆仓顶盖

    // ===== C. 古铜细嘴手冲壶（TubeGeometry 鹅颈壶嘴）+ V60 分享壶 =====
    const ktZ = 0.33;
    pushCyl(cbEntries, 'solid', 0.042, 0.058, 0.115, 14, 0.04, emY + 0.058, ktZ, copper);
    pushCyl(cbEntries, 'solid', 0.044, 0.044, 0.012, 12, 0.04, emY + 0.120, ktZ, copper);
    pushCyl(cbEntries, 'solid', 0.012, 0.012, 0.018, 8, 0.04, emY + 0.135, ktZ, wal);
    {
      const spoutCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.04, 0.02, 0),
        new THREE.Vector3(-0.085, 0.045, 0),
        new THREE.Vector3(-0.105, 0.105, 0),
        new THREE.Vector3(-0.125, 0.118, 0),
      ]);
      cbEntries.push({
        geo: new THREE.TubeGeometry(spoutCurve, 10, 0.0055, 6, false),
        matKey: 'solid',
        pos: [0.04, emY, ktZ],
        color: copper,
        disposeSource: true,
      });
    }
    pushCyl(cbEntries, 'solid', 0.034, 0.046, 0.082, 12, -0.10, emY + 0.042, ktZ - 0.03, 0x3f2416); // V60 咖啡液壶

    const [cbMesh] = createMergedMeshes(cbEntries, { solid: solidMaterial }, { namePrefix: 'Apt1802_CoffeeBarMesh' });
    cbMesh.userData.obstacle = true;
    furnCoffeeBarGroup.add(cbMesh);

    // 透明烟熏磨豆机豆仓外罩 + 咖啡机就绪绿灯 + 上方隔板暖白 LED 操作灯带（0 动态灯）
    const hopperGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.046, 0.115, 14, 1, true), decorAcrylicMat);
    hopperGlass.position.set(0.04, emY + 0.215, grZ);
    hopperGlass.userData.obstacle = false; // collision-allow-passthrough: espresso bean hopper glass
    hopperGlass.userData.skipAnimeOutline = true;
    furnCoffeeBarGroup.add(hopperGlass);

    const readyLed = new THREE.Mesh(
      new THREE.SphereGeometry(0.008, 8, 6),
      markShared(new THREE.MeshBasicMaterial({ color: 0x22e584 }))
    );
    readyLed.position.set(-0.156, emY + 0.285, emZ + 0.088);
    readyLed.userData.obstacle = false; // collision-allow-passthrough: espresso indicator led
    readyLed.userData.skipAnimeOutline = true;
    furnCoffeeBarGroup.add(readyLed);

    const shelfGlow = new THREE.Mesh(
      new THREE.BoxGeometry(0.032, 0.016, 0.82),
      markShared(new THREE.MeshBasicMaterial({ color: 0xffecc2 }))
    );
    shelfGlow.position.set(0.02, 1.638, 0);
    shelfGlow.userData.obstacle = false; // collision-allow-passthrough: coffee bar under-shelf led
    shelfGlow.userData.skipAnimeOutline = true;
    furnCoffeeBarGroup.add(shelfGlow);
  }
  // 咖啡角轻盈热气蒸汽 InstancedMesh（8 缕半透明柔和白雾，0 动态光源，冲煮后自动增强！）
  const COFFEE_STEAM_COUNT = 8;
  const coffeeSteamGeo = markShared(new THREE.SphereGeometry(0.018, 6, 5));
  const coffeeSteamMat = new THREE.MeshBasicMaterial({
    color: 0xfff8ee,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });
  const coffeeSteamMesh = new THREE.InstancedMesh(coffeeSteamGeo, coffeeSteamMat, COFFEE_STEAM_COUNT);
  coffeeSteamMesh.name = 'Apt1802_CoffeeBarSteam';
  coffeeSteamMesh.castShadow = false;
  coffeeSteamMesh.receiveShadow = false;
  coffeeSteamMesh.userData.obstacle = false; // collision-allow-passthrough: coffee steam wisp vfx
  coffeeSteamMesh.userData.walkable = false;
  coffeeSteamMesh.userData.skipAnimeOutline = true;
  coffeeSteamMesh.userData.skipPlanarReflection = true;
  furnCoffeeBarGroup.add(coffeeSteamMesh);

  interiorGroup.add(furnCoffeeBarGroup);
  const coffeeBarObstacle = {
    minX: coffeeBarPos[0] - 0.26,
    maxX: coffeeBarPos[0] + 0.26,
    minZ: coffeeBarPos[2] - 0.49,
    maxZ: coffeeBarPos[2] + 0.49,
    tag: 'furn_coffee_bar',
  };

  // 3) 书桌标准单屏创作者套组（未购置双屏电竞桌时默认显示，购置后无缝切换为完整双屏主机，零重叠零悬空！）
  const deskScreenMapTex = createDeskScreenTexture('city_map');
  const deskScreenStudioTex = createDeskScreenTexture('studio_music');
  const deskScreenMapMat = markShared(new THREE.MeshBasicMaterial({ map: deskScreenMapTex }));
  const deskScreenStudioMat = markShared(new THREE.MeshBasicMaterial({ map: deskScreenStudioTex }));

  const baseDeskMonitorGroup = new THREE.Group();
  baseDeskMonitorGroup.name = 'Apt1802_BaseCreatorMonitor';
  baseDeskMonitorGroup.position.set(cx + east - 0.44, y0 + 0.80, cz + 1.43);
  baseDeskMonitorGroup.visible = true;
  {
    const bmEntries = [];
    // 稳固落地铝合金 V 型底座 + 竖直升降支架 + 超窄边框 27 寸屏 + 挂屏护眼灯 + 极简键鼠
    pushBox(bmEntries, 'solid', 0.18, 0.012, 0.26, 0.14, 0.006, 0, 0x2a313c);
    pushBox(bmEntries, 'solid', 0.034, 0.37, 0.056, 0.18, 0.19, 0, 0x363e4c);
    pushBox(bmEntries, 'solid', 0.024, 0.35, 0.58, 0.13, 0.37, 0, 0x161b24);
    pushCyl(bmEntries, 'solid', 0.012, 0.012, 0.42, 10, 0.108, 0.558, 0, 0x262d38, [Math.PI / 2, 0, 0]); // 屏幕挂灯
    pushBox(bmEntries, 'solid', 0.13, 0.018, 0.36, -0.17, 0.017, -0.05, 0x202632);
    pushBox(bmEntries, 'solid', 0.105, 0.010, 0.33, -0.17, 0.028, -0.05, 0xeae5db);
    bmEntries.push({ geo: new RoundedBoxGeometry(0.10, 0.026, 0.062, 1, 0.012), matKey: 'solid', pos: [-0.17, 0.021, 0.20], color: 0x262e3c, disposeSource: true });
    const [bmMesh] = createMergedMeshes(bmEntries, { solid: solidMaterial }, { namePrefix: 'Apt1802_BaseMonitorBody' });
    bmMesh.userData.obstacle = false; // collision-allow-passthrough: desktop monitor on desk obstacle
    baseDeskMonitorGroup.add(bmMesh);

    const baseScr = new THREE.Mesh(new THREE.PlaneGeometry(0.54, 0.31), deskScreenMapMat);
    baseScr.position.set(0.115, 0.37, 0);
    baseScr.rotation.y = -Math.PI / 2;
    baseScr.userData.obstacle = false; // collision-allow-passthrough: monitor screen canvas
    baseScr.userData.skipAnimeOutline = true;
    baseDeskMonitorGroup.add(baseScr);

    const baseBarLed = new THREE.Mesh(
      new THREE.BoxGeometry(0.010, 0.008, 0.38),
      markShared(new THREE.MeshBasicMaterial({ color: 0xffecc4 }))
    );
    baseBarLed.position.set(0.102, 0.547, 0);
    baseBarLed.userData.obstacle = false; // collision-allow-passthrough: monitor light bar glow
    baseBarLed.userData.skipAnimeOutline = true;
    baseDeskMonitorGroup.add(baseBarLed);
  }
  interiorGroup.add(baseDeskMonitorGroup);

  // 4) 车库精工级双屏创作者/电竞工作站（夹桌双臂支架 + 双定制 UI 屏 + 玻璃海景房光效主机 + 机械键盘鼠标 + 监听音箱 + 耳机架，0 动态灯）
  const furnEsportsGroup = new THREE.Group();
  furnEsportsGroup.name = 'Apt1802_Furn_EsportsDesk';
  furnEsportsGroup.position.set(cx + east - 0.44, y0 + 0.80, cz + 1.43);
  furnEsportsGroup.visible = false;
  {
    const esEntries = [];
    const chassisBlk = 0x161b24;
    const aluDark = 0x28303e;
    const aluBright = 0xc8d2de;
    const spkWal = 0x6b452f;
    const brassSt = 0xd9b563;
    const monY = 0.39;
    const monX = 0.125;
    const monYaw = 0.16;

    // A. 夹桌式双臂液压显示器支架（牢牢夹紧桌后沿，双臂精确衔接至 VESA 背板，绝不悬空！）
    pushBox(esEntries, 'solid', 0.10, 0.056, 0.11, 0.26, 0.018, 0, aluDark); // C 型桌沿夹具
    pushCyl(esEntries, 'solid', 0.020, 0.022, 0.44, 12, 0.26, 0.24, 0, aluDark); // 主立柱
    pushCyl(esEntries, 'solid', 0.028, 0.028, 0.048, 12, 0.26, monY, 0, aluBright); // 双臂关节环
    // 左右精确几何支臂：从主立柱 (0.26, monY, 0) 无缝连接至 VESA 背板 (0.145, monY, ±0.255)
    pushBox(esEntries, 'solid', 0.28, 0.026, 0.028, 0.2025, monY, -0.1275, aluDark, [0, -1.147, 0]);
    pushBox(esEntries, 'solid', 0.28, 0.026, 0.028, 0.2025, monY, 0.1275, aluDark, [0, 1.147, 0]);
    pushBox(esEntries, 'solid', 0.024, 0.092, 0.092, 0.145, monY, -0.255, aluDark, [0, monYaw, 0]);
    pushBox(esEntries, 'solid', 0.024, 0.092, 0.092, 0.145, monY, 0.255, aluDark, [0, -monYaw, 0]);

    // B. 双超窄边框弧度摆放显示器 + 顶部铝合金屏幕挂灯（下方留足 22cm 空间兼容车模/黑胶机，上方避开东墙挂画！）
    pushBox(esEntries, 'solid', 0.024, 0.34, 0.51, monX, monY, -0.255, chassisBlk, [0, monYaw, 0]);
    pushBox(esEntries, 'solid', 0.024, 0.34, 0.51, monX, monY, 0.255, chassisBlk, [0, -monYaw, 0]);
    // 屏幕顶部暖光挂灯管（精确贴合左主屏法线偏移）
    const lbNx = -Math.cos(monYaw);
    const lbNz = Math.sin(monYaw);
    pushCyl(esEntries, 'solid', 0.012, 0.012, 0.38, 10, monX + 0.020 * lbNx, monY + 0.184, -0.255 + 0.020 * lbNz, aluDark, [Math.PI / 2, monYaw, 0]);
    pushBox(esEntries, 'solid', 0.055, 0.028, 0.042, monX, monY + 0.178, -0.255, chassisBlk, [0, monYaw, 0]);

    // C. 侧透钢化玻璃海景房电竞主机（z = -0.74，前格栅面朝 -X 展示 3 枚发光进气扇，玻璃侧窗朝 +Z 展示内部显卡与内存！）
    const pcX = 0.03;
    const pcZ = -0.74;
    // 4 枚金属防震机箱脚
    for (const fx of [-0.15, 0.15]) {
      for (const fz of [-0.075, 0.075]) {
        pushCyl(esEntries, 'solid', 0.016, 0.018, 0.018, 8, pcX + fx, 0.009, pcZ + fz, aluBright);
      }
    }
    // 机箱结构框架（保留 +Z 侧窗完全镂空透视内部硬件！）
    pushBox(esEntries, 'solid', 0.40, 0.028, 0.21, pcX, 0.436, pcZ, chassisBlk); // 顶板
    pushBox(esEntries, 'solid', 0.40, 0.095, 0.21, pcX, 0.065, pcZ, chassisBlk); // 电源仓底罩
    pushBox(esEntries, 'solid', 0.40, 0.36, 0.024, pcX, 0.27, pcZ - 0.093, aluDark); // 主板安装背板（-Z）
    pushBox(esEntries, 'solid', 0.026, 0.36, 0.21, pcX + 0.187, 0.27, pcZ, chassisBlk); // 后置 I/O 板（+X）
    // 前置网孔进气面板（-X 面）上下框与细栅条
    for (const fz of [-0.094, 0.094]) {
      pushBox(esEntries, 'solid', 0.024, 0.42, 0.022, pcX - 0.188, 0.23, pcZ + fz, chassisBlk);
    }
    for (let s = 0; s < 5; s++) {
      pushBox(esEntries, 'solid', 0.010, 0.010, 0.17, pcX - 0.194, 0.12 + s * 0.072, pcZ, aluDark);
    }
    // 机箱内部精工硬件（透过 +Z 玻璃侧窗清晰可见！）
    pushBox(esEntries, 'solid', 0.24, 0.26, 0.016, pcX + 0.02, 0.28, pcZ - 0.070, 0x1b2230); // 主板 PCB
    pushBox(esEntries, 'solid', 0.26, 0.044, 0.115, pcX + 0.01, 0.185, pcZ - 0.005, 0x2f3848); // 双风扇独立显卡 GPU 散热罩
    pushBox(esEntries, 'solid', 0.068, 0.068, 0.048, pcX + 0.04, 0.31, pcZ - 0.042, chassisBlk); // CPU 水冷头

    // D. 客制化撞色机械键盘 + 无线人体工学鼠标（坐落于深灰桌垫上 y = 0.008m，彻底避让右侧黑胶机）
    const kbX = -0.18;
    const kbZ = -0.06;
    pushBox(esEntries, 'solid', 0.145, 0.020, 0.37, kbX, 0.018, kbZ, aluDark, [0, 0, 0.06]); // 阳极氧化铝斜壳（后高前低向玩家微倾）
    // 独立分区键帽（主字母区奶油灰 + Esc 荧光青柠 + Enter 珊瑚红 + 空格键 + 方向键！）
    pushBox(esEntries, 'solid', 0.088, 0.010, 0.245, kbX - 0.005, 0.031, kbZ - 0.032, 0xe8e4db, [0, 0, 0.06]);
    pushBox(esEntries, 'solid', 0.020, 0.011, 0.022, kbX + 0.044, 0.035, kbZ - 0.156, 0xccf73a, [0, 0, 0.06]); // Esc
    pushBox(esEntries, 'solid', 0.022, 0.011, 0.038, kbX - 0.006, 0.032, kbZ + 0.084, 0xff5c4d, [0, 0, 0.06]); // Enter
    pushBox(esEntries, 'solid', 0.018, 0.011, 0.110, kbX - 0.048, 0.028, kbZ - 0.025, 0xd8dfe8, [0, 0, 0.06]); // Spacebar
    pushBox(esEntries, 'solid', 0.036, 0.010, 0.060, kbX - 0.035, 0.030, kbZ + 0.135, 0x3b485c, [0, 0, 0.06]); // 方向键簇
    // 无线流线型鼠标
    esEntries.push({
      geo: new RoundedBoxGeometry(0.115, 0.032, 0.066, 1, 0.015),
      matKey: 'solid',
      pos: [-0.18, 0.024, 0.20],
      color: chassisBlk,
      disposeSource: true,
    });

    // E. 一对胡桃木×哑黑监听级桌面书架音箱（法线与偏航角严格同步，错落摆于双屏外侧下方，零穿模！）
    for (const [sz, yaw] of [
      [-0.54, 0.18],
      [0.58, -0.18],
    ]) {
      const spkX = 0.19;
      const nx = -Math.cos(yaw);
      const nz = Math.sin(yaw);
      pushBox(esEntries, 'solid', 0.135, 0.205, 0.128, spkX, 0.1025, sz, spkWal, [0, yaw, 0]);
      pushBox(esEntries, 'solid', 0.016, 0.185, 0.108, spkX + 0.065 * nx, 0.1025, sz + 0.065 * nz, chassisBlk, [0, yaw, 0]);
      pushCyl(esEntries, 'solid', 0.038, 0.030, 0.014, 14, spkX + 0.073 * nx, 0.074, sz + 0.073 * nz, 0xc88844, [Math.PI / 2, -Math.PI / 2 + yaw, 0]); // 铜盆中低音单元
      pushCyl(esEntries, 'solid', 0.016, 0.016, 0.014, 12, spkX + 0.073 * nx, 0.152, sz + 0.073 * nz, aluBright, [Math.PI / 2, -Math.PI / 2 + yaw, 0]); // 高音球顶
    }

    // F. 拉丝黄铜耳机架 + 包耳式头戴监听耳机（z = +0.75）
    const hpX = -0.06;
    const hpZ = 0.75;
    pushCyl(esEntries, 'solid', 0.056, 0.060, 0.014, 14, hpX, 0.007, hpZ, chassisBlk);
    pushCyl(esEntries, 'solid', 0.008, 0.008, 0.26, 10, hpX, 0.14, hpZ, brassSt);
    pushBox(esEntries, 'solid', 0.064, 0.012, 0.040, hpX, 0.272, hpZ, brassSt);
    // 头戴耳机弧形头梁 + 双侧耳罩
    esEntries.push({
      geo: new THREE.TorusGeometry(0.075, 0.012, 8, 16, Math.PI),
      matKey: 'solid',
      pos: [hpX, 0.205, hpZ],
      rot: [0, Math.PI * 0.5, 0],
      color: chassisBlk,
      disposeSource: true,
    });
    for (const side of [-1, 1]) {
      pushCyl(esEntries, 'solid', 0.038, 0.036, 0.034, 12, hpX, 0.165, hpZ + side * 0.068, aluDark, [Math.PI / 2, 0, 0]);
      pushCyl(esEntries, 'solid', 0.034, 0.034, 0.014, 12, hpX, 0.165, hpZ + side * 0.052, 0x3b4452, [Math.PI / 2, 0, 0]);
    }

    const [esMesh] = createMergedMeshes(esEntries, { solid: solidMaterial }, { namePrefix: 'Apt1802_EsportsRig' });
    esMesh.userData.obstacle = false; // collision-allow-passthrough: desktop battlestation props on desk obstacle
    furnEsportsGroup.add(esMesh);

    // 双自发光定制 UI 显示屏（严格沿显示屏法线前移 3.5mm，完全居中零偏移、keepCanvas: true，0 Emoji）
    const scrOffset = 0.0155;
    const scr1 = new THREE.Mesh(new THREE.PlaneGeometry(0.485, 0.305), deskScreenMapMat);
    scr1.name = 'Apt1802_EsportsScreenLeft';
    scr1.position.set(monX - scrOffset * Math.cos(monYaw), monY, -0.255 + scrOffset * Math.sin(monYaw));
    scr1.rotation.y = -Math.PI / 2 + monYaw;
    scr1.userData.obstacle = false; // collision-allow-passthrough: monitor screen
    scr1.userData.skipAnimeOutline = true;

    const scr2 = new THREE.Mesh(new THREE.PlaneGeometry(0.485, 0.305), deskScreenStudioMat);
    scr2.name = 'Apt1802_EsportsScreenRight';
    scr2.position.set(monX - scrOffset * Math.cos(monYaw), monY, 0.255 - scrOffset * Math.sin(monYaw));
    scr2.rotation.y = -Math.PI / 2 - monYaw;
    scr2.userData.obstacle = false; // collision-allow-passthrough: monitor screen
    scr2.userData.skipAnimeOutline = true;
    furnEsportsGroup.add(scr1, scr2);

    // 机箱侧透钢化玻璃窗（+Z 面）+ 内部发光显卡灯条 / 4 根 RGB 内存 / CPU 冷头光环 / 3 枚前置发光风扇环 + 屏幕挂灯发光条 + 键盘氛围光边
    const pcGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.35, 0.31), decorAcrylicMat);
    pcGlass.position.set(pcX, 0.27, pcZ + 0.105);
    pcGlass.userData.obstacle = false; // collision-allow-passthrough: pc case tempered glass side panel
    pcGlass.userData.skipAnimeOutline = true;
    furnEsportsGroup.add(pcGlass);

    const glowCyanMat = markShared(new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
    const glowLimeMat = markShared(new THREE.MeshBasicMaterial({ color: 0xccf73a }));
    const glowWarmMat = markShared(new THREE.MeshBasicMaterial({ color: 0xffecc4 }));
    const glowEntries = [];
    // 前置 3 枚发光进气风扇光环（-X 面）
    for (let f = 0; f < 3; f++) {
      glowEntries.push({
        geo: new THREE.TorusGeometry(0.044, 0.006, 6, 16),
        matKey: f === 1 ? 'lime' : 'cyan',
        pos: [pcX - 0.196, 0.155 + f * 0.105, pcZ],
        rot: [0, Math.PI / 2, 0],
        disposeSource: true,
      });
    }
    // 机箱内 CPU 冷头光环 + 显卡侧面青柠灯条 + 4 根竖直内存灯条
    glowEntries.push({
      geo: new THREE.TorusGeometry(0.022, 0.005, 6, 14),
      matKey: 'cyan',
      pos: [pcX + 0.04, 0.31, pcZ - 0.016],
      disposeSource: true,
    });
    pushBox(glowEntries, 'lime', 0.22, 0.010, 0.010, pcX + 0.01, 0.198, pcZ + 0.056);
    for (let r = 0; r < 4; r++) {
      pushBox(glowEntries, r % 2 === 0 ? 'lime' : 'cyan', 0.007, 0.095, 0.008, pcX - 0.025 - r * 0.014, 0.31, pcZ - 0.048);
    }
    // 屏幕挂灯暖光灯条 + 机械键盘底沿青色光条 + 鼠标滚轮微光
    pushBox(glowEntries, 'warm', 0.010, 0.008, 0.35, monX + 0.022 * lbNx, monY + 0.172, -0.255 + 0.022 * lbNz, null, [0, monYaw, 0]);
    pushBox(glowEntries, 'cyan', 0.008, 0.006, 0.36, kbX - 0.072, 0.012, kbZ);
    pushBox(glowEntries, 'lime', 0.020, 0.008, 0.008, -0.145, 0.039, 0.20);

    const glowMeshes = createMergedMeshes(
      glowEntries,
      { cyan: glowCyanMat, lime: glowLimeMat, warm: glowWarmMat },
      { namePrefix: 'Apt1802_EsportsGlow' }
    );
    for (const gm of glowMeshes) {
      gm.userData.obstacle = false; // collision-allow-passthrough: battlestation led accents
      gm.userData.skipAnimeOutline = true;
      furnEsportsGroup.add(gm);
    }
  }
  interiorGroup.add(furnEsportsGroup);

  const ownedFurnitureSet = new Set();
  let lastOwnedFurnitureSig = '';
  function setOwnedFurniture(ownedIds = []) {
    const nextList = [];
    if (ownedIds instanceof Set) {
      for (const id of ownedIds) nextList.push(String(id));
    } else if (Array.isArray(ownedIds)) {
      for (const id of ownedIds) nextList.push(String(id));
    }
    const uniqueSorted = Array.from(new Set(nextList)).sort();
    const sig = uniqueSorted.join('|');
    if (sig === lastOwnedFurnitureSig) {
      return uniqueSorted;
    }
    lastOwnedFurnitureSig = sig;
    ownedFurnitureSet.clear();
    for (let i = 0; i < uniqueSorted.length; i++) ownedFurnitureSet.add(uniqueSorted[i]);
    const hasCarWall = ownedFurnitureSet.has('furn_car_model_wall');
    const hasTrophy = ownedFurnitureSet.has('furn_trophy_cabinet');
    const hasPhotoWall = ownedFurnitureSet.has('furn_photo_wall');
    const hasBeanbag = ownedFurnitureSet.has('furn_beanbag');
    const hasCoffee = ownedFurnitureSet.has('furn_coffee_bar');
    const hasEsports = ownedFurnitureSet.has('furn_esports_desk');

    carWallGroup.visible = hasCarWall;
    trophyGroup.visible = hasTrophy;
    photoWallGroup.visible = hasPhotoWall;
    furnBeanbagGroup.visible = hasBeanbag;
    furnCoffeeBarGroup.visible = hasCoffee;
    furnEsportsGroup.visible = hasEsports;
    baseDeskMonitorGroup.visible = !hasEsports;

    syncDynamicObstacle(carWallObstacle, hasCarWall);
    syncDynamicObstacle(trophyObstacle, hasTrophy);
    syncDynamicObstacle(beanbagObstacle, hasBeanbag);
    syncDynamicObstacle(coffeeBarObstacle, hasCoffee);

    if (interiorGroup.visible) {
      if (hasCarWall && carWallDirty) {
        carWallDirty = false;
        rebuildCarWallModels();
      }
      if (hasTrophy && trophyDirty) {
        trophyDirty = false;
        rebuildTrophyCabinetItems();
      }
    }
    return uniqueSorted;
  }

  function applyCustomization(state = {}) {
    if (!state || typeof state !== 'object') return;
    if (state.themeId) setTheme(state.themeId);
    if (state.aquariumTier !== undefined) setAquariumTier(state.aquariumTier);
    if (Array.isArray(state.ownedFurniture)) setOwnedFurniture(state.ownedFurniture);
    if (Array.isArray(state.ownedVehicles)) setOwnedVehicles(state.ownedVehicles);
    if (Array.isArray(state.savedPhotos)) setSavedPhotos(state.savedPhotos);
    if (state.trophyStats && typeof state.trophyStats === 'object') setTrophyStats(state.trophyStats);
    if (Array.isArray(state.aquariumFish)) syncAquariumFish(state.aquariumFish);
  }

  const entrySpawnPos = point(doorX - 0.16, north + 1.0);

  // ---------- 1802 室家具交互点与实打实生活增益（含冠军冰箱 120s 冷却防刷修复，0 动态灯） ----------
  const coffeeBarInteractPos = new THREE.Vector3(coffeeBarPos[0] - 0.68, y0, coffeeBarPos[2]);
  const sofaInteractPos = point(sofaX, sofaZ + 0.63);
  const pcDeskInteractPos = point(east - 1.62, deskZ);
  const fridgeInteractPos = new THREE.Vector3(fridgePos[0] + 0.68, y0, fridgePos[2]);

  const COFFEE_COOLDOWN_MS = 60_000;
  const FRIDGE_COOLDOWN_MS = 120_000;
  const FRIDGE_CD_STORAGE_KEY = 'lz_1802_fridge_cd_v1';
  let coffeeCooldownUntil = 0;
  let coffeeSteamBoostTimer = 0;
  let fridgeCooldownUntil = (() => {
    try {
      const saved = Number(globalThis.localStorage?.getItem(FRIDGE_CD_STORAGE_KEY) || 0);
      return Number.isFinite(saved) && saved > Date.now() ? saved : 0;
    } catch {
      return 0;
    }
  })();
  let activeFurnitureBuff = {
    id: '',
    speedMult: 1,
    luckMult: 1,
    expiresAt: 0,
    label: '',
  };

  function setFurnitureBuff({ id, speedMult = 1, luckMult = 1, durationSec = 300, label = '' }) {
    activeFurnitureBuff = {
      id: String(id || ''),
      speedMult: Math.max(1, Number(speedMult) || 1),
      luckMult: Math.max(1, Number(luckMult) || 1),
      expiresAt: Date.now() + Math.max(10, Number(durationSec) || 300) * 1000,
      label: String(label || ''),
    };
  }

  function getFurnitureBuffState() {
    const now = Date.now();
    if (!activeFurnitureBuff.id || activeFurnitureBuff.expiresAt <= now) {
      return { id: '', speedMult: 1, luckMult: 1, remainingSec: 0, label: '' };
    }
    return {
      id: activeFurnitureBuff.id,
      speedMult: activeFurnitureBuff.speedMult,
      luckMult: activeFurnitureBuff.luckMult,
      remainingSec: Math.max(0, Math.ceil((activeFurnitureBuff.expiresAt - now) / 1000)),
      label: activeFurnitureBuff.label,
    };
  }

  function brewCoffee() {
    if (!furnCoffeeBarGroup.visible) {
      return {
        ok: false,
        needsPurchase: true,
        cooldownRemainingSec: 0,
        message: '尚未购置「手冲意式咖啡角」，前往安居中心精装家具即可解锁！',
      };
    }
    const now = Date.now();
    if (now < coffeeCooldownUntil) {
      const rem = Math.max(1, Math.ceil((coffeeCooldownUntil - now) / 1000));
      return {
        ok: false,
        cooldownRemainingSec: rem,
        message: `意式咖啡机正在预热回压，请 ${rem} 秒后再冲煮下一杯！`,
      };
    }
    coffeeCooldownUntil = now + COFFEE_COOLDOWN_MS;
    coffeeSteamBoostTimer = 18;
    const buff = {
      id: 'apt1802_coffee',
      speedMult: 1.08,
      luckMult: 1.06,
      durationSec: 300,
      label: '1802 现萃手冲 · 移速+8% 幸运+6%',
    };
    setFurnitureBuff(buff);
    return {
      ok: true,
      cooldownRemainingSec: Math.round(COFFEE_COOLDOWN_MS / 1000),
      buff,
      message: '现萃一杯双份浓缩拿铁！醇香蒸汽升腾，获得 5 分钟移速 +8% / 幸运 +6% 状态！',
    };
  }

  function sitOnSofa() {
    const buff = {
      id: 'apt1802_sofa',
      speedMult: 1.03,
      luckMult: 1.04,
      durationSec: 240,
      label: '1802 临江小憩 · 幸运+4%',
    };
    if (getFurnitureBuffState().remainingSec <= 0) {
      setFurnitureBuff(buff);
    }
    return {
      ok: true,
      seatPos: point(sofaX, sofaZ + 0.14),
      seatY: y0 + 0.48,
      seatYaw: 0,
      lookTarget: [cx + 0.84, y0 + 0.92, cz + south],
      buff: getFurnitureBuffState(),
      message: '窝进 1802 亚麻软沙发舒展歇息，窗外柳江与游船尽收眼底！',
    };
  }

  function restOnBed() {
    const buff = {
      id: 'apt1802_rest',
      speedMult: 1.06,
      luckMult: 1.06,
      durationSec: 300,
      label: '高空舒眠充能 · 移速+6% 幸运+6%',
    };
    setFurnitureBuff(buff);
    return {
      ok: true,
      restPos: point(-3.94, -1.64),
      canToggleNight: true,
      buff,
      message: '在 1802 卧室江景大床美美充能！精力全满，获得 5 分钟移速 +6% / 幸运 +6%！',
    };
  }

  function interactCreatorPc() {
    const hasEsports = Boolean(furnEsportsGroup.visible);
    return {
      ok: true,
      hasEsportsRig: hasEsports,
      actions: ['leaderboard', 'lofi'],
      message: hasEsports
        ? '双屏创作者电竞主机已唤醒 · 随时直达全城榜单与 Lo-Fi 混音台！'
        : '1802 创作者桌面电脑已唤醒 · 可随时查看全城榜单与城市动态！',
    };
  }

  const FRIDGE_SNACKS = [
    '冰镇柳州酸嘢',
    '冻杨梅冰沙',
    '桂花冰酿绿豆沙',
    '冷萃青柠螺蛳风味汽水',
  ];
  let fridgeSnackCursor = 0;

  function claimFridgeSnack() {
    if (!decorFridgeGroup.visible) {
      return {
        ok: false,
        needsPurchase: true,
        cooldownRemainingSec: 0,
        message: '尚未解锁《柳江冲冲冲》双门冠军冰箱！',
      };
    }
    const now = Date.now();
    if (now < fridgeCooldownUntil) {
      const rem = Math.max(1, Math.ceil((fridgeCooldownUntil - now) / 1000));
      return {
        ok: false,
        cooldownRemainingSec: rem,
        message: `冠军冰柜正在速冻补货，请 ${rem} 秒后再来取用冷饮！`,
      };
    }
    fridgeCooldownUntil = now + FRIDGE_COOLDOWN_MS;
    try {
      globalThis.localStorage?.setItem(FRIDGE_CD_STORAGE_KEY, String(fridgeCooldownUntil));
    } catch {
      /* ignore */
    }
    const snackName = FRIDGE_SNACKS[fridgeSnackCursor % FRIDGE_SNACKS.length];
    fridgeSnackCursor++;
    const buff = {
      id: 'apt1802_fridge_snack',
      speedMult: 1.06,
      luckMult: 1.05,
      durationSec: 300,
      label: `冠军冰饮 · ${snackName} (+6%速/+5%运)`,
    };
    setFurnitureBuff(buff);
    return {
      ok: true,
      snackName,
      cooldownRemainingSec: Math.round(FRIDGE_COOLDOWN_MS / 1000),
      buff,
      message: `从冠军冰箱取出「${snackName}」，冰爽解暑！获得 5 分钟移速 +6% / 幸运 +5%！`,
    };
  }

  let aquariumTime = 0;
  const _aqDummy = new THREE.Object3D();

  function shortestAngleDiff(from, to) {
    let d = ((to - from + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (d < -Math.PI) d += Math.PI * 2;
    return d;
  }

  function updateInterior(dt) {
    const safeDt = Math.min(0.1, Math.max(0.001, Number(dt) || 0.016));
    aquariumTime += safeDt;
    if (!interiorGroup.visible) return;

    // 0) 咖啡角热气蒸汽动画（冲煮后 18s 浓郁蒸汽，平时保持细腻热气，0 动态光源）
    if (furnCoffeeBarGroup.visible) {
      if (coffeeSteamBoostTimer > 0) {
        coffeeSteamBoostTimer = Math.max(0, coffeeSteamBoostTimer - safeDt);
      }
      const boost = coffeeSteamBoostTimer > 0 ? 1.0 : 0.0;
      coffeeSteamMat.opacity = 0.24 + boost * 0.30;
      for (let i = 0; i < COFFEE_STEAM_COUNT; i++) {
        const rate = (0.42 + (i % 4) * 0.09) * (1 + boost * 0.55);
        const frac = (aquariumTime * rate + i * 0.145) % 1;
        const sx = -0.10 + Math.sin(aquariumTime * 2.4 + i * 1.9) * (0.016 + frac * 0.022);
        const sy = 1.05 + frac * (0.19 + boost * 0.12);
        const sz = -0.18 + Math.cos(aquariumTime * 2.1 + i * 1.4) * (0.014 + frac * 0.018);
        const sc = (0.45 + Math.sin(frac * Math.PI) * (0.85 + boost * 0.55)) * (1 - frac * 0.28);
        _aqDummy.position.set(sx, sy, sz);
        _aqDummy.rotation.set(0, aquariumTime + i, 0);
        _aqDummy.scale.setScalar(Math.max(0.05, sc));
        _aqDummy.updateMatrix();
        coffeeSteamMesh.setMatrixAt(i, _aqDummy.matrix);
      }
      coffeeSteamMesh.instanceMatrix.needsUpdate = true;
    }

    // 1) 水草群随水流轻柔摇曳 + 漂浮水芙蓉柔和浮沉
    for (let i = 0; i < aqSwayingPlants.length; i++) {
      const pl = aqSwayingPlants[i];
      pl.mesh.rotation.z = Math.sin(aquariumTime * 1.45 + pl.phase) * pl.amp + Math.sin(aquariumTime * 2.6 + pl.phase * 1.7) * pl.amp * 0.32;
      pl.mesh.rotation.x = Math.cos(aquariumTime * 1.1 + pl.phase) * pl.amp * 0.45;
    }
    aqFloatingPlantsMesh.position.y = curAquariumGlassTopY - 0.032 + Math.sin(aquariumTime * 1.65) * 0.004;
    aqFloatingPlantsMesh.rotation.z = Math.sin(aquariumTime * 0.95) * 0.012;

    // 2) 水面波光纹理缓流 & 水下焦散光带轻盈飘动
    aqSurfaceTex.offset.x = (aquariumTime * 0.045) % 1;
    aqSurfaceTex.offset.y = Math.sin(aquariumTime * 0.35) * 0.08;
    const preset = AQUARIUM_LIGHT_PRESETS[aqLightPresetIdx];
    aqCausticMat.opacity = preset.causticOpacity * (0.86 + 0.16 * Math.sin(aquariumTime * 1.8));
    for (let i = 0; i < aqCausticRays.length; i++) {
      const r = aqCausticRays[i];
      r.mesh.position.x = (r.baseX + Math.sin(aquariumTime * 0.72 + r.phase) * 0.042) * curAquariumScaleX;
      r.mesh.rotation.z = r.baseRotZ + Math.cos(aquariumTime * 0.64 + r.phase) * 0.055;
    }

    // 3) 32 颗晶莹微泡（左侧水流微泡 + 右侧 ADA CO2 细化器超细雾化气泡流，高度自适应全部 4 档缸型！）
    const bubbleRiseSpan = Math.max(0.54, curAquariumGlassTopY - 0.90);
    for (let i = 0; i < BUBBLE_COUNT; i++) {
      const isCo2Stream = i % 3 !== 0; // 2/3 来自右侧 CO2 陶瓷细化器雾化流，1/3 来自左侧水草光合氧泡
      const colX = (isCo2Stream ? 0.742 : -0.68) * curAquariumScaleX;
      const rate = (isCo2Stream ? 0.28 : 0.19) + (i % 5) * 0.042;
      const frac = (aquariumTime * rate + i * 0.123) % 1;
      const sway = isCo2Stream ? 0.018 : 0.034;
      const bx = colX + Math.sin(aquariumTime * 3.4 + i * 1.7) * sway + ((i % 3) - 1) * (isCo2Stream ? 0.011 : 0.022);
      const by = 0.87 + frac * bubbleRiseSpan;
      const bz = -0.105 + Math.cos(aquariumTime * 2.5 + i * 1.1) * (isCo2Stream ? 0.016 : 0.024);
      const baseSc = isCo2Stream ? 0.42 + (i % 3) * 0.14 : 0.56 + (i % 4) * 0.18;
      const sc = baseSc * (0.65 + Math.sin(frac * Math.PI) * 0.60);
      _aqDummy.position.set(bx, by, bz);
      _aqDummy.rotation.set(0, 0, 0);
      _aqDummy.scale.setScalar(sc);
      _aqDummy.updateMatrix();
      aquariumBubbles.setMatrixAt(i, _aqDummy.matrix);
    }
    aquariumBubbles.instanceMatrix.needsUpdate = true;

    // 4) 投喂黄金鱼食颗粒浮沉动画
    if (activePelletCount > 0) {
      let alive = 0;
      for (let i = 0; i < MAX_PELLETS; i++) {
        const p = foodPellets[i];
        if (!p.active) {
          _aqDummy.position.set(0, -10, 0);
          _aqDummy.scale.setScalar(0.0001);
          _aqDummy.updateMatrix();
          aquariumPelletsMesh.setMatrixAt(i, _aqDummy.matrix);
          continue;
        }
        p.age += safeDt;
        if (p.age >= p.life) {
          p.active = false;
          _aqDummy.position.set(0, -10, 0);
          _aqDummy.scale.setScalar(0.0001);
          _aqDummy.updateMatrix();
          aquariumPelletsMesh.setMatrixAt(i, _aqDummy.matrix);
          continue;
        }
        alive++;
        const pelletSurfY = curAquariumGlassTopY - 0.046;
        if (p.age < p.sinkDelay) {
          p.y = pelletSurfY + Math.sin(aquariumTime * 5.2 + p.driftPhase) * 0.008;
        } else {
          p.y = Math.max(0.84, p.y - safeDt * 0.052);
          p.x = THREE.MathUtils.clamp(p.x + Math.sin(aquariumTime * 1.9 + p.driftPhase) * safeDt * 0.025, -aqSwimHalfX, aqSwimHalfX);
        }
        const fadeOut = p.age > p.life - 0.6 ? Math.max(0.05, (p.life - p.age) / 0.6) : 1;
        _aqDummy.position.set(p.x, p.y, p.z);
        _aqDummy.rotation.set(0, aquariumTime * 2 + i, 0);
        _aqDummy.scale.setScalar(fadeOut);
        _aqDummy.updateMatrix();
        aquariumPelletsMesh.setMatrixAt(i, _aqDummy.matrix);
      }
      activePelletCount = alive;
      aquariumPelletsMesh.visible = alive > 0;
      aquariumPelletsMesh.instanceMatrix.needsUpdate = true;
    }

    // 5) 最多 8 条精雕 3D 活体鱼自然 3D 转向/避碰/追食游动 AI（零每帧分配）
    const fishCount = activeFishAgents.length;
    for (let i = 0; i < fishCount; i++) {
      const ag = activeFishAgents[i];
      const isBottom = ag.artType === 'snail';

      // 检查是否有可追食的鱼食颗粒
      let chasePellet = null;
      if (activePelletCount > 0 && !isBottom && ag.resolved.rarity !== 'curio') {
        let bestDistSq = Infinity;
        for (let pi = 0; pi < MAX_PELLETS; pi++) {
          const p = foodPellets[pi];
          if (!p.active) continue;
          const dx = p.x - ag.pos.x;
          const dy = p.y - ag.pos.y;
          const dz = p.z - ag.pos.z;
          const dSq = dx * dx + dy * dy + dz * dz;
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            chasePellet = p;
          }
        }
        if (chasePellet && bestDistSq < 0.0085) {
          // 吃到鱼食！颗粒消失，鱼保持兴奋微颤片刻
          chasePellet.active = false;
          ag.excitement = 1.0;
          ag.retargetTimer = 0;
          chasePellet = null;
        }
      }

      swimStep(activeFishAgents, i, safeDt, chasePellet, aqSwimHalfX, 0.905, aqSwimMaxY);

      // 鱼头沿着速度的切线转向，保留转弯时的自然倾斜。
      const horizSpeed = Math.hypot(ag.vel.x, ag.vel.z);
      const targetYaw = horizSpeed > 0.008 ? Math.atan2(-ag.vel.z, ag.vel.x) : ag.yaw;
      const yawDiff = shortestAngleDiff(ag.yaw, targetYaw);
      const yawStep = yawDiff * Math.min(1, safeDt * (chasePellet ? 7.5 : 4.2));
      ag.yaw += yawStep;

      const targetPitch = isBottom
        ? 0
        : THREE.MathUtils.clamp(Math.atan2(ag.vel.y, Math.max(0.06, horizSpeed)), -0.32, 0.34);
      ag.pitch += (targetPitch - ag.pitch) * Math.min(1, safeDt * 5.0);

      // 转弯时鱼背自然向弯心微倾
      const targetRoll = isBottom ? 0 : THREE.MathUtils.clamp(-yawDiff * 0.32, -0.24, 0.24);
      ag.roll += (targetRoll - ag.roll) * Math.min(1, safeDt * 4.5);

      ag.actor.group.position.copy(ag.pos);
      if (ag.resolved.rarity === 'curio') {
        // 盲盒若放入缸中则轻盈悬浮旋转展示正面
        ag.actor.group.rotation.set(0, Math.sin(aquariumTime * 0.9 + i) * 0.35, 0);
      } else {
        ag.actor.group.rotation.set(ag.roll, ag.yaw, ag.pitch);
      }

      const normSwim = THREE.MathUtils.clamp(ag.vel.length() / Math.max(0.05, ag.cruiseSpeed), 0.45, 2.2);
      ag.actor.update(safeDt, {
        swimSpeed: normSwim,
        excited: ag.excitement,
        flop: 0,
      });
    }
  }

  // 碰撞契约：显式标记全部室内实心结构与家具 obstacle = true，非实心玻璃/地板/灯罩/鱼群 obstacle = false
  interiorGroup.traverse((o) => {
    if (typeof o.userData.obstacle !== 'boolean') {
      o.userData.obstacle = false;
    }
    if (typeof o.userData.walkable !== 'boolean') {
      o.userData.walkable = false;
    }
  });
  if (wallShell) wallShell.userData.obstacle = true;
  shell.userData.obstacle = true;
  slider.userData.obstacle = true;
  floor.userData.walkable = true;
  floor.userData.obstacle = false;
  aquariumCabinetMesh.userData.obstacle = true;
  aquariumGroup.visible = true;

  let rainIntensity = 0;
  let lastInteriorNight = 0;
  const _dayFillCol = new THREE.Color();
  const _nightFillCol = new THREE.Color();
  function syncIndoorLights() {
    const n = lastInteriorNight;
    indoorFillUniforms.uIndoorNight.value = n;
    const spec = HOME_THEME_SPECS[currentThemeId] || HOME_THEME_SPECS.native_oak;
    // 0 动态光源建筑级柔和补光：按主题色温与昼夜自动抬升整体亮度，确保白昼通透、夜间（20:50-23:00）温暖明亮绝不发黑
    _dayFillCol.setHex(spec.fillColorDay);
    _nightFillCol.setHex(spec.fillColorNight);
    indoorFillUniforms.uIndoorFillColor.value.copy(_dayFillCol).lerp(_nightFillCol, n);
    indoorFillUniforms.uIndoorFillStrength.value = spec.fillDay + (spec.fillNight - spec.fillDay) * n;
    lampShadeMaterial.emissiveIntensity = 0.72 + 0.95 * n;
    print.material.emissiveIntensity = 0.36 + 0.44 * n;
    cardMaterial.emissiveIntensity = 0.78 + 0.22 * n;
    for (let i = 0; i < photoFrameSlots.length; i++) {
      photoFrameSlots[i].mat.emissiveIntensity = 0.36 + 0.44 * n;
    }
  }
  function flushDeferredInteriorRebuilds() {
    if (carWallDirty && carWallGroup.visible) {
      carWallDirty = false;
      rebuildCarWallModels();
    }
    if (trophyDirty && trophyGroup.visible) {
      trophyDirty = false;
      rebuildTrophyCabinetItems();
    }
    if (aquariumFishDirty) {
      rebuildAquariumFishActors();
    }
  }
  function applyInteriorVisibility(on) {
    interiorGroup.visible = Boolean(on);
    rain.visible = interiorGroup.visible && rainIntensity > 0.02;
    syncIndoorLights();
    if (interiorGroup.visible) {
      flushDeferredInteriorRebuilds();
      updateInterior(0.016);
    }
  }
  applyInteriorVisibility(false);
  return {
    interiorGroup,
    indoorLightsGroup,
    roomCenter: point(0, 0),
    roomBounds: {
      minX: cx + west + 0.39,
      maxX: cx + east - 0.39,
      minY: y0,
      maxY: y0 + ROOM_H - 0.25,
      minZ: cz + north + 0.4,
      maxZ: cz + south - 0.78,
      obstacles,
    },
    bedSpawnPos: point(-3.94, -1.64),
    bedSpawnYaw: 0.86,
    entrySpawnPos,
    entrySpawnYaw: 0.03,
    cardInteractPos: point(east - 0.13, idZ),
    doorFacePos: point(doorX, north + 0.19),
    wardrobeFacePos: point(west + 0.78, wardrobeZ),
    windowInteractPos: point(1.8, south - 0.84),
    windowViewPos: point(1.8, south - 0.82),
    windowLookTarget: [55, y0 - 26, 520],
    wardrobeInteractPos: point(west + 1.3, wardrobeZ),
    doorExitInteractPos: point(doorX, north + 0.76),
    doorExitPos: point(doorX, north + 0.76),
    aquariumPos,
    aquariumInteractPos,
    getAquariumViewCamera,
    feedAquariumFish,
    cycleAquariumLight,
    getAquariumLightPreset,
    bedroomDoorPos: point(partition, doorEnd - 0.1),
    toggleDoor,
    applyInteriorVisibility,
    setRainIntensity(value) {
      rainIntensity = THREE.MathUtils.clamp(value, 0, 1);
      indoorFillUniforms.uIndoorRain.value = rainIntensity;
      rainMaterial.opacity = 0.66 * rainIntensity;
      rain.visible = interiorGroup.visible && rainIntensity > 0.02;
    },
    setInteriorTimeOfDay(night) {
      lastInteriorNight = THREE.MathUtils.clamp(Number(night) || 0, 0, 1);
      syncIndoorLights();
    },
    setIdCardCanvas(canvas) {
      // 严禁把调用方缓存的 canvas 交给 releaseCanvasTextureBacking 清零！拷贝至内部独立画布并校验非空
      if (!canvas || !canvas.width || !canvas.height) return;
      // 拷贝整张图片，目标尺寸已经是物理像素。低画质不再二次缩放。
      const copyCanvas = createScaledCanvas2D(512, 320, { applyContextScale: false })?.canvas;
      let sourceCanvas = canvas;
      if (copyCanvas) {
        const cctx = copyCanvas.getContext('2d');
        if (cctx) {
          cctx.clearRect(0, 0, copyCanvas.width, copyCanvas.height);
          cctx.drawImage(canvas, 0, 0, copyCanvas.width, copyCanvas.height);
          sourceCanvas = copyCanvas;
        }
      }
      const tex = new THREE.CanvasTexture(sourceCanvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.minFilter = THREE.LinearFilter;
      tex.generateMipmaps = false;
      tex.needsUpdate = true;
      if (customIdCardTex) {
        customIdCardTex.dispose();
      }
      customIdCardTex = tex;
      cardMaterial.map = tex;
      cardMaterial.emissiveMap = tex;
      cardMaterial.emissive.setHex(0xffffff);
      cardMaterial.color.setHex(0xffffff);
      cardMaterial.needsUpdate = true;
      syncIndoorLights();
    },
    setOwnedDecor,
    updateDecor,
    syncAquariumFish,
    getAquariumFish,
    getAquariumActor: (i) => activeFishAgents[i]?.actor.group || null,
    setTheme,
    getTheme,
    setAquariumTier,
    getAquariumTier,
    getAquariumCapacity,
    setOwnedFurniture,
    setOwnedVehicles,
    setTrophyStats,
    setSavedPhotos,
    applyCustomization,
    photoWallInteractPos,
    coffeeBarInteractPos,
    sofaInteractPos,
    pcDeskInteractPos,
    pcDeskFacePos: point(deskX, deskZ),
    fridgeInteractPos,
    hasCoffeeBar: () => Boolean(furnCoffeeBarGroup.visible),
    hasChampionFridge: () => Boolean(decorFridgeGroup.visible),
    brewCoffee,
    sitOnSofa,
    restOnBed,
    interactCreatorPc,
    claimFridgeSnack,
    getFurnitureBuffState,
    update: updateInterior,
    getVinylWorldPos,
    getFridgeWorldPos,
  };
}

/**
 * 创建「柳江湾景公寓」玩家滨江公寓图层（含室外塔楼 + 默认隐藏的 1802 室温馨精装高空江景房）
 * @param {object} [geometryData]
 * @param {object} [mapCtx]
 * @param {object} [materials]
 * @returns {THREE.Group}
 */
export function createPlayerApartmentLayer(geometryData = null, mapCtx = null, materials = null) {
  const groundY = sampleSiteGroundY(geometryData, mapCtx, SITE_X, SITE_Z);
  const roomFloorY = groundY + ROOM_FLOOR_OFFSET_Y;

  const group = new THREE.Group();
  group.name = 'PlayerApartmentBuildingLayer';

  const riverPrintTex = createRiverPrint();
  const { exteriorGroup, windowGroup, plinthY, matWarmGlow, matSignCanvas, porchLight } =
    buildPlayerApartmentExterior(groundY, roomFloorY, {
      doorArtwork: riverPrintTex, materials, paint: materials?.pbrUniforms?.uPbrMix,
    });
  const interior = buildInteriorRoom(roomFloorY, riverPrintTex, materials);

  group.add(exteriorGroup);
  group.add(interior.interiorGroup);
  // 注意：indoorLightsGroup 默认不挂载进场景，仅在进入 1802 室时动态 add、离开即 remove（室外保持 0 PointLight）

  function computeNightFactor(tod) {
    if (typeof tod === 'string') {
      const k = tod.toLowerCase();
      if (k === 'night' || k === 'midnight') return 1.0;
      if (k === 'dusk' || k === 'sunset' || k === 'evening') return 0.65;
      if (k === 'dawn' || k === 'sunrise') return 0.35;
      return 0.0;
    }
    if (typeof tod === 'number' && Number.isFinite(tod)) {
      if (tod >= 0 && tod <= 1) return tod;
      const h = ((tod % 24) + 24) % 24;
      if (h >= 19.5 || h <= 5.5) return 1.0;
      if (h > 17.5 && h < 19.5) return (h - 17.5) / 2.0;
      if (h > 5.5 && h < 7.5) return 1.0 - (h - 5.5) / 2.0;
      return 0.0;
    }
    if (tod && typeof tod === 'object') {
      if (Number.isFinite(tod.nightFactor)) return THREE.MathUtils.clamp(tod.nightFactor, 0, 1);
      if (Number.isFinite(tod.hour)) return computeNightFactor(tod.hour);
      if (typeof tod.preset === 'string') return computeNightFactor(tod.preset);
    }
    return 0.0;
  }

  function setInteriorVisible(on) {
    const vis = Boolean(on);
    windowGroup.visible = !vis;
    if (vis) {
      if (interior.indoorLightsGroup.parent !== group) group.add(interior.indoorLightsGroup);
    } else {
      if (interior.indoorLightsGroup.parent === group) group.remove(interior.indoorLightsGroup);
    }
    interior.applyInteriorVisibility(vis);
  }

  function setTimeOfDay(tod) {
    const nf = computeNightFactor(tod);
    porchLight.value = nf;
    matWarmGlow.emissiveIntensity = nf * 1.15;
    matSignCanvas.emissiveIntensity = 0.08 + nf * 0.72;
    interior.setInteriorTimeOfDay(nf);
  }

  group.userData.apartment = {
    name: '柳江湾景公寓 1802 室',
    buildingPos: [SITE_X, groundY, SITE_Z],
    lobbyInteractPos: [SITE_X, plinthY, SITE_Z + 8.3],
    lobbySpawnPos: [SITE_X, groundY, SITE_Z + 10.2],
    lobbySpawnYaw: 0,
    roomCenter: interior.roomCenter,
    roomBounds: interior.roomBounds,
    // 用外墙和窗洞的完整尺度，不能用扣除了家具与窗台的人物可走范围。
    // 花瓣接近建筑时收小，屋内不显示。风场照常积分，离开楼体后继续原来的轨迹。
    outdoorPetalScale(x, y, z) {
      if (y < roomFloorY - 1 || y > roomFloorY + ROOM_H + 1) return 1;
      const gap = Math.max(
        Math.abs(x - ROOM_CENTER_X) - ROOM_W / 2,
        Math.abs(z - ROOM_CENTER_Z) - ROOM_D / 2,
        roomFloorY - y, y - roomFloorY - ROOM_H
      );
      return THREE.MathUtils.smoothstep(gap, .15, .78);
    },
    bedroomDoorPos: interior.bedroomDoorPos,
    toggleBedroomDoor: interior.toggleDoor,
    bedSpawnPos: interior.bedSpawnPos,
    bedSpawnYaw: interior.bedSpawnYaw,
    entrySpawnPos: interior.entrySpawnPos,
    entrySpawnYaw: interior.entrySpawnYaw,
    cardInteractPos: interior.cardInteractPos,
    doorFacePos: interior.doorFacePos,
    wardrobeFacePos: interior.wardrobeFacePos,
    windowInteractPos: interior.windowInteractPos,
    windowViewPos: interior.windowViewPos,
    windowLookTarget: interior.windowLookTarget,
    wardrobeInteractPos: interior.wardrobeInteractPos,
    doorExitInteractPos: interior.doorExitInteractPos,
    doorExitPos: interior.doorExitPos,
    aquariumPos: interior.aquariumPos,
    aquariumInteractPos: interior.aquariumInteractPos,
    getAquariumViewCamera: interior.getAquariumViewCamera,
    feedAquariumFish: interior.feedAquariumFish,
    cycleAquariumLight: interior.cycleAquariumLight,
    getAquariumLightPreset: interior.getAquariumLightPreset,
    setInteriorVisible,
    setRainIntensity: interior.setRainIntensity,
    setIdCardCanvas: interior.setIdCardCanvas,
    setTimeOfDay,
    setOwnedDecor: interior.setOwnedDecor,
    updateDecor: interior.updateDecor,
    syncAquariumFish: interior.syncAquariumFish,
    getAquariumFish: interior.getAquariumFish,
    getAquariumActor: interior.getAquariumActor,
    setTheme: interior.setTheme,
    getTheme: interior.getTheme,
    setAquariumTier: interior.setAquariumTier,
    getAquariumTier: interior.getAquariumTier,
    getAquariumCapacity: interior.getAquariumCapacity,
    setOwnedFurniture: interior.setOwnedFurniture,
    setOwnedVehicles: interior.setOwnedVehicles,
    setTrophyStats: interior.setTrophyStats,
    setSavedPhotos: interior.setSavedPhotos,
    applyCustomization: interior.applyCustomization,
    photoWallInteractPos: interior.photoWallInteractPos,
    coffeeBarInteractPos: interior.coffeeBarInteractPos,
    sofaInteractPos: interior.sofaInteractPos,
    pcDeskInteractPos: interior.pcDeskInteractPos,
    pcDeskFacePos: interior.pcDeskFacePos,
    fridgeInteractPos: interior.fridgeInteractPos,
    hasCoffeeBar: interior.hasCoffeeBar,
    hasChampionFridge: interior.hasChampionFridge,
    brewCoffee: interior.brewCoffee,
    sitOnSofa: interior.sitOnSofa,
    restOnBed: interior.restOnBed,
    interactCreatorPc: interior.interactCreatorPc,
    claimFridgeSnack: interior.claimFridgeSnack,
    getFurnitureBuffState: interior.getFurnitureBuffState,
    update: interior.update,
    getVinylWorldPos: interior.getVinylWorldPos,
    getFridgeWorldPos: interior.getFridgeWorldPos,
  };

  group.userData.setOwnedDecor = interior.setOwnedDecor;
  group.userData.updateDecor = interior.updateDecor;
  group.userData.syncAquariumFish = interior.syncAquariumFish;
  group.userData.getAquariumFish = interior.getAquariumFish;
  group.userData.getAquariumActor = interior.getAquariumActor;
  group.userData.setTheme = interior.setTheme;
  group.userData.getTheme = interior.getTheme;
  group.userData.setAquariumTier = interior.setAquariumTier;
  group.userData.getAquariumTier = interior.getAquariumTier;
  group.userData.getAquariumCapacity = interior.getAquariumCapacity;
  group.userData.setOwnedFurniture = interior.setOwnedFurniture;
  group.userData.setOwnedVehicles = interior.setOwnedVehicles;
  group.userData.setTrophyStats = interior.setTrophyStats;
  group.userData.setSavedPhotos = interior.setSavedPhotos;
  group.userData.applyCustomization = interior.applyCustomization;
  group.userData.photoWallInteractPos = interior.photoWallInteractPos;
  group.userData.coffeeBarInteractPos = interior.coffeeBarInteractPos;
  group.userData.sofaInteractPos = interior.sofaInteractPos;
  group.userData.pcDeskInteractPos = interior.pcDeskInteractPos;
  group.userData.fridgeInteractPos = interior.fridgeInteractPos;
  group.userData.hasCoffeeBar = interior.hasCoffeeBar;
  group.userData.hasChampionFridge = interior.hasChampionFridge;
  group.userData.brewCoffee = interior.brewCoffee;
  group.userData.sitOnSofa = interior.sitOnSofa;
  group.userData.restOnBed = interior.restOnBed;
  group.userData.interactCreatorPc = interior.interactCreatorPc;
  group.userData.claimFridgeSnack = interior.claimFridgeSnack;
  group.userData.getFurnitureBuffState = interior.getFurnitureBuffState;
  group.userData.aquariumInteractPos = interior.aquariumInteractPos;
  group.userData.getAquariumViewCamera = interior.getAquariumViewCamera;
  group.userData.feedAquariumFish = interior.feedAquariumFish;
  group.userData.cycleAquariumLight = interior.cycleAquariumLight;
  group.userData.getAquariumLightPreset = interior.getAquariumLightPreset;
  group.userData.update = interior.update;
  group.userData.getVinylWorldPos = interior.getVinylWorldPos;
  group.userData.getFridgeWorldPos = interior.getFridgeWorldPos;
  group.userData.interiorGroup = interior.interiorGroup;
  group.userData.exteriorGroup = exteriorGroup;

  return group;
}
