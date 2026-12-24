import { RESIDENTIAL_TOWERS, CROWN_DEPTH } from './FengqingTowerPlan.js';
import * as THREE from 'three';
import { addCinemaMarquee } from './CinemaMarquee.js';
import { tagGlass, lightBrass } from './FengqingGlass.js';
import { curtainWalls } from '../../urban/CurtainWalls.js';
import {
  resolveFengqingDatums,
  ensureCCW,
  createCollector,
  addMeshWithEdges,
  buildStairFlight,
  buildRailingRun,
} from './FengqingKit.js';

/**
 * 阶段 4.1「风情港全区精雕」— 塔楼、商业裙房与欧秀影城主创模块（Clean-Slate）
 *
 * 导出：createFengqingTowersAndCinema(datums, mapCtx, materialLib)
 * 返回根组 `FengqingTowersAndCinemaGroup`，包含 4 个独立命名子 THREE.Group：
 *   1. FengqingNorthResidential  — 北侧 4 座标志性白框斜撑高塔住宅（132m/161m）+ 4 层沿街北裙房
 *   2. FengqingDiamondTowers     — 双子钻石斜切古铜幕墙写字楼（西钻 54.5m / 东主钻 99.2m）
 *   3. FengqingCommercialPodium  — 双钻商业裙房、北侧 4 层商业长条与逐层退台连廊
 *   4. FengqingOuxiuCinema       — 欧秀影城双坡折纸金棕网架建筑、东侧夜市折面幕墙/挑廊/三跑大台阶与南侧主入口
 */

// ---------------------------------------------------------------------------
// 实测建筑测绘坐标（+X 东，+Z 南，+Y 上，与 public/data/geometry.json 100% 同源）
// ---------------------------------------------------------------------------

const NORTH_PODIUM_RING = [
  [-559.0, 221.0],
  [-527.0, 201.0],
  [-487.0, 201.0],
  [-451.4, 223.0],
  [-450.7, 274.0],
  [-483.4, 302.1],
  [-550.0, 290.7],
];

const DIAMOND_YAW = 0.184;
const DIAMOND_TOWERS = [
  {
    id: 'West',
    x: -537.6,
    z: 368.9,
    w: 29.6,
    d: 49.8,
    height: 54.5,
    shoulder: [0.46, 0.54, 0.53, 0.50, 0.48, 0.52, 0.57, 0.51],
    roofDrop: [1.2, 0.4, 0.25, 0.1, 0.0, 1.5, 1.6, 1.4],
    topScaleW: 0.84,
    topScaleD: 0.75,
    topOffsetU: 0.3,
    topOffsetV: -0.5,
    hubRatio: 0.46,
    hubElevSouth: 0.47,
    hubElevEast: 0.47,
  },
  {
    id: 'East',
    x: -475.7,
    z: 353.1,
    w: 32.8,
    d: 49.4,
    height: 99.2,
    shoulder: [0.48, 0.56, 0.59, 0.56, 0.597, 0.432, 0.66, 0.57],
    roofDrop: [2.4, 0.0, 0.2, 1.0, 1.35, 4.0, 3.4, 2.8],
    topScaleW: 0.90,
    topScaleD: 0.89,
    topOffsetU: 0.7,
    topOffsetV: -0.5,
    hubRatio: 0.64,
    hubElevEast: 0.62,
  },
];

// 切角八边形标准底平面（顺时针或逆时针，建面时自动按质心朝外法线校准）
const DIAMOND_OCTAGON_UV = [
  [-0.42, -0.50],
  [0.40, -0.50],
  [0.50, -0.40],
  [0.50, 0.40],
  [0.40, 0.50],
  [-0.41, 0.50],
  [-0.50, 0.39],
  [-0.50, -0.39],
];

const COMMERCIAL_PODIUM_RING = [
  [-562.0, 328.0],
  [-466.0, 311.0],
  [-451.0, 374.0],
  [-476.0, 387.0],
  [-557.6, 403.4],
];

const NORTH_BAR_RING = [
  [-559.0, 329.0],
  [-465.8, 311.0],
  [-461.8, 330.0],
  [-554.0, 348.0],
];

const CONNECTOR_RING = [
  [-530.0, 340.0],
  [-491.0, 332.5],
  [-482.8, 378.5],
  [-521.6, 386.5],
];

const EAST_HALL_RING = [
  [-444.6, 408.2],
  [-427.7, 386.0],
  [-359.3, 372.4],
  [-350.1, 426.4],
  [-380.4, 432.0],
  [-439.4, 432.6],
];

// 东侧上层弧端观景挑廊轮廓 [z, outerX]
const CINEMA_GALLERY_SECTIONS = [
  [401.5, -355.9],
  [402.3, -354.7],
  [403.7, -353.3],
  [406.2, -351.4],
  [408.4, -350.1],
  [423.0, -350.1],
  [426.4, -350.1],
];

const CINEMA_GALLERY_PIERS = [
  [-353.15, 407.8],
  [-351.40, 417.0],
];

// ---------------------------------------------------------------------------
// 通用轻量几何数学辅助函数
// ---------------------------------------------------------------------------

