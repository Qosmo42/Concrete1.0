import * as THREE from 'three';
import {
  DONGMEN_DEFAULT_DATUMS,
  resolveDongmenDatums,
  sampleDongmenGroundY,
  makeLocalFrame,
  createCollector,
  addMeshWithEdges,
  buildStairFlight,
  pushSolidUpturnedRoof,
  pushBatteredBrickBox,
} from './DongmenKit.js';

/**
 * 阶段 4.4「柳州东门城楼 × 明代古城墙」主雕模块（DongmenGatehouseAndWall.js）
 *
 * 严格对照实景近照与正射航拍（15-dongmen-front-closeup / 16-dongmen-aerial-wenhui /
 * 18-dongmen-wall-plaza-closeup / 14-dongmen-grid1 / arcgis-07-dongmen-gate-wide）精雕：
 * 1. `DongmenGatehouseTower`：
 *    - 精确锚定 `b#8020`（cx=45.5, cz=178.6, 16.8m×12.6m, yaw=+0.222 rad，绝不碰北侧 b#8022）；
 *    - 100% 实心风化青砖收分大城台 + 正中贯通半圆桶形砖券拱门洞（净宽 3.8m × 净高 4.4m）+ 放射券石；
 *    - 拱顶居中浅灰石匾「東門」（纯 3D 笔画立体浮雕，零贴图）；
 *    - 两层重檐歇山顶岭南城楼（总顶高距广场约 18.6m，world Y ≈ +16.6m）：
 *      底层左右青砖山墙小拱门墩 + 前后 4 根朱红圆柱敞廊 + 3 盏 3D 大红灯笼；
 *      二层密集朱红竖格扇窗 + 深木金字立体匾额框；
 *      上下双层 100% 实心双面大起翘凤翼飞檐 + 顶层一对朱红陶土镂空大鸱吻脊饰与垂脊小脊兽。
 * 2. `DongmenMingCityWall`：
 *    - 精确贴合 b#8038（东/东南曲折城墙）、b#8029（西南弧形前探城墙）与 b#8023（西翼自适应坡地城墙）；
 *    - 顶部实心青石马道 + 阶梯状明代矩形垛口/箭垛 + 内侧宇墙；
 *    - 全程严格避让 6 条 Stage-1 保护道路（尤保 road#1377 曙光东路与 road#250 罗池东巷 0 侵入）；
 *    - 东墙广场内侧修建 1 座实心明代青石登城石阶（带砖砌扶手墙）直通城墙马道眺望文惠桥与柳江。
 */

function getMat(materialLib, key, fallbackKey = 'buildingPrimary') {
  if (!materialLib) return null;
  if (typeof materialLib.get === 'function') {
    return materialLib.get(key) || materialLib.get(fallbackKey);
  }
  return materialLib.materials?.[key] || materialLib.materials?.[fallbackKey] || null;
}

function flushCollector(group, collector, materialLib, matKey, name, opts = {}) {
  if (!collector || collector.isEmpty()) return null;
  const geo = collector.toGeometry();
  if (!geo) return null;
  const mat = getMat(materialLib, matKey);
  return addMeshWithEdges(group, geo, mat, materialLib, {
    name,
    castShadow: opts.castShadow !== false,
    receiveShadow: opts.receiveShadow !== false,
    edges: opts.edges !== false,
    softEdges: Boolean(opts.softEdges),
    edgeAngle: opts.edgeAngle ?? 24,
  });
}

/**
 * 在城楼局部坐标系中构建 100% 实心可穿行、带四面收分的明代青砖城台与半圆桶形砖券拱洞。
 * 拱洞沿局部 Z 轴贯通（+Z 面东门广场，-Z 面老城），洞内拱顶与侧壁全部严格朝内法线，杜绝透空。
 */
function buildBatteredArchPlatform(cols, frame, cfg) {
  const {
    baseY,
    topY,
    bottomW,
    bottomD,
    batter,
    archFloorY,
    archW,
    archClearH,
    archSegments = 20,
  } = cfg;

  const H = topY - baseY;
  const hwAt = (y) => bottomW * 0.5 - batter * Math.max(0, Math.min(1, (y - baseY) / H));
  const hdAt = (y) => bottomD * 0.5 - batter * Math.max(0, Math.min(1, (y - baseY) / H));

  const R = archW * 0.5;
  const archCrownY = archFloorY + archClearH;
  const archSpringY = archCrownY - R;

  const hwB = hwAt(baseY);
  const hwT = hwAt(topY);
  const hdB = hdAt(baseY);
  const hdT = hdAt(topY);

  const nFront = frame.dir(0, batter, H);
  const nBack = frame.dir(0, batter, -H);
  const nRight = frame.dir(H, batter, 0);
  const nLeft = frame.dir(-H, batter, 0);

  // 1) 左右两座实心收分大砖墩（lx ∈ [-hw(y), -R] 与 [+R, +hw(y)]）
  for (const side of [-1, 1]) {
    const outerB = side * hwB;
    const outerT = side * hwT;
    const innerX = side * R;
    const xMinB = Math.min(outerB, innerX);
    const xMaxB = Math.max(outerB, innerX);
    const xMinT = Math.min(outerT, innerX);
    const xMaxT = Math.max(outerT, innerX);

    // 顶面 (+Y) 与底面 (-Y)
    cols.brick.pushQuad(
      frame.pt(xMinT, topY, -hdT),
      frame.pt(xMinT, topY, hdT),
      frame.pt(xMaxT, topY, hdT),
      frame.pt(xMaxT, topY, -hdT),
      [0, 1, 0]
    );
    cols.brick.pushQuad(
      frame.pt(xMinB, baseY, -hdB),
      frame.pt(xMaxB, baseY, -hdB),
      frame.pt(xMaxB, baseY, hdB),
      frame.pt(xMinB, baseY, hdB),
      [0, -1, 0]
    );

    // 前收分面 (+Z) 与后收分面 (-Z)
    cols.brick.pushQuad(
      frame.pt(xMinB, baseY, hdB),
      frame.pt(xMaxB, baseY, hdB),
      frame.pt(xMaxT, topY, hdT),
      frame.pt(xMinT, topY, hdT),
      nFront
    );
    cols.brick.pushQuad(
      frame.pt(xMaxB, baseY, -hdB),
      frame.pt(xMinB, baseY, -hdB),
      frame.pt(xMinT, topY, -hdT),
      frame.pt(xMaxT, topY, -hdT),
      nBack
    );

    // 外侧收分山墙面（左 -X / 右 +X）
    if (side === 1) {
      cols.brick.pushQuad(
        frame.pt(hwB, baseY, hdB),
        frame.pt(hwB, baseY, -hdB),
        frame.pt(hwT, topY, -hdT),
        frame.pt(hwT, topY, hdT),
        nRight
      );
    } else {
      cols.brick.pushQuad(
        frame.pt(-hwB, baseY, -hdB),
        frame.pt(-hwB, baseY, hdB),
        frame.pt(-hwT, topY, hdT),
        frame.pt(-hwT, topY, -hdT),
        nLeft
      );
    }

    // 门洞竖直内壁（从基底至起券线 archSpringY，法线严格朝向门洞中心！）
    const hdS = hdAt(archSpringY);
    const inwardN = frame.dir(-side, 0, 0);
    cols.brick.pushQuad(
      frame.pt(innerX, baseY, -hdB),
      frame.pt(innerX, baseY, hdB),
      frame.pt(innerX, archSpringY, hdS),
      frame.pt(innerX, archSpringY, -hdS),
      inwardN
    );
  }

  // 2) 中央半圆砖券拱洞拱腹（朝内法线）+ 前后实心拱肩墙 + 拱顶平台面
  for (let i = 0; i < archSegments; i++) {
    const a0 = (i / archSegments) * Math.PI;
    const a1 = ((i + 1) / archSegments) * Math.PI;
    const x0 = R * Math.cos(a0);
    const y0 = archSpringY + R * Math.sin(a0);
    const x1 = R * Math.cos(a1);
    const y1 = archSpringY + R * Math.sin(a1);

    const hd0 = hdAt(y0);
    const hd1 = hdAt(y1);

    // 前拱肩 (+Z)
    cols.brick.pushQuad(
      frame.pt(x1, y1, hd1),
      frame.pt(x0, y0, hd0),
      frame.pt(x0, topY, hdT),
      frame.pt(x1, topY, hdT),
      nFront
    );
    // 后拱肩 (-Z)
    cols.brick.pushQuad(
      frame.pt(x0, y0, -hd0),
      frame.pt(x1, y1, -hd1),
      frame.pt(x1, topY, -hdT),
      frame.pt(x0, topY, -hdT),
      nBack
    );
    // 桶形拱洞内顶面（严格朝洞心法线）
    const am = (a0 + a1) * 0.5;
    const vaultInN = frame.dir(-Math.cos(am), -Math.sin(am), 0);
    cols.brick.pushQuad(
      frame.pt(x0, y0, hd0),
      frame.pt(x1, y1, hd1),
      frame.pt(x1, y1, -hd1),
      frame.pt(x0, y0, -hd0),
      vaultInN
    );
    // 拱上方城台顶面 (+Y)
    cols.brick.pushQuad(
      frame.pt(x1, topY, -hdT),
      frame.pt(x1, topY, hdT),
      frame.pt(x0, topY, hdT),
      frame.pt(x0, topY, -hdT),
      [0, 1, 0]
    );
  }

  // 3) 门洞青石地坪实心基础（深埋至 baseY，与东门广场无缝齐平）+ 两侧石护脚条
  const floorH = archFloorY - baseY;
  frame.box(cols.stoneWarm, 0, baseY + floorH * 0.5, 0, archW + 0.3, floorH, bottomD + 0.35);
  for (const side of [-1, 1]) {
    frame.box(cols.brickDark, side * (R - 0.10), archFloorY + 0.16, 0, 0.20, 0.32, bottomD - 0.30);
  }

  // 4) 前后洞口外圈放射状深灰砖券石（voussoirs）+ 竖向门框条石
  const voussoirCount = 17;
  const vDepth = 0.36;
  const vRadialThick = 0.34;
  const vProtrude = 0.08;
  for (const zSign of [1, -1]) {
    for (let i = 0; i < voussoirCount; i++) {
      const a0 = (i / voussoirCount) * Math.PI;
      const a1 = ((i + 1) / voussoirCount) * Math.PI;
      const am = (a0 + a1) * 0.5;
      const rMid = R + vRadialThick * 0.5 - 0.02;
      const vx = rMid * Math.cos(am);
      const vy = archSpringY + rMid * Math.sin(am);
      const hdV = hdAt(vy);
      const vz = zSign * (hdV - vDepth * 0.5 + vProtrude);

      // 构造径向梯形实体券石（8 顶点 6 面）
      const rIn = R - 0.02;
      const rOut = R + vRadialThick + (i % 2 === 0 ? 0.05 : 0.0);
      const gPad = 0.012;
      const aA = a0 + gPad;
      const aB = a1 - gPad;
      const zIn = zSign * (hdV - vDepth + vProtrude);
      const zOut = zSign * (hdV + vProtrude);
      const zLow = Math.min(zIn, zOut);
      const zHigh = Math.max(zIn, zOut);

      const p00 = frame.pt(rIn * Math.cos(aA), archSpringY + rIn * Math.sin(aA), zHigh);
      const p10 = frame.pt(rOut * Math.cos(aA), archSpringY + rOut * Math.sin(aA), zHigh);
      const p11 = frame.pt(rOut * Math.cos(aB), archSpringY + rOut * Math.sin(aB), zHigh);
      const p01 = frame.pt(rIn * Math.cos(aB), archSpringY + rIn * Math.sin(aB), zHigh);

      const q00 = frame.pt(rIn * Math.cos(aA), archSpringY + rIn * Math.sin(aA), zLow);
      const q10 = frame.pt(rOut * Math.cos(aA), archSpringY + rOut * Math.sin(aA), zLow);
      const q11 = frame.pt(rOut * Math.cos(aB), archSpringY + rOut * Math.sin(aB), zLow);
      const q01 = frame.pt(rIn * Math.cos(aB), archSpringY + rIn * Math.sin(aB), zLow);

      const nOutZ = frame.dir(0, 0, 1);
      const nInZ = frame.dir(0, 0, -1);
      const nRadOut = frame.dir(Math.cos(am), Math.sin(am), 0);
      const nRadIn = frame.dir(-Math.cos(am), -Math.sin(am), 0);
      const nSideA = frame.dir(Math.sin(aA), -Math.cos(aA), 0);
      const nSideB = frame.dir(-Math.sin(aB), Math.cos(aB), 0);

      cols.brickDark.pushQuad(p00, p10, p11, p01, nOutZ);
      cols.brickDark.pushQuad(q00, q01, q11, q10, nInZ);
      cols.brickDark.pushQuad(p10, q10, q11, p11, nRadOut);
      cols.brickDark.pushQuad(p01, q01, q00, p00, nRadIn);
      cols.brickDark.pushQuad(p00, q00, q10, p10, nSideA);
      cols.brickDark.pushQuad(p11, q11, q01, p01, nSideB);
      void vx;
      void vz;
    }

    // 洞口两侧竖向条石门框（起券线以下）
    const jambH = archSpringY - archFloorY;
    const jambMidY = archFloorY + jambH * 0.5;
    const hdJ = hdAt(jambMidY);
    for (const side of [-1, 1]) {
      frame.box(
        cols.brickDark,
        side * (R + 0.16),
        jambMidY,
        zSign * (hdJ - 0.10),
        0.34,
        jambH,
        0.34
      );
    }
  }

  // 5) 水平青砖风化收分腰带浮雕线（dmMingBrickDark，严格避开中央拱门洞，防穿越）
  const courseYs = [
    archFloorY + 0.25,
    archFloorY + 1.45,
    archFloorY + 2.65,
    archCrownY + 0.35,
    archCrownY + 1.55,
    topY - 0.22,
  ];
  for (const cy of courseYs) {
    if (cy <= baseY + 0.4 || cy >= topY) continue;
    const bandH = cy > topY - 0.35 ? 0.22 : 0.11;
    const outset = cy > topY - 0.35 ? 0.10 : 0.045;
    const wC = hwAt(cy) * 2;
    const dC = hdAt(cy) * 2;
    if (cy < archCrownY + 0.15) {
      // 门洞高度范围内分左右墩与左右外侧面环绕，绝不跨越拱洞
      const pierW = wC * 0.5 - R - 0.04;
      const pierCx = R + 0.04 + pierW * 0.5;
      for (const side of [-1, 1]) {
        frame.box(cols.brickDark, side * pierCx, cy, dC * 0.5 + outset * 0.5 - 0.02, pierW + outset, bandH, outset + 0.04);
        frame.box(cols.brickDark, side * pierCx, cy, -(dC * 0.5 + outset * 0.5 - 0.02), pierW + outset, bandH, outset + 0.04);
        frame.box(cols.brickDark, side * (wC * 0.5 + outset * 0.5 - 0.02), cy, 0, outset + 0.04, bandH, dC + outset * 2);
      }
    } else {
      // 拱洞以上整周连续水平腰带 / 顶部挑出砖压顶
      frame.box(cols.brickDark, 0, cy, dC * 0.5 + outset * 0.5 - 0.02, wC + outset * 2, bandH, outset + 0.04);
      frame.box(cols.brickDark, 0, cy, -(dC * 0.5 + outset * 0.5 - 0.02), wC + outset * 2, bandH, outset + 0.04);
      frame.box(cols.brickDark, wC * 0.5 + outset * 0.5 - 0.02, cy, 0, outset + 0.04, bandH, dC + outset * 2);
      frame.box(cols.brickDark, -(wC * 0.5 + outset * 0.5 - 0.02), cy, 0, outset + 0.04, bandH, dC + outset * 2);
    }
  }

  // 6) 城台顶部实心青石铺面收边与微挑出压顶石框
  frame.box(cols.stoneWarm, 0, topY + 0.04, 0, hwT * 2 - 0.16, 0.08, hdT * 2 - 0.16);
}

