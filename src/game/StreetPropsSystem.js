import * as THREE from 'three';
import {
  getOrCreateCached,
  markShared,
  mergeWithVertexColors,
} from '../player/ProceduralAssetUtils.js';
import { LIMITED_DECOR_CATALOG } from './EconomyCatalog.js';

/**
 * 柳州杂货铺 10 件全真 3D 精品道具与增益引擎（StreetPropsSystem）
 *
 * 严格性能红线：
 * - 全部 3D 道具使用模块级共享合批几何体 + 顶点色、0 动态光源、castShadow = false
 * - 闲置状态全部 visible = false（0 GPU 绘制开销）
 * - 零合规模式开关（保留 setComplianceMode / isComplianceMode 空壳防旧调用报错）
 */

export const SHOP_CATALOG = Object.freeze([
  // 1. 烟花夜游 (fireworks)
  Object.freeze({
    id: 'firework',
    name: '柳江组合高空礼花',
    category: 'fireworks',
    price: 60,
    consumable: true,
    desc: '地面落座红金礼花发射箱，3 连发直冲 40 米柳江夜空绽放双层彩色菊花与二次星雨。',
  }),
  Object.freeze({
    id: 'sparkler',
    name: '手持璀璨仙女棒',
    category: 'fireworks',
    price: 20,
    consumable: true,
    desc: '点燃握在右手持续 45 秒，随街头漫步从棒尖倾泻细密暖金流光火星，江边打卡绝配。',
  }),
  Object.freeze({
    id: 'sky_lantern',
    name: '柳江祈福孔明灯',
    category: 'fireworks',
    price: 25,
    consumable: true,
    desc: '饱满六瓣弧顶纸灯笼配竹框暖红灯芯，随百里柳江晚风摇曳缓缓升空。',
  }),
  // 2. 街头趣玩 (social)
  Object.freeze({
    id: 'boombox',
    name: '复古街头广场舞音箱',
    category: 'social',
    price: 85,
    consumable: false,
    desc: '永久拥有无限次摆放！炭黑青柠双喇叭音箱落地播动感节拍与彩色声波环，吸引街坊围观欢呼。',
  }),
  Object.freeze({
    id: 'river_camp',
    name: '滨江露营折叠椅茶桌',
    category: 'social',
    price: 110,
    consumable: false,
    desc: '永久拥有无限次支起！在身前展开木框折叠露营椅、便携茶桌与热茶壶杯，尽享柳江慢生活。',
  }),
  // 3. 街头增益 (boost)
  Object.freeze({
    id: 'cassava_boost',
    name: '冰镇木薯羹能量饮',
    category: 'boost',
    price: 25,
    consumable: true,
    desc: '饮后 90 秒步行/奔跑移速 +25%，摆摊与小游戏收益 +15%！',
  }),
  Object.freeze({
    id: 'repair_kit',
    name: '五菱幸运护符',
    category: 'boost',
    price: 45,
    consumable: true,
    desc: '随身好运增益：60 秒内钓鱼/套圈/摆摊幸运值提升，并保护车身防刮擦',
  }),
  // 4. 公寓摆件 (decor)
  Object.freeze({
    id: 'decor_wuling_model',
    name: '1:18 紫荆粉五菱车模',
    category: 'decor',
    price: 120,
    consumable: false,
    desc: '柳州智造五菱宏光 MINIEV 马卡龙收藏车模配亚克力展盒，永久摆进 1802 室江景写字台。',
  }),
  Object.freeze({
    id: 'decor_bauhinia_vase',
    name: '柳州青瓷洋紫荆插花',
    category: 'decor',
    price: 90,
    consumable: false,
    desc: '手工青瓷细颈花瓶盛放四月粉白洋紫荆花枝，永久装点 1802 室临江落地窗台。',
  }),
  Object.freeze({
    id: 'decor_vinyl_player',
    name: '胡桃木复古黑胶唱机',
    category: 'decor',
    price: 180,
    consumable: false,
    desc: '精雕胡桃木黑胶唱机与可旋转碟片，摆进 1802 室可近距按 F 点播柳江夜色轻音乐。',
  }),
  Object.freeze({
    id: 'decor_firework_globe',
    name: '开服千人·烟花水晶球',
    category: 'decor',
    price: 1000,
    consumable: false,
    exclusiveTag: '千人限定',
    isLimited: true,
    desc: '纪念《网上柳州》注册突破 1000 市民！透明水晶球内微缩柳江双红拱桥与永不熄灭的金色礼花，永久摆进 1802 室临江窗台。',
  }),
  ...LIMITED_DECOR_CATALOG.filter((item) => item && item.id !== 'decor_firework_globe').map((item) =>
    Object.freeze({
      id: item.id,
      name: item.name,
      category: 'decor',
      price: item.price,
      consumable: false,
      exclusiveTag: item.exclusiveTag || '限定典藏',
      isLimited: true,
      desc: item.desc,
    })
  ),
]);

const CATALOG_BY_ID = new Map(SHOP_CATALOG.map((item) => [item.id, item]));

const MAX_SPARKS = 900;
const MAX_LANTERNS = 48;
const MAX_SOUND_RINGS = 12;
const MAX_REPAIR_SHIELDS = 3;

const FIREWORK_PALETTE = [
  new THREE.Color(0xff8ec4), // 洋紫荆粉
  new THREE.Color(0xffd86b), // 暖金
  new THREE.Color(0xccf73a), // 荧光青柠
  new THREE.Color(0xff5e6c), // 珊瑚红
  new THREE.Color(0x52e5c2), // 柳江翡翠青
  new THREE.Color(0x7fe6ff), // 晴空天蓝
];

// ---------- 模块级共享 3D 道具几何体缓存（0 重复建模，100% 顶点色合批） ----------
const PROP_GEO_CACHE = new Map();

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

/** 1) 红金 3×3 组合高空礼花发射箱 */
function getFireworkBoxGeometry() {
  return getOrCreateCached(PROP_GEO_CACHE, 'lz_prop_firework_box_v1', () => {
    const parts = [
      // 主红金箱体
      boxPart(0.46, 0.36, 0.46, 0, 0.18, 0, 0xc8232c),
      // 顶部与底部鎏金装饰腰带
      boxPart(0.48, 0.05, 0.48, 0, 0.32, 0, 0xf5c842),
      boxPart(0.48, 0.05, 0.48, 0, 0.04, 0, 0xf5c842),
      // 四角炭黑防撞包角
      boxPart(0.06, 0.38, 0.06, 0.21, 0.19, 0.21, 0x1a1f28),
      boxPart(0.06, 0.38, 0.06, -0.21, 0.19, 0.21, 0x1a1f28),
      boxPart(0.06, 0.38, 0.06, 0.21, 0.19, -0.21, 0x1a1f28),
      boxPart(0.06, 0.38, 0.06, -0.21, 0.19, -0.21, 0x1a1f28),
    ];
    // 顶部 3×3 礼花发射筒口
    for (let ix = -1; ix <= 1; ix++) {
      for (let iz = -1; iz <= 1; iz++) {
        parts.push(cylPart(0.048, 0.052, 0.10, 8, ix * 0.125, 0.39, iz * 0.125, 0x1b2029));
        parts.push(cylPart(0.036, 0.036, 0.02, 8, ix * 0.125, 0.44, iz * 0.125, 0xf5c842));
      }
    }
    return markShared(mergeWithVertexColors(parts, { name: 'PropFireworkBox' }));
  });
}

/** 2) 手持璀璨仙女棒（细金属丝 + 燃药段 + 炽亮火星尖） */
function getSparklerWandGeometry() {
  return getOrCreateCached(PROP_GEO_CACHE, 'lz_prop_sparkler_v1', () => {
    const parts = [
      // 细金属握柄（沿 +Y 伸出）
      cylPart(0.005, 0.005, 0.22, 6, 0, 0.11, 0, 0x5c6675),
      // 银金药粉燃棒段
      cylPart(0.011, 0.009, 0.26, 6, 0, 0.34, 0, 0xd8d2c5),
      // 棒尖炙亮火星核
      {
        geo: new THREE.OctahedronGeometry(0.028, 0),
        pos: [0, 0.48, 0],
        color: 0xfff3b0,
        disposeSource: true,
      },
    ];
    return markShared(mergeWithVertexColors(parts, { name: 'PropSparklerWand' }));
  });
}

