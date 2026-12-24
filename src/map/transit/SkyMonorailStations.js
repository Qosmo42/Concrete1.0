import { addBench } from '../RestSpots.js';
import * as THREE from 'three';
import { getTrainDoorPhase } from './SkyMonorailRoute.js';
import { BAYVIEW_STATION, ELEVATOR_SHAFT_SIZE, ENTRY_PAD_OFFSET } from './BayviewAccess.js';
import {
  createAnimeToonMaterial,
  createAnimeGlassMaterial,
} from '../../engine/ClayToonMaterials.js';
import {
  getOrCreateCached,
  markShared,
  mergeWithVertexColors,
  safeDisposeInstance,
  measureAsset,
} from '../../player/ProceduralAssetUtils.js';
import { MONORAIL_CONFIG } from './SkyMonorailRoute.js';
import { createScaledCanvas2D, optimizeStaticCanvasTexture } from '../MapTextureUtils.js';

/**
 * 「龙城云轨」8 大高架观光车站与街面玻璃观光电梯系统（SkyMonorailStations.js）
 * 美学定位：《千与千寻》海上列车 × 赛博云轨 × 实景柳州
 *
 * 空间与碰撞约定（与 SkyMonorailRoute / SkyMonorailTrain / WorldCollision / MeshObstacleGrid 100% 对齐）：
 * - 每座车站使用严格右手系局部坐标（det = +1，零负缩放镜像，8 站共享同一套站台原型缓存）：
 *   * 原点 (0, 0, 0) = station.platformCenter（y = platformFloorY = routePos.y + 1.45m，与列车客舱地板平齐）
 *   * local +X = outward = platformSide * station.right（由轨道指向站台外缘与观光电梯侧）
 *   * local -X = 轨道/屏蔽门侧（lx = -3.75m -> 距轨心 1.70m，与 3.1m 宽车体留 0.15m 净隙）
 *   * local +Z = along = cross(outward, (0, 1, 0))（沿站台长度方向，3 组屏蔽门对称落于 lz = -12.1, 0, +12.1m）
 * - 可行走表面：MonorailStationPlatformDeck（含主站台 42m×7.5m + 空中连桥 + 街面电梯前坪），显式 userData.walkable = true
 * - 实体护栏障碍：MonorailStationGuardrail（3D 外围安全护栏 + 连桥护栏 + 固定屏蔽门立框 + 电梯井封闭侧壁），
 *   显式 userData.walkable = false, userData.obstacle = true（在 3 处 2.6m 车门洞与 4.2m 连桥入口留出宽敞净口，零空气墙）
 * - 活动屏蔽门、电梯轿厢、穹顶雨棚、玻璃幕墙、发光灯带与标牌均显式 userData.walkable = false, userData.obstacle = false
 * - 性能红线：0 盏实时动态光源；共享原型几何与材质缓存；每站远景（>260m）仅 5 可见 Mesh，近景详模与动态 LED 屏按需裁剪/1Hz 刷新
 */

export const STATION_DIMS = Object.freeze({
  platformLength: MONORAIL_CONFIG.platformLength, // 42m
  platformWidth: MONORAIL_CONFIG.platformWidth,   // 7.5m
  slabThickness: 0.65,
  trackEdgeOffset: 1.70,
  psdHeight: 1.32,
  psdDoorOffsets: Object.freeze([-12.1, 0, 12.1]),
  psdDoorClearWidth: 2.60,
  psdDoorSlideDist: 1.18,
  walkwayWidth: 4.20,
  elevatorShaftSize: ELEVATOR_SHAFT_SIZE,
  elevatorTriggerRadius: 4.5,
  detailCullDistance: 260,
  screenUpdateDistance: 120,
  screenUpdateIntervalSec: 1.0,
});

const HALF_LEN = STATION_DIMS.platformLength * 0.5;   // 21.0
const HALF_WID = STATION_DIMS.platformWidth * 0.5;    // 3.75
const SLAB_H = STATION_DIMS.slabThickness;            // 0.65
const WALKWAY_HALF_W = STATION_DIMS.walkwayWidth * 0.5; // 2.10
const SHAFT_HALF = STATION_DIMS.elevatorShaftSize * 0.5; // 1.60
const DEFAULT_WATER_Y = -5.0;

// 配色板：暖瓷石材 + 赛博深黛钢构 + 《千与千寻》蜜糖橡木 + 柳州洋紫荆花箱 + 暖金/柳江青自发光
const PALETTE = Object.freeze({
  concreteLight: 0xeee6d8,
  concreteMid: 0xd9d0c1,
  concreteDark: 0xbcb3a4,
  steelDark: 0x2a3548,
  steelMid: 0x3b4b64,
  steelLight: 0x5c6e88,
  woodWarm: 0xc98a4b,
  woodDeep: 0x9c6230,
  goldTrim: 0xd9b36a,
  clockBronze: 0x8f6938,
  bumperDark: 0x2c3340,
  benchVelvet: 0xa8463e,
  caissonStone: 0x9da3a8,
  soilDark: 0x4d3a2c,
  foliageDark: 0x3b8f48,
  foliageLight: 0x52ad56,
  bauhiniaPink: 0xf7a4ca,
  bauhiniaMagenta: 0xf278b4,
  bauhiniaBlush: 0xffd2e8,
});

const PROTO_CACHE = new Map();
const MAT_CACHE = new Map();

/* ============================================================================
 * 1. Canvas & 纹理工具（兼容浏览器与无头 Node 环境）
 * ============================================================================ */

const SIGN_LOAD_DIST_M = 800;
const SIGN_UNLOAD_DIST_M = 1400;

function makeCanvas(w, h) {
  const surf = createScaledCanvas2D(w, h);
  return surf ? surf.canvas : null;
}

function makeFallbackDataTexture(r, g, b, a = 255) {
  const tex = new THREE.DataTexture(new Uint8Array([r, g, b, a]), 1, 1, THREE.RGBAFormat);
  tex.needsUpdate = true;
  return tex;
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w * 0.5, h * 0.5);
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

/**
 * 共享站台铺装图集（1024×512）：
 * - 上半区 (v ∈ [0.5, 1.0], canvas y ∈ [0, 256])：42m × 7.5m 主站台顶面
 *   含防滑浅米石材格栅、左侧轨道边黄色盲道警示带、3 处车门候车引导箭头（对应 -12.1 / 0 / +12.1m）
 * - 下半区 (v ∈ [0.0, 0.5], canvas y ∈ [256, 512])：连桥与街面电梯前坪防滑暖灰石材地砖
 */
function getDeckAtlasTexture() {
  return getOrCreateCached(MAT_CACHE, 'deckAtlasTex', () => {
    const canvas = makeCanvas(1024, 512);
    if (!canvas) return makeFallbackDataTexture(216, 209, 196);
    const ctx = canvas.getContext('2d');

    // --- 上半区：主站台顶面 (u: 0..1 对应 localX -3.75..+3.75; v: 0.5..1.0 对应 localZ -21..+21) ---
    // 实际上用 u = localZ (-21..+21 -> 0..1024), v_top = localX (-3.75..+3.75 -> y=0..256) 更直观且分辨率高！
    ctx.fillStyle = '#ddd6c8';
    ctx.fillRect(0, 0, 1024, 256);

    // 防滑花岗岩错缝石材地砖
    const tileW = 32;
    const tileH = 32;
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 32; col++) {
        const shade = ((row * 7 + col * 13) % 5) - 2;
        const base = 216 + shade * 4;
        ctx.fillStyle = `rgb(${base}, ${base - 6}, ${base - 15})`;
        ctx.fillRect(col * tileW + 1, row * tileH + 1, tileW - 2, tileH - 2);
      }
    }
    ctx.strokeStyle = 'rgba(90, 82, 70, 0.22)';
    ctx.lineWidth = 1.5;
    for (let x = 0; x <= 1024; x += tileW) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 256); ctx.stroke();
    }
    for (let y = 0; y <= 256; y += tileH) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(1024, y); ctx.stroke();
    }

    // 轨道侧深石材收边带 (y: 0..22, 对应 lx ∈ [-3.75, -3.10])
    ctx.fillStyle = '#475366';
    ctx.fillRect(0, 0, 1024, 16);

    // 黄色防滑盲道警示带 (y: 22..42, 对应 lx ∈ [-3.10, -2.52])
    ctx.fillStyle = '#f0be35';
    ctx.fillRect(0, 22, 1024, 20);
    ctx.fillStyle = '#cfa020';
    for (let x = 6; x < 1024; x += 12) {
      ctx.fillRect(x, 25, 5, 5);
      ctx.fillRect(x, 34, 5, 5);
    }

    // 外缘深石材镶边 (y: 236..256)
    ctx.fillStyle = '#bfb6a5';
    ctx.fillRect(0, 238, 1024, 18);

    // 3 处列车车门对齐引导标识（lz = -12.1, 0, +12.1 -> u = (lz + 21) / 42）
    const doorCenters = STATION_DIMS.psdDoorOffsets;
    for (let i = 0; i < doorCenters.length; i++) {
      const u = (doorCenters[i] + HALF_LEN) / STATION_DIMS.platformLength;
      const cx = u * 1024;
      const zoneW = (2.7 / STATION_DIMS.platformLength) * 1024;

      // 青蓝候车对齐区底框
      ctx.fillStyle = 'rgba(30, 178, 170, 0.22)';
      ctx.fillRect(cx - zoneW * 0.5, 44, zoneW, 56);
      ctx.strokeStyle = '#1fb8ae';
      ctx.lineWidth = 3;
      ctx.strokeRect(cx - zoneW * 0.5, 44, zoneW, 56);

      // 两侧排队上车箭头（指向轨道侧 y=0）
      ctx.fillStyle = '#168a84';
      for (const side of [-1, 1]) {
        const ax = cx + side * (zoneW * 0.28);
        ctx.beginPath();
        ctx.moveTo(ax, 54);
        ctx.lineTo(ax - 8, 72);
        ctx.lineTo(ax + 8, 72);
        ctx.closePath();
        ctx.fill();
      }

      // 居中下车通道标线（暖琥珀）
      ctx.fillStyle = '#e08b32';
      ctx.beginPath();
      ctx.moveTo(cx, 88);
      ctx.lineTo(cx - 7, 72);
      ctx.lineTo(cx + 7, 72);
      ctx.closePath();
      ctx.fill();

      // 车厢编号小标（1 / 2 / 3）
      ctx.fillStyle = '#1f2c3d';
      ctx.font = 'bold 16px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${i + 1}号门`, cx, 114);
    }

    // --- 下半区：空中连桥与街面电梯前坪防滑暖石砖 (y: 256..512) ---
    ctx.fillStyle = '#d8d1c4';
    ctx.fillRect(0, 256, 1024, 256);
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 16; col++) {
        const shade = ((row * 5 + col * 11) % 5) - 2;
        const base = 212 + shade * 4;
        ctx.fillStyle = `rgb(${base}, ${base - 5}, ${base - 13})`;
        ctx.fillRect(col * 64 + 2, 256 + row * 32 + 2, 60, 28);
      }
    }
    // 两侧深石材导边
    ctx.fillStyle = '#8b8378';
    ctx.fillRect(0, 256, 1024, 14);
    ctx.fillRect(0, 498, 1024, 14);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return optimizeStaticCanvasTexture(tex, { keepCanvas: false, anisotropy: 4 });
  });
}

/**
 * 共享自发光色带贴图（3 色条合批为 1 个 Mesh / 1 个材质）：
 * - u ∈ [0.00, 0.33]: 暖琥珀檐下灯带 (#ffbe55)
 * - u ∈ [0.33, 0.66]: 赛博柳江青灯带 (#2ef2e2)
 * - u ∈ [0.66, 1.00]: 洋紫荆霓虹紫点缀 (#e078ff)
 */
function getGlowPaletteTexture() {
  return getOrCreateCached(MAT_CACHE, 'glowPaletteTex', () => {
    const w = 12;
    const h = 2;
    const data = new Uint8Array(w * h * 4);
    const cols = [
      [255, 198, 92],  // 0..3 amber
      [46, 242, 226],  // 4..7 cyan
      [224, 120, 255], // 8..11 violet
    ];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const c = cols[Math.floor(x / 4)];
        const o = (y * w + x) * 4;
        data[o] = c[0];
        data[o + 1] = c[1];
        data[o + 2] = c[2];
        data[o + 3] = 255;
      }
    }
    const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.NearestFilter;
    tex.magFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    return tex;
  });
}

/**
 * 共享活动屏蔽门贴图（半透明钢化玻璃 + 深色金属门框 + 柳江青安全警示条）
 */
function getPsdDoorTexture() {
  return getOrCreateCached(MAT_CACHE, 'psdDoorTex', () => {
    const canvas = makeCanvas(256, 256);
    if (!canvas) return makeFallbackDataTexture(160, 218, 232, 200);
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 256, 256);

    // 淡青透明玻璃主体
    ctx.fillStyle = 'rgba(186, 236, 248, 0.42)';
    ctx.fillRect(14, 14, 228, 204);

    // 斜向微弱玻璃反光带
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.beginPath();
    ctx.moveTo(30, 14);
    ctx.lineTo(95, 14);
    ctx.lineTo(42, 218);
    ctx.lineTo(14, 218);
    ctx.closePath();
    ctx.fill();

    // 中部防撞警示双色带（赛博青 + 暖金）
    ctx.fillStyle = 'rgba(34, 216, 204, 0.88)';
    ctx.fillRect(14, 118, 228, 12);
    ctx.fillStyle = 'rgba(245, 198, 84, 0.90)';
    ctx.fillRect(14, 132, 228, 5);

    // 底部踢脚金属板
    ctx.fillStyle = '#2d394c';
    ctx.fillRect(0, 212, 256, 44);
    ctx.fillStyle = '#475974';
    ctx.fillRect(12, 220, 232, 8);

    // 四周实心铝合金门框
    ctx.strokeStyle = '#2a3548';
    ctx.lineWidth = 22;
    ctx.strokeRect(11, 11, 234, 234);

    // 顶部细青色指示条
    ctx.fillStyle = '#2ce8d8';
    ctx.fillRect(20, 6, 216, 5);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return optimizeStaticCanvasTexture(tex, { keepCanvas: false, anisotropy: 4 });
  });
}

/**
 * 共享观光电梯玻璃轿厢贴图（全景玻璃 + 暖金顶灯环 + 香槟金金属角框）
 */
function getElevatorCabTexture() {
  return getOrCreateCached(MAT_CACHE, 'elevCabTex', () => {
    const canvas = makeCanvas(256, 256);
    if (!canvas) return makeFallbackDataTexture(210, 232, 240, 220);
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 256, 256);

    // 玻璃透视窗
    ctx.fillStyle = 'rgba(202, 238, 250, 0.48)';
    ctx.fillRect(20, 36, 216, 176);

    // 顶部暖金发光灯槽
    ctx.fillStyle = '#ffcf76';
    ctx.fillRect(12, 10, 232, 24);
    // 顶部深钢冠
    ctx.fillStyle = '#2a3548';
    ctx.fillRect(0, 0, 256, 12);

    // 底部香槟金护裙
    ctx.fillStyle = '#2f3d52';
    ctx.fillRect(0, 212, 256, 44);
    ctx.fillStyle = '#d9b36a';
    ctx.fillRect(0, 208, 256, 8);

    // 两侧立框
    ctx.fillStyle = '#334258';
    ctx.fillRect(0, 0, 18, 256);
    ctx.fillRect(238, 0, 18, 256);

    // 扶手横杆
    ctx.fillStyle = '#d9b36a';
    ctx.fillRect(18, 152, 220, 8);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return optimizeStaticCanvasTexture(tex, { keepCanvas: false });
  });
}

