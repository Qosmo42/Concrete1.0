import { addBenchRow } from '../../RestSpots.js';
import * as THREE from 'three';
import {
  createCollector,
  addMeshWithEdges,
  createInstancedProps,
  ensureCCW,
  sampleBaishaShore,
  sampleBaishaBandX,
  isPointClearOfRoads,
  BAISHA_BRIDGE_SOUTH_CLEAR_Z,
} from './BaishaPlazaKit.js';
import { SAIL_PAVILION_SPECS, isInsideWestStairZone } from './BaishaSailPavilions.js';

/**
 * 阶段 4.6 模块 C：白沙滨江绿地草坪台地、曲折亲水漫步道、层次树阵与景观照明设施
 * 包含 2 个独立命名子 THREE.Group：
 * 1. `RiversideLawnTerracesAndWalkways`：
 *    - 白沙大桥东桥头南侧开阔观桥暖石广场（对应 ArcGIS 航拍白沙大桥下南侧开阔地坪，严格退让桥面南缘 >= 8m）；
 *    - 北段与南段滨江多层次绿地台地（实心挡石收边 + 绿坪顶面，杜绝与 Stage-1 公园薄层闪面）；
 *    - 贯通南北的 3.4m 宽曲折滨江亲水慢行步道 + 沿江路西侧生态绿化隔离台地。
 * 2. `WaterfrontTreeGrovesAndFurniture`：
 *    - 高精度建筑沙盘风格多层次乔木树阵（InstancedMesh：深绿/中绿/浅绿三阶树冠 + 实心树干），
 *      精准复刻 ArcGIS 航拍的滨江密林带与沿江路绿带，每株均通过道路/桥体/白帆建筑/挑台四重净空校验；
 *    - 流畅滨江景观灯柱群（白色弧形灯杆 + 暖白灯头）与临江石木休憩长椅（InstancedMesh）。
 */

/** 确定性伪随机生成器（确保每次构建树阵位置与形态 100% 稳定可复现） */
function makeRng(seed = 2026046) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** 判断点 (x, z) 是否落在任意白帆张拉膜亭或中央拱廊占地安全半径内 */
function isNearAnySailOrGallery(x, z, margin = 2.8) {
  for (let i = 0; i < SAIL_PAVILION_SPECS.length; i++) {
    const s = SAIL_PAVILION_SPECS[i];
    const cosY = Math.cos(s.yaw);
    const sinY = Math.sin(s.yaw);
    const dx = x - s.cx;
    const dz = z - s.cz;
    // 逆变换到帆局部坐标系
    const lx = dx * cosY - dz * sinY;
    const lz = dx * sinY + dz * cosY;
    const rx = s.length * 0.52 + margin;
    const rz = s.width * 0.56 + margin;
    if ((lx * lx) / (rx * rx) + (lz * lz) / (rz * rz) <= 1.0) {
      return true;
    }
  }
  // 中央弧形拱廊与雕塑水景前庭避让区
  if (z >= -3729 && z <= -3689 && x >= 764 && x <= 804) {
    return true;
  }
  return false;
}

/** 判断点 (x, z) 是否落在中央观江大挑台与亲水阶梯看台区 */
function isInsideViewingDeckZone(x, z) {
  if (z >= -3747 && z <= -3689) {
    const band = sampleBaishaBandX(z);
    if (x <= band.westBandMaxX + 2.0) return true;
  }
  return false;
}

