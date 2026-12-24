import * as THREE from 'three';
import { paperLight, towerPlaques, warmLanterns, yaobuTrees } from './YaobuNight.js';
import { streetMaterial } from '../../urban/StreetLight.js';
import { mountFlowerSprays } from '../../urban/BlossomBorder.js';
import { signs, streetFrame } from '../../urban/StreetKit.js';
import {
  YAOBU_DEFAULT_DATUMS,
  resolveYaobuDatums,
  createCollector,
  addMeshWithEdges,
  createInstancedProps,
  ensureCCW,
  pushSolidUpturnedRoof,
  pushLotusBalustrade,
  isInYaobuProtectedRoad,
} from './YaobuKit.js';

/**
 * 阶段 4.3「窑埠古镇精雕 — 实景照片与 ArcGIS 正射航拍精细考证版」— 真·龙城阁主地标（LongchengPavilion.js）
 *
 * 严格 1:1 对照实景参考图精雕：
 * - `docs/references/real-photos/09-longcheng-dragon-closeup.png`（主楼梯汉白玉丹陛盘龙 + 铸铁栏柱铁链 + 左下角《龙城阁记》青石御碑）
 * - `docs/references/real-photos/10-longcheng-facade-axis.png`（真·龙城阁正面中轴全貌、汉白玉大梯与叠落大抱厦歇山山花）
 * - `docs/references/real-photos/11-yaobu-pangu-paifang-grid1.png`（右下龙城阁纯白汉白玉高台护栏航拍）
 * - `docs/references/arcgis-aerials/arcgis-04-yaobu-ancient-town.jpg`（ArcGIS 正射顶视格局）
 *
 * 核心亮点与质量铁律：
 * 1. **中央御道丹陛 3D 汉白玉巨龙浮雕坡道（`LongchengDragonRamp`）**：
 *    - 位于西向 `14.6m` 宽汉白玉中央大踏步正中轴（`v ∈ [-2.35, +2.35]`），3 段阶梯状汉白玉雕花边框斜台实心封底落地；
 *    - 42 段 S 形大弧度盘升 3D 巨龙身躯 + 28 节立体鳞甲棱环 + 28 枚锯齿状 3D 龙脊背鳍；
 *    - 上段昂首面西的威严 3D 龙头（吻部、龙须、分叉龙角、怒张龙鬃）+ 前方 3D 火焰宝珠；
 *    - 4 只矫健立体龙爪踏云攀升 + 满布 3D 祥云卷涡 + 下端海水江崖纹；
 *    - 丹陛两侧紧贴布置深铁灰铸铁栏柱与自然垂弧 3D 铁链（`fqMetalDark`），外侧配洁白汉白玉莲花望柱栏杆；
 *    - 左下侧绿化坡旁立《龙城阁记》深灰青石刻字御碑（纯 3D 雕刻线条，零照片贴图）。
 * 2. **46m 五重飞檐真·龙城阁本体**：红棕原木柱梁/密排斗拱/高层红棕木回廊横栏杆（`ybTimberRed`/`ybTimberDark`）
 *    + 暖黄米实心墙板与山花壁（`ybWallCream`）+ 深炭青古瓦双面实心飞檐（`ybTileDark`）
 *    + 黛蓝底金框立体匾额（`ybPlaqueBlue` + `ybGold`）+ 叠落正面大抱厦歇山山花与顶层大歇山屋盖。
 * 3. 100% 实心封闭体块、零单面透空、零 Z-fighting、零侵入 `road#1468` 等保护道路。
 *
 * 导出函数：export function createLongchengPavilion(datums, mapCtx, materialLib)
 * 返回命名根组 LongchengPavilionGroup，内含 3 个独立子组：
 * 1. LongchengPlazaAndBase（内含独立命名子组 LongchengDragonRamp）
 * 2. LongchengFourTierTower
 * 3. LongchengLandscaping
 */

// ---------------------------------------------------------------------------
// 0. 精确坐标与体量常量
// ---------------------------------------------------------------------------
const ANCHOR_X = 1131.1;
const ANCHOR_Z = -336.7;
const ANCHOR_YAW = 0.14;

// 高台基座实心主体尺寸（33.4m × 29.4m × 4.6m）
const BASTION_W = 33.4;
const BASTION_D = 29.4;
const BASTION_H = 4.6;
const BASTION_HW = BASTION_W * 0.5; // 16.7
const BASTION_HD = BASTION_D * 0.5; // 14.7

// 西向宽阔汉白玉中央大踏步（总宽 14.6m，正中 4.70m 盘龙丹陛 + 左右各 4.45m 步梯 + 外侧汉白玉栏杆）
const STAIR_TOTAL_W = 14.6;
const STAIR_HALF_W = STAIR_TOTAL_W * 0.5; // 7.3
const DRAGON_RAMP_HALF_W = 2.35;          // 丹陛全宽 4.70m（v ∈ [-2.35, +2.35]）
const STAIR_START_U = -BASTION_HW;        // -16.7
const STAIR_RUN = 11.4;                   // 3 × 3.0m 梯段 + 2 × 1.2m 歇台
const STAIR_END_U = STAIR_START_U - STAIR_RUN; // -28.1

// 礼仪广场 8 顶点外轮廓（局部坐标 [u, v]，总包络 ~58m × 50m，SW 斜切严格平行并避让 road#1468）
const PLAZA_OUTER_LOCAL = Object.freeze([
  [-30.5, -20.2],
  [-26.5, -24.2],
  [22.0, -24.2],
  [26.0, -20.2],
  [26.0, 20.2],
  [22.0, 24.2],
  [-6.0, 24.5],
  [-30.5, 6.2],
]);

// 46m 真·龙城阁 5 重飞檐逐层收分参数（基准起于 bastionTopY = +2.58m，总顶抵 ~+44.8m world）
const PAVILION_TIERS = Object.freeze([
  // 第 1 层：宽阔底层大殿 + 宏阔裙廊重檐 + 正中内退门廊与下层黛蓝金匾（严格对照 10-longcheng-facade-axis.png）
  {
    index: 0,
    w: 26.2,
    d: 22.4,
    coreW: 21.8,
    coreD: 18.0,
    deckW: 28.4,
    deckD: 24.6,
    floorOff: 0.42, // +3.00m
    h: 6.45,        // 檐底 +9.35m
    roofW: 33.8,
    roofD: 29.8,
    roofTopW: 23.2,
    roofTopD: 19.4,
    roofH: 2.55,
    roofThick: 0.28,
    cornerLift: 0.88,
    cornerFlare: 0.58,
    colsX: 7,
    colsZ: 6,
    colR: 0.30,
    hasTimberRail: false,
    hasGroundPlaque: true,
    plaqueW: 4.5,
    plaqueH: 1.22,
  },
  // 第 2 层：阔大腰檐 + 红棕木栏回廊（简洁大方承托三层核心大抱厦山花，还原 10 图清晰比例！）
  {
    index: 1,
    w: 22.4,
    d: 18.8,
    coreW: 18.6,
    coreD: 15.0,
    deckW: 24.2,
    deckD: 20.6,
    floorOff: 9.25, // +11.83m
    h: 5.50,        // 檐底 +17.23m
    roofW: 29.8,
    roofD: 26.0,
    roofTopW: 19.6,
    roofTopD: 16.4,
    roofH: 2.35,
    roofThick: 0.26,
    cornerLift: 0.82,
    cornerFlare: 0.54,
    colsX: 7,
    colsZ: 5,
    colR: 0.27,
    hasTimberRail: true,
    railH: 1.02,
    gablePediment: {
      span: 10.6,     // 二层副抱厦山花（东西向柔和呼应）
      proj: 1.65,
      gableH: 3.45,
      eaveOverhang: 0.92,
      bothSides: true,
      crossSpan: 8.6,
    },
  },
  // 第 3 层：中层主阁 + 最具气势的正面大抱厦歇山山花（10 图正中醒目大三角山花！）
  {
    index: 2,
    w: 18.6,
    d: 15.4,
    coreW: 15.2,
    coreD: 12.0,
    deckW: 20.2,
    deckD: 17.0,
    floorOff: 17.00, // +19.58m
    h: 5.15,         // 檐底 +24.63m
    roofW: 25.8,
    roofD: 22.4,
    roofTopW: 16.0,
    roofTopD: 13.2,
    roofH: 2.28,
    roofThick: 0.25,
    cornerLift: 0.78,
    cornerFlare: 0.50,
    colsX: 5,
    colsZ: 5,
    colR: 0.24,
    hasTimberRail: true,
    railH: 0.98,
    gablePediment: {
      span: 11.4,
      proj: 2.15,
      gableH: 4.35,
      eaveOverhang: 1.05,
      bothSides: true,
      crossSpan: 8.2,
    },
  },
  // 第 4 层：退台腰阁 + 宽阔红棕木栏观景廊
  {
    index: 3,
    w: 15.0,
    d: 12.4,
    coreW: 11.8,
    coreD: 9.2,
    deckW: 16.6,
    deckD: 14.0,
    floorOff: 24.35, // +26.93m
    h: 4.50,         // 檐底 +31.33m
    roofW: 21.4,
    roofD: 18.6,
    roofTopW: 12.8,
    roofTopD: 10.6,
    roofH: 2.05,
    roofThick: 0.24,
    cornerLift: 0.74,
    cornerFlare: 0.46,
    colsX: 5,
    colsZ: 4,
    colR: 0.22,
    hasTimberRail: true,
    railH: 0.94,
  },
  // 第 5 层：顶层高阁 + 黛蓝金字「龙城阁」匾额 + 宏阔重檐大歇山顶与古典鸱吻
  {
    index: 4,
    w: 12.4,
    d: 10.4,
    coreW: 9.4,
    coreD: 7.4,
    deckW: 14.0,
    deckD: 12.0,
    floorOff: 30.75, // +33.33m
    h: 4.35,         // 檐底 +37.58m
    roofW: 20.0,
    roofD: 17.8,
    roofTopW: 11.4,
    roofTopD: 9.4,
    roofH: 2.40,
    roofThick: 0.25,
    cornerLift: 0.90,
    cornerFlare: 0.58,
    colsX: 5,
    colsZ: 4,
    colR: 0.21,
    hasTimberRail: true,
    railH: 0.92,
    hasTopPlaque: true,
    plaqueW: 3.8,
    plaqueH: 1.10,
    isCrown: true,
    crownGableH: 3.85,
  },
]);

// ---------------------------------------------------------------------------
// 1. 局部坐标变换与通用 3D 实心几何辅助
// ---------------------------------------------------------------------------

function makeLocalFrame(cx, cz, yaw) {
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  return {
    cx,
    cz,
    yaw,
    cosY,
    sinY,
    pt2(u, v) {
      return [cx + u * cosY + v * sinY, cz - u * sinY + v * cosY];
    },
    pt3(u, y, v) {
      return [cx + u * cosY + v * sinY, y, cz - u * sinY + v * cosY];
    },
    dir3(lu, ly, lv) {
      return [lu * cosY + lv * sinY, ly, -lu * sinY + lv * cosY];
    },
    box(col, u, yCenter, v, sx, sy, sz, extraYaw = 0) {
      const [wx, wz] = [cx + u * cosY + v * sinY, cz - u * sinY + v * cosY];
      col.pushBox(wx, yCenter, wz, sx, sy, sz, yaw + extraYaw);
    },
    boxSpan(col, u, yBot, yTop, v, sx, sz, extraYaw = 0) {
      const h = yTop - yBot;
      if (h <= 1e-4) return;
      const [wx, wz] = [cx + u * cosY + v * sinY, cz - u * sinY + v * cosY];
      col.pushBox(wx, yBot + h * 0.5, wz, sx, h, sz, yaw + extraYaw);
    },
    cyl(col, u, yBot, v, rBot, rTop, height, segs = 10, opts = {}) {
      const [wx, wz] = [cx + u * cosY + v * sinY, cz - u * sinY + v * cosY];
      col.pushCylinder(wx, yBot, wz, rBot, rTop, height, segs, opts);
    },
  };
}

function offsetPolygon2D(ring, dist) {
  const n = ring.length;
  if (n < 3) return [];
  let cx = 0;
  let cz = 0;
  for (let i = 0; i < n; i++) {
    cx += ring[i][0];
    cz += ring[i][1];
  }
  cx /= n;
  cz /= n;

  const lines = [];
  for (let i = 0; i < n; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % n];
    const ex = b[0] - a[0];
    const ez = b[1] - a[1];
    const len = Math.hypot(ex, ez) || 1;
    let nx = ez / len;
    let nz = -ex / len;
    const mx = (a[0] + b[0]) * 0.5 - cx;
    const mz = (a[1] + b[1]) * 0.5 - cz;
    if (nx * mx + nz * mz < 0) {
      nx = -nx;
      nz = -nz;
    }
    lines.push({
      px: a[0] + nx * dist,
      pz: a[1] + nz * dist,
      dx: ex / len,
      dz: ez / len,
    });
  }

  const out = [];
  for (let i = 0; i < n; i++) {
    const l1 = lines[(i - 1 + n) % n];
    const l2 = lines[i];
    const det = l1.dx * l2.dz - l1.dz * l2.dx;
    if (Math.abs(det) < 1e-6) {
      out.push([l2.px, l2.pz]);
    } else {
      const rx = l2.px - l1.px;
      const rz = l2.pz - l1.pz;
      const t = (rx * l2.dz - rz * l2.dx) / det;
      out.push([l1.px + l1.dx * t, l1.pz + l1.dz * t]);
    }
  }
  return out;
}

function makeLocalRectRing(F, u0, u1, v0, v1) {
  return ensureCCW([
    F.pt2(u0, v0),
    F.pt2(u1, v0),
    F.pt2(u1, v1),
    F.pt2(u0, v1),
  ]);
}

function pushFacetedEllipsoid(collector, cx, cy, cz, rx, ry, rz, lonSegs = 8, latSegs = 5) {
  const rings = [];
  for (let lat = 1; lat < latSegs; lat++) {
    const phi = (lat / latSegs) * Math.PI;
    const sinP = Math.sin(phi);
    const cosP = Math.cos(phi);
    const ring = [];
    for (let lon = 0; lon < lonSegs; lon++) {
      const theta = (lon / lonSegs) * Math.PI * 2;
      ring.push([
        cx + Math.cos(theta) * sinP * rx,
        cy + cosP * ry,
        cz + Math.sin(theta) * sinP * rz,
      ]);
    }
    rings.push(ring);
  }
  const topPole = [cx, cy + ry, cz];
  const botPole = [cx, cy - ry, cz];
  const firstRing = rings[0];
  const lastRing = rings[rings.length - 1];

  for (let lon = 0; lon < lonSegs; lon++) {
    const next = (lon + 1) % lonSegs;
    const p0 = firstRing[lon];
    const p1 = firstRing[next];
    collector.pushTri(topPole, p1, p0, [
      (p0[0] + p1[0]) * 0.5 - cx,
      ry,
      (p0[2] + p1[2]) * 0.5 - cz,
    ]);
    const b0 = lastRing[lon];
    const b1 = lastRing[next];
    collector.pushTri(botPole, b0, b1, [
      (b0[0] + b1[0]) * 0.5 - cx,
      -ry,
      (b0[2] + b1[2]) * 0.5 - cz,
    ]);
  }

  for (let r = 0; r < rings.length - 1; r++) {
    const rA = rings[r];
    const rB = rings[r + 1];
    for (let lon = 0; lon < lonSegs; lon++) {
      const next = (lon + 1) % lonSegs;
      const a = rA[lon];
      const b = rA[next];
      const c = rB[next];
      const d = rB[lon];
      collector.pushQuad(a, d, c, b, [
        (a[0] + b[0] + c[0] + d[0]) * 0.25 - cx,
        (a[1] + b[1] + c[1] + d[1]) * 0.25 - cy,
        (a[2] + b[2] + c[2] + d[2]) * 0.25 - cz,
      ]);
    }
  }
}

