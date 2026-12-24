import * as THREE from 'three';
import { sampleTerraces } from './SummitTerraces.js';
import {
  resolveMaanshanYufengDatums,
  createCollector,
  distToSegment2D,
  pushKarstRock,
} from './MaanshanYufengKit.js';
import {
  createAnimeToonMaterial,
  createAnimeMetalMaterial,
} from '../../../engine/ClayToonMaterials.js';

/**
 * 柳州双峰马鞍山自然喀斯特风景名山 + 全程可步登青石登山步梯（MaanshanScenicMountain.js）
 *
 * 严格遵循碰撞契约（collision-contract.md）与美术风格契约（art-style-contract.md）：
 * - 彻底摒弃旧秋名山沥青赛道、混凝土挡土墙与山顶停车场，重塑自然双峰马鞍剪影：
 *   * 西主峰 (-348, 1478) ~182.2m（严格位于悬挑玻璃台正南侧，烘托天际线而不遮北景）；
 *   * 东奇峰 (-202, 1468) ~181.2m（严格位于茶寮东南侧，双峰相望构成标志性马鞍轮廓）；
 *   * 中央宽阔自然马鞍台地 x in [-324, -234], z in [1422, 1462] 承托三阶山顶云端风景剧场；
 * - 270 度北向观景绝壁绝对净空：x in [-365, -210], z in [1340, 1423] 内山体、岩台、步梯护栏全部严格 <= 172.5m，
 *   向北自然陡降，100% 保证 178.6m 悬挑玻璃观景台远眺文惠桥、风情港音乐喷泉、柳江大桥与地王大厦零遮挡！
 * - 全程可步登 2.8m 宽青石登山步梯（北门广场 (-260, 1258) -> 正北半山六角亭平台 (-252, 1330) -> 山顶马鞍台 (-262, 1444, y=179.4m)），
 *   配有实心青石护墙基裙、暖棕青铜步梯护栏与昼夜联动埋地暖光踏步灯（0 动态光源）。
 * - 导出 `createMaanshanScenicMountain(datums, mapCtx, materialLib, geometryData)`，返回命名根组
 *   `MaanshanScenicMountainGroup` 与完整 `scenicMountainData`（`evalHullHeight`, `createSurfaceProvider`,
 *   `fireworkStageMeta`, `hikingWaypoints`）。
 */

// ---------------------------------------------------------------------------
// 0. 空间坐标、标高基准与登山步梯核心控制点（供森林净空与山顶剧场 100% 同步）
// ---------------------------------------------------------------------------

const HULL_MIN_X = -500;
const HULL_MAX_X = -40;
const HULL_MIN_Z = 1215;
const HULL_MAX_Z = 1615;

const WEST_PEAK = Object.freeze({ x: -348, z: 1478, y: 184.5 });
const EAST_PEAK = Object.freeze({ x: -202, z: 1468, y: 183.5 });

const GLASS_DECK = Object.freeze({ x: -290, z: 1424, r: 11.8, y: 178.6 });
const MID_PAVILION = Object.freeze({ x: -252, z: 1330, r: 5.2, targetFloorY: 79.6 });
const SUMMIT_STAIR_END = Object.freeze({ x: -262, z: 1444, y: 179.4 });

/** 马鞍山顶三阶云端风景剧场核心标高字典（供 summit-builder 与 experience-integrator 共享对齐） */
export const MAANSHAN_SUMMIT_ELEVATIONS = Object.freeze({
  westPeak: WEST_PEAK,
  eastPeak: EAST_PEAK,
  glassDeck: GLASS_DECK,
  tier1Y: 178.6,
  teaBarY: 178.8,
  stairSummitY: 179.4,
  tier2Steps: Object.freeze([
    Object.freeze({ zMin: 1445.5, zMax: 1451.0, y: 179.6 }),
    Object.freeze({ zMin: 1451.0, zMax: 1456.5, y: 180.4 }),
    Object.freeze({ zMin: 1456.5, zMax: 1462.5, y: 181.2 }),
  ]),
  saddlePlateauBounds: Object.freeze({ minX: -324, maxX: -234, minZ: 1422, maxZ: 1462 }),
  northClearanceBox: Object.freeze({ minX: -365, maxX: -210, minZ: 1340, maxZ: 1423, maxY: 172.5 }),
  midPavilionLanding: Object.freeze({ x: -257.5, y: 79.6, z: 1330.5 }),
  northGateStart: Object.freeze({ x: -260, y: 4.05, z: 1258 }),
});

/** 青石登山步梯折返控制点（2.8m 宽，紧贴自然绿坡折返，均匀柔和坡度 <= 25°，严避半山亭柱网、电梯塔与山顶茶寮） */
export const MAANSHAN_HIKING_WAYPOINTS = Object.freeze([
  Object.freeze({ id: 'north_gate_start', label: '马鞍山北门登山起点', x: -260.0, z: 1258.0, targetY: null }),
  Object.freeze({ id: 'north_gate_plaza_exit', label: '牌坊后青石迎宾阶', x: -260.0, z: 1266.0, targetY: 5.8 }),
  Object.freeze({ id: 'bauhinia_slope_east', label: '紫荆花坡东段', x: -242.0, z: 1277.5, targetY: 11.8 }),
  Object.freeze({ id: 'switchback_1', label: '一折听风台', x: -210.0, z: 1291.5, targetY: 27.6, isLanding: true }),
  Object.freeze({ id: 'lower_mid_west', label: '翠竹折阶西行', x: -240.0, z: 1306.5, targetY: 43.2 }),
  Object.freeze({ id: 'switchback_2', label: '二折望江台', x: -278.0, z: 1315.5, targetY: 57.5, isLanding: true }),
  Object.freeze({ id: 'mid_pavilion_approach', label: '半山亭西引道', x: -266.0, z: 1326.0, targetY: 71.0 }),
  Object.freeze({ id: 'mid_pavilion_west_turn', label: '半山亭前阶', x: -260.5, z: 1329.5, targetY: 76.8 }),
  Object.freeze({ id: 'mid_pavilion_landing', label: '半山六角亭平台', x: -257.5, z: 1330.5, targetY: 79.6, isLanding: true, pavilionBridge: true }),
  Object.freeze({ id: 'mid_pavilion_south_west', label: '半山亭西南折阶', x: -258.5, z: 1337.5, targetY: 83.2 }),
  Object.freeze({ id: 'mid_pavilion_exit', label: '亭南转折阶', x: -246.0, z: 1341.0, targetY: 88.6 }),
  Object.freeze({ id: 'east_ridge_climb', label: '东坡叠翠石阶', x: -220.0, z: 1348.5, targetY: 100.8 }),
  Object.freeze({ id: 'switchback_3', label: '三折松涛台', x: -190.0, z: 1357.0, targetY: 113.8, isLanding: true }),
  Object.freeze({ id: 'ne_pavilion_overlook', label: '东北坡崖廊', x: -214.0, z: 1378.5, targetY: 131.0 }),
  Object.freeze({ id: 'north_cliff_mid', label: '北崖青石云梯', x: -244.0, z: 1384.5, targetY: 141.5 }),
  Object.freeze({ id: 'switchback_4', label: '四折观澜台', x: -266.0, z: 1393.5, targetY: 149.2, isLanding: true }),
  Object.freeze({ id: 'upper_cliff_east', label: '高崖望城阶', x: -236.0, z: 1406.5, targetY: 159.4 }),
  Object.freeze({ id: 'switchback_5', label: '五折揽云台', x: -210.0, z: 1418.0, targetY: 166.6, isLanding: true }),
  Object.freeze({ id: 'saddle_shoulder_east', label: '东鞍登顶道', x: -222.0, z: 1434.0, targetY: 173.8 }),
  Object.freeze({ id: 'saddle_approach', label: '云端剧场东入口', x: -238.0, z: 1441.5, targetY: 178.5 }),
  Object.freeze({ id: 'summit_saddle_landing', label: '马鞍山顶马鞍平台', x: -262.0, z: 1444.0, targetY: 179.4, isLanding: true }),
]);

const STAIR_WIDTH = 2.8;
const STAIR_HALF_W = STAIR_WIDTH * 0.5;

/** 未来烟花秀与 19:30 全城亮灯舞台元数据 */
const FIREWORK_STAGE_META = Object.freeze({
  viewOrigin: Object.freeze({ x: -290, y: 180.4, z: 1420 }),
  clearBearingDeg: Object.freeze([-135, 135]),
  launchAnchors: Object.freeze([
    Object.freeze({ id: 'fengqing_river', name: '风情港江心主阵地', x: -440, y: -4.5, z: 560 }),
    Object.freeze({ id: 'wenhui_bay', name: '文惠桥柳江湾阵地', x: -90, y: -4.5, z: 590 }),
    Object.freeze({ id: 'yaobu_bend', name: '窑埠江湾远景阵地', x: 780, y: -4.5, z: 120 }),
  ]),
  cameraPresets: Object.freeze([
    Object.freeze({
      id: 'glass_deck_wide',
      name: '178.6m 绝壁玻璃台广角全景',
      pos: Object.freeze({ x: -290, y: 180.4, z: 1421.5 }),
      target: Object.freeze({ x: -280, y: 108, z: 580 }),
      fov: 62,
    }),
    Object.freeze({
      id: 'amphitheater_tier',
      name: '云端阶梯剧场俯瞰机位',
      pos: Object.freeze({ x: -274, y: 182.8, z: 1456 }),
      target: Object.freeze({ x: -275, y: 98, z: 560 }),
      fov: 56,
    }),
    Object.freeze({
      id: 'heart_frame_river',
      name: '爱在柳州双心框江景机位',
      pos: Object.freeze({ x: -271.5, y: 180.3, z: 1430.5 }),
      target: Object.freeze({ x: -305, y: 106, z: 580 }),
      fov: 52,
    }),
  ]),
});

// ---------------------------------------------------------------------------
// 1. 通用工具：DEM 采样、平滑插值与确定性哈希
// ---------------------------------------------------------------------------