function lerp2(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

function lerp3(a, b, t) {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

function ringCentroid(ring) {
  let sx = 0;
  let sz = 0;
  for (let i = 0; i < ring.length; i++) {
    sx += ring[i][0];
    sz += ring[i][1];
  }
  return [sx / ring.length, sz / ring.length];
}

function scaleRing(ring, factor) {
  const c = ringCentroid(ring);
  return ring.map((p) => [
    c[0] + (p[0] - c[0]) * factor,
    c[1] + (p[1] - c[1]) * factor,
  ]);
}

/**
 * 将 CCW 二维多边形沿每条边外法线做等距偏移（负值为向内缩进，正值为向外扩张）。
 */
function offsetPolygonCCW(ring, offsetDist) {
  const ccw = ensureCCW(ring);
  const n = ccw.length;
  if (n < 3) return [];
  const edges = [];
  for (let i = 0; i < n; i++) {
    const a = ccw[i];
    const b = ccw[(i + 1) % n];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz) || 1;
    // CCW (+Y 俯视逆时针) 边 a->b 外法线为 (-dz/len, dx/len)
    const nx = -dz / len;
    const nz = dx / len;
    edges.push({
      ax: a[0] + nx * offsetDist,
      az: a[1] + nz * offsetDist,
      dx: dx / len,
      dz: dz / len,
      nx,
      nz,
    });
  }
  const out = [];
  for (let i = 0; i < n; i++) {
    const prev = edges[(i - 1 + n) % n];
    const curr = edges[i];
    const denom = prev.dx * curr.dz - prev.dz * curr.dx;
    if (Math.abs(denom) < 1e-4) {
      out.push([
        ccw[i][0] + (prev.nx + curr.nx) * 0.5 * offsetDist,
        ccw[i][1] + (prev.nz + curr.nz) * 0.5 * offsetDist,
      ]);
    } else {
      const rx = curr.ax - prev.ax;
      const rz = curr.az - prev.az;
      const t = (rx * curr.dz - rz * curr.dx) / denom;
      // 限制尖角极端外扩
      const px = prev.ax + prev.dx * t;
      const pz = prev.az + prev.dz * t;
      const maxShift = Math.abs(offsetDist) * 3.0 + 0.5;
      if (Math.hypot(px - ccw[i][0], pz - ccw[i][1]) > maxShift) {
        out.push([
          ccw[i][0] + (prev.nx + curr.nx) * 0.5 * offsetDist,
          ccw[i][1] + (prev.nz + curr.nz) * 0.5 * offsetDist,
        ]);
      } else {
        out.push([px, pz]);
      }
    }
  }
  return out;
}

function triNormal(a, b, c) {
  const abx = b[0] - a[0];
  const aby = b[1] - a[1];
  const abz = b[2] - a[2];
  const acx = c[0] - a[0];
  const acy = c[1] - a[1];
  const acz = c[2] - a[2];
  const nx = aby * acz - abz * acy;
  const ny = abz * acx - abx * acz;
  const nz = abx * acy - aby * acx;
  const len = Math.hypot(nx, ny, nz) || 1;
  return [nx / len, ny / len, nz / len];
}

function outwardNormalFromRef(a, b, c, refCenter) {
  const n = triNormal(a, b, c);
  const mx = (a[0] + b[0] + c[0]) / 3 - refCenter[0];
  const my = (a[1] + b[1] + c[1]) / 3 - refCenter[1];
  const mz = (a[2] + b[2] + c[2]) / 3 - refCenter[2];
  if (n[0] * mx + n[1] * my + n[2] * mz < 0) {
    return [-n[0], -n[1], -n[2]];
  }
  return n;
}

function offsetPt(p, n, dist) {
  return [p[0] + n[0] * dist, p[1] + n[1] * dist, p[2] + n[2] * dist];
}

/**
 * 批量收集器辅助：按材质 key 延迟创建收集器，统一转 Mesh 并挂接描边。
 */
function createCollectorBag() {
  const map = new Map();
  return {
    get(key) {
      let col = map.get(key);
      if (!col) {
        col = createCollector();
        map.set(key, col);
      }
      return col;
    },
    flushToGroup(group, materialLib, configs = {}) {
      for (const [key, col] of map.entries()) {
        if (col.isEmpty()) continue;
        const cfg = configs[key] || {};
        const matKey = cfg.material || key;
        const mat = materialLib.get(matKey);
        const geo = col.toGeometry();
        if (matKey === 'fqBronzeGlass') tagGlass(geo, cfg.folds);
        addMeshWithEdges(group, geo, mat, materialLib, {
          name: cfg.name || `${group.name}_${key}`,
          castShadow: cfg.castShadow !== false,
          receiveShadow: cfg.receiveShadow !== false,
          edges: cfg.edges !== false,
          softEdges: Boolean(cfg.softEdges),
          edgeAngle: cfg.edgeAngle ?? 24,
          renderOrder: cfg.renderOrder,
          walkable: cfg.walkable,
          obstacle: cfg.obstacle,
          isThinBarrier: cfg.isThinBarrier,
        });
      }
    },
  };
}

/**
 * 沿 CCW 多边形边界构建带真实退进柱廊、玻璃窗带、层间飘板腰线与屋顶女儿墙的多层商业裙房。
 * 所有立面玻璃严格退进于柱廊与腰线内侧 >= 0.45m，零 Z-fighting。
 */
function buildRetailColonnadeBlock(bag, ring, opts) {
  const {
    baseY,
    floorY,
    corniceY,
    levels,
    parapetH = 0.85,
    insetDepth = 0.65,
    bayTarget = 4.2,
    glassKey = 'fqTowerGlass',
    stoneKey = 'fqStoneLight',
    darkKey = 'fqStoneDark',
    metalKey = 'fqMetalDark',
  } = opts;

  const outer = ensureCCW(ring);
  if (outer.length < 3) return;
  const inner = offsetPolygonCCW(outer, -insetDepth);
  const parapetInner = offsetPolygonCCW(outer, -0.45);
  const corniceOuter = offsetPolygonCCW(outer, 0.14);

  const stone = bag.get(stoneKey);
  const dark = bag.get(darkKey);
  const glass = bag.get(glassKey);
  const metal = bag.get(metalKey);

  // 1) 实心埋地基座（绝不悬空）
  const plinthTop = floorY + 0.24;
  dark.pushExtrudedPolygon(outer, baseY, plinthTop, { capTop: true, capBottom: true });

  // 2) 内退核体（封堵内部背光透空，缩进于玻璃内侧 0.35m）
  const backingRing = offsetPolygonCCW(outer, -(insetDepth + 0.35));
  if (backingRing.length >= 3) {
    dark.pushExtrudedPolygon(backingRing, plinthTop - 0.1, corniceY - 0.15, {
      capTop: true,
      capBottom: false,
    });
  }

  // 3) 层间水平飘板腰线与屋檐挑板
  const totalH = corniceY - plinthTop;
  const levelH = totalH / Math.max(1, levels);
  for (let f = 0; f < levels; f++) {
    const slabBot = plinthTop + (f + 1) * levelH - 0.62;
    const slabTop = plinthTop + (f + 1) * levelH + (f === levels - 1 ? 0.0 : 0.08);
    const slabRing = f === levels - 1 ? corniceOuter : offsetPolygonCCW(outer, 0.10);
    stone.pushExtrudedPolygon(slabRing, slabBot, slabTop, { capTop: true, capBottom: true });
  }

  // 4) 沿各条外边构建退进商铺柱廊 + 玻璃立面 + 竖向金属梃
  for (let e = 0; e < outer.length; e++) {
    const eNext = (e + 1) % outer.length;
    const a = outer[e];
    const b = outer[eNext];
    const ia = inner[e];
    const ib = inner[eNext];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const span = Math.hypot(dx, dz);
    if (span < 0.6) continue;
    const dirX = dx / span;
    const dirZ = dz / span;
    const outX = -dirZ;
    const outZ = dirX;
    const yaw = Math.atan2(-dz, dx);

    const bays = Math.max(2, Math.round(span / bayTarget));

    for (let f = 0; f < levels; f++) {
      const yLo = f === 0 ? plinthTop : plinthTop + f * levelH + 0.08;
      const yHi = plinthTop + (f + 1) * levelH - 0.62;
      if (yHi <= yLo + 0.2) continue;
      const winH = yHi - yLo;

      // 整段内退玻璃面（位于 inner 平面，朝外法线 [outX, 0, outZ]）
      glass.pushQuad(
        [ia[0], yLo, ia[1]],
        [ib[0], yLo, ib[1]],
        [ib[0], yHi, ib[1]],
        [ia[0], yHi, ia[1]],
        [outX, 0, outZ]
      );

      // 沿街实体石材立柱 + 窗间金属竖梃 + 底层入口门楣横框
      for (let j = 0; j <= bays; j++) {
        const t = j / bays;
        const px = a[0] + dx * t - outX * (insetDepth * 0.45);
        const pz = a[1] + dz * t - outZ * (insetDepth * 0.45);
        const pierW = f === 0 ? 0.52 : 0.38;
        const pierD = insetDepth * 0.92;
        stone.pushBox(px, (yLo + yHi) * 0.5, pz, pierW, winH + 0.04, pierD, yaw);

        if (j < bays) {
          const tMid = (j + 0.5) / bays;
          const mx = ia[0] + (ib[0] - ia[0]) * tMid + outX * 0.09;
          const mz = ia[1] + (ib[1] - ia[1]) * tMid + outZ * 0.09;
          metal.pushBox(mx, (yLo + yHi) * 0.5, mz, 0.09, winH - 0.04, 0.12, yaw);

          if (f === 0 && j % 3 === 1 && winH > 2.8) {
            const bayLen = span / bays;
            metal.pushBox(mx, yLo + 2.55, mz, Math.max(0.4, bayLen - pierW - 0.08), 0.11, 0.14, yaw);
          }
        }
      }
    }
  }

  // 5) 屋顶实心底板 + 四周女儿墙压顶（带真实内凹层次）
  if (parapetH > 0.05 && parapetInner.length >= 3) {
    dark.pushExtrudedPolygon(parapetInner, corniceY - 0.25, corniceY + 0.05, {
      capTop: true,
      capBottom: false,
    });
    stone.pushExtrudedPolygon(corniceOuter, corniceY, corniceY + parapetH, {
      capTop: true,
      capBottom: true,
      holes: [parapetInner],
    });
  } else {
    stone.pushExtrudedPolygon(corniceOuter, corniceY - 0.2, corniceY + 0.05, {
      capTop: true,
      capBottom: false,
    });
  }
}

// ---------------------------------------------------------------------------
// 子组 1：FengqingNorthResidential（北侧 4 座标志性高塔住宅 + 4 层沿街北裙房）
// ---------------------------------------------------------------------------

function buildNorthResidentialGroup(datums, materialLib) {
  const group = new THREE.Group();
  group.name = 'FengqingNorthResidential';

  const siteY = datums.siteDatum;
  const bag = createCollectorBag();

  // 1) 4 层沿街北裙房（基座稳稳嵌入 siteDatum - 1.5m）
  buildRetailColonnadeBlock(bag, NORTH_PODIUM_RING, {
    baseY: siteY - 1.5,
    floorY: siteY + 0.05,
    corniceY: siteY + 18.8,
    levels: 4,
    parapetH: 0.85,
    insetDepth: 0.72,
    bayTarget: 4.3,
    glassKey: 'fqTowerGlass',
    stoneKey: 'fqStoneLight',
    darkKey: 'fqStoneDark',
    metalKey: 'fqMetalDark',
  });

  // 2) 四座标志性高塔住宅（西双塔 H=132m，东双塔 H=161m）
  const whiteCol = bag.get('fqTowerWhite');
  const residential = curtainWalls(materialLib);
  const glassCol = residential(0x365365);
  const finCol = bag.get('fqMetalDark');
  const stoneLightCol = bag.get('fqStoneLight');
  const stoneDarkCol = bag.get('fqStoneDark');

  for (const tower of RESIDENTIAL_TOWERS) {
    // 保持每个角点与对应斜坡顶冠高度的一一映射
    const raw = tower.corners;
    const ccwCheck = ensureCCW(raw);
    const isFlipped =
      Math.hypot(ccwCheck[0][0] - raw[0][0], ccwCheck[0][1] - raw[0][1]) > 1e-3 ||
      Math.hypot(ccwCheck[1][0] - raw[1][0], ccwCheck[1][1] - raw[1][1]) > 1e-3;

    const corners = isFlipped ? [...raw].reverse() : [...raw];
    const drops = isFlipped ? [...tower.crownDrop].reverse() : [...tower.crownDrop];

    const baseAnchorY = siteY + 18.0; // 深插北裙房内部 1.5m，杜绝任何悬空缝
    const podiumDeckY = siteY + 19.35;
    const upperFloorY = siteY + tower.height - CROWN_DEPTH;
    const crownTips = corners.map((p, idx) => [p[0], siteY + tower.height - drops[idx], p[1]]);

    // 分层严格错开（从内到外，保证层间净距 >= 0.14m，零 Z-fighting）：
    //   - 实心主筒体：向内缩进 0.56m
    //   - 玻璃窗带壳：向内缩进 0.34m（比实心主筒体凸出 0.22m）
    //   - 竖向遮阳肋：位于向内缩进 0.14m 处（比玻璃凸出 0.20m）
    //   - 巨型白色外框架 & 3 层斜向巨撑：位于外轮廓向外 +0.26m 处（比遮阳肋凸出 0.40m）
    const shaftRing = offsetPolygonCCW(corners, -0.56);
    const glassRing = offsetPolygonCCW(corners, -0.34);
    const finRing = offsetPolygonCCW(corners, -0.14);
    const frameRing = offsetPolygonCCW(corners, 0.26);
    const coreRing = scaleRing(corners, 0.62);

    // 2a) 主楼实体核体（白膜/三渲二均呈现温润淡石白内核）
    stoneLightCol.pushExtrudedPolygon(shaftRing, baseAnchorY, upperFloorY, {
      capTop: true,
      capBottom: false,
    });

    // 2b) 屋顶内凹设备核心筒（藏于 9.6m 镂空白色斜坡顶冠内）
    stoneDarkCol.pushExtrudedPolygon(coreRing, upperFloorY - 0.3, upperFloorY + 3.8, {
      capTop: true,
      capBottom: false,
    });
    const capRing = scaleRing(coreRing, 0.82);
    stoneLightCol.pushExtrudedPolygon(capRing, upperFloorY + 3.8, upperFloorY + 5.1, {
      capTop: true,
      capBottom: false,
    });

    // 2c) 各立面玻璃窗带 + 密排竖向遮阳肋 + 巨型白框柱梁 + 3 层交叉斜向巨撑 + 9.6m 镂空斜坡顶冠
    const tierLevels = [
      podiumDeckY + 0.6,
      podiumDeckY + 0.6 + (upperFloorY - (podiumDeckY + 0.6)) * 0.33,
      podiumDeckY + 0.6 + (upperFloorY - (podiumDeckY + 0.6)) * 0.67,
      upperFloorY,
    ];

    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      const ga = glassRing[i];
      const gb = glassRing[j];
      const fa = finRing[i];
      const fb = finRing[j];
      const ma = frameRing[i];
      const mb = frameRing[j];

      const edgeDx = mb[0] - ma[0];
      const edgeDz = mb[1] - ma[1];
      const edgeLen = Math.hypot(edgeDx, edgeDz) || 1;
      const outX = -edgeDz / edgeLen;
      const outZ = edgeDx / edgeLen;

      // 连续蓝灰幕墙压住楼板，保留外侧竖肋和白色斜撑。窗格、楼板阴影与室内灯合为一片。
      glassCol.pushQuad(
        [ga[0], podiumDeckY, ga[1]],
        [gb[0], podiumDeckY, gb[1]],
        [gb[0], upperFloorY, gb[1]],
        [ga[0], upperFloorY, ga[1]],
        [outX, 0, outZ]
      );

      // 密排竖向遮阳肋（沿立面每 ~1.75m 一根真 3D 矩形竖肋）
      const finLen = Math.hypot(fb[0] - fa[0], fb[1] - fa[1]);
      const finBays = Math.max(3, Math.round(finLen / 1.75));
      for (let n = 1; n < finBays; n++) {
        const t = n / finBays;
        const fp = lerp2(fa, fb, t);
        finCol.pushStrut(
          [fp[0], podiumDeckY + 0.2, fp[1]],
          [fp[0], upperFloorY - 0.15, fp[1]],
          0.16,
          0.22
        );
      }

      // 白色巨型角柱（贯通裙房顶直至 9.6m 镂空斜坡顶冠尖端）
      const crownA = [ma[0], crownTips[i][1], ma[1]];
      const crownB = [mb[0], crownTips[j][1], mb[1]];
      whiteCol.pushStrut([ma[0], baseAnchorY, ma[1]], crownA, 1.32, 1.32);

      // 顶冠斜坡大梁 & 顶层楼板环梁 & 底部锚固环梁
      whiteCol.pushStrut(crownA, crownB, 1.22, 1.15);
      whiteCol.pushStrut([ma[0], upperFloorY, ma[1]], [mb[0], upperFloorY, mb[1]], 1.05, 0.98);
      whiteCol.pushStrut([ma[0], podiumDeckY + 0.6, ma[1]], [mb[0], podiumDeckY + 0.6, mb[1]], 0.96, 0.92);

      // 中间两道转换腰梁
      whiteCol.pushStrut([ma[0], tierLevels[1], ma[1]], [mb[0], tierLevels[1], mb[1]], 0.78, 0.72);
      whiteCol.pushStrut([ma[0], tierLevels[2], ma[1]], [mb[0], tierLevels[2], mb[1]], 0.78, 0.72);

      // 3 层外露交叉斜向巨撑（显著凸出于玻璃幕墙，跨江远眺清晰可辨）
      for (let k = 0; k < 3; k++) {
        const y0 = tierLevels[k];
        const y1 = tierLevels[k + 1];
        const rev = (i + k) % 2 === 1;
        const pStart = rev ? [mb[0], y0, mb[1]] : [ma[0], y0, ma[1]];
        const pEnd = rev ? [ma[0], y1, ma[1]] : [mb[0], y1, mb[1]];
        whiteCol.pushStrut(pStart, pEnd, 0.82, 0.74);

        // 辅交叉斜撑（微错开外侧 0.08m 避免交叉点共面闪面，形成精致巨型 X 桁架）
        const pAltStart = rev ? [ma[0], y0, ma[1]] : [mb[0], y0, mb[1]];
        const pAltEnd = rev ? [mb[0], y1, mb[1]] : [ma[0], y1, ma[1]];
        whiteCol.pushStrut(
          [pAltStart[0] + outX * 0.09, pAltStart[1], pAltStart[2] + outZ * 0.09],
          [pAltEnd[0] + outX * 0.09, pAltEnd[1], pAltEnd[2] + outZ * 0.09],
          0.46,
          0.46
        );
      }

      // 9.6m 镂空白色斜坡顶冠内部斜撑与中柱
      const midXZ = lerp2(ma, mb, 0.5);
      const midCrownY = (crownA[1] + crownB[1]) * 0.5;
      whiteCol.pushStrut([midXZ[0], upperFloorY, midXZ[1]], crownB, 0.68, 0.64);
      whiteCol.pushStrut([midXZ[0], upperFloorY, midXZ[1]], [midXZ[0], midCrownY, midXZ[1]], 0.54, 0.54);
    }

    // 顶冠对角空间系梁（增强俯瞰镂空雕塑感）
    const c0 = [frameRing[0][0], crownTips[0][1], frameRing[0][1]];
    const c1 = [frameRing[1][0], crownTips[1][1], frameRing[1][1]];
    const c2 = [frameRing[2][0], crownTips[2][1], frameRing[2][1]];
    const c3 = [frameRing[3][0], crownTips[3][1], frameRing[3][1]];
    whiteCol.pushStrut(lerp3(c0, c1, 0.5), lerp3(c2, c3, 0.5), 0.72, 0.72);
    whiteCol.pushStrut(lerp3(c1, c2, 0.5), lerp3(c3, c0, 0.5), 0.72, 0.72);
  }

  residential.install(group,'NorthRes_CurtainWalls');
  bag.flushToGroup(group, materialLib, {
    fqTowerWhite: { name: 'NorthRes_WhiteMegaFrame', edgeAngle: 26 },
    fqTowerGlass: { name: 'NorthRes_WindowBands', edges: false },
    fqMetalDark: { name: 'NorthRes_ShadingFins', edges: false },
    fqStoneLight: { name: 'NorthRes_PodiumAndShafts', edgeAngle: 24 },
    fqStoneDark: { name: 'NorthRes_PlinthAndCores', edgeAngle: 26 },
  });

  return group;
}

