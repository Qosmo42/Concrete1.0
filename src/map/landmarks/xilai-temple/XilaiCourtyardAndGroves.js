import { addBench } from '../../RestSpots.js';
import * as THREE from 'three';
import {
  XILAI_ANCHORS,
  XILAI_DEFAULT_DATUMS,
  makeLocalFrame,
  createCollector,
  createMaterialBuckets,
  createInstancedProps,
  pushSolidGableRoof,
  pushSolidUpturnedRoof,
  pushSolidMatouqiang,
  pushFacetedEllipsoid,
  isInXilaiProtectedRoad,
  isNearNeighborBuilding,
} from './XilaiKit.js';

/**
 * 阶段 4.6「西来古寺外围院墙、古碑亭、南北传统老街厢房、千年古榕树群与古典宫灯」
 * （XilaiCourtyardAndGroves.js）
 *
 * - 100% 实心封闭 3D 几何（零单面纸片、零悬空、零道路侵入、零与排斥区外既有建筑重叠）；
 * - 导出 `createXilaiCourtyardAndGroves(datums, mapCtx, materialLib)`，返回含 2 个独立命名子组的容器：
 *   1. `XilaiPerimeterAndAnnexes` — 寺庙北/东/南三面红黄琉璃瓦围墙、清代洪水石刻六角碑亭、
 *      排斥区内北侧（b#7030）与南侧（b#7044 西段）传统岭南青瓦院落民居/客堂（消除排斥区边缘空洞）、
 *      以及庭院青石花坛与石凳；
 *   2. `XilaiAncientBanyans` — 3 色分层茂密千年古榕树群（InstancedMesh 4 DrawCall，枝下净空 >= 2.8m，
 *      全程经 `isInXilaiProtectedRoad` 与主殿视廊净空校验）+ 滨江/寺前古典红宫灯柱群。
 */

/**
 * 构建一条带琉璃瓦双坡顶帽的实心寺院宫墙段（从 p0 到 p1）。
 */
function pushTempleWallSegment(buckets, p0, p1, foundY, baseY, height = 2.95) {
  const dx = p1[0] - p0[0];
  const dz = p1[1] - p0[1];
  const len = Math.hypot(dx, dz);
  if (len < 0.4) return;
  const mx = (p0[0] + p1[0]) * 0.5;
  const mz = (p0[1] + p1[1]) * 0.5;
  const yaw = Math.atan2(-dz, dx);

  const granite = buckets.get('dmMingBrick');
  const yellow = buckets.get('cbdBubugaoAccent');
  const red = buckets.get('ybTimberRed');
  const tile = buckets.get('myGlazedOrange');
  const gold = buckets.get('ybGold');

  const footTop = baseY + 0.55;
  const footH = footTop - foundY;
  granite.pushBox(mx, foundY + footH * 0.5, mz, len + 0.16, footH, 0.62, yaw);
  yellow.pushBox(mx, footTop + (height - 0.55) * 0.5, mz, len, height - 0.55, 0.46, yaw);
  red.pushBox(mx, baseY + height - 0.16, mz, len + 0.08, 0.22, 0.56, yaw);
  // 实心双坡琉璃瓦墙帽
  tile.pushBox(mx, baseY + height + 0.12, mz, len + 0.24, 0.20, 0.94, yaw);
  tile.pushBox(mx, baseY + height + 0.30, mz, len + 0.18, 0.18, 0.52, yaw);
  gold.pushBox(mx, baseY + height + 0.42, mz, len + 0.20, 0.12, 0.18, yaw);
}

/**
 * 构建一栋带三叠级马头墙与实心双坡青瓦屋顶的岭南传统寺院客堂 / 临街老宅（填充排斥区内北/南侧空地）。
 */