function smoothstep(edge0, edge1, x) {
  if (edge1 === edge0) return x < edge0 ? 0 : 1;
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function sampleBaseDemHeight(datums, mapCtx, x, z) {
  if (mapCtx && typeof mapCtx.sampleHeight === 'function') {
    const y = mapCtx.sampleHeight(x, z);
    if (Number.isFinite(y)) return y;
  }
  if (mapCtx && typeof mapCtx.sampleGroundY === 'function') {
    const y = mapCtx.sampleGroundY(x, z);
    if (Number.isFinite(y)) return y;
  }
  if (mapCtx?.terrain && typeof mapCtx.terrain.getHeightAt === 'function') {
    const y = mapCtx.terrain.getHeightAt(x, z);
    if (Number.isFinite(y)) return y;
  }
  if (datums && typeof datums.sampleGround === 'function') {
    const y = datums.sampleGround(x, z);
    if (Number.isFinite(y)) return y;
  }
  return null;
}

function createSeededRand(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeToonMat(materialLib, color, opts = {}) {
  if (materialLib && typeof materialLib.createAnimeToonMaterial === 'function') {
    return materialLib.createAnimeToonMaterial(color, opts);
  }
  return createAnimeToonMaterial(color, opts);
}

function makeMetalMat(materialLib, color, opts = {}) {
  if (materialLib && typeof materialLib.createAnimeMetalMaterial === 'function') {
    return materialLib.createAnimeMetalMaterial(color, opts);
  }
  return createAnimeMetalMaterial(color, opts);
}

function getLibMat(materialLib, key, fallbackColor, fallbackOpts = {}) {
  if (materialLib && typeof materialLib.get === 'function') {
    const m = materialLib.get(key);
    if (m) return m;
  }
  return makeToonMat(materialLib, fallbackColor, fallbackOpts);
}

// ---------------------------------------------------------------------------
// 2. 青石登山步梯中心线采样与空间索引（北门 -> 半山亭 -> 山顶马鞍台）
// ---------------------------------------------------------------------------

function buildHikingStairwayData(startY) {
  const waypoints = MAANSHAN_HIKING_WAYPOINTS.map((wp, idx) => ({
    ...wp,
    y: idx === 0 ? startY : wp.targetY,
  }));

  // 逐段细分为 ~0.46m 步距站点，在折返拐点处做平滑圆角切弯，保留真实青石台阶与平缓折返平台
  const dense = [];
  let accumS = 0;

  for (let w = 0; w < waypoints.length - 1; w++) {
    const a = waypoints[w];
    const b = waypoints[w + 1];
    const segLen2D = Math.hypot(b.x - a.x, b.z - a.z);
    const steps = Math.max(4, Math.round(segLen2D / 0.46));

    // 在转折平台前后各留 0.9m 水平缓冲，让步梯转角处形成平整自然的石阶平台（杜绝过陡补偿跳变）
    const flatA = a.isLanding ? Math.min(0.08, 0.9 / Math.max(segLen2D, 1)) : 0;
    const flatB = b.isLanding ? Math.min(0.08, 0.9 / Math.max(segLen2D, 1)) : 0;

    for (let k = 0; k < steps; k++) {
      if (w > 0 && k === 0) continue;
      const u = k / steps;
      const x = a.x + (b.x - a.x) * u;
      const z = a.z + (b.z - a.z) * u;

      let yFrac;
      if (u <= flatA) yFrac = 0;
      else if (u >= 1 - flatB) yFrac = 1;
      else yFrac = (u - flatA) / Math.max(1e-4, 1 - flatA - flatB);

      const y = a.y + (b.y - a.y) * yFrac;
      if (dense.length > 0) {
        const prev = dense[dense.length - 1];
        accumS += Math.hypot(x - prev.x, z - prev.z);
      }

      const isFlatPlatform = u <= flatA || u >= 1 - flatB || (w === 0 && u < 0.35);
      dense.push({
        index: dense.length,
        x,
        y,
        z,
        s: accumS,
        halfWidth: w === 0 && u < 0.45 ? THREE.MathUtils.lerp(1.9, STAIR_HALF_W, u / 0.45) : STAIR_HALF_W,
        isLanding: isFlatPlatform,
        waypointIdx: w,
        tx: 0,
        tz: 1,
        rx: 1,
        rz: 0,
        yaw: 0,
      });
    }
  }

  // 追加终点站点 (-262, 1444, 179.4)
  const lastWp = waypoints[waypoints.length - 1];
  const prevEnd = dense[dense.length - 1];
  accumS += Math.hypot(lastWp.x - prevEnd.x, lastWp.z - prevEnd.z);
  dense.push({
    index: dense.length,
    x: lastWp.x,
    y: lastWp.y,
    z: lastWp.z,
    s: accumS,
    halfWidth: 1.9,
    isLanding: true,
    waypointIdx: waypoints.length - 1,
    tx: -1,
    tz: 0,
    rx: 0,
    rz: 1,
    yaw: -Math.PI * 0.5,
  });

  // 轻度平滑转角切向（仅水平平滑 2 帧窗口，消除折返尖角法线跳变，同时严格维持起点与终点准确坐标）
  const n = dense.length;
  const smX = new Float64Array(n);
  const smZ = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    if (i < 3 || i > n - 4) {
      smX[i] = dense[i].x;
      smZ[i] = dense[i].z;
    } else {
      let sx = 0;
      let sz = 0;
      let ws = 0;
      for (let d = -2; d <= 2; d++) {
        const w = 3 - Math.abs(d);
        sx += dense[i + d].x * w;
        sz += dense[i + d].z * w;
        ws += w;
      }
      smX[i] = sx / ws;
      smZ[i] = sz / ws;
    }
  }
  for (let i = 0; i < n; i++) {
    dense[i].x = smX[i];
    dense[i].z = smZ[i];
  }

  // 重新精确累加弧长并计算切向/右侧法向（满足 R x T = +Y）
  let sTotal = 0;
  for (let i = 0; i < n; i++) {
    if (i > 0) {
      sTotal += Math.hypot(dense[i].x - dense[i - 1].x, dense[i].z - dense[i - 1].z);
    }
    dense[i].s = sTotal;
  }
  for (let i = 0; i < n; i++) {
    const p0 = dense[Math.max(0, i - 1)];
    const p1 = dense[Math.min(n - 1, i + 1)];
    const dx = p1.x - p0.x;
    const dz = p1.z - p0.z;
    const len = Math.hypot(dx, dz) || 1;
    const tx = dx / len;
    const tz = dz / len;
    dense[i].tx = tx;
    dense[i].tz = tz;
    // 在 Three.js (+X 东, +Z 南, +Y 上) 下：右向 R = (-tz, tx) 满足 R × T = +Y
    dense[i].rx = -tz;
    dense[i].rz = tx;
    dense[i].yaw = Math.atan2(tx, tz);
  }

  // 构建空间栅格索引用于 O(1) 高度/走廊查询
  const CELL = 16;
  const grid = new Map();
  const keyOf = (cx, cz) => `${cx},${cz}`;

  for (let i = 0; i < n - 1; i++) {
    const a = dense[i];
    const b = dense[i + 1];
    const pad = Math.max(a.halfWidth, b.halfWidth) + 5.0;
    const minCx = Math.floor((Math.min(a.x, b.x) - pad) / CELL);
    const maxCx = Math.floor((Math.max(a.x, b.x) + pad) / CELL);
    const minCz = Math.floor((Math.min(a.z, b.z) - pad) / CELL);
    const maxCz = Math.floor((Math.max(a.z, b.z) + pad) / CELL);
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const k = keyOf(cx, cz);
        let arr = grid.get(k);
        if (!arr) {
          arr = [];
          grid.set(k, arr);
        }
        arr.push(i);
      }
    }
  }

  function queryNearestStair(x, z, refY = null, maxVertDiff = 14.0, extraWidth = 0.8) {
    const cx = Math.floor(x / CELL);
    const cz = Math.floor(z / CELL);
    const seen = new Set();
    let best = null;
    let bestScore = Infinity;

    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const arr = grid.get(keyOf(cx + dx, cz + dz));
        if (!arr) continue;
        for (let k = 0; k < arr.length; k++) {
          const idx = arr[k];
          if (seen.has(idx)) continue;
          seen.add(idx);

          const a = dense[idx];
          const b = dense[idx + 1];
          const abx = b.x - a.x;
          const abz = b.z - a.z;
          const abLenSq = abx * abx + abz * abz || 1;
          const t = THREE.MathUtils.clamp(((x - a.x) * abx + (z - a.z) * abz) / abLenSq, 0, 1);

          const px = a.x + abx * t;
          const py = a.y + (b.y - a.y) * t;
          const pz = a.z + abz * t;
          const hw = a.halfWidth + (b.halfWidth - a.halfWidth) * t;

          const ex = x - px;
          const ez = z - pz;
          const dist2D = Math.hypot(ex, ez);
          if (dist2D > hw + extraWidth) continue;

          const hasRef = refY !== null && Number.isFinite(refY);
          const vDiff = hasRef ? Math.abs(py - refY) : 0;
          if (hasRef && vDiff > maxVertDiff) continue;

          // 步梯全线无垂直重迭，以二维最近距 dist2D 为主（极微高差权重防同距抖动），杜绝爬阶滞后跳变！
          const score = dist2D + vDiff * 0.02;
          if (score < bestScore) {
            bestScore = score;
            const rx = a.rx + (b.rx - a.rx) * t;
            const rz = a.rz + (b.rz - a.rz) * t;
            const rLen = Math.hypot(rx, rz) || 1;
            const nrx = rx / rLen;
            const nrz = rz / rLen;
            const lat = ex * nrx + ez * nrz;
            best = {
              idx,
              t,
              px,
              py,
              pz,
              hw,
              dist2D,
              lat,
              rx: nrx,
              rz: nrz,
              s: a.s + (b.s - a.s) * t,
            };
          }
        }
      }
    }
    return best;
  }

  return {
    waypoints,
    stations: dense,
    totalLength: sTotal,
    queryNearestStair,
  };
}

// ---------------------------------------------------------------------------
// 3. 山顶三阶云端剧场标高查询 + 自然双峰喀斯特山体高度函数
// ---------------------------------------------------------------------------

/**
 * 评估山顶三阶云端风景剧场的可行走面标高（若点落在剧场/观景台/缆车换乘坪之外返回 null）。
 * 覆盖范围：x in [-326, -232], z in [1410, 1466]：
 * - Tier 1 悬挑玻璃观景台（(-290, 1424, R=12.1m)）、双心框、亮灯台、跨江缆车上站 (-318, 1422)、
 *   鱼峰索道 T5 (-324, 1432)：y = 178.6m
 * - 云顶茶寮露台（(-258, 1432)）：y = 178.8m（平缓 0.2m 抬阶）
 * - 登山步梯山顶落脚衔接带（z in [1441, 1445.5]）：178.6m 平顺过渡至 179.6m（经 (-262, 1444) 179.4m）
 * - Tier 2 阶梯剧场木石看台（z in [1445.5, 1462.5]）：三阶 179.6m -> 180.4m -> 181.2m
 */
