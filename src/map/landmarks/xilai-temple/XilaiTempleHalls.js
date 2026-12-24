import * as THREE from 'three';
import {
  XILAI_ANCHORS,
  XILAI_DEFAULT_DATUMS,
  makeLocalFrame,
  createMaterialBuckets,
  pushSolidUpturnedRoof,
  pushLotusBalustrade,
  pushBatteredBrickBox,
  pushClassicalHallRoof,
  pushDougongFrieze,
  pushTempleColumn,
  pushStoneLion,
  pushFacetedEllipsoid,
  buildStairFlight,
} from './XilaiKit.js';

/**
 * 阶段 4.6「柳州西来古寺核心殿堂群」主雕模块（XilaiTempleHalls.js）
 *
 * 严格对照 ArcGIS 正射航拍（docs/references/arcgis-aerials/arcgis-12-xilai-temple.jpg）与西来古寺实景精雕：
 * 1. `XilaiMountainGateArchway`：
 *    - 四柱三间三楼重檐彩绘山门牌坊（「登欢喜地 / 西来古寺」纯 3D 鎏金立体匾额）、
 *      礼仪丹陛石阶、四尊实心雕石狮及临街红黄琉璃宫墙照壁；
 *    - 稳居滨江西路东侧人行道外（距路中线 >= 8.4m），零道路侵入！
 * 2. `XilaiDaxiongHallAndCourtyard`：
 *    - 整体抬升花岗岩大院平台（`courtY = -1.16m`，深埋实心基础至 `-3.10m`）；
 *    - 庭院中轴巨型铸铜三足带盖大香炉（含八角汉白玉须弥座与宝顶炉盖）；
 *    - 核心 **大雄宝殿**（须弥座台基 + 三路御阶 + 汉白玉莲花栏杆 + 姜黄佛寺墙身 + 朱红廊柱 + 一对鎏金盘龙柱 +
 *      青绿斗拱彩画额枋 + **重檐歇山大起翘橙金琉璃瓦顶** + 正脊金龙双鸱吻）；
 *    - 南北对称 **东西配殿（伽蓝殿 / 观音殿）** 与前庭两角 **二层钟鼓楼（妙音钟亭 / 鼓楼，内悬青铜万佛名钟缩微实体）**！
 * 3. `XilaiRearPagodaHall`：
 *    - 寺后收分青砖花岗岩高城台基座 + 南北对称双道花岗岩登台石阶 + 汉白玉莲花台栏；
 *    - 标志性 **三重檐飞檐宝阁（西来宝殿 / 妙音阁）**：三层逐级收进汉白玉出挑回廊、朱红柱网、
 *      姜黄暖墙与三层实心橙金/青灰飞檐翘角琉璃瓦顶，顶冠金色莲花宝刹直刺晴空（总高 ~26.5m）；
 *    - 北侧紧贴主院落增建二层 **北厢房 / 功德堂**（匹配航拍西北橙瓦连片院落与 b#7187 轮廓）。
 */

/**
 * 1) 构建四柱三间三楼彩绘山门牌坊（「登欢喜地」）、丹陛御阶、四尊石狮与临街红黄宫墙。
 */
