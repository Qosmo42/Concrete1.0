import { addBench } from '../../RestSpots.js';
import * as THREE from 'three';
import {
  createCollector,
  addMeshWithEdges,
  buildStairFlight,
  buildRailingRun,
  ensureCCW,
  sampleBaishaBandX,
  makeYawTransform,
  pushThickDoubleCurvedShell,
  pushRibbedSailPavilion,
  pushCurvedVaultedGallery,
} from './BaishaPlazaKit.js';

/**
 * 阶段 4.6 模块 A：白沙白帆广场核心建筑群
 * 包含 2 个独立命名子 THREE.Group：
 * 1. `WhiteSailCanopyComplex`：
 *    对照 ArcGIS 实景正射影像（arcgis-14-baisha-sail-plaza.jpg）精准复刻的
 *    **北3叶 + 中央白色弧形拱廊 + 南4叶** 共 7 座标志性白帆张拉膜建筑群（100% 实心双曲壳体与立体脊肋），
 *    严格落在观光路（road#429）以东、沿江路（road#1）以西 56~60m 净空带内，零侵入任何道路与白沙大桥！
 * 2. `SailSculptureAndPavilionBase`：
 *    承托七叶白帆的流线弧形抬升石材大台基、多向登台缓步石阶、中央双帆雕塑主景（16m + 11.5m
 *    实心迎风巨帆雕塑呼应白沙大桥白色反U主塔）、弧形镜面水景池与石材树池坐凳。
 */

/**
 * 7 座白帆张拉膜亭精准定位配置（对照 arcgis-14-baisha-sail-plaza.jpg 逐叶校核）
 * - cx/cz 严格坐落于 EastBand（观光路东缘 +5.8m 至 沿江路西缘 -7.8m）；
 * - yaw 约定：局部 +X 指向帆艏扬起方向（整体呈朝向柳江的优雅扇形展开！）。
 *   注：pushBox/makeYawTransform 中 +X 在 yaw=0 指向东 (+X)，yaw=Math.PI 指向西 (-X 柳江方向)，
 *   yaw = Math.PI + delta 时，正 delta 偏向北 (-Z)，负 delta 偏向南 (+Z)。
 */
export const SAIL_PAVILION_SPECS = Object.freeze([
  // 北翼 3 叶白帆（自东北向西南逐级扇形外展，指向江面与白沙大桥）
  Object.freeze({
    id: 'sail-north-1',
    cx: 814.0,
    cz: -3783.5,
    length: 25.0,
    width: 12.6,
    yaw: Math.PI * 0.62, // 帆艏朝东北偏北微扬，顺应北端弧线
    sternHeight: 4.3,
    bowHeight: 10.6,
    archCrown: 2.3,
    ribCount: 5,
    hasGlassCore: false,
  }),
  Object.freeze({
    id: 'sail-north-2',
    cx: 805.0,
    cz: -3758.5,
    length: 27.5,
    width: 13.8,
    yaw: Math.PI * 0.78, // 帆艏朝西北扬起
    sternHeight: 4.5,
    bowHeight: 12.0,
    archCrown: 2.5,
    ribCount: 5,
    hasGlassCore: true,
  }),
  Object.freeze({
    id: 'sail-north-3',
    cx: 797.5,
    cz: -3733.5,
    length: 29.5,
    width: 15.0,
    yaw: Math.PI * 0.88, // 主焦帆之一，大气伸向中央观江广场
    sternHeight: 4.7,
    bowHeight: 13.6,
    archCrown: 2.75,
    ribCount: 7,
    hasGlassCore: true,
  }),
  // 南翼 4 叶白帆（经中央弧形白拱廊衔接后，呈优雅扇形朝西/西南展开）
  Object.freeze({
    id: 'sail-south-4',
    cx: 787.5,
    cz: -3684.5,
    length: 30.0,
    width: 15.2,
    yaw: Math.PI * 1.02, // 主焦帆之一，正对江面迎风扬帆
    sternHeight: 4.8,
    bowHeight: 14.0,
    archCrown: 2.8,
    ribCount: 7,
    hasGlassCore: true,
  }),
  Object.freeze({
    id: 'sail-south-5',
    cx: 783.5,
    cz: -3659.5,
    length: 28.5,
    width: 14.4,
    yaw: Math.PI * 1.12, // 朝西南偏西展开
    sternHeight: 4.6,
    bowHeight: 12.6,
    archCrown: 2.6,
    ribCount: 5,
    hasGlassCore: true,
  }),
  Object.freeze({
    id: 'sail-south-6',
    cx: 780.5,
    cz: -3634.0,
    length: 27.0,
    width: 13.6,
    yaw: Math.PI * 1.24, // 朝西南展开
    sternHeight: 4.4,
    bowHeight: 11.4,
    archCrown: 2.4,
    ribCount: 5,
    hasGlassCore: false,
  }),
  Object.freeze({
    id: 'sail-south-7',
    cx: 778.5,
    cz: -3608.0,
    length: 25.0,
    width: 12.6,
    yaw: Math.PI * 1.40, // 南端收尾叶帆，朝南偏西收束
    sternHeight: 4.2,
    bowHeight: 10.2,
    archCrown: 2.2,
    ribCount: 5,
    hasGlassCore: false,
  }),
]);

