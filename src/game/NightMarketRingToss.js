import {
  RING_TOSS_PRIZES, getPrizeLiveX, getCarpetFloorY, AIM_MAX_YAW, GRAVITY,
  predictLandingPoint,
} from './arcade/RingFlight.js';
export { RING_TOSS_PRIZES, getPrizeLiveX };
import { itemStage, mountItemStudio } from '../ui/ItemStudio.js';
import { RINGS, atStation } from './arcade/ArcadePlan.js';
import { getAnimeToonGradient } from '../engine/ClayToonMaterials.js';
import * as THREE from 'three';
import {
  getOrCreateCached,
  markShared,
  mergeWithVertexColors,
  safeDisposeInstance,
} from '../player/ProceduralAssetUtils.js';
import { optimizeStaticCanvasTexture } from '../map/MapTextureUtils.js';
import { NINEBOT_MOD_CATALOG } from '../player/VehicleRegistry.js';

// 机台只在万象城室内装配。玩家进入挑战后，单独用动态奖品和物理圈替换本机台的静态合批。
const ROUND_COST = 20;
const RINGS_PER_ROUND = 5;
const RING_MAJOR_R = 0.145;
const RING_TUBE_R = 0.02;
const ARC_DOT_COUNT = 26;
const DEFAULT_IDLE_POWER = 0.21;
const MIN_POWER = 0.06;
const RING_STYLE_ID = 'lz-ring-toss-style';
const RING_COLORS = Object.freeze([
  0xccf73a, // 荧光青柠
  0xff4d5a, // 珊瑚红
  0x38bdf8, // 柳江冰蓝
  0xf59e0b, // 琥珀金
  0xf48fb1, // 洋紫荆粉
]);

const TOSS_GEO_CACHE = new Map();
const TOSS_MAT_CACHE = new Map();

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

function sphPart(r, ws, hs, x, y, z, color, scale = null) {
  const geo = new THREE.SphereGeometry(r, ws, hs);
  if (scale) geo.scale(scale[0], scale[1], scale[2]);
  return {
    geo,
    pos: [x, y, z],
    color,
    disposeSource: true,
  };
}

function lathePart(pointsXY, segs, x, y, z, color, rot = null) {
  const pts = pointsXY.map(([px, py]) => new THREE.Vector2(px, py));
  return {
    geo: new THREE.LatheGeometry(pts, segs),
    pos: [x, y, z],
    rot,
    color,
    disposeSource: true,
  };
}

function tubePart(curvePts, tubularSegs, radius, radialSegs, x, y, z, color) {
  const curve = new THREE.CatmullRomCurve3(curvePts.map(([cx, cy, cz]) => new THREE.Vector3(cx, cy, cz)));
  return {
    geo: new THREE.TubeGeometry(curve, tubularSegs, radius, radialSegs, false),
    pos: [x, y, z],
    color,
    disposeSource: true,
  };
}

function torusPart(r, tube, rSegs, tSegs, x, y, z, color, rot = null) {
  return {
    geo: new THREE.TorusGeometry(r, tube, rSegs, tSegs),
    pos: [x, y, z],
    rot,
    color,
    disposeSource: true,
  };
}

function attachVertexColorWarmGlow(mat, keyTag) {
  mat.customProgramCacheKey = () => keyTag;
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n#ifdef USE_COLOR\n  totalEmissiveRadiance *= vColor.rgb;\n#endif'
    );
  };
  return mat;
}

function getSharedStandardMat() {
  return getOrCreateCached(TOSS_MAT_CACHE, 'ringtoss_std_v3', () => {
    // 暖色夜市串灯漫射补光（0 动态光源）：借顶点色调制暖光自发光，夜晚摊台红毯/木板与青柠边条清晰温润
    const mat = new THREE.MeshToonMaterial({
      gradientMap: getAnimeToonGradient('crisp3'),
      color: 0xffffff,
      vertexColors: true,
      emissive: 0xffe4bc,
      emissiveIntensity: 0.28,
    });
    return markShared(attachVertexColorWarmGlow(mat, 'ringtoss_booth_warm_glow_v1'));
  });
}

function getSharedPrizeMat() {
  return getOrCreateCached(TOSS_MAT_CACHE, 'ringtoss_prize_std_v3', () => {
    // 雕塑级奖品专属暖光材质（0 动态光源）：夜晚大白鹅/毛绒鸭/五菱车模/汽水瓶色彩鲜明诱人
    const mat = new THREE.MeshToonMaterial({
      gradientMap: getAnimeToonGradient('crisp3'),
      color: 0xffffff,
      vertexColors: true,
      emissive: 0xfff3dc,
      emissiveIntensity: 0.44,
    });
    return markShared(attachVertexColorWarmGlow(mat, 'ringtoss_prize_warm_glow_v1'));
  });
}

function getSharedBasicMat() {
  return getOrCreateCached(TOSS_MAT_CACHE, 'ringtoss_basic_v2', () =>
    markShared(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        vertexColors: true,
      })
    )
  );
}

/** 1) 实心夜市摊架 + 三阶红/荧光青柠套圈地毯（userData.obstacle = true） */
function getBoothCounterGeometry() {
  return getOrCreateCached(TOSS_GEO_CACHE, 'ringtoss_booth_counter_v1', () => {
    const ink = 0x203241;
    const wood = 0x173e49;
    const carpetRed = 0x287567;
    const carpetRedHi = 0x339383;
    const lime = 0xffca73;
    const cream = 0xf4f6f9;

    const parts = [
      boxPart(4.5, 0.24, 3.6, 0, -0.08, 0.05, ink),

      boxPart(4.16, 0.08, 1.35, 0, 0.04, 0.85, carpetRed),
      boxPart(4.18, 0.03, 0.06, 0, 0.075, 1.50, lime),

      boxPart(4.16, 0.24, 1.05, 0, 0.12, -0.25, carpetRedHi),
      boxPart(4.18, 0.035, 0.06, 0, 0.235, 0.26, lime),

      boxPart(4.16, 0.42, 0.96, 0, 0.21, -1.16, carpetRed),
      boxPart(4.18, 0.035, 0.06, 0, 0.415, -0.69, lime),

      boxPart(0.14, 2.66, 0.14, -2.14, 1.33, 1.72, ink),
      boxPart(0.14, 2.66, 0.14, 2.14, 1.33, 1.72, ink),
      boxPart(0.14, 2.66, 0.14, -2.14, 1.33, -1.62, ink),
      boxPart(0.14, 2.66, 0.14, 2.14, 1.33, -1.62, ink),

      boxPart(4.32, 1.56, 0.10, 0, 1.02, -1.66, wood),
      boxPart(4.38, 0.10, 0.14, 0, 1.82, -1.66, ink),
      boxPart(4.18, 0.06, 0.12, 0, 1.70, -1.63, lime),
      boxPart(3.86, 0.62, 0.06, 0, 1.24, -1.60, cream),

      boxPart(0.10, 0.56, 3.36, -2.14, 0.30, 0.05, wood),
      boxPart(0.10, 0.56, 3.36, 2.14, 0.30, 0.05, wood),
    ];

    return markShared(mergeWithVertexColors(parts, { name: 'RingTossBoothCounter' }));
  });
}

/** 2) 前侧腰高投掷围栏 + 侧扶手（userData.obstacle = true, isThinBarrier = true） */
function getThrowRailGeometry() {
  return getOrCreateCached(TOSS_GEO_CACHE, 'ringtoss_throw_rail_v1', () => {
    const ink = 0x14181f;
    const lime = 0xffca73;
    const white = 0xf4f6f9;
    const parts = [
      boxPart(4.40, 0.07, 0.10, 0, 0.86, 1.85, lime),
      boxPart(4.34, 0.05, 0.06, 0, 0.50, 1.85, ink),
      boxPart(0.08, 0.86, 0.08, -2.14, 0.43, 1.85, ink),
      boxPart(0.08, 0.86, 0.08, -0.72, 0.43, 1.85, ink),
      boxPart(0.08, 0.86, 0.08, 0.72, 0.43, 1.85, ink),
      boxPart(0.08, 0.86, 0.08, 2.14, 0.43, 1.85, ink),
      boxPart(0.32, 0.09, 0.12, 0, 0.87, 1.85, white),
      boxPart(0.06, 0.06, 3.45, -2.14, 0.86, 0.12, ink),
      boxPart(0.06, 0.06, 3.45, 2.14, 0.86, 0.12, ink),
    ];
    return markShared(mergeWithVertexColors(parts, { name: 'RingTossThrowRail' }));
  });
}

/** 3) 青绿条纹机台顶棚（userData.obstacle = false） */
function getCanopyGeometry() {
  return getOrCreateCached(TOSS_GEO_CACHE, 'ringtoss_canopy_v1', () => {
    const cream = 0x268476;
    const jade = 0x153c49;
    const ink = 0x14181f;
    const lime = 0xffca73;
    const parts = [
      boxPart(4.62, 0.10, 0.10, 0, 2.60, 1.82, ink),
      boxPart(4.62, 0.10, 0.10, 0, 2.60, -1.66, ink),
      boxPart(0.10, 0.10, 3.58, -2.26, 2.60, 0.08, ink),
      boxPart(0.10, 0.10, 3.58, 2.26, 2.60, 0.08, ink),
    ];

    const stripeCount = 9;
    const totalW = 4.68;
    const sw = totalW / stripeCount;
    for (let i = 0; i < stripeCount; i++) {
      const cx = -totalW * 0.5 + (i + 0.5) * sw;
      const col = i % 2 === 0 ? jade : cream;
      parts.push(boxPart(sw + 0.01, 0.08, 2.02, cx, 2.86, 1.02, col, [0.22, 0, 0]));
      parts.push(boxPart(sw + 0.01, 0.08, 1.98, cx, 2.86, -0.88, col, [-0.22, 0, 0]));
      parts.push(boxPart(sw - 0.03, 0.20, 0.05, cx, 2.54, 1.96, col));
    }
    parts.push(boxPart(4.74, 0.09, 0.16, 0, 3.12, 0.06, lime));
    return markShared(mergeWithVertexColors(parts, { name: 'RingTossCanopy' }));
  });
}

/** 4) 工坊暖光串灯灯泡（MeshBasicMaterial，0 动态光源，userData.obstacle = false） */
function getStringLightsGeometry() {
  return getOrCreateCached(TOSS_GEO_CACHE, 'ringtoss_string_lights_v1', () => {
    const parts = [];
    const warmAmber = 0xffe082;
    const warmCream = 0xfff8dc;
    const limeGlow = 0x77ffde;
    for (let i = 0; i < 13; i++) {
      const u = i / 12;
      const x = -2.15 + u * 4.30;
      const sag = Math.sin(u * Math.PI) * 0.14;
      const y = 2.48 - sag;
      parts.push(sphPart(0.052, 8, 6, x, y, 1.92, i % 3 === 0 ? limeGlow : i % 2 === 0 ? warmAmber : warmCream));
    }
    for (const side of [-1, 1]) {
      for (let j = 0; j < 6; j++) {
        const u = j / 5;
        const z = -1.45 + u * 3.10;
        const sag = Math.sin(u * Math.PI) * 0.10;
        parts.push(sphPart(0.048, 8, 6, side * 2.24, 2.50 - sag, z, j % 2 === 0 ? warmAmber : warmCream));
      }
    }
    return markShared(mergeWithVertexColors(parts, { name: 'RingTossStringLights' }));
  });
}

/**
 * 5) 单件雕塑级 3D 奖品共享几何体工厂（均以 (0,0,0) 为底座原点，支持逐件独立弹跳/晃动/退场清空）
 * - 严格使用 LatheGeometry / TubeGeometry / 带倒角 ExtrudeGeometry 打造精致造型，拒绝廉价方块堆砌
 */