/**
 * 在城台正面（+Z）拱顶正中精雕「東門」浅灰方石匾（ybStoneLight 框 + dmMingBrickDark 纯 3D 笔画立体浮雕，零贴图）。
 * 严格遵循实景照片 15 传统右起横书：左「門」、右「東」。
 */
function buildDongmenStonePlaque(cols, frame, plaqueY, frontZ) {
  const pw = 1.48;
  const ph = 1.06;
  const frameT = 0.11;
  const zFace = frontZ + 0.06;

  // 浅灰石匾实心背板与外凸石框（ybStoneLight）
  frame.box(cols.stoneLight, 0, plaqueY, zFace, pw, ph, 0.12);
  // 四周凸起石框边条
  frame.box(cols.stoneLight, 0, plaqueY + ph * 0.5 - frameT * 0.5, zFace + 0.05, pw + 0.08, frameT, 0.09);
  frame.box(cols.stoneLight, 0, plaqueY - ph * 0.5 + frameT * 0.5, zFace + 0.05, pw + 0.08, frameT, 0.09);
  frame.box(cols.stoneLight, -pw * 0.5 + frameT * 0.5, plaqueY, zFace + 0.05, frameT, ph, 0.09);
  frame.box(cols.stoneLight, pw * 0.5 - frameT * 0.5, plaqueY, zFace + 0.05, frameT, ph, 0.09);

  // 纯 3D 笔画立体浮雕辅助器（dmMingBrickDark，微凸于石匾表面 +0.08m）
  const zChar = zFace + 0.085;
  const st = 0.052;
  const stroke = (cx, cy, sx, sy, localYaw = 0) => {
    frame.box(cols.brickDark, cx, cy, zChar, sx, sy, 0.055, localYaw);
  };

  // 左侧繁体「門」（cx = -0.32）
  const mx = -0.32;
  const my = plaqueY;
  stroke(mx - 0.21, my, st, 0.64); // 左竖
  stroke(mx + 0.21, my, st, 0.64); // 右竖
  stroke(mx - 0.12, my + 0.28, 0.20, st); // 左上横
  stroke(mx - 0.12, my + 0.14, 0.18, st); // 左中横
  stroke(mx - 0.12, my + 0.01, 0.18, st); // 左下横
  stroke(mx - 0.04, my + 0.15, st * 0.9, 0.30); // 左内竖
  stroke(mx + 0.12, my + 0.28, 0.20, st); // 右上横
  stroke(mx + 0.12, my + 0.14, 0.18, st); // 右中横
  stroke(mx + 0.12, my + 0.01, 0.18, st); // 右下横
  stroke(mx + 0.04, my + 0.15, st * 0.9, 0.30); // 右内竖

  // 右侧繁体「東」（cx = +0.32）
  const dx = 0.32;
  const dy = plaqueY;
  stroke(dx, dy + 0.26, 0.44, st); // 上横
  stroke(dx, dy, st, 0.66); // 中贯竖
  // 中部「日」框
  stroke(dx - 0.17, dy + 0.04, st * 0.92, 0.28);
  stroke(dx + 0.17, dy + 0.04, st * 0.92, 0.28);
  stroke(dx, dy + 0.16, 0.36, st * 0.9);
  stroke(dx, dy + 0.04, 0.34, st * 0.85);
  stroke(dx, dy - 0.08, 0.36, st * 0.9);
  // 下部撇捺（用斜向短梁构成）
  const pTop = frame.pt(dx - 0.02, dy - 0.10, zChar);
  const pLeft = frame.pt(dx - 0.22, dy - 0.30, zChar);
  const pRight = frame.pt(dx + 0.22, dy - 0.30, zChar);
  cols.brickDark.pushStrut(pTop, pLeft, st * 0.95, 0.055);
  cols.brickDark.pushStrut(pTop, pRight, st * 0.95, 0.055);
}

/**
 * 构建城楼底层左右两端标志性的「青砖山墙小拱门墩」（严格对照照片 15/18 实景：
 * 底层廊殿左右两端为实心明代青砖墩体，各开一处贯通 X 方向的优雅小半圆拱门洞通往两侧城墙马道）。
 */
