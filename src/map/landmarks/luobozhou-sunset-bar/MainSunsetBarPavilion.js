import { addSeat, addBench } from '../../RestSpots.js';
import { createLoungers } from './ShoreLounges.js';
import { createBeacon, createLightRig, createPanelRoof, createSpot } from './SignalFixtures.js';
import * as THREE from 'three';
import {
  ISLAND_FRAME,
  LUOBOZHOU_PALETTE,
  createBaliWaveRoof,
  createTropicalPlanter,
  createTropicalHedgeBand,
  createBauhiniaVineGarland,
  createInfinityPoolWaterMaterial,
  createChampagneTower,
  createStoneFireBowl,
  createTropicalSignTexture,
  createSignBoardMesh,
  createCocktailGlass,
  createChampagneBucket,
  createBottleCluster,
  boxPart,
  cylPart,
  lathePart,
  torusPart,
  octaPart,
  mergePartsWithColors,
} from './LuobozhouBarKit.js';

/**
 * 萝卜洲主吧、空中露台及东西两翼，全部使用岛内局部坐标。
 * 一楼在 +0.62 m，二楼和西翼连桥在 +4.22 m。保留楼梯井、桥下净空及原有通行面。
 * 柜面用 club.counter 显示频谱，固定灯具由 SignalFixtures 统一生成。
 */

const SAND_Y = ISLAND_FRAME.RESORT_SAND_Y; // +0.22
const F1_Y = 0.62;
const F2_Y = 4.22;

// 中央大殿核心边界（#70: lx ∈ [-12, +12], lz ∈ [+10, +40]）
const MAIN_MIN_X = -12.0;
const MAIN_MAX_X = 12.0;
const MAIN_MIN_Z = 12.0;
const MAIN_MAX_Z = 38.0;
const MAIN_W = MAIN_MAX_X - MAIN_MIN_X; // 24.0
const MAIN_D = MAIN_MAX_Z - MAIN_MIN_Z; // 26.0
const MAIN_CX = 0.0;
const MAIN_CZ = 25.0;

// 左右对称景观大台阶精确边界
const STAIR_TOP_Z = 16.6; // 2F 出口（y = +4.22）
const STAIR_BOT_Z = 27.4; // 1F 入口（y = +0.62）
const STAIR_CZ = (STAIR_TOP_Z + STAIR_BOT_Z) * 0.5; // +22.0
const STAIR_RUN = STAIR_BOT_Z - STAIR_TOP_Z; // 10.8
const STAIR_W_MIN_X = -10.2;
const STAIR_W_MAX_X = -7.2;
const STAIR_E_MIN_X = 7.2;
const STAIR_E_MAX_X = 10.2;

// 西翼两层 VIP 俱乐部边界（#70: lx ∈ [-31, -19], lz ∈ [+13, +35]）
const WEST_MIN_X = -30.5;
const WEST_MAX_X = -19.5;
const WEST_MIN_Z = 14.5;
const WEST_MAX_Z = 33.5;
const WEST_W = WEST_MAX_X - WEST_MIN_X; // 11.0
const WEST_D = WEST_MAX_Z - WEST_MIN_Z; // 19.0
const WEST_CX = (WEST_MIN_X + WEST_MAX_X) * 0.5; // -25.0
const WEST_CZ = (WEST_MIN_Z + WEST_MAX_Z) * 0.5; // +24.0

// 凌空星光天桥边界（#70: lx ∈ [-19, -12], lz ∈ [+20, +28], ly = +4.22）
const BRIDGE_MIN_X = -19.5;
const BRIDGE_MAX_X = -12.0;
const BRIDGE_MIN_Z = 21.4;
const BRIDGE_MAX_Z = 26.6;
const BRIDGE_CX = (BRIDGE_MIN_X + BRIDGE_MAX_X) * 0.5; // -15.75
const BRIDGE_CZ = (BRIDGE_MIN_Z + BRIDGE_MAX_Z) * 0.5; // +24.0
const BRIDGE_LEN = BRIDGE_MAX_X - BRIDGE_MIN_X; // 7.5
const BRIDGE_W = BRIDGE_MAX_Z - BRIDGE_MIN_Z; // 5.2

// 东翼悬挑临江玻璃香槟长廊边界（#70: lx ∈ [+12, +41], lz ∈ [+14, +34], ly = +0.62）
const EAST_MIN_X = 12.0;
const EAST_MAX_X = 41.0;
const EAST_MIN_Z = 15.2;
const EAST_MAX_Z = 32.8;
const EAST_W = EAST_MAX_X - EAST_MIN_X; // 29.0
const EAST_D = EAST_MAX_Z - EAST_MIN_Z; // 17.6
const EAST_CX = (EAST_MIN_X + EAST_MAX_X) * 0.5; // +26.5
const EAST_CZ = (EAST_MIN_Z + EAST_MAX_Z) * 0.5; // +24.0

function tagSolid(mesh, isThin = false) {
  mesh.userData.obstacle = true;
  mesh.userData.extraObstacle = true;
  if (isThin) mesh.userData.isThinBarrier = true;
  return mesh;
}

function tagWalkable(mesh) {
  mesh.userData.walkable = true;
  mesh.userData.obstacle = false; // collision-allow-passthrough: flat walkable deck or stair tread
  return mesh;
}

/**
 * 精修版巴厘岛藤编高脚吧椅（圆润齐平弧背扶手，1.6m 近景零穿刺瑕疵！）
 */
function pushBarStoolParts(parts, x, yBase, z, yaw = 0) {
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const pt = (lx, ly, lz) => [x + lx * cosY + lz * sinY, yBase + ly, z - lx * sinY + lz * cosY];

  const seatH = 0.72;
  for (const [sx, sz] of [
    [-0.17, -0.17],
    [0.17, -0.17],
    [-0.17, 0.17],
    [0.17, 0.17],
  ]) {
    const [px, py, pz] = pt(sx, seatH * 0.5, sz);
    parts.push(cylPart(0.020, 0.024, seatH, 6, px, py, pz, LUOBOZHOU_PALETTE.teak));
  }
  const [fx, fy, fz] = pt(0, 0.25, 0);
  parts.push(torusPart(0.19, 0.012, 5, 12, fx, fy, fz, LUOBOZHOU_PALETTE.brass, [Math.PI * 0.5, 0, 0]));
  const [sx, sy, sz] = pt(0, seatH + 0.02, 0);
  parts.push(cylPart(0.215, 0.195, 0.045, 12, sx, sy, sz, LUOBOZHOU_PALETTE.rattan));
  parts.push(cylPart(0.195, 0.205, 0.056, 12, sx, sy + 0.048, sz, LUOBOZHOU_PALETTE.linen));
  // 精准收口浅蜜橡木靠背立杆
  for (let i = -1; i <= 1; i++) {
    const a = i * 0.42;
    const bx = Math.sin(a) * 0.185;
    const bz = -Math.cos(a) * 0.185;
    const [px, py, pz] = pt(bx, seatH + 0.145, bz);
    parts.push(cylPart(0.013, 0.015, 0.20, 6, px, py, pz, LUOBOZHOU_PALETTE.bambooHoney));
  }
  const [rx, ry, rz] = pt(0, seatH + 0.255, -0.175);
  parts.push(boxPart(0.36, 0.072, 0.045, rx, ry, rz, LUOBOZHOU_PALETTE.teakLight, [0, yaw, 0]));
}

/**
 * 构建 1 组现代巴厘奢华纯白亚麻 VIP 沙发卡座（浅橡木框 + 纯白软垫 + 蒂芙尼青/珊瑚抱枕 + 白大理石茶几 + 香槟冰桶）
 */
function buildVipLoungeBay({
  cx,
  cz,
  yBase,
  yaw = 0,
  mats,
  withChampagne = true,
  withTower = false,
  pillAccent = LUOBOZHOU_PALETTE.turquoise,
} = {}) {
  const bay = new THREE.Group();
  bay.name = 'VipSunsetLoungeBay';
  addBench(bay, 0, 0.45, -0.566, 0, 2.76, '临江卡座', { range: 2.81, count: 3 });
  for (const side of [-1, 1]) addSeat(bay, side * 1.32, 0.385, 0.58, -side * 1.63, '圆凳', { range: 1.09 });
  bay.position.set(cx, yBase, cz);
  bay.rotation.y = yaw;

  // Recessed plinth lights are part of the bay, clear of the walking face.
  const baseLights = new THREE.Mesh(
    mergePartsWithColors(
      [
        boxPart(2.66, 0.046, 0.045, 0, 0.136, -1.26, 0xf45ea2),
        boxPart(2.7, 0.036, 0.04, 0, 0.109, -0.335, 0x5de7ff),
      ],
      'SofaLenses'
    ),
    mats.glowVertexBasic
  );
  baseLights.userData.obstacle = false; // collision-allow-passthrough: toe lamps on the back of the sofa
  baseLights.userData.skipAnimeOutline = true;
  bay.add(baseLights);

  const sofaParts = [
    boxPart(2.86, 0.22, 0.94, 0, 0.16, -0.80, LUOBOZHOU_PALETTE.teakLight),
  ];
  for (const sx of [-1.28, 0, 1.28]) {
    for (const sz of [-1.18, -0.44]) {
      sofaParts.push(cylPart(0.038, 0.032, 0.14, 6, sx, 0.07, sz, LUOBOZHOU_PALETTE.bambooHoney));
    }
  }
  for (let i = -1; i <= 1; i++) {
    sofaParts.push(boxPart(0.88, 0.18, 0.86, i * 0.92, 0.36, -0.76, LUOBOZHOU_PALETTE.linen));
    sofaParts.push(boxPart(0.86, 0.44, 0.20, i * 0.92, 0.62, -1.10, LUOBOZHOU_PALETTE.linen, [-0.15, 0, 0]));
  }
  for (const sx of [-1.42, 1.42]) {
    sofaParts.push(boxPart(0.10, 0.56, 0.92, sx, 0.44, -0.80, LUOBOZHOU_PALETTE.teak));
    sofaParts.push(boxPart(0.14, 0.06, 0.96, sx, 0.72, -0.80, LUOBOZHOU_PALETTE.whiteMarble));
  }
  for (const [px, py, pz, col, rot] of [
    [-1.00, 0.56, -0.94, pillAccent, [0.12, 0.28, 0.18]],
    [-0.58, 0.54, -0.96, LUOBOZHOU_PALETTE.turquoise, [0.16, -0.18, -0.12]],
    [0.58, 0.54, -0.96, LUOBOZHOU_PALETTE.frangipaniGold, [0.14, 0.22, 0.14]],
    [1.02, 0.56, -0.94, pillAccent, [0.12, -0.26, -0.18]],
  ]) {
    sofaParts.push(boxPart(0.34, 0.30, 0.12, px, py, pz, col, rot));
  }
  for (const sx of [-1.32, 1.32]) {
    sofaParts.push(cylPart(0.34, 0.30, 0.28, 12, sx, 0.14, 0.58, LUOBOZHOU_PALETTE.rattan));
    sofaParts.push(cylPart(0.32, 0.33, 0.11, 12, sx, 0.33, 0.58, LUOBOZHOU_PALETTE.linen));
  }
  // 白大理石奢华茶几台面 + 浅蜜竹编下层
  sofaParts.push(boxPart(1.44, 0.075, 0.82, 0, 0.42, 0.44, LUOBOZHOU_PALETTE.whiteMarble));
  sofaParts.push(boxPart(1.30, 0.04, 0.68, 0, 0.16, 0.44, LUOBOZHOU_PALETTE.rattan));
  for (const [tx, tz] of [
    [-0.60, 0.12],
    [0.60, 0.12],
    [-0.60, 0.76],
    [0.60, 0.76],
  ]) {
    sofaParts.push(cylPart(0.032, 0.028, 0.40, 6, tx, 0.20, tz, LUOBOZHOU_PALETTE.bambooHoney));
  }

  const sofaMesh = new THREE.Mesh(mergePartsWithColors(sofaParts, 'VipLoungeSofa'), mats.club.metal);
  tagSolid(sofaMesh, true);
  bay.add(sofaMesh);

  const lantern = createBeacon({ height: 0.27, mats });
  lantern.position.set(0.38, 0.46, 0.44);
  bay.add(lantern);

  if (withTower) {
    const tower = createChampagneTower({ tiers: 3, scale: 0.78, mats });
    tower.position.set(-0.24, 0.46, 0.44);
    bay.add(tower);
  } else if (withChampagne) {
    const bucket = createChampagneBucket({ mats });
    bucket.position.set(-0.40, 0.46, 0.46);
    bay.add(bucket);
  }
  const c1 = createCocktailGlass({ variant: 'sunset', mats });
  c1.position.set(0.12, 0.46, 0.32);
  const c2 = createCocktailGlass({ variant: 'bauhinia', mats });
  c2.position.set(0.24, 0.46, 0.60);
  bay.add(c1, c2);

  return bay;
}

/**
 * 复古黄铜观景双筒望远镜
 */
function buildBrassObservationBinoculars(mats, yaw = 0) {
  const grp = new THREE.Group();
  grp.name = 'BrassObservationBinoculars';
  grp.rotation.y = yaw;
  const parts = [
    cylPart(0.20, 0.24, 0.08, 12, 0, 0.04, 0, LUOBOZHOU_PALETTE.cedarDeep),
    cylPart(0.06, 0.08, 1.18, 10, 0, 0.66, 0, LUOBOZHOU_PALETTE.iron),
    torusPart(0.075, 0.015, 6, 12, 0, 1.24, 0, LUOBOZHOU_PALETTE.brass, [Math.PI * 0.5, 0, 0]),
    boxPart(0.08, 0.16, 0.14, 0, 1.32, 0, LUOBOZHOU_PALETTE.brass),
    cylPart(0.056, 0.042, 0.44, 10, -0.04, 1.41, -0.075, LUOBOZHOU_PALETTE.brass, [0, 0, Math.PI * 0.5 + 0.08]),
    cylPart(0.056, 0.042, 0.44, 10, -0.04, 1.41, 0.075, LUOBOZHOU_PALETTE.brass, [0, 0, Math.PI * 0.5 + 0.08]),
    cylPart(0.048, 0.048, 0.03, 10, -0.26, 1.39, -0.075, 0x3b6e8c, [0, 0, Math.PI * 0.5 + 0.08]),
    cylPart(0.048, 0.048, 0.03, 10, -0.26, 1.39, 0.075, 0x3b6e8c, [0, 0, Math.PI * 0.5 + 0.08]),
    cylPart(0.022, 0.022, 0.14, 8, 0.08, 1.41, 0, LUOBOZHOU_PALETTE.copper, [Math.PI * 0.5, 0, 0]),
  ];
  const mesh = new THREE.Mesh(mergePartsWithColors(parts, 'BrassBinoculars'), mats.toonVertexBright);
  tagSolid(mesh, true);
  grp.add(mesh);
  return grp;
}

/**
 * 复古黄铜柚木四叶吊扇
 */
function buildCeilingFan(mats) {
  const pivot = new THREE.Group();
  pivot.name = 'VintageCeilingFan';
  pivot.userData.obstacle = false; // collision-allow-passthrough: high overhead ceiling fan

  const stemParts = [
    cylPart(0.11, 0.12, 0.05, 10, 0, 0.34, 0, LUOBOZHOU_PALETTE.brass),
    cylPart(0.022, 0.022, 0.34, 6, 0, 0.17, 0, LUOBOZHOU_PALETTE.brass),
  ];
  const stemMesh = new THREE.Mesh(mergePartsWithColors(stemParts, 'FanStem'), mats.club.metal);
  stemMesh.userData.obstacle = false; // collision-allow-passthrough: overhead fan stem
  pivot.add(stemMesh);

  const rotor = new THREE.Group();
  const bladeParts = [
    cylPart(0.16, 0.16, 0.11, 12, 0, 0, 0, LUOBOZHOU_PALETTE.brass),
    cylPart(0.10, 0.08, 0.05, 10, 0, -0.075, 0, LUOBOZHOU_PALETTE.copper),
  ];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    bladeParts.push(
      boxPart(0.96, 0.018, 0.22, Math.cos(a) * 0.60, 0, Math.sin(a) * 0.60, LUOBOZHOU_PALETTE.teak, [0.12, -a, 0]),
      boxPart(0.24, 0.028, 0.09, Math.cos(a) * 0.22, 0.005, Math.sin(a) * 0.22, LUOBOZHOU_PALETTE.brass, [0, -a, 0])
    );
  }
  const rotorMesh = new THREE.Mesh(mergePartsWithColors(bladeParts, 'FanBlades'), mats.club.metal);
  rotorMesh.userData.obstacle = false; // collision-allow-passthrough: overhead spinning fan blades
  rotor.add(rotorMesh);
  pivot.add(rotor);
  return { group: pivot, rotor };
}

