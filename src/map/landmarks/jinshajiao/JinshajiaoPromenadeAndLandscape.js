import { addBench } from '../../RestSpots.js';
import * as THREE from 'three';
import {
  createCollector,
  flushCol,
  createInstancedProps,
  sampleJinshajiaoShore,
  sampleShoreXAtZ,
  sampleBinjiangRoadXAtZ,
  isInJinshajiaoProtectedRoad,
  pushSolidPathRibbon,
  makeLocalFrame,
} from './JinshajiaoKit.js';

/**
 * 阶段 4.6「柳州金沙角」西侧同心圆入口广场、滨江观景长廊/遮阳亭、浮雕地标景墙、景观灯柱与椰林绿带
 * 包含 3 个独立命名子 Group：
 * 1. `JinshajiaoCircularEntrancePlaza`：
 *    - 精准落位于滨江东路西侧住宅塔群前空地 `(282, -23)`（半径 13.8m，严守 road#7 与周边高楼净空），
 *      复刻 ArcGIS 航拍图同心圆拼花入口广场 + 弧形坐凳花池 + 「金沙角」现代滨江浮雕地标景墙；
 * 2. `JinshajiaoPromenadeAndPergolas`：
 *    - 贯通南沙滩、波浪广场与北沙滩/木栈桥的滨江上层花岗岩漫步道（紧贴岸线内侧，零侵路零碰 Stage-1 护栏）；
 *    - 3 座建筑级观江遮阳廊架/白帆观景亭（南沙滩 5 跨木格栅观江长廊、中北转角双坡白帆遮阳亭、北沙滩 4 跨木廊）；
 *    - 20 根高耸白色滨江海滨风格景观灯柱 + 18 组实木石脚观江长椅 + 导视石墩；
 * 3. `JinshajiaoCoastalGreenery`：
 *    - 100% 实心 3D 实例化（InstancedMesh）海岸扇叶椰树/棕榈（波浪广场花池 + 南北沙滩上步道）与
 *      浓密亚热带多层次乔木绿带（樟树/榕树三阶绿冠 + 花灌木丛），严格对应 ArcGIS 航拍图绿带分布。
 */

function hash01(seed) {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function circleRing(cx, cz, r, segs = 36) {
  const ring = [];
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    ring.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]);
  }
  return ring;
}

/** 构造 100% 实心环形石带（带内孔，绝不叠加闪面） */
function pushAnnulusSlab(col, cx, cz, rIn, rOut, y0, y1, segs = 36) {
  const outer = circleRing(cx, cz, rOut, segs);
  const inner = circleRing(cx, cz, rIn, segs);
  col.pushExtrudedPolygon(outer, y0, y1, { holes: [inner] });
}

/** 判断二维点是否落入船形观景台本体安全避让区内（避免乔木戳穿船身甲板） */
function isNearShipDeck(x, z) {
  const dx = x - 325.0;
  const dz = z - (-11.0);
  const ang = (9.5 * Math.PI) / 180;
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  const u = dx * c + dz * s;
  const v = -dx * s + dz * c;
  return u >= -11.5 && u <= 33.5 && Math.abs(v) <= 10.2;
}

/**
 * 构建现代钢木观江长廊遮阳亭（实心花岗岩台基 + 钢柱 + 横梁 + 实木遮阳百叶格栅 + 内置长凳）。
 */
function pushRiversidePergola(cols, cx, cz, yaw, baseY, foundY, bays = 5, bayLen = 3.2, depth = 3.8, height = 3.25) {
  const { stoneLightCol, stoneDarkCol, woodCol, steelCol, canopyWhiteCol } = cols;
  const frame = makeLocalFrame(cx, cz, yaw);
  const totalLen = bays * bayLen;
  const halfL = totalLen * 0.5;
  const halfD = depth * 0.5;

  // 1) 实心花岗岩铺装台基（深埋至 foundY）
  const plinthRing = [
    frame.xz(-halfL - 0.55, -halfD - 0.55),
    frame.xz(halfL + 0.55, -halfD - 0.55),
    frame.xz(halfL + 0.55, halfD + 0.55),
    frame.xz(-halfL - 0.55, halfD + 0.55),
  ];
  stoneLightCol.pushExtrudedPolygon(plinthRing, foundY, baseY + 0.16);

  // 2) 前后两排现代钢柱与石柱脚
  for (let i = 0; i <= bays; i++) {
    const lx = -halfL + i * bayLen;
    for (const side of [-1, 1]) {
      const lz = side * (halfD - 0.25);
      frame.box(stoneDarkCol, lx, baseY + 0.28, lz, 0.42, 0.28, 0.42);
      frame.box(steelCol, lx, baseY + 0.16 + height * 0.5, lz, 0.18, height, 0.18);
    }
    // 顶部横向钢主梁
    frame.box(steelCol, lx, baseY + 0.16 + height + 0.08, 0, 0.18, 0.22, depth + 0.55);
  }

  // 3) 前后纵向边梁与白色挑檐
  for (const side of [-1, 1]) {
    const lz = side * (halfD + 0.15);
    frame.box(canopyWhiteCol, 0, baseY + 0.16 + height + 0.16, lz, totalLen + 0.85, 0.24, 0.26);
  }

  // 4) 顶部均匀排布实木遮阳百叶格栅条（产生清晰锐利的建筑白膜条纹投影！）
  const louverCount = Math.max(8, Math.round(totalLen / 0.48));
  for (let k = 0; k <= louverCount; k++) {
    const lx = -halfL - 0.25 + ((totalLen + 0.5) * k) / louverCount;
    frame.box(woodCol, lx, baseY + 0.16 + height + 0.22, 0, 0.11, 0.14, depth + 0.25);
  }

  // 5) 内置背江观景木长凳（分布在偶数跨）
  for (let i = 0; i < bays; i++) {
    if (i % 2 !== 0 && bays > 3) continue;
    const lx = -halfL + (i + 0.5) * bayLen;
    const lz = -halfD + 0.72;
    frame.box(stoneDarkCol, lx - 0.85, baseY + 0.36, lz, 0.18, 0.40, 0.48);
    frame.box(stoneDarkCol, lx + 0.85, baseY + 0.36, lz, 0.18, 0.40, 0.48);
    frame.box(woodCol, lx, baseY + 0.58, lz, bayLen - 0.65, 0.09, 0.54);
    frame.box(woodCol, lx, baseY + 0.90, lz - 0.22, bayLen - 0.65, 0.24, 0.08);
  }
}

