import { addBench } from '../../RestSpots.js';
import * as THREE from 'three';
import {
  YAOBU_DEFAULT_DATUMS,
  resolveYaobuDatums,
  createCollector,
  addMeshWithEdges,
  buildStairFlight,
  pushSolidGableRoof,
  pushSolidUpturnedRoof,
  pushLotusBalustrade,
  isInYaobuProtectedRoad,
} from './YaobuKit.js';

/**
 * 阶段 4.3「窑埠古镇精雕」— 蟠龙门楼与盘古文化广场精雕模块（PanlongGateAndPanguPlaza.js）
 *
 * 100% Clean-Slate 实心封闭 3D 模块化精雕，严格遵守：
 * - 零单面透空（所有屋顶、券洞、藻井、后台屏风与景碑均为实心双面封闭体）；
 * - 零 Z-fighting（蟠龙门楼券洞下方不重铺路面；盘古广场非重叠花岗岩网格与同心罗盘分环）；
 * - 零碰撞侵入（蟠龙门楼精准跨骑 road#1466、避让 b#10569；盘古广场西沿严守 road#705 保护边界）；
 * - 零照片贴图（全纯 3D 雕刻牌匾、石鼓、格栅与耐候钢几何景碑，白膜/三渲二双态统一协调）。
 *
 * 导出函数：export function createPanlongGateAndPanguPlaza(datums, mapCtx, materialLib)
 * 返回独立命名根组 PanlongGateAndPanguPlazaGroup，内含 4 个独立子组：
 * 1. PanlongGatehouse
 * 2. PanguCulturalPlaza
 * 3. DongDrumTowerGate
 * 4. YaobuAncientStageAndStele
 */

// ---------------------------------------------------------------------------
// 0. 精确坐标常量（全量核验 geometry.json 与 YaobuKit.js）
// ---------------------------------------------------------------------------

// road#1466 首段：(1018.7, -424.0) -> (1103.7, -390.0)
const ROAD_1466_A = [1018.7, -424.0];
const ROAD_1466_B = [1103.7, -390.0];
const ROAD_1466_DX = ROAD_1466_B[0] - ROAD_1466_A[0];
const ROAD_1466_DZ = ROAD_1466_B[1] - ROAD_1466_A[1];
// 使局部 +X 精准沿 road#1466 东进方向 (+85, +34)：yaw = atan2(-dz, dx) ≈ -0.380506 rad
const PANLONG_YAW = Math.atan2(-ROAD_1466_DZ, ROAD_1466_DX);
// 将 (1059.0, -408.0) 正交投影至 road#1466 中心线上（仅差 0.11m），确保券洞 100% 居中贯通
const PANLONG_T =
  ((1059.0 - ROAD_1466_A[0]) * ROAD_1466_DX + (-408.0 - ROAD_1466_A[1]) * ROAD_1466_DZ) /
  (ROAD_1466_DX * ROAD_1466_DX + ROAD_1466_DZ * ROAD_1466_DZ);
const PANLONG_CX = ROAD_1466_A[0] + PANLONG_T * ROAD_1466_DX;
const PANLONG_CZ = ROAD_1466_A[1] + PANLONG_T * ROAD_1466_DZ;

// 盘古文化广场核心范围（X ∈ [1054, 1136], Z ∈ [-568, -492]，西沿严格贴让 road#705）
const PLAZA_CX = 1094.0;
const PLAZA_CZ = -530.0;
const PLAZA_EAST_X = 1134.5;
const PLAZA_NORTH_Z = -567.0;
const PLAZA_SOUTH_Z = -493.0;
const COMPASS_OUTER_R = 15.0; // 中央同心文化罗盘含外框总半径（14m 罗盘 + 1m 浅石收边环）

// 侗族五重檐鼓楼门亭
const DRUM_CX = 1064.0;
const DRUM_CZ = -530.0;

// 传统古戏台与西北角耐候锈红钢板「窑埠古镇」景观碑
const STAGE_CX = 1122.0;
const STAGE_CZ = -530.0;
const STELE_CX = 1057.7; // 紧贴 (1057.0, -562.0) 并与 road#705 东缘留足 >1.0m 安全退界
const STELE_CZ = -562.0;
const STELE_YAW = -0.10; // 微顺 road#705 折线走向，面西迎客

// ---------------------------------------------------------------------------
// 1. 实心封闭 3D 局部坐标与建筑精雕原语
// ---------------------------------------------------------------------------

/**
 * 构建与 YaobuKit / pushBox 约定 100% 一致的局部坐标系辅助器：
 * x' = cx + lx*cos(yaw) + lz*sin(yaw)
 * z' = cz - lx*sin(yaw) + lz*cos(yaw)
 */
function makeLocalFrame(cx, cz, yaw = 0) {
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const pt = (lx, ly, lz) => [
    cx + lx * cosY + lz * sinY,
    ly,
    cz - lx * sinY + lz * cosY,
  ];
  const pt2 = (lx, lz) => [
    cx + lx * cosY + lz * sinY,
    cz - lx * sinY + lz * cosY,
  ];
  const dir = (lx, ly, lz) => [
    lx * cosY + lz * sinY,
    ly,
    -lx * sinY + lz * cosY,
  ];
  const box = (col, lx, cy, lz, sx, sy, sz, localYaw = 0) => {
    const [wx, wz] = pt2(lx, lz);
    col.pushBox(wx, cy, wz, sx, sy, sz, yaw + localYaw);
  };
  const cyl = (col, lx, yBot, lz, rBot, rTop, h, segs = 10, opts = {}) => {
    const [wx, wz] = pt2(lx, lz);
    col.pushCylinder(wx, yBot, wz, rBot, rTop, h, segs, opts);
  };
  const strut = (col, a, b, w, d = w, opts = {}) => {
    col.pushStrut(pt(a[0], a[1], a[2]), pt(b[0], b[1], b[2]), w, d, opts);
  };
  const tube = (col, a, b, r, segs = 8, opts = {}) => {
    col.pushTube(pt(a[0], a[1], a[2]), pt(b[0], b[1], b[2]), r, segs, opts);
  };
  return { cx, cz, yaw, cosY, sinY, pt, pt2, dir, box, cyl, strut, tube };
}

/**
 * 采样 road#705 在盘古广场段 (Z ∈ [-570, -490]) 的中心 X 坐标，确保广场西缘 0 侵入保护道路。
 */
function sampleRoad705CenterX(z) {
  // road#705 精确折点：(1043.0,-489.5) -> (1050.2,-527.8) -> (1058.3,-610.8)
  if (z >= -527.8) {
    const t = (z - -489.5) / (-527.8 - -489.5);
    return 1043.0 + t * (1050.2 - 1043.0);
  }
  const t = (z - -527.8) / (-610.8 - -527.8);
  return 1050.2 + t * (1058.3 - 1050.2);
}

/**
 * 返回盘古广场在给定 Z 处的安全西边界 X（留足 road#705 半宽 2.2m + 0.75m 阶梯退让，确保外踏步 0 侵入保护步道）。
 */
function getPlazaWestDeckX(z) {
  return Math.max(1054.8, sampleRoad705CenterX(z) + 2.95);
}

/**
 * 构造 100% 实心封闭的圆环扇块（支持 rIn = 0 退化为实心扇形），用于盘古广场非重叠同心罗盘拼花。
 */
function pushAnnularSector(collector, cx, cz, rIn, rOut, y0, y1, a0, a1, segs = 1) {
  if (!collector || rOut <= rIn + 1e-4 || y1 <= y0 + 1e-4) return;
  const n = Math.max(1, Math.floor(segs));
  const hasInner = rIn > 1e-4;
  const isFullCircle = Math.abs(Math.abs(a1 - a0) - Math.PI * 2) < 1e-4;

  for (let i = 0; i < n; i++) {
    const t0 = a0 + ((a1 - a0) * i) / n;
    const t1 = a0 + ((a1 - a0) * (i + 1)) / n;
    const c0 = Math.cos(t0);
    const s0 = Math.sin(t0);
    const c1 = Math.cos(t1);
    const s1 = Math.sin(t1);

    const oB0 = [cx + c0 * rOut, y0, cz + s0 * rOut];
    const oB1 = [cx + c1 * rOut, y0, cz + s1 * rOut];
    const oT0 = [cx + c0 * rOut, y1, cz + s0 * rOut];
    const oT1 = [cx + c1 * rOut, y1, cz + s1 * rOut];
    const outMid = [c0 + c1, 0, s0 + s1];

    // 外弧壁
    collector.pushQuad(oB0, oB1, oT1, oT0, outMid);

    if (hasInner) {
      const iB0 = [cx + c0 * rIn, y0, cz + s0 * rIn];
      const iB1 = [cx + c1 * rIn, y0, cz + s1 * rIn];
      const iT0 = [cx + c0 * rIn, y1, cz + s0 * rIn];
      const iT1 = [cx + c1 * rIn, y1, cz + s1 * rIn];
      const inMid = [-(c0 + c1), 0, -(s0 + s1)];

      // 顶面与底面
      collector.pushQuad(iT0, oT0, oT1, iT1, [0, 1, 0]);
      collector.pushQuad(oB0, iB0, iB1, oB1, [0, -1, 0]);
      // 内弧壁
      collector.pushQuad(iB1, iB0, iT0, iT1, inMid);

      // 非闭合扇形两端实心封口
      if (!isFullCircle && i === 0) {
        collector.pushQuad(iB0, oB0, oT0, iT0, [s0, 0, -c0]);
      }
      if (!isFullCircle && i === n - 1) {
        collector.pushQuad(oB1, iB1, iT1, oT1, [-s1, 0, c1]);
      }
    } else {
      const cTop = [cx, y1, cz];
      const cBot = [cx, y0, cz];
      collector.pushTri(cTop, oT0, oT1, [0, 1, 0]);
      collector.pushTri(cBot, oB1, oB0, [0, -1, 0]);
      if (!isFullCircle && i === 0) {
        collector.pushQuad(cBot, oB0, oT0, cTop, [s0, 0, -c0]);
      }
      if (!isFullCircle && i === n - 1) {
        collector.pushQuad(oB1, cBot, cTop, oT1, [-s1, 0, c1]);
      }
    }
  }
}

/**
 * 构造 100% 实心八角环板（用于侗族鼓楼多层实心八角藻井吊顶，玩家仰视零单面透空）。
 */
function pushOctagonalRingSlab(collector, cx, cz, rOut, rIn, y0, y1, angleOffset = Math.PI / 8) {
  if (!collector || rOut <= 0.05 || y1 <= y0 + 1e-4) return;
  const sides = 8;
  const outer = [];
  const inner = [];
  for (let i = 0; i < sides; i++) {
    const ang = angleOffset - (i / sides) * Math.PI * 2;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    outer.push([cx + ca * rOut, cz + sa * rOut]);
    if (rIn > 0.05 && rIn < rOut - 0.04) {
      inner.push([cx + ca * rIn, cz + sa * rIn]);
    }
  }
  collector.pushExtrudedPolygon(outer, y0, y1, inner.length === sides ? { holes: [inner] } : {});
}

/**
 * 精雕传统立体朱红宫灯（实心挂杆 + 金顶盖 + 鼓腹红灯笼 + 金底托 + 金穗）。
 */
function pushPalaceLantern(redCol, goldCol, darkCol, x, hangY, z, scale = 1.0) {
  const s = scale;
  const rodH = 0.28 * s;
  const topCapY = hangY - rodH;
  // 挂杆
  darkCol.pushCylinder(x, topCapY, z, 0.022 * s, 0.022 * s, rodH, 6);
  // 上金莲盖
  goldCol.pushCylinder(x, topCapY - 0.08 * s, z, 0.17 * s, 0.09 * s, 0.08 * s, 8);
  // 灯笼上肩、鼓腹、下收（三段饱满宫灯轮廓）
  const bodyTop = topCapY - 0.08 * s;
  redCol.pushCylinder(x, bodyTop - 0.14 * s, z, 0.24 * s, 0.16 * s, 0.14 * s, 8);
  redCol.pushCylinder(x, bodyTop - 0.36 * s, z, 0.24 * s, 0.24 * s, 0.22 * s, 8);
  redCol.pushCylinder(x, bodyTop - 0.50 * s, z, 0.15 * s, 0.24 * s, 0.14 * s, 8);
  // 下金托与垂穗
  const botCapY = bodyTop - 0.50 * s;
  goldCol.pushCylinder(x, botCapY - 0.07 * s, z, 0.11 * s, 0.15 * s, 0.07 * s, 8);
  goldCol.pushCylinder(x, botCapY - 0.28 * s, z, 0.045 * s, 0.025 * s, 0.21 * s, 6);
}

/**
 * 纯 3D 雕刻金色牌匾（零照片贴图！深木实心背板 + 3D 金框 + 角部云纹凸块 + 抽象立体金印浮雕）。
 * - 面向局部 -X (facingSign = -1) 或 +X (facingSign = +1)。
 */
