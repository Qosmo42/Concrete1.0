import { addBench } from '../../RestSpots.js';
import * as THREE from 'three';
import {
  resolveCbdDatums,
  ensureCCW,
  createCollector,
  addMeshWithEdges,
  buildStairFlight,
  createInstancedProps,
  makeChamferedRing,
  pushChamferedBlock,
  isInCbdProtectedRoad,
} from './CbdKit.js';
import {
  getCbdBotanicalMaterials,
  applyCylindricalUVs,
  applyBoxPlanarUVs,
  createSmoothBotanicalCollector,
  pushOrganicPlanterFoliage,
  pushMultiSlatBench,
  tagSolidMesh,
} from './BubugaoPlaza.js';

/**
 * 最高精度实景 + ArcGIS 正射航拍对标重塑 — 柳州地王国际财富中心 + 地王公馆伴生超高层群（DiwangTower.js）
 *
 * 严格对照用户高清无人机实拍与 ArcGIS 正射顶视：
 *   - docs/references/real-photos/00-user-diwang-real.webp
 *   - docs/references/arcgis-aerials/arcgis-01-diwang-bubugao.jpg
 *
 * 导出：export function createDiwangTower(datums, mapCtx, materialLib, geometryData)
 * 返回独立命名根组 `DiwangTowerGroup`，内含 4 个独立命名子组：
 *   1. DiwangMainTower          — 303m 自然微收分修长主塔（底部 42×41m 流畅收分至顶冠 33.4×32.4m，顶 +300.80m）+ 灵魂特征「四面居中贯通深凹竖缝（宽 3.2m × 深 1.8m）」将四立面一分为二 + 暖古铜/深钢灰精致幕墙网格 + 2 道克制暗色避难腰带 + 齐平流线收分暗玻璃塔冠（零水平百叶方笼）+ 平嵌圆形停机坪与 3D 白色「H」
 *   2. DiwangCommercialPodium   — 贴合 b#7229 地块的现代香槟银灰/深蓝灰玻璃商业裙房 + 南双层通高玻璃大堂/悬挑雨棚 + 西侧步步高空中连廊精确对接框（X=-541.8, Z=-812, y∈[+10.5,+15.2]）
 *   3. DiwangCompanionTowers    — 严格对齐 00 无人机图与 arcgis-01 顶视的 3 组地王公馆超高层 + 共享 20m 大裙房：
 *      - 公寓 1 单元（b#7237, 220m）：平顶修长板楼 + 极粗浅白「回」字形巨型立体相框外框（厚 1.9m）+ 框内致密暖灰住宅阳台格栅 + 窄山墙居中竖向暗槽 + 规整浅白女儿墙与居中内嵌屋顶机房；
 *      - 住宅 2-3 单元（b#7247, 192m）与 住宅 4-5 单元（b#7238, 192m）：两对紧连的 H 形双拼板塔 + 密排暖灰住宅窗格/阳台横竖线条 + 平顶错层机电收口；
 *      - 20m 共享裙房（b#7248，严守 Z <= -869 零侵入步步高）与屋顶花园绿化带。
 *   4. DiwangCeremonialForecourt— 南侧现代花岗岩前广场（严守 Z <= -755 零侵广场路、清空 X∈[-540,-522], Z∈[-765,-754] 天桥东北步梯净空区）+ 高大棕榈树阵 + 礼仪旗阵、花池坐凳与广场灯杆
 *
 * 坐标系：+X 东，+Z 南，+Y 上，单位：米（与 public/data/geometry.json 100% 一致）。
 */

// ---------------------------------------------------------------------------
// 实测建筑定位与地块基准参数
// ---------------------------------------------------------------------------

const TOWER_CX = -501.0;
const TOWER_CZ = -814.5;
const TOWER_TOTAL_H = 303.0; // groundY(-2.2) + 303.0 = +300.80m world

// 严格贴合 b#7229 实测折形边界且 100% 落在 diwang-tower 排斥区内
const PODIUM_OUTER_RING = Object.freeze([
  Object.freeze([-541.8, -790.0]), // SW 角
  Object.freeze([-432.8, -790.0]), // SE 角
  Object.freeze([-432.8, -815.9]), // 东立面北端
  Object.freeze([-507.5, -882.5]), // 北角顶点
  Object.freeze([-541.8, -846.1]), // NW 角
]);

const PODIUM_HEIGHT = 18.5; // groundY + 18.5 = +16.30m world
const PODIUM_PARAPET_H = 1.15;

// 步步高东侧空中玻璃连廊精确对接坐标（世界标高）
const SKYBRIDGE_X = -541.8;
const SKYBRIDGE_Z = -812.0;
const SKYBRIDGE_WIDTH = 7.6;
const SKYBRIDGE_Y0 = 10.5;
const SKYBRIDGE_Y1 = 15.2;

// 现代前广场严格范围（严守 Z <= -756.0，绝不侵入广场路 Z <= -755 红线）
const FORECOURT_MIN_X = -540.0;
const FORECOURT_MAX_X = -434.0;
const FORECOURT_MIN_Z = -790.0;
const FORECOURT_MAX_Z = -756.0;

// 地王公馆共享 20m 商业/居住底座裙房（贴合 b#7248，严守 Z <= -869 零侵入步步高南翼 Z > -866）
const COMPANION_PODIUM_RING = Object.freeze([
  Object.freeze([-695.0, -896.0]),
  Object.freeze([-652.0, -895.0]),
  Object.freeze([-604.0, -882.0]),
  Object.freeze([-576.0, -869.0]),
  Object.freeze([-548.0, -869.0]),
  Object.freeze([-548.0, -942.0]),
  Object.freeze([-578.0, -962.0]),
  Object.freeze([-667.0, -972.0]),
  Object.freeze([-695.0, -970.0]),
]);
const COMPANION_PODIUM_H = 20.0; // groundY + 20.0 = +17.80m world

// 公寓 1 单元（b#7237，最西侧平顶「回」字巨型相框板楼）实测定位参数
const APT1_CX = -711.0;
const APT1_CZ = -933.3;
const APT1_YAW = 0.0492; // +2.82°（100% 贴合 b#7237 4 个实测角点）
const APT1_TOTAL_H = 220.0; // 平顶女儿墙顶 groundY + 220.0 = +217.80m world

// ---------------------------------------------------------------------------
// 通用高精度实心封闭几何辅助函数
// ---------------------------------------------------------------------------

/**
 * 将局部二维点 (lx, lz) 按中心 (cx, cz) 与偏航 yaw 转换为世界 XZ 坐标（与 CbdKit.makeChamferedRing 100% 一致）。
 */
function localToWorldXZ(cx, cz, yaw, lx, lz) {
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  return [cx + lx * cosY + lz * sinY, cz - lx * sinY + lz * cosY];
}

/**
 * 将 CCW 二维轮廓环沿每条边外法线等距偏移（dist > 0 外扩，dist < 0 内缩）。
 */
function offsetRingCCW(ring, dist) {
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
    const tx = dx / len;
    const tz = dz / len;
    const nx = -tz;
    const nz = tx;
    edges.push({
      ax: a[0] + nx * dist,
      az: a[1] + nz * dist,
      tx,
      tz,
      nx,
      nz,
    });
  }

  const out = [];
  for (let i = 0; i < n; i++) {
    const prev = edges[(i - 1 + n) % n];
    const curr = edges[i];
    const denom = prev.tx * curr.tz - prev.tz * curr.tx;
    if (Math.abs(denom) < 1e-4) {
      out.push([
        ccw[i][0] + (prev.nx + curr.nx) * 0.5 * dist,
        ccw[i][1] + (prev.nz + curr.nz) * 0.5 * dist,
      ]);
    } else {
      const rx = curr.ax - prev.ax;
      const rz = curr.az - prev.az;
      const t = (rx * curr.tz - rz * curr.tx) / denom;
      const px = prev.ax + prev.tx * t;
      const pz = prev.az + prev.tz * t;
      const maxShift = Math.abs(dist) * 3.0 + 0.5;
      if (Math.hypot(px - ccw[i][0], pz - ccw[i][1]) > maxShift) {
        out.push([
          ccw[i][0] + (prev.nx + curr.nx) * 0.5 * dist,
          ccw[i][1] + (prev.nz + curr.nz) * 0.5 * dist,
        ]);
      } else {
        out.push([px, pz]);
      }
    }
  }
  return ensureCCW(out);
}

/**
 * 生成以 (cx, cz) 为中心、半径 r、段数 segs 的 +Y 俯视 CCW 正多边形圆环点集。
 */
function makeCircleRing(cx, cz, r, segs = 36) {
  const pts = [];
  for (let i = 0; i < segs; i++) {
    const ang = -(i / segs) * Math.PI * 2;
    pts.push([cx + Math.cos(ang) * r, cz + Math.sin(ang) * r]);
  }
  return ensureCCW(pts);
}

/**
 * 压入一段实心封闭环形体（外圈 outerR、内孔 innerR，高 y0..y1，杜绝叠片闪面）。
 */
function pushAnnularRing(collector, cx, cz, outerR, innerR, y0, y1, segs = 36) {
  if (outerR <= innerR + 1e-3 || y1 <= y0 + 1e-4) return;
  const outer = makeCircleRing(cx, cz, outerR, segs);
  const inner = makeCircleRing(cx, cz, innerR, segs);
  collector.pushExtrudedPolygon(outer, y0, y1, { holes: [inner] });
}

/**
 * 生成地王 303 主塔专属 24 顶点「柔和倒角 + 四面居中深凹竖缝」严格 CCW 轮廓环。
 * - 四角切角 cut（可设柔和倒角），东/北/西/南四主立面正中各向内深凹 slotW × slotDepth 竖槽。
 * - 固定严格 24 顶点绕序，便于相邻标高截面直接做 100% 实心封闭连续收分放样（pushTaperedRingLoft）。
 */
function makeSlottedTowerRing(cx, cz, w, d, cut, slotW, slotDepth) {
  const hx = w * 0.5;
  const hz = d * 0.5;
  const c = Math.max(0.2, Math.min(cut, Math.min(w, d) * 0.22));
  const sw = Math.max(0.2, Math.min(slotW * 0.5, Math.min(hx, hz) - c - 1.5));
  const sd = Math.max(0.2, Math.min(slotDepth, Math.min(hx, hz) * 0.25));

  // 严格 +Y 俯视 CCW 24 顶点序列（SE 切角 -> 东面凹槽 -> NE 切角 -> 北面凹槽 -> NW 切角 -> 西面凹槽 -> SW 切角 -> 南面凹槽）
  const local = [
    [hx - c, hz],
    [hx, hz - c],
    [hx, sw],
    [hx - sd, sw],
    [hx - sd, -sw],
    [hx, -sw],
    [hx, -hz + c],
    [hx - c, -hz],
    [sw, -hz],
    [sw, -hz + sd],
    [-sw, -hz + sd],
    [-sw, -hz],
    [-hx + c, -hz],
    [-hx, -hz + c],
    [-hx, -sw],
    [-hx + sd, -sw],
    [-hx + sd, sw],
    [-hx, sw],
    [-hx, hz - c],
    [-hx + c, hz],
    [-sw, hz],
    [-sw, hz - sd],
    [sw, hz - sd],
    [sw, hz],
  ];
  return local.map(([lx, lz]) => [cx + lx, cz + lz]);
}

/**
 * 将上下两个同顶点数 CCW 二维环（ringBot @ y0, ringTop @ y1）放样为 100% 实心封闭收分棱台体。
 * 使用 THREE.ShapeUtils.triangulateShape 精确三角化任意凹多边形（如四面凹槽地王主塔截面）的顶底盖板，保证法线 100% 朝外。
 */
function pushTaperedRingLoft(collector, ringBot, y0, ringTop, y1, opts = {}) {
  const n = ringBot.length;
  if (n < 3 || ringTop.length !== n || y1 <= y0 + 1e-4) return;

  const capTop = opts.capTop !== false;
  const capBottom = opts.capBottom !== false;
  const topYFn = typeof opts.topYFn === 'function' ? opts.topYFn : null;
  const getTopY = (p) => (topYFn ? topYFn(p[0], p[1]) : y1);

  // 1) 外侧壁（ringBot / ringTop 均严格 +Y 俯视 CCW，边 i->j 与向上向量叉积法线天然朝外）
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const b0 = [ringBot[i][0], y0, ringBot[i][1]];
    const b1 = [ringBot[j][0], y0, ringBot[j][1]];
    const t1 = [ringTop[j][0], getTopY(ringTop[j]), ringTop[j][1]];
    const t0 = [ringTop[i][0], getTopY(ringTop[i]), ringTop[i][1]];
    const ux = b1[0] - b0[0];
    const uy = b1[1] - b0[1];
    const uz = b1[2] - b0[2];
    const vx = t0[0] - b0[0];
    const vy = t0[1] - b0[1];
    const vz = t0[2] - b0[2];
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    collector.pushQuad(b0, b1, t1, t0, [nx, ny, nz]);
  }

  // 2) 顶盖与底盖（支持凹多边形精确 Earcut 三角化）
  if (capTop) {
    const pts2 = ringTop.map((p) => new THREE.Vector2(p[0], p[1]));
    const tris = THREE.ShapeUtils.triangulateShape(pts2, []);
    for (const [ia, ib, ic] of tris) {
      const a = ringTop[ia];
      const b = ringTop[ib];
      const c = ringTop[ic];
      collector.pushTri([a[0], getTopY(a), a[1]], [b[0], getTopY(b), b[1]], [c[0], getTopY(c), c[1]], [0, 1, 0]);
    }
  }
  if (capBottom) {
    const pts2 = ringBot.map((p) => new THREE.Vector2(p[0], p[1]));
    const tris = THREE.ShapeUtils.triangulateShape(pts2, []);
    for (const [ia, ib, ic] of tris) {
      const a = ringBot[ia];
      const b = ringBot[ib];
      const c = ringBot[ic];
      collector.pushTri([a[0], y0, a[1]], [c[0], y0, c[1]], [b[0], y0, b[1]], [0, -1, 0]);
    }
  }
}

/**
 * 沿上下同结构空心双环（outerBot/innerBot @ y0 -> outerTop/innerTop @ y1）放样 100% 实心封闭斜收分空心女儿墙环。
 */