function buildMountainGateArchway(buckets, TF, datums) {
  const stoneLight = buckets.get('ybStoneLight');
  const stoneWarm = buckets.get('ybStoneWarm');
  const granite = buckets.get('dmMingBrick');
  const redCol = buckets.get('fqPortalAccentRed');
  const timberRed = buckets.get('ybTimberRed');
  const yellowWall = buckets.get('cbdBubugaoAccent');
  const wallCream = buckets.get('ybWallCream');
  const blueCol = buckets.get('ybPlaqueBlue');
  const greenCol = buckets.get('fqRailingGreen');
  const goldCol = buckets.get('ybGold');
  const tileCol = buckets.get('myGlazedOrange');
  const lanternCol = buckets.get('ybLanternRed');

  const plazaY = datums.plazaY; // -1.96m
  const courtY = datums.courtY; // -1.16m
  const foundY = datums.templeFoundY; // -3.10m

  // 1.1) 寺前礼仪花岗岩垫坪（local u ∈ [-2.1, +2.6], v ∈ [-16.8, +16.8]，严保距 road#203 中心线 >= 8.4m）
  const foreApron = [
    TF.xz(-2.1, -16.8),
    TF.xz(2.6, -16.8),
    TF.xz(2.6, 16.8),
    TF.xz(-2.1, 16.8),
  ];
  stoneWarm.pushExtrudedPolygon(foreApron, foundY, plazaY);

  // 1.2) 牌坊下三路登临花岗岩御阶（自 plazaY 升至 courtY，+0.80m 4 级大踏步，中央设浮雕丹陛御道石板！）
  buildStairFlight(stoneLight, TF.xz(-1.95, 0), TF.xz(0.85, 0), plazaY, courtY, 13.6, {
    stepCount: 5,
    solidBaseY: foundY,
    cheeks: true,
    cheekWidth: 0.42,
    cheekHeight: 0.36,
    cheekCollector: stoneWarm,
  });
  // 中央斜置雕龙丹陛石（实体楔块微凸于踏步正中）
  const danbiBot = [TF.xz(-1.90, -1.05), TF.xz(0.80, -1.05), TF.xz(0.80, 1.05), TF.xz(-1.90, 1.05)];
  const danbiTop = [TF.xz(-1.90, -0.95), TF.xz(0.80, -0.95), TF.xz(0.80, 0.95), TF.xz(-1.90, 0.95)];
  stoneWarm.pushPrism(
    danbiBot,
    [plazaY + 0.04, courtY - 0.16, courtY - 0.16, plazaY + 0.04],
    danbiTop,
    [plazaY + 0.16, courtY + 0.04, courtY + 0.04, plazaY + 0.16]
  );

  // 1.3) 四尊实心石狮守卫山门前阶（内外两对对称端坐，面朝 -X 柳江方向！）
  pushStoneLion(buckets, TF, -1.55, plazaY, -4.4, -1, 0.96);
  pushStoneLion(buckets, TF, -1.55, plazaY, 4.4, -1, 0.96);
  pushStoneLion(buckets, TF, -1.55, plazaY, -8.2, -1, 0.82);
  pushStoneLion(buckets, TF, -1.55, plazaY, 8.2, -1, 0.82);

  // 1.4) 四柱三间三楼彩绘牌坊主体（立于 local u = +0.95m, v ∈ [-7.4, +7.4]）
  const archU = 0.95;
  const pillarVs = [-7.1, -2.55, 2.55, 7.1];
  const centerColH = 7.4;
  const sideColH = 5.65;

  for (let i = 0; i < pillarVs.length; i++) {
    const pv = pillarVs[i];
    const isCenter = Math.abs(pv) < 3.5;
    const h = isCenter ? centerColH : sideColH;

    // 须弥抱鼓石夹柱墩（前后双抱鼓 + 方形底座）
    TF.box(stoneLight, archU, courtY + 0.52, pv, 1.48, 1.04, 1.02);
    TF.box(stoneWarm, archU, courtY + 0.12, pv, 1.66, 0.28, 1.18);
    // 前后圆形抱鼓石鼓身
    for (const sgn of [-1, 1]) {
      TF.box(stoneLight, archU + sgn * 0.72, courtY + 0.76, pv, 0.34, 0.92, 0.44);
    }
    // 高耸朱红牌坊柱身 + 柱头金箍
    TF.cyl(redCol, archU, courtY + 1.0, pv, isCenter ? 0.32 : 0.26, isCenter ? 0.28 : 0.23, h - 1.0, 10);
    TF.cyl(goldCol, archU, courtY + h - 0.32, pv, isCenter ? 0.34 : 0.28, isCenter ? 0.34 : 0.28, 0.16, 10);
  }

  // 多层彩绘蓝绿额枋与镂空雀替花板
  // 边间下额枋 + 彩画花板 + 上额枋
  for (const sgn of [-1, 1]) {
    const midV = sgn * 4.825;
    const spanV = 4.45;
    TF.box(blueCol, archU, courtY + 4.35, midV, 0.56, 0.52, spanV);
    TF.box(greenCol, archU, courtY + 4.86, midV, 0.64, 0.44, spanV);
    TF.box(redCol, archU, courtY + 5.28, midV, 0.78, 0.34, spanV + 0.35);
    // 雀替雕托
    TF.box(goldCol, archU, courtY + 3.96, sgn * 3.05, 0.40, 0.32, 0.68);
    TF.box(goldCol, archU, courtY + 3.96, sgn * 6.60, 0.40, 0.32, 0.68);
  }

  // 明间（正中主间）高大重层彩绘额枋 + 鎏金圣旨牌楼框（「登欢喜地 / 西来古寺」）
  const midSpan = 4.95;
  TF.box(blueCol, archU, courtY + 5.05, 0, 0.62, 0.56, midSpan);
  TF.box(greenCol, archU, courtY + 5.62, 0, 0.70, 0.46, midSpan);
  // 中央匾额底板与双面鎏金立体匾框（西面朝柳江、东面朝大院均精致完整！）
  TF.box(blueCol, archU, courtY + 6.45, 0, 0.52, 1.18, 3.65);
  for (const sgn of [-1, 1]) {
    const faceU = archU + sgn * 0.30;
    TF.box(goldCol, faceU, courtY + 7.02, 0, 0.08, 0.12, 3.72);
    TF.box(goldCol, faceU, courtY + 5.88, 0, 0.08, 0.12, 3.72);
    TF.box(goldCol, faceU, courtY + 6.45, -1.82, 0.08, 1.24, 0.12);
    TF.box(goldCol, faceU, courtY + 6.45, 1.82, 0.08, 1.24, 0.12);
    // 四个鎏金立体汉字笔画块（「西 来 古 寺」）
    for (const gv of [-1.14, -0.38, 0.38, 1.14]) {
      TF.box(goldCol, faceU + sgn * 0.03, courtY + 6.66, gv, 0.06, 0.10, 0.44);
      TF.box(goldCol, faceU + sgn * 0.03, courtY + 6.45, gv, 0.06, 0.10, 0.36);
      TF.box(goldCol, faceU + sgn * 0.03, courtY + 6.24, gv, 0.06, 0.10, 0.44);
      TF.box(goldCol, faceU + sgn * 0.03, courtY + 6.45, gv, 0.06, 0.52, 0.10);
    }
  }
  TF.box(redCol, archU, courtY + 7.18, 0, 0.88, 0.36, midSpan + 0.5);

  // 牌坊三大 100% 实心翘角橙金琉璃瓦屋楼（正中明楼最高，南北两次楼低一阶，典型岭南七楼/三楼牌坊剪影！）
  const [cwx, cwz] = TF.xz(archU, 0);
  pushClassicalHallRoof(buckets, cwx, cwz, 2.85, 6.45, courtY + 7.34, 1.85, TF.yaw, {
    tileMat: 'myGlazedOrange',
    ridgeMat: 'ybGold',
    accentMat: 'dmRidgeRed',
    gableMat: 'ybWallCream',
    ridgeAlong: 'z',
    cornerLift: 0.56,
    cornerFlare: 0.34,
    thickness: 0.20,
    ridgeBeamH: 0.34,
    ridgeBeamW: 0.22,
    ridgeSize: 0.16,
  });
  for (const sgn of [-1, 1]) {
    const [swx, swz] = TF.xz(archU, sgn * 5.05);
    pushClassicalHallRoof(buckets, swx, swz, 2.35, 5.20, courtY + 5.44, 1.48, TF.yaw, {
      tileMat: 'myGlazedOrange',
      ridgeMat: 'ybGold',
      accentMat: 'dmRidgeRed',
      gableMat: 'ybWallCream',
      ridgeAlong: 'z',
      cornerLift: 0.46,
      cornerFlare: 0.28,
      thickness: 0.18,
      ridgeBeamH: 0.28,
      ridgeBeamW: 0.18,
      ridgeSize: 0.14,
    });
    // 牌坊边间悬挂一对喜庆大红宫灯
    TF.cyl(goldCol, archU, courtY + 3.85, sgn * 4.82, 0.03, 0.03, 0.42, 6);
    TF.cyl(lanternCol, archU, courtY + 3.25, sgn * 4.82, 0.26, 0.26, 0.58, 10);
    TF.cyl(goldCol, archU, courtY + 3.83, sgn * 4.82, 0.20, 0.20, 0.08, 10);
    TF.cyl(goldCol, archU, courtY + 3.20, sgn * 4.82, 0.20, 0.20, 0.08, 10);
  }

  // 1.5) 牌坊南北两侧临街红黄佛寺宫墙照壁（带琉璃瓦双坡墙帽 + 传统花窗框）
  for (const sgn of [-1, 1]) {
    const wallLen = 9.2;
    const wallMidV = sgn * (7.35 + wallLen * 0.5);
    const wallH = 3.25;
    // 花岗岩勒脚基座（深埋至 foundY）
    const footH = courtY + 0.65 - foundY;
    TF.box(granite, archU + 0.25, foundY + footH * 0.5, wallMidV, 0.72, footH, wallLen);
    // 姜黄寺庙宫墙身 + 朱红收边竖柱
    TF.box(yellowWall, archU + 0.25, courtY + 0.65 + (wallH - 0.65) * 0.5, wallMidV, 0.56, wallH - 0.65, wallLen);
    TF.box(timberRed, archU + 0.25, courtY + wallH - 0.22, wallMidV, 0.68, 0.24, wallLen + 0.12);
    // 墙身两端实心砖垛
    for (const endOff of [-wallLen * 0.5 + 0.25, wallLen * 0.5 - 0.25]) {
      TF.box(wallCream, archU + 0.25, courtY + wallH * 0.5, wallMidV + endOff, 0.78, wallH, 0.62);
    }
    // 墙面镂雕风格圆窗装饰框（外凸 6cm 实心石框 + 深蓝内芯，白膜清晰！）
    TF.box(wallCream, archU - 0.05, courtY + 2.05, wallMidV, 0.12, 1.28, 1.28);
    TF.box(blueCol, archU - 0.03, courtY + 2.05, wallMidV, 0.10, 0.96, 0.96);
    TF.box(goldCol, archU - 0.06, courtY + 2.05, wallMidV, 0.08, 0.96, 0.10);
    TF.box(goldCol, archU - 0.06, courtY + 2.05, wallMidV, 0.08, 0.10, 0.96);
    // 橙金琉璃瓦双坡实心墙顶压帽
    TF.box(tileCol, archU + 0.25, courtY + wallH + 0.16, wallMidV, 1.12, 0.24, wallLen + 0.36);
    TF.box(tileCol, archU + 0.25, courtY + wallH + 0.38, wallMidV, 0.64, 0.22, wallLen + 0.24);
    TF.box(goldCol, archU + 0.25, courtY + wallH + 0.54, wallMidV, 0.22, 0.14, wallLen + 0.30);
  }
}