/**
 * 100% 实心传统红棕原木回廊横栏杆（严禁高层使用白石栏杆！）。
 */
function pushTimberBalustrade(F, cols, halfW, halfD, yFloor, height = 0.96, opts = {}) {
  const postW = opts.postW ?? 0.16;
  const railW = 0.14;
  const plinthH = 0.14;
  const midRailY = yFloor + height * 0.52;
  const topRailY = yFloor + height;
  const spacing = opts.postSpacing ?? 2.4;

  const emitRun = (u0, v0, u1, v1) => {
    const du = u1 - u0;
    const dv = v1 - v0;
    const len = Math.hypot(du, dv);
    if (len < 0.2) return;
    const isAlongU = Math.abs(du) > Math.abs(dv);
    const spans = Math.max(2, Math.round(len / spacing));
    const uMid = (u0 + u1) * 0.5;
    const vMid = (v0 + v1) * 0.5;

    if (isAlongU) {
      F.boxSpan(cols.timberDark, uMid, yFloor - 0.02, yFloor + plinthH, vMid, len, railW + 0.04);
      F.boxSpan(cols.timberRed, uMid, midRailY - 0.045, midRailY + 0.045, vMid, len, railW - 0.02);
      F.boxSpan(cols.timberRed, uMid, topRailY - 0.10, topRailY, vMid, len + 0.06, railW + 0.06);
    } else {
      F.boxSpan(cols.timberDark, uMid, yFloor - 0.02, yFloor + plinthH, vMid, railW + 0.04, len);
      F.boxSpan(cols.timberRed, uMid, midRailY - 0.045, midRailY + 0.045, vMid, railW - 0.02, len);
      F.boxSpan(cols.timberRed, uMid, topRailY - 0.10, topRailY, vMid, railW + 0.06, len + 0.06);
    }

    for (let k = 0; k <= spans; k++) {
      const t = k / spans;
      const pu = u0 + du * t;
      const pv = v0 + dv * t;
      F.boxSpan(cols.timberRed, pu, yFloor, topRailY + 0.10, pv, postW, postW);
      F.boxSpan(cols.timberDark, pu, topRailY + 0.10, topRailY + 0.18, pv, postW + 0.05, postW + 0.05);

      if (k < spans) {
        for (let b = 1; b <= 3; b++) {
          const bt = (k + b / 4) / spans;
          F.boxSpan(cols.timberRed, u0 + du * bt, yFloor + plinthH, topRailY - 0.10, v0 + dv * bt, 0.075, 0.075);
        }
      }
    }
  };

  emitRun(-halfW, -halfD, halfW, -halfD);
  emitRun(halfW, -halfD, halfW, halfD);
  emitRun(halfW, halfD, -halfW, halfD);
  emitRun(-halfW, halfD, -halfW, -halfD);
}

/**
 * 100% 实心双面曲面大歇山三角山花抱厦/顶层主山花。
 */
function pushSolidXieshanGableRoof(F, cols, opts) {
  const {
    ridgeAxis = 'x',
    uCenter = 0,
    vCenter = 0,
    ridgeLen,
    gableSpan,
    eaveY,
    gableH,
    overhangRidge = 0.95,
    overhangEave = 0.95,
    thickness = 0.25,
    eaveLift = 0.42,
    addChiwen = true,
  } = opts;

  const isX = ridgeAxis === 'x';
  const toUV = (a, b) => (isX ? [uCenter + a, vCenter + b] : [uCenter + b, vCenter + a]);
  const pt3 = (a, y, b) => {
    const [u, v] = toUV(a, b);
    return F.pt3(u, y, v);
  };
  const dir3 = (da, dy, db) => (isX ? F.dir3(da, dy, db) : F.dir3(db, dy, da));
  const emitLocalBox = (col, a, yBot, yTop, b, spanA, spanB) => {
    const [u, v] = toUV(a, b);
    if (isX) {
      F.boxSpan(col, u, yBot, yTop, v, spanA, spanB);
    } else {
      F.boxSpan(col, u, yBot, yTop, v, spanB, spanA);
    }
  };

  const halfR = ridgeLen * 0.5;
  const halfS = gableSpan * 0.5;
  const roofHalfR = halfR + overhangRidge;
  const roofHalfS = halfS + overhangEave;

  const slopeSteps = 4;
  const ridgeSegs = 4;
  const buildSlopeCurve = (sideSign) => {
    const topGrid = [];
    const botGrid = [];
    for (let i = 0; i <= ridgeSegs; i++) {
      const fA = i / ridgeSegs;
      const a = -roofHalfR + 2 * roofHalfR * fA;
      const endWeight = Math.pow(Math.abs(2 * fA - 1), 2.0);
      const tRow = [];
      const bRow = [];
      for (let j = 0; j <= slopeSteps; j++) {
        const u = j / slopeSteps;
        const b = sideSign * roofHalfS * u;
        const drop = gableH * (1 - Math.pow(1 - u, 1.48));
        const cornerUp = eaveLift * Math.pow(u, 2.2) * (0.35 + 0.65 * endWeight);
        const yBot = eaveY + gableH - drop + cornerUp;
        const yTop = yBot + thickness;
        tRow.push(pt3(a, yTop, b));
        bRow.push(pt3(a, yBot, b));
      }
      topGrid.push(tRow);
      botGrid.push(bRow);
    }
    return { topGrid, botGrid };
  };

  const posSlope = buildSlopeCurve(1);
  const negSlope = buildSlopeCurve(-1);

  for (const [slope, sgn] of [
    [posSlope, 1],
    [negSlope, -1],
  ]) {
    const { topGrid, botGrid } = slope;
    for (let i = 0; i < ridgeSegs; i++) {
      for (let j = 0; j < slopeSteps; j++) {
        const t00 = topGrid[i][j];
        const t10 = topGrid[i + 1][j];
        const t11 = topGrid[i + 1][j + 1];
        const t01 = topGrid[i][j + 1];
        const b00 = botGrid[i][j];
        const b10 = botGrid[i + 1][j];
        const b11 = botGrid[i + 1][j + 1];
        const b01 = botGrid[i][j + 1];

        cols.tileDark.pushQuad(t00, t10, t11, t01, dir3(0, 1.2, sgn * 0.7));
        cols.timberDark.pushQuad(b10, b00, b01, b11, dir3(0, -1.2, -sgn * 0.7));
      }

      const bE0 = botGrid[i][slopeSteps];
      const bE1 = botGrid[i + 1][slopeSteps];
      const tE1 = topGrid[i + 1][slopeSteps];
      const tE0 = topGrid[i][slopeSteps];
      cols.tileDark.pushQuad(bE0, bE1, tE1, tE0, dir3(0, 0, sgn));
    }

    for (const [endIdx, endSgn] of [
      [0, -1],
      [ridgeSegs, 1],
    ]) {
      for (let j = 0; j < slopeSteps; j++) {
        const b0 = botGrid[endIdx][j];
        const b1 = botGrid[endIdx][j + 1];
        const t1 = topGrid[endIdx][j + 1];
        const t0 = topGrid[endIdx][j];
        cols.timberDark.pushQuad(b0, b1, t1, t0, dir3(endSgn, 0, 0));
      }
      for (let j = 0; j < slopeSteps; j++) {
        const pA = topGrid[endIdx][j];
        const pB = topGrid[endIdx][j + 1];
        cols.tileMid.pushStrut(
          [pA[0], pA[1] + 0.08, pA[2]],
          [pB[0], pB[1] + 0.08, pB[2]],
          0.18,
          0.16
        );
      }
    }
  }

  const ridgeCenterY = eaveY + gableH + thickness + 0.14;
  emitLocalBox(cols.tileMid, 0, ridgeCenterY - 0.14, ridgeCenterY + 0.16, 0, roofHalfR * 2 + 0.24, 0.26);
  emitLocalBox(cols.stoneLight, 0, ridgeCenterY - 0.16, ridgeCenterY - 0.08, 0, roofHalfR * 2 + 0.14, 0.30);

  if (addChiwen) {
    for (const endSgn of [-1, 1]) {
      const ca = endSgn * (roofHalfR - 0.08);
      emitLocalBox(cols.tileMid, ca, ridgeCenterY + 0.04, ridgeCenterY + 0.72, 0, 0.36, 0.26);
      emitLocalBox(cols.tileMid, ca + endSgn * 0.20, ridgeCenterY + 0.38, ridgeCenterY + 0.84, 0, 0.24, 0.22);
      emitLocalBox(cols.stoneLight, ca + endSgn * 0.06, ridgeCenterY + 0.62, ridgeCenterY + 0.78, 0, 0.18, 0.28);
    }
  }

  const coreYBot = eaveY - 0.12;
  const gPos = [];
  const gNeg = [];
  const sampleCoreY = (frac) => {
    const u = Math.min(1, (frac * halfS) / roofHalfS);
    const drop = gableH * (1 - Math.pow(1 - u, 1.48));
    return eaveY + gableH - drop - 0.02;
  };
  const gSteps = 4;
  for (let s = -gSteps; s <= gSteps; s++) {
    const f = s / gSteps;
    const b = f * halfS;
    const yTop = sampleCoreY(Math.abs(f));
    gNeg.push([pt3(-halfR, coreYBot, b), pt3(-halfR, yTop, b)]);
    gPos.push([pt3(halfR, coreYBot, b), pt3(halfR, yTop, b)]);
  }
  const nPts = gNeg.length;
  for (let i = 0; i < nPts - 1; i++) {
    cols.wallCream.pushQuad(gNeg[i][0], gNeg[i + 1][0], gNeg[i + 1][1], gNeg[i][1], dir3(-1, 0, 0));
    cols.wallCream.pushQuad(gPos[i + 1][0], gPos[i][0], gPos[i][1], gPos[i + 1][1], dir3(1, 0, 0));
    cols.wallCream.pushQuad(gNeg[i][1], gPos[i][1], gPos[i + 1][1], gNeg[i + 1][1], dir3(0, 1, 0));
    cols.wallCream.pushQuad(gNeg[i + 1][0], gPos[i + 1][0], gPos[i][0], gNeg[i][0], dir3(0, -1, 0));
  }
  cols.wallCream.pushQuad(gNeg[0][0], gPos[0][0], gPos[0][1], gNeg[0][1], dir3(0, 0, -1));
  cols.wallCream.pushQuad(gPos[nPts - 1][0], gNeg[nPts - 1][0], gNeg[nPts - 1][1], gPos[nPts - 1][1], dir3(0, 0, 1));

  const showNeg = isX ? opts.showWestGable !== false : opts.showNorthGable !== false;
  const showPos = isX ? opts.showEastGable !== false : opts.showSouthGable !== false;
  for (const [show, endSgn] of [
    [showNeg, -1],
    [showPos, 1],
  ]) {
    if (!show) continue;
    const faceA = endSgn * (halfR + 0.08);
    emitLocalBox(cols.timberRed, faceA, eaveY - 0.08, eaveY + 0.22, 0, 0.20, gableSpan + 0.24);
    const midY = eaveY + gableH * 0.42;
    emitLocalBox(cols.timberRed, faceA, midY - 0.09, midY + 0.09, 0, 0.18, gableSpan * 0.62);
    const hiY = eaveY + gableH * 0.72;
    emitLocalBox(cols.timberRed, faceA, hiY - 0.08, hiY + 0.08, 0, 0.18, gableSpan * 0.28);

    emitLocalBox(cols.timberRed, faceA, eaveY + 0.20, eaveY + gableH - 0.08, 0, 0.20, 0.22);
    for (const sgn of [-1, 1]) {
      const y1 = sampleCoreY(0.34);
      emitLocalBox(cols.timberRed, faceA, eaveY + 0.20, y1, sgn * (gableSpan * 0.17), 0.18, 0.18);
      const y2 = sampleCoreY(0.68);
      if (y2 > eaveY + 0.35) {
        emitLocalBox(cols.timberRed, faceA, eaveY + 0.20, y2, sgn * (gableSpan * 0.34), 0.16, 0.16);
      }
    }
    emitLocalBox(cols.timberDark, faceA + endSgn * 0.03, eaveY + 0.32, midY - 0.14, 0, 0.10, gableSpan * 0.28);
    const pendantA = endSgn * (roofHalfR - 0.18);
    emitLocalBox(cols.timberRed, pendantA, eaveY + gableH - 0.92, eaveY + gableH - 0.02, 0, 0.18, 0.24);
    emitLocalBox(cols.gold, pendantA, eaveY + gableH - 0.72, eaveY + gableH - 0.36, 0, 0.22, 0.16);
  }
}

/**
 * 黛蓝底金框 3D 立体匾额（零照片贴图）。
 */
function pushIndigoGoldPlaque(F, cols, uFront, yCenter, plaqueW, plaqueH) {
  const boardT = 0.16;
  const frameT = 0.13;
  const frameDepth = 0.24;

  F.box(cols.plaqueBlue, uFront, yCenter, 0, boardT, plaqueH, plaqueW);
  const innerH = plaqueH - frameT * 2;
  F.box(cols.gold, uFront - 0.04, yCenter + plaqueH * 0.5 - frameT * 0.5, 0, frameDepth, frameT, plaqueW + 0.12);
  F.box(cols.gold, uFront - 0.04, yCenter - plaqueH * 0.5 + frameT * 0.5, 0, frameDepth, frameT, plaqueW + 0.12);
  for (const sgn of [-1, 1]) {
    F.box(cols.gold, uFront - 0.04, yCenter, sgn * (plaqueW * 0.5 - frameT * 0.5 + 0.03), frameDepth, innerH + 0.02, frameT);
    for (const ys of [-1, 1]) {
      F.box(
        cols.gold,
        uFront - 0.07,
        yCenter + ys * (plaqueH * 0.5 - frameT * 0.35),
        sgn * (plaqueW * 0.5 - frameT * 0.35 + 0.03),
        frameDepth + 0.05,
        frameT * 1.28,
        frameT * 1.28
      );
    }
  }

  const facing = streetFrame(...F.pt3(uFront, yCenter, 0), F.yaw - Math.PI / 2);
  cols.plates.face(facing.face(0, 0, boardT/2 + .018, plaqueW - frameT * 2, innerH));

  for (const sgn of [-1, 1]) {
    F.box(cols.gold, uFront + 0.06, yCenter + plaqueH * 0.5 + 0.14, sgn * (plaqueW * 0.34), 0.12, 0.30, 0.12);
  }
}