// ---------------------------------------------------------------------------
// 子组 2：FengqingDiamondTowers（风情港标志性双子钻石斜切幕墙写字楼）
// ---------------------------------------------------------------------------

function buildDiamondTowersGroup(datums, materialLib) {
  const group = new THREE.Group();
  group.name = 'FengqingDiamondTowers';

  const siteY = datums.siteDatum;
  const cosY = Math.cos(DIAMOND_YAW);
  const sinY = Math.sin(DIAMOND_YAW);

  const bag = createCollectorBag();
  const glassCol = bag.get('fqBronzeGlass');
  const folds = [];
  const frameCol = bag.get('fqBronzeFrame');
  const stoneLightCol = bag.get('fqStoneLight');
  const stoneDarkCol = bag.get('fqStoneDark');
  const metalCol = bag.get('fqMetalDark');
  const whiteCol = bag.get('fqTowerWhite');

  for (const site of DIAMOND_TOWERS) {
    const { w, d, height } = site;
    const locate = (u, v, yWorld) => [
      site.x + cosY * u + sinY * v,
      yWorld,
      site.z - sinY * u + cosY * v,
    ];
    const skinRing = (scaleW, scaleD, elevSpec, du = 0, dv = 0) =>
      DIAMOND_OCTAGON_UV.map(([u, v], idx) => {
        const relY = Array.isArray(elevSpec) ? elevSpec[idx] : elevSpec;
        return locate(w * u * scaleW + du, d * v * scaleD + dv, siteY + relY);
      });

    const bottom = skinRing(0.94, 0.95, 2.1);
    const middle = skinRing(
      1.14,
      1.04,
      site.shoulder.map((ratio) => height * ratio),
      -0.5,
      0.7
    );
    const top = skinRing(
      site.topScaleW,
      site.topScaleD,
      site.roofDrop.map((drop) => height - drop),
      site.topOffsetU,
      site.topOffsetV
    );

    const towerCenter = [site.x, siteY + height * 0.5, site.z];

    // 1) 实心切角八边形基座（深埋 siteDatum - 1.5m，杜绝悬空）
    const plinthBot2D = skinRing(0.96, 0.97, -1.5).map((p) => [p[0], p[2]]);
    const plinthTop2D = bottom.map((p) => [p[0], p[2]]);
    stoneDarkCol.pushPrism(plinthBot2D, siteY - 1.5, plinthTop2D, siteY + 2.15, {
      capTop: true,
      capBottom: true,
    });

    // 2) 内部楼层板核体（严格内缩 15%，透过半透明古铜玻璃显现建筑楼层节奏，绝不接触外幕墙）
    const floorStep = 4.6;
    const maxSlabY = Math.min(...top.map((p) => p[1])) - 2.2;
    for (let y = siteY + 5.8; y < maxSlabY; y += floorStep) {
      const rel = (y - siteY) / height;
      const envScale = rel < 0.52 ? 0.80 + (rel / 0.52) * 0.10 : 0.90 - ((rel - 0.52) / 0.48) * 0.14;
      const slabRing = DIAMOND_OCTAGON_UV.map(([u, v]) => {
        const p = locate(w * u * envScale, d * v * envScale, y);
        return [p[0], p[2]];
      });
      stoneDarkCol.pushExtrudedPolygon(slabRing, y - 0.22, y + 0.22, {
        capTop: true,
        capBottom: true,
      });
    }

    // 辅助函数：压入单个钻石折面玻璃 + 外移 >= 0.09m 的古铜斜棱网格骨架（彻底杜绝 Z-fighting）
    const pushDiamondFacet = (a, b, c, subdivisions = 3, tone = null) => {
      const n = outwardNormalFromRef(a, b, c, towerCenter);
      const prev = glassCol.triangleCount;
      glassCol.pushTri(a, b, c, n);
      if (glassCol.triangleCount === prev) return;
      folds.push(tone ?? THREE.MathUtils.clamp(0.39 + n[1] * 3.53 - Math.abs(n[0]) * 0.23, 0.09, 0.9));

      // 古铜斜棱骨架严格沿面外法线偏置 +0.095m
      const off = 0.095;
      const oa = offsetPt(a, n, off);
      const ob = offsetPt(b, n, off);
      const oc = offsetPt(c, n, off);

      // 在每个大三角钻石面上拉出精致的斜棱细分网格（平行于两条主棱边，形成典型钻石幕墙纹理）
      if (subdivisions >= 2) {
        for (let s = 1; s < subdivisions; s++) {
          const t = s / subdivisions;
          frameCol.pushStrut(lerp3(oa, ob, t), lerp3(oa, oc, t), 0.11, 0.09);
          frameCol.pushStrut(lerp3(ob, oa, t), lerp3(ob, oc, t), 0.11, 0.09);
        }
      }
    };

    // 辅助函数：沿主折棱压入加粗古铜结构脊条（同样朝外偏置 +0.11m）
    const pushMajorRidge = (a, b, thickness = 0.24) => {
      const mx = (a[0] + b[0]) * 0.5 - towerCenter[0];
      const mz = (a[2] + b[2]) * 0.5 - towerCenter[2];
      const ml = Math.hypot(mx, mz) || 1;
      const off = 0.11;
      const oa = [a[0] + (mx / ml) * off, a[1], a[2] + (mz / ml) * off];
      const ob = [b[0] + (mx / ml) * off, b[1], b[2] + (mz / ml) * off];
      frameCol.pushStrut(oa, ob, thickness, thickness);
    };

    // 3) 8 个切角八边形立面钻石折面 + 东南双面折凸棱角枢纽（i === 2 东面，i === 4 南面）
    for (let i = 0; i < 8; i++) {
      const j = (i + 1) % 8;
      pushMajorRidge(bottom[i], middle[i], 0.26);
      pushMajorRidge(middle[i], top[i], 0.26);
      pushMajorRidge(top[i], top[j], 0.28);
      pushMajorRidge(bottom[i], bottom[j], 0.22);

      if (site.id === 'East' && i === 4) {
        // 从江心望去，东塔南立面的金色切面尖角朝东。折线的两个中间点
        // 落在原外棱上，侧面及塔脚不用补缝，底座和通行范围保持原样。
        const left = lerp3(middle[j], top[j], 0.506);
        const right = lerp3(bottom[i], middle[i], 0.527);
        const panels = [
          [top[j], top[i], middle[i], 0.16],
          [top[j], middle[i], left, 0.12],
          [left, middle[i], middle[j], 0.99],
          [middle[j], middle[i], right, 0.074],
          [middle[j], right, bottom[i], 0.14],
          [middle[j], bottom[i], bottom[j], 0.51],
        ];
        for (const [a, b, c, tone] of panels) pushDiamondFacet(a, b, c, 1, tone);
        pushMajorRidge(left, middle[i], 0.208);
        pushMajorRidge(middle[i], middle[j], 0.245);
        pushMajorRidge(middle[j], right, 0.228);
        pushMajorRidge(middle[j], bottom[i], 0.19);
      } else if (i === 2 || i === 4) {
        // 东南标志性折凸棱角玻璃枢纽（+1.75m 强雕塑折凸）
        const hub = lerp3(middle[i], middle[j], site.hubRatio);
        const dir = i === 4 ? [sinY, cosY] : [cosY, -sinY];
        hub[0] += dir[0] * 1.75;
        hub[2] += dir[1] * 1.75;
        hub[1] = siteY + height * (i === 4 ? site.hubElevSouth : site.hubElevEast);

        const loop = [bottom[i], middle[i], top[i], top[j], middle[j], bottom[j]];
        for (let k = 0; k < loop.length; k++) {
          const p0 = loop[k];
          const p1 = loop[(k + 1) % loop.length];
          const tones = [0.146, 0.837, 0.951, 0.91, 0.126, 0.072];
          pushDiamondFacet(p0, p1, hub, i === 4 ? 1 : 2, i === 4 ? tones[k] : null);
          pushMajorRidge(p0, hub, 0.22);
        }
      } else {
        // 标准钻石外扩肩部与收分上段（每面 4 块斜切三角折面 + 中腰折棱）
        const subDiv = i % 2 === 0 ? 3 : 2;
        pushDiamondFacet(bottom[i], middle[i], middle[j], subDiv);
        pushDiamondFacet(bottom[i], middle[j], bottom[j], subDiv);
        pushDiamondFacet(middle[i], top[i], top[j], subDiv);
        pushDiamondFacet(middle[i], top[j], middle[j], subDiv);
        pushMajorRidge(middle[i], middle[j], 0.22);
        pushMajorRidge(bottom[i], middle[j], 0.16);
        pushMajorRidge(middle[i], top[j], 0.16);
      }
    }

    // 4) 内凹不对称屋顶女儿墙 + 冷却塔与机房
    const deckY = Math.min(...top.map((p) => p[1])) - 1.05;
    const deckCenter = locate(0, 0, deckY);
    const innerRim = top.map((p) => [
      p[0] * 0.945 + deckCenter[0] * 0.055,
      p[1],
      p[2] * 0.945 + deckCenter[2] * 0.055,
    ]);
    const deckRim = innerRim.map((p) => [p[0], deckY, p[2]]);

    for (let i = 0; i < top.length; i++) {
      const j = (i + 1) % top.length;
      // 屋顶古铜斜切压顶帽沿
      frameCol.pushQuad(top[i], top[j], innerRim[j], innerRim[i], [0, 1, 0]);
      // 女儿墙内侧石材壁（法线朝向屋顶中心）
      const inwardN = [
        deckCenter[0] - (innerRim[i][0] + innerRim[j][0]) * 0.5,
        0,
        deckCenter[2] - (innerRim[i][2] + innerRim[j][2]) * 0.5,
      ];
      stoneLightCol.pushQuad(innerRim[i], innerRim[j], deckRim[j], deckRim[i], inwardN);
      // 屋顶深色地坪板
      stoneDarkCol.pushTri(deckCenter, deckRim[i], deckRim[j], [0, 1, 0]);
    }

    // 屋顶机电房、风道与 3 组双风机冷却塔
    const addPlantBox = (col, u, v, yBot, sx, sy, sz) => {
      const p = locate(u, v, yBot + sy * 0.5);
      col.pushBox(p[0], p[1], p[2], sx, sy, sz, DIAMOND_YAW);
    };
    addPlantBox(stoneLightCol, -w * 0.17, -d * 0.12, deckY, 4.5, 1.9, 7.4);
    addPlantBox(metalCol, -w * 0.17, -d * 0.12, deckY + 1.9, 4.7, 0.16, 7.6);
    addPlantBox(metalCol, 0.35, -1.8, deckY, 1.1, 0.52, 16.0);

    for (let k = 0; k < 3; k++) {
      const u = w * 0.15;
      const v = (k - 1) * 4.6;
      addPlantBox(stoneDarkCol, u, v, deckY, 2.4, 0.22, 3.4);
      addPlantBox(whiteCol, u, v, deckY + 0.22, 2.2, 1.0, 3.2);
      for (const dv of [-0.75, 0.75]) {
        const fc = locate(u, v + dv, deckY + 1.22);
        metalCol.pushCylinder(fc[0], fc[1], fc[2], 0.58, 0.54, 0.24, 10);
      }
    }
  }

  bag.flushToGroup(group, materialLib, {
    fqBronzeGlass: { name: 'DiamondTowers_CurtainGlass', edges: false, folds },
    fqBronzeFrame: { name: 'DiamondTowers_BronzeDiagrid', edgeAngle: 28 },
    fqStoneLight: { name: 'DiamondTowers_ParapetAndPlant', edgeAngle: 24, isThinBarrier: true },
    fqStoneDark: { name: 'DiamondTowers_PlinthAndSlabs', edgeAngle: 24 },
    fqMetalDark: { name: 'DiamondTowers_RoofEquipment', edges: false },
    fqTowerWhite: { name: 'DiamondTowers_CoolingTowers', edgeAngle: 24 },
  });

  return group;
}