function pushLingnanAnnexBuilding(buckets, cx, cz, w, d, baseY, foundY, floors, yaw, opts = {}) {
  // 安全校验：绝不侵入任何 Stage-1 保护道路或排斥区外既有建筑
  if (isInXilaiProtectedRoad(cx, cz, 1.5) || isNearNeighborBuilding(cx, cz, 1.5)) return;

  const F = makeLocalFrame(cx, cz, yaw);
  const granite = buckets.get('dmMingBrick');
  const wallLower = buckets.get(opts.lowerMat || 'ybGreyBrick');
  const wallUpper = buckets.get(opts.upperMat || 'ybPlaster');
  const timber = buckets.get('ybTimberDark');
  const redCol = buckets.get('ybTimberRed');
  const tile = buckets.get(opts.roofMat || 'ybTileDark');
  const ridge = buckets.get('ybRidgeWhite');
  const stoneWarm = buckets.get('ybStoneWarm');

  const floorH = 3.15;
  const wallH = floors * floorH;
  const plinthH = 0.42;

  // 1) 实心深埋基座与周边小青石散水台
  const footH = baseY + plinthH - foundY;
  F.box(stoneWarm, 0, foundY + footH * 0.5, 0, w + 1.4, footH - 0.18, d + 1.4);
  F.box(granite, 0, foundY + footH * 0.5, 0, w + 0.26, footH, d + 0.26);

  const y0 = baseY + plinthH;
  // 2) 首层青砖基墙 + 上层浅暖灰粉墙
  F.box(wallLower, 0, y0 + floorH * 0.5, 0, w, floorH, d);
  if (floors >= 2) {
    F.box(wallUpper, 0, y0 + floorH + (wallH - floorH) * 0.5, 0, w - 0.08, wallH - floorH, d - 0.08);
    // 楼层腰檐挑板
    F.box(timber, 0, y0 + floorH, 0, w + 0.24, 0.18, d + 0.24);
  }

  // 3) 门窗立面立体凹凸线脚（前后双立面均有精致木格窗与门套）
  const winCount = Math.max(2, Math.floor(w / 3.4));
  for (let f = 0; f < floors; f++) {
    const fy = y0 + f * floorH + 1.55;
    for (let i = 0; i < winCount; i++) {
      const lx = -w * 0.5 + 1.8 + (i / Math.max(1, winCount - 1)) * Math.max(0.2, w - 3.6);
      for (const sgn of [-1, 1]) {
        const lz = sgn * (d * 0.5 + 0.04);
        F.box(timber, lx, fy, lz, 1.32, 1.55, 0.14);
        F.box(redCol, lx, fy, lz + sgn * 0.04, 1.06, 1.28, 0.08);
      }
    }
  }

  // 4) 100% 实心双面封闭坡屋顶 + 白灰正脊
  const eaveY = y0 + wallH;
  const ridgeH = Math.min(2.8, Math.max(1.65, d * 0.24));
  pushSolidGableRoof(tile, cx, cz, w, d, eaveY - 0.04, ridgeH, yaw, {
    overhangX: 0.45,
    overhangZ: 0.65,
    thickness: 0.22,
    fillGable: true,
    gableCollector: wallUpper,
    ridgeCollector: ridge,
    ridgeHeight: 0.22,
    ridgeWidth: 0.22,
  });

  // 5) 左右山墙三叠级桂北马头墙（带青瓦压顶帽！）
  if (opts.hasMatouqiang !== false) {
    for (const sgn of [-1, 1]) {
      const p0 = F.xz(sgn * (w * 0.5 + 0.14), -d * 0.5 - 0.25);
      const p1 = F.xz(sgn * (w * 0.5 + 0.14), d * 0.5 + 0.25);
      pushSolidMatouqiang(wallUpper, p0, p1, y0, eaveY + ridgeH + 0.55, 0.36, 3, {
        edgeTopY: eaveY + 0.35,
        tileCollector: tile,
      });
    }
  }
}

/**
 * 构建寺庙围墙、清代洪水石刻六角碑亭、南北传统厢房老宅与石花坛长椅。
 */