function pushSculptedPlaque3D(
  darkCol,
  goldCol,
  frame,
  lx,
  cy,
  lz,
  width,
  height,
  depth = 0.20,
  facingSign = -1,
  glyphCount = 4
) {
  const s = facingSign >= 0 ? 1 : -1;
  // 深木主匾板
  frame.box(darkCol, lx + s * (depth * 0.5), cy, lz, depth, height, width);

  // 立体金边外框（上下左右 4 条凸起雕花边框）
  const borderT = 0.11;
  const borderD = 0.09;
  const faceX = lx + s * (depth + borderD * 0.45);
  frame.box(goldCol, faceX, cy + height * 0.5 - borderT * 0.5, lz, borderD, borderT, width + 0.06);
  frame.box(goldCol, faceX, cy - height * 0.5 + borderT * 0.5, lz, borderD, borderT, width + 0.06);
  frame.box(goldCol, faceX, cy, lz - width * 0.5 + borderT * 0.5, borderD, height + 0.04, borderT);
  frame.box(goldCol, faceX, cy, lz + width * 0.5 - borderT * 0.5, borderD, height + 0.04, borderT);

  // 四角云纹凸起饰块
  for (const sy of [-1, 1]) {
    for (const sz of [-1, 1]) {
      frame.box(
        goldCol,
        faceX + s * 0.025,
        cy + sy * (height * 0.5 - borderT * 0.6),
        lz + sz * (width * 0.5 - borderT * 0.6),
        borderD + 0.03,
        borderT * 1.45,
        borderT * 1.45
      );
    }
  }

  // 纯 3D 立体金字几何印章浮雕（4 字横匾几何笔画构成，白膜与三渲二下轮廓清晰庄重）
  const innerW = width - borderT * 3.2;
  const glyphH = height - borderT * 3.4;
  const glyphW = Math.min(glyphH * 0.92, (innerW / Math.max(1, glyphCount)) * 0.72);
  const glyphX = lx + s * (depth + 0.045);
  for (let i = 0; i < glyphCount; i++) {
    const frac = glyphCount === 1 ? 0.5 : i / (glyphCount - 1);
    const gz = lz + (frac - 0.5) * (innerW - glyphW);
    const barT = Math.max(0.055, glyphW * 0.18);
    // 外方印意象横竖笔划（根据序号微变结构，呈现层次感）
    frame.box(goldCol, glyphX, cy + glyphH * 0.34, gz, 0.07, barT, glyphW);
    frame.box(goldCol, glyphX, cy - glyphH * 0.34, gz, 0.07, barT, glyphW);
    frame.box(goldCol, glyphX, cy, gz, 0.07, glyphH * 0.78, barT);
    if (i % 2 === 0) {
      // 对称篆印构图（外框竖笔）
      frame.box(goldCol, glyphX, cy, gz - glyphW * 0.36, 0.07, glyphH * 0.68, barT * 0.85);
      frame.box(goldCol, glyphX, cy, gz + glyphW * 0.36, 0.07, glyphH * 0.68, barT * 0.85);
    } else {
      // 对称「田/目」古篆印构图（中横 + 两侧竖框，庄重工整）
      frame.box(goldCol, glyphX, cy, gz, 0.07, barT * 0.92, glyphW * 0.90);
      frame.box(goldCol, glyphX, cy, gz - glyphW * 0.36, 0.07, glyphH * 0.72, barT * 0.80);
      frame.box(goldCol, glyphX, cy, gz + glyphW * 0.36, 0.07, glyphH * 0.72, barT * 0.80);
    }
  }
}

/**
 * 精雕传统朱红木格窗格墙段（用于城楼三层立面与古戏台隔扇屏风）。
 */
function pushLatticeWindowWall(darkCol, redCol, frame, lx, y0, y1, lz, span, faceNormalAxis = 'x', sign = 1, bays = 3) {
  const h = y1 - y0;
  if (h <= 0.3 || span <= 0.4) return;
  const cy = (y0 + y1) * 0.5;
  const isX = faceNormalAxis === 'x';
  const railT = 0.09;
  const proj = 0.08;

  const putBar = (u, y, v, su, sy, sv) => {
    if (isX) {
      frame.box(redCol, lx + sign * u, y, lz + v, su, sy, sv);
    } else {
      frame.box(redCol, lx + v, y, lz + sign * u, sv, sy, su);
    }
  };
  const putDark = (u, y, v, su, sy, sv) => {
    if (isX) {
      frame.box(darkCol, lx + sign * u, y, lz + v, su, sy, sv);
    } else {
      frame.box(darkCol, lx + v, y, lz + sign * u, sv, sy, su);
    }
  };

  // 上下深木窗槛与窗楣
  putDark(proj * 0.6, y0 + 0.09, 0, proj * 1.2, 0.16, span);
  putDark(proj * 0.6, y1 - 0.09, 0, proj * 1.2, 0.16, span);
  // 中腰横棂
  putBar(proj * 0.5, y0 + h * 0.34, 0, proj, railT, span - 0.08);
  putBar(proj * 0.5, y0 + h * 0.68, 0, proj, railT, span - 0.08);

  // 竖向格扇棂条
  const count = Math.max(2, bays);
  for (let i = 0; i <= count; i++) {
    const v = -span * 0.5 + (span * i) / count;
    const t = i === 0 || i === count ? 0.12 : 0.075;
    putBar(proj * 0.55, cy, v, proj, h - 0.14, t);
  }
  // 细密内格栅十字棂
  for (let i = 0; i < count; i++) {
    const vMid = -span * 0.5 + (span * (i + 0.5)) / count;
    const bayW = span / count;
    putBar(proj * 0.42, y0 + h * 0.51, vMid, proj * 0.75, h * 0.34, 0.045);
    putBar(proj * 0.42, y0 + h * 0.51, vMid, proj * 0.75, 0.045, bayW * 0.84);
    putBar(proj * 0.42, y0 + h * 0.82, vMid, proj * 0.75, h * 0.24, 0.045);
  }
}

/**
 * 精雕传统城门两侧石狮墩 / 抱鼓石（100% 实心多段雕塑体块，零悬空）。
 */
function pushGuardianStoneDrum(stoneLight, stoneWarm, frame, lx, baseY, groundY, lz) {
  // 1) 深埋基础座 + 须弥座台基
  const plinthTop = groundY + 0.78;
  frame.box(stoneWarm, lx, (baseY + plinthTop) * 0.5, lz, 1.32, plinthTop - baseY, 1.18);
  frame.box(stoneLight, lx, plinthTop + 0.09, lz, 1.44, 0.18, 1.30);
  frame.box(stoneWarm, lx, plinthTop + 0.26, lz, 1.16, 0.18, 1.02);
  frame.box(stoneLight, lx, plinthTop + 0.42, lz, 1.32, 0.14, 1.18);

  // 2) 立体抱鼓石鼓身 + 鼓钉
  const drumBaseY = plinthTop + 0.49;
  frame.box(stoneLight, lx, drumBaseY + 0.42, lz, 0.88, 0.84, 0.54);
  frame.box(stoneWarm, lx, drumBaseY + 0.44, lz, 0.62, 0.62, 0.66);

  // 3) 顶部几何化镇门瑞兽（石狮）体块轮廓
  const lionY = drumBaseY + 0.84;
  frame.box(stoneLight, lx + 0.06, lionY + 0.24, lz, 0.64, 0.48, 0.46); // 狮身
  frame.box(stoneLight, lx - 0.14, lionY + 0.54, lz, 0.44, 0.42, 0.44); // 昂首狮头
  frame.box(stoneWarm, lx - 0.06, lionY + 0.56, lz, 0.26, 0.36, 0.52); // 鬣毛卷饰
}

/**
 * 精雕古风庭院灯笼灯柱（八角石墩 + 仿古暗木灯杆 + 四角飞檐小青瓦灯帽 + 朱红宫灯罩 + 金顶）。
 */
function pushCourtyardLamp(stoneCol, darkCol, tileCol, lanternCol, goldCol, x, yBase, z) {
  // 石座与收分灯杆
  stoneCol.pushCylinder(x, yBase - 0.20, z, 0.34, 0.28, 0.44, 8);
  stoneCol.pushCylinder(x, yBase + 0.24, z, 0.26, 0.18, 0.32, 8);
  darkCol.pushCylinder(x, yBase + 0.54, z, 0.11, 0.075, 3.15, 8);
  // 托盘与四角仿古灯框
  const headY = yBase + 3.69;
  darkCol.pushBox(x, headY + 0.04, z, 0.54, 0.08, 0.54, 0);
  // 发光红灯芯
  lanternCol.pushCylinder(x, headY + 0.08, z, 0.22, 0.20, 0.56, 8);
  // 四根细木角柱包护灯罩
  for (const sx of [-0.22, 0.22]) {
    for (const sz of [-0.22, 0.22]) {
      darkCol.pushBox(x + sx, headY + 0.36, z + sz, 0.045, 0.58, 0.045, 0);
    }
  }
  // 实心翘角青瓦小灯帽 + 金宝珠顶
  pushSolidUpturnedRoof(tileCol, x, z, 0.86, 0.86, headY + 0.64, 0.0, 0.0, 0.36, 0, {
    sides: 4,
    cornerLift: 0.09,
    cornerFlare: 0.05,
    thickness: 0.08,
    curveSteps: 2,
    edgeSubdiv: 2,
  });
  goldCol.pushCylinder(x, headY + 1.06, z, 0.065, 0.015, 0.18, 8);
}

/**
 * 批量将收集器转为带建筑师锐利折痕描边的 Three.js Mesh 并挂载至父组。
 */
function flushCollectors(group, materialLib, entries) {
  for (const item of entries) {
    if (!item || !item.collector || item.collector.isEmpty()) continue;
    const geo = item.collector.toGeometry();
    if (!geo) continue;
    addMeshWithEdges(group, geo, materialLib.get(item.matKey), materialLib, {
      name: item.name,
      edges: item.edges !== false,
      softEdges: Boolean(item.softEdges),
      edgeAngle: item.edgeAngle ?? 24,
      castShadow: item.castShadow !== false,
      receiveShadow: item.receiveShadow !== false,
    });
  }
}

// ---------------------------------------------------------------------------
// 2. 子组一：PanlongGatehouse（真·窑埠古镇三间四柱三楼冲天歇山顶大石牌坊 — 跨 road#1466、避让 b#10569）
//    严格对照 docs/references/real-photos/11-yaobu-pangu-paifang-grid1.png & 12-yaobu-pangu-paifang-grid2.png
// ---------------------------------------------------------------------------

/**
 * 精雕窑埠石牌坊单块厚实雕刻抱鼓石（抱夹方石柱前后两面，深埋 -3.5m 绝不悬空）。
 * sideX = -1（朝西面江）或 +1（朝东入镇）。
 */
function pushPaifangDrumStone(stoneLight, stoneWarm, stoneGrey, frame, sideX, pillarHalfD, lz, baseY, groundY) {
  const s = sideX >= 0 ? 1 : -1;
  const w = 0.64; // 抱鼓石厚度（沿局部 Z）
  const plinthTop = groundY + 0.52;

  // 1) 深埋条石底墩 + 须弥座压顶（从柱面外伸 1.48m）
  const plinthLen = 1.48;
  const plinthCX = s * (pillarHalfD + plinthLen * 0.5 - 0.04);
  frame.box(stoneWarm, plinthCX, (baseY + plinthTop) * 0.5, lz, plinthLen, plinthTop - baseY, w + 0.16);
  frame.box(stoneLight, plinthCX, plinthTop + 0.08, lz, plinthLen + 0.10, 0.16, w + 0.24);

  // 2) 贴柱高耸石靠背（抱紧石柱下段至 groundY + 2.55m）
  const backTop = groundY + 2.55;
  const backCX = s * (pillarHalfD + 0.22);
  frame.box(stoneLight, backCX, (plinthTop + 0.16 + backTop) * 0.5, lz, 0.50, backTop - (plinthTop + 0.16), w);

  // 3) 阶梯弧弯抱鼓鼓身（三段渐降厚实石块模拟卷草抱鼓石侧影）
  frame.box(stoneLight, s * (pillarHalfD + 0.62), groundY + 1.38, lz, 0.58, 1.42, w - 0.06);
  frame.box(stoneLight, s * (pillarHalfD + 1.02), groundY + 1.14, lz, 0.52, 0.98, w - 0.10);

  // 4) 抱鼓石左右两侧立体圆雕石鼓面与鼓芯纹饰
  const drumCX = s * (pillarHalfD + 0.88);
  const drumCY = groundY + 1.24;
  frame.box(stoneWarm, drumCX, drumCY, lz, 0.72, 0.72, w + 0.06);
  frame.box(stoneGrey, drumCX, drumCY, lz, 0.44, 0.44, w + 0.12);
  frame.box(stoneLight, drumCX, drumCY, lz, 0.22, 0.22, w + 0.16);

  // 5) 抱鼓外鼻顶部卷云/镇石瑞兽收头
  frame.box(stoneWarm, s * (pillarHalfD + 1.12), groundY + 1.72, lz, 0.40, 0.30, w - 0.14);
  frame.box(stoneLight, s * (pillarHalfD + 0.66), groundY + 2.18, lz, 0.46, 0.34, w - 0.14);
}

/**
 * 精雕牌坊门洞四角阶梯云纹石雀替（托于方柱与横额枋交角，绝不压缩中央行车净空）。
 */