// ---------------------------------------------------------------------------
// 子组 3：FengqingCommercialPodium（双钻商业裙房、北侧商业长条与退台连廊）
// ---------------------------------------------------------------------------

function buildCommercialPodiumGroup(datums, materialLib) {
  const group = new THREE.Group();
  group.name = 'FengqingCommercialPodium';

  const siteY = datums.siteDatum;
  const shopFloor = datums.shopFloor; // siteDatum + 0.95 (-1.25m)
  const bag = createCollectorBag();

  const stoneLight = bag.get('fqStoneLight');
  const stoneDark = bag.get('fqStoneDark');
  const bronzeGlass = bag.get('fqBronzeGlass');
  const bronzeFrame = bag.get('fqBronzeFrame');
  const towerGlass = bag.get('fqTowerGlass');
  const metal = bag.get('fqMetalDark');

  // 1) 商业前场大底台 commercialPodium（深埋至 siteDatum - 1.5m，顶面精确落于 shopFloor）
  const podiumOuter = ensureCCW(COMMERCIAL_PODIUM_RING);
  stoneDark.pushExtrudedPolygon(podiumOuter, siteY - 1.5, shopFloor - 0.14, {
    capTop: true,
    capBottom: true,
  });
  stoneLight.pushExtrudedPolygon(podiumOuter, shopFloor - 0.14, shopFloor, {
    capTop: true,
    capBottom: false,
  });

  // 2) 北侧 4 层商业长条 northBar（与双钻北侧衔接，+0.95..+19.6m）
  buildRetailColonnadeBlock(bag, NORTH_BAR_RING, {
    baseY: shopFloor - 0.6,
    floorY: shopFloor,
    corniceY: siteY + 18.6,
    levels: 4,
    parapetH: 1.0,
    insetDepth: 0.62,
    bayTarget: 4.1,
    glassKey: 'fqTowerGlass',
    stoneKey: 'fqStoneLight',
    darkKey: 'fqStoneDark',
    metalKey: 'fqMetalDark',
  });

  // 3) 双塔间逐层退台商业连廊 connector
  // 3a) 1F 商业底商柱廊（shopFloor .. siteDatum + 5.7）
  buildRetailColonnadeBlock(bag, CONNECTOR_RING, {
    baseY: shopFloor - 0.6,
    floorY: shopFloor,
    corniceY: siteY + 5.7,
    levels: 1,
    parapetH: 0.0,
    insetDepth: 0.65,
    bayTarget: 3.9,
    glassKey: 'fqBronzeGlass',
    stoneKey: 'fqStoneLight',
    darkKey: 'fqStoneDark',
    metalKey: 'fqMetalDark',
  });

  // 3b) 1F 南向挑出 1.45m 入口大厅雨棚（沿 connector[2] -> connector[3] 朝南悬挑）
  const southA = CONNECTOR_RING[2]; // [-482.8, 378.5]
  const southB = CONNECTOR_RING[3]; // [-521.6, 386.5]
  const sdx = southB[0] - southA[0];
  const sdz = southB[1] - southA[1];
  const sLen = Math.hypot(sdx, sdz) || 1;
  // 朝南外法线（(sdz, -sdx) 若 Z < 0 则翻转）
  let snx = sdz / sLen;
  let snz = -sdx / sLen;
  if (snz < 0) {
    snx = -snx;
    snz = -snz;
  }
  const canopyReach = 1.45;
  const canopyRing = [
    southA,
    southB,
    [southB[0] + snx * canopyReach, southB[1] + snz * canopyReach],
    [southA[0] + snx * canopyReach, southA[1] + snz * canopyReach],
  ];
  stoneLight.pushExtrudedPolygon(canopyRing, siteY + 4.81, siteY + 5.18, {
    capTop: true,
    capBottom: true,
  });
  // 雨棚前缘古铜包边与拉杆
  const lipA = [southA[0] + snx * (canopyReach + 0.07), siteY + 5.0, southA[1] + snz * (canopyReach + 0.07)];
  const lipB = [southB[0] + snx * (canopyReach + 0.07), siteY + 5.0, southB[1] + snz * (canopyReach + 0.07)];
  bronzeFrame.pushStrut(lipA, lipB, 0.14, 0.38);

  const rodCount = 7;
  for (let r = 1; r < rodCount; r++) {
    const t = r / rodCount;
    const basePt = lerp2(southA, southB, t);
    const tipPt = [basePt[0] + snx * (canopyReach - 0.12), siteY + 5.16, basePt[1] + snz * (canopyReach - 0.12)];
    const anchorPt = [basePt[0] - snx * 0.05, siteY + 6.45, basePt[1] - snz * 0.05];
    metal.pushTube(anchorPt, tipPt, 0.045, 6);
  }

  // 3c) 逐层退台商业连廊体块 + 横向玻璃窗带 + 屋面护栏
  const connCCW = ensureCCW(CONNECTOR_RING);
  const tier2Ring = offsetPolygonCCW(connCCW, -0.05);
  const tier2Deck = offsetPolygonCCW(connCCW, 0.18);
  const tier3Ring = offsetPolygonCCW(connCCW, -1.35);
  const tier3Deck = offsetPolygonCCW(connCCW, -1.10);
  const tier4Ring = scaleRing(connCCW, 0.84);

  // 2F 实体体量 (+5.7 .. +10.8) 与飘板 (+10.8 .. +12.05)
  stoneDark.pushExtrudedPolygon(tier2Ring, siteY + 5.7, siteY + 10.8, { capTop: true, capBottom: false });
  stoneLight.pushExtrudedPolygon(tier2Deck, siteY + 10.8, siteY + 12.05, { capTop: true, capBottom: true });

  // 3F 退台体量 (+12.05 .. +17.7) 与飘板 (+17.7 .. +19.65)
  stoneDark.pushExtrudedPolygon(tier3Ring, siteY + 12.05, siteY + 17.7, { capTop: true, capBottom: false });
  stoneLight.pushExtrudedPolygon(tier3Deck, siteY + 17.7, siteY + 19.65, { capTop: true, capBottom: true });

  // 4F 屋面天窗连廊 (+19.65 .. +22.1)
  stoneLight.pushExtrudedPolygon(tier4Ring, siteY + 19.65, siteY + 21.8, { capTop: true, capBottom: false });

  // 南向 2F / 3F 横向玻璃窗带（与背后石材体量正向错开 +0.09m，再叠 +0.07m 古铜竖梃，绝无 Z-fighting）
  const addConnectorRibbon = (insetDist, yLo, yHi) => {
    const ra = [southA[0] - snx * insetDist, southA[1] - snz * insetDist];
    const rb = [southB[0] - snx * insetDist, southB[1] - snz * insetDist];
    const gOff = 0.09;
    const mOff = 0.16;
    const ga = [ra[0] + snx * gOff, ra[1] + snz * gOff];
    const gb = [rb[0] + snx * gOff, rb[1] + snz * gOff];
    bronzeGlass.pushQuad(
      [ga[0], yLo, ga[1]],
      [gb[0], yLo, gb[1]],
      [gb[0], yHi, gb[1]],
      [ga[0], yHi, ga[1]],
      [snx, 0, snz]
    );
    const span = Math.hypot(rb[0] - ra[0], rb[1] - ra[1]);
    const bays = Math.max(4, Math.round(span / 1.75));
    for (let k = 0; k <= bays; k++) {
      const t = k / bays;
      const p = lerp2(ra, rb, t);
      bronzeFrame.pushStrut(
        [p[0] + snx * mOff, yLo - 0.04, p[1] + snz * mOff],
        [p[0] + snx * mOff, yHi + 0.04, p[1] + snz * mOff],
        0.10,
        0.10
      );
    }
    // 上下水平古铜窗框
    bronzeFrame.pushStrut(
      [ra[0] + snx * mOff, yLo, ra[1] + snz * mOff],
      [rb[0] + snx * mOff, yLo, rb[1] + snz * mOff],
      0.11,
      0.12
    );
    bronzeFrame.pushStrut(
      [ra[0] + snx * mOff, yHi, ra[1] + snz * mOff],
      [rb[0] + snx * mOff, yHi, rb[1] + snz * mOff],
      0.11,
      0.12
    );
  };
  addConnectorRibbon(0.05, siteY + 6.3, siteY + 10.35);
  addConnectorRibbon(1.35, siteY + 12.45, siteY + 17.25);

  // 退台露台屋面护栏（2F 露台边缘与 3F 屋面边缘）
  const rail2Start = [southA[0] + snx * 0.05, southA[1] + snz * 0.05];
  const rail2End = [southB[0] + snx * 0.05, southB[1] + snz * 0.05];
  buildRailingRun(metal, [rail2Start, rail2End], siteY + 12.05, {
    height: 1.12,
    bars: 4,
    postSpacing: 2.1,
  });

  const rail3Start = [southA[0] - snx * 1.18, southA[1] - snz * 1.18];
  const rail3End = [southB[0] - snx * 1.18, southB[1] - snz * 1.18];
  buildRailingRun(metal, [rail3Start, rail3End], siteY + 19.65, {
    height: 1.12,
    bars: 4,
    postSpacing: 2.1,
  });

  // 屋顶中央双坡采光天窗连廊（位于 tier4Ring 顶面 +21.8m）
  const cMid = ringCentroid(CONNECTOR_RING);
  const skyDirX = -sdx / sLen;
  const skyDirZ = -sdz / sLen;
  const skyHalfL = 13.5;
  const skyHalfW = 4.6;
  const skyBaseY = siteY + 21.82;
  const skyPeakY = siteY + 23.85;

  const skyPt = (u, v, y) => [
    cMid[0] + skyDirX * u + snx * v,
    y,
    cMid[1] + skyDirZ * u + snz * v,
  ];

  // 天窗基座框
  const skyRing2D = [
    [cMid[0] - skyDirX * skyHalfL - snx * skyHalfW, cMid[1] - skyDirZ * skyHalfL - snz * skyHalfW],
    [cMid[0] + skyDirX * skyHalfL - snx * skyHalfW, cMid[1] + skyDirZ * skyHalfL - snz * skyHalfW],
    [cMid[0] + skyDirX * skyHalfL + snx * skyHalfW, cMid[1] + skyDirZ * skyHalfL + snz * skyHalfW],
    [cMid[0] - skyDirX * skyHalfL + snx * skyHalfW, cMid[1] - skyDirZ * skyHalfL + snz * skyHalfW],
  ];
  stoneDark.pushExtrudedPolygon(skyRing2D, skyBaseY - 0.15, skyBaseY + 0.35, {
    capTop: true,
    capBottom: false,
  });

  const eN0 = skyPt(-skyHalfL, -skyHalfW, skyBaseY + 0.35);
  const eN1 = skyPt(skyHalfL, -skyHalfW, skyBaseY + 0.35);
  const eS0 = skyPt(-skyHalfL, skyHalfW, skyBaseY + 0.35);
  const eS1 = skyPt(skyHalfL, skyHalfW, skyBaseY + 0.35);
  const r0 = skyPt(-skyHalfL, 0, skyPeakY);
  const r1 = skyPt(skyHalfL, 0, skyPeakY);

  towerGlass.pushQuad(eS0, eS1, r1, r0, [snx, 1, snz]);
  towerGlass.pushQuad(eN1, eN0, r0, r1, [-snx, 1, -snz]);
  towerGlass.pushTri(eS0, r0, eN0, [-skyDirX, 0, -skyDirZ]);
  towerGlass.pushTri(eN1, r1, eS1, [skyDirX, 0, skyDirZ]);

  // 天窗钢构脊梁与 7 榀人字肋（偏置 +0.08m 防闪面）
  metal.pushStrut(
    [r0[0], r0[1] + 0.08, r0[2]],
    [r1[0], r1[1] + 0.08, r1[2]],
    0.16,
    0.16
  );
  const skyBays = 6;
  for (let b = 0; b <= skyBays; b++) {
    const u = -skyHalfL + (2 * skyHalfL * b) / skyBays;
    const pS = skyPt(u, skyHalfW, skyBaseY + 0.43);
    const pN = skyPt(u, -skyHalfW, skyBaseY + 0.43);
    const pR = skyPt(u, 0, skyPeakY + 0.08);
    metal.pushStrut(pS, pR, 0.12, 0.12);
    metal.pushStrut(pN, pR, 0.12, 0.12);
  }

  bag.flushToGroup(group, materialLib, {
    fqStoneLight: { name: 'CommercialPodium_StoneMass', edgeAngle: 24 },
    fqStoneDark: { name: 'CommercialPodium_PlinthAndSpandrels', edgeAngle: 24 },
    fqBronzeGlass: { name: 'CommercialPodium_BronzeGlazing', edges: false },
    fqBronzeFrame: { name: 'CommercialPodium_BronzeFrames', edges: false },
    fqTowerGlass: { name: 'CommercialPodium_SkylightAndRetailGlass', edges: false },
    fqMetalDark: { name: 'CommercialPodium_RailingsAndTruss', edges: false },
  });

  return group;
}