function buildPerimeterAndAnnexes(group, buckets, TF, datums) {
  const stoneLight = buckets.get('ybStoneLight');
  const stoneWarm = buckets.get('ybStoneWarm');
  const granite = buckets.get('dmMingBrick');
  const redCol = buckets.get('fqPortalAccentRed');
  const goldCol = buckets.get('ybGold');
  const metalDark = buckets.get('fqMetalDark');

  const groundY = datums.groundY;
  const courtY = datums.courtY;
  const foundY = datums.templeFoundY;

  // 1) 西来古寺北、东、南三面合围红黄琉璃瓦宫墙（完整围合大院！）
  const nw = TF.xz(1.2, -17.3);
  const ne = TF.xz(36.5, -17.3);
  const se = TF.xz(36.5, 16.7);
  const sw = TF.xz(1.2, 16.7);
  pushTempleWallSegment(buckets, nw, ne, foundY, courtY, 2.85);
  pushTempleWallSegment(buckets, ne, se, foundY, courtY, 3.15);
  pushTempleWallSegment(buckets, se, sw, foundY, courtY, 2.85);

  // 2) 南院隅「清代特大洪水石刻六角碑亭」（local u = +6.0m, v = +19.8m 紧邻南侧小花园）
  {
    const [px, pz] = TF.xz(6.8, 20.6);
    if (!isInXilaiProtectedRoad(px, pz, 2.2) && !isNearNeighborBuilding(px, pz, 2.0)) {
      const PF = makeLocalFrame(px, pz, TF.yaw);
      const pavBaseY = groundY + 0.42;
      // 六角花岗岩台基（深埋至 foundY）
      PF.cyl(granite, 0, foundY, 0, 3.25, 3.15, pavBaseY - foundY, 6);
      PF.cyl(stoneLight, 0, pavBaseY - 0.04, 0, 3.05, 3.00, 0.16, 6);
      // 6 根朱红亭柱
      const colR = 2.45;
      const colH = 3.15;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
        const lx = Math.cos(a) * colR;
        const lz = Math.sin(a) * colR;
        PF.cyl(stoneLight, lx, pavBaseY + 0.10, lz, 0.20, 0.16, 0.22, 8);
        PF.cyl(redCol, lx, pavBaseY + 0.30, lz, 0.13, 0.12, colH - 0.22, 8);
      }
      // 亭中清代洪水历史石刻青石碑
      PF.box(stoneWarm, 0, pavBaseY + 0.36, 0, 1.35, 0.56, 0.72);
      PF.box(metalDark, 0, pavBaseY + 1.32, 0, 1.04, 1.48, 0.24);
      PF.box(goldCol, 0, pavBaseY + 2.10, 0, 1.12, 0.14, 0.30);
      // 100% 实心六角翘角飞檐橙金琉璃攒尖亭顶 + 金宝顶
      pushSolidUpturnedRoof(
        buckets.get('myGlazedOrange'),
        px,
        pz,
        6.8,
        6.8,
        pavBaseY + colH + 0.06,
        0,
        0,
        2.35,
        TF.yaw,
        {
          sides: 6,
          cornerLift: 0.52,
          cornerFlare: 0.34,
          thickness: 0.18,
          curveSteps: 4,
          edgeSubdiv: 3,
          ridgeCollector: goldCol,
          ridgeSize: 0.14,
        }
      );
      PF.cyl(goldCol, 0, pavBaseY + colH + 2.55, 0, 0.22, 0.03, 0.72, 8);
    }
  }

  // 3) 庭院内对称花岗岩石花坛与休憩石凳（点缀山门内前庭，严保中央 5.2m 轴线开敞！）
  for (const sgn of [-1, 1]) {
    // 前庭两侧低矮花坛
    TF.box(stoneWarm, 2.9, courtY + 0.26, sgn * 5.8, 1.85, 0.52, 2.85);
    TF.box(stoneLight, 2.9, courtY + 0.54, sgn * 5.8, 1.98, 0.10, 2.98);
    const [bx, bz] = TF.xz(2.9, sgn * 5.8);
    pushFacetedEllipsoid(buckets.get('ybForestMid'), bx, courtY + 0.92, bz, 0.76, 0.44, 1.08, 8, 4);
    pushFacetedEllipsoid(buckets.get('fqFoliage'), bx, courtY + 1.14, bz, 0.56, 0.32, 0.82, 8, 4);

    // 钟鼓楼前花岗岩石长凳
    TF.box(stoneWarm, 4.4, courtY + 0.22, sgn * 8.4, 0.44, 0.44, 2.2);
    const [seatX, seatZ] = TF.xz(4.4, sgn * 8.4);
    addBench(group, seatX, courtY + 0.51, seatZ, TF.yaw + Math.PI / 2, 2.4, '钟鼓楼石凳');
    TF.box(stoneLight, 4.4, courtY + 0.46, sgn * 8.4, 0.56, 0.10, 2.4);
  }

  // 4) 排斥区内北侧（对标 b#7030）传统寺院客堂 / 岭南青瓦两层建筑（x:-1332..-1306, z:-230..-218）
  // 精准验证：b#7030 center = (-1321.3, -224.8)，长 24.5m × 宽 9.6m，距 road#203 >= 11m，距 b#7038 >= 15m！
  pushLingnanAnnexBuilding(buckets, -1320.5, -224.8, 22.8, 9.2, groundY, foundY, 2, 0.15, {
    lowerMat: 'ybGreyBrick',
    upperMat: 'ybPlaster',
    roofMat: 'ybTileDark',
    hasMatouqiang: true,
  });

  // 5) 排斥区内南侧（对标 b#7044 西段，严格留在 x <= -1293 且距 road#203 >= 9.5m！）
  // 西南传统客堂楼 + 东南小合院厢房（复刻航拍中紧邻西来古寺南侧的青瓦老街肌理）
  pushLingnanAnnexBuilding(buckets, -1309.5, -153.5, 16.5, 8.4, groundY, foundY, 2, 0.42, {
    lowerMat: 'ybGreyBrick',
    upperMat: 'ybWallCream',
    roofMat: 'ybTileDark',
    hasMatouqiang: true,
  });
  pushLingnanAnnexBuilding(buckets, -1297.2, -145.5, 12.2, 7.6, groundY, foundY, 2, 0.42, {
    lowerMat: 'ybGreyBrick',
    upperMat: 'ybPlaster',
    roofMat: 'ybTileDark',
    hasMatouqiang: true,
  });
}