function pushStoneCornerBracket(stoneLight, stoneWarm, frame, pillarInnerZ, inwardSign, lintelBotY, dropH = 0.96, reachZ = 1.15) {
  const s = inwardSign >= 0 ? 1 : -1;
  // 三层阶梯云纹挑牙（自柱侧向门洞内优雅逐级收短抬升）
  frame.box(stoneLight, 0, lintelBotY - dropH * 0.18, pillarInnerZ + s * (reachZ * 0.50), 0.56, dropH * 0.36, reachZ);
  frame.box(stoneWarm, 0, lintelBotY - dropH * 0.48, pillarInnerZ + s * (reachZ * 0.34), 0.48, dropH * 0.32, reachZ * 0.68);
  frame.box(stoneLight, 0, lintelBotY - dropH * 0.78, pillarInnerZ + s * (reachZ * 0.19), 0.42, dropH * 0.34, reachZ * 0.38);
  // 两侧浮雕云珠
  for (const fx of [-0.30, 0.30]) {
    frame.box(stoneWarm, fx, lintelBotY - dropH * 0.22, pillarInnerZ + s * (reachZ * 0.62), 0.08, 0.20, 0.24);
  }
}

/**
 * 精雕单组立体石斗拱（坐斗 + 华拱 + 昂翘 + 散斗，用于牌坊屋檐下密排承托）。
 */
function pushStoneDougong(stoneLight, stoneWarm, frame, yBot, lz, scale = 1.0) {
  const sc = scale;
  // 坐斗
  frame.box(stoneWarm, 0, yBot + 0.11 * sc, lz, 0.54 * sc, 0.22 * sc, 0.34 * sc);
  // 华拱与泥道拱
  frame.box(stoneLight, 0, yBot + 0.28 * sc, lz, 0.96 * sc, 0.16 * sc, 0.24 * sc);
  frame.box(stoneWarm, 0, yBot + 0.28 * sc, lz, 0.36 * sc, 0.16 * sc, 0.62 * sc);
  // 上层挑檐斗与枋托
  frame.box(stoneLight, 0, yBot + 0.45 * sc, lz, 1.28 * sc, 0.18 * sc, 0.30 * sc);
}

/**
 * 精雕双面石浮雕花板（深灰浮雕底板 + 浅灰外框 + 立体对称云龙纹石浮雕饰块，对照 11/12 实景）。
 */
function pushStoneReliefPanel(stoneLight, stoneWarm, stoneGrey, frame, y0, y1, lzCenter, spanZ, thick = 0.64, isMainPlaque = false) {
  const h = y1 - y0;
  const cy = (y0 + y1) * 0.5;
  // 实心花板核心石壁
  frame.box(stoneGrey, 0, cy, lzCenter, thick, h, spanZ);

  // 上下左右立体浅灰凸石边框
  const borderW = 0.16;
  const borderD = thick + 0.12;
  frame.box(stoneLight, 0, y1 - borderW * 0.5, lzCenter, borderD, borderW, spanZ + 0.04);
  frame.box(stoneLight, 0, y0 + borderW * 0.5, lzCenter, borderD, borderW, spanZ + 0.04);
  frame.box(stoneLight, 0, cy, lzCenter - spanZ * 0.5 + borderW * 0.5, borderD, h, borderW);
  frame.box(stoneLight, 0, cy, lzCenter + spanZ * 0.5 - borderW * 0.5, borderD, h, borderW);

  if (isMainPlaque) {
    // 居中凸框立体石匾（东西双面，纯 3D 雕刻浅灰石字「窑埠古镇」意象，100% 实景青石质感！）
    const pqW = Math.min(spanZ - 0.72, 4.95);
    const pqH = h - 0.18;
    const frameT = 0.15;
    for (const fx of [-1, 1]) {
      const fX = fx * (thick * 0.5 + 0.07);
      // 凸起石匾四边厚框
      frame.box(stoneLight, fX, cy + pqH * 0.5 - frameT * 0.5, lzCenter, 0.14, frameT, pqW);
      frame.box(stoneLight, fX, cy - pqH * 0.5 + frameT * 0.5, lzCenter, 0.14, frameT, pqW);
      frame.box(stoneLight, fX, cy, lzCenter - pqW * 0.5 + frameT * 0.5, 0.14, pqH, frameT);
      frame.box(stoneLight, fX, cy, lzCenter + pqW * 0.5 - frameT * 0.5, 0.14, pqH, frameT);

      // 四枚工整对称 3D 石雕篆字浮雕块
      const innerW = pqW - frameT * 3.0;
      const gH = pqH - frameT * 3.0;
      const gW = Math.min(gH * 0.90, (innerW / 4) * 0.74);
      const barT = Math.max(0.065, gW * 0.18);
      const gx = fx * (thick * 0.5 + 0.045);
      for (let i = 0; i < 4; i++) {
        const gz = lzCenter + (i / 3 - 0.5) * (innerW - gW);
        frame.box(stoneLight, gx, cy + gH * 0.34, gz, 0.08, barT, gW);
        frame.box(stoneLight, gx, cy - gH * 0.34, gz, 0.08, barT, gW);
        frame.box(stoneLight, gx, cy, gz, 0.08, gH * 0.78, barT);
        frame.box(stoneLight, gx, cy, gz - gW * 0.36, 0.08, gH * 0.70, barT * 0.85);
        frame.box(stoneLight, gx, cy, gz + gW * 0.36, 0.08, gH * 0.70, barT * 0.85);
        if (i % 2 === 1) {
          frame.box(stoneLight, gx, cy, gz, 0.08, barT * 0.9, gW * 0.88);
        }
      }
      // 匾框外左右窄翼浅浮雕云纹
      const wingZ = pqW * 0.5 + (spanZ - pqW) * 0.25;
      for (const sz of [-1, 1]) {
        frame.box(stoneWarm, gx, cy, lzCenter + sz * wingZ, 0.07, h * 0.52, Math.max(0.18, (spanZ - pqW) * 0.34));
      }
    }
  } else {
    // 两侧次间与上层长花板：立体石雕双龙/卷云回纹浮雕块（东西双面）
    const motifs = Math.max(2, Math.round(spanZ / 1.45));
    const cellW = (spanZ - borderW * 2.4) / motifs;
    for (const fx of [-1, 1]) {
      const gx = fx * (thick * 0.5 + 0.045);
      for (let m = 0; m < motifs; m++) {
        const mz = lzCenter - (spanZ - borderW * 2.4) * 0.5 + (m + 0.5) * cellW;
        frame.box(stoneWarm, gx, cy, mz, 0.07, h * 0.56, cellW * 0.76);
        frame.box(stoneLight, gx + fx * 0.02, cy, mz, 0.05, h * 0.26, cellW * 0.44);
        frame.box(stoneLight, gx + fx * 0.02, cy, mz, 0.05, h * 0.46, 0.12);
      }
    }
  }
}

/**
 * 精雕石牌坊单座深炭青瓦翘角歇山石楼顶（下层四坡翘角飞檐 + 上层歇山双坡山花 + 雕石正脊与双鸱吻）。
 */
function pushPaifangXieshanRoof(tileDark, stoneLight, stoneWarm, ridgeWhite, frame, lzCenter, eaveY, spanX, spanZ, roofH, lift) {
  const [rcx, rcz] = frame.pt2(0, lzCenter);
  const lowerH = roofH * 0.48;
  const upperH = roofH * 0.52;
  const topSpanX = spanX * 0.48;
  const topSpanZ = Math.max(2.2, spanZ - 2.35);

  // 1) 下层 100% 实心双面翘角青瓦飞檐裙（配浅灰石戗脊）
  pushSolidUpturnedRoof(
    tileDark,
    rcx,
    rcz,
    spanX,
    spanZ,
    eaveY,
    topSpanX,
    topSpanZ,
    lowerH,
    frame.yaw,
    {
      sides: 4,
      cornerLift: lift,
      cornerFlare: 0.28,
      thickness: 0.20,
      curveSteps: 3,
      edgeSubdiv: 4,
      ridgeCollector: ridgeWhite,
      ridgeSize: 0.14,
    }
  );

  // 2) 上层实心歇山双坡青瓦屋面（ridgeAxis='z' 沿牌坊横宽展开 + 浅灰闭合石山花 + 雕石正脊）
  const gableEaveY = eaveY + lowerH + 0.06;
  pushSolidGableRoof(tileDark, rcx, rcz, topSpanX + 0.18, topSpanZ + 0.15, gableEaveY, upperH, frame.yaw, {
    ridgeAxis: 'z',
    overhangX: 0.26,
    overhangZ: 0.30,
    thickness: 0.18,
    fillGable: true,
    gableCollector: stoneLight,
    ridgeCollector: stoneLight,
    ridgeHeight: 0.34,
    ridgeWidth: 0.30,
  });

  // 3) 雕石镂花正脊装饰带 + 两端上翘石雕鸱吻（螭吻）+ 中央宝珠
  const ridgeBaseY = gableEaveY + upperH + 0.18 + 0.34;
  const ridgeLen = topSpanZ + 0.58;
  frame.box(stoneWarm, 0, ridgeBaseY + 0.10, lzCenter, 0.22, 0.20, ridgeLen - 0.55);
  frame.box(stoneLight, 0, ridgeBaseY + 0.22, lzCenter, 0.28, 0.10, ridgeLen);
  for (const sz of [-1, 1]) {
    const endZ = lzCenter + sz * (ridgeLen * 0.5 - 0.12);
    frame.box(stoneLight, 0, ridgeBaseY + 0.30, endZ, 0.28, 0.58, 0.36);
    frame.box(stoneWarm, 0, ridgeBaseY + 0.58, endZ + sz * 0.14, 0.22, 0.26, 0.28);
  }
  frame.cyl(stoneLight, 0, ridgeBaseY + 0.26, lzCenter, 0.20, 0.05, 0.42, 8);
}

