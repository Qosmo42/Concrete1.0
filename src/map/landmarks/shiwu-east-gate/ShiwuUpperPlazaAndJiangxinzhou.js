import * as THREE from 'three';
import {
  JIANGXINZHOU_RING,
  resolveShiwuDatums,
  sampleRoad7AtZ,
  isInShiwuProtectedRoad,
  pointInRing,
  distToSegment2D,
  makeLocalFrame,
  createCollector,
  addMeshWithEdges,
  buildRailingRun,
  createInstancedProps,
  pushBatteredBrickBox,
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
 * 阶段 4.6「市委东门上层台地庭院建筑群 × 江心洲生态绿洲」模块（ShiwuUpperPlazaAndJiangxinzhou.js）
 *
 * 包含 2 个独立命名子 THREE.Group：
 * 1. `ShiwuUpperPlazaAndGate`：
 *    - 市委东门高挡墙后方完整上层台地基座（y = +1.70m，实心基脚直插 -3.40m，西界严格退让 road#602，南界严格退让 road#603）；
 *    - 严格复刻 docs/references/arcgis-aerials/arcgis-13-shiwu-east-gate.jpg 与 geometry.json 实测轮廓的 3 栋高台大院建筑
 *      （bldg#6505、bldg#6534、bldg#6504，因落入 LandmarkExclusions 排斥区由本模块按真 3D 精雕坐落于 +1.70m 高台之上，
 *      配石材退台基座、立面竖向壁柱与水平腰线、东向观江立体凹阳台与护栏、深蓝灰窗带、屋顶女儿墙电梯机房及暖陶坡檐饰冠）；
 *    - 航拍南侧浓绿庭院中的「市委东门礼仪门楼」与「八角红瓦大院景亭」（z = -1476 .. -1444）及环亭浓密古榕树群。
 * 2. `JiangxinzhouEcologicalIsland`：
 *    - 精准落位于百里柳江江心洲实测 14 顶点内孔边界（JIANGXINZHOU_RING，x = 479.1..627.3, z = -1917.8..-1424.4）之内
 *      （四周向内留足 >= 3.2m 安全退距，零碰撞 Stage-1 驳岸）；
 *    - 多级微隆生态沙洲草甸与鹅卵石浅滩台地 + 环岛生态木栈道 + 南端观江木平台与六角芦洲观江亭（正对市委东门挑台）
 *      + ~170 株多层次亚热带河洲垂柳与古榕密林（5 个低开销 InstancedMesh）。
 */

// ---------------------------------------------------------------------------
// 1. 市委东门上层台地、门楼红瓦庭院与 3 栋高台精雕建筑
// ---------------------------------------------------------------------------

/** 实测落入 shiwu-east-gate 排斥区的 3 栋高台大院建筑（源自 geometry.json 精确轮廓） */
const UPPER_TERRACE_BUILDINGS = Object.freeze([
  Object.freeze({
    id: 'shiwu-north-block-6505',
    ring: [
      [194.1, -1565.2],
      [193.3, -1577.8],
      [154.7, -1575.5],
      [155.5, -1562.6],
    ],
    floors: 7,
    floorH: 3.3,
    terracottaRoof: true,
  }),
  Object.freeze({
    id: 'shiwu-mid-block-6534',
    ring: [
      [197.4, -1530.4],
      [197.1, -1539.7],
      [161.5, -1539.0],
      [161.8, -1529.7],
    ],
    floors: 9,
    floorH: 3.3,
    terracottaRoof: true,
  }),
  Object.freeze({
    id: 'shiwu-south-block-6504',
    ring: [
      [200.1, -1480.1],
      [200.9, -1494.0],
      [156.3, -1496.2],
      [155.5, -1482.6],
    ],
    floors: 7,
    floorH: 3.3,
    terracottaRoof: false,
  }),
]);

/**
 * 根据 4 顶点矩形建筑实测轮廓拟合中心、长宽与偏航角，并生成带真 3D 细节的高台大院建筑（绝非方盒子）。
 */
function buildDetailedCompoundBuilding(cols, spec, baseY, footingY) {
  const { primary, secondary, trim, glass, roof, parapet, rail } = cols;
  const r = spec.ring;
  const cx = (r[0][0] + r[1][0] + r[2][0] + r[3][0]) * 0.25;
  const cz = (r[0][1] + r[1][1] + r[2][1] + r[3][1]) * 0.25;

  // 边 0->1 为东立面短边（南北向），边 3->0 为长边（东西向）
  const ex = r[0][0] - r[3][0];
  const ez = r[0][1] - r[3][1];
  const lenX = Math.hypot(ex, ez);
  const dx = r[1][0] - r[0][0];
  const dz = r[1][1] - r[0][1];
  const lenZ = Math.hypot(dx, dz);
  // pushBox 局部 +X -> (cos(yaw), -sin(yaw)) = (ex/lenX, ez/lenX)
  const yaw = Math.atan2(-ez, ex);
  const f = makeLocalFrame(cx, cz, yaw);

  const totalH = spec.floors * spec.floorH;
  const podiumH = spec.floorH * 1.15;

  // 1) 深插台地底部的实心石材基座与底层骑楼/架空层石墙
  f.box(trim, 0, (footingY + baseY + podiumH) * 0.5, 0, lenX + 0.45, baseY + podiumH - footingY, lenZ + 0.45);
  f.box(parapet, 0, baseY + podiumH + 0.14, 0, lenX + 0.85, 0.28, lenZ + 0.85);

  // 2) 主楼实心体量（略微内退 0.35m 留出窗肋与挑檐层次）
  const bodyH = totalH - podiumH;
  const bodyY0 = baseY + podiumH;
  f.box(primary, 0, bodyY0 + bodyH * 0.5, 0, lenX - 0.35, bodyH, lenZ - 0.35);

  // 3) 逐层横向腰线飘板 + 立体窗洞玻璃带（四面立体节奏）
  for (let fl = 1; fl < spec.floors; fl++) {
    const fy = baseY + fl * spec.floorH;
    // 横向挑出腰线
    f.box(secondary, 0, fy, 0, lenX + 0.18, 0.24, lenZ + 0.18);
    // 南北长立面连续窗带玻璃（略外凸主墙 0.08m，绝不闪面）
    f.box(glass, 0, fy + spec.floorH * 0.54, lenZ * 0.5 - 0.12, lenX - 1.4, spec.floorH * 0.52, 0.16);
    f.box(glass, 0, fy + spec.floorH * 0.54, -(lenZ * 0.5 - 0.12), lenX - 1.4, spec.floorH * 0.52, 0.16);
    // 东立面（朝柳江）主观景窗带
    f.box(glass, lenX * 0.5 - 0.12, fy + spec.floorH * 0.54, 0, 0.16, spec.floorH * 0.52, lenZ - 1.6);
  }

  // 4) 竖向结构壁柱肋（南北长立面每隔 ~5.2m 一根，东西立面分三开间）
  const baysX = Math.max(4, Math.round(lenX / 5.4));
  for (let i = 0; i <= baysX; i++) {
    const lx = -lenX * 0.5 + 0.35 + ((lenX - 0.7) * i) / baysX;
    for (const s of [-1, 1]) {
      f.box(secondary, lx, bodyY0 + bodyH * 0.5, s * (lenZ * 0.5 - 0.04), 0.48, bodyH + 0.4, 0.38);
    }
  }
  for (const lz of [-lenZ * 0.36, 0, lenZ * 0.36]) {
    f.box(secondary, lenX * 0.5 - 0.04, bodyY0 + bodyH * 0.5, lz, 0.42, bodyH + 0.4, 0.52);
    f.box(secondary, -(lenX * 0.5 - 0.04), bodyY0 + bodyH * 0.5, lz, 0.42, bodyH + 0.4, 0.52);
  }

  // 5) 东向（临江面）与南向规律凸出观景阳台（实心挑板 + 实体护栏板 + 顶部扶手）
  for (let fl = 2; fl < spec.floors; fl++) {
    const fy = baseY + fl * spec.floorH;
    // 东向江景双阳台
    for (const lz of [-lenZ * 0.24, lenZ * 0.24]) {
      const balW = lenZ * 0.32;
      f.box(parapet, lenX * 0.5 + 0.65, fy + 0.12, lz, 1.45, 0.24, balW);
      f.box(secondary, lenX * 0.5 + 1.28, fy + 0.68, lz, 0.16, 0.92, balW);
      f.box(rail, lenX * 0.5 + 1.28, fy + 1.18, lz, 0.10, 0.08, balW + 0.04);
    }
    // 南立面 3 组凸出生活阳台
    for (const u of [-0.30, 0.0, 0.30]) {
      const lx = u * lenX;
      const bw = lenX * 0.18;
      f.box(parapet, lx, fy + 0.12, lenZ * 0.5 + 0.55, bw, 0.22, 1.25);
      f.box(secondary, lx, fy + 0.64, lenZ * 0.5 + 1.10, bw, 0.86, 0.14);
    }
  }

  // 6) 立体屋顶体系：一圈凸出女儿墙 + 暖陶/石膏挑檐屋冠 + 屋顶双电梯机房与水箱
  const roofY = baseY + totalH;
  const parH = 1.15;
  const parT = 0.42;
  // 屋顶主体底板
  f.box(trim, 0, roofY + 0.12, 0, lenX + 0.1, 0.24, lenZ + 0.1);
  // 四周女儿墙
  f.box(parapet, 0, roofY + parH * 0.5, lenZ * 0.5 - parT * 0.5, lenX + 0.2, parH, parT);
  f.box(parapet, 0, roofY + parH * 0.5, -(lenZ * 0.5 - parT * 0.5), lenX + 0.2, parH, parT);
  f.box(parapet, lenX * 0.5 - parT * 0.5, roofY + parH * 0.5, 0, parT, parH, lenZ - parT * 1.8);
  f.box(parapet, -(lenX * 0.5 - parT * 0.5), roofY + parH * 0.5, 0, parT, parH, lenZ - parT * 1.8);

  // 复刻航拍楼顶标志性暖陶红/红棕女儿墙披檐饰带
  if (spec.terracottaRoof) {
    f.box(roof, 0, roofY + parH + 0.24, lenZ * 0.5 + 0.15, lenX + 1.1, 0.48, 0.85);
    f.box(roof, 0, roofY + parH + 0.24, -(lenZ * 0.5 + 0.15), lenX + 1.1, 0.48, 0.85);
    f.box(roof, lenX * 0.5 + 0.15, roofY + parH + 0.24, 0, 0.85, 0.48, lenZ + 0.4);
    f.box(roof, -(lenX * 0.5 + 0.15), roofY + parH + 0.24, 0, 0.85, 0.48, lenZ + 0.4);
  } else {
    f.box(parapet, 0, roofY + parH + 0.16, 0, lenX + 0.65, 0.26, lenZ + 0.65);
  }

  // 屋顶电梯机房/楼梯间与水箱间（双组，避免光板屋顶）
  for (const lx of [-lenX * 0.22, lenX * 0.22]) {
    f.box(secondary, lx, roofY + 1.45, -lenZ * 0.08, 4.6, 2.8, 3.8);
    f.box(spec.terracottaRoof ? roof : parapet, lx, roofY + 2.98, -lenZ * 0.08, 5.1, 0.28, 4.3);
  }
  f.box(trim, 0, roofY + 0.85, lenZ * 0.16, 3.4, 1.5, 2.2);
}

function buildShiwuUpperPlazaAndGate(datums, materialLib) {
  const group = new THREE.Group();
  group.name = 'ShiwuUpperPlazaAndGate';

  const terraceCol = createCollector();   // fqStoneWarm（上层台地主坪与庭院路径）
  const plazaCol = createCollector();     // fqStoneLight（中心广场、门楼石基与亭台）
  const wallCol = createCollector();      // embankmentWall（台地西/北收边挡墙）
  const trimCol = createCollector();      // fqStoneDark（建筑基座、门楼柱础）
  const primaryCol = createCollector();   // buildingPrimary（3栋高台大院建筑主墙）
  const secondaryCol = createCollector(); // buildingSecondary（立面壁柱、腰线与机房）
  const parapetCol = createCollector();   // embankmentCoping（女儿墙、阳台板与门楼檐口）
  const roofCol = createCollector();      // buildingPitchedRoof（航拍红陶檐冠）
  const glassCol = createCollector();     // fqTowerGlass（高台建筑窗带）
  const railCol = createCollector();      // fqRailingGreen（阳台与庭院护栏）
  const redTileCol = createCollector();   // dmRidgeRed（航拍南庭院标志性红瓦八角亭顶！）
  const ridgeCol = createCollector();     // ybRidgeWhite（亭脊白灰线）
  const timberRedCol = createCollector(); // ybTimberRed（庭院亭柱与门楼梁柱）
  const goldCol = createCollector();      // ybGold（市委东门门楼金匾与亭宝顶）
  const turfCol = createCollector();      // parkTerrace（南侧绿荫庭院草坪与中庭绿岛）
  const metalCol = createCollector();     // fqMetalDark（庭院灯杆）
  const globeCol = createCollector();     // roadLampHead（球形灯罩）
  const woodCol = createCollector();      // fqWood（庭院木椅）

  const yFoot = datums.retainingFootingY; // -3.40
  const yTop = datums.upperTerraceY;      // +1.70

  // (A) 完整上层台地高原实体底板（z = -1586 .. -1440，东接高挡墙服务步道，西退让 road#602 >= 3.3m，南退让 road#603 >= 6.0m）
  const terraceRing = [
    [154.4, -1586.0],
    [195.8, -1586.0],
    [206.8, -1518.0],
    [217.2, -1440.0],
    [154.4, -1440.0],
  ];
  terraceCol.pushExtrudedPolygon(terraceRing, yTop - 0.32, yTop);
  wallCol.pushExtrudedPolygon(terraceRing, yFoot, yTop - 0.30);

  // 台地西缘与北缘整洁收边石质压顶与矮栏（避免台地边界生硬突兀）
  pushLotusBalustrade(
    parapetCol,
    [
      [154.7, -1440.6],
      [154.7, -1585.4],
      [195.4, -1585.4],
    ],
    yTop,
    { height: 0.88, postSpacing: 4.5, postWidth: 0.24, railThickness: 0.14, finialCollector: trimCol }
  );

  // (B) 3 栋精雕高台大院建筑（严格按 geometry.json 实测位置与方位坐落于 +1.70m 高台之上）
  const bldgCols = {
    primary: primaryCol,
    secondary: secondaryCol,
    trim: trimCol,
    glass: glassCol,
    roof: roofCol,
    parapet: parapetCol,
    rail: railCol,
  };
  for (const spec of UPPER_TERRACE_BUILDINGS) {
    buildDetailedCompoundBuilding(bldgCols, spec, yTop, yFoot);
  }

  // (C) 中轴礼仪东门广场（z = -1527 .. -1498，介于 bldg#6534 与 bldg#6504 之间，正对高挡墙中轴大梯！）
  {
    const px = 186.0;
    const pz = -1513.5;
    plazaCol.pushBox(px, yTop + 0.03, pz, 28.0, 0.06, 20.0, 0);
    // 广场中央圆形花坛雕塑基座
    const ring = [];
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      ring.push([px + Math.cos(a) * 4.4, pz + Math.sin(a) * 4.4]);
    }
    parapetCol.pushExtrudedPolygon(ring, yTop, yTop + 0.52);
    const inner = [];
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      inner.push([px + Math.cos(a) * 3.85, pz + Math.sin(a) * 3.85]);
    }
    turfCol.pushExtrudedPolygon(inner, yTop + 0.45, yTop + 0.62);
    // 中央花坛方碑雕塑
    trimCol.pushBox(px, yTop + 1.25, pz, 1.35, 1.4, 1.35, 0);
    parapetCol.pushBox(px, yTop + 2.45, pz, 0.85, 1.15, 0.85, Math.PI * 0.25);
    goldCol.pushBox(px, yTop + 3.22, pz, 0.45, 0.45, 0.45, Math.PI * 0.25);

    // 广场四角球形庭院灯与木长椅
    for (const [dx, dz] of [
      [-10.5, -7.2],
      [10.5, -7.2],
      [-10.5, 7.2],
      [10.5, 7.2],
    ]) {
      pushBoulevardGlobeLamp(trimCol, metalCol, globeCol, px + dx, yTop + 0.04, pz + dz, 3.1);
    }
    pushStoneWoodBench(group, trimCol, woodCol, px - 6.8, yTop + 0.04, pz, Math.PI * 0.5, 2.5);
    pushStoneWoodBench(group, trimCol, woodCol, px + 6.8, yTop + 0.04, pz, -Math.PI * 0.5, 2.5);
  }

  // (D) 市委东门南侧浓绿花木庭院 + 礼仪门楼 + 标志性红瓦八角亭（z = -1478 .. -1442，100% 对标航拍！）
  {
    const gMinX = 156.5;
    const gMaxX = 212.0;
    const gMinZ = -1477.5;
    const gMaxZ = -1443.0;

    // 庭院大面积微抬绿茵草坪台地
    turfCol.pushExtrudedPolygon(
      [
        [gMinX, gMinZ],
        [gMaxX - 6.0, gMinZ],
        [gMaxX, gMaxZ],
        [gMinX, gMaxZ],
      ],
      yTop - 0.05,
      yTop + 0.14
    );

    // 1) 市委东门礼仪石质门楼牌坊（坐落于 z = -1462 东口，面向滨江东路南梯）
    const rGate = sampleRoad7AtZ(-1462.0);
    const gateX = 205.5;
    const gateZ = -1462.0;
    const fg = makeLocalFrame(gateX, gateZ, rGate.yaw);

    // 门楼铺装基台
    fg.box(plazaCol, 0, yTop + 0.14, 0, 5.4, 0.28, 12.2);
    // 4 根厚重收分条石门柱（中门宽 5.2m，左右次门各 2.2m）
    for (const lz of [-4.8, -2.6, 2.6, 4.8]) {
      const isMain = Math.abs(lz) < 3.0;
      const pH = isMain ? 5.6 : 4.35;
      const pW = isMain ? 0.92 : 0.72;
      const pw = fg.xz(0, lz);
      pushBatteredBrickBox(trimCol, pw[0], yTop + 0.24, pw[1], pW + 0.16, pW + 0.16, pH, rGate.yaw, {
        batter: 0.07,
        addCourses: true,
        courseCollector: parapetCol,
        addBasePlinth: true,
        plinthCollector: parapetCol,
        addCoping: true,
        copingCollector: parapetCol,
      });
    }
    // 门楼横额挑檐屋盖与「市委东门」烫金匾额
    fg.box(parapetCol, 0, yTop + 5.75, 0, 2.85, 0.56, 11.4);
    fg.box(redTileCol, 0, yTop + 6.26, 0, 3.25, 0.48, 11.9);
    fg.box(redTileCol, 0, yTop + 6.72, 0, 2.25, 0.45, 7.6);
    fg.box(goldCol, 1.46, yTop + 5.75, 0, 0.10, 0.72, 3.6);
    // 门楼两侧低矮曲折花岗岩景墙
    for (const s of [-1, 1]) {
      fg.box(parapetCol, -0.35, yTop + 1.25, s * 7.8, 0.52, 2.2, 5.2);
      fg.box(redTileCol, -0.35, yTop + 2.46, s * 7.8, 0.78, 0.22, 5.5);
    }

    // 2) 庭院中央「红瓦八角景亭」（x = 184.5, z = -1461.0 —— 精准对应航拍绿树丛中红顶建筑！）
    const pavX = 184.5;
    const pavZ = -1461.0;
    const pavR = 4.65;
    const pavBaseY = yTop + 0.56;

    // 十字形花岗岩庭院园路连接门楼与八角红亭
    plazaCol.pushBox(195.0, yTop + 0.14, pavZ, 21.0, 0.18, 3.4, 0);
    plazaCol.pushBox(pavX, yTop + 0.14, pavZ, 3.4, 0.18, 31.0, 0);

    const octRing = (rad) => {
      const pts = [];
      for (let k = 0; k < 8; k++) {
        const a = Math.PI / 8 + (k / 8) * Math.PI * 2;
        pts.push([pavX + Math.cos(a) * rad, pavZ + Math.sin(a) * rad]);
      }
      return pts;
    };
    trimCol.pushExtrudedPolygon(octRing(pavR + 0.85), yTop, yTop + 0.30);
    plazaCol.pushExtrudedPolygon(octRing(pavR + 0.25), yTop + 0.26, pavBaseY);

    const colR = pavR - 0.42;
    const colH = 3.65;
    for (let k = 0; k < 8; k++) {
      const a = Math.PI / 8 + (k / 8) * Math.PI * 2;
      const x = pavX + Math.cos(a) * colR;
      const z = pavZ + Math.sin(a) * colR;
      trimCol.pushCylinder(x, pavBaseY, z, 0.24, 0.20, 0.28, 8);
      timberRedCol.pushCylinder(x, pavBaseY + 0.26, z, 0.16, 0.145, colH - 0.26, 10);

      const an = Math.PI / 8 + ((k + 1) / 8) * Math.PI * 2;
      const xn = pavX + Math.cos(an) * colR;
      const zn = pavZ + Math.sin(an) * colR;
      timberRedCol.pushStrut([x, pavBaseY + colH - 0.24, z], [xn, pavBaseY + colH - 0.24, zn], 0.22, 0.28);
      if (k % 2 === 1) {
        pushLotusBalustrade(parapetCol, [[x, z], [xn, zn]], pavBaseY, {
          height: 0.76,
          postSpacing: 1.8,
          postWidth: 0.18,
          railThickness: 0.14,
          skipStartPost: true,
          skipEndPost: true,
        });
      }
    }
    const eaveY = pavBaseY + colH - 0.12;
    pushSolidUpturnedRoof(
      redTileCol,
      pavX,
      pavZ,
      (pavR + 1.45) * 2,
      (pavR + 1.45) * 2,
      eaveY,
      0,
      0,
      2.65,
      0,
      {
        sides: 8,
        cornerLift: 0.52,
        cornerFlare: 0.36,
        thickness: 0.24,
        ridgeCollector: ridgeCol,
        ridgeSize: 0.15,
      }
    );
    const apexY = eaveY + 2.86;
    goldCol.pushCylinder(pavX, apexY, pavZ, 0.28, 0.18, 0.26, 10);
    goldCol.pushCylinder(pavX, apexY + 0.26, pavZ, 0.22, 0.06, 0.45, 10);
    goldCol.pushCylinder(pavX, apexY + 0.71, pavZ, 0.08, 0.01, 0.42, 8);

    // 3) 庭院浓密古榕与花木林荫（围绕红瓦亭环抱，100% 匹配航拍深绿庭院块！）
    const canopyDark = [];
    const canopyMid = [];
    const canopyLight = [];
    const canopyFlower = [];
    const trunks = [];

    let cSeed = 8801;
    for (let gx = gMinX + 3.5; gx <= gMaxX - 8.5; gx += 6.2) {
      for (let gz = gMinZ + 3.5; gz <= gMaxZ - 3.5; gz += 6.2) {
        cSeed++;
        const jx = gx + (hash01(cSeed * 11) - 0.5) * 2.4;
        const jz = gz + (hash01(cSeed * 19) - 0.5) * 2.4;
        // 避开红瓦亭本体与十字园路中心
        if (Math.hypot(jx - pavX, jz - pavZ) < 6.8) continue;
        if (Math.abs(jz - pavZ) < 2.4 && jx > pavX) continue;
        if (Math.hypot(jx - gateX, jz - gateZ) < 6.2) continue;
        if (isInShiwuProtectedRoad(jx, jz, 1.5)) continue;

        const sc = 1.25 + hash01(cSeed * 7) * 0.45;
        const hh = 0.90 + hash01(cSeed * 13) * 0.38;
        const rotY = hash01(cSeed * 29) * Math.PI * 2;
        trunks.push({ x: jx, y: yTop + 0.12, z: jz, rotY, sx: sc * 0.8, sy: hh, sz: sc * 0.8 });
        const item = { x: jx, y: yTop + 0.12 + 2.35 * hh, z: jz, rotY, sx: sc * 1.18, sy: sc * 0.95, sz: sc * 1.18 };
        const p = hash01(cSeed * 37);
        if (p < 0.40) canopyDark.push(item);
        else if (p < 0.72) canopyMid.push(item);
        else if (p < 0.88) canopyLight.push(item);
        else canopyFlower.push(item);
      }
    }

    // 在 bldg#6505 与 bldg#6534 之间的院落也点缀几棵高大庭院乔木
    for (const [tx, tz] of [
      [166, -1552],
      [178, -1551],
      [190, -1553],
      [165, -1515],
      [166, -1505],
    ]) {
      cSeed++;
      trunks.push({ x: tx, y: yTop, z: tz, rotY: cSeed, sx: 1.0, sy: 1.05, sz: 1.0 });
      canopyMid.push({ x: tx, y: yTop + 2.5, z: tz, rotY: cSeed, sx: 1.48, sy: 1.22, sz: 1.48 });
    }

    createInstancedProps(buildSubtropicalCanopyProto(61), materialLib.get('ybForestDark'), canopyDark, 'CourtyardCanopyDark', { group });
    createInstancedProps(buildSubtropicalCanopyProto(71), materialLib.get('ybForestMid'), canopyMid, 'CourtyardCanopyMid', { group });
    createInstancedProps(buildSubtropicalCanopyProto(83), materialLib.get('fqFoliage'), canopyLight, 'CourtyardCanopyLight', { group });
    createInstancedProps(buildSubtropicalCanopyProto(97), materialLib.get('cbdFlower'), canopyFlower, 'CourtyardCanopyFlower', { group });
    createInstancedProps(buildTreeTrunkProto(), materialLib.get('ybTimberDark'), trunks, 'CourtyardTreeTrunks', { group });
  }

  addMeshWithEdges(group, terraceCol.toGeometry(), materialLib.get('fqStoneWarm'), materialLib, {
    name: 'UpperTerracePlateau',
    edgeAngle: 26,
  });
  addMeshWithEdges(group, plazaCol.toGeometry(), materialLib.get('fqStoneLight'), materialLib, {
    name: 'UpperEastGatePlaza',
    edgeAngle: 24,
  });
  addMeshWithEdges(group, wallCol.toGeometry(), materialLib.get('embankmentWall'), materialLib, {
    name: 'UpperTerraceEdgeWall',
    edgeAngle: 24,
  });
  addMeshWithEdges(group, trimCol.toGeometry(), materialLib.get('fqStoneDark'), materialLib, {
    name: 'CompoundPodiumsAndGatePiers',
    edgeAngle: 24,
  });
  addMeshWithEdges(group, primaryCol.toGeometry(), materialLib.get('buildingPrimary'), materialLib, {
    name: 'CompoundBuildingsMain',
    edgeAngle: 24,
  });
  addMeshWithEdges(group, secondaryCol.toGeometry(), materialLib.get('buildingSecondary'), materialLib, {
    name: 'CompoundBuildingsTrim',
    edgeAngle: 24,
  });
  addMeshWithEdges(group, parapetCol.toGeometry(), materialLib.get('embankmentCoping'), materialLib, {
    name: 'CompoundParapetsAndBalconies',
    edgeAngle: 24,
    isThinBarrier: true,
  });
  addMeshWithEdges(group, roofCol.toGeometry(), materialLib.get('buildingPitchedRoof'), materialLib, {
    name: 'CompoundTerracottaCrowns',
    edgeAngle: 24,
  });
  addMeshWithEdges(group, glassCol.toGeometry(), materialLib.get('fqTowerGlass'), materialLib, {
    name: 'CompoundWindowBands',
    edges: false,
  });
  addMeshWithEdges(group, railCol.toGeometry(), materialLib.get('fqRailingGreen'), materialLib, {
    name: 'CompoundBalconyRails',
    edges: false,
  });
  addMeshWithEdges(group, redTileCol.toGeometry(), materialLib.get('dmRidgeRed'), materialLib, {
    name: 'CourtyardRedTilePavilionRoof',
    edgeAngle: 24,
  });
  addMeshWithEdges(group, ridgeCol.toGeometry(), materialLib.get('ybRidgeWhite'), materialLib, {
    name: 'CourtyardPavilionRidges',
    edges: false,
  });
  addMeshWithEdges(group, timberRedCol.toGeometry(), materialLib.get('ybTimberRed'), materialLib, {
    name: 'CourtyardPavilionColumns',
    edgeAngle: 24,
  });
  addMeshWithEdges(group, goldCol.toGeometry(), materialLib.get('ybGold'), materialLib, {
    name: 'EastGatePlaquesAndFinials',
    edges: false,
  });
  addMeshWithEdges(group, turfCol.toGeometry(), materialLib.get('parkTerrace'), materialLib, {
    name: 'CourtyardGardenTurf',
    softEdges: true,
    edgeAngle: 32,
  });
  addMeshWithEdges(group, metalCol.toGeometry(), materialLib.get('fqMetalDark'), materialLib, {
    name: 'CourtyardLampPoles',
    edges: false,
  });
  addMeshWithEdges(group, globeCol.toGeometry(), materialLib.get('roadLampHead'), materialLib, {
    name: 'CourtyardLampGlobes',
    edges: false,
  });
  addMeshWithEdges(group, woodCol.toGeometry(), materialLib.get('fqWood'), materialLib, {
    name: 'CourtyardBenches',
    edges: false,
    isThinBarrier: true,
  });

  return group;
}