function pushTaperedHollowWall(collector, outerBot, innerBot, y0, outerTop, innerTop, y1, opts = {}) {
  const n = outerBot.length;
  if (n < 3 || outerTop.length !== n || innerBot.length !== n || innerTop.length !== n) return;
  const topYFn = typeof opts.topYFn === 'function' ? opts.topYFn : null;
  const getTopY = (p) => (topYFn ? topYFn(p[0], p[1]) : y1);

  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const ob0 = [outerBot[i][0], y0, outerBot[i][1]];
    const ob1 = [outerBot[j][0], y0, outerBot[j][1]];
    const ot1 = [outerTop[j][0], getTopY(outerTop[j]), outerTop[j][1]];
    const ot0 = [outerTop[i][0], getTopY(outerTop[i]), outerTop[i][1]];

    const ib0 = [innerBot[i][0], y0, innerBot[i][1]];
    const ib1 = [innerBot[j][0], y0, innerBot[j][1]];
    const it1 = [innerTop[j][0], getTopY(innerTop[j]), innerTop[j][1]];
    const it0 = [innerTop[i][0], getTopY(innerTop[i]), innerTop[i][1]];

    // 外壁（法线朝外）
    const ux = ob1[0] - ob0[0];
    const uz = ob1[2] - ob0[2];
    const vx = ot0[0] - ob0[0];
    const vy = ot0[1] - ob0[1];
    const vz = ot0[2] - ob0[2];
    collector.pushQuad(ob0, ob1, ot1, ot0, [-uz * vy, uz * vx - ux * vz, ux * vy]);

    // 内壁（法线朝内孔）
    const iux = ib1[0] - ib0[0];
    const iuz = ib1[2] - ib0[2];
    const ivx = it0[0] - ib0[0];
    const ivy = it0[1] - ib0[1];
    const ivz = it0[2] - ib0[2];
    collector.pushQuad(ib1, ib0, it0, it1, [iuz * ivy, -(iuz * ivx - iux * ivz), -iux * ivy]);

    // 顶压面（法线朝 +Y）与底面（法线朝 -Y）
    collector.pushQuad(ot0, ot1, it1, it0, [0, 1, 0]);
    collector.pushQuad(ob1, ob0, ib0, ib1, [0, -1, 0]);
  }
}

/**
 * 生成 H 形住宅单元 12 顶点严格 CCW 平面轮廓（精确对照 arcgis-01 顶视的住宅 2-3 / 4-5 单元！）。
 */
function makeHUnitRing(cx, cz, w, d, notchW, notchD, yaw = 0) {
  const hx = w * 0.5;
  const hz = d * 0.5;
  const nw = Math.max(0.5, Math.min(notchW * 0.5, hx - 2.0));
  const nd = Math.max(0.5, Math.min(notchD, hz - 2.5));
  const local = [
    [hx, hz],
    [hx, -hz],
    [nw, -hz],
    [nw, -hz + nd],
    [-nw, -hz + nd],
    [-nw, -hz],
    [-hx, -hz],
    [-hx, hz],
    [-nw, hz],
    [-nw, hz - nd],
    [nw, hz - nd],
    [nw, hz],
  ];
  return ensureCCW(local.map(([lx, lz]) => localToWorldXZ(cx, cz, yaw, lx, lz)));
}

// ---------------------------------------------------------------------------
// 子组 1：DiwangMainTower（303m 自然微收分 + 四面居中深凹竖缝 + 齐平暗玻璃收分塔冠）
// ---------------------------------------------------------------------------

function buildMainTower(groundY, materialLib) {
  const group = new THREE.Group();
  group.name = 'DiwangMainTower';

  const baseY = groundY - 1.2; // -3.40m 深埋基底
  const hY = (h) => groundY + h;

  const cGlass = createCollector(); // 主幕墙冷深银灰蓝玻璃 (cbdDiwangGlass)
  const cCrownGlass = createCollector(); // 齐平收分暗玻璃塔冠 (cbdBubugaoCrystalGlass)
  const cBronze = createCollector(); // 暖古铜质感楼层水平幕墙腰线 (fqBronzeFrame)
  const cDark = createCollector(); // 细密深钢灰斜收分竖向幕墙龙骨 (fqMetalDark)
  const cSlot = createCollector(); // 四面居中深凹竖缝暗槽与避难机电腰带 (cbdScreenDark)
  const cRefuge = createCollector(); // 避难层百叶/停机坪圆盘/顶部简洁女儿墙 (cbdDiwangRefuge)
  const cTrim = createCollector(); // 停机坪洁白标识环与 3D 白色「H」 (cbdDiwangTrim)
  const cGold = createCollector(); // 停机坪内助降环 (cbdSignGold)

  // 自然流畅连续收分轮廓函数（对照 00-user-diwang-real.webp：底 42.0×41.0m 优雅收分至顶 33.4×32.4m！）
  const dimsAtH = (h) => {
    const t = Math.max(0, Math.min(1, (h - 19.0) / (TOWER_TOTAL_H - 19.0)));
    // 轻微外凸的柔和修长抛物线收分（底部饱满挺拔，上半段优雅内收，完全还原 00 无人机图流线剪影！）
    const ease = 0.58 * t + 0.42 * t * t;
    const w = 42.0 - ease * 8.6; // 42.0m -> 33.4m
    const d = 41.0 - ease * 8.6; // 41.0m -> 32.4m
    const cut = 2.9 - ease * 0.35; // 柔和倒角 2.90m -> 2.55m
    const slotW = 3.3 - ease * 0.35; // 中轴深槽宽 3.30m -> 2.95m
    const slotD = 1.85 - ease * 0.15; // 中轴深槽深 1.85m -> 1.70m
    return { w, d, cut, slotW, slotD };
  };

  const ringAtH = (h, shrink = 0) => {
    const dm = dimsAtH(h);
    return makeSlottedTowerRing(
      TOWER_CX,
      TOWER_CZ,
      dm.w - shrink * 2,
      dm.d - shrink * 2,
      Math.max(1.0, dm.cut - shrink * 0.35),
      dm.slotW,
      Math.max(0.8, dm.slotD - shrink * 0.25)
    );
  };

  // 1) 主塔底部深埋核芯与出裙房过渡颈环（baseY .. hY(19.5)）
  const baseRing = ringAtH(19.0);
  pushTaperedRingLoft(cGlass, baseRing, baseY, baseRing, hY(19.5));
  const collarRing = ringAtH(19.0, -0.35);
  pushTaperedRingLoft(cDark, collarRing, hY(18.9), collarRing, hY(19.65));

  // 辅助：沿四面 8 片半幅幕墙 + 4 处柔和倒角压入严格随塔身收分的竖向幕墙龙骨
  const pushTaperedSlottedMullions = (col, h0, h1, spacing, finW, finD, clearGap) => {
    const r0 = ringAtH(h0);
    const r1 = ringAtH(h1);
    const y0 = hY(h0);
    const y1 = hY(h1);

    // 24 顶点轮廓中，8 片外露主玻璃半立面的边索引为：
    //   东半幅: (1->2), (5->6) | 北半幅: (7->8), (11->12) | 西半幅: (13->14), (17->18) | 南半幅: (19->20), (23->0)
    // 4 处柔和转角切角边索引为：(0->1), (6->7), (12->13), (18->19)
    const faceEdges = [1, 5, 7, 11, 13, 17, 19, 23];
    const chamferEdges = [0, 6, 12, 18];

    const pushEdgeStrut = (ei, u, wMul = 1.0, dMul = 1.0) => {
      const ej = (ei + 1) % 24;
      const a0 = r0[ei];
      const b0 = r0[ej];
      const a1 = r1[ei];
      const b1 = r1[ej];
      const dx0 = b0[0] - a0[0];
      const dz0 = b0[1] - a0[1];
      const len0 = Math.hypot(dx0, dz0) || 1;
      const nx0 = -dz0 / len0;
      const nz0 = dx0 / len0;

      const dx1 = b1[0] - a1[0];
      const dz1 = b1[1] - a1[1];
      const len1 = Math.hypot(dx1, dz1) || 1;
      const nx1 = -dz1 / len1;
      const nz1 = dx1 / len1;

      const off = clearGap + finD * dMul * 0.5;
      const p0 = [a0[0] + dx0 * u + nx0 * off, y0, a0[1] + dz0 * u + nz0 * off];
      const p1 = [a1[0] + dx1 * u + nx1 * off, y1, a1[1] + dz1 * u + nz1 * off];
      col.pushStrut(p0, p1, finW * wMul, finD * dMul);
    };

    for (const ei of faceEdges) {
      const ej = (ei + 1) % 24;
      const edgeLen = Math.hypot(r0[ej][0] - r0[ei][0], r0[ej][1] - r0[ei][1]);
      const spans = Math.max(3, Math.round(edgeLen / spacing));
      for (let k = 0; k <= spans; k++) {
        const u = 0.04 + 0.92 * (k / spans);
        const isBorder = k === 0 || k === spans;
        pushEdgeStrut(ei, u, isBorder ? 1.35 : 1.0, isBorder ? 1.25 : 1.0);
      }
    }
    // 四柔和转角各布 2 道细腻收边肋条，强化圆润折角高光
    for (const ei of chamferEdges) {
      pushEdgeStrut(ei, 0.33, 1.15, 1.1);
      pushEdgeStrut(ei, 0.67, 1.15, 1.1);
    }
  };

  // 辅助：在高度 hh 处沿 8 片外露主立面 + 4 处切角压入严格跟随收分的水平暖古铜/暗灰幕墙腰线带（跳过深凹槽内壁，保证中轴深槽纯粹锐利！）
  const pushSlottedSpandrelBand = (col, hh, bandH, protrude) => {
    const r = ringAtH(hh);
    const cy = hY(hh);
    const outerEdges = [0, 1, 5, 6, 7, 11, 12, 13, 17, 18, 19, 23];
    for (const ei of outerEdges) {
      const ej = (ei + 1) % 24;
      const a = r[ei];
      const b = r[ej];
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const len = Math.hypot(dx, dz);
      if (len < 0.4) continue;
      const tx = dx / len;
      const tz = dz / len;
      const nx = -tz;
      const nz = tx;
      const yaw = Math.atan2(-tz, tx);
      const depth = protrude + 0.24;
      const cx = (a[0] + b[0]) * 0.5 + nx * (protrude - depth * 0.5);
      const cz = (a[1] + b[1]) * 0.5 + nz * (protrude - depth * 0.5);
      col.pushBox(cx, cy, cz, len + 0.18, bandH, depth, yaw);
    }
  };

  // 辅助：在四面居中深凹竖缝内部压入贯通暗色凹槽衬背板与深色横向格栅，强化 00 无人机图极富辨识度的四面中轴黑线！
  const pushCenterSlotDetails = (h0, h1) => {
    const r0 = ringAtH(h0);
    const r1 = ringAtH(h1);
    const y0 = hY(h0);
    const y1 = hY(h1);
    // 4 道深凹竖缝的底壁边索引：东(3->4), 北(9->10), 西(15->16), 南(21->22)
    const slotBackEdges = [3, 9, 15, 21];
    for (const ei of slotBackEdges) {
      const ej = (ei + 1) % 24;
      const a0 = r0[ei];
      const b0 = r0[ej];
      const a1 = r1[ei];
      const b1 = r1[ej];
      const dx0 = b0[0] - a0[0];
      const dz0 = b0[1] - a0[1];
      const len0 = Math.hypot(dx0, dz0) || 1;
      const nx0 = -dz0 / len0;
      const nz0 = dx0 / len0;
      const dx1 = b1[0] - a1[0];
      const dz1 = b1[1] - a1[1];
      const len1 = Math.hypot(dx1, dz1) || 1;
      const nx1 = -dz1 / len1;
      const nz1 = dx1 / len1;

      // 居中深暗槽背衬竖条（微突于槽底 +0.18m，绝不与槽底玻璃共面，形成纯黑深槽纵深！）
      const mid0 = [(a0[0] + b0[0]) * 0.5 + nx0 * 0.26, y0, (a0[1] + b0[1]) * 0.5 + nz0 * 0.26];
      const mid1 = [(a1[0] + b1[0]) * 0.5 + nx1 * 0.26, y1, (a1[1] + b1[1]) * 0.5 + nz1 * 0.26];
      cSlot.pushStrut(mid0, mid1, len0 - 0.16, 0.34);

      // 槽内中轴精致暗钢竖肋
      const rib0 = [(a0[0] + b0[0]) * 0.5 + nx0 * 0.72, y0, (a0[1] + b0[1]) * 0.5 + nz0 * 0.72];
      const rib1 = [(a1[0] + b1[0]) * 0.5 + nx1 * 0.72, y1, (a1[1] + b1[1]) * 0.5 + nz1 * 0.72];
      cDark.pushStrut(rib0, rib1, 0.28, 0.42);
    }
  };

  // 2) 三大连续流畅收分主塔幕墙区段（严格保持 2 道克制暗色避难收腰带：约 1/3 高 H=102..108m 与 2/3 高 H=198..204m）
  const shaftZones = [
    { h0: 19.5, h1: 102.0, step: 3.9, finSpacing: 2.35 },
    { h0: 108.0, h1: 198.0, step: 3.95, finSpacing: 2.25 },
    { h0: 204.0, h1: 282.0, step: 4.0, finSpacing: 2.15 },
  ];

  for (const z of shaftZones) {
    // 实心连续收分 24 顶点四槽玻璃幕墙体（分段 2 截精确贴合柔和抛物线微弧收分）
    const hMid = (z.h0 + z.h1) * 0.5;
    pushTaperedRingLoft(cGlass, ringAtH(z.h0), hY(z.h0), ringAtH(hMid), hY(hMid), { capTop: false });
    pushTaperedRingLoft(cGlass, ringAtH(hMid), hY(hMid), ringAtH(z.h1), hY(z.h1), { capBottom: false });

    // 四面居中深凹竖缝暗槽细节（贯穿全段）
    pushCenterSlotDetails(z.h0, hMid);
    pushCenterSlotDetails(hMid, z.h1);

    // 暖古铜/深银灰楼层水平幕墙腰线（跳过深槽，与斜竖龙骨正交零共面！）
    let floorIdx = 1;
    for (let hh = z.h0 + z.step; hh < z.h1 - 1.2; hh += z.step, floorIdx++) {
      const isMajor = floorIdx % 5 === 0;
      pushSlottedSpandrelBand(cBronze, hh, isMajor ? 0.38 : 0.22, isMajor ? 0.20 : 0.14);
    }

    // 细密深钢灰斜收分竖向幕墙龙骨（严格外偏 clearGap=0.14m，与水平腰线精准正交零闪面）
    pushTaperedSlottedMullions(cDark, z.h0 + 0.1, hMid, z.finSpacing, 0.16, 0.22, 0.12);
    pushTaperedSlottedMullions(cDark, hMid, z.h1 - 0.1, z.finSpacing, 0.16, 0.22, 0.12);
  }

  // 3) 2 道克制的暗色退进避难机电收腰带（1/3 高度 H=102..108m & 2/3 高度 H=198..204m，完全齐平不笨重！）
  const refugeBands = [
    { h0: 102.0, h1: 108.0 },
    { h0: 198.0, h1: 204.0 },
  ];
  for (const rb of refugeBands) {
    // 实心微退进深黑机电腰带核心（严守四面深凹竖缝连续不中断！）
    pushTaperedRingLoft(cSlot, ringAtH(rb.h0, 0.55), hY(rb.h0), ringAtH(rb.h1, 0.55), hY(rb.h1));
    // 上下精致齐平暖古铜/暗钢收口腰线
    pushSlottedSpandrelBand(cBronze, rb.h0 + 0.25, 0.48, 0.16);
    pushSlottedSpandrelBand(cBronze, rb.h1 - 0.25, 0.48, 0.16);
    // 避难层 4 道精致退进深灰百叶环
    for (let k = 0; k < 4; k++) {
      const ly = rb.h0 + 1.15 + k * 1.22;
      pushSlottedSpandrelBand(cRefuge, ly, 0.26, -0.18);
    }
    pushCenterSlotDetails(rb.h0, rb.h1);
  }

  // 4) 齐平流线收分斜切暗玻璃塔冠（H = 282.0 .. 303.0m，彻底去掉旧水平百叶方笼！）
  //    严格对照 00-user-diwang-real.webp 顶部：两半体沿中央深槽流畅向内收拢，暗玻璃通透延续至简洁金属女儿墙！
  const crownTopY = (x, z) => {
    // 顶部极克制的流线微坡（北东略高至精确 +300.80m，南西仅微降 1.6m，与 00 实拍几乎齐平的微斜收顶一致）
    const s = (x - TOWER_CX) * 0.30 - (z - TOWER_CZ) * 0.95;
    const norm = Math.max(-1, Math.min(1, s / 19.6));
    return hY(302.2) + norm * 0.80; // 最高点精确 hY(303.00) = +300.80m world!
  };

  // 4a) 暗玻璃收分冠段（H = 282.0 .. 297.2m）：顺势收拢，无外挑帽檐、无水平粗百叶笼！
  pushTaperedRingLoft(cCrownGlass, ringAtH(282.0), hY(282.0), ringAtH(297.2), hY(297.2));
  pushSlottedSpandrelBand(cBronze, 282.25, 0.42, 0.16);
  // 冠段精致竖向暗钢龙骨 + 中轴深槽贯通至顶！
  pushTaperedSlottedMullions(cDark, 282.1, 297.2, 2.05, 0.16, 0.20, 0.12);
  pushCenterSlotDetails(282.0, 297.2);

  // 4b) 顶部简洁暗玻璃/金属收分空心女儿墙（H = 297.2m 流畅收拢升至 crownTopY(x, z)，厚 1.15m 实心封闭！）
  const crownOutBot = ringAtH(297.2);
  const crownInBot = ringAtH(297.2, 1.15);
  const crownOutTop = ringAtH(303.0);
  const crownInTop = ringAtH(303.0, 1.15);
  pushTaperedHollowWall(cCrownGlass, crownOutBot, crownInBot, hY(297.2), crownOutTop, crownInTop, hY(303.0), {
    topYFn: crownTopY,
  });

  // 冠顶极细精致深灰金属压顶线（高 0.45m，无突兀白帽檐）
  const rimOutBot = ringAtH(302.5, -0.06);
  const rimInBot = ringAtH(302.5, 1.22);
  const rimOutTop = ringAtH(303.0, -0.06);
  const rimInTop = ringAtH(303.0, 1.22);
  pushTaperedHollowWall(cRefuge, rimOutBot, rimInBot, hY(302.5), rimOutTop, rimInTop, hY(303.0), {
    topYFn: crownTopY,
  });

  // 冠墙外细密短竖龙骨延伸至压顶下缘，保持流线玻璃体一气呵成
  pushTaperedSlottedMullions(cDark, 297.2, 301.2, 2.05, 0.16, 0.18, 0.12);
  pushCenterSlotDetails(297.2, 301.0);

  // 5) 塔冠内部屋顶实心检修平台 + 平嵌圆形停机坪（R = 10.6m，严格置于 33m×32m 收分冠墙之内！）
  const roofDeckY = hY(297.2);
  pushTaperedRingLoft(cRefuge, ringAtH(296.0, 1.1), hY(296.0), ringAtH(297.2, 1.1), roofDeckY);
  // 角落简洁隐蔽机电箱（不超出冠墙）
  cRefuge.pushBox(TOWER_CX - 10.2, hY(298.1), TOWER_CZ - 11.4, 5.6, 1.8, 3.0, 0);
  cRefuge.pushBox(TOWER_CX + 10.2, hY(298.1), TOWER_CZ - 11.4, 5.6, 1.8, 3.0, 0);

  const helipadDrumTop = hY(298.1);
  const helipadDeckTop = hY(298.72); // 稳嵌于冠顶 301.4..303.0m 之内，街景零穿帮、航拍清晰耀眼
  const helipadHTop = helipadDeckTop + 0.08;

  cRefuge.pushCylinder(TOWER_CX, roofDeckY, TOWER_CZ, 9.0, 9.4, helipadDrumTop - roofDeckY, 32);
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    cDark.pushStrut(
      [TOWER_CX + ca * 8.6, roofDeckY + 0.08, TOWER_CZ + sa * 8.6],
      [TOWER_CX + ca * 10.2, helipadDrumTop + 0.08, TOWER_CZ + sa * 10.2],
      0.34,
      0.34
    );
  }
  cRefuge.pushCylinder(TOWER_CX, helipadDrumTop, TOWER_CZ, 10.6, 10.6, helipadDeckTop - helipadDrumTop, 36);
  pushAnnularRing(cTrim, TOWER_CX, TOWER_CZ, 9.4, 8.7, helipadDeckTop - 0.02, helipadDeckTop + 0.06, 36);
  pushAnnularRing(cGold, TOWER_CX, TOWER_CZ, 7.0, 6.6, helipadDeckTop - 0.02, helipadDeckTop + 0.05, 36);

  // 纯 3D 白色立体「H」（三块无重叠实心盒，露出盘面 +0.08m）
  const hEmbedBot = helipadDeckTop - 0.02;
  const hSolidH = helipadHTop - hEmbedBot;
  const hMidY = (hEmbedBot + helipadHTop) * 0.5;
  cTrim.pushBox(TOWER_CX - 2.25, hMidY, TOWER_CZ, 0.96, hSolidH, 6.6, 0);
  cTrim.pushBox(TOWER_CX + 2.25, hMidY, TOWER_CZ, 0.96, hSolidH, 6.6, 0);
  cTrim.pushBox(TOWER_CX, hMidY, TOWER_CZ, 3.54, hSolidH, 0.96, 0);

  // 停机坪外围安全护网环（R = 10.55 .. 11.95m）
  const netSpokes = 24;
  for (let i = 0; i < netSpokes; i++) {
    const a0 = (i / netSpokes) * Math.PI * 2;
    const a1 = ((i + 1) / netSpokes) * Math.PI * 2;
    const c0 = Math.cos(a0);
    const s0 = Math.sin(a0);
    const c1 = Math.cos(a1);
    const s1 = Math.sin(a1);
    cDark.pushStrut(
      [TOWER_CX + c0 * 10.55, helipadDeckTop - 0.22, TOWER_CZ + s0 * 10.55],
      [TOWER_CX + c0 * 11.95, helipadDeckTop, TOWER_CZ + s0 * 11.95],
      0.09,
      0.09
    );
    for (const u of [0.5, 1.0]) {
      const rr = 10.55 + 1.40 * u;
      const yy = helipadDeckTop - 0.22 + 0.22 * u;
      cRefuge.pushTube([TOWER_CX + c0 * rr, yy, TOWER_CZ + s0 * rr], [TOWER_CX + c1 * rr, yy, TOWER_CZ + s1 * rr], 0.06, 6);
    }
  }

  // 装配地王主塔网格
  addMeshWithEdges(group, cGlass.toGeometry(), materialLib.get('cbdDiwangGlass'), materialLib, {
    name: 'DiwangTowerSlottedCurtainGlass',
    edgeAngle: 26,
    softEdges: true,
  });
  addMeshWithEdges(group, cCrownGlass.toGeometry(), materialLib.get('cbdBubugaoCrystalGlass'), materialLib, {
    name: 'DiwangTowerTaperedDarkCrown',
    edgeAngle: 26,
    softEdges: true,
  });
  addMeshWithEdges(group, cBronze.toGeometry(), materialLib.get('fqBronzeFrame'), materialLib, {
    name: 'DiwangTowerBronzeSpandrels',
    edgeAngle: 28,
    edges: false,
  });
  addMeshWithEdges(group, cDark.toGeometry(), materialLib.get('fqMetalDark'), materialLib, {
    name: 'DiwangTowerTaperedMullions',
    edgeAngle: 30,
    edges: false,
  });
  addMeshWithEdges(group, cSlot.toGeometry(), materialLib.get('cbdScreenDark'), materialLib, {
    name: 'DiwangTowerCenterSlotsAndRefuge',
    edgeAngle: 26,
  });
  addMeshWithEdges(group, cRefuge.toGeometry(), materialLib.get('cbdDiwangRefuge'), materialLib, {
    name: 'DiwangTowerCrownRimAndHelipadDeck',
    edgeAngle: 24,
  });
  addMeshWithEdges(group, cTrim.toGeometry(), materialLib.get('cbdDiwangTrim'), materialLib, {
    name: 'DiwangTowerHelipadMarkings',
    edgeAngle: 28,
    softEdges: true,
  });
  addMeshWithEdges(group, cGold.toGeometry(), materialLib.get('cbdSignGold'), materialLib, {
    name: 'DiwangTowerHelipadInnerRing',
    edgeAngle: 28,
    edges: false,
  });

  return group;
}

