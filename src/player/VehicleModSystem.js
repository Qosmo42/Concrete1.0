import * as THREE from 'three';
import {
  VEHICLE_MOD_PAINTS,
  VEHICLE_MOD_DECALS,
  VEHICLE_MOD_UNDERGLOW,
  VEHICLE_MOD_SMOKE,
  VEHICLE_MOD_HORNS,
  VEHICLE_MOD_PERF,
  STALL_UPGRADE_TIERS,
  getVehicleModItem,
  getStallUpgradeTier,
} from '../game/EconomyCatalog.js';
import {
  getVehicleHandling,
  getNinebotHandlingWithMods,
  isTwoWheelerVehicle,
} from './VehicleRegistry.js';
import { getAnimeToonGradient } from '../engine/ClayToonMaterials.js';
import {
  getOrCreateCached,
  markShared,
  mergeWithVertexColors,
} from './ProceduralAssetUtils.js';

/**
 * 网上柳州 · 全 18 车载具通用潮改与摆摊升级 3D 应用器（VehicleModSystem）
 *
 * 严格遵循 docs/MULTIPLAYER_ASSET_SPEC.md 与 .agents/rules/collision-contract.md：
 * 1) 高阶车漆与质感（哑光 / 珠光 / 金属 / 电镀 / 变色龙激光）— 按色号与质感缓存复用 MeshToonMaterial（铁律 3）
 * 2) 柳州主题拉花/痛车（单 Mesh 双侧非镜像 UV，铁律 6）+ 动态 3D「桂B·XXXXX」车牌（前后合批 1 Mesh）
 * 3) 地面 AdditiveBlending 霓虹底盘氛围灯贴片（0 动态光源，obstacle = false）
 * 4) 创业摆摊车（nightvan / flowertruck / yepcamp）Lv.2–5 3D 升级外观件（合批顶点色几何，实体标 obstacle = true + isThinBarrier = true，并输出扩展 OBB）
 * 5) 性能调校操控修正 `getModifiedVehicleHandling` + 定制喇叭/彩烟查询
 */

export const STALL_VEHICLE_IDS = Object.freeze(['nightvan', 'flowertruck', 'yepcamp']);

export function isStallVehicle(vehicleId) {
  return STALL_VEHICLE_IDS.includes(vehicleId);
}

// ---------- 全 18 车精准挂点表（依据实测 DIMS，+Z 为车头，+Y 向上，+X 为左侧） ----------
const VEHICLE_MOD_ANCHORS = Object.freeze({
  ninebot:      { w: 0.72, l: 1.88, h: 1.08, rearPlate: [0, 0.42, -0.96], frontPlate: null, plateW: 0.20, plateH: 0.13, decalX: 0.24, decalY: 0.56, decalZ: -0.18, decalL: 0.52, decalH: 0.16, glowW: 1.15, glowL: 2.15, spoiler: null },
  supercub:     { w: 0.68, l: 1.88, h: 1.06, rearPlate: [0, 0.46, -0.96], frontPlate: null, plateW: 0.20, plateH: 0.13, decalX: 0.22, decalY: 0.56, decalZ: -0.12, decalL: 0.46, decalH: 0.15, glowW: 1.10, glowL: 2.10, spoiler: null },
  vespa:        { w: 0.70, l: 1.82, h: 1.08, rearPlate: [0, 0.46, -0.94], frontPlate: null, plateW: 0.20, plateH: 0.13, decalX: 0.26, decalY: 0.54, decalZ: -0.22, decalL: 0.50, decalH: 0.16, glowW: 1.12, glowL: 2.08, spoiler: null },
  cb400:        { w: 0.76, l: 2.06, h: 1.08, rearPlate: [0, 0.54, -1.06], frontPlate: null, plateW: 0.21, plateH: 0.13, decalX: 0.22, decalY: 0.76, decalZ: 0.12,  decalL: 0.48, decalH: 0.15, glowW: 1.18, glowL: 2.25, spoiler: null },
  fatboy:       { w: 0.92, l: 2.32, h: 1.16, rearPlate: [0, 0.48, -1.18], frontPlate: null, plateW: 0.22, plateH: 0.14, decalX: 0.25, decalY: 0.74, decalZ: 0.14,  decalL: 0.52, decalH: 0.16, glowW: 1.32, glowL: 2.52, spoiler: null },
  ninjah2:      { w: 0.78, l: 2.08, h: 1.12, rearPlate: [0, 0.56, -1.07], frontPlate: null, plateW: 0.20, plateH: 0.13, decalX: 0.28, decalY: 0.66, decalZ: 0.16,  decalL: 0.58, decalH: 0.17, glowW: 1.22, glowL: 2.30, spoiler: [0, 0.94, -0.82, 0.44] },
  kaneda:       { w: 0.88, l: 2.46, h: 1.04, rearPlate: [0, 0.46, -1.26], frontPlate: null, plateW: 0.22, plateH: 0.13, decalX: 0.36, decalY: 0.54, decalZ: 0.10,  decalL: 0.72, decalH: 0.18, glowW: 1.35, glowL: 2.68, spoiler: null },
  nightvan:     { w: 1.56, l: 3.84, h: 1.91, rearPlate: [0, 0.431, -1.936], frontPlate: [0, 0.515, 1.928], plateW: 0.44, plateH: 0.125, decalX: 0.79, decalY: 0.76, decalZ: -0.10, decalL: 1.48, decalH: 0.34, glowW: 2.25, glowL: 4.25, spoiler: null },
  flowertruck:  { w: 1.61, l: 4.56, h: 1.91, rearPlate: [0, 0.516, -2.278], frontPlate: [0, 0.551, 2.254], plateW: 0.42, plateH: 0.12,  decalX: 0.81, decalY: 0.82, decalZ: 1.18,  decalL: 1.20, decalH: 0.30, glowW: 2.30, glowL: 4.95, spoiler: null },
  e100:         { w: 1.51, l: 2.49, h: 1.67, rearPlate: [0, 0.588, -1.236], frontPlate: [0, 0.455, 1.268], plateW: 0.38, plateH: 0.10,  decalX: 0.77, decalY: 0.72, decalZ: 0.0,   decalL: 1.08, decalH: 0.28, glowW: 2.10, glowL: 2.95, spoiler: [0, 1.64, -1.04, 1.16] },
  miniev:       { w: 1.50, l: 2.94, h: 1.62, rearPlate: [0, 0.44, -1.488],  frontPlate: [0, 0.40, 1.508],  plateW: 0.48, plateH: 0.15,  decalX: 0.77, decalY: 0.72, decalZ: -0.05, decalL: 1.26, decalH: 0.30, glowW: 2.15, glowL: 3.38, spoiler: [0, 1.61, -1.32, 1.20] },
  yepcamp:      { w: 1.69, l: 3.38, h: 1.72, rearPlate: [0, 0.526, -1.702], frontPlate: [0, 0.685, 1.648], plateW: 0.38, plateH: 0.095, decalX: 0.84, decalY: 0.78, decalZ: -0.05, decalL: 1.36, decalH: 0.32, glowW: 2.30, glowL: 3.85, spoiler: null },
  citymoto:     { w: 1.58, l: 3.38, h: 1.50, rearPlate: [0, 0.353, -1.72],  frontPlate: [0, 0.344, 1.72],  plateW: 0.42, plateH: 0.12,  decalX: 0.81, decalY: 0.68, decalZ: 0.0,   decalL: 1.32, decalH: 0.30, glowW: 2.20, glowL: 3.82, spoiler: [0, 1.48, -1.48, 1.22] },
  silvershuttle:{ w: 1.64, l: 3.91, h: 1.12, rearPlate: [0, 0.36, -1.98],   frontPlate: [0, 0.256, 1.98],  plateW: 0.42, plateH: 0.12,  decalX: 0.84, decalY: 0.58, decalZ: -0.05, decalL: 1.46, decalH: 0.28, glowW: 2.32, glowL: 4.35, spoiler: [0, 0.96, -1.72, 1.34] },
  ae86:         { w: 1.68, l: 4.18, h: 1.34, rearPlate: [0, 0.325, -2.126], frontPlate: [0, 0.29, 2.126],  plateW: 0.42, plateH: 0.175, decalX: 0.86, decalY: 0.66, decalZ: -0.02, decalL: 1.56, decalH: 0.32, glowW: 2.36, glowL: 4.60, spoiler: [0, 1.02, -1.92, 1.42] },
  rx7:          { w: 1.76, l: 4.28, h: 1.29, rearPlate: [0, 0.389, -2.17],  frontPlate: [0, 0.38, 2.17],   plateW: 0.44, plateH: 0.125, decalX: 0.90, decalY: 0.62, decalZ: -0.04, decalL: 1.56, decalH: 0.30, glowW: 2.45, glowL: 4.72, spoiler: [0, 1.00, -1.94, 1.48] },
  r34:          { w: 1.78, l: 4.60, h: 1.40, rearPlate: [0, 0.502, -2.33],  frontPlate: [0, 0.529, 2.33],  plateW: 0.44, plateH: 0.125, decalX: 0.91, decalY: 0.66, decalZ: -0.02, decalL: 1.66, decalH: 0.32, glowW: 2.48, glowL: 5.02, spoiler: [0, 1.12, -2.08, 1.52] },
  nvision74:    { w: 1.99, l: 4.98, h: 1.36, rearPlate: [0, 0.48, -2.52],   frontPlate: [0, 0.307, 2.52],  plateW: 0.46, plateH: 0.125, decalX: 1.01, decalY: 0.64, decalZ: -0.05, decalL: 1.74, decalH: 0.32, glowW: 2.68, glowL: 5.42, spoiler: [0, 1.12, -2.26, 1.66] },
  countach:     { w: 1.90, l: 4.14, h: 1.21, rearPlate: [0, 0.458, -2.10],  frontPlate: [0, 0.317, 2.10],  plateW: 0.44, plateH: 0.125, decalX: 0.97, decalY: 0.56, decalZ: -0.06, decalL: 1.48, decalH: 0.28, glowW: 2.58, glowL: 4.58, spoiler: [0, 1.06, -1.86, 1.64] },
});

function resolveAnchor(vehicleId, vehicleInst) {
  if (vehicleId && Object.hasOwn(VEHICLE_MOD_ANCHORS, vehicleId)) {
    return VEHICLE_MOD_ANCHORS[vehicleId];
  }
  const d = vehicleInst?.DIMS || vehicleInst?.dims || {};
  const w = Number(d.width) || 1.68;
  const l = Number(d.length) || 4.0;
  const h = Number(d.height) || 1.36;
  const isTwo = isTwoWheelerVehicle(vehicleId);
  return {
    w,
    l,
    h,
    rearPlate: [0, Math.max(0.38, h * 0.36), -(l * 0.5 + 0.03)],
    frontPlate: isTwo ? null : [0, Math.max(0.36, h * 0.32), l * 0.5 + 0.03],
    plateW: isTwo ? 0.21 : 0.43,
    plateH: isTwo ? 0.13 : 0.12,
    decalX: w * 0.5 + 0.025,
    decalY: h * 0.48,
    decalZ: 0,
    decalL: Math.min(1.6, l * 0.38),
    decalH: Math.min(0.32, h * 0.24),
    glowW: w + 0.65,
    glowL: l + 0.45,
    spoiler: isTwo ? null : [0, h * 0.78, -(l * 0.44), w * 0.82],
  };
}

