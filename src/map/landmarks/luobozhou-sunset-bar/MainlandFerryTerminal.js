import { addBench } from '../../RestSpots.js';
import * as THREE from 'three';
import {
  LUOBOZHOU_PALETTE,
  createBaliWaveRoof,
  createAlilaSlattedCabana,
  createPalmGroveCluster,
  createTropicalHedgeBand,
  createTropicalPlanter,
  createBauhiniaVineGarland,
  createStringLightGarland,
  createOverheadFairyCanopy,
  createInfinityPoolWaterMaterial,
  createStoneFireBowl,
  createTropicalSignTexture,
  createSignBoardMesh,
  createRattanLantern,
  createTableLantern,
  createCocktailGlass,
  createChampagneBucket,
  boxPart,
  cylPart,
  lathePart,
  torusPart,
  octaPart,
  mergePartsWithColors,
} from './LuobozhouBarKit.js';

/**
 * 萝卜洲 · 巴厘落日俱乐部市区 VIP 水上航站楼码头（MainlandFerryTerminal.js）
 *
 * 滨江东路西岸实景级亿级海岛度假邮轮航站楼（与萝卜洲巴厘海岛 100% 统一现代奢华巴厘美学）：
 * - Zone 1（lz ∈ [0, +14], lx ∈ [-13, +13], ly = +0.26）：滨江超跑代客落客广场（4 个 VIP 泊位 + 柔和上下坡道 +
 *   双座白洞石蒂芙尼青叠水迎宾水墙 + 石雕火盆 + 巴厘椰林 + 白大理石香槟金总碑）；
 * - Zone 2（lz ∈ [+14, +25], lx ∈ [-11, +11], ly = +0.62）：Finns 风格 23.6m×12.8m 双跨曲面浅蜜金竹构海浪候船大厅
 *   （白大理石列柱 + 发光白大理石 VIP 礼宾前台与迎宾接待员 + 纯白亚麻江景沙发湾 + 实时动态 Canvas 2D 航班电子大屏）；
 * - Zone 3（lz ∈ [+25, +54.5], ly = -0.50）：28m 临江白橡木栈桥（北侧 8m×10m 全景打卡阳台含巴厘花环拱门与望远镜）
 *   + 24m×6.5m T 型豪华游艇靠泊平台 + Alila 白色悬挑格栅登船门廊 + 可动液压折合登船舷梯（setGangwayOpen）！
 *
 * 严格遵循全部永久铁律：
 * - 100% MeshToonMaterial(crisp3) + GLSL 水波着色器 + MeshBasicMaterial 暖光/动态看板
 * - 0 MeshStandardMaterial / 0 动态 PointLight / SpotLight / 0 球体泥球树 / 0 系统 Emoji
 * - 100% 严格 1:1 walkableRects / walkableRamps / obstacleBoxes（全部以航站楼局部坐标输出，由 index.js 统一变换注册）
 */

const _TERM_YAW = 1.8086;
const _COS_T = Math.cos(_TERM_YAW);
const _SIN_T = Math.sin(_TERM_YAW);

export const MAINLAND_TERMINAL_FRAME = Object.freeze({
  ORIGIN: Object.freeze({ x: 278.5, y: -2.20, z: -1260.0 }),
  TERRAIN_Y: -2.20,
  WATER_Y: -5.00,
  YAW: _TERM_YAW,
  VALET_Y: 0.26,
  HALL_Y: 0.62,
  PIER_Y: -0.50,
  WATER_LOCAL_Y: -2.80,
  localToWorld(lx, ly = 0, lz = 0) {
    return {
      x: 278.5 + lx * _COS_T + lz * _SIN_T,
      y: -2.20 + ly,
      z: -1260.0 - lx * _SIN_T + lz * _COS_T,
    };
  },
  worldToLocal(wx, wy = -2.20, wz = -1260.0) {
    const dx = wx - 278.5;
    const dz = wz + 1260.0;
    return {
      lx: dx * _COS_T - dz * _SIN_T,
      ly: wy + 2.20,
      lz: dx * _SIN_T + dz * _COS_T,
    };
  },
});

const VALET_Y = MAINLAND_TERMINAL_FRAME.VALET_Y; // +0.26
const HALL_Y = MAINLAND_TERMINAL_FRAME.HALL_Y;   // +0.62
const PIER_Y = MAINLAND_TERMINAL_FRAME.PIER_Y;   // -0.50
const WATER_Y = MAINLAND_TERMINAL_FRAME.WATER_LOCAL_Y; // -2.80

function tagSolid(mesh, isThin = false) {
  mesh.userData.obstacle = true;
  mesh.userData.extraObstacle = true;
  if (isThin) mesh.userData.isThinBarrier = true;
  return mesh;
}

function tagWalkable(mesh) {
  mesh.userData.walkable = true;
  mesh.userData.obstacle = false; // collision-allow-passthrough: flat walkable terminal plaza, hall, stair or pier deck
  return mesh;
}

/**
 * 极简现代巴厘纯白大理石 + 浅橡木扶手 + 通透玻璃护栏段（自动标 obstacle & isThinBarrier）
 */
function buildBaliGlassRailing({ x0, z0, x1, z1, yBase, height = 1.04, mats } = {}) {
  const grp = new THREE.Group();
  const dx = x1 - x0;
  const dz = z1 - z0;
  const len = Math.hypot(dx, dz);
  if (len < 0.08) return grp;
  const mx = (x0 + x1) * 0.5;
  const mz = (z0 + z1) * 0.5;
  const yaw = Math.atan2(-dz, dx);
  grp.position.set(mx, yBase, mz);
  grp.rotation.y = yaw;

  const postCount = Math.max(2, Math.round(len / 2.2) + 1);
  const frameParts = [
    boxPart(len + 0.06, 0.068, 0.095, 0, height, 0, LUOBOZHOU_PALETTE.teakLight),
    cylPart(0.015, 0.015, len, 6, 0, height - 0.14, 0, LUOBOZHOU_PALETTE.brass, [0, 0, Math.PI * 0.5]),
    boxPart(len, 0.06, 0.075, 0, 0.055, 0, LUOBOZHOU_PALETTE.whiteMarble),
  ];
  for (let i = 0; i < postCount; i++) {
    const px = THREE.MathUtils.lerp(-len * 0.5, len * 0.5, i / Math.max(1, postCount - 1));
    frameParts.push(
      boxPart(0.072, height, 0.072, px, height * 0.5, 0, LUOBOZHOU_PALETTE.whiteMarble),
      boxPart(0.096, 0.028, 0.096, px, height + 0.04, 0, LUOBOZHOU_PALETTE.brass)
    );
  }
  const frameMesh = new THREE.Mesh(mergePartsWithColors(frameParts, 'TermRailFrame'), mats.toonVertexSolid);
  tagSolid(frameMesh, true);
  grp.add(frameMesh);

  const glassPane = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.1, len - 0.1), height - 0.22, 0.022), mats.glassClear);
  glassPane.position.y = 0.085 + (height - 0.22) * 0.5;
  tagSolid(glassPane, true);
  glassPane.userData.skipAnimeOutline = true;
  grp.add(glassPane);
  return grp;
}

/**
 * 随台阶斜率贴合的现代巴厘纯白大理石 + 浅橡木扶手 + 通透玻璃斜坡护栏（0 底部悬空、0 顶部埋入台阶！）
 */
function buildSlopedBaliGlassRailing({ x, z0, y0, z1, y1, height = 1.04, mats } = {}) {
  const grp = new THREE.Group();
  grp.name = 'SlopedBaliGlassRailing';
  const dz = z1 - z0;
  const dy = y1 - y0;
  const slopeLen = Math.hypot(dz, dy);
  if (slopeLen < 0.08) return grp;
  const mz = (z0 + z1) * 0.5;
  const my = (y0 + y1) * 0.5;
  // Local +Z runs from z0 -> z1; rotation.x = -atan2(dy, dz) maps local +Z to (0, dy, dz)
  const pitch = -Math.atan2(dy, dz);
  const postCount = Math.max(2, Math.round(Math.abs(dz) / 1.5) + 1);

  const frameParts = [
    boxPart(0.095, 0.068, slopeLen + 0.08, x, my + height, mz, LUOBOZHOU_PALETTE.teakLight, [pitch, 0, 0]),
    boxPart(0.04, 0.028, slopeLen, x, my + height - 0.14, mz, LUOBOZHOU_PALETTE.brass, [pitch, 0, 0]),
    boxPart(0.085, 0.10, slopeLen + 0.06, x, my + 0.02, mz, LUOBOZHOU_PALETTE.whiteMarble, [pitch, 0, 0]),
  ];
  for (let i = 0; i < postCount; i++) {
    const t = i / Math.max(1, postCount - 1);
    const pz = THREE.MathUtils.lerp(z0, z1, t);
    const py = THREE.MathUtils.lerp(y0, y1, t);
    frameParts.push(
      boxPart(0.072, height + 0.06, 0.072, x, py + height * 0.5 - 0.03, pz, LUOBOZHOU_PALETTE.whiteMarble),
      boxPart(0.096, 0.028, 0.096, x, py + height + 0.04, pz, LUOBOZHOU_PALETTE.brass)
    );
  }
  const frameMesh = new THREE.Mesh(mergePartsWithColors(frameParts, 'TermSlopedRailFrame'), mats.toonVertexSolid);
  tagSolid(frameMesh, true);
  grp.add(frameMesh);

  const glassPane = new THREE.Mesh(new THREE.BoxGeometry(0.022, height - 0.22, Math.max(0.1, slopeLen - 0.12)), mats.glassClear);
  glassPane.position.set(x, my + 0.085 + (height - 0.22) * 0.5, mz);
  glassPane.rotation.x = pitch;
  tagSolid(glassPane, true);
  glassPane.userData.skipAnimeOutline = true;
  grp.add(glassPane);
  return grp;
}

/**
 * 现代巴厘纯白大理石 + 香槟金灯柱（码头栈桥与落客广场专用，0 动态光源！）
 */
function buildPierLanternBollard(mats, height = 1.18) {
  const grp = new THREE.Group();
  grp.name = 'BaliPierLanternBollard';
  const bodyParts = [
    boxPart(0.32, 0.12, 0.32, 0, 0.06, 0, LUOBOZHOU_PALETTE.travertine),
    boxPart(0.22, height - 0.34, 0.22, 0, 0.12 + (height - 0.34) * 0.5, 0, LUOBOZHOU_PALETTE.whiteMarble),
    boxPart(0.26, 0.045, 0.26, 0, height - 0.21, 0, LUOBOZHOU_PALETTE.brass),
    boxPart(0.28, 0.075, 0.28, 0, height - 0.035, 0, LUOBOZHOU_PALETTE.whiteMarble),
    boxPart(0.20, 0.03, 0.20, 0, height + 0.015, 0, LUOBOZHOU_PALETTE.brass),
  ];
  const bodyMesh = new THREE.Mesh(mergePartsWithColors(bodyParts, 'PierBollardBody'), mats.toonVertexSolid);
  tagSolid(bodyMesh, true);
  grp.add(bodyMesh);

  const core = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.15, 0.15), mats.lanternCore);
  core.position.y = height - 0.12;
  core.userData.obstacle = false; // collision-allow-passthrough: illuminated bollard lamp core
  core.userData.skipAnimeOutline = true;
  grp.add(core);
  return grp;
}

/**
 * 现代巴厘纯白亚麻候船 VIP 沙发卡座（白大理石茶几 + 蒂芙尼青/珊瑚抱枕 + 香槟冰桶 + 烛灯）
 */