function sampleSummitTheaterSurface(x, z, margin = 0) {
  // 1) 178.6m 半圆形悬挑玻璃观景台（向北凸至 z ≈ 1412）
  const dDeck = Math.hypot(x - GLASS_DECK.x, z - GLASS_DECK.z);
  if (dDeck <= GLASS_DECK.r + 0.35 + margin && z <= GLASS_DECK.z + 5.0 + margin) {
    return { y: 178.6, surfaceType: 'scenic_deck', surfaceName: '马鞍山 178.6m 悬挑玻璃观景台', zone: 'glass_deck' };
  }

  // 2) 西侧跨江缆车云端站 (x in [-322.5,-311.2], z in [1418.0,1428.0]) 与鱼峰索道 T5 换乘站 (x in [-327.6,-315.4], z in [1428.0,1436.8]) 平台
  if (
    x >= -322.5 - margin &&
    x <= -311.2 + margin &&
    z >= 1418.0 - margin &&
    z <= 1428.0 + margin
  ) {
    return { y: 178.6, surfaceType: 'scenic_deck', surfaceName: '马鞍山跨江缆车云端平台', zone: 'west_transfer' };
  }
  if (
    x >= -327.6 - margin &&
    x <= -315.4 + margin &&
    z >= 1428.0 - margin &&
    z <= 1436.8 + margin
  ) {
    return { y: 178.6, surfaceType: 'scenic_deck', surfaceName: '马鞍山鱼峰索道换乘平台', zone: 'west_transfer' };
  }

  // 2b) 东脊观景电梯上站厅、东云观景露台与东悬崖弧台 (cx=-238.5, cz=1430.6, yaw=0.18, y=178.6m)
  {
    const dxE = x - (-238.5);
    const dzE = z - 1430.6;
    const cosE = Math.cos(0.18);
    const sinE = Math.sin(0.18);
    const elx = dxE * cosE - dzE * sinE;
    const elz = dxE * sinE + dzE * cosE;
    const onEastPodium =
      elx >= -6.85 - margin &&
      elx <= 11.45 + margin &&
      elz >= -4.85 - margin &&
      elz <= 4.85 + margin;
    const onEastArc =
      elx >= 11.2 - margin &&
      Math.hypot(elx - 11.42, elz) <= 4.2 + 0.25 + margin;
    if (onEastPodium || onEastArc) {
      return {
        y: 178.6,
        surfaceType: 'scenic_deck',
        surfaceName: '马鞍山东脊观景电梯上站台',
        zone: 'east_summit',
      };
    }
  }

  // 3) 主山顶三阶马鞍观景剧场本体：x in [-326, -234], z in [1421.5, 1462.5]
  if (x >= -326 - margin && x <= -234 + margin && z >= 1421.5 - margin && z <= 1462.5 + margin) {
    // 东北部收角裁切，保证北缘东角不过度探入绝壁
    if (x > -246 + margin && z < 1426 - margin) {
      return null;
    }

    const theater = sampleTerraces(x,z);
    if (theater) return theater;

    // 茶室与露台的局部轴相对东偏转 0.16 弧度，临江侧木面比室内低 2cm。
    const dx = x + 258, dz = z - 1432;
    const u = dx * Math.cos(.16) - dz * Math.sin(.16);
    const v = dx * Math.sin(.16) + dz * Math.cos(.16);
    if (Math.abs(u) <= 5.78 && v >= -6.18 && v <= 4.38) {
      return { y:v < -1.6 ? 178.78 : 178.8, surfaceType:'scenic_deck', surfaceName:'马鞍山云顶茶寮观景台', zone:'tea_bar' };
    }
    if (Math.abs(u) < 6.46 && v >= -6.18 && v <= .19) {
      return { y:178.7, surfaceType:'scenic_deck', surfaceName:'马鞍山茶寮石阶', zone:'tea_bar' };
    }
    return { y:178.6, surfaceType:'scenic_deck', surfaceName:'马鞍山顶云端观景坪', zone:'tier1' };
  }

  return null;
}

/**
 * 计算 270 度北向观景绝壁净空天花板（x in [-365, -210], z in [1340, 1423] 严格 <= 172.0m 且向北自然陡降）。
 */
function evalNorthViewCeiling(x, z) {
  if (z >= 1426.0 || z < 1320.0 || x < -385.0 || x > -190.0) return Infinity;
  const xMask = smoothstep(-385.0, -365.0, x) * (1.0 - smoothstep(-210.0, -190.0, x));
  const zMask = smoothstep(1320.0, 1340.0, z) * (1.0 - smoothstep(1423.0, 1426.0, z));
  const mask = xMask * zMask;
  if (mask <= 1e-4) return Infinity;

  // 在 z = 1423 处严格压至 <= 171.8m，向北每米自然下倾 ~0.76m，使玻璃台悬挑下方与右前方彻底通透
  const dzNorth = Math.max(0, 1423.0 - z);
  const rawCeiling = 171.8 - Math.pow(dzNorth, 1.03) * 0.72;
  // 玻璃台正前方扇形悬崖进一步下凹至 <= 168.5m，突显绝壁凌空感
  const dDeck = Math.hypot(x - GLASS_DECK.x, z - GLASS_DECK.z);
  const deckDrop = dDeck < 16.5 ? (1.0 - smoothstep(10.5, 16.5, dDeck)) * 3.6 : 0;
  const strictCeil = rawCeiling - deckDrop;

  return THREE.MathUtils.lerp(195.0, strictCeil, mask);
}

/**
 * 1:1 复现 TerrainAndRiverLayer.js 的基底显示高程函数，用于保证 `evalHullHeight` 返回的永远是
 * 实际渲染可见表面高度 `Math.max(baseTerrainDisplayY, evalHullMeshY)`，彻底杜绝树木与岩石悬空/沉陷！
 */
function evalBaseTerrainDisplayY(vx, vz, demRaw, baseGroundY) {
  if (demRaw === null) return baseGroundY;
  if (demRaw <= 4.5) return demRaw;
  const r = Math.hypot((vx + 270) / 228, (vz - 1415) / 198);
  if (r >= 1.0) return demRaw;
  if (r <= 0.78) return 2.0;
  const t = (r - 0.78) / 0.22;
  const smooth = t * t * (3 - 2 * t);
  return 2.0 * (1 - smooth) + demRaw * smooth;
}

/**
 * 构建双峰马鞍山自然喀斯特山体高度评估器：
 * - `evalHullMeshY(x, z)`：生成自然圆润双峰马鞍山体（南/东后坡宽广舒展 38°~50° 无阴影深坑、无秃崖，
 *   步梯下方绿坡柔顺托举，北向 270° 视锥严格 <= 172m，平地 demRaw <= 4.2m 干净沉入原生街道下方）；
 * - `evalHullHeight(x, z)`：严格返回实际渲染可见地表高度 `Math.max(baseDisplayY, evalHullMeshY(x, z))`，
 *   保证全山树木、紫荆花树、山亭与岩体 100% 精准落地零浮空！
 */