// ---------------------------------------------------------------------------
// 子组 4：FengqingOuxiuCinema（欧秀影城折面金棕网架建筑）
// ---------------------------------------------------------------------------

/**
 * 2D 凸多边形与矩形孔洞的差集裁剪（沿 x=xMin/xMax, y=yMin/yMax 逐边切割）。
 * 输入顶点格式：[u, v, x, y, z]（其中 u, v 为立面二维裁剪坐标）。
 * 返回 { outside: Array<Array<vertex>>, inside: Array<vertex> }。
 */
function clipPolyByRect(poly, uMin, uMax, vMin, vMax) {
  function splitHalfPlane(pts, evalFn) {
    const pos = [];
    const neg = [];
    const n = pts.length;
    if (n < 3) return { pos, neg };
    for (let i = 0; i < n; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % n];
      const da = evalFn(a);
      const db = evalFn(b);
      if (da >= -1e-6) pos.push(a);
      if (da <= 1e-6) neg.push(a);
      if ((da > 1e-6 && db < -1e-6) || (da < -1e-6 && db > 1e-6)) {
        const t = da / (da - db);
        const mid = [
          a[0] + (b[0] - a[0]) * t,
          a[1] + (b[1] - a[1]) * t,
          a[2] + (b[2] - a[2]) * t,
          a[3] + (b[3] - a[3]) * t,
          a[4] + (b[4] - a[4]) * t,
        ];
        pos.push(mid);
        neg.push(mid);
      }
    }
    return { pos: pos.length >= 3 ? pos : [], neg: neg.length >= 3 ? neg : [] };
  }

  const outside = [];
  let rem = poly;

  const planes = [
    (p) => uMin - p[0], // u < uMin -> pos is outside
    (p) => p[0] - uMax, // u > uMax -> pos is outside
    (p) => vMin - p[1], // v < vMin -> pos is outside
    (p) => p[1] - vMax, // v > vMax -> pos is outside
  ];

  for (const fn of planes) {
    if (rem.length < 3) break;
    const { pos, neg } = splitHalfPlane(rem, fn);
    if (pos.length >= 3) outside.push(pos);
    rem = neg;
  }

  return { outside, inside: rem };
}