function getSinglePrizeGeometry(kind, colorHex) {
  const key = `ringtoss_prize_${kind}_${colorHex.toString(16)}_v2`;
  return getOrCreateCached(TOSS_GEO_CACHE, key, () => {
    const ink = 0x14181f;
    const white = 0xffffff;
    const lime = 0xffca73;
    const gold = 0xf59e0b;
    const parts = [];

    if (kind === 'soda') {
      // 经典收腰玻璃汽水瓶（Lathe 旋转曲线 + 白色标贴腰封 + 金属齿盖）
      parts.push(
        lathePart(
          [
            [0.0, 0.0],
            [0.058, 0.0],
            [0.064, 0.025],
            [0.056, 0.085],
            [0.063, 0.155],
            [0.054, 0.20],
            [0.028, 0.245],
            [0.021, 0.295],
            [0.025, 0.318],
            [0.022, 0.326],
            [0.0, 0.326],
          ],
          14,
          0,
          0,
          0,
          colorHex
        )
      );
      parts.push(cylPart(0.062, 0.059, 0.062, 14, 0, 0.115, 0, white));
      parts.push(cylPart(0.063, 0.063, 0.014, 14, 0, 0.115, 0, lime));
      parts.push(cylPart(0.027, 0.027, 0.022, 12, 0, 0.335, 0, gold));
    } else if (kind === 'luosifen') {
      // 网红螺蛳粉桶（Lathe 圆润桶身 + 卷边杯口 + 拱形盖 + 斜插双竹筷）
      parts.push(
        lathePart(
          [
            [0.0, 0.0],
            [0.072, 0.0],
            [0.078, 0.02],
            [0.098, 0.18],
            [0.106, 0.195],
            [0.096, 0.205],
            [0.0, 0.205],
          ],
          16,
          0,
          0,
          0,
          colorHex
        )
      );
      parts.push(cylPart(0.094, 0.085, 0.048, 16, 0, 0.11, 0, lime));
      parts.push(lathePart([[0, 0.202], [0.104, 0.202], [0.102, 0.222], [0.06, 0.232], [0, 0.234]], 14, 0, 0, 0, white));
      parts.push(cylPart(0.007, 0.009, 0.125, 8, -0.015, 0.255, 0.005, 0xd4a373, [0.18, 0, 0.28]));
      parts.push(cylPart(0.007, 0.009, 0.125, 8, 0.016, 0.255, -0.006, 0xc9935f, [-0.15, 0, -0.26]));
    } else if (kind === 'duck') {
      // 柳江毛绒鸭（Lathe 饱满梨形身体 + 圆润脑袋 + 弧形小翘尾 + 椭圆扁嘴 + 青柠围巾）
      parts.push(
        lathePart(
          [
            [0.0, 0.0],
            [0.085, 0.006],
            [0.118, 0.055],
            [0.112, 0.125],
            [0.076, 0.175],
            [0.052, 0.20],
            [0.0, 0.205],
          ],
          14,
          0,
          0,
          0,
          colorHex
        )
      );
      parts.push(sphPart(0.074, 12, 10, 0, 0.255, 0.022, colorHex, [1.0, 0.96, 1.04]));
      // 双侧小翅膀
      parts.push(sphPart(0.052, 10, 8, -0.105, 0.11, -0.01, colorHex, [0.42, 0.9, 1.28]));
      parts.push(sphPart(0.052, 10, 8, 0.105, 0.11, -0.01, colorHex, [0.42, 0.9, 1.28]));
      // 翘尾巴
      parts.push(sphPart(0.044, 8, 6, 0, 0.12, -0.115, colorHex, [0.8, 0.7, 1.35]));
      // 橙色圆弧鸭嘴 + 黑豆眼 + 青柠领巾
      parts.push(sphPart(0.038, 10, 8, 0, 0.242, 0.096, 0xff6b2c, [1.1, 0.45, 1.35]));
      parts.push(sphPart(0.014, 8, 6, -0.036, 0.275, 0.08, ink));
      parts.push(sphPart(0.014, 8, 6, 0.036, 0.275, 0.08, ink));
      parts.push(torusPart(0.056, 0.016, 8, 14, 0, 0.192, 0.012, lime, [Math.PI / 2, 0, 0]));
    } else if (kind === 'goose') {
      // VIP 晃头大白鹅（Lathe 丰盈鹅身 + TubeGeometry S 形修长鹅颈 + 珊瑚红领结 + 鎏金小皇冠）
      parts.push(
        lathePart(
          [
            [0.0, 0.0],
            [0.098, 0.008],
            [0.145, 0.068],
            [0.148, 0.145],
            [0.112, 0.205],
            [0.058, 0.238],
            [0.0, 0.245],
          ],
          16,
          0,
          0,
          -0.035,
          white
        )
      );
      // 优雅羽翼与翘尾
      parts.push(sphPart(0.068, 10, 8, -0.128, 0.135, -0.04, 0xf8fafc, [0.38, 0.85, 1.45]));
      parts.push(sphPart(0.068, 10, 8, 0.128, 0.135, -0.04, 0xf8fafc, [0.38, 0.85, 1.45]));
      parts.push(sphPart(0.052, 8, 6, 0, 0.155, -0.165, white, [0.85, 0.72, 1.35]));
      // S 型平滑鹅颈
      parts.push(
        tubePart(
          [
            [0, 0.20, 0.02],
            [0, 0.30, 0.068],
            [0, 0.41, 0.042],
            [0, 0.50, 0.072],
          ],
          14,
          0.036,
          10,
          0,
          0,
          0,
          white
        )
      );
      // 珊瑚红蝴蝶领结
      parts.push(torusPart(0.046, 0.015, 8, 14, 0, 0.265, 0.052, 0xff4d5a, [Math.PI / 2, 0, 0]));
      parts.push(sphPart(0.026, 8, 6, -0.032, 0.265, 0.095, 0xff4d5a, [1.2, 0.75, 0.6]));
      parts.push(sphPart(0.026, 8, 6, 0.032, 0.265, 0.095, 0xff4d5a, [1.2, 0.75, 0.6]));
      // 鹅头 + 橙色扁嘴 + 豆眼 + 金冠
      parts.push(sphPart(0.062, 12, 10, 0, 0.515, 0.078, white, [0.94, 0.92, 1.12]));
      parts.push(sphPart(0.040, 10, 8, 0, 0.505, 0.155, 0xf97316, [0.95, 0.42, 1.5]));
      parts.push(sphPart(0.013, 8, 6, -0.036, 0.532, 0.122, ink));
      parts.push(sphPart(0.013, 8, 6, 0.036, 0.532, 0.122, ink));
      // VIP 小金冠
      parts.push(cylPart(0.036, 0.026, 0.036, 6, 0, 0.585, 0.074, gold));
      parts.push(sphPart(0.014, 6, 6, 0, 0.61, 0.074, lime));
    } else if (kind === 'miniev') {
      // 五菱宏光 MINIEV 精致雕塑车模（圆角底座 + 带倒角 Extrude 车身剪影 + 全景座舱 + 4 轮 + 顶针）
      parts.push(cylPart(0.15, 0.165, 0.036, 16, 0, 0.018, 0, ink));
      parts.push(cylPart(0.145, 0.148, 0.008, 16, 0, 0.038, 0, lime));

      const bodyShape = new THREE.Shape();
      bodyShape.moveTo(-0.115, 0);
      bodyShape.lineTo(0.115, 0);
      bodyShape.quadraticCurveTo(0.125, 0.005, 0.122, 0.048);
      bodyShape.lineTo(0.102, 0.078);
      bodyShape.lineTo(0.065, 0.132);
      bodyShape.lineTo(-0.088, 0.132);
      bodyShape.quadraticCurveTo(-0.118, 0.128, -0.12, 0.075);
      bodyShape.closePath();

      const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
        depth: 0.116,
        bevelEnabled: true,
        bevelSegments: 2,
        steps: 1,
        bevelSize: 0.01,
        bevelThickness: 0.01,
      });
      bodyGeo.translate(0, 0, -0.058);
      parts.push({ geo: bodyGeo, pos: [0, 0.058, 0], color: colorHex, disposeSource: true });

      // 悬浮白车顶与全景深色玻璃带
      parts.push(boxPart(0.155, 0.014, 0.122, -0.012, 0.194, 0, white));
      parts.push(boxPart(0.158, 0.046, 0.128, -0.01, 0.158, 0, 0x1e293b));
      // 前灯与尾灯
      parts.push(sphPart(0.016, 8, 6, 0.122, 0.105, -0.036, 0xe0f2fe));
      parts.push(sphPart(0.016, 8, 6, 0.122, 0.105, 0.036, 0xe0f2fe));
      parts.push(sphPart(0.014, 8, 6, -0.12, 0.105, -0.036, 0xff4d5a));
      parts.push(sphPart(0.014, 8, 6, -0.12, 0.105, 0.036, 0xff4d5a));
      // 4 只带轮毂轮胎
      for (const wx of [-0.068, 0.068]) {
        for (const wz of [-0.065, 0.065]) {
          parts.push(cylPart(0.028, 0.028, 0.022, 12, wx, 0.066, wz, ink, [Math.PI / 2, 0, 0]));
          parts.push(cylPart(0.015, 0.015, 0.024, 10, wx, 0.066, wz, white, [Math.PI / 2, 0, 0]));
        }
      }
      // 顶冠套颈纪念柱
      parts.push(cylPart(0.014, 0.024, 0.088, 10, 0, 0.242, 0, lime));
      parts.push(sphPart(0.022, 8, 8, 0, 0.292, 0, white));
    } else if (kind === 'ninebot_box') {
      // 九号隐藏潮改精装礼盒（八角雕塑展座 + 带倒角圆润黑金礼盒 + 4 瓣立体丝带蝴蝶结 + 青柠奖杯冠）
      parts.push(cylPart(0.165, 0.185, 0.044, 8, 0, 0.022, 0, white));
      parts.push(cylPart(0.168, 0.168, 0.012, 8, 0, 0.044, 0, lime));

      const chestShape = new THREE.Shape();
      const s = 0.095;
      const r = 0.02;
      chestShape.moveTo(-s + r, -s);
      chestShape.lineTo(s - r, -s);
      chestShape.quadraticCurveTo(s, -s, s, -s + r);
      chestShape.lineTo(s, s - r);
      chestShape.quadraticCurveTo(s, s, s - r, s);
      chestShape.lineTo(-s + r, s);
      chestShape.quadraticCurveTo(-s, s, -s, s - r);
      chestShape.lineTo(-s, -s + r);
      chestShape.quadraticCurveTo(-s, -s, -s + r, -s);

      const chestGeo = new THREE.ExtrudeGeometry(chestShape, {
        depth: 0.165,
        bevelEnabled: true,
        bevelSegments: 2,
        steps: 1,
        bevelSize: 0.012,
        bevelThickness: 0.012,
      });
      chestGeo.rotateX(-Math.PI / 2);
      parts.push({ geo: chestGeo, pos: [0, 0.056, 0], color: ink, disposeSource: true });

      // 盒盖与十字荧光青柠缎带
      parts.push(cylPart(0.148, 0.152, 0.038, 8, 0, 0.242, 0, 0x1e2430));
      parts.push(boxPart(0.228, 0.185, 0.042, 0, 0.148, 0, lime));
      parts.push(boxPart(0.042, 0.185, 0.228, 0, 0.148, 0, lime));
      // 4 瓣雕塑蝴蝶结 + 奖杯顶柱
      for (let b = 0; b < 4; b++) {
        const ang = (b * Math.PI) / 2 + Math.PI / 4;
        parts.push(
          torusPart(0.042, 0.013, 8, 12, Math.cos(ang) * 0.045, 0.278, Math.sin(ang) * 0.045, lime, [
            Math.PI / 3,
            ang,
            0,
          ])
        );
      }
      parts.push(cylPart(0.024, 0.036, 0.095, 12, 0, 0.315, 0, lime));
      parts.push(sphPart(0.036, 10, 8, 0, 0.372, 0, white));
    }

    return markShared(mergeWithVertexColors(parts, { name: `RingTossPrize_${kind}` }));
  });
}

function getSignBoardGeometry() {
  return getOrCreateCached(TOSS_GEO_CACHE, 'ringtoss_signboard_v1', () => {
    const geo = new THREE.BoxGeometry(3.85, 0.78, 0.12);
    geo.translate(0, 2.94, 1.94);
    return markShared(geo);
  });
}

/** 后壁发光灯箱招牌几何体（正对套圈瞄准视角，覆盖后板空白区域，z = -1.562 零 Z-fighting） */
function getBackSignBoardGeometry() {
  return getOrCreateCached(TOSS_GEO_CACHE, 'ringtoss_back_signboard_v1', () => {
    const geo = new THREE.PlaneGeometry(3.82, 0.6);
    geo.translate(0, 1.24, -1.562);
    return markShared(geo);
  });
}