function buildTerminalLoungeBay({ cx, cz, yBase, yaw = 0, mats, pillAccent = LUOBOZHOU_PALETTE.turquoise } = {}) {
  const bay = new THREE.Group();
  bay.name = 'TerminalVipLoungeBay';
  addBench(bay, 0, 0.425, -0.51, 0, 2.44, '候船沙发', { range: 2.28 });
  bay.position.set(cx, yBase, cz);
  bay.rotation.y = yaw;

  const rug = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.028, 2.55), mats.rattan);
  rug.position.set(0, 0.024, 0.12);
  rug.userData.obstacle = false; // collision-allow-passthrough: woven floor rug raised above floor
  rug.userData.skipAnimeOutline = true;
  bay.add(rug);

  const sofaParts = [
    boxPart(2.58, 0.20, 0.88, 0, 0.15, -0.72, LUOBOZHOU_PALETTE.teakLight),
    boxPart(2.44, 0.17, 0.80, 0, 0.34, -0.68, LUOBOZHOU_PALETTE.linen),
    boxPart(2.42, 0.42, 0.19, 0, 0.59, -1.00, LUOBOZHOU_PALETTE.linen, [-0.14, 0, 0]),
    boxPart(0.10, 0.52, 0.86, -1.28, 0.42, -0.72, LUOBOZHOU_PALETTE.teak),
    boxPart(0.10, 0.52, 0.86, 1.28, 0.42, -0.72, LUOBOZHOU_PALETTE.teak),
    boxPart(0.32, 0.28, 0.12, -0.82, 0.54, -0.85, pillAccent, [0.12, 0.24, 0.14]),
    boxPart(0.32, 0.28, 0.12, 0.0, 0.52, -0.87, LUOBOZHOU_PALETTE.frangipaniGold, [0.14, -0.1, -0.06]),
    boxPart(0.32, 0.28, 0.12, 0.82, 0.54, -0.85, LUOBOZHOU_PALETTE.coral, [0.12, -0.24, -0.14]),
    // 白大理石茶几
    boxPart(1.26, 0.07, 0.74, 0, 0.41, 0.38, LUOBOZHOU_PALETTE.whiteMarble),
    boxPart(1.16, 0.04, 0.62, 0, 0.15, 0.38, LUOBOZHOU_PALETTE.rattan),
    cylPart(0.03, 0.026, 0.38, 6, -0.52, 0.19, 0.10, LUOBOZHOU_PALETTE.bambooHoney),
    cylPart(0.03, 0.026, 0.38, 6, 0.52, 0.19, 0.10, LUOBOZHOU_PALETTE.bambooHoney),
    cylPart(0.03, 0.026, 0.38, 6, -0.52, 0.19, 0.66, LUOBOZHOU_PALETTE.bambooHoney),
    cylPart(0.03, 0.026, 0.38, 6, 0.52, 0.19, 0.66, LUOBOZHOU_PALETTE.bambooHoney),
  ];
  const sofaMesh = new THREE.Mesh(mergePartsWithColors(sofaParts, 'TerminalLoungeSofa'), mats.toonVertexSolid);
  tagSolid(sofaMesh, true);
  bay.add(sofaMesh);

  const bucket = createChampagneBucket({ mats });
  bucket.position.set(-0.30, 0.45, 0.38);
  const lantern = createTableLantern({ height: 0.24, mats });
  lantern.position.set(0.34, 0.45, 0.38);
  const glass = createCocktailGlass({ variant: 'sunset', mats });
  glass.position.set(0.08, 0.45, 0.28);
  bay.add(bucket, lantern, glass);
  return bay;
}

/**
 * 航站楼纯白亚麻度假风礼宾接待员（微笑迎宾剪影，无多余 Draw Call）
 */
function buildConciergeStaff(mats) {
  const grp = new THREE.Group();
  grp.name = 'BaliTerminalConcierge';
  const parts = [
    cylPart(0.08, 0.072, 0.80, 8, -0.09, 0.40, 0, LUOBOZHOU_PALETTE.stuccoWarm),
    cylPart(0.08, 0.072, 0.80, 8, 0.09, 0.40, 0, LUOBOZHOU_PALETTE.stuccoWarm),
    boxPart(0.38, 0.54, 0.20, 0, 1.06, 0, LUOBOZHOU_PALETTE.linen),
    boxPart(0.14, 0.36, 0.22, 0, 1.05, 0.02, LUOBOZHOU_PALETTE.turquoise),
    lathePart([[0.01, -0.12], [0.095, -0.09], [0.118, 0.0], [0.108, 0.09], [0.01, 0.13]], 10, 0, 1.49, 0, 0xf2c9ae),
    lathePart([[0.01, 0.0], [0.126, 0.02], [0.132, 0.09], [0.085, 0.15], [0.01, 0.16]], 10, 0, 1.51, -0.015, 0x2c2220),
    // 右手轻扬礼宾手势
    cylPart(0.05, 0.044, 0.44, 8, -0.24, 1.12, 0.06, LUOBOZHOU_PALETTE.linen, [0.35, 0, 0.16]),
    cylPart(0.05, 0.044, 0.44, 8, 0.24, 1.16, 0.12, LUOBOZHOU_PALETTE.linen, [0.85, 0, -0.25]),
  ];
  const mesh = new THREE.Mesh(mergePartsWithColors(parts, 'ConciergeBody'), mats.toonVertexSolid);
  mesh.userData.obstacle = false; // collision-allow-passthrough: concierge figure behind solid check-in desk
  grp.add(mesh);
  return grp;
}

/**
 * 观景黄铜双筒望远镜（面向百里柳江与萝卜洲落日俱乐部全景！）
 */
function buildOverlookBinoculars(mats, yaw = 0) {
  const grp = new THREE.Group();
  grp.name = 'OverlookBrassBinoculars';
  grp.rotation.y = yaw;
  const parts = [
    cylPart(0.19, 0.23, 0.08, 12, 0, 0.04, 0, LUOBOZHOU_PALETTE.whiteMarble),
    cylPart(0.055, 0.072, 1.14, 10, 0, 0.64, 0, LUOBOZHOU_PALETTE.brass),
    boxPart(0.08, 0.14, 0.13, 0, 1.28, 0, LUOBOZHOU_PALETTE.brass),
    cylPart(0.054, 0.040, 0.42, 10, 0.04, 1.37, -0.07, LUOBOZHOU_PALETTE.brass, [0, 0, -Math.PI * 0.5 - 0.06]),
    cylPart(0.054, 0.040, 0.42, 10, 0.04, 1.37, 0.07, LUOBOZHOU_PALETTE.brass, [0, 0, -Math.PI * 0.5 - 0.06]),
    cylPart(0.046, 0.046, 0.03, 10, 0.25, 1.35, -0.07, 0x38d2cf, [0, 0, -Math.PI * 0.5 - 0.06]),
    cylPart(0.046, 0.046, 0.03, 10, 0.25, 1.35, 0.07, 0x38d2cf, [0, 0, -Math.PI * 0.5 - 0.06]),
  ];
  const mesh = new THREE.Mesh(mergePartsWithColors(parts, 'OverlookBinoculars'), mats.toonVertexBright);
  tagSolid(mesh, true);
  grp.add(mesh);
  return grp;
}

/**
 * 高 DPI 动态实时航班电子看板贴图控制器（白大理石×深炭极简 Neo-Pop 排版，0 系统 Emoji，变更才重绘！）
 */
function createDynamicDepartureBoardController() {
  const width = 1024;
  const height = 448;
  let canvas = null;
  let ctx = null;
  let texture = null;
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    ctx = canvas.getContext('2d');
    texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
  }

  let lastSig = '';
  const draw = (info = {}) => {
    const vesselName = String(info.vesselName || '落日星海号 · EXPRESS 01');
    const statusText = String(info.statusText || '正在登船 · BOARDING NOW');
    const countdownText = String(info.countdownText || '00:18');
    const destText = String(info.destText || '直达：萝卜洲 · 巴厘落日海滩俱乐部');
    const nextBoatText = String(info.nextBoatText || '下一班：紫荆星海号 · 预计 35s 后进港');
    const passengerCount = Number.isFinite(Number(info.passengerCount)) ? Number(info.passengerCount) : 0;
    const isBoarding = /登船|BOARDING|靠岸|DOCKED/i.test(statusText);

    const sig = `${vesselName}|${statusText}|${countdownText}|${destText}|${nextBoatText}|${passengerCount}`;
    if (sig === lastSig) return false;
    lastSig = sig;
    if (!ctx || !texture) return true;

    const w = width;
    const h = height;

    // 1) 现代巴厘白大理石×深炭黑精致面板背景
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#141a22');
    bg.addColorStop(0.55, '#19222d');
    bg.addColorStop(1, '#121820');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // 2) 香槟金外框 + 蒂芙尼青顶带
    ctx.strokeStyle = '#e4bc6a';
    ctx.lineWidth = 10;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.fillStyle = '#38d2cf';
    ctx.fillRect(22, 22, w - 44, 6);

    // 3) 顶部航站楼徽标与目的地头栏（纯矢量海浪游艇图形，0 Emoji）
    ctx.fillStyle = '#faf8f3';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = '900 28px "PingFang SC", "Noto Sans SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('LUOBOZHOU BALI TERMINAL · 实时游艇班次', 44, 62);

    // 右上角状态胶囊（登船=荧光青柠+炭黑字；航行中=蒂芙尼青+炭黑字）
    const pillW = 286;
    const pillH = 48;
    const pillX = w - pillW - 42;
    const pillY = 38;
    ctx.fillStyle = isBoarding ? '#ccf73a' : '#38d2cf';
    ctx.beginPath();
    ctx.roundRect(pillX, pillY, pillW, pillH, 10);
    ctx.fill();
    ctx.fillStyle = '#14181f';
    ctx.textAlign = 'center';
    ctx.font = '900 22px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(statusText, pillX + pillW * 0.5, pillY + pillH * 0.5 + 1, pillW - 20);

    // 分隔线
    ctx.strokeStyle = 'rgba(228, 188, 106, 0.36)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(40, 102);
    ctx.lineTo(w - 40, 102);
    ctx.stroke();

    // 4) 核心航班区：左侧船名 + 航线，右侧超大等宽倒计时牌
    ctx.textAlign = 'left';
    ctx.fillStyle = '#e4bc6a';
    ctx.font = '800 20px "Georgia", "PingFang SC", serif';
    ctx.fillText('GATE 01  ·  LUXURY DOUBLE-DECK YACHT SHUTTLE', 44, 136);

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 54px "PingFang SC", "Noto Sans SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(vesselName, 44, 196, 610);

    ctx.fillStyle = '#7ef5f2';
    ctx.font = '700 27px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(destText, 44, 256, 630);

    // 右侧超大香槟金倒计时数字舱
    const boxW = 266;
    const boxH = 152;
    const boxX = w - boxW - 42;
    const boxY = 124;
    ctx.fillStyle = '#0d131a';
    ctx.strokeStyle = isBoarding ? '#ccf73a' : '#38d2cf';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, boxW, boxH, 14);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#9fb0c4';
    ctx.font = '800 18px "PingFang SC", sans-serif';
    ctx.fillText(isBoarding ? '距启航 / DEPART IN' : '预计靠岸 / ETA', boxX + boxW * 0.5, boxY + 34);

    ctx.fillStyle = isBoarding ? '#ccf73a' : '#7ef5f2';
    ctx.font = '900 66px "Menlo", "SF Mono", "Consolas", monospace';
    ctx.fillText(countdownText, boxX + boxW * 0.5, boxY + 102, boxW - 24);

    // 5) 底部信息栏：下一班预告 + 乘船提示 + 在船人数
    ctx.fillStyle = 'rgba(250, 248, 243, 0.08)';
    ctx.beginPath();
    ctx.roundRect(40, 304, w - 80, 108, 12);
    ctx.fill();

    // 矢量海浪装饰线
    ctx.strokeStyle = '#38d2cf';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let x = 58; x <= 148; x += 15) {
      const y = 342 + Math.sin((x - 58) * 0.14) * 5;
      if (x === 58) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#faf8f3';
    ctx.font = '800 25px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(nextBoatText, 166, 342, 780);

    ctx.fillStyle = '#e4bc6a';
    ctx.font = '700 21px "PingFang SC", "Microsoft YaHei", sans-serif';
    const paxLabel = passengerCount > 0 ? `当前候船/乘船宾客：${passengerCount} 位  ·  ` : '';
    ctx.fillText(`${paxLabel}请沿白橡木栈桥前往 1 号登船口按 [F] 免费登船`, 58, 386, w - 120);

    texture.needsUpdate = true;
    return true;
  };

  draw({});
  return {
    texture,
    update: draw,
    dispose() {
      texture?.dispose();
    },
  };
}