function createMountainHeightEvaluators(stairData, baseGroundY, datums, mapCtx) {
  function evalNaturalMountainCore(vx, vz, demRaw) {
    // 1) 无 DEM 离线环境合成基底
    const dBroad = Math.hypot((vx - (-268)) / 192, (vz - 1438) / 172);
    const synthBase =
      baseGroundY +
      Math.max(0, 170.0 * Math.max(0, 1 - dBroad * 0.72) * Math.exp(-dBroad * dBroad * 0.48));

    let y = demRaw !== null ? demRaw : synthBase;
    const rEll = Math.hypot((vx + 270) / 228, (vz - 1415) / 198);

    // 2) 宽广圆润的南/东南/东后坡自然喀斯特山裙（彻底消除 65° 陡直秃崖与暗影深坑，营造饱满 36°~52° 绿林缓坡！）
    if (vz > 1410 || vx > -250) {
      const southMask = smoothstep(1410, 1468, vz);
      const eastMask = smoothstep(-255, -185, vx) * smoothstep(1335, 1405, vz);
      const rearMask = Math.max(southMask, eastMask) * (1.0 - smoothstep(0.84, 0.98, rEll));
      if (rearMask > 0.005) {
        // 宽阔钟形喀斯特山裙：从双峰圆润垂落至南/东山脚（z≈1605 / x≈-80），斜率柔和 38°~52°
        const dRearDome = Math.hypot((vx - (-266)) / 206, (vz - 1452) / 168);
        const rearBell = 178.0 * Math.pow(Math.max(0, 1.0 - Math.pow(dRearDome * 0.90, 1.38)), 1.35);
        const dEastShoulder = Math.hypot((vx - (-194)) / 138, (vz - 1456) / 136);
        const eastBell = 176.0 * Math.pow(Math.max(0, 1.0 - Math.pow(dEastShoulder * 0.92, 1.38)), 1.35);
        const rearTarget = Math.max(rearBell, eastBell);
        if (rearTarget > y) {
          y = THREE.MathUtils.lerp(y, rearTarget, rearMask * 0.94);
        }
      }
    }

    // 3) 极柔和的 360 度自然喀斯特微起伏（杜绝深沟阴影坑）
    const mountainMask = (1.0 - smoothstep(0.68, 0.92, rEll)) * smoothstep(10.0, 32.0, y);
    const relX = vx - (-270);
    const relZ = vz - 1448;
    const ang = Math.atan2(relZ, relX);
    const rad = Math.hypot(relX, relZ);
    const ridgeFolds =
      (Math.cos(ang * 5.0 - 0.6) * 2.1 + Math.sin(ang * 3.0 + 0.9) * 1.8) *
      smoothstep(38, 100, rad) *
      (1.0 - smoothstep(145, 205, rad));
    const karstMicro =
      (Math.sin(vx * 0.038 + vz * 0.027) * 1.4 + Math.cos(vx * 0.056 - vz * 0.048) * 1.0) *
      (1.0 - smoothstep(135, 205, rad));
    y += (ridgeFolds + karstMicro) * mountainMask;

    // 4) 标志性圆润双峰马鞍剪影：西主峰 (-348, 1478) ~184.5m + 东奇峰 (-202, 1468) ~183.5m
    // 严格位于 z >= 1455（玻璃观景台正南），远眺呈现挺拔优雅的双峰马鞍天际线且 100% 不遮北景！
    const dWest = Math.hypot((vx - WEST_PEAK.x) / 48, (vz - WEST_PEAK.z) / 40);
    const westW = Math.exp(-Math.pow(dWest, 1.7) * 1.2);
    if (westW > 0.01) {
      const westSculpt = WEST_PEAK.y + Math.sin(vx * 0.07 - vz * 0.06) * 0.55;
      y = Math.max(y, THREE.MathUtils.lerp(y, westSculpt, westW));
    }

    const dEast = Math.hypot((vx - EAST_PEAK.x) / 46, (vz - EAST_PEAK.z) / 38);
    const eastW = Math.exp(-Math.pow(dEast, 1.7) * 1.2);
    if (eastW > 0.01) {
      const eastSculpt = EAST_PEAK.y + Math.cos(vx * 0.07 + vz * 0.08) * 0.55;
      y = Math.max(y, THREE.MathUtils.lerp(y, eastSculpt, eastW));
    }

    // 5) 中央宽阔马鞍台地（x in [-324, -234], z in [1424, 1462]）：
    // 平稳托起三阶山顶云端风景剧场，台面下方预留 ~0.45~0.65m 净空，既零浮空又绝不穿刺铺装
    const dxSad = vx < -324 ? -324 - vx : vx > -234 ? vx - (-234) : 0;
    const dzSad = vz < 1424 ? 1424 - vz : vz > 1462 ? vz - 1462 : 0;
    const distSad = Math.hypot(dxSad, dzSad);
    if (distSad < 24.0) {
      const sadBlend = 1.0 - smoothstep(0.0, 24.0, distSad);
      let supportTarget = 178.0;
      if (vz > 1441.0) {
        const tTier = smoothstep(1441.0, 1461.0, vz);
        supportTarget = THREE.MathUtils.lerp(178.0, 180.5, tTier);
      }
      if (distSad < 2.0) {
        y = THREE.MathUtils.lerp(y, supportTarget, 0.96);
        y = Math.min(y, supportTarget + 0.08);
      } else {
        y = THREE.MathUtils.lerp(y, supportTarget, sadBlend * 0.82);
      }
    }

    // 5b) 东脊观景电梯上站厅与东云观景台基坪柔顺削平（x in [-248, -221], z in [1422, 1439] 严格 <= 177.15m，
    // 留足 1.45m 净空位于 178.6m 台面之下，彻底杜绝绿坡穿入东站厅墙体与露台！）
    const dxEastPad = vx < -248.0 ? -248.0 - vx : vx > -221.0 ? vx - (-221.0) : 0;
    const dzEastPad = vz < 1422.0 ? 1422.0 - vz : vz > 1439.0 ? vz - 1439.0 : 0;
    const distEastPad = Math.hypot(dxEastPad, dzEastPad);
    if (distEastPad < 9.0) {
      const eastPadMaxY = 177.15;
      if (distEastPad <= 0.001) {
        if (y > eastPadMaxY) y = eastPadMaxY;
      } else if (y > eastPadMaxY) {
        const tEastFeather = smoothstep(0.0, 9.0, distEastPad);
        const eastCapY = THREE.MathUtils.lerp(eastPadMaxY, y, tEastFeather);
        if (y > eastCapY) y = eastCapY;
      }
    }

    // 6) 半山六角亭 (-252, 1330) 温柔平缓台肩，确保半山亭台基与青石步梯平台严丝合缝
    const dMidPav = Math.hypot(vx - MID_PAVILION.x, vz - MID_PAVILION.z);
    if (dMidPav < 14.0) {
      const pavW = 1.0 - smoothstep(5.5, 14.0, dMidPav);
      y = THREE.MathUtils.lerp(y, MID_PAVILION.targetFloorY - 1.45, pavW * 0.9);
    }

    // 7) 与外围城市原生 DEM 在 rEll in [0.88, 0.98] 平顺融合（留足宽广后坡缓降空间！）
    if (demRaw !== null) {
      const rimBlend = smoothstep(0.88, 0.98, rEll);
      y = THREE.MathUtils.lerp(y, demRaw, rimBlend);
    }

    // 8) 登山青石步梯走廊柔顺托坡 + 防穿刺微雕：
    //    在步梯下方与外侧 14m 内柔顺托起翠绿山坡至距台阶仅 ~1.1m，彻底告别 7m 灰石高架桥观感，
    //    同时严守台阶正下方 y <= stairY - 0.72m 绝不穿刺踏步！
    const nearStair = stairData.queryNearestStair(vx, vz, null, 40.0, 12.5);
    if (nearStair) {
      const innerR = nearStair.hw + 1.55;
      const carveOuterR = nearStair.hw + 4.4;
      const bolsterOuterR = nearStair.hw + 12.0;
      const carvedMax = nearStair.py - 0.72;
      const bolsterTarget = nearStair.py - 1.15;

      if (nearStair.dist2D <= innerR) {
        if (y > carvedMax) y = carvedMax;
        if (y < bolsterTarget) y = THREE.MathUtils.lerp(y, bolsterTarget, 0.88);
      } else {
        if (nearStair.dist2D <= carveOuterR && y > carvedMax) {
          const tC = smoothstep(innerR, carveOuterR, nearStair.dist2D);
          y = THREE.MathUtils.lerp(carvedMax, y, tC);
        }
        if (nearStair.dist2D <= bolsterOuterR && y < bolsterTarget) {
          const tB = 1.0 - smoothstep(innerR, bolsterOuterR, nearStair.dist2D);
          y = THREE.MathUtils.lerp(y, bolsterTarget, tB * 0.82);
        }
      }
    }

    // 9) 硬性 270 度北向观景绝壁净空天花板（x in [-365, -210], z in [1340, 1423] 绝对 <= 172.0m！）
    const northCeil = evalNorthViewCeiling(vx, vz);
    if (northCeil < Infinity && y > northCeil) {
      y = northCeil;
    }

    return Math.min(186.0, y);
  }

  /**
   * 仅用于 Maanshan_KarstHull 网格顶点：
   * - 在山体本体 (demRaw > 6.5m) 严格保持高于原生地形且贴合雕塑轮廓；
   * - 仅在平地街道/广场 (demRaw <= 4.3m) 与椭圆最外缘 (rEll > 0.94) 干净沉入 TerrainSurfaceMesh 之下，杜绝接缝与闪面。
   */
  function evalHullMeshY(vx, vz) {
    const demRaw = sampleBaseDemHeight(datums, mapCtx, vx, vz);
    const coreY = evalNaturalMountainCore(vx, vz, demRaw);
    const rEll = Math.hypot((vx + 270) / 228, (vz - 1415) / 198);

    if (demRaw !== null) {
      const sinkY = demRaw - 1.55;
      let y = coreY;
      if (demRaw <= 4.3) {
        y = Math.min(y, sinkY);
      } else if (demRaw < 6.8) {
        const flatBlend = smoothstep(4.3, 6.8, demRaw);
        y = THREE.MathUtils.lerp(sinkY, y, flatBlend);
      }
      if (rEll > 0.94) {
        const outerSinkT = smoothstep(0.94, 1.04, rEll);
        y = THREE.MathUtils.lerp(y, sinkY, outerSinkT);
      }
      return Math.min(186.0, y);
    }

    if (coreY < baseGroundY + 3.5) {
      const t = smoothstep(baseGroundY, baseGroundY + 3.5, coreY);
      return THREE.MathUtils.lerp(baseGroundY - 1.55, coreY, t);
    }
    return Math.max(baseGroundY - 2.0, Math.min(186.0, coreY));
  }

  /**
   * 严格返回实际渲染可见地表高程 `Math.max(baseTerrainDisplayY, evalHullMeshY)`：
   * 供森林、紫荆花树、山亭、岩体与表面提供者使用，100% 保证零浮空、零陷地！
   */
  function evalHullHeight(vx, vz) {
    const demRaw = sampleBaseDemHeight(datums, mapCtx, vx, vz);
    const meshY = evalHullMeshY(vx, vz);
    const baseY = evalBaseTerrainDisplayY(vx, vz, demRaw, baseGroundY);
    return Math.max(baseY, meshY);
  }

  return { evalHullHeight, evalHullMeshY };
}

// ---------------------------------------------------------------------------
// 4. 构建自然双峰喀斯特山体网格（Maanshan_KarstHull — 专属翠绿赛璐璐自然山体材质，0 城砖地砖贴图！）
// ---------------------------------------------------------------------------