/** 3) 饱满六瓣弧顶孔明灯 + 竹框 + 暖红灯芯 */
function getSkyLanternGeometry() {
  return getOrCreateCached(PROP_GEO_CACHE, 'lz_prop_sky_lantern_v1', () => {
    const profile = [
      new THREE.Vector2(0.19, 0.0),
      new THREE.Vector2(0.28, 0.14),
      new THREE.Vector2(0.35, 0.34),
      new THREE.Vector2(0.32, 0.56),
      new THREE.Vector2(0.21, 0.70),
      new THREE.Vector2(0.0, 0.75),
    ];
    const shell = new THREE.LatheGeometry(profile, 6);
    // 顶部微暖橘、中段柔和琥珀、近底灯芯暖亮渐变
    const pos = shell.attributes.position;
    const cols = new Float32Array(pos.count * 3);
    const cBot = new THREE.Color(0xffe08a);
    const cMid = new THREE.Color(0xffb44c);
    const cTop = new THREE.Color(0xe87338);
    const tmp = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const t = Math.max(0, Math.min(1, pos.getY(i) / 0.75));
      if (t < 0.45) tmp.copy(cBot).lerp(cMid, t / 0.45);
      else tmp.copy(cMid).lerp(cTop, (t - 0.45) / 0.55);
      cols[i * 3] = tmp.r;
      cols[i * 3 + 1] = tmp.g;
      cols[i * 3 + 2] = tmp.b;
    }
    shell.setAttribute('color', new THREE.BufferAttribute(cols, 3));

    const rim = new THREE.TorusGeometry(0.19, 0.012, 5, 6);
    rim.rotateX(Math.PI / 2);

    const parts = [
      { geo: shell, color: null, disposeSource: true },
      { geo: rim, pos: [0, 0.01, 0], color: 0x5c3c1e, disposeSource: true },
      boxPart(0.37, 0.012, 0.014, 0, 0.015, 0, 0x5c3c1e),
      boxPart(0.014, 0.012, 0.37, 0, 0.015, 0, 0x5c3c1e),
      // 暖红炽亮内焰灯芯
      {
        geo: new THREE.OctahedronGeometry(0.055, 0),
        pos: [0, 0.08, 0],
        color: 0xff5a2c,
        disposeSource: true,
      },
    ];
    return markShared(mergeWithVertexColors(parts, { name: 'PropSkyLantern' }));
  });
}

/** 4) 炭黑+荧光青柠双喇叭复古提手卡带音箱 */
function getBoomboxGeometry() {
  return getOrCreateCached(PROP_GEO_CACHE, 'lz_prop_boombox_v1', () => {
    const parts = [
      // 炭黑机身主壳 + 底座脚垫
      boxPart(0.76, 0.36, 0.24, 0, 0.20, 0, 0x14181f),
      boxPart(0.70, 0.03, 0.20, 0, 0.015, 0, 0x262e3a),
      // 顶部银灰粗提手（左柱 + 右柱 + 横梁）
      boxPart(0.04, 0.12, 0.04, -0.26, 0.44, 0, 0xd8e0ea),
      boxPart(0.04, 0.12, 0.04, 0.26, 0.44, 0, 0xd8e0ea),
      boxPart(0.56, 0.04, 0.045, 0, 0.50, 0, 0xd8e0ea),
      // 荧光青柠顶边饰条与频谱灯条
      boxPart(0.72, 0.025, 0.03, 0, 0.36, 0.115, 0xccf73a),
      boxPart(0.18, 0.035, 0.02, 0, 0.30, 0.12, 0x00c497),
      // 中央透明感磁带仓 + 双卷轴
      boxPart(0.20, 0.14, 0.025, 0, 0.17, 0.118, 0x2a3342),
      cylPart(0.026, 0.026, 0.02, 8, -0.045, 0.17, 0.13, 0xf4f6f9, [Math.PI / 2, 0, 0]),
      cylPart(0.026, 0.026, 0.02, 8, 0.045, 0.17, 0.13, 0xf4f6f9, [Math.PI / 2, 0, 0]),
      // 顶部控制旋钮 + 斜伸金属天线
      cylPart(0.024, 0.024, 0.03, 8, -0.14, 0.395, 0.03, 0xccf73a),
      cylPart(0.024, 0.024, 0.03, 8, 0.14, 0.395, 0.03, 0xccf73a),
      cylPart(0.006, 0.008, 0.42, 6, 0.36, 0.54, -0.05, 0xdbe3ed, [0, 0, -0.24]),
    ];
    // 左右大口径双低音喇叭（荧光青柠外环 + 炭黑盆 + 亮银防尘帽）
    for (const sx of [-0.24, 0.24]) {
      parts.push(
        cylPart(0.125, 0.125, 0.026, 14, sx, 0.19, 0.116, 0xccf73a, [Math.PI / 2, 0, 0]),
        cylPart(0.098, 0.098, 0.032, 14, sx, 0.19, 0.118, 0x202733, [Math.PI / 2, 0, 0]),
        cylPart(0.036, 0.036, 0.040, 10, sx, 0.19, 0.120, 0xeef2f7, [Math.PI / 2, 0, 0])
      );
    }
    return markShared(mergeWithVertexColors(parts, { name: 'PropBoombox' }));
  });
}

/** 5) 滨江露营折叠椅 + 便携折叠木茶桌 + 青瓷热茶壶茶杯 */
function getRiverCampGeometry() {
  return getOrCreateCached(PROP_GEO_CACHE, 'lz_prop_river_camp_v1', () => {
    const wood = 0xa97648;
    const frameDark = 0x1e242e;
    const canvas = 0xf7f3e8;
    const ceramic = 0x00b894;
    const cupWhite = 0xffffff;
    const parts = [
      // --- 左侧克米特风格折叠露营椅 (x = -0.42) ---
      // 椅腿交叉木架
      boxPart(0.038, 0.52, 0.038, -0.66, 0.24, 0.20, wood, [0.22, 0, 0]),
      boxPart(0.038, 0.52, 0.038, -0.18, 0.24, 0.20, wood, [0.22, 0, 0]),
      boxPart(0.038, 0.54, 0.038, -0.66, 0.25, -0.18, wood, [-0.22, 0, 0]),
      boxPart(0.038, 0.54, 0.038, -0.18, 0.25, -0.18, wood, [-0.22, 0, 0]),
      // 扶手与靠背立杆
      boxPart(0.045, 0.035, 0.48, -0.66, 0.56, 0.0, wood),
      boxPart(0.045, 0.035, 0.48, -0.18, 0.56, 0.0, wood),
      boxPart(0.036, 0.62, 0.036, -0.66, 0.66, -0.24, wood, [-0.18, 0, 0]),
      boxPart(0.036, 0.62, 0.036, -0.18, 0.66, -0.24, wood, [-0.18, 0, 0]),
      // 奶油帆布坐垫 + 靠背帆布 + 荧光青柠织带边标
      boxPart(0.46, 0.04, 0.42, -0.42, 0.40, 0.01, canvas, [-0.05, 0, 0]),
      boxPart(0.46, 0.44, 0.035, -0.42, 0.72, -0.25, canvas, [-0.18, 0, 0]),
      boxPart(0.46, 0.03, 0.04, -0.42, 0.91, -0.29, 0xccf73a, [-0.18, 0, 0]),

      // --- 右侧便携折叠卷桌 (x = +0.46) ---
      // 炭黑折叠桌脚
      boxPart(0.03, 0.50, 0.03, 0.20, 0.24, 0.22, frameDark, [0, 0, -0.16]),
      boxPart(0.03, 0.50, 0.03, 0.72, 0.24, 0.22, frameDark, [0, 0, 0.16]),
      boxPart(0.03, 0.50, 0.03, 0.20, 0.24, -0.22, frameDark, [0, 0, -0.16]),
      boxPart(0.03, 0.50, 0.03, 0.72, 0.24, -0.22, frameDark, [0, 0, 0.16]),
      boxPart(0.56, 0.025, 0.03, 0.46, 0.46, 0.20, frameDark),
      boxPart(0.56, 0.025, 0.03, 0.46, 0.46, -0.20, frameDark),
      // 拼条蛋卷木桌面
      boxPart(0.64, 0.03, 0.11, 0.46, 0.49, -0.18, wood),
      boxPart(0.64, 0.03, 0.11, 0.46, 0.49, -0.06, 0xbd8a5a),
      boxPart(0.64, 0.03, 0.11, 0.46, 0.49, 0.06, wood),
      boxPart(0.64, 0.03, 0.11, 0.46, 0.49, 0.18, 0xbd8a5a),

      // --- 桌面青瓷茶壶 + 两只白瓷茶杯 ---
      cylPart(0.075, 0.095, 0.13, 10, 0.42, 0.57, -0.03, ceramic),
      cylPart(0.055, 0.072, 0.025, 10, 0.42, 0.645, -0.03, 0xd8f8ee),
      cylPart(0.015, 0.015, 0.025, 8, 0.42, 0.67, -0.03, 0x14181f),
      // 壶嘴 + 壶把
      cylPart(0.014, 0.022, 0.10, 6, 0.51, 0.59, -0.03, ceramic, [0, 0, -0.78]),
      boxPart(0.03, 0.09, 0.022, 0.32, 0.58, -0.03, ceramic),
      // 两只热茶杯
      cylPart(0.036, 0.028, 0.062, 8, 0.60, 0.535, 0.10, cupWhite),
      cylPart(0.030, 0.030, 0.01, 8, 0.60, 0.562, 0.10, 0xe8b44c),
      cylPart(0.036, 0.028, 0.062, 8, 0.28, 0.535, 0.12, cupWhite),
      cylPart(0.030, 0.030, 0.01, 8, 0.28, 0.562, 0.12, 0xe8b44c),
    ];
    return markShared(mergeWithVertexColors(parts, { name: 'PropRiverCamp' }));
  });
}