function pushDougongBracket(F, cols, u, yBase, v, outDirU, outDirV, scale = 1.0) {
  const s = scale;
  F.box(cols.timberDark, u, yBase + 0.10 * s, v, 0.36 * s, 0.20 * s, 0.36 * s);
  const armU = u + outDirU * 0.24 * s;
  const armV = v + outDirV * 0.24 * s;
  const sx = Math.abs(outDirU) > 0.5 ? 0.80 * s : 0.26 * s;
  const sz = Math.abs(outDirV) > 0.5 ? 0.80 * s : 0.26 * s;
  F.box(cols.timberRed, armU, yBase + 0.28 * s, armV, sx, 0.18 * s, sz);
  const topU = u + outDirU * 0.44 * s;
  const topV = v + outDirV * 0.44 * s;
  const tsx = Math.abs(outDirU) > 0.5 ? 0.40 * s : 0.68 * s;
  const tsz = Math.abs(outDirV) > 0.5 ? 0.40 * s : 0.68 * s;
  F.box(cols.timberDark, topU, yBase + 0.44 * s, topV, tsx, 0.16 * s, tsz);
}

function pushLatticeOpening(F, cols, opts) {
  const { face, centerAlong, floorY, height, width, isDoor, wallOffset } = opts;
  const isXFace = face === 'west' || face === 'east';
  const sign = face === 'east' || face === 'south' ? 1 : -1;
  const extraYaw = isXFace ? Math.PI * 0.5 : 0;

  const mapUV = (s, d) => (isXFace ? [sign * (wallOffset + d), centerAlong + s] : [centerAlong + s, sign * (wallOffset + d)]);
  const emitBox = (col, s, yBot, yTop, dBot, dTop, spanS) => {
    const [u, v] = mapUV(s, (dBot + dTop) * 0.5);
    F.boxSpan(col, u, yBot, yTop, v, spanS, Math.abs(dTop - dBot), extraYaw);
  };

  const yBot = isDoor ? floorY + 0.04 : floorY + 0.92;
  const yTop = yBot + height;
  const frameW = 0.13;

  emitBox(cols.timberRed, 0, yTop - frameW, yTop, 0.01, 0.18, width);
  emitBox(cols.timberRed, 0, yBot, yBot + frameW, 0.01, 0.18, width);
  for (const sgn of [-1, 1]) {
    emitBox(cols.timberRed, sgn * (width * 0.5 - frameW * 0.5), yBot, yTop, 0.01, 0.18, frameW);
  }
  if (!isDoor) {
    emitBox(cols.timberDark, 0, yBot - 0.09, yBot + 0.02, 0.01, 0.22, width + 0.16);
  }

  const glassBot = isDoor ? yBot + height * 0.30 : yBot + frameW;
  const glassTop = yTop - frameW;
  emitBox(cols.glass, 0, glassBot, glassTop, 0.04, 0.09, width - frameW * 2);

  if (isDoor) {
    emitBox(cols.timberRed, 0, yBot + frameW, glassBot, 0.04, 0.13, width - frameW * 2);
    emitBox(cols.timberDark, 0, glassBot - 0.05, glassBot + 0.05, 0.04, 0.16, width - frameW * 2);
  }

  const innerW = width - frameW * 2;
  const innerH = glassTop - glassBot;
  const vDivs = isDoor ? 4 : 3;
  const hDivs = isDoor ? 3 : 2;
  for (let i = 1; i < vDivs; i++) {
    const s = -innerW * 0.5 + (innerW * i) / vDivs;
    emitBox(cols.timberDark, s, isDoor ? yBot + frameW : glassBot, glassTop, 0.095, 0.155, 0.055);
  }
  for (let j = 1; j < hDivs; j++) {
    const hy = glassBot + (innerH * j) / hDivs;
    emitBox(cols.timberDark, 0, hy - 0.028, hy + 0.028, 0.095, 0.155, innerW);
  }
}

function pushPalaceLantern(F, cols, u, topY, v, scale = 1.0) {
  const rodH = 0.42 * scale;
  const bodyH = 0.56 * scale;
  const bodyR = 0.24 * scale;
  const capTopY = topY - rodH;

  F.cyl(cols.timberDark, u, capTopY, v, 0.024 * scale, 0.024 * scale, rodH + 0.06, 6);
  F.cyl(cols.gold, u, capTopY - 0.09 * scale, v, bodyR * 0.90, bodyR * 0.36, 0.10 * scale, 6);
  const midY = capTopY - 0.09 * scale - bodyH * 0.5;
  F.cyl(cols.lanternRed, u, midY, v, bodyR * 1.04, bodyR * 0.78, bodyH * 0.52, 8);
  F.cyl(cols.lanternRed, u, midY - bodyH * 0.48, v, bodyR * 0.72, bodyR * 1.04, bodyH * 0.50, 8);
  const botY = midY - bodyH * 0.48;
  F.cyl(cols.gold, u, botY - 0.08 * scale, v, bodyR * 0.40, bodyR * 0.74, 0.09 * scale, 6);
  F.cyl(cols.lanternRed, u, botY - 0.30 * scale, v, 0.028 * scale, 0.068 * scale, 0.24 * scale, 6);
}

function pushBastionArchedNiche(F, cols, opts) {
  const { face, centerAlong, baseY, archW, archH, depth = 0.40 } = opts;
  const isXFace = face === 'west' || face === 'east';
  const sign = face === 'east' || face === 'south' ? 1 : -1;
  const wallCoord = isXFace ? sign * BASTION_HW : sign * BASTION_HD;
  const extraYaw = isXFace ? Math.PI * 0.5 : 0;

  const mapUV = (s, d) => (isXFace ? [wallCoord + sign * d, centerAlong + s] : [centerAlong + s, wallCoord + sign * d]);
  const emitBox = (col, s, yBot, yTop, dBot, dTop, spanS) => {
    const [u, v] = mapUV(s, (dBot + dTop) * 0.5);
    F.boxSpan(col, u, yBot, yTop, v, spanS, Math.abs(dTop - dBot), extraYaw);
  };

  const radius = archW * 0.5;
  const springH = Math.max(1.2, archH - radius);
  const springY = baseY + springH;
  const pierW = 0.50;

  emitBox(cols.stoneWarm, 0, baseY, baseY + 0.24, 0.02, depth + 0.14, archW + pierW * 2 + 0.32);
  for (const side of [-1, 1]) {
    const ps = side * (radius + pierW * 0.5);
    emitBox(cols.stoneWarm, ps, baseY + 0.24, springY, 0.02, depth, pierW);
    emitBox(cols.stoneLight, ps, springY - 0.12, springY + 0.08, 0.02, depth + 0.07, pierW + 0.14);
  }

  const segs = 9;
  const ringThick = 0.42;
  const rMid = radius + ringThick * 0.5;
  for (let i = 0; i < segs; i++) {
    const aMid = ((i + 0.5) / segs) * Math.PI;
    const isKeystone = i === Math.floor(segs / 2);
    const sPos = -Math.cos(aMid) * rMid;
    const yPos = springY + Math.sin(aMid) * rMid;
    const arcChord = (Math.PI * rMid) / segs + 0.06;
    const radialH = isKeystone ? ringThick + 0.16 : ringThick;
    const dOut = isKeystone ? depth + 0.09 : depth;
    const [u, v] = mapUV(sPos, dOut * 0.5 + 0.01);
    const [wx, wz] = F.pt2(u, v);
    const tilt = aMid - Math.PI * 0.5;
    const col = isKeystone ? cols.stoneLight : cols.stoneWarm;
    if (isXFace) {
      col.pushOrientedBox(wx, yPos, wz, dOut, radialH, arcChord, sign * tilt, F.yaw, 0);
    } else {
      col.pushOrientedBox(wx, yPos, wz, arcChord, radialH, dOut, 0, F.yaw, -sign * tilt);
    }
  }

  emitBox(cols.stoneWarm, 0, baseY + archH + 0.22, baseY + archH + 0.46, 0.02, depth + 0.05, archW + pierW * 2 + 0.20);
  const doorH = springH - 0.08;
  emitBox(cols.greyBrick, 0, baseY + 0.24, springY + radius * 0.84, 0.01, 0.14, archW - 0.08);
  emitBox(cols.timberDark, 0, baseY + 0.24, baseY + 0.24 + doorH, 0.14, 0.24, archW - 0.16);
  const leafW = (archW - 0.54) * 0.5;
  for (const side of [-1, 1]) {
    const ls = side * (leafW * 0.5 + 0.06);
    emitBox(cols.timberRed, ls, baseY + 0.32, baseY + 0.20 + doorH - 0.08, 0.22, 0.28, leafW);
    emitBox(cols.gold, side * 0.24, baseY + 1.36, baseY + 1.58, 0.28, 0.33, 0.20);
  }
}

// ---------------------------------------------------------------------------
// 2. 核心精雕专题：中央御道丹陛 3D 汉白玉巨龙浮雕坡道（LongchengDragonRamp）
//    严格对照 `09-longcheng-dragon-closeup.png` 与 `10-longcheng-facade-axis.png`
// ---------------------------------------------------------------------------

/**
 * 构建独立命名的 `LongchengDragonRamp` 3D 汉白玉盘龙御道子组：
 * - 3 段阶梯状汉白玉雕花边框实心斜台（底面深埋 plazaBaseY，绝不悬空）+ 浅暖石凹雕浮雕底床；
 * - S 形大弧度蜿蜒盘升的 3D 汉白玉巨龙身躯（42 节点渐变圆管 + 28 节立体鳞甲棱环 + 28 枚高耸锯齿 3D 龙脊背鳍）；
 * - 上段昂首面西的威严 3D 龙头（宽额、张吻、龙须、分叉鹿角龙角、怒张火焰龙鬃）+ 前方 3D 火焰宝珠；
 * - 4 只矫健立体四趾龙爪踏云攀升 + 20 组凹凸 3D 祥云卷涡 + 下端三叠海水江崖纹；
 * - 丹陛两侧 24 根深铁灰铸铁栏柱与 22 段自然垂弧 3D 铁链（`fqMetalDark`），完整暴露通体盘龙奇观！
 */
