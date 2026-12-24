import * as THREE from 'three';
import {
  resolveShiwuDatums,
  sampleRoad7AtZ,
  sampleShoreAtZ,
  isInShiwuProtectedRoad,
  distToSegment2D,
  makeLocalFrame,
  createCollector,
  addMeshWithEdges,
  buildStairFlight,
  buildRailingRun,
  createInstancedProps,
  pushBatteredRetainingRun,
  pushSolidUpturnedRoof,
  pushLotusBalustrade,
  pushStoneWoodBench,
  pushBoulevardGlobeLamp,
  pushStonePlanter,
  buildSubtropicalCanopyProto,
  buildTreeTrunkProto,
  hash01,
} from './ShiwuEastGateKit.js';

/**
 * 阶段 4.6「市委东门滨江景观长廊、亲水大台阶与林荫绿带」模块（ShiwuRiversidePromenadeAndStairs.js）
 *
 * 包含 2 个独立命名子 THREE.Group：
 * 1. `ShiwuRiversidePromenadeAndStairs`：
 *    - 东岸高位防洪观景漫步道（z = -1550 .. -1374，顶标高 promenadeY = -0.82m），
 *      实体基座自东人行道外缘 (+7.55m) 铺至岸线外侧 (+0.65m) 并直插河床 -10.5m，
 *      100% 完整包覆 Stage-1 通用护栏（-0.90m）与压顶（-1.94m），绝无旧栏杆穿帮与闪面；
 *    - 4 处宽大 6 级入口石阶（z = -1536, -1500, -1462, -1422）连接滨江东路人行道（-1.84m）与高位漫步道（-0.82m）；
 *    - 对称滨江亲水大台阶与低位亲水石码头（z = -1494 .. -1434）：双跑大台阶自高位漫步道层层跌落至中层观景台（-2.22m）
 *      及低位亲水码头（-3.65m，仅高于水面 1.35m），配踏水石阶直抵水下 -5.3m 与铸铁系缆柱；
 *    - 东岸 6 跨木构观江紫藤花架长廊（z = -1478 .. -1454）与八角重檐临江观江亭（z = -1445，实心翘角飞檐屋顶）。
 * 2. `ShiwuBoulevardLandscape`：
 *    - 精准还原 docs/references/arcgis-aerials/arcgis-13-shiwu-east-gate.jpg 沿滨江东路东侧与西侧高挡墙顶部的浓密亚热带林荫行道树带，
 *      采用 5 个高效 InstancedMesh（深绿/中绿/亮绿/洋紫荆粉花树冠 + 深埋树干），严格避让道路、挑台、亭廊与大台阶。
 */

