import * as THREE from 'three';
import { bayviewPlanting } from '../transit/BayviewAccess.js';
import { nearApproach } from '../layers/ApproachClearance.js';
import { createLiujiangRiversidePlanting } from './LiujiangRiversidePlanting.js';
import {
  PLINTH_BOUNDS,
  clipPolygonToRect,
  isInsidePlinth,
  pointInRing,
} from '../MapBounds.js';
import { isInsideLandmarkExclusion } from '../LandmarkExclusions.js';
import { clampRoadWidth, distPointToSegment } from '../layers/RoadNetworkLayer.js';
import {
  createUrbanCollisionGuard,
  isInsideShowcaseStreetExclusion,
  getSharedBotanicalTextures,
  onBotanicalTexturesReady,
  applyFoliageWindAndNormalSoftening,
  updateBotanicalWind,
  setBotanicalTimeOfDay,
  buildTaperedBarkTube,
  buildCurvedFoliageCard,
  mergeBotanicalGeos,
} from '../urban/UrbanDistrictKit.js';

/**
 * 阶段 5 — 柳州全城洋紫荆花海动态系统（BauhiniaBlossomLayer）
 * - A. 全城洋紫荆花海景观行道树与滨江花带（BauhiniaBlossomGroves）：
 *      弯曲深褐树干 + 三层粉/樱红/洋红花冠（#f48ab8 / #f9b4d0 / #e06299）+ 树下落瓣花毯，
 *      沿柳州真实洋紫荆大道（滨江东/西路、文惠路、广场路、潭中东路、弯塘路、东堤路、柳江路、
 *      桂中大道、文昌路、学院路、荣军路、飞鹅路、跃进路、解放北/南路等）及柳侯公园与内湖岸线布设，
 *      100% 通过 createUrbanCollisionGuard.isClearForProp(x, z, 2.2) 严格防碰撞校验。
 * - B. 动态洋紫荆花瓣飘落粒子系统（BauhiniaFallingPetals）：
 *      1,800 枚 3D 弧面菱形洋紫荆花瓣 InstancedMesh，以 focusPos 为中心在 420m × 110m × 420m
 *      无缝环绕风场中随春风飘舞翻飞，支持飞往全城任意地点持续可见且 60 FPS 零 GC 分配。
 * - C. 白膜 ↔ 宫崎骏三渲二双模式自动同步：
 *      三渲二下粉红花海盛放并飘落花瓣；纯白膜下自动隐藏落瓣与花毯，花冠切换为纯净建筑暖石白灰 #e4dfe3。
 */

const PRIMARY_BAUHINIA_CORRIDORS = [
  '滨江东路',
  '滨江西路',
  '文惠路',
  '广场路',
  '潭中东路',
  '弯塘路',
  '东堤路',
  '柳江路',
  '桂中大道',
  '文昌路',
  '学院路',
  '荣军路',
  '飞鹅路',
  '跃进路',
  '解放北路',
  '解放南路',
];

const SECONDARY_BAUHINIA_CORRIDORS = [
  '潭中西路',
  '西堤路',
  '沿江路',
  '三中路',
  '龙城路',
  '雅儒路',
  '东环大道',
  '屏山大道',
  '白沙路',
  '城站路',
  '八一路',
  '高新一路',
  '高新二路',
  '高新三路',
  '高新南路',
  '蟠龙路',
  '体育路',
  '中山西路',
  '中山东路',
  '北站路',
  '桂柳路',
  '海关路',
];

const PARK_BLOSSOM_KEYWORDS = [
  '柳侯',
  '东堤',
  '江滨',
  '南段',
  '瑞安',
  '河东',
  '天山',
  '马鹿山',
  '柳韵',
];

const TARGET_MIN_TREES = 1950;
const TARGET_MAX_TREES = 2320;
const PETAL_COUNT = 1800;

const WIND_BOX_W = 420;
const WIND_BOX_H = 110;
const WIND_BOX_D = 420;

const PALETTE = {
  toon: {
    trunk: 0xffffff,
    trunkFallback: 0x7e634e,
    canopyMid: 0xffffff,
    canopyMidFallback: 0xf9b4d6,
    canopyBlush: 0xffffff,
    canopyBlushFallback: 0xffe6f3,
    canopyMagenta: 0xffffff,
    canopyMagentaFallback: 0xf09cc8,
    fallenCarpet: 0xffd2e6,
  },
  clay: {
    trunk: 0xc9c1b5,
    trunkFallback: 0xc7bfb2,
    canopyMid: 0xe7e2e4,
    canopyMidFallback: 0xe4dfe3,
    canopyBlush: 0xefecee,
    canopyBlushFallback: 0xebe7ea,
    canopyMagenta: 0xddd8da,
    canopyMagentaFallback: 0xdad5d9,
    fallenCarpet: 0xe4dfe3,
  },
};

const PETAL_SHADES = [
  new THREE.Color(0xffc6e2),
  new THREE.Color(0xffe6f2),
  new THREE.Color(0xfff7fb),
];

/* ============================================================================
 * 1. 确定性伪随机与空间哈希工具
 * ============================================================================ */

function createRng(seed = 20260401) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createPointSpatialHash(cellSize = 18) {
  const cells = new Map();

  function hasNear(x, z, minDist) {
    const rSq = minDist * minDist;
    const gx0 = Math.floor((x - minDist) / cellSize);
    const gx1 = Math.floor((x + minDist) / cellSize);
    const gz0 = Math.floor((z - minDist) / cellSize);
    const gz1 = Math.floor((z + minDist) / cellSize);
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        const list = cells.get(`${gx},${gz}`);
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const p = list[i];
          const dx = p[0] - x;
          const dz = p[1] - z;
          if (dx * dx + dz * dz < rSq) return true;
        }
      }
    }
    return false;
  }

  function insert(x, z) {
    const key = `${Math.floor(x / cellSize)},${Math.floor(z / cellSize)}`;
    let list = cells.get(key);
    if (!list) {
      list = [];
      cells.set(key, list);
    }
    list.push([x, z]);
  }

  return { hasNear, insert };
}

/* ============================================================================
 * 2. 写实 Alpha-Cutout 洋紫荆几何原型（弯曲树皮树干 / 三层弧面花叶簇 / 柔和落瓣花毯 / 细腻飘落花瓣）
 * ============================================================================ */

/**
 * 弯曲分叉的洋紫荆树干原型（下扎 -0.48m 扎根地形绝不悬空，带树皮 UV 与垂直 AO，78 tris）
 */
function buildBauhiniaTrunkGeometry() {
  const mainTrunk = buildTaperedBarkTube(
    [
      new THREE.Vector3(0.0, -0.48, 0.0),
      new THREE.Vector3(0.06, 0.72, 0.03),
      new THREE.Vector3(0.18, 1.78, 0.08),
      new THREE.Vector3(0.10, 2.75, 0.04),
    ],
    [0.28, 0.21, 0.17, 0.13],
    5,
    { rootFlare: 0.22, aoBottom: 0.78, aoTop: 0.98, vRepeat: 2.0 }
  );

  // 三向伸展主枝干，分别承托主花叶冠、向阳淡樱顶冠与柔和洋红花簇
  const branchA = buildTaperedBarkTube(
    [
      new THREE.Vector3(0.14, 2.25, 0.06),
      new THREE.Vector3(-0.42, 3.05, 0.36),
      new THREE.Vector3(-1.02, 3.72, 0.66),
    ],
    [0.12, 0.085, 0.048],
    4,
    { aoBottom: 0.84, aoTop: 0.98, vRepeat: 1.2 }
  );

  const branchB = buildTaperedBarkTube(
    [
      new THREE.Vector3(0.12, 2.48, 0.04),
      new THREE.Vector3(0.68, 3.15, 0.38),
      new THREE.Vector3(1.16, 3.66, 0.64),
    ],
    [0.11, 0.08, 0.045],
    4,
    { aoBottom: 0.84, aoTop: 0.98, vRepeat: 1.2 }
  );

  const branchC = buildTaperedBarkTube(
    [
      new THREE.Vector3(0.10, 2.65, 0.04),
      new THREE.Vector3(0.24, 3.55, -0.26),
      new THREE.Vector3(0.36, 4.30, -0.46),
    ],
    [0.10, 0.072, 0.042],
    4,
    { aoBottom: 0.84, aoTop: 0.98, vRepeat: 1.2 }
  );

  return mergeBotanicalGeos([mainTrunk, branchA, branchB, branchC]);
}

