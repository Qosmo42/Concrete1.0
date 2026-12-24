import { addLocalBench } from '../../RestSpots.js';
import * as THREE from 'three';
import {
  createAnimeToonMaterial,
  createAnimeGlassMaterial,
} from '../../../engine/ClayToonMaterials.js';
import {
  getOrCreateCached,
  mergeWithVertexColors,
  safeDisposeInstance,
  measureAsset,
} from '../../../player/ProceduralAssetUtils.js';
import {
  getGxustSignageAtlasTexture,
  getGxustFlagTexture,
  getGxustPoolTileTexture,
  getKejiaoRoofSignTexture,
} from './GxustTextures.js';
import {
  GXUST_PLINTH_MAX_X,
  clamp,
  sampleGroundY,
  localToWorldXZ,
  createLocalCollector,
  makeAtlasQuad,
  buildGxustWestGate,
  buildGxustWestFlagPlaza,
  buildLumingLakeLandmarks,
  buildGxustAthleticsAndCourts,
  buildGxustSouthGateAndZongyuanPlaza,
  buildGxustPerimeterWall,
  buildGxustInstancedTrees,
} from './GxustCampusPropsAndSports.js';
import {
  CAMPUS_PALETTES,
  emitGalleryTeachingBlock,
  emitDormitoryBlock,
  emitCampusHallOrLab,
} from '../SchoolBuildingKit.js';

/**
 * 广西科技大学（文昌校区）1:1 实景精雕校园主构建器
 * （src/map/schools/gxust/GxustWenchangCampus.js）
 *
 * 严格对照 docs/references/schools/gxust-wenchang/arcgis-gxust-wenchang.jpg、
 * arcgis-gxust-grid.png、GXUST_SURVEY.md 与 15 张官网实拍照片 1:1 精雕复刻：
 * - 东环大道西大门（非对称纯白波浪浮雕双墩 + 古铜棕底鎏金竖匾 + 暖褐毛石翼墙 + 棕榈树）
 * - 西门升旗广场 + 双赤砂岩校训景石 + 第一/第二教学楼（深蓝反光幕墙 + 西端白色格栅笼 + 互动正门 + 开放天台）
 * - 鹿鸣湖 + 单孔坦拱宗元桥 + 双折扇伞亭鹿鸣亭
 * - 文昌校区图书馆（28.5m 挑空门廊白塔 + 三角窗山花 + 西北角天蓝弧形悬挑体 + 南侧粉红花岗岩大台阶与黑玻璃门厅）
 * - 北岸鲑鱼红/白行政楼群（#9959 屋顶方亭）+ 湖东橙红陶砖艺术综合楼 + 蓝顶活动馆
 * - 400m 红陶土跑道与条纹草坪田径场 + 10 片绿红篮球场 + 栗园山麓林带
 * - 文昌校区体育馆（暖沙米黄基座 + 斜切角大玻璃窗 + 4.2m 银白镂空钢桁架大挑檐 + 天蓝弧拱顶）
 * - 第三教学楼（暖沙米黄双翼 + 巨型两层半圆大拱门 + 墨绿琉璃瓦饰檐）
 * - 文昌路南大门（正对万象城，46m 宏伟大学门区+双 10.5m 直通车道）+ 宗元广场双镜面水池 + 金褐校训石 + 8m 1:1 精雕「柳宗元雕像」与白石铭牌
 * - 完整 266m 对称科教中心大楼（12 层镂空中庭主塔 + 发光校名顶牌 + 互动正门 + 40m 观景天台 + 东西四翼花架附楼）
 * - 宗元后广场星形圆盘（白色张拉帆棚）+ 第四教学楼（#14042 青蓝弧形玻璃主鼓筒 + 4 环钢构尖顶）
 * - 全校其余近 60 栋实测教学/实训/东区学院/宿舍建筑群（完整覆盖 X = 2384..3586，100% 对齐东扩正射卫星图）
 * - 0 盏动态实时光源，全校仅 21 常驻可见网格（<= 28 预算），支持距离分级裁剪与双广播脉冲/红旗飘动动画。
 */

const PROTO_CACHE = new Map();
const MAT_CACHE = new Map();

function getGxustGeos() {
  return getOrCreateCached(PROTO_CACHE, 'gxustHeroGeos', () => {
    const box = new THREE.BoxGeometry(1, 1, 1);
    const cyl8 = new THREE.CylinderGeometry(1, 1, 1, 8, 1, false);
    const cyl12 = new THREE.CylinderGeometry(1, 1, 1, 12, 1, false);
    const taperedPole = new THREE.CylinderGeometry(0.42, 1.0, 1.0, 8, 1, false);
    const coneHorn = new THREE.CylinderGeometry(1.0, 0.24, 1.0, 8, 1, false);
    const sphere = new THREE.SphereGeometry(0.5, 8, 6);
    const torus = new THREE.TorusGeometry(1.0, 0.14, 6, 16);
    torus.rotateX(Math.PI * 0.5);

    // 多棱雕塑巨石原型（供赤砂岩双校训石与宗元广场金褐大奇石使用）
    const boulder = new THREE.BoxGeometry(1, 1, 1, 3, 3, 2);
    const bPos = boulder.attributes.position;
    for (let i = 0; i < bPos.count; i++) {
      let vx = bPos.getX(i);
      let vy = bPos.getY(i);
      let vz = bPos.getZ(i);
      const topT = clamp(vy + 0.5, 0, 1);
      vx *= 1.0 - topT * 0.22 + Math.sin(vy * 3.1 + vx * 2.6) * 0.07;
      vz *= 1.0 - topT * 0.20;
      if (vy > 0.35) vy += Math.sin(vx * 3.5 + 0.4) * 0.12 - Math.abs(vx) * 0.14;
      if (vz < 0) vz -= 0.08 * (1 - Math.abs(vx)) + Math.cos(vy * 4.0 + vx * 2.8) * 0.05;
      else if (vz > 0.25) vz = Math.min(vz, 0.42 - topT * 0.08);
      bPos.setXYZ(i, vx, vy, vz);
    }
    boulder.computeVertexNormals();

    // 立体波浪国旗原型
    const flagGeo = new THREE.BoxGeometry(2.35, 1.54, 0.045, 6, 3, 1);
    const fPos = flagGeo.attributes.position;
    for (let i = 0; i < fPos.count; i++) {
      const x = fPos.getX(i) + 1.175;
      const y = fPos.getY(i);
      const z = fPos.getZ(i);
      const u = x / 2.35;
      const wave = Math.sin(u * Math.PI * 2.2) * 0.12 * u + Math.sin(u * Math.PI * 1.1 + y * 0.8) * 0.04 * u;
      fPos.setXYZ(i, x, y, z + wave);
    }
    flagGeo.computeVertexNormals();

    // 双坡屋顶三棱柱（屋脊沿 X）
    const pShape = new THREE.Shape();
    pShape.moveTo(-0.5, 0);
    pShape.lineTo(0.5, 0);
    pShape.lineTo(0, 1);
    pShape.closePath();
    const gable = new THREE.ExtrudeGeometry(pShape, { depth: 1, bevelEnabled: false, steps: 1 });
    gable.translate(0, 0, -0.5);
    gable.rotateY(Math.PI * 0.5);
    gable.computeVertexNormals();

    return { box, cyl8, cyl12, taperedPole, coneHorn, sphere, torus, boulder, flagGeo, gable };
  });
}

function getGxustMaterials() {
  return getOrCreateCached(MAT_CACHE, 'gxustHeroMats', () => {
    const solidMat = createAnimeToonMaterial(0xffffff, {
      gradient: 'brightSakura',
      shadowLift: new THREE.Color(0.22, 0.21, 0.18),
      indirectShadowTint: new THREE.Color(1.02, 1.00, 0.96),
      emissive: 0x302c24,
      emissiveIntensity: 0.14,
      specStrength: 0.14,
      specThreshold: 0.90,
      rimStrength: 0.24,
      clayColor: 0xeeeae2,
    });
    solidMat.vertexColors = true;
    solidMat.name = 'GxustSolidArchVC';

    const walkableMat = createAnimeToonMaterial(0xffffff, {
      specStrength: 0.05,
      rimStrength: 0.10,
      clayColor: 0xe6e0d5,
    });
    walkableMat.vertexColors = true;
    walkableMat.name = 'GxustWalkableVC';

    const glassMat = createAnimeGlassMaterial({
      color: 0x3b7ca8,
      opacity: 0.62,
      roughness: 0.08,
      metalness: 0.22,
      envMapIntensity: 1.85,
      side: THREE.DoubleSide,
      clayColor: 0xc2d4de,
      clayOpacity: 0.42,
    });
    glassMat.vertexColors = true;
    glassMat.name = 'GxustCurtainGlassVC';

    const glowMat = new THREE.MeshStandardMaterial({
      color: 0xffe4a8,
      emissive: new THREE.Color(0xffcc68),
      emissiveIntensity: 0.45,
      roughness: 0.28,
      metalness: 0.05,
    });
    glowMat.vertexColors = true;
    glowMat.name = 'GxustNightGlowVC';
    glowMat.userData.skipAnimeOutline = true;

    const signTex = getGxustSignageAtlasTexture();
    const signMat = new THREE.MeshStandardMaterial({
      map: signTex,
      emissive: new THREE.Color(0xffe9bf),
      emissiveMap: signTex,
      emissiveIntensity: 0.08,
      roughness: 0.50,
      metalness: 0.08,
    });
    signMat.name = 'GxustSignageAtlasMat';

    const kejiaoRoofTex = getKejiaoRoofSignTexture();
    const kejiaoRoofSignMat = new THREE.MeshStandardMaterial({
      map: kejiaoRoofTex,
      emissive: new THREE.Color(0x66b8ff),
      emissiveMap: kejiaoRoofTex,
      emissiveIntensity: 0.14,
      alphaTest: 0.30,
      transparent: false,
      side: THREE.DoubleSide,
      roughness: 0.38,
      metalness: 0.08,
    });
    kejiaoRoofSignMat.name = 'GxustKejiaoRoofSignMat';
    kejiaoRoofSignMat.userData.skipAnimeOutline = true;

    const poolMat = createAnimeToonMaterial(0xffffff, {
      map: getGxustPoolTileTexture(),
      specStrength: 0.45,
      specThreshold: 0.85,
      rimStrength: 0.15,
      clayColor: 0xc8d8e0,
    });
    poolMat.name = 'GxustReflectingPoolMat';

    const flagMat = createAnimeToonMaterial(0xffffff, {
      map: getGxustFlagTexture(),
      emissive: 0x3b0b08,
      emissiveIntensity: 0.12,
      rimStrength: 0.28,
      clayColor: 0xd6cbc2,
    });
    flagMat.name = 'GxustFlagMat';

    const paPulseMat = new THREE.MeshBasicMaterial({
      color: 0xccf73a,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    paPulseMat.name = 'GxustPaPulseRingMat';
    paPulseMat.userData.skipAnimeOutline = true;

    const treeTrunkMat = createAnimeToonMaterial(0x7c6248, { rimStrength: 0.12, clayColor: 0xc5bdb0 });
    const foliageGreenMat = createAnimeToonMaterial(0x3f8f46, { rimStrength: 0.25, clayColor: 0xd2d8cc });
    const foliageGinkgoMat = createAnimeToonMaterial(0xdca834, { rimStrength: 0.30, clayColor: 0xe4dfd2 });
    const foliagePalmMat = createAnimeToonMaterial(0x469842, { rimStrength: 0.24, clayColor: 0xd0d6cb });

    return {
      solidMat,
      walkableMat,
      glassMat,
      glowMat,
      signMat,
      kejiaoRoofSignMat,
      poolMat,
      flagMat,
      paPulseMat,
      treeTrunkMat,
      foliageGreenMat,
      foliageGinkgoMat,
      foliagePalmMat,
    };
  });
}

/* ============================================================================
 * 1. Zone 4 — 文昌校区图书馆（1:1 复刻照片 07 & 08: 白塔 + 天蓝悬挑 + 粉红大台阶）
 * ============================================================================ */

function buildGxustLibrary(mapCtx, geos, buckets) {
  // 整体坐落鹿鸣湖东岸 (2830, -2296), rotY = 0.088（局部 -X 朝西望鹿鸣湖与西大门，局部 +Z 朝南大台阶主入口）
  const cx = 2830.0;
  const cz = -2296.0;
  const rotY = 0.088;
  const baseY = sampleGroundY(mapCtx, cx, cz, -2.20);

  const colSil = createLocalCollector(cx, baseY, cz, rotY);
  const colBody = createLocalCollector(cx, baseY, cz, rotY);
  const colWalk = createLocalCollector(cx, baseY, cz, rotY);
  const colGlass = createLocalCollector(cx, baseY, cz, rotY);
  const colGlow = createLocalCollector(cx, baseY, cz, rotY);
  const colSign = createLocalCollector(cx, baseY, cz, rotY);

  const WHITE_TILE = 0xf2f4f6;
  const WHITE_TRIM = 0xe4e8ed;
  const SKY_BLUE = 0x7eaec9;
  const DARK_GLASS = 0x1a2c3e;
  const PINK_GRANITE = 0xb8745e;
  const PINK_RISER = 0xa3634e;
  const STEEL = 0xc5ced8;

  // -------------------------------------------------------------------------
  // A. 西立面标志性 28.5m 挑空门廊白塔（照片 07 核心地标，纳入 silhouette 远景可见！）
  // -------------------------------------------------------------------------
  const twX = -38.5;
  const twZ = 2.0;
  const twW = 14.5;
  const twD = 16.5;
  const twH = 28.5;
  const pilH = 7.4;

  // 底部两层 7.4m 挑空四方白柱门廊 + 退后天蓝色釉面底墙
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      colSil.groundedBox(geos, WHITE_TILE, twX + sx * (twW * 0.5 - 0.9), 0, twZ + sz * (twD * 0.5 - 0.9), 1.65, pilH, 1.65, 0.70);
    }
  }
  colSil.groundedBox(geos, SKY_BLUE, twX + 2.2, 0, twZ, twW - 4.4, pilH, twD - 3.6, 0.70);
  // 二三层之间标志性天蓝色釉面横腰带（y = 7.4..10.2m）
  colSil.box(geos, SKY_BLUE, twX, 8.8, twZ, twW - 0.2, 2.8, twD - 0.2);
  // 白塔主体（y = 10.2..28.5m）+ 两侧收边白框架
  colSil.box(geos, WHITE_TILE, twX, 10.2 + (twH - 10.2) * 0.5, twZ, twW, twH - 10.2, twD);
  // 西立面中央微凹框与上部标志性「三角形山花采光窗」
  const westFaceX = twX - twW * 0.5;
  colSil.box(geos, WHITE_TRIM, westFaceX - 0.18, 17.5, twZ - twD * 0.38, 0.36, 17.5, 2.2);
  colSil.box(geos, WHITE_TRIM, westFaceX - 0.18, 17.5, twZ + twD * 0.38, 0.36, 17.5, 2.2);
  colSil.box(geos, WHITE_TRIM, westFaceX - 0.18, 27.6, twZ, 0.36, 1.8, twD + 0.2);
  // 顶部经典「正三角 ▲」山花窗楣 + 方形天蓝窗框（严格对照照片 07 塔顶正三角！）
  colGlass.box(geos, 0x89bad6, westFaceX - 0.10, 23.6, twZ, 0.20, 2.2, 5.2);
  colSil.box(geos, WHITE_TILE, westFaceX - 0.22, 24.85, twZ, 0.40, 0.34, 5.8);
  // 向上尖顶三角形山花两斜边（-Z 端在 twZ-1.35 处随 +Z 向中心升高 -> rx = -0.68；+Z 端随 -Z 向中心升高 -> rx = +0.68）
  colSil.box(geos, WHITE_TILE, westFaceX - 0.26, 26.05, twZ - 1.38, 0.46, 0.38, 3.6, -0.68, 0, 0);
  colSil.box(geos, WHITE_TILE, westFaceX - 0.26, 26.05, twZ + 1.38, 0.46, 0.38, 3.6, 0.68, 0, 0);
  // 尖顶三角形内凹天蓝三角采光心
  colGlass.box(geos, 0x6ea6c9, westFaceX - 0.10, 25.55, twZ, 0.18, 1.15, 2.2);
  // 西立面竖排金字「圖 書 館」（面向正西 -X，从西大门笔直可见！）
  const libWestQuad = makeAtlasQuad(2.6, 10.8, 'libWestVert', false);
  libWestQuad.rotateY(-Math.PI * 0.5);
  colSign.add(libWestQuad, 0xffffff, westFaceX - 0.12, 16.5, twZ, 1, 1, 1, 0, 0, 0, true);
  // 塔顶避雷针高杆 + 夜间微红航标珠
  colSil.cyl(geos, 0xcad2da, twX, twH, twZ, 0.08, 5.2);
  colGlow.sphere(geos, 0xff5a4e, twX, twH + 5.25, twZ, 0.26);

  // 白塔南北两侧深蓝条形窗带
  for (let fl = 0; fl < 4; fl++) {
    const wy = 12.2 + fl * 3.4;
    colGlass.box(geos, 0x2a5c84, twX, wy, twZ + twD * 0.5 + 0.08, twW - 2.6, 1.55, 0.16);
    colGlass.box(geos, 0x2a5c84, twX, wy, twZ - twD * 0.5 - 0.08, twW - 2.6, 1.55, 0.16);
  }

  // 西北角标志性「天蓝色圆弧底悬挑观景舱」（严格对照照片 07：从白塔北侧外挑伸出西立面！）
  const cantX = twX - 4.2;
  const cantZ = twZ - twD * 0.5 - 3.6;
  colBody.box(geos, SKY_BLUE, cantX, 10.6, cantZ, 7.6, 3.4, 6.4);
  colBody.cyl(geos, 0x6b9db8, cantX, 8.9, cantZ, 3.15, 7.5, true, 0, 0, Math.PI * 0.5);
  colGlass.box(geos, DARK_GLASS, cantX - 3.85, 10.8, cantZ, 0.16, 1.35, 3.8);
  colBody.box(geos, WHITE_TILE, cantX - 3.88, 12.35, cantZ, 0.24, 0.24, 6.5);

  // -------------------------------------------------------------------------
  // B. 图书馆东侧与北侧阶梯式纯白阅览主楼群（#10219 + #10177 东翼）
  // -------------------------------------------------------------------------
  // 北主阅览翼（长 86m × 深 26m × 高 22.5m）
  colBody.groundedBox(geos, WHITE_TILE, 4.0, 0, -14.0, 84.0, 22.5, 25.5, 0.70);
  colBody.box(geos, WHITE_TRIM, 4.0, 22.8, -14.0, 84.8, 0.75, 26.2);
  // 北主阅览翼西立面（紧邻白塔北侧）分层深蓝条形窗带 + 白色竖框（消除空白平板！）
  for (let fl = 0; fl < 5; fl++) {
    const wy = 4.6 + fl * 3.55;
    colGlass.box(geos, 0x2f5370, -38.08, wy, -16.5, 0.16, 1.65, 17.5);
    colBody.box(geos, WHITE_TRIM, -38.14, wy - 0.92, -16.5, 0.22, 0.22, 18.2);
    for (const wz of [-22.5, -18.5, -14.5, -10.5]) {
      colBody.box(geos, WHITE_TILE, -38.14, wy, wz, 0.18, 1.72, 0.26);
    }
  }
  // 中南阅览主楼（长 66m × 深 26m × 高 18.8m，顶层退台）
  colBody.groundedBox(geos, WHITE_TILE, 4.0, 0, 12.0, 66.0, 18.8, 25.0, 0.70);
  colBody.box(geos, WHITE_TILE, 2.0, 20.8, 8.0, 48.0, 4.2, 16.0);
  colBody.box(geos, WHITE_TRIM, 4.0, 19.0, 12.0, 66.8, 0.55, 25.8);
  // 东端高体量楼梯书库翼
  colBody.groundedBox(geos, WHITE_TILE, 36.0, 0, 8.0, 16.0, 23.8, 30.0, 0.70);

  // 南/北立面规整方窗阵列（照片 08 洁白墙面嵌灰蓝方窗）
  for (let i = -3; i <= 3; i++) {
    const wx = 2.0 + i * 8.2;
    colGlass.box(geos, 0x36526b, wx, 13.8, 24.58, 2.8, 3.2, 0.16);
    colGlass.box(geos, 0x36526b, wx, 13.8, -26.82, 4.8, 2.8, 0.16);
    colGlass.box(geos, 0x36526b, wx, 8.2, -26.82, 4.8, 2.8, 0.16);
    colGlass.box(geos, 0x36526b, wx, 18.8, -26.82, 4.8, 2.4, 0.16);
  }

  // -------------------------------------------------------------------------
  // C. 南侧主入口：三段式粉红花岗岩大台阶 + 深蓝黑玻璃幕墙大厅（照片 08！）
  // -------------------------------------------------------------------------
  const entX = 1.0;
  const facadeZ = 24.6;
  const stairW = 28.0;
  const stairSteps = 10;
  const stairTopY = 3.8;
  const stairDepth = 10.2;

  // 台顶开阔平台（walkable）
  colWalk.groundedBox(geos, PINK_GRANITE, entX, 0, facadeZ + 2.4, stairW + 4.0, stairTopY, 4.8, 0.65);
  // 10 级三段式粉红花岗岩宽大阶梯（每级高 0.38m / 深 1.02m，walkable！）
  for (let s = 0; s < stairSteps; s++) {
    const h = stairTopY * (1 - s / stairSteps);
    const sz = facadeZ + 4.8 + (s + 0.5) * (stairDepth / stairSteps);
    colWalk.groundedBox(geos, s % 2 === 0 ? PINK_GRANITE : PINK_RISER, entX, 0, sz, stairW, h, stairDepth / stairSteps + 0.08, 0.55);
  }
  // 4 道银色不锈钢台阶扶手（将大台阶分成照片 08 的三大宽道！）
  const railXs = [entX - 13.6, entX - 4.6, entX + 4.6, entX + 13.6];
  const slopeAng = Math.atan2(stairTopY, stairDepth);
  const railLen = Math.hypot(stairTopY, stairDepth);
  for (const rx of railXs) {
    colBody.box(geos, STEEL, rx, stairTopY * 0.5 + 0.92, facadeZ + 4.8 + stairDepth * 0.5, 0.08, 0.08, railLen, slopeAng, 0, 0);
    for (const frac of [0.1, 0.5, 0.9]) {
      const py = stairTopY * (1 - frac);
      const pz = facadeZ + 4.8 + stairDepth * frac;
      colBody.box(geos, STEEL, rx, py + 0.46, pz, 0.07, 0.92, 0.07);
    }
  }
  // 阶梯两侧白色阶梯花池与绿植球（照片 08 左右边缘）
  for (const side of [-1, 1]) {
    for (let k = 0; k < 4; k++) {
      const fy = stairTopY * (1 - k * 0.24);
      const fz = facadeZ + 5.6 + k * 2.4;
      const fx = entX + side * (stairW * 0.5 + 1.15);
      colBody.groundedBox(geos, WHITE_TILE, fx, 0, fz, 1.9, fy + 0.45, 2.2, 0.55);
      colBody.sphere(geos, 0x3b7c3e, fx, fy + 0.78, fz, 1.05);
    }
  }

  // 台顶通长深蓝黑镜面玻璃幕墙门厅（照片 08）
  const lobbyW = 31.0;
  const lobbyH = 5.8;
  colBody.box(geos, DARK_GLASS, entX, stairTopY + lobbyH * 0.5, facadeZ + 0.35, lobbyW, lobbyH, 0.65);
  colGlass.box(geos, 0x203b58, entX, stairTopY + lobbyH * 0.5, facadeZ + 0.72, lobbyW - 0.6, lobbyH - 0.4, 0.14);
  // 竖向黑金属玻璃幕墙分格
  for (let i = -5; i <= 5; i++) {
    colBody.box(geos, 0x101822, entX + i * 2.9, stairTopY + lobbyH * 0.5, facadeZ + 0.78, 0.10, lobbyH, 0.10);
  }
  // 中央大门银灰金属格栅雨棚 + 室内迎宾暖光条
  colBody.box(geos, 0x525d6b, entX, stairTopY + 3.65, facadeZ + 2.35, 11.2, 0.26, 3.4);
  colGlow.box(geos, 0xffd98a, entX, stairTopY + 3.48, facadeZ + 1.45, 9.6, 0.10, 0.24);
  // 左上角醒目「[校徽] 廣西科技大學圖書館」门头牌（照片 08 左上）
  const libSouthQuad = makeAtlasQuad(10.6, 2.15, 'libSouthSign', false);
  colSign.add(libSouthQuad, 0xffffff, entX - 9.2, stairTopY + lobbyH - 1.25, facadeZ + 0.86, 1, 1, 1, 0, 0, 0, true);

  buckets.silhouetteSolid.push(...colSil.entries);
  buckets.heroNorth.push(...colBody.entries);
  buckets.walkable.push(...colWalk.entries);
  buckets.glass.push(...colGlass.entries);
  buckets.glow.push(...colGlow.entries);
  buckets.signage.push(...colSign.entries);
}

