import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  createScaledCanvas2D,
  getScaledTextureDims,
  optimizeStaticCanvasTexture,
} from '../MapTextureUtils.js';

/**
 * 网上柳州 · 纯代码日漫风市政街景骨骼资产库（AnimeCityFurniture）
 *
 * - 100% 纯代码生成（0 外部 GLB、0 系统 Emoji、0 动态 PointLight / SpotLight），与新海诚 / 绝区零三渲二画风严丝合缝；
 * - 5 大高辨识度中国城市市政街景骨骼：
 *   1) trafficLight  — 银灰悬臂式十字路口红绿灯（灯杆底座 obstacle=true, 5.85m 悬臂与三色发光灯箱 obstacle=false）
 *   2) roadGantry    — 中国标志性交通蓝 #1858b4 龙门悬臂指路牌（4 套真实柳州路名 Canvas 2D 贴图单 Draw Call 切换）
 *   3) busShelter    — 柳州现代玻璃公交候车亭（银白弧顶 + 浅蓝玻璃背板 + 夜间柔和自发光线路灯箱 + 候车长凳）
 *   4) curbGuardrail — 中国经典白蓝市政道路护栏（2.4m 模数白漆立柱 + 交通蓝反光顶栏）
 *   5) animePole     — 新海诚洁净浅灰水泥电线杆 + buildChunkCatenaryCablesGeometry 锐利高空黑电线
 * - 附带全城行道树升级几何（getAnimeTreeGeometries）：4 叉分枝树干 + 11 团层次感穹顶法线日漫树冠（+0 Draw Call 彻底消灭三球棒棒糖树）。
 */

const CACHE = new Map();

const sharedUniforms = {
  uNightGlow: { value: 0.08 },
  uPbrMix: { value: 1.0 },
  uFoliageWindTime: { value: 0.0 },
  uFoliageClay: { value: 0.0 },
};

const trackedEmissiveMats = [];
const trackedGantryMats = [];
const trackedGlassMats = [];
const subscribedModeMaterials = new WeakSet();

const _tmpColor = new THREE.Color();
const _tmpMat4 = new THREE.Matrix4();
const _tmpPos = new THREE.Vector3();
const _tmpQuat = new THREE.Quaternion();
const _tmpEuler = new THREE.Euler();
const _tmpScale = new THREE.Vector3();

function getCached(key, factory) {
  if (CACHE.has(key)) return CACHE.get(key);
  const v = factory();
  CACHE.set(key, v);
  return v;
}

function markShared(obj) {
  if (obj) {
    obj.userData = obj.userData || {};
    obj.userData.shared = true;
  }
  return obj;
}

function boxPart(w, h, d, x, y, z, color, rot = null, extras = null) {
  return {
    geo: new THREE.BoxGeometry(w, h, d),
    pos: [x, y, z],
    rot,
    color,
    disposeSource: true,
    extras,
  };
}

function cylPart(rt, rb, h, segs, x, y, z, color, rot = null, extras = null) {
  return {
    geo: new THREE.CylinderGeometry(rt, rb, h, segs),
    pos: [x, y, z],
    rot,
    color,
    disposeSource: true,
    extras,
  };
}

/**
 * 合并多部件几何体，写入线性顶点色与可选自定义标量属性（如 aGlow），并标记 shared。
 */
function mergeParts(parts, name, attrDefs = [], opts = {}) {
  const keepUv = Boolean(opts.keepUv);
  const attrNames = attrDefs.map((d) => d.name);
  const normalized = [];

  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    const g = p.geo.index ? p.geo.toNonIndexed() : p.geo.clone();
    const count = g.attributes.position.count;

    for (let a = 0; a < attrNames.length; a++) {
      const an = attrNames[a];
      const def = attrDefs[a];
      const val = p.extras && Number.isFinite(p.extras[an]) ? p.extras[an] : def.defaultValue;
      const arr = new Float32Array(count).fill(val);
      g.setAttribute(an, new THREE.BufferAttribute(arr, 1));
    }

    if (p.pos || p.rot || p.scale) {
      _tmpPos.set(p.pos ? p.pos[0] : 0, p.pos ? p.pos[1] : 0, p.pos ? p.pos[2] : 0);
      if (p.rot) {
        _tmpEuler.set(p.rot[0] || 0, p.rot[1] || 0, p.rot[2] || 0, 'XYZ');
        _tmpQuat.setFromEuler(_tmpEuler);
      } else {
        _tmpQuat.identity();
      }
      if (p.scale) {
        if (Array.isArray(p.scale)) _tmpScale.set(p.scale[0], p.scale[1], p.scale[2]);
        else _tmpScale.setScalar(p.scale);
      } else {
        _tmpScale.set(1, 1, 1);
      }
      _tmpMat4.compose(_tmpPos, _tmpQuat, _tmpScale);
      g.applyMatrix4(_tmpMat4);
    }

    if (!g.attributes.normal) {
      g.computeVertexNormals();
    }

    _tmpColor.set(p.color !== undefined ? p.color : 0xffffff);
    const colArr = new Float32Array(count * 3);
    for (let k = 0; k < count; k++) {
      colArr[k * 3] = _tmpColor.r;
      colArr[k * 3 + 1] = _tmpColor.g;
      colArr[k * 3 + 2] = _tmpColor.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colArr, 3));

    const allowed = new Set(['position', 'normal', 'color', ...attrNames]);
    if (keepUv) {
      allowed.add('uv');
      if (!g.attributes.uv) {
        g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
      }
    }
    for (const k of Object.keys(g.attributes)) {
      if (!allowed.has(k)) g.deleteAttribute(k);
    }

    if (p.disposeSource) p.geo.dispose();
    normalized.push(g);
  }

  const merged = mergeGeometries(normalized, false);
  for (let i = 0; i < normalized.length; i++) normalized[i].dispose();
  if (!merged) {
    throw new Error(`[AnimeCityFurniture] mergeGeometries failed for ${name}`);
  }
  merged.name = name;
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return markShared(merged);
}

/* ============================================================================
 * 1. 共享材质与 Canvas 2D 交通指路牌 / 公交站牌贴图（0 系统 Emoji，安全 Node 降级）
 * ============================================================================ */

function getCleanAnimeMetalMat() {
  return getCached('mat_anime_municipal_metal_v1', () =>
    markShared(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        vertexColors: true,
        roughness: 0.52,
        metalness: 0.18,
      })
    )
  );
}

function getCleanAnimeConcreteMat() {
  return getCached('mat_anime_municipal_concrete_v1', () =>
    markShared(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        vertexColors: true,
        roughness: 0.78,
        metalness: 0.06,
      })
    )
  );
}