/** 构建单株雕塑感多球体树冠原型（零单面，白膜为精致建筑模型树，三渲二为浓翠亚热带乔木） */
function createTreeCrownGeometry(variant = 0) {
  const col = createCollector();
  const blobs =
    variant === 0
      ? [
          [0, 3.8, 0, 2.15],
          [1.05, 3.35, 0.65, 1.55],
          [-1.0, 3.45, -0.55, 1.62],
          [0.3, 4.75, -0.35, 1.48],
          [-0.55, 3.2, 0.95, 1.38],
        ]
      : variant === 1
      ? [
          [0, 4.1, 0, 1.95],
          [-1.15, 3.55, 0.4, 1.50],
          [0.95, 3.65, -0.75, 1.45],
          [0.1, 5.15, 0.2, 1.32],
        ]
      : [
          [0, 3.1, 0, 1.75],
          [0.85, 2.75, 0.45, 1.25],
          [-0.82, 2.8, -0.45, 1.28],
          [0, 3.95, 0, 1.18],
        ];

  // 用 8 边形双锥/纺锤体近似精致多面体建筑树球（避免高面数同时折光层次极佳）
  for (const [bx, by, bz, r] of blobs) {
    const hLat = r * 0.86;
    col.pushCylinder(bx, by - hLat, bz, r * 0.42, r, hLat * 0.82, 8);
    col.pushCylinder(bx, by - hLat * 0.18, bz, r, r * 0.36, hLat * 0.92, 8);
  }
  return col.toGeometry();
}

function createTreeTrunkGeometry() {
  const col = createCollector();
  // 深埋 0.8m 防地形起伏悬空
  col.pushCylinder(0, -0.8, 0, 0.30, 0.19, 3.7, 7);
  return col.toGeometry();
}

function createLampPoleGeometry() {
  const col = createCollector();
  // 基座 + 修长收分灯杆 + 朝江优雅斜挑臂
  col.pushCylinder(0, -0.5, 0, 0.24, 0.18, 0.95, 8);
  col.pushCylinder(0, 0.42, 0, 0.11, 0.068, 5.15, 8);
  col.pushTube([0, 5.45, 0], [0.95, 5.82, 0], 0.055, 6, { r1: 0.042 });
  return col.toGeometry();
}

function createLampHeadGeometry() {
  const col = createCollector();
  col.pushBox(1.12, 5.76, 0, 0.56, 0.14, 0.28, 0);
  return col.toGeometry();
}

function createBenchStoneGeometry() {
  const col = createCollector();
  // 两端实心花岗岩支脚（深埋 0.35m）
  col.pushBox(-0.82, 0.05, 0, 0.22, 0.80, 0.52, 0);
  col.pushBox(0.82, 0.05, 0, 0.22, 0.80, 0.52, 0);
  return col.toGeometry();
}

function createBenchWoodGeometry() {
  const col = createCollector();
  // 座板 + 靠背木条
  col.pushBox(0, 0.48, 0, 2.25, 0.09, 0.56, 0);
  col.pushOrientedBox(0, 0.80, -0.24, 2.25, 0.34, 0.07, -0.22, 0, 0);
  return col.toGeometry();
}