function buildLongchengDragonRamp(F, flights, landings, plazaY, bastionTopY, plazaBaseY, materialLib) {
  const dragonGroup = new THREE.Group();
  dragonGroup.name = 'LongchengDragonRamp';

  const dCols = {
    marbleWhite: createCollector(), // ybRidgeWhite — 高浮雕纯白汉白玉巨龙主体、龙头、背鳍、龙爪、祥云与宝珠
    marbleLight: createCollector(), // ybStoneLight — 雕花边框、鳞甲棱环、海水浪纹与低矮边石坎
    reliefBed: createCollector(),   // ybStoneWarm  — 凹雕浮雕石底床，令纯白高浮雕巨龙在白膜与三渲二下轮廓极其立体！
    ironChain: createCollector(),   // fqMetalDark  — 丹陛两侧铸铁栏柱与自然垂弧 3D 铁链
  };

  // 辅助：查询任意局部坐标 u ∈ [STAIR_END_U, STAIR_START_U] 上丹陛御道浮雕底床顶面标高 yBed(u)
  const sampleRampSurfaceY = (u) => {
    for (const fl of flights) {
      if (u >= fl.uLow - 1e-4 && u <= fl.uHigh + 1e-4) {
        const f = Math.max(0, Math.min(1, (u - fl.uLow) / (fl.uHigh - fl.uLow)));
        return fl.yLow + (fl.yHigh - fl.yLow) * f;
      }
    }
    for (const ld of landings) {
      if (u >= ld.uLow - 1e-4 && u <= ld.uHigh + 1e-4) {
        return ld.y;
      }
    }
    const fAll = Math.max(0, Math.min(1, (u - STAIR_END_U) / (STAIR_START_U - STAIR_END_U)));
    return plazaY + (bastionTopY - plazaY) * fAll;
  };

  const sampleRampPitch = (u) => {
    for (const fl of flights) {
      if (u >= fl.uLow - 1e-4 && u <= fl.uHigh + 1e-4) {
        return Math.atan2(fl.yHigh - fl.yLow, fl.uHigh - fl.uLow);
      }
    }
    return 0;
  };

  const halfW = DRAGON_RAMP_HALF_W; // 2.35m (全宽 4.70m)
  const bedHalfW = halfW - 0.34;    // 2.01m 凹雕内框净半宽

  // --- A. 3 段阶梯状汉白玉雕花边框斜台 + 2 处歇台石板（100% 实心落地至 plazaBaseY） ---
  for (const fl of flights) {
    const runU = fl.uHigh - fl.uLow;
    const riseY = fl.yHigh - fl.yLow;
    const slopeLen = Math.hypot(runU, riseY);
    const pitch = Math.atan2(riseY, runU);
    const uMid = (fl.uHigh + fl.uLow) * 0.5;
    const yMid = (fl.yHigh + fl.yLow) * 0.5;

    // 1) 实心封底凹雕石底床（顶面略高于同级踏步 +0.06m，实心直插 plazaBaseY）
    const bedRing = [
      F.pt2(fl.uHigh, -bedHalfW),
      F.pt2(fl.uHigh, bedHalfW),
      F.pt2(fl.uLow, bedHalfW),
      F.pt2(fl.uLow, -bedHalfW),
    ];
    dCols.reliefBed.pushPrism(
      bedRing,
      [plazaBaseY, plazaBaseY, plazaBaseY, plazaBaseY],
      bedRing,
      [fl.yHigh + 0.05, fl.yHigh + 0.05, fl.yLow + 0.05, fl.yLow + 0.05]
    );

    // 2) 左右两侧高起汉白玉雕花斜边框（宽 0.34m，顶面高出浮雕底床 +0.16m，实心落地）
    for (const sgn of [-1, 1]) {
      const vIn = sgn * bedHalfW;
      const vOut = sgn * halfW;
      const v0 = Math.min(vIn, vOut);
      const v1 = Math.max(vIn, vOut);
      const curbRing = [
        F.pt2(fl.uHigh, v0),
        F.pt2(fl.uHigh, v1),
        F.pt2(fl.uLow, v1),
        F.pt2(fl.uLow, v0),
      ];
      dCols.marbleLight.pushPrism(
        curbRing,
        [plazaBaseY, plazaBaseY, plazaBaseY, plazaBaseY],
        curbRing,
        [fl.yHigh + 0.20, fl.yHigh + 0.20, fl.yLow + 0.20, fl.yLow + 0.20]
      );
      // 边框顶面洁白汉白玉压边线脚
      const [bx, bz] = F.pt2(uMid, sgn * (halfW - 0.17));
      dCols.marbleWhite.pushOrientedBox(bx, yMid + 0.23, bz, slopeLen + 0.04, 0.06, 0.38, 0, F.yaw, pitch);
    }

    // 3) 每段斜台上下端横向回纹白玉框梁（分割出清晰的三叠丹陛石屏框！）
    for (const [eu, ey] of [
      [fl.uHigh - 0.14, fl.yHigh + 0.12],
      [fl.uLow + 0.14, fl.yLow + 0.12],
    ]) {
      F.boxSpan(dCols.marbleLight, eu, ey - 0.08, ey + 0.06, 0, 0.26, bedHalfW * 2);
    }
  }

  // 两座歇台水平汉白玉衔接面板（与三段斜板顺滑连接，并承载盘龙躯干跨段起伏！）
  for (const ld of landings) {
    const uMid = (ld.uHigh + ld.uLow) * 0.5;
    const lenU = ld.uHigh - ld.uLow;
    F.boxSpan(dCols.reliefBed, uMid, plazaBaseY, ld.y + 0.05, 0, lenU + 0.04, bedHalfW * 2);
    for (const sgn of [-1, 1]) {
      F.boxSpan(dCols.marbleLight, uMid, plazaBaseY, ld.y + 0.20, sgn * (halfW - 0.17), lenU + 0.06, 0.34);
      F.boxSpan(dCols.marbleWhite, uMid, ld.y + 0.20, ld.y + 0.26, sgn * (halfW - 0.17), lenU + 0.06, 0.38);
    }
  }

  // --- B. S 形大弧度蜿蜒盘升 3D 汉白玉巨龙身躯（从底部 u=-27.6 盘旋直抵顶部 u=-18.0） ---
  const spineCount = 42;
  const uTail = -27.55;
  const uNeck = -18.05;
  const spinePtsWorld = [];
  const spineMeta = []; // { u, ySurf, yCenter, v, r, t }

  for (let i = 0; i <= spineCount; i++) {
    const t = i / spineCount; // 0 = 龙尾，1 = 龙颈接龙头
    const u = uTail + (uNeck - uTail) * t;
    // 经典三弯大 S 形盘龙曲线（底部略收、中腹饱满横扫 ±1.28m、颈部回正昂首中轴 v=0）
    const env = Math.sin(Math.pow(t, 0.85) * Math.PI);
    const v = 1.32 * Math.sin(t * Math.PI * 2.85 - 0.35) * (0.25 + 0.75 * env) * (1 - Math.pow(t, 6) * 0.92);
    const ySurf = sampleRampSurfaceY(u) + 0.05;
    // 躯干起伏高度：穿云破雾的立体浮雕拱起（+0.18m..+0.42m）
    const archH = 0.16 + 0.16 * Math.pow(Math.sin(t * Math.PI * 3.0), 2) + 0.16 * Math.pow(t, 3.0);
    // 肌肉感渐变半径：尾尖 0.09m -> 粗壮龙腹 0.30m -> 劲健龙颈 0.22m
    const r =
      t < 0.18
        ? 0.09 + (t / 0.18) * 0.16
        : t < 0.78
          ? 0.25 + 0.06 * Math.sin(((t - 0.18) / 0.60) * Math.PI)
          : 0.25 - ((t - 0.78) / 0.22) * 0.04;
    const yCenter = ySurf + archH;
    spinePtsWorld.push(F.pt3(u, yCenter, v));
    spineMeta.push({ u, ySurf, yCenter, v, r, t });
  }

  // 1) 主龙身连续实心圆管（高浮雕纯白汉白玉 ybRidgeWhite，10 边圆润雕刻感）
  dCols.marbleWhite.pushPolylineTube(
    spinePtsWorld,
    (uFrac) => {
      const idx = Math.min(spineMeta.length - 1, Math.round(uFrac * spineCount));
      return spineMeta[idx].r;
    },
    10
  );

  // 2) 龙腹实心托云基座（将拱起的龙躯牢靠焊合于浮雕石床，确保侧面仰视 100% 实心零悬空）
  for (let i = 1; i < spineMeta.length; i += 2) {
    const m = spineMeta[i];
    const stemH = Math.max(0.08, m.yCenter - m.ySurf + 0.04);
    F.cyl(dCols.marbleLight, m.u, m.ySurf - 0.02, m.v, m.r * 0.96, m.r * 0.78, stemH, 8);
  }

  // 3) 28 节立体鳞甲棱环（ybStoneLight）+ 28 枚高高隆起的锯齿状 3D 龙脊背鳍（ybRidgeWhite）
  for (let i = 2; i < spineMeta.length - 1; i++) {
    if (i % 1 !== 0) continue;
    const prev = spineMeta[i - 1];
    const curr = spineMeta[i];
    const next = spineMeta[i + 1];
    const du = next.u - prev.u;
    const dv = next.v - prev.v;
    const dy = next.yCenter - prev.yCenter;
    const hLen = Math.hypot(du, dv) || 1;
    const yawSeg = Math.atan2(-dv, du);

    // 隔节压入立体鳞甲棱环（让巨龙躯干在航拍与近景呈现明显鳞节肌理！）
    if (i % 2 === 0) {
      const pA = F.pt3(curr.u - (du / hLen) * 0.05, curr.yCenter - (dy / hLen) * 0.05, curr.v - (dv / hLen) * 0.05);
      const pB = F.pt3(curr.u + (du / hLen) * 0.05, curr.yCenter + (dy / hLen) * 0.05, curr.v + (dv / hLen) * 0.05);
      dCols.marbleLight.pushTube(pA, pB, curr.r + 0.042, 9);
    }

    // 沿脊背高高隆起的锯齿状 3D 龙脊背鳍（向龙尾后掠，高度 0.20m..0.30m）
    if (i >= 3 && i <= spineMeta.length - 2 && i % 1 === 0 && (i % 3 !== 0 || i > 10)) {
      const finH = 0.16 + 0.12 * Math.sin(curr.t * Math.PI);
      const pBase = F.pt3(curr.u, curr.yCenter + curr.r * 0.78, curr.v);
      const pTip = F.pt3(
        curr.u - (du / hLen) * 0.14,
        curr.yCenter + curr.r + finH,
        curr.v - (dv / hLen) * 0.14
      );
      dCols.marbleWhite.pushStrut(pBase, pTip, 0.09, 0.15);
      // 鳍尖斜削小脊齿
      const [fx, fz] = F.pt2(curr.u - (du / hLen) * 0.06, curr.v - (dv / hLen) * 0.06);
      dCols.marbleLight.pushBox(fx, curr.yCenter + curr.r + finH * 0.45, fz, 0.16, finH * 0.55, 0.06, F.yaw + yawSeg);
    }
  }

  // 龙尾火焰双叉尾鳍（u ≈ -27.6）
  {
    const tail = spineMeta[0];
    for (const sgn of [-1, 1]) {
      const p0 = F.pt3(tail.u, tail.yCenter, tail.v);
      const p1 = F.pt3(tail.u - 0.30, tail.yCenter + 0.06, tail.v + sgn * 0.34);
      dCols.marbleWhite.pushTube(p0, p1, 0.11, 7, { r1: 0.03 });
    }
  }

  // --- C. 上段昂首吐珠 3D 威严龙头（吻部、龙须、分叉龙角、怒张龙鬃）+ 前方 3D 火焰宝珠 ---
  {
    const uHead = -17.95;
    const vHead = 0.0;
    const yHeadSurf = sampleRampSurfaceY(uHead) + 0.05;
    const yHead = yHeadSurf + 0.54; // 昂首高耸于丹陛上段，航拍与仰视极具霸气！

    // 1) 龙颈厚实托云柱（衔接第 42 脊点与龙头，100% 实心）
    dCols.marbleWhite.pushTube(
      spinePtsWorld[spinePtsWorld.length - 1],
      F.pt3(uHead + 0.18, yHead - 0.04, vHead),
      0.23,
      10,
      { r1: 0.27 }
    );
    F.cyl(dCols.marbleLight, uHead + 0.05, yHeadSurf - 0.02, vHead, 0.42, 0.28, 0.46, 10);

    // 2) 威严宽额颅骨 + 隆起双眉脊 + 圆睁立体龙目（龙头面朝西 -u 俯瞰大梯！）
    const [hx, hz] = F.pt2(uHead, vHead);
    pushFacetedEllipsoid(dCols.marbleWhite, hx, yHead + 0.06, hz, 0.44, 0.30, 0.38, 10, 6);
    // 宽厚怒张龙吻（上颚 + 微微张开的下颚，朝向 -u）
    const [snoutX, snoutZ] = F.pt2(uHead - 0.42, vHead);
    dCols.marbleWhite.pushOrientedBox(snoutX, yHead + 0.02, snoutZ, 0.54, 0.24, 0.42, 0, F.yaw, -0.14);
    const [jawX, jawZ] = F.pt2(uHead - 0.38, vHead);
    dCols.marbleLight.pushOrientedBox(jawX, yHead - 0.18, jawZ, 0.46, 0.13, 0.34, 0, F.yaw, 0.18);
    // 卷翘蒜头龙鼻与双侧怒眉凸脊
    const [noseX, noseZ] = F.pt2(uHead - 0.64, vHead);
    pushFacetedEllipsoid(dCols.marbleWhite, noseX, yHead + 0.12, noseZ, 0.16, 0.14, 0.24, 8, 5);
    for (const sgn of [-1, 1]) {
      const [ex, ez] = F.pt2(uHead - 0.14, sgn * 0.28);
      pushFacetedEllipsoid(dCols.marbleWhite, ex, yHead + 0.22, ez, 0.15, 0.12, 0.13, 8, 4);
      // 飘逸长龙须（向左右卷曲挥展）
      dCols.marbleWhite.pushPolylineTube(
        [
          F.pt3(uHead - 0.50, yHead - 0.02, sgn * 0.20),
          F.pt3(uHead - 0.56, yHead - 0.06, sgn * 0.56),
          F.pt3(uHead - 0.34, yHead - 0.04, sgn * 0.92),
          F.pt3(uHead - 0.18, yHead + 0.04, sgn * 1.12),
        ],
        (f) => 0.065 * (1 - f * 0.55),
        7
      );
      // 3) 雄伟分叉立体龙角（鹿角造型：主干向后上方高挑 + 前叉 + 后叉！）
      const hornBase = F.pt3(uHead + 0.10, yHead + 0.24, sgn * 0.20);
      const hornMid = F.pt3(uHead + 0.42, yHead + 0.54, sgn * 0.44);
      const hornTip = F.pt3(uHead + 0.72, yHead + 0.76, sgn * 0.62);
      const hornFork = F.pt3(uHead + 0.38, yHead + 0.74, sgn * 0.28);
      dCols.marbleWhite.pushTube(hornBase, hornMid, 0.085, 8, { r1: 0.068 });
      dCols.marbleWhite.pushTube(hornMid, hornTip, 0.068, 7, { r1: 0.028 });
      dCols.marbleWhite.pushTube(hornMid, hornFork, 0.055, 7, { r1: 0.022 });
      // 4) 怒张放射状龙鬃（左右各 3 簇火焰鬃毛）
      for (let m = 0; m < 3; m++) {
        const mAng = -0.35 + m * 0.38;
        const mBase = F.pt3(uHead + 0.16, yHead + 0.02 + m * 0.10, sgn * 0.30);
        const mTip = F.pt3(uHead + 0.46, yHead + 0.08 + m * 0.14, sgn * (0.64 + Math.cos(mAng) * 0.16));
        dCols.marbleLight.pushTube(mBase, mTip, 0.075, 6, { r1: 0.02 });
      }
    }

    // 5) 龙头前方 3D 火焰宝珠（坐于 u = -17.12 上方云托，象征「盘龙戏珠」！）
    const uPearl = -17.16;
    const yPearlSurf = sampleRampSurfaceY(uPearl) + 0.05;
    const yPearl = yPearlSurf + 0.44;
    const [px, pz] = F.pt2(uPearl, 0);
    F.cyl(dCols.marbleLight, uPearl, yPearlSurf - 0.02, 0, 0.36, 0.20, 0.32, 10);
    pushFacetedEllipsoid(dCols.marbleWhite, px, yPearl, pz, 0.28, 0.28, 0.28, 12, 7);
    // 环绕宝珠的 5 股立体升腾火焰纹
    for (let f = 0; f < 5; f++) {
      const ang = (f / 5) * Math.PI * 2;
      const fBase = F.pt3(uPearl + Math.cos(ang) * 0.22, yPearl + 0.06, Math.sin(ang) * 0.22);
      const fTip = F.pt3(uPearl + Math.cos(ang) * 0.34, yPearl + 0.44, Math.sin(ang) * 0.34);
      dCols.marbleWhite.pushTube(fBase, fTip, 0.065, 6, { r1: 0.015 });
    }
  }

  // --- D. 4 只矫健立体四趾龙爪踏云攀升 ---
  const clawSpecs = [
    { spineIdx: 34, side: -1, reachV: -1.48, reachUOff: -0.32 }, // 左前爪
    { spineIdx: 31, side: 1, reachV: 1.48, reachUOff: 0.26 },   // 右前爪
    { spineIdx: 17, side: -1, reachV: -1.52, reachUOff: 0.22 }, // 左后爪
    { spineIdx: 13, side: 1, reachV: 1.50, reachUOff: -0.28 },  // 右后爪
  ];

  for (const cl of clawSpecs) {
    const m = spineMeta[cl.spineIdx];
    const shoulder = F.pt3(m.u, m.yCenter - 0.02, m.v + cl.side * m.r * 0.65);
    const elbowU = m.u + cl.reachUOff * 0.45;
    const elbowV = (m.v + cl.reachV) * 0.52;
    const elbowY = sampleRampSurfaceY(elbowU) + 0.34;
    const wristU = m.u + cl.reachUOff;
    const wristV = cl.reachV;
    const wristY = sampleRampSurfaceY(wristU) + 0.22;

    const elbow = F.pt3(elbowU, elbowY, elbowV);
    const wrist = F.pt3(wristU, wristY, wristV);
    // 强健上臂 + 前臂 + 肘部毛簇
    dCols.marbleWhite.pushTube(shoulder, elbow, 0.145, 8, { r1: 0.12 });
    dCols.marbleWhite.pushTube(elbow, wrist, 0.12, 8, { r1: 0.10 });
    dCols.marbleLight.pushTube(elbow, F.pt3(elbowU - 0.22, elbowY + 0.10, elbowV + cl.side * 0.18), 0.06, 6, { r1: 0.015 });

    // 掌心云垫（实心落地于底床）
    F.cyl(dCols.marbleLight, wristU, sampleRampSurfaceY(wristU) + 0.03, wristV, 0.26, 0.20, 0.18, 8);
    // 4 根张开弯曲的立体尖利龙趾
    for (let tIdx = 0; tIdx < 4; tIdx++) {
      const spreadAng = -0.85 + (tIdx / 3) * 1.70;
      const dirU = Math.sin(spreadAng) * 0.36;
      const dirV = cl.side * Math.cos(spreadAng) * 0.36;
      const knuck = F.pt3(wristU + dirU * 0.55, wristY + 0.07, wristV + dirV * 0.55);
      const tip = F.pt3(wristU + dirU, sampleRampSurfaceY(wristU + dirU) + 0.12, wristV + dirV);
      dCols.marbleWhite.pushTube(wrist, knuck, 0.055, 6, { r1: 0.042 });
      dCols.marbleWhite.pushTube(knuck, tip, 0.042, 6, { r1: 0.014 });
    }
  }

  // --- E. 满布丹陛四周的 3D 凹凸祥云卷涡（20 组多瓣如意云朵）+ 下端海水江崖纹 ---
  const cloudSpots = [
    [-17.4, -1.35, 0.95], [-17.4, 1.35, 0.95],
    [-18.6, -1.45, 0.85], [-18.7, 1.45, 0.88],
    [-20.1, -1.30, 1.00], [-20.1, 1.32, 0.92],
    [-21.2, 1.38, 0.95],  [-21.8, -1.42, 0.92],
    [-22.6, 1.32, 0.90],  [-23.5, -1.36, 0.96],
    [-24.2, 0.95, 0.92],  [-24.5, -1.30, 0.98],
    [-25.4, -1.40, 0.88], [-25.6, 1.35, 0.94],
    [-26.2, -0.95, 0.92], [-26.4, 1.38, 0.90],
    [-21.6, 0.15, 0.78],  [-24.3, -0.10, 0.80],
    [-19.2, 0.88, 0.76],  [-22.9, -0.65, 0.78],
  ];

  for (let c = 0; c < cloudSpots.length; c++) {
    const [cu, cv, sc] = cloudSpots[c];
    const cy = sampleRampSurfaceY(cu) + 0.11;
    const target = c % 2 === 0 ? dCols.marbleWhite : dCols.marbleLight;
    const [cx, cz] = F.pt2(cu, cv);
    // 三瓣立体如意云头 + 卷云尾
    pushFacetedEllipsoid(target, cx, cy + 0.06, cz, 0.34 * sc, 0.14 * sc, 0.30 * sc, 8, 4);
    const [c1x, c1z] = F.pt2(cu - 0.20 * sc, cv + 0.22 * sc);
    const [c2x, c2z] = F.pt2(cu + 0.18 * sc, cv - 0.22 * sc);
    pushFacetedEllipsoid(target, c1x, cy + 0.04, c1z, 0.24 * sc, 0.11 * sc, 0.22 * sc, 7, 4);
    pushFacetedEllipsoid(target, c2x, cy + 0.04, c2z, 0.22 * sc, 0.11 * sc, 0.22 * sc, 7, 4);
  }

  // 下端海水江崖纹（u ∈ [-27.85, -26.75]：居中三叠陡峭江崖山峰 + 左右翻涌叠浪弧脊）
  {
    const uCliff = -27.55;
    const yCliff = sampleRampSurfaceY(uCliff) + 0.05;
    // 三叠江崖峰（居中高、左右次高）
    F.cyl(dCols.marbleWhite, uCliff, yCliff, 0, 0.42, 0.14, 0.34, 6);
    for (const sgn of [-1, 1]) {
      F.cyl(dCols.marbleLight, uCliff - 0.06, yCliff, sgn * 0.48, 0.32, 0.10, 0.24, 6);
      // 翻涌立体海水叠浪弧带（3 道斜向海浪凸脊）
      for (let w = 0; w < 3; w++) {
        const wu = -27.78 + w * 0.30;
        const wv = sgn * (0.85 + w * 0.32);
        const wy = sampleRampSurfaceY(wu) + 0.13;
        const [wx, wz] = F.pt2(wu, wv);
        dCols.marbleWhite.pushOrientedBox(wx, wy, wz, 0.22, 0.14, 0.72, 0, F.yaw + sgn * 0.28, sampleRampPitch(wu));
      }
    }
  }

  // --- F. 丹陛两侧深铁灰铸铁栏柱与自然垂弧 3D 铁链（09-longcheng-dragon-closeup.png 标志细节！） ---
  const stanchionUs = [
    -28.02, -26.55, -25.10,
    -23.90, -22.40, -20.90,
    -19.70, -18.20, -16.75,
  ];
  const postHeight = 0.86;
  const stanchionV = halfW - 0.14; // 精准锚固于丹陛两侧白玉压边框正中（v = ±2.21）

  for (const sgn of [-1, 1]) {
    const pv = sgn * stanchionV;
    const chainTops = [];
    for (let i = 0; i < stanchionUs.length; i++) {
      const pu = stanchionUs[i];
      const baseY = sampleRampSurfaceY(pu) + 0.22;
      // 铸铁柱座 + 细挺圆铁柱 + 顶圆球装饰头
      F.cyl(dCols.ironChain, pu, baseY - 0.02, pv, 0.085, 0.065, 0.10, 8);
      F.cyl(dCols.ironChain, pu, baseY + 0.08, pv, 0.042, 0.038, postHeight - 0.14, 8);
      const [bx, bz] = F.pt2(pu, pv);
      pushFacetedEllipsoid(dCols.ironChain, bx, baseY + postHeight, bz, 0.068, 0.068, 0.068, 8, 5);
      chainTops.push([pu, baseY + postHeight - 0.08, pv]);
    }

    // 相邻铸铁柱间自然下垂的 3D 悬链线铁链（pushPolylineTube 实心细圆管）
    for (let i = 0; i < chainTops.length - 1; i++) {
      const a = chainTops[i];
      const b = chainTops[i + 1];
      const chainPts = [];
      const segs = 7;
      for (let s = 0; s <= segs; s++) {
        const f = s / segs;
        const cu = a[0] + (b[0] - a[0]) * f;
        const sag = 0.17 * 4 * f * (1 - f);
        const cy = a[1] + (b[1] - a[1]) * f - sag;
        chainPts.push(F.pt3(cu, cy, pv));
      }
      dCols.ironChain.pushPolylineTube(chainPts, 0.024, 6);
    }
  }

  // 装配 LongchengDragonRamp 独立子组网格
  addMeshWithEdges(dragonGroup, dCols.marbleWhite.toGeometry(), materialLib.get('ybRidgeWhite'), materialLib, {
    name: 'LongchengDragonSculptureMarble',
    edgeAngle: 22,
  });
  addMeshWithEdges(dragonGroup, dCols.marbleLight.toGeometry(), materialLib.get('ybStoneLight'), materialLib, {
    name: 'LongchengDragonRampFrameAndScales',
    edgeAngle: 24,
  });
  addMeshWithEdges(dragonGroup, dCols.reliefBed.toGeometry(), materialLib.get('ybStoneWarm'), materialLib, {
    name: 'LongchengDragonRampReliefBed',
    edgeAngle: 26,
  });
  addMeshWithEdges(dragonGroup, dCols.ironChain.toGeometry(), materialLib.get('fqMetalDark'), materialLib, {
    name: 'LongchengDragonRampIronChains',
    softEdges: true,
    edgeAngle: 30,
  });

  return dragonGroup;
}