// =========================================================================
// 1. 模块级共享材质 / 贴图 / 几何缓存池（MULTIPLAYER_ASSET_SPEC 铁律 3）
// =========================================================================
const PAINT_MAT_CACHE = new Map();
const UNDERGLOW_CACHE = new Map();
const DECAL_TEX_CACHE = new Map();
const DECAL_GEO_CACHE = new Map();
const PLATE_MAT_CACHE = new Map();
const PLATE_GEO_CACHE = new Map();
const SPOILER_GEO_CACHE = new Map();
const STALL_PROTO_CACHE = new Map();
const STALL_SIGN_MAT_CACHE = new Map();
const MAX_PLATE_CACHE = 96;

const SKIP_PAINT_MESH_RE =
  /wheel|tire|glass|glazing|window|decal|lettering|light|lamp|fx|glow|beam|blob|shadow|steer|interior|cabin|flower|counter|speed|kickstand|awning|lzmod|stall|plate|spoiler/i;

function isPaintableBodyMesh(mesh) {
  if (!mesh || !mesh.isMesh || !mesh.material) return false;
  if (mesh.userData?.isVehicleModAttachment) return false;
  const name = mesh.name || '';
  if (SKIP_PAINT_MESH_RE.test(name)) return false;
  const m = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  if (!m || m.transparent || m.isMeshBasicMaterial) return false;
  return /body|paint|middle|hatch|tailgate|scissordoor|popup/i.test(name);
}

/**
 * 按 (paintId, mapUuid, vertexColors) 缓存共享 MeshToonMaterial：
 * 通过轻量 onBeforeCompile 仅对高明度车身漆面区域染上目标高阶车漆色，
 * 保留低明度深灰/炭黑保险杠、格栅、门缝与橡胶线条的漫画硬对比！
 */
function getCachedPaintMaterial(paintDef, origMat) {
  const hasMap = Boolean(origMat && origMat.map);
  const useVC = Boolean(origMat && origMat.vertexColors);
  const mapKey = hasMap ? origMat.map.uuid : 'nomap';
  const cacheKey = `${paintDef.id}|${mapKey}|${useVC ? 'vc' : 'novc'}`;

  return getOrCreateCached(PAINT_MAT_CACHE, cacheKey, () => {
    const grad = origMat?.gradientMap || getAnimeToonGradient('crisp3');
    const mat = new THREE.MeshToonMaterial({
      color: 0xffffff,
      gradientMap: grad,
      vertexColors: useVC,
      map: hasMap ? origMat.map : null,
    });

    const targetCol = new THREE.Color(paintDef.hex || '#f4f6f9');
    const accentCol = new THREE.Color(paintDef.accentHex || paintDef.hex || '#ccf73a');
    const finishCode =
      paintDef.finish === 'matte'
        ? 1.0
        : paintDef.finish === 'pearl'
          ? 2.0
          : paintDef.finish === 'metallic'
            ? 3.0
            : paintDef.finish === 'chrome'
              ? 4.0
              : paintDef.finish === 'chameleon'
                ? 5.0
                : 0.0;

    const uPaint = { value: targetCol };
    const uAccent = { value: accentCol };
    const uFinish = { value: finishCode };
    const uTime = { value: 0.0 };

    mat.userData.lzModPaintUniforms = { uPaint, uAccent, uFinish, uTime };
    mat.customProgramCacheKey = () => `lz-vmod-paint-v1-${useVC ? 'vc' : 'no'}-${finishCode}`;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uLzPaint = uPaint;
      shader.uniforms.uLzAccent = uAccent;
      shader.uniforms.uLzFinish = uFinish;
      shader.uniforms.uLzTime = uTime;
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
uniform vec3 uLzPaint;
uniform vec3 uLzAccent;
uniform float uLzFinish;
uniform float uLzTime;`
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
{
  float lum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
  // 保留深黑橡胶/格栅/轮廓暗部，仅对车身漆面区进行高饱和动漫换漆
  float paintMask = smoothstep(0.14, 0.34, lum);
  vec3 basePaint = uLzPaint;
  if (uLzFinish > 4.5) {
    // 变色龙激光幻彩：随视角与时间平滑流彩
    float wave = 0.5 + 0.5 * sin(uLzTime * 1.4 + lum * 6.0);
    basePaint = mix(uLzPaint, uLzAccent, wave);
  }
  float shadeKeep = mix(0.76, 1.12, clamp(lum, 0.0, 1.0));
  vec3 painted = basePaint * shadeKeep;
  if (uLzFinish > 0.5 && uLzFinish < 1.5) {
    // 哑光曜石黑：收敛高光，质感深邃
    painted *= 0.88;
  } else if (uLzFinish > 1.5 && uLzFinish < 2.5) {
    // 珠光漆：柔亮粉白珠光提亮
    painted = mix(painted, vec3(1.0), 0.14 * paintMask);
  } else if (uLzFinish > 2.5 && uLzFinish < 3.5) {
    // 金属漆：通透明锐
    painted *= 1.08;
  } else if (uLzFinish > 3.5 && uLzFinish < 4.5) {
    // 电镀流银/香槟金：镜面高亮漫反射阶梯
    painted = mix(painted * 1.18, vec3(1.0), 0.22 * paintMask);
  } else if (uLzFinish > 4.5) {
    painted = mix(painted * 1.14, vec3(1.0), 0.16 * paintMask);
  }
  diffuseColor.rgb = mix(diffuseColor.rgb, painted, paintMask);
}`
        );
    };
    return mat;
  });
}

// ---------- 底盘灯共享柔边 DataTexture（0 动态光源） ----------
function getUnderglowTexture() {
  return getOrCreateCached(UNDERGLOW_CACHE, 'underglowTex_v1', () => {
    const size = 128;
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) {
      const v = (y + 0.5) / size;
      for (let x = 0; x < size; x++) {
        const u = (x + 0.5) / size;
        const pad = 0.04;
        let a = 0;
        if (u > pad && u < 1 - pad && v > pad && v < 1 - pad) {
          const dx = Math.abs(u - 0.5) / (0.5 - pad);
          const dy = Math.abs(v - 0.5) / (0.5 - pad);
          // 圆角矩形柔边扩散光晕（车底四周饱满明亮，边缘零硬框）
          const d = Math.pow(Math.pow(dx, 2.6) + Math.pow(dy, 2.6), 1 / 2.6);
          const edge = Math.max(0, 1 - d);
          const core = 0.72 + 0.28 * Math.sin(Math.min(1, d) * Math.PI);
          a = edge * edge * (3 - 2 * edge) * core;
        }
        const o = (y * size + x) * 4;
        data[o] = 255;
        data[o + 1] = 255;
        data[o + 2] = 255;
        data[o + 3] = Math.round(Math.max(0, Math.min(1, a)) * 255);
      }
    }
    const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    tex.name = 'LZVehicleUnderglowTex';
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    return tex;
  });
}

function getUnitUnderglowGeo() {
  return getOrCreateCached(UNDERGLOW_CACHE, 'underglowPlaneGeo', () => {
    const g = new THREE.PlaneGeometry(1, 1);
    g.rotateX(-Math.PI / 2);
    return g;
  });
}

function getUnderglowMaterial(glowDef) {
  if (glowDef.animated) {
    // 呼吸渐变款返回轻量独立材质以便每车平滑呼吸渐变（共享同一 DataTexture）
    return new THREE.MeshBasicMaterial({
      map: getUnderglowTexture(),
      color: new THREE.Color(glowDef.hex || '#ccf73a'),
      transparent: true,
      opacity: 0.62,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
      toneMapped: false,
    });
  }
  return getOrCreateCached(UNDERGLOW_CACHE, `underglowMat:${glowDef.id}`, () =>
    new THREE.MeshBasicMaterial({
      map: getUnderglowTexture(),
      color: new THREE.Color(glowDef.hex || '#ccf73a'),
      transparent: true,
      opacity: 0.60,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
      toneMapped: false,
    })
  );
}

// ---------- 动态 3D「桂B·XXXXX」车牌贴图与合批几何 ----------
const PLATE_STYLES = Object.freeze({
  blue: Object.freeze({ bg: '#18478a', bg2: '#133a73', border: '#f8fafc', text: '#ffffff', tag: '柳州' }),
  emerald_gold: Object.freeze({ bg: '#e8fcef', bg2: '#34d399', border: '#065f46', text: '#064e3b', tag: '新能源' }),
  gold: Object.freeze({ bg: '#18140d', bg2: '#3a2a0b', border: '#fbbf24', text: '#fde68a', tag: '龙城靓号' }),
  panda: Object.freeze({ bg: '#ffffff', bg2: '#eef2f7', border: '#14181f', text: '#14181f', tag: '秋名柳州' }),
  lime: Object.freeze({ bg: '#ccf73a', bg2: '#b6eb24', border: '#14181f', text: '#14181f', tag: '潮改特牌' }),
  bauhinia: Object.freeze({ bg: '#fff0f6', bg2: '#fbcfe8', border: '#be185d', text: '#831843', tag: '洋紫荆限定' }),
});