function buildPanlongGatehouse(datums, materialLib) {
  const group = new THREE.Group();
  group.name = 'PanlongGatehouse';

  const cStoneLight = createCollector();
  const cStoneWarm = createCollector();
  const cStoneGrey = createCollector();
  const cTileDark = createCollector();
  const cRidgeWhite = createCollector();
  const cTimberDark = createCollector();
  const cLanternRed = createCollector();
  const cGold = createCollector();

  const groundY = datums.sampleGround ? datums.sampleGround(PANLONG_CX, PANLONG_CZ) : datums.groundY;
  const baseY = Math.min(-3.5, groundY - 1.3);
  const frame = makeLocalFrame(PANLONG_CX, PANLONG_CZ, PANLONG_YAW);

  // --- 2.1 四根粗壮浅灰青石方柱（三间四柱：明间净宽 7.36m × 净高 6.05m 跨骑 road#1466，次间各 3.50m）---
  // 严格不在门洞下方铺设任何路面，让 Stage-1 road#1466 畅行无阻且 0 Z-fighting！
  const mainPillarZ = 4.15;
  const sidePillarZ = 8.55;
  const mainPillarW = 0.94;
  const sidePillarW = 0.86;
  const mainPillarTopY = groundY + 9.72;
  const sidePillarTopY = groundY + 8.42;

  const pillars = [
    { z: -sidePillarZ, w: sidePillarW, topY: sidePillarTopY, isMain: false },
    { z: -mainPillarZ, w: mainPillarW, topY: mainPillarTopY, isMain: true },
    { z: mainPillarZ, w: mainPillarW, topY: mainPillarTopY, isMain: true },
    { z: sidePillarZ, w: sidePillarW, topY: sidePillarTopY, isMain: false },
  ];

  for (const p of pillars) {
    // 1) 深埋方柱基墩与柱脚线脚
    frame.box(cStoneWarm, 0, (baseY + groundY + 0.42) * 0.5, p.z, p.w + 0.28, groundY + 0.42 - baseY, p.w + 0.28);
    // 2) 浅灰青石方柱通天柱身
    frame.box(cStoneLight, 0, (groundY + 0.42 + p.topY) * 0.5, p.z, p.w, p.topY - (groundY + 0.42), p.w);
    // 3) 柱身四面浅雕竖向石槽边框与柱头石颈线脚
    const shaftY0 = groundY + 2.65;
    const shaftY1 = p.isMain ? groundY + 5.85 : groundY + 4.90;
    const shaftMidY = (shaftY0 + shaftY1) * 0.5;
    const shaftH = shaftY1 - shaftY0;
    frame.box(cStoneGrey, 0, shaftMidY, p.z, p.w + 0.04, shaftH, p.w * 0.52);
    frame.box(cStoneGrey, 0, shaftMidY, p.z, p.w * 0.52, shaftH, p.w + 0.04);
    frame.box(cStoneWarm, 0, p.topY - 0.16, p.z, p.w + 0.18, 0.22, p.w + 0.18);

    // 4) 每根方柱前后两面各配 1 块厚实雕刻抱鼓石（共 8 块抱鼓石基座！）
    pushPaifangDrumStone(cStoneLight, cStoneWarm, cStoneGrey, frame, -1, p.w * 0.5, p.z, baseY, groundY);
    pushPaifangDrumStone(cStoneLight, cStoneWarm, cStoneGrey, frame, 1, p.w * 0.5, p.z, baseY, groundY);
  }

  // --- 2.2 中央明间多层石雕额枋 + 居中凸框立体石匾 + 9 组石斗拱（净高 >= 6.05m！）---
  const mainClearSpan = mainPillarZ * 2 - mainPillarW; // 7.36m
  const mainLintelBotY = groundY + 6.05;

  // 明间左右内角立体云纹石雀替（保留中央 5.0m × 6.05m 完全净空）
  pushStoneCornerBracket(cStoneLight, cStoneWarm, frame, -mainPillarZ + mainPillarW * 0.5, 1, mainLintelBotY, 0.96, 1.18);
  pushStoneCornerBracket(cStoneLight, cStoneWarm, frame, mainPillarZ - mainPillarW * 0.5, -1, mainLintelBotY, 0.96, 1.18);

  // 下层大额枋（厚实浅灰梁 + 双面浅浮雕带）
  frame.box(cStoneLight, 0, mainLintelBotY + 0.34, 0, 0.88, 0.68, mainClearSpan + 0.16);
  frame.box(cStoneWarm, 0, mainLintelBotY + 0.08, 0, 1.02, 0.16, mainClearSpan + 0.24);
  frame.box(cStoneLight, 0, mainLintelBotY + 0.66, 0, 1.04, 0.14, mainClearSpan + 0.24);
  pushStoneReliefPanel(cStoneLight, cStoneWarm, cStoneGrey, frame, mainLintelBotY + 0.16, mainLintelBotY + 0.60, 0, mainClearSpan - 0.12, 0.82, false);

  // 中层大花板 + 居中凸框立体石匾（y = groundY + 6.73m .. 8.38m）
  pushStoneReliefPanel(cStoneLight, cStoneWarm, cStoneGrey, frame, mainLintelBotY + 0.68, groundY + 8.38, 0, mainClearSpan + 0.04, 0.72, true);

  // 上层额枋花板 + 平板枋（y = groundY + 8.38m .. 9.10m）
  frame.box(cStoneLight, 0, groundY + 8.46, 0, 1.06, 0.16, mainClearSpan + 0.32);
  pushStoneReliefPanel(cStoneLight, cStoneWarm, cStoneGrey, frame, groundY + 8.54, groundY + 9.04, 0, mainClearSpan + 0.06, 0.76, false);
  frame.box(cStoneLight, 0, groundY + 9.12, 0, 1.12, 0.16, mainClearSpan + 0.90);

  // 明间屋檐下 9 组立体石斗拱
  const mainDgCount = 9;
  for (let i = 0; i < mainDgCount; i++) {
    const dz = -3.85 + (7.70 * i) / (mainDgCount - 1);
    pushStoneDougong(cStoneLight, cStoneWarm, frame, groundY + 9.18, dz, 0.92);
  }

  // --- 2.3 左右次间低一层石雕额枋 + 浮雕花板 + 5 组石斗拱 + 外挑出头雀替 ---
  const sideClearSpan = sidePillarZ - mainPillarZ - (mainPillarW + sidePillarW) * 0.5; // 3.50m
  const sideMidZ = (mainPillarZ + mainPillarW * 0.5 + (sidePillarZ - sidePillarW * 0.5)) * 0.5; // 6.37m
  const sideLintelBotY = groundY + 5.05;

  for (const sgn of [-1, 1]) {
    const cz = sgn * sideMidZ;
    const innerEdgeZ = sgn * (mainPillarZ + mainPillarW * 0.5);
    const outerEdgeZ = sgn * (sidePillarZ - sidePillarW * 0.5);

    // 次间门洞左右云纹石雀替
    pushStoneCornerBracket(cStoneLight, cStoneWarm, frame, innerEdgeZ, sgn, sideLintelBotY, 0.78, 0.82);
    pushStoneCornerBracket(cStoneLight, cStoneWarm, frame, outerEdgeZ, -sgn, sideLintelBotY, 0.78, 0.82);
    // 最外侧出头雀替（对照 11/12 实景牌坊左右两翼的经典外挑雕石耳翼！）
    pushStoneCornerBracket(cStoneLight, cStoneWarm, frame, sgn * (sidePillarZ + sidePillarW * 0.5), sgn, sideLintelBotY + 0.35, 0.92, 0.88);
    frame.box(cStoneLight, 0, sideLintelBotY + 0.56, sgn * (sidePillarZ + sidePillarW * 0.5 + 0.44), 0.72, 0.42, 0.92);

    // 次间下额枋
    frame.box(cStoneLight, 0, sideLintelBotY + 0.30, cz, 0.80, 0.60, sideClearSpan + 0.14);
    frame.box(cStoneWarm, 0, sideLintelBotY + 0.07, cz, 0.94, 0.14, sideClearSpan + 0.22);
    frame.box(cStoneLight, 0, sideLintelBotY + 0.58, cz, 0.96, 0.12, sideClearSpan + 0.22);

    // 次间中层石浮雕花板（y = groundY + 5.65m .. 7.12m）
    pushStoneReliefPanel(cStoneLight, cStoneWarm, cStoneGrey, frame, sideLintelBotY + 0.60, groundY + 7.12, cz, sideClearSpan + 0.04, 0.66, false);

    // 次间上层额枋花板与平板枋（y = groundY + 7.12m .. 7.82m）
    frame.box(cStoneLight, 0, groundY + 7.20, cz, 0.98, 0.16, sideClearSpan + 0.28);
    pushStoneReliefPanel(cStoneLight, cStoneWarm, cStoneGrey, frame, groundY + 7.28, groundY + 7.76, cz, sideClearSpan + 0.04, 0.68, false);
    frame.box(cStoneLight, 0, groundY + 7.84, sgn * 6.72, 1.04, 0.16, sideClearSpan + 1.35);

    // 次间屋檐下 5 组立体石斗拱
    for (let i = 0; i < 5; i++) {
      const dz = sgn * (4.95 + (3.65 * i) / 4);
      pushStoneDougong(cStoneLight, cStoneWarm, frame, groundY + 7.90, dz, 0.84);
    }
  }

  // --- 2.4 三座高低错落的深炭青瓦翘角歇山石楼顶（中主楼高耸，左右次楼低错优雅衔接零穿插！）---
  // 1) 中央高主楼歇山顶（覆盖明间与两主柱，eaveY = groundY + 9.65m -> 脊顶 groundY + 12.68m）
  pushPaifangXieshanRoof(
    cTileDark,
    cStoneLight,
    cStoneWarm,
    cRidgeWhite,
    frame,
    0,
    groundY + 9.65,
    3.90,
    9.35,
    2.25,
    0.42
  );

  // 2) 左右低次楼歇山顶（内端严密止于 |lz|=4.35m 不碰主楼瓦檐，外端优雅挑出至 |lz|=9.55m，eaveY = groundY + 8.35m）
  for (const sgn of [-1, 1]) {
    pushPaifangXieshanRoof(
      cTileDark,
      cStoneLight,
      cStoneWarm,
      cRidgeWhite,
      frame,
      sgn * 6.95,
      groundY + 8.35,
      3.25,
      5.20,
      1.85,
      0.34
    );
  }

  // --- 2.5 牌坊西向入口两侧仿古铁艺庭院灯柱（点缀迎宾尺度，严格远离 road#1466）---
  for (const sgn of [-1, 1]) {
    const [lx, lz] = frame.pt2(-3.2, sgn * 5.65);
    pushCourtyardLamp(cStoneLight, cTimberDark, cTileDark, cLanternRed, cGold, lx, groundY, lz);
  }

  flushCollectors(group, materialLib, [
    { name: 'PanlongPaifangStoneLight', collector: cStoneLight, matKey: 'ybStoneLight' },
    { name: 'PanlongPaifangStoneWarm', collector: cStoneWarm, matKey: 'ybStoneWarm' },
    { name: 'PanlongPaifangStoneGrey', collector: cStoneGrey, matKey: 'ybGreyBrick' },
    { name: 'PanlongPaifangTileRoofs', collector: cTileDark, matKey: 'ybTileDark', softEdges: true, edgeAngle: 28 },
    { name: 'PanlongPaifangWhiteRidges', collector: cRidgeWhite, matKey: 'ybRidgeWhite', softEdges: true },
    { name: 'PanlongPaifangLampTimber', collector: cTimberDark, matKey: 'ybTimberDark' },
    { name: 'PanlongPaifangLanterns', collector: cLanternRed, matKey: 'ybLanternRed', edges: false },
    { name: 'PanlongPaifangGoldTrim', collector: cGold, matKey: 'ybGold', softEdges: true },
  ]);

  return group;
}

// ---------------------------------------------------------------------------
// 3. 子组二：PanguCulturalPlaza（盘古文化广场 X ∈ [1054, 1136], Z ∈ [-568, -492]）
// ---------------------------------------------------------------------------