/* ============================================================================
 * 2. Zone 2 — 第一教学楼（#10205/#10204）与第二教学楼（#10206 深蓝反光幕墙+西端白格栅笼，照片 09）
 * ============================================================================ */

function buildGxustTeaching1And2(mapCtx, geos, buckets) {
  const WHITE = 0xf2eee5;
  const WHITE_FRAME = 0xfaf8f2;
  const GREY_BAND = 0xd6d1c6;
  const PLINTH = 0xc9c2b5;
  const DARK_SHADOW = 0x263a4e;
  const DARK_METAL = 0x303c4a;
  const SAPPHIRE = 0x21537c;
  const ACCENT_BLUE = 0x2f5f8a;

  // 通用现代蓝玻白框外廊教学楼（深度 3D 复刻照片 09：真内退廊道阴影 + 立体窗框分格 + 雨棚 + 四面女儿墙）
  const emitBlueGlassAcademic = (targetBucket, cx, cz, w, d, h, rotY, opts = {}) => {
    const gy = sampleGroundY(mapCtx, cx, cz, -1.5);
    const col = createLocalCollector(cx, gy, cz, rotY);
    const colG = createLocalCollector(cx, gy, cz, rotY);
    const floors = 6;
    const floorH = h / floors; // ~3.5m
    const recess = 1.18; // 南北外廊/窗套真实 3D 内退深度
    const endWallT = 2.0;

    // 1) 落地花岗岩台基 + 内退主核心墙体 + 东西两端实心白框山墙墩
    col.groundedBox(geos, PLINTH, 0, 0, 0, w + 0.5, 0.56, d + 0.5, 0.90);
    col.groundedBox(geos, DARK_SHADOW, 0, 0.52, 0, w - endWallT * 2 + 0.2, h - 0.52, d - recess * 2, 0.40);
    for (const sx of [-1, 1]) {
      col.groundedBox(geos, WHITE, sx * (w * 0.5 - endWallT * 0.5), 0.52, 0, endWallT, h - 0.52, d, 0.40);
      col.box(geos, WHITE_FRAME, sx * (w * 0.5 - endWallT * 0.5), h + 0.48, 0, endWallT + 0.16, 0.96, d + 0.24);
    }

    // 2) 凹陷屋顶板 + 四面立体女儿墙 + 顶层退台楼梯间顶屋与机房百叶
    const parH = 0.96;
    const parT = 0.38;
    col.box(geos, GREY_BAND, 0, h - 0.14, 0, w - 0.6, 0.28, d - 0.6);
    col.box(geos, WHITE_FRAME, 0, h + parH * 0.5, d * 0.5 - parT * 0.5, w + 0.36, parH, parT);
    col.box(geos, WHITE_FRAME, 0, h + parH * 0.5, -d * 0.5 + parT * 0.5, w + 0.36, parH, parT);
    col.box(geos, WHITE_FRAME, -w * 0.5 + parT * 0.5, h + parH * 0.5, 0, parT, parH, d - parT * 2);
    col.box(geos, WHITE_FRAME, w * 0.5 - parT * 0.5, h + parH * 0.5, 0, parT, parH, d - parT * 2);
    col.box(geos, ACCENT_BLUE, 0, h + parH + 0.08, d * 0.5 - parT * 0.5, w + 0.52, 0.16, parT + 0.14);
    col.box(geos, ACCENT_BLUE, 0, h + parH + 0.08, -d * 0.5 + parT * 0.5, w + 0.52, 0.16, parT + 0.14);

    if (opts.withPenthouse !== false) {
      col.box(geos, WHITE, 0, h + 1.45, 0, w * 0.54, 2.3, d * 0.46);
      col.box(geos, WHITE_FRAME, 0, h + 2.72, 0, w * 0.54 + 0.6, 0.28, d * 0.46 + 0.6);
      col.box(geos, DARK_METAL, 0, h + 1.55, d * 0.23 + 0.06, w * 0.36, 0.9, 0.14);
      col.box(geos, DARK_METAL, 0, h + 1.55, -d * 0.23 - 0.06, w * 0.36, 0.9, 0.14);
    }

    // 3) 南北长立面：深凹阴影外廊挑板 + 实心栏板 + 深金属扶手 + 宝石蓝幕墙 + 3D 白色结构列柱与深色细窗挺
    const innerSpanW = w - endWallT * 2;
    const finCount = clamp(Math.round(innerSpanW / 5.4), 5, 14);
    for (const side of [-1, 1]) {
      const edgeZ = side * (d * 0.5);
      const galMidZ = edgeZ - side * (recess * 0.5);
      const glassZ = edgeZ - side * (recess - 0.10);

      // 内退深宝石蓝反光幕墙（2~6 层与底层门廊分开，清晰层次）
      colG.box(geos, SAPPHIRE, 0, floorH + (h - floorH - 0.5) * 0.5, glassZ, innerSpanW - 0.4, h - floorH - 0.6, 0.14);
      colG.box(geos, 0x203a52, 0, 0.52 + (floorH - 0.8) * 0.5, glassZ, innerSpanW - 1.2, floorH - 0.9, 0.14);

      // 逐层外挑白色廊板 + 0.82m 白色矮栏板 + 深色金属上扶手 + 窗中横挺
      for (let fl = 1; fl < floors; fl++) {
        const fy = fl * floorH;
        col.box(geos, WHITE_FRAME, 0, fy + 0.12, galMidZ, innerSpanW + 0.2, 0.26, recess + 0.18);
        col.box(geos, WHITE, 0, fy + 0.66, edgeZ - side * 0.12, innerSpanW + 0.12, 0.82, 0.22);
        col.box(geos, DARK_METAL, 0, fy + 1.18, edgeZ - side * 0.10, innerSpanW + 0.16, 0.07, 0.08);
        // 幕墙深色水平中横挺
        col.box(geos, DARK_METAL, 0, fy + floorH * 0.68, glassZ + side * 0.07, innerSpanW - 0.4, 0.09, 0.12);
      }
      // 顶层外廊封顶檐板
      col.box(geos, WHITE_FRAME, 0, h - 0.14, galMidZ, w + 0.28, 0.28, recess + 0.24);

      // 通高粗壮白色结构柱 + 柱间深色窗挺
      for (let i = 0; i <= finCount; i++) {
        const fx = -innerSpanW * 0.5 + (i / finCount) * innerSpanW;
        col.groundedBox(geos, WHITE_FRAME, fx, 0.52, edgeZ - side * 0.20, 0.40, h - 0.56, 0.46, 0.35);
        if (i < finCount) {
          const midX = fx + (innerSpanW / finCount) * 0.5;
          col.box(geos, DARK_METAL, midX, floorH + (h - floorH) * 0.5, glassZ + side * 0.07, 0.11, h - floorH - 0.4, 0.14);
        }
      }
    }

    // 4) 东西山墙精雕（西大门正视第一眼即见西山墙！立体窗框 + 水平遮阳挑眉 + 竖向楼梯间玻璃槽）
    for (const side of [-1, 1]) {
      const fx = side * (w * 0.5);
      const winSpanD = d * 0.52;
      // 左右两条通高白框竖肋夹出山墙立体采光井
      for (const sz of [-winSpanD * 0.5 - 0.22, winSpanD * 0.5 + 0.22]) {
        col.groundedBox(geos, WHITE_FRAME, fx + side * 0.14, 0.52, sz, 0.32, h - 0.52, 0.38, 0.35);
      }
      // 竖向窗中深色立挺
      col.box(geos, DARK_METAL, fx + side * 0.12, floorH + (h - floorH) * 0.5, 0, 0.18, h - floorH - 1.2, 0.14);
      for (let fl = 1; fl < floors; fl++) {
        const wy = fl * floorH + floorH * 0.52;
        colG.box(geos, SAPPHIRE, fx + side * 0.06, wy, 0, 0.14, 1.85, winSpanD);
        // 立体水平遮阳挑眉与窗台板
        col.box(geos, WHITE_FRAME, fx + side * 0.24, wy + 1.02, 0, 0.52, 0.18, winSpanD + 0.72);
        col.box(geos, ACCENT_BLUE, fx + side * 0.18, wy - 1.00, 0, 0.34, 0.16, winSpanD + 0.52);
      }
    }

    // 5) 可选底层悬挑迎宾雨棚与花岗岩台阶（第一教学楼朝南望升旗广场！）
    if (opts.canopySide) {
      const cs = opts.canopySide;
      const fz = cs * (d * 0.5);
      const cW = clamp(w * 0.28, 6.8, 9.6);
      const cD = 3.1;
      const cH = 4.05;
      col.groundedBox(geos, 0xe2dcd0, 0, 0, fz + cs * 0.95, cW + 1.0, 0.34, 1.9, 0.65);
      col.box(geos, 0xf2ede3, 0, 0.44, fz + cs * 0.52, cW + 0.3, 0.18, 1.05);
      col.box(geos, WHITE_FRAME, 0, cH, fz + cs * (cD * 0.5), cW + 0.6, 0.38, cD);
      col.box(geos, ACCENT_BLUE, 0, cH + 0.24, fz + cs * (cD - 0.14), cW + 0.8, 0.18, 0.26);
      for (const px of [-cW * 0.40, cW * 0.40]) {
        col.groundedBox(geos, WHITE_FRAME, px, 0.34, fz + cs * (cD - 0.38), 0.40, cH - 0.36, 0.40, 0.55);
      }
      colG.box(geos, 0x1d476c, 0, 1.95, fz - cs * 0.15, cW * 0.58, 2.75, 0.16);
    }

    // 6) 第二教学楼西端标志性「5层白色立体钢格栅遮阳笼」（照片 09 最右侧一眼认出！）
    if (opts.westLouverCage) {
      const cxEnd = -w * 0.5 - 1.65;
      for (const sz of [-d * 0.36, 0, d * 0.36]) {
        col.groundedBox(geos, WHITE_FRAME, cxEnd - 1.1, 0, sz, 0.38, 17.6, 0.38, 0.70);
      }
      for (let y = 3.2; y <= 17.6; y += 1.6) {
        col.box(geos, WHITE_FRAME, cxEnd, y, d * 0.36, 2.8, 0.22, 0.22);
        col.box(geos, WHITE_FRAME, cxEnd, y, -d * 0.36, 2.8, 0.22, 0.22);
        col.box(geos, WHITE_FRAME, cxEnd - 1.1, y, 0, 0.22, 0.22, d * 0.72);
      }
      // 格栅笼顶冠框
      col.box(geos, ACCENT_BLUE, cxEnd, 17.85, 0, 3.0, 0.26, d * 0.76);
    }

    targetBucket.push(...col.entries);
    buckets.glass.push(...colG.entries);
  };

  // 第一教学楼西段 (#10205) + 东段 (#10204) + 玻璃连廊（东西双翼面向升旗广场设迎宾挑檐雨棚）
  emitBlueGlassAcademic(buckets.heroNorth, 2501.2, -2340.0, 31.2, 27.0, 21.0, 0.095, {
    canopySide: 1,
  });
  emitBlueGlassAcademic(buckets.heroNorth, 2559.0, -2346.6, 36.5, 25.1, 21.0, 0.095, {
    canopySide: 1,
  });
  // 空中玻璃连廊（立体白框上下梁 + 宝石蓝通长玻璃 + 竖向金属分格挺）
  const linkGy = sampleGroundY(mapCtx, 2530.0, -2343.3, -1.95);
  const linkCol = createLocalCollector(2530.0, linkGy, -2343.3, 0.095);
  const linkGlass = createLocalCollector(2530.0, linkGy, -2343.3, 0.095);
  linkCol.box(geos, WHITE_FRAME, 0, 6.2, 0, 24.4, 0.72, 8.8);
  linkCol.box(geos, WHITE_FRAME, 0, 17.6, 0, 24.4, 0.78, 8.8);
  linkCol.box(geos, ACCENT_BLUE, 0, 18.12, 0, 24.6, 0.24, 9.0);
  for (const ly of [9.9, 13.7]) {
    linkCol.box(geos, WHITE_FRAME, 0, ly, 0, 24.2, 0.42, 8.6);
  }
  linkCol.box(geos, DARK_SHADOW, 0, 11.9, 0, 23.6, 10.6, 6.8);
  linkGlass.box(geos, SAPPHIRE, 0, 11.9, 4.18, 23.4, 10.6, 0.16);
  linkGlass.box(geos, SAPPHIRE, 0, 11.9, -4.18, 23.4, 10.6, 0.16);
  for (let lx = -9.0; lx <= 9.0; lx += 4.5) {
    linkCol.box(geos, WHITE_FRAME, lx, 11.9, 4.24, 0.30, 11.4, 0.30);
    linkCol.box(geos, WHITE_FRAME, lx, 11.9, -4.24, 0.30, 11.4, 0.30);
  }
  buckets.heroNorth.push(...linkCol.entries);
  buckets.glass.push(...linkGlass.entries);

  // 第二教学楼（#10206 — 现代蓝玻白框 + 西端白色格栅笼 + 北向入口雨棚）
  emitBlueGlassAcademic(buckets.heroNorth, 2541.0, -2236.3, 83.5, 25.7, 21.0, 0.083, {
    withPenthouse: true,
    westLouverCage: true,
  });

  // 第二教学楼北向迎宾雨棚与花岗岩台阶（保持原有坐标与 walkable 台阶 100% 完整，新增内退玻璃双开门框）
  const d2Gy = sampleGroundY(mapCtx, 2538.5, -2249.5, -0.8);
  const colD2W = createLocalCollector(2538.5, d2Gy, -2249.5, 3.038);
  const colD2P = createLocalCollector(2538.5, d2Gy, -2249.5, 3.038);
  const colD2G = createLocalCollector(2538.5, d2Gy, -2249.5, 3.038);
  colD2W.groundedBox(geos, 0xe8e2d6, 0, 0, 1.15, 6.2, 0.16, 2.55, 0.65);
  colD2W.box(geos, 0xf4efe4, 0, 0.24, 0.58, 5.4, 0.16, 1.45);
  for (const side of [-1, 1]) {
    colD2P.groundedBox(geos, WHITE_FRAME, side * 2.55, 0, 1.65, 0.56, 3.85, 0.56, 0.65);
  }
  colD2P.box(geos, WHITE_FRAME, 0, 4.15, 1.05, 6.4, 0.52, 2.65);
  colD2P.box(geos, 0x1e4a78, 0, 4.48, 1.05, 6.65, 0.22, 2.85);
  colD2P.box(geos, DARK_METAL, 0, 1.72, -0.05, 3.6, 2.9, 0.24);
  colD2G.box(geos, 0x2a5a82, 0, 1.68, 0.06, 3.2, 2.6, 0.10);
  colD2P.box(geos, DARK_METAL, 0, 1.68, 0.12, 0.08, 2.6, 0.08);
  buckets.walkable.push(...colD2W.entries);
  buckets.detailSolid.push(...colD2P.entries);
  buckets.glass.push(...colD2G.entries);
}