function buildOuxiuCinemaGroup(datums, materialLib) {
  const group = new THREE.Group();
  group.name = 'FengqingOuxiuCinema';

  const siteY = datums.siteDatum;
  const cinemaY = datums.cinemaPaving; // siteDatum + 8.55 (+6.35m)
  const marketY = datums.marketLevel;  // +2.65m
  const foundationY = siteY - 1.2;     // -3.40m，深埋基准面以下 1.2m 绝不悬空

  const bag = createCollectorBag();
  const bronzeFrame = bag.get('fqBronzeFrame');
  const bronzeGlass = bag.get('fqBronzeGlass');
  const towerGlass = bag.get('fqTowerGlass');
  const stoneLight = bag.get('fqStoneLight');
  const stoneDark = bag.get('fqStoneDark');
  const metal = bag.get('fqMetalDark');

  // 南向沿平台基线局部坐标系（westEnd -> eastEnd，u 向东，depth 向北进入影城）
  const westEnd = EAST_HALL_RING[5]; // [-439.4, 432.6]
  const eastEnd = EAST_HALL_RING[4]; // [-380.4, 432.0]
  const frontage = Math.hypot(eastEnd[0] - westEnd[0], eastEnd[1] - westEnd[1]);
  const ux = (eastEnd[0] - westEnd[0]) / frontage;
  const uz = (eastEnd[1] - westEnd[1]) / frontage;
  const southOutX = -uz; // 朝南 (+Z) 外法线
  const southOutZ = ux;

  const frontPoint = (u, depth, yWorld) => [
    westEnd[0] + u * ux + depth * uz,
    yWorld,
    westEnd[1] + u * uz - depth * ux,
  ];

  // 内缩底墙轮廓 & 东侧商铺基准线
  const eastSillRing = scaleRing(EAST_HALL_RING, 0.94);
  const sillNorth = eastSillRing[2];
  const sillSouth = eastSillRing[3];
  const cinemaSillX = (z) =>
    sillNorth[0] + ((sillSouth[0] - sillNorth[0]) * (z - sillNorth[1])) / (sillSouth[1] - sillNorth[1]);

  const hallCenter2D = ringCentroid(EAST_HALL_RING);
  const hallRef = [hallCenter2D[0], cinemaY + 7.5, hallCenter2D[1]];

  // -------------------------------------------------------------------------
  // 1) 双坡折纸金棕屋顶（西脊 +31.0m world / 东脊 +25.0m world）+ 古铜菱格网架
  // -------------------------------------------------------------------------
  const rimElevs = [20.2, 22.0, 19.7, 16.5, 18.1, 21.6];
  const rim = EAST_HALL_RING.map((p, i) => [p[0], siteY + rimElevs[i], p[1]]);
  rim[4] = frontPoint(frontage, -1.1, siteY + 18.1);
  rim[5] = frontPoint(0, -1.1, siteY + 21.6);

  const westHip = [-402.0, siteY + 33.2, 427.3]; // +31.0m world
  const eastHip = [-368.7, siteY + 27.2, 396.5]; // +25.0m world

  // 东侧朝夜市 4 节点起伏折面屋檐
  const marketEaves = [
    [...rim[2]],
    lerp3(rim[2], rim[3], 0.32),
    lerp3(rim[2], rim[3], 0.65),
    [...rim[3]],
  ];
  marketEaves[1][1] -= 1.4;
  marketEaves[2][1] += 5.0;
  marketEaves[2][0] += 0.85;

  const pushRoofFacet = (a, b, c, options = {}) => {
    const n = outwardNormalFromRef(a, b, c, [hallCenter2D[0], cinemaY, hallCenter2D[1]]);
    const targetCol = options.glazed ? bronzeGlass : bronzeFrame;
    targetCol.pushTri(a, b, c, n);

    // 屋脊与檐口古铜分格棱条（沿屋面外法线严格抬高 +0.09m，零 Z-fighting）
    const off = 0.09;
    const oa = offsetPt(a, n, off);
    const ob = offsetPt(b, n, off);
    const oc = offsetPt(c, n, off);

    const ridgeCol = options.glazed ? bronzeFrame : metal;
    ridgeCol.pushStrut(oa, ob, 0.18, 0.14);
    ridgeCol.pushStrut(ob, oc, 0.18, 0.14);
    ridgeCol.pushStrut(oc, oa, 0.18, 0.14);

    // 菱格分格棱条（南坡与东坡加密，呈现立体折纸网架质感）
    const gridN = options.gridN ?? (options.glazed ? 6 : 3);
    for (let i = 1; i < gridN; i++) {
      const t = i / gridN;
      ridgeCol.pushStrut(lerp3(oa, ob, t), lerp3(oc, ob, t), 0.09, 0.08);
      ridgeCol.pushStrut(lerp3(oa, oc, t), lerp3(ob, oc, t), 0.09, 0.08);
    }
  };

  pushRoofFacet(rim[0], rim[1], westHip, { gridN: 3 });
  pushRoofFacet(rim[1], eastHip, westHip, { gridN: 4 });
  pushRoofFacet(rim[1], rim[2], eastHip, { gridN: 4 });
  for (let k = 1; k < marketEaves.length; k++) {
    pushRoofFacet(marketEaves[k - 1], marketEaves[k], eastHip, { gridN: 4 });
  }
  pushRoofFacet(rim[3], rim[4], eastHip, { gridN: 3 });
  pushRoofFacet(rim[4], westHip, eastHip, { glazed: true, gridN: 6 });
  pushRoofFacet(rim[4], rim[5], westHip, { glazed: true, gridN: 7 });
  pushRoofFacet(rim[5], rim[0], westHip, { gridN: 3 });

  // 屋脊双峰主龙骨（加粗视觉屋脊线）
  bronzeFrame.pushStrut(
    [westHip[0], westHip[1] + 0.14, westHip[2]],
    [eastHip[0], eastHip[1] + 0.14, eastHip[2]],
    0.30,
    0.26
  );

  // -------------------------------------------------------------------------
  // 2) 实心落地基座与西/北/西北/东南折面外墙
  // -------------------------------------------------------------------------
  const wallFeet = eastSillRing.map((p) => [p[0], cinemaY, p[1]]);
  wallFeet[4] = frontPoint(frontage, 0, cinemaY);
  wallFeet[5] = frontPoint(0, 0, cinemaY);

  // 实心主体基座（深埋至 foundationY = siteDatum - 1.2m，顶面落于 cinemaY - 0.08 避免遮挡南门廊踏步、东挑廊门槛与东南高台地坪）
  const baseFootRing = wallFeet.map((p) => [p[0], p[2]]);
  stoneDark.pushExtrudedPolygon(baseFootRing, foundationY, cinemaY - 0.08, {
    capTop: true,
    capBottom: true,
  });

  // 除东面(i=2)与南入口面(i=4)外的 4 个外墙折面（附 0.36m 石材勒脚带）
  for (let i = 0; i < EAST_HALL_RING.length; i++) {
    if (i === 2 || i === 4) continue;
    const j = (i + 1) % EAST_HALL_RING.length;
    const f0 = [wallFeet[i][0], cinemaY + 0.28, wallFeet[i][2]];
    const f1 = [wallFeet[j][0], cinemaY + 0.28, wallFeet[j][2]];
    const r0 = rim[i];
    const r1 = rim[j];

    const nPlinth = outwardNormalFromRef(wallFeet[i], f0, f1, hallRef);
    stoneDark.pushQuad(
      [wallFeet[i][0], cinemaY - 0.08, wallFeet[i][2]],
      [wallFeet[j][0], cinemaY - 0.08, wallFeet[j][2]],
      f1,
      f0,
      nPlinth
    );

    const n1 = outwardNormalFromRef(f0, r0, r1, hallRef);
    const n2 = outwardNormalFromRef(f0, r1, f1, hallRef);
    bronzeFrame.pushTri(f0, r0, r1, n1);
    bronzeFrame.pushTri(f0, r1, f1, n2);

    // 外墙立体斜肋分格（偏置 +0.09m）
    const off = 0.09;
    metal.pushStrut(offsetPt(f0, n1, off), offsetPt(r0, n1, off), 0.15, 0.12);
    metal.pushStrut(offsetPt(f0, n1, off), offsetPt(r1, n1, off), 0.11, 0.10);
    for (let s = 1; s < 4; s++) {
      const t = s / 4;
      const pBot = lerp3(f0, f1, t);
      const pTop = lerp3(r0, r1, t);
      metal.pushStrut(offsetPt(pBot, n2, off), offsetPt(pTop, n2, off), 0.10, 0.09);
    }
  }

  // -------------------------------------------------------------------------
  // 3) 东侧朝夜市：外凸折面玻璃幕墙（3 组折面斜肋网架 + 挑廊门洞精准裁剪）
  // -------------------------------------------------------------------------
  const doorNorthZ = 408.9;
  const doorSouthZ = 415.8;
  const doorRecess = 2.2;
  const doorY0 = cinemaY;
  const doorY1 = cinemaY + 3.25;
  const doorBackPt = (z, y) => [cinemaSillX(z) - doorRecess, y, z];

  // 内退观景挑廊入口玻璃门组（4 扇门 + 5 根金属竖梃 + 门洞顶板/侧壁）
  towerGlass.pushQuad(
    doorBackPt(doorNorthZ, doorY0),
    doorBackPt(doorNorthZ, doorY1),
    doorBackPt(doorSouthZ, doorY1),
    doorBackPt(doorSouthZ, doorY0),
    [1, 0, 0]
  );
  for (let k = 0; k <= 4; k++) {
    const z = doorNorthZ + ((doorSouthZ - doorNorthZ) * k) / 4;
    const p0 = doorBackPt(z, doorY0);
    const p1 = doorBackPt(z, doorY1);
    metal.pushStrut([p0[0] + 0.08, p0[1], p0[2]], [p1[0] + 0.08, p1[1], p1[2]], 0.10, 0.10);
  }
  metal.pushStrut(
    [cinemaSillX(doorNorthZ) - doorRecess + 0.08, doorY1 - 0.08, doorNorthZ],
    [cinemaSillX(doorSouthZ) - doorRecess + 0.08, doorY1 - 0.08, doorSouthZ],
    0.10,
    0.12
  );
  // 门洞上下与左右实心框体
  const frontDoorPt = (z, y) => [cinemaSillX(z) + 0.15, y, z];
  stoneLight.pushQuad(
    frontDoorPt(doorNorthZ, doorY0),
    frontDoorPt(doorSouthZ, doorY0),
    doorBackPt(doorSouthZ, doorY0),
    doorBackPt(doorNorthZ, doorY0),
    [0, 1, 0]
  );
  stoneLight.pushQuad(
    frontDoorPt(doorNorthZ, doorY1),
    doorBackPt(doorNorthZ, doorY1),
    doorBackPt(doorSouthZ, doorY1),
    frontDoorPt(doorSouthZ, doorY1),
    [0, -1, 0]
  );
  stoneDark.pushQuad(
    frontDoorPt(doorNorthZ, doorY0),
    doorBackPt(doorNorthZ, doorY0),
    doorBackPt(doorNorthZ, doorY1),
    frontDoorPt(doorNorthZ, doorY1),
    [0, 0, 1]
  );
  stoneDark.pushQuad(
    frontDoorPt(doorSouthZ, doorY0),
    frontDoorPt(doorSouthZ, doorY1),
    doorBackPt(doorSouthZ, doorY1),
    doorBackPt(doorSouthZ, doorY0),
    [0, 0, -1]
  );

  // 3 组朝东外凸折面玻璃幕墙 + 斜肋网架
  const eastBases = [0, 0.32, 0.65, 1.0].map((t) => lerp3(wallFeet[2], wallFeet[3], t));
  const eastHinges = eastBases.map((basePt, k) => {
    const p = lerp3(basePt, marketEaves[k], [0.32, 0.48, 0.39, 0.54][k]);
    p[0] += [0.0, 1.38, 2.35, 0.0][k];
    return p;
  });

  const pushEastCurtainTri = (a, b, c) => {
    const n = outwardNormalFromRef(a, b, c, hallRef);
    const poly = [a, b, c].map((p) => [p[2], p[1], p[0], p[1], p[2]]);
    const { outside } = clipPolyByRect(poly, doorNorthZ, doorSouthZ, doorY0, doorY1);

    for (const piece of outside) {
      for (let k = 2; k < piece.length; k++) {
        const p0 = [piece[0][2], piece[0][3], piece[0][4]];
        const p1 = [piece[k - 1][2], piece[k - 1][3], piece[k - 1][4]];
        const p2 = [piece[k][2], piece[k][3], piece[k][4]];
        bronzeGlass.pushTri(p0, p1, p2, n);
      }
    }

    // 外凸斜肋网架（沿每块折面外法线偏置 +0.095m，跳过落入挑廊门洞内部的杆件）
    const off = 0.095;
    const isInDoor = (p) =>
      p[2] > doorNorthZ + 0.1 && p[2] < doorSouthZ - 0.1 && p[1] > doorY0 + 0.1 && p[1] < doorY1 - 0.1;
    const addRibIfClear = (p0, p1, w = 0.11) => {
      const mid = lerp3(p0, p1, 0.5);
      if (isInDoor(mid) || (isInDoor(p0) && isInDoor(p1))) return;
      bronzeFrame.pushStrut(offsetPt(p0, n, off), offsetPt(p1, n, off), w, w * 0.85);
    };

    addRibIfClear(a, b, 0.15);
    addRibIfClear(b, c, 0.15);
    addRibIfClear(c, a, 0.15);
    for (let s = 1; s < 4; s++) {
      const t = s / 4;
      addRibIfClear(lerp3(a, b, t), lerp3(c, b, t), 0.09);
      addRibIfClear(lerp3(a, c, t), lerp3(b, c, t), 0.09);
    }
  };

  for (let k = 0; k < 3; k++) {
    const b0 = eastBases[k];
    const b1 = eastBases[k + 1];
    const h0 = eastHinges[k];
    const h1 = eastHinges[k + 1];
    const e0 = marketEaves[k];
    const e1 = marketEaves[k + 1];

    pushEastCurtainTri(b0, h0, h1);
    pushEastCurtainTri(b0, h1, b1);
    pushEastCurtainTri(h0, e0, e1);
    pushEastCurtainTri(h0, e1, h1);

    // 显著折痕加粗压条
    bronzeFrame.pushStrut([h0[0] + 0.13, h0[1], h0[2]], [h1[0] + 0.13, h1[1], h1[2]], 0.22, 0.18);
  }

  // -------------------------------------------------------------------------
  // 4) 东侧底层 12 间夜市沿街商铺（marketLevel = +2.65m .. cinemaPaving = +6.35m）
  // -------------------------------------------------------------------------
  const eastOuterN = EAST_HALL_RING[2]; // [-359.3, 372.4]
  const eastOuterS = EAST_HALL_RING[3]; // [-350.1, 426.4]
  const eastShopLoc = (t, setback, y) => {
    const p = lerp2(eastOuterN, eastOuterS, t);
    const sx = cinemaSillX(p[1]);
    return [sx + (p[0] - sx) * setback, y, p[1]];
  };

  const shopBays = 12;
  const shopFloorY = marketY + 0.19;
  const shopBaseY = marketY - 0.85; // 深嵌入东夜市台地内部

  for (let i = 0; i < shopBays; i++) {
    const t0 = i / shopBays;
    const t1 = (i + 1) / shopBays;
    const ceilY = cinemaY + (i >= 7 ? -0.54 : 0.28);

    // 商铺门槛石台与埋地基座
    const pLow0 = eastShopLoc(t0, 1.0, shopBaseY);
    const pLow1 = eastShopLoc(t1, 1.0, shopBaseY);
    const pSill0 = eastShopLoc(t0, 1.0, shopFloorY);
    const pSill1 = eastShopLoc(t1, 1.0, shopFloorY);
    const pWall0 = eastShopLoc(t0, 0.34, shopFloorY);
    const pWall1 = eastShopLoc(t1, 0.34, shopFloorY);
    const pHead0 = eastShopLoc(t0, 0.34, ceilY);
    const pHead1 = eastShopLoc(t1, 0.34, ceilY);
    const pInHead0 = eastShopLoc(t0, 0.0, ceilY);
    const pInHead1 = eastShopLoc(t1, 0.0, ceilY);

    stoneDark.pushQuad(pLow0, pLow1, pSill1, pSill0, [1, 0, 0]);
    stoneLight.pushQuad(pSill0, pSill1, pWall1, pWall0, [0, 1, 0]);
    stoneLight.pushQuad(pHead0, pInHead0, pInHead1, pHead1, [0, -1, 0]);

    // 端间实墙，中间 10 间玻璃橱窗
    const bayCol = i === 0 || i === shopBays - 1 ? stoneLight : towerGlass;
    bayCol.pushQuad(pWall0, pWall1, pHead1, pHead0, [1, 0, 0]);

    // 商铺分隔立柱与中梃（正向偏置 +0.10m 离玻璃）
    for (const tt of [t0, (t0 + t1) * 0.5]) {
      const mBot = eastShopLoc(tt, 0.44, shopFloorY);
      const mTop = eastShopLoc(tt, 0.44, ceilY);
      const w = tt === t0 ? 0.22 : 0.10;
      const col = tt === t0 ? stoneLight : metal;
      col.pushStrut(mBot, mTop, w, w);
    }

    // 商铺门楣横梁与 2 处外挑入口雨棚（i=3, 6）
    if (i > 0 && i < 9) {
      const lintelY = Math.min(shopFloorY + 2.7, ceilY - 0.24);
      metal.pushStrut(
        eastShopLoc(t0, 0.46, lintelY),
        eastShopLoc(t1, 0.46, lintelY),
        0.14,
        0.16
      );
      if (i === 3 || i === 6) {
        const canIn0 = eastShopLoc(t0, 0.42, lintelY);
        const canIn1 = eastShopLoc(t1, 0.42, lintelY);
        const canOut0 = eastShopLoc(t0, 1.0, lintelY);
        const canOut1 = eastShopLoc(t1, 1.0, lintelY);
        canOut0[0] += 0.72;
        canOut1[0] += 0.72;
        const canRing = [
          [canIn0[0], canIn0[2]],
          [canOut0[0], canOut0[2]],
          [canOut1[0], canOut1[2]],
          [canIn1[0], canIn1[2]],
        ];
        bronzeFrame.pushExtrudedPolygon(canRing, lintelY - 0.14, lintelY + 0.04, {
          capTop: true,
          capBottom: true,
        });
        for (const tt of [t0, t1]) {
          const anchor = eastShopLoc(tt, 0.44, lintelY + 0.62);
          const tip = eastShopLoc(tt, 1.0, lintelY);
          tip[0] += 0.66;
          metal.pushTube(anchor, tip, 0.038, 6);
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // 5) 东侧上层弧端观景挑廊（Z∈[401.5, 426.4]，y = cinemaPaving = +6.35m）
  // -------------------------------------------------------------------------
  const galleryDeckRing = [];
  for (let i = 0; i < CINEMA_GALLERY_SECTIONS.length; i++) {
    const [z, ox] = CINEMA_GALLERY_SECTIONS[i];
    galleryDeckRing.push([ox, z]);
  }
  for (let i = CINEMA_GALLERY_SECTIONS.length - 1; i >= 0; i--) {
    const [z] = CINEMA_GALLERY_SECTIONS[i];
    galleryDeckRing.push([cinemaSillX(z) - 0.08, z]);
  }
  stoneLight.pushExtrudedPolygon(galleryDeckRing, cinemaY - 0.54, cinemaY, {
    capTop: true,
    capBottom: true,
  });

  // 统一全段四杠不锈钢安全护栏规格（与 FengqingUpperPlaza 东缘跌级护栏 100% 同款同高）
  const unifiedRailOpts = {
    height: 1.06,
    bars: 4,
    postSpacing: 1.8,
    railRadius: 0.026,
    topRailRadius: 0.044,
    postRadius: 0.036,
    bottomClearance: 0.22,
  };

  // 挑廊弧形外缘护栏（至 Z=423.0 严丝合缝焊接三跑大台阶西栏）
  const galleryRailPts = [];
  galleryRailPts.push([cinemaSillX(CINEMA_GALLERY_SECTIONS[0][0]) + 0.05, CINEMA_GALLERY_SECTIONS[0][0] + 0.12]);
  for (let i = 0; i < CINEMA_GALLERY_SECTIONS.length; i++) {
    const [z, ox] = CINEMA_GALLERY_SECTIONS[i];
    if (z > 423.05) break;
    galleryRailPts.push([z >= 422.9 ? -350.02 : ox - 0.12, z]);
  }
  buildRailingRun(metal, galleryRailPts, cinemaY, {
    ...unifiedRailOpts,
    postSpacing: 1.5,
  });

  // 挑廊下 2 根圆形石柱（根部深埋至 marketY - 0.5m）
  for (const [px, pz] of CINEMA_GALLERY_PIERS) {
    stoneLight.pushCylinder(px, marketY - 0.5, pz, 0.34, 0.38, cinemaY - 0.54 - (marketY - 0.5), 14);
    stoneDark.pushCylinder(px, cinemaY - 0.74, pz, 0.44, 0.50, 0.20, 14);
  }

  // -------------------------------------------------------------------------
  // 6) 东侧 3 跑下夜市大台阶 + 影城东南 L 形高台连续走道与封闭围栏
  //    - 3 跑大台阶：X∈[-350.1, -344.0]，衔接 marketLevel = +2.65m 至 cinemaPaving = +6.35m
  //    - 东南高台走道：整体一体化实心挑板，西接上层平台斜挡墙 [-369.8,429.5]->[-369.18,432.70]，
  //      东经 45° 倒角转角平滑汇入三跑台阶上平台（零重叠、零缺口、零闪面）
  //    - 全线四杠护栏：从上层平台护栏北端 [-369.42, 6.35, 432.60] 一路连续围合至台阶东栏 [-344.08, 6.35, 423.00]
  // -------------------------------------------------------------------------
  const stairWestX = -350.1;
  const stairEastX = -344.0;
  const stairWidth = stairEastX - stairWestX; // 6.1m
  const stairCenterX = (stairWestX + stairEastX) * 0.5;
  const stairStartZ = 408.2;

  const flightCount = 3;
  const stepsPerFlight = 8;
  const treadLen = 0.40;
  const flightRun = stepsPerFlight * treadLen; // 3.2m
  const landingLen = 2.6;
  const totalRise = cinemaY - marketY;
  const flightRise = totalRise / flightCount;

  const stairRailSegments = [];
  let curZ = stairStartZ;
  let curY = marketY;

  // 封闭东侧三跑大台阶与东南高台交界处（X∈[-350.1,-344.0], Z∈[408.2,426.4]）原地形缺口，
  // 顶面与东夜市/东露台/zoneD 严格齐平于 marketY (+2.65m)，下部深埋至 foundationY (-3.40m) 彻底消除阶下暗坑与立柱悬空
  const stairFloorBotY = Number.isFinite(datums.underpassClearY) ? datums.underpassClearY : marketY - 0.43;
  stoneLight.pushAABB(stairWestX, stairFloorBotY, stairStartZ, stairEastX, marketY, 426.4);
  stoneDark.pushAABB(stairWestX + 0.04, foundationY, stairStartZ + 0.04, stairEastX - 0.04, stairFloorBotY, 426.4 - 0.04);

  for (let f = 0; f < flightCount; f++) {
    const nextZ = curZ + flightRun;
    const nextY = curY + flightRise;

    buildStairFlight(stoneLight, {
      start: [stairCenterX, curZ],
      end: [stairCenterX, nextZ],
      y0: curY,
      y1: nextY,
      width: stairWidth,
      stepCount: stepsPerFlight,
      solidBase: true,
      baseY: marketY - 0.5,
      slabThickness: 0.52,
      cheekWidth: 0.14,
      cheekHeight: 0.16,
    });
    stairRailSegments.push([curZ, nextZ, curY, nextY]);

    curZ = nextZ;
    curY = nextY;

    if (f < flightCount - 1) {
      const landEndZ = curZ + landingLen;
      stoneLight.pushAABB(stairWestX - 0.14, marketY - 0.5, curZ, stairEastX + 0.14, curY, landEndZ);
      stairRailSegments.push([curZ, landEndZ, curY, curY]);
      curZ = landEndZ;
    }
  }

  // 一体化影城东南高台 L 形走道与三跑台阶上平台实心挑板（Y = cinemaY - 0.64 .. cinemaY，零重叠零缝隙）
  const seWalkwaySlabRing = [
    [-369.80, 429.45], // 西北：贴合影城东南立面与上层平台分界
    [-356.94, 426.40], // 影城东南墙交点
    [-350.10, 426.40], // 贴合东侧弧端挑廊南缘
    [-350.10, curZ],   // 三跑大台阶顶西端 (Z=423.0)
    [-344.00, curZ],   // 三跑大台阶顶东端 (Z=423.0)
    [-344.00, 428.30], // 东南转角东侧倒角起点
    [-345.40, 429.65], // 东南转角南侧倒角终点
    [-349.80, 429.65], // 南缘外侧折点（保证 3.25m 宽敞走道）
    [-369.18, 432.70], // 西南：严丝合缝对接 FengqingUpperPlaza 斜挡墙东缘
  ];
  const seSlabThick = 0.64;
  stoneLight.pushExtrudedPolygon(seWalkwaySlabRing, cinemaY - seSlabThick, cinemaY, {
    capTop: true,
    capBottom: true,
  });

  // 东南高台外缘立体石材收边压顶线脚（沿临空外缘微凸 +0.06m 防共面闪面，强化高台轮廓）
  const seExposedEdge = [
    [-369.18, 432.70],
    [-349.80, 429.65],
    [-345.40, 429.65],
    [-344.00, 428.30],
    [-344.00, curZ],
  ];
  for (let i = 0; i < seExposedEdge.length - 1; i++) {
    const a = seExposedEdge[i];
    const b = seExposedEdge[i + 1];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const segLen = Math.hypot(dx, dz) || 1;
    // 沿顺时针外缘（向东再向北），朝向东南临空外侧的法线为 (-dz/segLen, dx/segLen) 检查方向
    let outX = -dz / segLen;
    let outZ = dx / segLen;
    // 确认指向外侧（南侧边 Z>0，东侧边 X>0）
    if (Math.abs(dx) > Math.abs(dz)) {
      if (outZ < 0) { outX = -outX; outZ = -outZ; }
    } else if (outX < 0) {
      outX = -outX; outZ = -outZ;
    }
    const off = 0.07;
    const p0 = [a[0] + outX * off, cinemaY - 0.14, a[1] + outZ * off];
    const p1 = [b[0] + outX * off, cinemaY - 0.14, b[1] + outZ * off];
    stoneDark.pushStrut(p0, p1, 0.12, 0.24);
  }

  // 东南高台与三跑台阶顶平台 4 根落地圆形石柱（根部深埋至 marketY - 0.5m）
  const seWalkwayPiers = [
    [stairWestX + 1.0, curZ + 0.6],
    [stairEastX - 1.0, curZ + 0.6],
    [-349.2, 428.1],
    [-359.5, 429.6],
  ];
  for (const [px, pz] of seWalkwayPiers) {
    stoneLight.pushCylinder(px, marketY - 0.5, pz, 0.34, 0.40, cinemaY - seSlabThick - (marketY - 0.5), 14);
    stoneDark.pushCylinder(px, cinemaY - seSlabThick - 0.20, pz, 0.45, 0.52, 0.20, 14);
  }

  // 东侧三跑台阶两侧统一四杠不锈钢护栏
  for (const [z0, z1, y0, y1] of stairRailSegments) {
    buildRailingRun(
      metal,
      [
        [stairWestX + 0.08, y0, z0],
        [stairWestX + 0.08, y1, z1],
      ],
      0,
      { ...unifiedRailOpts, postSpacing: 1.6 }
    );
    buildRailingRun(
      metal,
      [
        [stairEastX - 0.08, y0, z0],
        [stairEastX - 0.08, y1, z1],
      ],
      0,
      { ...unifiedRailOpts, postSpacing: 1.6 }
    );
  }

  // 影城东南高台 L 形外缘 100% 连续封闭四杠护栏：
  // 严格起自 FengqingUpperPlaza 东跌级护栏北端 [-369.42, 6.35, 432.60]，
  // 紧贴外缘向东折行 -> 绕过 45° 东南转角 -> 向北直抵三跑大台阶东栏顶端 [-344.08, 6.35, 423.00]
  const seContinuousRailPts = [
    [-369.42, cinemaY, 432.60],
    [-369.12, cinemaY, 432.50],
    [-349.80, cinemaY, 429.47],
    [-345.48, cinemaY, 429.47],
    [-344.16, cinemaY, 428.22],
    [stairEastX - 0.08, cinemaY, curZ],
  ];
  buildRailingRun(metal, seContinuousRailPts, 0, unifiedRailOpts);

  // -------------------------------------------------------------------------
  // 7) 南侧朝平台斜切内凹主入口门廊（宽 11.5m 深 3.5m 四扇玻璃门 + 立体雨棚 + 立体字牌框）
  // -------------------------------------------------------------------------
  const entranceU = 13.5;
  const doorDepth = 3.5;
  const portalLintelY = cinemaY + 4.3;
  const doorTopY = cinemaY + 3.4;
  const landingY = cinemaY + 0.45;

  const baseAt = (u) => frontPoint(u, 0, cinemaY - 0.2);
  const eaveAt = (u) => lerp3(rim[5], rim[4], u / frontage);
  const southWallAt = (u, yWorld) => {
    const a = baseAt(u);
    const b = eaveAt(u);
    const t = (yWorld - a[1]) / (b[1] - a[1]);
    return lerp3(a, b, t);
  };

  const outU = [entranceU - 5.75, entranceU + 5.75]; // 11.5m 宽
  const loU = [entranceU - 4.60, entranceU + 4.60];
  const hiU = [entranceU - 5.15, entranceU + 5.15];
  const backU = [entranceU - 4.15, entranceU + 4.15];

  // 南立面折面墙（分三段绕开门廊：西段、东段、门楣上方段）
  const pushSouthFoldedWall = (u0, u1, low0, low1) => {
    const foldAt = (u) => {
      const t = u / frontage;
      const p = southWallAt(u, (1 - t) * rim[5][1] + t * (cinemaY + 0.55));
      const reach = Math.sin(t * Math.PI) * 0.22;
      return [p[0] + southOutX * reach, p[1], p[2] + southOutZ * reach];
    };
    const f0 = foldAt(u0);
    const f1 = foldAt(u1);
    const e0 = eaveAt(u0);
    const e1 = eaveAt(u1);
    const hint = [southOutX, 0.12, southOutZ];

    bronzeGlass.pushQuad(low0, low1, f1, f0, hint);
    if (u0 < 0.01) {
      bronzeGlass.pushTri(f0, f1, e1, hint);
    } else {
      bronzeGlass.pushQuad(f0, f1, e1, e0, hint);
    }

    // 南立面古铜折棱分隔条（偏置 +0.09m）
    const off = 0.09;
    metal.pushStrut(
      [f0[0] + southOutX * off, f0[1], f0[2] + southOutZ * off],
      [f1[0] + southOutX * off, f1[1], f1[2] + southOutZ * off],
      0.14,
      0.12
    );
  };

  for (const [u0, u1] of [
    [0, outU[0]],
    [outU[1], frontage],
  ]) {
    const pl0 = southWallAt(u0, cinemaY + 0.32);
    const pl1 = southWallAt(u1, cinemaY + 0.32);
    pushSouthFoldedWall(u0, u1, pl0, pl1);
    stoneDark.pushQuad(baseAt(u0), baseAt(u1), pl1, pl0, [southOutX, 0, southOutZ]);
  }
  pushSouthFoldedWall(
    outU[0],
    outU[1],
    southWallAt(outU[0], portalLintelY),
    southWallAt(outU[1], portalLintelY)
  );

  // 斜切内凹门廊两侧倒角腮墙与天花底板
  const innAt = (u, yWorld) => frontPoint(u, doorDepth, yWorld);
  for (let side = 0; side < 2; side++) {
    const cheekOut = side === 0 ? [ux, 0, uz] : [-ux, 0, -uz];
    // 外倒角斜面框
    stoneDark.pushQuad(
      baseAt(outU[side]),
      baseAt(loU[side]),
      southWallAt(hiU[side], portalLintelY),
      southWallAt(outU[side], portalLintelY),
      [southOutX + cheekOut[0] * 0.4, 0, southOutZ + cheekOut[2] * 0.4]
    );
    // 内凹侧壁
    stoneDark.pushQuad(
      baseAt(loU[side]),
      innAt(backU[side], landingY),
      innAt(backU[side], doorTopY),
      southWallAt(hiU[side], portalLintelY),
      cheekOut
    );
  }
  // 门廊天花顶板
  stoneLight.pushQuad(
    southWallAt(hiU[0], portalLintelY),
    innAt(backU[0], doorTopY),
    innAt(backU[1], doorTopY),
    southWallAt(hiU[1], portalLintelY),
    [0, -1, 0]
  );

  // 四扇玻璃入口门（位于 depth = 3.5m）+ 5 根金属门框立柱 + 横梁
  towerGlass.pushQuad(
    innAt(backU[0], landingY),
    innAt(backU[1], landingY),
    innAt(backU[1], doorTopY),
    innAt(backU[0], doorTopY),
    [southOutX, 0, southOutZ]
  );
  for (let dIdx = 0; dIdx <= 4; dIdx++) {
    const u = backU[0] + ((backU[1] - backU[0]) * dIdx) / 4;
    metal.pushStrut(
      frontPoint(u, doorDepth - 0.10, landingY),
      frontPoint(u, doorDepth - 0.10, doorTopY),
      0.12,
      0.12
    );
  }
  metal.pushStrut(
    frontPoint(backU[0], doorDepth - 0.10, landingY + 2.35),
    frontPoint(backU[1], doorDepth - 0.10, landingY + 2.35),
    0.10,
    0.12
  );

  // 入口 3 级踏步 + 东侧无障碍缓坡
  const splitU = entranceU + 2.5;
  const edgeAtDepth = (dVal, side) => loU[side] + ((backU[side] - loU[side]) * dVal) / doorDepth;
  for (let s = 0; s < 3; s++) {
    const d0 = s * 0.38;
    const d1 = (s + 1) * 0.38;
    const stepTop = cinemaY + (s + 1) * 0.15;
    const stepRing = [
      [frontPoint(edgeAtDepth(d0, 0), d0, 0)[0], frontPoint(edgeAtDepth(d0, 0), d0, 0)[2]],
      [frontPoint(splitU, d0, 0)[0], frontPoint(splitU, d0, 0)[2]],
      [frontPoint(splitU, d1, 0)[0], frontPoint(splitU, d1, 0)[2]],
      [frontPoint(edgeAtDepth(d1, 0), d1, 0)[0], frontPoint(edgeAtDepth(d1, 0), d1, 0)[2]],
    ];
    stoneLight.pushExtrudedPolygon(stepRing, cinemaY - 0.25, stepTop, { capTop: true, capBottom: false });
  }
  // 内凹门廊休息平台（d = 1.14 .. doorDepth）
  const landRing = [
    [frontPoint(edgeAtDepth(1.14, 0), 1.14, 0)[0], frontPoint(edgeAtDepth(1.14, 0), 1.14, 0)[2]],
    [frontPoint(splitU, 1.14, 0)[0], frontPoint(splitU, 1.14, 0)[2]],
    [frontPoint(splitU, doorDepth, 0)[0], frontPoint(splitU, doorDepth, 0)[2]],
    [frontPoint(backU[0], doorDepth, 0)[0], frontPoint(backU[0], doorDepth, 0)[2]],
  ];
  stoneLight.pushExtrudedPolygon(landRing, cinemaY - 0.25, landingY, { capTop: true, capBottom: false });
  // 东侧无障碍缓坡（splitU .. loU[1]）
  stoneLight.pushQuad(
    frontPoint(splitU, 0, cinemaY),
    frontPoint(loU[1], 0, cinemaY),
    frontPoint(backU[1], doorDepth, landingY),
    frontPoint(splitU, doorDepth, landingY),
    [0, 1, 0]
  );

  // 立体入口悬挑屋檐雨棚（宽 12.2m，朝南悬挑 1.85m）
  const canU0 = entranceU - 6.1;
  const canU1 = entranceU + 6.1;
  const canBack0 = southWallAt(canU0, portalLintelY + 0.12);
  const canBack1 = southWallAt(canU1, portalLintelY + 0.12);
  const canProj = 1.85;
  const canFront0 = [canBack0[0] + southOutX * canProj, canBack0[1] - 0.08, canBack0[2] + southOutZ * canProj];
  const canFront1 = [canBack1[0] + southOutX * canProj, canBack1[1] - 0.08, canBack1[2] + southOutZ * canProj];

  const canSlabRing = [
    [canBack0[0], canBack0[2]],
    [canBack1[0], canBack1[2]],
    [canFront1[0], canFront1[2]],
    [canFront0[0], canFront0[2]],
  ];
  bronzeFrame.pushExtrudedPolygon(canSlabRing, portalLintelY - 0.18, portalLintelY + 0.16, {
    capTop: true,
    capBottom: true,
  });
  // 雨棚悬挑拉杆（4 根）
  for (let r = 0; r < 4; r++) {
    const t = 0.12 + (0.76 * r) / 3;
    const u = canU0 + (canU1 - canU0) * t;
    const wallAnchor = southWallAt(u, portalLintelY + 1.45);
    const tipBase = lerp3(canFront0, canFront1, t);
    metal.pushTube(
      [wallAnchor[0] + southOutX * 0.06, wallAnchor[1], wallAnchor[2] + southOutZ * 0.06],
      [tipBase[0], portalLintelY + 0.16, tipBase[2]],
      0.045,
      6
    );
  }

  // 简洁立体字牌框（严密错开斜墙 +0.18m..+0.30m，零 Z-fighting）
  const signU0 = entranceU - 4.75;
  const signU1 = entranceU + 4.75;
  const signY0 = portalLintelY + 0.58;
  const signY1 = portalLintelY + 2.82;

  const signBackPt = (u, y, extraOut = 0.20) => {
    const p = southWallAt(u, y);
    return [p[0] + southOutX * extraOut, p[1], p[2] + southOutZ * extraOut];
  };

  // 字牌深色背板（厚度 0.12m，距斜墙 +0.14m..+0.26m）
  const sb00 = signBackPt(signU0, signY0, 0.24);
  const sb10 = signBackPt(signU1, signY0, 0.24);
  const sb11 = signBackPt(signU1, signY1, 0.24);
  const sb01 = signBackPt(signU0, signY1, 0.24);
  stoneDark.pushQuad(sb00, sb10, sb11, sb01, [southOutX, 0.1, southOutZ]);

  // 字牌立体外框四边框条（古铜色，距斜墙 +0.28m）
  const sf00 = signBackPt(signU0, signY0, 0.28);
  const sf10 = signBackPt(signU1, signY0, 0.28);
  const sf11 = signBackPt(signU1, signY1, 0.28);
  const sf01 = signBackPt(signU0, signY1, 0.28);
  bronzeFrame.pushStrut(sf00, sf10, 0.18, 0.16);
  bronzeFrame.pushStrut(sf10, sf11, 0.18, 0.16);
  bronzeFrame.pushStrut(sf11, sf01, 0.18, 0.16);
  bronzeFrame.pushStrut(sf01, sf00, 0.18, 0.16);

  addCinemaMarquee(group, materialLib, {
    signsAt: signBackPt,
    deep: frontPoint,
    portal: backU,
    front: [canFront0, canFront1],
    screen: [sf00, sf10, sf11, sf01],
    entry: doorDepth,
    ground: cinemaY,
    landing: landingY,
    head: doorTopY,
    lintel: portalLintelY,
    frame: metal,
  });

  bag.flushToGroup(group, materialLib, {
    fqBronzeFrame: { name: 'OuxiuCinema_BronzeShellAndRibs', edgeAngle: 26 },
    fqBronzeGlass: { name: 'OuxiuCinema_FoldedCurtainGlass', edges: false, folds: 'cinema' },
    fqTowerGlass: { name: 'OuxiuCinema_ShopAndEntranceGlass', edges: false },
    fqStoneLight: { name: 'OuxiuCinema_GalleryStairsAndStone', edgeAngle: 24 },
    fqStoneDark: { name: 'OuxiuCinema_PlinthAndPortalCheeks', edgeAngle: 24 },
    fqMetalDark: { name: 'OuxiuCinema_MullionsAndRailings', edges: false },
  });

  return group;
}

// ---------------------------------------------------------------------------
// 主入口导出函数
// ---------------------------------------------------------------------------

/**
 * 构建风情港塔楼、商业裙房与欧秀影城建筑群。
 * @param {object | null} datums resolveFengqingDatums(mapCtx) 返回的统一标高字典（可缺省自动计算）
 * @param {object | null} mapCtx createMapContext 返回的地形上下文
 * @param {object} materialLib ClayToonMaterialLibrary 实例
 * @returns {THREE.Group} FengqingTowersAndCinemaGroup（含 4 个独立命名子 THREE.Group）
 */
export function createFengqingTowersAndCinema(datums, mapCtx, materialLib) {
  const resolvedDatums = datums || resolveFengqingDatums(mapCtx);

  const rootGroup = new THREE.Group();
  rootGroup.name = 'FengqingTowersAndCinemaGroup';

  lightBrass(materialLib);
  const northResidential = buildNorthResidentialGroup(resolvedDatums, materialLib);
  const diamondTowers = buildDiamondTowersGroup(resolvedDatums, materialLib);
  const commercialPodium = buildCommercialPodiumGroup(resolvedDatums, materialLib);
  const ouxiuCinema = buildOuxiuCinemaGroup(resolvedDatums, materialLib);

  rootGroup.add(northResidential, diamondTowers, commercialPodium, ouxiuCinema);

  return rootGroup;
}