// ---------------------------------------------------------------------------
// 子组 2：DiwangCommercialPodium（贴合 b#7229 的现代冷银灰铝板 + 水晶幕墙商业裙房）
// ---------------------------------------------------------------------------

function buildCommercialPodium(groundY, materialLib) {
  const group = new THREE.Group();
  group.name = 'DiwangCommercialPodium';

  const baseY = groundY - 1.2;
  const topY = groundY + PODIUM_HEIGHT;
  const parapetTopY = topY + PODIUM_PARAPET_H;

  const cSilver = createCollector();
  const cTrim = createCollector();
  const cCrystal = createCollector();
  const cGlass = createCollector();
  const cScreen = createCollector();
  const cDark = createCollector();
  const cRefuge = createCollector();
  const cCanopyGlass = createCollector();
  const cPalm = createCollector();

  const outerCCW = ensureCCW(PODIUM_OUTER_RING);

  // 1) 全封闭实心 4 层冷浅银灰铝板裙房主体
  cSilver.pushExtrudedPolygon(outerCCW, baseY, topY);

  // 2) 底部稳重深灰石材勒脚基座
  const plinthRing = offsetRingCCW(outerCCW, 0.24);
  cRefuge.pushExtrudedPolygon(plinthRing, baseY, groundY + 1.00);

  // 3) 4 道水平铝板层间挑檐（避让南双层大堂与西侧连廊门洞）
  const roofCorniceRing = offsetRingCCW(outerCCW, 0.42);
  cTrim.pushExtrudedPolygon(roofCorniceRing, topY - 0.34, topY + 0.34);

  const pushEdgeCorniceSegment = (a, b, s0, s1, cy, thick, protrude = 0.40) => {
    const segLen = s1 - s0;
    if (segLen < 0.4) return;
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const edgeLen = Math.hypot(dx, dz) || 1;
    const tx = dx / edgeLen;
    const tz = dz / edgeLen;
    const nx = -tz;
    const nz = tx;
    const yaw = Math.atan2(-tz, tx);
    const sMid = (s0 + s1) * 0.5;
    const depth = protrude + 0.18;
    const cx = a[0] + tx * sMid + nx * (protrude - depth * 0.5);
    const cz = a[1] + tz * sMid + nz * (protrude - depth * 0.5);
    cTrim.pushBox(cx, cy, cz, segLen + 0.12, thick, depth, yaw);
  };

  const midCorniceHs = [5.2, 9.7, 14.1];
  for (let ei = 0; ei < outerCCW.length; ei++) {
    const a = outerCCW[ei];
    const b = outerCCW[(ei + 1) % outerCCW.length];
    const edgeLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (edgeLen < 1.0) continue;
    const isSouthEdge = Math.abs(a[1] - -790.0) < 0.5 && Math.abs(b[1] - -790.0) < 0.5;
    const isWestEdge = Math.abs(a[0] - SKYBRIDGE_X) < 0.5 && Math.abs(b[0] - SKYBRIDGE_X) < 0.5;

    for (let fi = 0; fi < midCorniceHs.length; fi++) {
      const cy = groundY + midCorniceHs[fi];
      const thick = 0.42;
      const gaps = [];
      if (isSouthEdge && fi === 0) {
        const dir = b[0] >= a[0] ? 1 : -1;
        const toS = (xVal) => (xVal - a[0]) * dir;
        for (const [gx0, gx1] of [
          [-519.0, -483.0],
          [-463.6, -448.4],
        ]) {
          const sA = Math.min(toS(gx0), toS(gx1));
          const sB = Math.max(toS(gx0), toS(gx1));
          gaps.push([Math.max(0, sA), Math.min(edgeLen, sB)]);
        }
      } else if (isWestEdge && fi === 2) {
        const dir = b[1] >= a[1] ? 1 : -1;
        const toS = (zVal) => (zVal - a[1]) * dir;
        const sA = Math.min(toS(SKYBRIDGE_Z - 4.5), toS(SKYBRIDGE_Z + 4.5));
        const sB = Math.max(toS(SKYBRIDGE_Z - 4.5), toS(SKYBRIDGE_Z + 4.5));
        gaps.push([Math.max(0, sA), Math.min(edgeLen, sB)]);
      }

      if (gaps.length === 0) {
        pushEdgeCorniceSegment(a, b, -0.40, edgeLen + 0.40, cy, thick, 0.40);
      } else {
        gaps.sort((g1, g2) => g1[0] - g2[0]);
        let cursor = -0.40;
        for (const [gs, ge] of gaps) {
          if (gs > cursor + 0.4) {
            pushEdgeCorniceSegment(a, b, cursor, gs, cy, thick, 0.40);
          }
          cursor = Math.max(cursor, ge);
        }
        if (edgeLen + 0.40 > cursor + 0.4) {
          pushEdgeCorniceSegment(a, b, cursor, edgeLen + 0.40, cy, thick, 0.40);
        }
      }
    }
  }

  // 4) 沿 5 条立面边构建大面积深蓝灰水晶玻璃窗带 + 冷银灰壁柱 + 暗钢窗格
  const bayFloors = [
    { y0: groundY + 1.12, y1: groundY + 4.94 },
    { y0: groundY + 5.46, y1: groundY + 9.44 },
    { y0: groundY + 9.96, y1: groundY + 13.84 },
    { y0: groundY + 14.36, y1: groundY + 18.14 },
  ];

  for (let i = 0; i < outerCCW.length; i++) {
    const a = outerCCW[i];
    const b = outerCCW[(i + 1) % outerCCW.length];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const edgeLen = Math.hypot(dx, dz);
    if (edgeLen < 4.0) continue;

    const tx = dx / edgeLen;
    const tz = dz / edgeLen;
    const nx = -tz;
    const nz = tx;
    const yaw = Math.atan2(-tz, tx);

    const isSouthEdge = Math.abs(a[1] - -790.0) < 0.5 && Math.abs(b[1] - -790.0) < 0.5;
    const isWestEdge = Math.abs(a[0] - SKYBRIDGE_X) < 0.5 && Math.abs(b[0] - SKYBRIDGE_X) < 0.5;

    const endMargin = 2.0;
    const usable = edgeLen - endMargin * 2;
    const bayCount = Math.max(2, Math.round(usable / 6.6));
    const bayStep = usable / bayCount;

    for (let k = 0; k < bayCount; k++) {
      const s0 = endMargin + k * bayStep;
      const s1 = s0 + bayStep;
      const sMid = (s0 + s1) * 0.5;
      const wx = a[0] + tx * sMid;
      const wz = a[1] + tz * sMid;

      const inMainLobbyX = isSouthEdge && wx > -519.0 && wx < -483.0;
      const inEastEntryX = isSouthEdge && wx > -464.0 && wx < -448.0;
      const inSkybridgeZ = isWestEdge && wz > SKYBRIDGE_Z - 5.5 && wz < SKYBRIDGE_Z + 5.5;

      const glassW = bayStep - 0.92;

      for (let f = 0; f < bayFloors.length; f++) {
        if (inMainLobbyX && f < 2) continue;
        if (inEastEntryX && f < 2) continue;
        if (inSkybridgeZ && f >= 2) continue;

        const fl = bayFloors[f];
        const fh = fl.y1 - fl.y0;
        const fy = (fl.y0 + fl.y1) * 0.5;

        const glassCol = f < 2 ? cCrystal : cGlass;
        glassCol.pushBox(wx + nx * 0.05, fy, wz + nz * 0.05, glassW, fh, 0.22, yaw);
        cDark.pushBox(wx + nx * 0.19, fy, wz + nz * 0.19, 0.11, fh, 0.08, yaw);
        cDark.pushBox(wx + nx * 0.19, fl.y0 + fh * 0.5, wz + nz * 0.19, glassW, 0.11, 0.08, yaw);
      }

      const px = a[0] + tx * s0;
      const pz = a[1] + tz * s0;
      const pierInLobby = isSouthEdge && px > -518.0 && px < -484.0;
      const pierInSkybridge = isWestEdge && pz > SKYBRIDGE_Z - 4.8 && pz < SKYBRIDGE_Z + 4.8;
      if (!pierInLobby && !pierInSkybridge) {
        const pH = PODIUM_HEIGHT - 0.8;
        cSilver.pushBox(px + nx * 0.14, groundY + 0.5 + pH * 0.5, pz + nz * 0.14, 0.78, pH, 0.44, yaw);
      }
    }
  }

  // 5) 南立面主入口高挑双层水晶玻璃大堂 + 悬挑 4.2m 银钢玻璃雨棚
  {
    const lobbyCx = TOWER_CX;
    const lobbyZ = -790.0;
    const lobbyW = 34.0;
    const lobbyY0 = groundY + 0.64;
    const lobbyY1 = groundY + 10.2;

    cCrystal.pushBox(lobbyCx, (lobbyY0 + lobbyY1) * 0.5, lobbyZ + 0.15, lobbyW - 1.4, lobbyY1 - lobbyY0, 0.44, 0);
    for (let k = -2.5; k <= 2.5; k += 1.0) {
      cDark.pushBox(lobbyCx + k * 5.6, (lobbyY0 + lobbyY1) * 0.5, lobbyZ + 0.44, 0.24, lobbyY1 - lobbyY0, 0.22, 0);
    }
    for (const hFrac of [0.36, 0.68, 0.97]) {
      cDark.pushBox(lobbyCx, lobbyY0 + (lobbyY1 - lobbyY0) * hFrac, lobbyZ + 0.44, lobbyW - 1.2, 0.20, 0.20, 0);
    }

    const frameH = lobbyY1 - baseY + 0.85;
    cSilver.pushBox(lobbyCx - lobbyW * 0.5, baseY + frameH * 0.5, lobbyZ + 0.45, 1.65, frameH, 1.30, 0);
    cSilver.pushBox(lobbyCx + lobbyW * 0.5, baseY + frameH * 0.5, lobbyZ + 0.45, 1.65, frameH, 1.30, 0);
    cSilver.pushBox(lobbyCx, lobbyY1 + 0.45, lobbyZ + 0.52, lobbyW + 1.65, 1.15, 1.45, 0);
    cScreen.pushBox(lobbyCx, lobbyY1 + 0.45, lobbyZ + 1.30, lobbyW - 2.0, 0.62, 0.16, 0);

    const vestH = 3.8;
    cDark.pushBox(lobbyCx - 5.1, lobbyY0 + vestH * 0.5, lobbyZ + 0.85, 0.38, vestH, 1.7, 0);
    cDark.pushBox(lobbyCx + 5.1, lobbyY0 + vestH * 0.5, lobbyZ + 0.85, 0.38, vestH, 1.7, 0);
    cDark.pushBox(lobbyCx, lobbyY0 + vestH + 0.16, lobbyZ + 0.85, 10.58, 0.32, 1.75, 0);
    cCrystal.pushBox(lobbyCx, lobbyY0 + vestH * 0.5, lobbyZ + 1.52, 9.8, vestH - 0.1, 0.18, 0);
    cSilver.pushCylinder(lobbyCx, lobbyY0, lobbyZ + 1.45, 1.55, 1.55, 0.16, 16);
    cSilver.pushCylinder(lobbyCx, lobbyY0 + vestH - 0.22, lobbyZ + 1.45, 1.55, 1.55, 0.22, 16);
    cDark.pushCylinder(lobbyCx, lobbyY0 + 0.16, lobbyZ + 1.45, 0.16, 0.16, vestH - 0.38, 8);

    const canopySpanZ = 4.2;
    const canopyW = 28.0;
    const canopyY = groundY + 6.85;
    const canopyThick = 0.36;
    const canopyCz = lobbyZ + canopySpanZ * 0.5;

    cDark.pushBox(lobbyCx, canopyY, lobbyZ + canopySpanZ - 0.18, canopyW, canopyThick, 0.36, 0);
    cDark.pushBox(lobbyCx, canopyY, lobbyZ + 0.22, canopyW, canopyThick, 0.44, 0);
    cDark.pushBox(lobbyCx - canopyW * 0.5 + 0.18, canopyY, canopyCz, 0.36, canopyThick, canopySpanZ - 0.72, 0);
    cDark.pushBox(lobbyCx + canopyW * 0.5 - 0.18, canopyY, canopyCz, 0.36, canopyThick, canopySpanZ - 0.72, 0);
    for (let k = -3; k <= 3; k++) {
      cDark.pushBox(lobbyCx + k * 4.0, canopyY - 0.04, canopyCz, 0.16, 0.24, canopySpanZ - 0.6, 0);
    }
    cTrim.pushBox(lobbyCx, canopyY + canopyThick * 0.5 + 0.04, lobbyZ + canopySpanZ - 0.05, canopyW + 0.24, 0.12, 0.16, 0);
    cCanopyGlass.pushBox(lobbyCx, canopyY + 0.12, canopyCz, canopyW - 0.76, 0.10, canopySpanZ - 0.76, 0);
    for (const dxTie of [-11.5, -6.5, -2.0, 2.0, 6.5, 11.5]) {
      cSilver.pushTube(
        [lobbyCx + dxTie, canopyY + 0.14, lobbyZ + canopySpanZ - 0.45],
        [lobbyCx + dxTie, lobbyY1 - 0.1, lobbyZ + 0.35],
        0.055,
        8
      );
    }
  }

  // 5f) 东商业翼现代玻璃次入口与悬挑雨棚 + VR 实景 3 条竖向朱红商业宣传巨幅
  const cPodiumBannerRed = createCollector();
  {
    const ex = -456.0;
    const ez = -790.0;
    const ew = 14.0;
    const ey0 = groundY + 0.64;
    const ey1 = groundY + 9.4;
    cCrystal.pushBox(ex, (ey0 + ey1) * 0.5, ez + 0.15, ew - 1.2, ey1 - ey0, 0.40, 0);
    cSilver.pushBox(ex - ew * 0.5, baseY + (ey1 - baseY + 0.5) * 0.5, ez + 0.35, 1.15, ey1 - baseY + 0.5, 1.0, 0);
    cSilver.pushBox(ex + ew * 0.5, baseY + (ey1 - baseY + 0.5) * 0.5, ez + 0.35, 1.15, ey1 - baseY + 0.5, 1.0, 0);
    cSilver.pushBox(ex, ey1 + 0.3, ez + 0.4, ew + 1.15, 0.85, 1.1, 0);
    cScreen.pushBox(ex, ey1 + 0.3, ez + 1.0, ew - 1.2, 0.46, 0.14, 0);
    const cy = groundY + 5.3;
    cDark.pushBox(ex, cy, ez + 1.5, ew - 0.4, 0.28, 3.0, 0);
    cCanopyGlass.pushBox(ex, cy + 0.18, ez + 1.5, ew - 1.2, 0.08, 2.5, 0);
    for (const dxt of [-5.2, 0, 5.2]) {
      cSilver.pushTube([ex + dxt, cy + 0.12, ez + 2.75], [ex + dxt, ey1 - 0.2, ez + 0.3], 0.045, 6);
    }
    // 东翼商业立面 3 条实景竖向朱红立体宣传条幅框（对应 VR 右上地王商业裙房）
    for (const bx of [-472.0, -461.0, -445.0]) {
      const by0 = groundY + 6.4;
      const by1 = groundY + 15.8;
      cTrim.pushBox(bx, (by0 + by1) * 0.5, ez + 0.52, 4.1, by1 - by0 + 0.4, 0.28, 0);
      cPodiumBannerRed.pushBox(bx, (by0 + by1) * 0.5, ez + 0.68, 3.55, by1 - by0, 0.16, 0);
    }
  }

  // 6) 西侧空中连廊精确对接门框（严守 X = -541.8, Z = -812.0, y ∈ [+10.5, +15.2m] world，宽 7.6m！）
  {
    const halfW = SKYBRIDGE_WIDTH * 0.5;
    const frameThick = 0.62;
    const protrudeWest = 0.68;
    const frameCx = SKYBRIDGE_X - protrudeWest * 0.5 + 0.25;
    const frameDepthX = protrudeWest + 0.50;
    const openH = SKYBRIDGE_Y1 - SKYBRIDGE_Y0;
    const openCy = (SKYBRIDGE_Y0 + SKYBRIDGE_Y1) * 0.5;

    cSilver.pushBox(frameCx, SKYBRIDGE_Y1 + frameThick * 0.5, SKYBRIDGE_Z, frameDepthX, frameThick, SKYBRIDGE_WIDTH + frameThick * 2, 0);
    cSilver.pushBox(frameCx, SKYBRIDGE_Y0 - frameThick * 0.5, SKYBRIDGE_Z, frameDepthX, frameThick, SKYBRIDGE_WIDTH + frameThick * 2, 0);
    cSilver.pushBox(frameCx, openCy, SKYBRIDGE_Z - halfW - frameThick * 0.5, frameDepthX, openH, frameThick, 0);
    cSilver.pushBox(frameCx, openCy, SKYBRIDGE_Z + halfW + frameThick * 0.5, frameDepthX, openH, frameThick, 0);

    cDark.pushBox(SKYBRIDGE_X - protrudeWest + 0.08, SKYBRIDGE_Y1 + 0.08, SKYBRIDGE_Z, 0.18, 0.16, SKYBRIDGE_WIDTH, 0);
    cDark.pushBox(SKYBRIDGE_X - protrudeWest + 0.08, SKYBRIDGE_Y0 - 0.08, SKYBRIDGE_Z, 0.18, 0.16, SKYBRIDGE_WIDTH, 0);

    cCrystal.pushBox(SKYBRIDGE_X + 0.15, openCy, SKYBRIDGE_Z, 0.24, openH - 0.08, SKYBRIDGE_WIDTH - 0.08, 0);
    for (const dzm of [-2.4, -0.8, 0.8, 2.4]) {
      cDark.pushBox(SKYBRIDGE_X - 0.04, openCy, SKYBRIDGE_Z + dzm, 0.14, openH - 0.1, 0.12, 0);
    }

    for (const dzCorbel of [-3.5, 3.5]) {
      cSilver.pushBox(SKYBRIDGE_X - 0.28, SKYBRIDGE_Y0 - 1.35, SKYBRIDGE_Z + dzCorbel, 0.85, 1.5, 0.72, 0);
    }
  }

  // 7) 商业裙房屋顶实心女儿墙、采光玻璃天窗、设备间与屋顶绿化
  const parapetInner = offsetRingCCW(outerCCW, -0.70);
  cSilver.pushExtrudedPolygon(outerCCW, topY, parapetTopY, { holes: [parapetInner] });
  const copingOuter = offsetRingCCW(outerCCW, 0.08);
  const copingInner = offsetRingCCW(outerCCW, -0.78);
  cTrim.pushExtrudedPolygon(copingOuter, parapetTopY, parapetTopY + 0.14, { holes: [copingInner] });

  const eastRoofY = topY;
  cSilver.pushAABB(-470.5, eastRoofY, -810.5, -439.5, eastRoofY + 3.2, -794.5);
  cTrim.pushAABB(-471.0, eastRoofY + 3.2, -811.0, -439.0, eastRoofY + 3.65, -794.0);
  cRefuge.pushAABB(-451.5, eastRoofY + 3.65, -808.5, -441.5, eastRoofY + 5.2, -797.5);
  cDark.pushAABB(-467.8, eastRoofY + 3.65, -807.5, -454.2, eastRoofY + 4.15, -797.5);
  cCrystal.pushAABB(-467.3, eastRoofY + 4.15, -807.0, -454.7, eastRoofY + 4.95, -798.0);
  for (let gx = -465.0; gx <= -457.0; gx += 2.65) {
    cDark.pushBox(gx, eastRoofY + 5.00, -802.5, 0.16, 0.16, 9.4, 0);
  }

  cSilver.pushBox(-506.0, eastRoofY + 1.7, -856.5, 22.0, 3.4, 11.5, 0);
  cTrim.pushBox(-506.0, eastRoofY + 3.6, -856.5, 22.8, 0.40, 12.2, 0);
  cRefuge.pushBox(-506.0, eastRoofY + 4.65, -856.5, 15.5, 1.7, 7.6, 0);
  for (let lx = -512.5; lx <= -499.5; lx += 2.6) {
    cSilver.pushBox(lx, eastRoofY + 4.65, -852.6, 0.22, 1.5, 0.24, 0);
  }

  for (const lz of [-829.5, -819.5, -801.5]) {
    cRefuge.pushAABB(-537.8, eastRoofY, lz - 3.2, -528.8, eastRoofY + 0.65, lz + 3.2);
    cPalm.pushAABB(-537.3, eastRoofY + 0.65, lz - 2.7, -529.3, eastRoofY + 1.25, lz + 2.7);
  }

  addMeshWithEdges(group, cSilver.toGeometry(), materialLib.get('cbdBubugaoSilver'), materialLib, {
    name: 'DiwangPodiumSilverCladding',
    edgeAngle: 24,
  });
  if (!cPodiumBannerRed.isEmpty()) {
    addMeshWithEdges(group, cPodiumBannerRed.toGeometry(), materialLib.get('cbdSignRed'), materialLib, {
      name: 'DiwangPodiumRedBanners',
      edges: false,
    });
  }
  addMeshWithEdges(group, cTrim.toGeometry(), materialLib.get('cbdDiwangTrim'), materialLib, {
    name: 'DiwangPodiumAluminumCornices',
    edgeAngle: 24,
  });
  addMeshWithEdges(group, cCrystal.toGeometry(), materialLib.get('cbdBubugaoCrystalGlass'), materialLib, {
    name: 'DiwangPodiumCrystalGlass',
    edgeAngle: 28,
    softEdges: true,
  });
  addMeshWithEdges(group, cGlass.toGeometry(), materialLib.get('cbdDiwangGlass'), materialLib, {
    name: 'DiwangPodiumUpperGlass',
    edgeAngle: 28,
    softEdges: true,
  });
  addMeshWithEdges(group, cScreen.toGeometry(), materialLib.get('cbdScreenDark'), materialLib, {
    name: 'DiwangPodiumSignageFascia',
    edgeAngle: 26,
  });
  addMeshWithEdges(group, cDark.toGeometry(), materialLib.get('fqMetalDark'), materialLib, {
    name: 'DiwangPodiumSteelMullions',
    edgeAngle: 30,
    edges: false,
  });
  addMeshWithEdges(group, cRefuge.toGeometry(), materialLib.get('cbdDiwangRefuge'), materialLib, {
    name: 'DiwangPodiumPlinthAndMechanical',
    edgeAngle: 24,
  });
  addMeshWithEdges(group, cCanopyGlass.toGeometry(), materialLib.get('glass'), materialLib, {
    name: 'DiwangPodiumCanopyGlass',
    castShadow: false,
    edges: false,
  });
  addMeshWithEdges(group, cPalm.toGeometry(), materialLib.get('cbdPalmFrond'), materialLib, {
    name: 'DiwangPodiumRoofGarden',
    edgeAngle: 35,
    softEdges: true,
  });

  return group;
}