/** 支持局部 aGlow 夜间自发光的市政红绿灯材质（红/黄/绿灯芯 HDR 1.25，0 动态光源） */
function getSignalGlowMat() {
  return getCached('mat_anime_signal_glow_v1', () => {
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.45,
      metalness: 0.22,
      toneMapped: false,
    });
    mat.customProgramCacheKey = () => 'lz_anime_signal_glow_v1';
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uNightGlow = sharedUniforms.uNightGlow;
      shader.uniforms.uPbrMix = sharedUniforms.uPbrMix;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aGlow;\nvarying float vGlowMask;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlowMask = aGlow;');
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\nuniform float uNightGlow;\nuniform float uPbrMix;\nvarying float vGlowMask;'
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          float sigBoost = mix(0.65, 1.35, clamp(uNightGlow, 0.0, 1.0));
          totalEmissiveRadiance += diffuseColor.rgb * vGlowMask * sigBoost * uPbrMix;
          `
        );
    };
    trackedEmissiveMats.push(mat);
    return markShared(mat);
  });
}

/** 纯 Canvas 2D 绘制锐利矢量箭头（绝不使用系统 Emoji） */
function drawCrispArrow(ctx, cx, cy, size, dir) {
  ctx.save();
  ctx.translate(cx, cy);
  if (dir === 'right') ctx.rotate(Math.PI * 0.5);
  else if (dir === 'left') ctx.rotate(-Math.PI * 0.5);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(0, -size * 0.56);
  ctx.lineTo(size * 0.46, -size * 0.04);
  ctx.lineTo(size * 0.18, -size * 0.04);
  ctx.lineTo(size * 0.18, size * 0.56);
  ctx.lineTo(-size * 0.18, size * 0.56);
  ctx.lineTo(-size * 0.18, -size * 0.04);
  ctx.lineTo(-size * 0.46, -size * 0.04);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

const GANTRY_PANELS = Object.freeze([
  { leftDir: 'up', leftZh: '东门城楼', leftEn: 'Dongmen Gate', rightDir: 'right', rightZh: '文惠大桥', rightEn: 'Wenhui Bridge' },
  { leftDir: 'up', leftZh: '风情港', leftEn: 'Fengqing Port', rightDir: 'right', rightZh: '窑埠古镇', rightEn: 'Yaobu Town' },
  { leftDir: 'up', leftZh: '广场路', leftEn: 'Guangchang Rd', rightDir: 'right', rightZh: '文昌大桥', rightEn: 'Wenchang Bridge' },
  { leftDir: 'up', leftZh: '解放北路', leftEn: 'Jiefang N Rd', rightDir: 'right', rightZh: '柳州博物馆', rightEn: 'Liuzhou Museum' },
]);

function createGantrySignAtlasTexture() {
  const W = 1024;
  const H = 1024;
  const rowH = H / 4;
  const surf = createScaledCanvas2D(W, H);
  if (!surf) return null;
  const { canvas, ctx } = surf;

  for (let i = 0; i < 4; i++) {
    const p = GANTRY_PANELS[i];
    const y0 = i * rowH;

    // 标志性中国交通蓝底色 #1858b4
    const grad = ctx.createLinearGradient(0, y0, 0, y0 + rowH);
    grad.addColorStop(0, '#1c63c7');
    grad.addColorStop(1, '#144c9e');
    ctx.fillStyle = grad;
    ctx.fillRect(0, y0, W, rowH);

    // 洁白圆角内细线框
    ctx.strokeStyle = '#f4f8ff';
    ctx.lineWidth = 8;
    ctx.strokeRect(18, y0 + 18, W - 36, rowH - 36);

    // 中间竖向分割白线
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.fillRect(W * 0.5 - 2, y0 + 40, 4, rowH - 80);

    // 左侧指示：矢量箭头 + 粗体中文 + 英文拼音
    drawCrispArrow(ctx, 90, y0 + rowH * 0.5, 68, p.leftDir);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = '700 66px "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
    ctx.fillText(p.leftZh, 146, y0 + rowH * 0.42);
    ctx.fillStyle = 'rgba(232,243,255,0.92)';
    ctx.font = '600 28px "Inter", "Helvetica Neue", Arial, sans-serif';
    ctx.fillText(p.leftEn, 148, y0 + rowH * 0.74);

    // 右侧指示
    drawCrispArrow(ctx, W * 0.5 + 78, y0 + rowH * 0.5, 68, p.rightDir);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 66px "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
    ctx.fillText(p.rightZh, W * 0.5 + 134, y0 + rowH * 0.42);
    ctx.fillStyle = 'rgba(232,243,255,0.92)';
    ctx.font = '600 28px "Inter", "Helvetica Neue", Arial, sans-serif';
    ctx.fillText(p.rightEn, W * 0.5 + 136, y0 + rowH * 0.74);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return markShared(optimizeStaticCanvasTexture(tex, { keepCanvas: false, anisotropy: 16 }));
}

/** 交通蓝指路牌面板材质（基于实例世界坐标哈希单 Draw Call 自动轮换 4 套真实柳州路牌） */
function getGantrySignPanelMat() {
  return getCached('mat_anime_gantry_sign_v1', () => {
    const mapTex = createGantrySignAtlasTexture();
    const mat = new THREE.MeshStandardMaterial({
      color: mapTex ? 0xffffff : 0x1858b4,
      map: mapTex,
      emissive: mapTex ? 0xffffff : 0x1858b4,
      emissiveMap: mapTex,
      emissiveIntensity: 0.08,
      roughness: 0.38,
      metalness: 0.08,
    });
    mat.customProgramCacheKey = () => 'lz_anime_gantry_panel_v2';
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
        float gantryRow = 0.0;
        #ifdef USE_INSTANCING
          gantryRow = floor(fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453) * 4.0);
        #endif
        #ifdef USE_MAP
          vMapUv.y = vMapUv.y * 0.25 + (3.0 - mod(gantryRow, 4.0)) * 0.25;
        #endif
        #ifdef USE_EMISSIVEMAP
          vEmissiveMapUv.y = vEmissiveMapUv.y * 0.25 + (3.0 - mod(gantryRow, 4.0)) * 0.25;
        #endif
        `
      );
    };
    trackedGantryMats.push(mat);
    return markShared(mat);
  });
}

let busLightboxApiRef = null;

function drawBusLightboxDefault(ctx, W = 512, H = 768) {
  // 柔和奶白灯箱底色
  ctx.fillStyle = '#f8f6f0';
  ctx.fillRect(0, 0, W, H);

  // 顶部交通蓝站名条
  ctx.fillStyle = '#1858b4';
  ctx.fillRect(0, 0, W, 152);

  // 左侧白圆公交标志（纯几何矢量）
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(64, 76, 32, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1858b4';
  ctx.fillRect(46, 56, 36, 26);
  ctx.fillRect(50, 86, 10, 10);
  ctx.fillRect(68, 86, 10, 10);

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = '700 54px "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
  ctx.fillText('东门站', 114, 64);
  ctx.fillStyle = 'rgba(232,244,255,0.92)';
  ctx.font = '600 24px "Inter", Arial, sans-serif';
  ctx.fillText('DONGMEN STATION', 116, 114);

  // 3 条真实柳州公交线路牌条
  const routes = [
    { badge: '快1', color: '#d93c36', stops: '火车站 - 五星街 - 东门 - 窑埠 - 万象城' },
    { badge: '19路', color: '#1858b4', stops: '风情港 - 滨江东路 - 东门 - 龙潭公园' },
    { badge: '环江', color: '#1d8a5c', stops: '百里柳江滨江环线 · 06:30 - 22:30' },
  ];
  for (let i = 0; i < routes.length; i++) {
    const r = routes[i];
    const ry = 196 + i * 164;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(28, ry, W - 56, 136);
    ctx.strokeStyle = '#d8e0ea';
    ctx.lineWidth = 4;
    ctx.strokeRect(28, ry, W - 56, 136);

    ctx.fillStyle = r.color;
    ctx.fillRect(44, ry + 20, 108, 48);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.font = '700 32px "PingFang SC", sans-serif';
    ctx.fillText(r.badge, 98, ry + 44);

    ctx.fillStyle = '#253244';
    ctx.textAlign = 'left';
    ctx.font = '600 24px "PingFang SC", sans-serif';
    ctx.fillText(r.stops, 44, ry + 102);
  }

  // 底部暖色公益标语条
  ctx.fillStyle = '#eef3f9';
  ctx.fillRect(28, H - 68, W - 56, 44);
  ctx.fillStyle = '#3b5678';
  ctx.textAlign = 'center';
  ctx.font = '600 22px "PingFang SC", sans-serif';
  ctx.fillText('柳州公交 · 绿色出行 · 百里柳江', W * 0.5, H - 46);
}

function createBusLightboxTexture() {
  if (typeof document === 'undefined') return null;
  const W = 512;
  const H = 768;
  const dims = getScaledTextureDims(W, H);
  const canvas = document.createElement('canvas');
  canvas.width = dims.width;
  canvas.height = dims.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const paintDefault = (c2) => {
    c2.save();
    if (dims.scaleX !== 1 || dims.scaleY !== 1) c2.scale(dims.scaleX, dims.scaleY);
    drawBusLightboxDefault(c2, W, H);
    c2.restore();
  };
  paintDefault(ctx);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 12;
  tex.needsUpdate = true;
  // 公交站广告灯箱由 CityAdScreenManager 动态重绘，必须 keepCanvas: true！
  optimizeStaticCanvasTexture(tex, { keepCanvas: true, anisotropy: 12, generateMipmaps: false });

  busLightboxApiRef = {
    canvas,
    texture: tex,
    redrawDefault() {
      const c2 = canvas.getContext('2d');
      if (!c2) return false;
      paintDefault(c2);
      tex.needsUpdate = true;
      return true;
    },
  };

  return markShared(tex);
}

export function getBusShelterLightboxApi() {
  if (!busLightboxApiRef) {
    getBusLightboxMat();
  }
  return busLightboxApiRef;
}

function getBusLightboxMat() {
  return getCached('mat_anime_bus_lightbox_v1', () => {
    const mapTex = createBusLightboxTexture();
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: mapTex,
      emissive: 0xfff0d4,
      emissiveMap: mapTex,
      emissiveIntensity: 0.14,
      roughness: 0.32,
      metalness: 0.04,
    });
    trackedGantryMats.push(mat);
    return markShared(mat);
  });
}