// ---------------------------------------------------------------------------
// 3. 子组一：礼仪广场 + 青灰石高台基座 + 汉白玉中央盘龙大踏步与纯白护栏（LongchengPlazaAndBase）
// ---------------------------------------------------------------------------
function buildPlazaAndBase(F, datums, materialLib) {
  const group = new THREE.Group();
  group.name = 'LongchengPlazaAndBase';

  const groundY = datums.groundY;
  const plazaY = datums.plazaY;
  const plazaBaseY = groundY - 0.52;      // -2.72m
  const bastionDeepBaseY = groundY - 1.40; // -3.60m
  const bastionTopY = plazaY + BASTION_H;  // +2.58m

  const cols = {
    stoneLight: createCollector(),
    stoneWarm: createCollector(),
    ridgeWhite: createCollector(),
    greyBrick: createCollector(),
    timberRed: createCollector(),
    timberDark: createCollector(),
    gold: createCollector(),
  };

  // --- 3.1 礼仪广场（非重叠双色花岗岩拼花 + 外缘双级实心石阶，零侵入保护道路） ---
  const outerWorld = ensureCCW(PLAZA_OUTER_LOCAL.map(([u, v]) => F.pt2(u, v)));
  const innerLocal = offsetPolygon2D(PLAZA_OUTER_LOCAL, -1.15);
  const innerWorld = ensureCCW(innerLocal.map(([u, v]) => F.pt2(u, v)));

  cols.stoneWarm.pushExtrudedPolygon(outerWorld, plazaBaseY, plazaY, {
    holes: [innerWorld],
  });

  const bastionAndWestAxisHole = ensureCCW([
    F.pt2(-29.2, -7.6),
    F.pt2(-16.95, -7.6),
    F.pt2(-16.95, -14.95),
    F.pt2(16.95, -14.95),
    F.pt2(16.95, 14.95),
    F.pt2(-16.95, 14.95),
    F.pt2(-16.95, 7.6),
    F.pt2(-29.2, 7.6),
  ]);
  const northRunnerHole = makeLocalRectRing(F, -2.5, 2.5, -22.2, -15.8);
  const southRunnerHole = makeLocalRectRing(F, -2.5, 2.5, 15.8, 22.2);
  const eastRunnerHole = makeLocalRectRing(F, 17.8, 23.8, -2.5, 2.5);
  const nwAccentHole = makeLocalRectRing(F, -26.2, -19.6, -19.2, -11.4);
  const neAccentHole = makeLocalRectRing(F, 18.8, 23.8, -19.2, -11.4);
  const seAccentHole = makeLocalRectRing(F, 18.8, 23.8, 11.4, 19.2);

  cols.stoneLight.pushExtrudedPolygon(innerWorld, plazaBaseY, plazaY, {
    holes: [
      bastionAndWestAxisHole,
      northRunnerHole,
      southRunnerHole,
      eastRunnerHole,
      nwAccentHole,
      neAccentHole,
      seAccentHole,
    ],
  });

  cols.stoneWarm.pushExtrudedPolygon(northRunnerHole, plazaBaseY, plazaY);
  cols.stoneWarm.pushExtrudedPolygon(southRunnerHole, plazaBaseY, plazaY);
  cols.stoneWarm.pushExtrudedPolygon(eastRunnerHole, plazaBaseY, plazaY);
  cols.stoneWarm.pushExtrudedPolygon(nwAccentHole, plazaBaseY, plazaY);
  cols.stoneWarm.pushExtrudedPolygon(neAccentHole, plazaBaseY, plazaY);
  cols.stoneWarm.pushExtrudedPolygon(seAccentHole, plazaBaseY, plazaY);

  // 西向踏步前导礼仪地毯（严格 XZ 互斥填补 [-29.2, -28.05] × [-7.6, 7.6]）
  const westCarpetLight = makeLocalRectRing(F, -29.2, -28.05, -6.4, 6.4);
  const westCarpetWarmN = makeLocalRectRing(F, -29.2, -28.05, -7.6, -6.4);
  const westCarpetWarmS = makeLocalRectRing(F, -29.2, -28.05, 6.4, 7.6);
  cols.stoneLight.pushExtrudedPolygon(westCarpetLight, plazaBaseY, plazaY);
  cols.stoneWarm.pushExtrudedPolygon(westCarpetWarmN, plazaBaseY, plazaY);
  cols.stoneWarm.pushExtrudedPolygon(westCarpetWarmS, plazaBaseY, plazaY);

  const step1World = ensureCCW(offsetPolygon2D(PLAZA_OUTER_LOCAL, 0.34).map(([u, v]) => F.pt2(u, v)));
  const step2World = ensureCCW(offsetPolygon2D(PLAZA_OUTER_LOCAL, 0.68).map(([u, v]) => F.pt2(u, v)));
  const stepMidY = (plazaY + groundY) * 0.5;
  cols.stoneLight.pushExtrudedPolygon(step1World, plazaBaseY, stepMidY, { holes: [outerWorld] });
  cols.stoneWarm.pushExtrudedPolygon(step2World, plazaBaseY, groundY + 0.01, { holes: [step1World] });

  // --- 3.2 宽阔青灰石高台基座（33.4m × 29.4m × 4.6m，深埋至 -3.60m，明亮洁白汉白玉压顶与护栏） ---
  F.boxSpan(cols.greyBrick, 0, bastionDeepBaseY, plazaY + 0.55, 0, BASTION_W + 0.50, BASTION_D + 0.50);
  F.boxSpan(cols.stoneWarm, 0, plazaY + 0.55, plazaY + 0.82, 0, BASTION_W + 0.24, BASTION_D + 0.24);
  F.boxSpan(cols.greyBrick, 0, plazaY + 0.82, bastionTopY - 0.48, 0, BASTION_W, BASTION_D);
  F.boxSpan(cols.stoneWarm, 0, plazaY + 2.24, plazaY + 2.54, 0, BASTION_W + 0.30, BASTION_D + 0.30);
  F.boxSpan(cols.stoneLight, 0, bastionTopY - 0.48, bastionTopY - 0.24, 0, BASTION_W + 0.46, BASTION_D + 0.46);
  // 洁白汉白玉压顶石板（对照 10/11 实景明亮白玉台缘！）
  F.boxSpan(cols.ridgeWhite, 0, bastionTopY - 0.24, bastionTopY, 0, BASTION_W + 0.86, BASTION_D + 0.86);

  const pilBot = plazaY + 0.82;
  const pilTop = bastionTopY - 0.48;
  for (let i = 0; i <= 6; i++) {
    const u = -BASTION_HW + 0.65 + ((BASTION_W - 1.3) * i) / 6;
    for (const side of [-1, 1]) {
      if (Math.abs(u) < 3.0) continue;
      F.boxSpan(cols.stoneWarm, u, pilBot, pilTop, side * (BASTION_HD + 0.10), 0.72, 0.22);
    }
  }
  for (let j = 0; j <= 5; j++) {
    const v = -BASTION_HD + 0.65 + ((BASTION_D - 1.3) * j) / 5;
    if (Math.abs(v) >= 3.0) {
      F.boxSpan(cols.stoneWarm, BASTION_HW + 0.10, pilBot, pilTop, v, 0.22, 0.72);
    }
    if (Math.abs(v) > STAIR_HALF_W + 0.7) {
      F.boxSpan(cols.stoneWarm, -BASTION_HW - 0.10, pilBot, pilTop, v, 0.22, 0.72);
    }
  }

  pushBastionArchedNiche(F, cols, { face: 'south', centerAlong: 0, baseY: plazaY, archW: 4.0, archH: 3.32 });
  pushBastionArchedNiche(F, cols, { face: 'north', centerAlong: 0, baseY: plazaY, archW: 4.0, archH: 3.32 });
  pushBastionArchedNiche(F, cols, { face: 'east', centerAlong: 0, baseY: plazaY, archW: 4.0, archH: 3.32 });
  pushBastionArchedNiche(F, cols, { face: 'west', centerAlong: -11.0, baseY: plazaY, archW: 2.6, archH: 2.86 });
  pushBastionArchedNiche(F, cols, { face: 'west', centerAlong: 11.0, baseY: plazaY, archW: 2.6, archH: 2.86 });

  // 台顶四周纯白汉白玉雕花莲花望柱护栏（ybRidgeWhite 主栏身，10/11 实景洁白折角质感！）
  const railU = BASTION_HW - 0.18;
  const railV = BASTION_HD - 0.18;
  const bastionBalustradePts = [
    F.pt2(-railU, -STAIR_HALF_W - 0.10),
    F.pt2(-railU, -railV),
    F.pt2(railU, -railV),
    F.pt2(railU, railV),
    F.pt2(-railU, railV),
    F.pt2(-railU, STAIR_HALF_W + 0.10),
  ];
  pushLotusBalustrade(cols.ridgeWhite, bastionBalustradePts, bastionTopY, {
    height: 1.06,
    postSpacing: 2.45,
    postWidth: 0.28,
    railThickness: 0.17,
    panelThickness: 0.11,
    plinthHeight: 0.17,
    closed: false,
    finialCollector: cols.stoneLight,
  });

  // --- 3.3 西向宏阔汉白玉中央大踏步（左右各 4.45m 步梯 + 正中 4.70m 盘龙御道 + 外侧洁白汉白玉栏杆） ---
  const yL1 = bastionTopY - BASTION_H / 3;
  const yL2 = bastionTopY - (BASTION_H * 2) / 3;
  const flights = [
    { uHigh: -16.7, uLow: -19.7, yHigh: bastionTopY, yLow: yL1, steps: 9 },
    { uHigh: -20.9, uLow: -23.9, yHigh: yL1, yLow: yL2, steps: 9 },
    { uHigh: -25.1, uLow: -28.1, yHigh: yL2, yLow: plazaY, steps: 9 },
  ];
  const landings = [
    { uHigh: -19.7, uLow: -20.9, y: yL1 },
    { uHigh: -23.9, uLow: -25.1, y: yL2 },
  ];

  // 左右人行汉白玉大踏步（v ∈ [-6.95, -2.35] 与 [+2.35, +6.95]，单侧宽 4.60m，与中央盘龙丹陛无缝齐平！）
  const sideStairCenterV = 4.65;
  const sideStairW = 4.60;
  for (const fl of flights) {
    const treadU = (fl.uHigh - fl.uLow) / fl.steps;
    const riseY = (fl.yHigh - fl.yLow) / fl.steps;
    for (let s = 0; s < fl.steps; s++) {
      const uMid = fl.uLow + (s + 0.5) * treadU;
      const stepTop = fl.yLow + (s + 1) * riseY;
      const col = s % 2 === 0 ? cols.ridgeWhite : cols.stoneLight;
      for (const sgn of [-1, 1]) {
        F.boxSpan(col, uMid, plazaBaseY, stepTop, sgn * sideStairCenterV, treadU + 0.02, sideStairW);
      }
    }
  }

  for (const ld of landings) {
    const uMid = (ld.uHigh + ld.uLow) * 0.5;
    const depthU = ld.uHigh - ld.uLow;
    for (const sgn of [-1, 1]) {
      F.boxSpan(cols.ridgeWhite, uMid, plazaBaseY, ld.y, sgn * sideStairCenterV, depthU + 0.02, sideStairW);
    }
  }

  // 外侧两道洁白汉白玉阶梯护栏与莲花望柱（v = ±7.22；内侧紧贴丹陛不再砌厚石墙，改由铸铁栏柱与垂弧铁链分隔！）
  const outerCheeks = [
    { v: -7.22, w: 0.50, railH: 1.02, postW: 0.32 },
    { v: 7.22, w: 0.50, railH: 1.02, postW: 0.32 },
  ];

  const emitOuterMarbleNewel = (u, yBase, v, postW, railH) => {
    F.boxSpan(cols.stoneLight, u, plazaBaseY, yBase + 0.16, v, postW + 0.14, postW + 0.14);
    F.boxSpan(cols.ridgeWhite, u, yBase + 0.16, yBase + railH + 0.18, v, postW, postW);
    F.boxSpan(cols.stoneLight, u, yBase + railH + 0.18, yBase + railH + 0.26, v, postW + 0.08, postW + 0.08);
    const ly = yBase + railH + 0.26;
    F.cyl(cols.ridgeWhite, u, ly, v, postW * 0.28, postW * 0.46, 0.08, 8);
    F.cyl(cols.ridgeWhite, u, ly + 0.08, v, postW * 0.46, postW * 0.34, 0.09, 8);
    F.cyl(cols.ridgeWhite, u, ly + 0.17, v, postW * 0.34, postW * 0.08, 0.10, 8);
  };

  for (const ch of outerCheeks) {
    for (const fl of flights) {
      const pHL = F.pt2(fl.uHigh, ch.v - ch.w * 0.5);
      const pHR = F.pt2(fl.uHigh, ch.v + ch.w * 0.5);
      const pLR = F.pt2(fl.uLow, ch.v + ch.w * 0.5);
      const pLL = F.pt2(fl.uLow, ch.v - ch.w * 0.5);
      const cheekRing = [pHL, pHR, pLR, pLL];
      const topYs = [
        fl.yHigh + ch.railH - 0.12,
        fl.yHigh + ch.railH - 0.12,
        fl.yLow + ch.railH - 0.12,
        fl.yLow + ch.railH - 0.12,
      ];
      cols.ridgeWhite.pushPrism(cheekRing, [plazaBaseY, plazaBaseY, plazaBaseY, plazaBaseY], cheekRing, topYs);
      cols.stoneLight.pushStrut(
        F.pt3(fl.uHigh, fl.yHigh + ch.railH - 0.02, ch.v),
        F.pt3(fl.uLow, fl.yLow + ch.railH - 0.02, ch.v),
        ch.w + 0.10,
        0.16
      );
    }

    for (const ld of landings) {
      const uMid = (ld.uHigh + ld.uLow) * 0.5;
      const lenU = ld.uHigh - ld.uLow + 0.06;
      F.boxSpan(cols.ridgeWhite, uMid, plazaBaseY, ld.y + ch.railH - 0.12, ch.v, lenU, ch.w);
      F.boxSpan(cols.stoneLight, uMid, ld.y + ch.railH - 0.12, ld.y + ch.railH + 0.05, ch.v, lenU, ch.w + 0.10);
    }

    emitOuterMarbleNewel(-16.65, bastionTopY, ch.v, ch.postW, ch.railH);
    emitOuterMarbleNewel(-20.30, yL1, ch.v, ch.postW, ch.railH);
    emitOuterMarbleNewel(-24.50, yL2, ch.v, ch.postW, ch.railH);
    emitOuterMarbleNewel(-28.15, plazaY, ch.v, ch.postW + 0.04, ch.railH);
  }

  // 挂载独立命名核心精雕子组：中央御道丹陛 3D 汉白玉巨龙浮雕坡道（LongchengDragonRamp）
  const dragonRamp = buildLongchengDragonRamp(F, flights, landings, plazaY, bastionTopY, plazaBaseY, materialLib);
  group.add(dragonRamp);

  // 装配广场与高台网格
  addMeshWithEdges(group, cols.stoneLight.toGeometry(), materialLib.get('ybStoneLight'), materialLib, {
    name: 'LongchengPlazaAndBaseStoneLight',
    edgeAngle: 26,
  });
  addMeshWithEdges(group, cols.stoneWarm.toGeometry(), materialLib.get('ybStoneWarm'), materialLib, {
    name: 'LongchengPlazaAndBaseStoneWarm',
    edgeAngle: 26,
  });
  addMeshWithEdges(group, cols.ridgeWhite.toGeometry(), materialLib.get('ybRidgeWhite'), materialLib, {
    name: 'LongchengPlazaAndBaseMarbleWhite',
    edgeAngle: 26,
  });
  addMeshWithEdges(group, cols.greyBrick.toGeometry(), materialLib.get('ybGreyBrick'), materialLib, {
    name: 'LongchengBastionMasonry',
    edgeAngle: 26,
  });
  addMeshWithEdges(group, cols.timberRed.toGeometry(), materialLib.get('ybTimberRed'), materialLib, {
    name: 'LongchengBastionPortalDoors',
    edgeAngle: 24,
  });
  addMeshWithEdges(group, cols.timberDark.toGeometry(), materialLib.get('ybTimberDark'), materialLib, {
    name: 'LongchengBastionPortalFrames',
    edgeAngle: 24,
  });
  addMeshWithEdges(group, cols.gold.toGeometry(), materialLib.get('ybGold'), materialLib, {
    name: 'LongchengBastionPortalHardware',
    softEdges: true,
    edgeAngle: 28,
  });

  return group;
}