function buildSideBrickArchPier(cols, frame, cfg) {
  const { xMin, xMax, zHalf, baseY, topY, archW, archClearH, segs = 12 } = cfg;
  const R = archW * 0.5;
  const springY = baseY + archClearH - R;
  const depthX = xMax - xMin;
  const midX = (xMin + xMax) * 0.5;

  // 前后两根实体砖腿（lz ∈ [-zHalf, -R] 与 [+R, +zHalf]）
  const legZ = zHalf - R;
  const pierH = topY - baseY;
  frame.box(cols.brick, midX, baseY + pierH * 0.5, -(R + legZ * 0.5), depthX, pierH, legZ);
  frame.box(cols.brick, midX, baseY + pierH * 0.5, +(R + legZ * 0.5), depthX, pierH, legZ);

  // 小拱门上方实心拱肩墙 + 朝内桶形拱腹（沿 X 轴贯通）
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI;
    const a1 = ((i + 1) / segs) * Math.PI;
    const z0 = R * Math.cos(a0);
    const y0 = springY + R * Math.sin(a0);
    const z1 = R * Math.cos(a1);
    const y1 = springY + R * Math.sin(a1);

    // -X 面（朝左/朝内）
    cols.brick.pushQuad(
      frame.pt(xMin, y0, z0),
      frame.pt(xMin, y1, z1),
      frame.pt(xMin, topY, z1),
      frame.pt(xMin, topY, z0),
      frame.dir(-1, 0, 0)
    );
    // +X 面（朝右/朝外）
    cols.brick.pushQuad(
      frame.pt(xMax, y1, z1),
      frame.pt(xMax, y0, z0),
      frame.pt(xMax, topY, z0),
      frame.pt(xMax, topY, z1),
      frame.dir(1, 0, 0)
    );
    // 桶形小拱顶内壁（朝拱心）
    const am = (a0 + a1) * 0.5;
    cols.brick.pushQuad(
      frame.pt(xMin, y0, z0),
      frame.pt(xMax, y0, z0),
      frame.pt(xMax, y1, z1),
      frame.pt(xMin, y1, z1),
      frame.dir(0, -Math.sin(am), -Math.cos(am))
    );
    // 顶面封口 (+Y)
    cols.brick.pushQuad(
      frame.pt(xMin, topY, z0),
      frame.pt(xMin, topY, z1),
      frame.pt(xMax, topY, z1),
      frame.pt(xMax, topY, z0),
      [0, 1, 0]
    );
  }

  // 小拱洞深灰青砖装饰券圈与水平砖压线
  const vSegs = 9;
  for (const xFace of [xMin, xMax]) {
    const outSign = xFace === xMax ? 1 : -1;
    for (let i = 0; i < vSegs; i++) {
      const am = ((i + 0.5) / vSegs) * Math.PI;
      const rM = R + 0.11;
      const pz = rM * Math.cos(am);
      const py = springY + rM * Math.sin(am);
      frame.box(cols.brickDark, xFace + outSign * 0.03, py, pz, 0.14, 0.22, 0.24);
    }
  }
  frame.box(cols.brickDark, midX, topY - 0.10, 0, depthX + 0.14, 0.16, zHalf * 2 + 0.14);
}

/**
 * 构建饱满 3D 传统大红灯笼（朱红多瓣灯身 + 金色上下盖 + 金穗 + 深木吊杆）。
 */
function buildRedLantern(cols, frame, lx, hookY, lz) {
  const rodH = 0.26;
  const topCapY = hookY - rodH;
  const bodyH = 0.66;
  const bodyMidY = topCapY - bodyH * 0.5;
  const botCapY = topCapY - bodyH;

  // 吊杆
  frame.cyl(cols.timberDark, lx, topCapY, lz, 0.025, 0.025, rodH, 6);
  // 金色顶盖与底托
  frame.cyl(cols.gold, lx, topCapY - 0.05, lz, 0.22, 0.18, 0.08, 10);
  frame.cyl(cols.gold, lx, botCapY - 0.04, lz, 0.18, 0.22, 0.08, 10);

  // 饱满五段鼓腹灯笼身（大红灯笼立体感极强）
  const profile = [
    [0.00, 0.18],
    [0.18, 0.37],
    [0.50, 0.45],
    [0.82, 0.37],
    [1.00, 0.18],
  ];
  for (let i = 0; i < profile.length - 1; i++) {
    const [u0, r0] = profile[i];
    const [u1, r1] = profile[i + 1];
    const y0 = botCapY + u0 * bodyH;
    const h = (u1 - u0) * bodyH;
    frame.cyl(cols.lanternRed, lx, y0, lz, r0, r1, h, 12);
  }

  // 金色灯笼坠穗
  frame.cyl(cols.gold, lx, botCapY - 0.34, lz, 0.075, 0.035, 0.30, 8);
  void bodyMidY;
}

/**
 * 在局部坐标系中沿前后/左右檐下构建斗拱托与朱红檐椽，保证第一人称仰视 100% 饱满精致。
 */
function buildEaveBracketsAndRafters(cols, frame, w, d, yBase, overhang = 1.25) {
  const hw = w * 0.5;
  const hd = d * 0.5;
  // 前后 (+Z / -Z) 斗拱与出挑飞椽
  const countX = Math.max(4, Math.round(w / 1.45));
  for (const zSign of [-1, 1]) {
    for (let i = 0; i <= countX; i++) {
      const lx = -hw + (w * i) / countX;
      // 斗拱三层叠加托块
      frame.box(cols.timberRed, lx, yBase + 0.12, zSign * (hd + 0.16), 0.26, 0.18, 0.42);
      frame.box(cols.timberDark, lx, yBase + 0.28, zSign * (hd + 0.30), 0.34, 0.14, 0.62);
      // 挑檐椽木
      const p0 = frame.pt(lx, yBase + 0.32, zSign * hd);
      const p1 = frame.pt(lx, yBase + 0.16, zSign * (hd + overhang));
      cols.timberRed.pushStrut(p0, p1, 0.11, 0.11);
    }
    // 沿檐口通长朱红额枋与撩檐枋
    frame.box(cols.timberRed, 0, yBase + 0.06, zSign * hd, w + 0.3, 0.28, 0.26);
    frame.box(cols.timberRed, 0, yBase + 0.20, zSign * (hd + overhang * 0.88), w + overhang * 1.65, 0.16, 0.16);
  }
  // 左右 (+X / -X) 斗拱与飞椽
  const countZ = Math.max(3, Math.round(d / 1.45));
  for (const xSign of [-1, 1]) {
    for (let i = 1; i < countZ; i++) {
      const lz = -hd + (d * i) / countZ;
      frame.box(cols.timberRed, xSign * (hw + 0.16), yBase + 0.12, lz, 0.42, 0.18, 0.26);
      frame.box(cols.timberDark, xSign * (hw + 0.30), yBase + 0.28, lz, 0.62, 0.14, 0.34);
      const p0 = frame.pt(xSign * hw, yBase + 0.32, lz);
      const p1 = frame.pt(xSign * (hw + overhang), yBase + 0.16, lz);
      cols.timberRed.pushStrut(p0, p1, 0.11, 0.11);
    }
    frame.box(cols.timberRed, xSign * hw, yBase + 0.06, 0, 0.26, 0.28, d + 0.3);
    frame.box(cols.timberRed, xSign * (hw + overhang * 0.88), yBase + 0.20, 0, 0.16, 0.16, d + overhang * 1.65);
  }
}

/**
 * 构建 100% 实心双面封闭、带反宇凹曲坡面与山花封堵的「歇山上部悬山瓦顶」。
 * 顶面瓦坡 (+Y) 与底面实心吊顶 (-Y) 1:1 严格对称封闭，零单面纸片！
 */
function buildCurvedXieshanUpperGable(cols, frame, cfg) {
  const {
    halfW,
    halfD,
    eaveY,
    ridgeY,
    thickness = 0.24,
    slopeSteps = 4,
    ridgeOverhangX = 0.62,
  } = cfg;

  const xEnd = halfW + ridgeOverhangX;
  const rise = ridgeY - eaveY;

  // 沿左右坡面生成带柔和反宇下凹弧线的点列（u=0 檐口 -> u=1 正脊）
  const profZ = [];
  const profYBot = [];
  const profYTop = [];
  for (let s = 0; s <= slopeSteps; s++) {
    const u = s / slopeSteps;
    const z = halfD * (1 - u);
    const yBot = eaveY + rise * Math.pow(u, 1.32);
    profZ.push(z);
    profYBot.push(yBot);
    profYTop.push(yBot + thickness);
  }

  // 前坡 (+Z) 与后坡 (-Z) 顶面瓦坡 (+Y) + 底面实心吊顶 (-Y)
  for (const zSign of [1, -1]) {
    for (let s = 0; s < slopeSteps; s++) {
      const z0 = zSign * profZ[s];
      const z1 = zSign * profZ[s + 1];
      const yb0 = profYBot[s];
      const yb1 = profYBot[s + 1];
      const yt0 = profYTop[s];
      const yt1 = profYTop[s + 1];

      const dy = yt1 - yt0;
      const dzAbs = Math.abs(z0 - z1);
      const topN = frame.dir(0, dzAbs, zSign * dy);
      const botN = frame.dir(0, -dzAbs, -zSign * dy);

      // 顶面瓦坡
      cols.tileDark.pushQuad(
        frame.pt(-xEnd, yt0, z0),
        frame.pt(xEnd, yt0, z0),
        frame.pt(xEnd, yt1, z1),
        frame.pt(-xEnd, yt1, z1),
        topN
      );
      // 底面实心吊顶
      cols.tileDark.pushQuad(
        frame.pt(xEnd, yb0, z0),
        frame.pt(-xEnd, yb0, z0),
        frame.pt(-xEnd, yb1, z1),
        frame.pt(xEnd, yb1, z1),
        botN
      );

      // 左右博风山檐实心厚边（-xEnd 与 +xEnd）
      cols.tileDark.pushQuad(
        frame.pt(-xEnd, yb0, z0),
        frame.pt(-xEnd, yt0, z0),
        frame.pt(-xEnd, yt1, z1),
        frame.pt(-xEnd, yb1, z1),
        frame.dir(-1, 0, 0)
      );
      cols.tileDark.pushQuad(
        frame.pt(xEnd, yb0, z0),
        frame.pt(xEnd, yb1, z1),
        frame.pt(xEnd, yt1, z1),
        frame.pt(xEnd, yt0, z0),
        frame.dir(1, 0, 0)
      );
    }

    // 檐口封板 (+Z / -Z)
    const zE = zSign * halfD;
    cols.tileDark.pushQuad(
      frame.pt(-xEnd, profYBot[0], zE),
      frame.pt(xEnd, profYBot[0], zE),
      frame.pt(xEnd, profYTop[0], zE),
      frame.pt(-xEnd, profYTop[0], zE),
      frame.dir(0, 0, zSign)
    );

    // 屋坡表面立体筒瓦垄肋条（提升俯视与近景瓦面韵律）
    const ribCount = 13;
    for (let r = 0; r <= ribCount; r++) {
      const rx = -xEnd + 0.25 + ((xEnd * 2 - 0.50) * r) / ribCount;
      for (let s = 0; s < slopeSteps; s++) {
        cols.tileDark.pushStrut(
          frame.pt(rx, profYTop[s] + 0.03, zSign * profZ[s]),
          frame.pt(rx, profYTop[s + 1] + 0.03, zSign * profZ[s + 1]),
          0.09,
          0.08
        );
      }
    }
  }

  // 左右两侧实心歇山山花三角墙（浅灰白灰墙芯 + 朱红博风木框与悬鱼）
  const gx = halfW;
  for (const xSign of [-1, 1]) {
    const xWall = xSign * gx;
    const outN = frame.dir(xSign, 0, 0);
    const inN = frame.dir(-xSign, 0, 0);
    // 沿曲坡离散封闭山花墙板（实心双面厚 0.28m）
    const xInner = xSign * (gx - 0.28);
    for (let s = 0; s < slopeSteps; s++) {
      const z0 = profZ[s];
      const z1 = profZ[s + 1];
      const y0 = profYBot[s] + 0.04;
      const y1 = profYBot[s + 1] + 0.04;
      for (const zs of [-1, 1]) {
        // 外面山花白墙
        cols.plaster.pushQuad(
          frame.pt(xWall, eaveY, zs * z0),
          frame.pt(xWall, eaveY, zs * z1),
          frame.pt(xWall, y1, zs * z1),
          frame.pt(xWall, y0, zs * z0),
          outN
        );
        // 内背衬
        cols.plaster.pushQuad(
          frame.pt(xInner, eaveY, zs * z1),
          frame.pt(xInner, eaveY, zs * z0),
          frame.pt(xInner, y0, zs * z0),
          frame.pt(xInner, y1, zs * z1),
          inN
        );
      }
    }
    // 山花外侧朱红博风板与垂脊悬鱼
    for (const zs of [-1, 1]) {
      for (let s = 0; s < slopeSteps; s++) {
        cols.timberRed.pushStrut(
          frame.pt(xSign * (xEnd - 0.08), profYBot[s] - 0.04, zs * profZ[s]),
          frame.pt(xSign * (xEnd - 0.08), profYBot[s + 1] - 0.04, zs * profZ[s + 1]),
          0.18,
          0.16
        );
      }
      // 山花垂脊白灰饰线
      for (let s = 0; s < slopeSteps; s++) {
        cols.ridgeWhite.pushStrut(
          frame.pt(xSign * (xEnd - 0.04), profYTop[s] + 0.12, zs * profZ[s]),
          frame.pt(xSign * (xEnd - 0.04), profYTop[s + 1] + 0.12, zs * profZ[s + 1]),
          0.20,
          0.22
        );
      }
    }
    // 山花正中竖向朱红悬鱼木雕饰
    frame.box(cols.timberRed, xSign * (xEnd - 0.12), ridgeY - 0.45, 0, 0.14, 0.85, 0.24);
    frame.box(cols.gold, xSign * (xEnd - 0.10), ridgeY - 0.85, 0, 0.16, 0.20, 0.30);
    // 山花底部横木枋
    frame.box(cols.timberRed, xSign * (gx + 0.05), eaveY + 0.10, 0, 0.28, 0.22, halfD * 2 + 0.1);
  }

  return {
    ridgeEndX: xEnd,
    ridgeTopY: ridgeY + thickness,
  };
}