function buildScenicKarstHull(evalHullMeshY, materialLib) {
  const segX = 140;
  const segZ = 140;
  const width = HULL_MAX_X - HULL_MIN_X;
  const depth = HULL_MAX_Z - HULL_MIN_Z;
  const geo = new THREE.PlaneGeometry(width, depth, segX, segZ);
  geo.rotateX(-Math.PI * 0.5);
  geo.translate((HULL_MIN_X + HULL_MAX_X) * 0.5, 0, (HULL_MIN_Z + HULL_MAX_Z) * 0.5);

  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    pos.setY(i, evalHullMeshY(pos.getX(i), pos.getZ(i)));
  }
  geo.computeVertexNormals();

  // 专属亚热带喀斯特叠翠渐变 + 苔藓石灰岩层理顶点色（彻底告别城砖铺装纹理与米黄大金字塔！）
  const norm = geo.getAttribute('normal');
  const colors = new Float32Array(pos.count * 3);
  const cForestDeep = new THREE.Color(0x2e6639);
  const cForestMid = new THREE.Color(0x45854b);
  const cForestOlive = new THREE.Color(0x5c9a55);
  const cForestSun = new THREE.Color(0x70ad61);
  const cCliffMoss = new THREE.Color(0x758569);
  const cCliffWarm = new THREE.Color(0xb2ab99);
  const cCliffCool = new THREE.Color(0x90988b);
  const vegCol = new THREE.Color();
  const rockCol = new THREE.Color();
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const ny = THREE.MathUtils.clamp(norm.getY(i), 0.05, 1.0);
    const slope = Math.sqrt(Math.max(0, 1.0 - ny * ny)) / Math.max(0.14, ny);

    // 有机叠翠林地底色（与 ybForestDark / ybForestMid / fqFoliage 无缝融为一体）
    const macro1 = 0.5 + 0.5 * Math.sin(vx * 0.028 + vz * 0.024 + vy * 0.018);
    const macro2 = 0.5 + 0.5 * Math.cos(vx * 0.051 - vz * 0.044 + vy * 0.032);
    const vegMix = macro1 * 0.65 + macro2 * 0.35;
    if (vegMix < 0.45) {
      vegCol.copy(cForestDeep).lerp(cForestMid, vegMix / 0.45);
    } else if (vegMix < 0.80) {
      vegCol.copy(cForestMid).lerp(cForestOlive, (vegMix - 0.45) / 0.35);
    } else {
      vegCol.copy(cForestOlive).lerp(cForestSun, (vegMix - 0.80) / 0.20);
    }
    // 高海拔向阳山脊微添暖翠层次
    const sunLift = smoothstep(55.0, 175.0, vy) * 0.16;
    vegCol.lerp(cForestSun, sunLift);

    // 仅在真正陡峭崖壁 (slope > 1.20) 透出柔和层状苔藓石灰岩，绝不变成大片秃黄壁！
    const strata = 0.5 + 0.5 * Math.sin(vy * 0.26 + Math.sin(vx * 0.042 + vz * 0.035) * 1.5);
    rockCol.copy(cCliffCool).lerp(cCliffWarm, strata).lerp(cCliffMoss, 0.34);
    const rockMask = smoothstep(1.20, 2.15, slope) * 0.58 * smoothstep(14.0, 36.0, vy);

    tmp.copy(vegCol).lerp(rockCol, rockMask);
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();

  const hullMat = makeToonMat(materialLib, 0xffffff, {
    gradient: 'soft4',
    clayColor: 0xe6e1d7,
    rimStrength: 0.14,
  });
  hullMat.vertexColors = !(materialLib && materialLib.mode === 'clay');
  hullMat.needsUpdate = true;
  if (materialLib && typeof materialLib.onModeChange === 'function') {
    materialLib.onModeChange(() => {
      const nextVC = materialLib.mode !== 'clay';
      if (hullMat.vertexColors !== nextVC) {
        hullMat.vertexColors = nextVC;
        hullMat.needsUpdate = true;
      }
    });
  }

  const hullMesh = new THREE.Mesh(geo, hullMat);
  hullMesh.name = 'Maanshan_KarstHull';
  hullMesh.receiveShadow = true;
  hullMesh.castShadow = false;
  hullMesh.userData.walkable = false;
  hullMesh.userData.obstacle = true;
  return hullMesh;
}

// ---------------------------------------------------------------------------
// 5. 构建自然层状喀斯特石灰岩崖台群（Maanshan_KarstRocks）
// ---------------------------------------------------------------------------

function buildLayeredKarstCliffLedges(evalHullHeight, stairData, materialLib) {
  const rockCol = createCollector();
  const rand = createSeededRand(20260418);

  // 严格避让设施圆域
  const clearCircles = [
    { x: GLASS_DECK.x, z: GLASS_DECK.z, r: 16.5 },
    { x: -336, z: 1384, r: 14.5 }, // 绝壁玻璃电梯井
    { x: -388, z: 1298, r: 14.0 }, // 西麓电梯门楼
    { x: -260, z: 1255, r: 18.0 }, // 北门广场
    { x: -252, z: 1330, r: 11.5 }, // 正北半山亭
    { x: -205, z: 1365, r: 12.0 }, // 东北半山亭
    { x: -425, z: 1320, r: 11.0 }, // 西坡亭
    { x: -228, z: 1525, r: 11.0 }, // 南脊亭
    { x: -318, z: 1422, r: 13.5 }, // 跨江缆车上站
    { x: -324, z: 1432, r: 13.0 }, // 鱼峰索道 T5
    { x: -258, z: 1432, r: 13.0 }, // 云顶茶寮
    { x: -256, z: 1455, r: 11.5 }, // 凌云阁
    { x: -233, z: 1430, r: 15.0 }, // 东脊观景电梯上站厅与东云观景台
  ];

  function isClearForLedge(rx, rz, radius) {
    // 绝不侵入山顶三阶观景剧场本体
    if (rx >= -332 && rx <= -230 && rz >= 1416 && rz <= 1466) return false;
    // 严避所有设施与凉亭
    for (let i = 0; i < clearCircles.length; i++) {
      const c = clearCircles[i];
      if (Math.hypot(rx - c.x, rz - c.z) < c.r + radius * 0.6) return false;
    }
    // 严避登山步梯走廊（至少 5.5m 净空）
    const nearStair = stairData.queryNearestStair(rx, rz, null, 40.0, radius * 0.7 + 4.8);
    if (nearStair) return false;
    return true;
  }

  // 分区雕塑自然水平层理喀斯特岩台（告别旧版细尖灰牙签锥！）
  const ledgeClusters = [
    // 1) 西主峰峰冠与西南肩绝壁（严格位于 z >= 1456，绝不遮挡北景）
    { cx: -348, cz: 1478, rxSpread: 28, rzSpread: 22, count: 16, minY: 146, maxExposedH: 6.2, minZ: 1455, flatRange: [0.32, 0.54] },
    // 2) 东奇峰峰冠与东南肩绝壁（严格位于 z >= 1452，构成双峰马鞍剪影）
    { cx: -202, cz: 1468, rxSpread: 26, rzSpread: 22, count: 15, minY: 144, maxExposedH: 5.8, minZ: 1450, flatRange: [0.34, 0.56] },
    // 3) 北坡中段林间点睛喀斯特层状崖面（高度严格限制 yTop <= 158m，远观有苍劲崖壁，山顶零遮挡！）
    { cx: -278, cz: 1368, rxSpread: 68, rzSpread: 28, count: 22, minY: 68, maxExposedH: 5.2, maxTopY: 158.0, flatRange: [0.38, 0.62] },
    // 4) 绝壁电梯两侧嵌岩护崖岩台（左侧 (-356, 1392) 与右侧 (-314, 1396)）
    { cx: -358, cz: 1394, rxSpread: 18, rzSpread: 18, count: 9, minY: 75, maxExposedH: 5.4, maxTopY: 160.0, flatRange: [0.35, 0.55] },
    { cx: -314, cz: 1396, rxSpread: 14, rzSpread: 14, count: 7, minY: 90, maxExposedH: 4.8, maxTopY: 162.0, flatRange: [0.38, 0.58] },
    // 5) 南坡与东南/西南后山自然喀斯特阶状峭壁（丰富绿林海间的层状灰白岩韵，零秃壁！）
    { cx: -272, cz: 1524, rxSpread: 108, rzSpread: 44, count: 28, minY: 48, maxExposedH: 5.4, flatRange: [0.38, 0.62] },
    { cx: -162, cz: 1478, rxSpread: 44, rzSpread: 54, count: 16, minY: 50, maxExposedH: 5.2, maxTopY: 168.0, flatRange: [0.38, 0.60] },
    { cx: -150, cz: 1408, rxSpread: 34, rzSpread: 46, count: 12, minY: 52, maxExposedH: 5.0, maxTopY: 162.0, flatRange: [0.38, 0.60] },
    { cx: -396, cz: 1456, rxSpread: 34, rzSpread: 48, count: 12, minY: 58, maxExposedH: 5.2, maxTopY: 164.0, flatRange: [0.36, 0.58] },
  ];

  let placedCount = 0;
  let rockSeed = 8801;

  for (const cl of ledgeClusters) {
    let placed = 0;
    for (let attempt = 0; attempt < cl.count * 12 && placed < cl.count; attempt++) {
      const a = rand() * Math.PI * 2;
      const rad = Math.sqrt(rand());
      const rx = cl.cx + Math.cos(a) * cl.rxSpread * rad;
      const rz = cl.cz + Math.sin(a) * cl.rzSpread * rad;

      if (cl.minZ !== undefined && rz < cl.minZ) continue;
      if (rx < HULL_MIN_X + 24 || rx > HULL_MAX_X - 24 || rz < HULL_MIN_Z + 24 || rz > HULL_MAX_Z - 24) continue;

      const radX = 4.6 + rand() * 5.2;
      const radZ = 3.8 + rand() * 4.4;
      const maxR = Math.max(radX, radZ);
      if (!isClearForLedge(rx, rz, maxR)) continue;

      const groundY = evalHullHeight(rx, rz);
      if (!Number.isFinite(groundY) || groundY < cl.minY) continue;

      // 采样四周坡脚最低点，深插山体 -5.8m，100% 杜绝峭壁岩体悬空
      const yMinFoot = Math.min(
        groundY,
        evalHullHeight(rx + radX * 0.72, rz),
        evalHullHeight(rx - radX * 0.72, rz),
        evalHullHeight(rx, rz + radZ * 0.72),
        evalHullHeight(rx, rz - radZ * 0.72)
      );

      let exposedH = 2.6 + rand() * (cl.maxExposedH - 2.6);
      // 严守 270° 北向观景净空（x in [-375, -200], z in [1335, 1425] 岩顶绝不高于 171.5m！）
      const inNorthBox = rx >= -375 && rx <= -200 && rz >= 1335 && rz <= 1425;
      const ceilCap = inNorthBox
        ? Math.min(cl.maxTopY ?? 170.0, evalNorthViewCeiling(rx, rz) - 0.8, 170.5)
        : (cl.maxTopY ?? 186.5);

      const desiredTopY = Math.min(groundY + exposedH, ceilCap);
      if (desiredTopY <= groundY + 1.2) continue;

      const baseY = yMinFoot - 5.8;
      const totalH = desiredTopY - baseY;
      if (totalH < 5.0) continue;

      const flat = cl.flatRange[0] + rand() * (cl.flatRange[1] - cl.flatRange[0]);
      pushKarstRock(rockCol, rx, baseY, rz, radX, totalH, radZ, rockSeed++, {
        slices: 10,
        stacks: 6,
        jaggedness: 0.24 + rand() * 0.10,
        topFlatness: flat,
        strata: 0.18 + rand() * 0.05,
        lean: 0.06 + rand() * 0.08,
        yaw: rand() * Math.PI * 2,
      });
      placed++;
      placedCount++;
    }
  }

  const rockGeo = rockCol.toGeometry() || new THREE.BufferGeometry();
  const rockMat = getLibMat(materialLib, 'myKarstCliff', 0xc9bca4, {
    gradient: 'crisp3',
    clayColor: 0xdbd7cf,
    rimStrength: 0.18,
  });

  const rockMesh = new THREE.Mesh(rockGeo, rockMat);
  rockMesh.name = 'Maanshan_KarstRocks';
  rockMesh.castShadow = true;
  rockMesh.receiveShadow = true;
  rockMesh.userData.walkable = false;
  rockMesh.userData.obstacle = true;
  rockMesh.userData.rockCount = placedCount;
  return rockMesh;
}

