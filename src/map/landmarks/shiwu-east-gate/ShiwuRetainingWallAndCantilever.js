import * as THREE from 'three';
import {
  resolveShiwuDatums,
  sampleRoad7AtZ,
  sampleShoreAtZ,
  isInShiwuProtectedRoad,
  makeLocalFrame,
  createCollector,
  addMeshWithEdges,
  buildStairFlight,
  buildRailingRun,
  pushBatteredRetainingRun,
  pushCantileverCorbelRib,
  pushLotusBalustrade,
  pushStoneWoodBench,
  pushBoulevardGlobeLamp,
  pushStonePlanter,
} from './ShiwuEastGateKit.js';

/**
 * 阶段 4.6「市委东门高挡墙挑台」核心构筑物模块（ShiwuRetainingWallAndCantilever.js）
 *
 * 包含 2 个独立命名子 THREE.Group：
 * 1. `ShiwuHighRetainingWall`：
 *    - 沿滨江东路西侧（z = -1586 .. -1440，严格退让 road#7 中心线 >= 7.55m，南端在 road#603 北侧 6m 优雅收头）
 *      的 146m 长双级收分条石高挡墙（总高 3.54m），含规律扶壁石垛、水平石缝腰线、中层三角梅花池台阶、
 *      挑檐压顶与顶部雕石护栏；
 *    - 轴线正对江岸主半圆挑台（z = -1518）的礼仪双跑合流大台阶（下段对称双跑登中层挑台 + 景墙铭碑 + 上段宽 7.0m 轴线大阶登市委东门上台地）；
 *    - 南北两处次级登台石梯（z = -1566 / z = -1462）与上层台地滨江服务步道（匹配 ArcGIS 航拍西侧浅石台地通道）。
 * 2. `ShiwuCantileverBalconies`：
 *    - 精确复刻 docs/references/arcgis-aerials/arcgis-13-shiwu-east-gate.jpg 东岸三大临江悬挑节点：
 *      (a) 核心半圆形临江观景挑台（z = -1518，圆心 (237.6, -1518.0)，R = 11.6m）：放射状花岗岩拼花圆心纹、
 *          9 根变截面弧腹悬挑牛腿托梁、水下弧形挡墙与 5 根圆柱沉箱桥墩直插河床 -10.5m、墨绿四杠护栏、球灯与观江木椅；
 *      (b) 南段扇形多级亲水观景挑台（z = -1406，圆心 (261.2, -1406.0)，R = 14.2m）：对标航拍右下角大型弧形格栅拼花亲水平台，
 *          自高位漫步道（-0.82m）经中层观景弧台（-2.22m）层层跌落至低位亲水码头（-3.65m），实心深埋河床；
 *      (c) 北段 54m 直线悬挑临江观景栈桥平台（z = -1602 .. -1548）：对标航拍右上角笔直临江白色挑台，配 11 根悬挑弧腹牛腿与深水圆墩；
 *      (d) 江心水文浮标监测小平台（(272.0, -1472.0)）：还原航拍中主挑台东南江面上的标志性白色水上小亭/浮台。
 */

// ---------------------------------------------------------------------------
// 1. 市委东门西侧双级条石高挡墙、礼仪大台阶与上台地服务步道
// ---------------------------------------------------------------------------