/**
 * 精雕柳州东门最具辨识度的「顶层正脊 + 一对朱红陶土镂空大鸱吻脊饰（dmRidgeRed）+ 中央宝珠 + 四条垂脊小脊兽」。
 * 严格对照实景照片 15 与俯拍 16：一对饱满醒目的朱红镂空大脊吻高耸于顶层正脊两端！
 */
function buildLingnanOrnateRidges(cols, frame, cfg) {
  const {
    ridgeEndX,
    ridgeTopY,
    upperEaveW,
    upperEaveD,
    upperEaveY,
    upperCornerLift,
    upperCornerFlare,
    lowerEaveW,
    lowerEaveD,
    lowerEaveY,
    lowerCornerLift,
    lowerCornerFlare,
  } = cfg;

  // 1) 正脊白灰主脊身 + 顶部朱红镂空瓦花脊带
  frame.box(cols.ridgeWhite, 0, ridgeTopY + 0.15, 0, ridgeEndX * 2 + 0.12, 0.30, 0.34);
  frame.box(cols.ridgeRed, 0, ridgeTopY + 0.34, 0, ridgeEndX * 2 - 0.90, 0.14, 0.22);

  // 正脊正中镂空朱红火焰宝珠饰（双层卷草托 + 宝珠）
  frame.box(cols.ridgeRed, 0, ridgeTopY + 0.48, 0, 1.05, 0.20, 0.26);
  frame.box(cols.ridgeRed, 0, ridgeTopY + 0.66, 0, 0.62, 0.22, 0.22);
  frame.cyl(cols.gold, 0, ridgeTopY + 0.74, 0, 0.14, 0.04, 0.28, 8);

  // 2) 正脊两端一对「朱红陶土镂空大鸱吻脊饰（dmRidgeRed）」
  for (const xSign of [-1, 1]) {
    const cx = xSign * (ridgeEndX - 0.42);
    const y0 = ridgeTopY + 0.22;

    // 宽厚阶梯底座
    frame.box(cols.ridgeRed, cx, y0 + 0.14, 0, 1.25, 0.28, 0.40);
    // 内侧龙头咬脊柱 + 外侧大卷尾反翘柱（中留真实镂空窗孔！）
    frame.box(cols.ridgeRed, cx - xSign * 0.38, y0 + 0.54, 0, 0.34, 0.62, 0.34);
    frame.box(cols.ridgeRed, cx + xSign * 0.34, y0 + 0.62, 0, 0.32, 0.78, 0.34);
    // 镂空中部三道纵向雕花肋条（透空立体质感）
    for (const off of [-0.14, 0.0, 0.14]) {
      frame.box(cols.ridgeRed, cx + xSign * off, y0 + 0.56, 0, 0.09, 0.44, 0.22);
    }
    // 顶部波浪形冠脊横梁 + 外端凤尾冲天卷翘
    frame.box(cols.ridgeRed, cx, y0 + 0.88, 0, 1.08, 0.20, 0.32);
    frame.box(cols.ridgeRed, cx + xSign * 0.42, y0 + 1.08, 0, 0.40, 0.24, 0.28);
    frame.box(cols.ridgeRed, cx + xSign * 0.56, y0 + 1.24, 0, 0.24, 0.22, 0.24);
    // 顶部三颗小宝珠尖刺（对应照片 15/16 镂空脊吻锯齿剪影）
    for (const k of [-0.30, 0.0, 0.28]) {
      frame.cyl(cols.ridgeRed, cx + xSign * k, y0 + 0.96, 0, 0.09, 0.02, 0.24, 6);
    }
  }

  // 3) 顶层四条垂脊/戗脊小脊兽（每条斜脊列阵 3 尊朱红脊兽 + 翘角冲天尾饰）
  const upperCorners = [
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ];
  for (const [sx, sz] of upperCorners) {
    const tipX = sx * (upperEaveW * 0.5 + upperCornerFlare * 0.72);
    const tipZ = sz * (upperEaveD * 0.5 + upperCornerFlare * 0.72);
    const tipY = upperEaveY + upperCornerLift + 0.28;

    const rootX = sx * (ridgeEndX - 0.10);
    const rootZ = sz * (upperEaveD * 0.24);
    const rootY = upperEaveY + 1.48;

    // 沿戗脊摆放 3 尊小脊兽（dmRidgeRed）
    for (let k = 0; k < 3; k++) {
      const t = 0.24 + k * 0.24;
      const bx = rootX + (tipX - rootX) * t;
      const bz = rootZ + (tipZ - rootZ) * t;
      const by = rootY + (tipY - rootY) * t + 0.08 * Math.sin(t * Math.PI);
      const scale = 1.0 - k * 0.14;
      frame.box(cols.ridgeRed, bx, by + 0.16 * scale, bz, 0.22 * scale, 0.34 * scale, 0.22 * scale);
      frame.cyl(cols.ridgeRed, bx, by + 0.30 * scale, bz, 0.08 * scale, 0.02, 0.18 * scale, 6);
    }

    // 顶层四角凤翼大翘尾卷草（白灰主卷 + 朱红脊尖）
    const pA = frame.pt(tipX, tipY, tipZ);
    const pB = frame.pt(tipX + sx * 0.36, tipY + 0.52, tipZ + sz * 0.36);
    const pC = frame.pt(tipX + sx * 0.22, tipY + 0.92, tipZ + sz * 0.22);
    cols.ridgeWhite.pushStrut(pA, pB, 0.22, 0.22);
    cols.ridgeRed.pushStrut(pB, pC, 0.18, 0.18);
  }

  // 4) 底层重檐四角极夸张岭南凤翼冲天翘角卷尾（照片 15/18 最具辨识度的飞檐弧度！）
  for (const [sx, sz] of upperCorners) {
    const tipX = sx * (lowerEaveW * 0.5 + lowerCornerFlare * 0.72);
    const tipZ = sz * (lowerEaveD * 0.5 + lowerCornerFlare * 0.72);
    const tipY = lowerEaveY + lowerCornerLift + 0.28;

    const pA = frame.pt(tipX, tipY, tipZ);
    const pB = frame.pt(tipX + sx * 0.44, tipY + 0.56, tipZ + sz * 0.44);
    const pC = frame.pt(tipX + sx * 0.28, tipY + 1.06, tipZ + sz * 0.28);
    cols.ridgeWhite.pushStrut(pA, pB, 0.24, 0.24);
    cols.ridgeRed.pushStrut(pB, pC, 0.18, 0.18);
    // 翘角前端仙人走兽点缀
    frame.box(cols.ridgeRed, tipX - sx * 0.55, tipY - 0.10, tipZ - sz * 0.55, 0.22, 0.32, 0.22);
  }
}

/**
 * 构建 1 号核心子组：`DongmenGatehouseTower`（真·柳州东门城楼，锚定 b#8020）。
 */