/* ============================================================================
 * 3. Zone 8 — 文昌校区体育馆（#14016，1:1 复刻照片 11_gymnasium_cantilever_roof.jpg）
 * ============================================================================ */

function buildGxustGymnasium(mapCtx, geos, buckets) {
  const cx = 3083.3;
  const cz = -1818.2;
  const rotY = 0.0023;
  const gy = sampleGroundY(mapCtx, cx, cz, -2.19);

  const w = 84.0;
  const d = 70.0;
  const baseH = 11.4;
  const clereH = 4.2;

  const col = createLocalCollector(cx, gy, cz, rotY);
  const colG = createLocalCollector(cx, gy, cz, rotY);

  const SAND_TILE = 0xd4ba99;
  const SAND_DARK = 0xbda282;
  const SILVER_STEEL = 0xd6dde5;
  const DARK_STEEL = 0x4c5a6a;
  const SKY_ROOF = 0x6295c4;

  // 1. 暖沙米黄面砖 3 层实心基座 + 水平饰线
  col.groundedBox(geos, SAND_TILE, 0, 0, 0, w, baseH, d, 0.85);
  col.box(geos, SAND_DARK, 0, baseH - 0.25, 0, w + 0.5, 0.45, d + 0.5);
  col.box(geos, SAND_DARK, 0, 1.2, 0, w + 0.4, 2.4, d + 0.4);

  // 2. 四角标志性「斜切大尺度梯形玻璃窗」（带清晰立体横竖钢框分格）+ 侧墙方窗阵列 + 主入口玻璃大厅与钢构雨棚
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const gxPos = sx * (w * 0.5 - 8.5);
      const gzPos = sz * (d * 0.5 + 0.12);
      const sl = -sx * 0.16;
      colG.box(geos, 0x264b68, gxPos, 5.6, gzPos, 7.6, 8.4, 0.16, 0, 0, sl);
      // 外圈深灰钢边框 + 3 道横梁 + 2 道竖梃（彻底告别纯灰平板）
      col.box(geos, DARK_STEEL, gxPos, 9.75, gzPos + sz * 0.08, 7.9, 0.24, 0.22, 0, 0, sl);
      col.box(geos, DARK_STEEL, gxPos, 1.45, gzPos + sz * 0.08, 7.9, 0.24, 0.22, 0, 0, sl);
      for (const hy of [3.5, 5.6, 7.7]) {
        col.box(geos, DARK_STEEL, gxPos, hy, gzPos + sz * 0.08, 7.7, 0.14, 0.16, 0, 0, sl);
      }
      for (const vx of [-2.4, 0, 2.4]) {
        col.box(geos, DARK_STEEL, gxPos + vx, 5.6, gzPos + sz * 0.08, 0.14, 8.3, 0.16, 0, 0, sl);
      }
      // 暖沙米黄转角实体墙上的规整方窗网格（照片 11 左侧 3×4 方窗列！）
      for (let row = 0; row < 3; row++) {
        for (let colIdx = 0; colIdx < 3; colIdx++) {
          const wz = sz * (d * 0.5 - 5.0 - colIdx * 4.2);
          const wy = 3.2 + row * 2.85;
          colG.box(geos, 0x284b68, sx * (w * 0.5 + 0.10), wy, wz, 0.14, 1.55, 1.55);
          col.box(geos, DARK_STEEL, sx * (w * 0.5 + 0.14), wy - 0.80, wz, 0.20, 0.12, 1.72);
        }
      }
    }
  }
  // 东西两侧大厅落地玻璃幕墙（含结构钢柱与 3 道横向钢梁分格）+ 金属网架入口雨棚
  for (const side of [-1, 1]) {
    const ex = side * (w * 0.5 + 0.12);
    colG.box(geos, 0x244864, ex, 5.6, 0, 0.18, 9.6, 36.0);
    for (const hy of [2.6, 5.6, 8.6]) {
      col.box(geos, DARK_STEEL, ex + side * 0.08, hy, 0, 0.20, 0.18, 36.4);
    }
    for (let mz = -18; mz <= 18; mz += 4.5) {
      col.box(geos, SILVER_STEEL, ex + side * 0.10, 5.6, mz, 0.28, 9.8, 0.28);
    }
    col.box(geos, SILVER_STEEL, side * (w * 0.5 + 2.8), 4.8, 0, 5.4, 0.26, 24.0);
    for (const pz of [-9, 0, 9]) {
      col.cyl(geos, DARK_STEEL, side * (w * 0.5 + 4.8), 0, pz, 0.18, 4.8);
    }
  }
  // 南北立面高大厅玻璃幕墙（带竖向钢柱 + 横梁分格）
  for (const side of [-1, 1]) {
    const ez = side * (d * 0.5 + 0.12);
    colG.box(geos, 0x244864, 0, 5.6, ez, 40.0, 9.6, 0.18);
    for (const hy of [2.6, 5.6, 8.6]) {
      col.box(geos, DARK_STEEL, 0, hy, ez + side * 0.08, 40.4, 0.18, 0.20);
    }
    for (let mx = -20; mx <= 20; mx += 5.0) {
      col.box(geos, SILVER_STEEL, mx, 5.6, ez + side * 0.10, 0.28, 9.8, 0.28);
    }
  }

  // 3. 360° 顶层通长深蓝灰玻璃高窗带（y = 11.4..15.6m，四周密布竖向钢分格框！）
  col.box(geos, 0x1d3244, 0, baseH + clereH * 0.5, 0, w - 1.2, clereH, d - 1.2);
  colG.box(geos, 0x274c6b, 0, baseH + clereH * 0.5, 0, w - 0.3, clereH - 0.3, d - 0.3);
  for (const side of [-1, 1]) {
    col.box(geos, DARK_STEEL, 0, baseH + clereH * 0.5, side * (d * 0.5 - 0.05), w, 0.16, 0.22);
    col.box(geos, DARK_STEEL, side * (w * 0.5 - 0.05), baseH + clereH * 0.5, 0, 0.22, 0.16, d);
    for (let x = -w * 0.48; x <= w * 0.48; x += 4.6) {
      col.box(geos, DARK_STEEL, x, baseH + clereH * 0.5, side * (d * 0.5 - 0.05), 0.18, clereH, 0.22);
    }
    for (let z = -d * 0.48; z <= d * 0.48; z += 4.6) {
      col.box(geos, DARK_STEEL, side * (w * 0.5 - 0.05), baseH + clereH * 0.5, z, 0.22, clereH, 0.18);
    }
  }

  // 4. 标志性「4.6m 宽厚重银白镂空钢桁架大出挑檐口」（照片 11 最惊艳的结构光影！）
  const eaveY = baseH + clereH + 0.55;
  const ov = 4.6;
  const outerW = w + ov * 2;
  const outerD = d + ov * 2;
  // 四周厚重银白悬挑铝板大箱梁（高 1.48m × 厚 1.15m，极具建筑体量感）
  col.box(geos, SILVER_STEEL, 0, eaveY, outerD * 0.5 - 0.58, outerW, 1.48, 1.16);
  col.box(geos, SILVER_STEEL, 0, eaveY, -outerD * 0.5 + 0.58, outerW, 1.48, 1.16);
  col.box(geos, SILVER_STEEL, outerW * 0.5 - 0.58, eaveY, 0, 1.16, 1.48, outerD);
  col.box(geos, SILVER_STEEL, -outerW * 0.5 + 0.58, eaveY, 0, 1.16, 1.48, outerD);
  // 檐口底部深灰收边饰条
  col.box(geos, DARK_STEEL, 0, eaveY - 0.78, outerD * 0.5 - 0.58, outerW + 0.2, 0.14, 1.24);
  col.box(geos, DARK_STEEL, 0, eaveY - 0.78, -outerD * 0.5 + 0.58, outerW + 0.2, 0.14, 1.24);
  col.box(geos, DARK_STEEL, outerW * 0.5 - 0.58, eaveY - 0.78, 0, 1.24, 0.14, outerD + 0.2);
  col.box(geos, DARK_STEEL, -outerW * 0.5 + 0.58, eaveY - 0.78, 0, 1.24, 0.14, outerD + 0.2);

  // 粗壮外露工字钢挑梁（间留宽敞镂空天窗格，仰视蓝天直透桁架檐口！）
  for (let x = -w * 0.46; x <= w * 0.46; x += 5.8) {
    col.box(geos, SILVER_STEEL, x, eaveY - 0.15, d * 0.5 + ov * 0.5, 0.42, 0.78, ov);
    col.box(geos, SILVER_STEEL, x, eaveY - 0.15, -d * 0.5 - ov * 0.5, 0.42, 0.78, ov);
  }
  for (let z = -d * 0.46; z <= d * 0.46; z += 5.8) {
    col.box(geos, SILVER_STEEL, w * 0.5 + ov * 0.5, eaveY - 0.15, z, ov, 0.78, 0.42);
    col.box(geos, SILVER_STEEL, -w * 0.5 - ov * 0.5, eaveY - 0.15, z, ov, 0.78, 0.42);
  }

  // 5. 天蓝色大跨浅弧拱金属屋面（#6295c4，照片 01 航拍与照片 11 一眼认出！）
  const archSegs = 7;
  const roofRise = 4.4;
  for (let i = 0; i < archSegs; i++) {
    const t = (i + 0.5) / archSegs;
    const u = (t - 0.5) * 2; // -1..1
    const rz = (t - 0.5) * d;
    const ry = eaveY + 0.45 + (1 - u * u) * roofRise;
    const tilt = Math.atan((-2 * u * roofRise) / (d * 0.5));
    col.box(geos, i % 2 === 0 ? SKY_ROOF : 0x588ab8, 0, ry, rz, w + 1.2, 0.55, d / archSegs + 0.45, -tilt, 0, 0);
  }

  buckets.heroSouth.push(...col.entries);
  buckets.glass.push(...colG.entries);
}

/* ============================================================================
 * 4. Zone 9 — 第三教学楼（#14072 + #14071，1:1 复刻照片 10_teaching_bldg_3_arch_facade.jpg）
 * ============================================================================ */

function buildGxustThirdTeachingBldg(mapCtx, geos, buckets) {
  const cx = 3162.8;
  const cz = -1653.2;
  const rotY = 0.008;
  const gy = sampleGroundY(mapCtx, cx, cz, -2.20);

  const col = createLocalCollector(cx, gy, cz, rotY);
  const colG = createLocalCollector(cx, gy, cz, rotY);
  const colS = createLocalCollector(cx, gy, cz, rotY);

  const SAND = 0xdec5a4;
  const SAND_TRIM = 0xc9ae8c;
  const GREEN_TILE = 0x2c6e49;
  const RED_STAIR = 0x9c5138;

  // 南北双翼 6 层暖沙米黄楼体（各宽 41.4m × 深 17.5m × 高 22.0m）
  for (const side of [-1, 1]) {
    const wz = side * 16.5;
    col.groundedBox(geos, SAND, 0, 0, wz, 41.4, 22.0, 17.5, 0.80);
    col.box(geos, SAND_TRIM, 0, 22.25, wz, 42.0, 0.55, 18.1);
    // 顶部角楼深绿琉璃瓦坡檐装饰帽（照片 10 细节！）
    col.box(geos, GREEN_TILE, -16.5, 22.55, wz - side * 6.5, 5.2, 0.95, 3.2, 0.35 * side, 0, 0);
    // 规整带窗阵列
    for (let fl = 1; fl <= 5; fl++) {
      colG.box(geos, 0x354d5e, 0, fl * 3.5 + 1.2, wz + side * 8.85, 34.0, 1.65, 0.16);
      colG.box(geos, 0x354d5e, 20.8, fl * 3.5 + 1.2, wz, 0.16, 1.65, 11.0);
    }
  }
  // 东侧中庭连接体
  col.groundedBox(geos, SAND, 8.5, 0, 0, 24.0, 20.5, 16.5, 0.80);

  // 西立面标志性「跨两层巨型半圆大拱门」（照片 10 最经典建筑符号！）
  const archX = -19.2;
  const archSpan = 16.2;
  const archBaseY = 6.2;
  const archR = archSpan * 0.5;
  // 两侧拱门支撑大墩与退后门厅柱
  col.groundedBox(geos, SAND, archX, 0, -9.2, 3.4, 15.2, 4.2, 0.80);
  col.groundedBox(geos, SAND, archX, 0, 9.2, 3.4, 15.2, 4.2, 0.80);
  col.groundedBox(geos, SAND_TRIM, archX + 2.2, 0, -4.2, 0.95, 9.5, 0.95, 0.70);
  col.groundedBox(geos, SAND_TRIM, archX + 2.2, 0, 4.2, 0.95, 9.5, 0.95, 0.70);
  // 11 段实心 3D 半圆大石拱券
  const segs = 11;
  for (let i = 0; i < segs; i++) {
    const a = (Math.PI * (i + 0.5)) / segs;
    const az = -Math.cos(a) * archR;
    const ay = archBaseY + Math.sin(a) * (archR * 0.92);
    const rotX = -(a - Math.PI * 0.5);
    col.box(geos, SAND, archX, ay, az, 2.2, 1.85, (Math.PI * archR) / segs + 0.35, rotX, 0, 0);
    col.box(geos, SAND_TRIM, archX - 1.12, ay, az, 0.20, 0.26, (Math.PI * archR) / segs + 0.35, rotX, 0, 0);
  }
  // 拱门内额枋 + 「第三教学楼」题字（面向正西 -X！）
  col.box(geos, SAND_TRIM, archX + 1.2, 5.8, 0, 1.4, 1.35, 14.5);
  const archSign = makeAtlasQuad(7.6, 0.95, 'thirdArchSign', false);
  archSign.rotateY(-Math.PI * 0.5);
  colS.add(archSign, 0xffffff, archX + 0.45, 5.8, 0, 1, 1, 1, 0, 0, 0, true);

  // 北侧外挑红砖楼梯塔（照片 10 左侧红砖梯间！）
  col.groundedBox(geos, RED_STAIR, -12.0, 0, -28.0, 8.5, 11.5, 5.2, 0.75);
  col.box(geos, SAND, -12.0, 5.8, -30.7, 9.2, 1.1, 0.85, 0, 0, 0.36);

  buckets.heroSouth.push(...col.entries);
  buckets.glass.push(...colG.entries);
  buckets.signage.push(...colS.entries);
}

/* ============================================================================
 * 5. Zone 10 — 完整 266m 对称科教中心大楼（#14054 主塔镂空中庭 + 东西对称花架翼 + 互动正门 + 40m 观景天台）
 *    严格居中于南北礼仪中轴 X = 3270.0（对照照片 01/03/04/05/06 与东扩正射卫星图！）
 * ============================================================================ */