function buildShiwuRiversidePromenadeAndStairs(datums, materialLib) {
  const group = new THREE.Group();
  group.name = 'ShiwuRiversidePromenadeAndStairs';

  const deckCol = createCollector();     // fqStoneLight（高位漫步道铺装与台阶）
  const warmCol = createCollector();     // fqStoneWarm（中/低亲水平台与装饰拼花带）
  const wallCol = createCollector();     // embankmentWall（西侧防洪石基墙与临江挡墙）
  const darkCol = createCollector();     // fqStoneDark（石垛、低位码头墙体、亭柱础）
  const pierCol = createCollector();     // bridgePier（水下深埋基座与圆墩，直插 -10.5m）
  const copingCol = createCollector();   // embankmentCoping（压顶石、望柱、观江亭栏杆）
  const railCol = createCollector();     // fqRailingGreen（临江墨绿四杠栏杆）
  const timberRedCol = createCollector();// ybTimberRed（观江亭朱红立柱与额枋）
  const timberCol = createCollector();   // ybTimberDark（滨江花架长廊梁柱）
  const woodCol = createCollector();     // fqWood（花架椽条与观江长椅木板）
  const tileCol = createCollector();     // ybTileDark（八角观江亭重檐青瓦）
  const ridgeCol = createCollector();    // ybRidgeWhite（飞檐白灰脊线）
  const goldCol = createCollector();     // ybGold（观江亭宝顶与匾额）
  const metalCol = createCollector();    // fqMetalDark（灯杆与码头系缆柱）
  const globeCol = createCollector();    // roadLampHead（复古球形灯罩）
  const turfCol = createCollector();     // parkTerrace（漫步道西侧阶梯绿带树池）

  const ySidewalk = datums.sidewalkY;    // -1.844
  const yProm = datums.promenadeY;       // -0.82
  const yMidQ = datums.midQuayY;         // -2.22
  const yLowQ = datums.lowerQuayY;       // -3.65
  const yWater = datums.waterY;          // -5.00
  const yBed = datums.riverBedY;         // -10.50
  const yFoot = datums.retainingFootingY;// -3.40

  const ROAD_EAST_CLEAR = 7.55; // 严格退让 road#7 东人行道外缘

  // =========================================================================
  // (A) 东岸连续高位防洪观景漫步道主台基（z = -1550 .. -1374，分段精准贴合岸线与路缘）
  // =========================================================================
  const promZKnots = [
    -1550, -1532, -1518, -1504, -1488, -1472, -1456, -1440, -1422, -1406, -1390, -1374,
  ];
  for (let i = 0; i < promZKnots.length - 1; i++) {
    const zA = promZKnots[i];
    const zB = promZKnots[i + 1];
    const rA = sampleRoad7AtZ(zA);
    const rB = sampleRoad7AtZ(zB);
    const sA = sampleShoreAtZ(zA);
    const sB = sampleShoreAtZ(zB);

    const wA = [rA.x + rA.ex * ROAD_EAST_CLEAR, rA.z + rA.ez * ROAD_EAST_CLEAR];
    const wB = [rB.x + rB.ex * ROAD_EAST_CLEAR, rB.z + rB.ez * ROAD_EAST_CLEAR];
    const eA = [sA.x + sA.ex * 0.72, sA.z + sA.ez * 0.72];
    const eB = [sB.x + sB.ex * 0.72, sB.z + sB.ez * 0.72];

    // 实体主漫步道平台（顶面 yProm = -0.82m，底面深插 yFoot = -3.40m；临江侧加筑直插河床 -10.5m 的水下挡水墙）
    deckCol.pushExtrudedPolygon([wA, eA, eB, wB], yProm - 0.34, yProm);
    wallCol.pushExtrudedPolygon([wA, eA, eB, wB], yFoot, yProm - 0.32);

    // 临江半段深水驳岸护裙（自岸线向内 2.6m 到向外 0.95m，直插河床 -10.5m，彻底包覆无悬空）
    const shInA = [sA.x - sA.ex * 2.2, sA.z - sA.ez * 2.2];
    const shInB = [sB.x - sB.ex * 2.2, sB.z - sB.ez * 2.2];
    const shOutA = [sA.x + sA.ex * 0.95, sA.z + sA.ez * 0.95];
    const shOutB = [sB.x + sB.ex * 0.95, sB.z + sB.ez * 0.95];
    pierCol.pushExtrudedPolygon([shInA, shOutA, shOutB, shInB], yBed, yProm - 0.30);

    // 沿临江缘挑出 0.16m 白色压顶石带（强化柳江滨水清晰折痕线）
    const shMid = sampleShoreAtZ((zA + zB) * 0.5);
    const segLen = Math.hypot(eB[0] - eA[0], eB[1] - eA[1]);
    copingCol.pushBox(
      (eA[0] + eB[0]) * 0.5,
      yProm - 0.12,
      (eA[1] + eB[1]) * 0.5,
      0.56,
      0.24,
      segLen + 0.08,
      shMid.yaw
    );
  }

  // 西侧防洪矮挡墙（沿 road#7 东人行道外缘，高 1.02m，在 4 处宽大入口石阶处精准断开）
  const westWallSpans = [
    [-1550.0, -1539.5],
    [-1532.5, -1503.5],
    [-1496.5, -1465.5],
    [-1458.5, -1425.5],
    [-1418.5, -1374.0],
  ];
  for (const [z0, z1] of westWallSpans) {
    const r0 = sampleRoad7AtZ(z0);
    const r1 = sampleRoad7AtZ(z1);
    const p0 = [r0.x + r0.ex * ROAD_EAST_CLEAR, r0.z + r0.ez * ROAD_EAST_CLEAR];
    const p1 = [r1.x + r1.ex * ROAD_EAST_CLEAR, r1.z + r1.ez * ROAD_EAST_CLEAR];
    pushBatteredRetainingRun(
      { wall: wallCol, trim: darkCol, coping: copingCol },
      p0,
      p1,
      yFoot,
      yProm,
      0.75,
      {
        faceWest: true,
        visibleBaseY: ySidewalk,
        batter: 0.12,
        courseSpacing: 0.45,
        pilasterSpacing: 8.5,
        pilasterWidth: 0.48,
        pilasterProj: 0.14,
        copingHeight: 0.14,
        copingOverhang: 0.10,
      }
    );
  }

  // 4 处从滨江东路东人行道（-1.844m）登上高位观景漫步道（-0.82m）的 6 级宽大入口石阶
  for (const zEntry of [-1536.0, -1500.0, -1462.0, -1422.0]) {
    const re = sampleRoad7AtZ(zEntry);
    const f = makeLocalFrame(re.x, re.z, re.yaw);
    buildStairFlight(deckCol, {
      start: f.xz(ROAD_EAST_CLEAR + 0.05, 0),
      end: f.xz(ROAD_EAST_CLEAR + 2.35, 0),
      y0: ySidewalk,
      y1: yProm + 0.01,
      width: 6.0,
      riserHeight: 0.17,
      solidBase: true,
      baseY: yFoot,
      cheekWidth: 0.42,
      cheekHeight: 0.28,
    });
    // 入口两侧石望柱与低矮球灯
    for (const s of [-1, 1]) {
      const lp = f.xz(ROAD_EAST_CLEAR + 0.35, s * 3.35);
      pushBoulevardGlobeLamp(darkCol, metalCol, globeCol, lp[0], yProm, lp[1], 2.95);
    }
  }

  // 临江未设挑台与大台阶区段的墨绿四杠滨江护栏（精准避开主半圆挑台 -1529.6..-1506.4、亲水大阶 -1488..-1446 与南扇形台 -1429..-1382）
  const eastRailSpans = [
    [-1548.5, -1529.6],
    [-1506.4, -1488.0],
    [-1446.0, -1429.0],
    [-1382.0, -1374.5],
  ];
  for (const [z0, z1] of eastRailSpans) {
    const pts = [];
    const steps = Math.max(2, Math.ceil((z1 - z0) / 10));
    for (let k = 0; k <= steps; k++) {
      const z = z0 + ((z1 - z0) * k) / steps;
      const sh = sampleShoreAtZ(z);
      pts.push([sh.x + sh.ex * 0.46, sh.z + sh.ez * 0.46]);
    }
    buildRailingRun(railCol, pts, yProm, {
      height: 1.06,
      bars: 4,
      postSpacing: 2.1,
    });
    // 端点花岗岩石望柱
    for (const p of [pts[0], pts[pts.length - 1]]) {
      copingCol.pushBox(p[0], yProm + 0.56, p[1], 0.34, 1.12, 0.34, 0.18);
      copingCol.pushBox(p[0], yProm + 1.18, p[1], 0.42, 0.12, 0.42, 0.18);
    }
  }

  // =========================================================================
  // (B) 滨江对称亲水大台阶与低位亲水石码头（z = -1488 .. -1446，正对江心洲南端！）
  // =========================================================================
  {
    const zC = -1467.0;
    const sh = sampleShoreAtZ(zC);
    const f = makeLocalFrame(sh.x, sh.z, sh.yaw);

    // 1) 中层亲水眺台（yMidQ = -2.22m，向江伸出 0.5m .. 4.2m，长 42m）
    const midRing = [
      f.xz(-0.6, -21.0),
      f.xz(4.2, -19.5),
      f.xz(4.2, 19.5),
      f.xz(-0.6, 21.0),
    ];
    warmCol.pushExtrudedPolygon(midRing, yLowQ - 0.5, yMidQ);

    // 2) 低位亲水码头大平台（yLowQ = -3.65m，仅高水面 1.35m，向江伸出 4.0m .. 8.8m，长 34m，深插河床 -10.5m！）
    const lowRing = [
      f.xz(3.8, -17.2),
      f.xz(8.8, -15.6),
      f.xz(8.8, 15.6),
      f.xz(3.8, 17.2),
    ];
    deckCol.pushExtrudedPolygon(lowRing, yLowQ - 0.42, yLowQ);
    pierCol.pushExtrudedPolygon(lowRing, yBed, yLowQ - 0.40);

    // 3) 上段南北对称双跑大石阶（由高位漫步道 yProm = -0.82m 沿江面下至中层眺台 yMidQ = -2.22m）
    buildStairFlight(deckCol, {
      start: f.xz(2.2, -20.5),
      end: f.xz(2.2, -14.2),
      y0: yProm,
      y1: yMidQ,
      width: 3.4,
      riserHeight: 0.155,
      solidBase: true,
      baseY: yBed,
      cheekWidth: 0.34,
      cheekHeight: 0.28,
    });
    buildStairFlight(deckCol, {
      start: f.xz(2.2, 20.5),
      end: f.xz(2.2, 14.2),
      y0: yProm,
      y1: yMidQ,
      width: 3.4,
      riserHeight: 0.155,
      solidBase: true,
      baseY: yBed,
      cheekWidth: 0.34,
      cheekHeight: 0.28,
    });

    // 中央宽 12m 仪式大观景坐阶（面向柳江，自 yProm 逐级直下至 yMidQ，市民可阶梯而坐观江！）
    buildStairFlight(warmCol, {
      start: f.xz(0.2, 0),
      end: f.xz(3.6, 0),
      y0: yProm,
      y1: yMidQ,
      width: 11.6,
      riserHeight: 0.23,
      solidBase: true,
      baseY: yBed,
      cheekWidth: 0.46,
      cheekHeight: 0.30,
    });

    // 4) 下段双翼石阶（自中层眺台 yMidQ = -2.22m 下至低位亲水码头 yLowQ = -3.65m）
    for (const s of [-1, 1]) {
      buildStairFlight(deckCol, {
        start: f.xz(3.9, s * 9.5),
        end: f.xz(7.2, s * 9.5),
        y0: yMidQ,
        y1: yLowQ,
        width: 4.8,
        riserHeight: 0.16,
        solidBase: true,
        baseY: yBed,
        cheekWidth: 0.34,
        cheekHeight: 0.26,
      });
    }

    // 5) 亲水踏水石阶（自低位码头 yLowQ = -3.65m 步入柳江水面以下 -5.30m，实心踏步直插水底！）
    buildStairFlight(darkCol, {
      start: f.xz(8.6, 0),
      end: f.xz(11.4, 0),
      y0: yLowQ,
      y1: yWater - 0.35,
      width: 9.2,
      riserHeight: 0.165,
      solidBase: true,
      baseY: yBed,
      cheekWidth: 0.42,
      cheekHeight: 0.22,
    });

    // 低位码头防撞铸铁系缆柱与边缘提示护栏
    for (const lz of [-14.2, -9.5, -5.8, 5.8, 9.5, 14.2]) {
      const bp = f.xz(8.25, lz);
      metalCol.pushCylinder(bp[0], yLowQ, bp[1], 0.14, 0.11, 0.42, 8);
      metalCol.pushCylinder(bp[0], yLowQ + 0.42, bp[1], 0.17, 0.17, 0.08, 8);
    }
    // 码头两端安全护栏
    for (const s of [-1, 1]) {
      buildRailingRun(
        railCol,
        [f.xz(4.2, s * 16.5), f.xz(8.5, s * 15.2)],
        yLowQ,
        { height: 0.98, bars: 3, postSpacing: 1.8 }
      );
    }
  }

  // =========================================================================
  // (C) 东岸 6 跨木构观江长廊（z = -1478 .. -1454）与八角重檐临江观江亭（z = -1445）
  // =========================================================================
  {
    // 1) 6 跨紫藤木构观江廊架（位于高位漫步道宽阔段，严格退让 road#7 >= 9.0m）
    const bays = 6;
    const zStart = -1478.0;
    const zEnd = -1454.0;
    const baySpan = (zEnd - zStart) / bays;
    const pergolaW = 3.4;
    const pergolaH = 3.15;

    for (let i = 0; i <= bays; i++) {
      const z = zStart + i * baySpan;
      const r = sampleRoad7AtZ(z);
      const s = sampleShoreAtZ(z);
      // 廊架中心落在 road#7 东界与岸线之间安全中位
      const roadE = r.x + r.ex * (ROAD_EAST_CLEAR + 2.8);
      const shoreW = s.x - s.ex * 3.1;
      const cx = (roadE + shoreW) * 0.5;
      const f = makeLocalFrame(cx, z, s.yaw);

      // 双排花岗岩柱础 + 深棕木柱
      for (const side of [-1, 1]) {
        const px = side * (pergolaW * 0.5);
        f.box(darkCol, px, yProm + 0.24, 0, 0.42, 0.48, 0.42);
        f.box(timberCol, px, yProm + 0.48 + (pergolaH - 0.48) * 0.5, 0, 0.24, pergolaH - 0.48, 0.24);
      }
      // 横向主挑梁（两端探出 0.65m）
      f.box(timberCol, 0, yProm + pergolaH + 0.14, 0, pergolaW + 1.35, 0.28, 0.22);

      // 每跨之间纵向双纵梁 + 顶部 6 根格栅遮阳椽条 + 观江长椅
      if (i < bays) {
        const zNext = z + baySpan;
        const rN = sampleRoad7AtZ(zNext);
        const sN = sampleShoreAtZ(zNext);
        const cxN = ((rN.x + rN.ex * (ROAD_EAST_CLEAR + 2.8)) + (sN.x - sN.ex * 3.1)) * 0.5;
        const midX = (cx + cxN) * 0.5;
        const midZ = (z + zNext) * 0.5;
        const fMid = makeLocalFrame(midX, midZ, s.yaw);
        const segLen = Math.hypot(cxN - cx, zNext - z);

        for (const side of [-1, 1]) {
          fMid.box(timberCol, side * (pergolaW * 0.5), yProm + pergolaH - 0.08, 0, 0.18, 0.22, segLen + 0.12);
        }
        for (let rIdx = 0; rIdx < 6; rIdx++) {
          const lz = -segLen * 0.42 + (segLen * 0.84 * rIdx) / 5;
          fMid.box(woodCol, 0, yProm + pergolaH + 0.34, lz, pergolaW + 1.15, 0.10, 0.10);
        }
        // 廊下观江长椅（面向柳江）
        if (i % 2 === 0) {
          const bp = fMid.xz(-0.55, 0);
          pushStoneWoodBench(group, copingCol, woodCol, bp[0], yProm, bp[1], s.yaw + Math.PI * 0.5, 2.4);
        }
      }
    }

    // 2) 八角重檐临江观江亭（z = -1444.5，坐落于宽阔滨江台地，遥望江心洲！）
    const zPav = -1444.5;
    const rPav = sampleRoad7AtZ(zPav);
    const sPav = sampleShoreAtZ(zPav);
    const pavX = ((rPav.x + rPav.ex * (ROAD_EAST_CLEAR + 3.8)) + (sPav.x - sPav.ex * 3.8)) * 0.5;
    const pavZ = zPav;
    const pavR = 3.55;
    const baseY = yProm + 0.42;

    // 两级八角花岗岩须弥台基（实体直插至 yProm - 0.3m）
    const octRing = (rad) => {
      const pts = [];
      for (let k = 0; k < 8; k++) {
        const a = Math.PI / 8 + (k / 8) * Math.PI * 2;
        pts.push([pavX + Math.cos(a) * rad, pavZ + Math.sin(a) * rad]);
      }
      return pts;
    };
    darkCol.pushExtrudedPolygon(octRing(pavR + 0.65), yProm - 0.25, yProm + 0.22);
    deckCol.pushExtrudedPolygon(octRing(pavR + 0.15), yProm + 0.18, baseY);

    // 8 根朱红亭柱 + 柱础 + 环亭石质坐凳护栏（留东西南北 4 处通口）
    const colR = pavR - 0.36;
    const colH = 3.35;
    for (let k = 0; k < 8; k++) {
      const a = Math.PI / 8 + (k / 8) * Math.PI * 2;
      const x = pavX + Math.cos(a) * colR;
      const z = pavZ + Math.sin(a) * colR;
      darkCol.pushCylinder(x, baseY, z, 0.22, 0.19, 0.26, 8);
      timberRedCol.pushCylinder(x, baseY + 0.24, z, 0.15, 0.135, colH - 0.24, 10);

      // 相邻柱顶额枋
      const an = Math.PI / 8 + ((k + 1) / 8) * Math.PI * 2;
      const xn = pavX + Math.cos(an) * colR;
      const zn = pavZ + Math.sin(an) * colR;
      timberRedCol.pushStrut([x, baseY + colH - 0.22, z], [xn, baseY + colH - 0.22, zn], 0.20, 0.26);

      // 隔间雕石美人靠坐栏（留 4 处入口畅通）
      if (k % 2 === 1) {
        pushLotusBalustrade(copingCol, [[x, z], [xn, zn]], baseY, {
          height: 0.72,
          postSpacing: 1.5,
          postWidth: 0.18,
          railThickness: 0.14,
          skipStartPost: true,
          skipEndPost: true,
        });
      }
    }

    // 实心重檐八角翘角飞檐攒尖顶（下檐 + 颈部收腰 + 上檐 + 鎏金宝顶）
    const lowerEaveY = baseY + colH - 0.12;
    pushSolidUpturnedRoof(
      tileCol,
      pavX,
      pavZ,
      (pavR + 1.25) * 2,
      (pavR + 1.25) * 2,
      lowerEaveY,
      (pavR * 0.56) * 2,
      (pavR * 0.56) * 2,
      1.35,
      sPav.yaw,
      {
        sides: 8,
        cornerLift: 0.42,
        cornerFlare: 0.28,
        thickness: 0.22,
        ridgeCollector: ridgeCol,
        ridgeSize: 0.14,
      }
    );
    // 重檐间八角木窗颈部实心体
    timberRedCol.pushExtrudedPolygon(octRing(pavR * 0.52), lowerEaveY + 1.20, lowerEaveY + 2.15);
    // 上檐八角攒尖飞檐顶
    const upperEaveY = lowerEaveY + 2.02;
    pushSolidUpturnedRoof(
      tileCol,
      pavX,
      pavZ,
      (pavR * 0.92) * 2,
      (pavR * 0.92) * 2,
      upperEaveY,
      0,
      0,
      2.05,
      sPav.yaw,
      {
        sides: 8,
        cornerLift: 0.48,
        cornerFlare: 0.32,
        thickness: 0.20,
        ridgeCollector: ridgeCol,
        ridgeSize: 0.13,
      }
    );
    // 亭顶鎏金葫芦宝顶
    const apexY = upperEaveY + 2.20;
    goldCol.pushCylinder(pavX, apexY, pavZ, 0.26, 0.18, 0.22, 10);
    goldCol.pushCylinder(pavX, apexY + 0.22, pavZ, 0.22, 0.08, 0.38, 10);
    goldCol.pushCylinder(pavX, apexY + 0.60, pavZ, 0.09, 0.01, 0.42, 8);
  }

  // (D) 漫步道沿线规则石砌花坛、树池与复古球灯
  for (let z = -1546; z <= -1382; z += 16) {
    if (Math.abs(z - -1518) < 12 || Math.abs(z - -1467) < 22 || Math.abs(z - -1406) < 20) continue;
    const r = sampleRoad7AtZ(z);
    const s = sampleShoreAtZ(z);
    const midX = (r.x + r.ex * (ROAD_EAST_CLEAR + 1.4) + s.x) * 0.5;
    pushStonePlanter(darkCol, copingCol, turfCol, midX, yProm, z, 2.2, 3.6, 0.48, s.yaw);
    const lp = [s.x - s.ex * 0.75, s.z - s.ez * 0.75];
    pushBoulevardGlobeLamp(copingCol, metalCol, globeCol, lp[0], yProm, lp[1], 3.2);
  }

  addMeshWithEdges(group, deckCol.toGeometry(), materialLib.get('fqStoneLight'), materialLib, {
    name: 'PromenadeDeckAndStairs',
    edgeAngle: 24,
  });
  addMeshWithEdges(group, warmCol.toGeometry(), materialLib.get('fqStoneWarm'), materialLib, {
    name: 'WaterfrontTerraceAndSteps',
    edgeAngle: 26,
  });
  addMeshWithEdges(group, wallCol.toGeometry(), materialLib.get('embankmentWall'), materialLib, {
    name: 'PromenadeFloodWall',
    edgeAngle: 24,
  });
  addMeshWithEdges(group, darkCol.toGeometry(), materialLib.get('fqStoneDark'), materialLib, {
    name: 'PromenadeStoneTrimAndWaterSteps',
    edgeAngle: 24,
  });
  addMeshWithEdges(group, pierCol.toGeometry(), materialLib.get('bridgePier'), materialLib, {
    name: 'PromenadeSubmergedFoundation',
    edgeAngle: 28,
  });
  addMeshWithEdges(group, copingCol.toGeometry(), materialLib.get('embankmentCoping'), materialLib, {
    name: 'PromenadeCopingAndPavilionRail',
    edgeAngle: 24,
  });
  addMeshWithEdges(group, railCol.toGeometry(), materialLib.get('fqRailingGreen'), materialLib, {
    name: 'PromenadeRiverRailings',
    edges: false,
  });
  addMeshWithEdges(group, timberRedCol.toGeometry(), materialLib.get('ybTimberRed'), materialLib, {
    name: 'RiversidePavilionColumns',
    edgeAngle: 24,
  });
  addMeshWithEdges(group, timberCol.toGeometry(), materialLib.get('ybTimberDark'), materialLib, {
    name: 'RiversidePergolaFrames',
    edgeAngle: 24,
  });
  addMeshWithEdges(group, woodCol.toGeometry(), materialLib.get('fqWood'), materialLib, {
    name: 'PergolaRaftersAndBenches',
    edges: false,
    isThinBarrier: true,
  });
  addMeshWithEdges(group, tileCol.toGeometry(), materialLib.get('ybTileDark'), materialLib, {
    name: 'RiversidePavilionRoof',
    edgeAngle: 26,
  });
  addMeshWithEdges(group, ridgeCol.toGeometry(), materialLib.get('ybRidgeWhite'), materialLib, {
    name: 'RiversidePavilionRidges',
    edges: false,
  });
  addMeshWithEdges(group, goldCol.toGeometry(), materialLib.get('ybGold'), materialLib, {
    name: 'RiversidePavilionFinial',
    edges: false,
  });
  addMeshWithEdges(group, metalCol.toGeometry(), materialLib.get('fqMetalDark'), materialLib, {
    name: 'PromenadeLampsAndBollards',
    edges: false,
  });
  addMeshWithEdges(group, globeCol.toGeometry(), materialLib.get('roadLampHead'), materialLib, {
    name: 'PromenadeLampGlobes',
    edges: false,
  });
  addMeshWithEdges(group, turfCol.toGeometry(), materialLib.get('parkTerrace'), materialLib, {
    name: 'PromenadePlanterTurf',
    softEdges: true,
    edgeAngle: 32,
  });

  return group;
}