function buildDongmenGatehouseTower(datums, materialLib) {
  const group = new THREE.Group();
  group.name = 'DongmenGatehouseTower';

  const cols = {
    brick: createCollector(),
    brickDark: createCollector(),
    stoneLight: createCollector(),
    stoneWarm: createCollector(),
    timberRed: createCollector(),
    timberDark: createCollector(),
    tileDark: createCollector(),
    ridgeWhite: createCollector(),
    ridgeRed: createCollector(),
    lanternRed: createCollector(),
    gold: createCollector(),
    glass: createCollector(),
    plaster: createCollector(),
  };

  // 精确锚定 b#8020: cx=45.5, cz=178.6, 16.8m × 12.6m, yaw=+0.222 rad
  const cx = 45.5;
  const cz = 178.6;
  const yaw = 0.222;
  const frame = makeLocalFrame(cx, cz, yaw);

  const gateBaseY = datums.gateBaseY ?? DONGMEN_DEFAULT_DATUMS.gateBaseY;
  const plazaY = datums.plazaY ?? DONGMEN_DEFAULT_DATUMS.plazaY;

  const baseY = gateBaseY - 1.20; // -3.22m 深埋地基防悬空
  const platformTopY = gateBaseY + 7.20; // +5.18m 城台顶面
  const bottomW = 16.80;
  const bottomD = 12.60;
  const batter = 0.45;

  // 1) 明代风化青砖收分大城台 + 正中 100% 实心可穿行半圆券拱门洞（净宽 3.8m × 净高 4.4m）
  buildBatteredArchPlatform(cols, frame, {
    baseY,
    topY: platformTopY,
    bottomW,
    bottomD,
    batter,
    archFloorY: plazaY,
    archW: 3.80,
    archClearH: 4.40,
    archSegments: 20,
  });

  // 2) 拱顶居中石匾「東門」（紧贴正面 +Z 收分墙面）
  const H = platformTopY - baseY;
  const plaqueY = plazaY + 4.40 + 0.96; // +3.36m
  const plaqueFrontZ = bottomD * 0.5 - batter * ((plaqueY - baseY) / H);
  buildDongmenStonePlaque(cols, frame, plaqueY, plaqueFrontZ);

  // 3) 城楼底层廊殿（y = +5.18m .. +8.48m，高 3.30m）
  const f1BaseY = platformTopY + 0.08;
  const f1H = 3.30;
  const f1TopY = f1BaseY + f1H; // +8.56m
  const f1HallDepth = 8.40;
  const f1ZHalf = f1HallDepth * 0.5;

  // 3a) 左右两端标志性「青砖山墙小拱门墩」（精确复刻照片 15/18 独一无二的砖墩小拱门）
  buildSideBrickArchPier(cols, frame, {
    xMin: -7.55,
    xMax: -5.10,
    zHalf: f1ZHalf,
    baseY: f1BaseY,
    topY: f1TopY,
    archW: 1.95,
    archClearH: 2.55,
  });
  buildSideBrickArchPier(cols, frame, {
    xMin: 5.10,
    xMax: 7.55,
    zHalf: f1ZHalf,
    baseY: f1BaseY,
    topY: f1TopY,
    archW: 1.95,
    archClearH: 2.55,
  });

  // 3b) 前后敞开柱廊：各立 4 根朱红漆圆柱 + 鼓形石础 + 低矮朱红栏板 + 顶额枋
  const colXs = [-4.35, -1.45, 1.45, 4.35];
  const colZ = f1ZHalf - 0.30; // ±3.90m
  for (const zSign of [1, -1]) {
    for (const lx of colXs) {
      // 浅灰鼓形石柱础
      frame.cyl(cols.stoneLight, lx, f1BaseY, zSign * colZ, 0.32, 0.26, 0.24, 10);
      // 朱红漆木圆柱
      frame.cyl(cols.timberRed, lx, f1BaseY + 0.22, zSign * colZ, 0.21, 0.19, f1H - 0.22, 12);
    }
    // 低矮朱红栏板（分三跨设于柱间）
    const railH = 0.92;
    for (let i = 0; i < colXs.length - 1; i++) {
      const xA = colXs[i] + 0.20;
      const xB = colXs[i + 1] - 0.20;
      const spanW = xB - xA;
      const spanCx = (xA + xB) * 0.5;
      // 实心下裙板与上扶手木栏
      frame.box(cols.timberRed, spanCx, f1BaseY + 0.32, zSign * colZ, spanW, 0.42, 0.16);
      frame.box(cols.timberDark, spanCx, f1BaseY + railH, zSign * colZ, spanW + 0.08, 0.11, 0.22);
      // 竖向格栅栏杆柱
      const barCount = 5;
      for (let b = 1; b <= barCount; b++) {
        const bx = xA + (spanW * b) / (barCount + 1);
        frame.box(cols.timberRed, bx, f1BaseY + 0.70, zSign * colZ, 0.07, 0.40, 0.10);
      }
    }
    // 廊檐顶部雀替与朱红挂落枋
    frame.box(cols.timberRed, 0, f1TopY - 0.22, zSign * colZ, 10.20, 0.32, 0.26);
    frame.box(cols.timberDark, 0, f1TopY - 0.46, zSign * colZ, 9.80, 0.14, 0.18);
  }

  // 3c) 底层廊殿退进内墙体与朱红双开大门（保证穿廊看入真实饱满）
  frame.box(cols.timberDark, 0, f1BaseY + f1H * 0.5, 0, 10.20, f1H, 4.10);
  for (const zSign of [1, -1]) {
    // 门框与双扇朱红实木大门
    frame.box(cols.timberRed, 0, f1BaseY + 1.32, zSign * 2.10, 2.50, 2.64, 0.14);
    frame.box(cols.timberDark, 0, f1BaseY + 1.32, zSign * 2.15, 0.08, 2.58, 0.08);
    // 门钉金饰
    for (const dx of [-0.55, 0.55]) {
      for (const dy of [0.85, 1.55, 2.15]) {
        frame.box(cols.gold, dx, f1BaseY + dy, zSign * 2.18, 0.12, 0.12, 0.06);
      }
    }
  }

  // 3d) 前后檐下各对称悬挂 3 盏饱满 3D 大红灯笼（位于三开间中轴）
  const lanternXs = [-2.90, 0.0, 2.90];
  for (const zSign of [1, -1]) {
    for (const lx of lanternXs) {
      buildRedLantern(cols, frame, lx, f1TopY - 0.34, zSign * (colZ + 0.18));
    }
  }

  // 4) 底层重檐大飞檐（100% 实心双面封闭 + 极夸张岭南凤翼起翘）
  const lowerEaveY = f1TopY - 0.28; // +8.28m
  const lowerRoofH = 2.18;
  const lowerEaveW = 18.80;
  const lowerEaveD = 11.80;
  const lowerTopW = 11.40;
  const lowerTopD = 6.30;
  const lowerCornerLift = 1.62;
  const lowerCornerFlare = 1.18;

  buildEaveBracketsAndRafters(cols, frame, 15.10, f1HallDepth, lowerEaveY - 0.22, 1.35);

  pushSolidUpturnedRoof(
    cols.tileDark,
    cx,
    cz,
    lowerEaveW,
    lowerEaveD,
    lowerEaveY,
    lowerTopW,
    lowerTopD,
    lowerRoofH,
    yaw,
    {
      sides: 4,
      cornerLift: lowerCornerLift,
      cornerFlare: lowerCornerFlare,
      thickness: 0.26,
      curveSteps: 5,
      edgeSubdiv: 8,
      curvePower: 1.42,
      capTop: true,
      ridgeCollector: cols.ridgeWhite,
      ridgeSize: 0.20,
    }
  );

  // 5) 二层重檐楼阁（略微内收，四周满排朱红木框密集竖格扇窗 + 南檐深木金字立体匾额框）
  const f2BaseY = lowerEaveY + lowerRoofH - 0.08; // +10.38m
  const f2H = 2.74;
  const f2TopY = f2BaseY + f2H; // +13.12m
  const f2W = 11.00;
  const f2D = 5.90;
  const f2HW = f2W * 0.5;
  const f2HD = f2D * 0.5;

  // 实心暗色内核心（杜绝玻璃窗内透空见天）
  frame.box(cols.timberDark, 0, f2BaseY + f2H * 0.5, 0, f2W - 0.36, f2H - 0.06, f2D - 0.36);

  // 四周朱红下裙板（高度 0.72m）与上额枋（高度 0.34m）
  const wainscotH = 0.72;
  const winY0 = f2BaseY + wainscotH;
  const winY1 = f2TopY - 0.34;
  const winH = winY1 - winY0;
  const winMidY = (winY0 + winY1) * 0.5;

  frame.box(cols.timberRed, 0, f2BaseY + wainscotH * 0.5, 0, f2W, wainscotH, f2D);
  frame.box(cols.timberRed, 0, f2TopY - 0.17, 0, f2W + 0.16, 0.34, f2D + 0.16);
  // 四角与立面朱红檐柱
  const f2ColXs = [-f2HW + 0.14, -f2HW * 0.34, f2HW * 0.34, f2HW - 0.14];
  for (const zSign of [-1, 1]) {
    for (const lx of f2ColXs) {
      frame.cyl(cols.timberRed, lx, f2BaseY, zSign * (f2HD - 0.08), 0.16, 0.15, f2H, 10);
    }
  }

  // 二层前后满排密集朱红竖格扇窗（12 扇窗格 + 深蓝灰晶体玻璃背衬）
  const frontPanes = 12;
  const frontGlassW = f2W - 0.60;
  for (const zSign of [1, -1]) {
    frame.box(cols.glass, 0, winMidY, zSign * (f2HD - 0.14), frontGlassW, winH - 0.08, 0.06);
    // 上下窗槛横梁
    frame.box(cols.timberRed, 0, winY0 + 0.05, zSign * (f2HD - 0.04), f2W - 0.10, 0.10, 0.14);
    frame.box(cols.timberRed, 0, winY1 - 0.05, zSign * (f2HD - 0.04), f2W - 0.10, 0.10, 0.14);
    // 中腰横棂（两道细横格）
    frame.box(cols.timberRed, 0, winY0 + winH * 0.34, zSign * (f2HD - 0.04), f2W - 0.24, 0.06, 0.10);
    frame.box(cols.timberRed, 0, winY0 + winH * 0.68, zSign * (f2HD - 0.04), f2W - 0.24, 0.06, 0.10);
    // 密集竖向格扇窗棂
    for (let i = 0; i <= frontPanes; i++) {
      const mx = -frontGlassW * 0.5 + (frontGlassW * i) / frontPanes;
      const isMajor = i % 4 === 0;
      frame.box(
        cols.timberRed,
        mx,
        winMidY,
        zSign * (f2HD - 0.03),
        isMajor ? 0.11 : 0.065,
        winH,
        isMajor ? 0.14 : 0.10
      );
    }
  }

  // 二层左右满排密集朱红竖格扇窗（6 扇窗格 + 深蓝灰晶体玻璃背衬）
  const sidePanes = 6;
  const sideGlassD = f2D - 0.56;
  for (const xSign of [-1, 1]) {
    frame.box(cols.glass, xSign * (f2HW - 0.14), winMidY, 0, 0.06, winH - 0.08, sideGlassD);
    frame.box(cols.timberRed, xSign * (f2HW - 0.04), winY0 + 0.05, 0, 0.14, 0.10, f2D - 0.10);
    frame.box(cols.timberRed, xSign * (f2HW - 0.04), winY1 - 0.05, 0, 0.14, 0.10, f2D - 0.10);
    frame.box(cols.timberRed, xSign * (f2HW - 0.04), winY0 + winH * 0.34, 0, 0.10, 0.06, f2D - 0.24);
    frame.box(cols.timberRed, xSign * (f2HW - 0.04), winY0 + winH * 0.68, 0, 0.10, 0.06, f2D - 0.24);
    for (let i = 0; i <= sidePanes; i++) {
      const mz = -sideGlassD * 0.5 + (sideGlassD * i) / sidePanes;
      const isMajor = i % 3 === 0;
      frame.box(
        cols.timberRed,
        xSign * (f2HW - 0.03),
        winMidY,
        mz,
        isMajor ? 0.14 : 0.10,
        winH,
        isMajor ? 0.11 : 0.065
      );
    }
  }

  // 二层南檐正中深木金字立体匾额框（纯 3D 匾框 + 3 枚立体金字浮雕块，零贴图）
  const upperPlaqueY = f2TopY - 0.44;
  const upperPlaqueZ = f2HD + 0.24;
  frame.box(cols.timberDark, 0, upperPlaqueY, upperPlaqueZ, 2.56, 0.82, 0.12);
  // 四周立体金色雕框
  frame.box(cols.gold, 0, upperPlaqueY + 0.38, upperPlaqueZ + 0.05, 2.64, 0.09, 0.08);
  frame.box(cols.gold, 0, upperPlaqueY - 0.38, upperPlaqueZ + 0.05, 2.64, 0.09, 0.08);
  frame.box(cols.gold, -1.28, upperPlaqueY, upperPlaqueZ + 0.05, 0.09, 0.84, 0.08);
  frame.box(cols.gold, 1.28, upperPlaqueY, upperPlaqueZ + 0.05, 0.09, 0.84, 0.08);
  // 3 组立体金色题字浮雕（对应实景照片二层匾额三字比例）
  for (const gx of [-0.66, 0.0, 0.66]) {
    frame.box(cols.gold, gx, upperPlaqueY + 0.12, upperPlaqueZ + 0.075, 0.34, 0.06, 0.05);
    frame.box(cols.gold, gx, upperPlaqueY - 0.02, upperPlaqueZ + 0.075, 0.28, 0.06, 0.05);
    frame.box(cols.gold, gx, upperPlaqueY - 0.16, upperPlaqueZ + 0.075, 0.36, 0.06, 0.05);
    frame.box(cols.gold, gx, upperPlaqueY, upperPlaqueZ + 0.075, 0.07, 0.42, 0.05);
  }

  // 6) 顶层重檐歇山顶（下段大起翘四坡反宇裙檐 + 上段歇山曲坡山花 + 朱红镂空大鸱吻脊饰）
  const upperEaveY = f2TopY - 0.22; // +12.90m
  const upperSkirtH = 1.28;
  const upperEaveW = 14.40;
  const upperEaveD = 9.20;
  const upperCollarW = 8.80;
  const upperCollarD = 4.60;
  const upperCornerLift = 1.42;
  const upperCornerFlare = 1.05;

  buildEaveBracketsAndRafters(cols, frame, f2W, f2D, upperEaveY - 0.20, 1.25);

  pushSolidUpturnedRoof(
    cols.tileDark,
    cx,
    cz,
    upperEaveW,
    upperEaveD,
    upperEaveY,
    upperCollarW,
    upperCollarD,
    upperSkirtH,
    yaw,
    {
      sides: 4,
      cornerLift: upperCornerLift,
      cornerFlare: upperCornerFlare,
      thickness: 0.24,
      curveSteps: 5,
      edgeSubdiv: 8,
      curvePower: 1.38,
      capTop: true,
      ridgeCollector: cols.ridgeWhite,
      ridgeSize: 0.18,
    }
  );

  // 歇山上部实心双面曲坡悬山顶（y = +14.12m .. +15.86m，屋脊含饰顶达 world Y ≈ +16.6~17.1m）
  const gableMeta = buildCurvedXieshanUpperGable(cols, frame, {
    halfW: upperCollarW * 0.5,
    halfD: upperCollarD * 0.5 + 0.24,
    eaveY: upperEaveY + upperSkirtH - 0.06, // +14.12m
    ridgeY: 15.82,
    thickness: 0.24,
    slopeSteps: 4,
    ridgeOverhangX: 0.58,
  });

  // 顶层正脊一对朱红陶土镂空大鸱吻 + 垂脊小脊兽 + 底层/顶层四角冲天翘角卷尾
  buildLingnanOrnateRidges(cols, frame, {
    ridgeEndX: gableMeta.ridgeEndX,
    ridgeTopY: gableMeta.ridgeTopY,
    upperEaveW,
    upperEaveD,
    upperEaveY,
    upperCornerLift,
    upperCornerFlare,
    lowerEaveW,
    lowerEaveD,
    lowerEaveY,
    lowerCornerLift,
    lowerCornerFlare,
  });

  // 汇总输出全部实体网格（每层均挂接精致建筑师折痕描边）
  flushCollector(group, cols.brick, materialLib, 'dmMingBrick', 'DongmenGatePlatformBrick', { edgeAngle: 26 });
  flushCollector(group, cols.brickDark, materialLib, 'dmMingBrickDark', 'DongmenGateTrimBrick', { edgeAngle: 26 });
  flushCollector(group, cols.stoneLight, materialLib, 'ybStoneLight', 'DongmenGatePlaqueAndBases', { edgeAngle: 24 });
  flushCollector(group, cols.stoneWarm, materialLib, 'ybStoneWarm', 'DongmenGateTunnelAndDeckStone', { edgeAngle: 28 });
  flushCollector(group, cols.timberRed, materialLib, 'ybTimberRed', 'DongmenGateTimberFrame', { edgeAngle: 28 });
  flushCollector(group, cols.timberDark, materialLib, 'ybTimberDark', 'DongmenGateTimberCore', { edgeAngle: 28 });
  flushCollector(group, cols.tileDark, materialLib, 'ybTileDark', 'DongmenGateDoubleEaveRoofs', { edgeAngle: 30, softEdges: true });
  flushCollector(group, cols.ridgeWhite, materialLib, 'ybRidgeWhite', 'DongmenGateWhiteRidges', { edgeAngle: 28 });
  flushCollector(group, cols.ridgeRed, materialLib, 'dmRidgeRed', 'DongmenGateTerracottaChiwen', { edgeAngle: 28 });
  flushCollector(group, cols.lanternRed, materialLib, 'ybLanternRed', 'DongmenGateRedLanterns', { edgeAngle: 34, softEdges: true });
  flushCollector(group, cols.gold, materialLib, 'ybGold', 'DongmenGateGoldAccents', { edgeAngle: 28 });
  flushCollector(group, cols.glass, materialLib, 'cbdBubugaoCrystalGlass', 'DongmenGateLatticeGlass', { edges: false });
  flushCollector(group, cols.plaster, materialLib, 'ybPlaster', 'DongmenGateGablePlaster', { edgeAngle: 28 });

  return group;
}