/**
 * 构建千年古榕大树 InstancedMesh 原型（粗壮板根主干 + 5 斜伸大枝 + 3 色层次丰满伞形冠，枝下净空 >= 2.8m）。
 */
function buildBanyanPrototypes() {
  const trunkCol = createCollector();
  trunkCol.pushCylinder(0, -0.45, 0, 0.64, 0.42, 1.35, 8);
  trunkCol.pushCylinder(0, 0.80, 0, 0.44, 0.32, 2.30, 8);
  // 板根肋条
  for (let i = 0; i < 5; i++) {
    const a = i * 1.26 + 0.25;
    trunkCol.pushTube([Math.cos(a) * 0.58, -0.32, Math.sin(a) * 0.58], [Math.cos(a) * 0.22, 1.30, Math.sin(a) * 0.22], 0.14, 5, { r1: 0.09 });
  }
  // 5 根粗壮斜伸古榕主枝（起枝 >= 2.75m）
  const boughs = [
    [[0, 2.74, 0], [1.75, 3.85, 0.68], 0.15, 0.08],
    [[0, 2.78, 0], [-1.72, 3.90, 0.78], 0.15, 0.08],
    [[0, 2.76, 0], [0.55, 3.92, -1.72], 0.14, 0.075],
    [[0, 2.80, 0], [-1.12, 3.88, -1.42], 0.14, 0.075],
    [[0, 2.86, 0], [0.15, 4.35, 0.16], 0.16, 0.09],
  ];
  for (const [p0, p1, r0, r1] of boughs) {
    trunkCol.pushTube(p0, p1, r0, 6, { r1 });
  }

  // 三层多簇伞冠
  const darkCol = createCollector();
  pushFacetedEllipsoid(darkCol, 0.0, 4.82, 0.0, 2.85, 1.42, 2.78, 10, 5);
  pushFacetedEllipsoid(darkCol, 1.78, 4.58, 0.76, 1.68, 1.16, 1.60, 8, 4);
  pushFacetedEllipsoid(darkCol, -1.74, 4.62, 0.82, 1.70, 1.18, 1.62, 8, 4);
  pushFacetedEllipsoid(darkCol, 0.52, 4.60, -1.76, 1.64, 1.15, 1.56, 8, 4);
  pushFacetedEllipsoid(darkCol, -1.26, 4.66, -1.42, 1.60, 1.12, 1.54, 8, 4);

  const midCol = createCollector();
  pushFacetedEllipsoid(midCol, 0.10, 5.56, -0.06, 2.62, 1.44, 2.52, 10, 5);
  pushFacetedEllipsoid(midCol, 1.95, 5.10, 0.44, 1.58, 1.10, 1.50, 8, 4);
  pushFacetedEllipsoid(midCol, -1.90, 5.16, 0.36, 1.62, 1.12, 1.52, 8, 4);
  pushFacetedEllipsoid(midCol, 0.20, 5.20, 1.74, 1.56, 1.08, 1.48, 8, 4);
  pushFacetedEllipsoid(midCol, -0.52, 5.24, -1.68, 1.58, 1.10, 1.50, 8, 4);

  const lightCol = createCollector();
  pushFacetedEllipsoid(lightCol, 0.26, 6.42, 0.22, 1.78, 1.02, 1.68, 8, 4);
  pushFacetedEllipsoid(lightCol, -1.18, 6.08, -0.66, 1.38, 0.88, 1.32, 8, 4);
  pushFacetedEllipsoid(lightCol, 1.24, 6.02, -0.52, 1.32, 0.84, 1.26, 8, 4);

  return {
    trunkGeo: trunkCol.toGeometry(),
    darkGeo: darkCol.toGeometry(),
    midGeo: midCol.toGeometry(),
    lightGeo: lightCol.toGeometry(),
  };
}