function buildGxustKejiaoCenter(mapCtx, school, geos, buckets, group) {
  const tCx = 3270.0;
  const tCz = -1452.0;
  const gy = sampleGroundY(mapCtx, tCx, tCz, -2.20);
  const colSil = createLocalCollector(0, gy, 0, 0);
  const colBody = createLocalCollector(0, gy, 0, 0);
  const colGlass = createLocalCollector(0, gy, 0, 0);
  const colSign = createLocalCollector(0, gy, 0, 0);
  const colRoofSign = createLocalCollector(0, gy, 0, 0);
  const colGlow = createLocalCollector(0, gy, 0, 0);
  const colWalk = createLocalCollector(0, gy, 0, 0);

  const WHITE = 0xf0f2f5;
  const WHITE_FRAME = 0xf8fafc;
  const GRID_GREY = 0x4d6278;
  const DARK_SLATE = 0x3b4a5b;
  const BALCONY_SHADE = 0x3d4854;

  // 1) 12 层蓝灰白格栅科教中心主塔（96m × 68m × 40.0m，X ∈ [3222, 3318]，Z ∈ [-1486, -1418]）
  //    中央真·镂空穿堂高空中庭（含 3 层纤细白色横向室内连廊天桥 + 后退玻璃内庭墙，0 黑洞空盒！对照 gxust_04/07）
  const tW = 96.0;
  const tD = 68.0;
  const tH = 40.0;

  // 东西两侧对称主塔实心结构翼（各宽 35m × 深 68m × 高 40m，留出中央 26m 通透中庭跨度）
  colSil.groundedBox(geos, GRID_GREY, tCx - 30.5, 0, tCz, 35.0, tH, tD, 0.90);
  colSil.groundedBox(geos, GRID_GREY, tCx + 30.5, 0, tCz, 35.0, tH, tD, 0.90);
  // 中央底层礼仪大厅裙座（y = 0..10.8m）
  colSil.groundedBox(geos, WHITE, tCx, 0, tCz, 26.4, 10.8, 62.0, 0.85);
  colGlass.box(geos, 0x2c4b68, tCx, 5.4, tCz + 31.12, 24.0, 8.8, 0.16);
  colGlass.box(geos, 0x2c4b68, tCx, 5.4, tCz - 31.12, 24.0, 8.8, 0.16);
  // 中央顶层跨空中庭大悬梁冠体（y = 28.8..40.0m，高 11.2m，其上承托 40m 观景天台！）
  colSil.box(geos, GRID_GREY, tCx, 34.4, tCz, 26.4, 11.2, tD);
  // 镂空中庭内壁白色框边 + 3 道纤细白色空中连廊天桥 + 后退通透采光幕墙（呈现照片 04/07 丰富景深！）
  colSil.box(geos, WHITE_FRAME, tCx, 11.0, tCz, 26.4, 0.48, tD - 2.0);
  colSil.box(geos, WHITE_FRAME, tCx, 28.65, tCz, 26.4, 0.55, tD - 0.8);
  colSil.box(geos, WHITE_FRAME, tCx - 13.0, 19.8, tCz, 0.55, 18.0, tD - 1.2);
  colSil.box(geos, WHITE_FRAME, tCx + 13.0, 19.8, tCz, 0.55, 18.0, tD - 1.2);
  // 3 层室内横向白色连廊天桥（y = 14.5, 19.6, 24.7，退进中庭深处，蓝天光影穿堂而过！）
  for (const brY of [14.5, 19.6, 24.7]) {
    colSil.box(geos, WHITE_FRAME, tCx, brY, tCz + 12.0, 26.2, 0.52, 3.2);
    colGlass.box(geos, 0x6ea6c9, tCx, brY + 0.82, tCz + 13.55, 25.4, 1.15, 0.12);
    colSil.box(geos, WHITE_FRAME, tCx, brY + 1.42, tCz + 13.58, 25.8, 0.14, 0.16);
  }
  // 后退内庭玻璃幕墙立面（位于中庭后半段 Z = tCz - 16，消除纯黑空洞！）
  colGlass.box(geos, 0x5c89ab, tCx, 19.8, tCz - 16.0, 25.4, 17.6, 0.18);
  for (const mx of [-8.0, 0, 8.0]) {
    colSil.box(geos, WHITE_FRAME, tCx + mx, 19.8, tCz - 15.85, 0.34, 17.8, 0.34);
  }

  // 南北主立面密集白色现代网格幕墙（12 层横条 + 竖框，自动避让中央镂空门洞！）
  for (let fl = 1; fl <= 12; fl++) {
    const fy = fl * 3.18;
    const inPortalBand = fy > 11.2 && fy < 28.6;
    for (const sSide of [-1, 1]) {
      const fz = tCz + sSide * (tD * 0.5 + 0.14);
      if (inPortalBand) {
        colSil.box(geos, WHITE_FRAME, tCx - 30.5, fy, fz, 35.4, 0.42, 0.30);
        colSil.box(geos, WHITE_FRAME, tCx + 30.5, fy, fz, 35.4, 0.42, 0.30);
      } else {
        colSil.box(geos, WHITE_FRAME, tCx, fy, fz, tW + 0.5, 0.44, 0.30);
      }
    }
    colSil.box(geos, WHITE_FRAME, tCx - tW * 0.5 - 0.14, fy, tCz, 0.30, 0.42, tD + 0.5);
    colSil.box(geos, WHITE_FRAME, tCx + tW * 0.5 + 0.14, fy, tCz, 0.30, 0.42, tD + 0.5);
  }
  const southVertXs = [-46, -39, -32, -25, -18, -13, 13, 18, 25, 32, 39, 46];
  for (const vx of southVertXs) {
    colSil.box(geos, WHITE_FRAME, tCx + vx, tH * 0.5, tCz + tD * 0.5 + 0.16, 0.42, tH, 0.32);
    colSil.box(geos, WHITE_FRAME, tCx + vx, tH * 0.5, tCz - tD * 0.5 - 0.16, 0.42, tH, 0.32);
  }
  for (const vx of [-6.5, 0, 6.5]) {
    colSil.box(geos, WHITE_FRAME, tCx + vx, 34.4, tCz + tD * 0.5 + 0.16, 0.38, 11.2, 0.32);
    colSil.box(geos, WHITE_FRAME, tCx + vx, 34.4, tCz - tD * 0.5 - 0.16, 0.38, 11.2, 0.32);
  }
  for (let vz = -28; vz <= 28; vz += 8) {
    colSil.box(geos, WHITE_FRAME, tCx - tW * 0.5 - 0.16, tH * 0.5, tCz + vz, 0.32, tH, 0.42);
    colSil.box(geos, WHITE_FRAME, tCx + tW * 0.5 + 0.16, tH * 0.5, tCz + vz, 0.32, tH, 0.42);
  }
  for (const xOff of [-30.5, 30.5]) {
    colGlass.box(geos, 0x3b5c7a, tCx + xOff, 20.5, tCz + tD * 0.5 + 0.08, 33.4, 34.0, 0.12);
    colGlass.box(geos, 0x3b5c7a, tCx + xOff, 20.5, tCz - tD * 0.5 - 0.08, 33.4, 34.0, 0.12);
  }

  // 顶层收边深灰压顶 + 东西外侧屋顶白色镂空花架（中央 36m × 18m 完整留给 40m 开放观景天台！）
  colSil.box(geos, DARK_SLATE, tCx, tH - 0.25, tCz, tW + 0.9, 0.55, tD + 0.9);
  for (const side of [-1, 1]) {
    const px = tCx + side * 34.5;
    colSil.box(geos, WHITE_FRAME, px, tH + 1.65, tCz + tD * 0.5 - 1.2, 26.0, 0.42, 1.0);
    colSil.box(geos, WHITE_FRAME, px, tH + 1.65, tCz - tD * 0.5 + 1.2, 26.0, 0.42, 1.0);
    for (const bx of [-10, -3.5, 3.5, 10]) {
      colSil.box(geos, WHITE_FRAME, px + bx, tH + 0.85, tCz + tD * 0.5 - 1.2, 0.44, 1.7, 0.44);
      colSil.box(geos, WHITE_FRAME, px + bx, tH + 0.85, tCz - tD * 0.5 + 1.2, 0.44, 1.7, 0.44);
    }
  }

  // 屋顶轻盈通透支架 + 透明镂空亮蓝校徽校名「[校徽] 廣西科技大學」（彻底删掉厚重深蓝铁盒！对照 gxust_03 & gxust_07）
  const signPlaneW = 28.0;
  const signPlaneH = 5.6;
  const signY = tH + 2.75;
  for (const sSide of [1, -1]) {
    const sz = tCz + sSide * (tD * 0.5 - 1.2);
    // 纤细银灰钢支架横梁与立柱（通透见蓝天）
    colSil.box(geos, 0xcad3dc, tCx, tH + 1.15, sz - sSide * 0.14, signPlaneW - 2.0, 0.14, 0.14);
    colSil.box(geos, 0xcad3dc, tCx, tH + 4.15, sz - sSide * 0.14, signPlaneW - 2.0, 0.14, 0.14);
    for (let sx = -12; sx <= 12; sx += 4.8) {
      colSil.box(geos, 0xcad3dc, tCx + sx, tH + 2.25, sz - sSide * 0.14, 0.14, 4.5, 0.14);
    }
    const rQuad = new THREE.PlaneGeometry(signPlaneW, signPlaneH);
    if (sSide < 0) rQuad.rotateY(Math.PI);
    colRoofSign.add(rQuad, 0xffffff, tCx, signY, sz + sSide * 0.06, 1, 1, 1, 0, 0, 0, true);
  }

  // 2) 南侧外凸玻璃花岗岩入口门厅 + 对称双侧宽阔浅灰花岗岩八字形大台阶（gxust_07 & zoom_gxust_zongyuan_axis.jpg！）
  colSil.groundedBox(geos, WHITE, tCx, 0, -1415.0, 18.0, 6.4, 6.2, 0.85);
  colGlass.box(geos, 0x2b5070, tCx, 3.4, -1411.86, 15.6, 5.2, 0.14);
  colSil.box(geos, DARK_SLATE, tCx, 6.55, -1415.0, 18.8, 0.48, 6.8);

  // 对称双翼花岗岩仪仗大台阶（从 Z = -1394 缓升至主楼二层观景平台，walkable！）
  for (const side of [-1, 1]) {
    const stBaseX = tCx + side * 14.5;
    for (let step = 0; step < 8; step++) {
      const t = step / 7;
      const sx = stBaseX - side * t * 3.2;
      const sz = -1396.0 - step * 2.2;
      const sh = 0.42 + step * 0.40;
      colWalk.groundedBox(geos, step % 2 === 0 ? 0xd4d0c7 : 0xc8c4bb, sx, 0, sz, 7.6, sh, 2.35, 0.55);
    }
    // 台阶两侧低矮花岗岩护栏矮墙
    colBody.box(geos, 0xd8d4cc, stBaseX + side * 3.85, 1.9, -1404.0, 0.45, 1.0, 18.2, -0.18, side * 0.17, 0);
  }

  // 3) 东西完全对称四翼 6 层洁白框架现代附楼（#14055/#14073/#14056/#14074，总展宽 266m！）
  //    真实外露白色框架柱网 + 深凹阴影阳台外廊 + 屋顶全宽连续白色镂空混凝土花架（告别扁平贴条！）
  const wings = [
    { cx: 3178.0, cz: -1502.0, w: 72.0, d: 26.0 }, // 西北翼 #14055
    { cx: 3178.0, cz: -1402.0, w: 72.0, d: 26.0 }, // 西南翼 #14073
    { cx: 3362.0, cz: -1502.0, w: 72.0, d: 26.0 }, // 东北翼 #14056
    { cx: 3362.0, cz: -1402.0, w: 72.0, d: 26.0 }, // 东南翼 #14074
  ];
  for (const wg of wings) {
    const wh = 21.0;
    const recess = 2.4;
    // 内退主楼体（留出深凹阴影外廊空间！）
    colBody.groundedBox(geos, BALCONY_SHADE, wg.cx, 0, wg.cz, wg.w - 1.6, wh, wg.d - recess * 2, 0.80);
    // 东西两端实心白色框架山墙大墩（照片 03/05/07 左右粗壮纯白框架轮廓！）
    for (const endSide of [-1, 1]) {
      colBody.groundedBox(geos, WHITE_FRAME, wg.cx + endSide * (wg.w * 0.5 - 1.1), 0, wg.cz, 2.2, wh + 1.9, wg.d + 0.2, 0.80);
    }
    // 6 层连续外挑白色楼板与阳台栏板（塑造强烈水平阴影层次！）
    for (let fl = 1; fl <= 6; fl++) {
      const fy = fl * 3.45;
      colBody.box(geos, WHITE, wg.cx, fy, wg.cz, wg.w, 0.42, wg.d + 0.16);
      if (fl < 6) {
        // 南北阳台矮实墙栏板 + 后退玻璃窗面
        colBody.box(geos, WHITE_FRAME, wg.cx, fy + 0.62, wg.cz + wg.d * 0.5 - 0.14, wg.w - 3.6, 0.96, 0.24);
        colBody.box(geos, WHITE_FRAME, wg.cx, fy + 0.62, wg.cz - wg.d * 0.5 + 0.14, wg.w - 3.6, 0.96, 0.24);
        colGlass.box(geos, 0x36526b, wg.cx, fy + 1.75, wg.cz + (wg.d * 0.5 - recess) + 0.08, wg.w - 4.4, 1.85, 0.14);
        colGlass.box(geos, 0x36526b, wg.cx, fy + 1.75, wg.cz - (wg.d * 0.5 - recess) - 0.08, wg.w - 4.4, 1.85, 0.14);
      }
    }
    // 外立面通高白色结构立柱网（每 8m 一根，从地面贯通至顶层花架！）
    for (let x = -wg.w * 0.42; x <= wg.w * 0.42; x += 8.0) {
      colBody.groundedBox(geos, WHITE_FRAME, wg.cx + x, 0, wg.cz + wg.d * 0.5 - 0.22, 0.58, wh + 1.9, 0.58, 0.70);
      colBody.groundedBox(geos, WHITE_FRAME, wg.cx + x, 0, wg.cz - wg.d * 0.5 + 0.22, 0.58, wh + 1.9, 0.58, 0.70);
    }
    // 标志性顶层连续白色开放镂空混凝土花架檐（照片 03/05/07 屋顶标志网格！）
    colBody.box(geos, WHITE_FRAME, wg.cx, wh + 1.85, wg.cz + wg.d * 0.5 - 0.45, wg.w + 0.6, 0.48, 0.92);
    colBody.box(geos, WHITE_FRAME, wg.cx, wh + 1.85, wg.cz - wg.d * 0.5 + 0.45, wg.w + 0.6, 0.48, 0.92);
    for (let x = -wg.w * 0.46; x <= wg.w * 0.46; x += 4.2) {
      colBody.box(geos, WHITE_FRAME, wg.cx + x, wh + 1.85, wg.cz, 0.34, 0.36, wg.d - 0.9);
    }
  }
  // 东西主楼翼连接走廊体（将对称四翼与 12 层主塔有机相连）
  for (const bx of [3218.0, 3322.0]) {
    colBody.groundedBox(geos, WHITE, bx, 0, tCz, 10.0, 20.5, 22.0, 0.80);
    colBody.groundedBox(geos, WHITE, bx - (bx < tCx ? 16 : -16), 0, tCz, 16.0, 20.5, 76.0, 0.80);
  }

  buckets.silhouetteSolid.push(...colSil.entries);
  buckets.heroSouth.push(...colBody.entries);
  buckets.walkable.push(...colWalk.entries);
  buckets.glass.push(...colGlass.entries);
  buckets.signage.push(...colSign.entries);
  buckets.roofSign.push(...colRoofSign.entries);
  buckets.glow.push(...colGlow.entries);

  // -------------------------------------------------------------------------
  // A. 科教中心南立面互动正门（doorX = 3270.0, doorZ = -1412.0, rotY = 0 朝正南直望柳宗元雕像与万象城！）
  // -------------------------------------------------------------------------
  const tb = school?.teachingBuildingAnchor || {
    doorX: 3270.0,
    doorZ: -1412.0,
    rotY: 0,
    roofX: 3270.0,
    roofZ: -1452.0,
    roofW: 36.0,
    roofD: 18.0,
    roofRotY: 0,
    roofY: 38.1,
    roofSlabY: 37.8,
  };
  const doorGy = sampleGroundY(mapCtx, tb.doorX, tb.doorZ, gy);
  const colDW = createLocalCollector(tb.doorX, doorGy, tb.doorZ, tb.rotY);
  const colDP = createLocalCollector(tb.doorX, doorGy, tb.doorZ, tb.rotY);
  const colDG = createLocalCollector(tb.doorX, doorGy, tb.doorZ, tb.rotY);
  const colDL = createLocalCollector(tb.doorX, doorGy, tb.doorZ, tb.rotY);
  const colDS = createLocalCollector(tb.doorX, doorGy, tb.doorZ, tb.rotY);

  // 入口花岗岩礼仪迎宾台阶 + 红地毯（walkable）
  colDW.groundedBox(geos, 0xe8e2d6, 0, 0, 1.35, 8.6, 0.18, 2.95, 0.65);
  colDW.box(geos, 0xf4efe4, 0, 0.26, 0.68, 7.6, 0.16, 1.65);
  colDW.box(geos, 0x9c2822, 0, 0.355, 0.85, 3.6, 0.03, 1.15);

  // 现代白石双入口门柱 + 大气悬挑雨棚 + 互动发光双开门框
  for (const side of [-1, 1]) {
    colDP.groundedBox(geos, WHITE_FRAME, side * 3.1, 0, 1.85, 0.68, 4.15, 0.68, 0.65);
    colDP.box(geos, 0x1e4a78, side * 3.1, 4.08, 1.85, 0.82, 0.20, 0.82);
  }
  colDP.box(geos, WHITE_FRAME, 0, 4.45, 1.15, 7.8, 0.62, 2.95);
  colDP.box(geos, 0x1e4a78, 0, 4.86, 1.15, 8.1, 0.26, 3.15);
  colDP.box(geos, 0x2b3644, 0, 1.88, 0.08, 3.8, 3.25, 0.36);
  colDG.box(geos, 0x8fd6f8, 0, 1.78, 0.18, 3.25, 2.88, 0.08);
  colDP.box(geos, 0x2b3644, 0, 1.78, 0.23, 0.09, 2.88, 0.08);
  colDP.box(geos, 0xd8ad4a, -0.22, 1.48, 0.28, 0.07, 0.58, 0.08);
  colDP.box(geos, 0xd8ad4a, 0.22, 1.48, 0.28, 0.07, 0.58, 0.08);

  // 荧光青柠与暖金互动入口光带（0 实时灯，远近一眼认出按 F 进入）
  colDL.box(geos, 0xccf73a, 0, 3.42, 0.26, 3.88, 0.12, 0.10);
  colDL.box(geos, 0xffe49e, -1.86, 1.84, 0.26, 0.11, 3.08, 0.10);
  colDL.box(geos, 0xffe49e, 1.86, 1.84, 0.26, 0.11, 3.08, 0.10);
  colDL.box(geos, 0xffe9b2, 0, 4.10, 1.35, 5.4, 0.08, 0.26);

  // 互动正门牌匾「广西科技大学 · 科教中心 | 按 F 进入 | 多媒体教室 · 广播站 · 40m 观景天台」
  const dSignW = 6.6;
  const dSignH = 0.96;
  colDP.box(geos, 0x24303e, 0, 4.54, 2.66, dSignW + 0.20, dSignH + 0.18, 0.14);
  const dSignQuad = makeAtlasQuad(dSignW, dSignH, 'doorSign', false);
  colDS.add(dSignQuad, 0xffffff, 0, 4.54, 2.75, 1, 1, 1, 0, 0, 0, true);

  buckets.walkable.push(...colDW.entries);
  buckets.detailSolid.push(...colDP.entries);
  buckets.glass.push(...colDG.entries);
  buckets.glow.push(...colDL.entries);
  buckets.signage.push(...colDS.entries);

  const doorFrontXZ = localToWorldXZ(tb.doorX, tb.doorZ, tb.rotY, 0, 2.15);
  const doorPos = {
    x: doorFrontXZ.x,
    y: sampleGroundY(mapCtx, doorFrontXZ.x, doorFrontXZ.z, doorGy),
    z: doorFrontXZ.z,
  };

  // -------------------------------------------------------------------------
  // B. 科教中心 40m 高空实景开放观景天台（SchoolRooftopWalkableDeck + SchoolRooftopParapet）
  //    俯瞰柳宗元雕像、宗元广场、文昌路南大门与对面璀璨的柳州华润万象城！0 相机穿模！
  // -------------------------------------------------------------------------
  const roofW = clamp(Number(tb.roofW) || 36.0, 24.0, 42.0);
  const roofD = clamp(Number(tb.roofD) || 18.0, 14.0, 24.0);
  const roofRotY = Number.isFinite(tb.roofRotY) ? tb.roofRotY : 0;
  const roofSlabY = Number.isFinite(tb.roofSlabY) ? tb.roofSlabY : 37.8;
  const deckTopY = Math.max((Number(tb.roofY) || 38.1) + 0.12, roofSlabY + 0.40);
  const apronH = Math.max(1.2, deckTopY - (roofSlabY - 0.85));

  const colDeck = createLocalCollector(tb.roofX, deckTopY, tb.roofZ, roofRotY);
  const colParapet = createLocalCollector(tb.roofX, deckTopY, tb.roofZ, roofRotY);
  const colRProp = createLocalCollector(tb.roofX, deckTopY, tb.roofZ, roofRotY);
  const colRGlass = createLocalCollector(tb.roofX, deckTopY, tb.roofZ, roofRotY);
  const colRGlow = createLocalCollector(tb.roofX, deckTopY, tb.roofZ, roofRotY);

  colDeck.box(geos, 0xcac6bc, 0, -apronH * 0.5, 0, roofW, apronH, roofD);
  // 顶面防滑伸缩缝分块瓷砖
  const nxTiles = 9;
  const nzTiles = 5;
  const tw = (roofW - 1.2) / nxTiles;
  const td = (roofD - 1.2) / nzTiles;
  for (let ix = 0; ix < nxTiles; ix++) {
    for (let iz = 0; iz < nzTiles; iz++) {
      const tx = -((roofW - 1.2) * 0.5) + (ix + 0.5) * tw;
      const tz = -((roofD - 1.2) * 0.5) + (iz + 0.5) * td;
      colDeck.box(geos, (ix + iz) % 2 === 0 ? 0xd9d4ca : 0xcfc9be, tx, 0.015, tz, tw - 0.08, 0.03, td - 0.08);
    }
  }

  // 四周 1.56m 实心女儿墙 + 3D 镀锌钢防坠围栏（SchoolRooftopParapet）
  const hw = roofW * 0.5;
  const hd = roofD * 0.5;
  const wallT = 0.36;
  const wallH = 0.62;
  const fenceTopY = 1.56;
  const sides = [
    { len: roofW, x: 0, z: hd - wallT * 0.5, alongX: true },
    { len: roofW, x: 0, z: -hd + wallT * 0.5, alongX: true },
    { len: roofD - wallT * 2, x: hw - wallT * 0.5, z: 0, alongX: false },
    { len: roofD - wallT * 2, x: -hw + wallT * 0.5, z: 0, alongX: false },
  ];
  for (const s of sides) {
    const sx = s.alongX ? s.len : wallT;
    const sz = s.alongX ? wallT : s.len;
    colParapet.box(geos, 0xd8d2c6, s.x, wallH * 0.5, s.z, sx, wallH, sz);
    colParapet.box(geos, 0xeee8dc, s.x, wallH + 0.05, s.z, sx + 0.06, 0.10, sz + 0.06);
    for (const ry of [0.94, 1.25, fenceTopY]) {
      colParapet.box(geos, 0x5c6b7c, s.x, ry, s.z, s.alongX ? s.len : 0.08, 0.075, s.alongX ? 0.08 : s.len);
    }
    const postCount = Math.max(2, Math.round(s.len / 2.4));
    for (let i = 0; i <= postCount; i++) {
      const t = i / postCount - 0.5;
      const px = s.alongX ? s.x + t * (s.len - 0.3) : s.x;
      const pz = s.alongX ? s.z : s.z + t * (s.len - 0.3);
      colParapet.box(geos, 0x485666, px, (wallH + fenceTopY) * 0.5 + 0.04, pz, 0.09, fenceTopY - wallH + 0.04, 0.09);
      if (i < postCount) {
        for (const sub of [0.33, 0.67]) {
          const ts = (i + sub) / postCount - 0.5;
          const mx = s.alongX ? s.x + ts * (s.len - 0.3) : s.x;
          const mz = s.alongX ? s.z : s.z + ts * (s.len - 0.3);
          colParapet.box(geos, 0x7e8c9c, mx, (wallH + fenceTopY) * 0.5, mz, 0.035, fenceTopY - wallH, 0.035);
        }
      }
    }
  }

  // 天台楼梯间（天台铁门）置于西北角（-hw+3.2, -hd+2.8），门朝正南 +Z 走出即正对宗元广场与万象城！
  const cabW = 3.6;
  const cabD = 3.2;
  const cabH = 2.85;
  const cabX = -hw + cabW * 0.5 + 1.4;
  const cabZ = -hd + cabD * 0.5 + 1.2;
  colRProp.box(geos, 0xe4dfd3, cabX, cabH * 0.5, cabZ, cabW, cabH, cabD);
  colRProp.box(geos, 0x224a74, cabX, cabH + 0.14, cabZ, cabW + 0.48, 0.28, cabD + 0.48);
  colRGlass.box(geos, 0xbfe8fc, cabX, cabH + 0.32, cabZ, cabW * 0.55, 0.12, cabD * 0.55);

  // 天台铁门（朝正南 +Z 打开）
  const dz = cabZ + cabD * 0.5 + 0.04;
  colRProp.box(geos, 0x3b4856, cabX, 1.15, dz, 1.28, 2.24, 0.14);
  colRProp.box(geos, 0x4c6b86, cabX, 1.12, dz + 0.05, 1.06, 2.08, 0.08);
  colRProp.box(geos, 0xd8dfe6, cabX + 0.26, 1.08, dz + 0.11, 0.38, 0.07, 0.08);
  colRGlow.box(geos, 0xccf73a, cabX, 2.38, dz + 0.08, 1.12, 0.12, 0.10);

  // 不锈钢水箱 + 空调外机 + 两张面朝南观景日落木长椅 + 氛围串灯（全部远离中央观景出生点与后置相机路径！）
  const tankX = cabX + cabW * 0.5 + 2.4;
  const tankZ = -hd + 2.2;
  for (const lx of [-0.52, 0.52]) {
    for (const lz of [-0.52, 0.52]) {
      colRProp.box(geos, 0x4d5966, tankX + lx, 0.42, tankZ + lz, 0.10, 0.84, 0.10);
    }
  }
  colRProp.box(geos, 0x5c6876, tankX, 0.86, tankZ, 1.32, 0.10, 1.32);
  colRProp.cyl(geos, 0xcad3dc, tankX, 0.90, tankZ, 0.72, 1.85, true);

  for (let a = 0; a < 2; a++) {
    colRProp.box(geos, 0xe4e2dc, hw - 1.45, 0.48, -3.2 - a * 1.55, 0.58, 0.78, 1.08);
  }

  // 两张日落观景长椅（面向正南 +Z 俯瞰柳宗元雕像、南大门与万象城夜景！）
  for (const bx of [-10.8, 10.8]) {
    const bz = hd - 1.75;
    colRProp.box(geos, 0x3b4450, bx - 0.88, 0.24, bz, 0.12, 0.48, 0.54);
    colRProp.box(geos, 0x3b4450, bx + 0.88, 0.24, bz, 0.12, 0.48, 0.54);
    addLocalBench(group, tb.roofX, deckTopY, tb.roofZ, roofRotY, bx, 0.52, bz, 0, 2.15, '天台长椅');
    colRProp.box(geos, 0xb87640, bx, 0.48, bz, 2.15, 0.08, 0.56);
    colRProp.box(geos, 0xa86834, bx, 0.76, bz - 0.24, 2.15, 0.42, 0.08, -0.18, 0, 0);
  }

  // 北沿暖光氛围串灯 + 航标珠（彻底避让中央 4.4m 相机区域）
  const postX = hw - 1.8;
  const postZ = -hd + 0.85;
  colRProp.cyl(geos, 0x465260, postX, 0, postZ, 0.055, 2.95);
  colRGlow.sphere(geos, 0xff4c42, cabX, cabH + 0.95, cabZ, 0.24);
  for (let i = 1; i <= 7; i++) {
    const t = i / 8;
    const sag = Math.sin(t * Math.PI) * 0.42;
    colRGlow.sphere(geos, 0xffd982, cabX + (postX - cabX) * t, cabH + 0.18 - sag, cabZ + (postZ - cabZ) * t, 0.16);
  }

  buckets.rooftopDeck.push(...colDeck.entries);
  buckets.rooftopParapet.push(...colParapet.entries);
  buckets.detailSolid.push(...colRProp.entries);
  buckets.glass.push(...colRGlass.entries);
  buckets.glow.push(...colRGlow.entries);

  // 出生点位于南偏中开阔观景台（local +1.5, +4.2），面朝正南 (+Z -> yaw = 0) 俯瞰柳宗元雕像/南大门/万象城！
  // 4.4m 后置相机落在露台正中央 (local +1.15, -0.09)，距楼梯间/水箱/护栏均 > 8m，0 相机穿模！
  const spawnLocalX = 1.5;
  const spawnLocalZ = 4.2;
  const exitLocalX = cabX;
  const exitLocalZ = cabZ + cabD * 0.5 + 1.20;

  const spawnXZ = localToWorldXZ(tb.roofX, tb.roofZ, roofRotY, spawnLocalX, spawnLocalZ);
  const exitXZ = localToWorldXZ(tb.roofX, tb.roofZ, roofRotY, exitLocalX, exitLocalZ);

  return {
    doorPos,
    doorYaw: tb.rotY,
    rooftopSpawnPos: { x: spawnXZ.x, y: deckTopY, z: spawnXZ.z },
    rooftopSpawnYaw: roofRotY, // 0 = 朝正南 +Z，直眺柳宗元雕像、文昌路南大门与柳州华润万象城！
    rooftopExitPos: { x: exitXZ.x, y: deckTopY, z: exitXZ.z },
    rooftopExitYaw: roofRotY + Math.PI,
    rooftopBounds: {
      cx: tb.roofX,
      cz: tb.roofZ,
      halfW: hw - 0.55,
      halfD: hd - 0.55,
      rotY: roofRotY,
      y: deckTopY,
    },
  };
}