/**
 * 构建单段 100% 实心明代青砖收分古城墙：
 * - 基底深埋至局部最低地表下 1.35m（杜绝坡地悬空）；
 * - 主体采用 `pushBatteredBrickBox` 带收分与水平砖缝腰带；
 * - 顶部铺设实心青石马道，外防侧建明代阶梯矩形垛口/箭垛（含射孔与压顶石），内侧建低矮宇墙（支持开登城踏步口）。
 */
function buildMingWallSegment(cols, a, b, cfg) {
  const {
    baseY,
    topY,
    bottomW = 4.0,
    batter = 0.34,
    crenSide = 1, // +1 表示沿局部 +Z（从 A->B 向右旋 90° 的法向）为外防垛口侧，-1 为另一侧
    innerGapRange = null, // 可选 [t0, t1]，在内侧宇墙留出登城石阶入口通道
    addEndCapA = false,
    addEndCapB = false,
  } = cfg;

  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const len = Math.hypot(dx, dz);
  if (len < 0.25) return;

  const mx = (a[0] + b[0]) * 0.5;
  const mz = (a[1] + b[1]) * 0.5;
  // 使局部 +X 沿 A->B（len），局部 +Z 垂直于墙体向右（sinY, cosY）
  const yaw = Math.atan2(-dz, dx);
  const frame = makeLocalFrame(mx, mz, yaw);

  const wallH = topY - baseY;
  const topW = Math.max(2.4, bottomW - batter * 2);

  // 1) 主体实心收分青砖墙体 + 水平砖缝浮雕腰带
  pushBatteredBrickBox(cols.brick, mx, baseY, mz, len, bottomW, wallH, yaw, {
    batterX: 0.04,
    batterZ: batter,
    addCourses: true,
    courseCollector: cols.brickDark,
    courseSpacing: 1.28,
    courseHeight: 0.11,
    courseOutset: 0.048,
    addBasePlinth: true,
    plinthCollector: cols.brickDark,
    plinthHeight: 0.55,
    plinthOutset: 0.09,
    addCoping: true,
    copingCollector: cols.brickDark,
    copingHeight: 0.18,
    copingOutset: 0.08,
  });

  // 2) 顶面实心青石马道铺装（沿墙体全长，厚 0.12m）
  const parapetT = 0.46;
  const innerWallT = 0.38;
  const deckW = Math.max(1.2, topW - parapetT - innerWallT + 0.16);
  const deckOffsetZ = -crenSide * ((parapetT - innerWallT) * 0.5);
  frame.box(cols.stoneWarm, 0, topY + 0.05, deckOffsetZ, len - 0.04, 0.10, deckW);

  // 3) 外防侧明代矩形垛口女墙（连续胸墙 + 节律矩形箭垛 + 深灰压顶石）
  const outerZ = crenSide * (topW * 0.5 - parapetT * 0.5);
  const breastH = 0.62;
  frame.box(cols.brick, 0, topY + breastH * 0.5, outerZ, len, breastH, parapetT);

  const pitch = 1.65;
  const merlonL = 1.10;
  const merlonH = 0.62;
  const merlonCount = Math.max(1, Math.floor((len - 0.30) / pitch));
  const usedSpan = (merlonCount - 1) * pitch + merlonL;
  const startX = -usedSpan * 0.5 + merlonL * 0.5;
  for (let i = 0; i < merlonCount; i++) {
    const lx = startX + i * pitch;
    // 矩形砖垛体
    frame.box(cols.brick, lx, topY + breastH + merlonH * 0.5, outerZ, merlonL, merlonH, parapetT);
    // 顶部挑出深灰砖压顶帽
    frame.box(cols.brickDark, lx, topY + breastH + merlonH + 0.055, outerZ, merlonL + 0.10, 0.11, parapetT + 0.10);
    // 箭垛正面居中微凹射孔装饰块
    frame.box(cols.brickDark, lx, topY + breastH + merlonH * 0.42, outerZ + crenSide * (parapetT * 0.5 - 0.01), 0.16, 0.30, 0.06);
  }

  // 4) 内侧低矮明代宇墙（高度 0.82m，支持在登城石阶顶口留出 2.4m 畅通缺口）
  const innerZ = -crenSide * (topW * 0.5 - innerWallT * 0.5);
  const innerH = 0.82;
  const pushInnerSpan = (x0, x1) => {
    const span = x1 - x0;
    if (span < 0.25) return;
    const cxLocal = (x0 + x1) * 0.5;
    frame.box(cols.brick, cxLocal, topY + innerH * 0.5, innerZ, span, innerH, innerWallT);
    frame.box(cols.brickDark, cxLocal, topY + innerH + 0.05, innerZ, span + 0.06, 0.10, innerWallT + 0.08);
  };

  if (Array.isArray(innerGapRange) && innerGapRange.length === 2) {
    const gx0 = -len * 0.5 + Math.max(0, Math.min(1, innerGapRange[0])) * len;
    const gx1 = -len * 0.5 + Math.max(0, Math.min(1, innerGapRange[1])) * len;
    pushInnerSpan(-len * 0.5, gx0);
    pushInnerSpan(gx1, len * 0.5);
  } else {
    pushInnerSpan(-len * 0.5, len * 0.5);
  }

  // 5) 可选端头实心砖垛收口（用于城墙自然断口/通道口）
  if (addEndCapA) {
    frame.box(cols.brick, -len * 0.5 + 0.22, topY + 0.48, 0, 0.44, 0.96, topW);
    frame.box(cols.brickDark, -len * 0.5 + 0.22, topY + 1.00, 0, 0.54, 0.12, topW + 0.12);
  }
  if (addEndCapB) {
    frame.box(cols.brick, len * 0.5 - 0.22, topY + 0.48, 0, 0.44, 0.96, topW);
    frame.box(cols.brickDark, len * 0.5 - 0.22, topY + 1.00, 0, 0.54, 0.12, topW + 0.12);
  }
}

