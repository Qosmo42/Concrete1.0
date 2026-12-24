import { POOL_HALLS } from './billiards/PoolPlan.js';
export { POOL_HALLS };
import { addBench } from './RestSpots.js';
import * as THREE from 'three';
import { BOWL, GALLERY, JUMP, LAGOON } from './landmarks/luobozhou-sunset-bar/ClubPlan.js';
import { getAnimeToonGradient } from '../engine/ClayToonMaterials.js';
import {
  getOrCreateCached,
  markShared,
  mergeWithVertexColors,
} from '../player/ProceduralAssetUtils.js';
import { getRealisticTreeBundle } from './urban/RealisticFoliageHelper.js';

/**
 * 网上柳州（LIUZHOU ONLINE）· 全城玩法场地统一规划总图与微广场构造器（CityVenueMasterPlan）
 *
 * 永久城市规划铁律：
 * 1. 所有固定地标/文娱/休闲场馆（如萝卜洲紫荆海岛落日酒吧及未来规划的滨江/商业设施）均在此集中规划注册，
 *    严格贴合真实岛岸线、建筑立面、商业骑楼或滨江驳岸栏杆轴线落位，严禁孤立裸露在空旷步行广场正中央。
 * 2. 保护风情港中心广场直望音乐喷泉、百里柳江江心视线与五星步行街五角星城雕前核心步行通道。
 * 3. 提供可复用手工微广场基座构造器（buildVenueMicroPlazaSurround）：倒角花岗岩地台 + 拼花地砖 + 两侧石砌花坛 +
 *    RealisticFoliageHelper 镂空叶卡花木 [0 球体棒棒糖树] + 雪松木条长椅 + 暖光草坪灯柱 [0 动态光源]。
 * 4. 严格遵守 Art-Style Contract（100% MeshToonMaterial(crisp3) + 0 MeshStandardMaterial + 0 动态光 + 0 Emoji）
 *    与 Collision Contract（平地台 walkable=true/obstacle=false，花坛/护墙 obstacle=true，长椅/灯柱 isThinBarrier=true，
 *    并返回精确 obstacleBoxes 供调用方注册 WorldCollision.setDynamicOBB）。
 */

// 无硬质占地的寻访点与家具上的纸船，和街区模型、联机约见及手记导航共用坐标。
export { FISHING_CLUB_INFO, FISHING_SPOTS } from '../game/fishing/FishingPlan.js';
export { NOTES_TARGETS, PAPER_BOATS } from '../game/NotesWalk.js';
export { EXCURSION_ANCHOR, LD_STOP, PORT_STOP } from './landmarks/liudong/LiudongPlan.js';

const MP_GEO_CACHE = new Map();
const MP_MAT_CACHE = new Map();

// 复古柳州 × 吉卜力统一微广场建筑色板（对齐 art-style-contract.md §4）
const MP_PALETTE = Object.freeze({
  curbStone: 0xd8d0c2,      // 暖灰花岗岩压边
  curbShadow: 0xbcb3a3,     // 压边倒角暗面
  paverWarm: 0xeae1d1,      // 浅暖砂岩主铺装
  paverLight: 0xf4ede0,     // 象牙石拼花块
  paverBand: 0x45605a,      // 柳江黛青石拼花边带
  terracotta: 0xc9965b,     // 暖赭石入口迎宾砖
  planterStone: 0xded7ca,   // 花坛外墙浅青石
  planterCap: 0x5c666d,     // 花坛深花岗岩压顶
  soilDark: 0x3b3026,       // 种植土深褐
  cedar: 0x9b6d45,          // 暖雪松木条（长椅/背屏）
  cedarDark: 0x6e4a2d,      // 深柚木收边
  inkIron: 0x2c3538,        // 铸铁炭墨钢构
  jade: 0x387c70,           // 柳江翠绿点缀
  deepJade: 0x28574f,       // 深江绿灯座
  brass: 0xd59f54,          // 复古黄铜饰条
  lampDay: 0xfff0cc,        // 日间暖白灯罩
  lampNight: 0xffd27a,      // 夜间柔和暖金灯罩
});

// =========================================================================
// 1. 全城核心文娱规划分区总图（Zones）
// =========================================================================