/**
 * 吧台吉卜力风情调酒师（轻摇铜雪克杯）
 */
function buildBartenderFigure(mats) {
  const grp = new THREE.Group();
  grp.name = 'GhibliBartender';
  const bodyParts = [
    cylPart(0.085, 0.075, 0.82, 8, -0.10, 0.41, 0, 0x2f3b44),
    cylPart(0.085, 0.075, 0.82, 8, 0.10, 0.41, 0, 0x2f3b44),
    boxPart(0.42, 0.56, 0.22, 0, 1.08, 0, LUOBOZHOU_PALETTE.linen),
    boxPart(0.40, 0.42, 0.24, 0, 1.02, 0.01, 0x2d5a52),
    boxPart(0.34, 0.54, 0.04, 0, 0.86, 0.12, LUOBOZHOU_PALETTE.cedar),
    boxPart(0.11, 0.045, 0.04, 0, 1.31, 0.12, LUOBOZHOU_PALETTE.lighthouseRed),
    lathePart([[0.01, -0.13], [0.10, -0.10], [0.125, 0.0], [0.115, 0.10], [0.01, 0.14]], 10, 0, 1.52, 0, 0xf4cbb0),
    lathePart([[0.01, 0.0], [0.132, 0.02], [0.138, 0.09], [0.09, 0.15], [0.01, 0.16]], 10, 0, 1.54, -0.02, 0x34241a),
    boxPart(0.08, 0.022, 0.025, 0, 1.46, 0.12, 0x34241a),
    cylPart(0.058, 0.050, 0.48, 8, -0.27, 1.12, 0.08, LUOBOZHOU_PALETTE.linen, [0.42, 0, 0.16]),
  ];
  const bodyMesh = new THREE.Mesh(mergePartsWithColors(bodyParts, 'BartenderBody'), mats.toonVertexSolid);
  bodyMesh.userData.obstacle = false; // collision-allow-passthrough: bartender figure behind solid counter
  grp.add(bodyMesh);

  const shakerPivot = new THREE.Group();
  shakerPivot.position.set(0.24, 1.24, 0.14);
  const armAndShaker = [
    cylPart(0.056, 0.048, 0.36, 8, 0.03, -0.06, 0.06, LUOBOZHOU_PALETTE.linen, [0.95, 0, -0.2]),
    lathePart(
      [[0.032, -0.08], [0.046, 0.04], [0.040, 0.09], [0.022, 0.12], [0.022, 0.14]],
      10,
      0.0,
      0.04,
      0.22,
      LUOBOZHOU_PALETTE.copper,
      [0.35, 0, -0.25]
    ),
  ];
  const shakerMesh = new THREE.Mesh(mergePartsWithColors(armAndShaker, 'BartenderShaker'), mats.toonVertexBright);
  shakerMesh.userData.obstacle = false; // collision-allow-passthrough: bartender shaker prop
  shakerPivot.add(shakerMesh);
  grp.add(shakerPivot);
  return { group: grp, shakerPivot };
}

/**
 * 透明玻璃 + 暖蜜柚木护栏段（高透观景不挡百里柳江，自动标 obstacle & isThinBarrier）
 */
function buildGlassTeakRailingSegment({ x0, z0, x1, z1, yBase, height = 1.04, mats } = {}) {
  const grp = new THREE.Group();
  const dx = x1 - x0;
  const dz = z1 - z0;
  const len = Math.hypot(dx, dz);
  if (len < 0.05) return grp;
  const mx = (x0 + x1) * 0.5;
  const mz = (z0 + z1) * 0.5;
  const yaw = Math.atan2(-dz, dx);
  grp.position.set(mx, yBase, mz);
  grp.rotation.y = yaw;

  const postCount = Math.max(2, Math.round(len / 2.2) + 1);
  const frameParts = [
    boxPart(len + 0.08, 0.070, 0.10, 0, height, 0, LUOBOZHOU_PALETTE.teakLight),
    cylPart(0.015, 0.015, len, 6, 0, height - 0.14, 0, LUOBOZHOU_PALETTE.brass, [0, 0, Math.PI * 0.5]),
    boxPart(len, 0.060, 0.075, 0, 0.06, 0, LUOBOZHOU_PALETTE.whiteMarble),
  ];
  for (let i = 0; i < postCount; i++) {
    const px = THREE.MathUtils.lerp(-len * 0.5, len * 0.5, i / Math.max(1, postCount - 1));
    frameParts.push(
      boxPart(0.075, height, 0.075, px, height * 0.5, 0, LUOBOZHOU_PALETTE.whiteMarble),
      boxPart(0.10, 0.03, 0.10, px, height + 0.042, 0, LUOBOZHOU_PALETTE.brass)
    );
  }
  const frameMesh = new THREE.Mesh(mergePartsWithColors(frameParts, 'RailingFrame'), mats.club.metal);
  tagSolid(frameMesh, true);
  grp.add(frameMesh);

  const glassPane = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.1, len - 0.12), height - 0.22, 0.022), mats.club.guard);
  glassPane.position.y = 0.09 + (height - 0.22) * 0.5;
  tagSolid(glassPane, true);
  glassPane.userData.skipAnimeOutline = true;
  grp.add(glassPane);
  return grp;
}

/**
 * 构建 1 座完整可漫步现代巴厘白石×浅橡木景观大台阶（20 级踏步 + 暗藏暖金阶灯 + 双侧极简白框玻璃护栏）
 */
function buildGrandStaircaseUnit({ idPrefix, cx, halfW, botZ, topZ, yBot, yTop, mats, walkableRamps }) {
  const stairGroup = new THREE.Group();
  stairGroup.name = `GrandStair_${idPrefix}`;
  const run = botZ - topZ;
  const width = halfW * 2;
  const cz = (botZ + topZ) * 0.5;
  const treadCount = 24;
  const treadDepth = run / treadCount;
  const rise = (yTop - yBot) / treadCount;

  const treadParts = [];
  const riserGlowParts = [];
  for (let i = 0; i < treadCount; i++) {
    const tz = botZ - (i + 0.5) * treadDepth;
    // Center tread top on the linear ramp midpoint (i + 0.5) / treadCount -> 0.00m center error, <= 7.5cm nose error (zero shin-sinking!)
    const ty = yBot + (i + 0.5) * rise;
    const prevTopY = i === 0 ? yBot : yBot + (i - 0.5) * rise;
    const riserH = Math.max(0.05, ty - 0.04 - prevTopY);
    treadParts.push(
      boxPart(width - 0.18, 0.08, treadDepth + 0.05, cx, ty - 0.04, tz, i % 2 === 0 ? LUOBOZHOU_PALETTE.teakLight : LUOBOZHOU_PALETTE.teak),
      boxPart(width - 0.22, riserH, 0.05, cx, prevTopY + riserH * 0.5, tz + treadDepth * 0.45, LUOBOZHOU_PALETTE.whiteMarble)
    );
    if (i % 2 === 1) {
      riserGlowParts.push(boxPart(width - 0.44, 0.026, 0.03, cx, ty - 0.085, tz + treadDepth * 0.49, cx < 0 ? 0xfc539b : 0x53e1ff));
    }
  }

  const stairLen3D = Math.hypot(run, yTop - yBot);
  const stairAngle = Math.atan2(yTop - yBot, run);
  const stairMidY = (yBot + yTop) * 0.5;
  const stringerParts = [];
  for (const sx of [cx - halfW + 0.08, cx + halfW - 0.08]) {
    stringerParts.push(
      boxPart(0.16, 0.34, stairLen3D + 0.2, sx, stairMidY - 0.16, cz, LUOBOZHOU_PALETTE.whiteMarble, [stairAngle, 0, 0]),
      boxPart(0.11, 0.08, stairLen3D + 0.18, sx, stairMidY + 0.96, cz, LUOBOZHOU_PALETTE.teakLight, [stairAngle, 0, 0])
    );
    for (let pi = 0; pi <= 5; pi++) {
      const f = pi / 5;
      const pz = THREE.MathUtils.lerp(botZ, topZ, f);
      const py = THREE.MathUtils.lerp(yBot, yTop, f);
      stringerParts.push(
        boxPart(0.085, 1.02, 0.085, sx, py + 0.51, pz, LUOBOZHOU_PALETTE.whiteMarble),
        boxPart(0.11, 0.03, 0.11, sx, py + 1.04, pz, LUOBOZHOU_PALETTE.brass)
      );
    }
    const stairGlass = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.78, stairLen3D - 0.15), mats.club.guard);
    stairGlass.position.set(sx, stairMidY + 0.50, cz);
    stairGlass.rotation.x = stairAngle;
    tagSolid(stairGlass, true);
    stairGlass.userData.skipAnimeOutline = true;
    stairGroup.add(stairGlass);

    const nl = createBeacon({ height: 0.26, mats });
    nl.position.set(sx, yBot + 1.06, botZ);
    stairGroup.add(nl);
  }

  const treadsMesh = new THREE.Mesh(mergePartsWithColors(treadParts, `Treads_${idPrefix}`), mats.club.bridges);
  tagWalkable(treadsMesh);
  stairGroup.add(treadsMesh);

  const railMesh = new THREE.Mesh(mergePartsWithColors(stringerParts, `StairRails_${idPrefix}`), mats.club.metal);
  tagSolid(railMesh, true);
  stairGroup.add(railMesh);

  const glowMesh = new THREE.Mesh(mergePartsWithColors(riserGlowParts, `StairGlow_${idPrefix}`), mats.glowVertexBasic);
  glowMesh.userData.obstacle = false; // collision-allow-passthrough: stair step warm riser strips
  glowMesh.userData.skipAnimeOutline = true;
  stairGroup.add(glowMesh);

  walkableRamps.push({
    id: `bar_grand_stair_${idPrefix}`,
    lx: cx,
    lz: cz,
    halfW,
    halfL: run * 0.5,
    yaw: 0,
    yStart: yTop, // @ topZ (-halfL)
    yEnd: yBot,   // @ botZ (+halfL)
    surfaceType: 'wood',
    axis: 'z',
  });
  return stairGroup;
}

/**
 * 构建巴厘岛大教堂标志性抛物线竹木大拱肋（宏阔天际线骨架！）
 */
function buildCathedralArchRibGeo(span, peakHeight, radius = 0.20, segs = 16) {
  const pts = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const x = THREE.MathUtils.lerp(-span * 0.5, span * 0.5, t);
    const y = Math.sin(t * Math.PI) * peakHeight;
    pts.push(new THREE.Vector3(x, y, 0));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  return new THREE.TubeGeometry(curve, segs, radius, 7, false);
}

/**
 * 构建地中海《红猪》阿德里亚海宾馆白灰泥连续拱廊立面（1 个实心合批体块，极具欧式度假宫殿感！）
 */
function buildMediterraneanArchColonnade({ span, bayCount, height, baseY, mats }) {
  const grp = new THREE.Group();
  const bayW = span / bayCount;
  const parts = [];
  const halfSpan = span * 0.5;
  const colH = height * 0.62;
  const archR = bayW * 0.38;

  // 顶部纯净白石挑檐与浅蜜橡木压顶线脚
  parts.push(
    boxPart(span + 0.5, 0.34, 0.44, 0, baseY + height - 0.17, 0, LUOBOZHOU_PALETTE.whiteMarble),
    boxPart(span + 0.68, 0.12, 0.58, 0, baseY + height + 0.04, 0, LUOBOZHOU_PALETTE.teakLight),
    boxPart(span + 0.54, 0.05, 0.48, 0, baseY + height - 0.36, 0, LUOBOZHOU_PALETTE.brass)
  );

  for (let i = 0; i <= bayCount; i++) {
    const px = -halfSpan + i * bayW;
    // 洁白洞石方柱础 + 纯白柱身 + 香槟金线脚
    parts.push(
      boxPart(0.56, 0.34, 0.56, px, baseY + 0.17, 0, LUOBOZHOU_PALETTE.travertine),
      boxPart(0.42, colH, 0.42, px, baseY + 0.34 + colH * 0.5, 0, LUOBOZHOU_PALETTE.whiteMarble),
      boxPart(0.54, 0.10, 0.54, px, baseY + 0.34 + colH, 0, LUOBOZHOU_PALETTE.brass),
      boxPart(0.42, height - colH - 0.58, 0.40, px, baseY + 0.38 + colH + (height - colH - 0.58) * 0.5, 0, LUOBOZHOU_PALETTE.whiteMarble)
    );
  }
  // 拱券三角拱肩与日光白弧饰线（每跨 6 段柔和圆拱）
  for (let b = 0; b < bayCount; b++) {
    const bx = -halfSpan + (b + 0.5) * bayW;
    const archCenterY = baseY + 0.34 + colH;
    const segs = 6;
    for (let s = 0; s < segs; s++) {
      const a0 = (s / segs) * Math.PI;
      const a1 = ((s + 1) / segs) * Math.PI;
      const am = (a0 + a1) * 0.5;
      const ax = bx + Math.cos(am) * (archR + 0.10);
      const ay = archCenterY + Math.sin(am) * (archR * 0.76);
      const topGap = Math.max(0.14, baseY + height - 0.34 - ay);
      parts.push(
        boxPart(bayW / segs + 0.08, topGap, 0.36, ax, ay + topGap * 0.5, 0, LUOBOZHOU_PALETTE.whiteMarble),
        boxPart(bayW / segs + 0.06, 0.08, 0.42, ax, ay, 0, LUOBOZHOU_PALETTE.travertine, [0, 0, am - Math.PI * 0.5])
      );
    }
  }
  const mesh = new THREE.Mesh(mergePartsWithColors(parts, 'MedArchColonnade'), mats.club.metal);
  mesh.userData.obstacle = false; // collision-allow-passthrough: arched colonnade posts handled by individual pillar OBBs
  grp.add(mesh);
  return grp;
}

/**
 * 构建 ¥500M 亿级三翼宫殿主酒吧综合体（中央三重大教堂 + 西翼 VIP 悬崖俱乐部 & 天桥 + 东翼水上香槟长廊）
 */