function getBusShelterGlassMat() {
  return getCached('mat_anime_bus_glass_v1', () => {
    const mat = new THREE.MeshStandardMaterial({
      color: 0xaad4f5,
      roughness: 0.14,
      metalness: 0.12,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    mat.userData.isAnimeGlass = true;
    trackedGlassMats.push(mat);
    return markShared(mat);
  });
}

function getCatenaryCableMat() {
  return getCached('mat_anime_catenary_cable_v1', () =>
    markShared(
      new THREE.MeshStandardMaterial({
        color: 0x1c2333,
        roughness: 0.72,
        metalness: 0.16,
      })
    )
  );
}

/* ============================================================================
 * 2. 五大日漫市政骨骼几何原型构建
 * ============================================================================ */

/** 1A) 悬臂红绿灯立柱与行人信号头（obstacle = true, isThinBarrier = true） */
function buildTrafficLightPoleGeo() {
  return getCached('geo_anime_traffic_pole_v1', () => {
    const silver = 0xd3dae3;
    const collar = 0x525d6b;
    const housing = 0x262d38;
    const pedRed = 0xff4040;
    const pedGreen = 0x2be080;

    const parts = [
      // 底座法兰与保护套筒
      cylPart(0.24, 0.28, 0.14, 8, 0, 0.07, 0, collar, null, { aGlow: 0 }),
      cylPart(0.15, 0.19, 0.75, 8, 0, 0.50, 0, 0x9aa4b2, null, { aGlow: 0 }),
      // 6.2m 银灰锥形主杆
      cylPart(0.085, 0.135, 5.45, 8, 0, 3.48, 0, silver, null, { aGlow: 0 }),
      // 杆顶圆帽
      cylPart(0.095, 0.095, 0.08, 8, 0, 6.22, 0, collar, null, { aGlow: 0 }),
      // 侧面行人信号灯箱（y = 2.85m）
      boxPart(0.18, 0.56, 0.24, 0.17, 2.85, 0.04, housing, null, { aGlow: 0 }),
      cylPart(0.065, 0.065, 0.04, 8, 0.17, 2.98, 0.16, pedRed, [Math.PI / 2, 0, 0], { aGlow: 1.0 }),
      cylPart(0.065, 0.065, 0.04, 8, 0.17, 2.72, 0.16, pedGreen, [Math.PI / 2, 0, 0], { aGlow: 0.25 }),
    ];
    return mergeParts(parts, 'Anime_TrafficLightPole', [{ name: 'aGlow', defaultValue: 0 }]);
  });
}

/** 1B) 悬臂红绿灯 5.85m 横臂与三色水平灯箱（obstacle = false，净空 >= 5.2m） */
function buildTrafficLightArmGeo() {
  return getCached('geo_anime_traffic_arm_v1', () => {
    const silver = 0xd3dae3;
    const housing = 0x232a35;
    const visor = 0x1a1f28;
    const redLens = 0xff3b3b;
    const amberLens = 0xffb830;
    const greenLens = 0x26e88a;

    const parts = [
      // 4.2m 悬臂主横杆（沿 +Z 伸入车道上方 y = 5.85m）
      cylPart(0.058, 0.078, 4.20, 8, 0, 5.85, 2.10, silver, [Math.PI / 2, 0, 0], { aGlow: 0 }),
      // 斜撑加强筋（连接立柱 y=5.32m 到横臂 z=1.15m）
      cylPart(0.032, 0.036, 1.26, 6, 0, 5.58, 0.58, silver, [1.14, 0, 0], { aGlow: 0 }),
      // 水平三灯主箱体（位于悬臂中段 z = 2.85m，面向 +X/-X 来车双向清晰可见）
      boxPart(0.32, 0.44, 1.38, 0, 5.64, 2.95, housing, null, { aGlow: 0 }),
      // 顶部白细边反光背板
      boxPart(0.04, 0.50, 1.46, 0, 5.64, 2.95, 0xe8edf4, null, { aGlow: 0 }),
    ];

    // 双面三色灯芯与遮阳罩（+X 与 -X 两侧均可见，确保路口多视角清晰）
    const lamps = [
      { dz: 2.52, col: redLens, glow: 0.35 },
      { dz: 2.95, col: amberLens, glow: 0.18 },
      { dz: 3.38, col: greenLens, glow: 1.0 },
    ];
    for (const lm of lamps) {
      for (const sgn of [1, -1]) {
        parts.push(
          cylPart(0.125, 0.125, 0.04, 10, sgn * 0.165, 5.64, lm.dz, lm.col, [0, 0, Math.PI / 2], {
            aGlow: lm.glow,
          })
        );
        // 上檐遮阳帽
        parts.push(boxPart(0.16, 0.035, 0.26, sgn * 0.22, 5.78, lm.dz, visor, null, { aGlow: 0 }));
      }
    }

    return mergeParts(parts, 'Anime_TrafficLightArm', [{ name: 'aGlow', defaultValue: 0 }]);
  });
}

/** 2A) 交通蓝龙门悬臂指路牌立柱（obstacle = true, isThinBarrier = true） */
function buildRoadGantryPoleGeo() {
  return getCached('geo_anime_gantry_pole_v1', () => {
    const steel = 0xcfd6e0;
    const base = 0x4b5563;
    const parts = [
      // 底座法兰与防撞护套
      cylPart(0.32, 0.36, 0.18, 10, 0, 0.09, 0, base),
      cylPart(0.20, 0.24, 0.90, 10, 0, 0.62, 0, 0x9aa4b2),
      // 6.8m 银灰粗钢主立柱
      cylPart(0.13, 0.18, 5.85, 10, 0, 3.92, 0, steel),
      cylPart(0.15, 0.15, 0.10, 10, 0, 6.86, 0, base),
    ];
    return mergeParts(parts, 'Anime_RoadGantryPole');
  });
}

/** 2B) 交通蓝龙门双桁架悬臂结构（y >= 5.95m 净空，obstacle = false） */
function buildRoadGantryTrussGeo() {
  return getCached('geo_anime_gantry_truss_v1', () => {
    const steel = 0xc8d0dc;
    const bracket = 0x525d6b;
    const backPlate = 0x7b8796;
    const parts = [
      // 上下双悬臂横杆（沿 +Z 跨过机动车道 4.8m，净空底缘 y = 6.08m）
      cylPart(0.068, 0.082, 4.95, 8, 0, 6.66, 2.48, steel, [Math.PI / 2, 0, 0]),
      cylPart(0.068, 0.082, 4.95, 8, 0, 6.12, 2.48, steel, [Math.PI / 2, 0, 0]),
    ];
    // 桁架竖腹杆与斜腹杆
    for (let z = 0.6; z <= 4.6; z += 0.8) {
      parts.push(cylPart(0.026, 0.026, 0.56, 6, 0, 6.39, z, bracket));
      if (z + 0.8 <= 4.7) {
        parts.push(cylPart(0.022, 0.022, 0.96, 6, 0, 6.39, z + 0.4, steel, [0.96, 0, 0]));
      }
    }
    // 牌体金属薄框（4.6m × 1.65m，中心 z = 2.85m, y = 6.92m，底部净空 = 6.09m！）
    parts.push(boxPart(0.08, 1.69, 4.64, 0, 6.92, 2.85, backPlate));
    return mergeParts(parts, 'Anime_RoadGantryTruss');
  });
}

/** 2C) 交通蓝指路牌双面贴图面板（4.6m × 1.65m，面向 +X/-X 双方向来车，obstacle = false） */
function buildRoadGantryPanelGeo() {
  return getCached('geo_anime_gantry_panel_v1', () => {
    const front = new THREE.PlaneGeometry(4.56, 1.61);
    front.rotateY(Math.PI * 0.5);
    front.translate(0.055, 6.92, 2.85);
    const back = new THREE.PlaneGeometry(4.56, 1.61);
    back.rotateY(-Math.PI * 0.5);
    back.translate(-0.055, 6.92, 2.85);

    const g1 = front.toNonIndexed();
    const g2 = back.toNonIndexed();
    front.dispose();
    back.dispose();
    const merged = mergeGeometries([g1, g2], false);
    g1.dispose();
    g2.dispose();
    merged.name = 'Anime_RoadGantryPanel';
    merged.computeBoundingBox();
    merged.computeBoundingSphere();
    return markShared(merged);
  });
}

/** 3A) 柳州现代玻璃公交候车亭骨架 + 弧形银白顶棚 + 候车长凳（5.0m × 1.55m × 2.85m，obstacle = true, isThinBarrier = true） */
function buildBusShelterFrameGeo() {
  return getCached('geo_anime_bus_shelter_frame_v1', () => {
    const frame = 0x2c3645;
    const roofWhite = 0xeff3f8;
    const roofAccent = 0x1858b4;
    const benchWood = 0xc98b55;

    const parts = [
      // 3 根修长碳灰后立柱（位于 z = -0.62m 靠墙侧）
      boxPart(0.11, 2.74, 0.13, -2.30, 1.37, -0.62, frame),
      boxPart(0.11, 2.74, 0.13, 0.72, 1.37, -0.62, frame),
      boxPart(0.11, 2.74, 0.13, 2.30, 1.37, -0.62, frame),
      // 底座地脚板
      boxPart(0.24, 0.06, 0.24, -2.30, 0.03, -0.62, 0x485566),
      boxPart(0.24, 0.06, 0.24, 0.72, 0.03, -0.62, 0x485566),
      boxPart(0.24, 0.06, 0.24, 2.30, 0.03, -0.62, 0x485566),
      // 玻璃挡风背板上下横框
      boxPart(3.04, 0.07, 0.08, -0.79, 2.42, -0.62, frame),
      boxPart(3.04, 0.07, 0.08, -0.79, 0.28, -0.62, frame),
      // 右侧线路灯箱金属外框（宽 1.56m，x = 1.51m）
      boxPart(1.58, 2.18, 0.18, 1.51, 1.34, -0.58, frame),
      // 顶棚 3 根前挑悬臂梁
      boxPart(0.09, 0.09, 1.52, -2.30, 2.72, 0.06, frame),
      boxPart(0.09, 0.09, 1.52, 0.72, 2.72, 0.06, frame),
      boxPart(0.09, 0.09, 1.52, 2.30, 2.72, 0.06, frame),
      // 流线银白顶棚 + 交通蓝前檐饰条
      boxPart(5.16, 0.12, 1.62, 0, 2.80, 0.06, roofWhite, [-0.04, 0, 0]),
      boxPart(5.18, 0.07, 0.09, 0, 2.77, 0.86, roofAccent),
      // 暖木条候车长凳（y = 0.46m，z = -0.26m，不占前方通行道）
      boxPart(2.45, 0.055, 0.36, -0.82, 0.46, -0.26, benchWood),
      boxPart(0.07, 0.44, 0.07, -1.82, 0.22, -0.26, frame),
      boxPart(0.07, 0.44, 0.07, 0.18, 0.22, -0.26, frame),
    ];
    return mergeParts(parts, 'Anime_BusShelterFrame');
  });
}

/** 3B) 公交站牌夜间柔光灯箱面（双面贴图，obstacle = false） */
function buildBusShelterBoardGeo() {
  return getCached('geo_anime_bus_shelter_board_v1', () => {
    const front = new THREE.PlaneGeometry(1.36, 1.98);
    front.translate(1.51, 1.34, -0.48);
    const back = new THREE.PlaneGeometry(1.36, 1.98);
    back.rotateY(Math.PI);
    back.translate(1.51, 1.34, -0.68);
    const g1 = front.toNonIndexed();
    const g2 = back.toNonIndexed();
    front.dispose();
    back.dispose();
    const merged = mergeGeometries([g1, g2], false);
    g1.dispose();
    g2.dispose();
    merged.name = 'Anime_BusShelterBoard';
    merged.computeBoundingBox();
    merged.computeBoundingSphere();
    return markShared(merged);
  });
}

/** 3C) 公交亭透明浅蓝防风背板玻璃（isAnimeGlass = true, obstacle = false） */
function buildBusShelterGlassGeo() {
  return getCached('geo_anime_bus_shelter_glass_v1', () => {
    const g = new THREE.PlaneGeometry(2.90, 2.08);
    g.translate(-0.79, 1.35, -0.62);
    const nonIdx = g.toNonIndexed();
    g.dispose();
    nonIdx.name = 'Anime_BusShelterGlass';
    nonIdx.computeBoundingBox();
    nonIdx.computeBoundingSphere();
    return markShared(nonIdx);
  });
}

/** 4) 中国经典白蓝市政道路护栏（2.4m 模数，高 0.85m，沿 X 延伸，obstacle = true, isThinBarrier = true） */
function buildCurbGuardrailGeo() {
  return getCached('geo_anime_curb_guardrail_v1', () => {
    const pureWhite = 0xf4f7fb;
    const roadBlue = 0x1858b4;
    const darkFoot = 0x364150;

    const parts = [
      // 2 个紧贴地面的深灰钢铸墩脚
      boxPart(0.18, 0.11, 0.28, -1.08, 0.055, 0, darkFoot),
      boxPart(0.18, 0.11, 0.28, 1.08, 0.055, 0, darkFoot),
      // 两端白色主方管立柱
      boxPart(0.075, 0.78, 0.075, -1.08, 0.45, 0, pureWhite),
      boxPart(0.075, 0.78, 0.075, 1.08, 0.45, 0, pureWhite),
      // 底部与上部白色横梁
      boxPart(2.36, 0.055, 0.05, 0, 0.20, 0, pureWhite),
      boxPart(2.36, 0.055, 0.05, 0, 0.72, 0, pureWhite),
      // 标志性顶部中国交通蓝反光横栏（y = 0.82m）
      boxPart(2.38, 0.072, 0.062, 0, 0.82, 0, roadBlue),
      // 顶栏两端与中央 3 处洁白反光贴条
      boxPart(0.16, 0.052, 0.068, -0.78, 0.82, 0, pureWhite),
      boxPart(0.16, 0.052, 0.068, 0.0, 0.82, 0, pureWhite),
      boxPart(0.16, 0.052, 0.068, 0.78, 0.82, 0, pureWhite),
    ];
    // 7 根均匀洁白竖栏杆
    for (let i = -3; i <= 3; i++) {
      parts.push(boxPart(0.036, 0.50, 0.032, i * 0.28, 0.46, 0, pureWhite));
    }
    return mergeParts(parts, 'Anime_CurbGuardrail');
  });
}

/** 5) 新海诚风洁净浅灰水泥电线杆（高 8.8m，双镀锌横担沿 X 轴 y=7.70/8.45m，6 颗白瓷绝缘子 ±0.95/0m，obstacle=true, isThinBarrier=true） */
function buildAnimePoleGeo() {
  return getCached('geo_anime_utility_pole_v1', () => {
    const cleanConcrete = 0xcfd4dc;
    const baseBand = 0xb4bcc8;
    const galvSteel = 0x8d99a8;
    const ceramicWhite = 0xfafcff;
    const boxGrey = 0xdbe1e9;
    const boxDoor = 0x9aa6b5;
    const cableDark = 0x1c2333;

    const parts = [
      // 底部微深防潮水泥基座环
      cylPart(0.175, 0.195, 0.90, 8, 0, 0.45, 0, baseBand),
      // 8.8m 洁净浅暖灰锥形水泥杆体
      cylPart(0.10, 0.175, 7.90, 8, 0, 4.85, 0, cleanConcrete),
      cylPart(0.105, 0.105, 0.08, 8, 0, 8.82, 0, galvSteel),
      // 杆身中段清爽浅灰配电表箱（y = 4.2m）+ 黑色垂直穿管
      boxPart(0.32, 0.46, 0.22, 0, 4.20, 0.20, boxGrey),
      boxPart(0.26, 0.36, 0.03, 0, 4.20, 0.31, boxDoor),
      cylPart(0.022, 0.022, 2.75, 5, 0.08, 5.65, 0.14, cableDark),
      // 下层通信挂耳（y = 6.95m）
      boxPart(0.46, 0.06, 0.06, 0, 6.95, 0.13, galvSteel),
    ];

    // 双层镀锌角钢横担（y = 7.70m 与 8.45m）+ 斜拉撑 + 6 颗洁白陶瓷针式绝缘子
    for (const armY of [7.70, 8.45]) {
      parts.push(boxPart(2.20, 0.075, 0.075, 0, armY, 0, galvSteel));
      // 两侧 V 型扁钢斜撑
      parts.push(boxPart(0.68, 0.032, 0.032, -0.38, armY - 0.22, 0, galvSteel, [0, 0, 0.62]));
      parts.push(boxPart(0.68, 0.032, 0.032, 0.38, armY - 0.22, 0, galvSteel, [0, 0, -0.62]));
      // 3 颗白瓷绝缘子（±0.95m, 0m）
      for (const ix of [-0.95, 0.0, 0.95]) {
        parts.push(cylPart(0.042, 0.056, 0.13, 7, ix, armY + 0.095, 0, ceramicWhite));
        parts.push(cylPart(0.022, 0.026, 0.05, 6, ix, armY + 0.17, 0, galvSteel));
      }
    }

    return mergeParts(parts, 'Anime_UtilityPole');
  });
}

/**
 * 为当前区块构建单张合批高空悬链线黑电线几何（1 Draw Call，obstacle = false，skipAnimeOutline = true）：
 * - 每对相邻电杆连接 4 根上层高压线（y=+8.60m / +7.85m, x=±0.95m）+ 1 根下层通信粗线（y=+6.95m），
 * - 跨街斜向喂线挂于上横担（最低垂点 >= 6.8m 净空，100% 车辆畅行）。
 */
export function buildChunkCatenaryCablesGeometry(polePairs) {
  if (!Array.isArray(polePairs) || polePairs.length === 0) return null;
  const tubes = [];

  const addSpan = (ax, ay, az, bx, by, bz, sag, radius) => {
    const dist = Math.hypot(bx - ax, by - ay, bz - az);
    if (!Number.isFinite(dist) || dist < 3.0 || dist > 56.0) return;
    const p0 = new THREE.Vector3(ax, ay, az);
    const p1 = new THREE.Vector3(bx, by, bz);
    const mid = new THREE.Vector3((ax + bx) * 0.5, (ay + by) * 0.5 - sag, (az + bz) * 0.5);
    const curve = new THREE.QuadraticBezierCurve3(p0, mid, p1);
    const segs = dist > 26 ? 10 : 8;
    const tube = new THREE.TubeGeometry(curve, segs, radius, 4, false);
    const nonIdx = tube.index ? tube.toNonIndexed() : tube;
    if (nonIdx !== tube) tube.dispose();
    for (const key of Object.keys(nonIdx.attributes)) {
      if (key !== 'position' && key !== 'normal') nonIdx.deleteAttribute(key);
    }
    tubes.push(nonIdx);
  };

  for (let i = 0; i < polePairs.length; i++) {
    const pair = polePairs[i];
    if (!pair) continue;
    const dist = Math.hypot(pair.bx - pair.ax, pair.bz - pair.az);
    const sagScale = THREE.MathUtils.clamp(dist / 28.0, 0.72, 1.35);

    if (pair.isCrossStreet) {
      // 跨街主干喂线：挂在最高横担 y = +8.60m，保证路中最低点 >= 7.6m
      for (const xOff of [-0.95, 0.95]) {
        addSpan(
          pair.ax + pair.aCrossX * xOff,
          pair.ay + 8.60,
          pair.az + pair.aCrossZ * xOff,
          pair.bx + pair.bCrossX * -xOff,
          pair.by + 8.60,
          pair.bz + pair.bCrossZ * -xOff,
          0.52 * sagScale,
          0.016
        );
      }
      continue;
    }

    // 同侧沿街 4 根高压线（上/下横担 ±0.95m）
    for (const hOff of [8.60, 7.85]) {
      for (const xOff of [-0.95, 0.95]) {
        addSpan(
          pair.ax + pair.aCrossX * xOff,
          pair.ay + hOff,
          pair.az + pair.aCrossZ * xOff,
          pair.bx + pair.bCrossX * xOff,
          pair.by + hOff,
          pair.bz + pair.bCrossZ * xOff,
          0.42 * sagScale,
          0.015
        );
      }
    }
    // 1 根下层通信束缆（y = +6.95m，弧垂 0.50m => 净空 >= 6.45m）
    addSpan(
      pair.ax,
      pair.ay + 6.95,
      pair.az,
      pair.bx,
      pair.by + 6.95,
      pair.bz,
      0.50 * sagScale,
      0.020
    );
  }

  if (tubes.length === 0) return null;
  const merged = mergeGeometries(tubes, false);
  for (let i = 0; i < tubes.length; i++) tubes[i].dispose();
  if (!merged) return null;
  merged.name = 'Anime_ChunkCatenaryCables';
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

/* ============================================================================
 * 3. 全城行道树 Alpha-Cutout 日漫叶簇卡面彻底升级（新海诚 / 绝区零 / 吉卜力通透树冠）
 *    - 512×512 程序化 Canvas 2D 阔叶/洋紫荆花簇透明镂空贴图（安全 Node 降级）
 *    - 24–26 片柔和弧面叶簇卡（每片 2×2 细分弧面 = 8 三角面 => 每棵树 ~192–208 三角面）
 *    - 球形穹顶法线 + 顶暖底阴顶点色 + GPU 顶点微风摇曳 + 纯白模 clay 模式平滑切换
 * ============================================================================ */

function makeSeededRng(seed0) {
  let s = seed0 >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** 绘画 1 片干净通透的吉卜力/新海诚风格尖卵形叶片 */
function drawAnimeLeaf(ctx, x, y, len, wid, angle, fillStyle, highlightStyle = null) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillStyle = fillStyle;
  ctx.beginPath();
  ctx.moveTo(0, -len * 0.52);
  ctx.bezierCurveTo(wid * 0.62, -len * 0.24, wid * 0.56, len * 0.28, 0, len * 0.52);
  ctx.bezierCurveTo(-wid * 0.56, len * 0.28, -wid * 0.62, -len * 0.24, 0, -len * 0.52);
  ctx.closePath();
  ctx.fill();

  if (highlightStyle) {
    ctx.strokeStyle = highlightStyle;
    ctx.lineWidth = Math.max(1.5, wid * 0.08);
    ctx.beginPath();
    ctx.moveTo(0, -len * 0.34);
    ctx.lineTo(0, len * 0.34);
    ctx.stroke();
  }
  ctx.restore();
}

/** 绘画 1 朵 5 瓣柳州洋紫荆花（柔和粉白/洋红花心，0 系统 Emoji） */
function drawBauhiniaFlower(ctx, x, y, r, rot, petalCol, innerCol, coreCol) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  for (let p = 0; p < 5; p++) {
    ctx.save();
    ctx.rotate((p * Math.PI * 2) / 5);
    ctx.fillStyle = p === 0 ? innerCol : petalCol;
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.08);
    ctx.bezierCurveTo(r * 0.34, -r * 0.36, r * 0.30, -r * 0.96, 0, -r);
    ctx.bezierCurveTo(-r * 0.30, -r * 0.96, -r * 0.34, -r * 0.36, 0, -r * 0.08);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = coreCol;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.17, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * 生成 512×512 阔叶/香樟/榕树/黄金风铃木通用日漫镂空叶簇贴图：
 * - 明亮中性青白水粉基调（#ffffff -> #dce8d6 -> #9db5a0），叠加树种顶点色/实例色后发色纯净不发脏；
 * - 外轮廓呈清晰叶片锯齿与透天负空间（绝无圆球/实心贴片感）。
 */
export function getAnimeBroadleafTexture() {
  return getCached('tex_anime_broadleaf_cutout_512_v1', () => {
    const S = 512;
    const surf = createScaledCanvas2D(S, S);
    if (!surf) return null;
    const { canvas, ctx } = surf;

    ctx.clearRect(0, 0, S, S);
    const rng = makeSeededRng(20261204);

    // 6 组向外舒展的空气感子叶丛，四周留足不规则透天空隙
    const subClusters = [
      { cx: 256, cy: 258, r: 96, count: 16 },
      { cx: 168, cy: 214, r: 86, count: 14 },
      { cx: 344, cy: 210, r: 84, count: 14 },
      { cx: 184, cy: 330, r: 82, count: 12 },
      { cx: 332, cy: 326, r: 80, count: 12 },
      { cx: 256, cy: 144, r: 78, count: 12 },
    ];

    // Layer 1: 底层深冷影叶簇（塑造层次体积）
    for (const sc of subClusters) {
      for (let i = 0; i < sc.count; i++) {
        const ang = (i / sc.count) * Math.PI * 2 + (rng() - 0.5) * 0.45;
        const dist = (0.28 + rng() * 0.72) * sc.r;
        const lx = sc.cx + Math.cos(ang) * dist;
        const ly = sc.cy + Math.sin(ang) * dist;
        const len = 54 + rng() * 32;
        const wid = 26 + rng() * 14;
        drawAnimeLeaf(ctx, lx, ly, len, wid, ang + Math.PI * 0.5 + (rng() - 0.5) * 0.4, '#9ab29d');
      }
    }

    // Layer 2: 中层柔和手绘叶簇
    for (const sc of subClusters) {
      for (let i = 0; i < sc.count; i++) {
        const ang = (i / sc.count) * Math.PI * 2 + 0.25 + (rng() - 0.5) * 0.5;
        const dist = (0.16 + rng() * 0.78) * sc.r;
        const lx = sc.cx + Math.cos(ang) * dist;
        const ly = sc.cy + Math.sin(ang) * dist;
        const len = 48 + rng() * 28;
        const wid = 23 + rng() * 13;
        const shade = rng() > 0.45 ? '#dcead6' : '#c6dbc2';
        drawAnimeLeaf(ctx, lx, ly, len, wid, ang + Math.PI * 0.5 + (rng() - 0.5) * 0.35, shade, 'rgba(255,255,248,0.28)');
      }
    }

    // Layer 3: 上缘与外梢向阳亮叶（赋予新海诚透光高光点缀）
    for (const sc of subClusters) {
      const topCount = Math.ceil(sc.count * 0.55);
      for (let i = 0; i < topCount; i++) {
        const ang = -Math.PI * 0.92 + (i / topCount) * Math.PI * 1.15 + (rng() - 0.5) * 0.35;
        const dist = (0.25 + rng() * 0.72) * sc.r;
        const lx = sc.cx + Math.cos(ang) * dist;
        const ly = sc.cy + Math.sin(ang) * dist - 8;
        const len = 42 + rng() * 24;
        const wid = 20 + rng() * 11;
        drawAnimeLeaf(ctx, lx, ly, len, wid, ang + Math.PI * 0.5, '#f8fff2', 'rgba(255,255,255,0.45)');
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.needsUpdate = true;
    return markShared(optimizeStaticCanvasTexture(tex, { keepCanvas: false, anisotropy: 8 }));
  });
}

/**
 * 生成 512×512 柳州春季洋紫荆花簇镂空贴图（5 瓣粉白花簇 + 轻盈春叶 + 透天负空间，0 系统 Emoji）
 */
export function getAnimeBauhiniaTexture() {
  return getCached('tex_anime_bauhinia_cutout_512_v1', () => {
    const S = 512;
    const surf = createScaledCanvas2D(S, S);
    if (!surf) return null;
    const { canvas, ctx } = surf;

    ctx.clearRect(0, 0, S, S);
    const rng = makeSeededRng(4202604);

    // Layer 1: 稀疏清爽嫩青紫荆衬叶（藏在花团后方形成春意对比）
    const leafAnchors = [
      [182, 224], [326, 228], [252, 332], [198, 318], [312, 316],
      [256, 168], [154, 276], [356, 274], [228, 256], [286, 252],
    ];
    for (const [lx, ly] of leafAnchors) {
      for (let k = 0; k < 3; k++) {
        const ang = rng() * Math.PI * 2;
        const ox = lx + Math.cos(ang) * (16 + rng() * 34);
        const oy = ly + Math.sin(ang) * (16 + rng() * 34);
        drawAnimeLeaf(ctx, ox, oy, 46 + rng() * 20, 28 + rng() * 12, ang, rng() > 0.5 ? '#b4d8aa' : '#94be92');
      }
    }

    // Layer 2: 38 朵轻盈舒展的 5 瓣洋紫荆花团（外圈自然镂空透天）
    const blossomZones = [
      { cx: 256, cy: 256, r: 94, count: 10 },
      { cx: 170, cy: 214, r: 78, count: 7 },
      { cx: 342, cy: 214, r: 78, count: 7 },
      { cx: 194, cy: 330, r: 74, count: 6 },
      { cx: 320, cy: 326, r: 74, count: 6 },
      { cx: 256, cy: 148, r: 72, count: 6 },
    ];
    const outerPinks = ['#ffd2e8', '#ffe4f2', '#f9bad9', '#fff4f9'];
    const innerPinks = ['#f48ec2', '#faaad2', '#eb7db6'];
    for (const bz of blossomZones) {
      for (let i = 0; i < bz.count; i++) {
        const ang = (i / bz.count) * Math.PI * 2 + (rng() - 0.5) * 0.55;
        const dist = (0.14 + rng() * 0.84) * bz.r;
        const fx = bz.cx + Math.cos(ang) * dist;
        const fy = bz.cy + Math.sin(ang) * dist;
        const rad = 28 + rng() * 22;
        const pCol = outerPinks[Math.floor(rng() * outerPinks.length)];
        const iCol = innerPinks[Math.floor(rng() * innerPinks.length)];
        drawBauhiniaFlower(ctx, fx, fy, rad, rng() * Math.PI * 2, pCol, iCol, '#ffe28a');
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.needsUpdate = true;
    return markShared(optimizeStaticCanvasTexture(tex, { keepCanvas: false, anisotropy: 8 }));
  });
}

/** 4 叉分枝 + 次级细枝自然树干（主干微弯，枝桠从镂空日漫叶丛中自然若隐若现） */
function buildForkingAnimeTrunkGeo() {
  return getCached('geo_anime_forking_tree_trunk_v2', () => {
    const parts = [];
    const cTop = new THREE.Color(0x6e5948);
    const cBot = new THREE.Color(0x4b3b30);
    const cTmp = new THREE.Color();

    const addLimb = (rt, rb, h, segs, pos, rot) => {
      const g = new THREE.CylinderGeometry(rt, rb, h, segs);
      const nonIdx = g.index ? g.toNonIndexed() : g.clone();
      g.dispose();
      _tmpPos.set(pos[0], pos[1], pos[2]);
      _tmpEuler.set(rot[0], rot[1], rot[2], 'XYZ');
      _tmpQuat.setFromEuler(_tmpEuler);
      _tmpScale.set(1, 1, 1);
      _tmpMat4.compose(_tmpPos, _tmpQuat, _tmpScale);
      nonIdx.applyMatrix4(_tmpMat4);

      const pAttr = nonIdx.attributes.position;
      const colArr = new Float32Array(pAttr.count * 3);
      for (let i = 0; i < pAttr.count; i++) {
        const yT = THREE.MathUtils.clamp(pAttr.getY(i) / 4.8, 0, 1);
        cTmp.copy(cBot).lerp(cTop, yT);
        colArr[i * 3] = cTmp.r;
        colArr[i * 3 + 1] = cTmp.g;
        colArr[i * 3 + 2] = cTmp.b;
      }
      nonIdx.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
      for (const k of Object.keys(nonIdx.attributes)) {
        if (k !== 'position' && k !== 'normal' && k !== 'uv' && k !== 'color') nonIdx.deleteAttribute(k);
      }
      parts.push(nonIdx);
    };

    // 根部微膨基座 + 微倾修长主干
    addLimb(0.24, 0.36, 0.72, 7, [0, 0.36, 0], [0, 0, 0]);
    addLimb(0.15, 0.24, 2.38, 7, [0.04, 1.82, -0.02], [0.03, 0, -0.045]);

    // 4 根舒展上叉主枝干，伸入镂空日漫树冠内部
    const boughs = [
      { rt: 0.055, rb: 0.13, h: 2.15, pos: [0.64, 3.45, 0.42], rot: [0.42, 0.38, -0.60] },
      { rt: 0.052, rb: 0.125, h: 2.20, pos: [-0.66, 3.52, 0.28], rot: [0.28, -0.32, 0.62] },
      { rt: 0.052, rb: 0.12, h: 2.08, pos: [0.20, 3.48, -0.68], rot: [-0.58, 0.18, -0.22] },
      { rt: 0.048, rb: 0.105, h: 1.85, pos: [-0.28, 3.82, -0.36], rot: [-0.34, 0.12, 0.34] },
      // 4 根次级纤细枝梢，透过叶丛呈现真实树冠骨架
      { rt: 0.026, rb: 0.055, h: 1.25, pos: [1.34, 4.28, 0.88], rot: [0.50, 0.2, -0.78] },
      { rt: 0.026, rb: 0.052, h: 1.25, pos: [-1.36, 4.34, 0.62], rot: [0.35, -0.2, 0.78] },
      { rt: 0.024, rb: 0.050, h: 1.20, pos: [0.46, 4.30, -1.32], rot: [-0.72, 0.1, -0.25] },
      { rt: 0.024, rb: 0.048, h: 1.15, pos: [-0.55, 4.65, -0.78], rot: [-0.45, 0.1, 0.48] },
    ];
    for (const b of boughs) {
      addLimb(b.rt, b.rb, b.h, 5, b.pos, b.rot);
    }

    const merged = mergeGeometries(parts, false);
    for (let i = 0; i < parts.length; i++) parts[i].dispose();
    merged.name = 'Anime_ForkingTreeTrunk';
    merged.computeBoundingBox();
    merged.computeBoundingSphere();
    return markShared(merged);
  });
}

/**
 * 构建 1 张柔和穹弧 2×2 细分叶簇卡面（4 四边形 = 8 三角面，自带完整 [0..1] UV 与微拱弧度，
 * 从任意俯仰/侧面视角均饱满自然，绝不出现纸片穿帮）
 */
function createCurvedFoliageCard(w, h, curveDepth = 0.24) {
  const g = new THREE.PlaneGeometry(w, h, 2, 2);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const nx = pos.getX(i) / (w * 0.5 || 1);
    const ny = pos.getY(i) / (h * 0.5 || 1);
    // 中心向前轻拱，四角轻弯回卷，形成丰盈立体的叶丛小穹面
    const bend = -(nx * nx * 0.65 + ny * ny * 0.55) * curveDepth;
    pos.setZ(i, bend);
  }
  const nonIdx = g.toNonIndexed();
  g.dispose();
  return nonIdx;
}

/**
 * 通用柔和弧面 Alpha-Cutout 日漫叶簇树冠/灌木构建器（供行道树与滨江公园共用）：
 * - 每片卡面按 `cardSpecs` 排布为多层次交错叶丛（每棵树 24–26 片 ≈ 192–208 三角面）；
 * - 所有顶点法线重写为从树冠中心 `(0, domeCenterY, 0)` 向外发射的球形穹顶法线，消除卡面硬折缝；
 * - 写入顶暖向阳 -> 中调翠绿 -> 底阴冷调的三阶顶点色。
 */
export function buildCutoutAnimeFoliageClusterGeo(name, cardSpecs, domeCenterY, palette3, seedOffset = 0) {
  const cTop = new THREE.Color(palette3[0]);
  const cMid = new THREE.Color(palette3[1]);
  const cBot = new THREE.Color(palette3[2]);
  const cTmp = new THREE.Color();

  let minY = Infinity;
  let maxY = -Infinity;
  const parts = [];
  const dirVec = new THREE.Vector3();
  const upVec = new THREE.Vector3(0, 1, 0);
  const lookMat = new THREE.Matrix4();
  const originZero = new THREE.Vector3(0, 0, 0);
  const rollQuat = new THREE.Quaternion();
  const pitchQuat = new THREE.Quaternion();
  const xAxis = new THREE.Vector3(1, 0, 0);
  const zAxis = new THREE.Vector3(0, 0, 1);

  for (let i = 0; i < cardSpecs.length; i++) {
    const [cx, cy, cz, w, h, tiltPitch, rollAng, curveDepth = 0.24] = cardSpecs[i];
    const card = createCurvedFoliageCard(w, h, curveDepth);

    // 默认面向树冠外侧（由树冠中心指向卡面中心）+ 艺术倾角与随机面内旋角
    dirVec.set(cx, (cy - domeCenterY) * 0.65, cz);
    if (dirVec.lengthSq() < 1e-4) dirVec.set(Math.sin(i * 2.4 + seedOffset), 0.35, Math.cos(i * 2.4 + seedOffset));
    dirVec.normalize();

    lookMat.lookAt(dirVec, originZero, upVec);
    _tmpQuat.setFromRotationMatrix(lookMat);
    pitchQuat.setFromAxisAngle(xAxis, tiltPitch || 0);
    rollQuat.setFromAxisAngle(zAxis, rollAng || 0);
    _tmpQuat.multiply(pitchQuat).multiply(rollQuat);

    _tmpPos.set(cx, cy, cz);
    _tmpScale.set(1, 1, 1);
    _tmpMat4.compose(_tmpPos, _tmpQuat, _tmpScale);
    card.applyMatrix4(_tmpMat4);

    const pAttr = card.attributes.position;
    for (let v = 0; v < pAttr.count; v++) {
      const vy = pAttr.getY(v);
      if (vy < minY) minY = vy;
      if (vy > maxY) maxY = vy;
    }

    for (const k of Object.keys(card.attributes)) {
      if (k !== 'position' && k !== 'normal' && k !== 'uv') card.deleteAttribute(k);
    }
    parts.push(card);
  }

  const merged = mergeGeometries(parts, false);
  for (let i = 0; i < parts.length; i++) parts[i].dispose();

  // 统一球形穹顶法线 + 顶暖底阴赛璐璐三阶受光顶点色
  const pos = merged.attributes.position;
  const nrm = merged.attributes.normal;
  const colArr = new Float32Array(pos.count * 3);
  const domeN = new THREE.Vector3();
  const ySpan = Math.max(0.5, maxY - minY);

  for (let v = 0; v < pos.count; v++) {
    const px = pos.getX(v);
    const py = pos.getY(v);
    const pz = pos.getZ(v);

    // 85% 球形外法向 + 15% 柔和向天微抬，保证赛璐璐受光浑然一体无纸片黑边
    domeN.set(px, (py - domeCenterY) * 1.12 + 0.36, pz);
    if (domeN.lengthSq() < 1e-5) domeN.set(0, 1, 0);
    else domeN.normalize();
    nrm.setXYZ(v, domeN.x, domeN.y, domeN.z);

    const hT = THREE.MathUtils.clamp((py - minY) / ySpan, 0, 1);
    const sunT = THREE.MathUtils.clamp(domeN.y * 0.5 + 0.5, 0, 1);
    const nuance = Math.sin(px * 1.6 + pz * 1.8 + seedOffset) * 0.055;
    const t = THREE.MathUtils.clamp(hT * 0.62 + sunT * 0.38 + nuance, 0, 1);
    if (t >= 0.5) {
      cTmp.copy(cMid).lerp(cTop, (t - 0.5) * 2.0);
    } else {
      cTmp.copy(cBot).lerp(cMid, t * 2.0);
    }
    colArr[v * 3] = cTmp.r;
    colArr[v * 3 + 1] = cTmp.g;
    colArr[v * 3 + 2] = cTmp.b;
  }
  nrm.needsUpdate = true;
  merged.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
  merged.name = name;
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return markShared(merged);
}

/** 按树种尺度与冠型自动生成 25 片层次感空气树冠卡面排布（25 × 8 = 200 三角面） */
function generateTreeCardLayout({
  radiusX,
  radiusZ,
  baseY,
  topY,
  cardScale,
  seed,
}) {
  const rng = makeSeededRng(seed);
  const specs = [];
  const midY = (baseY + topY) * 0.5;
  const spanY = topY - baseY;

  // Tier 1: 下层舒展裙摆叶丛（9 片，略微斜向外下展）
  for (let i = 0; i < 9; i++) {
    const ang = (i / 9) * Math.PI * 2 + (rng() - 0.5) * 0.28;
    // 叶簇绕枝梢重叠。抬高内层俯仰，不再让外缘卡片悬空、俯瞰时漏出树干。
    const r = .566 + rng() * .176;
    const cx = Math.cos(ang) * radiusX * r;
    const cz = Math.sin(ang) * radiusZ * r;
    const cy = baseY + spanY * (0.177 + rng() * 0.194);
    const w = (2.47 + rng() * 0.59) * cardScale;
    const h = (1.92 + rng() * 0.47) * cardScale;
    specs.push([cx, cy, cz, w, h, -.116 + (rng() - 0.5) * .35, rng() * Math.PI * 2, 0.28 * cardScale]);
  }

  // Tier 2: 中层饱满主冠（9 片，交错仰角呈现立体枝叶层次）
  for (let i = 0; i < 9; i++) {
    const ang = ((i + 0.5) / 9) * Math.PI * 2 + (rng() - 0.5) * 0.30;
    const r = .472 + rng() * .244;
    const cx = Math.cos(ang) * radiusX * r;
    const cz = Math.sin(ang) * radiusZ * r;
    const cy = midY + spanY * (-0.06 + rng() * 0.24);
    const w = (2.15 + rng() * 0.55) * cardScale;
    const h = (1.80 + rng() * 0.45) * cardScale;
    specs.push([cx, cy, cz, w, h, -.316 + (rng() - 0.5) * .4, rng() * Math.PI * 2, 0.30 * cardScale]);
  }

  // Tier 3: 顶层向阳云冠（5 片，上扬承接新海诚晴空日光）
  for (let i = 0; i < 5; i++) {
    const ang = (i / 5) * Math.PI * 2 + 0.4 + (rng() - 0.5) * 0.35;
    const r = 0.18 + rng() * 0.32;
    const cx = Math.cos(ang) * radiusX * r;
    const cz = Math.sin(ang) * radiusZ * r;
    const cy = topY - spanY * (0.04 + rng() * 0.16);
    const w = (2.05 + rng() * 0.48) * cardScale;
    const h = (1.75 + rng() * 0.42) * cardScale;
    specs.push([cx, cy, cz, w, h, -.445 + (rng() - 0.5) * .37, rng() * Math.PI * 2, 0.26 * cardScale]);
  }

  // Tier 4: 内心 2 片横斜填充卡面（仰视树底时饱满通透、绝不空心露底）
  for (let i = 0; i < 2; i++) {
    const ang = i * Math.PI * 0.5 + 0.5;
    specs.push([
      Math.cos(ang) * 0.25 * radiusX,
      baseY + spanY * (0.38 + i * 0.18),
      Math.sin(ang) * 0.25 * radiusZ,
      2.86 * cardScale,
      2.51 * cardScale,
      i===0?-.87:.82,
      ang,
      0.22 * cardScale,
    ]);
  }

  return specs;
}

export function getAnimeTreeGeometries() {
  return getCached('anime_tree_geometries_cutout_v2', () => {
    const bauhiniaCards = generateTreeCardLayout({
      radiusX: 2.05,
      radiusZ: 2.00,
      baseY: 3.45,
      topY: 5.95,
      cardScale: 1.04,
      seed: 1107,
    });
    const greenCards = generateTreeCardLayout({
      radiusX: 2.15,
      radiusZ: 2.10,
      baseY: 3.55,
      topY: 6.20,
      cardScale: 1.08,
      seed: 2219,
    });
    const banyanCards = generateTreeCardLayout({
      radiusX: 2.75,
      radiusZ: 2.68,
      baseY: 3.30,
      topY: 5.95,
      cardScale: 1.24,
      seed: 3331,
    });
    const camphorCards = generateTreeCardLayout({
      radiusX: 1.98,
      radiusZ: 1.96,
      baseY: 3.70,
      topY: 6.65,
      cardScale: 1.05,
      seed: 4443,
    });
    const goldenCards = generateTreeCardLayout({
      radiusX: 2.05,
      radiusZ: 2.02,
      baseY: 3.50,
      topY: 6.15,
      cardScale: 1.03,
      seed: 5557,
    });

    return {
      treeTrunkGeo: buildForkingAnimeTrunkGeo(),
      treeBauhiniaCrownGeo: buildCutoutAnimeFoliageClusterGeo(
        'Anime_BauhiniaCutoutCrown',
        bauhiniaCards,
        4.45,
        [0xfff8fb, 0xffe4f0, 0xefc2db],
        0.7
      ),
      treeGreenCrownGeo: buildCutoutAnimeFoliageClusterGeo(
        'Anime_GreenCutoutCrown',
        greenCards,
        4.60,
        [0xb6e682, 0x6cb86e, 0x3e7e60],
        1.9
      ),
      treeBanyanCrownGeo: buildCutoutAnimeFoliageClusterGeo(
        'Anime_BanyanCutoutCrown',
        banyanCards,
        4.35,
        [0x98d26e, 0x4c9054, 0x2c6444],
        3.1
      ),
      treeCamphorCrownGeo: buildCutoutAnimeFoliageClusterGeo(
        'Anime_CamphorCutoutCrown',
        camphorCards,
        4.85,
        [0xa6de76, 0x5ca660, 0x387452],
        4.3
      ),
      treeGoldenCrownGeo: buildCutoutAnimeFoliageClusterGeo(
        'Anime_GoldenCutoutCrown',
        goldenCards,
        4.55,
        [0xfff27e, 0xf5c842, 0xd49226],
        5.5
      ),
    };
  });
}

/** 构建带 GPU 顶点微风摇曳 + Alpha-Cutout 镂空 + 白模 clay 切换的日漫树冠材质 */
function createAnimeFoliageCutoutMaterial(cacheKey, mapTex, { roughness = 0.84, tintHex = 0xffffff, windBaseY = 2.2 } = {}) {
  return getCached(cacheKey, () => {
    const mat = new THREE.MeshStandardMaterial({
      color: tintHex,
      map: mapTex,
      alphaTest: 0.44,
      side: THREE.DoubleSide,
      roughness,
      metalness: 0.0,
      vertexColors: true,
    });
    mat.customProgramCacheKey = () => `${cacheKey}_wind_clay_v1`;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uFoliageWindTime = sharedUniforms.uFoliageWindTime;
      shader.uniforms.uFoliageClay = sharedUniforms.uFoliageClay;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uFoliageWindTime;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vec2 windAnchor = modelMatrix[3].xz;
          #ifdef USE_INSTANCING
            windAnchor += instanceMatrix[3].xz;
          #endif
          float windPhase = dot(windAnchor, vec2(0.17, 0.23)) + position.y * 0.42;
          float swayMask = clamp((position.y - ${windBaseY.toFixed(2)}) * 0.22, 0.0, 1.0);
          float gustX = sin(uFoliageWindTime * 1.45 + windPhase) * 0.11 + cos(uFoliageWindTime * 2.35 + windPhase * 1.55 + position.x * 0.75) * 0.045;
          float gustZ = sin(uFoliageWindTime * 1.18 + windPhase * 0.88 + position.z * 0.65) * 0.085;
          transformed.x += gustX * swayMask;
          transformed.z += gustZ * swayMask;
          `
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uFoliageClay;')
        .replace(
          '#include <normal_fragment_begin>',
          `#include <normal_fragment_begin>
          // 保持球形穹顶外法向不被 DoubleSide 背面翻转压黑，确保整棵日漫树冠丝滑柔光包裹
          normal = normalize( vNormal );
          `
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.82, 0.81, 0.78), uFoliageClay);
          `
        );
    };
    return markShared(mat);
  });
}

function createAnimeTreeTrunkMaterial() {
  return getCached('mat_anime_tree_trunk_v2', () => {
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.90,
      metalness: 0.0,
    });
    mat.customProgramCacheKey = () => 'lz_anime_tree_trunk_clay_v2';
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uFoliageClay = sharedUniforms.uFoliageClay;
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uFoliageClay;')
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.74, 0.72, 0.68), uFoliageClay);
          `
        );
    };
    return markShared(mat);
  });
}

/**
 * 导出全城 Alpha-Cutout 日漫行道树与紫荆花树共享材质包（支持 GPU 微风摇曳 & clay 模式自动同步）
 * @param {object} [materials] - 可选 ClayToonMaterialLibrary，用于自动订阅 clay/toon 模式切换
 */
export function getAnimeTreeMaterials(materials = null) {
  if (materials && typeof materials === 'object') {
    if (materials.mode === 'clay') {
      sharedUniforms.uFoliageClay.value = 1.0;
    } else if (materials.mode === 'toon') {
      sharedUniforms.uFoliageClay.value = 0.0;
    }
    if (typeof materials.onModeChange === 'function' && !subscribedModeMaterials.has(materials)) {
      subscribedModeMaterials.add(materials);
      materials.onModeChange((mode) => {
        sharedUniforms.uFoliageClay.value = mode === 'clay' ? 1.0 : 0.0;
      });
    }
  }

  return getCached('anime_tree_materials_cutout_bundle_v1', () => {
    const broadleafTex = getAnimeBroadleafTexture();
    const bauhiniaTex = getAnimeBauhiniaTexture();
    return {
      treeTrunkMat: createAnimeTreeTrunkMaterial(),
      treeGreenCrownMat: createAnimeFoliageCutoutMaterial('mat_anime_crown_green_v1', broadleafTex),
      treeBauhiniaCrownMat: createAnimeFoliageCutoutMaterial('mat_anime_crown_bauhinia_v1', bauhiniaTex, { roughness: 0.80 }),
      treeCamphorCrownMat: createAnimeFoliageCutoutMaterial('mat_anime_crown_camphor_v1', broadleafTex),
      treeBanyanCrownMat: createAnimeFoliageCutoutMaterial('mat_anime_crown_banyan_v1', broadleafTex),
      treeGoldenCrownMat: createAnimeFoliageCutoutMaterial('mat_anime_crown_golden_v1', broadleafTex, { roughness: 0.80 }),
    };
  });
}

/** 驱动全城 Alpha-Cutout 日漫叶簇微风摇曳 */
export function updateAnimeFoliageWind(elapsed) {
  sharedUniforms.uFoliageWindTime.value = Number.isFinite(elapsed) ? elapsed : 0;
}

/* ============================================================================
 * 4. 导出公共 API：原型包 + 昼夜 / 白模模式联动
 * ============================================================================ */

export function getAnimeCityFurniturePrototypes() {
  return getCached('anime_city_furniture_prototypes_v1', () => ({
    trafficLightPole: {
      name: 'Anime_TrafficLightPoles',
      geo: buildTrafficLightPoleGeo(),
      mat: getSignalGlowMat(),
      obstacle: true,
      isThinBarrier: true,
      castShadow: true,
      receiveShadow: true,
    },
    trafficLightArm: {
      name: 'Anime_TrafficLightArms',
      geo: buildTrafficLightArmGeo(),
      mat: getSignalGlowMat(),
      obstacle: false,
      isThinBarrier: false,
      castShadow: false,
      receiveShadow: false,
    },
    roadGantryPole: {
      name: 'Anime_RoadGantryPoles',
      geo: buildRoadGantryPoleGeo(),
      mat: getCleanAnimeMetalMat(),
      obstacle: true,
      isThinBarrier: true,
      castShadow: true,
      receiveShadow: true,
    },
    roadGantryTruss: {
      name: 'Anime_RoadGantryTrusses',
      geo: buildRoadGantryTrussGeo(),
      mat: getCleanAnimeMetalMat(),
      obstacle: false,
      isThinBarrier: false,
      castShadow: false,
      receiveShadow: true,
    },
    roadGantryPanel: {
      name: 'Anime_RoadGantryPanels',
      geo: buildRoadGantryPanelGeo(),
      mat: getGantrySignPanelMat(),
      obstacle: false,
      isThinBarrier: false,
      castShadow: false,
      receiveShadow: false,
      skipAnimeOutline: true,
      usePanelIdxAttr: true,
    },
    busShelterFrame: {
      name: 'Anime_BusShelterFrames',
      geo: buildBusShelterFrameGeo(),
      mat: getCleanAnimeMetalMat(),
      obstacle: true,
      isThinBarrier: true,
      castShadow: true,
      receiveShadow: true,
    },
    busShelterBoard: {
      name: 'Anime_BusShelterBoards',
      geo: buildBusShelterBoardGeo(),
      mat: getBusLightboxMat(),
      obstacle: false,
      isThinBarrier: false,
      castShadow: false,
      receiveShadow: false,
      skipAnimeOutline: true,
    },
    busShelterGlass: {
      name: 'Anime_BusShelterGlass',
      geo: buildBusShelterGlassGeo(),
      mat: getBusShelterGlassMat(),
      obstacle: false,
      isThinBarrier: false,
      castShadow: false,
      receiveShadow: false,
      skipAnimeOutline: true,
    },
    curbGuardrail: {
      name: 'Anime_CurbGuardrails',
      geo: buildCurbGuardrailGeo(),
      mat: getCleanAnimeMetalMat(),
      obstacle: true,
      isThinBarrier: true,
      castShadow: false,
      receiveShadow: true,
    },
    animePole: {
      name: 'Anime_UtilityPoles',
      geo: buildAnimePoleGeo(),
      mat: getCleanAnimeConcreteMat(),
      obstacle: true,
      isThinBarrier: true,
      castShadow: true,
      receiveShadow: true,
    },
    catenaryCableMat: getCatenaryCableMat(),
  }));
}

export function setAnimeFurnitureTimeOfDay(tod) {
  let glow = 0.08;
  if (typeof tod === 'number' && Number.isFinite(tod)) {
    glow = THREE.MathUtils.clamp(tod, 0, 1.35);
  } else if (tod === 'night') {
    glow = 1.0;
  } else if (tod === 'sunset' || tod === 'dusk') {
    glow = 0.58;
  } else {
    glow = 0.08;
  }
  sharedUniforms.uNightGlow.value = glow;

  const pbr = sharedUniforms.uPbrMix.value;
  for (let i = 0; i < trackedGantryMats.length; i++) {
    const m = trackedGantryMats[i];
    if (m) {
      m.emissiveIntensity = (0.08 + glow * 0.62) * pbr;
    }
  }
}

export function setAnimeFurniturePbrMix(mix) {
  const m = THREE.MathUtils.clamp(Number.isFinite(Number(mix)) ? Number(mix) : 1.0, 0, 1);
  sharedUniforms.uPbrMix.value = m;
  sharedUniforms.uFoliageClay.value = 1.0 - m;

  const glow = sharedUniforms.uNightGlow.value;
  for (let i = 0; i < trackedGantryMats.length; i++) {
    const mat = trackedGantryMats[i];
    if (mat) {
      mat.emissiveIntensity = (0.08 + glow * 0.62) * m;
    }
  }
  for (let i = 0; i < trackedGlassMats.length; i++) {
    const gm = trackedGlassMats[i];
    if (gm) {
      gm.opacity = m <= 0.05 ? 0.16 : 0.34;
    }
  }
}

export const setAnimeCityFurnitureTimeOfDay = setAnimeFurnitureTimeOfDay;
export const setAnimeCityFurniturePbrMix = setAnimeFurniturePbrMix;