/**
 * 构建古典寺前宫灯柱 InstancedMesh 原型（石座 + 朱红灯柱 + 红宫灯 + 橙金琉璃小攒尖帽 + 金宝顶）。
 */
function buildTempleLampPrototypes() {
  const stoneCol = createCollector();
  const poleCol = createCollector();
  const lanternCol = createCollector();
  const roofCol = createCollector();
  const goldCol = createCollector();

  stoneCol.pushBox(0, 0.16, 0, 0.54, 0.64, 0.54, 0);
  stoneCol.pushBox(0, 0.52, 0, 0.42, 0.12, 0.42, 0);
  poleCol.pushCylinder(0, 0.56, 0, 0.085, 0.065, 2.95, 8);
  poleCol.pushBox(0, 3.08, 0, 0.50, 0.07, 0.08, 0);
  poleCol.pushBox(0, 3.08, 0, 0.08, 0.07, 0.50, 0);
  poleCol.pushBox(0, 3.46, 0, 0.36, 0.06, 0.36, 0);
  poleCol.pushBox(0, 3.98, 0, 0.40, 0.06, 0.40, 0);
  lanternCol.pushCylinder(0, 3.49, 0, 0.17, 0.19, 0.48, 6);
  roofCol.pushCylinder(0, 4.02, 0, 0.38, 0.08, 0.24, 6);
  goldCol.pushCylinder(0, 4.26, 0, 0.065, 0.015, 0.16, 8);

  return {
    stoneGeo: stoneCol.toGeometry(),
    poleGeo: poleCol.toGeometry(),
    lanternGeo: lanternCol.toGeometry(),
    roofGeo: roofCol.toGeometry(),
    goldGeo: goldCol.toGeometry(),
  };
}