export const CITY_VENUE_ZONES = Object.freeze({
  billiard_clubs: Object.freeze({
    name: '城市台球室', district: '沿街门店', anchorEdge: '现有建筑临街边线',
    sightlineRule: '门前留出步行通道和到店落点，室内使用独立空间',
  }),
  luobozhou_sunset_sanctuary: Object.freeze({
    id: 'luobozhou_sunset_sanctuary',
    name: '萝卜洲 · 紫荆海岛落日酒吧度假岛',
    district: '百里柳江 · 萝卜洲岛',
    anchorEdge: '萝卜洲天然江心白沙滩弧线与西南亲水登岛栈桥轴线（联动风情港 302 水上摆渡码头）',
    sightlineRule: '二层 270° 落日露台与灯塔海角直望百里柳江、壶东大桥与城中天际线，建筑低密度错落融入热带椰林与洋紫荆花带',
  }),
  fengqing_waterfront_promenade: Object.freeze({
    id: 'fengqing_waterfront_promenade',
    name: '风情港滨江亲水长廊规划带',
    district: '风情港滨江',
    anchorEdge: '风情港北侧挑廊立面与南侧滨江护栏退界线',
    sightlineRule: '严禁在中心阶梯广场与音乐喷泉轴线中央裸放独立设施，所有未来设施必须贴建筑或护栏边缘并配景观微广场',
  }),
  wuxing_streetfront_alcove: Object.freeze({
    id: 'wuxing_streetfront_alcove',
    name: '五星步行街沿街商业壁龛规划带',
    district: '五星商业步行街',
    anchorEdge: '五星商厦沿街建筑退界线',
    sightlineRule: '背靠建筑立面嵌入落位，完全释放红五角星城雕广场与主步行通道',
  }),
});

// =========================================================================
// 2. 经实测地形/岛屿岸线校验的旗舰场馆规划总图（坐标与 @integrator 实测 1:1 同步）
// =========================================================================

export const MASTER_PLANNED_LANDMARK_VENUES = Object.freeze([
  Object.freeze({
    id: 'luobozhou_sunset_bar',
    zoneId: 'luobozhou_sunset_sanctuary',
    name: '萝卜洲巴厘落日俱乐部 · VIP 航站楼码头',
    shortLabel: '巴厘落日俱乐部码头',
    district: '滨江东路 · 百里柳江萝卜洲',
    // 大地图主入口落位至西岸滨江东路 VIP 航站楼落客广场，引导玩家步入航站楼并搭乘 22m 奢华双层游艇实景渡江登岛
    x: 283.84,
    z: -1261.3,
    refY: -1.94,
    waterY: -5.0,
    yaw: 1.8086,
    teleportPos: Object.freeze({ x: 283.84, y: -1.94, z: -1261.3, yaw: 1.8086 }),
    mainlandTerminalPose: Object.freeze({ x: 278.5, y: -2.2, z: -1260.0, yaw: 1.8086 }),
    islandOrigin: Object.freeze({ x: 572.0, y: -2.2, z: -1540.0, yaw: 0.245 }),
    islandMarinaPos: Object.freeze({ x: 598.2, y: -2.7, z: -1418.73, yaw: 0.245 }),
    ferryDockId: 'luobozhou_mainland_vip_terminal',
    localZones: Object.freeze({
      arrivalPier: Object.freeze({ lx: -4.0, ly: -0.5, lz: 124.0 }),
      infinityPool: Object.freeze({ lx: 0.0, ly: 1.84, lz: 58.0 }),
      mainBarPavilion: Object.freeze({ lx: 0.0, ly: 0.62, lz: 24.0 }),
      eastOverwaterVillas: Object.freeze({ lx: 58.0, ly: -0.35, lz: -30.0 }),
      westBonfireAndDj: Object.freeze({ lx: -20.0, ly: 0.82, lz: -36.0 }),
      danceFloor: Object.freeze({ lx: BOWL.x, ly: BOWL.floor, lz: BOWL.z }),
      skyGallery: Object.freeze({ lx: BOWL.x + (GALLERY.outer + GALLERY.inner) / 2, ly: GALLERY.height, lz: BOWL.z }),
      divingBoard: Object.freeze({ lx: JUMP.x, ly: GALLERY.height, lz: JUMP.base }),
      tidePool: Object.freeze({ lx: JUMP.x, ly: LAGOON.water, lz: (LAGOON.front + LAGOON.end) / 2 }),
      nightStreet: Object.freeze({ lx: 1.5, ly: .26, lz: 6.4 }),
      caveLounge: Object.freeze({ lx: -15.3, ly: .276, lz: 24 }),
      stageQuay: Object.freeze({ lx: -33.5, ly: .82, lz: -36 }),
      moonBridge: Object.freeze({ lx: 29, ly: .324, lz: -79.35 }),
      northLighthouseAndSwing: Object.freeze({ lx: -3.0, ly: 3.2, lz: -132.0 }),
    }),
    desc: '从滨江东路坐双层游艇到萝卜洲。穿过夜航里去紫荆舞池，从二楼滑入月落潭，游过水帘到洞吧。沿江上栈道串访六间水屋，过月弯桥回北岸灯塔。',
  }),
]);