function buildPanguCulturalPlaza(datums, materialLib) {
  const group = new THREE.Group();
  group.name = 'PanguCulturalPlaza';

  const cStoneLight = createCollector();
  const cStoneWarm = createCollector();
  const cBrickAccent = createCollector();
  const cTimberDark = createCollector();
  const cTileDark = createCollector();
  const cLanternRed = createCollector();
  const cGold = createCollector();
  const cFoliage = createCollector();
  const cFoliageDark = createCollector();

  const plazaY = datums.plazaY ?? YAOBU_DEFAULT_DATUMS.plazaY; // -2.02m
  const groundY = datums.groundY ?? YAOBU_DEFAULT_DATUMS.groundY; // -2.20m
  const slabBotY = plazaY - 0.08; // -2.10m，表面铺装块厚 8cm，严格零重叠
  const baseBuryY = -2.55; // 实心石阶围边深埋 -2.55m 杜绝露底

  // 广场外廓多边形（西侧按 road#705 走向自然略折，确保 0 侵入保护步道）
  const westN = getPlazaWestDeckX(PLAZA_NORTH_Z); // ~1056.77
  const westMid = getPlazaWestDeckX(-538.0); // ~1054.80
  const westS = getPlazaWestDeckX(PLAZA_SOUTH_Z); // 1054.80
  const outerRing = [
    [westN, PLAZA_NORTH_Z],
    [westMid, -538.0],
    [westS, PLAZA_SOUTH_Z],
    [PLAZA_EAST_X, PLAZA_SOUTH_Z],
    [PLAZA_EAST_X, PLAZA_NORTH_Z],
  ];

  // --- 3.1 底层整体实心垫层（止于 slabBotY = -2.10m，与表面拼花顶面 -2.02m 错开 8cm 杜绝 Z-fighting）---
  cStoneWarm.pushExtrudedPolygon(outerRing, baseBuryY, slabBotY);

  // 四周实心石阶围边（从 plazaY 顺降至 groundY 并深埋至 -2.55m）
  const stepWidth = 0.72;
  const stepTopY = (plazaY + groundY) * 0.5; // -2.11m 一级顺降踏步
  // 北沿 (-567.0)
  cStoneLight.pushAABB(westN, baseBuryY, PLAZA_NORTH_Z - stepWidth, PLAZA_EAST_X + stepWidth, stepTopY, PLAZA_NORTH_Z);
  // 南沿 (-493.0)
  cStoneLight.pushAABB(westS, baseBuryY, PLAZA_SOUTH_Z, PLAZA_EAST_X + stepWidth, stepTopY, PLAZA_SOUTH_Z + stepWidth);
  // 东沿 (1134.5)
  cStoneLight.pushAABB(PLAZA_EAST_X, baseBuryY, PLAZA_NORTH_Z, PLAZA_EAST_X + stepWidth, stepTopY, PLAZA_SOUTH_Z);
  // 西沿（避开 road#705 净空，留 0.52m 精致花岗岩踏步顺接步道）
  const westStepRing = [
    [westN - 0.50, PLAZA_NORTH_Z - stepWidth],
    [westMid - 0.50, -538.0],
    [westS - 0.50, PLAZA_SOUTH_Z + stepWidth],
    [westS, PLAZA_SOUTH_Z + stepWidth],
    [westMid, -538.0],
    [westN, PLAZA_NORTH_Z - stepWidth],
  ];
  cStoneLight.pushExtrudedPolygon(westStepRing, baseBuryY, stepTopY);

  // --- 3.2 中央 R = 14m 同心文化罗盘石材纹饰（+1m 外框至 R=15m，完全非重叠分环，零 Z-fighting！）---
  const compassSegs = 32;
  // 1) 核心盘古太极/日晷浅米圆心 (R ∈ [0, 3.2m])
  pushAnnularSector(cStoneLight, PLAZA_CX, PLAZA_CZ, 0, 3.2, slabBotY, plazaY, 0, Math.PI * 2, compassSegs);
  // 立体微凸金色文化罗盘中心徽环（高出广场面 +0.032m，清晰可辨且绝不绊脚）
  pushAnnularSector(cGold, PLAZA_CX, PLAZA_CZ, 2.75, 3.12, plazaY, plazaY + 0.032, 0, Math.PI * 2, compassSegs);
  pushAnnularSector(cGold, PLAZA_CX, PLAZA_CZ, 0.0, 0.85, plazaY, plazaY + 0.036, 0, Math.PI * 2, 16);
  // 8 道中心金色星芒指针（位于 R ∈ [0.85, 2.75] 内部）
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2;
    const isCardinal = i % 2 === 0;
    const rEnd = isCardinal ? 2.68 : 2.15;
    const mx = PLAZA_CX + Math.cos(ang) * (0.85 + rEnd) * 0.5;
    const mz = PLAZA_CZ + Math.sin(ang) * (0.85 + rEnd) * 0.5;
    cGold.pushBox(mx, plazaY + 0.016, mz, rEnd - 0.85, 0.032, isCardinal ? 0.18 : 0.11, -ang);
  }

  // 2) 内放射环 (R ∈ [3.2, 7.2m])：16 扇区交替浅暖/浅米花岗岩太阳射线
  for (let i = 0; i < 16; i++) {
    const a0 = (i / 16) * Math.PI * 2;
    const a1 = ((i + 1) / 16) * Math.PI * 2;
    const col = i % 2 === 0 ? cStoneWarm : cStoneLight;
    pushAnnularSector(col, PLAZA_CX, PLAZA_CZ, 3.2, 7.2, slabBotY, plazaY, a0, a1, 2);
  }

  // 3) 中间八卦/罗盘刻度环 (R ∈ [7.2, 10.6m])：32 扇区浅石与青灰石材交替跳色（青灰刻度块微浮雕 +0.036m 零共面）
  for (let i = 0; i < 32; i++) {
    const a0 = (i / 32) * Math.PI * 2;
    const a1 = ((i + 1) / 32) * Math.PI * 2;
    const isAccent = i % 4 === 0;
    const col = isAccent ? cBrickAccent : i % 2 === 0 ? cStoneLight : cStoneWarm;
    pushAnnularSector(col, PLAZA_CX, PLAZA_CZ, 7.2, 10.6, slabBotY, isAccent ? plazaY + 0.036 : plazaY, a0, a1, 1);
  }

  // 4) 外罗盘方位主环 (R ∈ [10.6, 14.0m])：浅暖石材主环 + 八方青石刻度块（严格非重叠切分 + 浮雕错高 +0.036m）
  for (let i = 0; i < 32; i++) {
    const a0 = (i / 32) * Math.PI * 2;
    const a1 = ((i + 1) / 32) * Math.PI * 2;
    const isPointer = i % 4 === 0;
    if (isPointer) {
      pushAnnularSector(cStoneWarm, PLAZA_CX, PLAZA_CZ, 10.6, 12.6, slabBotY, plazaY, a0, a1, 1);
      pushAnnularSector(cBrickAccent, PLAZA_CX, PLAZA_CZ, 12.6, 14.0, slabBotY, plazaY + 0.036, a0, a1, 1);
    } else {
      pushAnnularSector(cStoneWarm, PLAZA_CX, PLAZA_CZ, 10.6, 14.0, slabBotY, plazaY, a0, a1, 1);
    }
  }

  // 5) 罗盘最外浅米收边石环 (R ∈ [14.0, 15.0m])
  pushAnnularSector(cStoneLight, PLAZA_CX, PLAZA_CZ, 14.0, COMPASS_OUTER_R, slabBotY, plazaY, 0, Math.PI * 2, compassSegs);

  // --- 3.3 外围明快双色花岗岩网格拼花（100% XZ 互斥，零重叠！）---
  const sqX0 = PLAZA_CX - COMPASS_OUTER_R; // 1079.0
  const sqX1 = PLAZA_CX + COMPASS_OUTER_R; // 1109.0
  const sqZ0 = PLAZA_CZ - COMPASS_OUTER_R; // -545.0
  const sqZ1 = PLAZA_CZ + COMPASS_OUTER_R; // -515.0

  // (a) 中央 30m × 30m 方框内的四角余块（用带 R=15m 圆孔的多边形精确填满，零缝隙零重叠！）
  const compassHole = [];
  for (let i = 0; i < compassSegs; i++) {
    const ang = (i / compassSegs) * Math.PI * 2;
    compassHole.push([PLAZA_CX + Math.cos(ang) * COMPASS_OUTER_R, PLAZA_CZ + Math.sin(ang) * COMPASS_OUTER_R]);
  }
  cStoneLight.pushExtrudedPolygon(
    [
      [sqX0, sqZ0],
      [sqX0, sqZ1],
      [sqX1, sqZ1],
      [sqX1, sqZ0],
    ],
    slabBotY,
    plazaY,
    { holes: [compassHole] }
  );

  // (b) 其余 4 大矩形分区（北带、南带、西迎宾轴带、东戏台前广场）按 4m 网格双色非重叠铺装
  const tileSize = 4.0;
  const emitGridRegion = (xMin, xMax, zMin, zMax, clipWest = false) => {
    const nx = Math.max(1, Math.round((xMax - xMin) / tileSize));
    const nz = Math.max(1, Math.round((zMax - zMin) / tileSize));
    const dx = (xMax - xMin) / nx;
    const dz = (zMax - zMin) / nz;
    for (let ix = 0; ix < nx; ix++) {
      for (let iz = 0; iz < nz; iz++) {
        const tx0 = xMin + ix * dx;
        const tx1 = xMin + (ix + 1) * dx;
        const tz0 = zMin + iz * dz;
        const tz1 = zMin + (iz + 1) * dz;
        const midZ = (tz0 + tz1) * 0.5;
        const isAxisBand = midZ >= -534.5 && midZ <= -525.5;
        const isBorderBand =
          tz0 <= PLAZA_NORTH_Z + 0.5 ||
          tz1 >= PLAZA_SOUTH_Z - 0.5 ||
          tx1 >= PLAZA_EAST_X - 0.5;

        const col = isAxisBand
          ? (ix + iz) % 2 === 0
            ? cStoneLight
            : cStoneWarm
          : isBorderBand
            ? cStoneWarm
            : (ix + iz) % 2 === 0
              ? cStoneLight
              : cStoneWarm;

        if (!clipWest) {
          col.pushAABB(tx0, slabBotY, tz0, tx1, plazaY, tz1);
        } else {
          // 精确按西沿斜线裁切每一块边界石板
          const w0 = getPlazaWestDeckX(tz0);
          const w1 = getPlazaWestDeckX(tz1);
          const minW = Math.min(w0, w1);
          const maxW = Math.max(w0, w1);
          if (tx1 <= minW + 0.05) continue;
          if (tx0 >= maxW - 0.02) {
            col.pushAABB(tx0, slabBotY, tz0, tx1, plazaY, tz1);
          } else {
            const p0x = Math.max(tx0, w0);
            const p1x = Math.max(tx0, w1);
            if (tx1 - p0x > 0.05 && tx1 - p1x > 0.05) {
              col.pushExtrudedPolygon(
                [
                  [p0x, tz0],
                  [p1x, tz1],
                  [tx1, tz1],
                  [tx1, tz0],
                ],
                slabBotY,
                plazaY
              );
            }
          }
        }
      }
    }
  };

  // 北带：Z ∈ [-567, -545]
  emitGridRegion(1054.5, PLAZA_EAST_X, PLAZA_NORTH_Z, sqZ0, true);
  // 南带：Z ∈ [-515, -493]
  emitGridRegion(1054.5, PLAZA_EAST_X, sqZ1, PLAZA_SOUTH_Z, true);
  // 西轴带：X ∈ [west, 1079], Z ∈ [-545, -515]
  emitGridRegion(1054.5, sqX0, sqZ0, sqZ1, true);
  // 东戏台带：X ∈ [1109, 1134.5], Z ∈ [-545, -515]
  emitGridRegion(sqX1, PLAZA_EAST_X, sqZ0, sqZ1, false);

  // --- 3.4 南北对称花岗岩石材花坛、实木休憩坐凳与古典庭院灯柱 ---
  const planterCenters = [
    [1082.0, -556.5],
    [1106.0, -556.5],
    [1082.0, -503.5],
    [1106.0, -503.5],
  ];
  for (const [px, pz] of planterCenters) {
    if (isInYaobuProtectedRoad(px, pz, 1.5)) continue;
    const pw = 8.4;
    const pd = 4.2;
    const ph = 0.56;
    // 花坛底座与围池石壁（带外挑坐凳石压顶）
    cStoneWarm.pushBox(px, plazaY + ph * 0.5, pz, pw, ph, pd);
    cStoneLight.pushBox(px, plazaY + ph + 0.07, pz, pw + 0.36, 0.14, pd + 0.36);
    // 内凹种植土与饱满低矮常绿灌木/桂花树冠（多切面明快石膏/宫崎骏绿）
    cTimberDark.pushBox(px, plazaY + ph - 0.04, pz, pw - 0.55, 0.12, pd - 0.55);
    const bushOffsets = [
      [-2.5, 0.0, 0.85, 0.72],
      [0.0, 0.0, 1.05, 0.88],
      [2.5, 0.0, 0.85, 0.72],
    ];
    for (const [bx, bz, rad, bh] of bushOffsets) {
      cFoliage.pushCylinder(px + bx, plazaY + ph + 0.02, pz + bz, rad, rad * 0.78, bh * 0.55, 8);
      cFoliage.pushCylinder(px + bx, plazaY + ph + 0.02 + bh * 0.55, pz + bz, rad * 0.78, rad * 0.25, bh * 0.45, 8);
    }
    // 花坛中央一株丰茂庭院大桂花/榕树（对照 arcgis-04 浓郁绿荫，起冠 2.6m 不遮视线）
    cTimberDark.pushCylinder(px, plazaY + ph, pz, 0.16, 0.11, 2.55, 7);
    cFoliageDark.pushCylinder(px, plazaY + ph + 2.35, pz, 1.85, 2.15, 0.95, 9);
    cFoliage.pushCylinder(px, plazaY + ph + 3.25, pz, 2.05, 1.35, 1.05, 9);
    cFoliage.pushCylinder(px, plazaY + ph + 4.30, pz, 1.35, 0.36, 0.72, 9);
    cFoliageDark.pushCylinder(px + 1.05, plazaY + ph + 2.65, pz + 0.55, 1.15, 0.95, 0.85, 7);
    cFoliageDark.pushCylinder(px - 1.05, plazaY + ph + 2.55, pz - 0.55, 1.10, 0.90, 0.82, 7);
  }

  // 南北对称休憩坐凳（石墩腿 + 厚实深木条凳面与靠背）
  const benchSpecs = [
    { x: 1081.0, z: -547.8, yaw: 0 },
    { x: 1107.0, z: -547.8, yaw: 0 },
    { x: 1081.0, z: -512.2, yaw: Math.PI },
    { x: 1107.0, z: -512.2, yaw: Math.PI },
    { x: 1072.0, z: -556.5, yaw: 0 },
    { x: 1072.0, z: -503.5, yaw: Math.PI },
  ];
  for (const b of benchSpecs) {
    if (isInYaobuProtectedRoad(b.x, b.z, 1.2)) continue;
    const bf = makeLocalFrame(b.x, b.z, b.yaw);
    addBench(group, b.x, plazaY + 0.49, b.z, b.yaw, 2.55, '盘古广场长椅');
    // 两侧雕石凳腿
    for (const sx of [-1.05, 1.05]) {
      bf.box(cStoneLight, sx, plazaY + 0.21, 0, 0.18, 0.42, 0.54);
    }
    // 实木座板与微倾靠背
    bf.box(cTimberDark, 0, plazaY + 0.45, 0.04, 2.55, 0.08, 0.52);
    bf.box(cTimberDark, 0, plazaY + 0.78, -0.22, 2.55, 0.34, 0.08);
    for (const sx of [-1.05, 0, 1.05]) {
      bf.box(cTimberDark, sx, plazaY + 0.62, -0.20, 0.09, 0.38, 0.10);
    }
  }

  // 10 盏南北对称古典庭院灯柱（照亮盘古广场、鼓楼入口与古戏台前场）
  const lampPositions = [
    [1073.5, -546.5],
    [1094.0, -552.0],
    [1114.5, -546.5],
    [1073.5, -513.5],
    [1094.0, -508.0],
    [1114.5, -513.5],
    [1064.0, -545.5],
    [1064.0, -514.5],
    [1122.0, -552.0],
    [1122.0, -508.0],
  ];
  for (const [lx, lz] of lampPositions) {
    if (isInYaobuProtectedRoad(lx, lz, 1.2)) continue;
    pushCourtyardLamp(cStoneLight, cTimberDark, cTileDark, cLanternRed, cGold, lx, plazaY, lz);
  }

  flushCollectors(group, materialLib, [
    { name: 'PanguPlazaStoneLight', collector: cStoneLight, matKey: 'ybStoneLight', softEdges: true, edgeAngle: 30 },
    { name: 'PanguPlazaStoneWarm', collector: cStoneWarm, matKey: 'ybStoneWarm', softEdges: true, edgeAngle: 30 },
    { name: 'PanguPlazaCompassAccent', collector: cBrickAccent, matKey: 'ybGreyBrick', softEdges: true, edgeAngle: 30 },
    { name: 'PanguPlazaTimber', collector: cTimberDark, matKey: 'ybTimberDark' },
    { name: 'PanguPlazaLampTiles', collector: cTileDark, matKey: 'ybTileDark', softEdges: true },
    { name: 'PanguPlazaLanterns', collector: cLanternRed, matKey: 'ybLanternRed', edges: false },
    { name: 'PanguPlazaCompassGold', collector: cGold, matKey: 'ybGold', softEdges: true },
    { name: 'PanguPlazaFoliage', collector: cFoliage, matKey: 'ybForestMid', softEdges: true, edgeAngle: 32 },
    { name: 'PanguPlazaFoliageDark', collector: cFoliageDark, matKey: 'ybForestDark', softEdges: true, edgeAngle: 32 },
  ]);

  return group;
}