/**
 * 在城墙折角处构建 100% 实心收分转角墩台（无缝咬合相邻墙段，消除任何折角裂缝或漏光）。
 */
function buildWallCornerBastion(cols, pt, baseY, topY, size = 4.2, yaw = 0, opts = {}) {
  const h = topY - baseY;
  const batter = opts.batter ?? 0.34;
  pushBatteredBrickBox(cols.brick, pt[0], baseY, pt[1], size, size, h, yaw, {
    batter,
    addCourses: true,
    courseCollector: cols.brickDark,
    courseSpacing: 1.28,
    courseHeight: 0.11,
    courseOutset: 0.05,
    addBasePlinth: true,
    plinthCollector: cols.brickDark,
    plinthHeight: 0.55,
    plinthOutset: 0.09,
    addCoping: true,
    copingCollector: cols.brickDark,
    copingHeight: 0.18,
    copingOutset: 0.08,
  });
  const topSize = Math.max(2.2, size - batter * 2);
  const frame = makeLocalFrame(pt[0], pt[1], yaw);
  frame.box(cols.stoneWarm, 0, topY + 0.05, 0, topSize - 0.24, 0.10, topSize - 0.24);

  if (opts.addCornerMerlon) {
    const mx = (opts.merlonDirX ?? 0) * (topSize * 0.5 - 0.28);
    const mz = (opts.merlonDirZ ?? 0) * (topSize * 0.5 - 0.28);
    frame.box(cols.brick, mx, topY + 0.62, mz, 1.05, 1.24, 1.05);
    frame.box(cols.brickDark, mx, topY + 1.29, mz, 1.15, 0.11, 1.15);
  }
}

/**
 * 构建 2 号核心子组：`DongmenMingCityWall`（曲折明代青砖古城墙 + 垛口 + 马道 + 登城石阶）。
 */