/**
 * 构建 11 片交错弧面 Alpha-Cutout 洋紫荆花叶簇冠层（彻底告别多面体粉球，共 88 tris）
 * 拆分为 3 层共享材质桶（主花叶伞冠 5 片 / 向阳淡樱顶冠 3 片 / 柔和兰紫侧簇 3 片），保持零额外 Draw Call。
 */
function buildBauhiniaCanopyPrototypes() {
  const crownRef = { cx: 0.08, cy: 4.18, cz: 0.10, minY: 2.65, maxY: 5.75, maxR: 2.95 };

  // Tier 1：主体盛放洋紫荆花叶伞冠（5 片弧面花叶簇 = 40 tris）
  const midSpecs = [
    { cx: 0.14, cy: 4.55, cz: 0.08, w: 3.15, h: 2.95, yaw: 0.28, pitch: 0.24, roll: 0.32, dome: 0.20 },
    { cx: -1.32, cy: 3.92, cz: 0.74, w: 2.75, h: 2.50, yaw: -1.04, pitch: 0.78, roll: 1.68, dome: 0.19 },
    { cx: 1.28, cy: 3.98, cz: -0.64, w: 2.70, h: 2.45, yaw: 2.08, pitch: 0.80, roll: 3.15, dome: 0.19 },
    { cx: -0.22, cy: 4.04, cz: -1.36, w: 2.75, h: 2.45, yaw: 3.06, pitch: 0.82, roll: 4.42, dome: 0.18 },
    { cx: 0.16, cy: 3.86, cz: 1.24, w: 2.75, h: 2.45, yaw: 0.14, pitch: 0.96, roll: 5.45, dome: 0.17 },
  ];
  // 花簇内缘交叠，沿斜向枝条收束。保留原有 11 张卡片和三批次。
  const cluster = s => buildCurvedFoliageCard({...s,cx:s.cx*.84,cz:s.cz*.84,
    pitch:s.pitch*.72,w:s.w*1.073,h:s.h*1.089}, crownRef);
  const canopyMid = mergeBotanicalGeos(midSpecs.map(cluster));

  // Tier 2：向阳嫩粉浅樱顶冠（3 片通透受光顶叶簇 = 24 tris）
  const blushSpecs = [
    { cx: 0.28, cy: 5.20, cz: -0.18, w: 2.85, h: 2.70, yaw: 0.62, pitch: 0.16, roll: 0.95, dome: 0.22 },
    { cx: -0.82, cy: 4.82, cz: -0.34, w: 2.50, h: 2.35, yaw: -2.05, pitch: 0.36, roll: 2.55, dome: 0.20 },
    { cx: 0.88, cy: 4.74, cz: 0.44, w: 2.45, h: 2.30, yaw: 0.95, pitch: 0.42, roll: 4.10, dome: 0.20 },
  ];
  const canopyBlush = mergeBotanicalGeos(blushSpecs.map(cluster));

  // Tier 3：柔和兰紫粉花叶侧簇与冠心立体插片（3 片 = 24 tris）
  const magSpecs = [
    { cx: 1.30, cy: 3.72, cz: 0.72, w: 2.65, h: 2.35, yaw: 1.06, pitch: 0.84, roll: 0.72, dome: 0.18 },
    { cx: -1.16, cy: 3.68, cz: -0.86, w: 2.55, h: 2.30, yaw: -2.26, pitch: 0.88, roll: 2.35, dome: 0.18 },
    { cx: 0.04, cy: 4.10, cz: 0.08, w: 2.80, h: 2.40, yaw: 1.56, pitch: 1.24, roll: 3.85, dome: 0.15 },
  ];
  const canopyMagenta = mergeBotanicalGeos(magSpecs.map(cluster));

  return { canopyMid, canopyBlush, canopyMagenta };
}

/**
 * 树下飘落洋紫荆花毯原型（16 枚细腻贴地淡粉碎瓣，严格朝 +Y 法线，y = 0.035m）
 */