// ---------------------------------------------------------------------------
// 子组 3：DiwangCompanionTowers（00 实拍 + arcgis-01 顶视 100% 精准复刻！）
// ---------------------------------------------------------------------------

/**
 * 构建一栋精雕 H 形高层住宅单元塔楼（住宅 2-3 单元 / 住宅 4-5 单元专用，拒绝光板蓝玻璃盒！）。
 * - H 形 12 顶点实心暗窗核心体 + 密排暖灰住宅阳台/窗格横竖网格 + 浅白平顶女儿墙 + 居中错层机房。
 */
function pushHResidentialUnit(cols, cfg, groundY) {
  const { cx, cz, w, d, notchW, notchD, yaw, baseH, totalH } = cfg;
  const hY = (h) => groundY + h;
  const { cWindowCore, cWarmGrey, cWarmLight, cTrim, cRefuge, cDark } = cols;

  const parapetBotH = totalH - 1.8;
  const roofDeckY = hY(parapetBotH);
  const parapetTopY = hY(totalH);

  // 1) H 形 12 顶点深暗住宅窗墙实心核芯（baseH .. parapetBotH）
  const hRing = makeHUnitRing(cx, cz, w, d, notchW, notchD, yaw);
  cWindowCore.pushExtrudedPolygon(hRing, hY(baseH - 0.5), roofDeckY);

  // 2) 沿 H 形全部外露边密排暖灰住宅横竖窗格与阳台挑板（彻底消除光板玻璃盒感！）
  const floorStep = 3.85;
  const n = hRing.length;
  for (let i = 0; i < n; i++) {
    const a = hRing[i];
    const b = hRing[(i + 1) % n];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const edgeLen = Math.hypot(dx, dz);
    if (edgeLen < 1.2) continue;

    const tx = dx / edgeLen;
    const tz = dz / edgeLen;
    const nx = -tz;
    const nz = tx;
    const edgeYaw = Math.atan2(-tz, tx);
    // 判断是否为 H 形内凹采光井侧壁/底壁（保留简洁深井感，外墙做满密住宅阳台格栅）
    const isNotchWall = edgeLen < Math.min(w, d) * 0.34;

    // 竖向暖灰住宅结构柱/阳台分户隔墙（从裙房顶直达屋顶女儿墙）
    const vSpacing = isNotchWall ? 3.2 : 3.4;
    const spans = Math.max(1, Math.round(edgeLen / vSpacing));
    const colH = parapetBotH - baseH;
    const colMidY = hY(baseH + colH * 0.5);

    for (let k = 0; k <= spans; k++) {
      const dist = (edgeLen * k) / spans;
      const isCorner = k === 0 || k === spans;
      const pw = isCorner ? 0.62 : 0.34;
      const pd = isCorner ? 0.56 : 0.44;
      const px = a[0] + tx * dist + nx * (0.06 + pd * 0.5);
      const pz = a[1] + tz * dist + nz * (0.06 + pd * 0.5);
      (isCorner ? cWarmLight : cWarmGrey).pushBox(px, colMidY, pz, pw, colH, pd, edgeYaw);
    }

    // 水平密集住宅楼层阳台挑板（每层 3.85m 清晰横线 + 每 5 层浅色加强腰线，100% 还原 00 实拍高密住宅肌理！）
    if (!isNotchWall) {
      let fIdx = 1;
      for (let hh = baseH + floorStep; hh < parapetBotH - 0.8; hh += floorStep, fIdx++) {
        const isMajor = fIdx % 5 === 0;
        const slabH = isMajor ? 0.46 : 0.30;
        const protrude = isMajor ? 0.54 : 0.42;
        const depth = protrude + 0.16;
        const mx = (a[0] + b[0]) * 0.5 + nx * (protrude - depth * 0.5);
        const mz = (a[1] + b[1]) * 0.5 + nz * (protrude - depth * 0.5);
        (isMajor ? cWarmLight : cWarmGrey).pushBox(mx, hY(hh), mz, edgeLen + 0.24, slabH, depth, edgeYaw);
      }
    } else {
      // 采光井内每隔 3 层设细水平连系梁，增强立面纵深层次
      for (let hh = baseH + floorStep * 3; hh < parapetBotH - 1.2; hh += floorStep * 3) {
        const mx = (a[0] + b[0]) * 0.5 + nx * 0.16;
        const mz = (a[1] + b[1]) * 0.5 + nz * 0.16;
        cDark.pushBox(mx, hY(hh), mz, edgeLen, 0.28, 0.24, edgeYaw);
      }
    }
  }

  // 3) 规整平顶浅白/浅暖灰 H 形女儿墙 + 居中内嵌错层电梯机房（严格对齐 arcgis-01 顶视白框 H 形屋顶！）
  const paraOut = offsetRingCCW(hRing, 0.38);
  const paraIn = offsetRingCCW(hRing, -0.68);
  cTrim.pushExtrudedPolygon(paraOut, roofDeckY - 0.35, parapetTopY, { holes: [paraIn] });
  // 屋顶实心检修板
  cWarmLight.pushExtrudedPolygon(hRing, roofDeckY - 0.5, roofDeckY + 0.12);

  // 屋顶居中错层机电/电梯机房（分高低两阶，精准还原 00 实拍与 arcgis-01 顶视细节！）
  const coreW = Math.min(w * 0.46, 11.8);
  const coreD = Math.min(d * 0.36, 10.6);
  const [c1x, c1z] = localToWorldXZ(cx, cz, yaw, 0, -1.2);
  cWarmGrey.pushBox(c1x, roofDeckY + 1.45, c1z, coreW, 2.9, coreD, yaw);
  cTrim.pushBox(c1x, roofDeckY + 2.98, c1z, coreW + 0.35, 0.24, coreD + 0.35, yaw);
  // 附带偏置电梯/楼梯间小高台
  const [c2x, c2z] = localToWorldXZ(cx, cz, yaw, -coreW * 0.18, 1.4);
  cRefuge.pushBox(c2x, roofDeckY + 2.35, c2z, coreW * 0.52, 1.8, coreD * 0.45, yaw);
  cTrim.pushBox(c2x, roofDeckY + 3.32, c2z, coreW * 0.56, 0.20, coreD * 0.49, yaw);
}