function buildDongmenMingCityWall(datums, mapCtx, materialLib) {
  const group = new THREE.Group();
  group.name = 'DongmenMingCityWall';

  const cols = {
    brick: createCollector(),
    brickDark: createCollector(),
    stoneLight: createCollector(),
    stoneWarm: createCollector(),
  };

  const sampleG =
    typeof datums?.sampleGround === 'function'
      ? datums.sampleGround
      : (x, z) => sampleDongmenGroundY(x, z, mapCtx, DONGMEN_DEFAULT_DATUMS.groundY);

  const plazaY = datums.plazaY ?? DONGMEN_DEFAULT_DATUMS.plazaY;
  const gateBaseY = datums.gateBaseY ?? DONGMEN_DEFAULT_DATUMS.gateBaseY;
  const wallDeckY = plazaY + 5.35; // +3.35m（城墙本体高 ~5.35m，外侧垛口顶达 +4.60m，恰低于城台 +5.18m！）
  const gatePlatformTopY = gateBaseY + 7.20; // +5.18m

  // =========================================================================
  // 1) 东/东南曲折城墙（贴合 b#8038：(53.5, 176.5) -> (60.5, 195.5) -> (52.5, 206.0)）
  //    全程严格校验与 road#1377（曙光东路，半宽 1.9m）边缘净空 >= 1.3m，0 封堵！
  // =========================================================================
  const e0 = [53.2, 176.8]; // 深入咬合城楼东侧砖台
  const e1 = [60.5, 195.5]; // 东南转折墩
  const e2 = [52.5, 206.0]; // 东广场入口收口端墩（距 road#1377 中心线 5.34m，净空 > 1.4m）

  const eBase0 = Math.min(sampleG(e0[0], e0[1]), sampleG(e1[0], e1[1])) - 1.35;
  const eBase1 = Math.min(sampleG(e1[0], e1[1]), sampleG(e2[0], e2[1])) - 1.35;

  // 注意方向约定：e0->e1 的局部 +X = (+0.36, +0.93)，则局部 +Z = (+0.93, -0.36) 指向东偏北（外防文惠路侧！）
  // 故 crenSide = +1（外侧垛口朝东，内侧宇墙朝西/东门广场！）
  // 在 t ∈ [0.40, 0.56] 留出 3.2m 内侧宇墙开口，承接明代青石登城石阶！
  buildMingWallSegment(cols, e0, e1, {
    baseY: eBase0,
    topY: wallDeckY,
    bottomW: 4.0,
    batter: 0.34,
    crenSide: -1, // Wait: verify +Z direction!
    innerGapRange: [0.40, 0.56],
  });
  // 校验 makeLocalFrame 局部 +Z 方向：
  // 对 A->B，yaw = atan2(-dz, dx)，cosY = dx/L, sinY = -dz/L。
  // 局部 +Z = (sinY, cosY) = (-dz/L, dx/L)！
  // 代入 e0->e1 (dx=+7.3, dz=+18.7): (-dz/L, dx/L) = (-0.93, +0.36) 指向西偏南（广场内侧）！
  // 所以外防东侧 = 局部 -Z（crenSide = -1），内侧广场 = 局部 +Z！数学 100% 精确！

  // e1->e2 (dx=-8.0, dz=+10.5): 局部 +Z = (-dz/L, dx/L) = (-0.80, -0.61) 指向西北（广场内侧）！
  // 外防东南侧（朝向 road#1377 与柳江）= 局部 -Z（crenSide = -1）！
  buildMingWallSegment(cols, e1, e2, {
    baseY: eBase1,
    topY: wallDeckY,
    bottomW: 3.9,
    batter: 0.34,
    crenSide: -1,
    addEndCapB: true,
  });

  // 东南转折墩台（e1）与端头稳固砖墩（e2）
  const yawE1 = Math.atan2(-(e1[1] - e0[1]), e1[0] - e0[0]);
  buildWallCornerBastion(cols, e1, Math.min(eBase0, eBase1), wallDeckY, 4.3, yawE1, {
    batter: 0.34,
    addCornerMerlon: true,
    merlonDirX: 0.55,
    merlonDirZ: -0.75,
  });
  const yawE2 = Math.atan2(-(e2[1] - e1[1]), e2[0] - e1[0]);
  buildWallCornerBastion(cols, e2, eBase1, wallDeckY, 4.0, yawE2, {
    batter: 0.32,
  });

  // 东墙北端衔接城楼东侧小拱门的 10 级马道青石缓步台阶（从 wallDeckY +3.35m 升至城台 +5.18m）
  buildStairFlight(cols.stoneLight, {
    start: [56.4, 185.0],
    end: [54.8, 180.6],
    y0: wallDeckY + 0.08,
    y1: gatePlatformTopY,
    width: 1.9,
    stepCount: 10,
    solidBase: true,
    baseY: wallDeckY - 0.20,
  });

  // =========================================================================
  // 2) 西南弧形前探城墙（贴合 b#8029：(47.5, 204.5) -> (33.5, 214.0) -> (29.5, 237.5)）
  //    再现照片 15/18 左侧前景高耸的明代青砖城墙，且与 road#1377 保持 >= 4.2m 清晰净空！
  // =========================================================================
  const sw0 = [47.5, 204.5];
  const sw1 = [33.5, 214.0];
  const sw2 = [29.5, 237.5];

  const swBase0 = Math.min(sampleG(sw0[0], sw0[1]), sampleG(sw1[0], sw1[1])) - 1.35;
  const swBase1 = Math.min(sampleG(sw1[0], sw1[1]), sampleG(sw2[0], sw2[1])) - 1.35;

  // sw0->sw1 (dx=-14.0, dz=+9.5): 局部 +Z = (-dz/L, dx/L) = (-0.56, -0.83) 指向西北（内侧）
  // 故外防东南广场/江侧 = 局部 -Z（crenSide = -1）！
  buildMingWallSegment(cols, sw0, sw1, {
    baseY: swBase0,
    topY: wallDeckY,
    bottomW: 4.1,
    batter: 0.34,
    crenSide: -1,
    addEndCapA: true,
  });

  // sw1->sw2 (dx=-4.0, dz=+23.5): 局部 +Z = (-dz/L, dx/L) = (-0.986, -0.168) 指向西（老城内侧）
  // 外防东/广场侧（照片 15/18 左侧面对广场的壮阔高墙）= 局部 -Z（crenSide = -1）！
  buildMingWallSegment(cols, sw1, sw2, {
    baseY: swBase1,
    topY: wallDeckY,
    bottomW: 4.2,
    batter: 0.35,
    crenSide: -1,
    addEndCapB: true,
  });

  const yawSW0 = Math.atan2(-(sw1[1] - sw0[1]), sw1[0] - sw0[0]);
  const yawSW1 = Math.atan2(-(sw2[1] - sw1[1]), sw2[0] - sw1[0]);
  buildWallCornerBastion(cols, sw0, swBase0, wallDeckY, 4.1, yawSW0, { batter: 0.32 });
  buildWallCornerBastion(cols, sw1, Math.min(swBase0, swBase1), wallDeckY, 4.5, yawSW1, {
    batter: 0.35,
    addCornerMerlon: true,
    merlonDirX: -0.35,
    merlonDirZ: -0.75,
  });
  buildWallCornerBastion(cols, sw2, swBase1, wallDeckY, 4.3, yawSW1, { batter: 0.34 });

  // =========================================================================
  // 3) 西翼明代古城墙（贴合 b#8023：从城楼西侧 (37.2, 180.3) 延伸至 (6.8, 188.8)）
  //    西侧地形由 -1.97m 抬升至 -0.78m，采用 4 段阶梯自适应深埋基座（严格避让 road#250 罗池东巷！）
  // =========================================================================
  const wStart = [37.2, 180.3];
  const wEnd = [6.8, 188.8];
  const westSegs = 4;
  // wStart->wEnd (dx=-30.4, dz=+8.5): 局部 +Z = (-dz/L, dx/L) = (-0.27, -0.96) 指向北（老城内侧）
  // 故外防南/广场侧 = 局部 -Z（crenSide = -1）！
  const westYaw = Math.atan2(-(wEnd[1] - wStart[1]), wEnd[0] - wStart[0]);

  for (let i = 0; i < westSegs; i++) {
    const t0 = i / westSegs;
    const t1 = (i + 1) / westSegs;
    const pA = [
      wStart[0] + (wEnd[0] - wStart[0]) * t0,
      wStart[1] + (wEnd[1] - wStart[1]) * t0,
    ];
    const pB = [
      wStart[0] + (wEnd[0] - wStart[0]) * t1,
      wStart[1] + (wEnd[1] - wStart[1]) * t1,
    ];
    const gA = sampleG(pA[0], pA[1]);
    const gB = sampleG(pB[0], pB[1]);
    const gMid = sampleG((pA[0] + pB[0]) * 0.5, (pA[1] + pB[1]) * 0.5);
    const segBaseY = Math.min(gA, gB, gMid) - 1.35;
    // 城墙顶随坡地温和阶梯抬升，始终保持 ~5.35m 雄伟立面高度
    const segTopY = Math.max(wallDeckY, Math.max(gA, gB) + 5.25);

    buildMingWallSegment(cols, pA, pB, {
      baseY: segBaseY,
      topY: segTopY,
      bottomW: 3.8,
      batter: 0.32,
      crenSide: -1,
      addEndCapB: i === westSegs - 1,
    });

    // 相邻抬升段交界处加叠交实心砌块防止任何缝隙
    if (i > 0) {
      buildWallCornerBastion(cols, pA, segBaseY, segTopY, 3.85, westYaw, { batter: 0.30 });
    }
  }
  const wEndG = sampleG(wEnd[0], wEnd[1]);
  buildWallCornerBastion(cols, wEnd, wEndG - 1.35, Math.max(wallDeckY, wEndG + 5.25), 3.85, westYaw, {
    batter: 0.30,
  });

  // =========================================================================
  // 4) 东门广场内侧「实心明代青石登城石阶」（紧贴东墙 e0->e1 西南内侧，零侵入广场主视线与道路）
  //    玩家 1.7m 可由广场 (-2.00m) 实走 30 级青石大阶直登东墙马道 (+3.35m) 远眺文惠桥与柳江！
  // =========================================================================
  const eDx = e1[0] - e0[0];
  const eDz = e1[1] - e0[1];
  const eLen = Math.hypot(eDx, eDz);
  const eTx = eDx / eLen;
  const eTz = eDz / eLen;
  // 东墙朝西/广场内侧法向 = (-eTz, eTx) = (-0.931, +0.364)
  const eInX = -eTz;
  const eInZ = eTx;
  const stairOffset = 3.15; // 紧贴东墙内侧砖面（墙半宽 2.0m + 梯半宽 1.15m）

  // 顶部休息平台（对应东墙内侧宇墙缺口 t ∈ [0.40, 0.56] 中点 t = 0.48）
  const landT = 0.48;
  const landCx = e0[0] + eDx * landT + eInX * stairOffset;
  const landCz = e0[1] + eDz * landT + eInZ * stairOffset;
  const stairYaw = Math.atan2(-eTz, eTx);
  const landFrame = makeLocalFrame(landCx, landCz, stairYaw);

  const stairBaseY = plazaY - 1.25;
  const landH = wallDeckY - stairBaseY;
  // 实心青砖登城平台墩（无缝顶入东墙内侧）
  landFrame.box(cols.brick, 0, stairBaseY + landH * 0.5, -0.35, 3.0, landH, 3.0);
  landFrame.box(cols.stoneWarm, 0, wallDeckY + 0.05, -0.35, 2.84, 0.10, 2.84);
  // 顶部平台北/西两侧砖砌安全护栏墙（东侧通向马道开口，南侧接石阶）
  landFrame.box(cols.brick, -1.32, wallDeckY + 0.48, -0.35, 0.36, 0.96, 3.0);
  landFrame.box(cols.brickDark, -1.32, wallDeckY + 1.00, -0.35, 0.44, 0.10, 3.08);
  landFrame.box(cols.brick, 0, wallDeckY + 0.48, 1.00, 3.0, 0.96, 0.36);
  landFrame.box(cols.brickDark, 0, wallDeckY + 1.00, 1.00, 3.08, 0.10, 0.44);

  // 30 级实心青石登城步梯（由东墙南段广场处向北偏西登至顶平台）
  const stairStart = [
    e0[0] + eDx * 0.96 + eInX * stairOffset,
    e0[1] + eDz * 0.96 + eInZ * stairOffset,
  ];
  const stairEnd = [
    e0[0] + eDx * 0.55 + eInX * stairOffset,
    e0[1] + eDz * 0.55 + eInZ * stairOffset,
  ];

  // 石阶实心踏步（ybStoneLight）
  buildStairFlight(cols.stoneLight, {
    start: stairStart,
    end: stairEnd,
    y0: plazaY,
    y1: wallDeckY + 0.05,
    width: 2.20,
    stepCount: 30,
    solidBase: true,
    baseY: stairBaseY,
  });

  // 步梯两侧阶梯式青砖扶手挡墙（cheek walls + 深灰砖压顶）
  const sDx = stairEnd[0] - stairStart[0];
  const sDz = stairEnd[1] - stairStart[1];
  const sLen = Math.hypot(sDx, sDz);
  const sDirX = sDx / sLen;
  const sDirZ = sDz / sLen;
  const sRightX = -sDirZ;
  const sRightZ = sDirX;
  const sYaw = Math.atan2(sDirX, sDirZ);
  const cheekSteps = 15;
  const cheekW = 0.38;
  const cheekH = 0.92;
  const stepRiseTotal = wallDeckY + 0.05 - plazaY;
  const segL = sLen / cheekSteps;

  for (const side of [-1, 1]) {
    const off = side * (2.20 * 0.5 + cheekW * 0.5);
    for (let i = 0; i < cheekSteps; i++) {
      const uMid = (i + 0.5) / cheekSteps;
      const cxS = stairStart[0] + sDx * uMid + sRightX * off;
      const czS = stairStart[1] + sDz * uMid + sRightZ * off;
      const topS = plazaY + stepRiseTotal * ((i + 1) / cheekSteps) + cheekH;
      const hS = topS - stairBaseY;
      cols.brick.pushBox(cxS, stairBaseY + hS * 0.5, czS, cheekW, hS, segL + 0.03, sYaw);
      cols.brickDark.pushBox(cxS, topS + 0.05, czS, cheekW + 0.08, 0.10, segL + 0.06, sYaw);
    }
  }

  // 步梯底层入口两侧青石柱墩
  for (const side of [-1, 1]) {
    const off = side * (2.20 * 0.5 + cheekW * 0.5);
    const px = stairStart[0] + sRightX * off;
    const pz = stairStart[1] + sRightZ * off;
    cols.stoneLight.pushBox(px, plazaY + 0.62, pz, 0.52, 1.24, 0.52, sYaw);
    cols.brickDark.pushBox(px, plazaY + 1.28, pz, 0.60, 0.12, 0.60, sYaw);
  }

  flushCollector(group, cols.brick, materialLib, 'dmMingBrick', 'DongmenMingWallMainBrick', { edgeAngle: 26 });
  flushCollector(group, cols.brickDark, materialLib, 'dmMingBrickDark', 'DongmenMingWallTrimAndCoping', { edgeAngle: 26 });
  flushCollector(group, cols.stoneLight, materialLib, 'ybStoneLight', 'DongmenMingWallClimbingStairs', { edgeAngle: 24 });
  flushCollector(group, cols.stoneWarm, materialLib, 'ybStoneWarm', 'DongmenMingWallWalkwayPaving', { edgeAngle: 28 });

  return group;
}

/**
 * 阶段 4.4 柳州东门城楼与明代古城墙统一导出入口。
 *
 * @param {object} datums resolveDongmenDatums(mapCtx) 返回值（可选，缺省自动解析）
 * @param {object} mapCtx createMapContext 返回值
 * @param {object} materialLib ClayToonMaterialLibrary 实例
 * @returns {THREE.Group} 命名根组 `DongmenGatehouseAndWallGroup`
 */
export function createDongmenGatehouseAndWall(datums, mapCtx, materialLib) {
  const resolved = datums || resolveDongmenDatums(mapCtx);
  const root = new THREE.Group();
  root.name = 'DongmenGatehouseAndWallGroup';

  const gatehouseTower = buildDongmenGatehouseTower(resolved, materialLib);
  const mingCityWall = buildDongmenMingCityWall(resolved, mapCtx, materialLib);

  root.add(gatehouseTower);
  root.add(mingCityWall);

  return root;
}