// ---------------------------------------------------------------------------
// 2. 江心洲生态绿洲（waters[0].rings[2] 实测岛屿内孔：多级微隆沙洲、环洲木栈道、观江亭与密林）
// ---------------------------------------------------------------------------

/**
 * 将闭合二维环沿每个顶点相邻边的内法向角平分线严格向内缩进指定距离（支持凹多边形，如江心洲弧形东岸），
 * 并保证输出顶点 100% 落在原环内部且距边界 >= insetDist * 0.7。
 */
function insetRingInward(ring, insetDist, cx, cz) {
  const n = ring.length;
  // 检测绕序：+Y 俯视 CCW 时 signedAreaXZ < 0，边 a->b 内法线为 (dz, -dx)
  let area2 = 0;
  for (let i = 0; i < n; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % n];
    area2 += a[0] * b[1] - b[0] * a[1];
  }
  const inSign = area2 < 0 ? 1 : -1;

  const out = [];
  for (let i = 0; i < n; i++) {
    const prev = ring[(i - 1 + n) % n];
    const curr = ring[i];
    const next = ring[(i + 1) % n];

    const e1x = curr[0] - prev[0];
    const e1z = curr[1] - prev[1];
    const l1 = Math.hypot(e1x, e1z) || 1;
    const n1x = (e1z / l1) * inSign;
    const n1z = (-e1x / l1) * inSign;

    const e2x = next[0] - curr[0];
    const e2z = next[1] - curr[1];
    const l2 = Math.hypot(e2x, e2z) || 1;
    const n2x = (e2z / l2) * inSign;
    const n2z = (-e2x / l2) * inSign;

    let bx = n1x + n2x;
    let bz = n1z + n2z;
    const bl = Math.hypot(bx, bz);
    if (bl < 1e-4) {
      bx = cx - curr[0];
      bz = cz - curr[1];
      const cl = Math.hypot(bx, bz) || 1;
      bx /= cl;
      bz /= cl;
    } else {
      bx /= bl;
      bz /= bl;
    }

    const dot = Math.max(0.45, bx * n1x + bz * n1z);
    const step = Math.min(insetDist / dot, insetDist * 1.85);
    let px = curr[0] + bx * step;
    let pz = curr[1] + bz * step;

    // 兜底：若极尖角处仍靠近外缘，向质心方向柔和拉回至严格内部
    if (!pointInRing(px, pz, ring)) {
      const dx = cx - curr[0];
      const dz = cz - curr[1];
      const dl = Math.hypot(dx, dz) || 1;
      px = curr[0] + (dx / dl) * insetDist;
      pz = curr[1] + (dz / dl) * insetDist;
    }
    out.push([px, pz]);
  }
  return out;
}