/**
 * 构建中北转角现代「白帆波浪遮阳观景亭」（双曲面折面实心白帆顶 + V 形钢柱 + 木甲板）。
 */
function pushSailCanopyPavilion(cols, cx, cz, yaw, baseY, foundY) {
  const { stoneLightCol, stoneDarkCol, woodCol, steelCol, canopyWhiteCol, canopyBlueCol } = cols;
  const frame = makeLocalFrame(cx, cz, yaw);

  // 八角形实心花岗岩台基 + 防腐木甲板面
  const hex = (r) => {
    const ring = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      ring.push(frame.xz(Math.cos(a) * r, Math.sin(a) * r));
    }
    return ring;
  };
  stoneLightCol.pushExtrudedPolygon(hex(5.6), foundY, baseY + 0.22);
  woodCol.pushExtrudedPolygon(hex(4.8), baseY + 0.22, baseY + 0.32);

  // 4 组 V 形不锈钢斜撑主柱
  const colPts = [
    [-3.3, -2.6],
    [3.3, -2.6],
    [3.3, 2.6],
    [-3.3, 2.6],
  ];
  for (const [lx, lz] of colPts) {
    const foot = frame.pt(lx * 0.82, baseY + 0.28, lz * 0.82);
    const head1 = frame.pt(lx, baseY + 3.85, lz);
    const head2 = frame.pt(lx * 0.48, baseY + 4.35, lz * 0.95);
    stoneDarkCol.pushCylinder(foot[0], baseY + 0.24, foot[2], 0.30, 0.26, 0.24, 8);
    steelCol.pushTube(foot, head1, 0.09, 8);
    steelCol.pushTube(foot, head2, 0.08, 8);
  }

  // 实心双翼昂起白帆遮阳篷（厚 0.22m 全封闭斜棱台，零单面！）
  const roofRing = [
    frame.xz(-5.1, -3.9),
    frame.xz(0.0, -4.4),
    frame.xz(5.1, -3.9),
    frame.xz(5.1, 3.9),
    frame.xz(0.0, 4.4),
    frame.xz(-5.1, 3.9),
  ];
  const topYFn = (wx, wz) => {
    const [lx, lz] = frame.toLocal(wx, wz);
    // 两侧微上扬如白帆迎风，中央略收拢排水
    return baseY + 4.25 + 0.55 * Math.abs(lx / 5.1) + 0.28 * (lz / 4.4);
  };
  const bottomYFn = (wx, wz) => topYFn(wx, wz) - 0.22;
  canopyWhiteCol.pushExtrudedPolygon(roofRing, baseY + 3.8, baseY + 4.8, {
    topYFn,
    bottomYFn,
  });

  // 帆顶中央海蓝色脊骨饰条
  canopyBlueCol.pushBox(cx, baseY + 4.32, cz, 0.32, 0.16, 8.6, yaw);

  // 亭内中心圆形木石休坐岛
  const cPos = frame.xz(0, 0);
  stoneDarkCol.pushCylinder(cPos[0], baseY + 0.30, cPos[2], 1.55, 1.50, 0.42, 16);
  woodCol.pushCylinder(cPos[0], baseY + 0.72, cPos[2], 1.62, 1.62, 0.09, 16);
}

/**
 * 构建一盏高耸白色滨江海滨景观灯柱（实心石座 + 变径白灯杆 + 弧形挑臂 + 玻璃灯具）。
 */