/* ============================================================================
 * 5B. Zone 10B — 宗元后广场星形圆盘（张拉白帆遮阳棚）+ 第四教学楼（#14042 蓝绿弧形玻璃筒+4环金属尖顶，照片 16！）
 * ============================================================================ */

function buildGxustStarPlazaAndTeaching4(mapCtx, geos, buckets, treeSpots) {
  // 1) 宗元后广场星形圆形广场（(3270.0, -1580.0)，连接科教中心北门与第四教学楼南立面！）
  const px = 3270.0;
  const pz = -1580.0;
  const pGy = sampleGroundY(mapCtx, px, pz, -2.20);
  const colPW = createLocalCollector(px, pGy, pz, 0);
  const colPS = createLocalCollector(px, pGy, pz, 0);

  // 南北贯通礼仪通道（科教中心北侧 -> 星形圆盘 -> 第四教学楼前坪）
  colPW.groundedBox(geos, 0xd8d4cb, 0, 0.04, 0, 22.0, 0.14, 210.0, 0.65);
  // 36m 直径圆形拼花星盘（walkable）
  colPW.cyl(geos, 0xc8c3b8, 0, 0.10, 0, 18.2, 0.12, true);
  colPW.cyl(geos, 0xe7e2d6, 0, 0.15, 0, 15.6, 0.08, true);
  // 8 芒星几何花岗岩拼花条
  for (let i = 0; i < 4; i++) {
    const ang = (i * Math.PI) / 4;
    colPW.box(geos, 0xb8afa0, 0, 0.18, 0, 29.0, 0.04, 2.2, 0, ang, 0);
  }
  colPW.cyl(geos, 0xd8c9ad, 0, 0.19, 0, 5.2, 0.06, true);
  // 广场西缘 3 座标志性「白色膜结构帆形张拉遮阳棚」（照片 16 前景！）
  for (const sz of [-12.0, 0.0, 12.0]) {
    const sx = -23.5;
    colPS.cyl(geos, 0xd0d7df, sx - 2.6, 0, sz - 2.4, 0.12, 3.6);
    colPS.cyl(geos, 0xd0d7df, sx + 2.6, 0, sz - 2.4, 0.12, 3.6);
    colPS.cyl(geos, 0xd0d7df, sx - 2.6, 0, sz + 2.4, 0.12, 3.6);
    colPS.cyl(geos, 0xd0d7df, sx + 2.6, 0, sz + 2.4, 0.12, 3.6);
    colPS.box(geos, 0xf7f9fb, sx, 3.75, sz - 1.1, 6.2, 0.16, 2.9, 0.22, 0, 0);
    colPS.box(geos, 0xf7f9fb, sx, 3.75, sz + 1.1, 6.2, 0.16, 2.9, -0.22, 0, 0);
    colPS.box(geos, 0xc5ced8, sx, 4.10, sz, 6.4, 0.14, 0.16);
  }
  for (const side of [-1, 1]) {
    for (let z = -1680; z <= -1530; z += 30) {
      treeSpots.push({ x: px + side * 34, z, kind: z % 60 === 0 ? 'ginkgo' : 'camphor', scale: 1.18 });
    }
  }

  buckets.walkable.push(...colPW.entries);
  buckets.detailSolid.push(...colPS.entries);

  // 2) 第四教学楼（#14042，实测 (3270.3, -1756.9), 124.2×66.7m, rotY = 0.0097）
  //    1:1 复刻照片 16_teaching_bldg_4_curved_spire.jpg：
  //    - 中央 8 层（29m）青蓝弧形玻璃幕墙主鼓筒 + 大悬挑圆环银白屋檐
  //    - 屋顶独一无二的「双立柱 + 4 层渐缩圆环钢尖顶塔」（29m -> 38.5m，一眼辨识！）
  //    - 东西完全对称 5 层（19m）米白/浅杏色教学主翼 + 北侧回廊围合翼
  const t4x = 3270.3;
  const t4z = -1756.9;
  const t4Rot = 0.0097;
  const t4Gy = sampleGroundY(mapCtx, t4x, t4z, -2.20);

  const col4Sil = createLocalCollector(t4x, t4Gy, t4z, t4Rot);
  const col4Body = createLocalCollector(t4x, t4Gy, t4z, t4Rot);
  const col4Glass = createLocalCollector(t4x, t4Gy, t4z, t4Rot);
  const col4Glow = createLocalCollector(t4x, t4Gy, t4z, t4Rot);

  const CREAM = 0xefe9de;
  const CREAM_BAND = 0xd9cbb6;
  const TEAL_GLASS = 0x2e8aa0;
  const SILVER = 0xdbe2ea;
  const DARK_TRIM = 0x3b4d5e;

  // A) 中央 8 层青蓝弧形玻璃主鼓筒（半径 15.2m，高 29.0m，纳入 silhouette 远景地标！）
  const drumZ = 14.5; // 位于南主立面正中朝向宗元后广场
  const drumH = 29.0;
  col4Sil.cyl(geos, 0x23546b, 0, 0, drumZ, 14.6, drumH, true);
  col4Glass.cyl(geos, TEAL_GLASS, 0, 2.2, drumZ, 15.05, drumH - 3.6, true);
  // 弧形幕墙 7 道白色水平环带
  for (let fl = 1; fl <= 7; fl++) {
    col4Sil.cyl(geos, CREAM, 0, fl * 3.55, drumZ, 15.32, 0.42, true);
  }
  // 底层礼仪大入口门廊雨棚与双柱
  col4Sil.box(geos, CREAM, 0, 4.4, drumZ + 16.2, 16.0, 0.72, 4.8);
  for (const pxOff of [-6.4, -2.4, 2.4, 6.4]) {
    col4Sil.cyl(geos, CREAM_BAND, pxOff, 0, drumZ + 17.6, 0.36, 4.4);
  }
  // 顶层宽大悬挑圆盘银白屋檐
  col4Sil.cyl(geos, SILVER, 0, drumH, drumZ, 17.2, 0.85, true);
  col4Sil.cyl(geos, DARK_TRIM, 0, drumH + 0.85, drumZ, 13.8, 0.75, true);

  // B) 照片 16 核心识别标志：屋顶「4 环渐缩银白钢构尖顶塔」（29.5m -> 38.8m！）
  const spireBase = drumH + 1.2;
  // 双银色结构主立柱 + 中央避雷尖针
  col4Sil.cyl(geos, SILVER, -2.2, spireBase, drumZ, 0.16, 7.6);
  col4Sil.cyl(geos, SILVER, 2.2, spireBase, drumZ, 0.16, 7.6);
  col4Sil.cyl(geos, SILVER, 0, spireBase, drumZ, 0.11, 9.6);
  // 4 道由下至上渐缩的标志性水平圆环钢构（照片 16 屋顶绝配！）
  const ringSpecs = [
    { y: spireBase + 1.5, r: 5.2 },
    { y: spireBase + 3.4, r: 4.1 },
    { y: spireBase + 5.3, r: 3.0 },
    { y: spireBase + 7.2, r: 1.9 },
  ];
  for (const rs of ringSpecs) {
    col4Sil.add(geos.torus, SILVER, 0, rs.y, drumZ, rs.r, 0.55, rs.r);
  }
  col4Glow.sphere(geos, 0x8ad8ff, 0, spireBase + 9.65, drumZ, 0.28);

  // C) 东西对称 5 层米白/浅杏色教学主翼（总宽 124.2m × 高 19.0m）
  const wingH = 19.0;
  for (const side of [-1, 1]) {
    const wx = side * 38.2;
    col4Body.groundedBox(geos, CREAM, wx, 0, 12.0, 47.8, wingH, 21.0, 0.85);
    col4Body.box(geos, CREAM_BAND, wx, wingH + 0.30, 12.0, 48.4, 0.62, 21.6);
    // 端头竖向青蓝玻璃楼梯间采光槽
    col4Glass.box(geos, TEAL_GLASS, side * 62.2, wingH * 0.5, 12.0, 0.18, wingH - 2.4, 5.2);
    // 南北立面 5 层窗带与暖杏色腰线
    for (let fl = 1; fl <= 4; fl++) {
      const fy = fl * 3.6 + 0.8;
      col4Body.box(geos, CREAM_BAND, wx, fy - 0.85, 22.62, 48.0, 0.32, 0.22);
      col4Glass.box(geos, 0x2c6078, wx, fy + 0.15, 22.62, 43.0, 1.55, 0.16);
      col4Glass.box(geos, 0x2c6078, wx, fy + 0.15, 1.38, 43.0, 1.55, 0.16);
    }
    // 东西北延围合翼（匹配 #14042 66.7m 总进深）
    col4Body.groundedBox(geos, CREAM, side * 49.5, 0, -14.5, 21.5, 18.0, 36.0, 0.85);
    for (let fl = 1; fl <= 4; fl++) {
      col4Glass.box(geos, 0x2c6078, side * 60.35, fl * 3.5 + 0.6, -14.5, 0.16, 1.45, 31.0);
    }
  }
  // 北侧教学连廊围合翼
  col4Body.groundedBox(geos, CREAM, 0, 0, -25.0, 96.0, 17.5, 16.5, 0.85);
  col4Body.box(geos, CREAM_BAND, 0, 17.8, -25.0, 96.6, 0.55, 17.1);
  for (let fl = 1; fl <= 4; fl++) {
    col4Glass.box(geos, 0x2c6078, 0, fl * 3.4 + 0.6, -33.35, 88.0, 1.45, 0.16);
  }

  buckets.silhouetteSolid.push(...col4Sil.entries);
  buckets.heroSouth.push(...col4Body.entries);
  buckets.glass.push(...col4Glass.entries);
  buckets.glow.push(...col4Glow.entries);
}