// ---------------------------------------------------------------------------
// 2. 滨江东路双侧浓密亚热带林荫绿带（InstancedMesh 高效实例化）
// ---------------------------------------------------------------------------

function buildShiwuBoulevardLandscape(datums, materialLib) {
  const group = new THREE.Group();
  group.name = 'ShiwuBoulevardLandscape';

  const canopyDark = [];
  const canopyMid = [];
  const canopyLight = [];
  const canopyFlower = [];
  const trunks = [];

  const yProm = datums.promenadeY;       // -0.82
  const yTop = datums.upperTerraceY;     // +1.70

  // 精确计算木构花架长廊中轴（z = -1478 .. -1454）与八角观江亭中心（z = -1444.5），
  // 对所有行道树实施严格欧氏净空过滤（距花架中轴 >= 6.4m => 距檐口 >= 4.0m；距观江亭心 >= 9.8m => 距飞檐 >= 4.7m），
  // 杜绝任何树干或树冠穿插花架椽条与观江亭瓦檐！
  const ROAD_EAST_CLEAR = 7.55;
  const rP0 = sampleRoad7AtZ(-1478.0);
  const sP0 = sampleShoreAtZ(-1478.0);
  const pergolaP0 = [
    ((rP0.x + rP0.ex * (ROAD_EAST_CLEAR + 2.8)) + (sP0.x - sP0.ex * 3.1)) * 0.5,
    -1478.0,
  ];
  const rP1 = sampleRoad7AtZ(-1454.0);
  const sP1 = sampleShoreAtZ(-1454.0);
  const pergolaP1 = [
    ((rP1.x + rP1.ex * (ROAD_EAST_CLEAR + 2.8)) + (sP1.x - sP1.ex * 3.1)) * 0.5,
    -1454.0,
  ];
  const rPav = sampleRoad7AtZ(-1444.5);
  const sPav = sampleShoreAtZ(-1444.5);
  const pavX = ((rPav.x + rPav.ex * (ROAD_EAST_CLEAR + 3.8)) + (sPav.x - sPav.ex * 3.8)) * 0.5;
  const pavZ = -1444.5;

  const isClearOfPavilionAndPergola = (x, z) => {
    if (distToSegment2D(x, z, pergolaP0[0], pergolaP0[1], pergolaP1[0], pergolaP1[1]) < 6.4) {
      return false;
    }
    if (Math.hypot(x - pavX, z - pavZ) < 9.8) {
      return false;
    }
    return true;
  };

  const addTree = (x, baseY, z, scale, seed, preferFlower = false) => {
    if (isInShiwuProtectedRoad(x, z, 0.85)) return;
    if (!isClearOfPavilionAndPergola(x, z)) return;
    const h = 0.85 + hash01(seed * 17.3) * 0.45;
    const s = scale * (0.88 + hash01(seed * 9.7) * 0.30);
    const rotY = hash01(seed * 23.1) * Math.PI * 2;

    trunks.push({ x, y: baseY, z, rotY, sx: s * 0.82, sy: h, sz: s * 0.82 });
    const canopyItem = {
      x,
      y: baseY + 2.35 * h,
      z,
      rotY,
      sx: s * 1.12,
      sy: s * 0.96,
      sz: s * 1.12,
    };

    const pick = hash01(seed * 41.9);
    if (preferFlower && pick < 0.42) {
      canopyFlower.push(canopyItem);
    } else if (pick < 0.36) {
      canopyDark.push(canopyItem);
    } else if (pick < 0.74) {
      canopyMid.push(canopyItem);
    } else {
      canopyLight.push(canopyItem);
    }
  };

  // (A) 东岸滨江浓密香樟/古榕林荫带（z = -1596 .. -1374，严格避让主挑台中心、花架长廊、观江亭与入口台阶）
  let seed = 4601;
  for (let z = -1594; z <= -1376; z += 7.2) {
    seed++;
    const r = sampleRoad7AtZ(z);
    const s = sampleShoreAtZ(z);
    const roadEastX = r.x + r.ex * 8.65;
    const shoreX = s.x - s.ex * 1.4;
    const stripW = shoreX - roadEastX;
    if (stripW < 0.8) continue;

    // 避开 4 处西侧入口阶梯中心与亭廊本体
    const nearEntry =
      Math.abs(z - -1536) < 4.0 ||
      Math.abs(z - -1500) < 4.0 ||
      Math.abs(z - -1462) < 4.0 ||
      Math.abs(z - -1422) < 4.0;
    const nearPavilion = Math.abs(z - -1444.5) < 9.5;
    const nearPergola = z >= -1482 && z <= -1450;

    // 主行道树列（紧贴东侧高位漫步道西缘，复刻航拍连续浓密树冠带）
    if (!nearEntry && !nearPavilion && !nearPergola) {
      const tx = roadEastX + Math.min(1.6, stripW * 0.35);
      addTree(tx, yProm, z + (hash01(seed) - 0.5) * 1.6, 1.38, seed, true);
    }
    // 较宽路段（z > -1510）补种第二排临江散点古榕，避开亭廊与亲水大阶
    if (stripW > 6.5 && !nearPavilion && !nearPergola && Math.abs(z - -1467) > 16) {
      const tx2 = roadEastX + stripW * 0.72;
      addTree(tx2, yProm, z + 3.2, 1.48, seed + 500, false);
    }
  }

  // (B) 西侧高挡墙顶部台地林荫树列（z = -1584 .. -1444，避让 3 处登台石梯）
  for (let z = -1582; z <= -1444; z += 8.6) {
    seed++;
    if (Math.abs(z - -1518) < 11.5 || Math.abs(z - -1566) < 5.5 || Math.abs(z - -1462) < 5.5) {
      continue;
    }
    const r = sampleRoad7AtZ(z);
    const tx = r.x + r.wx * 13.6 + (hash01(seed * 3) - 0.5) * 0.9;
    addTree(tx, yTop, z, 1.32, seed + 1000, true);
  }

  const protoDark = buildSubtropicalCanopyProto(11);
  const protoMid = buildSubtropicalCanopyProto(23);
  const protoLight = buildSubtropicalCanopyProto(37);
  const protoFlower = buildSubtropicalCanopyProto(53);
  const protoTrunk = buildTreeTrunkProto();

  createInstancedProps(protoDark, materialLib.get('ybForestDark'), canopyDark, 'BoulevardCanopyDark', { group });
  createInstancedProps(protoMid, materialLib.get('ybForestMid'), canopyMid, 'BoulevardCanopyMid', { group });
  createInstancedProps(protoLight, materialLib.get('fqFoliage'), canopyLight, 'BoulevardCanopyLight', { group });
  createInstancedProps(protoFlower, materialLib.get('cbdFlower'), canopyFlower, 'BoulevardCanopyBauhinia', { group });
  createInstancedProps(protoTrunk, materialLib.get('ybTimberDark'), trunks, 'BoulevardTreeTrunks', { group });

  return group;
}

/**
 * 构建「市委东门滨江景观长廊、亲水大台阶与林荫绿带」模块（含 2 个独立命名子 Group）。
 */
export function createShiwuRiversidePromenadeAndStairs(datums, mapCtx, materialLib) {
  const resolved = datums || resolveShiwuDatums(mapCtx);
  const modGroup = new THREE.Group();
  modGroup.name = 'ShiwuRiversidePromenadeModule';

  const promenade = buildShiwuRiversidePromenadeAndStairs(resolved, materialLib);
  const landscape = buildShiwuBoulevardLandscape(resolved, materialLib);

  modGroup.add(promenade, landscape);
  return modGroup;
}