/**
 * 2) 构建西来古寺青石抬升大院、铸铜大香炉、重檐歇山大雄宝殿、东西配殿与钟鼓二楼。
 */
function buildDaxiongHallAndCourtyard(buckets, TF, datums) {
  const stoneLight = buckets.get('ybStoneLight');
  const stoneWarm = buckets.get('ybStoneWarm');
  const granite = buckets.get('dmMingBrick');
  const darkBrick = buckets.get('dmMingBrickDark');
  const yellowWall = buckets.get('cbdBubugaoAccent');
  const wallCream = buckets.get('ybWallCream');
  const plaster = buckets.get('ybPlaster');
  const redCol = buckets.get('fqPortalAccentRed');
  const timberRed = buckets.get('ybTimberRed');
  const blueCol = buckets.get('ybPlaqueBlue');
  const goldCol = buckets.get('ybGold');
  const bronzeCol = buckets.get('fqBronzeFrame');
  const metalDark = buckets.get('fqMetalDark');
  const lanternCol = buckets.get('ybLanternRed');

  const courtY = datums.courtY; // -1.16m
  const foundY = datums.templeFoundY; // -3.10m

  // 2.1) 整体实心青石大院台基（local u ∈ [+0.6, +36.6], v ∈ [-17.4, +16.8]，深埋至 foundY 绝不悬空！）
  const courtRing = [
    TF.xz(0.6, -17.4),
    TF.xz(36.6, -17.4),
    TF.xz(36.6, 16.8),
    TF.xz(0.6, 16.8),
  ];
  stoneWarm.pushExtrudedPolygon(courtRing, foundY, courtY);
  // 大院周缘花岗岩压顶石条
  const courtEdgeH = 0.22;
  TF.box(stoneLight, 18.6, courtY - courtEdgeH * 0.5 + 0.01, -17.35, 36.2, courtEdgeH, 0.42);
  TF.box(stoneLight, 18.6, courtY - courtEdgeH * 0.5 + 0.01, 16.75, 36.2, courtEdgeH, 0.42);
  // 中轴宽大青白御道石板带（微抬 +0.025m，杜绝 Z-fighting！）
  TF.box(stoneLight, 10.6, courtY + 0.015, 0, 19.2, 0.04, 4.6);
  // 横向庭院石板通道连接钟鼓楼与配殿
  TF.box(stoneLight, 6.2, courtY + 0.012, 0, 2.8, 0.036, 22.0);

  // 2.2) 前庭中轴巨型铸铜佛寺宝鼎大香炉（local u = +5.6m, v = 0m）
  {
    const ix = 5.6;
    const iz = 0.0;
    // 两级八角汉白玉须弥座
    TF.cyl(stoneLight, ix, courtY - 0.02, iz, 2.35, 2.28, 0.24, 8);
    TF.cyl(stoneWarm, ix, courtY + 0.22, iz, 1.92, 1.85, 0.36, 8);
    TF.cyl(stoneLight, ix, courtY + 0.58, iz, 2.02, 1.98, 0.14, 8);
    const censerY0 = courtY + 0.72;
    // 铸铜炉足与方形/长圆炉体
    for (const dx of [-0.62, 0.62]) {
      for (const dz of [-0.95, 0.95]) {
        TF.cyl(bronzeCol, ix + dx, censerY0, iz + dz, 0.18, 0.14, 0.85, 8);
      }
    }
    TF.box(bronzeCol, ix, censerY0 + 1.25, iz, 1.48, 0.92, 2.35);
    TF.box(goldCol, ix, censerY0 + 1.25, iz, 1.54, 0.22, 2.40);
    TF.box(metalDark, ix, censerY0 + 1.76, iz, 1.62, 0.18, 2.52);
    // 炉上四柱镂空双层琉璃/青铜宝顶炉盖（西来古寺经典大香炉造型！）
    for (const dx of [-0.55, 0.55]) {
      for (const dz of [-0.92, 0.92]) {
        TF.cyl(bronzeCol, ix + dx, censerY0 + 1.84, iz + dz, 0.06, 0.05, 0.96, 6);
      }
    }
    const [cx, cz] = TF.xz(ix, iz);
    pushSolidUpturnedRoof(bronzeCol, cx, cz, 2.05, 2.95, censerY0 + 2.78, 0.55, 1.15, 0.82, TF.yaw, {
      cornerLift: 0.26,
      cornerFlare: 0.16,
      thickness: 0.12,
      ridgeCollector: goldCol,
      ridgeSize: 0.09,
    });
    TF.cyl(goldCol, ix, censerY0 + 3.70, iz, 0.16, 0.03, 0.52, 8);
  }

  // 2.3) 核心主殿：大雄宝殿（重檐歇山飞檐琉璃瓦顶 + 须弥座台基 + 汉白玉莲花栏杆 + 盘龙金柱！）
  {
    const hx = 14.8; // 殿心 local u
    const hz = 0.0; // 殿心 local v
    const platW = 11.4; // 沿 u 进深
    const platD = 19.8; // 沿 v 面阔（5 开间大殿！）
    const platH = 1.42;
    const platTopY = courtY + platH;

    // 须弥座花岗岩台基（收腰束莲样式）
    TF.box(granite, hx, courtY + 0.24, hz, platW + 0.55, 0.52, platD + 0.55);
    TF.box(stoneWarm, hx, courtY + 0.78, hz, platW + 0.18, 0.62, platD + 0.18);
    TF.box(stoneLight, hx, platTopY - 0.16, hz, platW + 0.44, 0.32, platD + 0.44);

    // 殿前大月台（朝向山门牌坊与柳江，local u ∈ [6.8, 9.2], v ∈ [-6.6, +6.6]）
    TF.box(granite, 8.0, courtY + 0.52, hz, 2.6, 1.08, 13.4);
    TF.box(stoneLight, 8.0, platTopY - 0.16, hz, 2.8, 0.32, 13.8);

    // 三路礼仪石阶（正中主御阶 + 南北双侧石阶）
    buildStairFlight(stoneLight, TF.xz(6.75, 0), TF.xz(8.9, 0), courtY, platTopY, 4.4, {
      stepCount: 8,
      solidBaseY: courtY - 0.2,
      cheeks: true,
      cheekWidth: 0.34,
      cheekHeight: 0.42,
      cheekCollector: stoneLight,
    });
    for (const sgn of [-1, 1]) {
      buildStairFlight(stoneLight, TF.xz(8.1, sgn * 7.8), TF.xz(9.2, sgn * 7.8), courtY, platTopY, 2.4, {
        stepCount: 8,
        solidBaseY: courtY - 0.2,
        cheeks: true,
        cheekWidth: 0.24,
        cheekHeight: 0.36,
        cheekCollector: stoneLight,
      });
    }

    // 环绕月台与台基的汉白玉莲花雕石栏杆
    pushLotusBalustrade(
      stoneLight,
      [TF.xz(6.85, -2.55), TF.xz(6.85, -6.55), TF.xz(9.1, -6.55), TF.xz(9.1, -9.85), TF.xz(20.4, -9.85)],
      platTopY,
      { height: 0.94, postSpacing: 2.2, postWidth: 0.22 }
    );
    pushLotusBalustrade(
      stoneLight,
      [TF.xz(6.85, 2.55), TF.xz(6.85, 6.55), TF.xz(9.1, 6.55), TF.xz(9.1, 9.85), TF.xz(20.4, 9.85)],
      platTopY,
      { height: 0.94, postSpacing: 2.2, postWidth: 0.22 }
    );

    // 大殿底层殿身（5 开间：面阔 17.6m × 进深 9.4m × 檐高 5.35m）
    const [hwx, hwz] = TF.xz(hx, hz);
    const HF = makeLocalFrame(hwx, hwz, TF.yaw);
    const bodyW = 8.4; // 退进留出宽敞前檐廊
    const bodyD = 16.8;
    const lowerH = 5.35;

    // 佛寺姜黄实心内殿墙体 + 暖灰勒脚线
    HF.box(granite, 0.35, platTopY + 0.42, 0, bodyW + 0.14, 0.84, bodyD + 0.14);
    HF.box(yellowWall, 0.35, platTopY + 0.82 + (lowerH - 0.82) * 0.5, 0, bodyW, lowerH - 0.82, bodyD);

    // 正立面（朝 -X）朱红格子门三樘 + 左右棱花格扇窗
    const frontWallU = 0.35 - bodyW * 0.5 - 0.08;
    for (const dv of [-2.4, 0, 2.4]) {
      HF.box(timberRed, frontWallU, platTopY + 1.82, dv, 0.22, 3.64, 1.95);
      HF.box(redCol, frontWallU - 0.06, platTopY + 1.82, dv, 0.14, 3.32, 1.66);
      HF.box(goldCol, frontWallU - 0.12, platTopY + 2.0, dv, 0.08, 0.16, 1.56);
    }
    for (const wv of [-5.8, 5.8]) {
      HF.box(timberRed, frontWallU, platTopY + 2.45, wv, 0.20, 1.85, 2.45);
      HF.box(wallCream, frontWallU - 0.05, platTopY + 2.45, wv, 0.14, 1.52, 2.12);
      HF.box(redCol, frontWallU - 0.08, platTopY + 2.45, wv, 0.10, 1.52, 0.12);
      HF.box(redCol, frontWallU - 0.08, platTopY + 2.45, wv, 0.10, 0.12, 2.12);
    }

    // 外圈朱红巨柱回廊（正面 6 柱，其中明间中央 2 根为西来古寺标志性鎏金盘龙柱！）
    const colVs = [-8.4, -5.2, -2.0, 2.0, 5.2, 8.4];
    for (const cv of colVs) {
      const isDragon = Math.abs(cv) < 2.5;
      pushTempleColumn(buckets, HF, -4.65, platTopY, cv, lowerH, {
        radius: isDragon ? 0.30 : 0.24,
        colMat: isDragon ? 'ybGold' : 'fqPortalAccentRed',
        ringMat: isDragon ? 'fqPortalAccentRed' : 'ybGold',
      });
      // 盘龙柱外缠立体金龙盘环浮雕
      if (isDragon) {
        for (let r = 0; r < 5; r++) {
          HF.cyl(goldCol, -4.65, platTopY + 0.9 + r * 0.82, cv, 0.36, 0.32, 0.24, 10);
        }
      }
      // 后檐朱红柱
      pushTempleColumn(buckets, HF, 4.65, platTopY, cv, lowerH, { radius: 0.22 });
    }
    // 东西山面中柱
    for (const cu of [-1.6, 1.6]) {
      pushTempleColumn(buckets, HF, cu, platTopY, -8.4, lowerH, { radius: 0.22 });
      pushTempleColumn(buckets, HF, cu, platTopY, 8.4, lowerH, { radius: 0.22 });
    }

    // 下檐青绿彩画斗拱额枋 + 正中「大雄宝殿」蓝底鎏金大匾
    const lowerEaveY = platTopY + lowerH;
    pushDougongFrieze(buckets, HF, 9.4, 17.0, lowerEaveY, {
      friezeH: 0.62,
      bracketStep: 1.7,
      projection: 0.28,
    });
    // 「大雄宝殿」立体巨匾
    HF.box(blueCol, -4.92, lowerEaveY - 0.72, 0, 0.22, 1.15, 3.65);
    HF.box(goldCol, -5.04, lowerEaveY - 0.16, 0, 0.10, 0.12, 3.76);
    HF.box(goldCol, -5.04, lowerEaveY - 1.28, 0, 0.10, 0.12, 3.76);
    for (const gv of [-1.15, -0.38, 0.38, 1.15]) {
      HF.box(goldCol, -5.06, lowerEaveY - 0.72, gv, 0.08, 0.56, 0.44);
    }

    // 底层重檐飞檐裙屋顶（100% 实心双面封闭橙金琉璃瓦，收口紧接二层平座）
    pushSolidUpturnedRoof(
      buckets.get('myGlazedOrange'),
      hwx,
      hwz,
      12.4,
      20.2,
      lowerEaveY - 0.08,
      7.4,
      14.4,
      2.15,
      TF.yaw,
      {
        cornerLift: 0.74,
        cornerFlare: 0.48,
        thickness: 0.24,
        sides: 4,
        curveSteps: 4,
        edgeSubdiv: 4,
        capTop: true,
        ridgeCollector: goldCol,
        ridgeSize: 0.20,
      }
    );

    // 二层重檐高窗腰身（姜黄墙 + 朱红密排高窗 + 斗拱额枋）
    const upperY0 = lowerEaveY + 1.98;
    const upperH = 2.65;
    HF.box(yellowWall, 0, upperY0 + upperH * 0.5, 0, 7.0, upperH, 13.8);
    for (const wv of [-5.2, -2.6, 0, 2.6, 5.2]) {
      HF.box(redCol, -3.55, upperY0 + upperH * 0.46, wv, 0.16, 1.38, 1.52);
      HF.box(goldCol, -3.62, upperY0 + upperH * 0.46, wv, 0.08, 1.12, 1.24);
      HF.box(redCol, 3.55, upperY0 + upperH * 0.46, wv, 0.16, 1.38, 1.52);
    }
    const upperEaveY = upperY0 + upperH;
    pushDougongFrieze(buckets, HF, 7.2, 14.0, upperEaveY, {
      friezeH: 0.52,
      bracketStep: 1.55,
      projection: 0.26,
    });

    // 顶层大雄宝殿正顶：100% 实心双面翘角歇山橙金琉璃大屋顶 + 金脊双鸱吻 + 四角脊兽！
    pushClassicalHallRoof(buckets, hwx, hwz, 10.6, 17.6, upperEaveY - 0.06, 3.65, TF.yaw, {
      tileMat: 'myGlazedOrange',
      ridgeMat: 'ybGold',
      accentMat: 'dmRidgeRed',
      gableMat: 'ybWallCream',
      ridgeAlong: 'z',
      cornerLift: 0.88,
      cornerFlare: 0.54,
      thickness: 0.26,
      ridgeBeamH: 0.48,
      ridgeBeamW: 0.34,
      ridgeSize: 0.22,
    });
  }

  // 2.4) 南北对称东西配殿（伽蓝殿 / 观音殿，local u = +14.2m, v = ±13.6m，呼应航拍橙瓦围合大院！）
  for (const sgn of [-1, 1]) {
    const sx = 14.2;
    const sz = sgn * 13.6;
    const [swx, swz] = TF.xz(sx, sz);
    const SF = makeLocalFrame(swx, swz, TF.yaw);
    const sw = 10.8; // 沿 u 长度（面阔 3 开间朝院心！）
    const sd = 5.4; // 沿 v 进深
    const sPlinthH = 0.68;
    const sWallH = 3.85;

    // 花岗岩台基
    SF.box(granite, 0, courtY + sPlinthH * 0.5 - 0.05, 0, sw + 0.45, sPlinthH + 0.1, sd + 0.45);
    SF.box(stoneLight, 0, courtY + sPlinthH, 0, sw + 0.24, 0.14, sd + 0.24);
    const sy0 = courtY + sPlinthH + 0.06;

    // 姜黄殿身墙体（向院心内退 0.9m 留出敞廊）
    const inward = -sgn; // 指向庭院中心 v=0
    SF.box(yellowWall, 0, sy0 + sWallH * 0.5, -inward * 0.42, sw - 0.5, sWallH, sd - 1.25);
    // 朝向院心的四根朱红廊柱与中门
    for (const cu of [-4.6, -1.6, 1.6, 4.6]) {
      pushTempleColumn(buckets, SF, cu, sy0, inward * (sd * 0.5 - 0.32), sWallH, { radius: 0.17, plinthH: 0.26 });
    }
    SF.box(redCol, 0, sy0 + 1.45, inward * (sd * 0.5 - 1.08), 2.2, 2.9, 0.18);
    // 檐下彩画斗拱
    const seY = sy0 + sWallH;
    pushDougongFrieze(buckets, SF, sw - 0.2, sd - 0.2, seY, { friezeH: 0.44, bracketStep: 1.65, projection: 0.20 });
    // 实心橙金琉璃歇山飞檐屋顶（屋脊沿 u 轴，即 ridgeAlong='x'！）
    pushClassicalHallRoof(buckets, swx, swz, sw + 1.7, sd + 1.6, seY - 0.06, 2.25, TF.yaw, {
      tileMat: 'myGlazedOrange',
      ridgeMat: 'ybGold',
      accentMat: 'dmRidgeRed',
      gableMat: 'ybWallCream',
      ridgeAlong: 'x',
      cornerLift: 0.54,
      cornerFlare: 0.34,
      thickness: 0.20,
      ridgeBeamH: 0.32,
      ridgeBeamW: 0.22,
      ridgeSize: 0.16,
    });
  }

  // 2.5) 前庭南北双角钟鼓楼（北侧「妙音钟楼」内悬青铜万佛大钟，南侧「鼓楼」，local u = +5.6m, v = ±12.4m）
  for (const sgn of [-1, 1]) {
    const tx = 5.6;
    const tz = sgn * 12.4;
    const [twx, twz] = TF.xz(tx, tz);
    const BF = makeLocalFrame(twx, twz, TF.yaw);
    const baseW = 5.6;
    const baseH = 3.25;

    // 一层收分青砖花岗岩方墩台 + 门洞装饰框
    pushBatteredBrickBox(granite, twx, courtY - 0.10, twz, baseW, baseW, baseH + 0.10, TF.yaw, {
      batter: 0.22,
      courseCollector: darkBrick,
      courseSpacing: 0.85,
      addBasePlinth: true,
      addCoping: true,
      copingCollector: stoneLight,
    });
    // 朝向院心的砖券小门框
    BF.box(timberRed, 0, courtY + 1.22, -sgn * (baseW * 0.5 - 0.12), 1.48, 2.35, 0.24);
    BF.box(redCol, 0, courtY + 1.15, -sgn * (baseW * 0.5 - 0.06), 1.12, 2.05, 0.16);

    const floor2Y = courtY + baseH;
    // 一层下挑檐重檐裙屋顶
    pushSolidUpturnedRoof(
      buckets.get('myGlazedOrange'),
      twx,
      twz,
      baseW + 1.75,
      baseW + 1.75,
      floor2Y - 0.28,
      baseW - 0.65,
      baseW - 0.65,
      1.08,
      TF.yaw,
      {
        cornerLift: 0.44,
        cornerFlare: 0.28,
        thickness: 0.18,
        sides: 4,
        ridgeCollector: goldCol,
        ridgeSize: 0.14,
      }
    );

    // 二层敞亭钟鼓楼（汉白玉莲花平座栏杆 + 四角八柱朱红亭身）
    const pavY0 = floor2Y + 0.72;
    const pavW = 4.55;
    const pavH = 3.25;
    BF.box(stoneLight, 0, pavY0 - 0.08, 0, pavW + 0.45, 0.20, pavW + 0.45);
    pushLotusBalustrade(
      stoneLight,
      [
        BF.xz(-pavW * 0.5, -pavW * 0.5),
        BF.xz(pavW * 0.5, -pavW * 0.5),
        BF.xz(pavW * 0.5, pavW * 0.5),
        BF.xz(-pavW * 0.5, pavW * 0.5),
      ],
      pavY0,
      { height: 0.82, postSpacing: 2.25, postWidth: 0.18, closed: true }
    );
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        pushTempleColumn(buckets, BF, sx * (pavW * 0.5 - 0.34), pavY0, sz * (pavW * 0.5 - 0.34), pavH, {
          radius: 0.16,
          plinthH: 0.20,
        });
      }
    }

    // 北楼（sgn === -1）悬青铜巨钟（致敬西来古寺「万佛名钟」），南楼（sgn === +1）置朱红金钉大鼓！
    if (sgn === -1) {
      BF.box(timberRed, 0, pavY0 + pavH - 0.28, 0, pavW - 0.6, 0.26, 0.26);
      BF.cyl(goldCol, 0, pavY0 + pavH - 0.68, 0, 0.10, 0.10, 0.42, 8);
      BF.cyl(bronzeCol, 0, pavY0 + 1.05, 0, 0.78, 0.56, 1.38, 14);
      BF.cyl(goldCol, 0, pavY0 + 1.12, 0, 0.80, 0.78, 0.14, 14);
    } else {
      BF.box(timberRed, 0, pavY0 + 0.55, 0, 1.15, 1.10, 1.25);
      BF.cyl(redCol, 0, pavY0 + 1.25, 0, 0.72, 0.72, 1.15, 12);
      BF.box(plaster, 0, pavY0 + 1.82, 0, 1.28, 0.92, 1.28);
    }

    // 钟鼓楼顶层攒尖重檐飞檐橙金琉璃瓦顶 + 金色宝刹顶！
    const topEaveY = pavY0 + pavH;
    pushDougongFrieze(buckets, BF, pavW - 0.3, pavW - 0.3, topEaveY, {
      friezeH: 0.40,
      bracketStep: 1.5,
      projection: 0.18,
    });
    pushSolidUpturnedRoof(
      buckets.get('myGlazedOrange'),
      twx,
      twz,
      pavW + 1.95,
      pavW + 1.95,
      topEaveY - 0.05,
      0.0,
      0.0,
      2.65,
      TF.yaw,
      {
        cornerLift: 0.62,
        cornerFlare: 0.38,
        thickness: 0.20,
        sides: 4,
        curveSteps: 4,
        edgeSubdiv: 4,
        ridgeCollector: goldCol,
        ridgeSize: 0.16,
      }
    );
    BF.cyl(goldCol, 0, topEaveY + 2.75, 0, 0.28, 0.16, 0.26, 8);
    BF.cyl(goldCol, 0, topEaveY + 3.00, 0, 0.18, 0.02, 0.88, 8);

    // 檐角悬红灯笼
    BF.cyl(lanternCol, -pavW * 0.5, topEaveY - 0.95, 0, 0.18, 0.18, 0.42, 8);
  }
}