// ---------------------------------------------------------------------------
// 6. 构建全程可步登青石登山步梯、石砌护坡挡墙、青铜栏杆与昼夜联动埋地踏步灯
// ---------------------------------------------------------------------------

function buildQingstoneHikingStairway(stairData, evalHullHeight, materialLib) {
  const { stations, totalLength } = stairData;
  const n = stations.length;

  const stairsCol = createCollector();
  const wallsCol = createCollector();
  const railingsCol = createCollector();
  const lightsCol = createCollector();

  // 末段伸入石坪底座。依次避开标高 179.4 的面砖和低 1.6 厘米的连坪，防止三层重面闪烁。
  const treadY = (p) => totalLength - p.s < 2.4 ? Math.min(p.y, SUMMIT_STAIR_END.y - 0.034) : p.y;

  // --- 6.1 实心青石台阶与观景折返平台（Maanshan_HikingStairs）---
  for (let i = 0; i < n - 1; i++) {
    const a = stations[i];
    const b = stations[i + 1];
    const hwA = a.halfWidth;
    const hwB = b.halfWidth;

    const aL = [a.x - a.rx * hwA, a.z - a.rz * hwA];
    const aR = [a.x + a.rx * hwA, a.z + a.rz * hwA];
    const bL = [b.x - b.rx * hwB, b.z - b.rz * hwB];
    const bR = [b.x + b.rx * hwB, b.z + b.rz * hwB];

    // 真实青石阶梯质感：每步水平踏面位于 stepTopY，前立面垂直接下级踏面，形成清晰立体石阶
    const isStep = !a.isLanding && Math.abs(b.y - a.y) > 0.03;
    const stepTopA = treadY(isStep ? b : a);
    const stepTopB = treadY(b);
    const slabBotA = Math.min(a.y, b.y) - 0.36;
    const slabBotB = Math.min(a.y, b.y) - 0.36;

    // 顶面踏板（严格 +Y 朝上 CCW 绕序：aL -> aR -> bR -> bL？验证：(R)×(T)=+Y => (aR-aL)×(bL-aL)=+Y => aL, aR, bR, bL！）
    // 验证：设 T=(0,0,1), R=(-1,0,0)。aL=(+1,0,0), aR=(-1,0,0), bL=(+1,0,1), bR=(-1,0,1)。
    // (aR-aL)=(-2,0,0), (bL-aL)=(0,0,1), cross = (-2,0,0)x(0,0,1) = (0, +2, 0) = +Y！
    const pAL = [aL[0], stepTopA, aL[1]];
    const pAR = [aR[0], stepTopA, aR[1]];
    const pBL = [bL[0], stepTopB, bL[1]];
    const pBR = [bR[0], stepTopB, bR[1]];
    stairsCol.pushQuad(pAL, pAR, pBR, pBL);

    // 踏步前立面踢脚（仅在台阶抬升时绘制，朝向 -T）
    if (isStep) {
      const rAL = [aL[0], a.y - 0.02, aL[1]];
      const rAR = [aR[0], a.y - 0.02, aR[1]];
      stairsCol.pushQuad(rAL, rAR, pAR, pAL);
    }

    // 踏板两侧石沿厚度封边
    const bAL = [aL[0], slabBotA, aL[1]];
    const bAR = [aR[0], slabBotA, aR[1]];
    const bBL = [bL[0], slabBotB, bL[1]];
    const bBR = [bR[0], slabBotB, bR[1]];
    stairsCol.pushQuad(bAL, pAL, pBL, bBL);
    stairsCol.pushQuad(pAR, bAR, bBR, pBR);
  }

  // 半山六角亭连通观景青石连坪（顶面微沉 1.6cm 避免与步梯踏面和亭台地坪共面闪面）
  const pavY = MID_PAVILION.targetFloorY;
  stairsCol.pushBox(-256.8, pavY - 0.176, 1330.2, 6.2, 0.32, 4.4, 0.08);
  wallsCol.pushBox(-256.8, pavY - 4.32, 1330.2, 6.6, 8.0, 4.8, 0.08);

  // 山顶步梯到达口青石收口连坪（收束于 Tier 2A 木台东侧外缘外且顶面微沉 1.6cm，彻底消除与阶梯木台共面 Z-fighting）
  stairsCol.pushBox(-261.8, SUMMIT_STAIR_END.y - 0.176, 1443.8, 4.6, 0.32, 3.6, 0.0);
  wallsCol.pushBox(-261.8, SUMMIT_STAIR_END.y - 4.22, 1443.8, 4.9, 7.8, 3.9, 0.0);

  // --- 6.2 石砌步梯两侧矮石坎与深埋护坡挡墙（Maanshan_ScenicWalls）---
  const curbW = 0.28;
  const curbH = 0.18;
  // 北侧石坎在登顶前 3.6 米开始收入平台，侧梯顶级下仍有连续的挡土墙。
  // 这里若与山道两侧一样抬高 18 厘米，侧梯横接时会在踏面上多出一道斜坎。
  const curbTop = (station, side) => {
    const remaining = totalLength - station.s;
    if (side === -1 || remaining >= 3.6) return station.y + curbH;
    return station.y + THREE.MathUtils.lerp(-0.21, curbH, smoothstep(2.5, 3.6, remaining));
  };

  for (const side of [-1, 1]) {
    for (let i = 0; i < n - 1; i++) {
      const a = stations[i];
      const b = stations[i + 1];

      // 起点前 3m 与半山亭衔接侧不封死入口
      const inPavBridgeGap =
        side === -1 && Math.hypot(a.x - (-257.5), a.z - 1330.5) < 3.4;
      if (inPavBridgeGap) continue;

      const latInA = side * (a.halfWidth + 0.01);
      const latOutA = side * (a.halfWidth + curbW);
      const latInB = side * (b.halfWidth + 0.01);
      const latOutB = side * (b.halfWidth + curbW);

      const inAX = a.x + a.rx * latInA;
      const inAZ = a.z + a.rz * latInA;
      const outAX = a.x + a.rx * latOutA;
      const outAZ = a.z + a.rz * latOutA;
      const inBX = b.x + b.rx * latInB;
      const inBZ = b.z + b.rz * latInB;
      const outBX = b.x + b.rx * latOutB;
      const outBZ = b.z + b.rz * latOutB;

      const topYA = curbTop(a, side);
      const topYB = curbTop(b, side);
      // 挡墙深度依坡度自适应：绿坡已柔顺托举至步梯下 ~1.1m，基裙紧凑深埋 3.8m 贴坡而不显高架墙
      const skirtDepth = a.s < 12.0 ? 1.5 : 3.8;
      const botYA = a.y - skirtDepth;
      const botYB = b.y - skirtDepth;

      // 矮石坎顶盖
      if (side === 1) {
        wallsCol.pushQuad([inAX, topYA, inAZ], [outAX, topYA, outAZ], [outBX, topYB, outBZ], [inBX, topYB, inBZ]);
        // 外侧石砌护坡立面（微向外收分 0.55m 呈天然梯形挡墙）
        const footAX = a.x + a.rx * (latOutA + 0.55);
        const footAZ = a.z + a.rz * (latOutA + 0.55);
        const footBX = b.x + b.rx * (latOutB + 0.55);
        const footBZ = b.z + b.rz * (latOutB + 0.55);
        wallsCol.pushQuad([outAX, topYA, outAZ], [footAX, botYA, footAZ], [footBX, botYB, footBZ], [outBX, topYB, outBZ]);
        // 内侧贴阶立面
        wallsCol.pushQuad([inAX, a.y - 0.4, inAZ], [inAX, topYA, inAZ], [inBX, topYB, inBZ], [inBX, b.y - 0.4, inBZ]);
      } else {
        wallsCol.pushQuad([outAX, topYA, outAZ], [inAX, topYA, inAZ], [inBX, topYB, inBZ], [outBX, topYB, outBZ]);
        const footAX = a.x + a.rx * (latOutA - 0.55);
        const footAZ = a.z + a.rz * (latOutA - 0.55);
        const footBX = b.x + b.rx * (latOutB - 0.55);
        const footBZ = b.z + b.rz * (latOutB - 0.55);
        wallsCol.pushQuad([footAX, botYA, footAZ], [outAX, topYA, outAZ], [outBX, topYB, outBZ], [footBX, botYB, footBZ]);
        wallsCol.pushQuad([inAX, topYA, inAZ], [inAX, a.y - 0.4, inAZ], [inBX, b.y - 0.4, inBZ], [inBX, topYB, inBZ]);
      }
    }
  }

  // 仅在阶梯剧场与凌云阁南缘及东南缘贴坡收口石砌护脚（裁剪西尾，杜绝无名灰墙横穿西侧绿坡！）
  const summitSupportWalls = [
    { ax: -294, az: 1462.2, bx: -242, bz: 1462.2, topY: 180.5 }, // 阶梯剧场与凌云阁南缘护脚
    { ax: -242, az: 1462.2, bx: -242, bz: 1448.0, topY: 179.8 }, // 凌云阁东缘短护脚（步梯口完全敞开）
  ];
  for (const w of summitSupportWalls) {
    const dx = w.bx - w.ax;
    const dz = w.bz - w.az;
    const len = Math.hypot(dx, dz) || 1;
    const yaw = Math.atan2(dx, dz);
    const mx = (w.ax + w.bx) * 0.5;
    const mz = (w.az + w.bz) * 0.5;
    const gMin = Math.min(evalHullHeight(w.ax, w.az), evalHullHeight(w.bx, w.bz), w.topY - 4.5);
    const h = Math.max(4.5, w.topY - (gMin - 3.5));
    wallsCol.pushBox(mx, w.topY - h * 0.5, mz, 1.15, h, len + 0.5, yaw);
  }

  // --- 6.3 暖棕石柱与青铜步梯护栏（Maanshan_HikingRailings, obstacle=true, isThinBarrier=true）---
  const railTopH = 1.00;
  const railMidH = 0.56;
  const railLatOffset = 0.14;
  const railStride = 3;

  for (const side of [-1, 1]) {
    let nextPostS = 4.0;
    let nextNewelS = 14.0;

    for (let i = 0; i < n - 1; i += railStride) {
      const j = Math.min(n - 1, i + railStride);
      const a = stations[i];
      const b = stations[j];

      // 两端开放入口（北门起口 5.5m 与山顶汇入口 5.5m）及半山亭西接驳口敞开，杜绝空气墙挡路
      if (a.s < 5.5 || b.s > totalLength - 5.5) continue;
      if (side === -1 && Math.hypot(a.x - (-257.5), a.z - 1330.5) < 3.8) continue;

      const latA = side * (a.halfWidth + railLatOffset);
      const latB = side * (b.halfWidth + railLatOffset);
      const ax = a.x + a.rx * latA;
      const az = a.z + a.rz * latA;
      const bx = b.x + b.rx * latB;
      const bz = b.z + b.rz * latB;

      // 连续厚实双横杆（顶扶手 + 中横档）
      railingsCol.pushStrut([ax, a.y + railTopH, az], [bx, b.y + railTopH, bz], 0.09, 0.075);
      railingsCol.pushStrut([ax, a.y + railMidH, az], [bx, b.y + railMidH, bz], 0.055, 0.05);

      // 每 2.5m 一根立柱，每 14m 一根加厚石铜景灯柱头
      if (a.s >= nextPostS) {
        nextPostS = a.s + 2.5;
        const isNewel = a.s >= nextNewelS || a.isLanding;
        if (a.s >= nextNewelS) nextNewelS = a.s + 14.0;

        if (isNewel) {
          railingsCol.pushBox(ax, a.y + 0.56, az, 0.22, 1.02, 0.22, a.yaw);
          railingsCol.pushBox(ax, a.y + 1.11, az, 0.28, 0.10, 0.28, a.yaw);
          // 柱头暖光小灯笼罩（发光体归入 Maanshan_StepLights）
          lightsCol.pushBox(ax, a.y + 1.24, az, 0.16, 0.16, 0.16, a.yaw);
        } else {
          railingsCol.pushBox(ax, a.y + 0.54, az, 0.085, 0.94, 0.085, a.yaw);
        }
      }
    }
  }

  // --- 6.4 埋地暖光踏步指引灯（Maanshan_StepLights，昼暗、暮暖、夜金，0 实时光源）---
  let nextLightS = 3.2;
  let lightToggle = 0;
  for (let i = 1; i < n - 1; i++) {
    const st = stations[i];
    if (st.s < nextLightS) continue;
    nextLightS = st.s + 3.6;
    const side = (lightToggle++ & 1) === 0 ? 1 : -1;
    const lat = side * (st.halfWidth - 0.02);
    const lx = st.x + st.rx * lat;
    const lz = st.z + st.rz * lat;
    lightsCol.pushBox(lx, st.y + 0.12, lz, 0.07, 0.08, 0.34, st.yaw);
  }

  // --- 6.5 生成 4 个干净命名网格与统一赛璐璐材质 ---
  const stairsGeo = stairsCol.toGeometry() || new THREE.BufferGeometry();
  const stairsMat = makeToonMat(materialLib, 0xa8b0ae, {
    gradient: 'crisp3',
    clayColor: 0xe6e1d7,
    rimStrength: 0.14,
  });
  const stairsMesh = new THREE.Mesh(stairsGeo, stairsMat);
  stairsMesh.name = 'Maanshan_HikingStairs';
  stairsMesh.castShadow = false;
  stairsMesh.receiveShadow = true;
  stairsMesh.userData.walkable = true;
  stairsMesh.userData.obstacle = false;

  const wallsGeo = wallsCol.toGeometry() || new THREE.BufferGeometry();
  const wallsMat = getLibMat(materialLib, 'dmMingBrick', 0x98948b, {
    gradient: 'crisp3',
    clayColor: 0xd4cfc6,
    rimStrength: 0.12,
  });
  const wallsMesh = new THREE.Mesh(wallsGeo, wallsMat);
  wallsMesh.name = 'Maanshan_ScenicWalls';
  wallsMesh.castShadow = true;
  wallsMesh.receiveShadow = true;
  wallsMesh.userData.walkable = false;
  wallsMesh.userData.obstacle = true;

  const railingsGeo = railingsCol.toGeometry() || new THREE.BufferGeometry();
  const railingsMat = makeMetalMat(materialLib, 0x52483e, {
    roughness: 0.36,
    clayColor: 0xc2bcb2,
  });
  const railingsMesh = new THREE.Mesh(railingsGeo, railingsMat);
  railingsMesh.name = 'Maanshan_HikingRailings';
  railingsMesh.castShadow = true;
  railingsMesh.receiveShadow = true;
  railingsMesh.userData.walkable = false;
  railingsMesh.userData.obstacle = true;
  railingsMesh.userData.isThinBarrier = true;

  const lightsGeo = lightsCol.toGeometry() || new THREE.BufferGeometry();
  const stepLightMat = makeToonMat(materialLib, 0xffebb8, {
    gradient: 'crisp3',
    emissive: 0xffb848,
    emissiveIntensity: 0.08,
    nightEmissiveIntensity: 1.95,
    clayColor: 0xebe6dc,
    rimStrength: 0.08,
  });
  const stepLightsMesh = new THREE.Mesh(lightsGeo, stepLightMat);
  stepLightsMesh.name = 'Maanshan_StepLights';
  stepLightsMesh.castShadow = false;
  stepLightsMesh.receiveShadow = false;
  stepLightsMesh.userData.walkable = false;
  stepLightsMesh.userData.obstacle = false;
  stepLightsMesh.userData.skipAnimeOutline = true;

  return {
    stairsMesh,
    wallsMesh,
    railingsMesh,
    stepLightsMesh,
    stepLightMat,
  };
}