function getSharedMaterials() {
  return getOrCreateCached(MAT_CACHE, 'sharedMaterials', () => {
    const deckMat = createAnimeToonMaterial(0xffffff, {
      map: getDeckAtlasTexture(),
      rimStrength: 0.12,
      clayColor: 0xe6e0d5,
    });
    deckMat.name = 'MonorailStationDeckMat';

    const archMat = createAnimeToonMaterial(0xffffff, {
      specStrength: 0.18,
      specThreshold: 0.88,
      rimStrength: 0.24,
      clayColor: 0xe8e3d9,
    });
    archMat.vertexColors = true;
    archMat.name = 'MonorailStationArchMat';

    const glassMat = createAnimeGlassMaterial({
      color: 0xc2ecff,
      opacity: 0.28,
      roughness: 0.08,
      metalness: 0.14,
      envMapIntensity: 1.45,
      side: THREE.DoubleSide,
    });
    glassMat.name = 'MonorailStationGlassMat';

    const glowTex = getGlowPaletteTexture();
    const emissiveMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: glowTex,
      emissive: 0xffffff,
      emissiveMap: glowTex,
      emissiveIntensity: 0.55,
      roughness: 0.35,
      metalness: 0.05,
    });
    emissiveMat.name = 'MonorailStationGlowMat';
    emissiveMat.userData.skipAnimeOutline = true;

    const psdDoorMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: getPsdDoorTexture(),
      transparent: true,
      opacity: 0.92,
      roughness: 0.18,
      metalness: 0.25,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    psdDoorMat.name = 'MonorailStationPSDDoorMat';
    psdDoorMat.userData.skipAnimeOutline = true;

    const cabMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: getElevatorCabTexture(),
      emissive: 0xffc86a,
      emissiveIntensity: 0.35,
      transparent: true,
      opacity: 0.92,
      roughness: 0.20,
      metalness: 0.22,
      side: THREE.DoubleSide,
    });
    cabMat.name = 'MonorailStationElevatorCabMat';
    cabMat.userData.skipAnimeOutline = true;

    return { deckMat, archMat, glassMat, emissiveMat, psdDoorMat, cabMat };
  });
}

/* ============================================================================
 * 2. 每站六合一标牌 + 实时 LED 到站屏 + 复古吊钟表盘 CanvasTexture（1024×512）
 *    左半区 x ∈ [0, 512] (u ∈ [0, 0.5]):
 *      - y ∈ [0, 180]   (v ∈ [0.648, 1.000]): 动态悬吊 LED 到站大屏（1Hz 局部重绘）
 *      - y ∈ [184, 316] (v ∈ [0.383, 0.641]): 街面观光电梯入口霓虹灯箱「龙城云轨 · <站名>」
 *      - y ∈ [320, 512] (v ∈ [0.000, 0.375]): 8 站环形路线灯箱图
 *    右半区 x ∈ [512, 1024] (u ∈ [0.5, 1.0]):
 *      - x ∈ [516, 716], y ∈ [0, 512]   : 街面独立发光车站图腾柱立牌（远距高辨识）
 *      - x ∈ [724, 1020], y ∈ [0, 248]  : 站台立柱建筑铭牌（含诗意副标题）
 *      - x ∈ [740, 996], y ∈ [256, 512] : 复古双面悬吊车站时钟表盘（1Hz 联动指针）
 * ============================================================================ */

function drawClockDial(ctx, cx, cy, r, worldTimeSec = 0) {
  ctx.save();
  // 复古奶油釉面表盘
  ctx.fillStyle = '#182433';
  ctx.fillRect(cx - r - 4, cy - r - 4, (r + 4) * 2, (r + 4) * 2);

  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = '#fbf4e4';
  ctx.fill();
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#9c743c';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, r - 12, 0, Math.PI * 2);
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#c8a468';
  ctx.stroke();

  // 12 个小时刻度
  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * Math.PI * 2 - Math.PI * 0.5;
    const major = i % 3 === 0;
    const rIn = major ? r - 30 : r - 22;
    const rOut = r - 14;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ang) * rIn, cy + Math.sin(ang) * rIn);
    ctx.lineTo(cx + Math.cos(ang) * rOut, cy + Math.sin(ang) * rOut);
    ctx.lineWidth = major ? 5 : 2.5;
    ctx.strokeStyle = '#253140';
    ctx.stroke();
  }

  // 主钟点数字 12 / 3 / 6 / 9 + 铁路徽记
  ctx.fillStyle = '#222d3c';
  ctx.font = 'bold 26px "Georgia", "Inter", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('12', cx, cy - r + 46);
  ctx.fillText('3', cx + r - 44, cy + 1);
  ctx.fillText('6', cx, cy + r - 44);
  ctx.fillText('9', cx - r + 44, cy + 1);

  ctx.fillStyle = '#7e5c32';
  ctx.font = '600 15px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('龙城云轨', cx, cy + 36);

  // 指针角度（以 10:08 起步随 worldTimeSec 自然行针）
  const totalMins = 10 * 60 + 8 + worldTimeSec * 0.25;
  const hourAng = ((totalMins / 60) % 12) / 12 * Math.PI * 2 - Math.PI * 0.5;
  const minAng = (totalMins % 60) / 60 * Math.PI * 2 - Math.PI * 0.5;

  // 时针
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(hourAng) * 12, cy - Math.sin(hourAng) * 12);
  ctx.lineTo(cx + Math.cos(hourAng) * (r * 0.46), cy + Math.sin(hourAng) * (r * 0.46));
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#1f2b3a';
  ctx.stroke();

  // 分针
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(minAng) * 16, cy - Math.sin(minAng) * 16);
  ctx.lineTo(cx + Math.cos(minAng) * (r * 0.68), cy + Math.sin(minAng) * (r * 0.68));
  ctx.lineWidth = 4.5;
  ctx.strokeStyle = '#1f2b3a';
  ctx.stroke();

  // 中心黄铜轴帽
  ctx.beginPath();
  ctx.arc(cx, cy, 8, 0, Math.PI * 2);
  ctx.fillStyle = '#c9933c';
  ctx.fill();
  ctx.restore();
}

function createStationSignAtlas(station, allStations) {
  const canvas = makeCanvas(1024, 512);
  if (!canvas) {
    const tex = makeFallbackDataTexture(22, 36, 52);
    return {
      texture: tex,
      canvas: null,
      ctx: null,
      lastKey: '',
      redrawArrival() {},
      setAdOverlay() {},
      redrawAdOverlayNow() {},
    };
  }
  const ctx = canvas.getContext('2d');
  const nextStation = allStations[(station.index + 1) % allStations.length];
  const prevStation = allStations[(station.index - 1 + allStations.length) % allStations.length];

  // --- 静态绘制 1：左中区街面电梯入口发光灯箱 (x: 0..512, y: 184..316) ---
  ctx.fillStyle = '#121d2d';
  ctx.fillRect(0, 184, 512, 132);
  ctx.strokeStyle = '#28ebd8';
  ctx.lineWidth = 5;
  ctx.strokeRect(8, 192, 496, 116);
  ctx.strokeStyle = '#f2bf58';
  ctx.lineWidth = 2;
  ctx.strokeRect(16, 200, 480, 100);

  ctx.fillStyle = '#24d8c8';
  drawRoundedRect(ctx, 28, 218, 64, 64, 14);
  ctx.fill();
  ctx.fillStyle = '#0e1926';
  ctx.font = 'bold 30px "Inter", "PingFang SC", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`0${station.index + 1}`, 60, 250);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#7bf5e8';
  ctx.font = '600 18px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('龙城云轨 · 1号观光环线  |  观光电梯入口', 108, 224);

  ctx.fillStyle = '#fff6e4';
  ctx.font = 'bold 34px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(station.name, 108, 260);

  ctx.fillStyle = '#d9be86';
  ctx.font = '500 15px "Inter", "Helvetica Neue", sans-serif';
  ctx.fillText(station.englishName.toUpperCase(), 108, 290);

  // --- 静态绘制 2：左下区 8 站环形路线灯箱 (x: 0..512, y: 320..512) ---
  function drawRouteMapDefault() {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 320, 512, 192);
    ctx.clip();
    ctx.fillStyle = '#162336';
    ctx.fillRect(0, 320, 512, 192);
    ctx.strokeStyle = '#3ccfc4';
    ctx.lineWidth = 3;
    ctx.strokeRect(8, 328, 496, 176);

    ctx.fillStyle = '#f5e8cc';
    ctx.font = 'bold 18px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`龙城云轨环线图  ·  本站：${station.name}`, 24, 352);

    ctx.fillStyle = '#9ac9c6';
    ctx.font = '500 13px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(`${prevStation.name}  ←  当前站点  →  ${nextStation.name}`, 24, 376);

    ctx.strokeStyle = '#2ae6d6';
    ctx.lineWidth = 5;
    drawRoundedRect(ctx, 42, 404, 428, 72, 32);
    ctx.stroke();

    const nodeCoords = [
      [96, 404], [202, 404], [308, 404], [414, 404],
      [414, 476], [308, 476], [202, 476], [96, 476],
    ];
    for (let i = 0; i < allStations.length && i < 8; i++) {
      const [nx, ny] = nodeCoords[i];
      const isHere = i === station.index;
      ctx.beginPath();
      ctx.arc(nx, ny, isHere ? 9 : 5.5, 0, Math.PI * 2);
      ctx.fillStyle = isHere ? '#ffd166' : '#dffbf8';
      ctx.fill();
      if (isHere) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }
      const shortName = allStations[i].name.split('·')[0];
      ctx.fillStyle = isHere ? '#ffd166' : '#c6dce4';
      ctx.font = isHere
        ? 'bold 13px "PingFang SC", "Microsoft YaHei", sans-serif'
        : '500 12px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(shortName, nx, i < 4 ? ny - 15 : ny + 18);
    }
    ctx.restore();
  }
  drawRouteMapDefault();

  // --- 静态绘制 3：右左区 街面独立发光车站图腾柱立牌 (x: 516..716, y: 0..512) ---
  ctx.fillStyle = '#101b2a';
  ctx.fillRect(516, 0, 200, 512);
  ctx.strokeStyle = '#2cf0de';
  ctx.lineWidth = 4;
  ctx.strokeRect(522, 8, 188, 496);
  ctx.strokeStyle = '#e5bc67';
  ctx.lineWidth = 2;
  ctx.strokeRect(530, 16, 172, 480);

  // 顶部亮青标识徽章
  ctx.fillStyle = '#24e2d2';
  drawRoundedRect(ctx, 548, 30, 136, 42, 10);
  ctx.fill();
  ctx.fillStyle = '#0d1926';
  ctx.font = 'bold 20px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('龙城云轨', 616, 51);

  ctx.fillStyle = '#ffd166';
  ctx.font = 'bold 34px "Inter", sans-serif';
  ctx.fillText(`0${station.index + 1}`, 616, 102);

  // 竖排大号站名（每字一行，街面百米清晰可辨）
  const nameChars = Array.from(station.name);
  const startY = 148;
  const stepY = Math.min(36, Math.floor(235 / Math.max(1, nameChars.length)));
  ctx.fillStyle = '#fff7e6';
  ctx.font = `bold ${stepY >= 34 ? 28 : 24}px "PingFang SC", "Microsoft YaHei", sans-serif`;
  for (let c = 0; c < nameChars.length; c++) {
    ctx.fillText(nameChars[c], 616, startY + c * stepY);
  }

  // 底部英文与电梯入口引导块
  ctx.fillStyle = '#20354e';
  drawRoundedRect(ctx, 538, 404, 156, 76, 8);
  ctx.fill();
  ctx.fillStyle = '#7bf5e8';
  ctx.font = 'bold 18px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('观光电梯入口', 616, 430);
  ctx.fillStyle = '#e8cd93';
  ctx.font = '600 13px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('1号环线 · 空中站台', 616, 458);

  // --- 静态绘制 4：右上区 站台立柱建筑铭牌（含诗意副标题）(x: 724..1020, y: 0..248) ---
  ctx.fillStyle = '#182436';
  ctx.fillRect(724, 0, 296, 248);
  ctx.strokeStyle = '#d9b36a';
  ctx.lineWidth = 6;
  ctx.strokeRect(732, 8, 280, 232);
  ctx.strokeStyle = '#2de4d4';
  ctx.lineWidth = 2;
  ctx.strokeRect(742, 18, 260, 212);

  // 顶栏编号 + 品牌
  ctx.fillStyle = '#243a54';
  ctx.fillRect(744, 20, 256, 40);
  ctx.fillStyle = '#6cf4e6';
  ctx.font = 'bold 16px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`0${station.index + 1}  龙城云轨 · 1号环线`, 756, 40);

  // 大站名
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff6e4';
  ctx.font = 'bold 34px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(station.name, 872, 98);

  // 英文站名
  ctx.fillStyle = '#d8bc82';
  ctx.font = '600 14px "Inter", "Helvetica Neue", sans-serif';
  ctx.fillText(station.englishName.toUpperCase(), 872, 132);

  // 细金分割线
  ctx.strokeStyle = 'rgba(217, 179, 106, 0.7)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(768, 154);
  ctx.lineTo(976, 154);
  ctx.stroke();

  // 诗意副标题（核心韵味）
  ctx.fillStyle = '#9ef3ea';
  ctx.font = '600 17px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(station.subtitle || '百里柳江空中观光走廊', 872, 184);

  ctx.fillStyle = '#c8d7e0';
  ctx.font = '500 13px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(`下一站 → ${nextStation.name}`, 872, 214);

  // --- 静态绘制 5：右下区 复古双面吊钟表盘初帧 (x: 740..996, y: 256..512) ---
  drawClockDial(ctx, 868, 384, 118, 0);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  // 动态 LED / 广告图集：保留 Canvas 供局部更新，关闭 mipmap 避免每次刷新全张重建 mipmap 引发上传毛刺
  optimizeStaticCanvasTexture(texture, { keepCanvas: true, anisotropy: 4, generateMipmaps: false });

  let adOverlayDrawFn = null;
  let adOverlayVersion = 0;

  function renderAdZone() {
    if (typeof adOverlayDrawFn === 'function') {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 320, 512, 192);
      ctx.clip();
      try {
        adOverlayDrawFn(ctx, { x: 0, y: 320, w: 512, h: 192, station });
      } catch (err) {
        console.warn('[SkyMonorailStations] adOverlayDrawFn error:', err);
        drawRouteMapDefault();
      }
      ctx.restore();
    } else {
      drawRouteMapDefault();
    }
  }

  const atlas = {
    texture,
    canvas,
    ctx,
    lastKey: '',
    setAdOverlay(drawFn = null) {
      adOverlayDrawFn = typeof drawFn === 'function' ? drawFn : null;
      adOverlayVersion += 1;
      atlas.lastKey = '';
      renderAdZone();
      texture.needsUpdate = true;
    },
    redrawAdOverlayNow() {
      if (typeof adOverlayDrawFn !== 'function') return;
      renderAdZone();
      texture.needsUpdate = true;
    },
    redrawArrival(etaSec, doorPhase, isArriving, worldTimeSec = 0) {
      const roundedSec = Math.max(0, Math.round(etaSec));
      const clockTick = Math.floor(worldTimeSec * 0.25); // 每 4 秒更新一次分针
      const mode = doorPhase || (isArriving ? 'A' : 'W');
      const key = `${mode}:${doorPhase ? 0 : roundedSec}:${clockTick}:${adOverlayVersion}`;
      // 仅在到站倒计时/时钟/广告版本号真实变化时才重绘上传（视频帧刷新由 redrawAdOverlayNow 独立驱动）
      if (key === atlas.lastKey) return;
      atlas.lastKey = key;

      // 局部重绘左上区 LED 到站大屏 (x: 0..512, y: 0..180)
      ctx.fillStyle = '#0d1724';
      ctx.fillRect(0, 0, 512, 180);

      ctx.strokeStyle = doorPhase ? '#4df5d0' : '#28d8cc';
      ctx.lineWidth = 4;
      ctx.strokeRect(6, 6, 500, 168);

      ctx.fillStyle = '#182b42';
      ctx.fillRect(10, 10, 492, 42);
      ctx.fillStyle = '#7bf2e6';
      ctx.font = 'bold 20px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(`龙城云轨 · ${station.name}`, 24, 31);

      ctx.fillStyle = '#f2c96c';
      ctx.font = '600 16px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(`开往 ${nextStation.name}`, 488, 31);

      ctx.textAlign = 'center';
      if (doorPhase) {
        ctx.fillStyle = '#56f5cc';
        ctx.font = 'bold 34px "PingFang SC", "Microsoft YaHei", sans-serif';
        const message = doorPhase === 'open'
          ? '列车已进站 · 请有序乘车'
          : doorPhase === 'opening' ? '车门开启中 · 请稍候' : '即将发车 · 请候下一班';
        ctx.fillText(message, 256, 98);
      } else if (isArriving || roundedSec <= 15) {
        ctx.fillStyle = '#ffd166';
        ctx.font = 'bold 33px "PingFang SC", "Microsoft YaHei", sans-serif';
        ctx.fillText(`即将进站 · ${roundedSec}秒后到达`, 256, 98);
      } else {
        ctx.fillStyle = '#fff5df';
        ctx.font = 'bold 34px "PingFang SC", "Microsoft YaHei", sans-serif';
        ctx.fillText(`下一班  ${roundedSec}秒后进站`, 256, 98);
      }

      ctx.fillStyle = '#132236';
      ctx.fillRect(16, 136, 480, 30);
      const next2 = allStations[(station.index + 2) % allStations.length];
      ctx.fillStyle = '#a8d5dc';
      ctx.font = '500 15px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(
        `环线途经：${station.name}  →  ${nextStation.name}  →  ${next2.name}`,
        256,
        151
      );

      // 同步刷新复古吊钟表盘指针
      drawClockDial(ctx, 868, 384, 118, worldTimeSec);

      texture.needsUpdate = true;
    },
    dispose() {
      texture.dispose();
    },
  };

  // 初始化首帧
  atlas.redrawArrival(18, null, false, 0);
  return atlas;
}