function createSignBoardMaterial() {
  return getOrCreateCached(TOSS_MAT_CACHE, 'ringtoss_sign_mat_v3', () => {
    let tex = null;
    if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
      const canvas = document.createElement('canvas');
      canvas.width = 768;
      canvas.height = 160;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#0c222d';
        ctx.fillRect(0, 0, 768, 160);
        ctx.strokeStyle = '#59dfbc';
        ctx.lineWidth = 5;
        ctx.strokeRect(9, 9, 750, 142);
        ctx.fillStyle = '#59dfbc';
        for (let i = 0; i < 3; i++) {
          for (const at of [36, 668]) {
            ctx.save();
            ctx.translate(at + i * 22, 78);
            ctx.rotate(0.21);
            ctx.fillRect(-6, -34, 12, 68);
            ctx.restore();
          }
        }
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#fff0d8';
        ctx.font = '900 61px "PingFang SC", "Microsoft YaHei", sans-serif';
        ctx.fillText('套 圈 工 坊', 384, 61);
        ctx.fillStyle = '#7be1bf';
        ctx.font = '900 26px "PingFang SC", "Microsoft YaHei", sans-serif';
        ctx.fillText('20 柳币  /  五圈集物', 384, 117);

        tex = new THREE.CanvasTexture(canvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 4;
        tex.needsUpdate = true;
        optimizeStaticCanvasTexture(tex, { keepCanvas: true });
      }
    }
    return markShared(
      new THREE.MeshBasicMaterial({ map: tex, toneMapped: false })
    );
  });
}

function getRingTorusGeometry() {
  return getOrCreateCached(TOSS_GEO_CACHE, 'ringtoss_ring_torus_v1', () => {
    const geo = new THREE.TorusGeometry(RING_MAJOR_R, RING_TUBE_R, 10, 22);
    geo.rotateX(Math.PI / 2);
    return markShared(geo);
  });
}

function getArcDotGeometry() {
  return getOrCreateCached(TOSS_GEO_CACHE, 'ringtoss_arc_dot_v1', () =>
    markShared(new THREE.SphereGeometry(0.028, 8, 6))
  );
}

function getReticleOuterGeometry() {
  return getOrCreateCached(TOSS_GEO_CACHE, 'ringtoss_reticle_outer_v1', () => {
    const geo = new THREE.RingGeometry(RING_MAJOR_R * 0.92, RING_MAJOR_R * 1.28, 28);
    geo.rotateX(-Math.PI / 2);
    return markShared(geo);
  });
}

function getReticleInnerGeometry() {
  return getOrCreateCached(TOSS_GEO_CACHE, 'ringtoss_reticle_inner_v1', () => {
    const geo = new THREE.CircleGeometry(0.042, 16);
    geo.rotateX(-Math.PI / 2);
    return markShared(geo);
  });
}