export function createMainSunsetBarPavilion({ mats } = {}) {
  if (!mats) {
    throw new Error('createMainSunsetBarPavilion requires shared `mats` from createLuobozhouBarMaterials()');
  }

  const group = new THREE.Group();
  group.name = 'MainSunsetBarPalaceComplex';

  const walkableRects = [];
  const walkableRamps = [];
  const obstacleBoxes = [];
  const animatedFans = [];
  const animatedCurtains = [];
  const animatedFireBowls = [];
  const localMaterials = [];
  let bartender = null;

  // 东翼水上香槟喷泉池动态焦散水着色器
  const fountainWaterMat = createInfinityPoolWaterMaterial();
  localMaterials.push(fountainWaterMat);

  const pushObstacleBox = (id, lx, lz, halfW, halfL, yMin, yMax, tag = 'bar-structure', yaw = 0) => {
    obstacleBoxes.push({ id, lx, lz, halfW, halfL, yaw, yMin, yMax, tag });
  };

  const addCurtain = (parent, x, yTop, z, ry, height = 2.95, phase = 0) => {
    const cPivot = new THREE.Group();
    cPivot.position.set(x, yTop, z);
    cPivot.rotation.y = ry;
    const drape = new THREE.Mesh(curtainGeo, mats.linenSheer);
    drape.scale.y = height / 2.95;
    drape.position.y = -height * 0.5;
    drape.userData.obstacle = false; // collision-allow-passthrough: sheer decorative billowing linen curtain
    drape.userData.skipAnimeOutline = true;
    cPivot.add(drape);
    const sash = new THREE.Mesh(sashGeo, mats.cushionTurquoise);
    sash.position.y = -height * 0.64;
    sash.userData.obstacle = false; // collision-allow-passthrough: curtain tie-back sash
    cPivot.add(sash);
    parent.add(cPivot);
    animatedCurtains.push({ pivot: cPivot, phase });
  };

  const curtainGeo = new THREE.PlaneGeometry(1.24, 2.95, 3, 6);
  const sashGeo = new THREE.BoxGeometry(1.28, 0.09, 0.06);

  // =========================================================================
  // PART 1: 中央 15.5m 凌空三重大教堂落日主酒吧（lx ∈ [-12, +12], lz ∈ [+10, +40]）
  // =========================================================================
  const mainGroup = new THREE.Group();
  mainGroup.name = 'CentralCathedralBar';

  // 1.1 一层高台洞石基座与柚木主甲板（ly = +0.62，裙边落至 -0.25）
  const mainSkirt = new THREE.Mesh(new THREE.BoxGeometry(MAIN_W + 0.44, 0.72, MAIN_D + 0.44), mats.club.path);
  mainSkirt.position.set(MAIN_CX, 0.11, MAIN_CZ);
  mainSkirt.userData.obstacle = false; // collision-allow-passthrough: low plinth beneath walkable deck
  mainGroup.add(mainSkirt);

  const mainF1Deck = new THREE.Mesh(new THREE.BoxGeometry(MAIN_W, 0.16, MAIN_D), mats.club.lounge);
  mainF1Deck.name = 'CathedralF1TeakDeck';
  mainF1Deck.position.set(MAIN_CX, F1_Y - 0.08, MAIN_CZ);
  tagWalkable(mainF1Deck);
  mainGroup.add(mainF1Deck);

  walkableRects.push({
    id: 'cathedral_f1_deck',
    lx: MAIN_CX,
    lz: MAIN_CZ,
    halfW: MAIN_W * 0.5,
    halfL: MAIN_D * 0.5,
    yaw: 0,
    y: F1_Y,
    surfaceType: 'wood',
    clampEdges: false,
  });

  // 一层纯白大理石包边、地面香槟金太阳罗盘徽章
  const f1TrimParts = [
    boxPart(MAIN_W + 0.28, 0.14, 0.14, MAIN_CX, F1_Y - 0.07, MAIN_MAX_Z + 0.07, LUOBOZHOU_PALETTE.whiteMarble),
    boxPart(MAIN_W + 0.28, 0.14, 0.14, MAIN_CX, F1_Y - 0.07, MAIN_MIN_Z - 0.07, LUOBOZHOU_PALETTE.whiteMarble),
    boxPart(0.14, 0.14, MAIN_D, MAIN_MIN_X - 0.07, F1_Y - 0.07, MAIN_CZ, LUOBOZHOU_PALETTE.whiteMarble),
    // 南门厅巨幅香槟金巴厘太阳罗盘（迎宾视觉锚点！）
    torusPart(2.10, 0.042, 6, 32, 0, F1_Y + 0.008, 33.4, LUOBOZHOU_PALETTE.brass, [Math.PI * 0.5, 0, 0]),
    torusPart(1.38, 0.028, 6, 24, 0, F1_Y + 0.008, 33.4, LUOBOZHOU_PALETTE.whiteMarble, [Math.PI * 0.5, 0, 0]),
    octaPart(0.32, 0, F1_Y + 0.010, 33.4, LUOBOZHOU_PALETTE.brass, [1.0, 0.08, 1.0]),
  ];
  const f1TrimMesh = new THREE.Mesh(mergePartsWithColors(f1TrimParts, 'MainF1Trim'), mats.club.metal);
  f1TrimMesh.userData.obstacle = false; // collision-allow-passthrough: flush deck edge trim and brass medallion
  mainGroup.add(f1TrimMesh);

  // 底座外檐凹槽暖金灯带（0 动态光源）
  const mainPlinthGlow = new THREE.Mesh(
    mergePartsWithColors(
      [
        boxPart(MAIN_W - 0.4, 0.048, 0.04, MAIN_CX, F1_Y - 0.16, MAIN_MAX_Z + 0.22, 0x6695ef),
        boxPart(MAIN_W - 0.4, 0.048, 0.04, MAIN_CX, F1_Y - 0.16, MAIN_MIN_Z - 0.22, 0x6695ef),
        boxPart(0.04, 0.048, MAIN_D - 0.4, MAIN_MIN_X - 0.22, F1_Y - 0.16, MAIN_CZ, 0x6695ef),
      ],
      'MainPlinthGlow'
    ),
    mats.glowVertexBasic
  );
  mainPlinthGlow.userData.obstacle = false; // collision-allow-passthrough: recessed under-deck light strip
  mainPlinthGlow.userData.skipAnimeOutline = true;
  mainGroup.add(mainPlinthGlow);

  // 1.2 三向恢宏礼仪大台阶（南 15m 接泳池 / 北 12m 接 DJ 广场 / 西 6m 接天桥下花园大道）
  const approachParts = [];
  const buildApproachSteps = (id, cx, cz, width, depth, axis, yLow, yHigh, reverse = false) => {
    const steps = 4;
    for (let i = 0; i < steps; i++) {
      const f = (i + 0.5) / steps;
      const sy = THREE.MathUtils.lerp(yHigh, yLow, f);
      if (axis === 'z') {
        const sDir = reverse ? -1 : 1;
        const sz = (reverse ? cz + depth * 0.5 : cz - depth * 0.5) + sDir * (i + 0.5) * (depth / steps);
        approachParts.push(
          boxPart(width, sy - yLow + 0.18, depth / steps + 0.04, cx, (sy + yLow - 0.18) * 0.5, sz, i % 2 === 0 ? LUOBOZHOU_PALETTE.travertine || LUOBOZHOU_PALETTE.limestone : LUOBOZHOU_PALETTE.teakWarm)
        );
      } else {
        const sDir = reverse ? -1 : 1;
        const sx = (reverse ? cx + width * 0.5 : cx - width * 0.5) + sDir * (i + 0.5) * (width / steps);
        approachParts.push(
          boxPart(width / steps + 0.04, sy - yLow + 0.18, depth, sx, (sy + yLow - 0.18) * 0.5, cz, i % 2 === 0 ? LUOBOZHOU_PALETTE.limestone : LUOBOZHOU_PALETTE.teakWarm)
        );
      }
    }
    walkableRamps.push({
      id,
      lx: cx,
      lz: cz,
      halfW: width * 0.5,
      halfL: depth * 0.5,
      yaw: 0,
      yStart: reverse ? yLow : yHigh,
      yEnd: reverse ? yHigh : yLow,
      surfaceType: 'stone',
      axis,
    });
  };

  // 南礼仪大阶：lx ∈ [-7.5, +7.5], lz ∈ [+38.0, +40.0]（+38 为 F1_Y，+40 为 SAND_Y）
  buildApproachSteps('cathedral_stair_south', 0.0, 39.0, 15.0, 2.0, 'z', SAND_Y, F1_Y, false);
  // 北礼仪大阶：lx ∈ [-6.0, +6.0], lz ∈ [+10.0, +12.0]（+10 为 SAND_Y，+12 为 F1_Y）
  buildApproachSteps('cathedral_stair_north', 0.0, 11.0, 12.0, 2.0, 'z', SAND_Y, F1_Y, true);
  // 西花园大阶（位于天桥下方）：lx ∈ [-13.6, -12.0], lz ∈ [+21.0, +27.0]（-13.6 为 SAND_Y，-12.0 为 F1_Y）
  buildApproachSteps('cathedral_stair_west', -12.8, 24.0, 1.6, 6.0, 'x', SAND_Y, F1_Y, true);

  const approachMesh = new THREE.Mesh(mergePartsWithColors(approachParts, 'CathedralApproach'), mats.club.bridges);
  tagWalkable(approachMesh);
  mainGroup.add(approachMesh);

  // 4 座气势恢宏的雕刻石火盆礼仪柱墩（分列南北大阶两侧）+ 浓密热带灌木树篱花带
  for (const [fx, fz, tag] of [
    [-8.3, 39.0, 'sw'],
    [8.3, 39.0, 'se'],
    [-6.9, 11.0, 'nw'],
    [6.9, 11.0, 'ne'],
  ]) {
    const fb = createStoneFireBowl({ radius: 0.72, pedestalHeight: 0.72, mats });
    fb.group.position.set(fx, SAND_Y, fz);
    mainGroup.add(fb.group);
    animatedFireBowls.push(fb);
    pushObstacleBox(`cathedral_firebowl_${tag}`, fx, fz, 0.76, 0.76, SAND_Y, SAND_Y + 1.55, 'bar-firebowl');
  }
  for (const [hx, hz, len, rotY, sd] of [
    [-10.85, 39.0, 2.3, 0, 301],
    [10.85, 39.0, 2.3, 0, 302],
    [-10.25, 11.0, 3.1, 0, 303],
    [10.25, 11.0, 3.1, 0, 304],
    [-12.9, 16.5, 7.2, Math.PI * 0.5, 305],
    [-12.9, 32.5, 8.2, Math.PI * 0.5, 306],
  ]) {
    const hb = createTropicalHedgeBand({ length: len, depth: 1.25, height: 1.48, withCurb: true, withBougainvillea: true, seed: sd, mats });
    hb.group.position.set(hx, SAND_Y, hz);
    hb.group.rotation.y = rotY;
    mainGroup.add(hb.group);
    const hw = rotY === 0 ? len * 0.5 : 0.65;
    const hl = rotY === 0 ? 0.65 : len * 0.5;
    pushObstacleBox(`cathedral_hedge_${sd}`, hx, hz, hw, hl, SAND_Y, SAND_Y + 1.35, 'bar-hedge');
  }

  // 1.3 一层日光白大理石列柱群与浅蜜金橡木天花主梁（完全避开中央大吧台、双大台阶与东翼贯通口）
  const f1Cols = [
    [-11.3, 37.3], [-7.7, 37.3], [7.7, 37.3], [11.3, 37.3],
    [-11.3, 29.8], [-11.3, 19.6], [11.3, 29.8], [11.3, 19.6],
    [-11.3, 12.7], [-7.7, 12.7], [7.7, 12.7], [11.3, 12.7],
  ];
  const f1ColParts = [];
  const f1BeamParts = [];
  const colH = F2_Y - F1_Y - 0.24;
  for (let i = 0; i < f1Cols.length; i++) {
    const [cx, cz] = f1Cols[i];
    f1ColParts.push(
      boxPart(0.62, 0.36, 0.62, cx, F1_Y + 0.18, cz, LUOBOZHOU_PALETTE.travertine),
      boxPart(0.52, 0.055, 0.52, cx, F1_Y + 0.39, cz, LUOBOZHOU_PALETTE.brass),
      cylPart(0.19, 0.21, colH - 0.36, 10, cx, F1_Y + 0.36 + (colH - 0.36) * 0.5, cz, LUOBOZHOU_PALETTE.whiteMarble),
      torusPart(0.21, 0.024, 6, 12, cx, F1_Y + 2.88, cz, LUOBOZHOU_PALETTE.brass, [Math.PI * 0.5, 0, 0]),
      boxPart(0.54, 0.16, 0.54, cx, F2_Y - 0.32, cz, LUOBOZHOU_PALETTE.bambooHoney)
    );
    for (const [ox, oz, rot] of [
      [0.54, 0, [0, 0, -0.78]],
      [-0.54, 0, [0, 0, 0.78]],
      [0, 0.54, [0.78, 0, 0]],
      [0, -0.54, [-0.78, 0, 0]],
    ]) {
      if (Math.abs(cx + ox) > 11.8 || cz + oz > 37.8 || cz + oz < 12.2) continue;
      f1BeamParts.push(boxPart(0.10, 0.74, 0.10, cx + ox * 0.65, F2_Y - 0.58, cz + oz * 0.65, LUOBOZHOU_PALETTE.bambooHoney, rot));
    }
    pushObstacleBox(`cathedral_f1_col_${i}`, cx, cz, 0.32, 0.32, F1_Y, F2_Y, 'bar-column');
  }

  // 一层纯白主梁与日光漂白浅橡木搁栅天花（跳过左右楼梯井）
  f1BeamParts.push(
    boxPart(MAIN_W - 0.4, 0.26, 0.26, MAIN_CX, F2_Y - 0.24, 37.3, LUOBOZHOU_PALETTE.whiteMarble),
    boxPart(MAIN_W - 0.4, 0.26, 0.26, MAIN_CX, F2_Y - 0.24, 12.7, LUOBOZHOU_PALETTE.whiteMarble),
    boxPart(0.26, 0.26, MAIN_D - 0.4, -11.3, F2_Y - 0.24, MAIN_CZ, LUOBOZHOU_PALETTE.whiteMarble),
    boxPart(0.26, 0.26, MAIN_D - 0.4, 11.3, F2_Y - 0.24, MAIN_CZ, LUOBOZHOU_PALETTE.whiteMarble),
    boxPart(MAIN_W - 0.6, 0.24, 0.24, MAIN_CX, F2_Y - 0.24, 27.6, LUOBOZHOU_PALETTE.whiteMarble),
    boxPart(MAIN_W - 0.6, 0.24, 0.24, MAIN_CX, F2_Y - 0.24, 16.4, LUOBOZHOU_PALETTE.whiteMarble)
  );
  for (let gz = 28.8; gz <= 36.4; gz += 1.9) {
    f1BeamParts.push(boxPart(MAIN_W - 0.8, 0.11, 0.10, MAIN_CX, F2_Y - 0.18, gz, LUOBOZHOU_PALETTE.teakLight));
  }
  for (let gz = 17.6; gz <= 26.4; gz += 2.2) {
    f1BeamParts.push(boxPart(14.0, 0.11, 0.10, 0, F2_Y - 0.18, gz, LUOBOZHOU_PALETTE.teakLight));
  }

  const f1ColsMesh = new THREE.Mesh(mergePartsWithColors(f1ColParts, 'CathedralF1Cols'), mats.club.metal);
  tagSolid(f1ColsMesh, false);
  mainGroup.add(f1ColsMesh);

  const f1BeamsMesh = new THREE.Mesh(mergePartsWithColors(f1BeamParts, 'CathedralF1Beams'), mats.club.metal);
  f1BeamsMesh.userData.obstacle = false; // collision-allow-passthrough: overhead ceiling beams >= 3.4m
  mainGroup.add(f1BeamsMesh);

  // 4 台缓转黄铜柚木吊扇
  for (const [fx, fz] of [
    [-4.8, 33.0],
    [4.8, 33.0],
    [-4.8, 15.2],
    [4.8, 15.2],
  ]) {
    const fan = buildCeilingFan(mats);
    fan.group.position.set(fx, F2_Y - 0.66, fz);
    mainGroup.add(fan.group);
    animatedFans.push(fan);
  }

  // 1.4 一层王牌核心：360° 岛屿工艺大吧台 + 8 米通高发光琉璃烈酒圣殿塔！
  const barCx = 0.0;
  const barCz = 24.4;
  const barHalfW = 5.1;
  const barHalfD = 3.5;
  const counterH = 1.08;
  const counterTopY = F1_Y + counterH; // +1.70

  const barSolidParts = [];
  const barGlowParts = [];
  // Stagger the service openings so both ends lead around the spirit tower.
  // The middle side stools and all eight interactive seat anchors stay put.
  const counterSideDepth = 3.95;
  const counterSideShift = (barHalfD*2-.6-counterSideDepth)/2;
  const counterArms = [
    { id: 'bar_arm_s', x: barCx, z: barCz + barHalfD, w: barHalfW * 2, d: 0.72 },
    { id: 'bar_arm_n', x: barCx, z: barCz - barHalfD, w: barHalfW * 2, d: 0.72 },
    { id: 'bar_arm_w', x: barCx - barHalfW, z: barCz - counterSideShift, w: 0.72, d: counterSideDepth },
    { id: 'bar_arm_e', x: barCx + barHalfW, z: barCz + counterSideShift, w: 0.72, d: counterSideDepth },
  ];
  for (const arm of counterArms) {
    barSolidParts.push(
      boxPart(arm.w - 0.08, 0.14, arm.d - 0.14, arm.x, F1_Y + 0.07, arm.z, LUOBOZHOU_PALETTE.travertine),
      boxPart(arm.w, counterH - 0.22, arm.d - 0.06, arm.x, F1_Y + 0.14 + (counterH - 0.22) * 0.5, arm.z, LUOBOZHOU_PALETTE.whiteMarble),
      boxPart(arm.w + 0.26, 0.09, arm.d + 0.24, arm.x, counterTopY - 0.045, arm.z, LUOBOZHOU_PALETTE.whiteMarble),
      boxPart(arm.w + 0.28, 0.026, arm.d + 0.26, arm.x, counterTopY - 0.095, arm.z, LUOBOZHOU_PALETTE.brass)
    );
    pushObstacleBox(arm.id, arm.x, arm.z, arm.w * 0.5 + 0.12, arm.d * 0.5 + 0.12, F1_Y, counterTopY + 0.08, 'bar-counter');
  }
  // 四角圆形过渡白石柱 + 外周香槟金踩脚管
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      barSolidParts.push(
        cylPart(0.40, 0.40, counterH - 0.10, 12, barCx + sx * barHalfW, F1_Y + (counterH - 0.10) * 0.5, barCz + sz * barHalfD, LUOBOZHOU_PALETTE.whiteMarble),
        cylPart(0.52, 0.52, 0.09, 12, barCx + sx * barHalfW, counterTopY - 0.045, barCz + sz * barHalfD, LUOBOZHOU_PALETTE.teakLight)
      );
    }
  }
  barSolidParts.push(
    cylPart(0.022, 0.022, 10.2, 8, barCx, F1_Y + 0.22, barCz + barHalfD + 0.44, LUOBOZHOU_PALETTE.brass, [0, 0, Math.PI * 0.5]),
    cylPart(0.022, 0.022, 10.2, 8, barCx, F1_Y + 0.22, barCz - barHalfD - 0.44, LUOBOZHOU_PALETTE.brass, [0, 0, Math.PI * 0.5]),
    cylPart(0.022, 0.022, counterSideDepth, 8, barCx - barHalfW - 0.44, F1_Y + 0.22, barCz - counterSideShift, LUOBOZHOU_PALETTE.brass, [Math.PI * 0.5, 0, 0]),
    cylPart(0.022, 0.022, counterSideDepth, 8, barCx + barHalfW + 0.44, F1_Y + 0.22, barCz + counterSideShift, LUOBOZHOU_PALETTE.brass, [Math.PI * 0.5, 0, 0])
  );

  // 四面频谱显示窗和上下两道内嵌线灯。
  for (const sz of [-1, 1]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.72, 0.05), mats.club.counter);
    p.position.set(barCx, F1_Y + 0.55, barCz + sz * (barHalfD + 0.35));
    p.userData.obstacle = false; // collision-allow-passthrough: recessed spectrum display on solid bar
    mainGroup.add(p);
    barGlowParts.push(
      boxPart(10.0, 0.045, 0.04, barCx, F1_Y + 0.08, barCz + sz * (barHalfD + 0.37), 0x4ae8ff),
      boxPart(10.0, 0.032, 0.04, barCx, counterTopY - 0.13, barCz + sz * (barHalfD + 0.39), 0xff3c98)
    );
  }
  for (const sx of [-1, 1]) {
    const sideZ = barCz + sx * counterSideShift;
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.72, counterSideDepth), mats.club.counter);
    p.position.set(barCx + sx * (barHalfW + 0.35), F1_Y + 0.55, sideZ);
    p.userData.obstacle = false; // collision-allow-passthrough: recessed spectrum display on solid bar
    mainGroup.add(p);
    barGlowParts.push(
      boxPart(0.04, 0.045, counterSideDepth, barCx + sx * (barHalfW + 0.37), F1_Y + 0.08, sideZ, 0x4ae8ff),
      boxPart(0.04, 0.032, counterSideDepth, barCx + sx * (barHalfW + 0.39), counterTopY - 0.13, sideZ, 0xff3c98)
    );
  }

  // ★ 8 米通高白大理石×香槟金晶莹烈酒光塔（贯通 1F → 2F，ly = +0.62 → +8.62！现代巴厘奢华地标光柱！）
  const towerW = 5.4;
  const towerD = 1.45;
  const towerH = 8.0; // ly = +0.62 → +8.62
  barSolidParts.push(
    // 下层白大理石调酒基台
    boxPart(towerW, 0.94, towerD, barCx, F1_Y + 0.47, barCz, LUOBOZHOU_PALETTE.whiteMarble),
    boxPart(towerW + 0.18, 0.08, towerD + 0.16, barCx, F1_Y + 0.96, barCz, LUOBOZHOU_PALETTE.teakLight),
    // 4 根贯通 8 米高的纯白大理石×拉丝香槟金立柱
    boxPart(0.22, towerH, 0.88, barCx - 2.62, F1_Y + towerH * 0.5, barCz, LUOBOZHOU_PALETTE.whiteMarble),
    boxPart(0.22, towerH, 0.88, barCx + 2.62, F1_Y + towerH * 0.5, barCz, LUOBOZHOU_PALETTE.whiteMarble),
    boxPart(0.15, towerH - 0.4, 0.72, barCx - 1.38, F1_Y + towerH * 0.5, barCz, LUOBOZHOU_PALETTE.brass),
    boxPart(0.15, towerH - 0.4, 0.72, barCx + 1.38, F1_Y + towerH * 0.5, barCz, LUOBOZHOU_PALETTE.brass),
    // 中腰（2F 高度）与 8m 冠顶纯白石檐与香槟金太阳环
    boxPart(towerW + 0.36, 0.28, 1.08, barCx, F2_Y + 0.08, barCz, LUOBOZHOU_PALETTE.whiteMarble),
    boxPart(towerW + 0.42, 0.055, 1.14, barCx, F2_Y + 0.25, barCz, LUOBOZHOU_PALETTE.brass),
    boxPart(towerW + 0.56, 0.32, 1.24, barCx, F1_Y + towerH + 0.06, barCz, LUOBOZHOU_PALETTE.whiteMarble),
    boxPart(towerW + 0.64, 0.07, 1.32, barCx, F1_Y + towerH + 0.26, barCz, LUOBOZHOU_PALETTE.brass),
    torusPart(0.88, 0.045, 6, 20, barCx, F1_Y + towerH + 0.72, barCz, LUOBOZHOU_PALETTE.brass),
    octaPart(0.24, barCx, F1_Y + towerH + 0.72, barCz, LUOBOZHOU_PALETTE.turquoiseBright)
  );
  pushObstacleBox('bar_8m_spirits_tower', barCx, barCz, towerW * 0.5 + 0.14, towerD * 0.5 + 0.12, F1_Y, F1_Y + towerH + 0.5, 'bar-spirits-tower');

  // 8 层发光酒架（1F 四层 + 2F 四层，全塔超过 120 瓶晶莹琉璃酒瓶！）
  const allShelfYs = [
    F1_Y + 1.24, F1_Y + 1.74, F1_Y + 2.24, F1_Y + 2.74,
    F2_Y + 0.76, F2_Y + 1.34, F2_Y + 1.92, F2_Y + 2.50,
  ];
  for (let si = 0; si < allShelfYs.length; si++) {
    const sy = allShelfYs[si];
    barSolidParts.push(boxPart(2.62, 0.055, 0.56, barCx, sy, barCz, LUOBOZHOU_PALETTE.teakWarm));
    barGlowParts.push(boxPart(2.54, 0.045, 0.10, barCx, sy + 0.032, barCz, si%2?0x66eaff:0xda6fff));
    const midBottles = createBottleCluster({ width: 2.48, depth: 0.36, count: 14, seed: 30 + si * 7, mats });
    midBottles.position.set(barCx, sy + 0.028, barCz);
    mainGroup.add(midBottles);
  }
  // 贯通全塔的中央琥珀发光玻璃芯幕（双面发光，南北通透，0 动态光源！）
  barGlowParts.push(
    boxPart(2.58, 2.24, 0.04, barCx, F1_Y + 2.12, barCz, 0x3869ce),
    boxPart(2.58, 2.56, 0.04, barCx, F2_Y + 1.78, barCz, 0xa04cba)
  );

  // 左右两侧 1F & 2F VIP 玻璃存酒阁（透明玻璃门 + 黄铜拉手 + 顶级酒瓶 + VIP 铜牌）
  const vipPlaqueTex = createTropicalSignTexture({
    cacheKey: 'lbz_vip_cathedral_plaque_v2',
    width: 256,
    height: 96,
    style: 'brass_plaque',
    title: 'VIP 典藏酒阁',
    subtitle: 'GRAND RESERVE',
  });
  const vipPlaqueMat = new THREE.MeshBasicMaterial({ color: 0xffffff, map: vipPlaqueTex });
  vipPlaqueMat.userData.skipAnimeOutline = true;
  localMaterials.push(vipPlaqueMat);

  for (const side of [-1, 1]) {
    const lx = barCx + side * 2.00;
    for (const baseLevel of [F1_Y + 1.24, F2_Y + 0.78]) {
      for (let row = 0; row < 3; row++) {
        const ry = baseLevel + row * 0.58;
        barSolidParts.push(boxPart(1.08, 0.045, 0.56, lx, ry, barCz, LUOBOZHOU_PALETTE.teakWarm));
        const vb = createBottleCluster({ width: 0.94, depth: 0.28, count: 5, seed: 80 + row * 5 + (side > 0 ? 13 : 0) + Math.round(baseLevel), mats });
        vb.position.set(lx, ry + 0.024, barCz);
        mainGroup.add(vb);
      }
      for (const gz of [-0.30, 0.30]) {
        const vipGlass = new THREE.Mesh(new THREE.BoxGeometry(1.02, 1.82, 0.025), mats.club.guard);
        vipGlass.position.set(lx, baseLevel + 0.86, barCz + gz);
        vipGlass.userData.obstacle = false; // collision-allow-passthrough: glass cabinet door on solid tower
        vipGlass.userData.skipAnimeOutline = true;
        mainGroup.add(vipGlass);
      }
    }
    const plaque = new THREE.Mesh(new THREE.PlaneGeometry(1.02, 0.32), vipPlaqueMat);
    plaque.position.set(lx, F2_Y + 0.08, barCz + 0.56);
    plaque.userData.obstacle = false; // collision-allow-passthrough: VIP locker brass nameplate
    plaque.userData.skipAnimeOutline = true;
    mainGroup.add(plaque);
  }

  // 一层吧台上方悬空 24 只倒挂高脚杯白金极简吊架
  const rackY = F1_Y + 2.74;
  const rackParts = [
    boxPart(10.0, 0.08, 0.72, barCx, rackY, barCz + barHalfD, LUOBOZHOU_PALETTE.whiteMarble),
    boxPart(10.08, 0.03, 0.76, barCx, rackY - 0.05, barCz + barHalfD, LUOBOZHOU_PALETTE.brass),
    cylPart(0.020, 0.020, 0.80, 6, -4.4, rackY + 0.42, barCz + barHalfD, LUOBOZHOU_PALETTE.brass),
    cylPart(0.020, 0.020, 0.80, 6, 0, rackY + 0.42, barCz + barHalfD, LUOBOZHOU_PALETTE.brass),
    cylPart(0.020, 0.020, 0.80, 6, 4.4, rackY + 0.42, barCz + barHalfD, LUOBOZHOU_PALETTE.brass),
  ];
  for (let gi = 0; gi < 24; gi++) {
    const gx = THREE.MathUtils.lerp(-4.6, 4.6, gi / 23);
    const gz = barCz + barHalfD + (gi % 2 === 0 ? -0.14 : 0.14);
    rackParts.push(
      cylPart(0.028, 0.028, 0.008, 8, gx, rackY - 0.06, gz, 0xe8f6ff),
      cylPart(0.006, 0.006, 0.07, 6, gx, rackY - 0.10, gz, 0xe8f6ff),
      lathePart([[0.034, -0.11], [0.040, -0.08], [0.036, -0.03], [0.012, 0.0]], 8, gx, rackY - 0.13, gz, 0xdff4ff)
    );
  }
  const rackMesh = new THREE.Mesh(mergePartsWithColors(rackParts, 'OverheadGlassRack24'), mats.club.metal);
  rackMesh.userData.obstacle = false; // collision-allow-passthrough: overhead hanging stemware rack
  mainGroup.add(rackMesh);

  const barSolidMesh = new THREE.Mesh(mergePartsWithColors(barSolidParts, 'CathedralBarSolid'), mats.club.metal);
  tagSolid(barSolidMesh, false);
  mainGroup.add(barSolidMesh);

  const barGlowMesh = new THREE.Mesh(mergePartsWithColors(barGlowParts, 'CathedralBarGlows'), mats.glowVertexBasic);
  barGlowMesh.userData.obstacle = false; // collision-allow-passthrough: integrated counter light strips
  barGlowMesh.userData.skipAnimeOutline = true;
  mainGroup.add(barGlowMesh);

  // 16 张弧背藤编高脚吧椅，东西端错开两个出入口
  const stoolParts = [];
  for (let i = 0; i < 6; i++) {
    const sx = THREE.MathUtils.lerp(-4.3, 4.3, i / 5);
    pushBarStoolParts(stoolParts, sx, F1_Y, barCz + barHalfD + 0.82, Math.PI);
    pushBarStoolParts(stoolParts, sx, F1_Y, barCz - barHalfD - 0.82, 0);
  }
  for (let i = 0; i < 3; i++) {
    const sz = THREE.MathUtils.lerp(barCz - 2.1, barCz + 2.1, i / 2);
    if (i < 2) pushBarStoolParts(stoolParts, barCx - barHalfW - 0.82, F1_Y, sz, Math.PI * 0.5);
    if (i > 0) pushBarStoolParts(stoolParts, barCx + barHalfW + 0.82, F1_Y, sz, -Math.PI * 0.5);
  }
  const stoolsMesh = new THREE.Mesh(mergePartsWithColors(stoolParts, 'BarStools16'), mats.club.metal);
  tagSolid(stoolsMesh, true);
  mainGroup.add(stoolsMesh);
  // 为 4 排高脚吧椅补充紧贴 1:1 碰撞盒（yMax=+1.25 确保稳健阻挡，四周保留 >= 1.28m 宽阔通畅动线，彻底杜绝穿椅！）
  pushObstacleBox('bar_stools_s', barCx, barCz + barHalfD + 0.82, 4.55, 0.28, F1_Y, F1_Y + 1.25, 'bar-stools');
  pushObstacleBox('bar_stools_n', barCx, barCz - barHalfD - 0.82, 4.55, 0.28, F1_Y, F1_Y + 1.25, 'bar-stools');
  pushObstacleBox('bar_stools_w', barCx - barHalfW - 0.82, barCz - 1.05, 0.28, 1.34, F1_Y, F1_Y + 1.25, 'bar-stools');
  pushObstacleBox('bar_stools_e', barCx + barHalfW + 0.82, barCz + 1.05, 0.28, 1.34, F1_Y, F1_Y + 1.25, 'bar-stools');

  // 8 盏藤编暖光吊灯环绕吧台（南侧 4 盏外移至宾客吧椅正上方 z=+28.52，彻底避开 24 只倒挂高脚杯架 0 穿模；吊线精准严丝合缝贴齐天花！）
  for (const [px, pz, st] of [
    [-3.6, barCz + barHalfD + 0.62, 'teardrop'], [-1.2, barCz + barHalfD + 0.62, 'dome'],
    [1.2, barCz + barHalfD + 0.62, 'teardrop'], [3.6, barCz + barHalfD + 0.62, 'dome'],
    [-3.6, barCz - barHalfD, 'dome'], [3.6, barCz - barHalfD, 'dome'],
    [barCx - barHalfW, barCz, 'cylinder'], [barCx + barHalfW, barCz, 'cylinder'],
  ]) {
    const lp = createSpot({ radius: 0.25, height: 0.36, cordLength: 0.68, color: st === 'teardrop' ? 0x63ddff : 0xcf80ff, mats });
    lp.position.set(px, F1_Y + 2.50, pz);
    mainGroup.add(lp);
  }
  const barTowerProp = createChampagneTower({ tiers: 4, scale: 0.85, mats });
  barTowerProp.position.set(-2.4, counterTopY, barCz + barHalfD);
  mainGroup.add(barTowerProp);
  const barBucket = createChampagneBucket({ mats });
  barBucket.position.set(2.4, counterTopY, barCz + barHalfD);
  mainGroup.add(barBucket);
  for (const [cx, cz, v] of [
    [-4.1, barCz + barHalfD + 0.08, 'sunset'],
    [-0.9, barCz + barHalfD + 0.08, 'bauhinia'],
    [1.1, barCz + barHalfD + 0.08, 'mojito'],
    [4.0, barCz + barHalfD + 0.08, 'champagne'],
    [barCx - barHalfW, barCz - 0.8, 'sunset'],
    [barCx + barHalfW, barCz + 0.8, 'mojito'],
  ]) {
    const cg = createCocktailGlass({ variant: v, mats });
    cg.position.set(cx, counterTopY, cz);
    mainGroup.add(cg);
  }
  for (const lx of [-3.5, 0.2, 3.5]) {
    const tl = createBeacon({ height: 0.28, mats });
    tl.position.set(lx, counterTopY, barCz + barHalfD);
    mainGroup.add(tl);
  }
  bartender = buildBartenderFigure(mats);
  bartender.group.position.set(0.0, F1_Y, barCz + 2.05);
  mainGroup.add(bartender.group);

  // 南礼仪门厅落地三脚橡木画架 + 手写粉笔特调酒单（稳稳落地 F1_Y=0.62 零悬空，配 1:1 碰撞盒！）
  const menuGroup = new THREE.Group();
  menuGroup.name = 'MenuEaselAssembly';
  menuGroup.position.set(-5.8, F1_Y, 36.2);
  menuGroup.rotation.y = 0.38;

  const easelParts = [
    // 前二后一浅蜜金橡木三脚画架腿（底部严丝合缝贴地 y=0）
    boxPart(0.065, 2.32, 0.065, -0.58, 1.14, 0.04, LUOBOZHOU_PALETTE.bambooHoney, [-0.10, 0, -0.04]),
    boxPart(0.065, 2.32, 0.065, 0.58, 1.14, 0.04, LUOBOZHOU_PALETTE.bambooHoney, [-0.10, 0, 0.04]),
    boxPart(0.065, 2.26, 0.065, 0.0, 1.08, -0.44, LUOBOZHOU_PALETTE.bambooHoney, [0.30, 0, 0]),
    // 托板横梁与底部香槟金拉杆
    boxPart(1.66, 0.08, 0.14, 0, 0.54, 0.12, LUOBOZHOU_PALETTE.teakLight),
    boxPart(1.68, 0.03, 0.16, 0, 0.59, 0.12, LUOBOZHOU_PALETTE.brass),
    boxPart(1.20, 0.05, 0.05, 0, 0.30, -0.14, LUOBOZHOU_PALETTE.brass),
  ];
  const easelMesh = new THREE.Mesh(mergePartsWithColors(easelParts, 'MenuEaselStand'), mats.club.metal);
  tagSolid(easelMesh, true);
  menuGroup.add(easelMesh);

  const menuBoard = createSignBoardMesh(
    {
      width: 1.50,
      height: 1.88,
      thickness: 0.08,
      doubleSided: false,
      signConfig: {
        cacheKey: 'lbz_bali_club_menu_v3',
        width: 512,
        height: 660,
        style: 'chalkboard',
        kicker: 'LUOBOZHOU · RIVER NIGHTS',
        title: '落日主吧 · 今夜酒单',
        subtitle: '二楼露台 · 星光天桥 · 水上香槟廊',
        lines: [
          '紫荆金菲士  BAUHINIA FIZZ ······· ¥88',
          '柳江落日莫吉托  SUNSET MOJITO ··· ¥78',
          '桂花单一麦芽酸  OSMANTHUS SOUR ·· ¥118',
          '阿德里亚香槟王  ADRIANO ROYAL ··· ¥188',
          '蓝宝石椰林冰沙  SAPPHIRE COLADA · ¥82',
        ],
      },
    },
    mats
  );
  menuBoard.position.set(0, 1.54, 0.02);
  menuBoard.rotation.x = -0.10;
  menuGroup.add(menuBoard);
  mainGroup.add(menuGroup);
  pushObstacleBox('cathedral_menu_easel', -5.8, 36.2, 0.78, 0.44, F1_Y, F1_Y + 2.45, 'bar-easel', 0.38);

  // 南门厅西东两侧 1F 迎宾沙发雅座
  for (const [lx, lz, yaw, pill] of [
    [-8.6, 33.4, Math.PI * 0.5, LUOBOZHOU_PALETTE.coral],
    [8.6, 33.4, -Math.PI * 0.5, LUOBOZHOU_PALETTE.turquoise],
  ]) {
    const bay = buildVipLoungeBay({ cx: lx, cz: lz, yBase: F1_Y, yaw, mats, withChampagne: true, pillAccent: pill });
    mainGroup.add(bay);
    pushObstacleBox(`cathedral_f1_bay_${lx > 0 ? 'e' : 'w'}`, lx, lz, 1.35, 1.52, F1_Y, F1_Y + 1.25, 'bar-lounge');
  }

  // 1.5 左右对称双景观柚木大台阶（1F +0.62 → 2F +4.22）
  mainGroup.add(
    buildGrandStaircaseUnit({
      idPrefix: 'west',
      cx: (STAIR_W_MIN_X + STAIR_W_MAX_X) * 0.5, // -8.7
      halfW: 1.5,
      botZ: STAIR_BOT_Z,
      topZ: STAIR_TOP_Z,
      yBot: F1_Y,
      yTop: F2_Y,
      mats,
      walkableRamps,
    }),
    buildGrandStaircaseUnit({
      idPrefix: 'east',
      cx: (STAIR_E_MIN_X + STAIR_E_MAX_X) * 0.5, // +8.7
      halfW: 1.5,
      botZ: STAIR_BOT_Z,
      topZ: STAIR_TOP_Z,
      yBot: F1_Y,
      yTop: F2_Y,
      mats,
      walkableRamps,
    })
  );

  // 1.6 二层 270° 全景空中露台（精确 5 块矩形拼合，完整抠出左右双楼梯井！）
  const slabThick = 0.24;
  const f2Slabs = [
    { id: 'cathedral_f2_south', minX: -12.0, maxX: 12.0, minZ: STAIR_BOT_Z, maxZ: 38.0 },
    { id: 'cathedral_f2_north', minX: -12.0, maxX: 12.0, minZ: 12.0, maxZ: STAIR_TOP_Z },
    { id: 'cathedral_f2_center', minX: STAIR_W_MAX_X, maxX: STAIR_E_MIN_X, minZ: STAIR_TOP_Z, maxZ: STAIR_BOT_Z },
    { id: 'cathedral_f2_west_gal', minX: -12.0, maxX: STAIR_W_MIN_X, minZ: STAIR_TOP_Z, maxZ: STAIR_BOT_Z },
    { id: 'cathedral_f2_east_gal', minX: STAIR_E_MAX_X, maxX: 12.0, minZ: STAIR_TOP_Z, maxZ: STAIR_BOT_Z },
  ];
  for (const sl of f2Slabs) {
    const w = sl.maxX - sl.minX;
    const d = sl.maxZ - sl.minZ;
    const cx = (sl.minX + sl.maxX) * 0.5;
    const cz = (sl.minZ + sl.maxZ) * 0.5;
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, slabThick, d), mats.club.lounge);
    m.name = `Slab_${sl.id}`;
    m.position.set(cx, F2_Y - slabThick * 0.5, cz);
    tagWalkable(m);
    mainGroup.add(m);
    walkableRects.push({
      id: sl.id,
      lx: cx,
      lz: cz,
      halfW: w * 0.5,
      halfL: d * 0.5,
      yaw: 0,
      y: F2_Y,
      surfaceType: 'wood',
      clampEdges: false,
    });
  }

  // 二层纯白大理石外檐包边梁与双层琥珀灯带
  const f2Fascia = new THREE.Mesh(
    mergePartsWithColors(
      [
        boxPart(MAIN_W + 0.34, 0.28, 0.16, MAIN_CX, F2_Y - 0.12, MAIN_MAX_Z + 0.06, LUOBOZHOU_PALETTE.whiteMarble),
        boxPart(MAIN_W + 0.34, 0.28, 0.16, MAIN_CX, F2_Y - 0.12, MAIN_MIN_Z - 0.06, LUOBOZHOU_PALETTE.whiteMarble),
        boxPart(0.16, 0.28, MAIN_D + 0.34, MAIN_MIN_X - 0.06, F2_Y - 0.12, MAIN_CZ, LUOBOZHOU_PALETTE.whiteMarble),
        boxPart(0.16, 0.28, MAIN_D + 0.34, MAIN_MAX_X + 0.06, F2_Y - 0.12, MAIN_CZ, LUOBOZHOU_PALETTE.whiteMarble),
        boxPart(MAIN_W + 0.42, 0.045, 0.20, MAIN_CX, F2_Y + 0.02, MAIN_MAX_Z + 0.06, LUOBOZHOU_PALETTE.brass),
      ],
      'CathedralF2Fascia'
    ),
    mats.club.metal
  );
  f2Fascia.userData.obstacle = false; // collision-allow-passthrough: exterior floor slab fascia trim
  mainGroup.add(f2Fascia);

  const f2GlowCornice = new THREE.Mesh(
    mergePartsWithColors(
      [
        boxPart(MAIN_W, 0.045, 0.04, MAIN_CX, F2_Y - 0.24, MAIN_MAX_Z + 0.14, 0xac68ff),
        boxPart(MAIN_W, 0.045, 0.04, MAIN_CX, F2_Y - 0.24, MAIN_MIN_Z - 0.14, 0xac68ff),
        boxPart(0.04, 0.045, MAIN_D, MAIN_MIN_X - 0.14, F2_Y - 0.24, MAIN_CZ, 0xac68ff),
        boxPart(0.04, 0.045, MAIN_D, MAIN_MAX_X + 0.14, F2_Y - 0.24, MAIN_CZ, 0xac68ff),
      ],
      'CathedralF2CorniceGlow'
    ),
    mats.glowVertexBasic
  );
  f2GlowCornice.userData.obstacle = false; // collision-allow-passthrough: exterior cornice light strip
  f2GlowCornice.userData.skipAnimeOutline = true;
  mainGroup.add(f2GlowCornice);

  // 二层全周玻璃护栏（西侧精确预留天桥出入口 lz ∈ [+21.4, +26.6]！）+ 左右双楼梯井三侧安全护栏
  const mainF2Rails = [
    { id: 'cath_r_sw', x0: -11.92, z0: 37.92, x1: -10.64, z1: 37.92 },
    { id: 'cath_r_s', x0: -8.26, z0: 37.92, x1: 11.92, z1: 37.92 },
    { id: 'cath_r_n', x0: -11.92, z0: 12.08, x1: 11.92, z1: 12.08 },
    { id: 'cath_r_e', x0: 11.92, z0: 12.08, x1: 11.92, z1: 37.92 },
    // 西侧两段，中间留出 5.2m 宽天桥口 [21.4..26.6]！
    { id: 'cath_r_wn', x0: -11.92, z0: 12.08, x1: -11.92, z1: BRIDGE_MIN_Z },
    { id: 'cath_r_ws', x0: -11.92, z0: BRIDGE_MAX_Z, x1: -11.92, z1: 37.92 },
    // 西楼梯井三侧
    { id: 'cath_ww_w', x0: STAIR_W_MIN_X - 0.04, z0: STAIR_TOP_Z, x1: STAIR_W_MIN_X - 0.04, z1: STAIR_BOT_Z + 0.04 },
    { id: 'cath_ww_e', x0: STAIR_W_MAX_X + 0.04, z0: STAIR_TOP_Z, x1: STAIR_W_MAX_X + 0.04, z1: STAIR_BOT_Z + 0.04 },
    { id: 'cath_ww_s', x0: STAIR_W_MIN_X - 0.04, z0: STAIR_BOT_Z + 0.04, x1: STAIR_W_MAX_X + 0.04, z1: STAIR_BOT_Z + 0.04 },
    // 东楼梯井三侧
    { id: 'cath_ew_w', x0: STAIR_E_MIN_X - 0.04, z0: STAIR_TOP_Z, x1: STAIR_E_MIN_X - 0.04, z1: STAIR_BOT_Z + 0.04 },
    { id: 'cath_ew_e', x0: STAIR_E_MAX_X + 0.04, z0: STAIR_TOP_Z, x1: STAIR_E_MAX_X + 0.04, z1: STAIR_BOT_Z + 0.04 },
    { id: 'cath_ew_s', x0: STAIR_E_MIN_X - 0.04, z0: STAIR_BOT_Z + 0.04, x1: STAIR_E_MAX_X + 0.04, z1: STAIR_BOT_Z + 0.04 },
  ];
  for (const r of mainF2Rails) {
    mainGroup.add(buildGlassTeakRailingSegment({ x0: r.x0, z0: r.z0, x1: r.x1, z1: r.z1, yBase: F2_Y, height: 1.04, mats }));
    pushObstacleBox(
      r.id,
      (r.x0 + r.x1) * 0.5,
      (r.z0 + r.z1) * 0.5,
      Math.max(0.10, Math.abs(r.x1 - r.x0) * 0.5 + 0.06),
      Math.max(0.10, Math.abs(r.z1 - r.z0) * 0.5 + 0.06),
      F2_Y,
      F2_Y + 1.15,
      'bar-f2-railing'
    );
  }

  // 1.7 ★ FINNS BEACH CLUB BALI 标志性三跨流线曲面竹构海浪翼顶（完全拆除柬埔寨叠层金字塔！）
  const f2RoofEaveY = F2_Y + 3.65; // +7.87
  const f2Cols = [
    [-11.3, 37.3], [-7.7, 37.3], [7.7, 37.3], [11.3, 37.3],
    [-11.3, 28.4], [-11.3, 19.6], [11.3, 28.4], [11.3, 19.6],
    [-11.3, 12.7], [-7.7, 12.7], [7.7, 12.7], [11.3, 12.7],
  ];
  const f2ColParts = [];
  for (let i = 0; i < f2Cols.length; i++) {
    const [cx, cz] = f2Cols[i];
    f2ColParts.push(
      boxPart(0.42, 0.26, 0.42, cx, F2_Y + 0.13, cz, LUOBOZHOU_PALETTE.travertine),
      cylPart(0.16, 0.18, 3.45, 10, cx, F2_Y + 0.24 + 1.725, cz, LUOBOZHOU_PALETTE.whiteMarble),
      torusPart(0.18, 0.022, 6, 12, cx, F2_Y + 3.30, cz, LUOBOZHOU_PALETTE.brass, [Math.PI * 0.5, 0, 0]),
      boxPart(0.44, 0.16, 0.44, cx, f2RoofEaveY - 0.04, cz, LUOBOZHOU_PALETTE.bambooHoney)
    );
    pushObstacleBox(`cathedral_f2_col_${i}`, cx, cz, 0.25, 0.25, F2_Y, f2RoofEaveY, 'bar-f2-column');
  }
  const f2ColsMesh = new THREE.Mesh(mergePartsWithColors(f2ColParts, 'CathedralF2Cols'), mats.club.metal);
  tagSolid(f2ColsMesh, false);
  mainGroup.add(f2ColsMesh);

  // 2F 顶圈纯白极简系梁（承托 Finns 三跨曲面海浪翼顶，轻盈通透！）
  const f2TieBeamParts = [
    boxPart(MAIN_W - 0.6, 0.20, 0.20, MAIN_CX, f2RoofEaveY + 0.02, 37.3, LUOBOZHOU_PALETTE.whiteMarble),
    boxPart(MAIN_W - 0.6, 0.20, 0.20, MAIN_CX, f2RoofEaveY + 0.02, 12.7, LUOBOZHOU_PALETTE.whiteMarble),
    boxPart(0.20, 0.20, MAIN_D - 0.6, -11.3, f2RoofEaveY + 0.02, MAIN_CZ, LUOBOZHOU_PALETTE.whiteMarble),
    boxPart(0.20, 0.20, MAIN_D - 0.6, 11.3, f2RoofEaveY + 0.02, MAIN_CZ, LUOBOZHOU_PALETTE.whiteMarble),
  ];
  const f2TieBeamMesh = new THREE.Mesh(mergePartsWithColors(f2TieBeamParts, 'CathedralF2TieBeams'), mats.club.metal);
  f2TieBeamMesh.userData.obstacle = false; // collision-allow-passthrough: high roof tie beams at +7.87m
  mainGroup.add(f2TieBeamMesh);

  // ★ 主殿灵魂天际线：Finns Beach Club Bali 同款 27.6m × 29.0m 三跨曲面浅蜜金层压竹构海浪翼顶！
  //   三道饱满圆润的海浪拱券横贯南立面，南北檐口如海浪翼梢优雅上翘，顶高达 +12.6m，0 叠层金字塔！
  const mainWaveBaseY = f2RoofEaveY + 0.08;
  const mainBaliWaveRoof = createBaliWaveRoof({
    nightClub: true,
    width: 27.6,
    depth: 29.0,
    archHeight: 4.55,
    waveCount: 3,
    wingLift: 1.15,
    thickness: 0.24,
    style: 'bamboo_wave',
    mats,
    addRibs: true,
    addGlowRibs: true,
  });
  mainBaliWaveRoof.position.set(MAIN_CX, mainWaveBaseY, MAIN_CZ);
  mainGroup.add(mainBaliWaveRoof);

  // Finns 标志性浅蜜金弯竹束伞柱撑（将每根 2F 纯白石柱严丝合缝承接至曲面海浪壳底，0 悬空缝隙、0 穿刺屋面！）
  const f2FanStrutParts = [];
  for (let i = 0; i < f2Cols.length; i++) {
    const [cx, cz] = f2Cols[i];
    const underY = mainWaveBaseY + mainBaliWaveRoof.userData.getUndersideY(cx - MAIN_CX, cz - MAIN_CZ) - 0.04;
    const spanH = Math.max(0.18, underY - f2RoofEaveY);
    f2FanStrutParts.push(
      cylPart(0.10, 0.14, spanH, 8, cx, f2RoofEaveY + spanH * 0.5, cz, LUOBOZHOU_PALETTE.bambooHoney),
      torusPart(0.16, 0.024, 6, 12, cx, f2RoofEaveY + 0.08, cz, LUOBOZHOU_PALETTE.brass, [Math.PI * 0.5, 0, 0])
    );
    if (spanH > 0.55) {
      // 四向微展竹束斜撑（模拟 Finns Beach Club 竹束开花柱头！）
      for (const [dx, dz] of [
        [0.42, 0],
        [-0.42, 0],
        [0, 0.42],
        [0, -0.42],
      ]) {
        const tx = cx + dx;
        const tz = cz + dz;
        if (Math.abs(tx - MAIN_CX) > 13.0 || Math.abs(tz - MAIN_CZ) > 13.8) continue;
        const targetY = mainWaveBaseY + mainBaliWaveRoof.userData.getUndersideY(tx - MAIN_CX, tz - MAIN_CZ) - 0.08;
        const dy = targetY - f2RoofEaveY;
        if (dy < 0.35) continue;
        const len = Math.hypot(dx, dy, dz);
        const rx = Math.atan2(dz, dy);
        const rz = -Math.atan2(dx, dy);
        f2FanStrutParts.push(
          cylPart(0.048, 0.058, len, 6, cx + dx * 0.5, f2RoofEaveY + dy * 0.5, cz + dz * 0.5, LUOBOZHOU_PALETTE.teak, [rx, 0, rz])
        );
      }
    }
  }
  const f2FanStrutMesh = new THREE.Mesh(mergePartsWithColors(f2FanStrutParts, 'FinnsBambooFanStruts'), mats.club.metal);
  f2FanStrutMesh.userData.obstacle = false; // collision-allow-passthrough: high bamboo fan struts above +7.87m
  mainGroup.add(f2FanStrutMesh);

  // 2F 高檐满天星光幕 + 瀑布垂帘（夜晚从高空与泳池望去宛如星辰瀑布！）
  const f2Canopy = createLightRig({
    width: 23.0,
    depth: 24.4,
    spans: 4,
    mats,
  });
  f2Canopy.position.set(MAIN_CX, f2RoofEaveY - 0.12, MAIN_CZ);
  mainGroup.add(f2Canopy);

  // 六盏筒灯从二楼曲面屋顶的内底垂下。
  for (const [lx, lz, st] of [
    [-4.8, 32.8, 'teardrop'], [0.0, 33.4, 'dome'], [4.8, 32.8, 'teardrop'],
    [-4.8, 15.2, 'dome'], [0.0, 14.8, 'teardrop'], [4.8, 15.2, 'dome'],
  ]) {
    const underY = mainWaveBaseY + mainBaliWaveRoof.userData.getUndersideY(lx - MAIN_CX, lz - MAIN_CZ);
    const shadeH = 0.62;
    const shadeCenterY = Math.min(f2RoofEaveY - 0.92, underY - 0.95);
    const cordLen = Math.max(0.45, underY - (shadeCenterY + shadeH * 0.5) - 0.02);
    const ch = createSpot({ radius: 0.44, height: shadeH, cordLength: cordLen, color: st === 'teardrop' ? 0x63ddff : 0xcf80ff, mats });
    ch.position.set(lx, shadeCenterY, lz);
    mainGroup.add(ch);
  }

  // 2F 6 幅微风轻扬亚麻垂幔
  for (const [cx, cz, ry, ph] of [
    [-11.1, 36.8, 0, 0.2], [11.1, 36.8, 0, 1.5],
    [-11.1, 13.2, 0, 2.8], [11.1, 13.2, 0, 4.1],
    [-7.7, 37.1, 0, 0.9], [7.7, 37.1, 0, 2.2],
  ]) {
    addCurtain(mainGroup, cx, f2RoofEaveY - 0.15, cz, ry, 3.1, ph);
  }

  // 2F 奢华家具配置：4 组奶油 VIP 沙发卡座（2 组带 3 层晶莹香槟塔！）+ 2 座黄铜观景望远镜 + 角花池
  const f2Lounges = [
    { cx: -7.2, cz: 33.0, yaw: 0, pill: LUOBOZHOU_PALETTE.coral, tower: true },
    { cx: 7.2, cz: 33.0, yaw: 0, pill: LUOBOZHOU_PALETTE.turquoise, tower: true },
    { cx: 0.0, cz: 33.2, yaw: 0, pill: LUOBOZHOU_PALETTE.bauhinia, tower: false },
    { cx: 0.0, cz: 14.3, yaw: Math.PI, pill: LUOBOZHOU_PALETTE.coral, tower: false },
  ];
  for (let i = 0; i < f2Lounges.length; i++) {
    const lg = f2Lounges[i];
    mainGroup.add(
      buildVipLoungeBay({
        cx: lg.cx,
        cz: lg.cz,
        yBase: F2_Y,
        yaw: lg.yaw,
        mats,
        withChampagne: true,
        withTower: lg.tower,
        pillAccent: lg.pill,
      })
    );
    pushObstacleBox(`cathedral_f2_lounge_${i}`, lg.cx, lg.cz, 1.48, 1.32, F2_Y, F2_Y + 1.25, 'bar-f2-lounge');
  }
  for (const [bx, bz, yaw] of [
    [-3.2, 37.2, -Math.PI * 0.5],
    [3.2, 37.2, -Math.PI * 0.5],
  ]) {
    mainGroup.add(buildBrassObservationBinoculars(mats, yaw));
    const sc = mainGroup.children[mainGroup.children.length - 1];
    sc.position.set(bx, F2_Y, bz);
    pushObstacleBox(`cathedral_scope_${bx > 0 ? 'e' : 'w'}`, bx, bz, 0.28, 0.28, F2_Y, F2_Y + 1.45, 'bar-binoculars');
  }

  // 主吧面向无边泳池，远处过桥也能看到去夜航里的方向。
  const heroSign = createSignBoardMesh(
    {
      width: 8.2,
      height: 1.66,
      thickness: 0.16,
      doubleSided: false,
      signConfig: {
        width: 1440,
        height: 320,
        style: 'river_rose',
        title: '萝卜洲 · 落日主吧',
        subtitle: '二楼观江   /   穿过主吧去夜航里',
      },
    },
    mats
  );
  heroSign.position.set(0, F2_Y + 0.42, MAIN_MAX_Z + 0.28);
  mainGroup.add(heroSign);
  const signBackGlow = new THREE.Mesh(new THREE.BoxGeometry(8.5, 1.88, 0.05), mats.bauhiniaGlow);
  signBackGlow.position.set(0, F2_Y + 0.42, MAIN_MAX_Z + 0.16);
  signBackGlow.userData.obstacle = false; // collision-allow-passthrough: facade marquee warm backlight
  signBackGlow.userData.skipAnimeOutline = true;
  mainGroup.add(signBackGlow);

  group.add(mainGroup);

  // =========================================================================
  // PART 2: 西翼两层悬崖落日 VIP 俱乐部 + 凌空可漫步星光木栈天桥
  //         西翼: lx ∈ [-31, -19], lz ∈ [+13, +35] | 天桥: lx ∈ [-19.5, -12], lz ∈ [+21.4, +26.6]
  // =========================================================================
  const westWingGroup = new THREE.Group();
  westWingGroup.name = 'WestVipSunsetClubWing';

  // 2.1 西翼 1F 洞石基座与柚木甲板（ly = +0.62）
  const westSkirt = new THREE.Mesh(new THREE.BoxGeometry(WEST_W + 0.36, 0.72, WEST_D + 0.36), mats.club.path);
  westSkirt.position.set(WEST_CX, 0.11, WEST_CZ);
  westSkirt.userData.obstacle = false; // collision-allow-passthrough: west wing plinth beneath walkable deck
  westWingGroup.add(westSkirt);

  const westF1Deck = new THREE.Mesh(new THREE.BoxGeometry(WEST_W, 0.16, WEST_D), mats.club.lounge);
  westF1Deck.position.set(WEST_CX, F1_Y - 0.08, WEST_CZ);
  tagWalkable(westF1Deck);
  westWingGroup.add(westF1Deck);
  walkableRects.push({
    id: 'west_vip_f1_deck',
    lx: WEST_CX,
    lz: WEST_CZ,
    halfW: WEST_W * 0.5,
    halfL: WEST_D * 0.5,
    yaw: 0,
    y: F1_Y,
    surfaceType: 'wood',
    clampEdges: false,
  });

  // 西翼南北进出踏步（严格落在 lz ∈ [+13.0, +14.5] 与 [+33.5, +35.0]，4 级中点齐平零浮空/零陷脚！）
  const westApproachParts = [];
  const westSteps = 4;
  const westStepD = 1.5 / westSteps;
  for (let i = 0; i < westSteps; i++) {
    const sy = THREE.MathUtils.lerp(F1_Y, SAND_Y, (i + 0.5) / westSteps);
    const sSz = WEST_MAX_Z + (i + 0.5) * westStepD;
    const nSz = WEST_MIN_Z - (i + 0.5) * westStepD;
    westApproachParts.push(
      boxPart(6.4, sy - SAND_Y + 0.18, westStepD + 0.04, WEST_CX, (sy + SAND_Y - 0.18) * 0.5, sSz, i % 2 === 0 ? LUOBOZHOU_PALETTE.limestone : LUOBOZHOU_PALETTE.teakWarm),
      boxPart(6.4, sy - SAND_Y + 0.18, westStepD + 0.04, WEST_CX, (sy + SAND_Y - 0.18) * 0.5, nSz, i % 2 === 0 ? LUOBOZHOU_PALETTE.limestone : LUOBOZHOU_PALETTE.teakWarm)
    );
  }
  const westStairsMesh = new THREE.Mesh(mergePartsWithColors(westApproachParts, 'WestWingStairs'), mats.club.bridges);
  tagWalkable(westStairsMesh);
  westWingGroup.add(westStairsMesh);
  walkableRamps.push(
    { id: 'west_vip_stair_s', lx: WEST_CX, lz: 34.25, halfW: 3.2, halfL: 0.75, yaw: 0, yStart: F1_Y, yEnd: SAND_Y, surfaceType: 'stone', axis: 'z' },
    { id: 'west_vip_stair_n', lx: WEST_CX, lz: 13.75, halfW: 3.2, halfL: 0.75, yaw: 0, yStart: SAND_Y, yEnd: F1_Y, surfaceType: 'stone', axis: 'z' }
  );

  // 西翼 1F/2F 日光白大理石柱网 + 纯白大理石落日香槟微吧
  const westColParts = [];
  for (const cx of [-29.9, -20.1]) {
    for (const cz of [15.2, 21.0, 27.0, 32.8]) {
      westColParts.push(
        boxPart(0.50, 0.30, 0.50, cx, F1_Y + 0.15, cz, LUOBOZHOU_PALETTE.travertine),
        cylPart(0.16, 0.18, 3.24, 10, cx, F1_Y + 1.94, cz, LUOBOZHOU_PALETTE.whiteMarble),
        torusPart(0.18, 0.02, 6, 12, cx, F1_Y + 3.30, cz, LUOBOZHOU_PALETTE.brass, [Math.PI * 0.5, 0, 0]),
        boxPart(0.42, 0.24, 0.42, cx, F2_Y + 0.12, cz, LUOBOZHOU_PALETTE.travertine),
        cylPart(0.14, 0.16, 3.15, 10, cx, F2_Y + 1.82, cz, LUOBOZHOU_PALETTE.whiteMarble),
        boxPart(0.38, 0.14, 0.38, cx, F2_Y + 3.42, cz, LUOBOZHOU_PALETTE.bambooHoney)
      );
      pushObstacleBox(`west_vip_col_${cx}_${cz}`, cx, cz, 0.26, 0.26, F1_Y, F2_Y + 3.4, 'west-vip-col');
    }
  }
  // 1F 私享纯白大理石 VIP 微吧台（沿东侧内墙，面向西侧黄金日落）
  westColParts.push(
    boxPart(0.88, 1.02, 5.4, -21.2, F1_Y + 0.51, 24.0, LUOBOZHOU_PALETTE.whiteMarble),
    boxPart(1.06, 0.08, 5.6, -21.2, F1_Y + 1.06, 24.0, LUOBOZHOU_PALETTE.teakLight),
    boxPart(1.08, 0.03, 5.62, -21.2, F1_Y + 1.01, 24.0, LUOBOZHOU_PALETTE.brass)
  );
  pushObstacleBox('west_vip_minibar', -21.2, 24.0, 0.56, 2.84, F1_Y, F1_Y + 1.2, 'west-vip-bar');
  const westColsMesh = new THREE.Mesh(mergePartsWithColors(westColParts, 'WestVipCols'), mats.club.metal);
  tagSolid(westColsMesh, false);
  westWingGroup.add(westColsMesh);

  const westVipBottles = createBottleCluster({ width: 4.4, depth: 0.30, count: 18, seed: 91, mats });
  westVipBottles.rotation.y = Math.PI * 0.5;
  westVipBottles.position.set(-21.1, F1_Y + 1.11, 24.0);
  westWingGroup.add(westVipBottles);

  // 西翼 1F 2 组面西落日沙发卡座
  for (const [cz, pill] of [
    [18.8, LUOBOZHOU_PALETTE.coral],
    [29.2, LUOBOZHOU_PALETTE.bauhinia],
  ]) {
    westWingGroup.add(buildVipLoungeBay({ cx: -26.4, cz, yBase: F1_Y, yaw: -Math.PI * 0.5, mats, withChampagne: true, pillAccent: pill }));
    pushObstacleBox(`west_vip_f1_bay_${cz}`, -26.4, cz, 1.35, 1.50, F1_Y, F1_Y + 1.25, 'west-vip-lounge');
  }

  // 2.2 西翼 2F 悬崖落日观景露台（ly = +4.22，由凌空星光天桥直达！）
  const westF2Deck = new THREE.Mesh(new THREE.BoxGeometry(WEST_W, 0.24, WEST_D), mats.club.lounge);
  westF2Deck.position.set(WEST_CX, F2_Y - 0.12, WEST_CZ);
  tagWalkable(westF2Deck);
  westWingGroup.add(westF2Deck);
  walkableRects.push({
    id: 'west_vip_f2_deck',
    lx: WEST_CX,
    lz: WEST_CZ,
    halfW: WEST_W * 0.5,
    halfL: WEST_D * 0.5,
    yaw: 0,
    y: F2_Y,
    surfaceType: 'wood',
    clampEdges: false,
  });

  // 西翼 2F 全周玻璃护栏（东侧精确留出天桥入口 lz ∈ [+21.4, +26.6]！）
  const westF2Rails = [
    { id: 'wvip_r_w', x0: -30.42, z0: 14.58, x1: -30.42, z1: 33.42 },
    { id: 'wvip_r_n', x0: -30.42, z0: 14.58, x1: -24.4, z1: 14.58 },
    { id: 'wvip_r_ne', x0: -20.8, z0: 14.58, x1: -19.58, z1: 14.58 },
    { id: 'wvip_r_s', x0: -30.42, z0: 33.42, x1: -24.1, z1: 33.42 },
    { id: 'wvip_r_se', x0: -21.1, z0: 33.42, x1: -19.58, z1: 33.42 },
    { id: 'wvip_r_en', x0: -19.58, z0: 14.58, x1: -19.58, z1: BRIDGE_MIN_Z },
    { id: 'wvip_r_es', x0: -19.58, z0: BRIDGE_MAX_Z, x1: -19.58, z1: 33.42 },
  ];
  for (const r of westF2Rails) {
    westWingGroup.add(buildGlassTeakRailingSegment({ x0: r.x0, z0: r.z0, x1: r.x1, z1: r.z1, yBase: F2_Y, height: 1.04, mats }));
    pushObstacleBox(
      r.id,
      (r.x0 + r.x1) * 0.5,
      (r.z0 + r.z1) * 0.5,
      Math.max(0.10, Math.abs(r.x1 - r.x0) * 0.5 + 0.06),
      Math.max(0.10, Math.abs(r.z1 - r.z0) * 0.5 + 0.06),
      F2_Y,
      F2_Y + 1.15,
      'west-vip-railing'
    );
  }

  // 西翼 2F ★ 现代巴厘纯白张拉帆浪曲面顶（0 方形金字塔尖顶！与中央浅蜜金竹浪翼顶交相辉映！）
  const westWaveBaseY = F2_Y + 3.44;
  const westWaveRoof = createBaliWaveRoof({
    nightClub: true,
    width: 12.6,
    depth: 18.2,
    archHeight: 2.45,
    waveCount: 1,
    wingLift: 0.85,
    thickness: 0.18,
    style: 'white_sail',
    mats,
    addRibs: true,
    addGlowRibs: true,
  });
  westWaveRoof.position.set(WEST_CX, westWaveBaseY, WEST_CZ);
  westWingGroup.add(westWaveRoof);

  // 西翼 2F 立柱至纯白帆浪底壳的浅蜜金竹束承托柱头（0 悬空、0 穿刺！）
  const westStrutParts = [];
  for (const cx of [-29.9, -20.1]) {
    for (const cz of [15.2, 21.0, 27.0, 32.8]) {
      const underY = westWaveBaseY + westWaveRoof.userData.getUndersideY(cx - WEST_CX, cz - WEST_CZ) - 0.04;
      const spanH = Math.max(0.14, underY - (F2_Y + 3.42));
      westStrutParts.push(
        cylPart(0.09, 0.12, spanH, 8, cx, F2_Y + 3.42 + spanH * 0.5, cz, LUOBOZHOU_PALETTE.bambooHoney),
        torusPart(0.14, 0.02, 6, 10, cx, F2_Y + 3.46, cz, LUOBOZHOU_PALETTE.brass, [Math.PI * 0.5, 0, 0])
      );
    }
  }
  const westStrutMesh = new THREE.Mesh(mergePartsWithColors(westStrutParts, 'WestSailStruts'), mats.club.metal);
  westStrutMesh.userData.obstacle = false; // collision-allow-passthrough: high roof struts >= 7.6m
  westWingGroup.add(westStrutMesh);

  // 西翼 2F 家具：2 组面向黄金日落（-X）的奢华日光卧榻 + 中央 4 层香槟塔圆桌 + 2 座望远镜 + 2 座角石火盆 + 垂幔
  for (const [dz, acc] of [
    [17.6, LUOBOZHOU_PALETTE.coral],
    [30.4, LUOBOZHOU_PALETTE.turquoise],
  ]) {
    const db = createLoungers({ width: 2.25, depth: 2.35, withParasol: false, accentColor: acc, mats });
    db.position.set(-25.8, F2_Y, dz);
    db.rotation.y = -Math.PI * 0.5;
    westWingGroup.add(db);
    pushObstacleBox(`west_vip_f2_daybed_${dz}`, -25.8, dz, 1.24, 1.44, F2_Y, F2_Y + 1.25, 'west-vip-daybed');
  }
  westWingGroup.add(
    buildVipLoungeBay({
      cx: -25.6,
      cz: 24.0,
      yBase: F2_Y,
      yaw: -Math.PI * 0.5,
      mats,
      withTower: true,
      pillAccent: LUOBOZHOU_PALETTE.bauhinia,
    })
  );
  pushObstacleBox('west_vip_f2_center_lounge', -25.6, 24.0, 1.40, 1.50, F2_Y, F2_Y + 1.25, 'west-vip-lounge');

  for (const bz of [22.7, 25.3]) {
    const sc = buildBrassObservationBinoculars(mats, 0);
    sc.position.set(-29.55, F2_Y, bz);
    westWingGroup.add(sc);
    pushObstacleBox(`west_vip_scope_${bz}`, -29.55, bz, 0.28, 0.28, F2_Y, F2_Y + 1.45, 'bar-binoculars');
  }
  for (const [cx, cz, ph] of [
    [-29.7, 17.5, 0.5], [-29.7, 30.5, 1.8],
    [-20.3, 17.5, 2.9], [-20.3, 30.5, 4.2],
  ]) {
    addCurtain(westWingGroup, cx, F2_Y + 3.25, cz, Math.PI * 0.5, 2.85, ph);
  }
  const westFairy = createLightRig({ width: 10.6, depth: 18.0, spans: 3, mats });
  westFairy.position.set(WEST_CX, F2_Y + 3.20, WEST_CZ);
  westWingGroup.add(westFairy);

  // 2.3 ★ 凌空可漫步星光木栈天桥（视觉桥面精准齐平不重叠，杜绝接缝 Z-Fighting；可走矩形保留 8cm 无缝搭接！）
  const bridgeGroup = new THREE.Group();
  bridgeGroup.name = 'ElevatedFairySkyBridge';

  const bridgeDeck = new THREE.Mesh(new THREE.BoxGeometry(BRIDGE_LEN, 0.24, BRIDGE_W), mats.club.lounge);
  bridgeDeck.position.set(BRIDGE_CX, F2_Y - 0.12, BRIDGE_CZ);
  tagWalkable(bridgeDeck);
  bridgeGroup.add(bridgeDeck);
  walkableRects.push({
    id: 'bar_elevated_sky_bridge',
    lx: BRIDGE_CX,
    lz: BRIDGE_CZ,
    halfW: BRIDGE_LEN * 0.5 + 0.08,
    halfL: BRIDGE_W * 0.5,
    yaw: 0,
    y: F2_Y,
    surfaceType: 'wood',
    clampEdges: false,
  });

  // 天桥双侧通透玻璃雪松护栏（yMin = F2_Y 绝不阻挡桥下通行！）
  for (const [id, bz, x0, x1] of [
    ['bridge_rail_n', BRIDGE_MIN_Z + 0.08, BRIDGE_MIN_X, -18.25],
    ['bridge_rail_ne', BRIDGE_MIN_Z + 0.08, -15.65, BRIDGE_MAX_X],
    ['bridge_rail_s', BRIDGE_MAX_Z - 0.08, BRIDGE_MIN_X, BRIDGE_MAX_X],
  ]) {
    bridgeGroup.add(buildGlassTeakRailingSegment({ x0, z0: bz, x1, z1: bz, yBase: F2_Y, height: 1.04, mats }));
    pushObstacleBox(id, (x0+x1)/2, bz, (x1-x0)/2, 0.12, F2_Y, F2_Y + 1.15, 'sky-bridge-railing');
  }

  // 天桥双侧纯白流线拱桁架 + 顶部 4 道浅蜜金弯竹星光花拱（桥下净高 3.6m 豁然开朗！）
  const bridgeArchGeo = buildCathedralArchRibGeo(BRIDGE_LEN, 1.35, 0.14, 12);
  const bridgeCanopyArchGeo = buildCathedralArchRibGeo(BRIDGE_W, 1.10, 0.09, 10);
  const bridgeTrimParts = [];
  for (const bz of [BRIDGE_MIN_Z + 0.06, BRIDGE_MAX_Z - 0.06]) {
    // 纯白大理石下拱肋托起天桥
    const underArch = new THREE.Mesh(bridgeArchGeo, mats.club.frame);
    underArch.position.set(BRIDGE_CX, F2_Y - 1.50, bz);
    underArch.userData.obstacle = false; // collision-allow-passthrough: high overhead sky-bridge arch truss >= 2.7m
    bridgeGroup.add(underArch);
    // 桥侧暖香槟光带
    bridgeTrimParts.push(boxPart(BRIDGE_LEN, 0.05, 0.04, BRIDGE_CX, F2_Y - 0.22, bz + (bz > BRIDGE_CZ ? 0.08 : -0.08), bz > BRIDGE_CZ ? 0xff4795 : 0x50dcff));
  }
  const bridgeGlowMesh = new THREE.Mesh(mergePartsWithColors(bridgeTrimParts, 'SkyBridgeGlow'), mats.glowVertexBasic);
  bridgeGlowMesh.userData.obstacle = false; // collision-allow-passthrough: sky-bridge edge light strip
  bridgeGlowMesh.userData.skipAnimeOutline = true;
  bridgeGroup.add(bridgeGlowMesh);

  for (let i = 0; i < 4; i++) {
    const ax = [BRIDGE_MIN_X + .6, -18.31, -15.6, BRIDGE_MAX_X - .6][i];
    const topArch = new THREE.Mesh(bridgeCanopyArchGeo, mats.club.frame);
    topArch.position.set(ax, F2_Y + 2.45, BRIDGE_CZ);
    topArch.rotation.y = Math.PI * 0.5;
    topArch.userData.obstacle = false; // collision-allow-passthrough: overhead sky-bridge pergola arch
    bridgeGroup.add(topArch);
    // 纯白纤细拱门立柱
    const posts = new THREE.Mesh(
      mergePartsWithColors(
        [
          cylPart(0.065, 0.075, 2.50, 8, ax, F2_Y + 1.25, BRIDGE_MIN_Z + 0.08, LUOBOZHOU_PALETTE.whiteMarble),
          cylPart(0.065, 0.075, 2.50, 8, ax, F2_Y + 1.25, BRIDGE_MAX_Z - 0.08, LUOBOZHOU_PALETTE.whiteMarble),
        ],
        `BridgeArchPosts_${i}`
      ),
      mats.club.metal
    );
    posts.userData.obstacle = false; // collision-allow-passthrough: posts aligned with sky-bridge guardrail OBB
    bridgeGroup.add(posts);
  }
  // 天桥顶满天星光串灯与洋紫荆垂挂花藤！
  const bridgeFairy = createLightRig({ width: BRIDGE_LEN - 0.3, depth: BRIDGE_W - 0.4, spans: 2, mats });
  bridgeFairy.position.set(BRIDGE_CX, F2_Y + 3.15, BRIDGE_CZ);
  bridgeGroup.add(bridgeFairy);
  for (const bz of [BRIDGE_MIN_Z + 0.3, BRIDGE_MAX_Z - 0.3]) {
    bridgeGroup.add(createBauhiniaVineGarland([BRIDGE_MIN_X + 0.2, F2_Y + 2.55, bz], [BRIDGE_MAX_X - 0.2, F2_Y + 2.55, bz], { sag: 0.32, clusterCount: 6, scale: 0.72, mats }));
  }

  westWingGroup.add(bridgeGroup);
  group.add(westWingGroup);

  // =========================================================================
  // PART 3: 东翼悬挑临江玻璃香槟水景长廊（lx ∈ [+12, +41], lz ∈ [+14, +34], ly = +0.62）
  //         阿德里亚海宾馆地中海白灰泥拱廊 + 中央蓝宝石香槟喷泉池 + 悬挑水上玻璃露台！
  // =========================================================================
  const eastWingGroup = new THREE.Group();
  eastWingGroup.name = 'EastOverWaterChampagneVeranda';

  // 3.1 陆地洞石基座（紧贴主殿东缘 x=12.24 零重叠防 Z-Fighting）+ 悬挑水上深桩（lx ∈ [+35, +41], 直插 ly = -4.2！）
  const eastLandSkirt = new THREE.Mesh(new THREE.BoxGeometry(22.76, 0.85, EAST_D + 0.36), mats.club.path);
  eastLandSkirt.position.set(23.62, 0.04, EAST_CZ);
  eastLandSkirt.userData.obstacle = false; // collision-allow-passthrough: veranda stone foundation beneath walkable deck
  eastWingGroup.add(eastLandSkirt);

  const pilingParts = [];
  for (const px of [35.6, 38.2, 40.5]) {
    for (const pz of [15.8, 21.2, 26.8, 32.2]) {
      pilingParts.push(
        cylPart(0.24, 0.28, 4.75, 8, px, F1_Y - 0.16 - 2.375, pz, LUOBOZHOU_PALETTE.bambooHoney),
        torusPart(0.28, 0.04, 6, 10, px, -2.68, pz, LUOBOZHOU_PALETTE.whiteMarble, [Math.PI * 0.5, 0, 0])
      );
    }
    pilingParts.push(boxPart(0.26, 0.34, EAST_D - 0.4, px, F1_Y - 0.32, EAST_CZ, LUOBOZHOU_PALETTE.whiteMarble));
  }
  const pilingsMesh = new THREE.Mesh(mergePartsWithColors(pilingParts, 'EastOverWaterPilings'), mats.club.metal);
  pilingsMesh.userData.obstacle = false; // collision-allow-passthrough: underwater structural pier pilings
  eastWingGroup.add(pilingsMesh);

  // 东翼主洞石+柚木拼花甲板（29m × 17.6m，与中央主殿 1F ly=+0.62 零高差无缝衔接！）
  const eastDeck = new THREE.Mesh(new THREE.BoxGeometry(EAST_W, 0.18, EAST_D), mats.club.path);
  eastDeck.name = 'EastVerandaDeck';
  eastDeck.position.set(EAST_CX, F1_Y - 0.09, EAST_CZ);
  tagWalkable(eastDeck);
  eastWingGroup.add(eastDeck);
  walkableRects.push({
    id: 'east_overwater_veranda_deck',
    lx: EAST_CX,
    lz: EAST_CZ,
    halfW: EAST_W * 0.5,
    halfL: EAST_D * 0.5,
    yaw: 0,
    y: F1_Y,
    surfaceType: 'stone',
    clampEdges: false,
  });

  // 水上悬挑底缘的青色灯带。
  const eastEdgeGlow = new THREE.Mesh(
    mergePartsWithColors(
      [
        boxPart(0.05, 0.06, EAST_D - 0.4, EAST_MAX_X + 0.06, F1_Y - 0.14, EAST_CZ, 0x42deff),
        boxPart(12.0, 0.06, 0.05, 35.0, F1_Y - 0.14, EAST_MIN_Z - 0.06, 0x42deff),
        boxPart(12.0, 0.06, 0.05, 35.0, F1_Y - 0.14, EAST_MAX_Z + 0.06, 0x42deff),
      ],
      'EastVerandaWaterGlow'
    ),
    mats.glowVertexBasic
  );
  eastEdgeGlow.userData.obstacle = false; // collision-allow-passthrough: cantilevered water-reflection light strip
  eastEdgeGlow.userData.skipAnimeOutline = true;
  eastWingGroup.add(eastEdgeGlow);

  // 东翼南北宽阔进出石阶（北阶接东岸白沙滩卡座区，南阶接无边泳池北广场，4 级中点齐平零浮空/零陷脚！）
  const eastStairParts = [];
  const eastSteps = 4;
  const eastStepD = 1.2 / eastSteps;
  for (let i = 0; i < eastSteps; i++) {
    const sy = THREE.MathUtils.lerp(F1_Y, SAND_Y, (i + 0.5) / eastSteps);
    eastStairParts.push(
      boxPart(5.6, sy - SAND_Y + 0.18, eastStepD + 0.04, 18.2, (sy + SAND_Y - 0.18) * 0.5, EAST_MIN_Z - (i + 0.5) * eastStepD, i % 2 === 0 ? LUOBOZHOU_PALETTE.limestone : LUOBOZHOU_PALETTE.teakWarm),
      boxPart(5.6, sy - SAND_Y + 0.18, eastStepD + 0.04, 18.2, (sy + SAND_Y - 0.18) * 0.5, EAST_MAX_Z + (i + 0.5) * eastStepD, i % 2 === 0 ? LUOBOZHOU_PALETTE.limestone : LUOBOZHOU_PALETTE.teakWarm)
    );
  }
  const eastStairsMesh = new THREE.Mesh(mergePartsWithColors(eastStairParts, 'EastVerandaStairs'), mats.club.bridges);
  tagWalkable(eastStairsMesh);
  eastWingGroup.add(eastStairsMesh);
  walkableRamps.push(
    { id: 'east_veranda_stair_n', lx: 18.2, lz: 14.6, halfW: 2.8, halfL: 0.60, yaw: 0, yStart: SAND_Y, yEnd: F1_Y, surfaceType: 'stone', axis: 'z' },
    { id: 'east_veranda_stair_s', lx: 18.2, lz: 33.4, halfW: 2.8, halfL: 0.60, yaw: 0, yStart: F1_Y, yEnd: SAND_Y, surfaceType: 'stone', axis: 'z' }
  );

  // 3.2 阿德里亚海宾馆白灰泥地中海连续拱廊（沿南北两侧 lx ∈ [+21.5, +34.5] 优雅展开！）
  const archSpan = 13.0;
  const archCx = 28.0;
  const archH = 4.15;
  for (const [az, tag] of [
    [EAST_MIN_Z + 0.25, 'n'],
    [EAST_MAX_Z - 0.25, 's'],
  ]) {
    const col = buildMediterraneanArchColonnade({ span: archSpan, bayCount: 4, height: archH, baseY: F1_Y, mats });
    col.position.set(archCx, 0, az);
    eastWingGroup.add(col);
    // 注册 5 根拱廊石柱独立 OBB（保持拱门下方通透可看，但人不会穿柱！）
    for (let i = 0; i <= 4; i++) {
      const px = archCx - archSpan * 0.5 + i * (archSpan / 4);
      pushObstacleBox(`east_arch_col_${tag}_${i}`, px, az, 0.28, 0.28, F1_Y, F1_Y + archH, 'veranda-arch-col');
      if (i < 4) {
        addCurtain(eastWingGroup, px + 0.42, F1_Y + archH - 0.45, az, 0, 3.25, i * 1.1 + (tag === 's' ? 2.0 : 0));
      }
    }
    eastWingGroup.add(
      createBauhiniaVineGarland([archCx - archSpan * 0.5, F1_Y + archH - 0.1, az], [archCx + archSpan * 0.5, F1_Y + archH - 0.1, az], {
        sag: 0.36,
        clusterCount: 8,
        scale: 0.78,
        mats,
      })
    );
  }
  // 东翼折板顶与原有拱廊共用锚点。
  const eastHood = createPanelRoof({
    width: archSpan,
    depth: EAST_D - 0.4,
    height: archH + 0.14,
    cantilever: 1.45,
    mats,
  });
  eastHood.position.set(archCx, F1_Y, EAST_CZ);
  eastWingGroup.add(eastHood);

  // 3.3 东翼悬挑水上玻璃观景护栏（按柱跨精准分段嵌入白石圆拱柱之间 + 东端悬挑外环，0 穿柱、100% 防坠落！）
  const eastRailN = EAST_MIN_Z + 0.25; // 与拱廊石柱中心对齐，零穿模！
  const eastRailS = EAST_MAX_Z - 0.25;
  const eastWaterRails = [
    { id: 'ever_r_e', x0: 40.92, z0: eastRailN, x1: 40.92, z1: eastRailS },
    { id: 'ever_r_n_outer', x0: 34.80, z0: eastRailN, x1: 40.92, z1: eastRailN },
    { id: 'ever_r_s_outer', x0: 34.80, z0: eastRailS, x1: 40.92, z1: eastRailS },
    { id: 'ever_r_nw', x0: 12.1, z0: eastRailN, x1: 15.3, z1: eastRailN },
    { id: 'ever_r_sw', x0: 12.1, z0: eastRailS, x1: 15.3, z1: eastRailS },
  ];
  // 拱廊 4 跨之间精准嵌装通透玻璃护栏（彻底避免护栏横穿 0.56m 方柱础！）
  const bayW = archSpan / 4;
  for (let b = 0; b < 4; b++) {
    const bx0 = archCx - archSpan * 0.5 + b * bayW + 0.30;
    const bx1 = archCx - archSpan * 0.5 + (b + 1) * bayW - 0.30;
    eastWaterRails.push(
      { id: `ever_r_n_bay${b}`, x0: bx0, z0: eastRailN, x1: bx1, z1: eastRailN },
      { id: `ever_r_s_bay${b}`, x0: bx0, z0: eastRailS, x1: bx1, z1: eastRailS }
    );
  }
  for (const r of eastWaterRails) {
    eastWingGroup.add(buildGlassTeakRailingSegment({ x0: r.x0, z0: r.z0, x1: r.x1, z1: r.z1, yBase: F1_Y, height: 1.04, mats }));
    pushObstacleBox(
      r.id,
      (r.x0 + r.x1) * 0.5,
      (r.z0 + r.z1) * 0.5,
      Math.max(0.10, Math.abs(r.x1 - r.x0) * 0.5 + 0.04),
      Math.max(0.10, Math.abs(r.z1 - r.z0) * 0.5 + 0.04),
      F1_Y,
      F1_Y + 1.15,
      'veranda-glass-railing'
    );
  }

  // 3.4 ★ 东翼中央视觉王牌：纯白大理石×香槟金发光三层叠水喷泉池（cx = 26.8, cz = 24.0）
  const fx = 26.8;
  const fz = EAST_CZ;
  const fountainParts = [
    // 日光白大理石水池围壁 + 香槟金细沿 + 蒂芙尼青水池底
    torusPart(3.15, 0.24, 8, 28, fx, F1_Y + 0.24, fz, LUOBOZHOU_PALETTE.whiteMarble, [Math.PI * 0.5, 0, 0]),
    torusPart(3.15, 0.05, 6, 28, fx, F1_Y + 0.46, fz, LUOBOZHOU_PALETTE.brass, [Math.PI * 0.5, 0, 0]),
    cylPart(2.98, 2.98, 0.08, 24, fx, F1_Y + 0.04, fz, 0x26b6b8),
    // 三层叠水雕塑白大理石金边盘钵
    cylPart(0.68, 0.86, 0.85, 14, fx, F1_Y + 0.48, fz, LUOBOZHOU_PALETTE.whiteMarble),
    lathePart([[0.25, 0], [1.45, 0.16], [1.58, 0.34], [1.42, 0.36], [0.55, 0.12]], 18, fx, F1_Y + 0.86, fz, LUOBOZHOU_PALETTE.whiteMarble),
    cylPart(0.38, 0.48, 0.85, 12, fx, F1_Y + 1.48, fz, LUOBOZHOU_PALETTE.whiteMarble),
    lathePart([[0.18, 0], [0.96, 0.14], [1.06, 0.28], [0.94, 0.30], [0.35, 0.10]], 16, fx, F1_Y + 1.84, fz, LUOBOZHOU_PALETTE.whiteMarble),
    cylPart(0.20, 0.26, 0.62, 10, fx, F1_Y + 2.34, fz, LUOBOZHOU_PALETTE.brass),
    lathePart([[0.10, 0], [0.52, 0.10], [0.58, 0.20], [0.50, 0.22]], 14, fx, F1_Y + 2.60, fz, LUOBOZHOU_PALETTE.brass),
    octaPart(0.24, fx, F1_Y + 3.04, fz, LUOBOZHOU_PALETTE.turquoiseBright),
  ];
  const fountainMesh = new THREE.Mesh(mergePartsWithColors(fountainParts, 'ChampagneFountain'), mats.toonVertexSolid);
  tagSolid(fountainMesh, false);
  eastWingGroup.add(fountainMesh);
  pushObstacleBox('east_champagne_fountain', fx, fz, 3.28, 3.28, F1_Y, F1_Y + 3.2, 'veranda-fountain');

  // 喷泉池内蓝宝石动态焦散水面（GLSL）+ 跌水发光水帘
  const poolDisc = new THREE.Mesh(new THREE.CylinderGeometry(3.04, 3.04, 0.04, 24), fountainWaterMat);
  poolDisc.position.set(fx, F1_Y + 0.32, fz);
  poolDisc.userData.obstacle = false; // collision-allow-passthrough: fountain basin decorative water surface
  poolDisc.userData.skipAnimeOutline = true;
  eastWingGroup.add(poolDisc);

  const cascadeMesh = new THREE.Mesh(
    mergePartsWithColors(
      [
        cylPart(0.50, 0.94, 0.72, 14, fx, F1_Y + 2.32, fz, 0x8ef5ee),
        cylPart(0.98, 1.44, 0.88, 16, fx, F1_Y + 1.48, fz, 0x6ce8e0),
        cylPart(1.48, 1.84, 0.68, 18, fx, F1_Y + 0.64, fz, 0x58dfd6),
      ],
      'FountainWaterCascades'
    ),
    mats.turquoiseWater
  );
  cascadeMesh.userData.obstacle = false; // collision-allow-passthrough: translucent decorative fountain water veil
  eastWingGroup.add(cascadeMesh);

  // 3.5 东翼悬挑临江奢华日光卧榻（4 组配流苏伞）+ 2 组香槟沙发湾 + 4 座悬挑角石火盆 + 2 座望远镜
  const eastDaybeds = [
    { x: 37.6, z: 18.2, yaw: -Math.PI * 0.5, acc: LUOBOZHOU_PALETTE.turquoise },
    { x: 37.6, z: 22.0, yaw: -Math.PI * 0.5, acc: LUOBOZHOU_PALETTE.coral },
    { x: 37.6, z: 26.0, yaw: -Math.PI * 0.5, acc: LUOBOZHOU_PALETTE.bauhinia },
    { x: 37.6, z: 29.8, yaw: -Math.PI * 0.5, acc: LUOBOZHOU_PALETTE.turquoise },
  ];
  for (let i = 0; i < eastDaybeds.length; i++) {
    const ed = eastDaybeds[i];
    const db = createLoungers({ width: 2.15, depth: 2.25, withParasol: true, accentColor: ed.acc, mats });
    db.position.set(ed.x, F1_Y, ed.z);
    db.rotation.y = ed.yaw;
    eastWingGroup.add(db);
    pushObstacleBox(`east_veranda_daybed_${i}`, ed.x, ed.z, 1.22, 1.46, F1_Y, F1_Y + 1.25, 'veranda-daybed');
  }
  for (const [cz, yaw, pill] of [
    [18.8, 0, LUOBOZHOU_PALETTE.coral],
    [29.2, Math.PI, LUOBOZHOU_PALETTE.bauhinia],
  ]) {
    eastWingGroup.add(buildVipLoungeBay({ cx: 18.2, cz, yBase: F1_Y, yaw, mats, withTower: true, pillAccent: pill }));
    pushObstacleBox(`east_veranda_lounge_${cz}`, 18.2, cz, 1.48, 1.32, F1_Y, F1_Y + 1.25, 'veranda-lounge');
  }
  for (const [bfx, bfz, tag] of [
    [40.0, 16.25, 'ne'],
    [40.0, 31.75, 'se'],
    [35.75, 16.25, 'mn'],
    [35.75, 31.75, 'ms'],
  ]) {
    const fb = createStoneFireBowl({ radius: 0.56, pedestalHeight: 0.56, mats });
    fb.group.position.set(bfx, F1_Y, bfz);
    eastWingGroup.add(fb.group);
    animatedFireBowls.push(fb);
    pushObstacleBox(`east_veranda_firebowl_${tag}`, bfx, bfz, 0.60, 0.60, F1_Y, F1_Y + 1.45, 'veranda-firebowl');
  }
  for (const bz of [20.1, 27.9]) {
    const sc = buildBrassObservationBinoculars(mats, Math.PI);
    sc.position.set(40.15, F1_Y, bz);
    eastWingGroup.add(sc);
    pushObstacleBox(`east_veranda_scope_${bz}`, 40.15, bz, 0.28, 0.28, F1_Y, F1_Y + 1.45, 'bar-binoculars');
  }

  // 东翼入口处低矮热带迎宾花池（紧贴外护栏内侧 z=16.18 / 31.82，留出 3.8m+ 宽阔 1F-东翼直通走廊！）
  for (const [px, pz, sd] of [
    [14.2, 16.18, 401],
    [14.2, 31.82, 402],
  ]) {
    const pl = createTropicalPlanter({ width: 1.85, depth: 0.78, height: 0.50, style: 'limestone', mats, includeBauhinia: true, seed: sd });
    pl.group.position.set(px, F1_Y, pz);
    eastWingGroup.add(pl.group);
    pushObstacleBox(`east_veranda_planter_${sd}`, px, pz, 0.94, 0.42, F1_Y, F1_Y + 1.25, 'veranda-planter');
  }

  group.add(eastWingGroup);

  // =========================================================================
  // 4. 全综合体动态呼吸动画（吊扇、亚麻垂幔、石雕火盆、香槟喷泉池水波、调酒师）
  // =========================================================================
  let simTime = 0;
  function update(dt = 0.016, elapsed = 0, nightMix = 0) {
    const step = Math.min(0.06, Math.max(0, Number(dt) || 0.016));
    simTime = Number.isFinite(Number(elapsed)) && elapsed > 0 ? elapsed : simTime + step;

    fountainWaterMat.setTime(simTime);
    if (Number.isFinite(Number(nightMix))) {
      fountainWaterMat.setNightMix(nightMix);
    }

    for (let i = 0; i < animatedFans.length; i++) {
      animatedFans[i].rotor.rotation.y = simTime * (1.55 + i * 0.14);
    }
    for (let i = 0; i < animatedCurtains.length; i++) {
      const c = animatedCurtains[i];
      c.pivot.rotation.z = Math.sin(simTime * 1.15 + c.phase) * 0.065;
      c.pivot.rotation.x = Math.cos(simTime * 0.85 + c.phase * 1.3) * 0.04;
    }
    for (let i = 0; i < animatedFireBowls.length; i++) {
      animatedFireBowls[i].update(simTime + i * 0.9);
    }
    if (bartender?.shakerPivot) {
      bartender.shakerPivot.rotation.x = Math.sin(simTime * 5.8) * 0.24;
      bartender.shakerPivot.rotation.z = Math.cos(simTime * 2.9) * 0.10;
    }
  }

  function setNightMix(nightMix = 0) {
    mats.setNightMix?.(nightMix);
    fountainWaterMat.setNightMix(nightMix);
  }

  function setClayMode(isClay = false) {
    mats.setClayMode?.(isClay);
    fountainWaterMat.setClayMode(Boolean(isClay));
  }

  function dispose() {
    curtainGeo.dispose();
    sashGeo.dispose();
    bridgeArchGeo.dispose();
    bridgeCanopyArchGeo.dispose();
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
    update,
    setNightMix,
    setClayMode,
    dispose,
  };
}