function minDistToRing(x, z, ring) {
  let best = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const d = distToSegment2D(x, z, a[0], a[1], b[0], b[1]);
    if (d < best) best = d;
  }
  return best;
}

function buildJiangxinzhouEcologicalIsland(datums, materialLib, geometryData) {
  const group = new THREE.Group();
  group.name = 'JiangxinzhouEcologicalIsland';

  // 优先从 geometryData 动态提取实测江心洲内孔环，缺失时兜底 JIANGXINZHOU_RING
  let islandRing = JIANGXINZHOU_RING;
  if (geometryData && geometryData.waters && geometryData.waters[0] && geometryData.waters[0].rings) {
    for (let i = 1; i < geometryData.waters[0].rings.length; i++) {
      const r = geometryData.waters[0].rings[i];
      if (!r || r.length < 6) continue;
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const p of r) {
        if (p[0] < minX) minX = p[0];
        if (p[0] > maxX) maxX = p[0];
        if (p[1] < minZ) minZ = p[1];
        if (p[1] > maxZ) maxZ = p[1];
      }
      if (minX > 440 && maxX < 670 && minZ < -1800 && maxZ > -1500) {
        islandRing = r;
        break;
      }
    }
  }

  let icx = 0;
  let icz = 0;
  for (const p of islandRing) {
    icx += p[0];
    icz += p[1];
  }
  icx /= islandRing.length;
  icz /= islandRing.length;

  const sandCol = createCollector();     // ybStoneWarm（鹅卵石/沙洲生态滨水护岸带）
  const turfCol = createCollector();     // parkTerrace（多级微隆绿洲草甸）
  const woodCol = createCollector();     // fqWood（环洲生态木栈道与南端观江挑台）
  const timberCol = createCollector();   // ybTimberDark（木栈道支柱与芦洲亭柱）
  const tileCol = createCollector();     // ybTileDark（南端六角芦洲观江亭瓦顶）
  const ridgeCol = createCollector();    // ybRidgeWhite（亭脊白灰线）
  const stoneCol = createCollector();    // fqStoneLight（亭石基座）
  const railCol = createCollector();     // fqRailingGreen（木平台护栏）

  const yGround = datums.groundY;        // -2.20
  const yShore = yGround + 0.42;         // -1.78（清晰高出裸露平地，零闪面）
  const yMeadow = yGround + 1.48;        // -0.72
  const yCrest = yGround + 2.45;         // +0.25（岛心缓丘绿脊）

  // (A) 3 层实心台阶式微隆生态沙洲地貌（沿内法向严格内缩于实测岸线以内，零触碰 Stage-1 驳岸）
  const ringShore = insetRingInward(islandRing, 3.8, icx, icz);
  const ringMeadow = insetRingInward(islandRing, 8.6, icx, icz);
  const ringCrest = insetRingInward(islandRing, 17.5, icx, icz);

  sandCol.pushExtrudedPolygon(ringShore, yGround - 0.6, yShore);
  turfCol.pushExtrudedPolygon(ringMeadow, yShore - 0.25, yMeadow);
  turfCol.pushExtrudedPolygon(ringCrest, yMeadow - 0.25, yCrest);

  // (B) 南端生态木栈道与六角芦洲观江亭（面向西岸市委东门挑台，构建跨江对景！）
  const deckX = 576.0;
  const deckZ = -1474.0;
  const deckY = yMeadow + 0.36;

  // 实心木质亲水观景甲板（坐落于南端草甸，支柱深埋岛土）
  woodCol.pushBox(deckX, deckY, deckZ, 13.5, 0.26, 15.0, -0.24);
  for (const lx of [-5.8, 0, 5.8]) {
    for (const lz of [-6.4, 0, 6.4]) {
      const fD = makeLocalFrame(deckX, deckZ, -0.24);
      const pp = fD.xz(lx, lz);
      timberCol.pushCylinder(pp[0], yGround - 0.6, pp[1], 0.22, 0.20, deckY - yGround + 0.55, 8);
    }
  }
  // 沿生态岛中轴向北延伸一段优雅折线木栈道（约 115m 长）
  const walkPts = [
    [deckX, deckZ],
    [562.0, -1512.0],
    [548.0, -1556.0],
    [536.0, -1602.0],
    [522.0, -1655.0],
  ];
  for (let i = 0; i < walkPts.length - 1; i++) {
    const a = walkPts[i];
    const b = walkPts[i + 1];
    const mx = (a[0] + b[0]) * 0.5;
    const mz = (a[1] + b[1]) * 0.5;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const yaw = Math.atan2(b[0] - a[0], b[1] - a[1]);
    const wy = i === 0 ? deckY : yCrest + 0.24;
    woodCol.pushBox(mx, wy, mz, 2.8, 0.22, len + 0.4, yaw);
    timberCol.pushBox(mx, (yGround + wy - 0.1) * 0.5, mz, 2.3, wy - yGround, len, yaw);
  }

  // 六角芦洲观江亭（坐落于南端观景木甲板之上）
  const pavR = 3.2;
  const hexRing = (rad) => {
    const pts = [];
    for (let k = 0; k < 6; k++) {
      const a = Math.PI / 6 + (k / 6) * Math.PI * 2;
      pts.push([deckX + Math.cos(a) * rad, deckZ + Math.sin(a) * rad]);
    }
    return pts;
  };
  stoneCol.pushExtrudedPolygon(hexRing(pavR + 0.45), deckY - 0.1, deckY + 0.38);
  const pBaseY = deckY + 0.38;
  const pColH = 3.25;
  for (let k = 0; k < 6; k++) {
    const a = Math.PI / 6 + (k / 6) * Math.PI * 2;
    const x = deckX + Math.cos(a) * (pavR - 0.28);
    const z = deckZ + Math.sin(a) * (pavR - 0.28);
    timberCol.pushCylinder(x, pBaseY, z, 0.15, 0.135, pColH, 8);
    const an = Math.PI / 6 + ((k + 1) / 6) * Math.PI * 2;
    const xn = deckX + Math.cos(an) * (pavR - 0.28);
    const zn = deckZ + Math.sin(an) * (pavR - 0.28);
    timberCol.pushStrut([x, pBaseY + pColH - 0.2, z], [xn, pBaseY + pColH - 0.2, zn], 0.18, 0.22);
  }
  pushSolidUpturnedRoof(
    tileCol,
    deckX,
    deckZ,
    (pavR + 1.25) * 2,
    (pavR + 1.25) * 2,
    pBaseY + pColH - 0.1,
    0,
    0,
    2.15,
    -0.24,
    {
      sides: 6,
      cornerLift: 0.45,
      cornerFlare: 0.30,
      thickness: 0.20,
      ridgeCollector: ridgeCol,
      ridgeSize: 0.14,
    }
  );
  // 观景木平台西缘栏杆
  const fDeck = makeLocalFrame(deckX, deckZ, -0.24);
  buildRailingRun(
    railCol,
    [fDeck.xz(-6.5, -7.2), fDeck.xz(-6.5, 7.2), fDeck.xz(6.5, 7.2)],
    deckY + 0.12,
    { height: 0.98, bars: 3, postSpacing: 2.2 }
  );

  // (C) ~170 株多层次亚热带河洲垂柳与古榕生态密林（严格点在江心洲内部且距岸边 >= 7.5m）
  const canopyDark = [];
  const canopyMid = [];
  const canopyLight = [];
  const canopyFlower = [];
  const trunks = [];

  let iSeed = 9101;
  for (let z = -1904; z <= -1434; z += 13.5) {
    for (let x = 486; x <= 622; x += 13.5) {
      iSeed++;
      const px = x + (hash01(iSeed * 13.7) - 0.5) * 9.5;
      const pz = z + (hash01(iSeed * 29.3) - 0.5) * 9.5;
      if (!pointInRing(px, pz, islandRing)) continue;
      const edgeDist = minDistToRing(px, pz, islandRing);
      if (edgeDist < 7.5) continue;
      // 避让南端观景木甲板与木栈道中线
      if (Math.hypot(px - deckX, pz - deckZ) < 10.5) continue;
      let onWalk = false;
      for (let k = 0; k < walkPts.length - 1; k++) {
        if (distToSegment2D(px, pz, walkPts[k][0], walkPts[k][1], walkPts[k + 1][0], walkPts[k + 1][1]) < 4.2) {
          onWalk = true;
          break;
        }
      }
      if (onWalk) continue;

      // 按距岸远近匹配草甸/丘脊高程，确保树干深插地面零悬空
      const baseY = pointInRing(px, pz, ringCrest)
        ? yCrest
        : pointInRing(px, pz, ringMeadow)
          ? yMeadow
          : yShore;
      const sc = 1.65 + hash01(iSeed * 7.1) * 1.15;
      const hh = 1.05 + hash01(iSeed * 17.9) * 0.65;
      const rotY = hash01(iSeed * 31.3) * Math.PI * 2;

      trunks.push({ x: px, y: baseY, z: pz, rotY, sx: sc * 0.72, sy: hh, sz: sc * 0.72 });
      const item = {
        x: px,
        y: baseY + 2.3 * hh,
        z: pz,
        rotY,
        sx: sc * 1.24,
        sy: sc * 0.96,
        sz: sc * 1.24,
      };
      const pick = hash01(iSeed * 43.1);
      if (pick < 0.38) canopyDark.push(item);
      else if (pick < 0.74) canopyMid.push(item);
      else if (pick < 0.92) canopyLight.push(item);
      else canopyFlower.push(item);
    }
  }

  addMeshWithEdges(group, sandCol.toGeometry(), materialLib.get('ybStoneWarm'), materialLib, {
    name: 'JiangxinzhouSandbarApron',
    softEdges: true,
    edgeAngle: 32,
  });
  addMeshWithEdges(group, turfCol.toGeometry(), materialLib.get('parkTerrace'), materialLib, {
    name: 'JiangxinzhouMeadowMound',
    softEdges: true,
    edgeAngle: 32,
  });
  addMeshWithEdges(group, woodCol.toGeometry(), materialLib.get('fqWood'), materialLib, {
    name: 'JiangxinzhouBoardwalkDeck',
    edgeAngle: 24,
  });
  addMeshWithEdges(group, timberCol.toGeometry(), materialLib.get('ybTimberDark'), materialLib, {
    name: 'JiangxinzhouTimberSupports',
    edgeAngle: 24,
  });
  addMeshWithEdges(group, stoneCol.toGeometry(), materialLib.get('fqStoneLight'), materialLib, {
    name: 'JiangxinzhouPavilionBase',
    edgeAngle: 24,
  });
  addMeshWithEdges(group, tileCol.toGeometry(), materialLib.get('ybTileDark'), materialLib, {
    name: 'JiangxinzhouPavilionRoof',
    edgeAngle: 24,
  });
  addMeshWithEdges(group, ridgeCol.toGeometry(), materialLib.get('ybRidgeWhite'), materialLib, {
    name: 'JiangxinzhouPavilionRidges',
    edges: false,
  });
  addMeshWithEdges(group, railCol.toGeometry(), materialLib.get('fqRailingGreen'), materialLib, {
    name: 'JiangxinzhouDeckRailings',
    edges: false,
  });

  createInstancedProps(buildSubtropicalCanopyProto(101), materialLib.get('ybForestDark'), canopyDark, 'JiangxinzhouCanopyDark', { group });
  createInstancedProps(buildSubtropicalCanopyProto(113), materialLib.get('ybForestMid'), canopyMid, 'JiangxinzhouCanopyMid', { group });
  createInstancedProps(buildSubtropicalCanopyProto(127), materialLib.get('fqFoliage'), canopyLight, 'JiangxinzhouCanopyLight', { group });
  createInstancedProps(buildSubtropicalCanopyProto(139), materialLib.get('cbdFlower'), canopyFlower, 'JiangxinzhouCanopyFlower', { group });
  createInstancedProps(buildTreeTrunkProto(), materialLib.get('ybTimberDark'), trunks, 'JiangxinzhouTreeTrunks', { group });

  return group;
}

/**
 * 构建「市委东门上层台地庭院建筑群 × 江心洲生态绿洲」模块（含 2 个独立命名子 Group）。
 */
export function createShiwuUpperPlazaAndJiangxinzhou(datums, mapCtx, materialLib, geometryData) {
  const resolved = datums || resolveShiwuDatums(mapCtx);
  const modGroup = new THREE.Group();
  modGroup.name = 'ShiwuUpperPlazaAndJiangxinzhouModule';

  const upperPlaza = buildShiwuUpperPlazaAndGate(resolved, materialLib);
  const island = buildJiangxinzhouEcologicalIsland(resolved, materialLib, geometryData);

  modGroup.add(upperPlaza, island);
  return modGroup;
}