function getPlateMaterial(plateText, plateStyle = 'blue') {
  const cleanText = String(plateText || '').trim().slice(0, 14);
  const styleKey = Object.hasOwn(PLATE_STYLES, plateStyle) ? plateStyle : 'blue';
  const cacheKey = `${cleanText}|${styleKey}`;
  if (PLATE_MAT_CACHE.has(cacheKey)) {
    // LRU 续期：将活跃车牌移至队尾，防止正在使用的车牌先于旧预览车牌被淘汰
    const hit = PLATE_MAT_CACHE.get(cacheKey);
    PLATE_MAT_CACHE.delete(cacheKey);
    PLATE_MAT_CACHE.set(cacheKey, hit);
    return hit;
  }

  let tex;
  if (typeof document === 'undefined') {
    const d = new Uint8Array([255, 255, 255, 255]);
    tex = new THREE.DataTexture(d, 1, 1, THREE.RGBAFormat);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
  } else {
    const st = PLATE_STYLES[styleKey];
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 160;
    const g = c.getContext('2d');
    if (g) {
      const grad = g.createLinearGradient(0, 0, 0, 160);
      grad.addColorStop(0, st.bg);
      grad.addColorStop(1, st.bg2);
      g.fillStyle = grad;
      g.beginPath();
      g.roundRect(4, 4, 504, 152, 16);
      g.fill();
      g.strokeStyle = st.border;
      g.lineWidth = 8;
      g.stroke();

      // 铆钉孔
      g.fillStyle = st.border;
      for (const rx of [108, 404]) {
        g.beginPath();
        g.arc(rx, 24, 5, 0, Math.PI * 2);
        g.fill();
      }

      // 主牌号
      g.fillStyle = st.text;
      g.font = '900 76px "PingFang SC","Microsoft YaHei","DIN Condensed",sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(cleanText, 256, 86, 468);
    }
    tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearFilter;
  }

  const mat = markShared(
    new THREE.MeshBasicMaterial({
      map: tex,
      side: THREE.FrontSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  if (PLATE_MAT_CACHE.size >= MAX_PLATE_CACHE) {
    const firstKey = PLATE_MAT_CACHE.keys().next().value;
    const oldMat = PLATE_MAT_CACHE.get(firstKey);
    PLATE_MAT_CACHE.delete(firstKey);
    if (oldMat) {
      if (oldMat.map && typeof oldMat.map.dispose === 'function') {
        oldMat.map.dispose();
      }
      if (typeof oldMat.dispose === 'function') {
        oldMat.dispose();
      }
    }
  }
  PLATE_MAT_CACHE.set(cacheKey, mat);
  return mat;
}

function getPlatePairGeometry(vehicleId, anchor) {
  const key = `plateGeo:${vehicleId}:${anchor.plateW.toFixed(2)}:${anchor.plateH.toFixed(2)}`;
  return getOrCreateCached(PLATE_GEO_CACHE, key, () => {
    const parts = [];
    // 车尾牌照（面向 -Z）
    const rear = new THREE.PlaneGeometry(anchor.plateW, anchor.plateH);
    rear.rotateY(Math.PI);
    rear.translate(anchor.rearPlate[0], anchor.rearPlate[1], anchor.rearPlate[2]);
    parts.push({ geo: rear, keepUv: true, bakeVertexColor: false, disposeSource: true });

    // 四轮车同步挂前车牌（面向 +Z，合批进同一 Mesh，0 新增 Draw Call）
    if (anchor.frontPlate) {
      const front = new THREE.PlaneGeometry(anchor.plateW, anchor.plateH);
      front.translate(anchor.frontPlate[0], anchor.frontPlate[1], anchor.frontPlate[2]);
      parts.push({ geo: front, keepUv: true, bakeVertexColor: false, disposeSource: true });
    }
    return mergeWithVertexColors(parts, { name: `PlatePair_${vehicleId}` });
  });
}

// ---------- 柳州主题拉花 / 痛车（1 Mesh 双侧非镜像，铁律 6） ----------
function getDecalMaterial(decalDef) {
  return getOrCreateCached(DECAL_TEX_CACHE, `decalMat:${decalDef.id}`, () => {
    let tex;
    if (typeof document === 'undefined') {
      const d = new Uint8Array([255, 255, 255, 255]);
      tex = new THREE.DataTexture(d, 1, 1, THREE.RGBAFormat);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
    } else {
      const c = document.createElement('canvas');
      c.width = 512;
      c.height = 128;
      const g = c.getContext('2d');
      if (g) {
        g.clearRect(0, 0, 512, 128);
        if (decalDef.id === 'fujiwara_luosifen') {
          g.fillStyle = 'rgba(255,255,255,0.92)';
          g.strokeStyle = '#14181f';
          g.lineWidth = 6;
          g.beginPath();
          g.roundRect(14, 16, 484, 96, 12);
          g.fill();
          g.stroke();
          g.fillStyle = '#14181f';
          g.font = '900 44px "PingFang SC","Microsoft YaHei",serif';
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillText('藤原螺蛳粉店（自家用）', 256, 66, 456);
        } else if (decalDef.id === 'neon_lime_stripe') {
          g.fillStyle = '#ccf73a';
          g.beginPath();
          g.moveTo(0, 36); g.lineTo(468, 36); g.lineTo(506, 64); g.lineTo(44, 64); g.closePath();
          g.fill();
          g.fillStyle = '#14181f';
          g.fillRect(26, 72, 430, 14);
          g.font = 'italic 900 34px "Barlow Condensed","PingFang SC",sans-serif';
          g.fillStyle = '#14181f';
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillText('LIUZHOU GT · 桂B 竞速', 256, 51);
        } else if (decalDef.id === 'industrial_gear') {
          g.fillStyle = '#14181f';
          g.fillRect(10, 26, 492, 76);
          g.fillStyle = '#f59e0b';
          for (let x = 22; x < 480; x += 40) {
            g.beginPath();
            g.moveTo(x, 26); g.lineTo(x + 20, 26); g.lineTo(x + 8, 102); g.lineTo(x - 12, 102);
            g.closePath();
            g.fill();
          }
          g.fillStyle = '#14181f';
          g.fillRect(104, 34, 304, 60);
          g.strokeStyle = '#ccf73a';
          g.lineWidth = 4;
          g.strokeRect(104, 34, 304, 60);
          g.fillStyle = '#ccf73a';
          g.font = '900 34px "PingFang SC","Microsoft YaHei",sans-serif';
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillText('柳州智造 · 赛道版', 256, 65);
        } else if (decalDef.id === 'bauhinia_petals') {
          const grad = g.createLinearGradient(0, 0, 512, 0);
          grad.addColorStop(0, 'rgba(244,114,182,0.0)');
          grad.addColorStop(0.2, 'rgba(244,114,182,0.88)');
          grad.addColorStop(0.8, 'rgba(251,207,232,0.92)');
          grad.addColorStop(1, 'rgba(244,114,182,0.0)');
          g.fillStyle = grad;
          g.fillRect(0, 22, 512, 84);
          // 手绘洋紫荆五瓣花图形（0 Emoji）
          for (const [fx, fy, r] of [[78, 64, 24], [434, 64, 24]]) {
            for (let p = 0; p < 5; p++) {
              const a = (p / 5) * Math.PI * 2 - Math.PI / 2;
              g.save();
              g.translate(fx + Math.cos(a) * (r * 0.58), fy + Math.sin(a) * (r * 0.58));
              g.rotate(a);
              g.fillStyle = p % 2 ? '#ffffff' : '#ff85b3';
              g.strokeStyle = '#831843';
              g.lineWidth = 2;
              g.beginPath();
              g.ellipse(0, 0, r * 0.45, r * 0.28, 0, 0, Math.PI * 2);
              g.fill();
              g.stroke();
              g.restore();
            }
          }
          g.fillStyle = '#7a163b';
          g.font = '900 38px "PingFang SC","Microsoft YaHei",sans-serif';
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillText('四月洋紫荆 · 柳州限定', 256, 65);
        } else if (decalDef.id === 'longcheng_dragon') {
          g.fillStyle = 'rgba(20,24,31,0.92)';
          g.strokeStyle = '#fbbf24';
          g.lineWidth = 6;
          g.beginPath();
          g.roundRect(14, 18, 484, 92, 16);
          g.fill();
          g.stroke();
          g.fillStyle = '#fde68a';
          g.font = '900 40px "PingFang SC","Microsoft YaHei",serif';
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillText('百里柳江 · 龙城传奇', 256, 66);
        }
      }
      tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      tex.generateMipmaps = false;
      tex.minFilter = THREE.LinearFilter;
    }
    return new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
  });
}

function getSideDecalPairGeometry(vehicleId, anchor) {
  const key = `decalGeo:${vehicleId}`;
  return getOrCreateCached(DECAL_GEO_CACHE, key, () => {
    // 左侧 (+X)：法线朝 +X，从车头向车尾正常正向阅读
    const left = new THREE.PlaneGeometry(anchor.decalL, anchor.decalH);
    left.rotateY(Math.PI / 2);
    left.translate(anchor.decalX, anchor.decalY, anchor.decalZ);

    // 右侧 (-X)：法线朝 -X，同样从左到右正向阅读（绝不水平镜像！铁律 6）
    const right = new THREE.PlaneGeometry(anchor.decalL, anchor.decalH);
    right.rotateY(-Math.PI / 2);
    right.translate(-anchor.decalX, anchor.decalY, anchor.decalZ);

    return mergeWithVertexColors(
      [
        { geo: left, keepUv: true, bakeVertexColor: false, disposeSource: true },
        { geo: right, keepUv: true, bakeVertexColor: false, disposeSource: true },
      ],
      { name: `DecalPair_${vehicleId}` }
    );
  });
}

// ---------- 竞技碳纤尾翼共享缓存几何 ----------
function getSpoilerGeometry(vehicleId, anchor) {
  if (!anchor.spoiler) return null;
  const key = `spoiler:${vehicleId}`;
  return getOrCreateCached(SPOILER_GEO_CACHE, key, () => {
    const [sx, sy, sz, sw] = anchor.spoiler;
    const parts = [
      { geo: new THREE.BoxGeometry(sw, 0.036, 0.22), color: 0x181b22, pos: [sx, sy + 0.14, sz], rot: [0.12, 0, 0], disposeSource: true },
      { geo: new THREE.BoxGeometry(0.022, 0.11, 0.25), color: 0xccf73a, pos: [sx + sw * 0.5, sy + 0.14, sz], disposeSource: true },
      { geo: new THREE.BoxGeometry(0.022, 0.11, 0.25), color: 0xccf73a, pos: [sx - sw * 0.5, sy + 0.14, sz], disposeSource: true },
      { geo: new THREE.BoxGeometry(0.032, 0.15, 0.10), color: 0x262b34, pos: [sx + sw * 0.26, sy + 0.06, sz + 0.02], disposeSource: true },
      { geo: new THREE.BoxGeometry(0.032, 0.15, 0.10), color: 0x262b34, pos: [sx - sw * 0.26, sy + 0.06, sz + 0.02], disposeSource: true },
    ];
    return mergeWithVertexColors(parts, { name: `AeroSpoiler_${vehicleId}` });
  });
}

// =========================================================================
// 2. 创业摆摊车 Lv.2–5 3D 升级外观与扩展 OBB（nightvan / flowertruck / yepcamp）
// =========================================================================
let sharedStallToonMat = null;
function getSharedStallToonMat() {
  if (!sharedStallToonMat) {
    sharedStallToonMat = markShared(
      new THREE.MeshToonMaterial({
        color: 0xffffff,
        vertexColors: true,
        gradientMap: getAnimeToonGradient('crisp3'),
      })
    );
  }
  return sharedStallToonMat;
}

function getStallSignMaterial(vehicleId, isGoldFlagship) {
  const key = `stallSign:${vehicleId}:${isGoldFlagship ? 'lv5' : 'lv2'}`;
  return getOrCreateCached(STALL_SIGN_MAT_CACHE, key, () => {
    let tex;
    if (typeof document === 'undefined') {
      const d = new Uint8Array([255, 255, 255, 255]);
      tex = new THREE.DataTexture(d, 1, 1, THREE.RGBAFormat);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
    } else {
      const c = document.createElement('canvas');
      c.width = 640;
      c.height = 200;
      const g = c.getContext('2d');
      if (g) {
        const meta =
          vehicleId === 'nightvan'
            ? {
                title: '谷埠老牌螺蛳粉',
                menu: '秘制骨汤 · 现炸腐竹 · 猛火炒螺',
                bg: isGoldFlagship ? '#1b1409' : '#161922',
                border: isGoldFlagship ? '#fbbf24' : '#ff5c35',
                titleCol: isGoldFlagship ? '#fde68a' : '#ccf73a',
                pillBg: isGoldFlagship ? '#fbbf24' : '#ff5c35',
                pillText: '#14181f',
              }
            : vehicleId === 'flowertruck'
              ? {
                  title: '柳江鲜花铺',
                  menu: '四季鲜切 · 洋紫荆限定 · 现扎花束',
                  bg: isGoldFlagship ? '#1a160c' : '#13221d',
                  border: isGoldFlagship ? '#fbbf24' : '#f472b6',
                  titleCol: isGoldFlagship ? '#fde68a' : '#ffe4f1',
                  pillBg: isGoldFlagship ? '#fbbf24' : '#00b894',
                  pillText: '#14181f',
                }
              : {
                  title: '窑埠江景手冲',
                  menu: '精品单品 · 意式浓缩 · 营地特调',
                  bg: isGoldFlagship ? '#1a150b' : '#1c1814',
                  border: isGoldFlagship ? '#fbbf24' : '#ccf73a',
                  titleCol: isGoldFlagship ? '#fde68a' : '#fff7e6',
                  pillBg: isGoldFlagship ? '#fbbf24' : '#ccf73a',
                  pillText: '#14181f',
                };

        // 渐变底板 + 细微点阵网格质感
        const bgGrad = g.createLinearGradient(0, 0, 640, 200);
        bgGrad.addColorStop(0, meta.bg);
        bgGrad.addColorStop(1, isGoldFlagship ? '#2c200d' : '#1f2533');
        g.fillStyle = bgGrad;
        g.fillRect(0, 0, 640, 200);

        // 外霓虹双层边框
        g.strokeStyle = meta.border;
        g.lineWidth = 10;
        g.strokeRect(10, 10, 620, 180);
        g.strokeStyle = isGoldFlagship ? 'rgba(253,230,138,0.45)' : 'rgba(255,255,255,0.22)';
        g.lineWidth = 2;
        g.strokeRect(22, 22, 596, 156);

        // 顶部状态角标
        const badgeText = isGoldFlagship ? 'LV.5 五星主理人旗舰摊' : 'LIUZHOU STREET STALL';
        g.fillStyle = meta.pillBg;
        g.beginPath();
        g.roundRect(40, 28, isGoldFlagship ? 250 : 220, 28, 14);
        g.fill();
        g.fillStyle = meta.pillText;
        g.font = '900 16px "PingFang SC","Microsoft YaHei",sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(badgeText, 40 + (isGoldFlagship ? 125 : 110), 42);

        // 右上角霓虹营业中指示灯
        g.fillStyle = '#ccf73a';
        g.beginPath();
        g.arc(572, 42, 7, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#ffffff';
        g.font = '800 15px "PingFang SC","Microsoft YaHei",sans-serif';
        g.textAlign = 'right';
        g.fillText('OPEN 营业中', 556, 43);

        // 主招牌大字
        g.fillStyle = meta.titleCol;
        g.font = '900 54px "PingFang SC","Microsoft YaHei",sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(meta.title, 320, 104, 570);

        // 底部特色菜单条
        g.fillStyle = isGoldFlagship ? '#f59e0b' : 'rgba(255,255,255,0.88)';
        g.font = '800 22px "PingFang SC","Microsoft YaHei",sans-serif';
        g.fillText(meta.menu, 320, 158, 560);
      }
      tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      tex.generateMipmaps = false;
      tex.minFilter = THREE.LinearFilter;
    }
    return new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
  });
}

function getStallRoofSignPrototype(vehicleId, isLv5) {
  const key = `stallRoof:${vehicleId}:${isLv5 ? 5 : 2}`;
  return getOrCreateCached(STALL_PROTO_CACHE, key, () => {
    const anchor = VEHICLE_MOD_ANCHORS[vehicleId] || VEHICLE_MOD_ANCHORS.nightvan;
    const roofY = anchor.h + 0.03;
    const signZ = vehicleId === 'flowertruck' ? 1.06 : -0.32;
    const boxW = isLv5 ? 1.48 : 1.26;
    const boxH = isLv5 ? 0.42 : 0.34;
    const boxD = 0.16;
    const centerY = roofY + boxH * 0.5 + 0.11;
    const frameCol = isLv5 ? 0x1b1610 : 0x14181f;
    const trimCol = isLv5 ? 0xf59e0b : 0x334155;
    const glowBarCol = isLv5 ? 0xfde68a : vehicleId === 'flowertruck' ? 0xf472b6 : 0xccf73a;

    const frameParts = [
      // 车顶行李架横杆 + 4 脚固定座
      { geo: new THREE.BoxGeometry(boxW + 0.08, 0.036, 0.055), color: 0x262d38, pos: [0, roofY + 0.04, signZ - 0.05], disposeSource: true },
      { geo: new THREE.BoxGeometry(boxW + 0.08, 0.036, 0.055), color: 0x262d38, pos: [0, roofY + 0.04, signZ + 0.05], disposeSource: true },
      { geo: new THREE.BoxGeometry(0.08, 0.09, 0.14), color: 0x475569, pos: [-boxW * 0.40, roofY + 0.045, signZ], disposeSource: true },
      { geo: new THREE.BoxGeometry(0.08, 0.09, 0.14), color: 0x475569, pos: [boxW * 0.40, roofY + 0.045, signZ], disposeSource: true },
      { geo: new THREE.BoxGeometry(0.12, 0.025, 0.18), color: 0x14181f, pos: [-boxW * 0.40, roofY + 0.005, signZ], disposeSource: true },
      { geo: new THREE.BoxGeometry(0.12, 0.025, 0.18), color: 0x14181f, pos: [boxW * 0.40, roofY + 0.005, signZ], disposeSource: true },

      // 斜角金属灯箱主壳体 + 四周立体倒角压边条
      { geo: new THREE.BoxGeometry(boxW, boxH, boxD), color: frameCol, pos: [0, centerY, signZ], disposeSource: true },
      { geo: new THREE.BoxGeometry(boxW + 0.05, 0.038, boxD + 0.03), color: trimCol, pos: [0, centerY + boxH * 0.5 + 0.01, signZ], disposeSource: true },
      { geo: new THREE.BoxGeometry(boxW + 0.05, 0.038, boxD + 0.03), color: trimCol, pos: [0, centerY - boxH * 0.5 - 0.01, signZ], disposeSource: true },
      { geo: new THREE.BoxGeometry(0.042, boxH + 0.06, boxD + 0.03), color: trimCol, pos: [-boxW * 0.5 - 0.01, centerY, signZ], disposeSource: true },
      { geo: new THREE.BoxGeometry(0.042, boxH + 0.06, boxD + 0.03), color: trimCol, pos: [boxW * 0.5 + 0.01, centerY, signZ], disposeSource: true },

      // 顶部 & 底部霓虹导光灯管
      { geo: new THREE.BoxGeometry(boxW + 0.02, 0.022, boxD + 0.045), color: glowBarCol, pos: [0, centerY + boxH * 0.5 + 0.034, signZ], disposeSource: true },
      { geo: new THREE.BoxGeometry(boxW - 0.08, 0.018, 0.035), color: glowBarCol, pos: [0, centerY - boxH * 0.5 - 0.03, signZ], disposeSource: true },
    ];
    if (isLv5) {
      // Lv.5 顶冠金字旗舰徽章（多面体主徽 + 阶梯翼饰 + 两侧礼柱）
      const crestY = centerY + boxH * 0.5 + 0.14;
      frameParts.push(
        { geo: new THREE.CylinderGeometry(0.11, 0.14, 0.04, 8), color: 0xf59e0b, pos: [0, crestY - 0.07, signZ], disposeSource: true },
        { geo: new THREE.OctahedronGeometry(0.105, 0), color: 0xfde68a, pos: [0, crestY + 0.02, signZ], disposeSource: true },
        { geo: new THREE.BoxGeometry(0.28, 0.044, 0.052), color: 0xfbbf24, pos: [-0.26, crestY - 0.04, signZ], rot: [0, 0, 0.14], disposeSource: true },
        { geo: new THREE.BoxGeometry(0.28, 0.044, 0.052), color: 0xfbbf24, pos: [0.26, crestY - 0.04, signZ], rot: [0, 0, -0.14], disposeSource: true },
        { geo: new THREE.BoxGeometry(0.18, 0.032, 0.042), color: 0xfde68a, pos: [-0.46, crestY - 0.07, signZ], rot: [0, 0, 0.06], disposeSource: true },
        { geo: new THREE.BoxGeometry(0.18, 0.032, 0.042), color: 0xfde68a, pos: [0.46, crestY - 0.07, signZ], rot: [0, 0, -0.06], disposeSource: true },
        { geo: new THREE.CylinderGeometry(0.026, 0.032, 0.14, 8), color: 0xf59e0b, pos: [-boxW * 0.48, crestY - 0.05, signZ], disposeSource: true },
        { geo: new THREE.CylinderGeometry(0.026, 0.032, 0.14, 8), color: 0xf59e0b, pos: [boxW * 0.48, crestY - 0.05, signZ], disposeSource: true }
      );
    }
    const frameGeo = mergeWithVertexColors(frameParts, { name: `StallSignFrame_${vehicleId}_${isLv5 ? 5 : 2}` });

    // 前后双面发光灯箱面（1 Mesh）
    const pFront = new THREE.PlaneGeometry(boxW - 0.06, boxH - 0.04);
    pFront.translate(0, centerY, signZ + boxD * 0.5 + 0.005);
    const pBack = new THREE.PlaneGeometry(boxW - 0.06, boxH - 0.04);
    pBack.rotateY(Math.PI);
    pBack.translate(0, centerY, signZ - boxD * 0.5 - 0.005);
    const faceGeo = mergeWithVertexColors(
      [
        { geo: pFront, keepUv: true, bakeVertexColor: false, disposeSource: true },
        { geo: pBack, keepUv: true, bakeVertexColor: false, disposeSource: true },
      ],
      { name: `StallSignFace_${vehicleId}_${isLv5 ? 5 : 2}` }
    );
    return { frameGeo, faceGeo };
  });
}

function getStallDeployedPropsPrototype(vehicleId, level) {
  const lv = Math.max(3, Math.min(5, Math.floor(Number(level) || 3)));
  const key = `stallDeploy:${vehicleId}:lv${lv}`;
  return getOrCreateCached(STALL_PROTO_CACHE, key, () => {
    const parts = [];
    const addBox = (c, x, y, z, w, h, d, rot = null) =>
      parts.push({ geo: new THREE.BoxGeometry(w, h, d), color: c, pos: [x, y, z], rot, disposeSource: true });
    const addCyl = (c, x, y, z, rt, rb, h, segs = 10, rot = null) =>
      parts.push({ geo: new THREE.CylinderGeometry(rt, rb, h, segs), color: c, pos: [x, y, z], rot, disposeSource: true });
    const addSphere = (c, x, y, z, r, ws = 8, hs = 6) =>
      parts.push({ geo: new THREE.SphereGeometry(r, ws, hs), color: c, pos: [x, y, z], disposeSource: true });

    if (vehicleId === 'nightvan') {
      // Lv.3: 车侧 (-X) 夜市外摆就餐区：2 张折叠铝边夜市餐桌（配螺蛳粉碗/筷筒/辣椒油罐）+ 4 张红塑高凳 + 夜市暖光灯串拱架
      for (const tz of [-0.90, -2.04]) {
        const tx = -1.42;
        // 铝包边折叠桌台面 + 交叉折腿
        addBox(0xe2c395, tx, 0.72, tz, 0.74, 0.036, 0.64);
        addBox(0x94a3b8, tx, 0.72, tz + 0.325, 0.76, 0.042, 0.018);
        addBox(0x94a3b8, tx, 0.72, tz - 0.325, 0.76, 0.042, 0.018);
        addBox(0x94a3b8, tx - 0.375, 0.72, tz, 0.018, 0.042, 0.66);
        addBox(0x94a3b8, tx + 0.375, 0.72, tz, 0.018, 0.042, 0.66);
        // X 型金属折叠桌腿
        for (const lx of [-0.30, 0.30]) {
          addBox(0x334155, tx + lx, 0.36, tz, 0.028, 0.80, 0.028, [0.46, 0, 0]);
          addBox(0x334155, tx + lx, 0.36, tz, 0.028, 0.80, 0.028, [-0.46, 0, 0]);
        }
        addBox(0x475569, tx, 0.24, tz, 0.62, 0.022, 0.024);

        // 桌面烟火气小道具：两碗红油螺蛳粉 + 辣椒油罐 + 纸巾盒 + 筷筒
        addCyl(0x1f2937, tx - 0.14, 0.785, tz + 0.12, 0.095, 0.058, 0.085, 10);
        addCyl(0xff5c35, tx - 0.14, 0.822, tz + 0.12, 0.082, 0.082, 0.012, 10);
        addCyl(0x1f2937, tx + 0.14, 0.785, tz - 0.12, 0.095, 0.058, 0.085, 10);
        addCyl(0xf59e0b, tx + 0.14, 0.822, tz - 0.12, 0.082, 0.082, 0.012, 10);
        addCyl(0xdc2626, tx + 0.18, 0.78, tz + 0.16, 0.036, 0.038, 0.08, 8);
        addCyl(0xfef3c7, tx + 0.18, 0.825, tz + 0.16, 0.038, 0.038, 0.016, 8);
        addBox(0xccf73a, tx - 0.20, 0.78, tz - 0.18, 0.14, 0.08, 0.09);
        addCyl(0xd97706, tx + 0.02, 0.80, tz, 0.034, 0.03, 0.13, 8);

        // 柳州经典红塑料高凳 ×2（四条斜腿 + 围边加强筋 + 圆角凳面）
        for (const side of [-1, 1]) {
          const sx = tx + side * 0.06;
          const sz = tz + side * 0.45;
          addBox(0xe11d48, sx, 0.445, sz, 0.29, 0.034, 0.29);
          addBox(0xbe123c, sx, 0.415, sz, 0.26, 0.032, 0.26);
          for (const dx of [-0.10, 0.10]) {
            for (const dz of [-0.10, 0.10]) {
              addBox(0xbe123c, sx + dx * 1.08, 0.21, sz + dz * 1.08, 0.034, 0.42, 0.034, [dz * 0.55, 0, -dx * 0.55]);
            }
          }
          addBox(0x9f1239, sx, 0.15, sz + 0.11, 0.22, 0.022, 0.02);
          addBox(0x9f1239, sx, 0.15, sz - 0.11, 0.22, 0.022, 0.02);
        }
      }
      // 夜市暖光串灯立杆与灯珠（0 动态光源）
      for (const pz of [-0.28, -2.58]) {
        addCyl(0x1e293b, -1.86, 1.06, pz, 0.022, 0.026, 2.12, 8);
        addCyl(0x334155, -1.86, 0.02, pz, 0.11, 0.13, 0.04, 8);
      }
      addBox(0x1e293b, -1.86, 2.08, -1.43, 0.018, 0.018, 2.34);
      for (let i = 0; i < 7; i++) {
        const bz = -0.45 - i * 0.33;
        const dip = Math.sin((i / 6) * Math.PI) * 0.12;
        addBox(0x1f2937, -1.86, 2.04 - dip, bz, 0.022, 0.04, 0.022);
        addSphere(i % 2 === 0 ? 0xffeb99 : 0xff9f43, -1.86, 1.99 - dip, bz, 0.042, 8, 6);
      }

      // Lv.4+: 车尾不锈钢双锅猛火灶台 + 抽油烟罩 + 骨汤保温桶 + 四联调料架
      if (lv >= 4) {
        const sx = -0.36;
        const sz = -2.38;
        // 机身不锈钢台柜 + 红金镶边 + 双柜门把手
        addBox(0x94a3b8, sx, 0.46, sz, 0.88, 0.86, 0.54);
        addBox(0xcbd5e1, sx, 0.46, sz - 0.275, 0.82, 0.72, 0.02);
        addBox(0xdc2626, sx, 0.84, sz - 0.28, 0.88, 0.06, 0.024);
        addBox(0xfbbf24, sx, 0.80, sz - 0.28, 0.88, 0.02, 0.024);
        addBox(0x475569, sx - 0.14, 0.50, sz - 0.295, 0.022, 0.16, 0.025);
        addBox(0x475569, sx + 0.14, 0.50, sz - 0.295, 0.022, 0.16, 0.025);
        // 卷边不锈钢灶台面 + 防溅挡板
        addBox(0xe2e8f0, sx, 0.91, sz, 0.94, 0.048, 0.58);
        addBox(0xcbd5e1, sx, 1.08, sz + 0.27, 0.94, 0.30, 0.03);
        // 双口猛火铸铁大炒锅 + 炽红炉心 + 翻炒红油汤面 + 锅耳
        for (const wx of [sx - 0.24, sx + 0.10]) {
          addCyl(0x1f2937, wx, 0.96, sz - 0.02, 0.165, 0.14, 0.06, 12);
          addCyl(0xff6b35, wx, 0.985, sz - 0.02, 0.135, 0.135, 0.02, 10);
          addCyl(0x272c35, wx, 1.04, sz - 0.02, 0.175, 0.11, 0.11, 12);
          addCyl(wx < sx ? 0xe63946 : 0xf59e0b, wx, 1.075, sz - 0.02, 0.15, 0.15, 0.014, 10);
          addBox(0x14181f, wx - 0.18, 1.08, sz - 0.02, 0.06, 0.022, 0.04);
          addBox(0x14181f, wx + 0.18, 1.08, sz - 0.02, 0.06, 0.022, 0.04);
        }
        // 高汤不锈钢保温大桶 + 长柄汤勺
        addCyl(0xdbe4ee, sx + 0.34, 1.12, sz + 0.04, 0.11, 0.11, 0.38, 12);
        addCyl(0x94a3b8, sx + 0.34, 1.32, sz + 0.04, 0.115, 0.115, 0.025, 12);
        addBox(0xe2e8f0, sx + 0.34, 1.38, sz - 0.02, 0.02, 0.24, 0.02, [0.45, 0, 0]);
        // 高位四联配料盒架（酸笋/腐竹/花生/葱花）
        addBox(0x64748b, sx - 0.06, 1.19, sz + 0.21, 0.62, 0.025, 0.12);
        const spiceCols = [0xfde68a, 0xd97706, 0xdc2626, 0x22c55e];
        for (let i = 0; i < 4; i++) {
          const jx = sx - 0.28 + i * 0.145;
          addBox(0xe2e8f0, jx, 1.24, sz + 0.21, 0.11, 0.08, 0.10);
          addBox(spiceCols[i], jx, 1.282, sz + 0.21, 0.095, 0.014, 0.085);
        }
        // 顶置倾斜不锈钢排油烟罩
        addBox(0x94a3b8, sx, 1.72, sz + 0.04, 0.96, 0.22, 0.48);
        addBox(0xcbd5e1, sx, 1.60, sz - 0.06, 0.98, 0.04, 0.56);
        addBox(0xfef08a, sx, 1.575, sz + 0.16, 0.80, 0.018, 0.036);
      }
    } else if (vehicleId === 'flowertruck') {
      // Lv.3: 车侧 (-X) 三层阶梯原木鲜花架 + 9 桶立体花束 + 街角复古小黑板价目牌
      const rx = -1.36;
      const tiers = [
        { x: rx - 0.22, y: 0.38, w: 0.30 },
        { x: rx + 0.02, y: 0.72, w: 0.30 },
        { x: rx + 0.24, y: 1.06, w: 0.28 },
      ];
      for (const t of tiers) {
        addBox(0xc6925c, t.x, t.y, -1.12, t.w, 0.042, 1.92);
        addBox(0x8d5b34, t.x - t.w * 0.48, t.y + 0.04, -1.12, 0.024, 0.06, 1.92);
      }
      // 阶梯侧向 A 字原木立架
      for (const lz of [-2.02, -1.12, -0.22]) {
        addBox(0x7c4f2b, rx - 0.32, 0.22, lz, 0.048, 0.44, 0.048);
        addBox(0x7c4f2b, rx + 0.02, 0.38, lz, 0.048, 0.76, 0.048);
        addBox(0x7c4f2b, rx + 0.32, 0.58, lz, 0.048, 1.16, 0.048);
        addBox(0x8d5b34, rx, 0.74, lz, 0.78, 0.042, 0.042, [0, 0, 0.72]);
      }
      // 9 桶多瓣立体花束（镀锌铁桶 / 瓷瓶 + 绿叶簇 + 多朵饱满花球）
      const flowerPalettes = [
        [0xfacc15, 0xf59e0b], // 向日葵
        [0xf472b6, 0xfbcfe8], // 洋紫荆
        [0xfb7185, 0xe11d48], // 玫瑰
        [0xa78bfa, 0xddd6fe], // 薰衣草
        [0xccf73a, 0x84cc16], // 绣球
        [0xfb923c, 0xfed7aa], // 扶郎花
        [0xf472b6, 0xffffff], // 双色紫荆
        [0x38bdf8, 0xbae6fd], // 蓝色妖姬
        [0xfde047, 0xfef08a], // 郁金香
      ];
      for (let i = 0; i < 9; i++) {
        const tier = tiers[i % 3];
        const col = Math.floor(i / 3);
        const fz = -1.78 + col * 0.64 + (i % 3) * 0.14;
        const fx = tier.x;
        const fy = tier.y + 0.14;
        addCyl(i % 2 === 0 ? 0xdbe4ee : 0xfef3c7, fx, fy, fz, 0.098, 0.072, 0.24, 10);
        addCyl(0x94a3b8, fx, fy + 0.11, fz, 0.104, 0.104, 0.02, 10);
        addSphere(0x2d6a4f, fx, fy + 0.18, fz, 0.11, 7, 5);
        const [p1, p2] = flowerPalettes[i];
        addSphere(p1, fx, fy + 0.27, fz, 0.082, 7, 5);
        addSphere(p2, fx + 0.065, fy + 0.24, fz + 0.055, 0.064, 6, 4);
        addSphere(p1, fx - 0.06, fy + 0.24, fz - 0.055, 0.064, 6, 4);
        addSphere(p2, fx + 0.05, fy + 0.25, fz - 0.06, 0.058, 6, 4);
      }
      // 街角木框双面 A 字花艺小黑板
      const bx = rx - 0.42;
      const bz = -0.02;
      addBox(0x8d5b34, bx, 0.42, bz, 0.40, 0.66, 0.036, [0.16, 0.35, 0]);
      addBox(0x1f2937, bx, 0.44, bz + 0.012, 0.33, 0.54, 0.028, [0.16, 0.35, 0]);
      addBox(0x8d5b34, bx, 0.42, bz - 0.22, 0.40, 0.66, 0.036, [-0.16, 0.35, 0]);
      addBox(0xf472b6, bx, 0.54, bz + 0.025, 0.24, 0.03, 0.015, [0.16, 0.35, 0]);
      addBox(0xccf73a, bx, 0.44, bz + 0.025, 0.18, 0.024, 0.015, [0.16, 0.35, 0]);

      // Lv.4+: 古铜植艺保鲜冷雾拱门 + 现扎花艺牛皮纸操作台
      if (lv >= 4) {
        // 铜制冷雾拱门立柱与顶置喷雾横梁
        for (const pz of [-2.08, -0.16]) {
          addCyl(0xb45309, rx - 0.38, 1.14, pz, 0.028, 0.032, 2.28, 8);
          addCyl(0x78350f, rx - 0.38, 0.03, pz, 0.11, 0.13, 0.06, 8);
        }
        addBox(0xd97706, rx - 0.38, 2.28, -1.12, 0.06, 0.06, 2.00);
        addBox(0xb45309, rx, 2.28, -2.08, 0.78, 0.05, 0.05);
        addBox(0xb45309, rx, 2.28, -0.16, 0.78, 0.05, 0.05);
        // 顶置冷雾细管与水蓝雾气柔光条（0 动态光源）
        addCyl(0x38bdf8, rx - 0.28, 2.22, -1.12, 0.018, 0.018, 1.88, 8, [Math.PI / 2, 0, 0]);
        for (let i = 0; i < 6; i++) {
          addSphere(0xe0faff, rx - 0.28, 2.18, -1.86 + i * 0.30, 0.036, 7, 5);
        }
        // 车尾花艺包装操作台 + 牛皮纸卷轴 + 丝带架
        const wx = -0.35;
        const wz = -2.42;
        addBox(0x9a6b42, wx, 0.44, wz, 0.86, 0.86, 0.48);
        addBox(0xf5e9d6, wx, 0.90, wz, 0.92, 0.048, 0.54);
        addCyl(0xd4a373, wx - 0.22, 1.06, wz + 0.12, 0.055, 0.055, 0.36, 10, [0, 0, Math.PI / 2]);
        addBox(0x475569, wx - 0.42, 1.00, wz + 0.12, 0.025, 0.18, 0.04);
        addBox(0x475569, wx - 0.02, 1.00, wz + 0.12, 0.025, 0.18, 0.04);
        // 彩色丝带卷筒
        const ribCols = [0xf472b6, 0xccf73a, 0x38bdf8, 0xfbbf24];
        for (let i = 0; i < 4; i++) {
          addCyl(ribCols[i], wx + 0.14 + i * 0.08, 0.99, wz + 0.14, 0.032, 0.032, 0.05, 8, [0, 0, Math.PI / 2]);
        }
        // 成品花束展架
        addCyl(0xfbcfe8, wx + 0.22, 1.03, wz - 0.08, 0.10, 0.04, 0.22, 8);
        addSphere(0xf472b6, wx + 0.22, 1.15, wz - 0.08, 0.09, 8, 6);
      }
    } else if (vehicleId === 'yepcamp') {
      // Lv.3: 露营天幕下 (-X 侧) 蛋卷原木露营桌 + 2 把实木克米特折叠椅 + 手冲咖啡壶组 + 暖光复古串灯与三角彩旗
      const cx = -1.78;
      // 蛋卷原木折叠桌（6 根独立原木条板 + 铜边扣 + 交叉支架）
      for (let i = 0; i < 6; i++) {
        const zOff = -0.50 + i * 0.175;
        addBox(i % 2 === 0 ? 0xd4a373 : 0xc6945d, cx, 0.65, -0.10 + zOff, 0.68, 0.032, 0.155);
      }
      addBox(0x92400e, cx - 0.34, 0.645, -0.06, 0.028, 0.042, 1.12);
      addBox(0x92400e, cx + 0.34, 0.645, -0.06, 0.028, 0.042, 1.12);
      for (const lz of [-0.48, 0.36]) {
        addBox(0x1f2937, cx, 0.32, lz, 0.026, 0.72, 0.026, [0, 0, 0.48]);
        addBox(0x1f2937, cx, 0.32, lz, 0.026, 0.72, 0.026, [0, 0, -0.48]);
      }
      // 桌面手冲器具：玻璃分享壶 + V60 滤杯 + 细口手冲壶 + 两只搪瓷杯
      addCyl(0x334155, cx + 0.06, 0.74, -0.18, 0.052, 0.068, 0.14, 10);
      addCyl(0xf8fafc, cx + 0.06, 0.84, -0.18, 0.062, 0.018, 0.075, 10);
      addCyl(0x14181f, cx - 0.14, 0.75, 0.10, 0.048, 0.064, 0.15, 10);
      addBox(0x14181f, cx - 0.22, 0.76, 0.10, 0.08, 0.018, 0.018, [0, 0, 0.45]);
      addCyl(0xfef3c7, cx + 0.16, 0.71, 0.24, 0.036, 0.034, 0.075, 8);
      addCyl(0xccf73a, cx - 0.14, 0.71, -0.34, 0.036, 0.034, 0.075, 8);

      // 2 把精致克米特露营折叠椅（军绿帆布坐面/靠背 + 原木扶手 + 铝合金剪刀腿）
      for (const cz of [-0.96, 0.78]) {
        const chairRotY = cz < 0 ? 0.26 : -0.26;
        addBox(0x4d5d48, cx, 0.42, cz, 0.48, 0.042, 0.44, [0, chairRotY, 0]);
        addBox(0x4d5d48, cx - 0.21, 0.70, cz, 0.042, 0.54, 0.44, [0, chairRotY, -0.14]);
        // 原木扶手
        addBox(0xc6945d, cx - 0.02, 0.58, cz - 0.24, 0.46, 0.032, 0.048, [0, chairRotY, 0]);
        addBox(0xc6945d, cx - 0.02, 0.58, cz + 0.24, 0.46, 0.032, 0.048, [0, chairRotY, 0]);
        // 铝合金支腿
        for (const dz of [-0.21, 0.21]) {
          addBox(0x272c30, cx, 0.22, cz + dz, 0.026, 0.48, 0.026, [0, 0, 0.42]);
          addBox(0x272c30, cx, 0.22, cz + dz, 0.026, 0.48, 0.026, [0, 0, -0.42]);
        }
      }

      // 露营灯杆 + 复古暖光马灯串 + 户外三角彩旗（0 动态光源）
      for (const pz of [-1.26, 1.18]) {
        addCyl(0x1f2937, -2.56, 0.96, pz, 0.020, 0.024, 1.92, 8);
        addCyl(0x374151, -2.56, 0.02, pz, 0.09, 0.11, 0.04, 8);
      }
      addBox(0x272c30, -2.56, 1.88, -0.04, 0.016, 0.016, 2.48);
      const flagCols = [0xccf73a, 0xf59e0b, 0xf472b6, 0x00b894, 0xfef08a, 0x38bdf8];
      for (let i = 0; i < 6; i++) {
        const fz = -1.02 + i * 0.40;
        const dip = Math.sin((i / 5) * Math.PI) * 0.14;
        addCyl(0x1f2937, -2.56, 1.84 - dip, fz, 0.026, 0.018, 0.04, 6);
        addSphere(0xffe082, -2.56, 1.78 - dip, fz, 0.044, 8, 6);
        addBox(flagCols[i], -2.56, 1.81 - dip, fz + 0.20, 0.014, 0.12, 0.11, [0.78, 0, 0]);
      }

      // Lv.4+: 实木格栅吧台 + 双头黄铜意式浓缩咖啡机（发光压力表 + 萃取手柄 + 磨豆机）
      if (lv >= 4) {
        const bx = -1.16;
        const bz = 0.72;
        // 格栅实木吧台主体 + 大理石奶白台面
        addBox(0x6b4423, bx, 0.46, bz, 0.54, 0.90, 1.06);
        for (let i = 0; i < 7; i++) {
          addBox(0xa47148, bx - 0.275, 0.46, bz - 0.45 + i * 0.15, 0.02, 0.84, 0.075);
        }
        addBox(0xf8f3e6, bx, 0.935, bz, 0.60, 0.052, 1.12);
        // 双头黄铜与曜石黑意式咖啡机
        addBox(0x181c24, bx + 0.02, 1.15, bz - 0.06, 0.36, 0.38, 0.46);
        addBox(0xd97706, bx - 0.165, 1.16, bz - 0.06, 0.026, 0.34, 0.44);
        addBox(0xf59e0b, bx + 0.02, 1.355, bz - 0.06, 0.34, 0.032, 0.44);
        // 顶部温杯栏杆 + 陶瓷咖啡杯
        addCyl(0xfef3c7, bx + 0.02, 1.40, bz - 0.16, 0.034, 0.028, 0.06, 8);
        addCyl(0xfef3c7, bx + 0.02, 1.40, bz + 0.04, 0.034, 0.028, 0.06, 8);
        // 双冲煮头 + 镀铬萃取手柄 + 发光复古压力表盘
        for (const gz of [bz - 0.16, bz + 0.04]) {
          addCyl(0xe2e8f0, bx - 0.20, 1.18, gz, 0.042, 0.038, 0.08, 8);
          addBox(0x14181f, bx - 0.25, 1.12, gz, 0.12, 0.024, 0.028, [0, 0, -0.25]);
        }
        addCyl(0xfef08a, bx - 0.185, 1.27, bz - 0.06, 0.044, 0.044, 0.02, 10, [0, 0, Math.PI / 2]);
        addCyl(0x14181f, bx - 0.182, 1.27, bz - 0.06, 0.052, 0.052, 0.016, 10, [0, 0, Math.PI / 2]);
        // 滴水盘 + 拉花钢杯
        addBox(0xcbd5e1, bx - 0.20, 0.985, bz - 0.06, 0.14, 0.045, 0.44);
        addCyl(0xe2e8f0, bx - 0.20, 1.05, bz + 0.26, 0.040, 0.048, 0.10, 8);
        // 意式磨豆机 + 透明豆仓
        addBox(0x1f2937, bx, 1.10, bz + 0.36, 0.16, 0.28, 0.16);
        addCyl(0x451a03, bx, 1.32, bz + 0.36, 0.085, 0.04, 0.18, 10);
        addCyl(0xf59e0b, bx, 1.42, bz + 0.36, 0.088, 0.088, 0.022, 10);
      }
    }
    return parts.length ? mergeWithVertexColors(parts, { name: `StallProps_${vehicleId}_lv${lv}` }) : null;
  });
}

function getStallMusicAuraGeo() {
  return getOrCreateCached(STALL_PROTO_CACHE, 'stallMusicAuraRingGeo', () => {
    const g = new THREE.RingGeometry(1.75, 2.35, 32);
    g.rotateX(-Math.PI / 2);
    return g;
  });
}

/**
 * 计算摆摊车在当前等级与开摊状态下的扩展 OBB 尺寸（供 WorldCollision.setDynamicOBB 同步防穿模）
 * @param {string} vehicleId
 * @param {number} [stallLevel=1]
 * @param {boolean} [stallOpen=false]
 */
export function getStallExpandedDims(vehicleId, stallLevel = 1, stallOpen = false) {
  const anchor = VEHICLE_MOD_ANCHORS[vehicleId] || VEHICLE_MOD_ANCHORS.nightvan;
  const lv = Math.max(1, Math.min(5, Math.floor(Number(stallLevel) || 1)));
  let width = anchor.w;
  let length = anchor.l;
  let height = anchor.h + (lv >= 2 ? 0.42 : 0);
  let offsetX = 0;
  let offsetZ = 0;

  if (stallOpen) {
    if (vehicleId === 'nightvan') {
      length += lv >= 4 ? 0.92 : 0.46;
      offsetZ -= lv >= 4 ? 0.46 : 0.23;
      if (lv >= 3) {
        width += 1.05;
        offsetX -= 0.525;
      }
    } else if (vehicleId === 'flowertruck') {
      length += 0.55;
      offsetZ -= 0.275;
      if (lv >= 3) {
        width += 0.96;
        offsetX -= 0.48;
      }
    } else if (vehicleId === 'yepcamp') {
      if (lv >= 3) {
        width += 1.48;
        offsetX -= 0.74;
      } else {
        width += 0.45;
        offsetX -= 0.225;
      }
    }
  }

  return {
    width: Number(width.toFixed(3)),
    length: Number(length.toFixed(3)),
    height: Number(height.toFixed(3)),
    halfW: Number((width * 0.5).toFixed(3)),
    halfL: Number((length * 0.5).toFixed(3)),
    offsetX: Number(offsetX.toFixed(3)),
    offsetZ: Number(offsetZ.toFixed(3)),
    stallLevel: lv,
    stallOpen: Boolean(stallOpen),
  };
}

// =========================================================================
// 3. 通用应用入口：applyVehicleMods / updateVehicleMods / disposeVehicleMods
// =========================================================================

function ensureModRoot(vehicleInst) {
  const root = vehicleInst?.group || vehicleInst?.root || vehicleInst;
  if (!root || !root.isObject3D) return null;
  if (!root.userData) root.userData = {};
  if (!root.userData.__lzVehicleModState) {
    const holder = new THREE.Group();
    holder.name = 'LZVehicleModAttachments';
    holder.userData.isVehicleModAttachment = true;
    root.add(holder);
    root.userData.__lzVehicleModState = {
      holder,
      paintMeshes: null,
      paintId: 'stock',
      decalId: 'none',
      underglowId: 'none',
      perfId: 'stock',
      plateText: '',
      plateStyle: 'blue',
      stallLevel: 1,
      stallOpen: false,
      decalMesh: null,
      plateMesh: null,
      underglowMesh: null,
      underglowAnimated: false,
      underglowSecondaryCol: null,
      underglowPrimaryCol: null,
      spoilerMesh: null,
      stallRoofFrameMesh: null,
      stallRoofFaceMesh: null,
      stallDeployMesh: null,
      stallAuraMesh: null,
      time: 0,
    };
  }
  return root.userData.__lzVehicleModState;
}

function collectPaintableMeshes(root) {
  const out = [];
  root.traverse((o) => {
    if (isPaintableBodyMesh(o)) {
      if (!o.userData.__origModMat) o.userData.__origModMat = o.material;
      out.push(o);
    }
  });
  return out;
}

function detachChild(mesh) {
  if (!mesh) return null;
  if (mesh.parent) mesh.parent.remove(mesh);
  return null;
}

/**
 * 将改装配置、定制「桂B」车牌与摆摊车 Lv.1-5 外观即时应用到任意 18 台载具实例
 *
 * @param {object} vehicleInst - Vehicle factory return object (`{ group, DIMS, ... }`)
 * @param {string} vehicleId - Vehicle ID from `VehicleRegistry`
 * @param {object} [mods] - `{ paint, decal, underglow, smoke, horn, perf, stallLevel, plate, plateStyle, stallOpen }`
 * @param {{ plateText?: string, plateStyle?: string, stallOpen?: boolean, ninebotMods?: object }} [opts]
 */
export function applyVehicleMods(vehicleInst, vehicleId, mods = null, opts = {}) {
  if (!vehicleInst) return null;
  const root = vehicleInst.group || vehicleInst.root || vehicleInst;
  if (!root || !root.isObject3D) return null;

  const st = ensureModRoot(vehicleInst);
  const anchor = resolveAnchor(vehicleId, vehicleInst);
  const m = mods && typeof mods === 'object' ? mods : {};

  // 兼容九号猎户座原生部件（熏黑风挡 / 尾翼 / 专属原厂色）
  if (vehicleId === 'ninebot' && typeof vehicleInst.applyMods === 'function' && opts.ninebotMods) {
    try {
      vehicleInst.applyMods(opts.ninebotMods);
    } catch {
      /* ignore */
    }
  }

  // 1) 车漆与质感（按色号共享缓存材质，绝不修改共享原型原材质）
  const paintId = typeof m.paint === 'string' && m.paint ? m.paint : 'stock';
  const paintDef = getVehicleModItem('paint', paintId) || VEHICLE_MOD_PAINTS[0];
  if (!st.paintMeshes) st.paintMeshes = collectPaintableMeshes(root);
  if (st.paintId !== paintDef.id) {
    st.paintId = paintDef.id;
    for (let i = 0; i < st.paintMeshes.length; i++) {
      const mesh = st.paintMeshes[i];
      const orig = mesh.userData.__origModMat;
      if (!orig) continue;
      if (paintDef.id === 'stock') {
        mesh.material = orig;
      } else {
        mesh.material = getCachedPaintMaterial(paintDef, orig);
      }
    }
  }

  // 2) 柳州主题拉花 / 痛车（单 Mesh 双侧非镜像）
  const decalId = typeof m.decal === 'string' && m.decal ? m.decal : 'none';
  const decalDef = getVehicleModItem('decal', decalId) || VEHICLE_MOD_DECALS[0];
  if (st.decalId !== decalDef.id) {
    st.decalId = decalDef.id;
    st.decalMesh = detachChild(st.decalMesh);
    if (decalDef.id !== 'none') {
      const mesh = new THREE.Mesh(getSideDecalPairGeometry(vehicleId, anchor), getDecalMaterial(decalDef));
      mesh.name = 'LZVehicleLiveryDecal';
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.renderOrder = 3;
      mesh.userData.isVehicleModAttachment = true;
      mesh.userData.skipAnimeOutline = true;
      mesh.userData.obstacle = false; // collision-allow-passthrough: vehicle decal overlay
      st.holder.add(mesh);
      st.decalMesh = mesh;
    }
  }

  // 3) 动态 3D「桂B·XXXXX」车牌（前后合批 1 Mesh）
  const plateText = String(opts.plateText ?? m.plate ?? '').trim().slice(0, 14);
  const plateStyle = String(opts.plateStyle ?? m.plateStyle ?? 'blue').trim() || 'blue';
  if (st.plateText !== plateText || st.plateStyle !== plateStyle) {
    st.plateText = plateText;
    st.plateStyle = plateStyle;
    st.plateMesh = detachChild(st.plateMesh);
    if (plateText) {
      const mesh = new THREE.Mesh(getPlatePairGeometry(vehicleId, anchor), getPlateMaterial(plateText, plateStyle));
      mesh.name = 'LZVehicleCustomPlate';
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.renderOrder = 4;
      mesh.userData.isVehicleModAttachment = true;
      mesh.userData.skipAnimeOutline = true;
      mesh.userData.obstacle = false; // collision-allow-passthrough: vehicle license plate
      st.holder.add(mesh);
      st.plateMesh = mesh;
    }
  }

  // 4) 地面 AdditiveBlending 霓虹底盘氛围灯（0 动态光源）
  const glowId = typeof m.underglow === 'string' && m.underglow ? m.underglow : 'none';
  const glowDef = getVehicleModItem('underglow', glowId) || VEHICLE_MOD_UNDERGLOW[0];
  if (st.underglowId !== glowDef.id) {
    st.underglowId = glowDef.id;
    if (st.underglowMesh) {
      if (st.underglowAnimated && st.underglowMesh.material) {
        st.underglowMesh.material.dispose?.();
      }
      st.underglowMesh = detachChild(st.underglowMesh);
    }
    st.underglowAnimated = Boolean(glowDef.animated);
    if (glowDef.id !== 'none') {
      const mat = getUnderglowMaterial(glowDef);
      const mesh = new THREE.Mesh(getUnitUnderglowGeo(), mat);
      mesh.name = 'LZVehicleUnderglow';
      mesh.scale.set(anchor.glowW, 1, anchor.glowL);
      mesh.position.set(0, 0.028, 0);
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.renderOrder = 2;
      mesh.userData.isVehicleModAttachment = true;
      mesh.userData.skipAnimeOutline = true;
      mesh.userData.obstacle = false; // collision-allow-passthrough: vehicle underglow
      st.holder.add(mesh);
      st.underglowMesh = mesh;
      if (glowDef.animated) {
        st.underglowPrimaryCol = new THREE.Color(glowDef.hex || '#ccf73a');
        st.underglowSecondaryCol = new THREE.Color(glowDef.secondaryHex || '#f472b6');
      } else {
        st.underglowPrimaryCol = null;
        st.underglowSecondaryCol = null;
      }
    }
  }

  // 5) 竞技碳纤尾翼（aero_caliper / ecu_stage2_pro）
  const perfId = typeof m.perf === 'string' && m.perf ? m.perf : 'stock';
  const perfDef = getVehicleModItem('perf', perfId) || VEHICLE_MOD_PERF[0];
  if (st.perfId !== perfDef.id) {
    st.perfId = perfDef.id;
    st.spoilerMesh = detachChild(st.spoilerMesh);
    if (perfDef.hasSpoiler && anchor.spoiler) {
      const sGeo = getSpoilerGeometry(vehicleId, anchor);
      if (sGeo) {
        const mesh = new THREE.Mesh(sGeo, getSharedStallToonMat());
        mesh.name = 'LZVehicleAeroSpoiler';
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        mesh.userData.isVehicleModAttachment = true;
        mesh.userData.obstacle = false; // collision-allow-passthrough: vehicle aero spoiler
        st.holder.add(mesh);
        st.spoilerMesh = mesh;
      }
    }
  }

  // 6) 摆摊车 Lv.2–5 3D 外观升级件与碰撞标注
  const stallOpen =
    opts.stallOpen !== undefined
      ? Boolean(opts.stallOpen)
      : m.stallOpen !== undefined
        ? Boolean(m.stallOpen)
        : Boolean(vehicleInst.getStallOpen?.() || vehicleInst.getAwningOpen?.());
  const rawStallLevel = opts.stallLevel !== undefined ? opts.stallLevel : m.stallLevel;
  const stallLevel = isStallVehicle(vehicleId)
    ? Math.max(1, Math.min(5, Math.floor(Number(rawStallLevel) || 1)))
    : 1;

  if (isStallVehicle(vehicleId) && (st.stallLevel !== stallLevel || st.stallOpen !== stallOpen)) {
    const lvChanged = st.stallLevel !== stallLevel;
    st.stallLevel = stallLevel;
    st.stallOpen = stallOpen;

    if (lvChanged) {
      st.stallRoofFrameMesh = detachChild(st.stallRoofFrameMesh);
      st.stallRoofFaceMesh = detachChild(st.stallRoofFaceMesh);
      st.stallDeployMesh = detachChild(st.stallDeployMesh);
      if (st.stallAuraMesh) {
        st.stallAuraMesh.material?.dispose?.();
        st.stallAuraMesh = detachChild(st.stallAuraMesh);
      }

      if (stallLevel >= 2) {
        const isLv5 = stallLevel >= 5;
        const roofProto = getStallRoofSignPrototype(vehicleId, isLv5);
        const frame = new THREE.Mesh(roofProto.frameGeo, getSharedStallToonMat());
        frame.name = `LZStallRoofFrame_Lv${stallLevel}`;
        frame.castShadow = false;
        frame.receiveShadow = true;
        frame.userData.isVehicleModAttachment = true;
        frame.userData.obstacle = true;
        frame.userData.isThinBarrier = true;
        st.holder.add(frame);
        st.stallRoofFrameMesh = frame;

        const face = new THREE.Mesh(roofProto.faceGeo, getStallSignMaterial(vehicleId, isLv5));
        face.name = `LZStallRoofSign_Lv${stallLevel}`;
        face.castShadow = false;
        face.receiveShadow = false;
        face.userData.isVehicleModAttachment = true;
        face.userData.skipAnimeOutline = true;
        face.userData.obstacle = false; // collision-allow-passthrough: stall sign lettering overlay
        st.holder.add(face);
        st.stallRoofFaceMesh = face;
      }

      if (stallLevel >= 3) {
        const deployGeo = getStallDeployedPropsPrototype(vehicleId, stallLevel);
        if (deployGeo) {
          const propMesh = new THREE.Mesh(deployGeo, getSharedStallToonMat());
          propMesh.name = `LZStallDeployProps_Lv${stallLevel}`;
          propMesh.castShadow = false;
          propMesh.receiveShadow = true;
          propMesh.userData.isVehicleModAttachment = true;
          propMesh.userData.obstacle = true;
          propMesh.userData.isThinBarrier = true;
          st.holder.add(propMesh);
          st.stallDeployMesh = propMesh;
        }
      }

      if (stallLevel >= 5) {
        const auraMat = new THREE.MeshBasicMaterial({
          color: 0xfbbf24,
          transparent: true,
          opacity: 0.36,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
          toneMapped: false,
        });
        const aura = new THREE.Mesh(getStallMusicAuraGeo(), auraMat);
        aura.name = 'LZStallFlagshipAura';
        aura.position.set(0, 0.032, -0.35);
        aura.castShadow = false;
        aura.receiveShadow = false;
        aura.renderOrder = 2;
        aura.userData.isVehicleModAttachment = true;
        aura.userData.skipAnimeOutline = true;
        aura.userData.obstacle = false; // collision-allow-passthrough: stall music aura
        st.holder.add(aura);
        st.stallAuraMesh = aura;
      }
    }

    if (st.stallDeployMesh) st.stallDeployMesh.visible = stallOpen;
    if (st.stallAuraMesh) st.stallAuraMesh.visible = stallOpen;
  }

  return {
    vehicleId,
    paint: paintDef.id,
    decal: decalDef.id,
    underglow: glowDef.id,
    smoke: getVehicleSmokeId(m),
    horn: getVehicleHornId(m),
    perf: perfDef.id,
    plateText,
    plateStyle,
    stallLevel,
    stallOpen,
    expandedDims: isStallVehicle(vehicleId) ? getStallExpandedDims(vehicleId, stallLevel, stallOpen) : null,
  };
}

/**
 * 每帧轻量动态更新（呼吸底盘灯、变色龙激光漆时间与 Lv.5 摊位光环脉冲，0 GC）
 */
export function updateVehicleMods(vehicleInst, dt = 0, state = {}) {
  const root = vehicleInst?.group || vehicleInst?.root || vehicleInst;
  const st = root?.userData?.__lzVehicleModState;
  if (!st) return;

  const step = Math.min(0.1, Math.max(0, Number(dt) || 0));
  st.time += step;

  // 同步开摊显隐（若调用方直接切换了 setStallOpen 而未重调 applyVehicleMods）
  if (st.stallDeployMesh || st.stallAuraMesh) {
    const openNow =
      state.stallOpen !== undefined
        ? Boolean(state.stallOpen)
        : Boolean(vehicleInst?.getStallOpen?.() || vehicleInst?.getAwningOpen?.());
    if (openNow !== st.stallOpen) {
      st.stallOpen = openNow;
      if (st.stallDeployMesh) st.stallDeployMesh.visible = openNow;
      if (st.stallAuraMesh) st.stallAuraMesh.visible = openNow;
    }
  }

  // 呼吸渐变霓虹底盘灯
  if (st.underglowMesh && st.underglowAnimated && st.underglowPrimaryCol && st.underglowSecondaryCol) {
    const w = 0.5 + 0.5 * Math.sin(st.time * 2.6);
    st.underglowMesh.material.color.lerpColors(st.underglowPrimaryCol, st.underglowSecondaryCol, w);
    const nf = Number(state.nightFactor) || 0;
    st.underglowMesh.material.opacity = 0.44 + 0.24 * (0.5 + 0.5 * Math.sin(st.time * 4.0)) + nf * 0.14;
  }

  // 变色龙激光漆共享时间同步
  if (st.paintId === 'chameleon_laser' && st.paintMeshes?.length) {
    const u = st.paintMeshes[0]?.material?.userData?.lzModPaintUniforms;
    if (u?.uTime) u.uTime.value = st.time;
  }

  // Lv.5 五星主理人音乐招客光环脉冲
  if (st.stallAuraMesh && st.stallAuraMesh.visible) {
    const pulse = 1.0 + 0.06 * Math.sin(st.time * 3.2);
    st.stallAuraMesh.scale.set(pulse, 1, pulse);
    st.stallAuraMesh.material.opacity = 0.28 + 0.16 * (0.5 + 0.5 * Math.sin(st.time * 3.2));
  }
}

/**
 * 释放载具实例私有改装节点（严禁 dispose 全局共享缓存池资源）
 */
export function disposeVehicleMods(vehicleInst) {
  const root = vehicleInst?.group || vehicleInst?.root || vehicleInst;
  const st = root?.userData?.__lzVehicleModState;
  if (!st) return;
  if (st.underglowMesh && st.underglowAnimated) {
    st.underglowMesh.material?.dispose?.();
  }
  if (st.stallAuraMesh) {
    st.stallAuraMesh.material?.dispose?.();
  }
  if (st.paintMeshes) {
    for (const mesh of st.paintMeshes) {
      if (mesh?.userData?.__origModMat) {
        mesh.material = mesh.userData.__origModMat;
        delete mesh.userData.__origModMat;
      }
    }
  }
  if (st.holder?.parent) st.holder.parent.remove(st.holder);
  st.underglowMesh = null;
  st.stallAuraMesh = null;
  st.plateMesh = null;
  st.decalMesh = null;
  st.spoilerMesh = null;
  st.stallRoofFrameMesh = null;
  st.stallRoofFaceMesh = null;
  st.stallDeployMesh = null;
  st.paintMeshes = null;
  delete root.userData.__lzVehicleModState;
}

// =========================================================================
// 4. 操控修正与声音/彩烟辅助函数
// =========================================================================

/**
 * 结合载具底盘基础参数 + 九号专属 ECU + 全车通用性能套件返回最终物理操控配置
 * @param {string} vehicleId
 * @param {object} [mods]
 * @param {object} [ninebotMods]
 */
export function getModifiedVehicleHandling(vehicleId, mods = null, ninebotMods = null) {
  const base =
    vehicleId === 'ninebot' && ninebotMods
      ? getNinebotHandlingWithMods(ninebotMods)
      : getVehicleHandling(vehicleId);
  const perfId = typeof mods?.perf === 'string' && mods.perf ? mods.perf : 'stock';
  const perf = getVehicleModItem('perf', perfId);
  if (!perf || perf.id === 'stock') return base;

  const maxSpeedMult = Number(perf.maxSpeedMult) || 1;
  const boostMult = Number(perf.boostMult) || 1;
  const accelMult = Number(perf.accelMult) || 1;
  const gripMult = Number(perf.gripMult) || 1;

  return Object.freeze({
    ...base,
    maxSpeed: Number((base.maxSpeed * maxSpeedMult).toFixed(3)),
    boostSpeed: Number((base.boostSpeed * boostMult).toFixed(3)),
    accel: Number((base.accel * accelMult).toFixed(3)),
    brake: Number((base.brake * (1 + (gripMult - 1) * 0.75)).toFixed(3)),
    maxLatAccel: Number((base.maxLatAccel * gripMult).toFixed(3)),
    driftMaxLatAccel: Number((base.driftMaxLatAccel * (1 + (gripMult - 1) * 0.5)).toFixed(3)),
    perfId: perf.id,
  });
}

/**
 * 返回已装配的定制喇叭 ID（供 SoundEngine.playHorn(hornId) 与联机 honk 同步）
 * @param {object} [mods]
 */
export function getVehicleHornId(mods = null) {
  const id = typeof mods?.horn === 'string' && mods.horn ? mods.horn : 'stock';
  const def = getVehicleModItem('horn', id);
  return def ? def.id : 'stock';
}

/**
 * 返回已装配的漂移彩色胎烟 ID（供 DriftSmokeSystem.setSmokeColor 使用）
 * @param {object} [mods]
 */
export function getVehicleSmokeId(mods = null) {
  const id = typeof mods?.smoke === 'string' && mods.smoke ? mods.smoke : 'stock';
  const def = getVehicleModItem('smoke', id);
  return def ? def.id : 'stock';
}

export {
  VEHICLE_MOD_PAINTS,
  VEHICLE_MOD_DECALS,
  VEHICLE_MOD_UNDERGLOW,
  VEHICLE_MOD_SMOKE,
  VEHICLE_MOD_HORNS,
  VEHICLE_MOD_PERF,
  STALL_UPGRADE_TIERS,
};