// ---------------------------------------------------------------------------
// 4. 子组二：46m 五重飞檐真·龙城阁宝塔主体（LongchengFourTierTower）
// ---------------------------------------------------------------------------
function buildFourTierTower(F, datums, materialLib) {
  const group = new THREE.Group();
  group.name = 'LongchengFourTierTower';

  const bastionTopY = datums.plazaY + BASTION_H; // +2.58m

  const cols = {
    plates: signs(512, 112),
    goldEaves: createCollector(),
    tileDark: createCollector(),
    tileMid: createCollector(),
    wallCream: createCollector(),
    timberRed: createCollector(),
    timberDark: createCollector(),
    stoneLight: createCollector(),
    stoneWarm: createCollector(),
    greyBrick: createCollector(),
    plaqueBlue: createCollector(),
    gold: createCollector(),
    lanternRed: createCollector(),
    glass: createCollector(),
  };

  // 一层实心石台明
  const t0 = PAVILION_TIERS[0];
  const daisTopY = bastionTopY + t0.floorOff; // +3.00m
  F.boxSpan(cols.greyBrick, 0, bastionTopY - 0.04, bastionTopY + 0.22, 0, t0.deckW + 0.36, t0.deckD + 0.36);
  F.boxSpan(cols.stoneLight, 0, bastionTopY + 0.22, daisTopY, 0, t0.deckW, t0.deckD);
  for (const side of [-1, 1]) {
    F.boxSpan(cols.stoneLight, side * (t0.deckW * 0.5 + 0.28), bastionTopY, bastionTopY + 0.26, 0, 0.56, 6.4);
    F.boxSpan(cols.stoneWarm, side * (t0.deckW * 0.5 + 0.72), bastionTopY, bastionTopY + 0.13, 0, 0.36, 6.8);
    F.boxSpan(cols.stoneLight, 0, bastionTopY, bastionTopY + 0.26, side * (t0.deckD * 0.5 + 0.28), 5.6, 0.56);
    F.boxSpan(cols.stoneWarm, 0, bastionTopY, bastionTopY + 0.13, side * (t0.deckD * 0.5 + 0.72), 6.0, 0.36);
  }

  for (let idx = 0; idx < PAVILION_TIERS.length; idx++) {
    const t = PAVILION_TIERS[idx];
    const floorY = bastionTopY + t.floorOff;
    const soffitBotY = floorY + t.h - 0.38;
    const eaveBaseY = floorY + t.h - 0.10;
    const hw = t.w * 0.5;
    const hd = t.d * 0.5;
    const coreHW = t.coreW * 0.5;
    const coreHD = t.coreD * 0.5;

    // 1) 二至五层实心可漫步回廊木楼板
    if (idx > 0) {
      const deckBotY = floorY - 0.44;
      F.boxSpan(cols.timberDark, 0, deckBotY, floorY - 0.14, 0, t.deckW - 0.16, t.deckD - 0.16);
      F.boxSpan(cols.timberRed, 0, floorY - 0.18, floorY, 0, t.deckW + 0.14, t.deckD + 0.14);
      F.boxSpan(cols.stoneWarm, 0, floorY - 0.04, floorY + 0.02, 0, t.deckW - 0.32, t.deckD - 0.32);
    }

    // 2) 退进暖黄米实心内墙核心 + 红棕木构明梁格架 + 格栅门窗
    F.boxSpan(cols.greyBrick, 0, floorY, floorY + 0.56, 0, t.coreW + 0.12, t.coreD + 0.12);
    F.boxSpan(cols.wallCream, 0, floorY + 0.56, eaveBaseY + 0.40, 0, t.coreW, t.coreD);
    F.boxSpan(cols.timberRed, 0, soffitBotY - 0.18, soffitBotY + 0.04, 0, t.coreW + 0.22, t.coreD + 0.22);
    F.boxSpan(cols.timberRed, 0, floorY + 0.52, floorY + 0.72, 0, t.coreW + 0.18, t.coreD + 0.18);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        F.boxSpan(cols.timberRed, sx * coreHW, floorY, soffitBotY, sz * coreHD, 0.34, 0.34);
      }
    }

    const doorH = Math.min(3.65, t.h - 1.15);
    const winH = Math.min(2.30, t.h - 1.85);
    const xBaySpan = t.coreW / (t.colsX - 1);
    const zBaySpan = t.coreD / (t.colsZ - 1);

    const xBays = idx < 3 ? [-1, 0, 1] : [0];
    for (const face of ['north', 'south']) {
      for (const b of xBays) {
        const isCenter = b === 0;
        const openW = isCenter ? Math.min(3.0, xBaySpan * 0.86) : Math.min(2.1, xBaySpan * 0.74);
        pushLatticeOpening(F, cols, {
          face,
          centerAlong: b * xBaySpan * 1.42,
          floorY,
          height: isCenter && idx === 0 ? doorH : winH,
          width: openW,
          isDoor: isCenter && idx === 0,
          wallOffset: coreHD,
        });
      }
    }
    const zBays = idx < 3 ? [-1, 0, 1] : [0];
    for (const face of ['west', 'east']) {
      for (const b of zBays) {
        const isCenter = b === 0;
        const openW = isCenter ? Math.min(3.3, zBaySpan * 0.88) : Math.min(2.1, zBaySpan * 0.72);
        pushLatticeOpening(F, cols, {
          face,
          centerAlong: b * zBaySpan * 1.26,
          floorY,
          height: isCenter ? doorH : winH,
          width: openW,
          isDoor: isCenter,
          wallOffset: coreHW,
        });
      }
    }

    // 3) 周圈实心红棕原木圆柱回廊 + 青石柱础 + 双层额枋 + 径向过梁
    const plinthH = 0.26;
    const colStartY = floorY + plinthH;
    const colH = soffitBotY - colStartY + 0.04;
    const emitCol = (u, v) => {
      F.cyl(cols.greyBrick, u, floorY, v, t.colR + 0.13, t.colR + 0.07, plinthH, 10);
      F.cyl(cols.timberRed, u, colStartY, v, t.colR, t.colR * 0.90, colH, 10);
      F.cyl(cols.timberDark, u, soffitBotY - 0.16, v, t.colR * 1.06, t.colR * 1.14, 0.16, 10);
    };

    const xs = [];
    for (let i = 0; i < t.colsX; i++) xs.push(-hw + (t.w * i) / (t.colsX - 1));
    const zs = [];
    for (let j = 0; j < t.colsZ; j++) zs.push(-hd + (t.d * j) / (t.colsZ - 1));

    for (const u of xs) {
      emitCol(u, -hd);
      emitCol(u, hd);
      for (const sgn of [-1, 1]) {
        F.boxSpan(cols.timberRed, u, soffitBotY - 0.28, soffitBotY + 0.02, sgn * ((hd + coreHD) * 0.5), 0.26, hd - coreHD + 0.32);
      }
    }
    for (let j = 1; j < zs.length - 1; j++) {
      const v = zs[j];
      emitCol(-hw, v);
      emitCol(hw, v);
      for (const sgn of [-1, 1]) {
        F.boxSpan(cols.timberRed, sgn * ((hw + coreHW) * 0.5), soffitBotY - 0.28, soffitBotY + 0.02, v, hw - coreHW + 0.32, 0.26);
      }
    }

    const beamH = 0.46;
    const beamBot = soffitBotY - beamH;
    for (const sgn of [-1, 1]) {
      F.boxSpan(cols.timberDark, 0, beamBot, beamBot + 0.26, sgn * hd, t.w + 0.50, 0.36);
      F.boxSpan(cols.timberRed, 0, beamBot + 0.26, soffitBotY + 0.02, sgn * hd, t.w + 0.58, 0.40);
      F.boxSpan(cols.timberDark, sgn * hw, beamBot, beamBot + 0.26, 0, 0.36, t.d + 0.50);
      F.boxSpan(cols.timberRed, sgn * hw, beamBot + 0.26, soffitBotY + 0.02, 0, 0.40, t.d + 0.58);
    }

    // 4) 100% 实心封底廊顶吊顶板
    F.boxSpan(cols.timberDark, 0, soffitBotY, eaveBaseY + 0.30, 0, t.w + 0.78, t.d + 0.78);

    // 5) 密排 3D 红棕斗拱托梁
    const dgScale = 1.05 - idx * 0.09;
    const dgBaseY = soffitBotY - 0.16;
    for (let i = 0; i < xs.length; i++) {
      pushDougongBracket(F, cols, xs[i], dgBaseY, -hd, 0, -1, dgScale);
      pushDougongBracket(F, cols, xs[i], dgBaseY, hd, 0, 1, dgScale);
      if (i < xs.length - 1) {
        const midU = (xs[i] + xs[i + 1]) * 0.5;
        pushDougongBracket(F, cols, midU, dgBaseY, -hd, 0, -1, dgScale * 0.88);
        pushDougongBracket(F, cols, midU, dgBaseY, hd, 0, 1, dgScale * 0.88);
      }
    }
    for (let j = 1; j < zs.length - 1; j++) {
      pushDougongBracket(F, cols, -hw, dgBaseY, zs[j], -1, 0, dgScale);
      pushDougongBracket(F, cols, hw, dgBaseY, zs[j], 1, 0, dgScale);
    }
    for (let j = 0; j < zs.length - 1; j++) {
      const midV = (zs[j] + zs[j + 1]) * 0.5;
      pushDougongBracket(F, cols, -hw, dgBaseY, midV, -1, 0, dgScale * 0.88);
      pushDougongBracket(F, cols, hw, dgBaseY, midV, 1, 0, dgScale * 0.88);
    }

    // 6) 二至五层红棕原木回廊横栏杆
    if (t.hasTimberRail) {
      pushTimberBalustrade(F, cols, t.deckW * 0.5 - 0.18, t.deckD * 0.5 - 0.18, floorY + 0.02, t.railH, {
        postSpacing: 2.35,
      });
    }

    // 7) 一层正中干练门廊柱框 + 醒目黛蓝金框门匾（直接承于宏阔一层大飞檐之下，完全匹配 10-longcheng-facade-axis.png！）
    if (t.hasGroundPlaque) {
      for (const sgn of [-1, 1]) {
        F.boxSpan(cols.timberRed, -hw - 0.12, soffitBotY - 2.35, soffitBotY - 0.42, sgn * 2.55, 0.36, 0.36);
      }
      F.boxSpan(cols.timberDark, -hw - 0.12, soffitBotY - 2.25, soffitBotY - 1.98, 0, 0.34, 5.4);
      pushIndigoGoldPlaque(F, cols, -hw - 0.34, soffitBotY - 1.18, t.plaqueW, t.plaqueH);
    }

    // 8) 100% 实心双面深炭青瓦重檐飞檐主屋顶
    pushSolidUpturnedRoof(
      cols.tileDark,
      F.cx,
      F.cz,
      t.roofW,
      t.roofD,
      eaveBaseY,
      t.roofTopW,
      t.roofTopD,
      t.roofH,
      F.yaw,
      {
        cornerLift: t.cornerLift,
        cornerFlare: t.cornerFlare,
        thickness: t.roofThick,
        sides: 4,
        curveSteps: 4,
        edgeSubdiv: 4,
        curvePower: 1.42,
        capTop: true,
        ridgeCollector: cols.tileMid,
        eaveLights: cols.goldEaves,
        ridgeSize: 0.18 - idx * 0.01,
      }
    );

    // 9) 二、三层正立面叠落大抱厦歇山山花
    if (t.gablePediment) {
      const gp = t.gablePediment;
      const gEaveY = eaveBaseY + 0.12;
      const totalRidgeLen = t.w + gp.proj * 2;
      for (const sgn of [-1, 1]) {
        const gu = sgn * (hw + gp.proj * 0.55);
        F.boxSpan(cols.timberDark, gu, soffitBotY - 0.18, gEaveY + 0.20, 0, gp.proj + 0.65, gp.span + 0.45);
        for (const vs of [-1, 1]) {
          F.cyl(cols.timberRed, sgn * (hw + gp.proj * 0.72), floorY, vs * (gp.span * 0.42), t.colR * 0.85, t.colR * 0.78, soffitBotY - floorY, 8);
        }
      }
      pushSolidXieshanGableRoof(F, cols, {
        ridgeAxis: 'x',
        uCenter: 0,
        vCenter: 0,
        ridgeLen: totalRidgeLen,
        gableSpan: gp.span,
        eaveY: gEaveY,
        gableH: gp.gableH,
        overhangRidge: gp.eaveOverhang,
        overhangEave: gp.eaveOverhang,
        thickness: 0.25,
        eaveLift: 0.46,
        showWestGable: true,
        showEastGable: gp.bothSides !== false,
        addChiwen: true,
      });

      if (gp.crossSpan) {
        const crossRidgeLen = t.d + gp.proj * 1.45;
        pushSolidXieshanGableRoof(F, cols, {
          ridgeAxis: 'z',
          uCenter: 0,
          vCenter: 0,
          ridgeLen: crossRidgeLen,
          gableSpan: gp.crossSpan,
          eaveY: gEaveY,
          gableH: gp.gableH * 0.88,
          overhangRidge: gp.eaveOverhang * 0.88,
          overhangEave: gp.eaveOverhang * 0.88,
          thickness: 0.24,
          eaveLift: 0.40,
          showNorthGable: true,
          showSouthGable: true,
          addChiwen: true,
        });
      }
    }

    // 10) 顶层西向正檐下黛蓝金字「龙城阁」立体匾额框
    if (t.hasTopPlaque) {
      pushIndigoGoldPlaque(F, cols, -hw - 0.36, soffitBotY - t.plaqueH * 0.5 - 0.08, t.plaqueW, t.plaqueH);
    }

    // 11) 四角翘角脊端小兽 + 底层/顶层四角克制点缀红宫灯
    const rHW = t.roofW * 0.5;
    const rHD = t.roofD * 0.5;
    const rDiag = Math.hypot(rHW, rHD);
    const flareU = (rHW / rDiag) * t.cornerFlare;
    const flareV = (rHD / rDiag) * t.cornerFlare;
    const cornerTipY = eaveBaseY + t.cornerLift + t.roofThick;

    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const cu = sx * (rHW + flareU);
        const cv = sz * (rHD + flareV);
        F.boxSpan(cols.tileMid, cu - sx * 0.14, cornerTipY - 0.02, cornerTipY + 0.40, cv - sz * 0.14, 0.20, 0.20);
        F.boxSpan(cols.stoneLight, cu - sx * 0.38, cornerTipY - 0.10, cornerTipY + 0.22, cv - sz * 0.38, 0.16, 0.16);
        pushPalaceLantern(
          F, cols, sx * (rHW - 0.45), eaveBaseY + t.cornerLift * .60, sz * (rHD - 0.45), 1.19 - idx*.072
        );
      }
    }

    // 12) 顶层宏阔重檐大歇山顶（暖黄米木构三角山花 + 深炭青瓦飘逸大飞檐 + 两端古典鸱吻）
    if (t.isCrown) {
      const crownBaseY = eaveBaseY + t.roofH + t.roofThick - 0.20;
      F.boxSpan(cols.timberRed, 0, crownBaseY - 0.26, crownBaseY + 0.16, 0, t.roofTopW - 0.12, t.roofTopD - 0.12);
      pushSolidXieshanGableRoof(F, cols, {
        ridgeAxis: 'x',
        uCenter: 0,
        vCenter: 0,
        ridgeLen: t.roofTopW + 0.40,
        gableSpan: t.roofTopD + 0.60,
        eaveY: crownBaseY + 0.06,
        gableH: t.crownGableH,
        overhangRidge: 1.25,
        overhangEave: 1.35,
        thickness: 0.28,
        eaveLift: 0.62,
        showWestGable: true,
        showEastGable: true,
        addChiwen: true,
      });
    }
  }

  towerPlaques(cols.plates, group, materialLib);
  const lit = (color, fill, day=.067) => streetMaterial(materialLib, { color, day, fill, tint: 0xffdfc1 });
  addMeshWithEdges(group, cols.goldEaves.toGeometry(), lit(0xffbd64, 3.19, .14), materialLib, {
    name: 'LongchengFiveEaves', edges: false, castShadow: false,
  });
  addMeshWithEdges(group, cols.tileDark.toGeometry(), lit(0x615752,.15), materialLib, {
    name: 'LongchengTowerTileRoofs',
    edgeAngle: 28,
  });
  addMeshWithEdges(group, cols.tileMid.toGeometry(), materialLib.get('ybTileMid'), materialLib, {
    name: 'LongchengTowerSlateRidges',
    softEdges: true,
    edgeAngle: 28,
  });
  addMeshWithEdges(group, cols.wallCream.toGeometry(), lit(0xffe4ba,.36), materialLib, {
    name: 'LongchengTowerCreamWallsAndGables',
    edgeAngle: 24,
  });
  addMeshWithEdges(group, cols.timberRed.toGeometry(), lit(0xbc4631,.68), materialLib, {
    name: 'LongchengTowerTimberStructure',
    edgeAngle: 26,
  });
  addMeshWithEdges(group, cols.timberDark.toGeometry(), lit(0x7e472a,.39), materialLib, {
    name: 'LongchengTowerDarkTimberAndSoffits',
    edgeAngle: 24,
  });
  addMeshWithEdges(group, cols.stoneLight.toGeometry(), materialLib.get('ybStoneLight'), materialLib, {
    name: 'LongchengTowerStoneDaisAndAccents',
    edgeAngle: 26,
  });
  addMeshWithEdges(group, cols.stoneWarm.toGeometry(), lit(0xe4c2a7,.195), materialLib, {
    name: 'LongchengTowerDeckFloors',
    edgeAngle: 26,
  });
  addMeshWithEdges(group, cols.greyBrick.toGeometry(), materialLib.get('ybGreyBrick'), materialLib, {
    name: 'LongchengTowerPlinths',
    edgeAngle: 26,
  });
  addMeshWithEdges(group, cols.plaqueBlue.toGeometry(), materialLib.get('ybPlaqueBlue'), materialLib, {
    name: 'LongchengTowerIndigoPlaques',
    edgeAngle: 24,
  });
  addMeshWithEdges(group, cols.gold.toGeometry(), lit(0xffbb4a,1.22,.256), materialLib, {
    name: 'LongchengTowerGoldPlaqueFrames',
    softEdges: true,
    edgeAngle: 28,
  });
  addMeshWithEdges(group, cols.lanternRed.toGeometry(), paperLight(materialLib), materialLib, {
    name: 'LongchengTowerPalaceLanterns',
    softEdges: true,
    edgeAngle: 32,
  });
  addMeshWithEdges(group, cols.glass.toGeometry(), lit(0xffb467,1.42,.139), materialLib, {
    name: 'LongchengTowerLatticeGlass',
    castShadow: false,
    edges: false,
  });

  return group;
}