// ---------------------------------------------------------------------------
// 4. 子组三：DongDrumTowerGate（盘古广场西入口 — 20m 高侗族五重檐木鼓楼门亭）
// ---------------------------------------------------------------------------

function buildDongDrumTowerGate(datums, materialLib) {
  const group = new THREE.Group();
  group.name = 'DongDrumTowerGate';

  const cStoneLight = createCollector();
  const cStoneWarm = createCollector();
  const cTimberRed = createCollector();
  const cTimberDark = createCollector();
  const cPlaster = createCollector();
  const cTileDark = createCollector();
  const cRidgeWhite = createCollector();
  const cPlaqueBlue = createCollector();
  const cGold = createCollector();
  const cLanternRed = createCollector();

  const plazaY = datums.plazaY ?? YAOBU_DEFAULT_DATUMS.plazaY; // -2.02m
  const baseBuryY = -2.55;
  const deckH = 0.36;
  const deckY = plazaY + deckH; // -1.66m
  const frame = makeLocalFrame(DRUM_CX, DRUM_CZ, 0);

  // --- 4.1 实心花岗岩八角石基座（留宽敞东西向可穿行通道 + 东西礼仪宽踏步）---
  const baseR = 5.65;
  const angOff = Math.PI / 8; // 使东西南北四面为平边，正对西侧盘古亲水石阶与东侧盘古广场！
  const octVerts = (r) => {
    const pts = [];
    for (let i = 0; i < 8; i++) {
      const a = angOff - (i / 8) * Math.PI * 2;
      pts.push([DRUM_CX + Math.cos(a) * r, DRUM_CZ + Math.sin(a) * r]);
    }
    return pts;
  };
  cStoneWarm.pushExtrudedPolygon(octVerts(baseR + 0.24), baseBuryY, plazaY + 0.14);
  cStoneLight.pushExtrudedPolygon(octVerts(baseR), baseBuryY, deckY);

  // 东西两侧宽敞可穿行石踏步（4.2m 宽，无门槛直通穿行鼓楼底层！）
  const flatDist = baseR * Math.cos(angOff); // ~5.22m
  buildStairFlight(cStoneLight, {
    start: [DRUM_CX - flatDist - 1.15, DRUM_CZ],
    end: [DRUM_CX - flatDist + 0.04, DRUM_CZ],
    y0: plazaY,
    y1: deckY,
    width: 4.1,
    stepCount: 3,
    baseY: baseBuryY,
    cheekWidth: 0.26,
    cheekHeight: 0.14,
  });
  buildStairFlight(cStoneLight, {
    start: [DRUM_CX + flatDist + 1.15, DRUM_CZ],
    end: [DRUM_CX + flatDist - 0.04, DRUM_CZ],
    y0: plazaY,
    y1: deckY,
    width: 4.1,
    stepCount: 3,
    baseY: baseBuryY,
    cheekWidth: 0.26,
    cheekHeight: 0.14,
  });

  // --- 4.2 底层 8 根实心朱红大圆木柱廊 + 深褐穿斗横梁 + 美人靠（东西留空可自由穿行！）---
  const colR = 4.95; // 柱网半径 -> 东西平边跨度 = 2 * 4.95 * sin(22.5°) = 3.79m，净通道 > 3.2m！
  const groundClearH = 4.55;
  const eave1Y = deckY + groundClearH;

  const colCoords = [];
  for (let i = 0; i < 8; i++) {
    const a = angOff - (i / 8) * Math.PI * 2;
    const lx = Math.cos(a) * colR;
    const lz = Math.sin(a) * colR;
    colCoords.push([lx, lz, a]);

    // 八角雕花石柱础
    frame.cyl(cStoneLight, lx, deckY, lz, 0.46, 0.42, 0.18, 8);
    frame.cyl(cStoneWarm, lx, deckY + 0.18, lz, 0.38, 0.30, 0.16, 8);
    // 实心朱红大圆木柱
    frame.cyl(cTimberRed, lx, deckY + 0.32, lz, 0.27, 0.24, groundClearH - 0.24, 12);
    // 柱头穿斗木斗拱托座
    frame.box(cTimberDark, lx, eave1Y - 0.22, lz, 0.68, 0.28, 0.68, -a);
  }

  // 8 边环向深褐穿斗横梁、下挂雀替与非通道侧（南北及四斜边）美人靠木座
  for (let i = 0; i < 8; i++) {
    const j = (i + 1) % 8;
    const [x0, z0] = colCoords[i];
    const [x1, z1] = colCoords[j];
    const midX = (x0 + x1) * 0.5;
    const midZ = (z0 + z1) * 0.5;
    const isEastWestPortal = Math.abs(midZ) < 0.5 && Math.abs(midX) > 3.5;

    // 顶部双层穿斗额枋横梁
    frame.strut(cTimberDark, [x0, eave1Y - 0.24, z0], [x1, eave1Y - 0.24, z1], 0.28, 0.34);
    frame.strut(cTimberRed, [x0, eave1Y - 0.62, z0], [x1, eave1Y - 0.62, z1], 0.20, 0.22);

    // 柱梁交接处雕花雀替斜撑（仅占柱侧 0.7m，绝不压低中央穿行净空）
    const dx = x1 - x0;
    const dz = z1 - z0;
    frame.strut(cTimberDark, [x0, eave1Y - 1.15, z0], [x0 + dx * 0.22, eave1Y - 0.55, z0 + dz * 0.22], 0.14, 0.16);
    frame.strut(cTimberDark, [x1, eave1Y - 1.15, z1], [x1 - dx * 0.22, eave1Y - 0.55, z1 - dz * 0.22], 0.14, 0.16);

    // 非东西通道的 6 条边设传统侗族鼓楼木靠凳（美人靠），既围合空间又供游人歇脚
    if (!isEastWestPortal) {
      const edgeLen = Math.hypot(dx, dz);
      const edgeYaw = Math.atan2(-dz, dx);
      frame.box(cTimberDark, midX, deckY + 0.44, midZ, edgeLen - 0.58, 0.10, 0.48, edgeYaw);
      frame.box(cTimberRed, midX, deckY + 0.92, midZ, edgeLen - 0.58, 0.09, 0.12, edgeYaw);
      // 竖直栏杆立柱
      for (const f of [-0.32, 0, 0.32]) {
        frame.box(cTimberDark, midX + dx * f, deckY + 0.22, midZ + dz * f, 0.12, 0.44, 0.42, edgeYaw);
        frame.box(cTimberRed, midX + dx * f, deckY + 0.68, midZ + dz * f, 0.08, 0.48, 0.08, edgeYaw);
      }
    }
  }

  // 底层东西主轴穿斗抬梁 + 100% 实心八角叠级藻井吊顶（第一人称仰视零透空！）
  const caissonY0 = eave1Y - 0.36;
  // 外圈实心八角深木天花环 (R: 5.35 -> 3.60)
  pushOctagonalRingSlab(cTimberDark, DRUM_CX, DRUM_CZ, 5.35, 3.60, caissonY0, caissonY0 + 0.30, angOff);
  // 中圈抬升朱红叠级藻井框 (R: 3.72 -> 2.15)
  pushOctagonalRingSlab(cTimberRed, DRUM_CX, DRUM_CZ, 3.72, 2.15, caissonY0 + 0.24, caissonY0 + 0.54, angOff);
  // 内圈高挑八角明快藻井顶盖（全实心封口！）
  pushOctagonalRingSlab(cPlaster, DRUM_CX, DRUM_CZ, 2.28, 0.0, caissonY0 + 0.48, caissonY0 + 0.80, angOff);
  // 8 道放射金边穿斗藻井肋梁 + 中央悬雕金色莲花藻井顶心
  for (let i = 0; i < 8; i++) {
    const a = angOff - (i / 8) * Math.PI * 2;
    frame.strut(
      cTimberDark,
      [Math.cos(a) * 4.85, caissonY0 + 0.02, Math.sin(a) * 4.85],
      [Math.cos(a) * 2.10, caissonY0 + 0.44, Math.sin(a) * 2.10],
      0.16,
      0.20
    );
  }
  frame.cyl(cGold, 0, caissonY0 + 0.34, 0, 0.72, 0.96, 0.16, 8);
  frame.cyl(cGold, 0, caissonY0 + 0.22, 0, 0.18, 0.52, 0.14, 8);

  // 鼓楼西入口上方纯 3D 黛蓝金匾（「盘古广场 / 鼓楼门亭」立体匾额，呼应真·窑埠古镇色系）
  pushSculptedPlaque3D(cPlaqueBlue, cGold, frame, -flatDist + 0.35, eave1Y - 0.38, 0, 2.75, 0.78, 0.16, -1, 4);

  // --- 4.3 五层密檐八角实心翘角青瓦重檐（总高精准 20.0m -> 顶标高 plazaY + 20.0m = +17.98m）---
  const drumTiers = [
    { eaveY: deckY + 4.45, coreR: 4.35, coreH: 2.35, roofW: 13.4, topW: 8.2, roofH: 2.05, lift: 0.72 },
    { eaveY: deckY + 7.10, coreR: 3.55, coreH: 2.15, roofW: 11.2, topW: 6.6, roofH: 1.85, lift: 0.64 },
    { eaveY: deckY + 9.55, coreR: 2.80, coreH: 1.95, roofW: 9.0, topW: 5.0, roofH: 1.70, lift: 0.56 },
    { eaveY: deckY + 11.80, coreR: 2.10, coreH: 1.80, roofW: 7.0, topW: 3.4, roofH: 1.60, lift: 0.50 },
    { eaveY: deckY + 13.95, coreR: 1.48, coreH: 1.45, roofW: 5.2, topW: 0.0, roofH: 2.55, lift: 0.46 },
  ];

  for (let i = 0; i < drumTiers.length; i++) {
    const dt = drumTiers[i];
    // 实心封闭八角核心楼身（深褐木构 + 暖米壁板 + 朱红檐廊柱饰，绝不透空）
    const bodyBot = i === 0 ? caissonY0 + 0.52 : drumTiers[i - 1].eaveY + 1.1;
    const bodyTop = dt.eaveY + 0.65;
    if (bodyTop > bodyBot + 0.1) {
      cTimberDark.pushExtrudedPolygon(octVerts(dt.coreR), bodyBot, bodyTop);
      // 8 根角柱装饰 + 朱红窗带腰线
      for (let s = 0; s < 8; s++) {
        const a = angOff - (s / 8) * Math.PI * 2;
        frame.cyl(cTimberRed, Math.cos(a) * (dt.coreR + 0.04), bodyBot, Math.sin(a) * (dt.coreR + 0.04), 0.14, 0.13, bodyTop - bodyBot, 8);
      }
      cPlaster.pushExtrudedPolygon(octVerts(dt.coreR + 0.02), bodyBot + 0.35, bodyTop - 0.35);
      // 檐下穿斗环梁
      cTimberRed.pushExtrudedPolygon(octVerts(dt.coreR + 0.22), dt.eaveY - 0.24, dt.eaveY + 0.04);
    }

    // 八角实心双面翘角青瓦重檐（sides=8，自动配亮白八条戗脊）
    pushSolidUpturnedRoof(
      cTileDark,
      DRUM_CX,
      DRUM_CZ,
      dt.roofW,
      dt.roofW,
      dt.eaveY,
      dt.topW,
      dt.topW,
      dt.roofH,
      0,
      {
        sides: 8,
        cornerLift: dt.lift,
        cornerFlare: 0.34,
        thickness: 0.22,
        curveSteps: 3,
        edgeSubdiv: 3,
        ridgeCollector: cRidgeWhite,
        ridgeSize: i === 4 ? 0.14 : 0.16,
      }
    );

    // 底层与二层八角檐角悬挂朱红宫灯
    if (i === 0 || i === 1) {
      const lr = dt.roofW * 0.485;
      for (let s = 0; s < 8; s++) {
        const a = angOff - (s / 8) * Math.PI * 2;
        pushPalaceLantern(
          cLanternRed,
          cGold,
          cTimberDark,
          DRUM_CX + Math.cos(a) * lr,
          dt.eaveY + dt.lift * 0.55,
          DRUM_CZ + Math.sin(a) * lr,
          i === 0 ? 0.95 : 0.78
        );
      }
    }
  }

  // 顶部金色宝葫芦刹顶（由第 5 层攒尖顶平滑升至精确总高 plazaY + 20.0m！）
  const topTier = drumTiers[4];
  const spireBaseY = topTier.eaveY + topTier.roofH + 0.18; // deckY + 16.68 = plazaY + 17.04m
  const targetTipY = plazaY + 20.0; // +17.98m world -> 精确 20.0m 高！
  const spireH = Math.max(2.2, targetTipY - spireBaseY);

  // 莲花基座 -> 下宝葫芦腹 -> 细束腰 -> 上宝葫芦珠 -> 冲天宝刹尖
  cGold.pushCylinder(DRUM_CX, spireBaseY, DRUM_CZ, 0.52, 0.32, spireH * 0.14, 12);
  cGold.pushCylinder(DRUM_CX, spireBaseY + spireH * 0.14, DRUM_CZ, 0.32, 0.48, spireH * 0.14, 12);
  cGold.pushCylinder(DRUM_CX, spireBaseY + spireH * 0.28, DRUM_CZ, 0.48, 0.20, spireH * 0.14, 12);
  cGold.pushCylinder(DRUM_CX, spireBaseY + spireH * 0.42, DRUM_CZ, 0.20, 0.34, spireH * 0.12, 12);
  cGold.pushCylinder(DRUM_CX, spireBaseY + spireH * 0.54, DRUM_CZ, 0.34, 0.14, spireH * 0.12, 12);
  cGold.pushCylinder(DRUM_CX, spireBaseY + spireH * 0.66, DRUM_CZ, 0.14, 0.025, spireH * 0.34, 10);

  flushCollectors(group, materialLib, [
    { name: 'DongDrumStoneLight', collector: cStoneLight, matKey: 'ybStoneLight' },
    { name: 'DongDrumStoneWarm', collector: cStoneWarm, matKey: 'ybStoneWarm' },
    { name: 'DongDrumTimberRed', collector: cTimberRed, matKey: 'ybTimberRed' },
    { name: 'DongDrumTimberDark', collector: cTimberDark, matKey: 'ybTimberDark' },
    { name: 'DongDrumWallCream', collector: cPlaster, matKey: 'ybWallCream' },
    { name: 'DongDrumTileRoofs', collector: cTileDark, matKey: 'ybTileDark', softEdges: true, edgeAngle: 28 },
    { name: 'DongDrumWhiteRidges', collector: cRidgeWhite, matKey: 'ybRidgeWhite', softEdges: true },
    { name: 'DongDrumPlaqueBlue', collector: cPlaqueBlue, matKey: 'ybPlaqueBlue' },
    { name: 'DongDrumGoldFinial', collector: cGold, matKey: 'ybGold', softEdges: true },
    { name: 'DongDrumRedLanterns', collector: cLanternRed, matKey: 'ybLanternRed', edges: false },
  ]);

  return group;
}