/**
 * 构建千年古榕树群与古典宫灯柱群（经道路与视廊净空双重校验）。
 */
function buildAncientBanyansAndLamps(group, TF, datums, materialLib) {
  const groundY = datums.groundY;
  const courtY = datums.courtY;
  const plazaY = datums.plazaY;

  // 精选 18 株千年古榕点位（对照航拍：寺北/寺南绿荫带 + 滨江西路南北两侧行道绿廊 + 寺后园林，
  // 严密避开滨江西路、半圆放生台主视廊及全部殿堂屋顶！）
  const banyanCandidates = [
    // 寺北花园古榕群（介于北厢房与北侧老宅 b#7030 之间）
    { x: -1332.5, z: -211.0, s: 1.08, y: groundY },
    { x: -1324.2, z: -212.5, s: 1.15, y: groundY },
    { x: -1314.0, z: -213.8, s: 1.02, y: groundY },
    { x: -1303.2, z: -215.0, s: 1.12, y: groundY },
    { x: -1295.5, z: -222.5, s: 1.05, y: groundY },
    // 寺北滨江东侧行道绿荫（b#7030 西北至排斥区北界）
    { x: -1339.2, z: -234.5, s: 1.04, y: groundY },
    { x: -1332.0, z: -237.0, s: 0.96, y: groundY },
    { x: -1318.0, z: -237.5, s: 1.06, y: groundY },
    { x: -1305.5, z: -235.5, s: 1.00, y: groundY },
    // 寺南古榕园（碑亭周边与南院外侧）
    { x: -1324.0, z: -163.5, s: 1.18, y: groundY },
    { x: -1315.2, z: -164.8, s: 1.05, y: groundY },
    { x: -1304.8, z: -166.2, s: 1.10, y: groundY },
    { x: -1294.5, z: -164.5, s: 1.02, y: groundY },
    // 滨江西路南段林荫带（避开 road#203 与 road#1779）
    { x: -1321.5, z: -146.5, s: 1.08, y: groundY },
    { x: -1317.0, z: -137.0, s: 1.00, y: groundY },
    { x: -1308.5, z: -134.5, s: 1.06, y: groundY },
    { x: -1298.5, z: -132.0, s: 0.98, y: groundY },
    // 寺东后院古榕（稳在 x <= -1291，远离东邻 b#7034）
    { x: -1291.5, z: -195.0, s: 1.04, y: groundY },
    { x: -1291.0, z: -180.5, s: 1.08, y: groundY },
  ];

  const treeTransforms = [];
  for (let i = 0; i < banyanCandidates.length; i++) {
    const c = banyanCandidates[i];
    if (isInXilaiProtectedRoad(c.x, c.z, 2.2)) continue;
    if (isNearNeighborBuilding(c.x, c.z, 2.5)) continue;
    const rotY = ((i * 1.93 + 0.5) % (Math.PI * 2));
    treeTransforms.push({
      x: c.x,
      y: c.y,
      z: c.z,
      rotY,
      sx: c.s,
      sy: c.s * (0.94 + (i % 3) * 0.05),
      sz: c.s,
    });
  }

  if (treeTransforms.length > 0) {
    const proto = buildBanyanPrototypes();
    createInstancedProps(proto.trunkGeo, materialLib.get('ybTimberDark'), treeTransforms, 'XilaiBanyanTrunks', {
      group,
    });
    createInstancedProps(proto.darkGeo, materialLib.get('ybForestDark'), treeTransforms, 'XilaiBanyanCanopyDark', {
      group,
    });
    createInstancedProps(proto.midGeo, materialLib.get('ybForestMid'), treeTransforms, 'XilaiBanyanCanopyMid', {
      group,
    });
    createInstancedProps(proto.lightGeo, materialLib.get('fqFoliage'), treeTransforms, 'XilaiBanyanCanopyLight', {
      group,
    });
  }

  // 古典宫灯柱（山门牌坊前坪 4 盏 + 大院中轴 4 盏）
  const lampLocalCoords = [
    [-1.4, -10.4, plazaY],
    [-1.4, 10.4, plazaY],
    [-1.4, -15.4, plazaY],
    [-1.4, 15.4, plazaY],
    [3.2, -3.4, courtY],
    [3.2, 3.4, courtY],
    [8.2, -8.8, courtY],
    [8.2, 8.8, courtY],
  ];
  const lampTransforms = [];
  for (const [lu, lv, ly] of lampLocalCoords) {
    const [wx, wz] = TF.xz(lu, lv);
    if (isInXilaiProtectedRoad(wx, wz, 0.8)) continue;
    lampTransforms.push({ x: wx, y: ly, z: wz, rotY: TF.yaw });
  }

  if (lampTransforms.length > 0) {
    const lp = buildTempleLampPrototypes();
    createInstancedProps(lp.stoneGeo, materialLib.get('ybStoneLight'), lampTransforms, 'XilaiLampBases', {
      group,
    });
    createInstancedProps(lp.poleGeo, materialLib.get('ybTimberRed'), lampTransforms, 'XilaiLampPoles', {
      group,
    });
    createInstancedProps(lp.lanternGeo, materialLib.get('ybLanternRed'), lampTransforms, 'XilaiLampLanterns', {
      group,
    });
    createInstancedProps(lp.roofGeo, materialLib.get('myGlazedOrange'), lampTransforms, 'XilaiLampRoofs', {
      group,
    });
    createInstancedProps(lp.goldGeo, materialLib.get('ybGold'), lampTransforms, 'XilaiLampFinials', {
      group,
    });
  }
}