function buildShiwuHighRetainingWall(datums, materialLib) {
  const group = new THREE.Group();
  group.name = 'ShiwuHighRetainingWall';

  const wallCol = createCollector();     // embankmentWall（主力收分条石挡墙）
  const trimCol = createCollector();     // fqStoneDark（扶壁石垛/水平腰线/梯帮）
  const copingCol = createCollector();   // embankmentCoping（挑檐压顶/雕石柱头）
  const paveCol = createCollector();     // fqStoneLight（上台地步道/台阶踏面/广场铺装）
  const warmCol = createCollector();     // fqStoneWarm（中层平台/装饰拼花/景墙石材）
  const turfCol = createCollector();     // parkTerrace（中层花池绿篱带）
  const flowerCol = createCollector();   // cbdFlower（三角梅花带点缀）
  const railCol = createCollector();     // fqRailingGreen（金属辅助扶手）
  const metalCol = createCollector();    // fqMetalDark（灯杆/景墙框线）
  const globeCol = createCollector();    // roadLampHead（球形灯罩）
  const goldCol = createCollector();     // ybGold（市委东门铭牌金匾）
  const woodCol = createCollector();     // fqWood（观景长椅木条）

  const yFoot = datums.retainingFootingY; // -3.40
  const yBase = datums.retainingBaseY;    // -1.84
  const yMid = datums.midTerraceY;        // +0.05
  const yTop = datums.upperTerraceY;      // +1.70

  // 西侧高挡墙起始偏移：严格退让滨江东路中心线 7.65m（外于 road#7 7.12m 路缘+人行道）
  const ROAD_WEST_CLEAR = 7.65;
  const LOWER_WALL_OFF = ROAD_WEST_CLEAR + 1.55; // 9.20m：下级挡墙正面位置
  const UPPER_WALL_OFF = LOWER_WALL_OFF + 2.55;  // 11.75m：上级挡墙正面位置（中间留 1.6m 花池台）
  const PROM_WEST_OFF = UPPER_WALL_OFF + 7.2;    // 18.95m：上层服务步道西界（与台地主坪衔接）

  // 辅助函数：沿 road#7 给定 z 与向西偏移 distWest 返回世界坐标 [x, z]
  const westPt = (z, distWest) => {
    const r = sampleRoad7AtZ(z);
    return [r.x + r.wx * distWest, r.z + r.wz * distWest];
  };

  // (A) 沿线 4 段连续高挡墙（在 z=-1566 北梯、z=-1518 中轴大梯、z=-1462 南梯处精准断开衔接）
  const wallSpans = [
    { z0: -1586.0, z1: -1570.5, id: 'north-end' },
    { z0: -1561.5, z1: -1529.0, id: 'north-mid' },
    { z0: -1507.0, z1: -1466.5, id: 'south-mid' },
    { z0: -1457.5, z1: -1440.0, id: 'south-end' },
  ];

  for (const span of wallSpans) {
    const p0Low = westPt(span.z0, LOWER_WALL_OFF);
    const p1Low = westPt(span.z1, LOWER_WALL_OFF);
    const p0Up = westPt(span.z0, UPPER_WALL_OFF);
    const p1Up = westPt(span.z1, UPPER_WALL_OFF);

    // 1) 下级收分条石挡墙（yFoot -> yMid）
    pushBatteredRetainingRun(
      { wall: wallCol, trim: trimCol, coping: copingCol },
      p0Low,
      p1Low,
      yFoot,
      yMid,
      2.65,
      {
        visibleBaseY: yBase,
        batter: 0.26,
        courseSpacing: 0.52,
        pilasterSpacing: 7.4,
        pilasterWidth: 0.64,
        pilasterProj: 0.24,
        copingHeight: 0.18,
        copingOverhang: 0.16,
      }
    );

    // 2) 中层三角梅绿化花池槽（位于下级与上级挡墙之间，yMid 标高）
    const p0TurfE = westPt(span.z0 + 0.3, LOWER_WALL_OFF + 0.65);
    const p1TurfE = westPt(span.z1 - 0.3, LOWER_WALL_OFF + 0.65);
    const p1TurfW = westPt(span.z1 - 0.3, UPPER_WALL_OFF + 0.15);
    const p0TurfW = westPt(span.z0 + 0.3, UPPER_WALL_OFF + 0.15);
    turfCol.pushExtrudedPolygon([p0TurfE, p1TurfE, p1TurfW, p0TurfW], yMid - 0.10, yMid + 0.14);

    // 沿花池均匀布置立体三角梅灌木块（低饱和石膏白膜 / 粉紫三渲二花带）
    const segLen = span.z1 - span.z0;
    const bushCount = Math.max(2, Math.floor(segLen / 3.4));
    for (let b = 0; b < bushCount; b++) {
      const bz = span.z0 + 1.2 + ((b + 0.5) / bushCount) * (segLen - 2.4);
      const bp = westPt(bz, LOWER_WALL_OFF + 1.45);
      const rr = sampleRoad7AtZ(bz);
      const bh = 0.42 + (b % 3) * 0.10;
      turfCol.pushBox(bp[0], yMid + 0.14 + bh * 0.5, bp[1], 1.15, bh, 2.25, rr.yaw);
      if (b % 2 === 0) {
        flowerCol.pushBox(bp[0] + rr.ex * 0.38, yMid + 0.14 + bh * 0.68, bp[1] + rr.ez * 0.38, 0.52, bh * 0.52, 1.55, rr.yaw);
      }
    }

    // 3) 上级收分条石挡墙（yMid - 0.25 -> yTop）
    pushBatteredRetainingRun(
      { wall: wallCol, trim: trimCol, coping: copingCol },
      p0Up,
      p1Up,
      yMid - 0.25,
      yTop,
      1.85,
      {
        visibleBaseY: yMid,
        batter: 0.22,
        courseSpacing: 0.48,
        pilasterSpacing: 7.4,
        pilasterWidth: 0.60,
        pilasterProj: 0.24,
        copingHeight: 0.22,
        copingOverhang: 0.20,
      }
    );

    // 4) 高挡墙顶沿雕石望柱护栏（yTop + 0.22 起算，高 1.02m）
    const railStart = westPt(span.z0 + 0.45, UPPER_WALL_OFF + 0.45);
    const railEnd = westPt(span.z1 - 0.45, UPPER_WALL_OFF + 0.45);
    pushLotusBalustrade(copingCol, [railStart, railEnd], yTop + 0.20, {
      height: 1.02,
      postSpacing: 3.4,
      postWidth: 0.28,
      railThickness: 0.16,
      finialCollector: trimCol,
    });

    // 5) 下级挡墙前缘石板漫步带（严格在 road#7 西人行道外侧 0.10m .. 1.55m，零侵路）
    const w0E = westPt(span.z0, ROAD_WEST_CLEAR + 0.08);
    const w1E = westPt(span.z1, ROAD_WEST_CLEAR + 0.08);
    const w1W = westPt(span.z1, LOWER_WALL_OFF + 0.25);
    const w0W = westPt(span.z0, LOWER_WALL_OFF + 0.25);
    paveCol.pushExtrudedPolygon([w0E, w1E, w1W, w0W], yFoot + 0.6, yBase + 0.04);
  }

  // (B) 连续上台地滨江服务步道（z = -1586 .. -1440，宽 7.2m，标高 yTop = +1.70m，复刻航拍西侧浅石台地路）
  {
    const zSteps = [-1586.0, -1550.0, -1518.0, -1480.0, -1440.0];
    for (let i = 0; i < zSteps.length - 1; i++) {
      const zA = zSteps[i];
      const zB = zSteps[i + 1];
      const eA = westPt(zA, UPPER_WALL_OFF + 0.35);
      const eB = westPt(zB, UPPER_WALL_OFF + 0.35);
      const wB = westPt(zB, PROM_WEST_OFF);
      const wA = westPt(zA, PROM_WEST_OFF);
      paveCol.pushExtrudedPolygon([eA, eB, wB, wA], yFoot, yTop);

      // 装饰铺装石带（每 12m 一道横向暖石分隔带，+0.02m 绝不 Z-fighting）
      for (let z = zA + 6; z < zB - 3; z += 12) {
        const rr = sampleRoad7AtZ(z);
        const bc = westPt(z, (UPPER_WALL_OFF + PROM_WEST_OFF) * 0.5);
        warmCol.pushBox(bc[0], yTop + 0.015, bc[1], PROM_WEST_OFF - UPPER_WALL_OFF - 0.8, 0.03, 0.65, rr.yaw);
      }
    }

    // 南北两端封头端墙（防止端点外露切面）
    for (const [zEnd, dirSign] of [
      [-1586.0, -1],
      [-1440.0, 1],
    ]) {
      const rr = sampleRoad7AtZ(zEnd);
      const pOuter = westPt(zEnd, LOWER_WALL_OFF);
      const pInner = westPt(zEnd, PROM_WEST_OFF);
      // 端头石墩门柱（南端紧邻 road#603 市委东门入口，做厚重礼仪转角石柱）
      const pillarH = dirSign > 0 ? (yTop - yBase) + 1.85 : (yTop - yBase) + 1.25;
      const pc = westPt(zEnd, UPPER_WALL_OFF + 0.55);
      trimCol.pushBox(pc[0], yFoot + (yBase + pillarH - yFoot) * 0.5, pc[1], 1.55, yBase + pillarH - yFoot, 1.55, rr.yaw);
      copingCol.pushBox(pc[0], yBase + pillarH + 0.14, pc[1], 1.82, 0.28, 1.82, rr.yaw);

      // 南北端垂直封闭挡土墙（直插地面以下）
      const midE = [(pOuter[0] + pInner[0]) * 0.5, (pOuter[1] + pInner[1]) * 0.5];
      const spanW = Math.hypot(pInner[0] - pOuter[0], pInner[1] - pOuter[1]);
      wallCol.pushBox(midE[0], (yFoot + yTop) * 0.5, midE[1], spanW, yTop - yFoot, 0.9, rr.yaw);
    }
  }

  // (C) 中轴礼仪双跑合流大台阶（z = -1529 .. -1507，正对江岸主半圆挑台 z = -1518！）
  {
    const zC = -1518.0;
    const rc = sampleRoad7AtZ(zC);
    const frame = makeLocalFrame(rc.x, rc.z, rc.yaw);

    // 1) 中层观景挑台（-X 方向为西，局部 x = -LOWER_WALL_OFF .. -UPPER_WALL_OFF，长 10.6m，标高 yMid）
    const landX0 = -(ROAD_WEST_CLEAR + 0.45); // 略向东挑出主挡墙面 1.1m，形成礼仪入口前庭！
    const landX1 = -(UPPER_WALL_OFF + 1.1);
    const landCx = (landX0 + landX1) * 0.5;
    const landW = Math.abs(landX1 - landX0);
    // 实心中层平台基座（直插 yFoot）
    frame.box(wallCol, landCx, (yFoot + yMid) * 0.5, 0, landW, yMid - yFoot, 9.6);
    frame.box(warmCol, landCx, yMid + 0.03, 0, landW + 0.22, 0.08, 9.8);
    // 平台东侧前缘石质压顶与观景栏杆
    const frontRailA = frame.xz(landX0 - 0.25, -4.6);
    const frontRailB = frame.xz(landX0 - 0.25, 4.6);
    pushLotusBalustrade(copingCol, [frontRailA, frontRailB], yMid + 0.06, {
      height: 0.98,
      postSpacing: 2.3,
      postWidth: 0.26,
      railThickness: 0.14,
      finialCollector: trimCol,
    });

    // 中层平台后背「市委东门」雕石景墙与金字铭牌（位于两跑下梯之间、上跑主梯东侧两侧分设双景碑）
    for (const s of [-1, 1]) {
      frame.box(trimCol, -(UPPER_WALL_OFF + 0.2), (yMid + yTop + 1.15) * 0.5, s * 4.75, 0.95, yTop - yMid + 1.15, 2.2);
      frame.box(copingCol, -(UPPER_WALL_OFF + 0.2), yTop + 1.24, s * 4.75, 1.18, 0.22, 2.46);
      frame.box(goldCol, -(UPPER_WALL_OFF - 0.30), yTop + 0.42, s * 4.75, 0.08, 0.72, 1.35);
    }

    // 2) 下段南北对称双跑大石阶（沿滨江东路并行，从 z=-1529 / -1507 向上汇聚至 z=-1522.8 / -1513.2 中层平台）
    const lowStairX = -(ROAD_WEST_CLEAR + 2.05);
    const northStart = frame.xz(lowStairX, -11.0);
    const northEnd = frame.xz(lowStairX, -4.75);
    buildStairFlight(paveCol, {
      start: northStart,
      end: northEnd,
      y0: yBase,
      y1: yMid + 0.05,
      width: 3.1,
      riserHeight: 0.155,
      solidBase: true,
      baseY: yFoot,
      cheekWidth: 0.36,
      cheekHeight: 0.34,
    });
    const southStart = frame.xz(lowStairX, 11.0);
    const southEnd = frame.xz(lowStairX, 4.75);
    buildStairFlight(paveCol, {
      start: southStart,
      end: southEnd,
      y0: yBase,
      y1: yMid + 0.05,
      width: 3.1,
      riserHeight: 0.155,
      solidBase: true,
      baseY: yFoot,
      cheekWidth: 0.36,
      cheekHeight: 0.34,
    });

    // 下段双跑楼梯外侧不锈钢/墨绿斜扶手
    for (const [sPt, ePt] of [
      [frame.xz(lowStairX + 1.72, -10.8), frame.xz(lowStairX + 1.72, -4.8)],
      [frame.xz(lowStairX + 1.72, 10.8), frame.xz(lowStairX + 1.72, 4.8)],
    ]) {
      buildRailingRun(
        railCol,
        [
          [sPt[0], yBase + 0.12, sPt[1]],
          [ePt[0], yMid + 0.18, ePt[1]],
        ],
        0,
        { height: 0.96, bars: 3, postSpacing: 1.8 }
      );
    }

    // 3) 上段宽 7.0m 礼仪轴线大石阶（正对西侧市委东门上台地，由中层平台 yMid 登至 yTop）
    const upStart = frame.xz(-(UPPER_WALL_OFF - 0.45), 0);
    const upEnd = frame.xz(-(UPPER_WALL_OFF + 4.35), 0);
    buildStairFlight(paveCol, {
      start: upStart,
      end: upEnd,
      y0: yMid + 0.04,
      y1: yTop + 0.02,
      width: 7.0,
      riserHeight: 0.15,
      solidBase: true,
      baseY: yFoot,
      cheekWidth: 0.48,
      cheekHeight: 0.38,
    });
    // 中央礼仪分隔扶手 + 两侧斜扶手
    for (const lz of [-3.65, 0.0, 3.65]) {
      const a = frame.xz(-(UPPER_WALL_OFF - 0.35), lz);
      const b = frame.xz(-(UPPER_WALL_OFF + 4.30), lz);
      buildRailingRun(
        railCol,
        [
          [a[0], yMid + 0.12, a[1]],
          [b[0], yTop + 0.12, b[1]],
        ],
        0,
        { height: 0.95, bars: 2, postSpacing: 1.6 }
      );
    }

    // 入口两侧石砌花坛与复古球形门灯
    for (const s of [-1, 1]) {
      const fp = frame.xz(-(ROAD_WEST_CLEAR + 1.65), s * 11.9);
      pushStonePlanter(trimCol, copingCol, turfCol, fp[0], yBase, fp[1], 2.2, 1.55, 0.62, rc.yaw);
      const lp = frame.xz(-(ROAD_WEST_CLEAR + 0.65), s * 4.5);
      pushBoulevardGlobeLamp(trimCol, metalCol, globeCol, lp[0], yMid + 0.06, lp[1], 3.2);
    }
  }

  // (D) 南北两处次级登台石梯（z = -1566 与 z = -1462，单跑折梯直连人行道与上层台地）
  for (const zStair of [-1566.0, -1462.0]) {
    const rs = sampleRoad7AtZ(zStair);
    const f = makeLocalFrame(rs.x, rs.z, rs.yaw);

    // 阶梯入口基础石板
    f.box(paveCol, -(ROAD_WEST_CLEAR + 2.5), (yFoot + yBase + 0.04) * 0.5, 0, 5.2, yBase + 0.04 - yFoot, 9.0);
    // 实心直跑登台大石阶（宽 4.2m，从 yBase 升至 yTop）
    const pStart = f.xz(-(ROAD_WEST_CLEAR + 0.95), 0);
    const pEnd = f.xz(-(UPPER_WALL_OFF + 3.95), 0);
    buildStairFlight(paveCol, {
      start: pStart,
      end: pEnd,
      y0: yBase + 0.03,
      y1: yTop + 0.02,
      width: 4.2,
      riserHeight: 0.16,
      solidBase: true,
      baseY: yFoot,
      cheekWidth: 0.42,
      cheekHeight: 0.34,
    });
    for (const side of [-1, 1]) {
      const a = f.xz(-(ROAD_WEST_CLEAR + 0.95), side * 2.22);
      const b = f.xz(-(UPPER_WALL_OFF + 3.95), side * 2.22);
      buildRailingRun(
        railCol,
        [
          [a[0], yBase + 0.14, a[1]],
          [b[0], yTop + 0.14, b[1]],
        ],
        0,
        { height: 0.95, bars: 3, postSpacing: 1.8 }
      );
      // 梯口对称石柱与球灯
      const lp = f.xz(-(UPPER_WALL_OFF + 0.45), side * 2.65);
      pushBoulevardGlobeLamp(trimCol, metalCol, globeCol, lp[0], yTop, lp[1], 3.1);
    }
  }

  // (E) 上台地滨江步道沿线长椅与复古景观路灯
  for (let z = -1578; z <= -1448; z += 18) {
    if (Math.abs(z - -1518) < 9 || Math.abs(z - -1566) < 6 || Math.abs(z - -1462) < 6) continue;
    const rr = sampleRoad7AtZ(z);
    const lp = westPt(z, UPPER_WALL_OFF + 1.15);
    pushBoulevardGlobeLamp(trimCol, metalCol, globeCol, lp[0], yTop, lp[1], 3.3);
    const bp = westPt(z + 5.5, UPPER_WALL_OFF + 1.55);
    // 长椅面朝东（望柳江与江心洲）：局部 +Z 为东，故 yaw = rr.yaw + PI/2
    pushStoneWoodBench(group, trimCol, woodCol, bp[0], yTop, bp[1], rr.yaw + Math.PI * 0.5, 2.4);
  }

  addMeshWithEdges(group, wallCol.toGeometry(), materialLib.get('embankmentWall'), materialLib, {
    name: 'RetainingWallMasonry',
    edgeAngle: 24,
  });
  addMeshWithEdges(group, trimCol.toGeometry(), materialLib.get('fqStoneDark'), materialLib, {
    name: 'RetainingWallPilasters',
    edgeAngle: 24,
  });
  addMeshWithEdges(group, copingCol.toGeometry(), materialLib.get('embankmentCoping'), materialLib, {
    name: 'RetainingWallCopingAndBalustrade',
    edgeAngle: 24,
  });
  addMeshWithEdges(group, paveCol.toGeometry(), materialLib.get('fqStoneLight'), materialLib, {
    name: 'UpperTerracePavingAndStairs',
    edgeAngle: 26,
  });
  addMeshWithEdges(group, warmCol.toGeometry(), materialLib.get('fqStoneWarm'), materialLib, {
    name: 'RetainingWallAccentStone',
    edgeAngle: 26,
  });
  addMeshWithEdges(group, turfCol.toGeometry(), materialLib.get('parkTerrace'), materialLib, {
    name: 'RetainingWallPlanterTurf',
    softEdges: true,
    edgeAngle: 32,
  });
  addMeshWithEdges(group, flowerCol.toGeometry(), materialLib.get('cbdFlower'), materialLib, {
    name: 'RetainingWallBougainvillea',
    edges: false,
  });
  addMeshWithEdges(group, railCol.toGeometry(), materialLib.get('fqRailingGreen'), materialLib, {
    name: 'StairHandrails',
    edges: false,
  });
  addMeshWithEdges(group, metalCol.toGeometry(), materialLib.get('fqMetalDark'), materialLib, {
    name: 'RetainingLampPoles',
    edges: false,
  });
  addMeshWithEdges(group, globeCol.toGeometry(), materialLib.get('roadLampHead'), materialLib, {
    name: 'RetainingLampGlobes',
    edges: false,
  });
  addMeshWithEdges(group, goldCol.toGeometry(), materialLib.get('ybGold'), materialLib, {
    name: 'EastGateWallPlaques',
    edgeAngle: 24,
  });
  addMeshWithEdges(group, woodCol.toGeometry(), materialLib.get('fqWood'), materialLib, {
    name: 'UpperTerraceBenches',
    edges: false,
    isThinBarrier: true,
  });

  return group;
}