function buildFallenPetalCarpetGeometry() {
  const rng = createRng(77123);
  const positions = [];
  const count = 16;

  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + (rng() - 0.5) * 0.48;
    const dist = 0.72 + rng() * 1.78;
    const cx = Math.cos(angle) * dist;
    const cz = Math.sin(angle) * dist;
    const rot = rng() * Math.PI * 2;
    const len = 0.15 + rng() * 0.14;
    const wid = 0.09 + rng() * 0.08;
    const ca = Math.cos(rot);
    const sa = Math.sin(rot);
    const y = 0.035 + rng() * 0.010;

    // 精致菱形落瓣 4 顶点（局部平面）
    const p0 = [cx + ca * len, y, cz + sa * len];
    const p1 = [cx - sa * wid, y, cz + ca * wid];
    const p2 = [cx - ca * len, y, cz - sa * len];
    const p3 = [cx + sa * wid, y, cz - ca * wid];

    // 俯视逆时针（+Y 朝上）：验证 crossY = (b.z-a.z)*(c.x-a.x) - (b.x-a.x)*(c.z-a.z) >= 0
    const pushUp = (a, b, c) => {
      const crossY = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
      if (crossY >= 0) {
        positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
      } else {
        positions.push(a[0], a[1], a[2], c[0], c[1], c[2], b[0], b[1], b[2]);
      }
    };
    pushUp(p0, p1, p2);
    pushUp(p0, p2, p3);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * 空中飘落 3D 细腻微弧洋紫荆花瓣卡片原型（写实精致尺寸，4 三角形微卷曲优雅花瓣）
 */
function buildFallingPetalGeometry() {
  // 精致真实花瓣尺度 + 柔和拱弧，在春风中翻飞呈细腻樱雪质感而非大块纸屑
  const tip = [0, 0.022, 0.145];
  const left = [-0.088, 0.006, 0.01];
  const right = [0.088, 0.006, 0.01];
  const base = [0, 0.026, -0.12];
  const center = [0, -0.014, 0.01];

  const positions = [
    // 左前瓣
    center[0], center[1], center[2], tip[0], tip[1], tip[2], left[0], left[1], left[2],
    // 右前瓣
    center[0], center[1], center[2], right[0], right[1], right[2], tip[0], tip[1], tip[2],
    // 右后瓣
    center[0], center[1], center[2], base[0], base[1], base[2], right[0], right[1], right[2],
    // 左后瓣
    center[0], center[1], center[2], left[0], left[1], left[2], base[0], base[1], base[2],
  ];

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/* ============================================================================
 * 3. 全城洋紫荆大道、柳侯公园与内湖岸线精准布点（零穿路、零侵河、零压楼、零侵入地标）
 * ============================================================================ */

function matchCorridorName(roadName, corridorList) {
  if (!roadName) return null;
  const trimmed = roadName.trim();
  if (!trimmed || trimmed.includes('巷') || trimmed.includes('弄')) return null;
  for (let i = 0; i < corridorList.length; i++) {
    const key = corridorList[i];
    if (trimmed === key || trimmed.startsWith(key)) return key;
  }
  return null;
}

function isNearStage4Landmark(x, z) {
  if (isInsideShowcaseStreetExclusion(x, z, 1.5)) return true;
  if (isInsideLandmarkExclusion(x, z)) return true;
  // 额外 3.2m 外扩保护，防止 5m 宽花冠探入风情港/地王五星/窑埠/东门/马鞍山鱼峰山/西来古寺建筑立面
  const pad = 3.2;
  if (
    isInsideLandmarkExclusion(x + pad, z) ||
    isInsideLandmarkExclusion(x - pad, z) ||
    isInsideLandmarkExclusion(x, z + pad) ||
    isInsideLandmarkExclusion(x, z - pad)
  ) {
    return true;
  }
  return false;
}

function pointInTri2D(px, pz, ax, az, bx, bz, cx, cz) {
  const v0x = cx - ax, v0z = cz - az;
  const v1x = bx - ax, v1z = bz - az;
  const v2x = px - ax, v2z = pz - az;
  const dot00 = v0x * v0x + v0z * v0z;
  const dot01 = v0x * v1x + v0z * v1z;
  const dot02 = v0x * v2x + v0z * v2z;
  const dot11 = v1x * v1x + v1z * v1z;
  const dot12 = v1x * v2x + v1z * v2z;
  const denom = dot00 * dot11 - dot01 * dot01;
  if (Math.abs(denom) < 1e-10) return false;
  const inv = 1 / denom;
  const u = (dot11 * dot02 - dot01 * dot12) * inv;
  const v = (dot00 * dot12 - dot01 * dot02) * inv;
  return u >= -1e-5 && v >= -1e-5 && u + v <= 1 + 1e-5;
}

/**
 * 内湖/池塘/支流二级水体严格避让卫士（覆盖 geometryData.waters[1..N] 全量多边形与渲染三角网）
 * - 同时检测所有子环 pointInRing、与 TerrainAndRiverLayer 完全一致的三角剖分面片、
 *   以及到任意水岸线段的欧氏距离（默认 >= 3.2m，远超 2.5m 安全红线，杜绝任何洋紫荆落水或擦碰石驳岸）。
 */
function createSecondaryWaterGuard(geometryData) {
  const ponds = [];
  const waters = (geometryData && geometryData.waters) || [];

  for (let i = 1; i < waters.length; i++) {
    const w = waters[i];
    if (!w || !Array.isArray(w.rings) || w.rings.length === 0) continue;

    for (let rIdx = 0; rIdx < w.rings.length; rIdx++) {
      const rawRing = w.rings[rIdx];
      if (!Array.isArray(rawRing) || rawRing.length < 3) continue;
      const ring = clipPolygonToRect(rawRing, PLINTH_BOUNDS);
      if (ring.length < 3) continue;

      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (let k = 0; k < ring.length; k++) {
        const rx = ring[k][0];
        const rz = ring[k][1];
        if (rx < minX) minX = rx;
        if (rx > maxX) maxX = rx;
        if (rz < minZ) minZ = rz;
        if (rz > maxZ) maxZ = rz;
      }

      // 与 TerrainAndRiverLayer 一致：记录 waters[i].rings[0] 的实际渲染三角网，捕获狭长弯折处任意 earcut 覆盖面
      let triCoords = null;
      if (rIdx === 0) {
        try {
          const contour = ring.map(([x, z]) => new THREE.Vector2(x, z));
          const tris = THREE.ShapeUtils.triangulateShape(contour, []);
          triCoords = new Float32Array(tris.length * 6);
          for (let t = 0; t < tris.length; t++) {
            const [ia, ib, ic] = tris[t];
            const o = t * 6;
            triCoords[o] = ring[ia][0];
            triCoords[o + 1] = ring[ia][1];
            triCoords[o + 2] = ring[ib][0];
            triCoords[o + 3] = ring[ib][1];
            triCoords[o + 4] = ring[ic][0];
            triCoords[o + 5] = ring[ic][1];
          }
        } catch {
          triCoords = null;
        }
      }

      ponds.push({ ring, minX, maxX, minZ, maxZ, triCoords });
    }
  }

  function isBlocked(x, z, clearance = 3.2) {
    for (let i = 0; i < ponds.length; i++) {
      const p = ponds[i];
      if (
        x < p.minX - clearance ||
        x > p.maxX + clearance ||
        z < p.minZ - clearance ||
        z > p.maxZ + clearance
      ) {
        continue;
      }
      if (pointInRing(x, z, p.ring)) return true;
      if (p.triCoords) {
        const tc = p.triCoords;
        for (let t = 0; t < tc.length; t += 6) {
          if (pointInTri2D(x, z, tc[t], tc[t + 1], tc[t + 2], tc[t + 3], tc[t + 4], tc[t + 5])) {
            return true;
          }
        }
      }
      const n = p.ring.length;
      for (let k = 0; k < n; k++) {
        const a = p.ring[k];
        const b = p.ring[(k + 1) % n];
        if (distPointToSegment(x, z, a[0], a[1], b[0], b[1]) < clearance) {
          return true;
        }
      }
    }
    return false;
  }

  return { isBlocked, pondCount: ponds.length };
}

function collectBauhiniaTrees(geometryData, urbanData, mapCtx, roadShared, guard) {
  const rng = createRng(20260328);
  const trees = [];
  const treeHash = createPointSpatialHash(16);
  const corridorCounts = new Map();
  const secondaryWaterGuard = createSecondaryWaterGuard(geometryData);
  const viaductFootprint = roadShared && roadShared.viaductFootprint ? roadShared.viaductFootprint : null;
  const approachRuns = roadShared && Array.isArray(roadShared.approachRuns) ? roadShared.approachRuns : [];

  function isBlockedByBridgeOrViaduct(x, z) {
    if (
      guard &&
      typeof guard.isBlockedByElevatedTreeClearance === 'function' &&
      guard.isBlockedByElevatedTreeClearance(x, z, 4.2, 4.5)
    ) {
      return true;
    }
    if (
      viaductFootprint &&
      typeof viaductFootprint.clearanceToOther === 'function' &&
      viaductFootprint.clearanceToOther(x, z, -1, -999, 1, 10) < 4.2
    ) {
      return true;
    }
    if (nearApproach(approachRuns, x, z, 4.5)) return true;
    return false;
  }

  function tryPlaceTree(x, z, minSpacing, sourceTag, allowCarpet = true, scaleMin = 0.88, scaleMax = 1.24) {
    if (trees.length >= TARGET_MAX_TREES) return false;
    if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
    if (!isInsidePlinth(x, z, -12)) return false;
    if (treeHash.hasNear(x, z, minSpacing)) return false;
    if (isNearStage4Landmark(x, z)) return false;

    // 严格避开全城高架、跨溪桥、跨江主桥与跨江引桥（含双幅连体中央桥面与 4.2~4.5m 树冠净空）
    if (isBlockedByBridgeOrViaduct(x, z)) return false;

    // 严格遵守统一碰撞卫士：零压路、零侵河、零压楼、零悬崖、零高架、零阶段4地标
    if (!guard.isClearForProp(x, z, 2.2)) return false;
    // 二级内湖/池塘/溪流严格净空 >= 3.2m（零树落入内湖水体或压在细石池岸上）
    if (secondaryWaterGuard.isBlocked(x, z, 3.2)) return false;

    const gy = guard.sampleGroundY(x, z);
    if (!Number.isFinite(gy)) return false;
    // 确保不在河道低洼驳岸线内
    const waterY = mapCtx ? mapCtx.waterY : -5.0;
    if (gy < waterY + 1.2) return false;
    if (mapCtx && typeof mapCtx.distanceToRiverShore === 'function') {
      if (mapCtx.distanceToRiverShore(x, z, 5) < 2.6) return false;
    }

    const slope = guard.sampleSlope(x, z);
    const scale = scaleMin + rng() * (scaleMax - scaleMin);
    const rotY = rng() * Math.PI * 2;
    const tiltX = (rng() - 0.5) * 0.08;
    const tiltZ = (rng() - 0.5) * 0.08;
    const hasCarpet =
      allowCarpet &&
      slope < 0.095 &&
      rng() < 0.42 &&
      guard.roadClearance(x, z, 8) >= 3.8;

    treeHash.insert(x, z);
    trees.push({
      x,
      y: gy,
      z,
      scale,
      rotY,
      tiltX,
      tiltZ,
      hasCarpet,
      source: sourceTag,
    });
    corridorCounts.set(sourceTag, (corridorCounts.get(sourceTag) || 0) + 1);
    return true;
  }

  function populateCorridorSet(corridorNames, spacingMin, spacingMax, minTreeSpacing, maxTotal) {
    const roads = (geometryData && geometryData.roads) || [];
    for (let rIdx = 0; rIdx < roads.length; rIdx++) {
      if (trees.length >= maxTotal) break;
      const road = roads[rIdx];
      if (!road || !road.path || road.path.length < 2) continue;
      if (road.bridge || road.tunnel || (road.layer && road.layer > 0)) continue;
      if (road.kind === 'footway' || road.kind === 'cycleway' || road.kind === 'steps') continue;

      const matched = matchCorridorName(road.name, corridorNames);
      if (!matched) continue;

      const roadW = clampRoadWidth(road.width, road.kind);
      const halfW = roadW * 0.5;
      // 行道树贴近人行道外缘（offset 基准 halfW + 2.4m，并自动顺延至满足 isClearForProp(2.2) 的路侧树池位）
      const lateralCandidates = [
        halfW + 2.4,
        halfW + 3.95,
        halfW + 4.6,
        halfW + 5.5,
        halfW + 6.6,
      ];

      const path = road.path;
      const roadRng = createRng(hashString(`${matched}_${rIdx}`));
      let carry = 8 + roadRng() * 10;

      for (let i = 0; i + 1 < path.length; i++) {
        if (trees.length >= maxTotal) break;
        const ax = path[i][0];
        const az = path[i][1];
        const bx = path[i + 1][0];
        const bz = path[i + 1][1];
        const segLen = Math.hypot(bx - ax, bz - az);
        if (segLen < 0.5) continue;
        if (!isInsidePlinth(ax, az, 40) && !isInsidePlinth(bx, bz, 40)) continue;

        const dirX = (bx - ax) / segLen;
        const dirZ = (bz - az) / segLen;
        // 左/右法线
        const normX = -dirZ;
        const normZ = dirX;

        let dist = carry;
        while (dist <= segLen) {
          if (trees.length >= maxTotal) break;
          const cx = ax + dirX * dist;
          const cz = az + dirZ * dist;

          // 两侧行道树错位/成对尝试落位
          const sides = roadRng() < 0.5 ? [-1, 1] : [1, -1];
          for (let si = 0; si < 2; si++) {
            const side = sides[si];
            const jitterAlong = (roadRng() - 0.5) * 3.0;
            const bxPt = cx + dirX * jitterAlong;
            const bzPt = cz + dirZ * jitterAlong;

            for (let oi = 0; oi < lateralCandidates.length; oi++) {
              const off = lateralCandidates[oi];
              const tx = bxPt + normX * side * off;
              const tz = bzPt + normZ * side * off;
              if (tryPlaceTree(tx, tz, minTreeSpacing, matched, true, 0.90, 1.24)) {
                break;
              }
            }
          }

          dist += spacingMin + roadRng() * (spacingMax - spacingMin);
        }
        carry = dist - segLen;
      }
    }
  }

  // Pass 1: 柳州 16 条最著名洋紫荆核心大道（优先全线覆盖）
  populateCorridorSet(PRIMARY_BAUHINIA_CORRIDORS, 22, 27, 14.0, TARGET_MAX_TREES - 320);

  // Pass 2A: 柳侯公园 & 城中内湖岸线洋紫荆花带（柳侯公园湖、市民湖、天山湖、马鹿山湖等）
  const waters = (geometryData && geometryData.waters) || [];
  for (let wi = 1; wi < waters.length; wi++) {
    if (trees.length >= TARGET_MAX_TREES - 180) break;
    const w = waters[wi];
    const ring = w && w.rings && w.rings[0];
    if (!ring || ring.length < 18) continue;

    let sx = 0, sz = 0;
    for (let k = 0; k < ring.length; k++) {
      sx += ring[k][0];
      sz += ring[k][1];
    }
    const wcx = sx / ring.length;
    const wcz = sz / ring.length;
    if (!isInsidePlinth(wcx, wcz, -20)) continue;

    // 判定是否为柳侯公园内湖（密植迎春紫荆）或其他城市内湖
    const isLiuhouLake = Math.hypot(wcx - (-68), wcz - (-592)) < 260;
    const stepDist = isLiuhouLake ? 13.5 : 22.0;
    const tag = isLiuhouLake ? '柳侯公园湖岸' : '内湖滨水花带';

    let carry = 4.0;
    for (let k = 0; k < ring.length; k++) {
      const a = ring[k];
      const b = ring[(k + 1) % ring.length];
      const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (segLen < 0.5) continue;
      const dx = (b[0] - a[0]) / segLen;
      const dz = (b[1] - a[1]) / segLen;
      const nx = -dz;
      const nz = dx;

      let d = carry;
      while (d <= segLen) {
        const px = a[0] + dx * d;
        const pz = a[1] + dz * d;
        // 识别指向湖岸外侧的法线方向
        const testPosIn = pointInRing(px + nx * 2.0, pz + nz * 2.0, ring);
        const outSign = testPosIn ? -1 : 1;
        const bankOffsets = isLiuhouLake ? [4.8, 7.2, 10.0] : [5.6, 8.6, 11.8];
        for (let oi = 0; oi < bankOffsets.length; oi++) {
          const tx = px + nx * outSign * bankOffsets[oi];
          const tz = pz + nz * outSign * bankOffsets[oi];
          if (tryPlaceTree(tx, tz, isLiuhouLake ? 11.5 : 15.0, tag, true, 0.94, 1.28)) {
            break;
          }
        }
        d += stepDist + rng() * 5.0;
      }
      carry = d - segLen;
    }
  }

  // Pass 2B: 柳侯公园园内及全城重点滨江/城市公园洋紫荆花林点缀
  const districts = (urbanData && urbanData.districts) || [];
  for (let i = 0; i < districts.length; i++) {
    if (trees.length >= TARGET_MAX_TREES - 120) break;
    const d = districts[i];
    if (!d || d.cat !== 'park' || !Array.isArray(d.ring) || d.ring.length < 3) continue;
    const name = d.name || '';
    const isLiuhou = name.includes('柳侯');
    const isFeaturedPark = isLiuhou || PARK_BLOSSOM_KEYWORDS.some((kw) => name.includes(kw));
    if (!isFeaturedPark) continue;

    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let k = 0; k < d.ring.length; k++) {
      const rx = d.ring[k][0];
      const rz = d.ring[k][1];
      if (rx < minX) minX = rx;
      if (rx > maxX) maxX = rx;
      if (rz < minZ) minZ = rz;
      if (rz > maxZ) maxZ = rz;
    }
    if (maxX < PLINTH_BOUNDS.minX || minX > PLINTH_BOUNDS.maxX || maxZ < PLINTH_BOUNDS.minZ || minZ > PLINTH_BOUNDS.maxZ) {
      continue;
    }

    const parkCap = isLiuhou ? 64 : 18;
    let added = 0;
    const gridStep = isLiuhou ? 24 : 38;
    const pRng = createRng(hashString(d.id || name));
    for (let gx = minX + 12; gx < maxX - 12 && added < parkCap; gx += gridStep) {
      for (let gz = minZ + 12; gz < maxZ - 12 && added < parkCap; gz += gridStep) {
        const px = gx + (pRng() - 0.5) * gridStep * 0.65;
        const pz = gz + (pRng() - 0.5) * gridStep * 0.65;
        if (!pointInRing(px, pz, d.ring)) continue;
        if (tryPlaceTree(px, pz, isLiuhou ? 12.0 : 18.0, isLiuhou ? '柳侯公园' : '滨江与城市公园', true, 0.92, 1.28)) {
          added++;
        }
      }
    }
  }

  // Pass 3: 次级洋紫荆花街补齐至 1,950–2,320 株全城花海规模
  if (trees.length < TARGET_MIN_TREES) {
    populateCorridorSet(SECONDARY_BAUHINIA_CORRIDORS, 24, 30, 15.5, TARGET_MAX_TREES);
  }

  // 保留原有抽样顺序，避免因两棵树移栽改变后续全城花林和花瓣风场。
  for (const tree of trees) {
    const spot = bayviewPlanting(tree.x, tree.z);
    if (!spot || !guard.isClearForProp(spot.x, spot.z, 2.2)) continue;
    tree.x = spot.x;
    tree.z = spot.z;
    tree.y = guard.sampleGroundY(spot.x, spot.z);
  }
  return { trees, corridorCounts };
}

/* ============================================================================
 * 4. 主图层工厂函数：createBauhiniaBlossomLayer
 * ============================================================================ */

function countGeoTriangles(geo) {
  if (!geo || !geo.attributes || !geo.attributes.position) return 0;
  if (geo.index) return Math.round(geo.index.count / 3);
  return Math.round(geo.attributes.position.count / 3);
}

function countGeoNanVertices(geo) {
  if (!geo || !geo.attributes || !geo.attributes.position) return 0;
  const arr = geo.attributes.position.array;
  let bad = 0;
  for (let i = 0; i < arr.length; i++) {
    if (!Number.isFinite(arr[i])) bad++;
  }
  return bad;
}

export function createBauhiniaBlossomLayer(
  geometryData,
  urbanData,
  mapCtx,
  roadShared,
  materialLib,
  outdoorPetalScale = null
) {
  const root = new THREE.Group();
  root.name = 'BauhiniaBlossomLayer';

  const guard = createUrbanCollisionGuard(geometryData, mapCtx, roadShared);
  const { trees, corridorCounts } = collectBauhiniaTrees(geometryData, urbanData, mapCtx, roadShared, guard);

  const riversideGroup = createLiujiangRiversidePlanting(geometryData, mapCtx, guard, trees, materialLib);
  root.add(riversideGroup);

  // 自包含双态实景 PBR 植物材质（加载 /public/textures/pbr/leaves-broad.webp 派生明媚柔粉紫洋紫荆与 bark.webp，无缝同步 Clay↔Toon）
  const initialMode = materialLib && materialLib.mode === 'toon' ? 'toon' : 'clay';
  const initPal = PALETTE[initialMode];
  const botanicalTextures = getSharedBotanicalTextures();
  let barkTex = botanicalTextures ? botanicalTextures.bark : null;
  let midTex = botanicalTextures ? botanicalTextures.bauhiniaPrimary : null;
  let blushTex = botanicalTextures ? botanicalTextures.bauhiniaBlush : null;
  let magTex = botanicalTextures ? botanicalTextures.bauhiniaMagenta : null;

  const trunkMat = applyFoliageWindAndNormalSoftening(
    new THREE.MeshStandardMaterial({
      color: barkTex ? initPal.trunk : initPal.trunkFallback,
      map: barkTex ? barkTex[initialMode] : null,
      roughness: 0.88,
      metalness: 0.0,
      vertexColors: true,
    }),
    { swayAmp: 0.0, normalUpBias: 0.0, celBoost: false, nightTint: [0.28, 0.32, 0.42], materialLib }
  );

  const canopyMidMat = applyFoliageWindAndNormalSoftening(
    new THREE.MeshStandardMaterial({
      color: midTex ? initPal.canopyMid : initPal.canopyMidFallback,
      map: midTex ? midTex[initialMode] : null,
      emissive: 0xffcce4,
      emissiveIntensity: initialMode === 'toon' ? 0.08 : 0.0,
      alphaTest: midTex ? 0.42 : 0.0,
      side: THREE.DoubleSide,
      roughness: 0.74,
      metalness: 0.0,
      vertexColors: true,
    }),
    { swayAmp: 0.14, normalUpBias: 0.34, nightTint: [0.54, 0.45, 0.66], materialLib }
  );

  const canopyBlushMat = applyFoliageWindAndNormalSoftening(
    new THREE.MeshStandardMaterial({
      color: blushTex ? initPal.canopyBlush : initPal.canopyBlushFallback,
      map: blushTex ? blushTex[initialMode] : null,
      emissive: 0xffd8ec,
      emissiveIntensity: initialMode === 'toon' ? 0.09 : 0.0,
      alphaTest: blushTex ? 0.42 : 0.0,
      side: THREE.DoubleSide,
      roughness: 0.72,
      metalness: 0.0,
      vertexColors: true,
    }),
    { swayAmp: 0.16, normalUpBias: 0.36, nightTint: [0.58, 0.49, 0.70], materialLib }
  );

  const canopyMagentaMat = applyFoliageWindAndNormalSoftening(
    new THREE.MeshStandardMaterial({
      color: magTex ? initPal.canopyMagenta : initPal.canopyMagentaFallback,
      map: magTex ? magTex[initialMode] : null,
      emissive: 0xffc4e0,
      emissiveIntensity: initialMode === 'toon' ? 0.07 : 0.0,
      alphaTest: magTex ? 0.42 : 0.0,
      side: THREE.DoubleSide,
      roughness: 0.76,
      metalness: 0.0,
      vertexColors: true,
    }),
    { swayAmp: 0.13, normalUpBias: 0.32, nightTint: [0.50, 0.42, 0.62], materialLib }
  );

  const canopyMidDepthMat = midTex
    ? new THREE.MeshDepthMaterial({
        depthPacking: THREE.RGBADepthPacking,
        map: midTex.toon,
        alphaTest: 0.42,
        side: THREE.DoubleSide,
      })
    : null;

  const canopyBlushDepthMat = blushTex
    ? new THREE.MeshDepthMaterial({
        depthPacking: THREE.RGBADepthPacking,
        map: blushTex.toon,
        alphaTest: 0.42,
        side: THREE.DoubleSide,
      })
    : null;

  const fallenCarpetMat = new THREE.MeshStandardMaterial({
    color: initPal.fallenCarpet,
    roughness: 0.88,
    metalness: 0.0,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -3,
  });

  const fallingPetalMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xffd8ec,
    emissiveIntensity: initialMode === 'toon' ? 0.68 : 0.0,
    roughness: 0.56,
    metalness: 0.0,
    transparent: true,
    opacity: 0.88,
    side: THREE.DoubleSide,
  });

  // --- A. 全城洋紫荆花海行道树与落瓣花毯（BauhiniaBlossomGroves） ---
  const grovesGroup = new THREE.Group();
  grovesGroup.name = 'BauhiniaBlossomGroves';

  const trunkGeo = buildBauhiniaTrunkGeometry();
  const { canopyMid, canopyBlush, canopyMagenta } = buildBauhiniaCanopyPrototypes();
  const fallenCarpetGeo = buildFallenPetalCarpetGeometry();

  const treeCount = trees.length;
  const dummy = new THREE.Object3D();

  const trunkMesh = new THREE.InstancedMesh(trunkGeo, trunkMat, Math.max(1, treeCount));
  trunkMesh.name = 'BauhiniaTrunks';
  trunkMesh.castShadow = true;
  trunkMesh.receiveShadow = true;
  trunkMesh.userData.obstacle = true;
  trunkMesh.userData.walkable = false;
  trunkMesh.userData.extraObstacle = true;
  trunkMesh.raycast = () => {};

  const canopyMidMesh = new THREE.InstancedMesh(canopyMid, canopyMidMat, Math.max(1, treeCount));
  canopyMidMesh.name = 'BauhiniaCanopyMid';
  canopyMidMesh.castShadow = true;
  canopyMidMesh.receiveShadow = true;
  canopyMidMesh.userData.obstacle = false;
  canopyMidMesh.userData.skipAnimeOutline = true;
  canopyMidMesh.userData.noOutline = true;
  if (canopyMidDepthMat) canopyMidMesh.customDepthMaterial = canopyMidDepthMat;
  canopyMidMesh.raycast = () => {};

  const canopyBlushMesh = new THREE.InstancedMesh(canopyBlush, canopyBlushMat, Math.max(1, treeCount));
  canopyBlushMesh.name = 'BauhiniaCanopyBlush';
  canopyBlushMesh.castShadow = true;
  canopyBlushMesh.receiveShadow = true;
  canopyBlushMesh.userData.obstacle = false;
  canopyBlushMesh.userData.skipAnimeOutline = true;
  canopyBlushMesh.userData.noOutline = true;
  if (canopyBlushDepthMat) canopyBlushMesh.customDepthMaterial = canopyBlushDepthMat;
  canopyBlushMesh.raycast = () => {};

  const canopyMagentaMesh = new THREE.InstancedMesh(canopyMagenta, canopyMagentaMat, Math.max(1, treeCount));
  canopyMagentaMesh.name = 'BauhiniaCanopyMagenta';
  canopyMagentaMesh.castShadow = false;
  canopyMagentaMesh.receiveShadow = true;
  canopyMagentaMesh.userData.obstacle = false;
  canopyMagentaMesh.userData.skipAnimeOutline = true;
  canopyMagentaMesh.userData.noOutline = true;
  canopyMagentaMesh.raycast = () => {};

  const carpetTrees = [];
  const treeTint = new THREE.Color();
  for (let i = 0; i < treeCount; i++) {
    const t = trees[i];
    dummy.position.set(t.x, t.y, t.z);
    dummy.rotation.set(t.tiltX, t.rotY, t.tiltZ);
    dummy.scale.set(t.scale, t.scale * 1.03, t.scale);
    dummy.updateMatrix();

    trunkMesh.setMatrixAt(i, dummy.matrix);
    canopyMidMesh.setMatrixAt(i, dummy.matrix);
    canopyBlushMesh.setMatrixAt(i, dummy.matrix);
    canopyMagentaMesh.setMatrixAt(i, dummy.matrix);

    // 丰富明媚柔粉紫单株明暗色差（珍珠樱粉 / 柔美兰紫 / 暖阳浅红自然错落）
    const h1 = Math.abs(Math.sin(t.x * 0.173 + t.z * 0.241) * 43758.5453) % 1;
    const h2 = Math.abs(Math.sin(t.x * 0.289 - t.z * 0.157) * 24634.6345) % 1;
    const lum = 0.88 + h1 * 0.20;
    treeTint.setRGB(lum * (1.02 - h2 * 0.05), lum * (0.93 + h2 * 0.09), lum * (0.98 + h2 * 0.07));
    canopyMidMesh.setColorAt(i, treeTint);
    treeTint.setRGB(lum * (1.03 - h2 * 0.03), lum * (0.97 + h2 * 0.06), lum * (1.00 + h2 * 0.05));
    canopyBlushMesh.setColorAt(i, treeTint);
    treeTint.setRGB(lum * (0.98 - h2 * 0.06), lum * (0.89 + h2 * 0.08), lum * (0.99 + h2 * 0.08));
    canopyMagentaMesh.setColorAt(i, treeTint);

    if (t.hasCarpet) carpetTrees.push(t);
  }
  if (treeCount === 0) {
    trunkMesh.count = 0;
    canopyMidMesh.count = 0;
    canopyBlushMesh.count = 0;
    canopyMagentaMesh.count = 0;
  }
  trunkMesh.instanceMatrix.needsUpdate = true;
  canopyMidMesh.instanceMatrix.needsUpdate = true;
  canopyBlushMesh.instanceMatrix.needsUpdate = true;
  canopyMagentaMesh.instanceMatrix.needsUpdate = true;
  if (canopyMidMesh.instanceColor) canopyMidMesh.instanceColor.needsUpdate = true;
  if (canopyBlushMesh.instanceColor) canopyBlushMesh.instanceColor.needsUpdate = true;
  if (canopyMagentaMesh.instanceColor) canopyMagentaMesh.instanceColor.needsUpdate = true;

  trunkMesh.computeBoundingSphere();
  canopyMidMesh.computeBoundingSphere();
  canopyBlushMesh.computeBoundingSphere();
  canopyMagentaMesh.computeBoundingSphere();

  grovesGroup.add(trunkMesh, canopyMidMesh, canopyBlushMesh, canopyMagentaMesh);

  // 落瓣花毯 InstancedMesh（贴合缓坡地形法线 + 微抬 0.04m）
  const fallenCarpetCount = carpetTrees.length;
  const fallenCarpetMesh = new THREE.InstancedMesh(
    fallenCarpetGeo,
    fallenCarpetMat,
    Math.max(1, fallenCarpetCount)
  );
  fallenCarpetMesh.name = 'BauhiniaFallenPetals';
  fallenCarpetMesh.castShadow = false;
  fallenCarpetMesh.receiveShadow = true;
  fallenCarpetMesh.renderOrder = 2;
  fallenCarpetMesh.userData.obstacle = false;
  fallenCarpetMesh.userData.skipAnimeOutline = true;
  fallenCarpetMesh.userData.noOutline = true;
  fallenCarpetMesh.raycast = () => {};

  const upVec = new THREE.Vector3(0, 1, 0);
  const surfNorm = new THREE.Vector3();
  const slopeQuat = new THREE.Quaternion();
  const yawQuat = new THREE.Quaternion();

  for (let i = 0; i < fallenCarpetCount; i++) {
    const t = carpetTrees[i];
    if (mapCtx && typeof mapCtx.sampleNormal === 'function') {
      const [nx, ny, nz] = mapCtx.sampleNormal(t.x, t.z, 6);
      surfNorm.set(nx, ny, nz).normalize();
      slopeQuat.setFromUnitVectors(upVec, surfNorm);
    } else {
      slopeQuat.identity();
    }
    yawQuat.setFromAxisAngle(upVec, t.rotY * 1.37);
    dummy.position.set(t.x, t.y, t.z);
    dummy.quaternion.copy(slopeQuat).multiply(yawQuat);
    const cs = t.scale * 1.02;
    dummy.scale.set(cs, 1.0, cs);
    dummy.updateMatrix();
    fallenCarpetMesh.setMatrixAt(i, dummy.matrix);
  }
  if (fallenCarpetCount === 0) fallenCarpetMesh.count = 0;
  fallenCarpetMesh.instanceMatrix.needsUpdate = true;
  fallenCarpetMesh.computeBoundingSphere();
  grovesGroup.add(fallenCarpetMesh);

  root.add(grovesGroup);

  // --- B. 动态洋紫荆花瓣飘落粒子系统（BauhiniaFallingPetals） ---
  const petalGeo = buildFallingPetalGeometry();
  const fallingPetalsMesh = new THREE.InstancedMesh(petalGeo, fallingPetalMat, PETAL_COUNT);
  fallingPetalsMesh.name = 'BauhiniaFallingPetals';
  fallingPetalsMesh.castShadow = false;
  fallingPetalsMesh.receiveShadow = false;
  fallingPetalsMesh.frustumCulled = false;
  fallingPetalsMesh.renderOrder = 3;
  fallingPetalsMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  fallingPetalsMesh.userData.obstacle = false;
  fallingPetalsMesh.userData.skipAnimeOutline = true;
  fallingPetalsMesh.userData.noOutline = true;
  fallingPetalsMesh.raycast = () => {};

  // 零 GC 预分配花瓣状态数组
  const petalRng = createRng(994021);
  const pWorldX = new Float32Array(PETAL_COUNT);
  const pWorldY = new Float32Array(PETAL_COUNT);
  const pWorldZ = new Float32Array(PETAL_COUNT);
  const pFallSpeed = new Float32Array(PETAL_COUNT);
  const pDriftX = new Float32Array(PETAL_COUNT);
  const pDriftZ = new Float32Array(PETAL_COUNT);
  const pPhase = new Float32Array(PETAL_COUNT);
  const pFreq = new Float32Array(PETAL_COUNT);
  const pSpinX = new Float32Array(PETAL_COUNT);
  const pSpinY = new Float32Array(PETAL_COUNT);
  const pSpinZ = new Float32Array(PETAL_COUNT);
  const pScale = new Float32Array(PETAL_COUNT);

  for (let i = 0; i < PETAL_COUNT; i++) {
    pWorldX[i] = (petalRng() - 0.5) * WIND_BOX_W;
    pWorldY[i] = petalRng() * WIND_BOX_H;
    pWorldZ[i] = (petalRng() - 0.5) * WIND_BOX_D;
    pFallSpeed[i] = 1.45 + petalRng() * 1.55;
    pDriftX[i] = 2.0 + petalRng() * 1.85;
    pDriftZ[i] = 0.85 + petalRng() * 1.35;
    pPhase[i] = petalRng() * Math.PI * 2;
    pFreq[i] = 0.85 + petalRng() * 1.15;
    pSpinX[i] = (petalRng() - 0.5) * 2.6;
    pSpinY[i] = (petalRng() - 0.5) * 2.2;
    pSpinZ[i] = (petalRng() - 0.5) * 2.4;
    pScale[i] = 0.56 + petalRng() * 0.48;

    const shadeIdx = i % PETAL_SHADES.length;
    fallingPetalsMesh.setColorAt(i, PETAL_SHADES[shadeIdx]);
  }
  if (fallingPetalsMesh.instanceColor) {
    fallingPetalsMesh.instanceColor.needsUpdate = true;
  }

  root.add(fallingPetalsMesh);

  // --- C. Clay ↔ Toon 双态同步与飘落控制 ---
  let currentMode = initialMode;
  let currentTod = 'day';
  let petalsEnabled = true;
  let snowHidden = false;
  let internalElapsed = 0;
  let petalAccumDt = 0;
  let lastFocusX = -240;
  let lastFocusY = 0;
  let lastFocusZ = -320;

  const _petalDayCol = new THREE.Color(0xffd8ec);
  const _petalSunsetCol = new THREE.Color(0xffcfb8);
  const _petalNightCol = new THREE.Color(0xf4c6e2);
  const _canopyDayCol = new THREE.Color(0xffcce4);
  const _canopySunsetCol = new THREE.Color(0xffcfb8);
  const _canopyNightCol = new THREE.Color(0xeac0e2);
  const _tmpEmissive = new THREE.Color();
  let lastEmissiveMode = null;
  let lastEmissiveNightW = -1;
  let lastEmissiveSunsetW = -1;

  function smoothstep01(edge0, edge1, x) {
    const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
    return t * t * (3 - 2 * t);
  }

  function syncBlossomEmissive(useLiveUniforms = false) {
    if (currentMode !== 'toon') {
      if (lastEmissiveMode === currentMode) return;
      lastEmissiveMode = currentMode;
      lastEmissiveNightW = -1;
      lastEmissiveSunsetW = -1;
      fallingPetalMat.emissiveIntensity = 0.0;
      canopyMidMat.emissiveIntensity = 0.0;
      canopyBlushMat.emissiveIntensity = 0.0;
      canopyMagentaMat.emissiveIntensity = 0.0;
      return;
    }

    let nightW = 0.0;
    let sunsetW = 0.0;

    const pbrU = useLiveUniforms && materialLib && materialLib.pbrUniforms ? materialLib.pbrUniforms : null;
    if (pbrU && pbrU.uNightFactor) {
      const nf = Math.max(0, Math.min(1, Number(pbrU.uNightFactor.value) || 0));
      const ng = pbrU.uNightGlow ? Math.max(0, Math.min(1, Number(pbrU.uNightGlow.value) || 0)) : 0;
      const sunY = pbrU.uSunDir && pbrU.uSunDir.value ? pbrU.uSunDir.value.y : 0.5;
      nightW = nf;
      const lowSun = 1.0 - smoothstep01(0.14, 0.34, sunY);
      const duskGlow = smoothstep01(0.08, 0.36, ng);
      sunsetW = Math.max(0, Math.min(1, (1.0 - nightW) * Math.max(lowSun, duskGlow)));
    } else {
      const todStr = typeof currentTod === 'string' ? currentTod.toLowerCase() : '';
      if (todStr === 'night' || (typeof currentTod === 'number' && Number.isFinite(currentTod) && currentTod >= 0.72)) {
        nightW = 1.0;
      } else if (
        todStr === 'sunset' ||
        todStr === 'dusk' ||
        todStr === 'dawn' ||
        (typeof currentTod === 'number' && Number.isFinite(currentTod) && currentTod >= 0.22 && currentTod < 0.72)
      ) {
        sunsetW = 1.0;
      }
    }

    if (
      lastEmissiveMode === 'toon' &&
      Math.abs(nightW - lastEmissiveNightW) < 1e-4 &&
      Math.abs(sunsetW - lastEmissiveSunsetW) < 1e-4
    ) {
      return;
    }
    lastEmissiveMode = 'toon';
    lastEmissiveNightW = nightW;
    lastEmissiveSunsetW = sunsetW;

    const dayW = Math.max(0, 1.0 - nightW - sunsetW);

    _tmpEmissive.setRGB(
      _petalDayCol.r * dayW + _petalSunsetCol.r * sunsetW + _petalNightCol.r * nightW,
      _petalDayCol.g * dayW + _petalSunsetCol.g * sunsetW + _petalNightCol.g * nightW,
      _petalDayCol.b * dayW + _petalSunsetCol.b * sunsetW + _petalNightCol.b * nightW
    );
    fallingPetalMat.emissive.copy(_tmpEmissive);
    fallingPetalMat.emissiveIntensity = 0.68 * dayW + 0.62 * sunsetW + 0.24 * nightW;
    fallingPetalMat.opacity = 0.88 * (dayW + sunsetW) + 0.80 * nightW;

    _tmpEmissive.setRGB(
      _canopyDayCol.r * dayW + _canopySunsetCol.r * sunsetW + _canopyNightCol.r * nightW,
      _canopyDayCol.g * dayW + _canopySunsetCol.g * sunsetW + _canopyNightCol.g * nightW,
      _canopyDayCol.b * dayW + _canopySunsetCol.b * sunsetW + _canopyNightCol.b * nightW
    );
    const baseCanopyEm = 0.08 * dayW + 0.10 * sunsetW + 0.045 * nightW;
    canopyMidMat.emissive.copy(_tmpEmissive);
    canopyMidMat.emissiveIntensity = baseCanopyEm;
    canopyBlushMat.emissive.copy(_tmpEmissive);
    canopyBlushMat.emissiveIntensity = baseCanopyEm * 1.12;
    canopyMagentaMat.emissive.copy(_tmpEmissive);
    canopyMagentaMat.emissiveIntensity = baseCanopyEm * 0.88;
  }

  function syncVisibility() {
    const isToon = currentMode === 'toon';
    fallenCarpetMesh.visible = isToon && fallenCarpetCount > 0;
    fallingPetalsMesh.visible = isToon && petalsEnabled && !root.userData.snowing;
    fallenCarpetMesh.material.visible = !root.userData.snowing;
  }

  function refreshBotanicalMaps() {
    const latest = getSharedBotanicalTextures();
    barkTex = latest ? latest.bark : null;
    midTex = latest ? latest.bauhiniaPrimary : null;
    blushTex = latest ? latest.bauhiniaBlush : null;
    magTex = latest ? latest.bauhiniaMagenta : null;

    if (barkTex) trunkMat.map = barkTex[currentMode];
    if (midTex) {
      canopyMidMat.map = midTex[currentMode];
      if (canopyMidDepthMat) {
        canopyMidDepthMat.map = midTex.toon;
        canopyMidDepthMat.needsUpdate = true;
      }
    }
    if (blushTex) {
      canopyBlushMat.map = blushTex[currentMode];
      if (canopyBlushDepthMat) {
        canopyBlushDepthMat.map = blushTex.toon;
        canopyBlushDepthMat.needsUpdate = true;
      }
    }
    if (magTex) canopyMagentaMat.map = magTex[currentMode];

    trunkMat.needsUpdate = true;
    canopyMidMat.needsUpdate = true;
    canopyBlushMat.needsUpdate = true;
    canopyMagentaMat.needsUpdate = true;
  }

  function applyMode(mode) {
    currentMode = mode === 'toon' ? 'toon' : 'clay';
    const pal = PALETTE[currentMode];
    trunkMat.color.setHex(barkTex ? pal.trunk : pal.trunkFallback);
    canopyMidMat.color.setHex(midTex ? pal.canopyMid : pal.canopyMidFallback);
    canopyBlushMat.color.setHex(blushTex ? pal.canopyBlush : pal.canopyBlushFallback);
    canopyMagentaMat.color.setHex(magTex ? pal.canopyMagenta : pal.canopyMagentaFallback);
    fallenCarpetMat.color.setHex(pal.fallenCarpet);

    refreshBotanicalMaps();
    syncBlossomEmissive();
    fallenCarpetMat.needsUpdate = true;

    syncVisibility();
  }

  const unsubscribeTextures = onBotanicalTexturesReady(() => refreshBotanicalMaps());
  const unsubscribeMode =
    materialLib && typeof materialLib.onModeChange === 'function'
      ? materialLib.onModeChange((mode) => applyMode(mode))
      : () => {};

  applyMode(initialMode);

  /**
   * 60 FPS 零分配风场更新：以 focusPos（controls.target / 相机焦点）为中心无缝环绕 420m×110m×420m
   * 同时推进全城乔木/洋紫荆 GPU 顶点微风轻摇时间
   */
  function updatePetals(dt = 0.016, elapsed, focusPos, forceUpdate = false) {
    const safeDt = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), 0.1) : 0.016;
    internalElapsed = Number.isFinite(elapsed) ? elapsed : internalElapsed + safeDt;
    updateBotanicalWind(safeDt, internalElapsed);
    syncBlossomEmissive(true);

    if (focusPos) {
      if (Array.isArray(focusPos) && focusPos.length >= 3) {
        if (Number.isFinite(focusPos[0])) lastFocusX = focusPos[0];
        if (Number.isFinite(focusPos[1])) lastFocusY = focusPos[1];
        if (Number.isFinite(focusPos[2])) lastFocusZ = focusPos[2];
      } else if (typeof focusPos === 'object') {
        if (Number.isFinite(focusPos.x)) lastFocusX = focusPos.x;
        if (Number.isFinite(focusPos.y)) lastFocusY = focusPos.y;
        if (Number.isFinite(focusPos.z)) lastFocusZ = focusPos.z;
      }
    }

    // 在纯白膜、用户关闭花瓣、实例数为 0 或高空鸟瞰 (>260m 花瓣已小于亚像素) 时跳过矩阵计算与 PCIe 上传
    if (!forceUpdate && Boolean(root.userData.snowing) !== snowHidden) {
      snowHidden = Boolean(root.userData.snowing);
      syncVisibility();
    }
    if (!fallingPetalsMesh.visible || snowHidden) return;
    const activeCount = Math.min(PETAL_COUNT, Math.max(0, Math.floor(fallingPetalsMesh.count)));
    if (activeCount <= 0) return;
    if (!forceUpdate && lastFocusY > 260) return;

    // 30Hz（低密度档位 20Hz）节流矩阵计算与整块上传，显著降低主线程 CPU 与 PCIe 带宽占用
    petalAccumDt += safeDt;
    const stepInterval = activeCount <= 700 ? 0.048 : 0.032;
    if (!forceUpdate && petalAccumDt < stepInterval) return;
    const stepDt = forceUpdate ? safeDt : Math.min(0.12, petalAccumDt);
    petalAccumDt = 0;

    const fx = lastFocusX;
    const fz = lastFocusZ;
    let baseGroundY = lastFocusY;
    if (mapCtx && typeof mapCtx.sampleHeight === 'function') {
      const sampled = mapCtx.sampleHeight(fx, fz);
      if (Number.isFinite(sampled)) {
        baseGroundY = Math.max(mapCtx.waterY + 1.0, Math.min(sampled, lastFocusY + 12));
      }
    }
    const minY = baseGroundY + 1.2;
    const halfW = WIND_BOX_W * 0.5;
    const halfD = WIND_BOX_D * 0.5;

    // 春风阵风调制（柔和波浪风速）
    const gustX = Math.sin(internalElapsed * 0.42) * 1.15 + Math.cos(internalElapsed * 0.19) * 0.65;
    const gustZ = Math.cos(internalElapsed * 0.35) * 0.75;

    const matArr = fallingPetalsMesh.instanceMatrix.array;

    for (let i = 0; i < activeCount; i++) {
      const phase = pPhase[i];
      const freq = pFreq[i];
      const flutter = Math.sin(internalElapsed * freq + phase);
      const flutterCos = Math.cos(internalElapsed * freq * 0.82 + phase * 1.3);

      // 真实世界坐标平稳飘移（镜头移动不拖曳花瓣）
      const wx = pWorldX[i] + (pDriftX[i] + gustX + flutter * 1.35) * stepDt;
      const wy = pWorldY[i] - pFallSpeed[i] * (0.85 + 0.28 * flutterCos) * stepDt;
      const wz = pWorldZ[i] + (pDriftZ[i] + gustZ + flutterCos * 1.15) * stepDt;
      pWorldX[i] = wx;
      pWorldY[i] = wy;
      pWorldZ[i] = wz;

      // 围绕 focusPos 的无缝环形包裹
      let rx = ((wx - fx + halfW) % WIND_BOX_W);
      if (rx < 0) rx += WIND_BOX_W;
      const px = fx + rx - halfW;

      let rz = ((wz - fz + halfD) % WIND_BOX_D);
      if (rz < 0) rz += WIND_BOX_D;
      const pz = fz + rz - halfD;

      let ryWrap = ((wy - minY) % WIND_BOX_H);
      if (ryWrap < 0) ryWrap += WIND_BOX_H;
      const py = minY + ryWrap;

      // 三轴轻盈翻飞旋转直接写入 4×4 矩阵（零对象创建）
      const ax = phase + internalElapsed * pSpinX[i] + flutter * 0.65;
      const ay = phase * 1.7 + internalElapsed * pSpinY[i];
      const az = phase * 0.9 + internalElapsed * pSpinZ[i] + flutterCos * 0.55;
      const s = pScale[i] * (outdoorPetalScale ? outdoorPetalScale(px, py, pz) : 1);

      const cx = Math.cos(ax), sx = Math.sin(ax);
      const cy = Math.cos(ay), sy = Math.sin(ay);
      const cz = Math.cos(az), sz = Math.sin(az);

      // Euler XYZ 组合缩放直接写入列主序 Matrix4
      const m00 = (cy * cz) * s;
      const m10 = (sx * sy * cz + cx * sz) * s;
      const m20 = (-cx * sy * cz + sx * sz) * s;

      const m01 = (-cy * sz) * s;
      const m11 = (-sx * sy * sz + cx * cz) * s;
      const m21 = (cx * sy * sz + sx * cz) * s;

      const m02 = sy * s;
      const m12 = (-sx * cy) * s;
      const m22 = (cx * cy) * s;

      const o = i * 16;
      matArr[o] = m00;
      matArr[o + 1] = m10;
      matArr[o + 2] = m20;
      matArr[o + 3] = 0;

      matArr[o + 4] = m01;
      matArr[o + 5] = m11;
      matArr[o + 6] = m21;
      matArr[o + 7] = 0;

      matArr[o + 8] = m02;
      matArr[o + 9] = m12;
      matArr[o + 10] = m22;
      matArr[o + 11] = 0;

      matArr[o + 12] = px;
      matArr[o + 13] = py;
      matArr[o + 14] = pz;
      matArr[o + 15] = 1;
    }

    fallingPetalsMesh.instanceMatrix.needsUpdate = true;
  }

  // 首帧强制初始化全部 1,800 枚花瓣矩阵（即便初始在 clay 模式，切到 toon 首帧即完美呈现）
  const prevVis = fallingPetalsMesh.visible;
  fallingPetalsMesh.visible = true;
  updatePetals(0, 0, [lastFocusX, lastFocusY, lastFocusZ], true);
  fallingPetalsMesh.visible = prevVis;

  // --- D. 精确几何与实例统计 ---
  const nanVertices =
    countGeoNanVertices(trunkGeo) +
    countGeoNanVertices(canopyMid) +
    countGeoNanVertices(canopyBlush) +
    countGeoNanVertices(canopyMagenta) +
    countGeoNanVertices(fallenCarpetGeo) +
    countGeoNanVertices(petalGeo);

  const treeTriangles =
    treeCount *
    (countGeoTriangles(trunkGeo) +
      countGeoTriangles(canopyMid) +
      countGeoTriangles(canopyBlush) +
      countGeoTriangles(canopyMagenta));
  const carpetTriangles = fallenCarpetCount * countGeoTriangles(fallenCarpetGeo);
  const petalTriangles = PETAL_COUNT * countGeoTriangles(petalGeo);
  const totalTriangles = treeTriangles + carpetTriangles + petalTriangles;

  const corridorSummary = Object.fromEntries(
    [...corridorCounts.entries()].sort((a, b) => b[1] - a[1])
  );

  const extraObstacleMeshes = [trunkMesh];
  if (riversideGroup && Array.isArray(riversideGroup.userData.extraObstacleMeshes)) {
    for (const m of riversideGroup.userData.extraObstacleMeshes) {
      if (m) extraObstacleMeshes.push(m);
    }
  }
  root.userData.extraObstacleMeshes = extraObstacleMeshes;
  root.userData.update = updatePetals;
  root.userData.setTimeOfDay = (tod) => {
    currentTod = tod || 'day';
    setBotanicalTimeOfDay(tod);
    syncBlossomEmissive();
  };
  root.userData.setPetalsEnabled = (enabled) => {
    petalsEnabled = Boolean(enabled);
    syncVisibility();
    if (fallingPetalsMesh.visible) {
      updatePetals(0, internalElapsed, [lastFocusX, lastFocusY, lastFocusZ], true);
    }
    return petalsEnabled;
  };
  root.userData.isPetalsEnabled = () => petalsEnabled;
  root.userData.getTreeLocations = () => trees;
  root.userData.dispose = () => {
    unsubscribeMode();
    unsubscribeTextures();
    trunkGeo.dispose();
    canopyMid.dispose();
    canopyBlush.dispose();
    canopyMagenta.dispose();
    fallenCarpetGeo.dispose();
    petalGeo.dispose();
    trunkMat.dispose();
    canopyMidMat.dispose();
    canopyBlushMat.dispose();
    canopyMagentaMat.dispose();
    if (canopyMidDepthMat) canopyMidDepthMat.dispose();
    if (canopyBlushDepthMat) canopyBlushDepthMat.dispose();
    fallenCarpetMat.dispose();
    fallingPetalMat.dispose();
  };
  root.userData.stats = {
    treeCount,
    petalCount: PETAL_COUNT,
    fallenCarpetCount,
    triangles: totalTriangles,
    instancedMeshes: 6,
    nanVertices,
    corridorSummary,
  };

  return root;
}