/* ============================================================================
 * 6. Zone 5 & 6 — 北岸行政办公楼群（方亭顶）+ 湖东橙红陶砖艺术楼 + 蓝顶活动馆（照片 13/14/15/12）
 * ============================================================================ */

function buildGxustLakeshoreBuildings(mapCtx, geos, buckets) {
  // -------------------------------------------------------------------------
  // A. 北岸行政办公楼群（#9961, #9959, #9960, #9919，照片 13/14：鲑鱼红/白相间 + 立体窗格/挑檐 + 方亭顶！）
  // -------------------------------------------------------------------------
  const SALMON = 0xc98c72;
  const SALMON_DEEP = 0xb5775e;
  const WHITE = 0xf2eee6;
  const WHITE_TRIM = 0xfaf8f2;
  const PLINTH = 0xc7c0b4;
  const DARK_METAL = 0x34404d;

  const northOffices = [
    { cx: 2741.7, cz: -2387.6, w: 78.0, d: 24.0, h: 24.5, rotY: 0.10, hasCrownPavilion: true },
    { cx: 2725.8, cz: -2398.7, w: 60.0, d: 20.0, h: 21.5, rotY: 0.02, hasCrownPavilion: false },
    { cx: 2737.5, cz: -2375.8, w: 66.0, d: 18.0, h: 17.5, rotY: 0.13, hasCrownPavilion: false },
    { cx: 2828.9, cz: -2401.1, w: 52.0, d: 22.0, h: 22.0, rotY: 0.06, hasCrownPavilion: false },
  ];

  for (const b of northOffices) {
    const gy = sampleGroundY(mapCtx, b.cx, b.cz, -2.20);
    const col = createLocalCollector(b.cx, gy, b.cz, b.rotY);
    const colG = createLocalCollector(b.cx, gy, b.cz, b.rotY);
    const floors = Math.max(4, Math.round(b.h / 3.55));
    const floorH = b.h / floors;

    // 台基 + 主体白墙 + 东西对称鲑鱼红陶砖主翼体块（照片 13/14 经典三段式立面！）
    col.groundedBox(geos, PLINTH, 0, 0, 0, b.w + 0.6, 0.56, b.d + 0.6, 0.85);
    col.groundedBox(geos, WHITE, 0, 0.52, 0, b.w, b.h - 0.52, b.d, 0.40);
    col.groundedBox(geos, SALMON, -b.w * 0.36, 0.52, 0, b.w * 0.24, b.h + 0.15, b.d + 0.45, 0.40);
    col.groundedBox(geos, SALMON, b.w * 0.36, 0.52, 0, b.w * 0.24, b.h + 0.15, b.d + 0.45, 0.40);

    // 凹陷屋顶板 + 四面立体女儿墙与白压顶
    const parH = 0.88;
    const parT = 0.36;
    col.box(geos, 0xc9c3b8, 0, b.h - 0.12, 0, b.w - 0.6, 0.26, b.d - 0.6);
    col.box(geos, WHITE_TRIM, 0, b.h + parH * 0.5, b.d * 0.5 - parT * 0.5, b.w + 0.6, parH, parT);
    col.box(geos, WHITE_TRIM, 0, b.h + parH * 0.5, -b.d * 0.5 + parT * 0.5, b.w + 0.6, parH, parT);
    col.box(geos, WHITE_TRIM, -b.w * 0.5 + parT * 0.5, b.h + parH * 0.5, 0, parT, parH, b.d - parT * 2);
    col.box(geos, WHITE_TRIM, b.w * 0.5 - parT * 0.5, b.h + parH * 0.5, 0, parT, parH, b.d - parT * 2);

    // 南北立面：逐层白色水平出挑腰线 + 深蓝窗带 + 通高白色窗间结构柱
    const bayCols = clamp(Math.round(b.w / 7.5), 5, 10);
    for (const side of [-1, 1]) {
      const fz = side * (b.d * 0.5 + 0.24);
      for (let fl = 1; fl < floors; fl++) {
        const fy = fl * floorH;
        col.box(geos, WHITE_TRIM, 0, fy - 0.68, fz + side * 0.10, b.w + 0.55, 0.28, 0.38);
        colG.box(geos, 0x2f4e6b, 0, fy + 0.22, fz, b.w - 4.0, 1.58, 0.14);
        col.box(geos, DARK_METAL, 0, fy + 1.06, fz + side * 0.08, b.w - 3.6, 0.12, 0.20);
      }
      // 通高竖向白色壁柱分隔窗格
      for (let ci = 1; ci < bayCols; ci++) {
        const px = -b.w * 0.46 + (ci / bayCols) * (b.w * 0.92);
        col.groundedBox(geos, WHITE_TRIM, px, 0.52, fz + side * 0.08, 0.36, b.h - 0.52, 0.34, 0.35);
      }
    }

    // 面向鹿鸣湖的底层迎宾雨棚与石阶（+Z 朝南临湖）
    const cW = 7.4;
    const cD = 2.6;
    const fzS = b.d * 0.5 + 0.22;
    col.groundedBox(geos, PLINTH, 0, 0, fzS + 0.85, cW + 0.8, 0.32, 1.7, 0.60);
    col.box(geos, WHITE_TRIM, 0, 3.85, fzS + cD * 0.5, cW + 0.5, 0.34, cD);
    col.box(geos, SALMON_DEEP, 0, 4.08, fzS + cD - 0.12, cW + 0.65, 0.16, 0.22);
    for (const px of [-cW * 0.4, cW * 0.4]) {
      col.groundedBox(geos, WHITE_TRIM, px, 0.30, fzS + cD - 0.32, 0.34, 3.55, 0.34, 0.50);
    }
    colG.box(geos, 0x25445f, 0, 1.85, fzS - 0.06, 4.2, 2.55, 0.14);

    // #9959 标志性屋顶挑檐方形观景/钟楼方亭（照片 13 & 14 背景一眼辨识，升级四角立柱+窗挺+挑檐！）
    if (b.hasCrownPavilion) {
      const py = b.h + 0.2;
      col.box(geos, WHITE, 0, py + 2.1, 0, 11.4, 4.2, 9.4);
      colG.box(geos, 0x294b68, 0, py + 2.45, 0, 11.68, 1.95, 9.68);
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          col.box(geos, WHITE_TRIM, sx * 5.65, py + 2.1, sz * 4.65, 0.52, 4.3, 0.52);
        }
      }
      for (const mx of [-2.4, 2.4]) {
        col.box(geos, DARK_METAL, mx, py + 2.45, 4.86, 0.16, 2.0, 0.16);
        col.box(geos, DARK_METAL, mx, py + 2.45, -4.86, 0.16, 2.0, 0.16);
      }
      col.box(geos, WHITE_TRIM, 0, py + 4.48, 0, 14.2, 0.52, 12.2);
      col.box(geos, SALMON_DEEP, 0, py + 4.84, 0, 14.5, 0.22, 12.5);
    }

    buckets.heroNorth.push(...col.entries);
    buckets.glass.push(...colG.entries);
  }

  // -------------------------------------------------------------------------
  // B. 鹿鸣湖东岸橙红陶砖艺术综合楼群（#10222, #10179，照片 15）+ 蓝顶活动馆（#10178，照片 12）
  // -------------------------------------------------------------------------
  const TERRA = 0xc87242;
  const TERRA_DARK = 0xb15f34;

  for (const tb of [
    { cx: 2846.3, cz: -2200.0, w: 58.0, d: 24.0, h: 19.5, rotY: 0.10 },
    { cx: 2851.7, cz: -2178.0, w: 65.0, d: 21.0, h: 17.5, rotY: 0.12 },
  ]) {
    const gy = sampleGroundY(mapCtx, tb.cx, tb.cz, -2.10);
    const col = createLocalCollector(tb.cx, gy, tb.cz, tb.rotY);
    const colG = createLocalCollector(tb.cx, gy, tb.cz, tb.rotY);
    const floors = Math.max(4, Math.round(tb.h / 3.65));
    const floorH = tb.h / floors;

    col.groundedBox(geos, PLINTH, 0, 0, 0, tb.w + 0.5, 0.52, tb.d + 0.5, 0.85);
    col.groundedBox(geos, TERRA, 0, 0.48, 0, tb.w, tb.h - 0.48, tb.d, 0.40);
    // 四面立体白色女儿墙压顶
    const pT = 0.34;
    col.box(geos, WHITE_TRIM, 0, tb.h + 0.42, tb.d * 0.5 - pT * 0.5, tb.w + 0.36, 0.84, pT);
    col.box(geos, WHITE_TRIM, 0, tb.h + 0.42, -tb.d * 0.5 + pT * 0.5, tb.w + 0.36, 0.84, pT);
    col.box(geos, WHITE_TRIM, -tb.w * 0.5 + pT * 0.5, tb.h + 0.42, 0, pT, 0.84, tb.d - pT * 2);
    col.box(geos, WHITE_TRIM, tb.w * 0.5 - pT * 0.5, tb.h + 0.42, 0, pT, 0.84, tb.d - pT * 2);

    // 阶梯退台顶部 + 白色楼梯玻璃竖井 + 白色经典三角窗楣（照片 15 倒影主景！）
    col.box(geos, TERRA_DARK, -tb.w * 0.18, tb.h + 2.2, 0, tb.w * 0.36, 4.4, tb.d * 0.72);
    col.box(geos, WHITE_TRIM, -tb.w * 0.18, tb.h + 4.55, 0, tb.w * 0.38, 0.48, tb.d * 0.76);
    colG.box(geos, 0x35536b, -tb.w * 0.18, tb.h + 2.35, tb.d * 0.36 + 0.08, tb.w * 0.28, 1.8, 0.14);
    col.box(geos, WHITE_TRIM, -tb.w * 0.5 - 0.22, 9.2, 0, 0.44, 4.2, 4.6);
    col.gable(geos, WHITE_TRIM, -tb.w * 0.5 - 0.22, 11.3, 0, 0.54, 1.5, 5.2);
    colG.box(geos, 0x32526b, -tb.w * 0.5 - 0.28, 9.2, 0, 0.16, 3.0, 3.2);
    // 南北立面白色挑檐腰线 + 深蓝窗带 + 陶砖结构壁柱
    const pilCols = clamp(Math.round(tb.w / 7.2), 5, 9);
    for (const side of [-1, 1]) {
      const fz = side * (tb.d * 0.5);
      for (let fl = 1; fl < floors; fl++) {
        const fy = fl * floorH;
        col.box(geos, WHITE_TRIM, 0, fy - 0.62, fz + side * 0.14, tb.w + 0.35, 0.24, 0.34);
        colG.box(geos, 0x324d61, 0, fy + 0.24, fz + side * 0.07, tb.w - 5.2, 1.52, 0.14);
      }
      for (let ci = 1; ci < pilCols; ci++) {
        const px = -tb.w * 0.45 + (ci / pilCols) * (tb.w * 0.90);
        col.groundedBox(geos, TERRA_DARK, px, 0.48, fz + side * 0.10, 0.44, tb.h - 0.48, 0.30, 0.35);
      }
    }
    // 底层雨棚入口（面向南 +Z 临湖步道）
    col.box(geos, WHITE_TRIM, 0, 3.65, tb.d * 0.5 + 1.25, 6.8, 0.32, 2.5);
    for (const px of [-2.8, 2.8]) {
      col.groundedBox(geos, WHITE_TRIM, px, 0, tb.d * 0.5 + 2.2, 0.32, 3.65, 0.32, 0.60);
    }

    buckets.heroNorth.push(...col.entries);
    buckets.glass.push(...colG.entries);
  }

  // #10178 球场北侧标志性「天蓝坡屋面室内活动馆」（照片 12 左侧清晰可见，升级立柱、窗挺与挑檐雨棚！）
  {
    const gy = sampleGroundY(mapCtx, 2856.6, -2150.6, -2.17);
    const col = createLocalCollector(2856.6, gy, -2150.6, 0.081);
    const colG = createLocalCollector(2856.6, gy, -2150.6, 0.081);
    col.groundedBox(geos, PLINTH, 0, 0, 0, 47.6, 0.52, 20.2, 0.80);
    col.groundedBox(geos, WHITE, 0, 0.48, 0, 47.0, 7.12, 19.6, 0.35);
    col.box(geos, WHITE_TRIM, 0, 7.55, 0, 48.2, 0.36, 20.8);
    col.gable(geos, 0x3c8ec4, 0, 7.72, 0, 48.4, 3.2, 21.0);
    col.box(geos, 0xe8eff5, 0, 10.95, 0, 48.6, 0.24, 0.42);
    for (const side of [-1, 1]) {
      const fz = side * 9.86;
      colG.box(geos, 0x2a5678, 0, 4.45, fz, 39.0, 2.75, 0.14);
      col.box(geos, DARK_METAL, 0, 4.45, fz + side * 0.08, 39.2, 0.12, 0.16);
      for (let bx = -19.5; bx <= 19.5; bx += 6.5) {
        col.groundedBox(geos, WHITE_TRIM, bx, 0.48, fz + side * 0.08, 0.46, 7.1, 0.38, 0.35);
      }
    }
    // 南侧面向球场入口雨棚
    col.box(geos, WHITE_TRIM, 0, 3.55, 11.05, 7.2, 0.30, 2.5);
    col.box(geos, 0x3c8ec4, 0, 3.78, 12.22, 7.4, 0.16, 0.20);
    for (const px of [-2.9, 2.9]) {
      col.groundedBox(geos, WHITE_TRIM, px, 0, 12.0, 0.32, 3.55, 0.32, 0.55);
    }
    buckets.heroNorth.push(...col.entries);
    buckets.glass.push(...colG.entries);
  }
}

/* ============================================================================
 * 7. Zone 11 — 全校其余 54 栋实测学院教学/实验楼、食堂实训厅与学生宿舍群
 *    全面接入 SchoolBuildingKit.js（零平板贴条灰盒：真 3D 外廊/柱网/楼梯间玻璃/阳台隔片/空调外机/屋顶太阳能！）
 * ============================================================================ */