export const ALL_MASTER_PLANNED_VENUES = Object.freeze([
  ...MASTER_PLANNED_LANDMARK_VENUES,
  ...POOL_HALLS,
]);

const VENUE_MAP = new Map(ALL_MASTER_PLANNED_VENUES.map((v) => [v.id, v]));

export function getMasterPlannedVenue(venueId) {
  return VENUE_MAP.get(String(venueId || '').trim()) || null;
}

// =========================================================================
// 3. 共享材质与基础几何辅助（100% MeshToonMaterial crisp3, 0 动态光）
// =========================================================================

function getSharedToonVertexMat() {
  return getOrCreateCached(MP_MAT_CACHE, 'mp_toon_vc_v1', () => {
    const mat = new THREE.MeshToonMaterial({
      color: 0xffffff,
      vertexColors: true,
      gradientMap: getAnimeToonGradient('crisp3'),
    });
    return markShared(mat);
  });
}

function getSharedClayMat() {
  return getOrCreateCached(MP_MAT_CACHE, 'mp_clay_v1', () => {
    const mat = new THREE.MeshToonMaterial({
      color: 0xe8e4dc,
      gradientMap: getAnimeToonGradient('crisp3'),
    });
    return markShared(mat);
  });
}

function getSharedLampEmissiveMat() {
  return getOrCreateCached(MP_MAT_CACHE, 'mp_lamp_emissive_v1', () => {
    const mat = new THREE.MeshBasicMaterial({
      color: MP_PALETTE.lampDay,
      toneMapped: false,
    });
    return markShared(mat);
  });
}

function boxPart(w, h, d, x, y, z, color, rot = null) {
  return {
    geo: new THREE.BoxGeometry(w, h, d),
    pos: [x, y, z],
    rot,
    color,
    disposeSource: true,
  };
}

function cylPart(rt, rb, h, segs, x, y, z, color, rot = null) {
  return {
    geo: new THREE.CylinderGeometry(rt, rb, h, segs),
    pos: [x, y, z],
    rot,
    color,
    disposeSource: true,
  };
}

// =========================================================================
// 4. 手工精雕可复用微广场环境构造器（buildVenueMicroPlazaSurround）
// =========================================================================

/**
 * 为任意固定玩法场馆生成建筑化微广场底座与周边景观小品：
 * - 倒角暖石压边地台 + 黛青拼花地砖 + 暖赭入口迎宾踏板（walkable=true, obstacle=false）
 * - 可选背立面低矮石木格栅背景矮墙（includeBackScreen）或靠江低石槛
 * - 两侧石砌倒角花坛 + RealisticFoliageHelper 真实镂空叶卡灌木/紫荆（0 球体！）
 * - 复古雪松木条观赛长椅（obstacle=true, isThinBarrier=true）
 * - 柳州复古暖光草坪灯柱（0 动态光源，杆体 isThinBarrier=true）
 *
 * @param {object} opts
 * @returns {{
 *   group: THREE.Group,
 *   solidGroup: THREE.Group,
 *   walkableMesh: THREE.Mesh,
 *   obstacleBoxes: Array<{ lx:number, lz:number, halfW:number, halfL:number, height:number, tag:string }>,
 *   setNightMix: (nightMix:number) => void,
 *   setClayMode: (isClay:boolean) => void,
 *   dispose: () => void
 * }}
 */