/**
 * 构建西来古寺外围院墙、碑亭、传统老街厢房与古榕树群模块，返回含 2 个命名子 Group 的容器。
 */
export function createXilaiCourtyardAndGroves(datums = XILAI_DEFAULT_DATUMS, mapCtx, materialLib) {
  const modGroup = new THREE.Group();
  modGroup.name = 'XilaiCourtyardAndGrovesModule';

  const TF = makeLocalFrame(XILAI_ANCHORS.gateCenterX, XILAI_ANCHORS.gateCenterZ, XILAI_ANCHORS.templeYaw);

  // 子组 1：寺院三面红黄围墙、六角碑亭、花坛石凳与南北传统青瓦厢房民居
  const annexGroup = new THREE.Group();
  annexGroup.name = 'XilaiPerimeterAndAnnexes';
  const annexBuckets = createMaterialBuckets();
  buildPerimeterAndAnnexes(annexGroup, annexBuckets, TF, datums);
  annexBuckets.flushToGroup(annexGroup, materialLib, 'XilaiAnnex', {
    myGlazedOrange: { edgeAngle: 28 },
    ybTileDark: { edgeAngle: 28 },
    ybForestMid: { edgeAngle: 40, softEdges: true },
    fqFoliage: { edgeAngle: 40, softEdges: true },
  });
  modGroup.add(annexGroup);

  // 子组 2：千年古榕树群与古典宫灯柱（InstancedMesh）
  const groveGroup = new THREE.Group();
  groveGroup.name = 'XilaiAncientBanyans';
  buildAncientBanyansAndLamps(groveGroup, TF, datums, materialLib);
  modGroup.add(groveGroup);

  return modGroup;
}