// ---------------------------------------------------------------------------
// 5. 子组三：《龙城阁记》青石御碑、抱鼓石、青石香炉、仪仗灯柱、花台与环抱绿林（LongchengLandscaping）
// ---------------------------------------------------------------------------
function buildLandscaping(F, datums, materialLib) {
  const group = new THREE.Group();
  group.name = 'LongchengLandscaping';

  const plazaY = datums.plazaY;
  const bastionTopY = plazaY + BASTION_H;

  const cols = {
    stoneLight: createCollector(),
    stoneWarm: createCollector(),
    greyBrick: createCollector(),
    steleDark: createCollector(),
    gold: createCollector(),
    lawn: createCollector(),
    shrubs: [],
  };

  // --- 5.1 左下侧绿化坡旁《龙城阁记》深灰青石刻字御碑（09-longcheng-dragon-closeup.png 实景位置！） ---
  {
    const su = -26.4;
    const sv = -8.75;
    const [wx, wz] = F.pt2(su, sv);
    if (!isInYaobuProtectedRoad(wx, wz, 0.8)) {
      // 略微斜朝西偏北面向走近游客（extraYaw = -0.18）
      const sYaw = -0.18;
      // 实心须弥青石底座（深埋广场面下）
      F.boxSpan(cols.stoneWarm, su, plazaY - 0.04, plazaY + 0.30, sv, 0.92, 1.82, sYaw);
      F.boxSpan(cols.stoneLight, su, plazaY + 0.30, plazaY + 0.52, sv, 0.72, 1.56, sYaw);
      // 矩形深灰青石御碑本体（1.34m 宽 × 2.24m 高 × 0.34m 厚）
      F.boxSpan(cols.steleDark, su, plazaY + 0.52, plazaY + 2.76, sv, 0.34, 1.34, sYaw);
      // 四周雕刻浅灰边框与顶部微翘石碑额帽
      F.boxSpan(cols.stoneWarm, su, plazaY + 2.76, plazaY + 2.94, sv, 0.44, 1.46, sYaw);
      F.boxSpan(cols.stoneLight, su, plazaY + 2.94, plazaY + 3.04, sv, 0.36, 1.36, sYaw);
      // 碑面西侧纯 3D 竖排铭文雕纹线（零照片贴图！象征《龙城阁记》竖行阴刻金字）
      const cosS = Math.cos(sYaw);
      const sinS = Math.sin(sYaw);
      const localToStele = (du, dv) => [su + du * cosS + dv * sinS, sv - du * sinS + dv * cosS];
      // 碑顶横眉标题框
      const [tu, tv] = localToStele(-0.185, 0);
      F.boxSpan(cols.gold, tu, plazaY + 2.46, plazaY + 2.60, tv, 0.04, 0.72, sYaw);
      // 7 列竖排立体碑文雕纹条
      for (let colIdx = -3; colIdx <= 3; colIdx++) {
        const [lu, lv] = localToStele(-0.182, colIdx * 0.155);
        const colH = colIdx === -3 ? 1.15 : 1.68;
        F.boxSpan(cols.stoneLight, lu, plazaY + 2.38 - colH, plazaY + 2.38, lv, 0.032, 0.048, sYaw);
      }
      // 碑基周围低矮翠绿灌木簇（呼应 09 左下绿坡簇拥石碑的真实景致！）
      for (const [bu, bv, r] of [
        [-25.6, -9.8, 0.72],
        [-27.1, -9.5, 0.65],
        [-25.5, -8.1, 0.58],
      ]) {
        const [bx, bz] = F.pt2(bu, bv);
        cols.shrubs.push({x:bx,y:plazaY+.035,z:bz,yaw:bu+F.yaw,scale:r*1.64,h:1.04});
      }
    }
  }

  // --- 5.2 阶前对称白石雕石抱鼓石（u = -28.65, v = ±7.80） ---
  for (const sgn of [-1, 1]) {
    const du = -28.65;
    const dv = sgn * 7.80;
    const [wx, wz] = F.pt2(du, dv);
    if (isInYaobuProtectedRoad(wx, wz, 0.6)) continue;

    F.boxSpan(cols.stoneWarm, du, plazaY - 0.04, plazaY + 0.34, dv, 1.32, 0.72);
    F.boxSpan(cols.stoneLight, du, plazaY + 0.34, plazaY + 0.56, dv, 1.14, 0.58);
    cols.stoneLight.pushTube(F.pt3(du - 0.10, plazaY + 0.94, dv - 0.22), F.pt3(du - 0.10, plazaY + 0.94, dv + 0.22), 0.40, 12);
    cols.stoneWarm.pushTube(F.pt3(du - 0.10, plazaY + 0.94, dv - 0.26), F.pt3(du - 0.10, plazaY + 0.94, dv + 0.26), 0.20, 10);
    F.boxSpan(cols.stoneLight, du + 0.28, plazaY + 0.56, plazaY + 1.32, dv, 0.44, 0.48);
    F.cyl(cols.stoneWarm, du + 0.28, plazaY + 1.32, dv, 0.16, 0.22, 0.14, 8);
    F.cyl(cols.stoneLight, du + 0.28, plazaY + 1.46, dv, 0.20, 0.08, 0.22, 8);
  }

  // --- 5.3 高台西阶前庭青石三足宝鼎香炉（u = -15.35, v = 0） ---
  {
    const cu = -15.35;
    const cv = 0;
    F.cyl(cols.stoneWarm, cu, bastionTopY - 0.02, cv, 0.96, 0.88, 0.22, 8);
    F.cyl(cols.stoneLight, cu, bastionTopY + 0.20, cv, 0.80, 0.72, 0.18, 8);
    const legBaseY = bastionTopY + 0.36;
    for (let k = 0; k < 3; k++) {
      const ang = (k / 3) * Math.PI * 2 + Math.PI / 6;
      F.cyl(cols.greyBrick, cu + Math.cos(ang) * 0.40, legBaseY, cv + Math.sin(ang) * 0.40, 0.12, 0.10, 0.44, 8);
    }
    F.cyl(cols.greyBrick, cu, legBaseY + 0.34, cv, 0.52, 0.64, 0.34, 12);
    F.cyl(cols.greyBrick, cu, legBaseY + 0.68, cv, 0.64, 0.56, 0.22, 12);
    F.cyl(cols.gold, cu, legBaseY + 0.88, cv, 0.62, 0.66, 0.08, 12);
    for (const sgn of [-1, 1]) {
      F.boxSpan(cols.gold, cu, legBaseY + 0.68, legBaseY + 1.16, cv + sgn * 0.66, 0.13, 0.13);
      F.boxSpan(cols.gold, cu, legBaseY + 1.08, legBaseY + 1.20, cv + sgn * 0.55, 0.13, 0.24);
    }
    F.cyl(cols.greyBrick, cu, legBaseY + 0.96, cv, 0.52, 0.22, 0.20, 8);
    F.cyl(cols.gold, cu, legBaseY + 1.16, cv, 0.13, 0.04, 0.20, 8);
  }

  // --- 5.4 高台周边环抱式绿植花台 ---
  const planterSpecs = [
    { u0: -25.8, u1: -20.0, v0: -18.8, v1: -11.8 },
    { u0: 19.2, u1: 23.4, v0: -18.8, v1: -11.8 },
    { u0: 19.2, u1: 23.4, v0: 11.8, v1: 18.8 },
    { u0: -10.5, u1: -4.5, v0: -22.2, v1: -17.6 },
    { u0: 4.5, u1: 10.5, v0: -22.2, v1: -17.6 },
    { u0: 4.5, u1: 10.5, v0: 17.6, v1: 22.2 },
    // 紧贴西阶左右外缘的饱满绿植花池（给左下《龙城阁记》碑留出独立舒展空间）
    { u0: -23.8, u1: -17.6, v0: -11.2, v1: -8.0 },
    { u0: -22.4, u1: -17.6, v0: 8.0, v1: 10.8 },
  ];

  for (const pl of planterSpecs) {
    const cu = (pl.u0 + pl.u1) * 0.5;
    const cv = (pl.v0 + pl.v1) * 0.5;
    const [wx, wz] = F.pt2(cu, cv);
    if (isInYaobuProtectedRoad(wx, wz, 1.2)) continue;

    const wallT = 0.40;
    const wallH = 0.44;
    const lawnH = 0.35;
    const spanU = pl.u1 - pl.u0;
    const spanV = pl.v1 - pl.v0;

    F.boxSpan(cols.stoneWarm, cu, plazaY - 0.02, plazaY + wallH, pl.v0 + wallT * 0.5, spanU, wallT);
    F.boxSpan(cols.stoneWarm, cu, plazaY - 0.02, plazaY + wallH, pl.v1 - wallT * 0.5, spanU, wallT);
    F.boxSpan(cols.stoneWarm, pl.u0 + wallT * 0.5, plazaY - 0.02, plazaY + wallH, cv, wallT, spanV - wallT * 2);
    F.boxSpan(cols.stoneWarm, pl.u1 - wallT * 0.5, plazaY - 0.02, plazaY + wallH, cv, wallT, spanV - wallT * 2);

    F.boxSpan(cols.stoneLight, cu, plazaY + wallH, plazaY + wallH + 0.07, pl.v0 + wallT * 0.5, spanU + 0.08, wallT + 0.08);
    F.boxSpan(cols.stoneLight, cu, plazaY + wallH, plazaY + wallH + 0.07, pl.v1 - wallT * 0.5, spanU + 0.08, wallT + 0.08);
    F.boxSpan(cols.stoneLight, pl.u0 + wallT * 0.5, plazaY + wallH, plazaY + wallH + 0.07, cv, wallT + 0.08, spanV - wallT * 2);
    F.boxSpan(cols.stoneLight, pl.u1 - wallT * 0.5, plazaY + wallH, plazaY + wallH + 0.07, cv, wallT + 0.08, spanV - wallT * 2);

    F.boxSpan(cols.lawn, cu, plazaY - 0.02, plazaY + lawnH, cv, spanU - wallT * 2, spanV - wallT * 2);

    const nx=Math.ceil((spanU-2*wallT)/.83);
    const nz=Math.ceil((spanV-2*wallT)/.84);
    for(let j=0;j<nx;j++)for(let k=0;k<nz;k++){
      const [x,z]=F.pt2(pl.u0+wallT+(spanU-2*wallT)*(j+.5)/nx,pl.v0+wallT+(spanV-2*wallT)*(k+.5)/nz);
      cols.shrubs.push({x,y:plazaY+lawnH+.04,z,yaw:F.yaw+2.52*j+k*4.28,scale:1.17,h:.81+.13*((j+k)%3)});
    }
  }

  addMeshWithEdges(group, cols.stoneLight.toGeometry(), materialLib.get('ybStoneLight'), materialLib, {
    name: 'LongchengLandscapingStoneLight',
    edgeAngle: 26,
  });
  addMeshWithEdges(group, cols.stoneWarm.toGeometry(), materialLib.get('ybStoneWarm'), materialLib, {
    name: 'LongchengLandscapingStoneWarm',
    edgeAngle: 26,
  });
  addMeshWithEdges(group, cols.greyBrick.toGeometry(), materialLib.get('ybGreyBrick'), materialLib, {
    name: 'LongchengIncenseBurnerBody',
    edgeAngle: 26,
  });
  addMeshWithEdges(group, cols.steleDark.toGeometry(), materialLib.get('fqMetalDark'), materialLib, {
    name: 'LongchengSteleTablet',
    edgeAngle: 24,
  });
  addMeshWithEdges(group, cols.gold.toGeometry(), materialLib.get('ybGold'), materialLib, {
    name: 'LongchengIncenseBurnerAndSteleGold',
    softEdges: true,
    edgeAngle: 28,
  });
  addMeshWithEdges(group, cols.lawn.toGeometry(), materialLib.get('parkTerrace'), materialLib, {
    name: 'LongchengPlanterLawns',
    edges: false,
  });
  mountFlowerSprays(group, materialLib, cols.shrubs,'LongchengAzaleas',.41);

  // --- 5.5 古典仪仗石灯柱（InstancedMesh 批处理） ---
  const lampStoneCol = createCollector();
  lampStoneCol.pushCylinder(0, -0.04, 0, 0.40, 0.34, 0.32, 8);
  lampStoneCol.pushCylinder(0, 0.28, 0, 0.20, 0.15, 2.52, 8);
  lampStoneCol.pushBox(0, 2.90, 0, 0.56, 0.18, 0.56, 0);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      lampStoneCol.pushBox(sx * 0.20, 3.24, sz * 0.20, 0.08, 0.50, 0.08, 0);
    }
  }
  const lampStoneGeo = lampStoneCol.toGeometry();

  const lampCoreCol = createCollector();
  lampCoreCol.pushBox(0, 3.24, 0, 0.30, 0.42, 0.30, 0);
  const lampCoreGeo = lampCoreCol.toGeometry();

  const lampRoofCol = createCollector();
  pushSolidUpturnedRoof(lampRoofCol, 0, 0, 0.94, 0.94, 3.48, 0.04, 0.04, 0.42, 0, {
    cornerLift: 0.14,
    cornerFlare: 0.08,
    thickness: 0.09,
    sides: 4,
    curveSteps: 2,
    edgeSubdiv: 2,
  });
  const lampRoofGeo = lampRoofCol.toGeometry();

  const lampGoldCol = createCollector();
  lampGoldCol.pushCylinder(0, 3.96, 0, 0.10, 0.02, 0.20, 8);
  const lampGoldGeo = lampGoldCol.toGeometry();

  const lampLocalCoords = [
    [-28.8, -10.2],
    [-28.8, 5.8],
    [-26.8, -21.2],
    [-14.0, -21.8],
    [14.0, -21.8],
    [23.8, -21.2],
    [23.8, -7.2],
    [23.8, 7.2],
    [23.8, 21.2],
    [14.0, 21.8],
    [-2.5, 21.8],
  ];

  const lampMatrices = [];
  for (const [lu, lv] of lampLocalCoords) {
    const [wx, wz] = F.pt2(lu, lv);
    if (isInYaobuProtectedRoad(wx, wz, 0.8)) continue;
    lampMatrices.push({ x: wx, y: plazaY, z: wz, rotY: F.yaw });
  }

  createInstancedProps(lampStoneGeo, materialLib.get('ybStoneWarm'), lampMatrices, 'LongchengStoneLampPillars', { group });
  createInstancedProps(lampCoreGeo, paperLight(materialLib), lampMatrices, 'LongchengStoneLampCores', {
    group,
    castShadow: false,
  });
  createInstancedProps(lampRoofGeo, materialLib.get('ybTileDark'), lampMatrices, 'LongchengStoneLampRoofs', { group });
  createInstancedProps(lampGoldGeo, materialLib.get('ybGold'), lampMatrices, 'LongchengStoneLampFinials', { group });

  warmLanterns(group, materialLib, 'LongchengCourt', [], lampMatrices, true);

  // 5.6 青石树池与树荫
  const treePlacements = [
    { u: -21.2, v: -9.8, y: plazaY + 0.35, s: 1.06, rot: 0.3, tone: 'mid' },
    { u: -18.8, v: -9.9, y: plazaY + 0.35, s: 1.12, rot: 1.4, tone: 'dark' },
    { u: -20.0, v: 9.6, y: plazaY + 0.35, s: 1.04, rot: 2.2, tone: 'mid' },
    { u: -23.0, v: -15.3, y: plazaY + 0.35, s: 1.24, rot: 0.6, tone: 'dark' },
    { u: -20.8, v: -16.8, y: plazaY + 0.35, s: 1.08, rot: 1.9, tone: 'mid' },
    { u: 21.3, v: -15.3, y: plazaY + 0.35, s: 1.26, rot: 1.2, tone: 'dark' },
    { u: 21.3, v: 15.3, y: plazaY + 0.35, s: 1.24, rot: 2.1, tone: 'mid' },
    { u: -7.5, v: -19.9, y: plazaY + 0.35, s: 1.18, rot: 0.9, tone: 'dark' },
    { u: 7.5, v: -19.9, y: plazaY + 0.35, s: 1.20, rot: 1.7, tone: 'mid' },
    { u: 7.5, v: 19.9, y: plazaY + 0.35, s: 1.22, rot: 2.6, tone: 'dark' },
    { u: -27.2, v: -15.6, y: plazaY, s: 1.12, rot: 0.2, tone: 'light' },
    { u: -25.4, v: -20.2, y: plazaY, s: 1.16, rot: 1.1, tone: 'dark' },
    { u: -17.4, v: -21.2, y: plazaY, s: 1.22, rot: 1.5, tone: 'mid' },
    { u: -14.2, v: -17.4, y: plazaY, s: 1.08, rot: 2.5, tone: 'light' },
    { u: 16.5, v: -21.2, y: plazaY, s: 1.24, rot: 2.3, tone: 'dark' },
    { u: 22.8, v: -9.8, y: plazaY, s: 1.14, rot: 0.7, tone: 'mid' },
    { u: 22.8, v: -5.2, y: plazaY, s: 1.06, rot: 2.8, tone: 'light' },
    { u: 22.8, v: 5.2, y: plazaY, s: 1.08, rot: 1.9, tone: 'mid' },
    { u: 22.8, v: 9.8, y: plazaY, s: 1.16, rot: 0.4, tone: 'dark' },
    { u: 16.5, v: 21.2, y: plazaY, s: 1.22, rot: 2.9, tone: 'dark' },
    { u: 13.8, v: 17.6, y: plazaY, s: 1.08, rot: 1.3, tone: 'mid' },
    { u: -1.8, v: 20.6, y: plazaY, s: 1.14, rot: 0.5, tone: 'light' },
  ];

  const allTrunkMats = [];
  const treeWellCol = createCollector();

  for (const tp of treePlacements) {
    const [wx, wz] = F.pt2(tp.u, tp.v);
    if (isInYaobuProtectedRoad(wx, wz, 1.3)) continue;
    const sc = Math.max(0.96, tp.s);
    const matItem = { x: wx, y: tp.y, z: wz, rotY: F.yaw + tp.rot, sx: sc, sy: sc, sz: sc };
    allTrunkMats.push(matItem);

    if (tp.y <= plazaY + 0.05) {
      treeWellCol.pushBox(wx, plazaY + 0.14, wz, 1.72, 0.28, 1.72, F.yaw);
    }
  }

  addMeshWithEdges(group, treeWellCol.toGeometry(), materialLib.get('ybStoneWarm'), materialLib, {
    name: 'LongchengTreeWells',
    edgeAngle: 26,
  });

  yaobuTrees(group, materialLib, 'LongchengCourt', allTrunkMats, true);

  return group;
}