/** 西缘 5 处登台大台阶的精确 Z 中心与半宽配置（供灯柱/长椅避让与压顶条精准断开共享） */
export const WEST_STAIR_SPECS = Object.freeze([
  Object.freeze({ z: -3770, width: 8.4 }),
  Object.freeze({ z: -3732, width: 8.4 }),
  Object.freeze({ z: -3708, width: 13.0 }),
  Object.freeze({ z: -3668, width: 8.4 }),
  Object.freeze({ z: -3622, width: 8.4 }),
]);

/** 判断某 Z 坐标是否落在任意西缘登台大台阶净空范围内 */
export function isInsideWestStairZone(z, extraMargin = 0) {
  for (let i = 0; i < WEST_STAIR_SPECS.length; i++) {
    const st = WEST_STAIR_SPECS[i];
    if (Math.abs(z - st.z) <= st.width * 0.5 + extraMargin) return true;
  }
  return false;
}

/**
 * 构建一块高耸立体的雕塑风帆（竖向双曲迎风大三角帆，厚 0.36~0.58m 实心封闭体 + 钢桅杆与张拉钢索）。
 */
function pushMonumentalVerticalSail(cols, cfg) {
  const {
    cx,
    cz,
    baseY,
    height = 15.5,
    chord = 8.4,
    belly = 2.35,
    yaw = 0,
    foundationY = -4.0,
  } = cfg;

  const { pt } = makeYawTransform(cx, cz, yaw);

  // 参数化竖向双曲帆面：u ∈ [0,1] 为高度（底至顶），v ∈ [0,1] 为帆弦（前缘桅杆至后缘帆脚）
  const evalSail = (u, v) => {
    // 帆宽随高度向上优雅收尖（保留 0.05 最小尖顶避免退化）
    const chordAtU = chord * Math.max(0.05, Math.pow(1 - u, 0.72) * (0.85 + 0.30 * Math.sin(u * Math.PI)));
    // 前缘微微前倾迎风
    const mastSweep = Math.sin(u * Math.PI * 0.65) * 1.1;
    const lx = mastSweep - v * chordAtU;
    // 风帆鼓肚（迎风面横向弧鼓）
    const billow = belly * Math.sin(u * Math.PI) * Math.sin(v * Math.PI);
    // 帆底略抬离地面 1.3m，呈轻盈腾空雕塑仪态（由实心钢桅与前撑牢牢落地）
    const ly = baseY + 1.35 + u * height + Math.sin(v * Math.PI) * 0.45 * (1 - u);
    return pt(lx, ly, billow);
  };

  // 100% 实心厚双曲竖向白帆
  pushThickDoubleCurvedShell(
    cols.membrane,
    evalSail,
    16,
    10,
    (u, v) => 0.48 * (0.48 + 0.52 * Math.sin(u * Math.PI * 0.85 + 0.15) * (1 - 0.35 * v)),
    { forceUpward: false }
  );

  // 主倾斜白色钢桅杆（深埋入基座至 foundationY）
  const mastBase = pt(0.25, foundationY, 0);
  const mastTop = pt(1.15, baseY + 1.65 + height + 1.3, 0);
  cols.ribs.pushTube(mastBase, mastTop, 0.28, 10, { r1: 0.12 });

  // 底部水平展帆横桁（boom）连接桅杆与帆尾
  const boomStart = pt(0.35, baseY + 1.42, 0);
  const boomEnd = evalSail(0.02, 0.96);
  cols.steel.pushTube(boomStart, boomEnd, 0.14, 8);

  // 3 根迎风斜拉钢索稳定桅顶至雕塑石座
  for (const [ax, az] of [
    [3.2, 0],
    [-2.4, -2.6],
    [-2.4, 2.6],
  ]) {
    const anc = pt(ax, baseY + 0.38, az);
    cols.steel.pushTube(anc, [mastTop[0], mastTop[1] - 0.5, mastTop[2]], 0.055, 6);
    cols.stone.pushCylinder(anc[0], foundationY, anc[2], 0.32, 0.24, baseY + 0.42 - foundationY, 8);
  }
}