function buildCompanionTowers(groundY, materialLib) {
  const group = new THREE.Group();
  group.name = 'DiwangCompanionTowers';

  const baseY = groundY - 1.2;
  const hY = (h) => groundY + h;

  const cWindowCore = createCollector(); // 住宅窗墙核心，独立于主楼的暗槽和裙房大屏
  const cCrystal = createCollector(); // 裙房与局部深蓝灰水晶玻璃 (cbdBubugaoCrystalGlass)
  const cWarmGrey = createCollector(); // 暖灰住宅阳台格栅与墙体 (fqStoneDark)
  const cWarmLight = createCollector(); // 暖米灰主框架、楼层加强线与屋面板 (fqStoneWarm)
  const cSilver = createCollector(); // 共享裙房与铝板构件 (cbdBubugaoSilver)
  const cTrim = createCollector(); // 公寓1单元极粗浅白「回」字巨框与各塔女儿墙 (cbdDiwangTrim)
  const cRefuge = createCollector(); // 深灰勒脚与机电百叶 (cbdDiwangRefuge)
  const cDark = createCollector(); // 细钢窗梃 (fqMetalDark)
  const cFoliage = createCollector(); // 共享裙房屋顶花园绿化带 (cbdPalmFrond)

  const hCols = { cWindowCore, cWarmGrey, cWarmLight, cTrim, cRefuge, cDark };

  // =========================================================================
  // 1) 共享 20m 商业/居住底座大裙房（b#7248，严守 Z <= -869 零侵入步步高南翼 Z > -866）
  // =========================================================================
  {
    const podiumCCW = ensureCCW(COMPANION_PODIUM_RING);
    const podTopY = hY(COMPANION_PODIUM_H);
    const podParapetTopY = podTopY + 1.15;

    cSilver.pushExtrudedPolygon(podiumCCW, baseY, podTopY);
    const plinth = offsetRingCCW(podiumCCW, 0.24);
    cRefuge.pushExtrudedPolygon(plinth, baseY, hY(1.1));
    const cornice = offsetRingCCW(podiumCCW, 0.38);
    cTrim.pushExtrudedPolygon(cornice, podTopY - 0.30, podTopY + 0.30);
    for (const ch of [5.4, 10.4, 15.2]) {
      const midC = offsetRingCCW(podiumCCW, 0.32);
      cTrim.pushExtrudedPolygon(midC, hY(ch - 0.20), hY(ch + 0.20));
    }

    const podFloors = [
      { y0: hY(1.25), y1: hY(5.15) },
      { y0: hY(5.65), y1: hY(10.15) },
      { y0: hY(10.65), y1: hY(14.95) },
      { y0: hY(15.45), y1: hY(19.65) },
    ];
    for (let i = 0; i < podiumCCW.length; i++) {
      const a = podiumCCW[i];
      const b = podiumCCW[(i + 1) % podiumCCW.length];
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const edgeLen = Math.hypot(dx, dz);
      if (edgeLen < 6.0) continue;
      if (Math.abs(a[0] - -695.0) < 0.8 && Math.abs(b[0] - -695.0) < 0.8) continue;

      const tx = dx / edgeLen;
      const tz = dz / edgeLen;
      const nx = -tz;
      const nz = tx;
      const yaw = Math.atan2(-tz, tx);
      const usable = edgeLen - 4.0;
      const bays = Math.max(2, Math.round(usable / 7.2));
      const bayStep = usable / bays;

      for (let k = 0; k < bays; k++) {
        const sMid = 2.0 + (k + 0.5) * bayStep;
        const wx = a[0] + tx * sMid;
        const wz = a[1] + tz * sMid;
        const gw = bayStep - 0.95;
        for (let f = 0; f < podFloors.length; f++) {
          const fl = podFloors[f];
          const fh = fl.y1 - fl.y0;
          const fy = (fl.y0 + fl.y1) * 0.5;
          cCrystal.pushBox(wx + nx * 0.05, fy, wz + nz * 0.05, gw, fh, 0.22, yaw);
          cDark.pushBox(wx + nx * 0.19, fy, wz + nz * 0.19, 0.12, fh, 0.08, yaw);
        }
        const px = a[0] + tx * (2.0 + k * bayStep);
        const pz = a[1] + tz * (2.0 + k * bayStep);
        cSilver.pushBox(px + nx * 0.14, hY(10.2), pz + nz * 0.14, 0.76, 18.6, 0.42, yaw);
      }
    }

    const paraIn = offsetRingCCW(podiumCCW, -0.72);
    cTrim.pushExtrudedPolygon(podiumCCW, podTopY, podParapetTopY, { holes: [paraIn] });

    // 共享裙房屋顶花园绿化带（紧邻塔楼底座，与 arcgis-01 俯瞰绿化带自然衔接）
    const roofGardens = [
      [-684, -918, -640, -899],
      [-634, -918, -596, -890],
      [-682, -962, -670, -928],
    ];
    for (const [x0, z0, x1, z1] of roofGardens) {
      cTrim.pushAABB(x0, podTopY, z0, x1, podTopY + 0.70, z1);
      cFoliage.pushAABB(x0 + 0.55, podTopY + 0.70, z0 + 0.55, x1 - 0.55, podTopY + 1.55, z1 - 0.55);
    }
  }

  // =========================================================================
  // 2) 公寓 1 单元（b#7237，最西侧 220m 平顶「回」字巨型立体相框板楼！）
  //    严格对照 00-user-diwang-real.webp 左侧 + arcgis-01 正射白框平顶！
  //    彻底删除错误单坡斜顶，还原极粗浅白「回」字巨框（厚 1.9m）+ 框内暖灰密集阳台格栅 + 窄面居中竖暗槽！
  // =========================================================================
  {
    const cx = APT1_CX;
    const cz = APT1_CZ;
    const yaw = APT1_YAW;
    const topH = APT1_TOTAL_H; // 220.0m (+217.80m world)
    const roofDeckH = topH - 2.3; // 217.7m（女儿墙高出屋面 2.3m）
    const shaftBotH = COMPANION_PODIUM_H; // 20.0m

    // 2a) 底部 20m 裙房衔接底座（33.2m × 73.2m）
    pushChamferedBlock(cSilver, cx, cz, 33.2, 73.2, 0, baseY, hY(shaftBotH), yaw);
    pushChamferedBlock(cCrystal, cx, cz, 33.48, 71.2, 0, hY(1.2), hY(19.2), yaw);

    // 2b) 框内退进深暗玻璃/阳台核芯体（29.2m 宽 × 68.4m 长，比外框整圈内收 1.8m！）
    const coreW = 29.2;
    const coreD = 68.4;
    pushChamferedBlock(cWindowCore, cx, cz, coreW, coreD, 0, hY(shaftBotH), hY(roofDeckH), yaw);

    // 2c) 标志性极粗浅白「回」字形巨型立体相框外框（外廓 33.0m × 72.2m，边框厚度 ~1.9m！）
    const frameW = 33.0;
    const frameD = 72.2;
    const frameThick = 1.90;
    const frameBotH = shaftBotH;
    const frameTopY = hY(topH);

    // 四角通高巨型浅白方框柱（从 H=20m 直抵平顶 H=220m，在宽面与窄面均构成极粗 1.9m 立体白边！）
    const cornerOffX = frameW * 0.5 - frameThick * 0.5;
    const cornerOffZ = frameD * 0.5 - frameThick * 0.5;
    const pillarH = topH - frameBotH;
    const pillarMidY = hY(frameBotH + pillarH * 0.5);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const [px, pz] = localToWorldXZ(cx, cz, yaw, sx * cornerOffX, sz * cornerOffZ);
        cTrim.pushBox(px, pillarMidY, pz, frameThick, pillarH, frameThick, yaw);
      }
    }

    // 底部整圈粗白相框下横梁（H = 20.0 .. 22.1m，中空紧包核芯，无重叠）
    const botOut = makeChamferedRing(cx, cz, frameW, frameD, 0, yaw);
    const botIn = makeChamferedRing(cx, cz, frameW - frameThick * 2, frameD - frameThick * 2, 0, yaw);
    cTrim.pushExtrudedPolygon(botOut, hY(frameBotH), hY(frameBotH + 2.1), { holes: [botIn] });

    // 顶部整圈极粗浅白平顶女儿墙相框上横梁（H = 217.7 .. 220.0m，1:1 复刻 arcgis-01 俯视白框平顶！）
    cTrim.pushExtrudedPolygon(botOut, hY(roofDeckH), frameTopY, { holes: [botIn] });

    // 2d) 东西宽面（68.4m 长）：框内致密暖灰住宅阳台格栅（严格退在白色巨框内侧，立体景深逼真！）
    const gridBotH = frameBotH + 2.1;
    const gridTopH = roofDeckH;
    const gridH = gridTopH - gridBotH;
    const gridMidY = hY(gridBotH + gridH * 0.5);

    for (const side of [-1, 1]) {
      // 17 道细密暖灰竖向阳台隔断肋（退在巨框内 0.7m，外露宽 0.36m × 深 0.95m）
      const ribLx = side * (coreW * 0.5 + 0.45);
      for (let lz = -31.2; lz <= 31.2; lz += 3.9) {
        const isMajor = Math.abs(Math.round(lz / 3.9)) % 4 === 0;
        const [px, pz] = localToWorldXZ(cx, cz, yaw, ribLx, lz);
        (isMajor ? cWarmLight : cWarmGrey).pushBox(
          px,
          gridMidY,
          pz,
          isMajor ? 1.05 : 0.85,
          gridH,
          isMajor ? 0.46 : 0.30,
          yaw
        );
      }
      // 约 52 层致密水平暖灰阳台楼板线（step = 3.72m，与竖肋精准交织成 00 无人机图致密格子立面！）
      let fIdx = 1;
      for (let hh = gridBotH + 3.72; hh < gridTopH - 0.8; hh += 3.72, fIdx++) {
        const isMajor = fIdx % 5 === 0;
        const [px, pz] = localToWorldXZ(cx, cz, yaw, side * (coreW * 0.5 + 0.52), 0);
        (isMajor ? cWarmLight : cWarmGrey).pushBox(
          px,
          hY(hh),
          pz,
          isMajor ? 1.12 : 0.96,
          isMajor ? 0.44 : 0.28,
          coreD - 0.2,
          yaw
        );
      }
    }

    // 2e) 南北窄山墙面（29.2m 宽，对照 00 图正面窄墙！）：居中一条贯通竖向深暗槽 + 两侧致密深灰窗格与水平暖灰横板
    for (const endSide of [-1, 1]) {
      const endLz = endSide * (coreD * 0.5);
      // 两侧暖灰竖框柱夹持居中 2.6m 宽深暗竖槽（lx ∈ [-1.3, +1.3] 保持纯深黑凹槽！）
      for (const sx of [-1, 1]) {
        // 紧夹中央暗槽的一对暖灰竖柱
        const [spX, spZ] = localToWorldXZ(cx, cz, yaw, sx * 1.65, endLz + endSide * 0.62);
        cWarmLight.pushBox(spX, gridMidY, spZ, 0.58, gridH, 1.24, yaw);
        // 两侧半幅窗面次级竖梃（lx = ±5.8, ±10.2）
        for (const subX of [5.8, 10.2]) {
          const [mx, mz] = localToWorldXZ(cx, cz, yaw, sx * subX, endLz + endSide * 0.36);
          cWarmGrey.pushBox(mx, gridMidY, mz, 0.36, gridH, 0.72, yaw);
        }
        // 半幅密集水平暖灰层间横板（明确绕开中央 2.6m 竖暗槽！）
        for (let hh = gridBotH + 3.72; hh < gridTopH - 0.8; hh += 3.72) {
          const [bx, bz] = localToWorldXZ(cx, cz, yaw, sx * 8.1, endLz + endSide * 0.44);
          cWarmGrey.pushBox(bx, hY(hh), bz, 12.6, 0.30, 0.88, yaw);
        }
      }
      // 中央深暗竖槽内暗钢微退饰条（确保居中黑缝锐利通透）
      const [slX, slZ] = localToWorldXZ(cx, cz, yaw, 0, endLz + endSide * 0.10);
      cDark.pushBox(slX, gridMidY, slZ, 0.22, gridH, 0.20, yaw);
    }

    // 2f) 规整平顶屋面与居中内嵌长条设备机房（严格对照 arcgis-01 俯视图！总高 <= 220.0m）
    pushChamferedBlock(cWarmLight, cx, cz, coreW + 0.4, coreD + 0.4, 0, hY(roofDeckH - 0.6), hY(roofDeckH + 0.15), yaw);
    // 居中长条设备机房核芯（10.4m 宽 × 48.0m 长，高至 219.9m，完美内嵌于 220.0m 白女儿墙框内）
    pushChamferedBlock(cWarmGrey, cx, cz, 10.4, 48.0, 0, hY(roofDeckH + 0.15), hY(topH - 0.15), yaw);
    pushChamferedBlock(cTrim, cx, cz, 10.9, 48.5, 0, hY(topH - 0.32), hY(topH - 0.08), yaw);
    // 机房东西两侧规整排列的 5 组空调/排风设备百叶单元（1:1 呼应 arcgis-01 俯拍屋顶韵律）
    for (let lz = -20.0; lz <= 20.0; lz += 10.0) {
      for (const sx of [-1, 1]) {
        const [ux, uz] = localToWorldXZ(cx, cz, yaw, sx * 7.8, lz);
        cRefuge.pushBox(ux, hY(roofDeckH + 0.95), uz, 3.6, 1.6, 5.2, yaw);
        cSilver.pushBox(ux, hY(roofDeckH + 1.80), uz, 3.8, 0.16, 5.4, yaw);
      }
    }
  }

  // =========================================================================
  // 3) 住宅 2-3 单元（b#7247，中北一对紧连的 H 形双拼板塔，192m）
  //    严格对齐 arcgis-01 顶视双 H 形轮廓与 00 无人机图高密暖灰住宅立面！
  // =========================================================================
  {
    const twinYaw = -0.22; // -12.6°，精准贴合 b#7247 实测双翼走向
    // 2 单元（西 H 形板塔，192.0m）
    pushHResidentialUnit(
      hCols,
      {
        cx: -650.5,
        cz: -952.5,
        w: 25.8,
        d: 31.8,
        notchW: 8.2,
        notchD: 6.2,
        yaw: twinYaw,
        baseH: COMPANION_PODIUM_H,
        totalH: 192.0,
      },
      groundY
    );
    // 3 单元（东 H 形板塔，192.0m）
    pushHResidentialUnit(
      hCols,
      {
        cx: -614.0,
        cz: -945.0,
        w: 25.8,
        d: 31.8,
        notchW: 8.2,
        notchD: 6.2,
        yaw: twinYaw,
        baseH: COMPANION_PODIUM_H,
        totalH: 192.0,
      },
      groundY
    );
    // 2-3 单元北偏中退进连体交通核（对照 arcgis-01 顶视紧连的双 H 桥颈，保留南立面深邃单元缝隙！）
    const [lkX, lkZ] = localToWorldXZ(-632.25, -948.75, twinYaw, 0, -4.5);
    cWindowCore.pushBox(lkX, hY(103.5), lkZ, 11.4, 167.0, 9.6, twinYaw);
    cWarmGrey.pushBox(lkX, hY(187.4), lkZ, 11.8, 0.8, 10.0, twinYaw);
    for (let hh = 26.0; hh <= 184.0; hh += 7.7) {
      cWarmGrey.pushBox(lkX, hY(hh), lkZ, 11.6, 0.34, 10.0, twinYaw);
    }
  }

  // =========================================================================
  // 4) 住宅 4-5 单元（b#7238，东侧一对紧连的 H 形双拼板塔，192m / 190m）
  //    严守 diwang-gongguan 边界，零碰撞 b#7313，零侵入步步高与地王裙房！
  // =========================================================================
  {
    const eastYaw = 0.76; // +43.5°，100% 贴合 b#7238 实测足迹
    // 4 单元（西北 H 形板塔，192.0m）
    pushHResidentialUnit(
      hCols,
      {
        cx: -566.5,
        cz: -917.5,
        w: 25.6,
        d: 27.6,
        notchW: 7.8,
        notchD: 5.6,
        yaw: eastYaw,
        baseH: COMPANION_PODIUM_H,
        totalH: 192.0,
      },
      groundY
    );
    // 5 单元（东南 H 形板塔，190.0m，紧邻平齐略有错层）
    pushHResidentialUnit(
      hCols,
      {
        cx: -546.0,
        cz: -896.5,
        w: 25.2,
        d: 27.2,
        notchW: 7.6,
        notchD: 5.5,
        yaw: eastYaw,
        baseH: COMPANION_PODIUM_H,
        totalH: 190.0,
      },
      groundY
    );
    // 4-5 单元中央退进连体交通核
    cWindowCore.pushBox(-556.3, hY(102.5), -907.0, 12.2, 165.0, 10.4, eastYaw);
    cWarmGrey.pushBox(-556.3, hY(185.5), -907.0, 12.6, 0.8, 10.8, eastYaw);
    for (let hh = 26.0; hh <= 182.0; hh += 7.7) {
      cWarmGrey.pushBox(-556.3, hY(hh), -907.0, 12.5, 0.34, 10.8, eastYaw);
    }
  }

  // 装配伴生超高层塔群网格
  // 复用全城住宅窗格和作息。阳台板及竖框沿用原几何，独立遮挡室内灯光。
  const core = cWindowCore.toGeometry();
  const tint = new THREE.Color(0x344d60);
  const colors = new Float32Array(core.attributes.position.count * 3);
  for (let i = 0; i < colors.length; i += 3) tint.toArray(colors, i);
  core.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  addMeshWithEdges(group, core, materialLib.get('buildingFarVC'), materialLib, {
    name: 'DiwangCompanionWindowCores',
    edgeAngle: 28,
    edges: false,
  });
  addMeshWithEdges(group, cCrystal.toGeometry(), materialLib.get('cbdBubugaoCrystalGlass'), materialLib, {
    name: 'DiwangCompanionPodiumGlass',
    edgeAngle: 28,
    softEdges: true,
  });
  addMeshWithEdges(group, cWarmGrey.toGeometry(), materialLib.get('fqStoneDark'), materialLib, {
    name: 'DiwangCompanionWarmGreyGrids',
    edgeAngle: 26,
    softEdges: true,
  });
  addMeshWithEdges(group, cWarmLight.toGeometry(), materialLib.get('fqStoneWarm'), materialLib, {
    name: 'DiwangCompanionWarmFramesAndRoofs',
    edgeAngle: 24,
  });
  addMeshWithEdges(group, cSilver.toGeometry(), materialLib.get('cbdBubugaoSilver'), materialLib, {
    name: 'DiwangCompanionSharedPodium',
    edgeAngle: 24,
  });
  addMeshWithEdges(group, cTrim.toGeometry(), materialLib.get('cbdDiwangTrim'), materialLib, {
    name: 'DiwangCompanionWhitePictureFrameAndParapets',
    edgeAngle: 24,
    isThinBarrier: true,
  });
  addMeshWithEdges(group, cRefuge.toGeometry(), materialLib.get('cbdDiwangRefuge'), materialLib, {
    name: 'DiwangCompanionMechanicalUnits',
    edgeAngle: 24,
  });
  addMeshWithEdges(group, cDark.toGeometry(), materialLib.get('fqMetalDark'), materialLib, {
    name: 'DiwangCompanionDarkMullions',
    edgeAngle: 30,
    edges: false,
  });
  addMeshWithEdges(group, cFoliage.toGeometry(), materialLib.get('cbdPalmFrond'), materialLib, {
    name: 'DiwangCompanionPodiumRoofGarden',
    edgeAngle: 35,
    softEdges: true,
  });

  return group;
}