export function buildVenueMicroPlazaSurround({
  width = 8.2,
  depth = 4.6,
  style = 'fengqing_arcade',
  includeBenches = true,
  includePlanters = true,
  includeLamps = true,
  includeBackScreen = true,
  foliageSpecies = 'bauhinia',
  materialLib = null,
} = {}) {
  const W = Math.max(2.6, Math.min(12.0, Number(width) || 8.2));
  const D = Math.max(1.8, Math.min(8.0, Number(depth) || 4.6));
  const hw = W * 0.5;
  const hd = D * 0.5;
  const isCompact = style === 'compact_totem' || W < 4.2;

  const group = new THREE.Group();
  group.name = `VenueMicroPlaza_${style}`;

  const solidGroup = new THREE.Group();
  solidGroup.name = `VenueMicroPlazaSolid_${style}`;
  group.add(solidGroup);

  const toonMat = getSharedToonVertexMat();
  const clayMat = getSharedClayMat();
  const lampMat = getSharedLampEmissiveMat();
  const obstacleBoxes = [];
  const toonMeshes = [];
  const foliageMeshes = [];
  const lampColorDay = new THREE.Color(MP_PALETTE.lampDay);
  const lampColorNight = new THREE.Color(MP_PALETTE.lampNight);

  const cacheKey = [
    'mp_v1',
    style,
    W.toFixed(2),
    D.toFixed(2),
    includeBenches ? 1 : 0,
    includePlanters ? 1 : 0,
    includeLamps ? 1 : 0,
    includeBackScreen ? 1 : 0,
  ].join('|');

  const cachedGeos = getOrCreateCached(MP_GEO_CACHE, cacheKey, () => {
    const deckParts = [];
    const solidParts = [];
    const thinParts = [];
    const lampLensParts = [];
    const planterAnchors = [];
    const localObstacles = [];

    // 1) 倒角暖石压边地台（高 0.055m，深埋 0.14m 防任何斜坡露底，顶部微抬拼花零 Z-fighting）
    const deckTop = 0.055;
    deckParts.push(boxPart(W + 0.18, 0.17, D + 0.18, 0, -0.055, 0, MP_PALETTE.curbShadow));
    deckParts.push(boxPart(W, 0.055, D, 0, deckTop * 0.5, 0, MP_PALETTE.curbStone));
    // 内嵌黛青框边 + 暖砂岩中心铺装
    const innerW = Math.max(1.2, W - 0.34);
    const innerD = Math.max(1.0, D - 0.34);
    deckParts.push(boxPart(innerW, 0.012, innerD, 0, deckTop + 0.005, 0, MP_PALETTE.paverBand));
    deckParts.push(boxPart(Math.max(0.9, innerW - 0.24), 0.014, Math.max(0.8, innerD - 0.24), 0, deckTop + 0.009, 0, MP_PALETTE.paverWarm));

    // 前缘居中暖赭石迎宾踏砖带（引导玩家走到交互面）
    const matW = Math.min(innerW - 0.5, isCompact ? 1.5 : 3.2);
    const matD = isCompact ? 0.52 : 0.72;
    deckParts.push(boxPart(matW, 0.014, matD, 0, deckTop + 0.012, hd - 0.38 - matD * 0.35, MP_PALETTE.terracotta));
    // 前缘缓坡石条（避免步行踩台视觉突兀）
    deckParts.push(boxPart(W - 0.1, 0.028, 0.18, 0, 0.014, hd + 0.08, MP_PALETTE.curbStone, [0.16, 0, 0]));

    // 2) 后缘背靠立面格栅矮墙（仅建筑/骑廊背靠区启用；滨江区仅放低石槛保江景视野）
    if (includeBackScreen && !isCompact) {
      const screenW = Math.max(3.6, W - 1.5);
      const backZ = -hd + 0.26;
      // 石砌底座（0.52m 高）
      solidParts.push(boxPart(screenW, 0.52, 0.26, 0, deckTop + 0.26, backZ, MP_PALETTE.planterStone));
      solidParts.push(boxPart(screenW + 0.08, 0.06, 0.32, 0, deckTop + 0.55, backZ, MP_PALETTE.planterCap));
      // 中上部通透竖向雪松木格栅（0.58..1.48m）
      const slatSpan = screenW - 0.42;
      const slatCount = Math.max(8, Math.floor(slatSpan / 0.24));
      for (let i = 0; i <= slatCount; i++) {
        const sx = -slatSpan * 0.5 + (slatSpan * i) / slatCount;
        solidParts.push(boxPart(0.055, 0.88, 0.075, sx, deckTop + 1.02, backZ, MP_PALETTE.cedar));
      }
      // 顶部横梁与复古黄铜压条 + 两端立柱
      solidParts.push(boxPart(screenW + 0.04, 0.09, 0.18, 0, deckTop + 1.48, backZ, MP_PALETTE.cedarDark));
      solidParts.push(boxPart(screenW + 0.08, 0.025, 0.20, 0, deckTop + 1.535, backZ, MP_PALETTE.brass));
      for (const side of [-1, 1]) {
        const px = side * (screenW * 0.5 - 0.08);
        solidParts.push(boxPart(0.18, 1.50, 0.28, px, deckTop + 0.75, backZ, MP_PALETTE.inkIron));
        solidParts.push(boxPart(0.22, 0.05, 0.32, px, deckTop + 1.52, backZ, MP_PALETTE.jade));
      }
      localObstacles.push({
        lx: 0,
        lz: backZ,
        halfW: screenW * 0.5 + 0.08,
        halfL: 0.22,
        height: 1.60,
        tag: 'micro-plaza-back-screen',
      });
    } else if (style === 'waterfront_hub') {
      // 靠江一侧低矮压边青石槛（高 0.32m，黄铜铆钉点缀，绝不挡百里柳江喷泉全景）
      const curbW = Math.max(3.0, W - 1.8);
      const backZ = -hd + 0.22;
      solidParts.push(boxPart(curbW, 0.26, 0.24, 0, deckTop + 0.13, backZ, MP_PALETTE.planterStone));
      solidParts.push(boxPart(curbW + 0.08, 0.05, 0.30, 0, deckTop + 0.285, backZ, MP_PALETTE.planterCap));
      for (let i = -2; i <= 2; i++) {
        solidParts.push(boxPart(0.10, 0.024, 0.10, i * (curbW * 0.2), deckTop + 0.32, backZ, MP_PALETTE.brass));
      }
      localObstacles.push({
        lx: 0,
        lz: backZ,
        halfW: curbW * 0.5,
        halfL: 0.18,
        height: 0.38,
        tag: 'micro-plaza-rear-curb',
      });
    }

    // 3) 两侧石砌倒角花坛 + 有机木茎（上方由 RealisticFoliageHelper 装配镂空叶卡灌木，0 球体！）
    if (includePlanters) {
      if (isCompact) {
        // 精巧立柱模式：后侧弧抱式矮花槽
        const pz = -hd + 0.42;
        for (const side of [-1, 1]) {
          const px = side * (hw - 0.48);
          solidParts.push(boxPart(0.76, 0.42, 0.66, px, deckTop + 0.21, pz, MP_PALETTE.planterStone));
          solidParts.push(boxPart(0.84, 0.06, 0.74, px, deckTop + 0.44, pz, MP_PALETTE.planterCap));
          solidParts.push(boxPart(0.64, 0.05, 0.54, px, deckTop + 0.40, pz, MP_PALETTE.soilDark));
          solidParts.push(cylPart(0.032, 0.048, 0.44, 6, px, deckTop + 0.58, pz, MP_PALETTE.cedarDark, [0.06, 0, side * 0.1]));
          planterAnchors.push({ x: px, y: deckTop + 0.44, z: pz, scale: 0.20, species: foliageSpecies, side });
          localObstacles.push({ lx: px, lz: pz, halfW: 0.44, halfL: 0.38, height: 0.56, tag: 'micro-plaza-planter' });
        }
      } else {
        const planterW = 1.12;
        const planterD = 1.04;
        const pxAbs = hw - planterW * 0.5 - 0.18;
        const pz = -hd + planterD * 0.5 + 0.30;
        for (const side of [-1, 1]) {
          const px = side * pxAbs;
          // 阶梯青石花坛主体 + 花岗岩压顶 + 柳江翠绿腰线
          solidParts.push(boxPart(planterW + 0.08, 0.12, planterD + 0.08, px, deckTop + 0.06, pz, MP_PALETTE.curbShadow));
          solidParts.push(boxPart(planterW, 0.44, planterD, px, deckTop + 0.30, pz, MP_PALETTE.planterStone));
          solidParts.push(boxPart(planterW + 0.02, 0.045, planterD + 0.02, px, deckTop + 0.34, pz, MP_PALETTE.jade));
          solidParts.push(boxPart(planterW + 0.10, 0.07, planterD + 0.10, px, deckTop + 0.545, pz, MP_PALETTE.planterCap));
          solidParts.push(boxPart(planterW - 0.16, 0.05, planterD - 0.16, px, deckTop + 0.50, pz, MP_PALETTE.soilDark));
          // 有机三叉灌木/紫荆细干
          solidParts.push(cylPart(0.038, 0.058, 0.58, 6, px, deckTop + 0.72, pz, MP_PALETTE.cedarDark, [0.06, 0, side * 0.08]));
          solidParts.push(cylPart(0.024, 0.036, 0.42, 6, px + side * 0.14, deckTop + 0.78, pz + 0.08, MP_PALETTE.cedarDark, [0.18, 0, -side * 0.24]));
          solidParts.push(cylPart(0.022, 0.032, 0.38, 6, px - side * 0.12, deckTop + 0.74, pz - 0.09, MP_PALETTE.cedarDark, [-0.15, 0, side * 0.22]));
          planterAnchors.push({ x: px, y: deckTop + 0.54, z: pz, scale: 0.25, species: foliageSpecies, side });
          localObstacles.push({
            lx: px,
            lz: pz,
            halfW: planterW * 0.5 + 0.06,
            halfL: planterD * 0.5 + 0.06,
            height: 0.66,
            tag: 'micro-plaza-planter',
          });
        }
      }
    }

    // 4) 两侧雪松木条观赛/休憩长椅（摆放在花坛前侧翼，面朝内广场中心）
    if (includeBenches && !isCompact && D >= 3.8) {
      const benchL = Math.min(1.48, Math.max(1.18, D * 0.30));
      const bxAbs = hw - 0.52;
      const bz = hd - benchL * 0.5 - 0.56;
      for (const side of [-1, 1]) {
        const bx = side * bxAbs;
        const inward = -side; // 面朝中心方向
        // 铸铁支腿
        for (const dz of [-benchL * 0.36, benchL * 0.36]) {
          thinParts.push(boxPart(0.42, 0.38, 0.06, bx, deckTop + 0.19, bz + dz, MP_PALETTE.inkIron));
          // 扶手支架
          thinParts.push(boxPart(0.44, 0.045, 0.055, bx, deckTop + 0.54, bz + dz, MP_PALETTE.brass));
          thinParts.push(boxPart(0.05, 0.18, 0.05, bx + inward * 0.18, deckTop + 0.45, bz + dz, MP_PALETTE.inkIron));
        }
        // 三条雪松木坐板
        for (const sx of [-0.13, 0, 0.13]) {
          thinParts.push(boxPart(0.10, 0.045, benchL, bx + sx, deckTop + 0.40, bz, MP_PALETTE.cedar));
        }
        // 外侧微倾木条靠背（背朝外侧边界，面朝亭内广场）
        const backX = bx - inward * 0.21;
        thinParts.push(boxPart(0.045, 0.36, 0.06, backX, deckTop + 0.58, bz - benchL * 0.36, MP_PALETTE.inkIron, [0, 0, inward * 0.14]));
        thinParts.push(boxPart(0.045, 0.36, 0.06, backX, deckTop + 0.58, bz + benchL * 0.36, MP_PALETTE.inkIron, [0, 0, inward * 0.14]));
        thinParts.push(boxPart(0.04, 0.11, benchL, backX - inward * 0.02, deckTop + 0.62, bz, MP_PALETTE.cedar, [0, 0, inward * 0.14]));
        thinParts.push(boxPart(0.04, 0.11, benchL, backX - inward * 0.04, deckTop + 0.76, bz, MP_PALETTE.cedarDark, [0, 0, inward * 0.14]));

        localObstacles.push({
          lx: bx,
          lz: bz,
          halfW: 0.28,
          halfL: benchL * 0.5 + 0.05,
          height: 0.84,
          tag: 'micro-plaza-bench',
          seatTop: deckTop + 0.423,
        });
      }
    }

    // 5) 前角复古暖光草坪灯柱（0 动态光源，MeshBasicMaterial 暖光玻璃芯）
    if (includeLamps) {
      const lxAbs = hw - 0.26;
      const lz = hd - 0.28;
      for (const side of [-1, 1]) {
        const lx = side * lxAbs;
        // 阶梯基座 + 深江绿铸铁立柱 + 黄铜颈环 + 小巧坡顶灯帽
        thinParts.push(cylPart(0.11, 0.14, 0.12, 8, lx, deckTop + 0.06, lz, MP_PALETTE.inkIron));
        thinParts.push(cylPart(0.065, 0.082, 0.76, 8, lx, deckTop + 0.50, lz, MP_PALETTE.deepJade));
        thinParts.push(cylPart(0.095, 0.085, 0.05, 8, lx, deckTop + 0.90, lz, MP_PALETTE.brass));
        // 4 根灯笼细肋
        for (let k = 0; k < 4; k++) {
          const ang = (k * Math.PI) * 0.5 + Math.PI * 0.25;
          thinParts.push(boxPart(0.016, 0.20, 0.016, lx + Math.cos(ang) * 0.072, deckTop + 1.02, lz + Math.sin(ang) * 0.072, MP_PALETTE.inkIron));
        }
        thinParts.push(cylPart(0.03, 0.145, 0.11, 8, lx, deckTop + 1.17, lz, MP_PALETTE.inkIron));
        thinParts.push(cylPart(0.02, 0.035, 0.05, 6, lx, deckTop + 1.24, lz, MP_PALETTE.brass));
        // 暖光自发光灯芯（0 PointLight）
        lampLensParts.push(cylPart(0.062, 0.062, 0.18, 8, lx, deckTop + 1.02, lz, 0xffffff));

        localObstacles.push({
          lx,
          lz,
          halfW: 0.16,
          halfL: 0.16,
          height: 1.26,
          tag: 'micro-plaza-lamp-bollard',
        });
      }
    }

    return {
      deckGeo: deckParts.length ? markShared(mergeWithVertexColors(deckParts, { name: `MPDeck_${style}` })) : null,
      solidGeo: solidParts.length ? markShared(mergeWithVertexColors(solidParts, { name: `MPSolid_${style}` })) : null,
      thinGeo: thinParts.length ? markShared(mergeWithVertexColors(thinParts, { name: `MPThin_${style}` })) : null,
      lampLensGeo: lampLensParts.length ? markShared(mergeWithVertexColors(lampLensParts, { name: `MPLamp_${style}` })) : null,
      planterAnchors,
      localObstacles,
    };
  });

  // 装配可行走地台（walkable=true, obstacle=false）
  let walkableMesh = null;
  if (cachedGeos.deckGeo) {
    walkableMesh = new THREE.Mesh(cachedGeos.deckGeo, toonMat);
    walkableMesh.name = `VenueMicroPlazaDeck_${style}`;
    walkableMesh.castShadow = false;
    walkableMesh.receiveShadow = true;
    walkableMesh.userData.walkable = true;
    walkableMesh.userData.obstacle = false; // collision-allow-passthrough: flat walkable micro-plaza stone paving deck
    walkableMesh.userData.skipAnimeOutline = true;
    group.add(walkableMesh);
    toonMeshes.push(walkableMesh);
  }

  // 装配实心花坛与后立面矮墙（obstacle=true）
  if (cachedGeos.solidGeo) {
    const m = new THREE.Mesh(cachedGeos.solidGeo, toonMat);
    m.name = `VenueMicroPlazaPlantersAndWalls_${style}`;
    m.castShadow = true;
    m.receiveShadow = true;
    m.userData.obstacle = true;
    m.userData.walkable = false;
    solidGroup.add(m);
    toonMeshes.push(m);
  }

  // 装配长椅与草坪灯柱（obstacle=true, isThinBarrier=true）
  if (cachedGeos.thinGeo) {
    const m = new THREE.Mesh(cachedGeos.thinGeo, toonMat);
    m.name = `VenueMicroPlazaBenchesAndLamps_${style}`;
    m.castShadow = true;
    m.receiveShadow = true;
    m.userData.obstacle = true;
    m.userData.isThinBarrier = true;
    m.userData.walkable = false;
    solidGroup.add(m);
    toonMeshes.push(m);
  }

  // 装配灯柱暖光玻璃芯（MeshBasicMaterial，0 动态光）
  let lampLensMesh = null;
  if (cachedGeos.lampLensGeo) {
    lampLensMesh = new THREE.Mesh(cachedGeos.lampLensGeo, lampMat);
    lampLensMesh.name = `VenueMicroPlazaLampLens_${style}`;
    lampLensMesh.castShadow = false;
    lampLensMesh.receiveShadow = false;
    lampLensMesh.userData.obstacle = false; // collision-allow-passthrough: emissive glass lens inside bollard frame
    lampLensMesh.userData.skipAnimeOutline = true;
    group.add(lampLensMesh);
  }

  // 装配 RealisticFoliageHelper 真实镂空叶卡灌木/紫荆花簇（0 球体棒棒糖树！）
  if (cachedGeos.planterAnchors.length > 0) {
    try {
      const { geometries: treeGeos, materials: treeMats } = getRealisticTreeBundle(materialLib);
      for (let i = 0; i < cachedGeos.planterAnchors.length; i++) {
        const a = cachedGeos.planterAnchors[i];
        // 底层常绿叶卡灌木（底部实测 minY = 2.42）
        const scBase = a.scale;
        const greenMesh = new THREE.Mesh(treeGeos.treeGreenCrownGeo, treeMats.treeGreenCrownMat);
        greenMesh.name = `VenueMicroPlazaFoliageGreen_${i}`;
        greenMesh.scale.set(scBase * 1.05, scBase * 0.85, scBase * 1.05);
        greenMesh.position.set(a.x, a.y - 2.42 * (scBase * 0.85) - 0.02, a.z);
        greenMesh.rotation.y = i * 1.9 + 0.4;
        greenMesh.castShadow = true;
        greenMesh.receiveShadow = true;
        greenMesh.userData.obstacle = false; // collision-allow-passthrough: airy alpha-cutout ornamental foliage cards
        greenMesh.userData.skipAnimeOutline = true;
        group.add(greenMesh);
        foliageMeshes.push(greenMesh);

        // 上层洋紫荆 / 香樟特色花叶簇（minY = 2.31 / 2.78）
        const accentGeo =
          a.species === 'camphor'
            ? treeGeos.treeCamphorCrownGeo
            : a.species === 'green'
              ? treeGeos.treeBanyanCrownGeo
              : treeGeos.treeBauhiniaCrownGeo;
        const accentMat =
          a.species === 'camphor'
            ? treeMats.treeCamphorCrownMat
            : a.species === 'green'
              ? treeMats.treeBanyanCrownMat
              : treeMats.treeBauhiniaCrownMat;
        const minYRef = a.species === 'camphor' ? 2.78 : a.species === 'green' ? 2.42 : 2.31;
        const scTop = scBase * 0.92;
        const topMesh = new THREE.Mesh(accentGeo, accentMat);
        topMesh.name = `VenueMicroPlazaFoliageAccent_${i}`;
        topMesh.scale.set(scTop, scTop, scTop);
        topMesh.position.set(a.x + a.side * 0.04, a.y + 0.24 - minYRef * scTop, a.z);
        topMesh.rotation.y = i * 2.4 + 1.1;
        topMesh.castShadow = true;
        topMesh.receiveShadow = true;
        topMesh.userData.obstacle = false; // collision-allow-passthrough: airy alpha-cutout bauhinia/camphor blossom cards
        topMesh.userData.skipAnimeOutline = true;
        group.add(topMesh);
        foliageMeshes.push(topMesh);
      }
    } catch (err) {
      console.warn('[CityVenueMasterPlan] RealisticFoliageHelper mount skipped:', err?.message || err);
    }
  }

  for (let i = 0; i < cachedGeos.localObstacles.length; i++) {
    const { seatTop, ...obstacle } = cachedGeos.localObstacles[i];
    if (seatTop !== undefined) {
      addBench(
        group,
        obstacle.lx,
        seatTop,
        obstacle.lz,
        (-Math.sign(obstacle.lx) * Math.PI) / 2,
        obstacle.halfL * 2 - 0.1,
        '广场休息椅'
      );
    }
    obstacleBoxes.push(obstacle);
  }

  function setNightMix(nightMix = 0) {
    const t = Math.max(0, Math.min(1, Number(nightMix) || 0));
    lampMat.color.copy(lampColorDay).lerp(lampColorNight, t);
  }

  function setClayMode(isClay = false) {
    const targetMat = isClay ? clayMat : toonMat;
    for (let i = 0; i < toonMeshes.length; i++) {
      toonMeshes[i].material = targetMat;
    }
  }

  function dispose() {
    // 共享几何体与材质均带 markShared 标记，仅解除场景引用不销毁共享缓存
    if (group.parent) group.parent.remove(group);
  }

  return {
    group,
    solidGroup,
    walkableMesh,
    obstacleBoxes,
    setNightMix,
    setClayMode,
    dispose,
  };
}