/**
 * 车站标牌图集宽半径距离懒加载包装器（<800m 按需创建，>1400m 回收显存，未加载态保持柔和占位底色）
 */
function createLazyStationSignAtlas(station, allStations) {
  const placeholderTex = makeFallbackDataTexture(22, 36, 52);
  placeholderTex.colorSpace = THREE.SRGBColorSpace;
  let boundMat = null;
  let live = null;
  let savedAdDrawFn = null;
  let savedArrival = { etaSec: 18, doorPhase: null, isArriving: false, worldTimeSec: 0 };

  const wrapper = {
    get texture() {
      return live ? live.texture : placeholderTex;
    },
    get canvas() {
      return live ? live.canvas : null;
    },
    get ctx() {
      return live ? live.ctx : null;
    },
    bindMaterial(mat) {
      boundMat = mat;
      if (boundMat) {
        const t = live ? live.texture : placeholderTex;
        boundMat.map = t;
        boundMat.emissiveMap = t;
      }
    },
    ensureLoaded() {
      if (live) return true;
      live = createStationSignAtlas(station, allStations);
      if (savedAdDrawFn) live.setAdOverlay(savedAdDrawFn);
      live.redrawArrival(
        savedArrival.etaSec,
        savedArrival.doorPhase,
        savedArrival.isArriving,
        savedArrival.worldTimeSec
      );
      if (boundMat) {
        boundMat.map = live.texture;
        boundMat.emissiveMap = live.texture;
      }
      return true;
    },
    release() {
      if (!live) return;
      const old = live;
      live = null;
      if (boundMat) {
        boundMat.map = placeholderTex;
        boundMat.emissiveMap = placeholderTex;
      }
      if (typeof old.dispose === 'function') old.dispose();
      else if (old.texture && typeof old.texture.dispose === 'function') old.texture.dispose();
    },
    setAdOverlay(drawFn = null) {
      savedAdDrawFn = typeof drawFn === 'function' ? drawFn : null;
      if (live) live.setAdOverlay(savedAdDrawFn);
    },
    redrawAdOverlayNow() {
      if (live) live.redrawAdOverlayNow();
    },
    redrawArrival(etaSec, doorPhase, isArriving, worldTimeSec = 0) {
      savedArrival = { etaSec, doorPhase, isArriving, worldTimeSec };
      if (live) live.redrawArrival(etaSec, doorPhase, isArriving, worldTimeSec);
    },
    dispose() {
      wrapper.release();
      placeholderTex.dispose();
    },
  };
  return wrapper;
}

/* ============================================================================
 * 3. 基础几何原语构建辅助（零纸片、严格控制分段数与 UV 映射）
 * ============================================================================ */

function getUnitPrimitives() {
  return getOrCreateCached(PROTO_CACHE, 'unitPrimitives', () => ({
    box: new THREE.BoxGeometry(1, 1, 1),
    cyl8: new THREE.CylinderGeometry(0.5, 0.5, 1, 8),
    cyl12: new THREE.CylinderGeometry(0.5, 0.5, 1, 12),
    ring16: new THREE.CylinderGeometry(1.0, 1.0, 1, 16, 1, true),
    sphereFoliage: new THREE.SphereGeometry(1, 6, 4),
    sphereBlossom: new THREE.SphereGeometry(1, 5, 3),
  }));
}

function makeUvMappedBox(w, h, d, u0, v0, u1, v1, swapTopXZ = false) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  const norm = g.attributes.normal;
  const pos = g.attributes.position;
  for (let i = 0; i < uv.count; i++) {
    const ny = norm.getY(i);
    if (ny > 0.5) {
      // 顶面精确映射到图集区域
      const fx = (pos.getX(i) / w) + 0.5;
      const fz = (pos.getZ(i) / d) + 0.5;
      if (swapTopXZ) {
        // u 沿 Z（站台长 42m），v 沿 X（站台宽 7.5m，lx=-3.75 对应画布顶部 v1）
        uv.setXY(i, u0 + fz * (u1 - u0), v1 - fx * (v1 - v0));
      } else {
        uv.setXY(i, u0 + fx * (u1 - u0), v0 + fz * (v1 - v0));
      }
    } else {
      // 侧面/底面采石材素色区（避免黄线拉花到立面）
      uv.setXY(i, 0.5, 0.25);
    }
  }
  uv.needsUpdate = true;
  return g;
}

function makeGlowBox(w, h, d, bandIndex = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uCenter = (bandIndex + 0.5) / 3;
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uCenter, 0.5);
  }
  uv.needsUpdate = true;
  return g;
}

function makeGlowRing(radius, tubeW, height, segs = 20, bandIndex = 1) {
  const entries = [];
  const prims = getUnitPrimitives();
  const segLen = (2 * Math.PI * radius) / segs + tubeW * 0.35;
  const uCenter = (bandIndex + 0.5) / 3;
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const g = prims.box.clone();
    const uv = g.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, uCenter, 0.5);
    uv.needsUpdate = true;
    entries.push({
      geo: g,
      pos: [Math.cos(a) * radius, 0, Math.sin(a) * radius],
      rot: [0, -a, 0],
      scale: [tubeW, height, segLen],
      keepUv: true,
      disposeSource: true,
    });
  }
  return mergeWithVertexColors(entries);
}

/**
 * 构建双面 3D 标牌板（保留真实厚度，前后双面均映射到图集指定 UV 子矩形）
 */
function makeSignPanelBox(w, h, thickness, u0, v0, u1, v1) {
  const g = new THREE.BoxGeometry(w, h, thickness);
  const uv = g.attributes.uv;
  const norm = g.attributes.normal;
  for (let i = 0; i < uv.count; i++) {
    const nz = norm.getZ(i);
    if (Math.abs(nz) > 0.5) {
      const lu = uv.getX(i);
      const lv = uv.getY(i);
      uv.setXY(i, u0 + lu * (u1 - u0), v0 + lv * (v1 - v0));
    } else {
      // 边框厚度采深色底角
      uv.setXY(i, u0 + 0.005, v0 + 0.005);
    }
  }
  uv.needsUpdate = true;
  return g;
}

/**
 * 构建复古圆形吊钟表盘面片（映射到图集指定圆形表盘子矩形）
 */
function makeClockDialDisc(radius, u0, v0, u1, v1, segs = 12) {
  const g = new THREE.CircleGeometry(radius, segs);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    const lu = uv.getX(i);
    const lv = uv.getY(i);
    uv.setXY(i, u0 + lu * (u1 - u0), v0 + lv * (v1 - v0));
  }
  uv.needsUpdate = true;
  return g;
}

/* ============================================================================
 * 4. 模块级共享站台原型构建（8 站完全复用，零重复构造）
 * ============================================================================ */

function pushRailingSegment(guardEntries, glassEntries, ax, az, bx, bz, yBase = 0, postSpacing = 3.0) {
  const prims = getUnitPrimitives();
  const dx = bx - ax;
  const dz = bz - az;
  const len = Math.hypot(dx, dz);
  if (len < 0.2) return;
  const yaw = Math.atan2(dx, dz);
  const mx = (ax + bx) * 0.5;
  const mz = (az + bz) * 0.5;

  // 底部实心踢脚石坎 (0.14m × 0.16m)
  guardEntries.push({
    geo: prims.box,
    pos: [mx, yBase + 0.08, mz],
    rot: [0, yaw, 0],
    scale: [0.14, 0.16, len + 0.08],
    color: PALETTE.concreteMid,
  });
  // 中部水平钢横杆 (0.06m × 0.05m)
  guardEntries.push({
    geo: prims.box,
    pos: [mx, yBase + 0.62, mz],
    rot: [0, yaw, 0],
    scale: [0.06, 0.05, len],
    color: PALETTE.steelMid,
  });
  // 顶部实心蜜糖木扶手 (0.12m × 0.07m)
  guardEntries.push({
    geo: prims.box,
    pos: [mx, yBase + 1.18, mz],
    rot: [0, yaw, 0],
    scale: [0.12, 0.07, len + 0.08],
    color: PALETTE.woodWarm,
  });

  // 3D 钢立柱（每隔 ~3m 一根，两端必有）
  const nSpans = Math.max(1, Math.round(len / postSpacing));
  for (let i = 0; i <= nSpans; i++) {
    const t = i / nSpans;
    const px = ax + dx * t;
    const pz = az + dz * t;
    guardEntries.push({
      geo: prims.box,
      pos: [px, yBase + 0.60, pz],
      rot: [0, yaw, 0],
      scale: [0.09, 1.16, 0.09],
      color: PALETTE.steelDark,
    });
  }

  // 3D 钢化玻璃栏板（厚 0.04m）
  glassEntries.push({
    geo: prims.box,
    pos: [mx, yBase + 0.65, mz],
    rot: [0, yaw, 0],
    scale: [0.04, 0.92, Math.max(0.1, len - 0.10)],
  });
}