/** 共享彩色声波环几何体 */
function getSoundRingGeometry() {
  return getOrCreateCached(PROP_GEO_CACHE, 'lz_prop_sound_ring_v1', () => {
    const g = new THREE.RingGeometry(0.42, 0.56, 28);
    g.rotateX(-Math.PI / 2);
    return markShared(g);
  });
}

export function createStreetPropsSystem({
  scene,
  player = null,
  collision = null,
  obstacleGrid = null,
  npcSystem = null,
  sound = null,
  hud = null,
  onLocalPropFx = null,
} = {}) {
  let disposed = false;

  const group = new THREE.Group();
  group.name = 'StreetPropsSystem';
  if (scene) scene.add(group);

  const propMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.58,
    metalness: 0.12,
  });

  // 1. 420 发光火星粒子 InstancedMesh（烟花双层菊花 + 二次星雨 + 仙女棒流光 + 能量饮微光 + 茶雾）
  const sparkGeo = new THREE.OctahedronGeometry(0.13, 0);
  const sparkMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.94,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const sparkMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, MAX_SPARKS);
  sparkMesh.name = 'StreetPropsSparks';
  sparkMesh.count = 0;
  sparkMesh.visible = false;
  sparkMesh.castShadow = false;
  sparkMesh.receiveShadow = false;
  sparkMesh.frustumCulled = false;
  sparkMesh.userData.skipAnimeOutline = true;
  sparkMesh.userData.skipPlanarReflection = true;
  group.add(sparkMesh);

  // 2. 饱满六瓣孔明灯 InstancedMesh
  const lanternMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    vertexColors: true,
    transparent: true,
    opacity: 0.94,
    side: THREE.DoubleSide,
  });
  const lanternMesh = new THREE.InstancedMesh(getSkyLanternGeometry(), lanternMat, MAX_LANTERNS);
  lanternMesh.name = 'StreetPropsSkyLanterns';
  lanternMesh.count = 0;
  lanternMesh.visible = false;
  lanternMesh.castShadow = false;
  lanternMesh.receiveShadow = false;
  lanternMesh.frustumCulled = false;
  lanternMesh.userData.skipAnimeOutline = true;
  group.add(lanternMesh);

  // 3. 音箱彩色声波环 InstancedMesh
  const soundRingMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const soundRingMesh = new THREE.InstancedMesh(getSoundRingGeometry(), soundRingMat, MAX_SOUND_RINGS);
  soundRingMesh.name = 'StreetPropsSoundRings';
  soundRingMesh.count = 0;
  soundRingMesh.visible = false;
  soundRingMesh.castShadow = false;
  soundRingMesh.receiveShadow = false;
  soundRingMesh.frustumCulled = false;
  soundRingMesh.userData.skipAnimeOutline = true;
  group.add(soundRingMesh);

  // 4. 独立 3D 实体道具网格（全部共享几何、castShadow=false、闲置隐藏）
  const fireworkBoxMesh = new THREE.Mesh(getFireworkBoxGeometry(), propMat);
  fireworkBoxMesh.name = 'StreetProp_FireworkBox';
  fireworkBoxMesh.visible = false;
  fireworkBoxMesh.castShadow = false;
  fireworkBoxMesh.receiveShadow = true;
  group.add(fireworkBoxMesh);

  const boomboxMesh = new THREE.Mesh(getBoomboxGeometry(), propMat);
  boomboxMesh.name = 'StreetProp_Boombox';
  boomboxMesh.visible = false;
  boomboxMesh.castShadow = false;
  boomboxMesh.receiveShadow = true;
  group.add(boomboxMesh);

  const campMesh = new THREE.Mesh(getRiverCampGeometry(), propMat);
  campMesh.name = 'StreetProp_RiverCamp';
  campMesh.visible = false;
  campMesh.castShadow = false;
  campMesh.receiveShadow = true;
  group.add(campMesh);

  const sparklerMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    vertexColors: true,
  });
  const sparklerMesh = new THREE.Mesh(getSparklerWandGeometry(), sparklerMat);
  sparklerMesh.name = 'StreetProp_SparklerWand';
  sparklerMesh.visible = false;
  sparklerMesh.castShadow = false;
  sparklerMesh.receiveShadow = false;
  sparklerMesh.userData.skipAnimeOutline = true;
  group.add(sparklerMesh);

  // ---------- 活跃状态与粒子池 ----------
  const sparks = new Array(MAX_SPARKS);
  for (let i = 0; i < MAX_SPARKS; i++) {
    sparks[i] = {
      active: false,
      x: 0, y: 0, z: 0,
      vx: 0, vy: 0, vz: 0,
      gravity: 9.8, drag: 0.98,
      age: 0, life: 1, size: 1,
      color: new THREE.Color(0xffffff),
    };
  }
  let sparkCursor = 0;

  const lanterns = [];       // { x, y, z, vx, vy, vz, age, life, sparkTimer }
  const rockets = [];        // { x, y, z, vx, vy, vz, delay, age, burstAt, trailTimer, paletteIdx }
  const secondaryBursts = []; // { x, y, z, delay, paletteIdx }
  const soundRings = [];     // { x, y, z, age, life, color }

  let fireworkBoxTimer = 0;
  let sparklerSec = 0;
  let sparklerEmitAccum = 0;
  let sparklerMountedHand = null;

  let boomboxState = null; // { x, y, z, yaw, age, life, ringTimer }
  let campState = null;    // { x, y, z, yaw, age, life, steamTimer }

  let speedBoostSec = 0;
  let luckBoostSec = 0;
  let repairShields = 0;
  let lastRemoteLaunchSfxMs = 0;
  let lastRemoteBurstSfxMs = 0;

  const _dummy = new THREE.Object3D();
  const _color = new THREE.Color();
  const _tipWorld = new THREE.Vector3();

  function getDistToPlayer(x, y, z) {
    const pos = player?.position;
    if (!pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.z)) return 0;
    return Math.hypot((Number(x) || 0) - pos.x, (Number(y) || 0) - (Number(pos.y) || 0), (Number(z) || 0) - pos.z);
  }

  function spawnSpark(x, y, z, vx, vy, vz, life, size, colorHex, gravity = 9.2, drag = 0.97) {
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return;
    const safeLife = Number.isFinite(life) ? THREE.MathUtils.clamp(life, 0.15, 6.0) : 0.65;
    const safeSize = Number.isFinite(size) ? THREE.MathUtils.clamp(size, 0.04, 4.0) : 0.5;
    const safeVx = Number.isFinite(vx) ? vx : 0;
    const safeVy = Number.isFinite(vy) ? vy : 0;
    const safeVz = Number.isFinite(vz) ? vz : 0;
    const safeGrav = Number.isFinite(gravity) ? THREE.MathUtils.clamp(gravity, -20, 40) : 9.2;
    const safeDrag = Number.isFinite(drag) ? THREE.MathUtils.clamp(drag, 0.8, 1.0) : 0.97;

    for (let k = 0; k < MAX_SPARKS; k++) {
      const idx = (sparkCursor + k) % MAX_SPARKS;
      const p = sparks[idx];
      if (!p.active || k === MAX_SPARKS - 1) {
        sparkCursor = (idx + 1) % MAX_SPARKS;
        p.active = true;
        p.x = x; p.y = y; p.z = z;
        p.vx = safeVx; p.vy = safeVy; p.vz = safeVz;
        p.gravity = safeGrav;
        p.drag = safeDrag;
        p.age = 0;
        p.life = safeLife;
        p.size = safeSize;
        if (colorHex && colorHex.isColor) {
          p.color.copy(colorHex);
        } else if (typeof colorHex === 'string' || (typeof colorHex === 'number' && Number.isFinite(colorHex))) {
          p.color.set(colorHex);
        } else {
          p.color.setHex(0xffd86b);
        }
        if (!Number.isFinite(p.color.r) || !Number.isFinite(p.color.g) || !Number.isFinite(p.color.b)) {
          p.color.setHex(0xffd86b);
        }
        return;
      }
    }
  }

  function playerYaw() {
    return Number.isFinite(player?.facingYaw) ? player.facingYaw : 0;
  }

  function getPlayerAnchor(forwardDist = 2.0) {
    const pos = player?.position || { x: 0, y: 0, z: 0 };
    const yaw = playerYaw();
    return {
      x: (Number(pos.x) || 0) + Math.sin(yaw) * forwardDist,
      y: Number(pos.y) || 0,
      z: (Number(pos.z) || 0) + Math.cos(yaw) * forwardDist,
      yaw,
    };
  }

  function findSafeGroundAnchor(forwardDist = 2.0, propRadius = 0.45, propHeight = 0.9, ignorePropId = null) {
    const pos = player?.position || { x: 0, y: 0, z: 0 };
    const px = Number(pos.x) || 0;
    const py = Number(pos.y) || 0;
    const pz = Number(pos.z) || 0;
    const yaw = playerYaw();
    const dists = [forwardDist, Math.max(1.25, forwardDist * 0.72), forwardDist + 0.65];
    const angOffsets = [0, 0.52, -0.52, 1.05, -1.05, Math.PI * 0.5, -Math.PI * 0.5];
    const dynOpts = ignorePropId ? { ignoreDynamicId: ignorePropId } : null;

    for (let di = 0; di < dists.length; di++) {
      const d = dists[di];
      for (let ai = 0; ai < angOffsets.length; ai++) {
        const ang = yaw + angOffsets[ai];
        const tx = px + Math.sin(ang) * d;
        const tz = pz + Math.cos(ang) * d;
        let ty = py;
        if (collision && typeof collision.sampleWalkableY === 'function') {
          const s = collision.sampleWalkableY(tx, tz, py, { stepUp: 0.75 });
          if (!s || s.inWaterBlocked || !Number.isFinite(s.y)) continue;
          if (Math.abs(s.y - py) > 0.75) continue;
          const sName = String(s.surfaceName || '');
          // 禁止把地面摆设/烟花箱/露营桌椅直接放到机动车道柏油路面（允许抬升人行道与广场）
          if (/MajorRoadCarriageway|MinorRoadCarriageway|BridgeHeadApproachesDeck|ViaductDecks|WenchangUnderpass/i.test(sName)) {
            continue;
          }
          ty = s.y;
        }
        if (collision?.isPointInsideAnyBuilding?.(tx, tz, propRadius)) continue;
        if (collision?.isPointBlockedByWallSegs?.(tx, tz, propRadius, ty)) continue;
        if (collision?.isDynamicBlocked?.(tx, tz, propRadius, ty, ty + propHeight, dynOpts)) continue;
        if (obstacleGrid?.blockedAt?.(tx, tz, propRadius, ty + 0.15, ty + propHeight)) continue;
        return { ok: true, x: tx, y: ty, z: tz, yaw };
      }
    }
    return { ok: false, x: px + Math.sin(yaw) * forwardDist, y: py, z: pz + Math.cos(yaw) * forwardDist, yaw };
  }

  function burstFirework(x, y, z, paletteIdx = 0, isRemote = false) {
    if (isRemote) {
      const dist = getDistToPlayer(x, y, z);
      const nowMs = Date.now();
      if (dist <= 95 && nowMs - lastRemoteBurstSfxMs >= 320) {
        lastRemoteBurstSfxMs = nowMs;
        sound?.playFireworkBurst?.({ isRemote: true, distanceM: dist });
      }
    } else {
      sound?.playFireworkBurst?.({ isRemote: false, distanceM: 0 });
    }
    const outerCol = FIREWORK_PALETTE[paletteIdx % FIREWORK_PALETTE.length];
    const innerCol = FIREWORK_PALETTE[(paletteIdx + 2) % FIREWORK_PALETTE.length];

    // 外层绚丽菊花球
    for (let i = 0; i < 58; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const speed = 9.5 + Math.random() * 7.5;
      spawnSpark(
        x, y, z,
        Math.sin(phi) * Math.cos(theta) * speed,
        Math.cos(phi) * speed + 1.8,
        Math.sin(phi) * Math.sin(theta) * speed,
        1.45 + Math.random() * 0.85,
        1.25 + Math.random() * 0.65,
        i % 4 === 0 ? innerCol : outerCol,
        4.2,
        0.96
      );
    }
    // 内层高亮花蕊
    for (let i = 0; i < 22; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const speed = 4.2 + Math.random() * 3.5;
      spawnSpark(
        x, y, z,
        Math.sin(phi) * Math.cos(theta) * speed,
        Math.cos(phi) * speed + 1.0,
        Math.sin(phi) * Math.sin(theta) * speed,
        1.05 + Math.random() * 0.45,
        0.95,
        0xfff4c2,
        3.6,
        0.95
      );
    }
    // 预约二次星雨垂坠
    secondaryBursts.push({ x, y, z, delay: 0.24, paletteIdx });
  }

  function mountSparklerToPlayer() {
    const hand = player?.avatar?.userData?.rig?.armR?.hand || null;
    if (hand) {
      if (sparklerMesh.parent !== hand) hand.add(sparklerMesh);
      sparklerMesh.position.set(0.02, -0.05, 0.05);
      sparklerMesh.rotation.set(0.95, 0, -0.18);
      sparklerMountedHand = hand;
    } else {
      if (sparklerMesh.parent !== group) group.add(sparklerMesh);
      sparklerMountedHand = null;
    }
    sparklerMesh.visible = true;
  }

  function unmountSparkler() {
    sparklerMesh.visible = false;
    if (sparklerMesh.parent && sparklerMesh.parent !== group) {
      sparklerMesh.parent.remove(sparklerMesh);
      group.add(sparklerMesh);
    }
    sparklerMountedHand = null;
  }

  function useItem(itemId) {
    const item = CATALOG_BY_ID.get(itemId);
    if (!item) return { ok: false, reason: 'unknown_item' };

    if (item.category === 'decor') {
      hud?.toast?.(`「${item.name}」已陈列进 1802 室江景公寓！`, 2600);
      return { ok: true, itemId, decor: true };
    }

    // 1. 柳江组合高空礼花：真 3D 红金礼花发射箱落地 + 3 连发高空双层菊花 + 二次星雨
    if (itemId === 'firework') {
      const a = findSafeGroundAnchor(2.4, 0.42, 0.7, 'streetprop-firework');
      if (!a.ok) {
        hud?.toast?.('前方空间受限或有障碍，请到开阔地面燃放礼花', 2200);
        return { ok: false, reason: 'blocked_placement' };
      }
      fireworkBoxMesh.position.set(a.x, a.y, a.z);
      fireworkBoxMesh.rotation.set(0, a.yaw, 0);
      fireworkBoxMesh.visible = true;
      fireworkBoxTimer = 5.0;
      collision?.setDynamicCircle?.('streetprop-firework', {
        cx: a.x,
        cz: a.z,
        r: 0.34,
        yMin: a.y - 0.05,
        yMax: a.y + 0.65,
        tag: 'street-prop',
      });

      const basePalette = Math.floor(Math.random() * FIREWORK_PALETTE.length);
      for (let v = 0; v < 3; v++) {
        rockets.push({
          x: a.x + (v - 1) * 0.14,
          y: a.y + 0.45,
          z: a.z + (v - 1) * 0.06,
          vx: (Math.random() - 0.5) * 2.0,
          vy: 31 + Math.random() * 5,
          vz: (Math.random() - 0.5) * 2.0,
          delay: v * 0.55,
          launched: false,
          age: 0,
          burstAt: 1.25 + Math.random() * 0.22,
          trailTimer: 0,
          paletteIdx: (basePalette + v) % FIREWORK_PALETTE.length,
        });
      }
      hud?.toast?.('红金组合礼花箱就位！3 连发高空礼花绽放柳江夜空', 2800);
      try {
        onLocalPropFx?.({ kind: 'firework', x: a.x, y: a.y, z: a.z, yaw: a.yaw, paletteIdx: basePalette });
      } catch {}
      return { ok: true, itemId };
    }

    // 2. 手持璀璨仙女棒：挂右手持续 45s 喷洒暖金流光火星
    if (itemId === 'sparkler') {
      sparklerSec = 45.0;
      sparklerEmitAccum = 0;
      mountSparklerToPlayer();
      sound?.playCoinChime?.();
      hud?.toast?.('手持璀璨仙女棒已点燃！流光火星持续 45 秒', 2600);
      const sp = getPlayerAnchor(0.5);
      try {
        onLocalPropFx?.({ kind: 'sparkler', x: sp.x, y: sp.y, z: sp.z, yaw: sp.yaw, paletteIdx: 1 });
      } catch {}
      return { ok: true, itemId };
    }

    // 3. 柳江祈福孔明灯：真 3D 饱满六瓣纸灯笼随风摇曳升空 28s
    if (itemId === 'sky_lantern') {
      const a = getPlayerAnchor(1.55);
      if (lanterns.length >= MAX_LANTERNS) lanterns.shift();
      lanterns.push({
        x: a.x,
        y: a.y + 1.35,
        z: a.z,
        vx: 0.42 + (Math.random() - 0.5) * 0.36,
        vy: 1.18 + Math.random() * 0.34,
        vz: 0.24 + (Math.random() - 0.5) * 0.36,
        age: 0,
        life: 28.0,
        sparkTimer: 0,
      });
      sound?.playCoinChime?.();
      hud?.toast?.('六瓣祈福孔明灯已放飞，随百里柳江晚风缓缓升空', 2600);
      try {
        onLocalPropFx?.({ kind: 'sky_lantern', x: a.x, y: a.y, z: a.z, yaw: a.yaw, paletteIdx: 0 });
      } catch {}
      return { ok: true, itemId };
    }

    // 4. 复古街头广场舞音箱：真 3D 音箱落地 + City-Pop 节拍 + 彩色声波环 + 吸引周边 NPC 围观欢呼
    if (itemId === 'boombox') {
      const a = findSafeGroundAnchor(1.85, 0.42, 0.7, 'streetprop-boombox');
      if (!a.ok) {
        hud?.toast?.('前方有墙体或障碍，请换空旷地面摆放复古音箱', 2200);
        return { ok: false, reason: 'blocked_placement' };
      }
      boomboxState = {
        x: a.x,
        y: a.y,
        z: a.z,
        yaw: a.yaw + Math.PI,
        age: 0,
        life: 20.0,
        ringTimer: 0,
      };
      boomboxMesh.position.set(a.x, a.y, a.z);
      boomboxMesh.rotation.set(0, boomboxState.yaw, 0);
      boomboxMesh.scale.setScalar(1);
      boomboxMesh.visible = true;
      collision?.setDynamicCircle?.('streetprop-boombox', {
        cx: a.x,
        cz: a.z,
        r: 0.36,
        yMin: a.y - 0.05,
        yMax: a.y + 0.65,
        tag: 'street-prop',
      });

      sound?.playBoomboxGroove?.(20);
      npcSystem?.attractToBoombox?.({ x: a.x, y: a.y, z: a.z }, 16, 14);
      hud?.toast?.('复古青柠音箱已落地！动感节拍吸引周边柳州街坊围观欢呼', 2800);
      return { ok: true, itemId };
    }

    // 5. 滨江露营折叠椅茶桌：真 3D 露营椅+茶桌+茶壶落地 60s，近处再次使用收回/远处重新摆放
    if (itemId === 'river_camp') {
      if (campState) {
        const distToCamp = Math.hypot((player?.position?.x || 0) - campState.x, (player?.position?.z || 0) - campState.z);
        if (distToCamp < 2.8) {
          reclaimCamp();
          return { ok: true, itemId, stowed: true };
        }
      }
      const a = findSafeGroundAnchor(2.05, 0.72, 0.95, 'streetprop-camp');
      if (!a.ok) {
        hud?.toast?.('前方空间不足或靠墙，请换开阔地面支起露营椅茶桌', 2200);
        return { ok: false, reason: 'blocked_placement' };
      }
      campState = {
        x: a.x,
        y: a.y,
        z: a.z,
        yaw: a.yaw,
        age: 0,
        life: 120.0,
        steamTimer: 0,
        seated: false,
        brewCount: 0,
        lastBrewAt: 0,
      };
      campMesh.position.set(a.x, a.y, a.z);
      campMesh.rotation.set(0, a.yaw, 0);
      campMesh.visible = true;
      collision?.setDynamicOBB?.('streetprop-camp', {
        cx: a.x,
        cz: a.z,
        halfW: 0.66,
        halfL: 0.48,
        yaw: a.yaw,
        yMin: a.y - 0.05,
        yMax: a.y + 0.92,
        tag: 'street-prop',
      });
      npcSystem?.setAttractionPoint?.('player_river_camp', {
        x: a.x,
        z: a.z,
        type: 'camp',
        radius: 14,
        maxCrowd: 3,
        active: true,
      });
      sound?.playCoinChime?.();
      const isTouchUi = typeof document !== 'undefined' && document.body?.classList?.contains('lz-touch-active');
      hud?.toast?.(
        isTouchUi
          ? '滨江露营椅与青瓷热茶已支起！靠近点击「互动」落座煮茶享 120 秒柳江慢时光增益'
          : '滨江露营椅与青瓷热茶已支起！靠近按 F 落座煮茶享 120 秒柳江慢时光增益',
        3200
      );
      return { ok: true, itemId };
    }

    // 6. 冰镇木薯羹能量饮：畅饮动作 + 薄荷清凉光效 + 90s 移速与收益增益
    if (itemId === 'cassava_boost') {
      speedBoostSec = 90.0;
      player?.playEmote?.('slurp');
      sound?.playCoinChime?.();
      const a = getPlayerAnchor(0.4);
      for (let i = 0; i < 18; i++) {
        const ang = (i / 18) * Math.PI * 2;
        spawnSpark(
          a.x + Math.cos(ang) * 0.45,
          a.y + 1.05 + Math.random() * 0.5,
          a.z + Math.sin(ang) * 0.45,
          Math.cos(ang) * 1.1,
          1.4 + Math.random() * 0.8,
          Math.sin(ang) * 1.1,
          1.2,
          0.65,
          i % 2 === 0 ? 0x00e6b8 : 0xccf73a,
          -0.6,
          0.97
        );
      }
      hud?.toast?.('冰镇木薯羹能量饮生效！90 秒步行/奔跑 +25%，摆摊与小游戏收益 +15%！', 3000);
      return { ok: true, itemId };
    }

    // 7. 五菱幸运护符（保留 repair_kit ID 兼容存档）：60 秒幸运增益 + 车身防刮擦保护
    if (itemId === 'repair_kit') {
      luckBoostSec = 60.0;
      repairShields = Math.min(MAX_REPAIR_SHIELDS, repairShields + 1);
      sound?.playCoinChime?.();
      const a = getPlayerAnchor(0.5);
      for (let i = 0; i < 14; i++) {
        const ang = (i / 14) * Math.PI * 2;
        spawnSpark(
          a.x + Math.cos(ang) * 0.55,
          a.y + 1.1,
          a.z + Math.sin(ang) * 0.55,
          Math.cos(ang) * 0.9,
          1.2 + Math.random() * 0.6,
          Math.sin(ang) * 0.9,
          1.0,
          0.62,
          i % 2 === 0 ? 0xf59e0b : 0xccf73a,
          -0.5,
          0.97
        );
      }
      hud?.toast?.('五菱幸运护符生效！60 秒钓鱼/套圈/摆摊幸运值提升，并附带车身防刮擦保护', 2800);
      return { ok: true, itemId, luckBoostSec: 60, repairShields };
    }

    return { ok: true, itemId };
  }

  let teaBuffSec = 0;

  // 就近收回露营椅/茶桌悬浮轻胶囊（移动端一键收回，零依赖重开背包）
  let campReclaimBtnEl = null;
  let campReclaimVisible = false;
  function ensureCampReclaimBtn() {
    if (typeof document === 'undefined' || !document.body) return null;
    if (campReclaimBtnEl) return campReclaimBtnEl;
    if (!document.getElementById('lz-camp-reclaim-style') && document.head) {
      const st = document.createElement('style');
      st.id = 'lz-camp-reclaim-style';
      st.textContent = `
        #lz-camp-reclaim-pill {
          position: fixed;
          left: 50%;
          bottom: 120px;
          transform: translateX(-50%);
          z-index: 33;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 6px 12px;
          border-radius: 999px;
          background: #ffffff;
          color: #14181f;
          border: 2px solid #14181f;
          box-shadow: 3px 3px 0 #14181f;
          font: 900 11.5px/1 var(--font-ui, -apple-system, "PingFang SC", sans-serif);
          cursor: pointer;
          pointer-events: auto;
          user-select: none;
          touch-action: manipulation;
        }
        #lz-camp-reclaim-pill[hidden] { display: none !important; }
        #lz-camp-reclaim-pill:active { background: #ccf73a; transform: translateX(-50%) translate(1px, 1px); }
        body.lz-touch-active #lz-camp-reclaim-pill {
          bottom: calc(174px + env(safe-area-inset-bottom, 0px));
        }
        @media (max-width: 560px) {
          body.lz-touch-active #lz-camp-reclaim-pill {
            bottom: calc(258px + env(safe-area-inset-bottom, 0px));
          }
        }
      `;
      document.head.appendChild(st);
    }
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'lz-camp-reclaim-pill';
    btn.hidden = true;
    btn.textContent = '收回露营';
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      reclaimCamp();
    });
    document.body.appendChild(btn);
    campReclaimBtnEl = btn;
    return btn;
  }

  function syncCampReclaimPill(show) {
    const want = Boolean(show);
    if (want === campReclaimVisible) return;
    campReclaimVisible = want;
    if (want) {
      const btn = ensureCampReclaimBtn();
      if (btn) btn.hidden = false;
    } else if (campReclaimBtnEl) {
      campReclaimBtnEl.hidden = true;
    }
  }

  function reclaimCamp({ silent = false } = {}) {
    if (disposed || !campState) return false;
    campState = null;
    campMesh.visible = false;
    collision?.removeDynamicOBB?.('streetprop-camp');
    npcSystem?.setAttractionPoint?.('player_river_camp', { active: false });
    syncCampReclaimPill(false);
    if (!silent) {
      sound?.playUiClick?.();
      hud?.toast?.('已收回滨江露营折叠椅与茶桌', 2200);
    }
    return true;
  }

  function getCampInteractPrompt() {
    if (disposed || !campState || player?.mode !== 'foot') return null;
    const px = Number(player?.position?.x);
    const pz = Number(player?.position?.z);
    if (!Number.isFinite(px) || !Number.isFinite(pz)) return null;
    const dist = Math.hypot(px - campState.x, pz - campState.z);
    if (dist > 2.75) return null;
    if (campState.seated) {
      return {
        key: 'F',
        label: '续斟青瓷热茶 · 延长柳江慢时光增益',
        sub: `已落座露营椅 · 幸运 +15% 剩余 ${Math.max(0, Math.ceil(teaBuffSec))}s（走开自动起身）`,
      };
    }
    return {
      key: 'F',
      label: '落座露营椅 · 现煮滨江青瓷热茶',
      sub: '坐看百里柳江并获得 120 秒幸运 +15% / 移速增益',
    };
  }

  function handleCampInteract() {
    if (disposed || !campState || player?.mode !== 'foot') return false;
    const px = Number(player?.position?.x);
    const pz = Number(player?.position?.z);
    if (!Number.isFinite(px) || !Number.isFinite(pz)) return false;
    if (Math.hypot(px - campState.x, pz - campState.z) > 2.85) return false;

    const nowMs = Date.now();
    const firstSit = !campState.seated;
    campState.seated = true;
    campState.age = 0; // 续茶刷新露营存在时间
    teaBuffSec = 120.0;
    luckBoostSec = Math.max(luckBoostSec, 120.0);

    // 引导玩家面向江景落座于折叠椅旁并播放品茶动作
    try {
      player.playEmote?.('slurp');
    } catch {
      /* ignore */
    }
    sound?.playCoinChime?.();

    const cosY = Math.cos(campState.yaw);
    const sinY = Math.sin(campState.yaw);
    const tx = campState.x + 0.42 * cosY - 0.03 * sinY;
    const tz = campState.z - 0.42 * sinY - 0.03 * cosY;
    for (let k = 0; k < 14; k++) {
      const ang = (k / 14) * Math.PI * 2;
      spawnSpark(
        tx,
        campState.y + 0.72,
        tz,
        Math.cos(ang) * 0.42,
        0.75 + Math.random() * 0.55,
        Math.sin(ang) * 0.42,
        1.15,
        0.34,
        k % 2 === 0 ? 0xeef8f4 : 0xccf73a,
        -0.15,
        0.98
      );
    }

    if (nowMs - (campState.lastBrewAt || 0) >= 15000) {
      campState.lastBrewAt = nowMs;
      campState.brewCount = (campState.brewCount || 0) + 1;
      hud?.toast?.(
        firstSit
          ? '落座滨江露营椅，斟上一杯柳州热茶！获得 120 秒「慢时光幸运 +15%」增益'
          : `再续一壶柳江青瓷热茶（第 ${campState.brewCount} 壶）！幸运 +15% 增益已刷新至 120 秒`,
        3200
      );
    } else {
      hud?.toast?.('轻抿一口柳江青瓷热茶，微风拂面好惬意！', 2200);
    }
    return true;
  }

  function getActiveBuffs() {
    return {
      speedBoostSec: Math.max(0, Math.ceil(speedBoostSec)),
      luckBoostSec: Math.max(0, Math.ceil(luckBoostSec)),
      teaBuffSec: Math.max(0, Math.ceil(teaBuffSec)),
      teaLuckMult: teaBuffSec > 0 ? 1.15 : 1.0,
      campSeated: Boolean(campState && campState.seated),
      repairShields,
      sparklerSec: Math.max(0, Math.ceil(sparklerSec)),
      hasCamp: Boolean(campState),
      hasBoombox: Boolean(boomboxState),
    };
  }

  function update(dt) {
    if (disposed) return;
    const safeDt = Math.min(0.1, Math.max(0.001, Number(dt) || 0.016));

    // 0. 能量饮、幸运护符与滨江热茶增益倒计时
    if (speedBoostSec > 0) {
      speedBoostSec = Math.max(0, speedBoostSec - safeDt);
    }
    if (luckBoostSec > 0) {
      luckBoostSec = Math.max(0, luckBoostSec - safeDt);
    }
    if (teaBuffSec > 0) {
      teaBuffSec = Math.max(0, teaBuffSec - safeDt);
    }

    // 1. 红金礼花发射箱定时收起
    if (fireworkBoxTimer > 0) {
      fireworkBoxTimer -= safeDt;
      if (fireworkBoxTimer <= 0) {
        fireworkBoxTimer = 0;
        fireworkBoxMesh.visible = false;
        collision?.removeDynamicCircle?.('streetprop-firework');
      }
    }

    // 2. 3 连发高空礼花火箭 + 二次星雨
    for (let i = rockets.length - 1; i >= 0; i--) {
      const r = rockets[i];
      if (r.delay > 0) {
        r.delay -= safeDt;
        continue;
      }
      if (!r.launched) {
        r.launched = true;
        if (r.isRemote) {
          const dist = getDistToPlayer(r.x, r.y, r.z);
          const nowMs = Date.now();
          if (dist <= 85 && nowMs - lastRemoteLaunchSfxMs >= 420) {
            lastRemoteLaunchSfxMs = nowMs;
            sound?.playFireworkLaunch?.({ isRemote: true, distanceM: dist });
          }
        } else {
          sound?.playFireworkLaunch?.({ isRemote: false, distanceM: 0 });
        }
      }
      r.age += safeDt;
      r.x += r.vx * safeDt;
      r.y += r.vy * safeDt;
      r.z += r.vz * safeDt;
      r.vy -= 5.0 * safeDt;
      r.trailTimer += safeDt;
      if (r.trailTimer >= 0.028) {
        r.trailTimer = 0;
        spawnSpark(
          r.x, r.y, r.z,
          (Math.random() - 0.5) * 0.9, -2.0, (Math.random() - 0.5) * 0.9,
          0.42, 0.65, 0xffe29a, 2.2, 0.95
        );
      }
      if (r.age >= r.burstAt) {
        burstFirework(r.x, r.y, r.z, r.paletteIdx, Boolean(r.isRemote));
        rockets.splice(i, 1);
      }
    }

    for (let i = secondaryBursts.length - 1; i >= 0; i--) {
      const sb = secondaryBursts[i];
      sb.delay -= safeDt;
      if (sb.delay <= 0) {
        for (let k = 0; k < 20; k++) {
          const ang = Math.random() * Math.PI * 2;
          const rOff = 2.0 + Math.random() * 5.2;
          spawnSpark(
            sb.x + Math.cos(ang) * rOff,
            sb.y + (Math.random() - 0.3) * 3.5,
            sb.z + Math.sin(ang) * rOff,
            Math.cos(ang) * 1.4,
            -0.8 - Math.random() * 1.4,
            Math.sin(ang) * 1.4,
            1.4 + Math.random() * 0.7,
            0.78,
            0xffe699,
            2.4,
            0.97
          );
        }
        secondaryBursts.splice(i, 1);
      }
    }

    // 3. 手持璀璨仙女棒更新（持续 45s 喷洒暖金流光火星）
    if (sparklerSec > 0) {
      sparklerSec = Math.max(0, sparklerSec - safeDt);
      if (sparklerSec <= 0) {
        unmountSparkler();
      } else {
        const curHand = player?.avatar?.userData?.rig?.armR?.hand || null;
        if (curHand && curHand !== sparklerMountedHand) {
          mountSparklerToPlayer();
        }
        if (sparklerMountedHand && player?.avatar?.visible !== false) {
          sparklerMesh.visible = true;
          _tipWorld.set(0, 0.49, 0).applyMatrix4(sparklerMesh.matrixWorld);
        } else {
          // 兜底跟随角色右前方（第一人称或换乘时仍可见流光火星）
          const a = getPlayerAnchor(0.55);
          const rightX = Math.cos(a.yaw) * 0.28;
          const rightZ = -Math.sin(a.yaw) * 0.28;
          sparklerMesh.position.set(a.x + rightX, a.y + 1.08, a.z + rightZ);
          sparklerMesh.rotation.set(0.32, a.yaw, -0.22);
          sparklerMesh.visible = true;
          _tipWorld.set(a.x + rightX, a.y + 1.52, a.z + rightZ);
        }
        sparklerEmitAccum += safeDt;
        if (sparklerEmitAccum >= 0.028) {
          sparklerEmitAccum = 0;
          for (let k = 0; k < 2; k++) {
            const ang = Math.random() * Math.PI * 2;
            const spd = 0.65 + Math.random() * 1.55;
            spawnSpark(
              _tipWorld.x, _tipWorld.y, _tipWorld.z,
              Math.cos(ang) * spd,
              0.4 + Math.random() * 1.15,
              Math.sin(ang) * spd,
              0.32 + Math.random() * 0.28,
              0.34 + Math.random() * 0.22,
              k === 0 ? 0xffe484 : 0xfff8dc,
              5.4,
              0.94
            );
          }
        }
      }
    }

    // 4. 复古街头音箱更新（节奏律动 + 彩色声波环）
    if (boomboxState) {
      boomboxState.age += safeDt;
      if (boomboxState.age >= boomboxState.life) {
        boomboxState = null;
        boomboxMesh.visible = false;
        collision?.removeDynamicCircle?.('streetprop-boombox');
      } else {
        const beat = Math.abs(Math.sin(boomboxState.age * 7.2));
        boomboxMesh.scale.set(1 + beat * 0.06, 1 + beat * 0.09, 1 + beat * 0.06);
        boomboxMesh.position.y = boomboxState.y + beat * 0.03;
        boomboxState.ringTimer += safeDt;
        if (boomboxState.ringTimer >= 0.52) {
          boomboxState.ringTimer = 0;
          if (soundRings.length >= MAX_SOUND_RINGS) soundRings.shift();
          soundRings.push({
            x: boomboxState.x,
            y: boomboxState.y + 0.08,
            z: boomboxState.z,
            age: 0,
            life: 1.45,
            color: new THREE.Color(Math.floor(boomboxState.age * 2) % 2 === 0 ? 0xccf73a : 0x00e0b0),
          });
          // 跃动彩色音符火星
          for (let k = 0; k < 6; k++) {
            const ang = (k / 6) * Math.PI * 2 + boomboxState.age;
            spawnSpark(
              boomboxState.x, boomboxState.y + 0.34, boomboxState.z,
              Math.cos(ang) * 2.2, 1.4 + Math.random() * 0.8, Math.sin(ang) * 2.2,
              0.65, 0.45, k % 2 === 0 ? 0xccf73a : 0x00d9a6, 1.8, 0.96
            );
          }
        }
      }
    }

    // 更新扩散彩色声波环
    let activeRingCount = 0;
    for (let i = soundRings.length - 1; i >= 0; i--) {
      const sr = soundRings[i];
      sr.age += safeDt;
      if (sr.age >= sr.life) {
        soundRings.splice(i, 1);
        continue;
      }
      const u = sr.age / sr.life;
      const sc = 0.8 + u * 6.8;
      _dummy.position.set(sr.x, sr.y + u * 0.25, sr.z);
      _dummy.rotation.set(0, sr.age * 0.8, 0);
      _dummy.scale.set(sc, 1, sc);
      _dummy.updateMatrix();
      soundRingMesh.setMatrixAt(activeRingCount, _dummy.matrix);
      _color.copy(sr.color).multiplyScalar(Math.max(0.05, 1 - u));
      soundRingMesh.setColorAt(activeRingCount, _color);
      activeRingCount++;
    }
    soundRingMesh.count = activeRingCount;
    soundRingMesh.visible = activeRingCount > 0;
    if (activeRingCount > 0) {
      soundRingMesh.instanceMatrix.needsUpdate = true;
      if (soundRingMesh.instanceColor) soundRingMesh.instanceColor.needsUpdate = true;
    }

    // 5. 滨江露营折叠椅茶桌更新（120s + 轻柔热茶蒸汽 + 自动起身检测）
    if (campState) {
      campState.age += safeDt;
      const pPosCamp = player?.position || null;
      const dCampNow = pPosCamp ? Math.hypot(pPosCamp.x - campState.x, pPosCamp.z - campState.z) : Infinity;
      const showReclaim = Boolean(
        player?.mode === 'foot' &&
          !player?.photo &&
          !player?.isInputLocked &&
          dCampNow <= 2.9
      );
      syncCampReclaimPill(showReclaim);
      if (campState.seated && pPosCamp) {
        if (dCampNow > 2.65 || player.mode !== 'foot') {
          campState.seated = false;
        }
      }
      if (campState.age >= campState.life) {
        campState = null;
        campMesh.visible = false;
        collision?.removeDynamicOBB?.('streetprop-camp');
        npcSystem?.setAttractionPoint?.('player_river_camp', { active: false });
        syncCampReclaimPill(false);
      } else {
        campState.steamTimer += safeDt;
        if (campState.steamTimer >= 0.45) {
          campState.steamTimer = 0;
          const cosY = Math.cos(campState.yaw);
          const sinY = Math.sin(campState.yaw);
          const tx = campState.x + 0.42 * cosY - 0.03 * sinY;
          const tz = campState.z - 0.42 * sinY - 0.03 * cosY;
          spawnSpark(
            tx, campState.y + 0.70, tz,
            (Math.random() - 0.5) * 0.14, 0.55 + Math.random() * 0.25, (Math.random() - 0.5) * 0.14,
            1.1, 0.26, 0xeef8f4, -0.18, 0.99
          );
        }
      }
    } else if (campReclaimVisible) {
      syncCampReclaimPill(false);
    }

    // 6. 饱满六瓣孔明灯升空更新
    let activeLanternCount = 0;
    for (let i = lanterns.length - 1; i >= 0; i--) {
      const l = lanterns[i];
      l.age += safeDt;
      if (l.age >= l.life) {
        lanterns.splice(i, 1);
        continue;
      }
      l.x += (l.vx + Math.sin(l.age * 0.65) * 0.22) * safeDt;
      l.y += l.vy * safeDt;
      l.z += (l.vz + Math.cos(l.age * 0.58) * 0.18) * safeDt;
      l.sparkTimer += safeDt;
      if (l.sparkTimer >= 0.55) {
        l.sparkTimer = 0;
        spawnSpark(l.x, l.y + 0.06, l.z, (Math.random() - 0.5) * 0.2, -0.35, (Math.random() - 0.5) * 0.2, 0.55, 0.28, 0xffae42, 0.8, 0.97);
      }
      const fade = l.age > l.life - 3.5 ? Math.max(0.05, (l.life - l.age) / 3.5) : 1;
      _dummy.position.set(l.x, l.y, l.z);
      _dummy.rotation.set(Math.sin(l.age * 1.2) * 0.07, l.age * 0.35, Math.cos(l.age * 1.0) * 0.07);
      _dummy.scale.setScalar(fade);
      _dummy.updateMatrix();
      lanternMesh.setMatrixAt(activeLanternCount, _dummy.matrix);
      activeLanternCount++;
    }
    lanternMesh.count = activeLanternCount;
    lanternMesh.visible = activeLanternCount > 0;
    if (activeLanternCount > 0) {
      lanternMesh.instanceMatrix.needsUpdate = true;
    }

    // 7. 发光粒子池批量写入 InstancedMesh（严格防御 NaN 粒子永生与非法矩阵上传）
    let activeSparkCount = 0;
    for (let i = 0; i < MAX_SPARKS; i++) {
      const p = sparks[i];
      if (!p.active) continue;
      if (!Number.isFinite(p.life) || p.life <= 0 || !Number.isFinite(p.age) || !Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z)) {
        p.active = false;
        continue;
      }
      p.age += safeDt;
      if (p.age >= p.life) {
        p.active = false;
        continue;
      }
      const damp = Math.pow(p.drag, safeDt * 60);
      p.vx *= damp;
      p.vy = p.vy * damp - p.gravity * safeDt;
      p.vz *= damp;
      p.x += p.vx * safeDt;
      p.y += p.vy * safeDt;
      p.z += p.vz * safeDt;

      const t = THREE.MathUtils.clamp(1 - p.age / p.life, 0, 1);
      const sc = THREE.MathUtils.clamp(p.size * (0.32 + t * 0.92), 0.04, 6.0);
      if (!Number.isFinite(sc) || !Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z)) {
        p.active = false;
        continue;
      }
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(p.age * 4, p.age * 3, 0);
      _dummy.scale.setScalar(sc);
      _dummy.updateMatrix();
      sparkMesh.setMatrixAt(activeSparkCount, _dummy.matrix);
      _color.copy(p.color).multiplyScalar(0.55 + t * 0.65);
      sparkMesh.setColorAt(activeSparkCount, _color);
      activeSparkCount++;
    }
    sparkMesh.count = activeSparkCount;
    sparkMesh.visible = activeSparkCount > 0;
    if (activeSparkCount > 0) {
      sparkMesh.instanceMatrix.needsUpdate = true;
      if (sparkMesh.instanceColor) sparkMesh.instanceColor.needsUpdate = true;
    }
  }

  function getStats() {
    return {
      activeSparks: sparkMesh.count,
      activeLanterns: lanternMesh.count,
      activeSoundRings: soundRingMesh.count,
      hasFireworkBox: fireworkBoxMesh.visible,
      hasSparkler: sparklerSec > 0,
      hasBoombox: Boolean(boomboxState),
      hasCamp: Boolean(campState),
      speedBoostSec: Math.ceil(speedBoostSec),
      luckBoostSec: Math.ceil(luckBoostSec),
      repairShields,
    };
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    collision?.removeDynamicCircle?.('streetprop-firework');
    collision?.removeDynamicCircle?.('streetprop-boombox');
    collision?.removeDynamicOBB?.('streetprop-camp');
    npcSystem?.setAttractionPoint?.('player_river_camp', { active: false });
    syncCampReclaimPill(false);
    if (campReclaimBtnEl) {
      campReclaimBtnEl.remove();
      campReclaimBtnEl = null;
    }
    unmountSparkler();
    sparkMesh.dispose();
    lanternMesh.dispose();
    soundRingMesh.dispose();
    sparkGeo.dispose();
    sparkMat.dispose();
    lanternMat.dispose();
    soundRingMat.dispose();
    propMat.dispose();
    sparklerMat.dispose();
    if (group.parent) group.parent.remove(group);
  }

  function spawnRemotePropFx({ kind = 'firework', x = 0, y = 0, z = 0, paletteIdx = 0 } = {}) {
    if (disposed) return false;
    const rx = Number(x) || 0;
    const ry = Number(y) || 0;
    const rz = Number(z) || 0;
    const pIdx = Math.abs(Math.floor(Number(paletteIdx) || 0)) % FIREWORK_PALETTE.length;

    if (kind === 'firework') {
      // 防止多人同时燃放爆火箭数组
      if (rockets.length > 36) rockets.splice(0, rockets.length - 36);
      for (let v = 0; v < 3; v++) {
        rockets.push({
          x: rx + (v - 1) * 0.16,
          y: ry + 0.45,
          z: rz + (v - 1) * 0.08,
          vx: (Math.random() - 0.5) * 2.2,
          vy: 31 + Math.random() * 5,
          vz: (Math.random() - 0.5) * 2.2,
          delay: v * 0.52,
          launched: false,
          age: 0,
          burstAt: 1.25 + Math.random() * 0.22,
          trailTimer: 0,
          paletteIdx: (pIdx + v) % FIREWORK_PALETTE.length,
          isRemote: true,
        });
      }
      return true;
    }

    if (kind === 'sky_lantern') {
      if (lanterns.length >= MAX_LANTERNS) lanterns.shift();
      lanterns.push({
        x: rx,
        y: ry + 1.35,
        z: rz,
        vx: 0.42 + (Math.random() - 0.5) * 0.36,
        vy: 1.18 + Math.random() * 0.34,
        vz: 0.24 + (Math.random() - 0.5) * 0.36,
        age: 0,
        life: 28.0,
        sparkTimer: 0,
      });
      return true;
    }

    if (kind === 'sparkler') {
      const col = FIREWORK_PALETTE[1] || FIREWORK_PALETTE[0];
      for (let k = 0; k < 14; k++) {
        spawnSpark(
          rx + (Math.random() - 0.5) * 0.3,
          ry + 1.25 + (Math.random() - 0.5) * 0.25,
          rz + (Math.random() - 0.5) * 0.3,
          (Math.random() - 0.5) * 2.4,
          1.2 + Math.random() * 1.8,
          (Math.random() - 0.5) * 2.4,
          0.42 + Math.random() * 0.28,
          0.38 + Math.random() * 0.22,
          col,
          4.5,
          0.95
        );
      }
      return true;
    }

    return false;
  }

  return {
    group,
    useItem,
    spawnRemotePropFx,
    getActiveBuffs,
    getCampInteractPrompt,
    handleCampInteract,
    reclaimCamp,
    getInteractPrompt: getCampInteractPrompt,
    handleInteract: handleCampInteract,
    update,
    getStats,
    dispose,
  };
}