/**
 * 3) 构建寺后高台基座、标志性三重檐飞檐宝阁（西来宝殿 / 妙音阁）与北侧二层厢房（功德堂）。
 */
function buildRearPagodaHallAndWing(buckets, TF, datums) {
  const stoneLight = buckets.get('ybStoneLight');
  const stoneWarm = buckets.get('ybStoneWarm');
  const granite = buckets.get('dmMingBrick');
  const darkBrick = buckets.get('dmMingBrickDark');
  const yellowWall = buckets.get('cbdBubugaoAccent');
  const wallCream = buckets.get('ybWallCream');
  const redCol = buckets.get('fqPortalAccentRed');
  const timberRed = buckets.get('ybTimberRed');
  const goldCol = buckets.get('ybGold');
  const blueCol = buckets.get('ybPlaqueBlue');

  const courtY = datums.courtY; // -1.16m
  const foundY = datums.templeFoundY; // -3.10m

  // 3.1) 寺后雄伟收分花岗岩石砌高城台（local u ∈ [21.6, 35.8], v ∈ [-10.6, +9.4]，高出大院 +3.85m！）
  const bx = 28.7;
  const bz = -0.6;
  const bastionW = 14.2;
  const bastionD = 20.0;
  const bastionH = 3.85;
  const bastionTopY = courtY + bastionH;
  const [bwx, bwz] = TF.xz(bx, bz);
  const BF = makeLocalFrame(bwx, bwz, TF.yaw);

  pushBatteredBrickBox(granite, bwx, foundY, bwz, bastionW, bastionD, bastionTopY - foundY, TF.yaw, {
    batter: 0.36,
    courseCollector: darkBrick,
    courseSpacing: 1.05,
    addBasePlinth: true,
    addCoping: true,
    copingCollector: stoneLight,
    copingHeight: 0.28,
    copingOutset: 0.14,
  });

  // 高台顶面汉白玉铺装与四周汉白玉莲花栏杆（西侧留出南北双道登台石阶入口）
  BF.box(stoneLight, 0, bastionTopY + 0.04, 0, bastionW - 0.32, 0.12, bastionD - 0.32);
  pushLotusBalustrade(
    stoneLight,
    [
      BF.xz(-bastionW * 0.5 + 0.45, -5.2),
      BF.xz(-bastionW * 0.5 + 0.45, 5.2),
    ],
    bastionTopY + 0.08,
    { height: 0.96, postSpacing: 2.2, postWidth: 0.22 }
  );
  pushLotusBalustrade(
    stoneLight,
    [
      BF.xz(-bastionW * 0.5 + 0.45, -bastionD * 0.5 + 0.45),
      BF.xz(bastionW * 0.5 - 0.45, -bastionD * 0.5 + 0.45),
      BF.xz(bastionW * 0.5 - 0.45, bastionD * 0.5 - 0.45),
      BF.xz(-bastionW * 0.5 + 0.45, bastionD * 0.5 - 0.45),
    ],
    bastionTopY + 0.08,
    { height: 0.96, postSpacing: 2.4, postWidth: 0.22 }
  );

  // 高台西立面南北对称双道礼仪登台大石阶（直连大雄宝殿后院与西来宝殿高台）
  for (const sgn of [-1, 1]) {
    const sv = bz + sgn * 7.4;
    buildStairFlight(stoneLight, TF.xz(19.9, sv), TF.xz(22.0, sv), courtY, bastionTopY + 0.08, 2.8, {
      stepCount: 14,
      solidBaseY: courtY - 0.2,
      cheeks: true,
      cheekWidth: 0.32,
      cheekHeight: 0.52,
      cheekCollector: stoneLight,
    });
  }

  // 3.2) 标志性三重檐飞檐宝阁「西来宝殿 / 妙音阁」（矗立于高台正中，总高距地 ~26.5m！）
  const tiers = [
    { w: 10.6, d: 14.8, wallH: 4.15, roofH: 2.10, tileMat: 'myGlazedOrange', isTop: false },
    { w: 8.4, d: 11.8, wallH: 3.65, roofH: 1.95, tileMat: 'ybTileDark', isTop: false },
    { w: 6.4, d: 9.0, wallH: 3.35, roofH: 3.20, tileMat: 'myGlazedOrange', isTop: true },
  ];

  let curY = bastionTopY + 0.10;
  for (let tIdx = 0; tIdx < tiers.length; tIdx++) {
    const t = tiers[tIdx];
    // 白色汉白玉出挑平座阳台 + 莲花望柱栏杆（实景三层白玉回廊极富层次！）
    const balW = t.w + 1.35;
    const balD = t.d + 1.35;
    BF.box(stoneLight, 0, curY + 0.14, 0, balW, 0.28, balD);
    pushLotusBalustrade(
      stoneLight,
      [
        BF.xz(-balW * 0.5 + 0.18, -balD * 0.5 + 0.18),
        BF.xz(balW * 0.5 - 0.18, -balD * 0.5 + 0.18),
        BF.xz(balW * 0.5 - 0.18, balD * 0.5 - 0.18),
        BF.xz(-balW * 0.5 + 0.18, balD * 0.5 - 0.18),
      ],
      curY + 0.26,
      { height: 0.86, postSpacing: 2.15, postWidth: 0.18, closed: true }
    );

    const floorY = curY + 0.26;
    // 内退姜黄殿身核心墙 + 格扇窗
    BF.box(yellowWall, 0, floorY + t.wallH * 0.5, 0, t.w - 1.25, t.wallH, t.d - 1.25);
    // 朝向柳江正立面的朱红格扇门窗与金字匾额
    const winCount = Math.max(3, 5 - tIdx);
    for (let k = 0; k < winCount; k++) {
      const f = winCount > 1 ? k / (winCount - 1) - 0.5 : 0;
      const wv = f * (t.d - 3.6);
      BF.box(timberRed, -(t.w - 1.25) * 0.5 - 0.06, floorY + t.wallH * 0.44, wv, 0.16, t.wallH * 0.62, 1.35);
      BF.box(wallCream, -(t.w - 1.25) * 0.5 - 0.10, floorY + t.wallH * 0.44, wv, 0.10, t.wallH * 0.46, 1.05);
    }
    if (tIdx === 0 || tIdx === 2) {
      BF.box(blueCol, -t.w * 0.5 - 0.12, floorY + t.wallH - 0.62, 0, 0.18, 0.88, 2.85);
      BF.box(goldCol, -t.w * 0.5 - 0.20, floorY + t.wallH - 0.62, 0, 0.08, 0.52, 2.35);
    }

    // 环绕每层的朱红圆柱敞廊
    const nColD = Math.max(3, 5 - tIdx);
    const nColW = Math.max(2, 4 - tIdx);
    for (let i = 0; i < nColD; i++) {
      const f = i / (nColD - 1) - 0.5;
      const lv = f * (t.d - 0.55);
      pushTempleColumn(buckets, BF, -t.w * 0.5 + 0.28, floorY, lv, t.wallH, { radius: 0.18, plinthH: 0.22 });
      pushTempleColumn(buckets, BF, t.w * 0.5 - 0.28, floorY, lv, t.wallH, { radius: 0.18, plinthH: 0.22 });
    }
    for (let i = 1; i < nColW - 1; i++) {
      const f = i / (nColW - 1) - 0.5;
      const lu = f * (t.w - 0.55);
      pushTempleColumn(buckets, BF, lu, floorY, -t.d * 0.5 + 0.28, t.wallH, { radius: 0.18, plinthH: 0.22 });
      pushTempleColumn(buckets, BF, lu, floorY, t.d * 0.5 - 0.28, t.wallH, { radius: 0.18, plinthH: 0.22 });
    }

    // 每层檐下青绿彩画斗拱额枋
    const eaveY = floorY + t.wallH;
    pushDougongFrieze(buckets, BF, t.w + 0.1, t.d + 0.1, eaveY, {
      friezeH: 0.48,
      bracketStep: 1.55,
      projection: 0.24,
    });

    if (!t.isTop) {
      const nextT = tiers[tIdx + 1];
      // 100% 实心双面封闭重檐翘角裙顶
      pushSolidUpturnedRoof(
        buckets.get(t.tileMat),
        bwx,
        bwz,
        t.w + 2.65,
        t.d + 2.65,
        eaveY - 0.06,
        nextT.w + 0.85,
        nextT.d + 0.85,
        t.roofH,
        TF.yaw,
        {
          cornerLift: 0.68,
          cornerFlare: 0.44,
          thickness: 0.22,
          sides: 4,
          curveSteps: 4,
          edgeSubdiv: 4,
          capTop: true,
          ridgeCollector: goldCol,
          ridgeSize: 0.18,
        }
      );
      curY = eaveY + t.roofH - 0.10;
    } else {
      // 顶层大翘角歇山琉璃宝顶 + 高耸金莲花刹顶！
      pushClassicalHallRoof(buckets, bwx, bwz, t.w + 2.85, t.d + 2.85, eaveY - 0.06, t.roofH, TF.yaw, {
        tileMat: 'myGlazedOrange',
        ridgeMat: 'ybGold',
        accentMat: 'dmRidgeRed',
        gableMat: 'ybWallCream',
        ridgeAlong: 'z',
        cornerLift: 0.82,
        cornerFlare: 0.50,
        thickness: 0.24,
        ridgeBeamH: 0.44,
        ridgeBeamW: 0.30,
        ridgeSize: 0.20,
      });
      // 中央金色莲花宝刹塔尖（总高度直指 ~26.5m 构筑柳江西岸制高剪影！）
      const spireBaseY = eaveY + t.roofH + 0.68;
      BF.cyl(goldCol, 0, spireBaseY, 0, 0.52, 0.34, 0.42, 10);
      BF.cyl(goldCol, 0, spireBaseY + 0.42, 0, 0.38, 0.46, 0.36, 10);
      const [spx, spz] = [bwx, bwz];
      pushFacetedEllipsoid(goldCol, spx, spireBaseY + 1.05, spz, 0.42, 0.42, 0.42, 10, 6);
      BF.cyl(goldCol, 0, spireBaseY + 1.42, 0, 0.22, 0.03, 1.85, 8);
    }
  }

  // 3.3) 北侧二层僧舍厢房 / 功德堂（local u ∈ [21.5, 35.5], v ∈ [-16.6, -11.4]，严密贴合 b#7187 东北院落！）
  {
    const wxLoc = 28.5;
    const wzLoc = -14.0;
    const [wwx, wwz] = TF.xz(wxLoc, wzLoc);
    const WF = makeLocalFrame(wwx, wwz, TF.yaw);
    const wLen = 13.6;
    const wDep = 5.0;
    const wH = 6.2;

    // 实心台基与二层暖黄/米白殿宇墙体
    WF.box(granite, 0, courtY + 0.32, 0, wLen + 0.36, 0.72, wDep + 0.36);
    const wy0 = courtY + 0.66;
    WF.box(wallCream, 0, wy0 + wH * 0.5, 0, wLen, wH, wDep);
    // 二层腰檐挑出实心线脚与朝南窗列
    WF.box(timberRed, 0, wy0 + 3.15, 0, wLen + 0.32, 0.24, wDep + 0.32);
    for (let i = -2; i <= 2; i++) {
      const lu = i * 2.4;
      WF.box(redCol, lu, wy0 + 1.55, wDep * 0.5 + 0.04, 1.35, 1.85, 0.12);
      WF.box(redCol, lu, wy0 + 4.65, wDep * 0.5 + 0.04, 1.35, 1.65, 0.12);
      WF.box(goldCol, lu, wy0 + 4.65, wDep * 0.5 + 0.08, 1.05, 1.32, 0.08);
    }
    const weY = wy0 + wH;
    pushDougongFrieze(buckets, WF, wLen + 0.1, wDep + 0.1, weY, { friezeH: 0.40, bracketStep: 1.7, projection: 0.18 });
    pushClassicalHallRoof(buckets, wwx, wwz, wLen + 1.65, wDep + 1.65, weY - 0.05, 2.20, TF.yaw, {
      tileMat: 'myGlazedOrange',
      ridgeMat: 'ybGold',
      accentMat: 'dmRidgeRed',
      gableMat: 'ybWallCream',
      ridgeAlong: 'x',
      cornerLift: 0.50,
      cornerFlare: 0.32,
      thickness: 0.20,
      ridgeBeamH: 0.30,
      ridgeBeamW: 0.20,
      ridgeSize: 0.16,
    });
  }
}