function buildGxustRemainingCampusBuildings(mapCtx, geos, buckets) {
  // 广西科技大学专属学院与宿舍微调配色变体（同源暖阳学术色系，街区层次自然不单调）
  const PAL_ACADEMIC_WEST = {
    ...CAMPUS_PALETTES.gxustAcademic,
    wall: 0xf4efe4,
    accent: 0x3b638a,
    glass: 0x264c6e,
  };
  const PAL_ACADEMIC_EAST = {
    ...CAMPUS_PALETTES.gxustAcademic,
    wall: 0xf0eee8,
    accent: 0x45698b,
    glass: 0x2b5070,
  };
  const PAL_HALL_WORKSHOP = {
    ...CAMPUS_PALETTES.campusHallModern,
    wall: 0xedeff2,
    accent: 0x496682,
    glass: 0x2a4e6b,
  };
  const PAL_HALL_CANTEEN = {
    ...CAMPUS_PALETTES.campusHallModern,
    wall: 0xf4ece1,
    accent: 0xc27b5c,
    glass: 0x2f4d66,
  };
  const PAL_DORM_TERRACOTTA = {
    ...CAMPUS_PALETTES.gxustDormWarm,
  };
  const PAL_DORM_PEACH = {
    ...CAMPUS_PALETTES.gxustDormWarm,
    wall: 0xf3eae0,
    accent: 0xc98468,
    parapet: 0xe6dacb,
  };
  const PAL_DORM_NORTH_IVORY = {
    ...CAMPUS_PALETTES.gxustDormWarm,
    wall: 0xf1efe9,
    accent: 0x67859e,
    parapet: 0xe3e1db,
  };

  const emitBlock = (bucket, b) => {
    // 严守底座东界 X <= GXUST_PLINTH_MAX_X，必要时向西缩宽裁剪绝不越界
    let cx = b.cx;
    let w = b.w;
    const d = b.d;
    const rotY = b.rotY;
    const halfSpanX = Math.abs(Math.cos(rotY)) * (w * 0.5) + Math.abs(Math.sin(rotY)) * (d * 0.5);
    if (cx + halfSpanX > GXUST_PLINTH_MAX_X) {
      const excess = cx + halfSpanX - GXUST_PLINTH_MAX_X;
      if (w - excess < 8) return;
      w -= excess;
      cx -= excess * 0.5;
    }

    const gy = sampleGroundY(mapCtx, cx, b.cz, b.gy ?? -2.0);
    const emitTarget = { solid: bucket, glass: buckets.glass, boxGeo: geos.box };
    const slopeSkirt = b.slopeSkirt || 1.1;

    if (b.kind === 'gallery') {
      emitGalleryTeachingBlock(emitTarget, {
        cx,
        cz: b.cz,
        baseY: gy,
        w,
        d,
        h: b.h,
        rotY,
        floors: b.floors,
        slopeSkirt,
        palette: b.palette || PAL_ACADEMIC_EAST,
        hasEntrance: b.hasEntrance !== false,
        entranceSide: b.entranceSide ?? 1,
        doubleGallery: b.doubleGallery ?? (d >= 16),
        hasStairwell: b.hasStairwell !== false,
        stairSide: b.stairSide ?? 1,
      });
    } else if (b.kind === 'hall') {
      emitCampusHallOrLab(emitTarget, {
        cx,
        cz: b.cz,
        baseY: gy,
        w,
        d,
        h: b.h,
        rotY,
        floors: b.floors,
        slopeSkirt,
        palette: b.palette || PAL_HALL_CANTEEN,
        hasEntrance: b.hasEntrance !== false,
        entranceSide: b.entranceSide ?? 1,
        hasLouvers: b.hasLouvers !== false,
      });
      // #13969 工程实训中心：在精雕大跨立面顶叠加标志性浅灰双坡钢屋面
      if (b.isWorkshop) {
        const wCol = createLocalCollector(cx, gy, b.cz, rotY);
        wCol.gable(geos, 0x8d9aa8, 0, b.h + 0.55, 0, w - 0.6, 2.55, d - 0.6);
        wCol.box(geos, 0xd8e0e8, 0, b.h + 3.12, 0, w - 0.5, 0.22, 0.44);
        bucket.push(...wCol.entries);
      }
    } else {
      emitDormitoryBlock(emitTarget, {
        cx,
        cz: b.cz,
        baseY: gy,
        w,
        d,
        h: b.h,
        rotY,
        floors: b.floors,
        slopeSkirt,
        palette: b.palette || PAL_DORM_TERRACOTTA,
        hasEntrance: b.hasEntrance !== false,
        entranceSide: b.entranceSide ?? 1,
        balconyBothSides: b.balconyBothSides !== false,
        hasSolarHeaters: b.hasSolarHeaters !== false,
        hasStairwell: b.hasStairwell !== false,
      });
    }
  };

  // A. 东北学院教学楼群、工程实训/食堂大厅与学生宿舍组团（39 栋，0 平板灰盒！）
  const eastCluster = [
    // 西北紧邻西门一教北翼学院楼（西大门视野左翼清晰可见外廊+楼梯间！）
    { cx: 2492.7, cz: -2398.4, w: 27.9, d: 17.0, rotY: -1.5708, h: 17.5, kind: 'gallery', palette: PAL_ACADEMIC_WEST, entranceSide: 1, doubleGallery: true }, // #9918

    // 图书馆东北侧北排学生宿舍（3 栋，象牙白+蓝灰阳台栏板+屋顶太阳能阵列）
    { cx: 2917.7, cz: -2376.5, w: 54.5, d: 14.3, rotY: 3.1379, h: 21.0, kind: 'dorm', palette: PAL_DORM_NORTH_IVORY, entranceSide: -1 }, // #10216
    { cx: 2917.4, cz: -2344.5, w: 53.1, d: 10.2, rotY: -3.1378, h: 21.0, kind: 'dorm', palette: PAL_DORM_NORTH_IVORY, entranceSide: -1 }, // #10217
    { cx: 2912.8, cz: -2310.8, w: 42.5, d: 10.8, rotY: -3.1392, h: 21.0, kind: 'dorm', palette: PAL_DORM_NORTH_IVORY, entranceSide: -1 }, // #10218

    // 图书馆正东围合式外廊学院教学/实验楼群（4 栋）
    { cx: 2904.7, cz: -2265.5, w: 33.3, d: 27.1, rotY: -1.4757, h: 20.5, kind: 'gallery', palette: PAL_ACADEMIC_EAST, entranceSide: 1, doubleGallery: true }, // #10220
    { cx: 2932.3, cz: -2268.7, w: 33.4, d: 28.8, rotY: 1.6623, h: 20.5, kind: 'gallery', palette: PAL_ACADEMIC_EAST, entranceSide: 1, doubleGallery: true }, // #10221
    { cx: 2940.5, cz: -2209.5, w: 30.0, d: 26.9, rotY: 1.6491, h: 20.5, kind: 'gallery', palette: PAL_ACADEMIC_EAST, entranceSide: 1, doubleGallery: true }, // #10223
    { cx: 2914.4, cz: -2206.9, w: 29.5, d: 25.6, rotY: -1.4848, h: 20.5, kind: 'gallery', palette: PAL_ACADEMIC_EAST, entranceSide: 1, doubleGallery: true }, // #10224
    { cx: 2932.0, cz: -2169.3, w: 52.6, d: 12.8, rotY: 0.0801, h: 21.0, kind: 'dorm', palette: PAL_DORM_NORTH_IVORY, entranceSide: 1 }, // #10180

    // 东区工科教学实验楼群 + 大跨实训大厅（修正 #13989 112m->22m / #13987 44m->22m！）
    { cx: 2989.5, cz: -2345.3, w: 41.5, d: 18.6, rotY: 0.0072, h: 22.0, kind: 'gallery', palette: PAL_ACADEMIC_EAST, entranceSide: 1, doubleGallery: true }, // #13987
    { cx: 2980.1, cz: -2313.3, w: 45.3, d: 24.0, rotY: -1.5576, h: 22.0, kind: 'gallery', palette: PAL_ACADEMIC_EAST, entranceSide: 1, doubleGallery: true }, // #13988
    { cx: 3016.3, cz: -2294.0, w: 40.9, d: 22.8, rotY: -0.0123, h: 22.0, kind: 'gallery', palette: PAL_ACADEMIC_EAST, entranceSide: 1, doubleGallery: true }, // #13989
    { cx: 3044.0, cz: -2292.0, w: 88.0, d: 26.0, rotY: 2.1809, h: 16.5, kind: 'hall', palette: PAL_ACADEMIC_EAST, entranceSide: 1 }, // #13990 大型实验/综合礼堂
    { cx: 3004.8, cz: -2244.1, w: 63.4, d: 26.8, rotY: 0.0016, h: 9.5, kind: 'hall', palette: PAL_HALL_WORKSHOP, entranceSide: 1, isWorkshop: true }, // #13969 工程实训中心

    // 东区北段学生宿舍排楼（5 栋）
    { cx: 2992.9, cz: -2202.5, w: 51.5, d: 10.5, rotY: -3.0342, h: 20.5, kind: 'dorm', palette: PAL_DORM_NORTH_IVORY, entranceSide: -1 }, // #14022
    { cx: 3054.3, cz: -2207.7, w: 49.7, d: 12.0, rotY: 0.1073, h: 20.5, kind: 'dorm', palette: PAL_DORM_NORTH_IVORY, entranceSide: 1 }, // #14023
    { cx: 2991.1, cz: -2168.2, w: 47.6, d: 13.7, rotY: 0.0697, h: 20.5, kind: 'dorm', palette: PAL_DORM_NORTH_IVORY, entranceSide: 1 }, // #13970
    { cx: 3055.2, cz: -2175.0, w: 59.9, d: 12.8, rotY: -3.0511, h: 20.5, kind: 'dorm', palette: PAL_DORM_NORTH_IVORY, entranceSide: -1 }, // #13971
    { cx: 3083.3, cz: -2152.2, w: 50.9, d: 11.2, rotY: 0.0809, h: 16.0, kind: 'dorm', palette: PAL_DORM_NORTH_IVORY, entranceSide: 1 }, // #14024

    // 栗园山南麓坡地学生宿舍组团（保留深基础 slopeSkirt 绝不悬空！）
    { cx: 3085.7, cz: -1928.5, w: 63.1, d: 12.2, rotY: -2.8555, h: 17.5, kind: 'dorm', palette: PAL_DORM_TERRACOTTA, entranceSide: -1, slopeSkirt: 4.5 }, // #13986
    { cx: 3159.2, cz: -1903.6, w: 47.7, d: 12.0, rotY: 0.0021, h: 19.5, kind: 'dorm', palette: PAL_DORM_PEACH, entranceSide: 1, slopeSkirt: 2.2 }, // #14040
    { cx: 3168.7, cz: -1871.2, w: 51.8, d: 12.2, rotY: 0.0019, h: 20.0, kind: 'dorm', palette: PAL_DORM_TERRACOTTA, entranceSide: 1 }, // #14010
    { cx: 3168.2, cz: -1837.0, w: 52.6, d: 13.6, rotY: -3.1378, h: 20.0, kind: 'dorm', palette: PAL_DORM_PEACH, entranceSide: -1 }, // #14012
    { cx: 3186.6, cz: -1938.1, w: 70.5, d: 10.2, rotY: 0.0028, h: 20.0, kind: 'dorm', palette: PAL_DORM_TERRACOTTA, entranceSide: 1, slopeSkirt: 2.0 }, // #14025

    // 东北扩建学生食堂双厅 + 东区学生宿舍排楼（X = 3199..3335）
    { cx: 3221.3, cz: -2025.0, w: 51.6, d: 30.4, rotY: 1.5708, h: 17.0, kind: 'hall', palette: PAL_HALL_CANTEEN, entranceSide: 1, slopeSkirt: 2.0 }, // #13972 学生食堂北厅
    { cx: 3249.3, cz: -2013.1, w: 63.4, d: 36.8, rotY: -1.5708, h: 14.5, kind: 'hall', palette: PAL_HALL_CANTEEN, entranceSide: 1, slopeSkirt: 2.0 }, // #13991 学生食堂主厅
    { cx: 3199.2, cz: -1967.6, w: 55.8, d: 14.5, rotY: 0.0018, h: 20.0, kind: 'dorm', palette: PAL_DORM_PEACH, entranceSide: 1, slopeSkirt: 1.8 }, // #13973
    { cx: 3262.7, cz: -1967.0, w: 48.6, d: 13.0, rotY: 0.0021, h: 20.0, kind: 'dorm', palette: PAL_DORM_TERRACOTTA, entranceSide: 1, slopeSkirt: 1.8 }, // #13974
    { cx: 3287.6, cz: -1932.8, w: 47.4, d: 10.5, rotY: 0.0021, h: 20.0, kind: 'dorm', palette: PAL_DORM_PEACH, entranceSide: 1, slopeSkirt: 1.5 }, // #14026
    { cx: 3220.3, cz: -1903.4, w: 51.5, d: 12.8, rotY: 0.0019, h: 20.0, kind: 'dorm', palette: PAL_DORM_TERRACOTTA, entranceSide: 1 }, // #14009
    { cx: 3303.6, cz: -1903.3, w: 53.8, d: 11.5, rotY: 0.0019, h: 20.0, kind: 'dorm', palette: PAL_DORM_PEACH, entranceSide: 1 }, // #14041
    { cx: 3242.6, cz: -1869.8, w: 54.3, d: 14.6, rotY: 0.0018, h: 20.0, kind: 'dorm', palette: PAL_DORM_TERRACOTTA, entranceSide: 1 }, // #14011
    { cx: 3305.1, cz: -1869.8, w: 50.4, d: 12.8, rotY: 0.0020, h: 20.0, kind: 'dorm', palette: PAL_DORM_PEACH, entranceSide: 1 }, // #14015
    { cx: 3240.4, cz: -1837.5, w: 50.1, d: 14.1, rotY: 0.0020, h: 20.0, kind: 'dorm', palette: PAL_DORM_TERRACOTTA, entranceSide: 1 }, // #14013
    { cx: 3306.9, cz: -1837.1, w: 55.4, d: 14.5, rotY: -3.1380, h: 20.0, kind: 'dorm', palette: PAL_DORM_PEACH, entranceSide: -1 }, // #14014

    // 东区学院外廊教学实验楼群（X = 3425..3478，现代洁白灰蓝学院外廊风！）
    { cx: 3438.2, cz: -1691.0, w: 35.5, d: 23.0, rotY: -1.5708, h: 17.5, kind: 'gallery', palette: PAL_ACADEMIC_EAST, entranceSide: 1, doubleGallery: true }, // #14070
    { cx: 3447.3, cz: -1647.5, w: 39.8, d: 20.6, rotY: 0.0025, h: 17.5, kind: 'gallery', palette: PAL_ACADEMIC_EAST, entranceSide: 1, doubleGallery: true }, // #14051
    { cx: 3452.8, cz: -1596.5, w: 49.3, d: 21.8, rotY: 0.0020, h: 17.5, kind: 'gallery', palette: PAL_ACADEMIC_EAST, entranceSide: 1, doubleGallery: true }, // #14052
    { cx: 3450.9, cz: -1563.1, w: 46.5, d: 18.2, rotY: 0.0022, h: 17.5, kind: 'gallery', palette: PAL_ACADEMIC_EAST, entranceSide: 1, doubleGallery: true }, // #14053
  ];
  for (const b of eastCluster) emitBlock(buckets.campusEast, b);

  // B. 西门南侧学院教学楼 + 西区学生与教工宿舍组团（15 栋，全量精雕 3D 外廊/阳台/屋顶太阳能！）
  const westDorms = [
    // #10167 紧邻西大门右侧第一栋学院楼（mh_3 / mh_4 西门人眼视图右翼门面！3层外廊学院楼+雨棚+楼梯间！）
    { cx: 2458.6, cz: -2210.2, w: 42.3, d: 18.0, rotY: 2.6343, h: 10.5, floors: 3, kind: 'gallery', palette: PAL_ACADEMIC_WEST, entranceSide: 1, doubleGallery: true }, // #10167
    // #10168 二教南侧 88.6m 宏伟外廊学院教学主楼（西门大道清晰可见！）
    { cx: 2526.6, cz: -2182.1, w: 88.6, d: 19.9, rotY: -3.0283, h: 22.0, kind: 'gallery', palette: PAL_ACADEMIC_WEST, entranceSide: 1, doubleGallery: true }, // #10168

    // 西区学生与教工公寓宿舍群（13 栋：暖米白+陶红阳台分户隔片+深铁艺栏杆+空调外机+屋顶太阳能热水器！）
    { cx: 2502.0, cz: -2124.8, w: 34.2, d: 21.9, rotY: -3.0913, h: 22.0, kind: 'dorm', palette: PAL_DORM_TERRACOTTA, entranceSide: 1 }, // #10209
    { cx: 2516.1, cz: -2065.2, w: 42.8, d: 19.4, rotY: -3.1393, h: 22.0, kind: 'dorm', palette: PAL_DORM_PEACH, entranceSide: -1 }, // #10169
    { cx: 2565.9, cz: -2071.0, w: 43.7, d: 20.0, rotY: 0.0023, h: 22.0, kind: 'dorm', palette: PAL_DORM_TERRACOTTA, entranceSide: 1 }, // #10170
    { cx: 2524.7, cz: -2004.4, w: 47.2, d: 20.9, rotY: -3.1395, h: 22.0, kind: 'dorm', palette: PAL_DORM_PEACH, entranceSide: -1 }, // #10171
    { cx: 2527.2, cz: -1953.2, w: 45.6, d: 22.1, rotY: -3.1394, h: 22.0, kind: 'dorm', palette: PAL_DORM_TERRACOTTA, entranceSide: -1 }, // #10172
    { cx: 2591.5, cz: -1952.6, w: 45.6, d: 20.9, rotY: 0.0022, h: 22.0, kind: 'dorm', palette: PAL_DORM_PEACH, entranceSide: 1 }, // #10173
    { cx: 2620.7, cz: -2061.2, w: 40.6, d: 11.4, rotY: 0.0025, h: 20.0, kind: 'dorm', palette: PAL_DORM_TERRACOTTA, entranceSide: 1 }, // #10215
    { cx: 2622.8, cz: -2029.0, w: 38.1, d: 13.0, rotY: -3.1390, h: 20.0, kind: 'dorm', palette: PAL_DORM_PEACH, entranceSide: -1 }, // #10176
    { cx: 2670.8, cz: -2032.0, w: 40.2, d: 17.7, rotY: -3.1366, h: 20.0, kind: 'dorm', palette: PAL_DORM_TERRACOTTA, entranceSide: -1 }, // #10214
    { cx: 2674.9, cz: -1999.8, w: 45.3, d: 13.0, rotY: -3.1394, h: 20.0, kind: 'dorm', palette: PAL_DORM_PEACH, entranceSide: -1 }, // #10174
    { cx: 2662.7, cz: -1970.0, w: 55.4, d: 11.6, rotY: -3.1398, h: 20.0, kind: 'dorm', palette: PAL_DORM_TERRACOTTA, entranceSide: -1 }, // #10212
    { cx: 2655.9, cz: -1945.4, w: 64.5, d: 13.5, rotY: 0.0031, h: 20.0, kind: 'dorm', palette: PAL_DORM_PEACH, entranceSide: 1 }, // #10175
    { cx: 2717.2, cz: -1969.9, w: 36.5, d: 21.9, rotY: -0.0425, h: 22.0, kind: 'dorm', palette: PAL_DORM_TERRACOTTA, entranceSide: 1 }, // #10210
  ];
  for (const b of westDorms) emitBlock(buckets.campusWest, b);
}