// ---------------------------------------------------------------------------
// 7. 自定义可行走地表与栏杆防坠提供者（WorldCollision 契约 100% 兼容）
// ---------------------------------------------------------------------------

function buildScenicSurfaceProviderFactory(stairData, evalHullHeight) {
  const { totalLength, queryNearestStair } = stairData;

  function createSurfaceProvider() {
    return {
      sampleSurface(x, z, refY = null, opts = null) {
        void opts;
        const hasRef = refY !== null && Number.isFinite(refY);

        // 先检测步梯（当玩家处于登山步梯上时平滑跟阶，避免临近平台或剧场时高差突跳）
        const stairHit = queryNearestStair(x, z, refY, hasRef ? 5.5 : 14.0, 0.95);

        // 1) 山顶三阶云端剧场与悬挑玻璃观景台（x in [-326, -232], z in [1410, 1466]）
        if (!hasRef || Math.abs(refY - 179.4) <= 10.0) {
          const summitHit = sampleSummitTheaterSurface(x, z, 0.45);
          if (summitHit) {
            // 东侧登山道的石板有自己的折线坡度。离开踏步范围再交给看台或茶寮。
            const preferStair = stairHit && summitHit.zone !== 'stone_steps' && (
              (summitHit.zone==='approach' && stairHit.dist2D < stairHit.hw+.08) ||
              (hasRef && Math.abs(stairHit.py-refY)<Math.abs(summitHit.y-refY) &&
                Math.abs(summitHit.y-refY)>.35)
            );
            if (!preferStair && (!hasRef || Math.abs(summitHit.y - refY) <= 6.0)) {
              return {
                y: summitHit.y,
                surfaceType: summitHit.surfaceType,
                surfaceName: summitHit.surfaceName,
                overrideWater: false,
                forceOverride: true,
              };
            }
          }
        }

        // 2) 半山六角亭平台与青石连坪（(-252, 1330) 及西连坪 (-256.8..-251.5, 1328.8..1331.8)）
        if (!hasRef || Math.abs(refY - MID_PAVILION.targetFloorY) <= 5.0) {
          const dPav = Math.hypot(x - MID_PAVILION.x, z - MID_PAVILION.z);
          const inBridge = x >= -256.8 && x <= -251.5 && z >= 1328.8 && z <= 1331.8;
          if (dPav <= MID_PAVILION.r + 0.3 || inBridge) {
            const preferStair =
              stairHit &&
              hasRef &&
              Math.abs(stairHit.py - refY) < Math.abs(MID_PAVILION.targetFloorY - refY) &&
              Math.abs(MID_PAVILION.targetFloorY - refY) > 0.35;
            if (!preferStair) {
              return {
                y: MID_PAVILION.targetFloorY,
                surfaceType: 'scenic_deck',
                surfaceName: '马鞍山正北半山六角亭平台',
                overrideWater: false,
                forceOverride: true,
              };
            }
          }
        }

        // 3) 全程可步登青石登山步梯
        if (stairHit) {
          return {
            y: stairHit.py,
            surfaceType: 'stone_stair',
            surfaceName: '马鞍山青石登山步梯',
            overrideWater: false,
            forceOverride: true,
          };
        }

        // 4) 马鞍山自然坡面（供远坡行走或低坡兜底采样，高差满足时接管）
        if (x >= HULL_MIN_X + 10 && x <= HULL_MAX_X - 10 && z >= HULL_MIN_Z + 10 && z <= HULL_MAX_Z - 10) {
          const hullY = evalHullHeight(x, z);
          if (Number.isFinite(hullY) && hullY >= 12.0 && (!hasRef || Math.abs(hullY - refY) <= 3.5)) {
            return {
              y: hullY,
              surfaceType: 'terrain',
              surfaceName: '马鞍山喀斯特山坡',
              overrideWater: false,
              forceOverride: false,
            };
          }
        }

        return null;
      },

      resolveHorizontal(x, refY, z, radius = 0.5, isVehicle = false) {
        const r = Math.max(0.32, Number(radius) || 0.5);
        const margin = isVehicle ? r + 0.25 : r + 0.14;

        // 1) 山顶三阶云端风景剧场外崖护栏柔性收束（保留东侧步梯汇入口与西侧双缆车登车坪完全敞开）
        if (Number.isFinite(refY) && Math.abs(refY - 179.4) <= 5.5) {
          // 若位于合法剧场内（含玻璃台、缆车平台与步梯口），直接放行
          const insideSafe = sampleSummitTheaterSurface(x, z, -margin);
          if (insideSafe) return null;

          // 步梯口衔接带完全敞开，零空气墙
          const inStairMouth = x >= -266.0 && x <= -236.0 && z >= 1437.0 && z <= 1448.0;
          if (inStairMouth) return null;

          // 检查是否贴近玻璃台外弧（R = 11.8m）
          const dDeck = Math.hypot(x - GLASS_DECK.x, z - GLASS_DECK.z);
          if (z < GLASS_DECK.z + 1.0 && dDeck > GLASS_DECK.r - margin && dDeck < GLASS_DECK.r + 3.2) {
            const safeR = Math.max(1.0, GLASS_DECK.r - margin);
            const nx = (GLASS_DECK.x - x) / (dDeck || 1);
            const nz = (GLASS_DECK.z - z) / (dDeck || 1);
            return {
              x: GLASS_DECK.x - nx * safeR,
              z: GLASS_DECK.z - nz * safeR,
              blocked: true,
              hitGuardrail: true,
              normalX: nx,
              normalZ: nz,
              guardrailNormalX: nx,
              guardrailNormalZ: nz,
            };
          }

          // 检查是否贴近东脊观景电梯上站台与东悬崖弧台外缘护栏 (cx=-238.5, cz=1430.6, yaw=0.18, y=178.6m)
          if (Math.abs(refY - 178.6) <= 2.2) {
            const dxE = x - (-238.5);
            const dzE = z - 1430.6;
            const cosE = Math.cos(0.18);
            const sinE = Math.sin(0.18);
            const elx = dxE * cosE - dzE * sinE;
            const elz = dxE * sinE + dzE * cosE;
            if (elx >= -6.6 && elx <= 17.4 && Math.abs(elz) <= 6.2) {
              let clx = elx;
              let clz = elz;
              let lnx = 0;
              let lnz = 0;
              let eBlocked = false;
              const maxElz = 4.55 - margin;
              if (elx <= 11.42) {
                if (clz < -maxElz) {
                  clz = -maxElz;
                  lnz = 1;
                  eBlocked = true;
                } else if (clz > maxElz) {
                  clz = maxElz;
                  lnz = -1;
                  eBlocked = true;
                }
              } else {
                const arx = elx - 11.42;
                const arz = elz;
                const aDist = Math.hypot(arx, arz);
                const maxArcR = Math.max(1.0, 4.10 - margin);
                if (aDist > maxArcR) {
                  clx = 11.42 + (arx / (aDist || 1)) * maxArcR;
                  clz = (arz / (aDist || 1)) * maxArcR;
                  lnx = -arx / (aDist || 1);
                  lnz = -arz / (aDist || 1);
                  eBlocked = true;
                }
              }
              if (eBlocked) {
                const wx = -238.5 + clx * cosE + clz * sinE;
                const wz = 1430.6 - clx * sinE + clz * cosE;
                const wnx = lnx * cosE + lnz * sinE;
                const wnz = -lnx * sinE + lnz * cosE;
                const wnl = Math.hypot(wnx, wnz) || 1;
                return {
                  x: wx,
                  z: wz,
                  blocked: true,
                  hitGuardrail: true,
                  normalX: wnx / wnl,
                  normalZ: wnz / wnl,
                  guardrailNormalX: wnx / wnl,
                  guardrailNormalZ: wnz / wnl,
                };
              }
            }
          }

          // 检查是否贴近马鞍剧场外缘护栏（x in [-330, -230], z in [1418, 1466]）
          if (x >= -330.0 && x <= -230.0 && z >= 1418.0 && z <= 1466.5) {
            let cx = x;
            let cz = z;
            let nx = 0;
            let nz = 0;
            let blocked = false;

            const minX = -326.0 + margin;
            const maxX = -234.0 - margin;
            const minZ = 1421.8 + margin;
            const maxZ = 1462.2 - margin;

            // 北缘与西缘避开悬挑玻璃台弧口、跨江缆车上站及鱼峰 T5 登车站台开口，东缘留出通往东脊电梯上站台连廊
            const inGlassOpening = Math.abs(x - GLASS_DECK.x) < GLASS_DECK.r - 0.6;
            const inCrossOpening = x >= -328.0 && x <= -311.0 && z >= 1417.5 && z <= 1437.2;
            const inEastHallOpening = z >= 1425.0 && z <= 1437.5;

            if (cx < minX && !inCrossOpening) {
              cx = minX;
              nx = 1;
              blocked = true;
            } else if (cx > maxX && !inEastHallOpening) {
              cx = maxX;
              nx = -1;
              blocked = true;
            }
            if (cz < minZ && !inGlassOpening && !inCrossOpening) {
              cz = minZ;
              nz = 1;
              blocked = true;
            } else if (cz > maxZ) {
              cz = maxZ;
              nz = -1;
              blocked = true;
            }

            if (blocked) {
              const nl = Math.hypot(nx, nz) || 1;
              return {
                x: cx,
                z: cz,
                blocked: true,
                hitGuardrail: true,
                normalX: nx / nl,
                normalZ: nz / nl,
                guardrailNormalX: nx / nl,
                guardrailNormalZ: nz / nl,
              };
            }
          }
        }

        // 2) 青石登山步梯两侧青铜护栏柔性收束（起点、半山亭西接驳口、山顶汇入口完全敞开）
        if (Number.isFinite(refY)) {
          const hit = queryNearestStair(x, z, refY, 3.2, 2.6);
          if (hit && hit.s >= 6.0 && hit.s <= totalLength - 6.0) {
            const nearMidPav = Math.hypot(x - (-257.5), z - 1330.5) < 4.0 && hit.lat < 0;
            if (!nearMidPav) {
              const maxLat = Math.max(0.75, hit.hw - margin);
              if (Math.abs(hit.lat) > maxLat) {
                const sign = hit.lat >= 0 ? 1 : -1;
                const clampedLat = sign * maxLat;
                const nx = -sign * hit.rx;
                const nz = -sign * hit.rz;
                return {
                  x: hit.px + hit.rx * clampedLat,
                  z: hit.pz + hit.rz * clampedLat,
                  blocked: true,
                  hitGuardrail: true,
                  normalX: nx,
                  normalZ: nz,
                  guardrailNormalX: nx,
                  guardrailNormalZ: nz,
                };
              }
            }
          }
        }

        return null;
      },
    };
  }

  return createSurfaceProvider;
}