// ---------------------------------------------------------------------------
// 子组 4：DiwangCeremonialForecourt（南侧现代前广场 + 实景高大棕榈树阵 + 天桥步梯净空）
// ---------------------------------------------------------------------------

function buildPalmPrototypes() {
  const trunkCol = createCollector();
  trunkCol.pushCylinder(0, -0.35, 0, 0.38, 0.28, 0.72, 10);
  trunkCol.pushCylinder(0, 0.34, 0, 0.28, 0.24, 2.25, 10);
  trunkCol.pushCylinder(0, 2.56, 0, 0.24, 0.20, 2.25, 10);
  trunkCol.pushCylinder(0, 4.78, 0, 0.20, 0.168, 1.85, 10);
  for (let ry = 0.75; ry <= 6.2; ry += 0.62) {
    const r = 0.275 - (ry / 6.6) * 0.095;
    trunkCol.pushCylinder(0, ry, 0, r + 0.026, r + 0.014, 0.09, 10);
  }

  const frondCol = createCollector();
  frondCol.pushCylinder(0, 6.55, 0, 0.19, 0.22, 0.90, 10);
  frondCol.pushCylinder(0, 7.35, 0, 0.28, 0.14, 0.42, 10);

  const crownCenterY = 7.42;

  const pushArchingFrond = (az, elev0, elev1, elev2, len0, len1, len2, w0, w1, w2) => {
    const sinA = Math.sin(az);
    const cosA = Math.cos(az);
    const segs = [
      { elev: elev0, len: len0, w: w0, thick: 0.12 },
      { elev: elev1, len: len1, w: w1, thick: 0.10 },
      { elev: elev2, len: len2, w: w2, thick: 0.08 },
    ];
    let curR = 0.14;
    let curY = crownCenterY;
    for (const s of segs) {
      const horiz = Math.cos(s.elev) * s.len;
      const vert = Math.sin(s.elev) * s.len;
      const midR = curR + horiz * 0.5;
      const midY = curY + vert * 0.5;
      frondCol.pushOrientedBox(sinA * midR, midY, cosA * midR, s.w, s.thick, s.len + 0.08, -s.elev, az, 0);
      curR += horiz;
      curY += vert;
    }
  };

  for (let i = 0; i < 5; i++) {
    const az = (i / 5) * Math.PI * 2 + 0.18;
    pushArchingFrond(az, 0.66, 0.24, -0.26, 0.92, 0.96, 0.82, 0.62, 0.50, 0.26);
  }
  for (let i = 0; i < 6; i++) {
    const az = (i / 6) * Math.PI * 2 + 0.55;
    pushArchingFrond(az, 0.26, -0.18, -0.64, 0.96, 0.98, 0.84, 0.66, 0.54, 0.28);
  }

  return {
    trunkGeo: applyCylindricalUVs(trunkCol.toGeometry(), 0.42),
    frondGeo: frondCol.toGeometry(),
  };
}