// ---------------------------------------------------------------------------
// 2. 东岸三大临江悬挑观景台（主半圆挑台 + 南扇形亲水阶梯挑台 + 北直线挑台 + 江面水文浮台）
// ---------------------------------------------------------------------------

function buildShiwuCantileverBalconies(datums, materialLib) {
  const group = new THREE.Group();
  group.name = 'ShiwuCantileverBalconies';

  const deckCol = createCollector();     // fqStoneLight（挑台主面板与几何亮石拼花）
  const inlayCol = createCollector();    // fqStoneWarm（放射拼花与踏步）
  const fasciaCol = createCollector();   // bridgeConcrete（悬挑侧檐与变截面弧腹牛腿托梁）
  const pierCol = createCollector();     // bridgePier（水下沉箱圆墩与挡水基墙，深插 -10.5m）
  const copingCol = createCollector();   // embankmentCoping（石砌望柱与压顶）
  const railCol = createCollector();     // fqRailingGreen（柳州标志性墨绿滨江四杠栏杆）
  const metalCol = createCollector();    // fqMetalDark（灯杆与系缆柱）
  const globeCol = createCollector();    // roadLampHead（球形灯罩）
  const woodCol = createCollector();     // fqWood（弧形观江木长椅）
  const accentCol = createCollector();   // dmRidgeRed（江面浮台小红顶与航标饰带）

  const yProm = datums.promenadeY;       // -0.82
  const yBalc = datums.balconyY;         // -0.76
  const yMidQ = datums.midQuayY;         // -2.22
  const yLowQ = datums.lowerQuayY;       // -3.65
  const yWater = datums.waterY;          // -5.00
  const yBed = datums.riverBedY;         // -10.50

  // =========================================================================
  // (A) 核心半圆形临江观景挑台（z = -1518，精准匹配 ArcGIS 航拍正中偏右白色半圆挑台！）
  // =========================================================================
  {
    const sh = sampleShoreAtZ(-1518.0);
    const cx = sh.x + sh.ex * 0.45;
    const cz = sh.z + sh.ez * 0.45;
    const R = 11.6;
    const segs = 28;
    // 挑台局部坐标系：+X 为岸线东向法线（朝柳江），+Z 为岸线南向切线
    const f = makeLocalFrame(cx, cz, sh.yaw);

    // 1) 半圆形实心主挑板（顶面 yBalc = -0.76m，厚 0.56m，向西略伸入岸侧 -2.6m 稳固锚固）
    const slabRing = [];
    slabRing.push(f.xz(-2.6, -R - 0.8));
    for (let i = 0; i <= segs; i++) {
      // 从北 (-PI/2) 经东 (0) 到南 (+PI/2)
      const ang = -Math.PI * 0.5 + (Math.PI * i) / segs;
      slabRing.push(f.xz(Math.cos(ang) * R, Math.sin(ang) * R));
    }
    slabRing.push(f.xz(-2.6, R + 0.8));
    deckCol.pushExtrudedPolygon(slabRing, yBalc - 0.56, yBalc);

    // 2) 外缘突出挑檐饰带（+0.14m 挑出，厚 0.34m，增强建筑立体光影）
    const fasciaPts = [];
    for (let i = 0; i <= segs; i++) {
      const ang = -Math.PI * 0.5 + (Math.PI * i) / segs;
      fasciaPts.push(f.xz(Math.cos(ang) * (R + 0.14), Math.sin(ang) * (R + 0.14)));
    }
    for (let i = 0; i < segs; i++) {
      const a = fasciaPts[i];
      const b = fasciaPts[i + 1];
      const mx = (a[0] + b[0]) * 0.5;
      const mz = (a[1] + b[1]) * 0.5;
      const segL = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const segYaw = Math.atan2(b[0] - a[0], b[1] - a[1]);
      fasciaCol.pushBox(mx, yBalc - 0.18, mz, 0.34, 0.36, segL + 0.08, segYaw);
    }

    // 3) 航拍实景几何放射石材拼花（中心圆形花坛徽章 + 中环 + 8 条放射肋线，微抬 +0.025m 防闪面）
    const medRing = [];
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      medRing.push(f.xz(3.4 + Math.cos(a) * 2.15, Math.sin(a) * 2.15));
    }
    inlayCol.pushExtrudedPolygon(medRing, yBalc - 0.02, yBalc + 0.028);
    // 中心徽章内圈小圆台
    const innerMed = [];
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      innerMed.push(f.xz(3.4 + Math.cos(a) * 1.15, Math.sin(a) * 1.15));
    }
    deckCol.pushExtrudedPolygon(innerMed, yBalc + 0.01, yBalc + 0.052);

    // 7 条放射状暖石分隔带（连接中心与外缘）
    for (let k = -3; k <= 3; k++) {
      const ang = (k / 4) * (Math.PI * 0.5);
      const p0 = f.xz(Math.cos(ang) * 0.8, Math.sin(ang) * 0.8);
      const p1 = f.xz(Math.cos(ang) * (R - 0.55), Math.sin(ang) * (R - 0.55));
      const mx = (p0[0] + p1[0]) * 0.5;
      const mz = (p0[1] + p1[1]) * 0.5;
      const rl = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
      const ry = Math.atan2(p1[0] - p0[0], p1[1] - p0[1]);
      inlayCol.pushBox(mx, yBalc + 0.015, mz, 0.42, 0.03, rl, ry);
    }

    // 4) 下方 9 根变截面弧腹悬挑牛腿托梁 + 水下弧形承台与 5 根深水圆柱沉箱墩（直插河床 yBed = -10.5m！）
    for (let i = 0; i < 9; i++) {
      const ang = -Math.PI * 0.44 + (Math.PI * 0.88 * i) / 8;
      const rootXZ = f.xz(Math.cos(ang) * 1.2 - 1.2, Math.sin(ang) * (R * 0.35));
      const tipXZ = f.xz(Math.cos(ang) * (R - 0.35), Math.sin(ang) * (R - 0.35));
      pushCantileverCorbelRib(fasciaCol, rootXZ, tipXZ, yBalc - 0.52, 3.15, 0.48, 0.52, 7);
    }

    // 半圆内圈实心挡水弧墙基座（r = 6.2m，从 yBalc - 0.52 直插至 yBed = -10.5m，彻底消除空洞感）
    const coreAbutRing = [f.xz(-2.8, -6.8)];
    for (let i = 0; i <= 16; i++) {
      const ang = -Math.PI * 0.5 + (Math.PI * i) / 16;
      coreAbutRing.push(f.xz(Math.cos(ang) * 6.4, Math.sin(ang) * 6.4));
    }
    coreAbutRing.push(f.xz(-2.8, 6.8));
    pierCol.pushExtrudedPolygon(coreAbutRing, yBed, yBalc - 0.50);

    // 外圈 5 根大直径实心圆柱沉箱墩（r = 0.72m，承托悬挑牛腿中段，直插河床 -10.5m）
    for (let p = 0; p < 5; p++) {
      const ang = -Math.PI * 0.38 + (Math.PI * 0.76 * p) / 4;
      const pp = f.xz(Math.cos(ang) * (R - 2.35), Math.sin(ang) * (R - 2.35));
      // 墩身直插河床 + 墩顶扩大帽梁
      pierCol.pushCylinder(pp[0], yBed, pp[1], 0.82, 0.70, (yBalc - 1.25) - yBed, 14);
      fasciaCol.pushCylinder(pp[0], yBalc - 1.35, pp[1], 0.84, 1.02, 0.85, 14);
      // 墩脚防撞水下扩大环
      pierCol.pushCylinder(pp[0], yWater - 0.9, pp[1], 1.02, 0.92, 1.25, 14);
    }

    // 5) 临江弧形墨绿四杠栏杆 + 9 座花岗岩石望柱 + 5 盏复古球灯 + 4 张观江实木长椅
    const railPts = [];
    for (let i = 0; i <= segs; i++) {
      const ang = -Math.PI * 0.5 + (Math.PI * i) / segs;
      railPts.push(f.xz(Math.cos(ang) * (R - 0.24), Math.sin(ang) * (R - 0.24)));
    }
    buildRailingRun(railCol, railPts, yBalc, {
      height: 1.08,
      bars: 4,
      postSpacing: 1.9,
      railRadius: 0.032,
      topRailRadius: 0.048,
      postRadius: 0.04,
    });
    for (let i = 0; i <= 8; i++) {
      const ang = -Math.PI * 0.5 + (Math.PI * i) / 8;
      const pp = f.xz(Math.cos(ang) * (R - 0.24), Math.sin(ang) * (R - 0.24));
      copingCol.pushBox(pp[0], yBalc + 0.56, pp[1], 0.36, 1.12, 0.36, sh.yaw - ang);
      copingCol.pushBox(pp[0], yBalc + 1.18, pp[1], 0.44, 0.14, 0.44, sh.yaw - ang);
      if (i % 2 === 0 && i > 0 && i < 8) {
        pushBoulevardGlobeLamp(copingCol, metalCol, globeCol, pp[0], yBalc + 1.24, pp[1], 1.75);
      }
    }
    // 4 张沿弧线内退摆放的观江长椅（面朝外眺望柳江与江心洲）
    for (const ang of [-0.95, -0.35, 0.35, 0.95]) {
      const bp = f.xz(Math.cos(ang) * (R - 2.35), Math.sin(ang) * (R - 2.35));
      // 椅面朝向径向向外 (cos(ang), sin(ang))
      const benchYaw = sh.yaw + Math.PI * 0.5 - ang;
      pushStoneWoodBench(group, copingCol, woodCol, bp[0], yBalc, bp[1], benchYaw, 2.35);
    }
  }

  // =========================================================================
  // (B) 南段扇形多级亲水观景挑台（z = -1406，精准复刻 ArcGIS 航拍右下角扇形格栅亲水广场！）
  // =========================================================================
  {
    const sh = sampleShoreAtZ(-1406.0);
    const cx = sh.x - sh.ex * 1.2;
    const cz = sh.z - sh.ez * 1.2;
    const f = makeLocalFrame(cx, cz, sh.yaw);
    const segs = 28;

    // 1) 上层弧形观景主台（R = 11.2m，与高位漫步道 yProm = -0.82m 无缝衔接，延伸至水岸外侧）
    const rTop = 10.6;
    const topRing = [f.xz(-3.8, -22.5)];
    for (let i = 0; i <= segs; i++) {
      const ang = -Math.PI * 0.5 + (Math.PI * i) / segs;
      topRing.push(f.xz(Math.cos(ang) * rTop, Math.sin(ang) * (rTop * 1.85)));
    }
    topRing.push(f.xz(-3.8, 22.5));
    deckCol.pushExtrudedPolygon(topRing, yMidQ - 0.4, yBalc);

    // 2) 中层扇形格栅拼花亲水挑台（R = 14.8m，标高 yMidQ = -2.22m，航拍可见清晰弧形石格栅纹理）
    const rMid = 14.8;
    const midRing = [f.xz(-1.5, -24.8)];
    for (let i = 0; i <= segs; i++) {
      const ang = -Math.PI * 0.5 + (Math.PI * i) / segs;
      midRing.push(f.xz(Math.cos(ang) * rMid, Math.sin(ang) * (rMid * 1.55)));
    }
    midRing.push(f.xz(-1.5, 24.8));
    inlayCol.pushExtrudedPolygon(midRing, yLowQ - 0.4, yMidQ);

    // 放射格栅拼花肋条（复刻航拍右下角扇形广场清晰石材网格！）
    for (let k = -5; k <= 5; k++) {
      const ang = (k / 6) * (Math.PI * 0.48);
      const p0 = f.xz(Math.cos(ang) * (rTop - 0.2), Math.sin(ang) * (rTop * 1.82));
      const p1 = f.xz(Math.cos(ang) * (rMid - 0.3), Math.sin(ang) * (rMid * 1.52));
      const mx = (p0[0] + p1[0]) * 0.5;
      const mz = (p0[1] + p1[1]) * 0.5;
      const rl = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
      const ry = Math.atan2(p1[0] - p0[0], p1[1] - p0[1]);
      deckCol.pushBox(mx, yMidQ + 0.018, mz, 0.34, 0.036, rl, ry);
    }

    // 3) 底层亲水石阶码头基座（R = 17.0m，标高 yLowQ = -3.65m，实体深插河床 -10.5m 零悬空）
    const rLow = 17.0;
    const lowRing = [f.xz(-1.0, -25.8)];
    for (let i = 0; i <= segs; i++) {
      const ang = -Math.PI * 0.5 + (Math.PI * i) / segs;
      lowRing.push(f.xz(Math.cos(ang) * rLow, Math.sin(ang) * (rLow * 1.44)));
    }
    lowRing.push(f.xz(-1.0, 25.8));
    pierCol.pushExtrudedPolygon(lowRing, yBed, yLowQ);

    // 4) 三级扇形大台阶（自上层台 yBalc 逐级弧形踏步下至中层 yMidQ，再下至亲水层 yLowQ）
    for (const [angStair] of [[-0.48], [0.0], [0.48]]) {
      const cA = Math.cos(angStair);
      const sA = Math.sin(angStair);
      buildStairFlight(deckCol, {
        start: f.xz(cA * rTop, sA * rTop * 1.75),
        end: f.xz(cA * (rTop + 3.0), sA * (rTop + 3.0) * 1.62),
        y0: yBalc,
        y1: yMidQ,
        width: 3.4,
        riserHeight: 0.16,
        solidBase: true,
        baseY: yLowQ - 0.5,
      });
      buildStairFlight(inlayCol, {
        start: f.xz(cA * (rMid - 0.2), sA * (rMid - 0.2) * 1.52),
        end: f.xz(cA * (rLow - 0.2), sA * (rLow - 0.2) * 1.42),
        y0: yMidQ,
        y1: yLowQ,
        width: 3.8,
        riserHeight: 0.16,
        solidBase: true,
        baseY: yWater - 1.5,
      });
    }

    // 5) 扇形上台与中台临江栏杆及复古球灯
    const midRailPts = [];
    for (let i = 0; i <= segs; i++) {
      const ang = -Math.PI * 0.5 + (Math.PI * i) / segs;
      midRailPts.push(f.xz(Math.cos(ang) * (rMid - 0.26), Math.sin(ang) * (rMid * 1.55 - 0.26)));
    }
    buildRailingRun(railCol, midRailPts, yMidQ, {
      height: 1.05,
      bars: 4,
      postSpacing: 2.2,
    });
    for (let i = 1; i < 6; i++) {
      const ang = -Math.PI * 0.42 + (Math.PI * 0.84 * i) / 6;
      const lp = f.xz(Math.cos(ang) * (rTop - 0.65), Math.sin(ang) * (rTop * 1.80));
      pushBoulevardGlobeLamp(copingCol, metalCol, globeCol, lp[0], yBalc, lp[1], 3.2);
    }
  }

  // =========================================================================
  // (C) 北段 54m 直线悬挑临江观景栈桥平台（z = -1602 .. -1548，精准匹配航拍右上角白色直线挑台！）
  // =========================================================================
  {
    const zN0 = -1602.0;
    const zN1 = -1548.0;
    const sh0 = sampleShoreAtZ(zN0);
    const sh1 = sampleShoreAtZ(zN1);
    const r0 = sampleRoad7AtZ(zN0);
    const r1 = sampleRoad7AtZ(zN1);

    // 内边紧贴 road#7 东人行道外侧 (+7.55m)，外边向柳江悬挑出实测岸线 +4.2m！
    const in0 = [r0.x + r0.ex * 7.55, r0.z + r0.ez * 7.55];
    const in1 = [r1.x + r1.ex * 7.55, r1.z + r1.ez * 7.55];
    const out0 = [sh0.x + sh0.ex * 4.2, sh0.z + sh0.ez * 4.2];
    const out1 = [sh1.x + sh1.ex * 4.2, sh1.z + sh1.ez * 4.2];

    // 实心悬挑主面板（yBalc - 0.52 .. yBalc）
    deckCol.pushExtrudedPolygon([in0, out0, out1, in1], yBalc - 0.52, yBalc);
    // 陆侧实体挡水墙直插河床（包覆 Stage-1 通用护栏与驳岸）
    const shoreIn0 = [sh0.x + sh0.ex * 0.5, sh0.z + sh0.ez * 0.5];
    const shoreIn1 = [sh1.x + sh1.ex * 0.5, sh1.z + sh1.ez * 0.5];
    pierCol.pushExtrudedPolygon([in0, shoreIn0, shoreIn1, in1], yBed, yBalc - 0.50);

    // 11 根规律悬挑弧腹牛腿托梁 + 水下排架圆墩（每隔 5.2m 一道，直插河床 -10.5m）
    const nRibs = 11;
    for (let i = 0; i < nRibs; i++) {
      const u = i / (nRibs - 1);
      const z = zN0 + (zN1 - zN0) * u;
      const sh = sampleShoreAtZ(z);
      const rootXZ = [sh.x - sh.ex * 0.8, sh.z - sh.ez * 0.8];
      const tipXZ = [sh.x + sh.ex * 4.05, sh.z + sh.ez * 4.05];
      pushCantileverCorbelRib(fasciaCol, rootXZ, tipXZ, yBalc - 0.50, 2.65, 0.42, 0.44, 6);
      if (i % 2 === 0) {
        const pierXZ = [sh.x + sh.ex * 2.55, sh.z + sh.ez * 2.55];
        pierCol.pushCylinder(pierXZ[0], yBed, pierXZ[1], 0.62, 0.54, (yBalc - 1.15) - yBed, 12);
        fasciaCol.pushCylinder(pierXZ[0], yBalc - 1.22, pierXZ[1], 0.64, 0.78, 0.74, 12);
      }
      // 面板横向拼花缝
      const midX = (in0[0] + (in1[0] - in0[0]) * u + tipXZ[0]) * 0.5;
      const midZ = (in0[1] + (in1[1] - in0[1]) * u + tipXZ[1]) * 0.5;
      inlayCol.pushBox(midX, yBalc + 0.015, midZ, 5.2, 0.03, 0.32, sh.yaw);
    }

    // 外缘悬挑饰带与墨绿四杠栏杆 + 球灯
    const railPts = [
      [out0[0] - sh0.ex * 0.22, out0[1] - sh0.ez * 0.22],
      [out1[0] - sh1.ex * 0.22, out1[1] - sh1.ez * 0.22],
    ];
    buildRailingRun(railCol, railPts, yBalc, {
      height: 1.06,
      bars: 4,
      postSpacing: 2.2,
    });
    // 北端封闭栏杆
    buildRailingRun(
      railCol,
      [
        [in0[0] + sh0.ex * 0.2, in0[1] + sh0.ez * 0.2],
        [out0[0] - sh0.ex * 0.22, out0[1] - sh0.ez * 0.22],
      ],
      yBalc,
      { height: 1.06, bars: 4, postSpacing: 2.0 }
    );
    for (let z = zN0 + 6; z <= zN1 - 6; z += 14) {
      const sh = sampleShoreAtZ(z);
      const lp = [sh.x + sh.ex * 3.7, sh.z + sh.ez * 3.7];
      pushBoulevardGlobeLamp(copingCol, metalCol, globeCol, lp[0], yBalc, lp[1], 3.1);
    }
  }

  // =========================================================================
  // (D) 江面白色水文监测浮标小平台（(272.0, -1472.0)，直接还原航拍江中白色小红顶浮台！）
  // =========================================================================
  {
    const bx = 272.0;
    const bz = -1472.0;
    const yaw = 0.16;
    const f = makeLocalFrame(bx, bz, yaw);
    // 浮箱底座（深入水下 -1.1m，水上露出 +0.42m）
    pierCol.pushBox(bx, yWater - 0.34, bz, 4.4, 1.52, 4.4, yaw);
    deckCol.pushBox(bx, yWater + 0.48, bz, 4.6, 0.16, 4.6, yaw);
    // 四角防撞柱与围栏
    const pRing = [
      f.xz(-2.1, -2.1),
      f.xz(2.1, -2.1),
      f.xz(2.1, 2.1),
      f.xz(-2.1, 2.1),
    ];
    buildRailingRun(railCol, pRing, yWater + 0.56, {
      height: 0.92,
      bars: 3,
      postSpacing: 2.1,
      closed: true,
    });
    // 中央水文观测小屋与红瓦四坡小顶
    deckCol.pushBox(bx, yWater + 1.48, bz, 2.15, 1.85, 2.15, yaw);
    accentCol.pushBox(bx, yWater + 2.48, bz, 2.55, 0.26, 2.55, yaw);
    accentCol.pushBox(bx, yWater + 2.74, bz, 1.65, 0.28, 1.65, yaw);
    metalCol.pushCylinder(bx, yWater + 2.88, bz, 0.05, 0.03, 1.45, 6);
    globeCol.pushCylinder(bx, yWater + 4.30, bz, 0.12, 0.12, 0.22, 8);
  }

  addMeshWithEdges(group, deckCol.toGeometry(), materialLib.get('fqStoneLight'), materialLib, {
    name: 'CantileverBalconyDecks',
    edgeAngle: 24,
  });
  addMeshWithEdges(group, inlayCol.toGeometry(), materialLib.get('fqStoneWarm'), materialLib, {
    name: 'CantileverBalconyInlays',
    edgeAngle: 26,
  });
  addMeshWithEdges(group, fasciaCol.toGeometry(), materialLib.get('bridgeConcrete'), materialLib, {
    name: 'CantileverCorbelRibsAndFascia',
    edgeAngle: 24,
  });
  addMeshWithEdges(group, pierCol.toGeometry(), materialLib.get('bridgePier'), materialLib, {
    name: 'CantileverCaissonPiers',
    edgeAngle: 28,
  });
  addMeshWithEdges(group, copingCol.toGeometry(), materialLib.get('embankmentCoping'), materialLib, {
    name: 'CantileverStonePosts',
    edgeAngle: 24,
  });
  addMeshWithEdges(group, railCol.toGeometry(), materialLib.get('fqRailingGreen'), materialLib, {
    name: 'CantileverRiverRailings',
    edges: false,
  });
  addMeshWithEdges(group, metalCol.toGeometry(), materialLib.get('fqMetalDark'), materialLib, {
    name: 'CantileverLampPoles',
    edges: false,
  });
  addMeshWithEdges(group, globeCol.toGeometry(), materialLib.get('roadLampHead'), materialLib, {
    name: 'CantileverLampGlobes',
    edges: false,
  });
  addMeshWithEdges(group, woodCol.toGeometry(), materialLib.get('fqWood'), materialLib, {
    name: 'CantileverViewingBenches',
    edges: false,
    isThinBarrier: true,
  });
  addMeshWithEdges(group, accentCol.toGeometry(), materialLib.get('dmRidgeRed'), materialLib, {
    name: 'RiverBuoyKioskRoof',
    edgeAngle: 24,
  });

  return group;
}

/**
 * 构建「市委东门高挡墙与临江悬挑台」模块（含 2 个独立命名子 Group）。
 */
export function createShiwuRetainingWallAndCantilever(datums, mapCtx, materialLib) {
  const resolved = datums || resolveShiwuDatums(mapCtx);
  const modGroup = new THREE.Group();
  modGroup.name = 'ShiwuRetainingWallAndCantileverModule';

  const retainingWall = buildShiwuHighRetainingWall(resolved, materialLib);
  const cantileverBalconies = buildShiwuCantileverBalconies(resolved, materialLib);

  modGroup.add(retainingWall, cantileverBalconies);
  return modGroup;
}