// ---------------------------------------------------------------------------
// 8. 主入口导出：createMaanshanScenicMountain
// ---------------------------------------------------------------------------

/**
 * 构建柳州双峰马鞍山自然喀斯特风景名山与全程可步登青石登山步梯。
 * @param {object | null} [datums] resolveMaanshanYufengDatums 返回的共享基准字典
 * @param {object | null} [mapCtx] createMapContext 返回值
 * @param {object | null} [materialLib] ClayToonMaterialLibrary 实例
 * @param {object | null} [geometryData] geometry.json 解析对象
 * @returns {THREE.Group} MaanshanScenicMountainGroup
 */
export function createMaanshanScenicMountain(datums = null, mapCtx = null, materialLib = null, geometryData = null) {
  const resolvedDatums = datums || (mapCtx ? resolveMaanshanYufengDatums(geometryData, mapCtx) : null);

  // 北门广场入口标高与 MaanshanSummitAndElevator.js 严格对齐（>= 4.0m）
  const sampledNorthGate = sampleBaseDemHeight(resolvedDatums, mapCtx, -260.0, 1258.0);
  const baseGroundY = Number.isFinite(sampledNorthGate) ? sampledNorthGate : 3.65;
  const stairStartY = Math.max(4.02, baseGroundY + 0.12);

  const stairData = buildHikingStairwayData(stairStartY);
  const { evalHullHeight, evalHullMeshY } = createMountainHeightEvaluators(
    stairData,
    baseGroundY,
    resolvedDatums,
    mapCtx
  );

  const rootGroup = new THREE.Group();
  rootGroup.name = 'MaanshanScenicMountainGroup';

  const subGroup = new THREE.Group();
  subGroup.name = 'MaanshanScenicMountain';

  const hullMesh = buildScenicKarstHull(evalHullMeshY, materialLib);
  const rockMesh = buildLayeredKarstCliffLedges(evalHullHeight, stairData, materialLib);
  const {
    stairsMesh,
    wallsMesh,
    railingsMesh,
    stepLightsMesh,
    stepLightMat,
  } = buildQingstoneHikingStairway(stairData, evalHullHeight, materialLib);

  subGroup.add(
    hullMesh,
    rockMesh,
    stairsMesh,
    railingsMesh,
    wallsMesh,
    stepLightsMesh
  );
  rootGroup.add(subGroup);

  function setTimeOfDay(tod) {
    if (materialLib && materialLib.mode === 'clay') {
      stepLightMat.emissiveIntensity = 0.0;
      return;
    }
    let nf = 0.0;
    if (typeof tod === 'string') {
      const k = tod.toLowerCase();
      if (k === 'night' || k === 'midnight') nf = 1.0;
      else if (k === 'sunset' || k === 'dusk' || k === 'evening') nf = 0.58;
      else if (k === 'dawn' || k === 'sunrise') nf = 0.36;
    } else if (typeof tod === 'number' && Number.isFinite(tod)) {
      if (tod >= 0 && tod <= 1) nf = tod;
      else {
        const h = ((tod % 24) + 24) % 24;
        if (h >= 19.3 || h <= 5.5) nf = 1.0;
        else if (h > 17.5) nf = (h - 17.5) / 1.8;
        else if (h < 7.2) nf = 1.0 - (h - 5.5) / 1.7;
      }
    } else if (tod && typeof tod === 'object') {
      if (Number.isFinite(tod.nightFactor)) nf = THREE.MathUtils.clamp(tod.nightFactor, 0, 1);
      else if (Number.isFinite(tod.hour)) return setTimeOfDay(tod.hour);
      else if (typeof tod.preset === 'string') return setTimeOfDay(tod.preset);
    }
    // 白天微弱金属光泽 (0.06)，黄昏暖金亮起 (1.15)，夜晚星河金阶 (1.95)
    stepLightMat.emissiveIntensity = 0.06 + nf * 1.89;
  }

  const createSurfaceProvider = buildScenicSurfaceProviderFactory(stairData, evalHullHeight);

  const hikingWaypoints = stairData.waypoints.map((wp) =>
    Object.freeze({
      id: wp.id,
      label: wp.label,
      x: wp.x,
      y: wp.y,
      z: wp.z,
      isLanding: Boolean(wp.isLanding),
    })
  );

  const scenicMountainData = {
    evalHullHeight,
    createSurfaceProvider,
    fireworkStageMeta: FIREWORK_STAGE_META,
    hikingWaypoints,
    hikingTotalLength: stairData.totalLength,
    summitElevations: MAANSHAN_SUMMIT_ELEVATIONS,
    setTimeOfDay,
  };

  subGroup.userData.scenicMountainData = scenicMountainData;
  subGroup.userData.setTimeOfDay = setTimeOfDay;
  rootGroup.userData.scenicMountainData = scenicMountainData;
  rootGroup.userData.setTimeOfDay = setTimeOfDay;

  return rootGroup;
}