/** 根据摊位局部 (lx, lz) 返回三阶地毯表面高度 */
function ensureRingTossStyles() {
  if (typeof document === 'undefined' || !document.head) return;
  if (document.getElementById(RING_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = RING_STYLE_ID;
  style.textContent = `
    body.lz-ringtoss-active #viewport {
      touch-action: none;
    }
    .lz-rt-hud {
      position: fixed;
      left: 50%;
      bottom: 20px;
      transform: translateX(-50%);
      z-index: var(--lz-z-controls, 40);
      display: none;
      flex-direction: column;
      gap: 9px;
      width: min(92vw, 560px);
      padding: 12px 16px;
      box-sizing: border-box;
      background: rgba(255, 255, 255, 0.94);
      backdrop-filter: blur(8px);
      -webkit-backdrop-filter: blur(8px);
      color: var(--lz-ink, #14181f);
      border: var(--lz-stroke-lg, 2.5px) solid var(--lz-ink, #14181f);
      border-radius: var(--lz-r-lg, 16px);
      box-shadow: var(--lz-shadow-ink-lg, 5px 5px 0 #14181f);
      font-family: var(--font-ui, sans-serif);
      user-select: none;
      -webkit-touch-callout: none;
      touch-action: none;
    }
    .lz-rt-head-right {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      flex: none;
    }
    .lz-rt-exit-btn {
      appearance: none;
      cursor: pointer;
      padding: 4px 10px;
      border-radius: var(--lz-r-xs, 7px);
      border: 2px solid var(--lz-ink, #14181f);
      background: var(--lz-white, #ffffff);
      color: var(--lz-ink, #14181f);
      font: 900 12px/1.1 var(--font-ui, sans-serif);
      box-shadow: 2px 2px 0 var(--lz-ink, #14181f);
      white-space: nowrap;
      touch-action: manipulation;
    }
    .lz-rt-exit-btn:hover { background: #ffe4e6; }
    .lz-rt-exit-btn:active { transform: translate(1px, 1px); box-shadow: 1px 1px 0 var(--lz-ink, #14181f); }
    .lz-rt-touch-bar {
      display: none;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }
    .lz-rt-touch-hint {
      font: 800 11.5px/1.3 var(--font-ui, sans-serif);
      color: var(--lz-sub, #5b6675);
      min-width: 0;
    }
    .lz-rt-throw-btn {
      appearance: none;
      cursor: pointer;
      flex: none;
      min-height: 42px;
      padding: 8px 18px;
      border-radius: var(--lz-r-md, 12px);
      border: 2.5px solid var(--lz-ink, #14181f);
      background: var(--lz-lime, #ccf73a);
      color: var(--lz-ink, #14181f);
      font: 900 13.5px/1.1 var(--font-ui, sans-serif);
      box-shadow: 3px 3px 0 var(--lz-ink, #14181f);
      white-space: nowrap;
      touch-action: none;
      user-select: none;
      -webkit-touch-callout: none;
      transition: transform 0.08s ease, background 0.1s ease;
    }
    .lz-rt-throw-btn.is-charging {
      background: var(--lz-gold, #f59e0b);
      transform: translate(2px, 2px);
      box-shadow: 1px 1px 0 var(--lz-ink, #14181f);
    }
    @media (pointer: coarse) {
      .lz-rt-hints { display: none !important; }
      .lz-rt-touch-bar { display: flex; }
    }
    body.lz-touch-active .lz-rt-hints { display: none !important; }
    body.lz-touch-active .lz-rt-touch-bar { display: flex; }
    .lz-rt-hud.is-open { display: flex; }
    .lz-rt-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
    }
    .lz-rt-title {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      font: 900 14px/1.1 var(--font-ui, sans-serif);
    }
    .lz-rt-rings {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .lz-rt-ring-dot {
      width: 18px;
      height: 18px;
      border-radius: 50%;
      border: 3px solid var(--lz-ink, #14181f);
      background: var(--lz-lime, #ccf73a);
      box-shadow: 1.5px 1.5px 0 var(--lz-ink, #14181f);
      transition: transform 0.16s ease, opacity 0.16s ease;
    }
    .lz-rt-ring-dot.is-used {
      background: var(--lz-surface-soft, #eef2f7);
      border-color: var(--lz-border-soft, #cbd5e1);
      box-shadow: none;
      opacity: 0.55;
      transform: scale(0.84);
    }
    .lz-rt-lock-pill {
      padding: 3px 9px;
      border-radius: 999px;
      border: 1.8px solid var(--lz-ink, #14181f);
      background: var(--lz-surface-soft, #eef2f7);
      color: var(--lz-sub, #5b6675);
      font: 800 11px/1.1 var(--font-ui, sans-serif);
      transition: background 0.12s ease, color 0.12s ease;
    }
    .lz-rt-lock-pill.is-locked {
      background: #7de9a1;
      color: var(--lz-ink, #14181f);
    }
    .lz-rt-power-wrap {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .lz-rt-power-label {
      font: 900 12px/1 var(--font-ui, sans-serif);
      color: var(--lz-sub, #5b6675);
      min-width: 56px;
    }
    .lz-rt-power-track {
      position: relative;
      flex: 1;
      height: 16px;
      border-radius: var(--lz-r-pill, 999px);
      background: var(--lz-surface-soft, #eef2f7);
      border: var(--lz-stroke, 2px) solid var(--lz-ink, #14181f);
      overflow: hidden;
    }
    .lz-rt-power-fill {
      height: 100%;
      width: 0%;
      background: linear-gradient(90deg, var(--lz-lime, #ccf73a) 0%, var(--lz-gold, #f59e0b) 68%, var(--lz-coral, #ff4d5a) 100%);
      transition: width 0.03s linear;
    }
    .lz-rt-power-pct {
      min-width: 44px;
      text-align: right;
      font: 900 16px/1 var(--font-display, sans-serif);
      font-variant-numeric: tabular-nums;
      color: var(--lz-ink, #14181f);
    }
    .lz-rt-hints {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font: 700 11.5px/1.2 var(--font-ui, sans-serif);
      color: var(--lz-sub, #5b6675);
      flex-wrap: wrap;
    }
    .lz-rt-won-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 3px 9px;
      border-radius: var(--lz-r-xs, 6px);
      background: var(--lz-ink, #14181f);
      color: var(--lz-lime, #ccf73a);
      font: 900 12px/1.1 var(--font-ui, sans-serif);
      font-variant-numeric: tabular-nums;
    }
    .lz-rt-hit-banner {
      position: fixed;
      white-space: nowrap;
      top: max(14px, env(safe-area-inset-top));
      left: 50%;
      transform: translate(-50%, -10px);
      z-index: var(--lz-z-toast, 34);
      padding: 8px 16px;
      border-radius: var(--lz-r-pill, 999px);
      background: var(--lz-lime, #ccf73a);
      color: var(--lz-ink, #14181f);
      border: var(--lz-stroke, 2px) solid var(--lz-ink, #14181f);
      box-shadow: var(--lz-shadow-ink, 3px 3px 0 #14181f);
      font: 900 14px/1.2 var(--font-ui, sans-serif);
      font-variant-numeric: tabular-nums;
      opacity: 0;
      pointer-events: none;
      transition: opacity 0.18s ease, transform 0.18s ease;
    }
    .lz-rt-hit-banner.is-show {
      opacity: 1;
      transform: translate(-50%, 0);
    }
    .lz-rt-summary-backdrop {
      position: fixed;
      inset: 0;
      z-index: var(--lz-z-result, 57);
      display: none;
      align-items: center;
      justify-content: center;
      background: var(--lz-backdrop, rgba(16, 22, 32, 0.44));
      backdrop-filter: blur(6px);
      -webkit-backdrop-filter: blur(6px);
      padding: 16px;
      box-sizing: border-box;
    }
    .lz-rt-summary-backdrop.is-open { display: flex; }
    .lz-rt-summary {
      width: min(94vw, 650px);
      max-height: calc(100% - 16px);
      max-height: calc(100dvh - 16px);
      overflow-y: auto;
      -webkit-overflow-scrolling: touch;
      box-sizing: border-box;
      padding: 20px 22px;
    }
    .lz-rt-sum-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 10px;
    }
    .lz-rt-sum-title {
      font: 900 20px/1.15 var(--font-ui, sans-serif);
      color: var(--lz-ink, #14181f);
    }
    .lz-rt-pb-row {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 8px;
      margin-bottom: 10px;
    }
    .lz-rt-pb-box {
      padding: 7px 10px;
      border-radius: 10px;
      border: 1.8px solid var(--lz-ink, #14181f);
      background: var(--lz-surface-soft, #eef2f7);
      text-align: center;
    }
    .lz-rt-pb-k {
      font: 700 10.5px/1.1 var(--font-ui, sans-serif);
      color: var(--lz-sub, #5b6675);
    }
    .lz-rt-pb-v {
      margin-top: 3px;
      font: 900 14px/1.1 var(--font-display, sans-serif);
      font-variant-numeric: tabular-nums;
      color: var(--lz-ink, #14181f);
    }
    .lz-rt-awards {
      display:grid; grid-template-columns: .9fr 1fr; gap:10px; margin:0 0 10px;
    }
    .lz-rt-awards .lz-item-stage { height:155px; }
    .lz-rt-sum-list {
      display:grid; align-content:start; gap:5px; overflow:auto; max-height:155px;
    }
    .lz-rt-sum-list strong { font:800 12px/1.4 var(--font-ui,sans-serif); color:#21544f; }
    .lz-rt-summary [data-item-id] { cursor:pointer; color:var(--lz-ink,#14181f); }
    .lz-rt-summary [data-item-id][aria-pressed=true] { background:#edffc0; border-color:#14181f; }
    .lz-rt-sum-item {
      display:flex;
      align-items:center;
      justify-content:space-between;
      gap:3px;
      padding:6px 8px;
      background:#fff;
      border:1.5px solid var(--lz-ink,#14181f);
      border-radius:9px;
      font:800 12px/1.2 var(--font-ui,sans-serif);
      font-variant-numeric:tabular-nums;
    }
    .lz-rt-sum-item:only-child { grid-column:1/-1; }
    .lz-rt-sum-item .lz-badge { flex:none; }
    .lz-rt-coll-wrap summary { cursor:pointer; }
    .lz-rt-coll-wrap summary span:first-child::after { content:' ＋'; }
    .lz-rt-coll-wrap[open] summary span:first-child::after { content:' －'; }
    .lz-rt-coll-wrap {
      margin: 0 0 12px;
      padding: 9px 11px;
      border-radius: 12px;
      border: 1.8px solid var(--lz-ink, #14181f);
      background: var(--lz-white, #ffffff);
    }
    .lz-rt-coll-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font: 800 11.5px/1.2 var(--font-ui, sans-serif);
      color: var(--lz-ink, #14181f);
    }
    .lz-rt-coll-grid {
      margin-top:8px; display:grid; grid-template-columns:repeat(5,minmax(0,1fr)); gap:5px;
    }
    .lz-rt-coll-chip {
      padding:4px; position:relative; border-radius:10px; border:1.5px solid #ccd3dc; background:#f7f9fb;
      font:750 11px/1.2 var(--font-ui,sans-serif); min-width:0;
    }
    .lz-rt-coll-chip img { width:100%; height:54px; object-fit:contain; border-radius:6px; background:#b9dce6; display:block }
    .lz-rt-coll-chip span { display:block; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; padding-top:3px }
    .lz-rt-coll-chip small { position:absolute; right:2px; top:3px; font-size:10px; background:#ecf1f5; padding:2px 4px; border-radius:5px }
    .lz-rt-coll-chip.owned small { background:var(--lz-lime,#ccf73a) }
    .lz-rt-coll-chip:not(.owned) small { background:var(--lz-ink,#14181f); color:#fff }
    .lz-rt-coll-chip[aria-pressed=true] { box-shadow:0 0 0 1px var(--lz-ink,#14181f) }
    .lz-rt-coll-chip:not(.owned) img { outline:1px solid #9fbfc9 }
    .lz-rt-coll-chip.owned {
      border-color: var(--lz-ink, #14181f);
      background: #f0fdf4;
      color: var(--lz-ink, #14181f);
    }
    .lz-rt-sum-total {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 10px 14px;
      border-radius: var(--lz-r-md, 12px);
      background: var(--lz-lime, #ccf73a);
      color: var(--lz-ink, #14181f);
      border: var(--lz-stroke, 2px) solid var(--lz-ink, #14181f);
      font: 900 15px/1.2 var(--font-ui, sans-serif);
      font-variant-numeric: tabular-nums;
      margin-bottom: 12px;
    }
    .lz-rt-sum-mod {
      padding: 9px 12px;
      border-radius: var(--lz-r-md, 12px);
      background: var(--lz-jade-bg, #e6faf4);
      color: var(--lz-jade-ink, #0c6b58);
      border: var(--lz-stroke, 2px) solid var(--lz-jade, #00b894);
      font: 800 12.5px/1.3 var(--font-ui, sans-serif);
      margin-bottom: 12px;
    }
    .lz-rt-sum-actions {
      display: flex;
      gap: 9px;
    }
    .lz-rt-sum-actions .lz-btn { flex: 1; }
    .lz-rt-sum-actions .lz-btn:first-child { flex: 1.45; }
    .lz-rt-sum-actions .lz-btn:disabled { opacity:.5; }
    .lz-rt-sum-actions { padding-block:4px; }
    .lz-rt-coll-chip span:last-child { flex:none; }
    .lz-rt-lock-pill { min-width:124px; text-align:center; white-space:nowrap; }
    .lz-rt-power-track { min-width:42px; }
    .lz-rt-throw-btn:disabled { opacity:.62; }
    .lz-rt-hud .lz-rt-exit-btn { min-height:32px; }
    @media(max-width:444px) { .lz-rt-sum-list { grid-template-columns:1fr; } }
    @media(max-width:550px) {
      .lz-rt-power-label,.lz-rt-title>svg,.lz-rt-title>.rt-brand { display:none; }
      .lz-rt-hud .lz-rt-row { flex-wrap:nowrap; gap:4px; }
      .lz-rt-hud .lz-rt-rings { gap:3px; }
      .lz-rt-hud .lz-rt-ring-dot { width:15px; height:15px; border-width:2px; }
      .lz-rt-won-pill { padding:4px 6px; white-space:nowrap; }
      .lz-rt-hud .lz-rt-power-wrap { gap:6px; }
      .lz-rt-hud .lz-rt-power-pct { min-width:36px; font-size:14px; }
      .lz-rt-hud .lz-rt-lock-pill { min-width:116px; padding:4px; }
      .lz-rt-hud .lz-rt-title { min-width:0; }
      .lz-rt-hud .lz-rt-throw-btn { min-height:46px; }
    }
    @media (max-width: 560px) {
      .lz-rt-hud {
        width: calc(100vw - 16px);
        bottom: max(12px, env(safe-area-inset-bottom, 0px));
        padding: 9px 11px;
        gap: 7px;
      }
      .lz-rt-title { font-size: 12.5px; gap: 6px; }
      .lz-rt-summary-backdrop { padding: 8px; }
      .lz-rt-summary { width: 100%; padding: 14px 14px; }
    }
    @media (max-height: 560px) and (orientation: landscape) {
      .lz-rt-hud .lz-rt-row { position:absolute; left:0; top:calc(-100dvh + 100% + max(18px, env(safe-area-inset-top))); padding-inline:10px; width:100%; }
      .lz-rt-hud.is-open { width:min(92vw,560px); transform:none; bottom:max(9px, env(safe-area-inset-bottom)); translate:none; left:50%; margin-left:calc(max(-46vw,-280px)); }
      .lz-rt-hud .lz-rt-title { display:none; }
      .lz-rt-hud .lz-rt-head-right { margin-left:auto; }
      .lz-rt-hud .lz-rt-head-right { padding:3px 6px; border-radius:12px; background:#fffcf5; border:2px solid #14181f; }
      .lz-rt-hit-banner { left:max(8px,env(safe-area-inset-left)); top:10px; transform:translateY(-10px); }
      .lz-rt-hit-banner.is-show { transform:none; }
      .lz-rt-hud {
        bottom: max(8px, env(safe-area-inset-bottom, 0px));
        padding: 7px 11px;
        gap: 5px;
        width: min(560px, calc(100vw - 20px));
      }
      .lz-rt-title { font-size: 12.5px; gap: 6px; }
      .lz-rt-ring-dot { width: 14px; height: 14px; border-width: 2px; }
      .lz-rt-power-track { height: 13px; }
      .lz-rt-power-pct { font-size: 14px; }
      .lz-rt-throw-btn { min-height: 34px; padding: 6px 14px; font-size: 12.5px; }
      .lz-rt-summary-backdrop { padding: 6px; }
      .lz-rt-summary { width: min(600px, 100%); max-height: 100%; padding: 10px 14px; }
      .lz-rt-sum-head { margin-bottom: 6px; }
      .lz-rt-sum-title { font-size: 16px; }
      .lz-rt-pb-row { gap: 6px; margin-bottom: 6px; }
      .lz-rt-pb-box { padding: 4px 6px; }
      .lz-rt-sum-list { max-height:104px; gap:4px; }
      .lz-rt-awards { margin-bottom:6px; }
      .lz-rt-awards .lz-item-stage { height:104px; }
      .lz-rt-awards .lz-item-caption { font-size:10px; bottom:4px; }
      .lz-rt-sum-item { padding:3px 7px; font-size:12px; }
      .lz-rt-coll-wrap { margin: 0 0 8px; padding: 6px 9px; }
      .lz-rt-coll-grid { gap: 4px; }
      .lz-rt-sum-total { padding: 7px 11px; font-size: 13.5px; margin-bottom: 8px; }
    }
    @media (max-width:540px) {
      .lz-rt-awards { grid-template-columns:1fr; }
      .lz-rt-summary { padding:11px 12px; }
      .lz-rt-awards .lz-item-stage { height:clamp(106px,15dvh,142px); }
      .lz-rt-summary .lz-rt-coll-wrap { margin-bottom:8px; padding:6px 8px; }
      .lz-rt-coll-chip img { height:clamp(35px,5.2dvh,54px); }
      .lz-rt-coll-head { font-size:11px; }
      .lz-rt-sum-head, .lz-rt-pb-row, .lz-rt-sum-total { margin-bottom:8px; }
      .lz-rt-coll-grid { grid-template-columns:repeat(3,minmax(0,1fr)); }
      .lz-rt-sum-list { max-height:124px; }
    }
  `;
  document.head.appendChild(style);
}

export function createNightMarketRingToss({
  onActivityChange = null,
  engine = null,
  player = null,
  progressStore = null,
  sound = null,
  hud = null,
  cityPulse = null,
  getLuckBuffMult = null,
} = {}) {
  let disposed = false;

  let luckGetter = typeof getLuckBuffMult === 'function' ? getLuckBuffMult : null;

  function setLuckBuffGetter(fn) {
    luckGetter = typeof fn === 'function' ? fn : null;
  }
  function getEffectiveLuckMult() {
    try {
      const val = Number(luckGetter?.());
      return Number.isFinite(val) && val > 1 ? val : 1;
    } catch {
      return 1;
    }
  }

  let stallPose = RINGS[0];
  let displayLayer = null;
  const showcases = new Map();
  const group = new THREE.Group();
  group.name = 'NightMarketRingToss';
  group.position.set(stallPose.x, stallPose.y, stallPose.z);
  group.rotation.y = stallPose.yaw;

  // 实体碰撞子组（仅含摊台底座/立柱与前/侧投掷栏杆，供 MeshObstacleGrid 栅格化）
  const solidGroup = new THREE.Group();
  solidGroup.name = 'RingTossSolids';
  group.add(solidGroup);

  const stdMat = getSharedStandardMat();
  const prizeMat = getSharedPrizeMat();
  const basicMat = getSharedBasicMat();
  const signMat = createSignBoardMaterial();

  // 1. 摊位主框架 + 三阶红/青柠套圈地毯（obstacle = true）
  const boothCounterMesh = new THREE.Mesh(getBoothCounterGeometry(), stdMat);
  boothCounterMesh.name = 'RingTossBoothCounter';
  boothCounterMesh.castShadow = false;
  boothCounterMesh.receiveShadow = true;
  boothCounterMesh.userData.obstacle = true;
  solidGroup.add(boothCounterMesh);

  // 2. 前/侧投掷围栏（obstacle = true, isThinBarrier = true）
  const throwRailMesh = new THREE.Mesh(getThrowRailGeometry(), stdMat);
  throwRailMesh.name = 'RingTossThrowRail';
  throwRailMesh.castShadow = false;
  throwRailMesh.receiveShadow = true;
  throwRailMesh.userData.obstacle = true;
  throwRailMesh.userData.isThinBarrier = true;
  solidGroup.add(throwRailMesh);

  // 3. 青绿条纹机台顶棚（obstacle = false）
  const canopyMesh = new THREE.Mesh(getCanopyGeometry(), stdMat);
  canopyMesh.name = 'RingTossCanopy';
  canopyMesh.castShadow = false;
  canopyMesh.receiveShadow = false;
  canopyMesh.userData.obstacle = false; // collision-allow-passthrough: overhead stall canopy
  group.add(canopyMesh);

  // 4. 暖光串灯灯泡（0 动态光源，自发光 BasicMaterial，obstacle = false）
  const stringLightsMesh = new THREE.Mesh(getStringLightsGeometry(), basicMat);
  stringLightsMesh.name = 'RingTossStringLights';
  stringLightsMesh.castShadow = false;
  stringLightsMesh.receiveShadow = false;
  stringLightsMesh.userData.obstacle = false; // collision-allow-passthrough: overhead decorative lights
  stringLightsMesh.userData.skipAnimeOutline = true;
  stringLightsMesh.userData.skipPlanarReflection = true;
  group.add(stringLightsMesh);

  // 5. Neo-Pop 发光灯箱招牌（前檐招牌 + 摊位后壁正视发光灯箱，共享 1 张 CanvasTexture）
  const signBoardMesh = new THREE.Mesh(getSignBoardGeometry(), signMat);
  signBoardMesh.name = 'RingTossSignBoard';
  signBoardMesh.castShadow = false;
  signBoardMesh.receiveShadow = false;
  signBoardMesh.userData.obstacle = false; // collision-allow-passthrough: overhead stall signboard
  signBoardMesh.userData.skipAnimeOutline = true;
  group.add(signBoardMesh);

  const backSignMesh = new THREE.Mesh(getBackSignBoardGeometry(), signMat);
  backSignMesh.name = 'RingTossBackSignBoard';
  backSignMesh.castShadow = false;
  backSignMesh.receiveShadow = false;
  backSignMesh.userData.obstacle = false; // collision-allow-passthrough: back wall illuminated signboard
  backSignMesh.userData.skipAnimeOutline = true;
  backSignMesh.userData.skipPlanarReflection = true;
  group.add(backSignMesh);

  // 6. 10 件独立雕塑级 3D 奖品（逐件独立显隐、命中弹跳清空、VIP 大白鹅实时晃头）
  const prizesGroup = new THREE.Group();
  prizesGroup.name = 'RingTossPrizesGroup';
  prizesGroup.userData.obstacle = false; // collision-allow-passthrough: ring toss tabletop prizes
  prizesGroup.userData.skipPlanarReflection = true;
  group.add(prizesGroup);

  const prizeEntries = RING_TOSS_PRIZES.map((spec) => {
    const mesh = new THREE.Mesh(getSinglePrizeGeometry(spec.kind, spec.colorHex), prizeMat);
    mesh.name = `RingTossPrize_${spec.id}`;
    mesh.position.set(spec.x, spec.yBase, spec.z);
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.userData.obstacle = false; // collision-allow-passthrough: ring toss tabletop prize
    mesh.userData.skipPlanarReflection = true;
    prizesGroup.add(mesh);
    return {
      spec,
      mesh,
      won: false,
      celebrating: false,
      animT: 0,
      liveX: spec.x,
    };
  });
  const prizeEntryById = new Map(prizeEntries.map((entry) => [entry.spec.id, entry]));

  // 动态玩法 InstancedMesh（闲置 visible = false，0 绘制开销）
  const ringMat = new THREE.MeshToonMaterial({
      gradientMap: getAnimeToonGradient('crisp3'),
    color: 0xffffff,
    emissive: 0x222618,
    emissiveIntensity: 0.35,
  });
  const thrownRingsMesh = new THREE.InstancedMesh(getRingTorusGeometry(), ringMat, RINGS_PER_ROUND);
  thrownRingsMesh.name = 'RingTossThrownRings';
  thrownRingsMesh.count = 0;
  thrownRingsMesh.visible = false;
  thrownRingsMesh.castShadow = false;
  thrownRingsMesh.receiveShadow = false;
  thrownRingsMesh.frustumCulled = false;
  thrownRingsMesh.userData.obstacle = false; // collision-allow-passthrough: thrown plastic rings
  thrownRingsMesh.userData.skipAnimeOutline = true;
  thrownRingsMesh.userData.skipPlanarReflection = true;
  group.add(thrownRingsMesh);

  const arcDotMat = new THREE.MeshBasicMaterial({
    color: 0xccf73a,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  const arcDotsMesh = new THREE.InstancedMesh(getArcDotGeometry(), arcDotMat, ARC_DOT_COUNT);
  arcDotsMesh.name = 'RingTossTrajectoryDots';
  arcDotsMesh.count = 0;
  arcDotsMesh.visible = false;
  arcDotsMesh.castShadow = false;
  arcDotsMesh.receiveShadow = false;
  arcDotsMesh.frustumCulled = false;
  arcDotsMesh.userData.obstacle = false; // collision-allow-passthrough: aim preview trajectory
  arcDotsMesh.userData.skipAnimeOutline = true;
  arcDotsMesh.userData.skipPlanarReflection = true;
  group.add(arcDotsMesh);

  // 7. 真实 3D 发光地面落点准星环（贴合三阶地毯，随蓄力实时滑动并高亮锁定奖品）
  const reticleOuterMat = new THREE.MeshBasicMaterial({
    color: 0xccf73a,
    transparent: true,
    opacity: 0.88,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const reticleInnerMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const reticleGroup = new THREE.Group();
  reticleGroup.name = 'RingTossLandingReticle';
  reticleGroup.visible = false;
  reticleGroup.userData.obstacle = false; // collision-allow-passthrough: aim landing reticle
  reticleGroup.userData.skipAnimeOutline = true;
  reticleGroup.userData.skipPlanarReflection = true;

  const reticleOuterMesh = new THREE.Mesh(getReticleOuterGeometry(), reticleOuterMat);
  reticleOuterMesh.userData.obstacle = false; // collision-allow-passthrough: aim landing reticle
  reticleOuterMesh.userData.skipAnimeOutline = true;
  reticleOuterMesh.userData.skipPlanarReflection = true;

  const reticleInnerMesh = new THREE.Mesh(getReticleInnerGeometry(), reticleInnerMat);
  reticleInnerMesh.position.y = 0.004;
  reticleInnerMesh.userData.obstacle = false; // collision-allow-passthrough: aim landing reticle
  reticleInnerMesh.userData.skipAnimeOutline = true;
  reticleInnerMesh.userData.skipPlanarReflection = true;

  reticleGroup.add(reticleOuterMesh, reticleInnerMesh);
  group.add(reticleGroup);

  function mountRoom(layer) {
    if (displayLayer === layer) return;
    if (active) cancel();
    group.removeFromParent();
    for (const booth of showcases.values()) booth.removeFromParent();
    showcases.clear();
    displayLayer = layer;
    if (!layer) return;
    const shells = getOrCreateCached(TOSS_GEO_CACHE, 'arcade-rings-body', () => mergeWithVertexColors(
      [boothCounterMesh, throwRailMesh].map(m => ({ geo:m.geometry }))));
    const objects = getOrCreateCached(TOSS_GEO_CACHE, 'arcade-rings-prizes', () => mergeWithVertexColors(
      prizeEntries.map(e => ({ geo:e.mesh.geometry, pos:[e.spec.x,e.spec.yBase,e.spec.z] }))));
    for (const station of RINGS) {
      const booth = new THREE.Group();
      booth.name = 'RingDisplay_' + station.code;
      booth.position.copy(station);
      const base = new THREE.Mesh(shells,stdMat);
      base.userData.obstacle = true;
      base.userData.isThinBarrier = true;
      const prizes = new THREE.Mesh(objects,prizeMat);
      prizes.userData.obstacle = false; // collision-allow-passthrough: collectible props on the blocked stand
      booth.add(base, prizes, canopyMesh.clone(), stringLightsMesh.clone(), signBoardMesh.clone(), backSignMesh.clone());
      showcases.set(station.id, booth);
      layer.add(booth);
    }
  }

  // ---------- 玩法状态 ----------
  let active = false;
  let phase = 'idle'; // 'idle' | 'playing' | 'summary'
  let ringsLeft = RINGS_PER_ROUND;
  let aimYaw = 0;
  let charging = false;
  let chargePower = DEFAULT_IDLE_POWER;
  let chargeDir = 1;
  let keyLeft = false;
  let keyRight = false;
  let keyUp = false;
  let keyDown = false;
  let lastMouseX = null;
  let mouseDeadzoneAccum = 0;
  let aimInputSource = 'key'; // 'key' | 'mouse'
  let aimPointerId = null;
  let throwPointerId = null;
  let aimLastX = 0;
  let aimLastY = 0;
  let throwBtnEl = null;
  let swayTime = 0;
  let camBlend = 0;
  let roundSummaryPending = false;
  let roundEndDelay = 0;
  let hitBannerTimer = 0;
  let lockedPrizeName = '';
  let currentStreak = 0;
  let bestRoundStreak = 0;

  const rings = []; // { x, y, z, vx, vy, vz, rx, rz, spinY, bounces, settled, wonPrizeId, cleared, age, colorHex }
  const wonPrizes = [];
  const wonPrizeIds = new Set();
  const playCompleteListeners = new Set();

  const savedCamPos = new THREE.Vector3();
  const savedCamQuat = new THREE.Quaternion();
  let savedCamFov = 62;
  let hasSavedCam = false;

  const _dummy = new THREE.Object3D();
  const _color = new THREE.Color();
  const _camTargetPos = new THREE.Vector3();
  const _camLookAt = new THREE.Vector3();

  // ---------- DOM UI（严格遵循 ui-tokens.css，0 系统 Emoji） ----------
  let hudEl = null;
  let ringsDotsEl = null;
  let powerFillEl = null;
  let powerPctEl = null;
  let wonPillEl = null;
  let lockPillEl = null;
  let hitBannerEl = null;
  let summaryBackdropEl = null;
  let summaryCardEl = null;
  let prizeStudio = null;
  function closeSummary() {
    prizeStudio?.dispose();
    prizeStudio = null;
    summaryBackdropEl?.classList.remove('is-open');
    summaryCardEl?.replaceChildren();
  }
  const ringDotEls = [];
  let lastHudRingsLeft = -1;
  let lastHudPowerPct = -1;
  let lastHudWonCount = -1;
  let lastHudWonTotal = -1;
  let lastHudLockName = '__init__';

  function resetTablePrizes() {
    for (let i = 0; i < prizeEntries.length; i++) {
      const entry = prizeEntries[i];
      entry.won = false;
      entry.celebrating = false;
      entry.animT = 0;
      entry.liveX = getPrizeLiveX(entry.spec, swayTime);
      entry.mesh.visible = true;
      entry.mesh.position.set(entry.liveX, entry.spec.yBase, entry.spec.z);
      entry.mesh.rotation.set(0, 0, 0);
      entry.mesh.scale.setScalar(1);
    }
  }

  function ensureDom() {
    if (typeof document === 'undefined' || !document.body) return;
    ensureRingTossStyles();

    if (!hudEl) {
      hudEl = document.createElement('div');
      hudEl.className = 'lz-rt-hud';
      hudEl.innerHTML = `
        <div class="lz-rt-row">
          <div class="lz-rt-title">
            <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="#14181f" stroke-width="2"><circle cx="10" cy="10" r="7"/><circle cx="10" cy="10" r="3"/></svg>
            <span class="rt-brand">五圈集物</span>
            <span class="lz-rt-won-pill" data-rt-won>已套中 0 件 · ¥0</span>
          </div>
          <div class="lz-rt-head-right">
            <div class="lz-rt-rings" data-rt-rings></div>
            <button type="button" class="lz-rt-exit-btn" data-rt-exit-hud aria-label="退出套圈">退出</button>
          </div>
        </div>
        <div class="lz-rt-power-wrap">
          <span class="lz-rt-power-label">投掷力度</span>
          <div class="lz-rt-power-track"><div class="lz-rt-power-fill" data-rt-fill></div></div>
          <span class="lz-rt-power-pct" data-rt-pct>22%</span>
          <span class="lz-rt-lock-pill" data-rt-lock>瞄准准星</span>
        </div>
        <div class="lz-rt-touch-bar">
          <span class="lz-rt-touch-hint">滑动调方向和远近，变绿时轻点投圈</span>
          <button type="button" class="lz-rt-throw-btn" data-rt-throw>投圈 · 长按蓄力</button>
        </div>
        <div class="lz-rt-hints">
          <span><span class="lz-kbd">A/D</span> 左右 · <span class="lz-kbd">W/S</span> 远近 · <span class="lz-kbd">空格 / 左键</span> 绿圈时轻点，长按蓄力</span>
          <span><span class="lz-kbd">Esc</span> 退出</span>
        </div>
      `;
      document.body.appendChild(hudEl);
      ringsDotsEl = hudEl.querySelector('[data-rt-rings]');
      powerFillEl = hudEl.querySelector('[data-rt-fill]');
      powerPctEl = hudEl.querySelector('[data-rt-pct]');
      wonPillEl = hudEl.querySelector('[data-rt-won]');
      lockPillEl = hudEl.querySelector('[data-rt-lock]');
      throwBtnEl = hudEl.querySelector('[data-rt-throw]');
      hudEl.querySelector('[data-rt-exit-hud]')?.addEventListener('click', (e) => {
        e.stopPropagation();
        sound?.playUiClick?.();
        cancel();
      });
      if (throwBtnEl) {
        throwBtnEl.addEventListener('pointerdown', (e) => {
          if (!active || phase !== 'playing' || disposed) return;
          if (e.button !== 0 && e.pointerType === 'mouse') return;
          if (e.cancelable) e.preventDefault();
          e.stopPropagation();
          if (throwPointerId !== null || !beginToss()) return;
          throwPointerId = e.pointerId;
          throwBtnEl.classList.add('is-charging');
          throwBtnEl.textContent = '松手投出';
          try {
            throwBtnEl.setPointerCapture?.(e.pointerId);
          } catch {
            /* ignore */
          }
        });
        const onThrowBtnEnd = (e) => {
          if (throwPointerId !== e.pointerId) return;
          if (e.cancelable) e.preventDefault();
          e.stopPropagation();
          throwPointerId = null;
          throwBtnEl.classList.remove('is-charging');
          throwBtnEl.textContent = '投圈 · 长按蓄力';
          if (active && phase === 'playing' && charging && e.type === 'pointerup') {
            tossRing();
          } else {
            charging = false;
          }
        };
        throwBtnEl.addEventListener('pointerup', onThrowBtnEnd);
        throwBtnEl.addEventListener('pointercancel', onThrowBtnEnd);
      }
      if (ringsDotsEl && ringDotEls.length === 0) {
        const frag = document.createDocumentFragment();
        for (let i = 0; i < RINGS_PER_ROUND; i++) {
          const span = document.createElement('span');
          span.className = 'lz-rt-ring-dot';
          span.title = `圈 ${i + 1}`;
          frag.appendChild(span);
          ringDotEls.push(span);
        }
        ringsDotsEl.appendChild(frag);
      }
    }

    if (!hitBannerEl) {
      hitBannerEl = document.createElement('div');
      hitBannerEl.className = 'lz-rt-hit-banner';
      document.body.appendChild(hitBannerEl);
    }

    if (!summaryBackdropEl) {
      summaryBackdropEl = document.createElement('div');
      summaryBackdropEl.className = 'lz-rt-summary-backdrop';
      summaryBackdropEl.innerHTML = `<div class="lz-shell lz-rt-summary" data-rt-sum></div>`;
      document.body.appendChild(summaryBackdropEl);
      summaryCardEl = summaryBackdropEl.querySelector('[data-rt-sum]');
    }
  }

  function syncHudUi(edge = false) {
    if (!hudEl) return;
    if (ringDotEls.length > 0 && ringsLeft !== lastHudRingsLeft) {
      lastHudRingsLeft = ringsLeft;
      for (let i = 0; i < ringDotEls.length; i++) {
        ringDotEls[i].classList.toggle('is-used', i >= ringsLeft);
      }
    }
    const pct = Math.round(THREE.MathUtils.clamp(chargePower, 0, 1) * 100);
    if (pct !== lastHudPowerPct) {
      lastHudPowerPct = pct;
      if (powerFillEl) powerFillEl.style.width = `${pct}%`;
      if (powerPctEl) powerPctEl.textContent = `${pct}%`;
    }
    if (wonPillEl) {
      let totalVal = 0;
      for (let i = 0; i < wonPrizes.length; i++) totalVal += wonPrizes[i].reward;
      if (wonPrizes.length !== lastHudWonCount || totalVal !== lastHudWonTotal) {
        lastHudWonCount = wonPrizes.length;
        lastHudWonTotal = totalVal;
        wonPillEl.textContent = `命中 ${wonPrizes.length} · ¥${totalVal}`;
      }
    }
    const flying = inFlight();
    const label = flying ? '飞行中' : !ringsLeft ? '结算中' : lockedPrizeName || (edge ? '擦边 · 微调' : '绿圈时投出');
    if (throwBtnEl && throwBtnEl.disabled !== (flying || !ringsLeft)) throwBtnEl.disabled = flying || !ringsLeft;
    if (lockPillEl && label !== lastHudLockName) {
      lastHudLockName = label;
      lockPillEl.classList.toggle('is-locked', Boolean(lockedPrizeName && !flying));
      lockPillEl.textContent = label;
    }
  }

  function showHitBanner(text) {
    ensureDom();
    if (!hitBannerEl) return;
    hitBannerEl.textContent = text;
    hitBannerEl.classList.add('is-show');
    hitBannerTimer = 2.1;
  }

  function unlockBonusNinebotModIfAvailable() {
    if (!progressStore || typeof progressStore.buyOrToggleNinebotMod !== 'function') return null;
    const candidates = [
      ...(NINEBOT_MOD_CATALOG?.paint || []).map((m) => ({ ...m, value: m.id })),
      ...(NINEBOT_MOD_CATALOG?.underglow || []).map((m) => ({ ...m, value: m.id })),
      ...(NINEBOT_MOD_CATALOG?.parts || []).map((m) => ({ ...m, value: true })),
    ].filter((m) => Number(m.price) > 0);

    for (const mod of candidates) {
      const owned = progressStore.hasNinebotMod?.(mod.key);
      if (!owned) {
        const res = progressStore.buyOrToggleNinebotMod(mod.slot, mod.value, 0, { free: true });
        if (res?.ok) {
          const latestMods = res.mods || progressStore.getNinebotMods?.();
          if (latestMods) player?.applyNinebotMods?.(latestMods);
          return mod;
        }
      }
    }
    return null;
  }

  function getCollectionSnapshot() {
    const stats = progressStore?.getRingTossState?.() || {};
    const prizeIds = RING_TOSS_PRIZES.map(p => p.id).filter(id => stats.prizes?.includes(id));
    return {
      plays: Number(stats.plays) || 0,
      bestCoins: Number(stats.bestScore) || 0,
      bestStreak: Number(stats.bestStreak) || 0,
      prizeIds,
      total: RING_TOSS_PRIZES.length,
    };
  }

  function showRoundSummary(result) {
    ensureDom();
    if (!summaryBackdropEl || !summaryCardEl) return;
    hudEl?.classList.remove('is-open');

    const listHtml =
      result.wonPrizes.length > 0
        ? result.wonPrizes
            .map(
              (p) =>
                `<button type="button" data-item-id="${p.id}" class="lz-rt-sum-item"><span>${p.name}</span><span class="lz-badge lz-badge-lime">+¥${p.reward}</span></button>`
            )
            .join('')
        : `<div class="lz-rt-sum-item"><span>准星变绿时松手，轻点投出当前力度。</span><span class="lz-badge">0 件</span></div>`;

    const modHtml = result.unlockedMod
      ? `<div class="lz-rt-sum-mod">九号礼盒已解锁并装配「${result.unlockedMod.label}」！</div>`
      : '';

    const coll = getCollectionSnapshot();
    const collChipsHtml = RING_TOSS_PRIZES.map(p => {
      const owned = coll.prizeIds.includes(p.id);
      const fresh = result.fresh.includes(p.id);
      return `<button type="button" data-item-id="${p.id}" class="lz-rt-coll-chip${owned ? ' owned' : ''}">
        <img alt="" data-item-shot="${p.id}"><span>${p.name}</span><small>${fresh ? '新' : owned ? '已收' : '未中'}</small>
      </button>`;
    }).join('');

    const bonusTags = [];
    if (result.earningsMult > 1) bonusTags.push(`加成 ×${result.earningsMult.toFixed(2)}`);
    if (result.pulseMult > 1) bonusTags.push(`热点 ×${result.pulseMult}`);
    if (result.luckMult > 1) bonusTags.push(`鸿运 ×${result.luckMult.toFixed(2)}`);
    const totalLabel = bonusTags.length ? `本轮收获柳币（${bonusTags.join(' · ')}）` : '本轮共收获柳币';

    const canReplay = (progressStore?.getCoins?.() ?? 0) >= ROUND_COST;
    const replayLabel = canReplay ? `再来一局 · ${ROUND_COST} 柳币` : '余额不足';

    summaryCardEl.innerHTML = `
      <div class="lz-rt-sum-head">
        <div class="lz-rt-sum-title">套圈工坊 · 成绩单</div>
        <button type="button" class="lz-close" data-rt-exit aria-label="关闭">
          <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M5 5l10 10M15 5L5 15"/></svg>
        </button>
      </div>
      <div class="lz-rt-pb-row">
        <div class="lz-rt-pb-box"><div class="lz-rt-pb-k">本轮命中</div><div class="lz-rt-pb-v">${result.wonPrizes.length} / ${RINGS_PER_ROUND}</div></div>
        <div class="lz-rt-pb-box"><div class="lz-rt-pb-k">本轮连中</div><div class="lz-rt-pb-v">${result.bestStreak}</div></div>
        <div class="lz-rt-pb-box"><div class="lz-rt-pb-k">奖品图鉴</div><div class="lz-rt-pb-v">${coll.prizeIds.length} / ${coll.total}</div></div>
      </div>
      <div class="lz-rt-awards">
        ${itemStage}
        <div class="lz-rt-sum-list"><strong data-prize-note></strong>${listHtml}</div>
      </div>
      ${modHtml}
      <details class="lz-rt-coll-wrap" ${window.innerHeight > (window.innerWidth <= 540 ? 789 : 665) ? 'open' : ''}>
        <summary class="lz-rt-coll-head"><span>工坊收藏册</span><span>${coll.plays} 局 · 最佳连中 ${coll.bestStreak} · 最高 ¥${coll.bestCoins}</span></summary>
        <div class="lz-rt-coll-grid">${collChipsHtml}</div>
      </details>
      <div class="lz-rt-sum-total">
        <span>${totalLabel}</span>
        <span>+¥${result.totalCoins}</span>
      </div>
      <div class="lz-rt-sum-actions">
        <button type="button" class="lz-btn lz-btn-primary" data-rt-replay ${canReplay ? '' : 'disabled'}>${replayLabel}</button>
        <button type="button" class="lz-btn lz-btn-ghost" data-rt-exit>收手离开</button>
      </div>
    `;

    summaryCardEl.querySelector('[data-rt-replay]')?.addEventListener('click', () => {
      startRound();
    });
    summaryCardEl.querySelectorAll('[data-rt-exit]').forEach((btn) => {
      btn.addEventListener('click', () => cancel());
    });

    summaryBackdropEl.classList.add('is-open');
    summaryCardEl.scrollTop = 0;
    const note = summaryCardEl.querySelector('[data-prize-note]');
    prizeStudio = mountItemStudio({
      root:summaryCardEl, engine, items:RING_TOSS_PRIZES, key:'arcade-toss-v2', paper:0xb9dce6, backdrop:0xd2e8f1,
      model:p => new THREE.Mesh(getSinglePrizeGeometry(p.kind, p.colorHex), prizeMat),
      initial:result.fresh[0] || result.wonPrizes[0]?.id || 'goose_king',
      onSelect:p => {
        const state = result.fresh.includes(p.id) ? '首次入册' : coll.prizeIds.includes(p.id) ? '已收集' : '下轮目标';
        note.textContent = `${state} · ${p.name}`;
      },
    });
  }

  function finishRound() {
    if (phase !== 'playing') return;
    phase = 'summary';
    charging = false;
    arcDotsMesh.visible = false;
    reticleGroup.visible = false;
    roundSummaryPending = false;

    const owned = getCollectionSnapshot().prizeIds;
    const fresh = wonPrizes.filter(p => !owned.includes(p.id)).map(p => p.id);
    const baseCoins = wonPrizes.reduce((acc, p) => acc + p.reward, 0);
    const earningsMult = Number(progressStore?.getEarningsMultiplier?.()) || 1;
    const pulseBonus = cityPulse?.getActiveBonusFor?.('ringtoss', stallPose) || null;
    const pulseMult = Number(pulseBonus?.mult) > 1 ? Number(pulseBonus.mult) : 1;
    const luckMult = getEffectiveLuckMult();
    const totalCoins = baseCoins > 0 ? Math.round(baseCoins * earningsMult * pulseMult * luckMult) : 0;
    let unlockedMod = null;
    if (wonPrizes.some((p) => p.unlocksNinebotMod)) {
      unlockedMod = unlockBonusNinebotModIfAvailable();
    }

    // 奖品跟随当前角色存档，同一浏览器切号时不混用收藏和纪录。
    if (typeof progressStore?.recordRingTossResult === 'function') {
      progressStore.recordRingTossResult({
        score: totalCoins,
        streak: bestRoundStreak,
        hits: wonPrizes.length,
        wonPrizes: wonPrizes.map((p) => p.id),
        rewardCoins: totalCoins,
      });
    } else if (typeof progressStore?.recordRingTossPlay === 'function') {
      progressStore.recordRingTossPlay({
        wonPrizes: wonPrizes.map((p) => p.id),
        rewardCoins: totalCoins,
      });
    } else if (totalCoins > 0) {
      progressStore?.addCoins?.(totalCoins, 'ring_toss_win');
    }
    progressStore?.addXp?.(22, 'ring_toss');
    progressStore?.recordDailyBountyProgress?.('minigame', 1);

    const result = {
      fresh,
      wonPrizes: wonPrizes.map((p) => ({ id: p.id, kind: p.kind, name: p.name, reward: p.reward, tier: p.tier })),
      baseCoins,
      totalCoins,
      pulseMult,
      luckMult,
      earningsMult,
      bestStreak: bestRoundStreak,
      unlockedMod: unlockedMod ? { key: unlockedMod.key, label: unlockedMod.label } : null,
      ringsUsed: RINGS_PER_ROUND,
      timestamp: Date.now(),
    };

    showRoundSummary(result);

    for (const fn of playCompleteListeners) {
      try {
        fn(result);
      } catch (err) {
        console.warn('[NightMarketRingToss] onPlayComplete listener error:', err);
      }
    }
  }

  function currentLanding(yaw = aimYaw, power = chargePower) {
    return predictLandingPoint(yaw, power, swayTime, wonPrizeIds);
  }

  function inFlight() { return rings.some(r => !r.contact); }

  let held = 0;
  function beginToss() {
    if (!active || phase !== 'playing' || charging || ringsLeft <= 0 || inFlight()) return false;
    charging = true;
    held = 0;
    chargeDir = chargePower >= 0.96 ? -1 : 1;
    return true;
  }

  function tossRing() {
    if (phase !== 'playing' || ringsLeft <= 0 || inFlight()) return;
    const flight = currentLanding();
    const k = flight.k;
    const ringIndex = RINGS_PER_ROUND - ringsLeft;
    ringsLeft--;
    charging = false;

    rings.push({
      flight,
      contact: false,
      x: k.p0x,
      y: k.p0y,
      z: k.p0z,
      vx: k.vx,
      vy: k.vy,
      vz: k.vz,
      rx: 0.42,
      rz: (Math.random() - 0.5) * 0.24,
      spinY: (Math.random() > 0.5 ? 1 : -1) * 5.2,
      bounces: 0,
      settled: false,
      wonPrizeId: null,
      cleared: false,
      age: 0,
      colorHex: RING_COLORS[ringIndex % RING_COLORS.length],
    });

    // 投出后将下一圈准备力度温柔回落至可见初始值（绝不在按下蓄力时突然跳变！）
    chargePower = DEFAULT_IDLE_POWER;
    chargeDir = 1;

    sound?.playRingThrow?.();
    syncHudUi();

    if (ringsLeft === 0) {
      roundSummaryPending = true;
      roundEndDelay = 2.6;
    }
  }

  function lockPlayer(on) {
    if (onActivityChange) return onActivityChange();
    if (typeof player?.setMovementLocked === 'function') {
      player.setMovementLocked(on);
    } else if (typeof player?.setInputLocked === 'function') {
      player.setInputLocked(on);
    }
  }

  function restoreCamera() {
    const cam = engine?.camera;
    if (cam && hasSavedCam) {
      cam.position.copy(savedCamPos);
      cam.quaternion.copy(savedCamQuat);
      if (Math.abs(cam.fov - savedCamFov) > 0.1) {
        cam.fov = savedCamFov;
        cam.updateProjectionMatrix();
      }
    }
    hasSavedCam = false;
  }

  function startRound(station = stallPose) {
    if (disposed || !displayLayer || (active && phase !== 'summary') || !player?.isIndoorLocked ||
        !RINGS.includes(station) || !atStation(station,player.position)) return false;
    stallPose = station;
    const coins = progressStore?.getCoins?.() ?? 500;
    const priorPlays = getCollectionSnapshot().plays;
    const isFreeStarterPlay = priorPlays === 0 && coins < ROUND_COST;

    if (!isFreeStarterPlay) {
      if (typeof progressStore?.spendCoins === 'function') {
        const spend = progressStore.spendCoins(ROUND_COST, 'ring_toss_entry');
        if (!spend?.ok) {
          hud?.toast?.(`柳币不足（需要 ¥${ROUND_COST} 买 5 个套圈）`, 2200);
          cancel();
          return false;
        }
      }
    } else {
      hud?.toast?.('首次体验赠送 5 圈，准星变绿时松手', 2200);
    }

    // 竖屏时摄像机位于前檐上方，隐藏近处的顶棚与灯箱避免巨大重复标题。
    canopyMesh.visible = stringLightsMesh.visible = signBoardMesh.visible = false;
    // 近景使用独立的比赛模型。保留大厅机台的护栏和碰撞，取景时让出第一排奖品。
    throwRailMesh.visible = false;
    group.position.copy(station);
    showcases.get(station.id).visible = false;
    displayLayer.add(group);
    player.setCameraOverride?.(true);

    if (!active && engine?.camera) {
      savedCamPos.copy(engine.camera.position);
      savedCamQuat.copy(engine.camera.quaternion);
      savedCamFov = engine.camera.fov || 62;
      hasSavedCam = true;
      camBlend = 0;
    }

    active = true;
    phase = 'playing';
    ringsLeft = RINGS_PER_ROUND;
    rings.length = 0;
    wonPrizes.length = 0;
    wonPrizeIds.clear();
    aimYaw = 0;
    charging = false;
    chargePower = DEFAULT_IDLE_POWER;
    chargeDir = 1;
    keyLeft = false;
    keyRight = false;
    keyUp = false;
    keyDown = false;
    lastMouseX = null;
    mouseDeadzoneAccum = 0;
    aimInputSource = 'key';
    lockedPrizeName = '';
    currentStreak = 0;
    hitBannerEl?.classList.remove('is-show');
    bestRoundStreak = 0;
    roundSummaryPending = false;
    roundEndDelay = 0;

    resetTablePrizes();
    thrownRingsMesh.count = 0;
    thrownRingsMesh.visible = false;
    arcDotsMesh.visible = true;
    reticleGroup.visible = true;

    lockPlayer(true);
    ensureDom();
    document.body?.classList?.add('lz-ringtoss-active');
    aimPointerId = null;
    throwPointerId = null;
    if (throwBtnEl) {
      throwBtnEl.classList.remove('is-charging');
      throwBtnEl.textContent = '投圈 · 长按蓄力';
    }
    closeSummary();
    hudEl?.classList.add('is-open');
    syncHudUi();
    return true;
  }

  function cancel() {
    if (!active && phase === 'idle') return;
    active = false;
    group.removeFromParent();
    if (showcases.has(stallPose.id)) showcases.get(stallPose.id).visible = true;
    player?.setCameraOverride?.(false);
    phase = 'idle';
    charging = false;
    keyLeft = false;
    keyRight = false;
    keyUp = false;
    keyDown = false;
    lastMouseX = null;
    mouseDeadzoneAccum = 0;
    aimPointerId = null;
    throwPointerId = null;
    roundSummaryPending = false;
    document.body?.classList?.remove('lz-ringtoss-active');
    if (throwBtnEl) {
      throwBtnEl.classList.remove('is-charging');
      throwBtnEl.textContent = '投圈 · 长按蓄力';
    }

    resetTablePrizes();
    thrownRingsMesh.visible = false;
    arcDotsMesh.visible = false;
    reticleGroup.visible = false;
    hudEl?.classList.remove('is-open');
    closeSummary();
    hitBannerEl?.classList.remove('is-show');

    lockPlayer(false);
    restoreCamera();
  }

  // ---------- 彻底解耦的输入监听（A/D 优先不与 1px 鼠标微动抢控，蓄力无跳变） ----------
  function onKeyDown(e) {
    if (!active || disposed) return;
    if (e.code === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      cancel();
      return;
    }
    if (phase !== 'playing') return;
    if (e.code === 'KeyA' || e.code === 'ArrowLeft') {
      e.preventDefault();
      keyLeft = true;
      aimInputSource = 'key';
      mouseDeadzoneAccum = 0;
    } else if (e.code === 'KeyD' || e.code === 'ArrowRight') {
      e.preventDefault();
      keyRight = true;
      aimInputSource = 'key';
      mouseDeadzoneAccum = 0;
    } else if (e.code === 'KeyW' || e.code === 'ArrowUp') {
      e.preventDefault();
      keyUp = true;
    } else if (e.code === 'KeyS' || e.code === 'ArrowDown') {
      e.preventDefault();
      keyDown = true;
    } else if (e.code === 'Space' && !e.repeat) {
      e.preventDefault();
      beginToss();
    }
  }

  function onKeyUp(e) {
    if (!active || disposed) return;
    if (e.code === 'KeyA' || e.code === 'ArrowLeft') keyLeft = false;
    else if (e.code === 'KeyD' || e.code === 'ArrowRight') keyRight = false;
    else if (e.code === 'KeyW' || e.code === 'ArrowUp') keyUp = false;
    else if (e.code === 'KeyS' || e.code === 'ArrowDown') keyDown = false;
    else if (e.code === 'Space' && charging) {
      e.preventDefault();
      tossRing();
    }
  }

  function onPointerMove(e) {
    if (!active || phase !== 'playing' || disposed) return;
    if (e.pointerType !== 'mouse') {
      if (aimPointerId === null || e.pointerId !== aimPointerId) return;
      if (e.cancelable) e.preventDefault();
      const dx = e.clientX - aimLastX;
      const dy = e.clientY - aimLastY;
      aimLastX = e.clientX;
      aimLastY = e.clientY;
      const vw = Math.max(320, typeof window !== 'undefined' && window.innerWidth ? window.innerWidth : 750);
      const vh = Math.max(260, typeof window !== 'undefined' && window.innerHeight ? window.innerHeight : 360);
      aimYaw = THREE.MathUtils.clamp(aimYaw + (dx / vw) * AIM_MAX_YAW * 3.1, -AIM_MAX_YAW, AIM_MAX_YAW);
      if (!charging && Math.abs(dy) > 0.3) {
        chargePower = THREE.MathUtils.clamp(chargePower - (dy / vh) * 1.15, MIN_POWER, 1.0);
        syncHudUi();
      }
      return;
    }
    if (keyLeft || keyRight || e.target?.closest?.('.lz-rt-hud,button')) {
      lastMouseX = e.clientX;
      mouseDeadzoneAccum = 0;
      return;
    }
    if (lastMouseX === null) {
      lastMouseX = e.clientX;
      return;
    }
    const dx = e.clientX - lastMouseX;
    lastMouseX = e.clientX;

    // 4px 物理死区：彻底过滤点击/桌面震动引起的 1~3px 鼠标抖动，绝不覆盖 A/D 瞄准
    if (aimInputSource === 'key') {
      mouseDeadzoneAccum += Math.abs(dx);
      if (mouseDeadzoneAccum < 5) return;
      aimInputSource = 'mouse';
    }
    if (Math.abs(dx) < 0.5) return;
    const widthScale = typeof window !== 'undefined' && window.innerWidth ? 1.35 / window.innerWidth : 0.0014;
    aimYaw = THREE.MathUtils.clamp(aimYaw + dx * widthScale * AIM_MAX_YAW * 2.2, -AIM_MAX_YAW, AIM_MAX_YAW);
  }

  function onPointerDown(e) {
    if (!active || phase !== 'playing' || disposed) return;
    if (e.target && e.target.closest && e.target.closest('button, .lz-rt-summary')) return;
    if (e.pointerType !== 'mouse') {
      if (e.target && e.target.closest && e.target.closest('.lz-rt-hud')) return;
      if (aimPointerId !== null || e.pointerId === throwPointerId) return;
      if (e.cancelable) e.preventDefault();
      aimPointerId = e.pointerId;
      aimLastX = e.clientX;
      aimLastY = e.clientY;
      return;
    }
    if (e.button !== 0) return;
    beginToss();
  }

  function onPointerUp(e) {
    if (!active || disposed) return;
    if (e.type === 'pointercancel') charging = false;
    if (e.pointerId === aimPointerId) {
      aimPointerId = null;
    }
    if (e.pointerId === throwPointerId) {
      throwPointerId = null;
      if (throwBtnEl) {
        throwBtnEl.classList.remove('is-charging');
        throwBtnEl.textContent = '投圈 · 长按蓄力';
      }
      if (phase === 'playing' && charging) tossRing();
      else charging = false;
      return;
    }
    if (e.pointerType === 'mouse' && phase === 'playing') {
      if (e.button !== 0) return;
      if (charging) tossRing();
    }
  }

  function onWheel(e) {
    if (!active || phase !== 'playing' || disposed || charging) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.045 : -0.045;
    chargePower = THREE.MathUtils.clamp(chargePower + delta, MIN_POWER, 1.0);
    syncHudUi();
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerdown', onPointerDown, { passive: false });
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    window.addEventListener('wheel', onWheel, { passive: false });
  }

  function updatePrizesAnimation(dt) {
    swayTime += dt;
    for (let i = 0; i < prizeEntries.length; i++) {
      const entry = prizeEntries[i];
      const spec = entry.spec;

      if (entry.celebrating) {
        entry.animT += dt * 1.48;
        const t = Math.min(1, entry.animT);
        const hopY = Math.sin(t * Math.PI) * 0.62 + t * 0.18;
        const shrink = t < 0.68 ? 1 + Math.sin(t * Math.PI) * 0.22 : Math.max(0.01, (1 - t) / 0.32);
        entry.mesh.position.set(entry.liveX, spec.yBase + hopY, spec.z);
        entry.mesh.rotation.set(0, t * Math.PI * 3.0, 0);
        entry.mesh.scale.setScalar(shrink);
        if (t >= 1) {
          entry.celebrating = false;
          entry.mesh.visible = false;
          // 同步隐藏套在它身上的套圈，呈现出奖品被打包拿走的清爽效果
          for (let rIdx = 0; rIdx < rings.length; rIdx++) {
            if (rings[rIdx].wonPrizeId === spec.id) {
              rings[rIdx].cleared = true;
            }
          }
        }
        continue;
      }

      if (entry.won) {
        entry.mesh.visible = false;
        continue;
      }

      if (spec.swayAmp) {
        const liveX = getPrizeLiveX(spec, swayTime);
        entry.liveX = liveX;
        entry.mesh.position.set(liveX, spec.yBase, spec.z);
        if (spec.kind !== "goose") continue;
        entry.mesh.rotation.y = Math.sin(swayTime * spec.swaySpeed) * 0.22;
        entry.mesh.rotation.z = -Math.cos(swayTime * spec.swaySpeed) * 0.085;
      }
    }
  }

  function updateTrajectoryPreview() {
    if (!active || phase !== 'playing' || ringsLeft <= 0 || inFlight()) {
      arcDotsMesh.visible = false;
      arcDotsMesh.count = 0;
      reticleGroup.visible = false;
      lockedPrizeName = '';
      syncHudUi();
      return;
    }

    const landing = currentLanding();
    const k = landing.k;
    let count = 0;
    const totalT = Math.max(0.15, landing.t);

    for (let i = 1; i <= ARC_DOT_COUNT; i++) {
      const frac = i / (ARC_DOT_COUNT + 1);
      const t = frac * totalT;
      const lx = k.p0x + k.vx * t;
      const ly = k.p0y + k.vy * t - 0.5 * GRAVITY * t * t;
      const lz = k.p0z + k.vz * t;
      const floorY = getCarpetFloorY(lx, lz);
      if (ly < floorY + 0.025) break;
      const scale = charging ? .85 - frac * .22 : .62 - frac * .21;
      _dummy.position.set(lx, ly, lz);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.setScalar(Math.max(0.35, scale));
      _dummy.updateMatrix();
      arcDotsMesh.setMatrixAt(count, _dummy.matrix);
      count++;
    }
    arcDotsMesh.count = count;
    arcDotsMesh.visible = count > 0;
    if (count > 0) arcDotsMesh.instanceMatrix.needsUpdate = true;

    const captured = landing.type === 'capture';
    const edge = landing.type === 'edge';
    const target = landing.target;
    const color = captured ? 0x83ff87 : edge ? 0xffac46 : 0xf9f5de;
    reticleGroup.visible = true;
    reticleGroup.position.set(landing.x, landing.y + 0.008, landing.z);
    const pulse = 1 + Math.sin(swayTime * (captured ? 11 : 5)) * 0.06;
    reticleGroup.scale.set(pulse, 1, pulse);
    reticleOuterMat.color.setHex(color);
    reticleInnerMat.color.setHex(captured ? 0x9cff42 : 0xffffff);
    arcDotMat.color.setHex(color);
    lockedPrizeName = captured ? target.name : '';
    syncHudUi(edge);
  }

  function landRing(r) {
    const { k, t, x, y, z, type, target, offset } = r.flight;
    r.contact = true;
    r.x = x;
    r.y = y;
    r.z = z;
    r.vy = k.vy - GRAVITY * t;
    if (type === 'capture') {
      const entry = prizeEntryById.get(target.id);
      r.settled = true;
      r.wonPrizeId = target.id;
      r.rx = r.rz = 0.03;
      entry.won = entry.celebrating = true;
      entry.liveX = x - offset.dx;
      entry.animT = 0;
      wonPrizeIds.add(target.id);
      wonPrizes.push(target);
      currentStreak++;
      bestRoundStreak = Math.max(bestRoundStreak, currentStreak);
      sound?.playRingWin?.();
      const chain = currentStreak >= 2 ? `${currentStreak} 连中 · ` : '';
      showHitBanner(`${chain}${target.name}  +¥${target.reward}`);
    } else {
      currentStreak = 0;
      if (type === 'edge') {
        r.vx = 1.4 * offset.dx / offset.d;
        r.vz = 1.4 * offset.dz / offset.d;
        r.vy = 0.78;
        r.rz = 0.5;
        showHitBanner(`擦边 · ${target.name}`);
      } else if (type === 'side') r.vx *= -0.4;
      else if (type === 'rear') r.vz *= -0.4;
      else {
        r.vx *= 0.47;
        r.vz *= 0.47;
        r.vy *= -0.32;
      }
      r.bounces++;
      sound?.playRingBounce?.();
    }
    syncHudUi();
  }

  function updateRingPhysics(dt) {
    if (rings.length === 0) {
      thrownRingsMesh.visible = false;
      thrownRingsMesh.count = 0;
      return;
    }

    let allSettled = true;
    let visibleCount = 0;

    for (let i = 0; i < rings.length; i++) {
      const r = rings[i];
      r.age += dt;

      if (!r.settled) {
        allSettled = false;
        r.rx *= Math.exp(-3.4 * dt);
        r.rz *= Math.exp(-3.4 * dt);
        if (!r.contact) {
          const { t, k } = r.flight;
          if (r.age >= t) landRing(r);
          else {
            r.x = k.p0x + k.vx * r.age;
            r.z = k.p0z + k.vz * r.age;
            r.y = k.p0y + k.vy * r.age - 0.5 * GRAVITY * r.age * r.age;
          }
        } else {
          r.x += r.vx * dt;
          r.z += r.vz * dt;
          r.y += r.vy * dt - 0.5 * GRAVITY * dt * dt;
          r.vy -= GRAVITY * dt;
          if (Math.abs(r.x) > 2.02) {
            r.x = Math.sign(r.x) * 2.02;
            r.vx *= -0.4;
          }
          if (r.z < -1.56) {
            r.z = -1.56;
            r.vz *= -0.42;
          }
          const floorY = getCarpetFloorY(r.x, r.z) + RING_TUBE_R;
          if (r.y <= floorY) {
            r.y = floorY;
            if (r.vy < -0.8 && r.bounces < 3) {
              r.vy *= -0.34;
              r.vx *= 0.48;
              r.vz *= 0.48;
              r.bounces++;
              sound?.playRingBounce?.();
            } else {
              r.rx = r.rz = 0;
              r.settled = true;
            }
          }
        }
      }

      if (r.cleared) continue;

      // 套中奖品欢呼期间，套圈随奖品一起欢呼跳起退场
      let drawX = r.x;
      let drawY = r.y;
      let drawZ = r.z;
      let drawScale = 1;
      if (r.wonPrizeId) {
        const wonEntry = prizeEntryById.get(r.wonPrizeId);
        if (wonEntry && wonEntry.celebrating) {
          drawX = wonEntry.mesh.position.x;
          const slide = Math.max(0, 1 - wonEntry.animT * 4);
          drawY = wonEntry.mesh.position.y + 0.08 + slide * (wonEntry.spec.height - 0.06);
          drawZ = wonEntry.mesh.position.z;
          drawScale = wonEntry.mesh.scale.x;
        }
      }

      _dummy.position.set(drawX, drawY, drawZ);
      _dummy.rotation.set(r.rx, r.age * r.spinY * (r.settled ? 0 : 1), r.rz);
      _dummy.scale.setScalar(drawScale);
      _dummy.updateMatrix();
      thrownRingsMesh.setMatrixAt(visibleCount, _dummy.matrix);
      _color.setHex(r.colorHex);
      thrownRingsMesh.setColorAt(visibleCount, _color);
      visibleCount++;
    }

    thrownRingsMesh.count = visibleCount;
    thrownRingsMesh.visible = visibleCount > 0;
    if (visibleCount > 0) {
      thrownRingsMesh.instanceMatrix.needsUpdate = true;
      if (thrownRingsMesh.instanceColor) thrownRingsMesh.instanceColor.needsUpdate = true;
    }

    const anyCelebrating = prizeEntries.some((e) => e.celebrating);
    if (roundSummaryPending) {
      roundEndDelay -= dt;
      if ((allSettled && !anyCelebrating) || roundEndDelay <= 0) {
        finishRound();
      }
    }
  }

  function updateAimCamera(dt) {
    const cam = engine?.camera;
    if (!cam || !active) return;
    camBlend = Math.min(1, camBlend + dt * 3.4);
    const ease = 1 - Math.pow(1 - camBlend, 3);

    // 窄屏向后抬高机位，保留完整前排两端；瞄准不带动整台机身左右晃动。
    canopyMesh.visible = stringLightsMesh.visible = signBoardMesh.visible = cam.aspect >= 0.9;
    const narrow = THREE.MathUtils.clamp((0.89 - cam.aspect) / 0.47, 0, 1);
    const fov = THREE.MathUtils.clamp(2 * Math.atan(1.76 / ((3.06 + narrow * 1.10) * cam.aspect)) * 180 / Math.PI, 63, 98);
    if (Math.abs(cam.fov - fov) > 0.02) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
    _camTargetPos.set(stallPose.x, stallPose.y + 2.51 + .35 * narrow, stallPose.z + 3.05 + narrow);
    _camLookAt.set(stallPose.x, stallPose.y + .16, stallPose.z - .12);

    if (hasSavedCam && camBlend < 0.999) {
      cam.position.lerpVectors(savedCamPos, _camTargetPos, ease);
    } else {
      cam.position.copy(_camTargetPos);
    }
    cam.lookAt(_camLookAt);
  }

  function update(dt) {
    if (disposed) return;
    const step = Math.min(0.06, Math.max(0, Number(dt) || 0));

    if (hitBannerTimer > 0) {
      hitBannerTimer -= step;
      if (hitBannerTimer <= 0 && hitBannerEl) {
        hitBannerEl.classList.remove('is-show');
      }
    }

    if (!active) return;
    updatePrizesAnimation(step);

    if (phase === 'playing') {
      const steer = (keyRight ? 1 : 0) - (keyLeft ? 1 : 0);
      if (steer !== 0) {
        aimYaw = THREE.MathUtils.clamp(aimYaw + steer * step * 1.15, -AIM_MAX_YAW, AIM_MAX_YAW);
      }
      if (!charging) {
        const fine = (keyUp ? 1 : 0) - (keyDown ? 1 : 0);
        if (fine !== 0) {
          chargePower = THREE.MathUtils.clamp(chargePower + fine * step * 0.65, MIN_POWER, 1.0);
          syncHudUi();
        }
      } else {
        held += step;
        // 轻触按准星直接投出，长按才开始往返蓄力。
        chargePower += chargeDir * Math.min(step, Math.max(0, held - 0.16)) * 0.57;
        if (chargePower >= 1.0) {
          chargePower = 1.0;
          chargeDir = -1;
        } else if (chargePower <= MIN_POWER) {
          chargePower = MIN_POWER;
          chargeDir = 1;
        }
        syncHudUi();
      }
      updateTrajectoryPreview();
      updateRingPhysics(step);
    }

    updateAimCamera(step);
  }

  function isActive() {
    return active;
  }

  function onPlayComplete(fn) {
    if (typeof fn !== 'function') return () => {};
    playCompleteListeners.add(fn);
    return () => playCompleteListeners.delete(fn);
  }

  function dispose() {
    if (disposed) return;
    cancel();
    disposed = true;
    playCompleteListeners.clear();

    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      window.removeEventListener('wheel', onWheel);
    }

    mountRoom(null);
    ringMat.dispose();
    arcDotMat.dispose();
    reticleOuterMat.dispose();
    reticleInnerMat.dispose();
    safeDisposeInstance(group);
    if (group.parent) group.parent.remove(group);

    for (const el of [hudEl, hitBannerEl, summaryBackdropEl]) {
      if (el && el.parentNode) el.parentNode.removeChild(el);
    }
    hudEl = null;
    hitBannerEl = null;
    summaryBackdropEl = null;
    summaryCardEl = null;
  }

  function getSightlineAnchor() {
    return {
      x: stallPose.x,
      y: stallPose.y + 0.55,
      z: stallPose.z + 0.65,
      targetX: stallPose.x,
      targetY: stallPose.y + 0.45,
      targetZ: stallPose.z - 0.35,
      radius: 18,
    };
  }

  return {
    group,
    mountRoom,
    get stallPose() { return stallPose; },
    getState: () => ({ phase, ringsLeft, charging, chargePower, aimYaw, won:wonPrizes.length, lockedPrizeName }),
    getSightlineAnchor,
    prizeEntries,
    update,
    isActive,
    startRound,
    cancel,
    onPlayComplete,
    getCollectionSnapshot,
    setLuckBuffGetter,
    predictLandingPoint: currentLanding,
    dispose,
  };
}