function getSharedPlatformPrototypes() {
  return getOrCreateCached(PROTO_CACHE, 'sharedPlatformProtos', () => {
    const prims = getUnitPrimitives();

    // -----------------------------------------------------------------------
    // A. 主站台活动屏蔽门左右门扇（3 车门合批为左 1 Mesh + 右 1 Mesh，共 2 Draw Calls）
    // -----------------------------------------------------------------------
    const leftDoorEntries = [];
    const rightDoorEntries = [];
    const leafW = 0.07;
    const leafH = 1.24;
    const leafLen = 1.28;
    for (const dz of STATION_DIMS.psdDoorOffsets) {
      const gL = new THREE.BoxGeometry(leafW, leafH, leafLen);
      const gR = new THREE.BoxGeometry(leafW, leafH, leafLen);
      leftDoorEntries.push({
        geo: gL,
        pos: [-HALF_WID + 0.16, leafH * 0.5 + 0.03, dz - leafLen * 0.5 - 0.01],
        keepUv: true,
        disposeSource: true,
      });
      rightDoorEntries.push({
        geo: gR,
        pos: [-HALF_WID + 0.16, leafH * 0.5 + 0.03, dz + leafLen * 0.5 + 0.01],
        keepUv: true,
        disposeSource: true,
      });
    }
    const psdLeftGeo = mergeWithVertexColors(leftDoorEntries, { name: 'MonorailPSDLeftProto' });
    const psdRightGeo = mergeWithVertexColors(rightDoorEntries, { name: 'MonorailPSDRightProto' });

    // -----------------------------------------------------------------------
    // B. 近景站台小品合批原型（4 张《千与千寻》蜜糖橡木复古长椅 + 2 座站名立牌框 + 2 座路线图灯箱框）
    // -----------------------------------------------------------------------
    const propEntries = [];
    const benchZs = [-16.4, -7.2, 7.2, 16.4];
    for (const bz of benchZs) {
      const bx = 2.35;
      // 3 条实木座板
      for (const sOff of [-0.22, 0.0, 0.22]) {
        propEntries.push({
          geo: prims.box,
          pos: [bx + sOff, 0.46, bz],
          scale: [0.18, 0.06, 2.55],
          color: PALETTE.woodWarm,
        });
      }
      // 复古深红/暖木靠背双横板（朝向轨道面观景）
      propEntries.push({
        geo: prims.box,
        pos: [bx + 0.34, 0.78, bz],
        rot: [0, 0, -0.14],
        scale: [0.06, 0.16, 2.55],
        color: PALETTE.woodWarm,
      });
      propEntries.push({
        geo: prims.box,
        pos: [bx + 0.38, 0.98, bz],
        rot: [0, 0, -0.14],
        scale: [0.06, 0.14, 2.55],
        color: PALETTE.woodDeep,
      });
      // 3 组深黛铸铁腿与扶手
      for (const legZ of [-1.08, 0, 1.08]) {
        propEntries.push({
          geo: prims.box,
          pos: [bx, 0.23, bz + legZ],
          scale: [0.64, 0.46, 0.08],
          color: PALETTE.steelDark,
        });
        propEntries.push({
          geo: prims.box,
          pos: [bx + 0.30, 0.70, bz + legZ],
          rot: [0, 0, -0.14],
          scale: [0.07, 0.68, 0.07],
          color: PALETTE.steelDark,
        });
      }
      // 两侧香槟金扶手
      for (const armZ of [-1.24, 1.24]) {
        propEntries.push({
          geo: prims.box,
          pos: [bx + 0.02, 0.64, bz + armZ],
          scale: [0.62, 0.06, 0.07],
          color: PALETTE.goldTrim,
        });
      }
    }

    // 2 座站台两端站名立柱图腾（lz = ±18.8m）
    for (const tz of [-18.8, 18.8]) {
      propEntries.push({
        geo: prims.box,
        pos: [2.65, 1.35, tz],
        scale: [0.24, 2.70, 0.88],
        color: PALETTE.steelDark,
      });
      propEntries.push({
        geo: prims.box,
        pos: [2.65, 2.74, tz],
        scale: [0.30, 0.10, 0.96],
        color: PALETTE.goldTrim,
      });
      propEntries.push({
        geo: prims.box,
        pos: [2.65, 0.10, tz],
        scale: [0.38, 0.20, 1.06],
        color: PALETTE.concreteMid,
      });
    }

    // 2 座发光环形路线图灯箱基座（lz = ±4.5m，紧贴外侧护栏内，不挡通道）
    for (const mz of [-4.5, 4.5]) {
      propEntries.push({
        geo: prims.box,
        pos: [3.12, 1.38, mz],
        scale: [0.20, 1.48, 2.32],
        color: PALETTE.steelDark,
      });
      propEntries.push({
        geo: prims.box,
        pos: [3.12, 0.34, mz - 0.85],
        scale: [0.14, 0.68, 0.14],
        color: PALETTE.steelMid,
      });
      propEntries.push({
        geo: prims.box,
        pos: [3.12, 0.34, mz + 0.85],
        scale: [0.14, 0.68, 0.14],
        color: PALETTE.steelMid,
      });
    }

    // 悬吊 LED 到站大屏金属壳体与双吊杆（lz = 0, ly = 3.65m）
    propEntries.push({
      geo: prims.box,
      pos: [-0.35, 3.62, 0],
      scale: [0.22, 1.12, 3.96],
      color: PALETTE.steelDark,
    });
    propEntries.push({
      geo: prims.box,
      pos: [-0.35, 4.20, 0],
      scale: [0.26, 0.07, 4.02],
      color: PALETTE.goldTrim,
    });
    for (const hangZ of [-1.45, 1.45]) {
      propEntries.push({
        geo: prims.box,
        pos: [-0.35, 4.72, hangZ],
        scale: [0.07, 1.20, 0.07],
        color: PALETTE.steelMid,
      });
    }

    // 6 座柳州洋紫荆花箱（分布于长椅两侧与站台两端，暖石基座+蜜糖木槽+常绿灌丛+粉紫洋紫荆花团，绝不挡通道与车门）
    const planterZs = [-19.85, -13.6, -9.6, 9.6, 13.6, 19.85];
    for (let p = 0; p < planterZs.length; p++) {
      const pz = planterZs[p];
      const px = 2.48;
      // 暖石基座 + 蜜糖木花槽 + 香槟金压顶 + 种植土面
      propEntries.push({
        geo: prims.box,
        pos: [px, 0.08, pz],
        scale: [0.78, 0.16, 1.42],
        color: PALETTE.concreteMid,
      });
      propEntries.push({
        geo: prims.box,
        pos: [px, 0.36, pz],
        scale: [0.70, 0.42, 1.32],
        color: PALETTE.woodWarm,
      });
      propEntries.push({
        geo: prims.box,
        pos: [px, 0.59, pz],
        scale: [0.76, 0.06, 1.38],
        color: PALETTE.goldTrim,
      });
      propEntries.push({
        geo: prims.box,
        pos: [px, 0.58, pz],
        scale: [0.62, 0.05, 1.24],
        color: PALETTE.soilDark,
      });

      // 3 团饱满常绿冠丛（低模球体柔和成簇）
      const foliageSpecs = [
        [px - 0.04, 0.88, pz - 0.34, 0.30, 0.28, 0.32, PALETTE.foliageDark],
        [px + 0.03, 0.96, pz + 0.02, 0.36, 0.34, 0.38, PALETTE.foliageLight],
        [px - 0.02, 0.86, pz + 0.36, 0.29, 0.26, 0.31, PALETTE.foliageDark],
      ];
      for (const [fx, fy, fz, sx, sy, sz, col] of foliageSpecs) {
        propEntries.push({
          geo: prims.sphereFoliage,
          pos: [fx, fy, fz],
          scale: [sx, sy, sz],
          color: col,
        });
      }

      // 3 簇粉白洋紫荆花团点缀枝顶（柳州城市灵魂色彩）
      const flip = p % 2 === 0 ? 1 : -1;
      const blossomSpecs = [
        [px - 0.14 * flip, 1.18, pz - 0.24, 0.20, 0.17, 0.21, PALETTE.bauhiniaPink],
        [px + 0.10 * flip, 1.26, pz + 0.06, 0.23, 0.19, 0.23, PALETTE.bauhiniaMagenta],
        [px - 0.08 * flip, 1.12, pz + 0.34, 0.19, 0.16, 0.20, PALETTE.bauhiniaBlush],
      ];
      for (const [bx, by, bz, sx, sy, sz, col] of blossomSpecs) {
        propEntries.push({
          geo: prims.sphereBlossom,
          pos: [bx, by, bz],
          scale: [sx, sy, sz],
          color: col,
        });
      }
    }

    // 2 座复古双面悬吊车站时钟（挂于 lz = ±12m 弧形拱肋下、横向偏移至 lx = +1.82m，与中央 lx∈[-1.30,+1.30] LED 到站屏零遮挡并列可读）
    const clockX = 1.82;
    const clockY = 3.56;
    for (const cz of [-12.0, 12.0]) {
      // 双根深黛钢吊杆（上接弧形拱肋 lx≈1.82 处 ly≈5.22m）
      for (const hx of [clockX - 0.20, clockX + 0.20]) {
        propEntries.push({
          geo: prims.box,
          pos: [hx, 4.58, cz],
          scale: [0.05, 1.32, 0.05],
          color: PALETTE.steelDark,
        });
      }
      // 顶部连接横杠与古铜挂耳
      propEntries.push({
        geo: prims.box,
        pos: [clockX, clockY + 0.42, cz],
        scale: [0.56, 0.08, 0.12],
        color: PALETTE.goldTrim,
      });
      // 圆柱形古铜时钟表壳（轴线沿 ±Z，前后双面装圆形表盘）
      propEntries.push({
        geo: prims.cyl12,
        pos: [clockX, clockY, cz],
        rot: [Math.PI * 0.5, 0, 0],
        scale: [0.84, 0.18, 0.84],
        color: PALETTE.clockBronze,
      });
      // 外缘香槟金装饰腰环
      propEntries.push({
        geo: prims.cyl12,
        pos: [clockX, clockY, cz],
        rot: [Math.PI * 0.5, 0, 0],
        scale: [0.90, 0.08, 0.90],
        color: PALETTE.goldTrim,
      });
    }

    // 4 块站台钢柱建筑诗意副标题铭牌背框（固定于外侧钢柱 lz = -12, -6, +6, +12 面向站台一侧）
    for (const nz of [-12, -6, 6, 12]) {
      propEntries.push({
        geo: prims.box,
        pos: [3.02, 2.05, nz],
        scale: [0.08, 0.76, 0.92],
        color: PALETTE.goldTrim,
      });
    }

    const detailPropsGeo = mergeWithVertexColors(propEntries, { name: 'MonorailDetailPropsProto' });

    // -----------------------------------------------------------------------
    // C. 观光电梯玻璃轿厢原型（2.35m × 2.55m × 2.35m）
    // -----------------------------------------------------------------------
    const cabGeo = new THREE.BoxGeometry(2.35, 2.55, 2.35);
    cabGeo.name = 'MonorailElevatorCabProto';

    return {
      psdLeftGeo,
      psdRightGeo,
      detailPropsGeo,
      cabGeo,
    };
  });
}

/* ============================================================================
 * 5. 单座车站完整几何组装（合并为严格 <= 10 可见 Mesh，远景 >260m 仅 5 Mesh）
 * ============================================================================ */