// ---------------------------------------------------------------------------
// 5. 子组四：YaobuAncientStageAndStele（广场东侧传统古戏台 + 西北角耐候锈红钢板景观碑）
// ---------------------------------------------------------------------------

function buildYaobuAncientStageAndStele(datums, materialLib) {
  const group = new THREE.Group();
  group.name = 'YaobuAncientStageAndStele';

  const cStoneLight = createCollector();
  const cStoneWarm = createCollector();
  const cGreyBrick = createCollector();
  const cTimberRed = createCollector();
  const cTimberDark = createCollector();
  const cPlaster = createCollector();
  const cTileDark = createCollector();
  const cRidgeWhite = createCollector();
  const cPlaqueBlue = createCollector();
  const cGold = createCollector();
  const cLanternRed = createCollector();
  const cCorten = createCollector();

  const plazaY = datums.plazaY ?? YAOBU_DEFAULT_DATUMS.plazaY; // -2.02m
  const baseBuryY = -2.60;

  // =========================================================================
  // 5A. 传统古戏台（(1122.0, -530.0)，面朝西侧盘古广场 -X）
  // =========================================================================
  {
    const sf = makeLocalFrame(STAGE_CX, STAGE_CZ, 0);
    const stageD = 11.0; // 东西进深（局部 X）
    const stageW = 16.0; // 南北宽幅（局部 Z）
    const stageH = 1.35; // 台基净高 +1.35m
    const stageY = plazaY + stageH; // -0.67m
    const hD = stageD * 0.5; // 5.5m
    const hW = stageW * 0.5; // 8.0m

    // 1) 16m × 11m 实心青石戏台基（须弥座式青砖/青石束腰 + 浅石压顶 + 暖石戏台面，深埋 -2.60m）
    sf.box(cStoneWarm, 0, (baseBuryY + plazaY + 0.24) * 0.5, 0, stageD + 0.42, plazaY + 0.24 - baseBuryY, stageW + 0.42);
    sf.box(cGreyBrick, 0, plazaY + 0.24 + (stageH - 0.44) * 0.5, 0, stageD - 0.12, stageH - 0.44, stageW - 0.12);
    // 台基西正立面雕石框格装饰（增加建筑质感）
    for (let i = -2; i <= 2; i++) {
      sf.box(cStoneWarm, -hD + 0.02, plazaY + 0.70, i * 2.85, 0.18, 0.62, 2.25);
    }
    // 顶部宽厚花岗岩台面压顶
    sf.box(cStoneLight, 0, stageY - 0.10, 0, stageD + 0.28, 0.20, stageW + 0.28);

    // 前后实心石踏步：西侧正面宽大礼仪踏步 + 东侧后台进出石踏步
    buildStairFlight(cStoneLight, {
      start: [STAGE_CX - hD - 2.35, STAGE_CZ],
      end: [STAGE_CX - hD - 0.05, STAGE_CZ],
      y0: plazaY,
      y1: stageY,
      width: 4.4,
      stepCount: 8,
      baseY: baseBuryY,
      cheekWidth: 0.34,
      cheekHeight: 0.24,
    });
    buildStairFlight(cStoneLight, {
      start: [STAGE_CX + hD + 2.15, STAGE_CZ],
      end: [STAGE_CX + hD + 0.05, STAGE_CZ],
      y0: plazaY,
      y1: stageY,
      width: 3.2,
      stepCount: 8,
      baseY: baseBuryY,
      cheekWidth: 0.30,
      cheekHeight: 0.22,
    });

    // 戏台三面（南、北及西正面踏步两侧）传统莲花望柱矮石栏杆
    pushLotusBalustrade(
      cStoneLight,
      [
        [STAGE_CX - hD + 0.20, STAGE_CZ - hW + 0.22],
        [STAGE_CX - hD + 0.20, STAGE_CZ - 2.55],
      ],
      stageY,
      { height: 0.76, postSpacing: 2.4, postWidth: 0.20, finialCollector: cStoneWarm }
    );
    pushLotusBalustrade(
      cStoneLight,
      [
        [STAGE_CX - hD + 0.20, STAGE_CZ + 2.55],
        [STAGE_CX - hD + 0.20, STAGE_CZ + hW - 0.22],
      ],
      stageY,
      { height: 0.76, postSpacing: 2.4, postWidth: 0.20, finialCollector: cStoneWarm }
    );
    pushLotusBalustrade(
      cStoneLight,
      [
        [STAGE_CX - hD + 0.20, STAGE_CZ - hW + 0.22],
        [STAGE_CX + 1.0, STAGE_CZ - hW + 0.22],
      ],
      stageY,
      { height: 0.76, postSpacing: 2.2, postWidth: 0.20, skipStartPost: true, finialCollector: cStoneWarm }
    );
    pushLotusBalustrade(
      cStoneLight,
      [
        [STAGE_CX - hD + 0.20, STAGE_CZ + hW - 0.22],
        [STAGE_CX + 1.0, STAGE_CZ + hW - 0.22],
      ],
      stageY,
      { height: 0.76, postSpacing: 2.2, postWidth: 0.20, skipStartPost: true, finialCollector: cStoneWarm }
    );

    // 2) 4 根朱红立柱（框出宽阔通透的前台表演镜框空间）+ 檐枋与 3D 挂落花罩
    const colH = 5.15;
    const eave1Y = stageY + colH;
    const stagePillars = [
      [-4.45, -6.15],
      [-4.45, 6.15],
      [0.85, -6.15],
      [0.85, 6.15],
    ];
    for (const [px, pz] of stagePillars) {
      sf.cyl(cStoneLight, px, stageY, pz, 0.42, 0.36, 0.24, 8);
      sf.cyl(cTimberRed, px, stageY + 0.22, pz, 0.26, 0.23, colH - 0.22, 12);
      // 柱头斗拱块
      sf.box(cTimberDark, px, eave1Y - 0.24, pz, 0.74, 0.28, 0.74);
      sf.box(cTimberRed, px, eave1Y - 0.08, pz, 0.88, 0.16, 0.88);
    }

    // 前台镜框大梁、雕花挂落横楣与左右边梁
    sf.box(cTimberDark, -4.45, eave1Y - 0.34, 0, 0.36, 0.44, 12.8);
    sf.box(cTimberRed, -4.45, eave1Y - 0.82, 0, 0.22, 0.38, 11.8);
    // 挂落镂空雕花竖牙子
    for (let kz = -5.4; kz <= 5.4; kz += 0.9) {
      sf.box(cGold, -4.45, eave1Y - 0.96, kz, 0.12, 0.28, 0.10);
    }
    for (const sz of [-1, 1]) {
      sf.box(cTimberDark, -1.80, eave1Y - 0.34, sz * 6.15, 5.8, 0.40, 0.34);
      sf.box(cTimberRed, -1.80, eave1Y - 0.72, sz * 6.15, 5.4, 0.24, 0.20);
    }
    // 戏台正面黛蓝金匾框（「古戏台」立体 3D 匾）
    pushSculptedPlaque3D(cPlaqueBlue, cGold, sf, -4.64, eave1Y - 0.42, 0, 3.2, 0.88, 0.18, -1, 3);

    // 3) 后方实心彩绘木格隔扇屏风墙 + 全封闭后堂后台（lx ∈ [+0.85, +4.95], lz ∈ [-6.45, +6.45]，零单面透空！）
    const backX0 = 0.85;
    const backX1 = 4.95;
    const backCX = (backX0 + backX1) * 0.5;
    const backD = backX1 - backX0; // 4.10m 实心厚重后堂后台
    const backW = 12.9;

    // 后台全封闭主实心建筑体（底段青砖踢脚 + 暖米墙体 + 深木柱框）
    sf.box(cGreyBrick, backCX, stageY + 0.55, 0, backD, 1.10, backW);
    sf.box(cPlaster, backCX, stageY + 1.10 + (colH - 1.10) * 0.5, 0, backD - 0.08, colH - 1.10, backW - 0.08);
    // 后台四角深木柱
    for (const bx of [backX0 + 0.12, backX1 - 0.12]) {
      for (const bz of [-backW * 0.48, backW * 0.48]) {
        sf.box(cTimberDark, bx, stageY + colH * 0.5, bz, 0.32, colH, 0.32);
      }
    }
    // 后台东背立面实心仿古后门框与对称格栅窗
    sf.box(cTimberDark, backX1 + 0.04, stageY + 1.45, 0, 0.24, 2.90, 2.45);
    sf.box(cTimberRed, backX1 + 0.08, stageY + 1.40, 0, 0.16, 2.60, 2.05);
    for (const sz of [-4.1, 4.1]) {
      pushLatticeWindowWall(cTimberDark, cTimberRed, sf, backX1, stageY + 1.4, stageY + 3.7, sz, 2.4, 'x', 1, 3);
    }
    // 后台南北山墙格栅高窗
    for (const sz of [-1, 1]) {
      pushLatticeWindowWall(cTimberDark, cTimberRed, sf, backCX, stageY + 1.8, stageY + 3.9, sz * (backW * 0.5), 2.5, 'z', sz, 3);
    }

    // 面向前台的华丽实心彩绘木格隔扇屏风墙（中央 6 扇金边格扇屏风 + 左右「出将 / 入相」立体门楼框）
    const screenX = backX0 - 0.02;
    // 中央主屏风深木框 + 朱红格栅隔扇 + 立体金色祥云中央圆徽
    sf.box(cTimberDark, screenX - 0.12, stageY + colH * 0.48, 0, 0.24, colH - 0.2, 6.2);
    pushLatticeWindowWall(cTimberDark, cTimberRed, sf, screenX - 0.22, stageY + 1.05, stageY + 4.35, 0, 5.7, 'x', -1, 6);
    // 屏风中央纯 3D 金色双环吉庆徽章
    sf.box(cTimberRed, screenX - 0.26, stageY + 2.75, 0, 0.12, 1.85, 2.65);
    sf.box(cGold, screenX - 0.32, stageY + 2.75, 0, 0.10, 1.55, 2.35);
    sf.box(cTimberRed, screenX - 0.36, stageY + 2.75, 0, 0.08, 1.28, 2.05);
    sf.box(cGold, screenX - 0.40, stageY + 2.75, 0, 0.08, 0.68, 0.68);

    // 两侧「出将 / 入相」门洞实心凹框（全封闭暗木背景板，绝不透空！）
    for (const sz of [-1, 1]) {
      const doorZ = sz * 4.45;
      sf.box(cTimberDark, screenX - 0.14, stageY + 1.60, doorZ, 0.28, 3.20, 1.95);
      sf.box(cTimberRed, screenX - 0.26, stageY + 1.55, doorZ, 0.14, 2.95, 1.62);
      // 门眉黛蓝小金匾（「出将」/「入相」2 字立体金匾）
      pushSculptedPlaque3D(cPlaqueBlue, cGold, sf, screenX - 0.18, stageY + 3.58, doorZ, 1.75, 0.56, 0.14, -1, 2);
    }

    // 4) 戏台开放区实心藻井吊顶（玩家登台抬头 100% 实心封闭零透空！）
    sf.box(cTimberDark, 0.25, eave1Y - 0.10, 0, 9.8, 0.28, 13.0);
    // 前台中央下凹回纹朱红藻井框
    sf.box(cTimberRed, -1.80, eave1Y - 0.28, 0, 4.4, 0.18, 8.6);
    sf.box(cPlaster, -1.80, eave1Y - 0.24, 0, 3.5, 0.16, 7.6);
    for (let gz = -3.0; gz <= 3.0; gz += 1.5) {
      sf.box(cTimberDark, -1.80, eave1Y - 0.32, gz, 3.8, 0.12, 0.14);
    }
    sf.box(cGold, -1.80, eave1Y - 0.34, 0, 0.92, 0.12, 0.92);

    // 5) 双层实心歇山飞檐青瓦屋顶（下层重檐大飞檐 + 采光彩画腰楼 + 上层歇山大屋顶 + 亮白正脊）
    const roofCX = STAGE_CX + 0.25;
    // 下层重檐
    pushSolidUpturnedRoof(
      cTileDark,
      roofCX,
      STAGE_CZ,
      13.6,
      18.6,
      eave1Y - 0.04,
      8.4,
      12.4,
      1.95,
      0,
      {
        sides: 4,
        cornerLift: 0.66,
        cornerFlare: 0.36,
        thickness: 0.24,
        curveSteps: 3,
        edgeSubdiv: 4,
        ridgeCollector: cRidgeWhite,
        ridgeSize: 0.18,
      }
    );

    // 上层歇山腰楼（实心木格窗楼体，撑起二层飞檐）
    const upperY0 = eave1Y + 1.75;
    const upperH = 1.65;
    const upperY1 = upperY0 + upperH;
    sf.box(cTimberDark, 0.25, upperY0 + upperH * 0.5, 0, 7.8, upperH, 11.6);
    sf.box(cPlaster, 0.25, upperY0 + upperH * 0.5, 0, 7.6, upperH - 0.32, 11.4);
    for (const sx of [-1, 1]) {
      pushLatticeWindowWall(cTimberDark, cTimberRed, sf, 0.25 + sx * 3.9, upperY0 + 0.22, upperY1 - 0.24, 0, 10.6, 'x', sx, 6);
    }
    for (const sz of [-1, 1]) {
      pushLatticeWindowWall(cTimberDark, cTimberRed, sf, 0.25, upperY0 + 0.22, upperY1 - 0.24, sz * 5.8, 6.8, 'z', sz, 4);
    }

    // 上层歇山飞檐大屋顶（下坡四面翘角 + 顶层实心双坡歇山山花屋脊，呈现纯正古戏台歇山剪影！）
    pushSolidUpturnedRoof(
      cTileDark,
      roofCX,
      STAGE_CZ,
      11.2,
      15.6,
      upperY1 - 0.06,
      5.4,
      9.4,
      1.55,
      0,
      {
        sides: 4,
        cornerLift: 0.72,
        cornerFlare: 0.38,
        thickness: 0.24,
        curveSteps: 3,
        edgeSubdiv: 4,
        ridgeCollector: cRidgeWhite,
        ridgeSize: 0.17,
      }
    );
    // 歇山上部实心双坡顶（ridgeAxis='z' 沿戏台宽幅南北走向）+ 闭合暖米山花
    const gableEaveY = upperY1 + 1.42;
    pushSolidGableRoof(cTileDark, roofCX, STAGE_CZ, 5.8, 9.6, gableEaveY, 1.65, 0, {
      ridgeAxis: 'z',
      overhangX: 0.45,
      overhangZ: 0.55,
      thickness: 0.22,
      fillGable: true,
      gableCollector: cPlaster,
      ridgeCollector: cRidgeWhite,
      ridgeHeight: 0.34,
      ridgeWidth: 0.32,
    });
    // 正脊两端金色翘尾螭吻 + 中央金色宝珠
    const ridgeTopY = gableEaveY + 1.65 + 0.22 + 0.34;
    for (const sz of [-1, 1]) {
      sf.box(cGold, 0.25, ridgeTopY + 0.24, sz * 5.15, 0.28, 0.62, 0.38);
    }
    sf.cyl(cGold, 0.25, ridgeTopY + 0.04, 0, 0.24, 0.06, 0.65, 8);

    // 6) 戏台前檐与四角高挂喜庆大红宫灯
    for (const lz of [-4.6, -1.8, 1.8, 4.6]) {
      pushPalaceLantern(cLanternRed, cGold, cTimberDark, STAGE_CX - 4.75, eave1Y - 0.28, STAGE_CZ + lz, 1.05);
    }
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        pushPalaceLantern(
          cLanternRed,
          cGold,
          cTimberDark,
          roofCX + sx * 6.55,
          eave1Y + 0.42,
          STAGE_CZ + sz * 9.05,
          0.95
        );
      }
    }
  }

  // =========================================================================
  // 5B. 西北角耐候锈红钢板「窑埠古镇」景观碑（(1057.7, -562.0)，零照片贴图！）
  // =========================================================================
  {
    const stf = makeLocalFrame(STELE_CX, STELE_CZ, STELE_YAW);

    // 1) 实心阶梯花岗岩景观基座（深埋 -2.60m，与盘古广场西北角自然衔接）
    const baseTop = plazaY + 0.62;
    stf.box(cGreyBrick, 0, (baseBuryY + plazaY + 0.28) * 0.5, 0, 1.72, plazaY + 0.28 - baseBuryY, 5.20);
    stf.box(cStoneWarm, 0, plazaY + 0.42, 0, 1.46, 0.30, 4.72);
    stf.box(cStoneLight, 0, baseTop + 0.06, 0, 1.54, 0.12, 4.84);

    // 2) 现代文创风实心厚耐候锈红钢板主碑体（ybCortenRust，高 6.4m × 宽 3.4m × 厚 0.48m）
    // 采用不对称双拼立体钢板 + 真三维镂空景窗框（实心四边围框，零平面贴图！）
    const steleY0 = baseTop + 0.12;
    const mainH = 6.35;
    // 主竖板（南侧实心宽幅主碑面，承托竖排立体金字浮雕）
    stf.box(cCorten, 0, steleY0 + mainH * 0.5, 0.52, 0.48, mainH, 2.18);
    // 副竖板（北侧错落文创钢板，与主碑间形成 3D 镂空透景长缝窗！）
    const subH = 5.45;
    stf.box(cCorten, 0.08, steleY0 + subH * 0.5, -1.28, 0.40, subH, 0.72);
    // 顶部与底部实心钢连梁（将主副钢板合围成真三维镂空长窗 Aperture）
    stf.box(cCorten, 0.04, steleY0 + 0.32, -0.74, 0.42, 0.64, 0.42);
    stf.box(cCorten, 0.04, steleY0 + subH - 0.32, -0.74, 0.42, 0.64, 0.42);
    // 镂空窗内两道精致斜向耐候钢文创格栅肋
    stf.box(cCorten, 0.04, steleY0 + 2.15, -0.74, 0.22, 0.14, 0.42);
    stf.box(cCorten, 0.04, steleY0 + 3.45, -0.74, 0.22, 0.14, 0.42);

    // 主碑顶部折角雕塑檐饰与侧向垂直加强钢肋
    stf.box(cCorten, 0, steleY0 + mainH + 0.16, 0.22, 0.58, 0.32, 2.86);
    stf.box(cCorten, -0.26, steleY0 + mainH * 0.5, 1.56, 0.14, mainH, 0.14);
    stf.box(cCorten, 0.26, steleY0 + mainH * 0.5, 1.56, 0.14, mainH, 0.14);

    // 3) 东西双面纯 3D 立体金色装饰框与竖排「窑埠古镇」几何浮雕印记（零照片贴图！）
    for (const fx of [-1, 1]) {
      const faceX = fx * 0.27;
      // 立体金色竖向回纹框
      stf.box(cGold, faceX, steleY0 + 3.45, 0.52, 0.08, 4.45, 0.09); // 中轴金线微饰（被外框包围）
      // 外框四边
      stf.box(cGold, faceX + fx * 0.02, steleY0 + 5.62, 0.52, 0.09, 0.11, 1.44);
      stf.box(cGold, faceX + fx * 0.02, steleY0 + 1.28, 0.52, 0.09, 0.11, 1.44);
      stf.box(cGold, faceX + fx * 0.02, steleY0 + 3.45, -0.16, 0.09, 4.45, 0.10);
      stf.box(cGold, faceX + fx * 0.02, steleY0 + 3.45, 1.20, 0.09, 4.45, 0.10);

      // 4 枚竖排立体金色几何文字印章浮雕（清晰表达「窑·埠·古·镇」四字竖碑构图）
      const glyphYs = [4.95, 3.95, 2.95, 1.95];
      for (let g = 0; g < glyphYs.length; g++) {
        const gy = steleY0 + glyphYs[g];
        const gx = faceX + fx * 0.035;
        // 实体几何笔画组合
        stf.box(cGold, gx, gy + 0.28, 0.52, 0.09, 0.10, 0.78);
        stf.box(cGold, gx, gy - 0.28, 0.52, 0.09, 0.10, 0.78);
        stf.box(cGold, gx, gy, 0.52, 0.09, 0.64, 0.10);
        if (g % 2 === 0) {
          stf.box(cGold, gx, gy, 0.22, 0.09, 0.56, 0.09);
          stf.box(cGold, gx, gy, 0.82, 0.09, 0.56, 0.09);
        } else {
          stf.box(cGold, gx, gy, 0.52, 0.09, 0.09, 0.68);
          stf.box(cGold, gx, gy, 0.22, 0.09, 0.58, 0.085);
          stf.box(cGold, gx, gy, 0.82, 0.09, 0.58, 0.085);
        }
      }

      // 下方朱红方形印章落款块（纯 3D 凸块）
      stf.box(cLanternRed, faceX + fx * 0.03, steleY0 + 0.74, -0.02, 0.08, 0.34, 0.34);
      stf.box(cGold, faceX + fx * 0.06, steleY0 + 0.74, -0.02, 0.04, 0.20, 0.20);
    }

    // 4) 碑座南北两侧小型景观射灯石柱
    for (const sz of [-2.15, 2.15]) {
      stf.box(cStoneLight, -0.25, baseTop + 0.28, sz, 0.34, 0.56, 0.34);
      stf.box(cGold, -0.25, baseTop + 0.59, sz, 0.26, 0.08, 0.26);
    }
  }

  flushCollectors(group, materialLib, [
    { name: 'StageAndSteleStoneLight', collector: cStoneLight, matKey: 'ybStoneLight' },
    { name: 'StageAndSteleStoneWarm', collector: cStoneWarm, matKey: 'ybStoneWarm' },
    { name: 'StageAndSteleGreyBrick', collector: cGreyBrick, matKey: 'ybGreyBrick' },
    { name: 'StageAndSteleTimberRed', collector: cTimberRed, matKey: 'ybTimberRed' },
    { name: 'StageAndSteleTimberDark', collector: cTimberDark, matKey: 'ybTimberDark' },
    { name: 'StageAndSteleWallCream', collector: cPlaster, matKey: 'ybWallCream' },
    { name: 'StageTileRoofs', collector: cTileDark, matKey: 'ybTileDark', softEdges: true, edgeAngle: 28 },
    { name: 'StageWhiteRidges', collector: cRidgeWhite, matKey: 'ybRidgeWhite', softEdges: true },
    { name: 'StagePlaqueBlue', collector: cPlaqueBlue, matKey: 'ybPlaqueBlue' },
    { name: 'StageAndSteleGold', collector: cGold, matKey: 'ybGold', softEdges: true },
    { name: 'StageRedLanterns', collector: cLanternRed, matKey: 'ybLanternRed', edges: false },
    { name: 'YaobuCortenStele', collector: cCorten, matKey: 'ybCortenRust' },
  ]);

  return group;
}