/* ============================================================================
 * 8. 主工厂：createGxustWenchangCampus
 * ============================================================================ */

export function createGxustWenchangCampus({ mapCtx = null, school } = {}) {
  const group = new THREE.Group();
  group.name = 'PublicSchoolCampus_gxust-wenchang';

  const silhouetteGroup = new THREE.Group();
  silhouetteGroup.name = 'SchoolSilhouette_gxust-wenchang';

  const detailGroup = new THREE.Group();
  detailGroup.name = 'SchoolDetail_gxust-wenchang';

  group.add(silhouetteGroup, detailGroup);

  const geos = getGxustGeos();
  const mats = getGxustMaterials();

  const buckets = {
    silhouetteSolid: [],
    heroNorth: [],
    heroSouth: [],
    campusEast: [],
    campusWest: [],
    walkable: [],
    rooftopDeck: [],
    rooftopParapet: [],
    detailSolid: [],
    perimeterFence: [],
    glass: [],
    glow: [],
    signage: [],
    roofSign: [],
    poolTile: [],
  };

  const treeSpots = [
    // 图书馆周边、体育馆周边、三教与宗元广场林荫乔木与银杏
    { x: 2786, z: -2256, kind: 'camphor', scale: 1.15 },
    { x: 2806, z: -2254, kind: 'ginkgo', scale: 1.10 },
    { x: 2854, z: -2254, kind: 'ginkgo', scale: 1.15 },
    { x: 2874, z: -2260, kind: 'camphor', scale: 1.10 },
    { x: 2610, z: -2315, kind: 'camphor', scale: 1.25 },
    { x: 2625, z: -2280, kind: 'ginkgo', scale: 1.15 },
    { x: 2615, z: -2245, kind: 'camphor', scale: 1.20 },
    { x: 3038, z: -1865, kind: 'camphor', scale: 1.10 },
    { x: 3038, z: -1775, kind: 'camphor', scale: 1.15 },
    { x: 3128, z: -1755, kind: 'ginkgo', scale: 1.15 },
    { x: 3122, z: -1680, kind: 'camphor', scale: 1.15 },
    { x: 3122, z: -1625, kind: 'camphor', scale: 1.15 },
    { x: 3052, z: -1480, kind: 'camphor', scale: 1.20 },
    { x: 3052, z: -1420, kind: 'ginkgo', scale: 1.15 },
    { x: 3052, z: -1360, kind: 'camphor', scale: 1.20 },
    { x: 3052, z: -1300, kind: 'palm', scale: 1.20 },
    { x: 3052, z: -1245, kind: 'palm', scale: 1.20 },
    { x: 3425, z: -1480, kind: 'camphor', scale: 1.20 },
    { x: 3425, z: -1420, kind: 'ginkgo', scale: 1.15 },
    { x: 3425, z: -1340, kind: 'camphor', scale: 1.20 },
    { x: 3425, z: -1275, kind: 'palm', scale: 1.20 },
    { x: 2560, z: -2280, kind: 'ginkgo', scale: 1.10 },
    { x: 2575, z: -2308, kind: 'ginkgo', scale: 1.12 },
    { x: 2590, z: -2272, kind: 'camphor', scale: 1.15 },
  ];

  // 按全部实测片区 1:1 装配完整东西校园建筑与景观（西至东环西大门 2384，东至学院东界 3586）
  const gateRes = buildGxustWestGate(mapCtx, geos, buckets, treeSpots);
  const plazaRes = buildGxustWestFlagPlaza(mapCtx, geos, buckets, treeSpots);
  buildLumingLakeLandmarks(mapCtx, geos, buckets, treeSpots);
  buildGxustLibrary(mapCtx, geos, buckets);
  buildGxustTeaching1And2(mapCtx, geos, buckets);
  buildGxustLakeshoreBuildings(mapCtx, geos, buckets);
  buildGxustAthleticsAndCourts(mapCtx, geos, buckets, treeSpots);
  buildGxustGymnasium(mapCtx, geos, buckets);
  buildGxustThirdTeachingBldg(mapCtx, geos, buckets);
  const southRes = buildGxustSouthGateAndZongyuanPlaza(mapCtx, geos, buckets, treeSpots);
  const tbRes = buildGxustKejiaoCenter(mapCtx, school, geos, buckets, group);
  buildGxustStarPlazaAndTeaching4(mapCtx, geos, buckets, treeSpots);
  buildGxustRemainingCampusBuildings(mapCtx, geos, buckets);
  buildGxustPerimeterWall(mapCtx, geos, buckets);

  function mountMerged(parent, entries, mat, name, opts = {}) {
    if (!entries || entries.length === 0) return null;
    const mergedGeo = mergeWithVertexColors(entries, { name: `${name}_Geo` });
    if (!mergedGeo) return null;
    const mesh = new THREE.Mesh(mergedGeo, mat);
    mesh.name = name;
    mesh.castShadow = Boolean(opts.castShadow);
    mesh.receiveShadow = opts.receiveShadow !== false;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    mesh.userData.walkable = Boolean(opts.walkable);
    mesh.userData.obstacle = Boolean(opts.obstacle);
    if (opts.isThinBarrier) mesh.userData.isThinBarrier = true;
    if (opts.skipOutline) mesh.userData.skipAnimeOutline = true;
    parent.add(mesh);
    return mesh;
  }

  // --- 远景天际线与校门组（<= 1450m 可见）---
  mountMerged(silhouetteGroup, buckets.silhouetteSolid, mats.solidMat, 'Gxust_SilhouetteGatesAndTowers', {
    castShadow: true, receiveShadow: true, walkable: false, obstacle: true,
  });
  mountMerged(silhouetteGroup, buckets.heroNorth, mats.solidMat, 'Gxust_HeroBuildingsNorth', {
    castShadow: true, receiveShadow: true, walkable: false, obstacle: true,
  });
  mountMerged(silhouetteGroup, buckets.heroSouth, mats.solidMat, 'Gxust_HeroBuildingsSouth', {
    castShadow: true, receiveShadow: true, walkable: false, obstacle: true,
  });
  mountMerged(silhouetteGroup, buckets.campusEast, mats.solidMat, 'Gxust_CampusAcademicEast', {
    castShadow: false, receiveShadow: true, walkable: false, obstacle: true,
  });
  mountMerged(silhouetteGroup, buckets.campusWest, mats.solidMat, 'Gxust_CampusDormsWest', {
    castShadow: false, receiveShadow: true, walkable: false, obstacle: true,
  });
  mountMerged(silhouetteGroup, buckets.signage, mats.signMat, 'Gxust_SignageAtlasMesh', {
    castShadow: false, receiveShadow: true, walkable: false, obstacle: false,
  });
  mountMerged(silhouetteGroup, buckets.roofSign, mats.kejiaoRoofSignMat, 'Gxust_KejiaoRoofSignMesh', {
    castShadow: false, receiveShadow: false, walkable: false, obstacle: false, skipOutline: true,
  });

  // --- 近中景细部与可行走面（<= 950m 可见，天台 walkable 网格常驻物理注册）---
  mountMerged(detailGroup, buckets.walkable, mats.walkableMat, 'Gxust_WalkablePlazasAndSports', {
    castShadow: false, receiveShadow: true, walkable: true, obstacle: false,
  });
  mountMerged(detailGroup, buckets.rooftopDeck, mats.walkableMat, 'SchoolRooftopWalkableDeck_gxust-wenchang', {
    castShadow: false, receiveShadow: true, walkable: true, obstacle: false,
  });
  mountMerged(detailGroup, buckets.rooftopParapet, mats.solidMat, 'SchoolRooftopParapet_gxust-wenchang', {
    castShadow: false, receiveShadow: true, walkable: false, obstacle: true, isThinBarrier: true,
  });
  mountMerged(detailGroup, buckets.detailSolid, mats.solidMat, 'Gxust_CampusDetailProps', {
    castShadow: false, receiveShadow: true, walkable: false, obstacle: true,
  });
  mountMerged(detailGroup, buckets.perimeterFence, mats.solidMat, 'Gxust_PerimeterFenceRails', {
    castShadow: false, receiveShadow: true, walkable: false, obstacle: true, isThinBarrier: true,
  });
  mountMerged(detailGroup, buckets.glass, mats.glassMat, 'Gxust_GlassCurtains', {
    castShadow: false, receiveShadow: false, walkable: false, obstacle: false, skipOutline: true,
  });
  mountMerged(detailGroup, buckets.glow, mats.glowMat, 'Gxust_NightGlowAccents', {
    castShadow: false, receiveShadow: false, walkable: false, obstacle: false, skipOutline: true,
  });
  mountMerged(detailGroup, buckets.poolTile, mats.poolMat, 'Gxust_ReflectingPoolMesh', {
    castShadow: false, receiveShadow: true, walkable: false, obstacle: false, skipOutline: true,
  });

  // 实例化乔木、银杏与棕榈群
  const treesGroup = buildGxustInstancedTrees(mapCtx, treeSpots, mats);
  detailGroup.add(treesGroup);

  // 动态件 1：西门升旗广场 & 宗元广场汉白玉升旗台双迎风飘扬五星红旗
  const flagPivot = new THREE.Group();
  flagPivot.name = 'SchoolFlagPivot_gxust-wenchang';
  flagPivot.position.set(plazaRes.flagAnchor.x, plazaRes.flagAnchor.y, plazaRes.flagAnchor.z);
  flagPivot.rotation.y = plazaRes.flagAnchor.rotY;
  const flagMesh = new THREE.Mesh(geos.flagGeo, mats.flagMat);
  flagMesh.name = 'SchoolFlagMesh_gxust-wenchang';
  flagMesh.userData.walkable = false;
  flagMesh.userData.obstacle = false;
  flagPivot.add(flagMesh);
  detailGroup.add(flagPivot);

  const southFlagPivot = new THREE.Group();
  southFlagPivot.name = 'SchoolSouthFlagPivot_gxust-wenchang';
  southFlagPivot.position.set(
    southRes.southFlagAnchor.x,
    southRes.southFlagAnchor.y,
    southRes.southFlagAnchor.z
  );
  southFlagPivot.rotation.y = southRes.southFlagAnchor.rotY;
  const southFlagMesh = new THREE.Mesh(geos.flagGeo, mats.flagMat);
  southFlagMesh.name = 'SchoolSouthFlagMesh_gxust-wenchang';
  southFlagMesh.userData.walkable = false;
  southFlagMesh.userData.obstacle = false;
  southFlagPivot.add(southFlagMesh);
  detailGroup.add(southFlagPivot);

  // 动态件 2：西门广场 & 宗元广场双校园大广播声波脉冲光环
  const paPulseRing = new THREE.Mesh(geos.torus, mats.paPulseMat);
  paPulseRing.name = 'SchoolPaPulseRing_gxust-wenchang';
  paPulseRing.position.set(plazaRes.paSpeakerPos.x, plazaRes.paSpeakerPos.y, plazaRes.paSpeakerPos.z);
  paPulseRing.visible = false;
  paPulseRing.userData.walkable = false;
  paPulseRing.userData.obstacle = false;
  paPulseRing.userData.skipAnimeOutline = true;
  detailGroup.add(paPulseRing);

  const southPaPulseRing = new THREE.Mesh(geos.torus, mats.paPulseMat);
  southPaPulseRing.name = 'SchoolSouthPaPulseRing_gxust-wenchang';
  southPaPulseRing.position.set(
    southRes.southPaSpeakerPos.x,
    southRes.southPaSpeakerPos.y,
    southRes.southPaSpeakerPos.z
  );
  southPaPulseRing.visible = false;
  southPaPulseRing.userData.walkable = false;
  southPaPulseRing.userData.obstacle = false;
  southPaPulseRing.userData.skipAnimeOutline = true;
  detailGroup.add(southPaPulseRing);
  const paPulseRings = [paPulseRing, southPaPulseRing];

  // 校区边界范围（完整东扩至 X = 3592，从万象城/文昌路/东区靠近永不误裁）
  const bboxMinX = 2380, bboxMaxX = 3592, bboxMinZ = -2435, bboxMaxZ = -1158;
  let elapsed = 0;
  let lastNight = -1;
  let pulseTimer = 0;

  function triggerBroadcastPulse(durationSec = 9.0) {
    pulseTimer = Math.max(pulseTimer, durationSec);
    return true;
  }

  function update(dt = 0.016, nightFactor = 0, cameraPos = null, isBroadcastActive = false) {
    const safeDt = clamp(Number.isFinite(dt) ? dt : 0.016, 0.001, 0.1);
    elapsed += safeDt;
    const nf = clamp(Number.isFinite(nightFactor) ? nightFactor : 0, 0, 1);

    if (Math.abs(nf - lastNight) > 0.01) {
      lastNight = nf;
      mats.solidMat.emissiveIntensity = 0.14 * (1 - nf * 0.72);
      mats.glowMat.emissiveIntensity = 0.35 + nf * 1.45;
      mats.signMat.emissiveIntensity = 0.08 + nf * 0.52;
      mats.kejiaoRoofSignMat.emissiveIntensity = 0.14 + nf * 0.85;
    }

    let showSil = true;
    let showDet = true;
    if (cameraPos && Number.isFinite(cameraPos.x) && Number.isFinite(cameraPos.z)) {
      const dx = cameraPos.x < bboxMinX ? bboxMinX - cameraPos.x : cameraPos.x > bboxMaxX ? cameraPos.x - bboxMaxX : 0;
      const dz = cameraPos.z < bboxMinZ ? bboxMinZ - cameraPos.z : cameraPos.z > bboxMaxZ ? cameraPos.z - bboxMaxZ : 0;
      const edgeDist = Math.hypot(dx, dz);
      showSil = edgeDist <= 1450;
      showDet = edgeDist <= 950;
    }

    group.visible = showSil;
    silhouetteGroup.visible = showSil;
    detailGroup.visible = showSil && showDet;

    if (showSil && showDet) {
      const phase = elapsed * 2.1;
      const sway = Math.sin(phase) * 0.16 + Math.sin(phase * 2.3) * 0.05;
      const flutter = Math.sin(phase * 1.6) * 0.035;
      flagPivot.rotation.y = plazaRes.flagAnchor.rotY + sway;
      flagMesh.rotation.z = flutter;
      southFlagPivot.rotation.y = southRes.southFlagAnchor.rotY + sway * 0.92;
      southFlagMesh.rotation.z = Math.sin(phase * 1.6 + 0.7) * 0.035;

      const pulsing = Boolean(isBroadcastActive) || pulseTimer > 0;
      if (pulseTimer > 0) pulseTimer = Math.max(0, pulseTimer - safeDt);
      if (pulsing) {
        const p = (elapsed * 1.45) % 1.0;
        const s = 0.7 + p * 4.5;
        const rx = Math.sin(elapsed * 2.4) * 0.28;
        const rz = Math.cos(elapsed * 1.9) * 0.28;
        for (let ri = 0; ri < paPulseRings.length; ri++) {
          const ring = paPulseRings[ri];
          ring.visible = true;
          ring.scale.set(s, s, s);
          ring.rotation.x = rx;
          ring.rotation.z = rz;
        }
      } else {
        if (paPulseRing.visible) paPulseRing.visible = false;
        if (southPaPulseRing.visible) southPaPulseRing.visible = false;
      }
    } else if (pulseTimer > 0) {
      pulseTimer = Math.max(0, pulseTimer - safeDt);
    }
  }

  const meta = {
    id: school?.id || 'gxust-wenchang',
    districtId: school?.districtId || 'school_001',
    name: school?.name || '广西科技大学(文昌校区)',
    shortName: school?.shortName || '广西科大',
    englishName: school?.englishName || 'GUANGXI UNIVERSITY OF SCIENCE AND TECHNOLOGY',
    tier: school?.tier || 'university',
    district: school?.district || '城中区',
    crafted: true,
    gateStyle: 'gxust-wenchang-1to1',
    motto: school?.motto || '求真近道，明德致新',
    founded: school?.founded || '1958年',
    landmarkTag: school?.landmarkTag || '南大门(万象城对面) · 宗元广场 · 科教中心 · 西大门 · 鹿鸣湖 · 图书馆',
    trivia: school?.trivia || '',
    palette: school?.palette || {},
    gatePos: southRes.southGatePos,
    gateYaw: 0,
    southGatePos: southRes.southGatePos,
    southGateTeleportPos: southRes.southGateTeleportPos,
    southGateTeleportYaw: southRes.southGateTeleportYaw,
    teleportPos: southRes.southGateTeleportPos,
    teleportYaw: southRes.southGateTeleportYaw,
    westGatePos: gateRes.gatePos,
    westGateYaw: gateRes.gateYaw,
    plazaPos: southRes.zongyuanPlazaPos,
    paSpeakerPos: southRes.southPaSpeakerPos,
    westPlazaPos: plazaRes.plazaPos,
    westPaSpeakerPos: plazaRes.paSpeakerPos,
    doorPos: tbRes.doorPos,
    doorYaw: tbRes.doorYaw,
    rooftopSpawnPos: tbRes.rooftopSpawnPos,
    rooftopSpawnYaw: tbRes.rooftopSpawnYaw,
    rooftopExitPos: tbRes.rooftopExitPos,
    rooftopExitYaw: tbRes.rooftopExitYaw,
    rooftopBounds: tbRes.rooftopBounds,
  };

  const assetMetrics = measureAsset(group);

  return {
    id: meta.id,
    group,
    meta,
    update,
    triggerBroadcastPulse,
    metrics: assetMetrics,
    dispose() {
      safeDisposeInstance(group, { removeFromParent: true });
    },
  };
}