function pushWaterfrontLampPost(cols, x, baseY, z, armDirX, armDirZ) {
  const { stoneDarkCol, lampWhiteCol, steelCol, glassCol } = cols;
  stoneDarkCol.pushCylinder(x, baseY - 0.25, z, 0.32, 0.26, 0.65, 8);
  lampWhiteCol.pushCylinder(x, baseY + 0.38, z, 0.12, 0.068, 5.95, 8);
  const pTop = [x, baseY + 6.28, z];
  const pMid = [x + armDirX * 0.65, baseY + 6.62, z + armDirZ * 0.65];
  const pTip = [x + armDirX * 1.25, baseY + 6.54, z + armDirZ * 1.25];
  steelCol.pushTube(pTop, pMid, 0.048, 6);
  steelCol.pushTube(pMid, pTip, 0.042, 6);
  // 顶帽与玻璃灯罩
  lampWhiteCol.pushCylinder(pTip[0], pTip[1] - 0.06, pTip[2], 0.26, 0.16, 0.12, 8);
  glassCol.pushCylinder(pTip[0], pTip[1] - 0.24, pTip[2], 0.16, 0.22, 0.18, 8);
}

/**
 * 构建一套实心原型几何体用于高效实例化（InstancedMesh）海岸棕榈与亚热带乔木。
 */
function buildPalmCrownGeometry() {
  const col = createCollector();
  // 中心果穗核球
  col.pushCylinder(0, -0.15, 0, 0.24, 0.34, 0.45, 8);
  // 10 片呈双层舒展下垂弧形的 3D 实心厚叶扇（完全封闭，零纸片！）
  const fronds = 10;
  for (let i = 0; i < fronds; i++) {
    const layer = i % 2;
    const ang = (i / fronds) * Math.PI * 2 + layer * 0.18;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    const len = layer === 0 ? 2.55 : 1.95;
    const rise = layer === 0 ? 0.55 : 1.15;
    const droop = layer === 0 ? -0.45 : 0.25;
    // 3 段折弯实心叶羽
    const segs = [
      { r0: 0.18, r1: len * 0.38, y0: 0.18, y1: rise, w0: 0.22, w1: 0.48 },
      { r0: len * 0.38, r1: len * 0.76, y0: rise, y1: rise * 0.55 + droop * 0.3, w0: 0.48, w1: 0.40 },
      { r0: len * 0.76, r1: len, y0: rise * 0.55 + droop * 0.3, y1: droop, w0: 0.40, w1: 0.12 },
    ];
    const tx = -sa;
    const tz = ca;
    const thick = 0.09;
    for (const s of segs) {
      const p0L = [ca * s.r0 - tx * s.w0, s.y0, sa * s.r0 - tz * s.w0];
      const p0R = [ca * s.r0 + tx * s.w0, s.y0, sa * s.r0 + tz * s.w0];
      const p1L = [ca * s.r1 - tx * s.w1, s.y1, sa * s.r1 - tz * s.w1];
      const p1R = [ca * s.r1 + tx * s.w1, s.y1, sa * s.r1 + tz * s.w1];
      const b0L = [p0L[0], p0L[1] - thick, p0L[2]];
      const b0R = [p0R[0], p0R[1] - thick, p0R[2]];
      const b1L = [p1L[0], p1L[1] - thick, p1L[2]];
      const b1R = [p1R[0], p1R[1] - thick, p1R[2]];
      col.pushQuad(p0L, p1L, p1R, p0R, [0, 1, 0]);
      col.pushQuad(b0L, b0R, b1R, b1L, [0, -1, 0]);
      col.pushQuad(b0L, b1L, p1L, p0L, [-tx, 0, -tz]);
      col.pushQuad(b0R, p0R, p1R, b1R, [tx, 0, tz]);
      col.pushQuad(b1L, b1R, p1R, p1L, [ca, 0, sa]);
    }
  }
  return col.toGeometry();
}

function buildBroadleafCanopyGeometry() {
  // 多球叠合的雕塑感建筑乔木树冠（白膜下如建筑师木模精雕，三渲二下如宫崎骏蓬松绿荫）
  const col = createCollector();
  const puffs = [
    { x: 0.0, y: 0.8, z: 0.0, r: 2.15, h: 1.95 },
    { x: 1.15, y: 0.35, z: 0.65, r: 1.45, h: 1.45 },
    { x: -1.10, y: 0.45, z: 0.72, r: 1.50, h: 1.48 },
    { x: 0.15, y: 0.40, z: -1.20, r: 1.55, h: 1.50 },
    { x: -0.75, y: 1.35, z: -0.40, r: 1.35, h: 1.30 },
    { x: 0.82, y: 1.25, z: -0.32, r: 1.28, h: 1.25 },
  ];
  for (const pf of puffs) {
    // 实心多面球体（下锥 + 中鼓 + 上锥，8 棱干净雕塑折面）
    col.pushCylinder(pf.x, pf.y - pf.h * 0.45, pf.z, pf.r * 0.42, pf.r, pf.h * 0.45, 8);
    col.pushCylinder(pf.x, pf.y, pf.z, pf.r, pf.r * 0.86, pf.h * 0.35, 8);
    col.pushCylinder(pf.x, pf.y + pf.h * 0.35, pf.z, pf.r * 0.86, pf.r * 0.25, pf.h * 0.35, 8);
  }
  return col.toGeometry();
}