function buildLampPrototypes() {
  const poleCol = createCollector();
  poleCol.pushCylinder(0, -0.15, 0, 0.24, 0.19, 0.55, 8);
  poleCol.pushCylinder(0, 0.40, 0, 0.11, 0.068, 4.95, 8);
  poleCol.pushBox(0, 5.18, 0, 1.36, 0.09, 0.09, 0);
  poleCol.pushBox(-0.62, 5.26, 0, 0.34, 0.07, 0.24, 0);
  poleCol.pushBox(0.62, 5.26, 0, 0.34, 0.07, 0.24, 0);

  const headCol = createCollector();
  headCol.pushBox(-0.62, 5.14, 0, 0.28, 0.12, 0.20, 0);
  headCol.pushBox(0.62, 5.14, 0, 0.28, 0.12, 0.20, 0);

  return {
    poleGeo: poleCol.toGeometry(),
    headGeo: headCol.toGeometry(),
  };
}

function buildCeremonialForecourt(groundY, materialLib) {
  const group = new THREE.Group();
  group.name = 'DiwangCeremonialForecourt';

  const slabBaseY = groundY - 0.36;
  const forecourtY = groundY + 0.16;
  const apronY = forecourtY + 0.48;

  const botMats = getCbdBotanicalMaterials(materialLib);
  const cLight = createCollector();
  const cSilverStone = createCollector();
  const cWarm = createCollector();
  const cTrim = createCollector();
  const cRed = createCollector();
  const cGold = createCollector();
  const cDark = createCollector();
  // 独立拆分的实体障碍收集器（花池池壁/压顶 + 土壤 + 有机雕塑灌木 + 柔和花簇 + 拼条木凳 + 旗杆石座）
  const cFlagPedestal = createCollector();
  const cPlanterWall = createCollector();
  const cPlanterCoping = createCollector();
  const cPlanterSoil = createCollector();
  const cPlanterWalkCap = createCollector();
  const cShrubDeep = createSmoothBotanicalCollector(0.42);
  const cShrubBright = createSmoothBotanicalCollector(0.48);
  const cBlossom = createSmoothBotanicalCollector(0.85);
  const cBenchStone = createCollector();
  const cBenchWood = createCollector();
  const cBenchMetal = createCollector();

  // 1) 无重叠现代花岗岩分区铺装（严守 Z <= -756.0）
  cLight.pushAABB(-540.0, slabBaseY, -790.0, -522.0, apronY, -781.0);
  cSilverStone.pushAABB(-522.0, slabBaseY, -790.0, -518.5, apronY, -781.0);
  cLight.pushAABB(-518.5, slabBaseY, -790.0, -483.5, apronY, -781.0);
  cSilverStone.pushAABB(-483.5, slabBaseY, -790.0, -480.0, apronY, -781.0);
  cLight.pushAABB(-480.0, slabBaseY, -790.0, -434.0, apronY, -781.0);

  const zBands = [
    { z0: -781.0, z1: -778.0, alt: true },
    { z0: -778.0, z1: -767.5, alt: false },
    { z0: -767.5, z1: -765.0, alt: true },
    { z0: -765.0, z1: -759.2, alt: false },
    { z0: -759.2, z1: -757.2, alt: true },
  ];
  const xCols = [-540.0, -522.0, -518.0, -484.0, -480.0, -465.0, -447.0, -434.0];

  for (let zi = 0; zi < zBands.length; zi++) {
    const zb = zBands[zi];
    for (let xi = 0; xi < xCols.length - 1; xi++) {
      const x0 = xCols[xi];
      const x1 = xCols[xi + 1];
      const isAxisBorder = xi === 1 || xi === 3;
      const col = isAxisBorder ? cSilverStone : zb.alt && xi !== 2 ? cWarm : cLight;
      col.pushAABB(x0, slabBaseY, zb.z0, x1, forecourtY, zb.z1);
    }
  }

  cSilverStone.pushAABB(FORECOURT_MIN_X, slabBaseY, -757.2, FORECOURT_MAX_X, forecourtY - 0.08, -756.6);
  cLight.pushAABB(FORECOURT_MIN_X, slabBaseY, -756.6, FORECOURT_MAX_X, groundY + 0.02, FORECOURT_MAX_Z);

  buildStairFlight(cLight, {
    start: [TOWER_CX, -778.3],
    end: [TOWER_CX, -781.0],
    y0: forecourtY,
    y1: apronY,
    width: 36.0,
    stepCount: 3,
    solidBase: true,
    baseY: slabBaseY,
    cheekWidth: 0.75,
    cheekHeight: 0.24,
  });
  buildStairFlight(cLight, {
    start: [-456.0, -778.6],
    end: [-456.0, -781.0],
    y0: forecourtY,
    y1: apronY,
    width: 16.0,
    stepCount: 3,
    solidBase: true,
    baseY: slabBaseY,
    cheekWidth: 0.6,
    cheekHeight: 0.22,
  });

  // 2) 4 根不锈钢礼仪旗杆
  const flagpoleSpecs = [
    { x: TOWER_CX - 14.2, h: 12.2 },
    { x: TOWER_CX - 5.2, h: 13.8 },
    { x: TOWER_CX + 5.2, h: 13.8 },
    { x: TOWER_CX + 14.2, h: 12.2 },
  ];
  const flagZ = -763.5;

  cSilverStone.pushAABB(TOWER_CX - 17.0, forecourtY - 0.08, flagZ - 2.0, TOWER_CX + 17.0, forecourtY + 0.24, flagZ + 2.0);
  cLight.pushAABB(TOWER_CX - 16.4, forecourtY + 0.24, flagZ - 1.5, TOWER_CX + 16.4, forecourtY + 0.34, flagZ + 1.5);

  for (const fp of flagpoleSpecs) {
    const baseTop = forecourtY + 0.34;
    pushChamferedBlock(cFlagPedestal, fp.x, flagZ, 1.15, 1.15, 0.22, baseTop - 0.02, baseTop + 0.42, 0);
    const poleY0 = baseTop + 0.40;
    const poleY1 = poleY0 + fp.h;
    cTrim.pushCylinder(fp.x, poleY0, flagZ, 0.115, 0.055, fp.h, 12);
    cGold.pushCylinder(fp.x, poleY1, flagZ, 0.08, 0.17, 0.14, 10);
    cGold.pushCylinder(fp.x, poleY1 + 0.14, flagZ, 0.17, 0.04, 0.14, 10);

    const flagTopY = poleY1 - 0.24;
    const flagH = 1.38;
    const flagMidY = flagTopY - flagH * 0.5;
    cRed.pushBox(fp.x + 0.46, flagMidY, flagZ + 0.02, 0.80, flagH, 0.055, 0.08);
    cRed.pushBox(fp.x + 1.22, flagMidY - 0.04, flagZ - 0.04, 0.78, flagH, 0.055, -0.10);
    cRed.pushBox(fp.x + 1.96, flagMidY - 0.02, flagZ + 0.03, 0.74, flagH, 0.055, 0.07);
  }

  // 3) 现代几何花岗岩景观花池与多条木石坐凳（独立实体障碍 + 有机日漫灌木 + 柔和碎花簇；西侧 Z∈[-765,-754] 严守天桥步梯净空）
  const planterSpecs = [
    { x0: -537.5, x1: -522.5, z0: -777.0, z1: -770.0, flower: true },
    { x0: -479.5, x1: -467.0, z0: -777.0, z1: -770.0, flower: true },
    { x0: -479.5, x1: -467.0, z0: -764.8, z1: -759.8, flower: false },
    { x0: -445.5, x1: -435.8, z0: -777.0, z1: -769.5, flower: true },
    { x0: -445.5, x1: -435.8, z0: -764.8, z1: -759.8, flower: false },
  ];

  for (const pl of planterSpecs) {
    const wallY0 = forecourtY - 0.05;
    const wallY1 = forecourtY + 0.62;
    const outerRing = ensureCCW([
      [pl.x0, pl.z0],
      [pl.x1, pl.z0],
      [pl.x1, pl.z1],
      [pl.x0, pl.z1],
    ]);
    const innerRing = offsetRingCCW(outerRing, -0.45);
    cPlanterWall.pushExtrudedPolygon(outerRing, wallY0, wallY1, { holes: [innerRing] });
    const copOuter = offsetRingCCW(outerRing, 0.06);
    const copInner = offsetRingCCW(outerRing, -0.50);
    cPlanterCoping.pushExtrudedPolygon(copOuter, wallY1, wallY1 + 0.10, { holes: [copInner] });
    pushOrganicPlanterFoliage(
      { soil: cPlanterSoil, deep: cShrubDeep, bright: cShrubBright, blossom: cBlossom, walkCap: cPlanterWalkCap },
      { x0: pl.x0, x1: pl.x1, z0: pl.z0, z1: pl.z1, baseY: forecourtY, curbTopY: wallY1 + 0.10 },
      { inset: 0.46, includeBlossoms: pl.flower, maxRise: 0.84 }
    );
  }

  const benchCoords = [
    { x: -520.2, z: -773.5, yaw: Math.PI * 0.5 },
    { x: -481.8, z: -773.5, yaw: Math.PI * 0.5 },
    { x: -520.2, z: -762.5, yaw: Math.PI * 0.5 },
    { x: -481.8, z: -762.5, yaw: Math.PI * 0.5 },
    { x: -463.0, z: -763.5, yaw: 0 },
    { x: -450.0, z: -763.5, yaw: 0 },
  ];
  for (const b of benchCoords) {
    addBench(group,b.x,forecourtY+.49,b.z,b.yaw,2.8,'地王广场长椅',{count:3});
    pushMultiSlatBench(
      { stone: cBenchStone, wood: cBenchWood, metal: cBenchMetal },
      b.x,
      forecourtY,
      b.z,
      2.8,
      b.yaw
    );
  }

  // 4) 实景高大棕榈树阵（严守 X∈[-540,-522], Z∈[-765,-754] 天桥东北步梯净空区零布树！严守 Z<=-755！）
  const rawPalmSpots = [
    { x: -534.5, z: -773.5, scale: 1.12, rotY: 0.4 },
    { x: -526.0, z: -773.5, scale: 0.98, rotY: 1.8 },
    { x: -476.0, z: -773.5, scale: 1.10, rotY: 1.2 },
    { x: -469.8, z: -773.5, scale: 0.96, rotY: 2.9 },
    { x: -475.8, z: -762.3, scale: 1.04, rotY: 0.7 },
    { x: -469.8, z: -762.3, scale: 0.92, rotY: 2.1 },
    { x: -440.8, z: -773.2, scale: 1.08, rotY: 1.5 },
    { x: -440.8, z: -762.3, scale: 1.00, rotY: 0.3 },
    { x: -519.2, z: -759.1, scale: 1.04, rotY: 0.6 },
    { x: -481.0, z: -759.1, scale: 1.06, rotY: 1.9 },
    { x: -472.5, z: -759.1, scale: 1.02, rotY: 2.8 },
    { x: -464.0, z: -759.1, scale: 1.05, rotY: 0.5 },
    { x: -448.0, z: -759.1, scale: 1.03, rotY: 1.7 },
    { x: -438.4, z: -759.1, scale: 1.06, rotY: 2.2 },
  ];

  const palmMatrices = [];
  for (const p of rawPalmSpots) {
    if (isInCbdProtectedRoad(p.x, p.z, 1.0)) continue;
    const inPlanter = p.z < -759.5;
    const py = inPlanter ? forecourtY + 0.54 : forecourtY;
    if (!inPlanter) {
      cWarm.pushAABB(p.x - 0.55, forecourtY - 0.04, p.z - 0.55, p.x + 0.55, forecourtY + 0.14, p.z + 0.55);
    }
    palmMatrices.push({
      x: p.x,
      y: py,
      z: p.z,
      rotY: p.rotY,
      sx: p.scale,
      sy: p.scale,
      sz: p.scale,
    });
  }

  const { trunkGeo, frondGeo } = buildPalmPrototypes();
  const palmTrunks = createInstancedProps(trunkGeo, botMats.palmBarkMat, palmMatrices, 'DiwangForecourtPalmTrunks', {
    group,
  });
  tagSolidMesh(palmTrunks, { obstacle: true, extraObstacle: true, walkable: false });
  const palmFronds = createInstancedProps(frondGeo, materialLib.get('cbdPalmFrond'), palmMatrices, 'DiwangForecourtPalmFronds', {
    group,
  });
  // collision-allow-passthrough: elevated palm crown >= 6.5m above forecourt deck
  tagSolidMesh(palmFronds, { obstacle: false, walkable: false, skipAnimeOutline: true });

  // 现代广场双臂灯杆
  const rawLampSpots = [
    { x: -520.2, z: -780.2, rotY: 0 },
    { x: -481.8, z: -780.2, rotY: 0 },
    { x: -518.5, z: -767.0, rotY: 0 },
    { x: -483.5, z: -767.0, rotY: 0 },
    { x: -538.5, z: -769.5, rotY: Math.PI * 0.5 },
    { x: -465.2, z: -779.8, rotY: 0 },
    { x: -446.8, z: -779.8, rotY: 0 },
    { x: -435.5, z: -767.5, rotY: Math.PI * 0.5 },
    { x: -514.0, z: -757.8, rotY: 0 },
    { x: -488.0, z: -757.8, rotY: 0 },
    { x: -456.0, z: -757.8, rotY: 0 },
    { x: -437.5, z: -757.8, rotY: 0 },
  ];

  const lampMatrices = [];
  for (const l of rawLampSpots) {
    if (isInCbdProtectedRoad(l.x, l.z, 1.0)) continue;
    const ly = l.z <= -779.5 ? apronY : forecourtY;
    lampMatrices.push({ x: l.x, y: ly, z: l.z, rotY: l.rotY });
  }

  const { poleGeo, headGeo } = buildLampPrototypes();
  const lampPoles = createInstancedProps(poleGeo, materialLib.get('fqMetalDark'), lampMatrices, 'DiwangForecourtLampPoles', {
    group,
  });
  tagSolidMesh(lampPoles, { obstacle: true, extraObstacle: true, isThinBarrier: true, walkable: false });
  const lampHeads = createInstancedProps(headGeo, materialLib.get('roadLampHead'), lampMatrices, 'DiwangForecourtLampHeads', {
    group,
    castShadow: false,
  });
  // collision-allow-passthrough: overhead street lamp luminaires at +5.1m
  tagSolidMesh(lampHeads, { obstacle: false, walkable: false });

  // 铺装底层严格 walkable=true, obstacle=false
  addMeshWithEdges(group, cLight.toGeometry(), materialLib.get('cbdPlazaLight'), materialLib, {
    name: 'DiwangForecourtGraniteLight',
    edgeAngle: 26,
    softEdges: true,
    walkable: true,
    obstacle: false,
  });
  addMeshWithEdges(group, cSilverStone.toGeometry(), materialLib.get('cbdBubugaoSilver'), materialLib, {
    name: 'DiwangForecourtGraniteSilver',
    edgeAngle: 26,
    softEdges: true,
    walkable: true,
    obstacle: false,
  });
  addMeshWithEdges(group, cWarm.toGeometry(), materialLib.get('cbdPlazaWarm'), materialLib, {
    name: 'DiwangForecourtGraniteWarm',
    edgeAngle: 26,
    softEdges: true,
    walkable: true,
    obstacle: false,
  });
  tagSolidMesh(
    addMeshWithEdges(group, cFlagPedestal.toGeometry(), materialLib.get('cbdBubugaoSilver'), materialLib, {
      name: 'DiwangForecourtFlagPedestals',
      edgeAngle: 26,
      obstacle: true,
      walkable: false,
    }),
    { obstacle: true, extraObstacle: true, walkable: false }
  );
  tagSolidMesh(
    addMeshWithEdges(group, cTrim.toGeometry(), materialLib.get('cbdDiwangTrim'), materialLib, {
      name: 'DiwangForecourtFlagpoles',
      edgeAngle: 30,
      edges: false,
      obstacle: true,
      isThinBarrier: true,
      walkable: false,
    }),
    { obstacle: true, extraObstacle: true, isThinBarrier: true, walkable: false }
  );
  addMeshWithEdges(group, cRed.toGeometry(), materialLib.get('cbdSignRed'), materialLib, {
    name: 'DiwangForecourtFlags',
    edgeAngle: 28,
    softEdges: true,
    // collision-allow-passthrough: elevated flags at +12m atop flagpoles
    obstacle: false,
    walkable: false,
  });
  addMeshWithEdges(group, cGold.toGeometry(), materialLib.get('cbdSignGold'), materialLib, {
    name: 'DiwangForecourtFlagFinials',
    edgeAngle: 30,
    edges: false,
    // collision-allow-passthrough: elevated finials at +14m atop flagpoles
    obstacle: false,
    walkable: false,
  });
  addMeshWithEdges(group, cDark.toGeometry(), materialLib.get('fqMetalDark'), materialLib, {
    name: 'DiwangForecourtMetalAccents',
    edgeAngle: 30,
    edges: false,
  });

  // 独立装配花池池壁、压顶、土层、有机雕塑灌木与柔和花簇（100% 实心防陷膝障碍！）
  tagSolidMesh(
    addMeshWithEdges(group, cPlanterWall.toGeometry(), materialLib.get('cbdPlazaWarm'), materialLib, {
      name: 'DiwangForecourtPlanterWalls',
      edgeAngle: 26,
      obstacle: true,
      walkable: false,
    }),
    { obstacle: true, extraObstacle: true, walkable: false }
  );
  tagSolidMesh(
    addMeshWithEdges(group, cPlanterCoping.toGeometry(), materialLib.get('cbdBubugaoSilver'), materialLib, {
      name: 'DiwangForecourtPlanterCopings',
      edgeAngle: 26,
      softEdges: true,
      obstacle: true,
      walkable: false,
    }),
    { obstacle: true, extraObstacle: true, walkable: false }
  );
  tagSolidMesh(
    addMeshWithEdges(group, applyBoxPlanarUVs(cPlanterSoil.toGeometry(), 0.65), botMats.soilMulchMat, materialLib, {
      name: 'DiwangForecourtPlanterSoil',
      edges: false,
      castShadow: false,
      obstacle: true,
      walkable: false,
    }),
    { obstacle: true, extraObstacle: true, walkable: false, skipAnimeOutline: true }
  );
  tagSolidMesh(
    addMeshWithEdges(group, cShrubDeep.toGeometry(), botMats.shrubDeepMat, materialLib, {
      name: 'DiwangForecourtPlanterHedges',
      edges: false,
      castShadow: false,
      obstacle: true,
      isThinBarrier: true,
      walkable: false,
    }),
    { obstacle: true, extraObstacle: true, isThinBarrier: true, walkable: false, skipAnimeOutline: true }
  );
  tagSolidMesh(
    addMeshWithEdges(group, cShrubBright.toGeometry(), botMats.shrubBrightMat, materialLib, {
      name: 'DiwangForecourtPlanterShrubs',
      edges: false,
      castShadow: false,
      obstacle: true,
      isThinBarrier: true,
      walkable: false,
    }),
    { obstacle: true, extraObstacle: true, isThinBarrier: true, walkable: false, skipAnimeOutline: true }
  );
  tagSolidMesh(
    addMeshWithEdges(group, applyBoxPlanarUVs(cPlanterWalkCap.toGeometry(), 0.65), botMats.soilMulchMat, materialLib, {
      name: 'DiwangForecourtPlanterWalkCaps',
      edges: false,
      castShadow: false,
      // collision-allow-passthrough: embedded walkable safety cap buried inside solid obstacle shrubs
      obstacle: false,
      walkable: true,
    }),
    { obstacle: false, walkable: true, skipAnimeOutline: true }
  );
  tagSolidMesh(
    addMeshWithEdges(group, cBlossom.toGeometry(), botMats.blossomCoralMat, materialLib, {
      name: 'DiwangForecourtPlanterFlowers',
      edges: false,
      castShadow: false,
      // collision-allow-passthrough: small decorative blossom tufts perched atop solid obstacle shrubs
      obstacle: false,
      walkable: false,
    }),
    { obstacle: false, walkable: false, skipAnimeOutline: true }
  );

  // 独立装配多条木石休闲坐凳（obstacle=true, extraObstacle=true, isThinBarrier=true）
  tagSolidMesh(
    addMeshWithEdges(group, cBenchStone.toGeometry(), materialLib.get('cbdBubugaoSilver'), materialLib, {
      name: 'DiwangForecourtBenchPiers',
      edgeAngle: 26,
      obstacle: true,
      isThinBarrier: true,
      walkable: false,
    }),
    { obstacle: true, extraObstacle: true, isThinBarrier: true, walkable: false }
  );
  tagSolidMesh(
    addMeshWithEdges(group, applyBoxPlanarUVs(cBenchWood.toGeometry(), 0.55), botMats.benchTimberMat, materialLib, {
      name: 'DiwangForecourtBenchSlats',
      edges: false,
      obstacle: true,
      isThinBarrier: true,
      walkable: false,
    }),
    { obstacle: true, extraObstacle: true, isThinBarrier: true, walkable: false }
  );
  tagSolidMesh(
    addMeshWithEdges(group, cBenchMetal.toGeometry(), materialLib.get('fqMetalDark'), materialLib, {
      name: 'DiwangForecourtBenchArmrests',
      edges: false,
      obstacle: true,
      isThinBarrier: true,
      walkable: false,
    }),
    { obstacle: true, extraObstacle: true, isThinBarrier: true, walkable: false }
  );

  return group;
}