// ---------------------------------------------------------------------------
// 6. 顶层导出入口：createLongchengPavilion
// ---------------------------------------------------------------------------

/**
 * 构建真·龙城阁主地标（宽阔青灰石高台基座 + 纯白汉白玉护栏与中央 3D 盘龙丹陛大踏步
 * + 《龙城阁记》青石御碑 + 46m 五重飞檐叠落大抱厦歇山宝阁 + 黛蓝金字立体匾额 + 三色茂密翠绿乔木）。
 *
 * @param {object} datums resolveYaobuDatums(mapCtx) 返回的统一标高字典
 * @param {object} mapCtx createMapContext 返回值
 * @param {object} materialLib ClayToonMaterialLibrary 实例
 * @returns {THREE.Group} LongchengPavilionGroup
 */
export function createLongchengPavilion(datums, mapCtx, materialLib) {
  const resolvedDatums =
    datums && Number.isFinite(datums.plazaY) && Number.isFinite(datums.groundY)
      ? datums
      : resolveYaobuDatums(mapCtx || { sampleHeight: () => YAOBU_DEFAULT_DATUMS.groundY });

  const F = makeLocalFrame(ANCHOR_X, ANCHOR_Z, ANCHOR_YAW);

  const root = new THREE.Group();
  root.name = 'LongchengPavilionGroup';

  root.add(buildPlazaAndBase(F, resolvedDatums, materialLib));
  root.add(buildFourTierTower(F, resolvedDatums, materialLib));
  root.add(buildLandscaping(F, resolvedDatums, materialLib));

  return root;
}