/**
 * 构建 ¥100M 萝卜洲市区滨江巴厘 VIP 水上航站楼码头（返回标准局部坐标可走/碰撞与动态控制 API）
 */
export function createMainlandFerryTerminal({ mats } = {}) {
  if (!mats) {
    throw new Error('createMainlandFerryTerminal requires shared `mats` from createLuobozhouBarMaterials()');
  }

  const group = new THREE.Group();
  group.name = 'MainlandBaliVipFerryTerminal';
  group.position.set(
    MAINLAND_TERMINAL_FRAME.ORIGIN.x,
    MAINLAND_TERMINAL_FRAME.ORIGIN.y,
    MAINLAND_TERMINAL_FRAME.ORIGIN.z
  );
  group.rotation.y = MAINLAND_TERMINAL_FRAME.YAW;

  const walkableRects = [];
  const walkableRamps = [];
  const obstacleBoxes = [];
  const animatedFireBowls = [];
  const animatedPalmGroves = [];
  const localMaterials = [];
  const localTextures = [];

  const pushObstacleBox = (id, lx, lz, halfW, halfL, yMin, yMax, tag = 'terminal-structure', yaw = 0) => {
    obstacleBoxes.push({ id, lx, lz, halfW, halfL, yaw, yMin, yMax, tag });
  };

  // 动态水面着色器（供双座蒂芙尼青叠水迎宾水墙 + 水池共享，0 动态光源！）
  const waterWallMat = createInfinityPoolWaterMaterial();
  localMaterials.push(waterWallMat);

  // 动态实时航班看板控制器
  const depBoardCtrl = createDynamicDepartureBoardController();
  const depBoardMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    map: depBoardCtrl.texture,
  });
  depBoardMat.userData.skipAnimeOutline = true;
  localMaterials.push(depBoardMat);

  // 登船口可切换荧光信号灯材质（靠岸=青柠亮灯，离港=暖琥珀待机）
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0x38d2cf });
  beaconMat.userData.skipAnimeOutline = true;
  localMaterials.push(beaconMat);

  // =========================================================================
  // ZONE 1: 滨江超跑代客落客广场（lz ∈ [0.0, +14.0], lx ∈ [-13.0, +13.0], ly = +0.26）
  // =========================================================================
  const valetGroup = new THREE.Group();
  valetGroup.name = 'ValetArrivalPlaza';

  // 1.1 主落客白洞石台地（lz ∈ [+1.0, +14.0]）+ 沿滨江东路全宽平缓可驱车坡道（lz ∈ [-1.2, +1.0], 0.00 -> +0.26）
  const valetDeck = new THREE.Mesh(new THREE.BoxGeometry(26.0, 0.34, 13.0), mats.travertine);
  valetDeck.name = 'ValetTravertineDeck';
  valetDeck.position.set(0, VALET_Y - 0.17, 7.5);
  tagWalkable(valetDeck);
  valetGroup.add(valetDeck);

  walkableRects.push({
    id: 'term_valet_plaza',
    lx: 0,
    lz: 7.5,
    halfW: 13.0,
    halfL: 6.5,
    yaw: 0,
    y: VALET_Y,
    surfaceType: 'stone',
    clampEdges: false,
  });

  // 平缓超跑落客坡道（视觉斜坡板 + 物理 walkableRamp，跑车底盘零磕碰直驶入泊位！）
  const rampLen = 2.2;
  const rampAngle = Math.atan2(VALET_Y, rampLen);
  const valetRoadRamp = new THREE.Mesh(
    new THREE.BoxGeometry(26.0, 0.14, Math.hypot(rampLen, VALET_Y) + 0.04),
    mats.travertine
  );
  valetRoadRamp.name = 'ValetDrivewayRamp';
  valetRoadRamp.position.set(0, VALET_Y * 0.5 - 0.07, -0.1);
  valetRoadRamp.rotation.x = -rampAngle;
  tagWalkable(valetRoadRamp);
  valetGroup.add(valetRoadRamp);

  walkableRamps.push({
    id: 'term_valet_driveway_ramp',
    lx: 0,
    lz: -0.1,
    halfW: 13.0,
    halfL: rampLen * 0.5,
    yaw: 0,
    yStart: 0.0,
    yEnd: VALET_Y,
    surfaceType: 'stone',
    axis: 'z',
  });

  // 4 个 VIP 超跑代客泊位标线 + 中央礼仪白金红毯级铺装镶嵌（0 Z-Fighting 抬高 1.4cm）
  const valetInlayParts = [
    // 中央 7.2m 宽迎宾主轴香槟金镶边
    boxPart(0.14, 0.018, 11.4, -3.75, VALET_Y + 0.009, 7.2, LUOBOZHOU_PALETTE.brass),
    boxPart(0.14, 0.018, 11.4, 3.75, VALET_Y + 0.009, 7.2, LUOBOZHOU_PALETTE.brass),
    // 太阳罗盘迎宾圆环（valetSpawnLocal z=5.5 脚下仪式感！）
    torusPart(1.85, 0.04, 6, 28, 0, VALET_Y + 0.012, 5.5, LUOBOZHOU_PALETTE.brass, [Math.PI * 0.5, 0, 0]),
    torusPart(1.22, 0.025, 6, 24, 0, VALET_Y + 0.012, 5.5, LUOBOZHOU_PALETTE.turquoise, [Math.PI * 0.5, 0, 0]),
  ];
  // 4 个超跑泊位框线（左右各 2 个：lx = -9.6, -6.0, +6.0, +9.6, lz ∈ [2.2, 7.6]）
  for (const bx of [-9.6, -6.0, 6.0, 9.6]) {
    valetInlayParts.push(
      boxPart(0.10, 0.016, 5.4, bx - 1.55, VALET_Y + 0.008, 4.9, LUOBOZHOU_PALETTE.brass),
      boxPart(0.10, 0.016, 5.4, bx + 1.55, VALET_Y + 0.008, 4.9, LUOBOZHOU_PALETTE.brass),
      boxPart(3.2, 0.016, 0.10, bx, VALET_Y + 0.008, 7.6, LUOBOZHOU_PALETTE.brass),
      // 柔和白石低矮限位条（可平稳泊车，obstacle=false）
      boxPart(2.2, 0.09, 0.14, bx, VALET_Y + 0.045, 7.35, LUOBOZHOU_PALETTE.whiteMarble)
    );
  }
  const valetInlayMesh = new THREE.Mesh(mergePartsWithColors(valetInlayParts, 'ValetBaysAndInlay'), mats.toonVertexSolid);
  valetInlayMesh.userData.obstacle = false; // collision-allow-passthrough: flush parking lines and medallions
  valetGroup.add(valetInlayMesh);

  // 1.2 双座巴厘白洞石蒂芙尼青叠水迎宾水墙（lx ∈ [-12.4, -4.8] & [+4.8, +12.4], lz = +11.4）
  const waterWallParts = [];
  for (const side of [-1, 1]) {
    const wx = side * 8.6;
    const wz = 11.4;
    const ww = 7.2;
    const wh = 3.55;
    waterWallParts.push(
      // 纯白大理石主水景墙体 + 香槟金顶檐 + 两侧立体肋框
      boxPart(ww, wh, 0.72, wx, VALET_Y + wh * 0.5, wz, LUOBOZHOU_PALETTE.whiteMarble),
      boxPart(ww + 0.36, 0.18, 0.96, wx, VALET_Y + wh + 0.09, wz, LUOBOZHOU_PALETTE.travertine),
      boxPart(ww + 0.42, 0.055, 1.02, wx, VALET_Y + wh + 0.21, wz, LUOBOZHOU_PALETTE.brass),
      boxPart(0.46, wh + 0.16, 0.94, wx - ww * 0.5 + 0.22, VALET_Y + wh * 0.5, wz, LUOBOZHOU_PALETTE.whiteMarble),
      boxPart(0.46, wh + 0.16, 0.94, wx + ww * 0.5 - 0.22, VALET_Y + wh * 0.5, wz, LUOBOZHOU_PALETTE.whiteMarble),
      // 前侧承水大理石浅水池围堰（z ∈ [10.0, 11.05]）
      boxPart(ww + 0.24, 0.42, 0.24, wx, VALET_Y + 0.21, wz - 1.24, LUOBOZHOU_PALETTE.whiteMarble),
      boxPart(0.24, 0.42, 1.48, wx - ww * 0.5, VALET_Y + 0.21, wz - 0.62, LUOBOZHOU_PALETTE.whiteMarble),
      boxPart(0.24, 0.42, 1.48, wx + ww * 0.5, VALET_Y + 0.21, wz - 0.62, LUOBOZHOU_PALETTE.whiteMarble),
      boxPart(ww + 0.28, 0.045, 0.28, wx, VALET_Y + 0.44, wz - 1.24, LUOBOZHOU_PALETTE.brass),
      // 水池深青蓝贴面池底
      boxPart(ww - 0.24, 0.06, 1.04, wx, VALET_Y + 0.03, wz - 0.68, 0x26b6b8)
    );

    // 瀑布水幕（正面朝向 -Z 落客广场！）+ 承水池动态焦散水面
    const fallSheet = new THREE.Mesh(new THREE.PlaneGeometry(ww - 1.0, wh - 0.48), waterWallMat);
    fallSheet.position.set(wx, VALET_Y + 0.40 + (wh - 0.48) * 0.5, wz - 0.38);
    fallSheet.rotation.y = Math.PI;
    fallSheet.userData.obstacle = false; // collision-allow-passthrough: animated waterfall sheet on solid wall
    fallSheet.userData.skipAnimeOutline = true;
    valetGroup.add(fallSheet);

    const basinWater = new THREE.Mesh(new THREE.PlaneGeometry(ww - 0.28, 1.06), waterWallMat);
    basinWater.rotation.x = -Math.PI * 0.5;
    basinWater.position.set(wx, VALET_Y + 0.34, wz - 0.68);
    basinWater.userData.obstacle = false; // collision-allow-passthrough: decorative water basin surface
    basinWater.userData.skipAnimeOutline = true;
    valetGroup.add(basinWater);

    // 水墙上方暗槽暖金洗墙灯带（0 动态光源）
    const cove = new THREE.Mesh(new THREE.BoxGeometry(ww - 0.9, 0.06, 0.08), mats.barGlowStrip);
    cove.position.set(wx, VALET_Y + wh - 0.06, wz - 0.44);
    cove.userData.obstacle = false; // collision-allow-passthrough: decorative waterfall cove glow
    cove.userData.skipAnimeOutline = true;
    valetGroup.add(cove);

    // 1:1 紧贴碰撞盒（完整覆盖水墙 + 前承水池，绝不阻塞中央 8.4m 迎宾通道！）
    pushObstacleBox(
      `term_waterwall_${side > 0 ? 'n' : 's'}`,
      wx,
      wz - 0.35,
      ww * 0.5 + 0.14,
      1.04,
      VALET_Y,
      VALET_Y + wh + 0.3,
      'terminal-waterwall'
    );
  }
  const waterWallMesh = new THREE.Mesh(mergePartsWithColors(waterWallParts, 'TerminalWaterWalls'), mats.toonVertexSolid);
  tagSolid(waterWallMesh, false);
  valetGroup.add(waterWallMesh);

  // 1.3 落客广场礼仪石雕火盆（2 座分列迎宾轴线两侧）+ VIP 代客泊车指示牌 + 广场围边热带灌木花带 + 4 组度假椰林
  for (const side of [-1, 1]) {
    const fb = createStoneFireBowl({ radius: 0.62, pedestalHeight: 0.66, mats });
    fb.group.position.set(side * 4.55, VALET_Y, 8.6);
    valetGroup.add(fb.group);
    animatedFireBowls.push(fb);
    pushObstacleBox(`term_valet_firebowl_${side > 0 ? 'n' : 's'}`, side * 4.55, 8.6, 0.68, 0.68, VALET_Y, VALET_Y + 1.55, 'terminal-firebowl');

    // 外缘白洞石热带灌木树篱（南侧留出路边纪念碑空间，北侧全段覆盖）
    const hedgeLen = side < 0 ? 5.8 : 7.4;
    const hedgeZ = side < 0 ? 6.2 : 5.4;
    const hb = createTropicalHedgeBand({
      length: hedgeLen,
      depth: 1.05,
      height: 1.38,
      withCurb: true,
      withBougainvillea: true,
      seed: side > 0 ? 501 : 502,
      mats,
    });
    hb.group.position.set(side * 12.4, VALET_Y, hedgeZ);
    hb.group.rotation.y = Math.PI * 0.5;
    valetGroup.add(hb.group);
    pushObstacleBox(`term_valet_hedge_${side > 0 ? 'n' : 's'}`, side * 12.4, hedgeZ, 0.56, hedgeLen * 0.5 + 0.02, VALET_Y, VALET_Y + 1.35, 'terminal-hedge');

    // 路边白大理石发光迎宾灯墩
    const lb = buildPierLanternBollard(mats, 1.26);
    lb.position.set(side * 3.9, VALET_Y, 1.5);
    valetGroup.add(lb);
    pushObstacleBox(`term_valet_bollard_${side > 0 ? 'n' : 's'}`, side * 3.9, 1.5, 0.22, 0.22, VALET_Y, VALET_Y + 1.35, 'terminal-bollard');
  }

  // 外围巴厘椰林（严格落在落客广场外侧干燥岸坡，0 穿屋顶、0 占泊位！）
  for (const [px, pz, sd, h] of [
    [-14.6, 2.2, 601, 8.6],
    [14.6, 2.2, 602, 8.8],
    [-14.8, 10.6, 603, 9.4],
    [14.8, 10.6, 604, 9.2],
  ]) {
    const pg = createPalmGroveCluster({
      count: 3,
      spread: 1.85,
      baseHeight: h,
      seed: sd,
      mats,
      withUndergrowth: true,
      withBoulders: true,
    });
    pg.group.position.set(px, 0.0, pz);
    valetGroup.add(pg.group);
    animatedPalmGroves.push(pg);
    for (let k = 0; k < pg.obstacleCircles.length; k++) {
      const c = pg.obstacleCircles[k];
      pushObstacleBox(`term_palm_${sd}_${k}`, px + c.lx, pz + c.lz, 0.36, 0.36, 0.0, 4.5, 'terminal-palm');
    }
  }

  // 路边白大理石 VIP 航站楼纪念碑（优雅立于南侧落客入口沿，X∈[-12.88,-12.02]，彻底避让全部 4 个超跑泊位与灯墩！）
  const valetMonument = new THREE.Group();
  valetMonument.name = 'ValetMonumentSign';
  valetMonument.position.set(-12.42, VALET_Y, 2.0);
  valetMonument.rotation.y = Math.PI * 0.5 + 0.18; // 侧迎落客广场与滨江东路来车
  const monPlinth = new THREE.Mesh(
    mergePartsWithColors(
      [
        boxPart(2.45, 0.56, 0.42, 0, 0.28, 0, LUOBOZHOU_PALETTE.whiteMarble),
        boxPart(2.55, 0.06, 0.48, 0, 0.59, 0, LUOBOZHOU_PALETTE.brass),
      ],
      'ValetMonumentPlinth'
    ),
    mats.toonVertexSolid
  );
  tagSolid(monPlinth, false);
  valetMonument.add(monPlinth);
  const monBoard = createSignBoardMesh(
    {
      width: 2.28,
      height: 0.90,
      thickness: 0.10,
      doubleSided: true,
      signConfig: {
        cacheKey: 'lbz_mainland_valet_monument_v1',
        width: 768,
        height: 300,
        style: 'driftwood',
        kicker: 'VALET DROP-OFF · VIP PARKING',
        title: '萝卜洲巴厘俱乐部 · 水上航站楼',
        subtitle: 'LUXURY YACHT SHUTTLE · FREE BOARDING AT GATE 01',
      },
    },
    mats
  );
  monBoard.position.y = 1.12;
  valetMonument.add(monBoard);
  valetGroup.add(valetMonument);
  pushObstacleBox('term_valet_monument', -12.42, 2.0, 1.28, 0.28, VALET_Y, VALET_Y + 1.75, 'terminal-sign', Math.PI * 0.5 + 0.18);

  group.add(valetGroup);

  // =========================================================================
  // ZONE 2: Finns 风格双跨曲面浅蜜金竹构候船大厅（lz ∈ [+14.0, +25.0], lx ∈ [-11.0, +11.0], ly = +0.62）
  // =========================================================================
  const hallGroup = new THREE.Group();
  hallGroup.name = 'BaliWaveTerminalHall';

  // 2.1 宽阔 8.0m 礼仪迎宾石阶（lz ∈ [+12.6, +14.2], VALET_Y +0.26 -> HALL_Y +0.62，4 级中点齐平零陷脚！）
  const entryStepParts = [];
  const entrySteps = 4;
  const entryStepD = 1.6 / entrySteps;
  for (let i = 0; i < entrySteps; i++) {
    const sy = THREE.MathUtils.lerp(VALET_Y, HALL_Y, (i + 0.5) / entrySteps);
    const sz = 12.6 + (i + 0.5) * entryStepD;
    entryStepParts.push(
      boxPart(8.0, sy - VALET_Y + 0.16, entryStepD + 0.04, 0, (sy + VALET_Y - 0.16) * 0.5, sz, i % 2 === 0 ? LUOBOZHOU_PALETTE.whiteMarble : LUOBOZHOU_PALETTE.teakLight)
    );
  }
  const entryStepMesh = new THREE.Mesh(mergePartsWithColors(entryStepParts, 'TerminalEntrySteps'), mats.toonVertexSolid);
  tagWalkable(entryStepMesh);
  hallGroup.add(entryStepMesh);

  walkableRamps.push({
    id: 'term_hall_entry_stairs',
    lx: 0,
    lz: 13.4,
    halfW: 4.0,
    halfL: 0.80,
    yaw: 0,
    yStart: VALET_Y,
    yEnd: HALL_Y,
    surfaceType: 'stone',
    axis: 'z',
  });

  // 2.2 候船大厅台基 + 临江深水白石桩柱（覆盖岸线 lz=15.5 外伸至水上 lz=25.0！）+ 漂白橡木甲板
  const hallShoreSkirt = new THREE.Mesh(new THREE.BoxGeometry(22.4, 1.10, 3.2), mats.travertine);
  hallShoreSkirt.position.set(0, HALL_Y - 0.65, 15.6);
  hallShoreSkirt.userData.obstacle = false; // collision-allow-passthrough: shore foundation beneath walkable hall deck
  hallGroup.add(hallShoreSkirt);

  const hallPilingParts = [];
  for (const pz of [18.4, 21.6, 24.4]) {
    for (const px of [-10.0, -5.0, 0.0, 5.0, 10.0]) {
      hallPilingParts.push(
        cylPart(0.28, 0.32, 5.15, 10, px, HALL_Y - 0.18 - 2.575, pz, LUOBOZHOU_PALETTE.whiteMarble),
        torusPart(0.33, 0.045, 6, 12, px, WATER_Y + 0.10, pz, LUOBOZHOU_PALETTE.travertine, [Math.PI * 0.5, 0, 0])
      );
    }
    hallPilingParts.push(boxPart(21.6, 0.36, 0.34, 0, HALL_Y - 0.36, pz, LUOBOZHOU_PALETTE.travertine));
  }
  const hallPilingsMesh = new THREE.Mesh(mergePartsWithColors(hallPilingParts, 'HallMarinePilings'), mats.toonVertexSolid);
  hallPilingsMesh.userData.obstacle = false; // collision-allow-passthrough: underwater structural terminal pilings
  hallGroup.add(hallPilingsMesh);

  const hallDeck = new THREE.Mesh(new THREE.BoxGeometry(22.0, 0.20, 11.0), mats.teak);
  hallDeck.name = 'TerminalHallTeakDeck';
  hallDeck.position.set(0, HALL_Y - 0.10, 19.5);
  tagWalkable(hallDeck);
  hallGroup.add(hallDeck);

  walkableRects.push({
    id: 'term_hall_deck',
    lx: 0,
    lz: 19.5,
    halfW: 11.0,
    halfL: 5.5,
    yaw: 0,
    y: HALL_Y,
    surfaceType: 'wood',
    clampEdges: false,
  });

  // 候船厅外檐白大理石包边 + 临江暖琥珀反光暗槽灯带
  const hallFascia = new THREE.Mesh(
    mergePartsWithColors(
      [
        boxPart(22.3, 0.24, 0.16, 0, HALL_Y - 0.10, 14.0, LUOBOZHOU_PALETTE.whiteMarble),
        boxPart(22.3, 0.24, 0.16, 0, HALL_Y - 0.10, 25.0, LUOBOZHOU_PALETTE.whiteMarble),
        boxPart(0.16, 0.24, 11.3, -11.0, HALL_Y - 0.10, 19.5, LUOBOZHOU_PALETTE.whiteMarble),
        boxPart(0.16, 0.24, 11.3, 11.0, HALL_Y - 0.10, 19.5, LUOBOZHOU_PALETTE.whiteMarble),
      ],
      'HallFascia'
    ),
    mats.toonVertexSolid
  );
  hallFascia.userData.obstacle = false; // collision-allow-passthrough: exterior floor slab fascia trim
  hallGroup.add(hallFascia);

  const hallUnderGlow = new THREE.Mesh(
    mergePartsWithColors(
      [
        boxPart(21.6, 0.055, 0.05, 0, HALL_Y - 0.22, 25.12, 0xffd584),
        boxPart(0.05, 0.055, 10.6, -11.12, HALL_Y - 0.22, 19.5, 0xffd584),
        boxPart(0.05, 0.055, 10.6, 11.12, HALL_Y - 0.22, 19.5, 0xffd584),
      ],
      'HallUnderGlow'
    ),
    mats.barGlowStrip
  );
  hallUnderGlow.userData.obstacle = false; // collision-allow-passthrough: exterior warm under-deck reflection strip
  hallUnderGlow.userData.skipAnimeOutline = true;
  hallGroup.add(hallUnderGlow);

  // 2.3 候船厅 10 根日光白大理石列柱 + Finns 双跨曲面浅蜜金竹构海浪大屋顶（顶高 +8.15m！）
  const hallEaveY = HALL_Y + 4.02; // +4.64
  const hallCols = [
    [-10.2, 14.6], [-5.2, 14.6], [5.2, 14.6], [10.2, 14.6],
    [-10.2, 19.5], [10.2, 19.5],
    [-10.2, 24.4], [-5.2, 24.4], [5.2, 24.4], [10.2, 24.4],
  ];
  const hallColParts = [];
  for (let i = 0; i < hallCols.length; i++) {
    const [cx, cz] = hallCols[i];
    hallColParts.push(
      boxPart(0.56, 0.32, 0.56, cx, HALL_Y + 0.16, cz, LUOBOZHOU_PALETTE.travertine),
      boxPart(0.46, 0.05, 0.46, cx, HALL_Y + 0.34, cz, LUOBOZHOU_PALETTE.brass),
      cylPart(0.18, 0.20, 3.65, 10, cx, HALL_Y + 0.34 + 1.825, cz, LUOBOZHOU_PALETTE.whiteMarble),
      torusPart(0.20, 0.024, 6, 12, cx, HALL_Y + 3.62, cz, LUOBOZHOU_PALETTE.brass, [Math.PI * 0.5, 0, 0]),
      boxPart(0.46, 0.16, 0.46, cx, hallEaveY - 0.04, cz, LUOBOZHOU_PALETTE.bambooHoney)
    );
    pushObstacleBox(`term_hall_col_${i}`, cx, cz, 0.30, 0.30, HALL_Y, hallEaveY, 'terminal-column');
  }
  const hallColsMesh = new THREE.Mesh(mergePartsWithColors(hallColParts, 'TerminalHallCols'), mats.toonVertexSolid);
  tagSolid(hallColsMesh, false);
  hallGroup.add(hallColsMesh);

  // 顶圈白石承重系梁
  const hallTieMesh = new THREE.Mesh(
    mergePartsWithColors(
      [
        boxPart(20.6, 0.22, 0.22, 0, hallEaveY + 0.02, 14.6, LUOBOZHOU_PALETTE.whiteMarble),
        boxPart(20.6, 0.22, 0.22, 0, hallEaveY + 0.02, 24.4, LUOBOZHOU_PALETTE.whiteMarble),
        boxPart(0.22, 0.22, 10.0, -10.2, hallEaveY + 0.02, 19.5, LUOBOZHOU_PALETTE.whiteMarble),
        boxPart(0.22, 0.22, 10.0, 10.2, hallEaveY + 0.02, 19.5, LUOBOZHOU_PALETTE.whiteMarble),
      ],
      'TerminalHallTieBeams'
    ),
    mats.toonVertexSolid
  );
  hallTieMesh.userData.obstacle = false; // collision-allow-passthrough: overhead hall roof tie beams at +4.64m
  hallGroup.add(hallTieMesh);

  // Finns 标志性三跨曲面浅蜜金层压竹构海浪大屋顶（23.6m × 12.8m，中央主跨直耸 +8.15m 穹顶迎宾，左右翼跨罩护礼宾台与沙发湾！）
  const hallWaveBaseY = hallEaveY + 0.08;
  const hallWaveRoof = createBaliWaveRoof({
    width: 23.6,
    depth: 12.8,
    archHeight: 3.45,
    waveCount: 3,
    wingLift: 1.05,
    thickness: 0.22,
    style: 'bamboo_wave',
    mats,
    addRibs: true,
    addGlowRibs: true,
  });
  hallWaveRoof.position.set(0, hallWaveBaseY, 19.5);
  hallGroup.add(hallWaveRoof);

  // Finns 浅蜜金弯竹束伞柱撑（每根柱头严格通过 getUndersideY 紧贴屋面壳底，0 悬空、0 穿刺！）
  const hallFanParts = [];
  for (let i = 0; i < hallCols.length; i++) {
    const [cx, cz] = hallCols[i];
    const underY = hallWaveBaseY + hallWaveRoof.userData.getUndersideY(cx, cz - 19.5) - 0.04;
    const spanH = Math.max(0.16, underY - hallEaveY);
    hallFanParts.push(
      cylPart(0.095, 0.13, spanH, 8, cx, hallEaveY + spanH * 0.5, cz, LUOBOZHOU_PALETTE.bambooHoney),
      torusPart(0.15, 0.022, 6, 10, cx, hallEaveY + 0.07, cz, LUOBOZHOU_PALETTE.brass, [Math.PI * 0.5, 0, 0])
    );
    if (spanH > 0.48) {
      for (const [dx, dz] of [[0.38, 0], [-0.38, 0], [0, 0.36], [0, -0.36]]) {
        const tx = cx + dx;
        const tz = cz + dz;
        if (Math.abs(tx) > 11.2 || Math.abs(tz - 19.5) > 5.9) continue;
        const targetY = hallWaveBaseY + hallWaveRoof.userData.getUndersideY(tx, tz - 19.5) - 0.08;
        const dy = targetY - hallEaveY;
        if (dy < 0.32) continue;
        const len = Math.hypot(dx, dy, dz);
        hallFanParts.push(
          cylPart(0.044, 0.052, len, 6, cx + dx * 0.5, hallEaveY + dy * 0.5, cz + dz * 0.5, LUOBOZHOU_PALETTE.teak, [
            Math.atan2(dz, dy),
            0,
            -Math.atan2(dx, dy),
          ])
        );
      }
    }
  }
  const hallFanMesh = new THREE.Mesh(mergePartsWithColors(hallFanParts, 'TerminalHallFanStruts'), mats.toonVertexSolid);
  hallFanMesh.userData.obstacle = false; // collision-allow-passthrough: high bamboo fan struts above +4.64m
  hallGroup.add(hallFanMesh);

  // 2.4 候船厅高空藤编主吊灯阵（6 盏分别悬于三道高耸海浪穹顶之下，吊线精准贴齐曲面壳底！）+ 满天星暖光天幕 + 巴厘主招牌
  for (const [lx, lz, st] of [
    [-7.6, 17.6, 'teardrop'], [0.0, 17.6, 'dome'], [7.6, 17.6, 'teardrop'],
    [-7.6, 21.6, 'dome'], [0.0, 21.6, 'teardrop'], [7.6, 21.6, 'dome'],
  ]) {
    const underY = hallWaveBaseY + hallWaveRoof.userData.getUndersideY(lx, lz - 19.5);
    const shadeH = 0.50;
    const shadeCenterY = Math.min(hallEaveY - 0.72, underY - 0.85);
    const cordLen = Math.max(0.36, underY - (shadeCenterY + shadeH * 0.5) - 0.02);
    const ch = createRattanLantern({ radius: 0.36, height: shadeH, cordLength: cordLen, style: st, mats });
    ch.position.set(lx, shadeCenterY, lz);
    hallGroup.add(ch);
  }

  const hallFairy = createOverheadFairyCanopy({
    width: 19.6,
    depth: 9.2,
    strands: 4,
    bulbsPerStrand: 9,
    sag: 0.36,
    mats,
  });
  hallFairy.position.set(0, hallEaveY - 0.14, 19.5);
  hallGroup.add(hallFairy);

  // 面向滨江东路来宾的 7.6m 宏伟白大理石×香槟金航站楼主招牌（悬于正门额枋 +4.55m，净高 3.3m 畅行！）
  const hallHeroSign = createSignBoardMesh(
    {
      width: 7.6,
      height: 1.46,
      thickness: 0.14,
      doubleSided: false,
      signConfig: {
        cacheKey: 'lbz_mainland_terminal_hero_sign_v1',
        width: 1280,
        height: 260,
        style: 'driftwood',
        kicker: 'LUOBOZHOU BALI SUNSET CLUB · VIP MARINE TERMINAL',
        title: '萝卜洲巴厘落日俱乐部 · VIP 水上航站楼',
        subtitle: 'LUXURY DOUBLE-DECK YACHT SHUTTLE  ·  DIRECT CROSSING TO LUOBOZHOU ISLAND',
      },
    },
    mats
  );
  hallHeroSign.position.set(0, hallEaveY - 0.16, 14.34);
  hallHeroSign.rotation.y = Math.PI; // 正面朝向 -Z 落客广场！
  hallGroup.add(hallHeroSign);

  // 2.5 候船厅四周通透玻璃护栏（正门 lx∈[-4,+4] 与临江栈桥口 lx∈[-4,+4] 100% 开放畅通！）
  const hallRails = [
    { id: 'term_hall_r_s', x0: -10.90, z0: 14.12, x1: -10.90, z1: 24.88 },
    { id: 'term_hall_r_n', x0: 10.90, z0: 14.12, x1: 10.90, z1: 24.88 },
    { id: 'term_hall_r_ws', x0: -10.90, z0: 14.12, x1: -4.15, z1: 14.12 },
    { id: 'term_hall_r_wn', x0: 4.15, z0: 14.12, x1: 10.90, z1: 14.12 },
    { id: 'term_hall_r_es', x0: -10.90, z0: 24.88, x1: -4.15, z1: 24.88 },
    { id: 'term_hall_r_en', x0: 4.15, z0: 24.88, x1: 10.90, z1: 24.88 },
  ];
  for (const r of hallRails) {
    hallGroup.add(buildBaliGlassRailing({ x0: r.x0, z0: r.z0, x1: r.x1, z1: r.z1, yBase: HALL_Y, height: 1.04, mats }));
    pushObstacleBox(
      r.id,
      (r.x0 + r.x1) * 0.5,
      (r.z0 + r.z1) * 0.5,
      Math.max(0.10, Math.abs(r.x1 - r.x0) * 0.5 + 0.04),
      Math.max(0.10, Math.abs(r.z1 - r.z0) * 0.5 + 0.04),
      HALL_Y,
      HALL_Y + 1.25,
      'terminal-railing'
    );
  }

  // 2.6 南侧候船湾（lx ∈ [-9.6, -5.8]）：白大理石发光 VIP 礼宾登记台 + 热带鲜花 + 度假礼宾员！
  const deskParts = [
    // 优雅弧角白大理石礼宾总台（面向大厅中央 +X）
    boxPart(1.02, 1.06, 4.6, -7.2, HALL_Y + 0.53, 19.5, LUOBOZHOU_PALETTE.whiteMarble),
    boxPart(1.20, 0.09, 4.82, -7.2, HALL_Y + 1.08, 19.5, LUOBOZHOU_PALETTE.teakLight),
    boxPart(1.24, 0.03, 4.86, -7.2, HALL_Y + 1.02, 19.5, LUOBOZHOU_PALETTE.brass),
    // 前沿浅蜜金垂直木格栅装饰
    ...Array.from({ length: 13 }, (_, k) =>
      boxPart(0.06, 0.78, 0.06, -6.68, HALL_Y + 0.50, 17.5 + k * 0.33, LUOBOZHOU_PALETTE.bambooHoney)
    ),
    // 桌面双台迎宾电子平板 + 金色船票托盘 + 鲜花花瓶
    boxPart(0.28, 0.025, 0.36, -6.92, HALL_Y + 1.16, 18.6, 0x1b222c, [0, 0, -0.35]),
    boxPart(0.26, 0.02, 0.22, -6.95, HALL_Y + 1.14, 20.4, LUOBOZHOU_PALETTE.brass),
    cylPart(0.10, 0.14, 0.30, 10, -7.08, HALL_Y + 1.26, 19.5, LUOBOZHOU_PALETTE.whiteMarble),
    octaPart(0.14, -7.08, HALL_Y + 1.48, 19.5, LUOBOZHOU_PALETTE.frangipaniWhite),
    octaPart(0.08, -7.02, HALL_Y + 1.54, 19.42, LUOBOZHOU_PALETTE.frangipaniGold),
  ];
  const deskMesh = new THREE.Mesh(mergePartsWithColors(deskParts, 'ConciergeCheckInDesk'), mats.toonVertexSolid);
  tagSolid(deskMesh, false);
  hallGroup.add(deskMesh);

  const deskGlow = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 4.4), mats.barGlowStrip);
  deskGlow.position.set(-6.64, HALL_Y + 0.08, 19.5);
  deskGlow.userData.obstacle = false; // collision-allow-passthrough: concierge desk plinth warm glow strip
  deskGlow.userData.skipAnimeOutline = true;
  hallGroup.add(deskGlow);

  const concierge = buildConciergeStaff(mats);
  concierge.position.set(-8.15, HALL_Y, 19.5);
  concierge.rotation.y = Math.PI * 0.5; // 面向中央大道微笑迎宾
  hallGroup.add(concierge);

  const deskLantern = createTableLantern({ height: 0.26, mats });
  deskLantern.position.set(-7.05, HALL_Y + 1.13, 21.2);
  hallGroup.add(deskLantern);

  pushObstacleBox('term_concierge_desk', -7.2, 19.5, 0.65, 2.48, HALL_Y, HALL_Y + 1.35, 'terminal-desk');

  // 2.7 北侧江景候船湾（lx ∈ [+5.8, +9.6]）：2 组纯白亚麻 VIP 候船沙发（面朝百里柳江观看游艇进港！）
  hallGroup.add(
    buildTerminalLoungeBay({ cx: 7.7, cz: 17.5, yBase: HALL_Y, yaw: 0, mats, pillAccent: LUOBOZHOU_PALETTE.turquoise }),
    buildTerminalLoungeBay({ cx: 7.7, cz: 21.8, yBase: HALL_Y, yaw: 0, mats, pillAccent: LUOBOZHOU_PALETTE.coral })
  );
  pushObstacleBox('term_lounge_bay_1', 7.7, 17.5, 1.38, 1.24, HALL_Y, HALL_Y + 1.25, 'terminal-lounge');
  pushObstacleBox('term_lounge_bay_2', 7.7, 21.8, 1.38, 1.24, HALL_Y, HALL_Y + 1.25, 'terminal-lounge');

  // 2.8 ★ 双屏联动高分辨率实时动态航班电子看板（1: 候船厅迎宾侧独立白大理石立式大屏；2: 登船口高悬双面大屏！）
  const depTotem = new THREE.Group();
  depTotem.name = 'MainlandDepartureBoardTotem';
  depTotem.position.set(-7.6, HALL_Y, 15.65);
  depTotem.rotation.y = Math.PI + 0.24; // 微朝向主通道来宾（-Z/+X），100% 避让中央 8m 动线与列柱！
  const totemParts = [
    boxPart(3.32, 0.42, 0.46, 0, 0.21, 0, LUOBOZHOU_PALETTE.travertine),
    boxPart(3.20, 1.88, 0.20, 0, 1.38, 0, LUOBOZHOU_PALETTE.whiteMarble),
    boxPart(3.30, 0.065, 0.26, 0, 2.35, 0, LUOBOZHOU_PALETTE.brass),
    boxPart(3.30, 0.055, 0.26, 0, 0.44, 0, LUOBOZHOU_PALETTE.brass),
  ];
  const totemFrame = new THREE.Mesh(mergePartsWithColors(totemParts, 'DepTotemFrame'), mats.toonVertexSolid);
  tagSolid(totemFrame, false);
  depTotem.add(totemFrame);

  const totemScreenF = new THREE.Mesh(new THREE.PlaneGeometry(2.96, 1.36), depBoardMat);
  totemScreenF.position.set(0, 1.40, 0.115);
  totemScreenF.userData.obstacle = false; // collision-allow-passthrough: live departure schedule screen
  totemScreenF.userData.skipAnimeOutline = true;
  depTotem.add(totemScreenF);
  const totemScreenB = new THREE.Mesh(new THREE.PlaneGeometry(2.96, 1.36), depBoardMat);
  totemScreenB.position.set(0, 1.40, -0.115);
  totemScreenB.rotation.y = Math.PI;
  totemScreenB.userData.obstacle = false; // collision-allow-passthrough: live departure schedule screen back
  totemScreenB.userData.skipAnimeOutline = true;
  depTotem.add(totemScreenB);
  hallGroup.add(depTotem);
  pushObstacleBox('term_dep_board_totem', -7.6, 15.65, 1.66, 0.28, HALL_Y, HALL_Y + 2.40, 'terminal-board', Math.PI + 0.24);

  // 候船厅临江门廊上方高悬 4.6m 航班指示大屏（走去栈桥抬头即见倒计时，底部净高 3.1m 绝不撞头！）
  const overheadDepGroup = new THREE.Group();
  overheadDepGroup.name = 'OverheadDepartureHeader';
  overheadDepGroup.position.set(0, hallEaveY - 0.72, 24.4);
  const ohFrame = new THREE.Mesh(
    mergePartsWithColors(
      [
        boxPart(4.68, 1.46, 0.16, 0, 0, 0, LUOBOZHOU_PALETTE.whiteMarble),
        boxPart(4.78, 0.06, 0.20, 0, 0.76, 0, LUOBOZHOU_PALETTE.brass),
        boxPart(4.78, 0.06, 0.20, 0, -0.76, 0, LUOBOZHOU_PALETTE.brass),
        cylPart(0.024, 0.024, 0.65, 6, -1.8, 1.0, 0, LUOBOZHOU_PALETTE.brass),
        cylPart(0.024, 0.024, 0.65, 6, 1.8, 1.0, 0, LUOBOZHOU_PALETTE.brass),
      ],
      'OverheadDepFrame'
    ),
    mats.toonVertexSolid
  );
  ohFrame.userData.obstacle = false; // collision-allow-passthrough: overhead suspended departure board >= 3.2m
  overheadDepGroup.add(ohFrame);
  const ohFaceA = new THREE.Mesh(new THREE.PlaneGeometry(4.42, 1.24), depBoardMat);
  ohFaceA.position.z = -0.092;
  ohFaceA.rotation.y = Math.PI;
  ohFaceA.userData.obstacle = false; // collision-allow-passthrough: overhead suspended departure board face
  ohFaceA.userData.skipAnimeOutline = true;
  const ohFaceB = new THREE.Mesh(new THREE.PlaneGeometry(4.42, 1.24), depBoardMat);
  ohFaceB.position.z = 0.092;
  ohFaceB.userData.obstacle = false; // collision-allow-passthrough: overhead suspended departure board face
  ohFaceB.userData.skipAnimeOutline = true;
  overheadDepGroup.add(ohFaceA, ohFaceB);
  hallGroup.add(overheadDepGroup);

  group.add(hallGroup);

  // =========================================================================
  // ZONE 3: 28m 临江白橡木栈桥 + 北侧全景打卡阳台 + 24m×6.5m T 型游艇靠泊平台 + Alila 登船亭 & 可动舷梯
  //         lz ∈ [+25.0, +54.5], pier deck ly = -0.50 (world -2.70m)
  // =========================================================================
  const pierGroup = new THREE.Group();
  pierGroup.name = 'OverWaterBoardingPierComplex';

  // 3.1 下阶临江过渡大阶（lz ∈ [+25.0, +29.5], lx ∈ [-4.0, +4.0], HALL_Y +0.62 -> PIER_Y -0.50，10 级中点齐平零浮空/零陷脚！）
  const pierRampParts = [];
  const stairSteps = 10;
  const stairDepth = 4.5 / stairSteps;
  const stairRise = (HALL_Y - PIER_Y) / stairSteps;
  for (let i = 0; i < stairSteps; i++) {
    const sy = THREE.MathUtils.lerp(HALL_Y, PIER_Y, (i + 0.5) / stairSteps);
    const sz = 25.0 + (i + 0.5) * stairDepth;
    const stepThick = stairRise + 0.12;
    pierRampParts.push(
      boxPart(8.0, stepThick, stairDepth + 0.05, 0, sy - stepThick * 0.5, sz, i % 2 === 0 ? LUOBOZHOU_PALETTE.teakLight : LUOBOZHOU_PALETTE.whiteMarble)
    );
  }
  const pierRampMesh = new THREE.Mesh(mergePartsWithColors(pierRampParts, 'PierDescentStairs'), mats.toonVertexSolid);
  tagWalkable(pierRampMesh);
  pierGroup.add(pierRampMesh);

  // 过渡台阶两侧随坡度严丝合缝防坠通透护栏（0 底部悬空、0 顶部埋入踏步、0 侵入可走坡道！）
  for (const sx of [-4.04, 4.04]) {
    const rampRail = buildSlopedBaliGlassRailing({
      x: sx,
      z0: 25.05,
      y0: HALL_Y,
      z1: 29.45,
      y1: PIER_Y,
      height: 1.04,
      mats,
    });
    pierGroup.add(rampRail);
    pushObstacleBox(`term_ramp_rail_${sx > 0 ? 'n' : 's'}`, sx, 27.25, 0.10, 2.25, PIER_Y, HALL_Y + 1.25, 'terminal-railing');
  }

  walkableRamps.push({
    id: 'term_pier_descent_ramp',
    lx: 0,
    lz: 27.25,
    halfW: 4.0,
    halfL: 2.25,
    yaw: 0,
    yStart: HALL_Y,
    yEnd: PIER_Y,
    surfaceType: 'wood',
    axis: 'z',
  });

  // 3.2 主临江栈桥（lz ∈ [+29.5, +48.0], lx ∈ [-4.0, +4.0], ly = -0.50）
  const boardwalkDeck = new THREE.Mesh(new THREE.BoxGeometry(8.0, 0.22, 18.5), mats.teak);
  boardwalkDeck.name = 'OverWaterBoardwalkDeck';
  boardwalkDeck.position.set(0, PIER_Y - 0.11, 38.75);
  tagWalkable(boardwalkDeck);
  pierGroup.add(boardwalkDeck);

  walkableRects.push({
    id: 'term_pier_boardwalk',
    lx: 0,
    lz: 38.75,
    halfW: 4.0,
    halfL: 9.30,
    yaw: 0,
    y: PIER_Y,
    surfaceType: 'wood',
    clampEdges: false,
  });

  // 3.3 北侧全景打卡阳台（lx ∈ [+4.0, +12.0], lz ∈ [+34.0, +44.0], ly = -0.50，与主栈桥齐平无缝连通！）
  const overlookDeck = new THREE.Mesh(new THREE.BoxGeometry(8.0, 0.22, 10.0), mats.travertine);
  overlookDeck.name = 'PhotoOverlookBalconyDeck';
  overlookDeck.position.set(8.0, PIER_Y - 0.11, 39.0);
  tagWalkable(overlookDeck);
  pierGroup.add(overlookDeck);

  walkableRects.push({
    id: 'term_photo_overlook',
    lx: 8.0,
    lz: 39.0,
    halfW: 4.05,
    halfL: 5.0,
    yaw: 0,
    y: PIER_Y,
    surfaceType: 'stone',
    clampEdges: false,
  });

  // 3.4 24m × 6.5m 宏阔 T 型游艇靠泊平台（lx ∈ [-12.0, +12.0], lz ∈ [+48.0, +54.5], ly = -0.50）
  const tHeadDeck = new THREE.Mesh(new THREE.BoxGeometry(24.0, 0.24, 6.5), mats.teak);
  tHeadDeck.name = 'THeadBoardingPlatformDeck';
  tHeadDeck.position.set(0, PIER_Y - 0.12, 51.25);
  tagWalkable(tHeadDeck);
  pierGroup.add(tHeadDeck);

  walkableRects.push({
    id: 'term_thead_platform',
    lx: 0,
    lz: 51.25,
    halfW: 12.0,
    halfL: 3.30,
    yaw: 0,
    y: PIER_Y,
    surfaceType: 'wood',
    clampEdges: false,
  });

  // 3.5 全栈桥、阳台与 T 型平台深水白石桩柱与承重横梁（全部直插 ly = -4.60 水底，稳若磐石！）
  const pierPileParts = [];
  const addPile = (px, pz) => {
    pierPileParts.push(
      cylPart(0.24, 0.28, 4.10, 8, px, PIER_Y - 0.22 - 2.05, pz, LUOBOZHOU_PALETTE.bambooHoney),
      torusPart(0.29, 0.045, 6, 10, px, WATER_Y + 0.08, pz, LUOBOZHOU_PALETTE.whiteMarble, [Math.PI * 0.5, 0, 0])
    );
  };
  for (const pz of [28.0, 32.5, 37.0, 41.5, 46.0]) {
    addPile(-3.4, pz);
    addPile(3.4, pz);
    pierPileParts.push(boxPart(7.6, 0.28, 0.28, 0, PIER_Y - 0.28, pz, LUOBOZHOU_PALETTE.whiteMarble));
  }
  for (const pz of [34.8, 39.0, 43.2]) {
    addPile(7.6, pz);
    addPile(11.3, pz);
    pierPileParts.push(boxPart(7.8, 0.28, 0.28, 8.0, PIER_Y - 0.28, pz, LUOBOZHOU_PALETTE.whiteMarble));
  }
  for (const px of [-11.2, -6.8, -2.4, 2.4, 6.8, 11.2]) {
    addPile(px, 48.6);
    addPile(px, 53.8);
    pierPileParts.push(boxPart(0.30, 0.30, 6.0, px, PIER_Y - 0.30, 51.2, LUOBOZHOU_PALETTE.whiteMarble));
  }
  const pierPilingsMesh = new THREE.Mesh(mergePartsWithColors(pierPileParts, 'PierMarinePilings'), mats.toonVertexSolid);
  pierPilingsMesh.userData.obstacle = false; // collision-allow-passthrough: underwater structural pier pilings
  pierGroup.add(pierPilingsMesh);

  // 栈桥与 T 型平台外沿双色发光水影灯带（临泊位侧蒂芙尼青引导灯带 + 两侧暖金倒影灯带，0 动态光源！）
  const pierWarmGlow = new THREE.Mesh(
    mergePartsWithColors(
      [
        boxPart(0.05, 0.06, 18.2, -4.05, PIER_Y - 0.16, 38.75, 0xffd584),
        boxPart(0.05, 0.06, 9.8, 12.05, PIER_Y - 0.16, 39.0, 0xffd584),
        boxPart(0.05, 0.06, 6.4, -12.05, PIER_Y - 0.16, 51.25, 0xffd584),
        boxPart(0.05, 0.06, 6.4, 12.05, PIER_Y - 0.16, 51.25, 0xffd584),
      ],
      'PierWarmEdgeGlow'
    ),
    mats.barGlowStrip
  );
  pierWarmGlow.userData.obstacle = false; // collision-allow-passthrough: under-pier warm water reflection strip
  pierWarmGlow.userData.skipAnimeOutline = true;
  pierGroup.add(pierWarmGlow);

  const berthAquaGlow = new THREE.Mesh(new THREE.BoxGeometry(23.6, 0.07, 0.06), mats.turquoiseGlow);
  berthAquaGlow.position.set(0, PIER_Y - 0.14, 54.55);
  berthAquaGlow.userData.obstacle = false; // collision-allow-passthrough: glowing turquoise berth docking strip
  berthAquaGlow.userData.skipAnimeOutline = true;
  pierGroup.add(berthAquaGlow);

  // 3.6 栈桥、打卡阳台与 T 型平台全周通透玻璃护栏（精确保留打卡阳台入口 & 中央 3.2m 登船口！）
  const pierRails = [
    // 主栈桥南侧全段
    { id: 'term_pier_r_s', x0: -3.92, z0: 29.55, x1: -3.92, z1: 48.05 },
    // 主栈桥北侧（前后两段，中段 lz∈[34.1..43.9] 完全敞开通向全景打卡阳台！）
    { id: 'term_pier_r_n1', x0: 3.92, z0: 29.55, x1: 3.92, z1: 34.05 },
    { id: 'term_pier_r_n2', x0: 3.92, z0: 43.95, x1: 3.92, z1: 48.05 },
    // 全景打卡阳台三面外沿
    { id: 'term_ovl_r_w', x0: 3.95, z0: 34.08, x1: 11.92, z1: 34.08 },
    { id: 'term_ovl_r_e', x0: 3.95, z0: 43.92, x1: 11.92, z1: 43.92 },
    { id: 'term_ovl_r_n', x0: 11.92, z0: 34.08, x1: 11.92, z1: 43.92 },
    // T 型平台西侧（避开主栈桥口 [-3.92..+3.92]）
    { id: 'term_th_r_ws', x0: -11.92, z0: 48.08, x1: -3.95, z1: 48.08 },
    { id: 'term_th_r_wn', x0: 3.95, z0: 48.08, x1: 11.92, z1: 48.08 },
    // T 型平台南北两端
    { id: 'term_th_r_s', x0: -11.92, z0: 48.08, x1: -11.92, z1: 54.42 },
    { id: 'term_th_r_n', x0: 11.92, z0: 48.08, x1: 11.92, z1: 54.42 },
    // T 型平台东侧临泊位护栏（正中 lx ∈ [-1.65, +1.65] 为 3.3m 宽无障碍登船口！）
    { id: 'term_th_r_es', x0: -11.92, z0: 54.42, x1: -1.65, z1: 54.42 },
    { id: 'term_th_r_en', x0: 1.65, z0: 54.42, x1: 11.92, z1: 54.42 },
  ];
  for (const r of pierRails) {
    pierGroup.add(buildBaliGlassRailing({ x0: r.x0, z0: r.z0, x1: r.x1, z1: r.z1, yBase: PIER_Y, height: 1.04, mats }));
    pushObstacleBox(
      r.id,
      (r.x0 + r.x1) * 0.5,
      (r.z0 + r.z1) * 0.5,
      Math.max(0.10, Math.abs(r.x1 - r.x0) * 0.5 + 0.04),
      Math.max(0.10, Math.abs(r.z1 - r.z0) * 0.5 + 0.04),
      PIER_Y,
      PIER_Y + 1.25,
      'terminal-pier-railing'
    );
  }

  // 3.7 栈桥沿线白大理石发光灯柱 + 高空交错爱迪生暖光串灯（0 动态光源！）
  const lightMastPosts = [];
  for (const lz of [31.5, 36.5, 41.5, 46.5]) {
    const bS = buildPierLanternBollard(mats, 1.15);
    bS.position.set(-3.42, PIER_Y, lz);
    pierGroup.add(bS);
    pushObstacleBox(`term_pier_bollard_s_${lz}`, -3.42, lz, 0.20, 0.20, PIER_Y, PIER_Y + 1.25, 'terminal-bollard');

    if (lz < 34 || lz > 44) {
      const bN = buildPierLanternBollard(mats, 1.15);
      bN.position.set(3.42, PIER_Y, lz);
      pierGroup.add(bN);
      pushObstacleBox(`term_pier_bollard_n_${lz}`, 3.42, lz, 0.20, 0.20, PIER_Y, PIER_Y + 1.25, 'terminal-bollard');
    }
    // 两侧纤细纯白串灯灯杆（高度 3.6m，贴护栏内侧）
    lightMastPosts.push(
      cylPart(0.045, 0.06, 3.6, 8, -3.72, PIER_Y + 1.8, lz, LUOBOZHOU_PALETTE.whiteMarble),
      octaPart(0.08, -3.72, PIER_Y + 3.66, lz, LUOBOZHOU_PALETTE.brass)
    );
    if (lz < 34 || lz > 44) {
      lightMastPosts.push(
        cylPart(0.045, 0.06, 3.6, 8, 3.72, PIER_Y + 1.8, lz, LUOBOZHOU_PALETTE.whiteMarble),
        octaPart(0.08, 3.72, PIER_Y + 3.66, lz, LUOBOZHOU_PALETTE.brass)
      );
    }
  }
  const mastMesh = new THREE.Mesh(mergePartsWithColors(lightMastPosts, 'PierStringLightMasts'), mats.toonVertexSolid);
  mastMesh.userData.obstacle = false; // collision-allow-passthrough: slim masts aligned inside pier railing OBB
  pierGroup.add(mastMesh);

  // 栈桥高空交叉爱迪生串灯（y = PIER_Y + 3.55 = +3.05m，净空 > 3.2m！）
  for (const [p0, p1] of [
    [[-3.72, PIER_Y + 3.55, 31.5], [3.72, PIER_Y + 3.55, 31.5]],
    [[-3.72, PIER_Y + 3.55, 31.5], [3.72, PIER_Y + 3.55, 46.5]],
    [[3.72, PIER_Y + 3.55, 31.5], [-3.72, PIER_Y + 3.55, 46.5]],
    [[-3.72, PIER_Y + 3.55, 46.5], [3.72, PIER_Y + 3.55, 46.5]],
  ]) {
    pierGroup.add(createStringLightGarland(p0, p1, { sag: 0.42, bulbCount: 9, mats }));
  }

  // 3.8 北侧全景打卡阳台精装：巴厘白金环形落日花环打卡拱门 + 2 座面向萝卜洲望远镜 + 观景石雕火盆 + 白木长椅！
  const archParts = [
    boxPart(0.54, 0.36, 0.54, 9.8, PIER_Y + 0.18, 36.8, LUOBOZHOU_PALETTE.whiteMarble),
    boxPart(0.54, 0.36, 0.54, 9.8, PIER_Y + 0.18, 41.2, LUOBOZHOU_PALETTE.whiteMarble),
    torusPart(2.2, 0.12, 8, 28, 9.8, PIER_Y + 2.25, 39.0, LUOBOZHOU_PALETTE.whiteMarble, [0, Math.PI * 0.5, 0]),
    torusPart(2.36, 0.04, 6, 28, 9.8, PIER_Y + 2.25, 39.0, LUOBOZHOU_PALETTE.brass, [0, Math.PI * 0.5, 0]),
    // 阳台靠西观景双人纯白长椅
    boxPart(0.68, 0.44, 2.4, 6.2, PIER_Y + 0.22, 39.0, LUOBOZHOU_PALETTE.teakLight),
    boxPart(0.60, 0.12, 2.3, 6.2, PIER_Y + 0.48, 39.0, LUOBOZHOU_PALETTE.linen),
  ];
  const archMesh = new THREE.Mesh(mergePartsWithColors(archParts, 'OverlookPhotoArchAndBench'), mats.toonVertexSolid);
  tagSolid(archMesh, true);
  pierGroup.add(archMesh);
  addBench(pierGroup, 6.27, PIER_Y + 0.54, 39, Math.PI / 2, 2.26, '候船长椅');
  pushObstacleBox('term_ovl_arch_s', 9.8, 36.8, 0.32, 0.32, PIER_Y, PIER_Y + 3.6, 'terminal-photo-arch');
  pushObstacleBox('term_ovl_arch_n', 9.8, 41.2, 0.32, 0.32, PIER_Y, PIER_Y + 3.6, 'terminal-photo-arch');
  pushObstacleBox('term_ovl_bench', 6.2, 39.0, 0.40, 1.24, PIER_Y, PIER_Y + 1.25, 'terminal-bench');

  pierGroup.add(
    createBauhiniaVineGarland([9.8, PIER_Y + 3.9, 37.2], [9.8, PIER_Y + 3.9, 40.8], {
      sag: 0.38,
      clusterCount: 6,
      scale: 0.78,
      mats,
    })
  );

  // 2 座望远镜直瞄东偏北（+Z）江对岸的萝卜洲巴厘落日俱乐部！
  for (const bx of [6.4, 9.6]) {
    const sc = buildOverlookBinoculars(mats, -Math.PI * 0.5); // 镜头指向 +Z 萝卜洲！
    sc.position.set(bx, PIER_Y, 43.25);
    pierGroup.add(sc);
    pushObstacleBox(`term_ovl_scope_${bx}`, bx, 43.25, 0.28, 0.28, PIER_Y, PIER_Y + 1.45, 'terminal-binoculars');
  }
  const ovlFire = createStoneFireBowl({ radius: 0.50, pedestalHeight: 0.52, mats });
  ovlFire.group.position.set(10.8, PIER_Y, 35.2);
  pierGroup.add(ovlFire.group);
  animatedFireBowls.push(ovlFire);
  pushObstacleBox('term_ovl_firebowl', 10.8, 35.2, 0.56, 0.56, PIER_Y, PIER_Y + 1.4, 'terminal-firebowl');

  // 3.9 T 型靠泊平台：Alila Uluwatu 白色悬挑格栅登船门廊（lx ∈ [-4.8, +4.8], lz ∈ [+49.0, +54.0]）
  const gateHeight = 3.72;
  const gateCols = [
    [-4.6, 49.2], [4.6, 49.2],
    [-4.6, 53.8], [4.6, 53.8],
  ];
  const gateColParts = [];
  for (let i = 0; i < gateCols.length; i++) {
    const [gx, gz] = gateCols[i];
    gateColParts.push(
      boxPart(0.42, 0.24, 0.42, gx, PIER_Y + 0.12, gz, LUOBOZHOU_PALETTE.travertine),
      boxPart(0.28, gateHeight - 0.24, 0.28, gx, PIER_Y + 0.24 + (gateHeight - 0.24) * 0.5, gz, LUOBOZHOU_PALETTE.whiteMarble),
      boxPart(0.34, 0.055, 0.34, gx, PIER_Y + gateHeight - 0.16, gz, LUOBOZHOU_PALETTE.brass)
    );
    pushObstacleBox(`term_gate_col_${i}`, gx, gz, 0.24, 0.24, PIER_Y, PIER_Y + gateHeight, 'terminal-gate-col');
  }
  const gateColsMesh = new THREE.Mesh(mergePartsWithColors(gateColParts, 'BoardingGateCols'), mats.toonVertexSolid);
  tagSolid(gateColsMesh, false);
  pierGroup.add(gateColsMesh);

  const gateAlila = createAlilaSlattedCabana({
    width: 9.4,
    depth: 4.8,
    height: gateHeight,
    cantilever: 1.10,
    slatSpacing: 0.34,
    mats,
    withLinen: true,
    withColumns: false,
    slatWalls: 'none',
  });
  gateAlila.position.set(0, PIER_Y, 51.5);
  pierGroup.add(gateAlila);

  // 登船门廊顶部灯箱招牌（面向走来栈桥的宾客 -Z + 面向游艇 +Z 双面可见！）
  const gateSign = createSignBoardMesh(
    {
      width: 4.8,
      height: 0.92,
      thickness: 0.12,
      doubleSided: true,
      signConfig: {
        cacheKey: 'lbz_mainland_boarding_gate_sign_v1',
        width: 960,
        height: 200,
        style: 'driftwood',
        kicker: 'GATE 01 · LUOBOZHOU EXPRESS YACHT',
        title: '1 号登船口 · BOARDING GATE',
        subtitle: 'PRESS [F] TO EMBARK · 靠岸后自动放下登船舷梯',
      },
    },
    mats
  );
  gateSign.position.set(0, PIER_Y + gateHeight - 0.56, 49.02);
  gateSign.rotation.y = Math.PI;
  pierGroup.add(gateSign);

  // 登船口两侧航海系船柱 + 靠泊橡胶护舷（沿 lz = +54.62，与游艇右舷 lz = +55.0 保持 0.38m 零穿模净距！）+ 冲浪板架 & 救生圈
  const dockHardwareParts = [];
  // 6 组靠泊防撞护舷
  for (const fx of [-10.0, -6.2, -2.8, 2.8, 6.2, 10.0]) {
    dockHardwareParts.push(
      boxPart(0.88, 0.44, 0.24, fx, PIER_Y - 0.20, 54.62, 0x2a313a),
      boxPart(0.92, 0.08, 0.26, fx, PIER_Y + 0.04, 54.62, LUOBOZHOU_PALETTE.whiteMarble)
    );
  }
  // 4 座香槟金系船柱与白麻绳卷
  for (const bx of [-10.2, -6.0, 6.0, 10.2]) {
    dockHardwareParts.push(
      cylPart(0.18, 0.22, 0.08, 10, bx, PIER_Y + 0.04, 53.85, LUOBOZHOU_PALETTE.travertine),
      cylPart(0.11, 0.13, 0.44, 10, bx, PIER_Y + 0.28, 53.85, LUOBOZHOU_PALETTE.brass),
      cylPart(0.16, 0.14, 0.08, 10, bx, PIER_Y + 0.52, 53.85, LUOBOZHOU_PALETTE.brass),
      torusPart(0.24, 0.045, 6, 14, bx + 0.32, PIER_Y + 0.045, 53.65, LUOBOZHOU_PALETTE.stuccoWarm, [Math.PI * 0.5, 0, 0])
    );
    pushObstacleBox(`term_mooring_bollard_${bx}`, bx, 53.85, 0.24, 0.24, PIER_Y, PIER_Y + 1.25, 'terminal-bollard');
  }
  // 南端冲浪板陈列架 & 北端救生圈打卡架（紧贴 T 型平台东西端，绝不阻塞登船区！）
  dockHardwareParts.push(
    // 南端（lx = -10.2, lz = 49.4）纯白×蒂芙尼青/珊瑚双冲浪板
    boxPart(1.8, 0.12, 0.52, -10.2, PIER_Y + 0.06, 49.4, LUOBOZHOU_PALETTE.teakLight),
    boxPart(0.46, 2.05, 0.08, -10.6, PIER_Y + 1.12, 49.4, LUOBOZHOU_PALETTE.linen, [0.06, 0.18, 0.08]),
    boxPart(0.14, 1.92, 0.095, -10.6, PIER_Y + 1.12, 49.4, LUOBOZHOU_PALETTE.turquoise, [0.06, 0.18, 0.08]),
    boxPart(0.44, 1.95, 0.08, -9.8, PIER_Y + 1.08, 49.4, LUOBOZHOU_PALETTE.linen, [0.06, -0.14, -0.06]),
    boxPart(0.14, 1.82, 0.095, -9.8, PIER_Y + 1.08, 49.4, LUOBOZHOU_PALETTE.coral, [0.06, -0.14, -0.06]),
    // 北端（lx = +10.2, lz = 49.4）度假白木救生圈立架
    boxPart(0.14, 1.48, 0.14, 10.2, PIER_Y + 0.74, 49.4, LUOBOZHOU_PALETTE.whiteMarble),
    torusPart(0.36, 0.09, 8, 16, 10.2, PIER_Y + 1.12, 49.55, LUOBOZHOU_PALETTE.linen),
    boxPart(0.12, 0.22, 0.20, 10.2, PIER_Y + 1.48, 49.55, LUOBOZHOU_PALETTE.turquoise),
    boxPart(0.12, 0.22, 0.20, 10.2, PIER_Y + 0.76, 49.55, LUOBOZHOU_PALETTE.turquoise)
  );
  pushObstacleBox('term_surfboard_rack', -10.2, 49.4, 0.96, 0.34, PIER_Y, PIER_Y + 2.1, 'terminal-prop');
  pushObstacleBox('term_lifebuoy_post', 10.2, 49.4, 0.42, 0.34, PIER_Y, PIER_Y + 1.6, 'terminal-prop');

  const dockHardwareMesh = new THREE.Mesh(mergePartsWithColors(dockHardwareParts, 'THeadDockHardware'), mats.toonVertexSolid);
  dockHardwareMesh.userData.obstacle = false; // collision-allow-passthrough: fender & deck props covered by exact OBBs
  pierGroup.add(dockHardwareMesh);

  // T 型平台两端礼仪花池
  for (const side of [-1, 1]) {
    const pl = createTropicalPlanter({
      width: 2.0,
      depth: 0.85,
      height: 0.48,
      style: 'limestone',
      mats,
      includeBauhinia: true,
      seed: side > 0 ? 701 : 702,
    });
    pl.group.position.set(side * 7.8, PIER_Y, 49.0);
    pierGroup.add(pl.group);
    pushObstacleBox(`term_thead_planter_${side > 0 ? 'n' : 's'}`, side * 7.8, 49.0, 1.04, 0.46, PIER_Y, PIER_Y + 1.25, 'terminal-planter');
  }

  // 登船口两侧发光靠岸状态灯标（靠岸=青柠亮灯，离港=暖琥珀待机）
  for (const bx of [-1.72, 1.72]) {
    const beaconBase = new THREE.Mesh(
      mergePartsWithColors(
        [
          cylPart(0.12, 0.14, 1.08, 8, bx, PIER_Y + 0.54, 54.22, LUOBOZHOU_PALETTE.whiteMarble),
          cylPart(0.15, 0.15, 0.05, 8, bx, PIER_Y + 1.10, 54.22, LUOBOZHOU_PALETTE.brass),
        ],
        `GateBeaconBase_${bx}`
      ),
      mats.toonVertexSolid
    );
    beaconBase.userData.obstacle = false; // collision-allow-passthrough: gate beacon aligned with railing edge
    pierGroup.add(beaconBase);

    const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), beaconMat);
    orb.position.set(bx, PIER_Y + 1.24, 54.22);
    orb.userData.obstacle = false; // collision-allow-passthrough: gate boarding beacon light
    orb.userData.skipAnimeOutline = true;
    pierGroup.add(orb);
  }

  // 3.10 ★ 可动液压折合登船舷梯（setGangwayOpen(true/false) 平滑展开搭接至游艇右舷 lz=+55.0..+55.6！）
  const gangwayPivot = new THREE.Group();
  gangwayPivot.name = 'ArticulatedBoardingGangway';
  gangwayPivot.position.set(0, PIER_Y - 0.05, 54.44);
  const gwLen = 1.24;
  const gwW = 2.86;
  const gwParts = [
    // 白橡木防滑舷梯桥面 + 4 道香槟金防滑条
    boxPart(gwW, 0.09, gwLen, 0, 0.045, gwLen * 0.5, LUOBOZHOU_PALETTE.teakLight),
    boxPart(gwW + 0.10, 0.12, 0.10, 0, 0.06, 0.04, LUOBOZHOU_PALETTE.brass),
    boxPart(gwW + 0.10, 0.10, 0.08, 0, 0.05, gwLen - 0.04, LUOBOZHOU_PALETTE.brass),
    ...Array.from({ length: 4 }, (_, k) =>
      boxPart(gwW - 0.24, 0.02, 0.05, 0, 0.095, 0.24 + k * 0.26, LUOBOZHOU_PALETTE.whiteMarble)
    ),
    // 两侧轻盈香槟金与白框登船扶手
    forSide(-1, gwW, gwLen),
    forSide(1, gwW, gwLen),
  ].flat();
  const gangwayMesh = new THREE.Mesh(mergePartsWithColors(gwParts, 'BoardingGangway'), mats.toonVertexSolid);
  gangwayMesh.userData.obstacle = false; // collision-allow-passthrough: animated boarding gangway bridge
  gangwayPivot.add(gangwayMesh);
  // 默认收起（pitch = -1.16 rad ≈ 66° 竖起）；靠岸时平滑展开至 pitch = 0
  let gangwayTargetOpen = false;
  let gangwayPitch = -1.16;
  gangwayPivot.rotation.x = gangwayPitch;
  pierGroup.add(gangwayPivot);

  group.add(pierGroup);

  // =========================================================================
  // 4. 动态动画、看板更新、舷梯控制与完整销毁接口
  // =========================================================================
  let simTime = 0;

  function setGangwayOpen(open) {
    gangwayTargetOpen = Boolean(open);
    beaconMat.color.setHex(gangwayTargetOpen ? 0xccf73a : 0x38d2cf);
  }

  function updateDepartureBoard(info) {
    depBoardCtrl.update(info || {});
  }

  function update(dt = 0.016, elapsed = 0, nightMix = 0) {
    const step = Math.min(0.06, Math.max(0, Number(dt) || 0.016));
    simTime = Number.isFinite(Number(elapsed)) && elapsed > 0 ? elapsed : simTime + step;

    waterWallMat.setTime(simTime);
    if (Number.isFinite(Number(nightMix))) {
      waterWallMat.setNightMix(nightMix);
    }

    // 登船舷梯平滑液压启闭动画
    const targetPitch = gangwayTargetOpen ? 0.0 : -1.16;
    gangwayPitch += (targetPitch - gangwayPitch) * Math.min(1, step * 5.2);
    gangwayPivot.rotation.x = gangwayPitch;

    for (let i = 0; i < animatedFireBowls.length; i++) {
      animatedFireBowls[i].update(simTime + i * 0.8);
    }
    for (let i = 0; i < animatedPalmGroves.length; i++) {
      animatedPalmGroves[i].update(simTime + i * 0.7);
    }
  }

  function setNightMix(nightMix = 0) {
    waterWallMat.setNightMix(nightMix);
  }

  function setClayMode(isClay = false) {
    waterWallMat.setClayMode(Boolean(isClay));
  }

  function dispose() {
    depBoardCtrl.dispose();
    for (const t of localTextures) t.dispose();
    for (const m of localMaterials) m.dispose();
    group.traverse((obj) => {
      if (obj.isMesh && obj.geometry && !obj.geometry.userData?.__lzShared) {
        obj.geometry.dispose();
      }
    });
  }

  return {
    group,
    walkableRects,
    walkableRamps,
    obstacleBoxes,
    boardingZone: { lx: 0, ly: PIER_Y, lz: 51.5, radius: 6.5 },
    valetSpawnLocal: { lx: 0, ly: VALET_Y, lz: 5.5, yaw: 0 },
    updateDepartureBoard,
    setGangwayOpen,
    update,
    setNightMix,
    setClayMode,
    dispose,
  };
}

function forSide(side, gwW, gwLen) {
  const sx = side * (gwW * 0.5 - 0.05);
  return [
    boxPart(0.06, 0.94, 0.06, sx, 0.52, 0.14, LUOBOZHOU_PALETTE.whiteMarble),
    boxPart(0.06, 0.94, 0.06, sx, 0.52, gwLen - 0.12, LUOBOZHOU_PALETTE.whiteMarble),
    boxPart(0.075, 0.06, gwLen + 0.04, sx, 0.99, gwLen * 0.5, LUOBOZHOU_PALETTE.teakLight),
    boxPart(0.04, 0.04, gwLen - 0.08, sx, 0.54, gwLen * 0.5, LUOBOZHOU_PALETTE.brass),
  ];
}