function buildTrunkGeometry() {
  const col = createCollector();
  // 带根颈微外扩的 8 棱实心树干（向下延伸 -0.45m 绝不悬空）
  col.pushCylinder(0, -0.45, 0, 0.30, 0.19, 0.95, 8);
  col.pushCylinder(0, 0.50, 0, 0.19, 0.13, 2.85, 8);
  return col.toGeometry();
}

function buildShrubGeometry() {
  const col = createCollector();
  col.pushCylinder(0, -0.18, 0, 0.85, 1.05, 0.52, 8);
  col.pushCylinder(0, 0.34, 0, 1.05, 0.55, 0.42, 8);
  col.pushCylinder(0.65, -0.15, 0.40, 0.55, 0.70, 0.42, 7);
  col.pushCylinder(0.65, 0.27, 0.40, 0.70, 0.30, 0.32, 7);
  return col.toGeometry();
}

/**
 * 构建金沙角同心圆入口广场、滨江漫步道与遮阳亭、椰林乔木绿带模块。
 */
export function createJinshajiaoPromenadeAndLandscape(datums, _mapCtx, materialLib) {
  const modGroup = new THREE.Group();
  modGroup.name = 'JinshajiaoPromenadeAndLandscapeModule';

  const circGroup = new THREE.Group();
  circGroup.name = 'JinshajiaoCircularEntrancePlaza';
  modGroup.add(circGroup);

  const promGroup = new THREE.Group();
  promGroup.name = 'JinshajiaoPromenadeAndPergolas';
  modGroup.add(promGroup);

  const greenGroup = new THREE.Group();
  greenGroup.name = 'JinshajiaoCoastalGreenery';
  modGroup.add(greenGroup);

  const foundY = datums.groundY - 1.10; // -3.30m
  const plazaY = datums.plazaY;         // -1.90m
  const circY = datums.circularPlazaY;  // -1.94m

  // ── 1. 西侧同心圆入口广场与「金沙角」滨江浮雕地标景墙 ───────────────────────────
  {
    const stoneLightCol = createCollector();
    const stoneWarmCol = createCollector();
    const stoneDarkCol = createCollector();
    const woodCol = createCollector();
    const goldCol = createCollector();
    const bluePlaqueCol = createCollector();
    const canopyWhiteCol = createCollector();

    const cx = 282.0;
    const cz = -23.0;
    const outerR = 13.8;

    // 底层同心圆实心石台基（深埋至 foundY）
    stoneLightCol.pushExtrudedPolygon(circleRing(cx, cz, outerR, 40), foundY, circY);

    // 4 道交替深浅花岗岩同心圆环（精确复刻 ArcGIS 航拍图左侧标志性同心圆广场！）
    pushAnnulusSlab(stoneDarkCol, cx, cz, 10.6, 13.4, circY - 0.04, circY + 0.032, 40);
    pushAnnulusSlab(stoneWarmCol, cx, cz, 7.6, 10.4, circY - 0.04, circY + 0.024, 36);
    pushAnnulusSlab(stoneDarkCol, cx, cz, 4.4, 7.4, circY - 0.04, circY + 0.032, 32);
    // 中心圆心徽章台
    stoneWarmCol.pushCylinder(cx, circY - 0.04, cz, 4.2, 4.2, 0.075, 28);
    goldCol.pushCylinder(cx, circY + 0.03, cz, 1.35, 1.25, 0.055, 16);

    // 东侧引道连接条带（指向滨江东路西缘，提前停在 road#7 安全线外）
    const linkPts = [
      [cx + 12.2, cz + 1.4],
      [cx + 16.5, cz + 2.2],
    ];
    if (!isInJinshajiaoProtectedRoad(linkPts[1][0], linkPts[1][1], 1.5)) {
      pushSolidPathRibbon(stoneLightCol, linkPts, 5.2, foundY, circY + 0.01);
    }

    // 西北弧形石座花池长凳（围绕同心圆外缘）
    for (const [aStart, aEnd] of [
      [Math.PI * 0.62, Math.PI * 0.96],
      [Math.PI * 1.12, Math.PI * 1.46],
    ]) {
      const arcPts = [];
      for (let i = 0; i <= 10; i++) {
        const a = aStart + ((aEnd - aStart) * i) / 10;
        arcPts.push([cx + Math.cos(a) * (outerR - 0.85), cz + Math.sin(a) * (outerR - 0.85)]);
      }
      pushSolidPathRibbon(stoneWarmCol, arcPts, 0.62, foundY, circY + 0.46);
      pushSolidPathRibbon(woodCol, arcPts, 0.44, circY + 0.46, circY + 0.54);
    }

    // 「金沙角」现代滨江浮雕地标景墙（位于广场南西侧醒目端景，面对入园人流）
    const wf = makeLocalFrame(cx - 5.2, cz + 10.8, 0.46);
    // 阶梯底座
    wf.box(stoneDarkCol, 0, (foundY + circY + 0.42) * 0.5, 0, 9.6, circY + 0.42 - foundY, 1.45);
    // 主立面石墙（带层叠波浪切角轮廓）
    wf.box(canopyWhiteCol, 0, circY + 0.42 + 1.45, 0, 8.6, 2.90, 0.68);
    wf.box(stoneWarmCol, -2.4, circY + 0.42 + 1.75, 0.06, 3.4, 3.50, 0.58);
    // 景墙正面凹框浮雕海蓝衬底 + 立体金色「金沙角」浮雕字块与波浪饰条
    wf.box(bluePlaqueCol, 0.9, circY + 2.05, 0.36, 4.8, 1.35, 0.08);
    for (let k = 0; k < 3; k++) {
      wf.box(goldCol, -0.35 + k * 1.25, circY + 2.08, 0.42, 0.72, 0.76, 0.08);
    }
    // 顶部波浪形白色压檐
    wf.box(canopyWhiteCol, 0, circY + 3.42, 0, 9.0, 0.18, 0.86);
    // 底部波浪浮雕横线
    wf.box(goldCol, 0.9, circY + 1.12, 0.36, 5.2, 0.10, 0.06);

    flushCol(circGroup, stoneLightCol, 'cbdPlazaLight', materialLib, 'CircularPlazaGraniteBase', { edgeAngle: 28 });
    flushCol(circGroup, stoneWarmCol, 'fqStoneWarm', materialLib, 'CircularPlazaWarmRingsAndBenches', { edgeAngle: 26 });
    flushCol(circGroup, stoneDarkCol, 'fqStoneDark', materialLib, 'CircularPlazaDarkConcentricRings', { edgeAngle: 26 });
    flushCol(circGroup, woodCol, 'fqWood', materialLib, 'CircularPlazaTimberSeats', { edgeAngle: 26 });
    flushCol(circGroup, canopyWhiteCol, 'fqTowerWhite', materialLib, 'JinshajiaoReliefWallBody', { edgeAngle: 24 });
    flushCol(circGroup, bluePlaqueCol, 'ybPlaqueBlue', materialLib, 'JinshajiaoReliefWallPanel', { edgeAngle: 24 });
    flushCol(circGroup, goldCol, 'cbdSignGold', materialLib, 'JinshajiaoReliefWallGoldEmblem', { edgeAngle: 24 });
  }

  // ── 2. 滨江上层花岗岩漫步道、3 座观江遮阳廊架/白帆亭、20 根滨江灯柱与长椅 ──────
  {
    const pCols = {
      stoneLightCol: createCollector(),
      stoneDarkCol: createCollector(),
      woodCol: createCollector(),
      steelCol: createCollector(),
      canopyWhiteCol: createCollector(),
      canopyBlueCol: createCollector(),
      lampWhiteCol: createCollector(),
      glassCol: createCollector(),
    };

    // 1) 南沙滩上层滨江花岗岩漫步道（沿岸线内侧 d = -3.8m，宽 6.6m，严密连接波浪广场与南滨江路）
    const southPromPts = [];
    for (let s = 66; s <= 176; s += 5.5) {
      const sh = sampleJinshajiaoShore(s);
      const px = sh.x - sh.nx * 3.85;
      const pz = sh.z - sh.nz * 3.85;
      if (!isInJinshajiaoProtectedRoad(px, pz, 2.2)) {
        southPromPts.push([px, pz]);
      }
    }
    pushSolidPathRibbon(pCols.stoneLightCol, southPromPts, 3.35, foundY, plazaY);
    // 漫步道内侧深灰石缘压条
    const southCurbPts = [];
    for (let s = 68; s <= 174; s += 5.5) {
      const sh = sampleJinshajiaoShore(s);
      const px = sh.x - sh.nx * 7.35;
      const pz = sh.z - sh.nz * 7.35;
      if (!isInJinshajiaoProtectedRoad(px, pz, 1.8)) {
        southCurbPts.push([px, pz]);
      }
    }
    pushSolidPathRibbon(pCols.stoneDarkCol, southCurbPts, 0.32, foundY, plazaY + 0.14);

    // 2) 北沙滩及木栈桥上层滨江花岗岩漫步道（s = 248 .. 348，宽 6.2m）
    const northPromPts = [];
    for (let s = 248; s <= 348; s += 5.0) {
      const sh = sampleJinshajiaoShore(s);
      const px = sh.x - sh.nx * 3.65;
      const pz = sh.z - sh.nz * 3.65;
      if (!isInJinshajiaoProtectedRoad(px, pz, 2.2)) {
        northPromPts.push([px, pz]);
      }
    }
    pushSolidPathRibbon(pCols.stoneLightCol, northPromPts, 3.15, foundY, plazaY);

    // 3) 西侧林荫景观游步道（沿滨江东路东侧绿带外缘蜿蜒串联南/中/北三区）
    const westWalkPts = [];
    for (let z = 104; z >= -98; z -= 8) {
      const rx = sampleBinjiangRoadXAtZ(z);
      const sx = sampleShoreXAtZ(z);
      if (rx === null || sx === null) continue;
      const wx = rx + 11.4;
      if (wx < sx - 12 && !isInJinshajiaoProtectedRoad(wx, z, 2.2) && !isNearShipDeck(wx, z)) {
        westWalkPts.push([wx, z]);
      } else if (westWalkPts.length >= 2) {
        pushSolidPathRibbon(pCols.stoneLightCol, westWalkPts, 1.65, foundY, plazaY - 0.02);
        westWalkPts.length = 0;
      } else {
        westWalkPts.length = 0;
      }
    }
    if (westWalkPts.length >= 2) {
      pushSolidPathRibbon(pCols.stoneLightCol, westWalkPts, 1.65, foundY, plazaY - 0.02);
    }

    // 4) 3 座建筑级滨江遮阳廊架与现代白帆观景亭
    // (a) 南沙滩观沙木格栅长廊（5 跨 16m，俯瞰南侧大沙滩）
    {
      const sh = sampleJinshajiaoShore(126);
      const px = sh.x - sh.nx * 9.8;
      const pz = sh.z - sh.nz * 9.8;
      const yaw = Math.atan2(-sh.tz, sh.tx);
      if (!isInJinshajiaoProtectedRoad(px, pz, 3.5)) {
        pushRiversidePergola(pCols, px, pz, yaw, plazaY, foundY, 5, 3.2, 3.8, 3.25);
      }
    }
    // (b) 波浪广场与北沙滩转角「白帆观景亭」（现代双翼白帆顶 + 木甲板）
    {
      const sh = sampleJinshajiaoShore(254);
      const px = sh.x - sh.nx * 10.8;
      const pz = sh.z - sh.nz * 10.8;
      const yaw = Math.atan2(-sh.nz, sh.nx);
      if (!isInJinshajiaoProtectedRoad(px, pz, 3.5)) {
        pushSailCanopyPavilion(pCols, px, pz, yaw, plazaY, foundY);
      }
    }
    // (c) 北沙滩观江木格栅长廊（4 跨 12.8m，俯瞰北沙滩与对岸蟠龙山）
    {
      const sh = sampleJinshajiaoShore(298);
      const px = sh.x - sh.nx * 9.4;
      const pz = sh.z - sh.nz * 9.4;
      const yaw = Math.atan2(-sh.tz, sh.tx);
      if (!isInJinshajiaoProtectedRoad(px, pz, 3.5)) {
        pushRiversidePergola(pCols, px, pz, yaw, plazaY, foundY, 4, 3.2, 3.6, 3.15);
      }
    }

    // 5) 20 根高耸白色滨江海滨景观灯柱（沿南步道、波浪广场滨江边与北步道均布）
    const lampArcS = [
      76, 94, 112, 130, 148, 166,          // 南沙滩上步道 6 根
      184, 200, 216, 232, 246,             // 波浪广场滨江边 5 根
      264, 280, 296, 312, 328, 344,        // 北沙滩及栈桥步道 6 根
    ];
    for (const s of lampArcS) {
      const sh = sampleJinshajiaoShore(s);
      const lx = sh.x - sh.nx * 2.15;
      const lz = sh.z - sh.nz * 2.15;
      if (!isInJinshajiaoProtectedRoad(lx, lz, 2.0) && !isNearShipDeck(lx, lz)) {
        pushWaterfrontLampPost(pCols, lx, plazaY, lz, sh.nx, sh.nz);
      }
    }
    // 同心圆广场外缘 3 根迎宾灯柱
    for (const ang of [Math.PI * 0.22, Math.PI * 1.02, Math.PI * 1.72]) {
      const lx = 282.0 + Math.cos(ang) * 12.8;
      const lz = -23.0 + Math.sin(ang) * 12.8;
      if (!isInJinshajiaoProtectedRoad(lx, lz, 2.0)) {
        pushWaterfrontLampPost(pCols, lx, circY, lz, -Math.cos(ang), -Math.sin(ang));
      }
    }

    // 6) 16 组现代木石滨江观江长椅（面向柳江）
    for (const s of [84, 102, 120, 138, 156, 192, 208, 224, 240, 272, 288, 304, 320, 336]) {
      const sh = sampleJinshajiaoShore(s);
      const bx = sh.x - sh.nx * 5.2;
      const bz = sh.z - sh.nz * 5.2;
      if (isInJinshajiaoProtectedRoad(bx, bz, 2.0) || isNearShipDeck(bx, bz)) continue;
      const yaw = Math.atan2(-sh.tz, sh.tx);
      addBench(promGroup, bx, plazaY + 0.51, bz, yaw, 2.10, '金沙角观江椅');
    const bf = makeLocalFrame(bx, bz, yaw);
      bf.box(pCols.stoneDarkCol, -0.78, plazaY + 0.20, 0, 0.22, 0.44, 0.54);
      bf.box(pCols.stoneDarkCol, 0.78, plazaY + 0.20, 0, 0.22, 0.44, 0.54);
      bf.box(pCols.woodCol, 0, plazaY + 0.46, 0, 2.10, 0.10, 0.58);
      bf.box(pCols.woodCol, 0, plazaY + 0.78, -0.24, 2.10, 0.24, 0.08);
    }

    flushCol(promGroup, pCols.stoneLightCol, 'cbdPlazaLight', materialLib, 'PromenadeGraniteWalkways', { edgeAngle: 28 });
    flushCol(promGroup, pCols.stoneDarkCol, 'fqStoneDark', materialLib, 'PromenadeCurbsAndBases', { edgeAngle: 26 });
    flushCol(promGroup, pCols.woodCol, 'fqWood', materialLib, 'PromenadePergolaLouversAndBenches', { edgeAngle: 26 });
    flushCol(promGroup, pCols.steelCol, 'cbdBubugaoSilver', materialLib, 'PromenadePergolaSteelFrame', {
      softEdges: true,
      edgeAngle: 30,
    });
    flushCol(promGroup, pCols.canopyWhiteCol, 'fqCanopyWhite', materialLib, 'PromenadeSailCanopyWhite', { edgeAngle: 24 });
    flushCol(promGroup, pCols.canopyBlueCol, 'fqCanopyBlue', materialLib, 'PromenadeSailCanopyBlueTrim', { edgeAngle: 26 });
    flushCol(promGroup, pCols.lampWhiteCol, 'bridgeTowerWhite', materialLib, 'WaterfrontLampPostsWhite', {
      softEdges: true,
      edgeAngle: 32,
    });
    flushCol(promGroup, pCols.glassCol, 'cbdDiwangGlass', materialLib, 'WaterfrontLampLuminaires', { edges: false });
  }

  // ── 3. 滨江椰林棕榈与亚热带多层次乔木绿带（100% 实心 InstancedMesh） ───────────
  {
    const palmTrunkMats = [];
    const palmCrownMats = [];
    const treeTrunkMats = [];
    const canopyDarkMats = [];
    const canopyMidMats = [];
    const canopyLightMats = [];
    const shrubFlowerMats = [];

    const addPalm = (x, z, baseY, height = 7.6, rotY = 0) => {
      if (isInJinshajiaoProtectedRoad(x, z, 2.2) || isNearShipDeck(x, z)) return;
      const scaleH = height / 3.35;
      palmTrunkMats.push({ x, y: baseY, z, rotY, sx: 0.78, sy: scaleH, sz: 0.78 });
      const crownScale = 0.85 + (height - 6.5) * 0.08;
      palmCrownMats.push({ x, y: baseY + height, z, rotY, sx: crownScale, sy: crownScale, sz: crownScale });
    };

    // (a) 波浪广场 4 座椭圆花池内的标志性海岸扇叶棕榈（8 株）
    const plazaPalms = [
      [316.2, 15.8, 7.6, 0.3],
      [318.8, 25.4, 8.2, 1.4],
      [343.2, 17.5, 7.8, 2.3],
      [345.8, 28.0, 8.0, 3.6],
      [363.2, 35.0, 6.8, 2.9],
      [366.2, -27.5, 8.1, 0.7],
      [369.5, -21.2, 7.4, 1.9],
      [338.0, -25.0, 7.5, 4.2],
    ];
    for (const [px, pz, h, a] of plazaPalms) {
      addPalm(px, pz, plazaY + 0.45, h, a);
    }

    // (b) 南北人工沙滩上步道沿线椰林棕榈（避开 3 处廊架与白帆亭中心，形成浪漫滨江海滨天际线）
    const pergolaAvoid = [
      { s: 126, dIn: 9.8, r: 9.5 },
      { s: 254, dIn: 10.8, r: 7.5 },
      { s: 298, dIn: 9.4, r: 8.5 },
    ].map((p) => {
      const sh = sampleJinshajiaoShore(p.s);
      return { x: sh.x - sh.nx * p.dIn, z: sh.z - sh.nz * p.dIn, r: p.r };
    });
    const beachPalmArcS = [80, 92, 104, 114, 138, 150, 162, 169, 266, 278, 287, 310, 322, 332];
    for (let i = 0; i < beachPalmArcS.length; i++) {
      const sh = sampleJinshajiaoShore(beachPalmArcS[i]);
      const px = sh.x - sh.nx * 5.8;
      const pz = sh.z - sh.nz * 5.8;
      if (pergolaAvoid.some((pa) => Math.hypot(px - pa.x, pz - pa.z) < pa.r)) continue;
      addPalm(px, pz, plazaY, 7.2 + hash01(i + 11) * 1.8, hash01(i + 37) * Math.PI * 2);
    }

    // (c) 复刻 ArcGIS 航拍图南北两翼浓密亚热带乔木绿带（北绿带 z:-58..-18、南绿带 z:30..108）
    const pushTreeBelt = (zMin, zMax, seedBase, densityStep = 7.2) => {
      let seed = seedBase;
      for (let z = zMin; z <= zMax; z += densityStep) {
        const rx = sampleBinjiangRoadXAtZ(z);
        const sx = sampleShoreXAtZ(z);
        if (rx === null || sx === null) continue;
        // 在滨江东路安全线外与波浪广场/步道之间的绿带纵深内多层排布
        const beltStart = rx + 10.5;
        const beltEnd = Math.min(sx - 11.0, z < -15 ? sx - 16.0 : rx + 34.0);
        for (let x = beltStart; x <= beltEnd; x += densityStep) {
          seed += 1;
          const jx = x + (hash01(seed * 3.1) - 0.5) * 3.6;
          const jz = z + (hash01(seed * 7.3) - 0.5) * 3.6;
          if (isInJinshajiaoProtectedRoad(jx, jz, 2.6)) continue;
          if (isNearShipDeck(jx, jz)) continue;
          // 避开南/北遮阳长廊与白帆亭占地
          const sh = sampleJinshajiaoShore(z < 0 ? 278 : 126);
          if (Math.hypot(jx - (sh.x - sh.nx * 9.8), jz - (sh.z - sh.nz * 9.8)) < 9.5) continue;

          const sc = 0.85 + hash01(seed * 11.7) * 0.72;
          const trunkH = 2.6 + hash01(seed * 5.9) * 1.4;
          const rotY = hash01(seed * 13.3) * Math.PI * 2;
          const baseY = datums.groundY;
          treeTrunkMats.push({ x: jx, y: baseY, z: jz, rotY, sx: sc * 0.9, sy: trunkH / 2.85, sz: sc * 0.9 });
          const canopyItem = { x: jx, y: baseY + trunkH, z: jz, rotY, sx: sc, sy: sc * 0.95, sz: sc };
          const bucket = seed % 3;
          if (bucket === 0) canopyDarkMats.push(canopyItem);
          else if (bucket === 1) canopyMidMats.push(canopyItem);
          else canopyLightMats.push(canopyItem);

          // 树下点缀立体花灌木丛
          if (seed % 3 === 0) {
            const fx = jx + (hash01(seed * 17.1) - 0.5) * 3.2;
            const fz = jz + (hash01(seed * 19.3) - 0.5) * 3.2;
            if (!isInJinshajiaoProtectedRoad(fx, fz, 2.2) && !isNearShipDeck(fx, fz)) {
              const fsc = 0.75 + hash01(seed * 23.1) * 0.45;
              shrubFlowerMats.push({ x: fx, y: baseY + 0.05, z: fz, rotY, sx: fsc, sy: fsc, sz: fsc });
            }
          }
        }
      }
    };

    // 北侧浓荫绿带（波浪广场北缘至北沙滩后方，复刻航拍图大块深绿林冠！）
    pushTreeBelt(-88, -22, 101, 6.8);
    // 南侧浓荫绿带（波浪广场西南缘至南沙滩后方，复刻航拍图大块浓荫！）
    pushTreeBelt(26, 104, 401, 6.8);

    const trunkGeo = buildTrunkGeometry();
    const palmCrownGeo = buildPalmCrownGeometry();
    const canopyGeo = buildBroadleafCanopyGeometry();
    const shrubGeo = buildShrubGeometry();

    createInstancedProps(trunkGeo, materialLib.get('fqWood'), palmTrunkMats, 'CoastalPalmTrunks', { group: greenGroup });
    createInstancedProps(palmCrownGeo, materialLib.get('cbdPalmFrond'), palmCrownMats, 'CoastalPalmFrondCrowns', { group: greenGroup });
    createInstancedProps(trunkGeo, materialLib.get('ybTimberDark'), treeTrunkMats, 'SubtropicalTreeTrunks', { group: greenGroup });
    createInstancedProps(canopyGeo, materialLib.get('ybForestDark'), canopyDarkMats, 'SubtropicalCanopyDark', { group: greenGroup });
    createInstancedProps(canopyGeo, materialLib.get('ybForestMid'), canopyMidMats, 'SubtropicalCanopyMid', { group: greenGroup });
    createInstancedProps(canopyGeo, materialLib.get('fqFoliage'), canopyLightMats, 'SubtropicalCanopyLight', { group: greenGroup });
    createInstancedProps(shrubGeo, materialLib.get('cbdFlower'), shrubFlowerMats, 'CoastalFloweringShrubs', { group: greenGroup });
  }

  return modGroup;
}