function buildStationLocalGeometry(station, route, mapCtx, sharedProtos, worldCollision = null) {
  const prims = getUnitPrimitives();
  const waterY = mapCtx && Number.isFinite(mapCtx.waterY) ? mapCtx.waterY : DEFAULT_WATER_Y;
  const sampleHeight = (x, z) => {
    if (mapCtx && typeof mapCtx.sampleHeight === 'function') {
      const h = mapCtx.sampleHeight(x, z);
      if (Number.isFinite(h)) return h;
    }
    return -2.2;
  };
  const isInRiver = (x, z) =>
    Boolean(mapCtx && typeof mapCtx.isInRiver === 'function' && mapCtx.isInRiver(x, z));

  // 使用 36m 弦向拟合（覆盖整列 3 编组列车长度）+ 全长 [-21m, +21m] 零侵入外推补偿，
  // 确保直线高架站台在全部 8 站任意一端均与 3.1m 宽车体保持 >= 0.15m 净隙，彻底杜绝车体穿模！
  const pBack = route.sampleAtDistance(station.s - 18.0).pos;
  const pFwd = route.sampleAtDistance(station.s + 18.0).pos;
  const chordTan = new THREE.Vector3(pFwd.x - pBack.x, 0, pFwd.z - pBack.z);
  if (chordTan.lengthSq() > 1e-6) {
    chordTan.normalize();
  } else {
    chordTan.set(station.tangent.x, 0, station.tangent.z).normalize();
  }
  // chordRight = chordTan × (0, 1, 0) = (-tz, 0, tx)
  const chordRight = new THREE.Vector3(-chordTan.z, 0, chordTan.x).normalize();

  // 严格右手系局部基：+X = outward (指向陆地/电梯), +Y = worldUp, +Z = along = cross(outward, up)
  const outward = chordRight.clone().multiplyScalar(station.platformSide).normalize();
  const up = new THREE.Vector3(0, 1, 0);
  const along = new THREE.Vector3().crossVectors(outward, up).normalize();
  const stationYaw = Math.atan2(along.x, along.z);

  let maxTrackOutward = 0;
  for (let ds = -HALF_LEN; ds <= HALF_LEN; ds += 1.5) {
    const sp = route.sampleAtDistance(station.s + ds).pos;
    const proj = (sp.x - station.pos.x) * outward.x + (sp.z - station.pos.z) * outward.z;
    if (proj > maxTrackOutward) maxTrackOutward = proj;
  }

  const platformFloorY = station.platformFloorY;
  const pc = new THREE.Vector3(
    station.pos.x + outward.x * (STATION_DIMS.trackEdgeOffset + HALF_WID + maxTrackOutward),
    platformFloorY,
    station.pos.z + outward.z * (STATION_DIMS.trackEdgeOffset + HALF_WID + maxTrackOutward)
  );

  // 电梯中心在站台局部坐标中的 X 偏移（始终沿 +outward，lz = 0）
  const dxElev = station.elevatorPos.x - pc.x;
  const dzElev = station.elevatorPos.z - pc.z;
  // 东门站紧贴人行道。让连桥缩到 1.4 米，出梯点仍在连桥和主甲板的重叠段。
  const isBayview = station.id === BAYVIEW_STATION.id;
  const minLink = isBayview ? 1.4 : 2.8;
  const elevLocalX = Math.max(HALF_WID + SHAFT_HALF + minLink, dxElev * outward.x + dzElev * outward.z);

  const localToWorldXZ = (lx, lz) => [
    pc.x + outward.x * lx + along.x * lz,
    pc.z + outward.z * lx + along.z * lz,
  ];
  const [elevWorldX, elevWorldZ] = localToWorldXZ(elevLocalX, 0);
  const terrainY = sampleHeight(elevWorldX, elevWorldZ);
  const groundY = isBayview ? station.groundEntry.y : terrainY;
  const groundLocalY = groundY - platformFloorY; // 负值，通常 -14m ~ -28m

  // =========================================================================
  // 1) MonorailStationPlatformDeck（可行走表面：主站台 + 车门登车过渡踏板 + 空中连桥 + 街面电梯前坪）
  // =========================================================================
  const deckEntries = [];

  // 主站台实心厚板 (42m × 7.5m × 0.65m, 顶面严格位于 ly = 0)
  deckEntries.push({
    geo: makeUvMappedBox(STATION_DIMS.platformWidth, SLAB_H, STATION_DIMS.platformLength, 0, 0.5, 1, 1, true),
    pos: [0, -SLAB_H * 0.5, 0],
    keepUv: true,
    disposeSource: true,
  });

  // 3 处屏蔽门登车防踏空渡板（若线路有微小弧度，在门洞处自然向车门侧延伸至留 0.16m 净隙，零穿模零大缝）
  const trainDirSign = along.dot(chordTan) >= 0 ? 1 : -1;
  for (const dz of STATION_DIMS.psdDoorOffsets) {
    const ds = dz * trainDirSign;
    const sp = route.sampleAtDistance(station.s + ds).pos;
    const trackLocalX = (sp.x - pc.x) * outward.x + (sp.z - pc.z) * outward.z;
    // 列车外缘靠近站台侧位于 trackLocalX + 1.55；留 0.16m 净隙 -> 渡板边缘止于 trackLocalX + 1.71
    const targetLipX = trackLocalX + 1.71;
    const lipSpan = (-HALF_WID) - targetLipX;
    if (lipSpan > 0.08 && lipSpan < 1.15) {
      deckEntries.push({
        geo: makeUvMappedBox(lipSpan + 0.10, 0.24, 2.75, 0, 0, 1, 0.48, false),
        pos: [-HALF_WID - lipSpan * 0.5 + 0.05, -0.12, dz],
        keepUv: true,
        disposeSource: true,
      });
    }
  }

  // 空中连桥走道板（无缝搭接主站台外缘 lx=+3.40m 至电梯井口 lx=elevLocalX-1.25m）
  const walkX0 = HALF_WID - 0.35;
  const walkX1 = elevLocalX - SHAFT_HALF + 0.35;
  const walkLen = Math.max(2.0, walkX1 - walkX0);
  const walkMidX = (walkX0 + walkX1) * 0.5;
  deckEntries.push({
    geo: makeUvMappedBox(walkLen, SLAB_H, STATION_DIMS.walkwayWidth, 0, 0, 1, 0.48, false),
    pos: [walkMidX, -SLAB_H * 0.5, 0],
    keepUv: true,
    disposeSource: true,
  });

  // 街面电梯入口花岗岩迎宾前坪（位于电梯井 +localX 侧，顶面高出地面 0.04m，零绊脚）
  const apronX0 = elevLocalX + SHAFT_HALF - 0.15;
  const apronLen = 3.80;
  // 填实地形与抬高人行道之间的高差，前坪顶面和物理地面保持一致。
  const apronH = 0.16 + Math.max(0, groundY - terrainY);
  deckEntries.push({
    geo: makeUvMappedBox(apronLen, apronH, 4.60, 0, 0, 1, 0.48, false),
    pos: [apronX0 + apronLen * 0.5, groundLocalY + 0.04 - apronH / 2, 0],
    keepUv: true,
    disposeSource: true,
  });

  const deckGeo = mergeWithVertexColors(deckEntries, { name: `MonorailDeck_${station.id}` });

  // =========================================================================
  // 2) MonorailStationGuardrail（实体障碍护栏 + 固定屏蔽门立框 + 电梯井封闭侧墙）
  // =========================================================================
  const guardEntries = [];
  const glassEntries = [];

  // 2a. 主站台外侧护栏（lx = +3.65m，在中央连桥接口 lz ∈ [-2.10, +2.10] 留出 4.2m 宽净口）
  pushRailingSegment(guardEntries, glassEntries, HALF_WID - 0.10, -HALF_LEN + 0.10, HALF_WID - 0.10, -WALKWAY_HALF_W, 0, 3.0);
  pushRailingSegment(guardEntries, glassEntries, HALF_WID - 0.10, WALKWAY_HALF_W, HALF_WID - 0.10, HALF_LEN - 0.10, 0, 3.0);

  // 2b. 主站台两端封端护栏（lz = ±20.90m）
  pushRailingSegment(guardEntries, glassEntries, -HALF_WID + 0.14, -HALF_LEN + 0.10, HALF_WID - 0.10, -HALF_LEN + 0.10, 0, 2.5);
  pushRailingSegment(guardEntries, glassEntries, -HALF_WID + 0.14, HALF_LEN - 0.10, HALF_WID - 0.10, HALF_LEN - 0.10, 0, 2.5);

  // 2c. 空中连桥双侧护栏（lz = ±2.02m，沿 walkX0+0.35 到电梯井西面）
  const railX0 = HALF_WID - 0.10;
  const railX1 = elevLocalX - SHAFT_HALF;
  if (railX1 > railX0 + 0.2) {
    pushRailingSegment(guardEntries, glassEntries, railX0, -WALKWAY_HALF_W + 0.08, railX1, -WALKWAY_HALF_W + 0.08, 0, 3.0);
    pushRailingSegment(guardEntries, glassEntries, railX0, WALKWAY_HALF_W - 0.08, railX1, WALKWAY_HALF_W - 0.08, 0, 3.0);
  }

  // 2d. 轨道侧半高屏蔽门固定段（PSD, 1.32m 高，留出 3 处 2.60m 净宽车门洞：-12.1 / 0 / +12.1m）
  const psdX = -HALF_WID + 0.16;
  const halfDoor = STATION_DIMS.psdDoorClearWidth * 0.5; // 1.30m
  const fixedSpans = [
    [-HALF_LEN + 0.10, -12.1 - halfDoor],
    [-12.1 + halfDoor, 0 - halfDoor],
    [0 + halfDoor, 12.1 - halfDoor],
    [12.1 + halfDoor, HALF_LEN - 0.10],
  ];
  for (const [z0, z1] of fixedSpans) {
    const segLen = z1 - z0;
    const zm = (z0 + z1) * 0.5;
    // 底部深钢踢脚台
    guardEntries.push({
      geo: prims.box,
      pos: [psdX, 0.15, zm],
      scale: [0.16, 0.30, segLen],
      color: PALETTE.steelDark,
    });
    // 顶部机箱门眉（贯穿固定段）
    guardEntries.push({
      geo: prims.box,
      pos: [psdX, STATION_DIMS.psdHeight - 0.07, zm],
      scale: [0.18, 0.14, segLen + 0.08],
      color: PALETTE.steelMid,
    });
    // 固定段间隔钢立柱
    const nDiv = Math.max(2, Math.round(segLen / 3.0));
    for (let k = 0; k <= nDiv; k++) {
      const pz = z0 + (segLen * k) / nDiv;
      guardEntries.push({
        geo: prims.box,
        pos: [psdX, STATION_DIMS.psdHeight * 0.5, pz],
        scale: [0.14, STATION_DIMS.psdHeight, 0.14],
        color: PALETTE.steelDark,
      });
    }
    // 固定段钢化玻璃嵌板（厚 0.05m）
    glassEntries.push({
      geo: prims.box,
      pos: [psdX, 0.76, zm],
      scale: [0.05, 0.88, Math.max(0.1, segLen - 0.14)],
    });
  }

  // 2e. 观光电梯井结构四隅角柱与封闭侧壁（地面 +localX 入口与站台 -localX 出口完全敞开，零卡人）
  const shaftBottomY = groundLocalY - 1.5;
  const shaftTopY = 4.35;
  const shaftTotalH = shaftTopY - shaftBottomY;
  const shaftMidY = (shaftBottomY + shaftTopY) * 0.5;

  // 4 根贯通角钢立柱
  for (const sx of [-SHAFT_HALF, SHAFT_HALF]) {
    for (const sz of [-SHAFT_HALF, SHAFT_HALF]) {
      guardEntries.push({
        geo: prims.box,
        pos: [elevLocalX + sx, shaftMidY, sz],
        scale: [0.26, shaftTotalH, 0.26],
        color: PALETTE.steelDark,
      });
    }
  }
  // 两侧低段护板（防穿入井道，南北两侧 lz = ±SHAFT_HALF，地面层与站台层各做实心侧栏）
  for (const sz of [-SHAFT_HALF, SHAFT_HALF]) {
    guardEntries.push({
      geo: prims.box,
      pos: [elevLocalX, groundLocalY + 1.25, sz],
      scale: [STATION_DIMS.elevatorShaftSize - 0.24, 2.50, 0.14],
      color: PALETTE.steelMid,
    });
    guardEntries.push({
      geo: prims.box,
      pos: [elevLocalX, 1.25, sz],
      scale: [STATION_DIMS.elevatorShaftSize - 0.24, 2.50, 0.14],
      color: PALETTE.steelMid,
    });
  }
  // 地面层井道背面封板（-localX 侧防从后方闯入井道）
  guardEntries.push({
    geo: prims.box,
    pos: [elevLocalX - SHAFT_HALF, groundLocalY + 1.35, 0],
    scale: [0.14, 2.70, STATION_DIMS.elevatorShaftSize - 0.24],
    color: PALETTE.steelMid,
  });
  // 站台层井道外侧背面封板（+localX 侧防越过电梯井坠落）
  guardEntries.push({
    geo: prims.box,
    pos: [elevLocalX + SHAFT_HALF, 1.35, 0],
    scale: [0.14, 2.70, STATION_DIMS.elevatorShaftSize - 0.24],
    color: PALETTE.steelMid,
  });

  const guardGeo = mergeWithVertexColors(guardEntries, { name: `MonorailGuardrail_${station.id}` });

  // =========================================================================
  // 3) MonorailStationCanopyStructure（曲拱钢构雨棚/天花，obstacle=false）
  //    + MonorailStationStructuralPiers（地面混凝土桥墩/承台/街面图腾柱/站台钢立柱，obstacle=true）
  // =========================================================================
  const archEntries = [];
  const solidStructEntries = [];
  const glowEntries = [];
  const landFootings = [];

  // 3a. 主站台边缘造型裙梁与轨道侧橡胶防撞条
  archEntries.push({
    geo: prims.box,
    pos: [0, -SLAB_H - 0.18, 0],
    scale: [STATION_DIMS.platformWidth - 0.4, 0.36, STATION_DIMS.platformLength - 0.4],
    color: PALETTE.concreteMid,
  });
  archEntries.push({
    geo: prims.box,
    pos: [-HALF_WID - 0.04, -0.14, 0],
    scale: [0.12, 0.18, STATION_DIMS.platformLength],
    color: PALETTE.bumperDark,
  });
  // 空中连桥两侧钢箱腹板收边梁
  for (const wz of [-WALKWAY_HALF_W - 0.06, WALKWAY_HALF_W + 0.06]) {
    archEntries.push({
      geo: prims.box,
      pos: [walkMidX, -SLAB_H * 0.5 - 0.06, wz],
      scale: [walkLen, 0.58, 0.18],
      color: PALETTE.steelMid,
    });
  }

  // 3b. 7 榀赛博-吉卜力弧形钢构拱肋 + Y 型悬挑主柱（lz = -18, -12, -6, 0, +6, +12, +18m）
  const ribZs = [-18, -12, -6, 0, 6, 12, 18];
  const archXs = [3.45, 2.75, 1.85, 0.85, -0.20, -1.25, -2.25, -3.15, -3.75];
  const archYs = [4.05, 4.72, 5.22, 5.52, 5.62, 5.50, 5.24, 4.88, 4.55];

  for (let r = 0; r < ribZs.length; r++) {
    const rz = ribZs[r];
    // 外侧雕塑感钢柱（避开中央连桥入口，中央柱退至 ±3.25 两侧或用门架跨过）
    const isPortalCenter = r === 3; // rz = 0 正对连桥入口，两侧由 rz = ±6 撑托，中央改用挑臂！
    if (!isPortalCenter) {
      // 主斜柱（拆入 solidStructEntries 参与实体碰撞）
      solidStructEntries.push({
        geo: prims.box,
        pos: [3.22, 2.05, rz],
        scale: [0.32, 4.10, 0.32],
        color: PALETTE.steelDark,
      });
      // 柱脚香槟金抱箍
      solidStructEntries.push({
        geo: prims.box,
        pos: [3.22, 0.18, rz],
        scale: [0.46, 0.36, 0.46],
        color: PALETTE.concreteMid,
      });
      // Y 型上斜撑（高于人头，留在雨棚结构桶中）
      archEntries.push({
        geo: prims.box,
        pos: [2.52, 3.85, rz],
        rot: [0, 0, 0.62],
        scale: [0.20, 1.95, 0.20],
        color: PALETTE.steelMid,
      });
    }

    // 弧形主拱肋分段（8 段真实 3D 矩形盒断面，零纸片）
    for (let s = 0; s < archXs.length - 1; s++) {
      const x0 = archXs[s], y0 = archYs[s];
      const x1 = archXs[s + 1], y1 = archYs[s + 1];
      const segLen = Math.hypot(x1 - x0, y1 - y0);
      const ang = Math.atan2(y1 - y0, x1 - x0);
      archEntries.push({
        geo: prims.box,
        pos: [(x0 + x1) * 0.5, (y0 + y1) * 0.5, rz],
        rot: [0, 0, ang],
        scale: [segLen + 0.12, 0.30, 0.26],
        color: PALETTE.steelDark,
      });
    }
  }

  // 纵向主脊梁、外挑檐口与《千与千寻》暖木吸音吊顶条
  for (const idx of [0, 2, 4, 6, 8]) {
    archEntries.push({
      geo: prims.box,
      pos: [archXs[idx], archYs[idx] - 0.04, 0],
      scale: [0.22, 0.22, STATION_DIMS.platformLength - 1.2],
      color: idx === 0 || idx === 8 ? PALETTE.steelMid : PALETTE.steelDark,
    });
  }
  // 站台后半段弧顶下挂暖橡木格栅条（营造浓郁暖调车站氛围）
  for (const woodIdx of [1, 2, 3]) {
    const wx = (archXs[woodIdx] + archXs[woodIdx + 1]) * 0.5;
    const wy = (archYs[woodIdx] + archYs[woodIdx + 1]) * 0.5 - 0.18;
    const ang = Math.atan2(archYs[woodIdx + 1] - archYs[woodIdx], archXs[woodIdx + 1] - archXs[woodIdx]);
    archEntries.push({
      geo: prims.box,
      pos: [wx, wy, 0],
      rot: [0, 0, ang],
      scale: [0.82, 0.07, STATION_DIMS.platformLength - 2.4],
      color: PALETTE.woodWarm,
    });
  }

  // 3c. 弧形半透明采光顶天窗玻璃（厚 0.07m，铺满全部 8 段拱面）
  for (let s = 0; s < archXs.length - 1; s++) {
    const x0 = archXs[s], y0 = archYs[s];
    const x1 = archXs[s + 1], y1 = archYs[s + 1];
    const segLen = Math.hypot(x1 - x0, y1 - y0);
    const ang = Math.atan2(y1 - y0, x1 - x0);
    glassEntries.push({
      geo: prims.box,
      pos: [(x0 + x1) * 0.5, (y0 + y1) * 0.5 + 0.14, 0],
      rot: [0, 0, ang],
      scale: [segLen + 0.05, 0.07, STATION_DIMS.platformLength - 1.8],
    });
  }

  // 3d. 空中连桥遮阳拱肋与玻璃采光顶
  const walkRibCount = Math.max(2, Math.round(walkLen / 5.5) + 1);
  for (let i = 0; i < walkRibCount; i++) {
    const rx = walkX0 + 0.6 + ((walkLen - 1.2) * i) / Math.max(1, walkRibCount - 1);
    for (const side of [-1, 1]) {
      archEntries.push({
        geo: prims.box,
        pos: [rx, 1.85, side * (WALKWAY_HALF_W + 0.04)],
        scale: [0.18, 3.70, 0.18],
        color: PALETTE.steelDark,
      });
    }
    archEntries.push({
      geo: prims.box,
      pos: [rx, 3.72, 0],
      scale: [0.20, 0.22, STATION_DIMS.walkwayWidth + 0.55],
      color: PALETTE.steelDark,
    });
  }
  for (const side of [-1, 1]) {
    archEntries.push({
      geo: prims.box,
      pos: [walkMidX, 3.68, side * (WALKWAY_HALF_W + 0.16)],
      scale: [walkLen, 0.18, 0.16],
      color: PALETTE.steelMid,
    });
  }
  glassEntries.push({
    geo: prims.box,
    pos: [walkMidX, 3.84, 0],
    scale: [walkLen, 0.06, STATION_DIMS.walkwayWidth + 0.35],
  });

  // 3e. 观光电梯井水平环箍钢梁、顶冠机房、透明幕墙与街面入口雨棚
  const ringStep = 3.6;
  const ringCount = Math.max(3, Math.floor(shaftTotalH / ringStep));
  for (let i = 0; i <= ringCount; i++) {
    const ry = groundLocalY + (i * (shaftTopY - groundLocalY)) / ringCount;
    // 跳过地面与站台门洞正中横梁
    if (Math.abs(ry - (groundLocalY + 1.4)) < 1.1 || Math.abs(ry - 1.4) < 1.1) continue;
    for (const sx of [-SHAFT_HALF, SHAFT_HALF]) {
      archEntries.push({
        geo: prims.box,
        pos: [elevLocalX + sx, ry, 0],
        scale: [0.16, 0.16, STATION_DIMS.elevatorShaftSize],
        color: PALETTE.steelMid,
      });
    }
    for (const sz of [-SHAFT_HALF, SHAFT_HALF]) {
      archEntries.push({
        geo: prims.box,
        pos: [elevLocalX, ry, sz],
        scale: [STATION_DIMS.elevatorShaftSize, 0.16, 0.16],
        color: PALETTE.steelMid,
      });
    }
  }
  // 电梯井顶冠机房（带阶梯收分）
  archEntries.push({
    geo: prims.box,
    pos: [elevLocalX, shaftTopY + 0.28, 0],
    scale: [STATION_DIMS.elevatorShaftSize + 0.55, 0.56, STATION_DIMS.elevatorShaftSize + 0.55],
    color: PALETTE.steelDark,
  });
  archEntries.push({
    geo: prims.box,
    pos: [elevLocalX, shaftTopY + 0.64, 0],
    scale: [STATION_DIMS.elevatorShaftSize + 0.15, 0.22, STATION_DIMS.elevatorShaftSize + 0.15],
    color: PALETTE.concreteLight,
  });
  // 电梯井底部实心基础台座
  archEntries.push({
    geo: prims.box,
    pos: [elevLocalX, groundLocalY - 0.85, 0],
    scale: [STATION_DIMS.elevatorShaftSize + 0.70, 1.70, STATION_DIMS.elevatorShaftSize + 0.70],
    color: PALETTE.concreteMid,
  });

  // 电梯井四面全景玻璃幕墙（避开地面 +X 入口 2.8m 与站台 -X 出口 2.8m）
  const shaftGlassH = shaftTopY - groundLocalY;
  const shaftGlassMidY = (shaftTopY + groundLocalY) * 0.5;
  for (const sz of [-SHAFT_HALF + 0.03, SHAFT_HALF - 0.03]) {
    glassEntries.push({
      geo: prims.box,
      pos: [elevLocalX, shaftGlassMidY, sz],
      scale: [STATION_DIMS.elevatorShaftSize - 0.30, shaftGlassH, 0.05],
    });
  }
  // +X 地面侧幕墙（从地面门洞顶 groundLocalY + 2.85 向上延伸至塔顶）
  const frontGlassH = Math.max(0.5, shaftTopY - (groundLocalY + 2.85));
  glassEntries.push({
    geo: prims.box,
    pos: [elevLocalX + SHAFT_HALF - 0.03, groundLocalY + 2.85 + frontGlassH * 0.5, 0],
    scale: [0.05, frontGlassH, STATION_DIMS.elevatorShaftSize - 0.30],
  });
  // -X 站台侧幕墙（地面至站台底板下）
  const rearGlassH = Math.max(0.5, (-0.10) - groundLocalY);
  glassEntries.push({
    geo: prims.box,
    pos: [elevLocalX - SHAFT_HALF + 0.03, groundLocalY + rearGlassH * 0.5, 0],
    scale: [0.05, rearGlassH, STATION_DIMS.elevatorShaftSize - 0.30],
  });

  // 街面电梯入口挑檐雨棚（向 +localX 伸出 3.5m，宽 4.6m，高 3.3m）
  const entryCanopyX = elevLocalX + SHAFT_HALF + 1.65;
  archEntries.push({
    geo: prims.box,
    pos: [entryCanopyX, groundLocalY + 3.28, 0],
    scale: [3.55, 0.28, 4.75],
    color: PALETTE.steelDark,
  });
  archEntries.push({
    geo: prims.box,
    pos: [entryCanopyX, groundLocalY + 3.12, 0],
    scale: [3.25, 0.08, 4.35],
    color: PALETTE.woodWarm,
  });
  // 入口雨棚前缘两根细钢柱（间距 4.2m，敞开迎客不挡路）
  for (const pz of [-2.12, 2.12]) {
    archEntries.push({
      geo: prims.box,
      pos: [elevLocalX + SHAFT_HALF + 3.22, groundLocalY + 1.60, pz],
      scale: [0.22, 3.20, 0.22],
      color: PALETTE.steelDark,
    });
  }
  // 入口发光招牌灯箱外壳（位于雨棚正面眉额）
  archEntries.push({
    geo: prims.box,
    pos: [elevLocalX + SHAFT_HALF + 3.45, groundLocalY + 3.52, 0],
    scale: [0.24, 0.96, 4.20],
    color: PALETTE.steelDark,
  });

  // 街面独立高耸车站地标图腾柱（高 6.6m，立于电梯入口前坪一侧 lz = +3.05m，拆入 solidStructEntries 参与实体碰撞）
  const totemX = elevLocalX + SHAFT_HALF + 3.55;
  const totemZ = 3.05;
  solidStructEntries.push({
    geo: prims.box,
    pos: [totemX, groundLocalY + 0.24, totemZ],
    scale: [0.76, 0.48, 1.44],
    color: PALETTE.concreteMid,
  });
  solidStructEntries.push({
    geo: prims.box,
    pos: [totemX, groundLocalY + 3.45, totemZ],
    scale: [0.40, 6.10, 1.12],
    color: PALETTE.steelDark,
  });
  solidStructEntries.push({
    geo: prims.box,
    pos: [totemX, groundLocalY + 6.56, totemZ],
    scale: [0.50, 0.16, 1.26],
    color: PALETTE.goldTrim,
  });

  // 3f. 车站主体下部承托桥墩（lz = -15, 0, +15m）与长连桥水中/陆地支撑墩（全部拆入 solidStructEntries 参与实体碰撞）
  const addSupportPier = (lx, lz, topLocalY, isMainBent) => {
    const [wx, wz] = localToWorldXZ(lx, lz);
    const water = isInRiver(wx, wz);
    const groundAtPier = sampleHeight(wx, wz);
    const bottomWorldY = water ? waterY - 6.0 : groundAtPier - 2.2;
    const bottomLocalY = bottomWorldY - platformFloorY;
    const pierH = Math.max(2.0, topLocalY - bottomLocalY);
    const pierMidY = (topLocalY + bottomLocalY) * 0.5;

    if (isMainBent) {
      // 主站台雕塑感双柱门架墩 + 挑臂托梁（同时承托站台板与单轨箱梁底部 ly = -2.35m）
      for (const px of [-1.45, 1.85]) {
        solidStructEntries.push({
          geo: prims.box,
          pos: [lx + px, pierMidY, lz],
          scale: [1.15, pierH, 1.35],
          color: PALETTE.concreteLight,
        });
      }
      // 站台主承托横梁
      archEntries.push({
        geo: prims.box,
        pos: [lx + 0.15, topLocalY - 0.55, lz],
        scale: [6.80, 1.10, 1.55],
        color: PALETTE.concreteMid,
      });
      // 向轨道箱梁底部伸出的悬臂钢混托梁（按该断面实际轨心位置承托 y = routePos.y - 0.9 = platformFloorY - 2.35m）
      const pierTrackSample = route.sampleAtDistance(station.s + lz * trainDirSign).pos;
      const trackLocalXAtPier =
        (pierTrackSample.x - pc.x) * outward.x + (pierTrackSample.z - pc.z) * outward.z;
      const beamSpan = Math.abs(trackLocalXAtPier - (-1.45)) + 0.9;
      archEntries.push({
        geo: prims.box,
        pos: [(trackLocalXAtPier + (-1.45)) * 0.5, -2.80, lz],
        scale: [beamSpan, 0.90, 1.35],
        color: PALETTE.concreteLight,
      });
      // 轨道正下方支座墩帽
      archEntries.push({
        geo: prims.box,
        pos: [trackLocalXAtPier, -2.55, lz],
        scale: [1.55, 0.42, 1.45],
        color: PALETTE.concreteDark,
      });
    } else {
      // 空中连桥纤细圆角混凝土独柱墩
      solidStructEntries.push({
        geo: prims.cyl12,
        pos: [lx, pierMidY, lz],
        scale: [1.25, pierH, 1.25],
        color: PALETTE.concreteLight,
      });
      archEntries.push({
        geo: prims.box,
        pos: [lx, topLocalY - 0.35, lz],
        scale: [1.55, 0.70, STATION_DIMS.walkwayWidth + 0.2],
        color: PALETTE.concreteMid,
      });
    }

    if (water) {
      // 水中墩圆弧防撞承台（严丝合缝坐落于 waterY = -5.0m，致敬《千与千寻》海上铁路）
      const waterLocalY = waterY - platformFloorY;
      const caissonR = isMainBent ? 2.55 : 1.35;
      solidStructEntries.push({
        geo: prims.cyl12,
        pos: [lx + (isMainBent ? 0.20 : 0), waterLocalY + 0.35, lz],
        scale: [caissonR * 2, 2.40, isMainBent ? 2.85 : caissonR * 2],
        color: PALETTE.caissonStone,
      });
      // 水面微光青色水位环（夜景水上站倒影绝美）
      glowEntries.push({
        geo: makeGlowRing(isMainBent ? 1.95 : 1.42, 0.12, 0.14, 16, 1),
        pos: [lx + (isMainBent ? 0.20 : 0), waterLocalY + 0.62, lz],
        keepUv: true,
        disposeSource: true,
      });
    } else {
      // 陆地墩倒角承台基座（同时记录精确局部包围盒与顶面世界标高，供步行顶面站立 + 侧面实体碰撞防穿入）
      let effectiveGround = groundAtPier;
      if (worldCollision && typeof worldCollision.sampleWalkableY === 'function') {
        const ws = worldCollision.sampleWalkableY(wx, wz, groundAtPier, { stepUp: 0.9 });
        if (ws && !ws.inWaterBlocked && Number.isFinite(ws.y) && ws.y > effectiveGround && ws.y <= groundAtPier + 0.85) {
          effectiveGround = ws.y;
        }
      }
      const footLocalY = effectiveGround - platformFloorY;
      const footX = lx + (isMainBent ? 0.20 : 0);
      const footW = isMainBent ? 5.20 : 2.10;
      const footD = isMainBent ? 2.30 : 2.10;
      const footH = 0.90;
      solidStructEntries.push({
        geo: prims.box,
        pos: [footX, footLocalY + 0.25, lz],
        scale: [footW, footH, footD],
        color: PALETTE.concreteDark,
      });
      landFootings.push({
        lx: footX,
        lz,
        halfX: footW * 0.5,
        halfZ: footD * 0.5,
        topY: effectiveGround + 0.25 + footH * 0.5,
        baseY: effectiveGround + 0.25 - footH * 0.5,
      });
    }
  };

  // 主站台 3 座结构桥墩
  for (const pierZ of [-15.0, 0.0, 15.0]) {
    addSupportPier(0, pierZ, -SLAB_H - 0.18, true);
  }
  // 长连桥中段支撑墩（超过 12m 时每 ~13m 补 1 根，风情港/东堤/文庙水上站稳固接地入水）
  if (walkLen > 12.0) {
    const nWalkPiers = Math.max(1, Math.floor(walkLen / 13.0));
    for (let i = 1; i <= nWalkPiers; i++) {
      const px = walkX0 + (walkLen * i) / (nWalkPiers + 1);
      addSupportPier(px, 0, -SLAB_H, false);
    }
  }

  // =========================================================================
  // 4) MonorailStationGlowEmissive（全站暖金檐下灯带 + 赛博青轮廓灯条 + 地面迎宾光环）
  // =========================================================================
  // 暖琥珀檐下双灯带 (band 0)
  glowEntries.push({
    geo: makeGlowBox(0.14, 0.10, STATION_DIMS.platformLength - 1.6, 0),
    pos: [2.85, 4.46, 0],
    keepUv: true,
    disposeSource: true,
  });
  glowEntries.push({
    geo: makeGlowBox(0.14, 0.10, STATION_DIMS.platformLength - 1.6, 0),
    pos: [-2.85, 4.72, 0],
    keepUv: true,
    disposeSource: true,
  });
  // 连桥顶棚暖琥珀灯带
  glowEntries.push({
    geo: makeGlowBox(Math.max(1.2, walkLen - 0.6), 0.08, 0.12, 0),
    pos: [walkMidX, 3.58, -WALKWAY_HALF_W + 0.22],
    keepUv: true,
    disposeSource: true,
  });
  glowEntries.push({
    geo: makeGlowBox(Math.max(1.2, walkLen - 0.6), 0.08, 0.12, 0),
    pos: [walkMidX, 3.58, WALKWAY_HALF_W - 0.22],
    keepUv: true,
    disposeSource: true,
  });
  // 街面雨棚底面暖金迎宾灯槽
  glowEntries.push({
    geo: makeGlowBox(0.16, 0.08, 3.80, 0),
    pos: [entryCanopyX, groundLocalY + 3.06, 0],
    keepUv: true,
    disposeSource: true,
  });

  // 赛博柳江青外缘檐口灯带 (band 1)
  glowEntries.push({
    geo: makeGlowBox(0.12, 0.12, STATION_DIMS.platformLength - 0.8, 1),
    pos: [3.55, 4.02, 0],
    keepUv: true,
    disposeSource: true,
  });
  glowEntries.push({
    geo: makeGlowBox(0.12, 0.12, STATION_DIMS.platformLength - 0.8, 1),
    pos: [-3.84, 4.52, 0],
    keepUv: true,
    disposeSource: true,
  });
  // 3 处屏蔽门门楣状态光条 + 地面微光候车箭头（严丝合缝对齐 3 组车门，零绊脚、夜景绝美）
  for (const dz of STATION_DIMS.psdDoorOffsets) {
    glowEntries.push({
      geo: makeGlowBox(0.10, 0.07, 2.55, 1),
      pos: [psdX + 0.08, STATION_DIMS.psdHeight + 0.04, dz],
      keepUv: true,
      disposeSource: true,
    });
    // 地面发光双人字登车引导箭头（指向轨道 -X 侧）
    for (const rowOff of [-2.12, -1.62]) {
      const band = rowOff < -1.9 ? 1 : 0; // 外层赛博青 + 内层暖金呼应
      glowEntries.push({
        geo: makeGlowBox(0.56, 0.024, 0.10, band),
        pos: [rowOff, 0.015, dz - 0.24],
        rot: [0, 0.62, 0],
        keepUv: true,
        disposeSource: true,
      });
      glowEntries.push({
        geo: makeGlowBox(0.56, 0.024, 0.10, band),
        pos: [rowOff, 0.015, dz + 0.24],
        rot: [0, -0.62, 0],
        keepUv: true,
        disposeSource: true,
      });
    }
    // 车门两侧细发光候车边界线
    for (const qSide of [-1.18, 1.18]) {
      glowEntries.push({
        geo: makeGlowBox(1.15, 0.02, 0.06, 1),
        pos: [-1.92, 0.014, dz + qSide],
        keepUv: true,
        disposeSource: true,
      });
    }
  }
  // 街面独立图腾柱双侧霓虹青光边 + 顶部暖金信标光带
  for (const tzSide of [-0.59, 0.59]) {
    glowEntries.push({
      geo: makeGlowBox(0.10, 5.95, 0.08, 1),
      pos: [totemX, groundLocalY + 3.45, totemZ + tzSide],
      keepUv: true,
      disposeSource: true,
    });
  }
  glowEntries.push({
    geo: makeGlowBox(0.46, 0.14, 1.24, 0),
    pos: [totemX, groundLocalY + 6.40, totemZ],
    keepUv: true,
    disposeSource: true,
  });
  // 观光电梯井四角垂直赛博青光柱 + 塔冠紫荆霓虹光环 (band 1 & band 2)
  for (const sx of [-SHAFT_HALF - 0.08, SHAFT_HALF + 0.08]) {
    for (const sz of [-SHAFT_HALF - 0.08, SHAFT_HALF + 0.08]) {
      glowEntries.push({
        geo: makeGlowBox(0.08, shaftTopY - groundLocalY, 0.08, 1),
        pos: [elevLocalX + sx, (shaftTopY + groundLocalY) * 0.5, sz],
        keepUv: true,
        disposeSource: true,
      });
    }
  }
  // 电梯塔冠洋紫荆紫光带 (band 2)
  for (const side of [-1, 1]) {
    glowEntries.push({
      geo: makeGlowBox(STATION_DIMS.elevatorShaftSize + 0.62, 0.12, 0.10, 2),
      pos: [elevLocalX, shaftTopY + 0.42, side * (SHAFT_HALF + 0.30)],
      keepUv: true,
      disposeSource: true,
    });
    glowEntries.push({
      geo: makeGlowBox(0.10, 0.12, STATION_DIMS.elevatorShaftSize + 0.62, 2),
      pos: [elevLocalX + side * (SHAFT_HALF + 0.30), shaftTopY + 0.42, 0],
      keepUv: true,
      disposeSource: true,
    });
  }
  // 地面迎宾双层清晰发光光环（外圈赛博青 1.90m + 内圈暖琥珀 1.32m + 4 象限刻度，街面远看极具地标感）
  const groundPadLocalX = elevLocalX + SHAFT_HALF + ENTRY_PAD_OFFSET;
  glowEntries.push({
    geo: makeGlowRing(1.90, 0.14, 0.04, 24, 1),
    pos: [groundPadLocalX, groundLocalY + 0.06, 0],
    keepUv: true,
    disposeSource: true,
  });
  glowEntries.push({
    geo: makeGlowRing(1.32, 0.09, 0.04, 20, 0),
    pos: [groundPadLocalX, groundLocalY + 0.06, 0],
    keepUv: true,
    disposeSource: true,
  });
  for (const [dx, dz, rw, rd] of [
    [1.62, 0, 0.34, 0.10],
    [-1.62, 0, 0.34, 0.10],
    [0, 1.62, 0.10, 0.34],
    [0, -1.62, 0.10, 0.34],
  ]) {
    glowEntries.push({
      geo: makeGlowBox(rw, 0.04, rd, 1),
      pos: [groundPadLocalX + dx, groundLocalY + 0.06, dz],
      keepUv: true,
      disposeSource: true,
    });
  }
  // 站台电梯口迎宾光环（引导下电梯/返回地面）
  const platformPadLocalX = elevLocalX - SHAFT_HALF - 1.35;
  glowEntries.push({
    geo: makeGlowRing(1.25, 0.12, 0.04, 20, 1),
    pos: [platformPadLocalX, 0.03, 0],
    keepUv: true,
    disposeSource: true,
  });

  // =========================================================================
  // 5) MonorailStationSignBoard（1024×512 六合一：LED大屏 + 街面灯箱 + 路线图 + 街面高图腾 + 柱铭牌 + 复古吊钟）
  // =========================================================================
  const signEntries = [];

  // 5a. 悬吊双面 LED 到站大屏（左半区 u: 0.004..0.496, v: 0.650..0.998）
  signEntries.push({
    geo: makeSignPanelBox(3.76, 0.96, 0.26, 0.004, 0.650, 0.496, 0.998),
    pos: [-0.35, 3.62, 0],
    rot: [0, Math.PI * 0.5, 0],
    keepUv: true,
    disposeSource: true,
  });
  for (const sz of [-10.0, 10.0]) {
    signEntries.push({
      geo: makeSignPanelBox(2.60, 0.76, 0.16, 0.004, 0.650, 0.496, 0.998),
      pos: [0.0, 3.72, sz],
      rot: [0, 0, 0],
      keepUv: true,
      disposeSource: true,
    });
  }

  // 5b. 街面电梯入口发光灯箱「龙城云轨 · <站名>」（u: 0.004..0.496, v: 0.385..0.639）
  signEntries.push({
    geo: makeSignPanelBox(3.96, 0.84, 0.28, 0.004, 0.385, 0.496, 0.639),
    pos: [elevLocalX + SHAFT_HALF + 3.45, groundLocalY + 3.52, 0],
    rot: [0, Math.PI * 0.5, 0],
    keepUv: true,
    disposeSource: true,
  });

  // 5c. 站台 2 座路线图灯箱面板（u: 0.004..0.496, v: 0.004..0.372）
  for (const mz of [-4.5, 4.5]) {
    signEntries.push({
      geo: makeSignPanelBox(2.14, 1.30, 0.24, 0.004, 0.004, 0.496, 0.372),
      pos: [3.12, 1.38, mz],
      rot: [0, Math.PI * 0.5, 0],
      keepUv: true,
      disposeSource: true,
    });
  }

  // 5d. 站台两端站名立牌灯箱面板（采用右上区建筑铭牌样式）
  for (const tz of [-18.8, 18.8]) {
    signEntries.push({
      geo: makeSignPanelBox(0.80, 0.66, 0.28, 0.709, 0.518, 0.994, 0.996),
      pos: [2.65, 2.08, tz],
      rot: [0, Math.PI * 0.5, 0],
      keepUv: true,
      disposeSource: true,
    });
  }

  // 5e. 站台 4 座钢柱建筑铭牌（展示各站诗意副标题，u: 0.709..0.994, v: 0.518..0.996）
  for (const nz of [-12, -6, 6, 12]) {
    signEntries.push({
      geo: makeSignPanelBox(0.86, 0.68, 0.12, 0.709, 0.518, 0.994, 0.996),
      pos: [3.00, 2.05, nz],
      rot: [0, Math.PI * 0.5, 0],
      keepUv: true,
      disposeSource: true,
    });
  }

  // 5f. 2 座复古双面悬吊车站时钟圆表盘（与表壳同步位于 lx = +1.82m, ly = 3.56m，零遮挡 LED 到站屏）
  for (const cz of [-12.0, 12.0]) {
    signEntries.push({
      geo: makeClockDialDisc(0.37, 0.723, 0.000, 0.973, 0.500, 12),
      pos: [1.82, 3.56, cz + 0.098],
      rot: [0, 0, 0],
      keepUv: true,
      disposeSource: true,
    });
    signEntries.push({
      geo: makeClockDialDisc(0.37, 0.723, 0.000, 0.973, 0.500, 12),
      pos: [1.82, 3.56, cz - 0.098],
      rot: [0, Math.PI, 0],
      keepUv: true,
      disposeSource: true,
    });
  }

  // 5g. 街面独立发光车站图腾柱双面竖向大灯箱（高 4.75m × 宽 0.96m，u: 0.506..0.698, v: 0.004..0.996）
  signEntries.push({
    geo: makeSignPanelBox(0.96, 4.75, 0.46, 0.506, 0.004, 0.698, 0.996),
    pos: [totemX, groundLocalY + 3.55, totemZ],
    rot: [0, Math.PI * 0.5, 0],
    keepUv: true,
    disposeSource: true,
  });

  const canopyGeo = mergeWithVertexColors(archEntries, { name: `MonorailCanopy_${station.id}` });
  const structGeo = mergeWithVertexColors(solidStructEntries, { name: `MonorailStructPiers_${station.id}` });
  const glassGeo = mergeWithVertexColors(glassEntries, { name: `MonorailGlass_${station.id}` });
  const glowGeo = mergeWithVertexColors(glowEntries, { name: `MonorailGlow_${station.id}` });
  const signGeo = mergeWithVertexColors(signEntries, { name: `MonorailSign_${station.id}` });

  // 精确世界坐标元数据
  const [gPadX, gPadZ] = localToWorldXZ(groundPadLocalX, 0);
  const groundPadPos = new THREE.Vector3(gPadX, isBayview ? groundY + 0.04 : sampleHeight(gPadX, gPadZ), gPadZ);
  const [pPadX, pPadZ] = localToWorldXZ(platformPadLocalX, 0);
  const platformLandingPos = new THREE.Vector3(pPadX, platformFloorY, pPadZ);

  const psdDoorCentersWorld = STATION_DIMS.psdDoorOffsets.map((dz) => {
    const [wx, wz] = localToWorldXZ(-HALF_WID + 0.16, dz);
    return new THREE.Vector3(wx, platformFloorY, wz);
  });

  const groundEntryPos = new THREE.Vector3(elevWorldX, groundY, elevWorldZ);

  return {
    platformCenter: pc,
    outward,
    along,
    stationYaw,
    elevLocalX,
    groundLocalY,
    groundEntryPos,
    groundPadPos,
    platformLandingPos,
    groundExitYaw: Math.atan2(outward.x, outward.z),
    platformExitYaw: Math.atan2(-outward.x, -outward.z),
    psdDoorCentersWorld,
    landFootings,
    deckGeo,
    guardGeo,
    canopyGeo,
    structGeo,
    glassGeo,
    glowGeo,
    signGeo,
    sharedProtos,
  };
}