/**
 * 构建西来古寺核心殿堂群模块，返回包含 3 个命名子 Group 的容器。
 */
export function createXilaiTempleHalls(datums = XILAI_DEFAULT_DATUMS, mapCtx, materialLib) {
  const modGroup = new THREE.Group();
  modGroup.name = 'XilaiTempleHallsModule';

  const TF = makeLocalFrame(XILAI_ANCHORS.gateCenterX, XILAI_ANCHORS.gateCenterZ, XILAI_ANCHORS.templeYaw);

  // 子组 1：山门牌坊、丹陛御阶、石狮与红黄宫墙
  const gateGroup = new THREE.Group();
  gateGroup.name = 'XilaiMountainGateArchway';
  const gateBuckets = createMaterialBuckets();
  buildMountainGateArchway(gateBuckets, TF, datums);
  gateBuckets.flushToGroup(gateGroup, materialLib, 'XilaiGate', {
    myGlazedOrange: { edgeAngle: 28 },
    ybLanternRed: { edgeAngle: 38, softEdges: true },
  });
  modGroup.add(gateGroup);

  // 子组 2：青石大院、大香炉、重檐歇山大雄宝殿、东西配殿与钟鼓楼
  const daxiongGroup = new THREE.Group();
  daxiongGroup.name = 'XilaiDaxiongHallAndCourtyard';
  const daxiongBuckets = createMaterialBuckets();
  buildDaxiongHallAndCourtyard(daxiongBuckets, TF, datums);
  daxiongBuckets.flushToGroup(daxiongGroup, materialLib, 'XilaiDaxiong', {
    myGlazedOrange: { edgeAngle: 28 },
    ybLanternRed: { edgeAngle: 38, softEdges: true },
  });
  modGroup.add(daxiongGroup);

  // 子组 3：高台基座、三重檐西来宝殿（妙音阁）与北厢房功德堂
  const pagodaGroup = new THREE.Group();
  pagodaGroup.name = 'XilaiRearPagodaHall';
  const pagodaBuckets = createMaterialBuckets();
  buildRearPagodaHallAndWing(pagodaBuckets, TF, datums);
  pagodaBuckets.flushToGroup(pagodaGroup, materialLib, 'XilaiPagoda', {
    myGlazedOrange: { edgeAngle: 28 },
    ybTileDark: { edgeAngle: 28 },
  });
  modGroup.add(pagodaGroup);

  return modGroup;
}