export function createBaishaLandscapeAndPromenade(datums, mapCtx, materialLib) {
  const modGroup = new THREE.Group();
  modGroup.name = 'BaishaLandscapeAndPromenadeModule';

  const { groundY, plazaY, foundationY } = datums;

  // =========================================================================
  // 子 Group 1：滨江多层次绿地台地、桥头观景广场与曲折亲水步道（RiversideLawnTerracesAndWalkways）
  // =========================================================================
  const landGroup = new THREE.Group();
  landGroup.name = 'RiversideLawnTerracesAndWalkways';

  const landCols = {
    lawn: createCollector(),
    lawnMid: createCollector(),
    curb: createCollector(),
    courtWarm: createCollector(),
    walkLight: createCollector(),
  };

  // 1. 白沙大桥东桥头南侧开阔观桥暖石广场（z = -3834 .. -3821，东带内且严格避让 road#738 与桥面！）
  // 对照 ArcGIS 航拍白沙大桥南侧的暖沙色开阔平台
  const northCourtBandN = sampleBaishaBandX(-3834);
  const northCourtBandS = sampleBaishaBandX(-3821);
  const northCourtRing = ensureCCW([
    [northCourtBandN.eastBandMinX + 1.2, -3834.0],
    [northCourtBandN.eastBandMaxX - 10.5, -3834.0],
    [northCourtBandS.eastBandMaxX - 10.5, -3821.2],
    [northCourtBandS.eastBandMinX + 1.2, -3821.2],
  ]);
  landCols.courtWarm.pushExtrudedPolygon(northCourtRing, foundationY, plazaY + 0.02);

  // 2. 西带北段滨江草坪台地（z = -3834 .. -3748，柳江岸线东侧至观光路西缘）
  const northLawnZs = [-3834, -3812, -3790, -3768, -3748];
  const nLawnW = [];
  const nLawnE = [];
  for (const z of northLawnZs) {
    const b = sampleBaishaBandX(z);
    nLawnW.push([b.shoreX + 2.8, z]);
    nLawnE.push([b.westBandMaxX - 0.6, z]);
  }
  const nLawnRing = ensureCCW([...nLawnW, ...nLawnE.reverse()]);
  landCols.curb.pushExtrudedPolygon(nLawnRing, foundationY, plazaY + 0.04);
  // 内缩 0.7m 的柔和绿地台面（高于 Stage-1 parkTerrace 24cm，绝对零闪面）
  const nLawnInnerW = [];
  const nLawnInnerE = [];
  for (const z of northLawnZs) {
    const b = sampleBaishaBandX(z);
    nLawnInnerW.push([b.shoreX + 3.6, z]);
    nLawnInnerE.push([b.westBandMaxX - 1.4, z]);
  }
  landCols.lawn.pushExtrudedPolygon(
    ensureCCW([...nLawnInnerW, ...nLawnInnerE.reverse()]),
    plazaY - 0.05,
    plazaY + 0.14
  );

  // 北段微地形起伏绿丘台地（第二阶生态绿坡）
  const nHillW = [];
  const nHillE = [];
  for (const z of [-3822, -3798, -3774, -3756]) {
    const b = sampleBaishaBandX(z);
    nHillW.push([b.shoreX + 12.0, z]);
    nHillE.push([b.westBandMaxX - 12.0, z]);
  }
  landCols.lawnMid.pushExtrudedPolygon(
    ensureCCW([...nHillW, ...nHillE.reverse()]),
    plazaY + 0.05,
    plazaY + 0.42
  );

  // 3. 西带南段滨江林荫草坪台地（z = -3689 .. -3594，南码头陆侧至观光路西缘）
  const southLawnZs = [-3689, -3666, -3642, -3618, -3594];
  const sLawnW = [];
  const sLawnE = [];
  const sLawnInW = [];
  const sLawnInE = [];
  for (const z of southLawnZs) {
    const b = sampleBaishaBandX(z);
    sLawnW.push([b.shoreX + 7.2, z]);
    sLawnE.push([b.westBandMaxX - 0.6, z]);
    sLawnInW.push([b.shoreX + 8.0, z]);
    sLawnInE.push([b.westBandMaxX - 1.4, z]);
  }
  landCols.curb.pushExtrudedPolygon(ensureCCW([...sLawnW, ...sLawnE.reverse()]), foundationY, plazaY + 0.04);
  landCols.lawn.pushExtrudedPolygon(ensureCCW([...sLawnInW, ...sLawnInE.reverse()]), plazaY - 0.05, plazaY + 0.14);

  // 4. 东带沿江路西侧生态绿化隔离带（z = -3797 .. -3592，紧贴白帆大台基东缘至沿江路安全退界线）
  const eastBufZs = [-3797, -3765, -3730, -3695, -3660, -3625, -3592];
  const ebW = [];
  const ebE = [];
  for (const z of eastBufZs) {
    const b = sampleBaishaBandX(z);
    ebW.push([b.eastBandMaxX - 6.4, z]);
    ebE.push([b.eastBandMaxX - 0.2, z]);
  }
  landCols.curb.pushExtrudedPolygon(ensureCCW([...ebW, ...ebE.reverse()]), foundationY, plazaY + 0.04);
  const ebInW = ebW.map(([x, z]) => [x + 0.45, z]);
  const ebInE = ebE.map(([x, z]) => [x - 0.45, z]);
  landCols.lawnMid.pushExtrudedPolygon(ensureCCW([...ebInW, ...ebInE.reverse()]), plazaY - 0.05, plazaY + 0.18);

  // 5. 贯通西带南北的 3.6m 宽曲折亲水漫行绿道（从北桥头 -3834 蜿蜒穿林连接中央看台与南码头！）
  const buildCurvedPath = (zStart, zEnd, steps, offsetFn) => {
    const leftPts = [];
    const rightPts = [];
    const halfW = 1.85;
    for (let i = 0; i <= steps; i++) {
      const f = i / steps;
      const z = zStart + (zEnd - zStart) * f;
      const b = sampleBaishaBandX(z);
      const cx = b.shoreX + offsetFn(f, z, b);
      leftPts.push([cx - halfW, z]);
      rightPts.push([cx + halfW, z]);
    }
    landCols.walkLight.pushExtrudedPolygon(
      ensureCCW([...leftPts, ...rightPts.reverse()]),
      plazaY - 0.02,
      plazaY + 0.22
    );
  };

  // 北段亲水慢行道（-3833 -> -3746）
  buildCurvedPath(-3833, -3746, 12, (f) => 9.5 + Math.sin(f * Math.PI * 1.4) * 4.5);
  // 南段亲水慢行道（-3690 -> -3595）
  buildCurvedPath(-3690, -3595, 12, (f) => 11.5 + Math.sin(f * Math.PI * 1.3 + 0.6) * 4.0);

  addMeshWithEdges(
    landGroup,
    landCols.lawn.toGeometry(),
    materialLib.get('parkTerrace'),
    materialLib,
    { name: 'RiversideLawnTerraces', edgeAngle: 28, softEdges: true }
  );
  addMeshWithEdges(
    landGroup,
    landCols.lawnMid.toGeometry(),
    materialLib.get('fqFoliage'),
    materialLib,
    { name: 'ElevatedLawnBermsAndEastBuffer', edgeAngle: 28, softEdges: true }
  );
  addMeshWithEdges(
    landGroup,
    landCols.curb.toGeometry(),
    materialLib.get('fqStoneDark'),
    materialLib,
    { name: 'LawnRetainingCurbs', edgeAngle: 24 }
  );
  addMeshWithEdges(
    landGroup,
    landCols.courtWarm.toGeometry(),
    materialLib.get('fqStoneWarm'),
    materialLib,
    { name: 'NorthBridgeViewCourt', edgeAngle: 24, softEdges: true }
  );
  addMeshWithEdges(
    landGroup,
    landCols.walkLight.toGeometry(),
    materialLib.get('fqStoneLight'),
    materialLib,
    { name: 'RiversidePromenadeFootpaths', edgeAngle: 24, softEdges: true }
  );

  modGroup.add(landGroup);

  // =========================================================================
  // 子 Group 2：滨江浓荫树阵、景观灯柱与临江休憩长椅（WaterfrontTreeGrovesAndFurniture）
  // =========================================================================
  const furnGroup = new THREE.Group();
  furnGroup.name = 'WaterfrontTreeGrovesAndFurniture';

  const rng = makeRng(46001);
  const treeCandidates = [];

  const tryAddTree = (x, z, baseY, scaleMin, scaleMax, tier) => {
    const sc = scaleMin + rng() * (scaleMax - scaleMin);
    const sx = sc * (0.90 + rng() * 0.22);
    const sy = sc * (0.88 + rng() * 0.28);
    const sz = sc * (0.90 + rng() * 0.22);
    // 树冠最大外扩半径约 3.1 * max(sx, sz)，连同最外缘树叶也严格退让全部道路与桥体！
    const canopyOuterRad = Math.max(sx, sz) * 3.15 + 0.45;
    if (z - canopyOuterRad < BAISHA_BRIDGE_SOUTH_CLEAR_Z + 1.0) return;
    if (!isPointClearOfRoads(x, z, canopyOuterRad)) return;
    if (isNearAnySailOrGallery(x, z, 3.0)) return;
    if (isInsideViewingDeckZone(x, z)) return;
    // 防树冠紧贴重叠
    for (let i = 0; i < treeCandidates.length; i++) {
      const t = treeCandidates[i];
      const dx = x - t.x;
      const dz = z - t.z;
      if (dx * dx + dz * dz < 4.6 * 4.6) return;
    }
    treeCandidates.push({
      x,
      y: baseY,
      z,
      rotY: rng() * Math.PI * 2,
      sx,
      sy,
      sz,
      tier,
    });
  };

  // (A) 西带北侧滨江密林（z = -3831 .. -3749，对照 ArcGIS 航拍桥南茂密岸边绿林！）
  for (let z = -3831; z <= -3749; z += 7.2) {
    const b = sampleBaishaBandX(z);
    for (let col = 0; col < 5; col++) {
      const frac = 0.08 + col * 0.20 + (rng() - 0.5) * 0.08;
      const x = b.shoreX + 4.5 + frac * (b.westBandMaxX - b.shoreX - 7.5);
      // 避开亲水慢行步道中线
      const pathF = (z - -3833) / (-3746 - -3833);
      const pathX = b.shoreX + 9.5 + Math.sin(pathF * Math.PI * 1.4) * 4.5;
      if (Math.abs(x - pathX) < 3.4) continue;
      const isHill = x > b.shoreX + 12 && x < b.westBandMaxX - 12 && z >= -3822 && z <= -3756;
      tryAddTree(x, z + (rng() - 0.5) * 3.0, isHill ? plazaY + 0.36 : plazaY + 0.12, 1.05, 1.55, col % 3);
    }
  }

  // (B) 西带南侧滨江浓荫林带（z = -3687 .. -3596，环抱南侧游船码头！）
  for (let z = -3687; z <= -3596; z += 7.0) {
    const b = sampleBaishaBandX(z);
    for (let col = 0; col < 5; col++) {
      const frac = 0.12 + col * 0.20 + (rng() - 0.5) * 0.08;
      const x = b.shoreX + 8.5 + frac * (b.westBandMaxX - b.shoreX - 11.5);
      const pathF = (z - -3690) / (-3595 - -3690);
      const pathX = b.shoreX + 11.5 + Math.sin(pathF * Math.PI * 1.3 + 0.6) * 4.0;
      if (Math.abs(x - pathX) < 3.4) continue;
      tryAddTree(x, z + (rng() - 0.5) * 2.8, plazaY + 0.12, 1.08, 1.62, (col + 1) % 3);
    }
  }

  // (C) 东带沿江路西侧行道绿篱乔木带（z = -3795 .. -3595，对应 ArcGIS 白帆群东侧茂密树廊）
  for (let z = -3795; z <= -3595; z += 7.8) {
    const b = sampleBaishaBandX(z);
    const xOuter = b.eastBandMaxX - 2.6 + (rng() - 0.5) * 1.4;
    tryAddTree(xOuter, z + (rng() - 0.5) * 2.0, plazaY + 0.15, 1.05, 1.48, Math.floor(rng() * 2));
    // 白帆背侧次排点景乔木
    const xInner = b.eastBandMaxX - 7.8 + (rng() - 0.5) * 2.0;
    tryAddTree(xInner, z + 3.2, plazaY + 0.12, 0.92, 1.30, 2);
  }

  // (D) 观光路东缘点景行道紫荆/乔木（避开七叶白帆与大台阶口）
  for (let z = -3792; z <= -3598; z += 14.5) {
    const b = sampleBaishaBandX(z);
    const xEdge = b.eastBandMinX + 2.2;
    tryAddTree(xEdge, z, plazaY + 0.02, 0.85, 1.15, 2);
  }

  const trunks = treeCandidates.map((t) => ({
    x: t.x,
    y: t.y,
    z: t.z,
    rotY: t.rotY,
    sx: t.sx,
    sy: t.sy,
    sz: t.sz,
  }));
  const tier0 = treeCandidates.filter((t) => t.tier === 0);
  const tier1 = treeCandidates.filter((t) => t.tier === 1);
  const tier2 = treeCandidates.filter((t) => t.tier === 2);

  createInstancedProps(
    createTreeTrunkGeometry(),
    materialLib.get('ybTimberDark'),
    trunks,
    'BaishaTreeTrunks',
    { group: furnGroup }
  );
  createInstancedProps(
    createTreeCrownGeometry(0),
    materialLib.get('ybForestDark'),
    tier0,
    'BaishaTreesDarkCanopy',
    { group: furnGroup }
  );
  createInstancedProps(
    createTreeCrownGeometry(1),
    materialLib.get('ybForestMid'),
    tier1,
    'BaishaTreesMidCanopy',
    { group: furnGroup }
  );
  createInstancedProps(
    createTreeCrownGeometry(2),
    materialLib.get('fqFoliage'),
    tier2,
    'BaishaTreesLightCanopy',
    { group: furnGroup }
  );

  // 2. 滨江景观弧形照明灯柱（沿滨江步道、观光路广场边缘与南码头排布，全部通过道路净空校验）
  const lampTransforms = [];
  const tryAddLamp = (x, y, z, rotY) => {
    if (z < BAISHA_BRIDGE_SOUTH_CLEAR_Z + 1.5) return;
    if (!isPointClearOfRoads(x, z, 0.8)) return;
    lampTransforms.push({ x, y, z, rotY, sx: 1, sy: 1, sz: 1 });
  };

  // 沿白帆广场西缘（面朝观光路与柳江，严格避让 5 处登台大台阶净空 ±2.8m！）
  const westEdgeLampZs = [-3790, -3756, -3744, -3721, -3695, -3681, -3655, -3637, -3606];
  for (const z of westEdgeLampZs) {
    if (isInsideWestStairZone(z, 2.2)) continue;
    const b = sampleBaishaBandX(z);
    tryAddLamp(b.eastBandMinX + 1.4, plazaY, z, Math.PI);
  }
  // 沿西带南北滨江步道
  for (let z = -3828; z <= -3752; z += 18.0) {
    const sh = sampleBaishaShore(z);
    tryAddLamp(sh.x + 5.8, plazaY + 0.14, z, Math.PI);
  }
  for (let z = -3684; z <= -3600; z += 18.0) {
    const sh = sampleBaishaShore(z);
    tryAddLamp(sh.x + 5.4, plazaY + 0.28, z, Math.PI);
  }

  createInstancedProps(
    createLampPoleGeometry(),
    materialLib.get('bridgeTowerWhite'),
    lampTransforms,
    'BaishaPromenadeLampPoles',
    { group: furnGroup }
  );
  createInstancedProps(
    createLampHeadGeometry(),
    materialLib.get('roadLampHead'),
    lampTransforms,
    'BaishaPromenadeLampHeads',
    { group: furnGroup }
  );

  // 3. 滨江休憩长椅（面朝柳江与白沙大桥）
  const benchTransforms = [];
  const tryAddBench = (x, y, z, rotY) => {
    if (z < BAISHA_BRIDGE_SOUTH_CLEAR_Z + 2.0) return;
    if (!isPointClearOfRoads(x, z, 1.2)) return;
    benchTransforms.push({ x, y, z, rotY, sx: 1, sy: 1, sz: 1 });
  };

  for (let z = -3820; z <= -3756; z += 16.0) {
    const sh = sampleBaishaShore(z);
    tryAddBench(sh.x + 7.2, plazaY + 0.16, z, sh.yaw - Math.PI * 0.5);
  }
  for (let z = -3676; z <= -3604; z += 16.0) {
    const sh = sampleBaishaShore(z);
    tryAddBench(sh.x + 5.8, plazaY + 0.28, z, sh.yaw - Math.PI * 0.5);
  }
  // 白帆前庭西缘长椅（精准落在相邻登台大台阶之间的平直铺装段，绝不挡台阶与灯杆！）
  for (const bz of [-3784, -3750, -3688, -3646, -3602]) {
    if (isInsideWestStairZone(bz, 2.8)) continue;
    const b = sampleBaishaBandX(bz);
    tryAddBench(b.eastBandMinX + 2.1, plazaY, bz, -Math.PI * 0.5);
  }

  addBenchRow(furnGroup, benchTransforms, 0.525, 2.25, '白沙观江椅');
  createInstancedProps(
    createBenchStoneGeometry(),
    materialLib.get('fqStoneLight'),
    benchTransforms,
    'BaishaBenchStoneLegs',
    { group: furnGroup }
  );
  createInstancedProps(
    createBenchWoodGeometry(),
    materialLib.get('fqWood'),
    benchTransforms,
    'BaishaBenchTimberSeats',
    { group: furnGroup }
  );

  modGroup.add(furnGroup);
  return modGroup;
}