// ---------------------------------------------------------------------------
// 6. 模块主入口导出
// ---------------------------------------------------------------------------

/**
 * 构建阶段 4.3「窑埠古镇」蟠龙门楼与盘古文化广场全套精雕地标组。
 * @param {object} [datums] resolveYaobuDatums(mapCtx) 返回的共享基准标高字典
 * @param {object} [mapCtx] createMapContext 返回值
 * @param {object} materialLib ClayToonMaterialLibrary 实例
 * @returns {THREE.Group} PanlongGateAndPanguPlazaGroup
 */
export function createPanlongGateAndPanguPlaza(datums, mapCtx, materialLib) {
  const resolvedDatums = datums || resolveYaobuDatums(mapCtx);

  const root = new THREE.Group();
  root.name = 'PanlongGateAndPanguPlazaGroup';

  const panlongGatehouse = buildPanlongGatehouse(resolvedDatums, materialLib);
  const panguCulturalPlaza = buildPanguCulturalPlaza(resolvedDatums, materialLib);
  const dongDrumTowerGate = buildDongDrumTowerGate(resolvedDatums, materialLib);
  const yaobuAncientStageAndStele = buildYaobuAncientStageAndStele(resolvedDatums, materialLib);

  root.add(panlongGatehouse);
  root.add(panguCulturalPlaza);
  root.add(dongDrumTowerGate);
  root.add(yaobuAncientStageAndStele);

  return root;
}