// ---------------------------------------------------------------------------
// 主导出入口：createDiwangTower
// ---------------------------------------------------------------------------

/**
 * 构建最高精度实景 + ArcGIS 正射航拍对标版柳州地王国际财富中心 + 地王公馆伴生超高层 3D 地标群。
 * @param {object} datums resolveCbdDatums(mapCtx) 返回值（可选，缺省自动解析）
 * @param {object} mapCtx createMapContext 返回值
 * @param {object} materialLib ClayToonMaterialLibrary 实例
 * @param {object} [geometryData] 可选 geometry.json 原始数据
 * @returns {THREE.Group} 独立命名根组 DiwangTowerGroup（含 4 个独立命名子组）
 */
export function createDiwangTower(datums, mapCtx, materialLib, geometryData) {
  void geometryData;
  const resolved = datums && Number.isFinite(datums.groundY) ? datums : resolveCbdDatums(mapCtx);
  const groundY = resolved.groundY;

  const root = new THREE.Group();
  root.name = 'DiwangTowerGroup';

  const mainTower = buildMainTower(groundY, materialLib);
  const commercialPodium = buildCommercialPodium(groundY, materialLib);
  const companionTowers = buildCompanionTowers(groundY, materialLib);
  const ceremonialForecourt = buildCeremonialForecourt(groundY, materialLib);

  root.add(mainTower);
  root.add(commercialPodium);
  root.add(companionTowers);
  root.add(ceremonialForecourt);

  return root;
}