export function createBaishaSailPavilions(datums, mapCtx, materialLib) {
  const modGroup = new THREE.Group();
  modGroup.name = 'BaishaSailPavilionsModule';

  const { plazaY, terraceY, foundationY } = datums;

  // =========================================================================
  // 子 Group 1：七叶白帆张拉膜亭群 + 中央白色弧形拱廊（WhiteSailCanopyComplex）
  // =========================================================================
  const canopyGroup = new THREE.Group();
  canopyGroup.name = 'WhiteSailCanopyComplex';

  const canopyCols = {
    membrane: createCollector(),
    ribs: createCollector(),
    steel: createCollector(),
    stone: createCollector(),
    glass: createCollector(),
  };

  for (const spec of SAIL_PAVILION_SPECS) {
    pushRibbedSailPavilion(canopyCols, {
      ...spec,
      baseY: terraceY,
      foundationY,
      shellThickness: 0.36,
    });
  }

  // 中央弧形白色拱顶连廊：优雅串联北翼 Sail #3 与南翼 Sail #4（对照 ArcGIS 航拍正中弧形白廊）
  const gallerySpine = [
    [796.5, -3725.0],
    [795.2, -3714.5],
    [793.2, -3703.5],
    [790.2, -3692.5],
  ];
  pushCurvedVaultedGallery(canopyCols, gallerySpine, {
    width: 6.4,
    eaveY: terraceY + 4.35,
    archRise: 1.95,
    baseY: terraceY,
    foundationY,
    thickness: 0.30,
  });

  addMeshWithEdges(
    canopyGroup,
    canopyCols.membrane.toGeometry(),
    materialLib.get('fqCanopyWhite'),
    materialLib,
    { name: 'SailMembraneShells', edgeAngle: 26 }
  );
  addMeshWithEdges(
    canopyGroup,
    canopyCols.ribs.toGeometry(),
    materialLib.get('bridgeTowerWhite'),
    materialLib,
    { name: 'SailArchRibs', edgeAngle: 28, softEdges: true }
  );
  addMeshWithEdges(
    canopyGroup,
    canopyCols.steel.toGeometry(),
    materialLib.get('fqMetalDark'),
    materialLib,
    { name: 'SailSteelMastsAndFrames', edgeAngle: 30, softEdges: true }
  );
  addMeshWithEdges(
    canopyGroup,
    canopyCols.stone.toGeometry(),
    materialLib.get('fqStoneLight'),
    materialLib,
    { name: 'SailPedestalsAndGalleryWalk', edgeAngle: 24 }
  );
  addMeshWithEdges(
    canopyGroup,
    canopyCols.glass.toGeometry(),
    materialLib.get('fqTowerGlass'),
    materialLib,
    { name: 'SailPavilionGlazing', edgeAngle: 24, softEdges: true }
  );

  modGroup.add(canopyGroup);

  // =========================================================================
  // 子 Group 2：白帆建筑群流线大台基、中央迎风双帆主雕塑与镜面水景池（SailSculptureAndPavilionBase）
  // =========================================================================
  const baseGroup = new THREE.Group();
  baseGroup.name = 'SailSculptureAndPavilionBase';

  const baseCols = {
    plazaLight: createCollector(),
    plazaWarm: createCollector(),
    plazaDark: createCollector(),
    membrane: createCollector(),
    ribs: createCollector(),
    steel: createCollector(),
    stone: createCollector(),
    water: createCollector(),
    wood: createCollector(),
  };

  // 1. 沿东带（观光路以东至沿江路以西绿带前）生成连续流畅的底层广场铺装板（z: -3797 .. -3592）
  const zSamples = [-3797, -3780, -3760, -3740, -3720, -3700, -3680, -3660, -3640, -3620, -3600, -3592];
  const lowerWest = [];
  const lowerEast = [];
  const upperWest = [];
  const upperEast = [];

  const evalUpperWestX = (z) => {
    const band = sampleBaishaBandX(z);
    const wX = band.eastBandMinX + 0.6;
    const bulge = Math.exp(-Math.pow((z + 3708) / 28, 2));
    return wX + 3.8 + bulge * 4.2;
  };

  for (let i = 0; i < zSamples.length; i++) {
    const z = zSamples[i];
    const band = sampleBaishaBandX(z);
    // 底层暖石广场板：西侧紧贴观光路东人行道外侧 (+0.6m)，东侧预留 8.5m 沿江路绿化树带
    const wX = band.eastBandMinX + 0.6;
    const eX = band.eastBandMaxX - 6.5;
    lowerWest.push([wX, z]);
    lowerEast.push([eX, z]);

    // 抬升白帆主台基：在中央水景广场处（z ≈ -3708）略微向东弧形内收，形成迎宾前庭
    const uwX = evalUpperWestX(z);
    const ueX = eX - 3.2;
    upperWest.push([uwX, z]);
    upperEast.push([ueX, z]);
  }

  const lowerPlazaRing = ensureCCW([...lowerWest, ...lowerEast.reverse()]);
  baseCols.plazaWarm.pushExtrudedPolygon(lowerPlazaRing, foundationY, plazaY);

  const upperTerraceRing = ensureCCW([...upperWest, ...upperEast.reverse()]);
  baseCols.plazaLight.pushExtrudedPolygon(upperTerraceRing, plazaY - 0.15, terraceY);

  // 台基西缘浅灰花岗岩压顶线条：在 5 处登台大台阶口精准断开，绝不斜穿踏步造成乱线！
  const curbIntervals = [];
  let curZ = -3797.0;
  for (const st of WEST_STAIR_SPECS) {
    const gapStart = st.z - st.width * 0.5 - 0.55;
    const gapEnd = st.z + st.width * 0.5 + 0.55;
    if (gapStart > curZ + 1.0) curbIntervals.push([curZ, gapStart]);
    curZ = Math.max(curZ, gapEnd);
  }
  if (curZ < -3592.0 - 1.0) curbIntervals.push([curZ, -3592.0]);

  for (const [z0, z1] of curbIntervals) {
    const segs = Math.max(1, Math.ceil((z1 - z0) / 8.0));
    for (let s = 0; s < segs; s++) {
      const za = z0 + ((z1 - z0) * s) / segs;
      const zb = z0 + ((z1 - z0) * (s + 1)) / segs;
      const xa = evalUpperWestX(za);
      const xb = evalUpperWestX(zb);
      const dx = xb - xa;
      const dz = zb - za;
      const len = Math.hypot(dx, dz);
      if (len < 0.2) continue;
      const yaw = Math.atan2(dx, dz);
      baseCols.plazaDark.pushBox(
        (xa + xb) * 0.5 + 0.24,
        terraceY - 0.03,
        (za + zb) * 0.5,
        0.48,
        0.12,
        len + 0.08,
        yaw
      );
    }
  }

  // 2. 五组垂直贴合台基西缘斜率的宽幅花岗岩缓步登台大台阶（与压顶精准齐平，零斜切交叉、零侵入观光路！）
  for (const st of WEST_STAIR_SPECS) {
    const sz = st.z;
    const xA = evalUpperWestX(sz - 4.0);
    const xB = evalUpperWestX(sz + 4.0);
    // 沿南 (+Z) 切向量与垂直指向东 (+陆侧上台) 单位法向量
    const tdx = xB - xA;
    const tdz = 8.0;
    const tLen = Math.hypot(tdx, tdz) || 1;
    const nEastX = tdz / tLen;
    const nEastZ = -tdx / tLen;

    const topX = evalUpperWestX(sz) + nEastX * 0.05;
    const topZ = sz + nEastZ * 0.05;
    const stairRun = 2.6;
    const startX = topX - nEastX * stairRun;
    const startZ = topZ - nEastZ * stairRun;

    buildStairFlight(baseCols.plazaLight, {
      start: [startX, startZ],
      end: [topX, topZ],
      y0: plazaY,
      y1: terraceY,
      width: st.width,
      stepCount: 3,
      solidBase: true,
      baseY: plazaY - 0.35,
      cheekWidth: 0.44,
      cheekHeight: 0.14,
    });
  }

  // 3. 中央迎宾前庭「双帆破浪」大型主题雕塑（坐落于拱廊西侧前庭，z ≈ -3708，直面江面与观江挑台）
  const sculpBand = sampleBaishaBandX(-3708);
  const sculpCx = sculpBand.eastBandMinX + 12.2;
  const sculpCz = -3708.0;

  // 雕塑圆形双层石材水景基座 + 浅镜面水盘
  baseCols.plazaDark.pushCylinder(sculpCx, foundationY, sculpCz, 8.2, 8.0, plazaY + 0.52 - foundationY, 24);
  baseCols.plazaLight.pushCylinder(sculpCx, plazaY + 0.20, sculpCz, 7.6, 7.6, 0.36, 24);
  baseCols.water.pushCylinder(sculpCx, plazaY + 0.48, sculpCz, 6.8, 6.8, 0.10, 24);
  // 中心雕塑石岛
  baseCols.plazaLight.pushCylinder(sculpCx, plazaY + 0.18, sculpCz, 3.6, 3.3, 0.68, 18);

  // 主副两片迎风双曲白帆雕塑（高 15.8m + 10.8m，纯白雕塑曲面呼应白沙大桥白色扭曲反U主塔！）
  pushMonumentalVerticalSail(baseCols, {
    cx: sculpCx + 0.5,
    cz: sculpCz - 1.2,
    baseY: plazaY + 0.84,
    height: 15.8,
    chord: 7.4,
    belly: 2.15,
    yaw: Math.PI * 0.94,
    foundationY,
  });
  pushMonumentalVerticalSail(baseCols, {
    cx: sculpCx - 0.8,
    cz: sculpCz + 1.6,
    baseY: plazaY + 0.84,
    height: 10.8,
    chord: 5.5,
    belly: 1.55,
    yaw: Math.PI * 1.10,
    foundationY,
  });

  // 4. 广场内节奏感石材花池与木质镶嵌休憩长座（沿台基西缘和帆间庭院布置）
  const planterCoords = [
    [804.5, -3770.5, 6.5, 2.2, 0.18],
    [796.0, -3745.5, 6.8, 2.2, 0.16],
    [786.0, -3672.0, 6.8, 2.2, 0.22],
    [781.5, -3646.5, 6.5, 2.2, 0.22],
    [779.0, -3620.5, 6.2, 2.2, 0.20],
  ];
  for (const [px, pz, pw, pd, pyaw] of planterCoords) {
    baseCols.plazaLight.pushBox(px, terraceY + 0.26, pz, pw, 0.54, pd, pyaw);
    baseCols.plazaDark.pushBox(px, terraceY + 0.54, pz, pw + 0.14, 0.08, pd + 0.14, pyaw);
    // 两侧温润木饰坐凳面
    const tf = makeYawTransform(px, pz, pyaw);
    for (const side of [-1, 1]) {
      const bp = tf.pt(0, terraceY + 0.44, side * (pd * 0.5 + 0.22));
      addBench(baseGroup, bp[0], bp[1] + 0.045, bp[2], pyaw + (side < 0 ? Math.PI : 0), pw * 0.78, '树下木凳', {
        front: true,
      });
      baseCols.wood.pushBox(bp[0], bp[1], bp[2], pw * 0.78, 0.09, 0.42, pyaw);
    }
  }

  // 台基东侧防跌落极简护栏（沿南翼局部高差边缘）
  const eastRailPts = upperEast.slice(2, 10);
  buildRailingRun(baseCols.steel, eastRailPts, terraceY, {
    height: 0.95,
    bars: 3,
    postSpacing: 3.0,
    railRadius: 0.028,
    topRailRadius: 0.04,
    postRadius: 0.032,
  });

  addMeshWithEdges(
    baseGroup,
    baseCols.plazaLight.toGeometry(),
    materialLib.get('fqStoneLight'),
    materialLib,
    { name: 'SailTerracePlinthLight', edgeAngle: 24 }
  );
  addMeshWithEdges(
    baseGroup,
    baseCols.plazaWarm.toGeometry(),
    materialLib.get('fqStoneWarm'),
    materialLib,
    { name: 'SailPlazaPavingWarm', edgeAngle: 24, softEdges: true }
  );
  addMeshWithEdges(
    baseGroup,
    baseCols.plazaDark.toGeometry(),
    materialLib.get('fqStoneDark'),
    materialLib,
    { name: 'SailTerraceTrimAndCurbs', edgeAngle: 24 }
  );
  addMeshWithEdges(
    baseGroup,
    baseCols.membrane.toGeometry(),
    materialLib.get('bridgeTowerWhite'),
    materialLib,
    { name: 'HeroTwinSailSculpture', edgeAngle: 26 }
  );
  addMeshWithEdges(
    baseGroup,
    baseCols.ribs.toGeometry(),
    materialLib.get('bridgeTowerWhite'),
    materialLib,
    { name: 'HeroSailMasts', edgeAngle: 28, softEdges: true }
  );
  addMeshWithEdges(
    baseGroup,
    baseCols.steel.toGeometry(),
    materialLib.get('fqMetalDark'),
    materialLib,
    { name: 'HeroSailCablesAndRails', edgeAngle: 30, softEdges: true }
  );
  addMeshWithEdges(
    baseGroup,
    baseCols.stone.toGeometry(),
    materialLib.get('fqStoneLight'),
    materialLib,
    { name: 'HeroSailAnchorPlinths', edgeAngle: 24 }
  );
  addMeshWithEdges(
    baseGroup,
    baseCols.wood.toGeometry(),
    materialLib.get('fqWood'),
    materialLib,
    { name: 'PlazaTimberBenchStrips', edgeAngle: 26, softEdges: true, isThinBarrier: true }
  );
  addMeshWithEdges(
    baseGroup,
    baseCols.water.toGeometry(),
    materialLib.get('cbdPlazaWater'),
    materialLib,
    { name: 'CentralSailReflectingPool', edges: false, castShadow: false }
  );

  modGroup.add(baseGroup);
  return modGroup;
}