/* ============================================================================
 * 6. 主工厂导出：createSkyMonorailStations({ route, mapCtx })
 * ============================================================================ */

export function createSkyMonorailStations({ route, mapCtx = null, worldCollision = null } = {}) {
  if (!route || !Array.isArray(route.stations)) {
    throw new Error('[SkyMonorailStations] valid route with stations[] is required');
  }

  const root = new THREE.Group();
  root.name = 'SkyMonorailStations';

  const mats = getSharedMaterials();
  const sharedProtos = getSharedPlatformPrototypes();
  const stationsMeta = [];
  const stationControllers = [];

  for (let i = 0; i < route.stations.length; i++) {
    const st = route.stations[i];
    const built = buildStationLocalGeometry(st, route, mapCtx, sharedProtos, worldCollision);
    const signAtlas = createLazyStationSignAtlas(st, route.stations);

    const signMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: signAtlas.texture,
      emissive: 0xffffff,
      emissiveMap: signAtlas.texture,
      emissiveIntensity: 0.72,
      roughness: 0.32,
      metalness: 0.08,
    });
    signMat.name = `MonorailStationSignMat_${i}`;
    signMat.userData.skipAnimeOutline = true;
    signAtlas.bindMaterial(signMat);

    const stGroup = new THREE.Group();
    stGroup.name = `SkyMonorailStation_${i}_${st.id}`;
    stGroup.position.copy(built.platformCenter);
    stGroup.rotation.set(0, built.stationYaw, 0);

    // 1. 可行走厚石材站台 + 连桥 + 街面前坪 (walkable = true, obstacle = false)
    const deckMesh = new THREE.Mesh(built.deckGeo, mats.deckMat);
    deckMesh.name = 'MonorailStationPlatformDeck';
    deckMesh.castShadow = false;
    deckMesh.receiveShadow = true;
    deckMesh.userData.walkable = true;
    deckMesh.userData.obstacle = false;
    stGroup.add(deckMesh);

    // 2. 实体 3D 安全护栏 + 固定屏蔽门框架 + 电梯井封闭侧壁 (walkable = false, obstacle = true)
    const guardMesh = new THREE.Mesh(built.guardGeo, mats.archMat);
    guardMesh.name = 'MonorailStationGuardrail';
    guardMesh.castShadow = false;
    guardMesh.receiveShadow = true;
    guardMesh.userData.walkable = false;
    guardMesh.userData.obstacle = true;
    stGroup.add(guardMesh);

    // 3. 弧形钢构穹顶雨棚（高于人头，walkable = false, obstacle = false）
    const canopyMesh = new THREE.Mesh(built.canopyGeo, mats.archMat);
    canopyMesh.name = 'MonorailStationCanopyStructure';
    canopyMesh.castShadow = true;
    canopyMesh.receiveShadow = true;
    canopyMesh.userData.walkable = false;
    canopyMesh.userData.obstacle = false;
    stGroup.add(canopyMesh);

    // 3b. 实体下部混凝土桥墩 + 承台 + 6.6m 街面图腾柱 + 6 根站台钢立柱（walkable = false, obstacle = true）
    const structMesh = new THREE.Mesh(built.structGeo, mats.archMat);
    structMesh.name = 'MonorailStationStructuralPiers';
    structMesh.castShadow = true;
    structMesh.receiveShadow = true;
    structMesh.userData.walkable = false;
    structMesh.userData.obstacle = true;
    stGroup.add(structMesh);

    // 4. 穹顶天窗 + 护栏玻璃 + 固定屏蔽门玻璃 + 电梯井全景玻璃 (walkable = false, obstacle = false)
    const glassMesh = new THREE.Mesh(built.glassGeo, mats.glassMat);
    glassMesh.name = 'MonorailStationCanopyGlass';
    glassMesh.castShadow = false;
    glassMesh.receiveShadow = false;
    glassMesh.userData.walkable = false;
    glassMesh.userData.obstacle = false;
    glassMesh.userData.skipAnimeOutline = true;
    stGroup.add(glassMesh);

    // 5. 全站自发光暖金/赛博青/紫荆紫灯带 (walkable = false, obstacle = false, 0 动态灯)
    const glowMesh = new THREE.Mesh(built.glowGeo, mats.emissiveMat);
    glowMesh.name = 'MonorailStationGlowStrip';
    glowMesh.castShadow = false;
    glowMesh.receiveShadow = false;
    glowMesh.userData.walkable = false;
    glowMesh.userData.obstacle = false;
    glowMesh.userData.skipAnimeOutline = true;
    stGroup.add(glowMesh);

    // --- 近景细节容器（超出 260m 自动隐藏，全城仅近身 1 站满血渲染）---
    const detailGroup = new THREE.Group();
    detailGroup.name = `MonorailStationDetail_${i}`;
    detailGroup.userData.walkable = false;
    detailGroup.userData.obstacle = false;

    // 6. 复古蜜糖木长椅 + 站名立牌框 + LED 屏壳体（共享缓存原型，实体碰撞）
    const propsMesh = new THREE.Mesh(sharedProtos.detailPropsGeo, mats.archMat);
    propsMesh.name = 'MonorailStationDetailProps';
    propsMesh.castShadow = false;
    propsMesh.receiveShadow = true;
    propsMesh.userData.walkable = false;
    propsMesh.userData.obstacle = true;
    propsMesh.userData.isThinBarrier = true;
    detailGroup.add(propsMesh);
    for (const bz of [-16.4, -7.2, 7.2, 16.4]) addBench(detailGroup, 2.31, 0.49, bz, -Math.PI / 2, 2.55, '站台长椅');

    // 7. 动态 LED 到站屏 + 街面灯箱 + 环线图灯箱（1 Draw Call）
    const signMesh = new THREE.Mesh(built.signGeo, signMat);
    signMesh.name = 'MonorailStationSignBoard';
    signMesh.castShadow = false;
    signMesh.receiveShadow = false;
    signMesh.userData.walkable = false;
    signMesh.userData.obstacle = false;
    signMesh.userData.skipAnimeOutline = true;
    detailGroup.add(signMesh);

    // 8 & 9. 3 组联动半高玻璃活动屏蔽门（左/右合批各 1 Mesh，开门时零碰撞阻挡）
    const psdLeftMesh = new THREE.Mesh(sharedProtos.psdLeftGeo, mats.psdDoorMat);
    psdLeftMesh.name = 'MonorailStationPSDDoorLeftGlassWall';
    psdLeftMesh.userData.walkable = false;
    psdLeftMesh.userData.obstacle = false;
    psdLeftMesh.userData.skipAnimeOutline = true;
    detailGroup.add(psdLeftMesh);

    const psdRightMesh = new THREE.Mesh(sharedProtos.psdRightGeo, mats.psdDoorMat);
    psdRightMesh.name = 'MonorailStationPSDDoorRightGlassWall';
    psdRightMesh.userData.walkable = false;
    psdRightMesh.userData.obstacle = false;
    psdRightMesh.userData.skipAnimeOutline = true;
    detailGroup.add(psdRightMesh);

    // 10. 观光电梯玻璃轿厢（井道内平滑升降动画）
    const elevCabMesh = new THREE.Mesh(sharedProtos.cabGeo, mats.cabMat);
    elevCabMesh.name = 'MonorailStationElevatorCabGlassWall';
    const cabMinY = built.groundLocalY + 1.32;
    const cabMaxY = 1.32;
    elevCabMesh.position.set(built.elevLocalX, cabMinY, 0);
    elevCabMesh.userData.walkable = false;
    elevCabMesh.userData.obstacle = false;
    elevCabMesh.userData.skipAnimeOutline = true;
    detailGroup.add(elevCabMesh);

    stGroup.add(detailGroup);
    root.add(stGroup);

    const walkableBounds = {
      stationIndex: i,
      platformCenter: built.platformCenter.clone(),
      platformFloorY: st.platformFloorY,
      outward: built.outward.clone(),
      along: built.along.clone(),
      stationYaw: built.stationYaw,
      platform: {
        minX: -HALF_WID + 0.25,
        maxX: HALF_WID - 0.25,
        minZ: -HALF_LEN + 0.30,
        maxZ: HALF_LEN - 0.30,
      },
      walkway: {
        minX: HALF_WID - 0.35,
        maxX: built.elevLocalX - SHAFT_HALF - 0.20,
        minZ: -WALKWAY_HALF_W + 0.25,
        maxZ: WALKWAY_HALF_W - 0.25,
      },
      psdDoorOffsets: [...STATION_DIMS.psdDoorOffsets],
      psdDoorHalfWidth: STATION_DIMS.psdDoorClearWidth * 0.5,
      worldToStationLocal(worldPos, out = { x: 0, y: 0, z: 0 }) {
        const dx = worldPos.x - built.platformCenter.x;
        const dz = worldPos.z - built.platformCenter.z;
        out.x = dx * built.outward.x + dz * built.outward.z;
        out.y = worldPos.y - st.platformFloorY;
        out.z = dx * built.along.x + dz * built.along.z;
        return out;
      },
      isPointOnPlatform(worldPos, margin = 0.2) {
        const dx = worldPos.x - built.platformCenter.x;
        const dz = worldPos.z - built.platformCenter.z;
        const lx = dx * built.outward.x + dz * built.outward.z;
        const lz = dx * built.along.x + dz * built.along.z;
        const onMain =
          lx >= -HALF_WID + 0.15 - margin &&
          lx <= HALF_WID - 0.15 + margin &&
          lz >= -HALF_LEN + 0.20 - margin &&
          lz <= HALF_LEN - 0.20 + margin;
        const onWalk =
          lx >= HALF_WID - 0.45 &&
          lx <= built.elevLocalX - SHAFT_HALF - 0.10 + margin &&
          Math.abs(lz) <= WALKWAY_HALF_W - 0.15 + margin;
        return onMain || onWalk;
      },
    };

    const meta = {
      stationIndex: i,
      id: st.id,
      name: st.name,
      englishName: st.englishName,
      subtitle: st.subtitle,
      scenicNote: st.scenicNote,
      station: st,
      group: stGroup,
      platformCenter: built.platformCenter.clone(),
      platformFloorY: st.platformFloorY,
      outward: built.outward.clone(),
      along: built.along.clone(),
      tangent: st.tangent.clone(),
      stationYaw: built.stationYaw,
      elevLocalX: built.elevLocalX,
      groundEntry: built.groundEntryPos.clone(),
      groundPadPos: built.groundPadPos.clone(),
      groundExitYaw: built.groundExitYaw,
      platformLandingPos: built.platformLandingPos.clone(),
      platformExitYaw: built.platformExitYaw,
      psdDoorOffsets: [...STATION_DIMS.psdDoorOffsets],
      psdDoorCentersWorld: built.psdDoorCentersWorld,
      landFootings: built.landFootings || [],
      walkableBounds,
    };
    stationsMeta.push(meta);

    stationControllers.push({
      index: i,
      meta,
      stGroup,
      detailGroup,
      signMat,
      signAtlas,
      psdLeftMesh,
      psdRightMesh,
      elevCabMesh,
      cabMinY,
      cabMaxY,
      cabProgress: 0,       // 0 = 地面, 1 = 站台
      cabTarget: null,      // 若玩家乘梯则立刻平滑驶向目标楼层
      cabOverrideTimer: 0,
      doorOpenCurrent: 0,
      screenDoorPhase: null,
      screenCooldown: (i * 0.12) % STATION_DIMS.screenUpdateIntervalSec,
    });
  }

  const cullDistSq = STATION_DIMS.detailCullDistance * STATION_DIMS.detailCullDistance;
  const screenDistSq = STATION_DIMS.screenUpdateDistance * STATION_DIMS.screenUpdateDistance;
  const signLoadDistSq = SIGN_LOAD_DIST_M * SIGN_LOAD_DIST_M;
  const signUnloadDistSq = SIGN_UNLOAD_DIST_M * SIGN_UNLOAD_DIST_M;

  /**
   * 外部可调用：玩家按 F 乘观光电梯时让对应轿厢立刻平滑驶向目标层
   */
  function triggerElevatorRide(stationIndex, mode = 'to-platform') {
    const ctrl = stationControllers[stationIndex];
    if (!ctrl) return;
    ctrl.cabTarget = mode === 'to-platform' ? 1 : 0;
    ctrl.cabOverrideTimer = 6.0;
  }

  /**
   * 逐帧更新（屏蔽门联动、远距裁剪、1Hz 局部 LED 到站屏刷新、夜景发光强度与电梯轿厢动画）
   */
  function update(dt = 0.016, worldTimeSec = 0, nightFactor = 0, trainStates = null, cameraPos = null) {
    const safeDt = Math.max(0.001, Math.min(0.1, Number.isFinite(dt) ? dt : 0.016));
    const nf = THREE.MathUtils.clamp(Number.isFinite(nightFactor) ? nightFactor : 0, 0, 1);

    // 1. 昼夜共享自发光材质平滑增强（0 盏动态光源！）
    const pulse = 0.94 + 0.06 * Math.sin(worldTimeSec * 2.2);
    mats.emissiveMat.emissiveIntensity = THREE.MathUtils.lerp(0.42, 1.85, nf) * pulse;
    mats.cabMat.emissiveIntensity = THREE.MathUtils.lerp(0.28, 1.15, nf);

    const states = Array.isArray(trainStates) ? trainStates : route.getAllTrainStates(worldTimeSec);
    const hasCam = Boolean(cameraPos && Number.isFinite(cameraPos.x) && Number.isFinite(cameraPos.z));

    for (let i = 0; i < stationControllers.length; i++) {
      const ctrl = stationControllers[i];
      const pc = ctrl.meta.platformCenter;

      let distSq = 0;
      if (hasCam) {
        const dx = cameraPos.x - pc.x;
        const dz = cameraPos.z - pc.z;
        distSq = dx * dx + dz * dz;
        if (distSq < signLoadDistSq) {
          ctrl.signAtlas.ensureLoaded();
        } else if (distSq > signUnloadDistSq) {
          ctrl.signAtlas.release();
        }
        const showDetail = distSq <= cullDistSq;
        if (ctrl.detailGroup.visible !== showDetail) {
          ctrl.detailGroup.visible = showDetail;
        }
        if (!showDetail) continue;
      } else {
        ctrl.signAtlas.ensureLoaded();
        ctrl.detailGroup.visible = true;
      }

      // 2. 联动当前停靠列车的车门开合度（0..1），平滑滑动 3 组半高屏蔽门
      let targetDoorOpen = 0;
      let doorPhase = null;
      for (let t = 0; t < states.length; t++) {
        const tr = states[t];
        if (tr && tr.phase === 'docked' && tr.stationIndex === i) {
          doorPhase = getTrainDoorPhase(tr);
          if (tr.doorOpen > targetDoorOpen) targetDoorOpen = tr.doorOpen;
        }
      }
      const doorLerp = 1 - Math.exp(-safeDt * 12.0);
      ctrl.doorOpenCurrent += (targetDoorOpen - ctrl.doorOpenCurrent) * doorLerp;
      if (Math.abs(targetDoorOpen - ctrl.doorOpenCurrent) < 0.002) {
        ctrl.doorOpenCurrent = targetDoorOpen;
      }
      const slide = ctrl.doorOpenCurrent * STATION_DIMS.psdDoorSlideDist;
      ctrl.psdLeftMesh.position.z = -slide;
      ctrl.psdRightMesh.position.z = slide;

      // 3. 标牌亮度随昼夜平滑联动
      ctrl.signMat.emissiveIntensity = THREE.MathUtils.lerp(0.58, 1.35, nf);

      // 4. 观光电梯玻璃轿厢平缓观景运行（或响应玩家乘梯）
      if (ctrl.cabOverrideTimer > 0 && ctrl.cabTarget !== null) {
        ctrl.cabOverrideTimer -= safeDt;
        const cabLerp = 1 - Math.exp(-safeDt * 2.8);
        ctrl.cabProgress += (ctrl.cabTarget - ctrl.cabProgress) * cabLerp;
      } else {
        // 舒缓余弦观景往返（周期 26s，上下层停顿柔和）
        const phase = (worldTimeSec * 0.24 + i * 1.15) % (Math.PI * 2);
        const idleTarget = 0.5 - 0.5 * Math.cos(phase);
        ctrl.cabProgress += (idleTarget - ctrl.cabProgress) * (1 - Math.exp(-safeDt * 2.0));
      }
      ctrl.elevCabMesh.position.y = THREE.MathUtils.lerp(ctrl.cabMinY, ctrl.cabMaxY, ctrl.cabProgress);

      // 5. 近处的到站屏约每秒刷新一次，车门状态切换时立即更新。
      if (!hasCam || distSq <= screenDistSq) {
        ctrl.screenCooldown -= safeDt;
        if (ctrl.screenCooldown <= 0 || ctrl.screenDoorPhase !== doorPhase) {
          ctrl.screenDoorPhase = doorPhase;
          ctrl.screenCooldown = STATION_DIMS.screenUpdateIntervalSec;
          const nextArr = route.getNextArrivalForStation(i, worldTimeSec);
          const isArriving = Boolean(
            nextArr && nextArr.state && nextArr.state.phase === 'arriving' && nextArr.state.nextStationIndex === i
          );
          ctrl.signAtlas.redrawArrival(nextArr ? nextArr.etaSec : 0, doorPhase, isArriving, worldTimeSec);
        }
      }
    }
  }

  /**
   * 检测玩家是否靠近任意车站的街面观光电梯厅或高架站台电梯口（半径 4.5m）
   */
  function getNearbyElevator(playerPos) {
    if (!playerPos || !Number.isFinite(playerPos.x) || !Number.isFinite(playerPos.z)) return null;
    const px = playerPos.x;
    const py = Number.isFinite(playerPos.y) ? playerPos.y : 0;
    const pz = playerPos.z;
    const maxR = STATION_DIMS.elevatorTriggerRadius;

    let best = null;
    let bestDist = Infinity;

    for (let i = 0; i < stationsMeta.length; i++) {
      const m = stationsMeta[i];

      // A. 检查街面电梯厅（同时匹配地面迎宾环与井道中心，从任意方向走近均可顺畅触发）
      const gY = m.groundPadPos.y;
      if (Math.abs(py - gY) <= 4.0) {
        const dPad = Math.hypot(px - m.groundPadPos.x, pz - m.groundPadPos.z);
        const dShaft = Math.hypot(px - m.groundEntry.x, pz - m.groundEntry.z);
        const dist = Math.min(dPad, dShaft);
        if (dist <= maxR && dist < bestDist) {
          bestDist = dist;
          best = {
            stationIndex: i,
            station: m.station,
            mode: 'to-platform',
            targetPos: new THREE.Vector3(
              m.platformLandingPos.x,
              m.platformFloorY + 0.05,
              m.platformLandingPos.z
            ),
            targetYaw: m.platformExitYaw,
            label: `乘观光电梯上「${m.name}」站台`,
            distance: dist,
          };
        }
      }

      // B. 检查高架站台电梯口
      if (Math.abs(py - m.platformFloorY) <= 4.0) {
        const dLand = Math.hypot(px - m.platformLandingPos.x, pz - m.platformLandingPos.z);
        const dTop = Math.hypot(px - m.station.elevatorPos.x, pz - m.station.elevatorPos.z);
        const dist = Math.min(dLand, dTop);
        if (dist <= maxR && dist < bestDist) {
          bestDist = dist;
          best = {
            stationIndex: i,
            station: m.station,
            mode: 'to-ground',
            targetPos: new THREE.Vector3(
              m.groundPadPos.x,
              m.groundPadPos.y + 0.05,
              m.groundPadPos.z
            ),
            targetYaw: m.groundExitYaw,
            label: `乘观光电梯返回「${m.name}」地面`,
            distance: dist,
          };
        }
      }
    }

    return best;
  }

  /**
   * 获取指定车站的高架可行走区域边界与局部坐标转换工具
   */
  function getStationWalkableBounds(stationIndex) {
    const m = stationsMeta[stationIndex];
    return m ? m.walkableBounds : null;
  }

  // 计算体检指标
  const measured = measureAsset(root);
  const perStationMeasured = stationsMeta.length > 0 ? measureAsset(stationsMeta[0].group) : measured;

  const stats = {
    stationCount: stationsMeta.length,
    totalMeshes: measured.meshes,
    visibleMeshesLOD0PerStation: perStationMeasured.visMeshes,
    visibleMeshesFarPerStation: 5,
    totalTriangles: measured.tris,
    avgTrianglesPerStation: Math.round(measured.tris / Math.max(1, stationsMeta.length)),
    maxPartTris: measured.maxPartTris,
    uniqueMaterials: measured.uniqueMats,
    uniqueGeometries: measured.uniqueGeos,
    shadowsPerStation: perStationMeasured.shadows,
    lights: measured.lights,
    psdDoorOffsets: [...STATION_DIMS.psdDoorOffsets],
  };

  function setStationAdOverlay(stationIndex, drawFn = null) {
    const idx = Math.floor(Number(stationIndex));
    const ctrl = stationControllers[idx];
    if (!ctrl || !ctrl.signAtlas) return false;
    ctrl.signAtlas.setAdOverlay(drawFn);
    return true;
  }

  function redrawStationAdOverlayNow(stationIndex) {
    const idx = Math.floor(Number(stationIndex));
    const ctrl = stationControllers[idx];
    if (!ctrl || !ctrl.signAtlas) return false;
    ctrl.signAtlas.redrawAdOverlayNow();
    return true;
  }

  root.userData.setStationAdOverlay = setStationAdOverlay;
  root.userData.redrawStationAdOverlayNow = redrawStationAdOverlayNow;

  function dispose() {
    for (let i = 0; i < stationControllers.length; i++) {
      stationControllers[i].signAtlas.dispose();
    }
    safeDisposeInstance(root, { removeFromParent: true });
  }

  return {
    group: root,
    stationsMeta,
    update,
    getNearbyElevator,
    getStationWalkableBounds,
    triggerElevatorRide,
    setStationAdOverlay,
    redrawStationAdOverlayNow,
    stats,
    dispose,
  };
}
