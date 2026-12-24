import * as THREE from 'three';
import { collectWarmupDraws, primeReadyPrograms, sortOpaque, sortNormals } from './SceneShaderWarmup.js';
import { createStaticMapMatrices } from './StaticMapMatrices.js';
import { fitCityOverview, cityFogRange } from './CityView.js';
import { parseQualityTier } from './QualityTier.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { ViewmodelPass } from './ViewmodelPass.js';
import { AnimeOutlinePass } from './AnimeOutlinePass.js';
import { SpeedBlurPass } from './SpeedBlurPass.js';
import { ClayToonMaterialLibrary } from './ClayToonMaterials.js';
import { setUrbanPBRMobileHybrid } from './UrbanPBRTextures.js';
import { splitMeshIntoTiles } from './DetailTiler.js';
import {
  QUALITY_PROFILES,
  RENDER_PREFS_STORAGE_KEY,
  detectClientPlatform,
  detectQualityTier,
  loadRenderPrefs,
  saveRenderPrefs,
  resolveEffectiveQualityProfile,
  resolveEffectiveShadowsEnabled,
} from './PerformanceManager.js';

/**
 * 纯正日式三渲二内核 × 百里柳江实时平面倒影 × 璀璨蓝调夜景渲染工作台引擎 (MapStudioEngine)
 * - 色彩管线：'toon' 模式采用 `THREE.NeutralToneMapping`（day 1.02 / sunset 0.98 / night 0.90），保留明澈高饱和日式动画色彩绝不发灰；
 *   'clay' 模式回落 `THREE.ACESFilmicToneMapping` (1.04) 保持 100% 棚拍纯白模质感
 * - 后处理链：`RenderPass → AnimeOutlinePass（屏幕空间 4-tap Roberts Cross 动漫钢笔墨线，大城三级距离衰减）→ UnrealBloomPass → OutputPass`
 *   （白膜模式与低配移动端自动旁路）
 * - 锐利日式动漫投影：`sunLight.shadow.radius = 1.15`；近景街角（`camera.y < 85m`）自动收紧阴影视锥至 `±95m`（4096 贴图下建筑/电线杆/单车/紫荆树影如刀刻般锐利）
 * - 完整保留真·实时江面平面反射（`registerWaterReflectionTarget`）与全套地标/精雕街角机位预设
 */

export const TIME_OF_DAY_ORDER = Object.freeze(['day', 'sunset', 'night']);

export const TIME_OF_DAY_PRESETS = Object.freeze({
  day: Object.freeze({
    id: 'day',
    label: '晴昼',
    sunDir: Object.freeze([-0.60, 0.56, 0.57]),
    sunColor: 0xfff3de,
    sunIntensity: 2.00,
    hemiSky: 0x86c8ff,
    hemiGround: 0xdcc8d6,
    hemiIntensity: 0.78,
    rimColor: 0xb4dcff,
    rimIntensity: 0.424,
    shadowTint: 0x5c76b8,
    background: 0x8bc9f8,
    fogColor: 0x9cbfdd,
    fogNear: 325,
    fogFar: 3450,
    exposure: 0.855,
    envIntensity: 0.76,
    nightGlow: 0.0,
    bloom: Object.freeze({
      threshold: 0.86,
      strength: 0.22,
      radius: 0.68,
    }),
    ibl: Object.freeze({
      zenith: 0x4a9ce8,
      midSky: 0x94cdf9,
      horizon: 0xc0d8e9,
      ground: 0xb0a2b2,
      sunColor: 0xfff7e4,
      sunIntensity: 3.4,
      cloudTint: 0xfffefb,
      cloudStrength: 0.40,
      cityGlow: 0.0,
      cityGlowColor: 0xffc896,
    }),
  }),
  sunset: Object.freeze({
    id: 'sunset',
    label: '日落',
    // 浪漫樱桃粉桃金黄金时刻：低角度暖桃金阳光 × 柔薰衣草蓝紫天光冷暖层次
    sunDir: Object.freeze([-0.86, 0.20, 0.47]),
    sunColor: 0xffb37a,
    sunIntensity: 2.41,
    hemiSky: 0x9498d8,
    hemiGround: 0xa47686,
    hemiIntensity: 0.70,
    rimColor: 0xffcca0,
    rimIntensity: 0.58,
    shadowTint: 0x585c9e,
    background: 0xea9aa8,
    fogColor: 0xf4baa8,
    fogNear: 260,
    fogFar: 2600,
    exposure: 0.958,
    envIntensity: 0.78,
    nightGlow: 0.38,
    bloom: Object.freeze({
      threshold: 0.74,
      strength: 0.36,
      radius: 0.72,
    }),
    ibl: Object.freeze({
      zenith: 0x3b4e9c,
      midSky: 0xe692ac,
      horizon: 0xffc88c,
      ground: 0x7c5c70,
      sunColor: 0xffd08a,
      sunIntensity: 3.8,
      cloudTint: 0xffe0c4,
      cloudStrength: 0.42,
      cityGlow: 0.1,
      cityGlowColor: 0xffa060,
    }),
  }),
  night: Object.freeze({
    id: 'night',
    label: '蓝调夜景',
    sunDir: Object.freeze([0.42, 0.58, -0.70]),
    sunColor: 0x7ea2e0,
    // 夜景的暖光来自路灯/橱窗（CityLightField）；月光偏清透蓝调，让暗部有形体又与暖光形成浪漫冷暖对比
    sunIntensity: 0.36,
    hemiSky: 0x4e6494,
    hemiGround: 0x3b384a,
    hemiIntensity: 0.38,
    rimColor: 0x3e5fa2,
    rimIntensity: 0.18,
    shadowTint: 0x101c3d,
    background: 0x0e1a36,
    fogColor: 0x162444,
    fogNear: 280,
    fogFar: 3000,
    exposure: 0.98,
    envIntensity: 0.12,
    nightGlow: 1.0,
    bloom: Object.freeze({
      threshold: 0.76,
      strength: 0.36,
      radius: 0.56,
    }),
    ibl: Object.freeze({
      zenith: 0x081328,
      midSky: 0x142646,
      horizon: 0x343b50,
      ground: 0x121018,
      sunColor: 0x8fb2f0,
      sunIntensity: 1.35,
      cloudTint: 0x283856,
      cloudStrength: 0.16,
      cityGlow: 0.48,
      cityGlowColor: 0xc99666,
    }),
  }),
});

const CLAY_SUN_DIRECTION = new THREE.Vector3(-0.48, 0.78, 0.40).normalize();
const CLAY_EXPOSURE = 1.04;
const CLAY_FOG = { fogNear: 5800, fogFar: 14500 };
const DEFAULT_WATER_Y = -1.7;
const REFLECTION_MAX_W_DESKTOP = 768;
const REFLECTION_MAX_H_DESKTOP = 432;
const REFLECTION_MAX_W_MOBILE = 448;
const REFLECTION_MAX_H_MOBILE = 252;
const REFLECTION_MAX_FAR = 2200;
const REFLECTION_SKIP_TOP_ROOTS = new Set([
  'LiujiangFishingSystem',
  'RiverRushCourse',
  'LiuzhouNpcSystem',
  'StreetPropsSystem',
  'O2OMerchantMarkers',
  'StreetBoardGamesSystem',
  'NightMarketRingToss',
  'GoldenAxisMicroLandmarks',
  'StreetSpeedTraps',
  'Day1SpatialGuide',
  'RoadNavLuminousRibbon',
  'LiuzhouWeatherParticles',
  'RemotePlayersRoot',
  'CompanionPetSystemRoot',
]);
// 倒影中完全被绿山实心山体/水波纹吸收的超高面数枝叶实例、路网细碎标线与内陆非滨江子群（主山体/塔楼/古阁/大桥/夜灯/烟花/游船倒影 100% 保留！）
const REFLECTION_SKIP_SUBMESH_RE =
  /^(?:MonorailCatwalkBrackets.*|BauhiniaFallingPetals|(?:Maanshan|Panlong|Yufeng)Forest(?:Canopy|DarkCanopy|MidCanopy|LightCanopy|Trunks).*|RiverTreeTrunks.*|.*LeavesNear|QingyunBlock|LiuzhouWenmiao|IndustrialMuseum|LiuzhouMuseum|LiuzhouCityHall|LiuzhouStreetRealismProps|WuxingWalkingStreet.*|WuxingFoodStreet.*|WuxingPedestrianStreetGroup|PeoplesSquare.*|YaobuAncientStreetsGroup|RoadCurbCreaseLines.*|RoadMarkings.*|RoadCurbs3D.*|DrainageGratesInstanced.*|Guardrail.*|ViaductMarkings.*|ViaductCreaseOutlines|.*_(?:Outlines|SignText|VerticalSigns|ShopWindows|Signage)(?:_Tile_.*)?)$/i;
const DEFAULT_COMPOSER_MAX_W = 2560;
const DEFAULT_COMPOSER_MAX_H = 1440;
const TICK_ERROR_LOG_INTERVAL_MS = 3000;
const STALE_TAB_GAP_MS = 500;
const FRAG_UNIFORM_VECTOR_BUDGET = 256;
const VERTEX_ONLY_UNIFORM_NAMES = new Set([
  'modelMatrix',
  'modelViewMatrix',
  'projectionMatrix',
  'normalMatrix',
  'boneMatrices',
  'bindMatrix',
  'bindMatrixInverse',
  'morphTargetInfluences',
  'morphTargetBaseInfluence',
  'instanceMatrix',
  'directionalShadowMatrix',
  'spotShadowMatrix',
  'pointShadowMatrix',
]);

// Three.js r174 WebGLAttributes.createBuffer 先捕获局部 array 再调用 gl.bufferData + onUploadCallback；
// 释放时替换为同构造函数的 0 字节共享 TypedArray（保留 attribute.count，绝不触发 null 引用崩溃或 dispose 报错）
const STATIC_CPU_EMPTY_ARRAYS = new Map([
  [Float32Array, new Float32Array(0)],
  [Float64Array, new Float64Array(0)],
  [Int8Array, new Int8Array(0)],
  [Uint8Array, new Uint8Array(0)],
  [Uint8ClampedArray, new Uint8ClampedArray(0)],
  [Int16Array, new Int16Array(0)],
  [Uint16Array, new Uint16Array(0)],
  [Int32Array, new Int32Array(0)],
  [Uint32Array, new Uint32Array(0)],
]);
const ATTRS_ONLY_SAFE_NAMES = new Set([
  'normal',
  'uv',
  'uv1',
  'uv2',
  'color',
  'tangent',
  'aBase',
  'aBaseY',
]);
const NOOP_UPLOAD_CB = () => {};
const NOOP_RAYCAST = () => {};

function getEmptyTypedArrayLike(arr) {
  if (!arr) return new Float32Array(0);
  const cached = STATIC_CPU_EMPTY_ARRAYS.get(arr.constructor);
  if (cached) return cached;
  try {
    const empty = new arr.constructor(0);
    STATIC_CPU_EMPTY_ARRAYS.set(arr.constructor, empty);
    return empty;
  } catch {
    return new Float32Array(0);
  }
}

export function createNormalQuantizeStats() {
  return {
    convertedAttrs: 0,
    convertedGeoms: 0,
    savedBytes: 0,
    savedMB: 0,
  };
}

/**
 * 通用无损静态法线 Int8 量化（Float32 12B/顶 -> WebGL2 硬件归一化 Int8BufferAttribute 3B/顶，CPU+GPU 双降 4×，视觉零损失）：
 * - 通过 WeakMap 自动去重共享 normal BufferAttribute（如 DetailTiler 分块），共享缓冲只量化一次；
 * - 跳过 SkinnedMesh、morphAttributes、DynamicDrawUsage/StreamDrawUsage、InterleavedBufferAttribute 与已是 Int8 的法线；
 * - 绝不触碰 position / index，100% 碰撞与可行走安全。
 */
export function quantizeStaticNormalsToInt8(root, opts = {}) {
  const stats = opts.stats || createNormalQuantizeStats();
  if (!root || typeof root.traverse !== 'function') return stats;
  const convertedMap = opts.cache instanceof WeakMap ? opts.cache : new WeakMap();

  root.traverse((node) => {
    if (!node || !node.isMesh || !node.geometry) return;
    if (node.isSkinnedMesh) return;
    if (node.morphTargetInfluences && node.morphTargetInfluences.length > 0) return;
    const ud = node.userData;
    if (ud && ud.keepFloatNormals === true) return;

    const geo = node.geometry;
    if (geo.userData && geo.userData.keepFloatNormals === true) return;
    if (geo.morphAttributes && Object.keys(geo.morphAttributes).length > 0) return;

    const norm = geo.attributes ? geo.attributes.normal : null;
    if (!norm) return;
    if (norm.isInterleavedBufferAttribute || norm.isGLBufferAttribute) return;
    if (norm._cpuReleased) return;
    if (norm.itemSize !== 3) return;
    if (norm.usage === THREE.DynamicDrawUsage || norm.usage === THREE.StreamDrawUsage) return;

    const cached = convertedMap.get(norm);
    if (cached) {
      geo.setAttribute('normal', cached);
      stats.convertedGeoms++;
      return;
    }

    const src = norm.array;
    if (!src || src instanceof Int8Array || !(src instanceof Float32Array) || src.length === 0) return;

    const len = src.length;
    const dst = new Int8Array(len);
    for (let i = 0; i < len; i++) {
      const v = src[i];
      dst[i] = v >= 1 ? 127 : v <= -1 ? -127 : Math.round(v * 127);
    }
    const nextAttr = new THREE.BufferAttribute(dst, 3, true);
    convertedMap.set(norm, nextAttr);
    geo.setAttribute('normal', nextAttr);

    stats.convertedAttrs++;
    stats.convertedGeoms++;
    stats.savedBytes += len * 3;
    stats.savedMB = Number((stats.savedBytes / 1048576).toFixed(2));
  });

  return stats;
}

export function createCpuReleaseStats() {
  return {
    armedMeshes: 0,
    armedFullMeshes: 0,
    armedAttrsOnlyMeshes: 0,
    armedAttrs: 0,
    armedBytes: 0,
    armedMB: 0,
    releasedAttrs: 0,
    releasedBytes: 0,
    releasedMB: 0,
  };
}

/**
 * 为静态网格挂载 GPU 上传后 CPU TypedArray 释放钩子（严格遵守碰撞/可行走安全规则）：
 * - attrsOnly：仅释放视觉属性（normal/uv/uv1/uv2/color/tangent/aBase/aBaseY），完整保留 position & index 供懒加载 MeshObstacleGrid/WorldCollision 使用；
 * - fullStatic：释放全部属性与 index（自动对 obstacle/walkable/extraObstacle/isThinBarrier 节点降级为 attrsOnly，绝不破坏碰撞与行走采样！）。
 * - 预先计算 boundingBox & boundingSphere，确保视锥裁剪永不再读取已释放的 position.array；
 * - fullStatic 释放 position 的网格挂空 raycast，防止调试 Raycaster 读到 0 长度数组。
 */
export function armStaticCpuBufferRelease(root, opts = {}) {
  const stats = opts.stats || createCpuReleaseStats();
  if (!root || typeof root.traverse !== 'function') return stats;

  const requestedMode =
    opts.mode === 'fullStatic'
      ? 'fullStatic'
      : opts.mode === 'respectUserData'
        ? 'attrsOnly'
        : 'attrsOnly';
  const strictAttrsOnly = opts.strictAttrsOnly === true;
  const respectMeshOverride = opts.respectMeshOverride !== false;

  const resolveNodeMode = (node) => {
    const ud = node.userData || null;
    if (ud && ud.keepCpuGeometry === true) return 'skip';
    const geo = node.geometry;
    if (geo && geo.userData && geo.userData.keepCpuGeometry === true) return 'skip';
    if (node.isSkinnedMesh) return 'skip';
    if (node.morphTargetInfluences && node.morphTargetInfluences.length > 0) return 'skip';
    if (geo && geo.morphAttributes && Object.keys(geo.morphAttributes).length > 0) return 'skip';

    let mode = requestedMode;
    if (respectMeshOverride && ud) {
      if (ud.cpuReleaseMode === 'skip') return 'skip';
      if (ud.cpuReleaseMode === 'attrsOnly') mode = 'attrsOnly';
      else if (ud.cpuReleaseMode === 'fullStatic' && !strictAttrsOnly) mode = 'fullStatic';
    }
    if (
      mode === 'fullStatic' &&
      ud &&
      (ud.obstacle === true ||
        ud.walkable === true ||
        ud.extraObstacle === true ||
        ud.isThinBarrier === true)
    ) {
      mode = 'attrsOnly';
    }
    return mode;
  };

  // Pass 1：先为本子树内所有 attrsOnly / skip 节点的 position & index 打上钉住标记，防止被共享缓冲误释
  const nodes = [];
  const walkCollect = (node, ancestorKeepCpu) => {
    if (!node) return;
    const keepCpu = ancestorKeepCpu || Boolean(node.userData && node.userData.keepCpuGeometry === true);
    if ((node.isMesh || node.isLineSegments || node.isLine || node.isPoints) && node.geometry) {
      const mode = keepCpu ? 'skip' : resolveNodeMode(node);
      if (mode !== 'fullStatic') {
        const g = node.geometry;
        if (g.attributes && g.attributes.position) g.attributes.position._cpuReleasePin = true;
        if (g.index) g.index._cpuReleasePin = true;
      }
      if (mode !== 'skip') {
        nodes.push({ node, mode });
      }
    }
    const ch = node.children;
    if (ch && ch.length > 0) {
      for (let i = 0; i < ch.length; i++) walkCollect(ch[i], keepCpu);
    }
  };
  walkCollect(root, false);

  const armAttr = (attr, isGeoCore) => {
    if (!attr || attr.isInterleavedBufferAttribute || attr.isGLBufferAttribute) return false;
    if (isGeoCore && attr._cpuReleasePin) return false;
    if (attr._cpuReleaseArmed || attr._cpuReleased) return false;
    const arr = attr.array;
    if (!arr || !Number.isFinite(arr.byteLength) || arr.byteLength <= 0) return false;
    if (attr.usage === THREE.DynamicDrawUsage || attr.usage === THREE.StreamDrawUsage) return false;

    const prevCb = typeof attr.onUploadCallback === 'function' ? attr.onUploadCallback : null;
    const emptyArr = getEmptyTypedArrayLike(arr);
    const armedLen = arr.byteLength;
    attr._cpuReleaseArmed = true;
    stats.armedAttrs++;
    stats.armedBytes += armedLen;

    attr.onUpload(function onStaticCpuBufferUploaded() {
      if (prevCb && prevCb !== NOOP_UPLOAD_CB) {
        try {
          prevCb.call(this);
        } catch {
          // ignore user upload callback error
        }
      }
      if (this._cpuReleased || this._cpuReleasePin) return;
      const bytesNow = this.array && Number.isFinite(this.array.byteLength) ? this.array.byteLength : 0;
      this.array = emptyArr;
      this._cpuReleased = true;
      this.onUploadCallback = NOOP_UPLOAD_CB;
      stats.releasedAttrs++;
      stats.releasedBytes += bytesNow;
      stats.releasedMB = Number((stats.releasedBytes / 1048576).toFixed(2));
    });
    return true;
  };

  // Pass 2：预计算包围盒/包围球并逐属性挂接上传释放回调
  for (let i = 0; i < nodes.length; i++) {
    const { node, mode } = nodes[i];
    const geo = node.geometry;
    const pos = geo.attributes ? geo.attributes.position : null;
    if (pos && pos.array && pos.array.length > 0 && !pos._cpuReleased) {
      if (!geo.boundingBox) {
        try {
          geo.computeBoundingBox();
        } catch {
          // ignore malformed geometry
        }
      }
      if (!geo.boundingSphere) {
        try {
          geo.computeBoundingSphere();
        } catch {
          // ignore malformed geometry
        }
      }
    }
    if (node.isInstancedMesh && !node.boundingSphere && geo.boundingSphere) {
      try {
        if (!node.boundingBox) node.computeBoundingBox();
        node.computeBoundingSphere();
      } catch {
        // ignore
      }
    }

    let armedAny = false;
    let armedPos = false;
    const attrs = geo.attributes;
    if (attrs) {
      const names = Object.keys(attrs);
      for (let k = 0; k < names.length; k++) {
        const name = names[k];
        if (mode === 'attrsOnly' && !ATTRS_ONLY_SAFE_NAMES.has(name)) continue;
        const isCore = name === 'position';
        if (armAttr(attrs[name], isCore)) {
          armedAny = true;
          if (isCore) armedPos = true;
        }
      }
    }
    if (mode === 'fullStatic' && geo.index) {
      if (armAttr(geo.index, true)) {
        armedAny = true;
      }
    }
    if (mode === 'fullStatic' && (armedPos || (pos && (pos._cpuReleaseArmed || pos._cpuReleased)))) {
      node.raycast = NOOP_RAYCAST;
    }
    if (armedAny) {
      stats.armedMeshes++;
      if (mode === 'fullStatic') stats.armedFullMeshes++;
      else stats.armedAttrsOnlyMeshes++;
    }
  }

  stats.armedMB = Number((stats.armedBytes / 1048576).toFixed(2));
  return stats;
}

export function detectIsMobileClient() {
  if (typeof window === 'undefined') return false;
  try {
    const search = window.location && typeof window.location.search === 'string' ? window.location.search : '';
    if (search) {
      const params = new URLSearchParams(search);
      const q = parseQualityTier(params.get('quality'));
      if (q === 'mobile') return true;
      if (q === 'high' || q === 'balanced') return false;
    }
    const platform = detectClientPlatform();
    return platform.isMobile;
  } catch {
    return false;
  }
}

const IBL_SKY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const IBL_SKY_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uZenith;
  uniform vec3 uMidSky;
  uniform vec3 uHorizon;
  uniform vec3 uGround;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform float uSunIntensity;
  uniform vec3 uCloudTint;
  uniform float uCloudStrength;
  uniform float uCityGlow;
  uniform vec3 uCityGlowColor;

  varying vec3 vDir;

  void main() {
    vec3 dir = normalize(vDir);
    vec3 sunDir = normalize(uSunDir);
    float h = dir.y;

    vec3 col;
    if (h >= 0.0) {
      float low = smoothstep(0.0, 0.24, h);
      float high = smoothstep(0.14, 0.86, pow(h, 0.62));
      col = mix(uHorizon, uMidSky, low);
      col = mix(col, uZenith, high);
    } else {
      float groundT = smoothstep(0.0, -0.35, h);
      col = mix(uHorizon * 0.78, uGround, groundT);
    }

    if (h > 0.04 && uCloudStrength > 0.005) {
      float az = atan(dir.z, dir.x);
      float band = sin(az * 4.0 + h * 9.0) * 0.5 + 0.5;
      float band2 = sin(az * 7.0 - h * 14.0 + 1.3) * 0.5 + 0.5;
      float cloudMask = smoothstep(0.42, 0.82, band * 0.6 + band2 * 0.4)
        * smoothstep(0.04, 0.22, h)
        * (1.0 - smoothstep(0.46, 0.86, h));
      col = mix(col, uCloudTint, cloudMask * uCloudStrength);
    }

    if (uCityGlow > 0.005) {
      float az = atan(dir.z, dir.x);
      float cityBand = exp(-abs(h - 0.02) * 14.0);
      float skylinePulse = 0.65 + 0.35 * sin(az * 11.0) * cos(az * 5.0 + 0.8);
      col += uCityGlowColor * cityBand * skylinePulse * uCityGlow * 0.45;
    }

    float sunCos = max(dot(dir, sunDir), 0.0);
    float mieHalo = pow(sunCos, 10.0) * 0.26 + pow(sunCos, 64.0) * 0.62;
    float sunSpot = smoothstep(0.992, 0.9985, sunCos);
    col += uSunColor * (mieHalo * 0.58 + sunSpot * uSunIntensity) * smoothstep(-0.08, 0.05, h);

    gl_FragColor = vec4(col, 1.0);
  }
`;

export const CAMERA_PRESETS = [
  {
    id: 'binjiang_boulevard_walk',
    label: '滨江东路 · 沿江花街视角',
    position: [-244.0, 8.2, 466.0],
    target: [-213.0, 1.5, 451.5],
  },
  {
    id: 'city_avenue_details',
    label: '主干道细节 · 龙城路沥青与行道树',
    position: [-561.5, 7.8, 132.0],
    target: [-566.5, 1.8, 72.0],
  },
  {
    id: 'maanshan_night_panorama',
    label: '马鞍山全景 · 实拍同款机位',
    position: [-480, 225, 1340],
    target: [-180, 14, -140],
  },
  {
    id: 'fountain_closeup',
    label: '柳江音乐喷泉 · 粒子特写',
    position: [-395, 22, 575],
    target: [-295, 14, 515],
  },
  {
    id: 'binjiang_street_diorama',
    label: '风情港上层 · 滨江观景平台',
    position: [-475.5, 16.0, 462.0],
    target: [-498.5, 9.2, 440.5],
  },
  {
    id: 'overview-topdown',
    label: '全城鸟瞰 · 7.4 × 6.0 km',
    ...fitCityOverview(),
  },
  {
    id: 'peninsula-aerial',
    label: '城中半岛 · 柳江两岸',
    position: [-1250, 1540, 1738],
    target: [-283, 0, -374],
  },
  {
    id: 'fengqing-embankment',
    label: '风情港 · 东门江岸驳岸',
    position: [-140, 145, 760],
    target: [-320, -2, 340],
  },
  {
    id: 'street-corner-closeup',
    label: '风情港街口 · 斑马线与洋紫荆',
    position: [-225, 12, 455],
    target: [-307, 0, 406],
  },
  {
    id: 'wenhui-approach',
    label: '文惠桥北岸 · 引道与驳岸衔接',
    position: [220, 95, 420],
    target: [90, -2, 235],
  },
  {
    id: 'maanshan-yufeng',
    label: '马鞍山 × 鱼峰山喀斯特山体',
    position: [-1120, 560, 2350],
    target: [-420, 45, 1380],
  },
  {
    id: 'yaobu-jinshajiao',
    label: '金沙角 · 窑埠东岸水系',
    position: [1480, 420, 520],
    target: [760, 0, -160],
  },
  {
    id: 'baisha-north',
    label: '北翼白沙段 · 柳江U湾',
    position: [1450, 720, -2650],
    target: [320, 0, -3550],
  },
  {
    id: 'feie-interchange',
    label: '飞鹅立交桥 · L1/L2/L3 多层互通',
    position: [-1560, 115, 1080],
    target: [-1710, 6, 945],
  },
  {
    id: 'tanzhong-interchange',
    label: '潭中立交桥 · 跨线与环岛',
    position: [-850, 161, -2260],
    target: [-693, 2, -2435],
  },
  {
    id: 's2-oldtown-pitched',
    label: '老城街巷 · 屋顶与沿街店面',
    position: [-78, 45, 22],
    target: [-28, 3, -24],
  },
  {
    id: 's2-shophouse-arcade',
    label: '五星街 · 骑楼柱廊与街角店铺',
    position: [-292, 6, 131],
    target: [-306, 3, 147],
  },
  {
    id: 's2-highrise-balconies',
    label: '城中住宅 · 楼顶遥望地王',
    position: [-1090, 55, -406],
    target: [-1052, 25, -504],
  },
  {
    id: 's2-modern-towers',
    label: '现代办公塔楼 · 退台裙房与幕墙立挺',
    position: [-485, 95, -1120],
    target: [-625, 85, -935],
  },
  {
    id: 's3-wenhui-bridge',
    label: '文惠桥 · 三孔双虹中承式拱桥',
    position: [440, 88, 520],
    target: [166, 18, 517],
  },
  {
    id: 's3-liujiang-bridge',
    label: '柳江大桥 · 四跨T型悬臂箱梁桥',
    position: [-380, 72, 650],
    target: [-596, 8, 657],
  },
  {
    id: 's3-baisha-bridge',
    label: '白沙大桥 · 柳州之门空间反U斜拉桥',
    position: [520, 115, -3520],
    target: [505, 42, -3853],
  },
  {
    id: 's3-liujiang-rail-bridge',
    label: '柳江铁桥 · 湘桂线12跨钢桁架桥',
    position: [-1640, 76, -260],
    target: [-1668, 14, -518],
  },
  {
    id: 's3-wenchang-bridge',
    label: '文昌大桥 · 五跨变截面箱梁与观景挑台',
    position: [660, 110, -610],
    target: [655, 22, -934],
  },
  {
    id: 's3-hongguang-bridge',
    label: '红光大桥 · 拱门双塔朱红悬索桥',
    position: [-1120, 105, 440],
    target: [-1386, 28, 258],
  },
  {
    id: 's3-huxi-bridge',
    label: '壶西大桥 · 纯白H形独塔双索面斜拉桥',
    position: [-1610, 95, -2190],
    target: [-1613, 28, -2476],
  },
  {
    id: 's3-hudong-bridge',
    label: '壶东大桥 · 五跨暖乳白开腹连拱桥',
    position: [390, 92, -2080],
    target: [391, 14, -2401],
  },
  {
    id: 's3-guangya-bridge',
    label: '广雅大桥 · 海鸥式双孔钢箱拱桥',
    position: [-1730, 105, -720],
    target: [-1730, 28, -1051],
  },
  {
    id: 's4-fq-overview',
    label: '风情港 · 全区滨江鸟瞰',
    position: [-140, 210, 770],
    target: [-420, 24, 385],
  },
  {
    id: 's4-fq-towers',
    label: '风情港 · 北四塔与双钻斜切幕墙',
    position: [-370, 118, 565],
    target: [-500, 56, 315],
  },
  {
    id: 's4-fq-plaza',
    label: '风情港 · 弧形大平台、玻璃展亭与影城',
    position: [-535, 58, 565],
    target: [-435, 11, 422],
  },
  {
    id: 's4-fq-gatehouse',
    label: '风情港 · 东口浮雕门楼与柳江路穿行',
    position: [-242, 16, 442],
    target: [-298, 6.5, 435],
  },
  {
    id: 's4-fq-market',
    label: '风情港 · 东夜市高台、牌坊与落地台阶',
    position: [-262, 52, 342],
    target: [-332, 4.5, 396],
  },
  {
    id: 's4-fq-fountain',
    label: '风情港 · 江面音乐喷泉浮台与三圆环',
    position: [-230, 56, 675],
    target: [-280, 1, 535],
  },
  {
    id: 's4-fq-bridge-link',
    label: '风情港 · 西端平台与柳江大桥北岸衔接',
    position: [-595, 58, 615],
    target: [-552, 4, 472],
  },
  {
    id: 's4-cbd-overview',
    label: '城中CBD · 地王步步高人民广场与五星全景',
    position: [-260, 290, -145],
    target: [-555, 42, -660],
  },
  {
    id: 's4-cbd-diwang',
    label: '地王国际财富中心 · 303m主塔与云顶停机坪',
    position: [-660, 360, -490],
    target: [-505, 145, -814],
  },
  {
    id: 's4-cbd-bubugao-bridge',
    label: '步步高广场 · 半圆中庭、穹顶与空中连廊',
    position: [-550, 56, -675],
    target: [-618, 13, -798],
  },
  {
    id: 's4-cbd-peoples-square',
    label: '柳州人民广场 · 礼仪中轴与百米音乐水池',
    position: [-522, 68, -295],
    target: [-551, 2, -545],
  },
  {
    id: 's4-cbd-wuxing-north',
    label: '五星步行街 · 五一路北口与解放南路',
    position: [-374, 9.5, -334],
    target: [-364, 3.2, -296],
  },
  {
    id: 's4-cbd-wuxing-food',
    label: '五星美食街 · 中山东路牌坊与两侧扶梯',
    position: [-295.6, 4.2, 129],
    target: [-301.3, 6.5, 104],
  },
  {
    id: 's4-yb-overview',
    label: '窑埠古镇 · 全景、龙城阁与百里柳江码头',
    position: [700, 185, -135],
    target: [1075, 10, -455],
  },
  {
    id: 's4-yb-longcheng',
    label: '龙城阁 · 46m五重飞檐抱厦宝阁与白石大踏步',
    position: [1055, 28, -305],
    target: [1131, 20, -337],
  },
  {
    id: 's4-yb-panlongshan',
    label: '窑埠龙城阁 · 蟠龙山绿林双塔与临江瀑布全景',
    position: [840, 118, -560],
    target: [1055, 32, -80],
  },
  {
    id: 's4-yb-panlong-gate',
    label: '蟠龙门楼 · 跨路券石城门与古渡口中轴',
    position: [1014, 14, -432],
    target: [1062, 7.5, -407],
  },
  {
    id: 's4-yb-pangu-plaza',
    label: '盘古文化广场 · 五重檐侗族鼓楼与古戏台',
    position: [1022, 26, -492],
    target: [1092, 6, -530],
  },
  {
    id: 's4-yb-qilou-street',
    label: '窑埠古街 · 青瓦骑楼柱廊与三叠级马头墙',
    position: [1096, 12, -393],
    target: [1165, 5, -380],
  },
  {
    id: 's4-yb-quay-ferry',
    label: '窑埠古渡 · 乌篷船与观江长廊',
    position: [949, 10, -387],
    target: [990, 0, -445],
  },
  {
    id: 'dongmen',
    label: '东门城楼 · 明代古城墙、古榕广场与东门古码头',
    position: [56, 15, 214],
    target: [45.5, 4, 178.6],
  },
  {
    id: 'maanshan',
    label: '马鞍山 · 178m 悬挑玻璃观景台、竖井电梯与城中天际线',
    position: [-242, 206, 1468],
    target: [-292, 174, 1408],
  },
  {
    id: 'yufeng',
    label: '鱼峰山 · 小龙潭双红亭、立鱼峰绝壁与空中观光索道',
    position: [-595, 28, 1385],
    target: [-725, 22, 1455],
  },
  {
    id: 'jinshajiao',
    label: '金沙角 · 船形观景台、波浪广场与滨江双沙滩',
    position: [468, 36, 72],
    target: [352, 1, -2],
  },
  {
    id: 'xilai-temple',
    label: '西来古寺 · 半圆放生台、青铜宝鼎与大雄宝殿',
    position: [-1435, 34, -128],
    target: [-1328, 6, -184],
  },
  {
    id: 'shiwu-east-gate',
    label: '市委东门 · 高挡墙挑台、滨江栈道与江心洲',
    position: [298, 28, -1458],
    target: [220, 3, -1518],
  },
  {
    id: 'baisha-sail-plaza',
    label: '白沙滨水广场 · 白沙大桥与码头',
    position: [742, 67, -3600],
    target: [569, 24, -3824],
  },
  {
    id: 'urban-residential',
    label: '住宅小区 · 保利大江郡大门、铁艺围墙与中庭',
    position: [78, 22, -2697],
    target: [34, 0, -2718],
  },
  {
    id: 'urban-school',
    label: '学校校园 · 柳州铁一中椭圆红跑道、球场与校门',
    position: [-2370, 95, 1465],
    target: [-2545, 0, 1595],
  },
  {
    id: 'urban-hospital',
    label: '医院院区 · 柳州市人民医院红十字门楼与雨棚',
    position: [2930, 56, -1615],
    target: [2895, 4, -1500],
  },
  {
    id: 'urban-mall',
    label: '城中万达广场 · 主入口与双塔',
    position: [2740, 42, -1945],
    target: [2650, 15, -1820],
  },
  {
    id: 'urban-gov',
    label: '柳州市政府 · 礼仪广场与叠水池',
    position: [1215, 66, -1224],
    target: [1216, 12, -1395],
  },
  {
    id: 'urban-plaza',
    label: '柳州体育中心 · 主场与训练馆',
    position: [1802, 145, -3667],
    target: [1972, 4, -3494],
  },
  {
    id: 'urban-station',
    label: '交通车站 · 柳州站站前广场、展翼大雨棚与候车岛',
    position: [-2610, 74, 885],
    target: [-2739, -2, 776],
  },
  {
    id: 'urban-park',
    label: '城市公园 · 柳侯公园绿茵、重檐凉亭与洋紫荆林',
    position: [-255, 72, -395],
    target: [-140, 2, -595],
  },
  {
    id: 's5-ghibli-skyline',
    label: '城中天际线 · 云影与热气球',
    position: [-420, 260, 880],
    target: [-260, 35, -180],
  },
  {
    id: 's5-liuhou-bauhinia',
    label: '柳侯公园 · 洋紫荆与林间步道',
    position: [-122, 26, -518],
    target: [-150, 2, -558],
  },
  {
    id: 's5-fengqing-o2o',
    label: '风情港 · 江岸花街与喷泉',
    position: [-257, 7, 437],
    target: [-295, 1, 449],
  },
  {
    id: 's5-yaobu-o2o',
    label: '窑埠古镇 · 盘古广场',
    position: [1072, 9.8, -504],
    target: [1090, 0.5, -522],
  },
];

// 兼容别名
const PRESET_ALIASES = Object.freeze({
  maanshan_panorama: 'maanshan_night_panorama',
  fengqing_riverfront: 'fengqing-embankment',
});

export class MapStudioEngine {
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this._options = options && typeof options === 'object' ? options : {};

    // 1. 平台与初始画质档位判定（手机默认 mobile、iPadOS/平板默认 balanced、PC 默认 high 100% 保持原画质）
    const platform = detectClientPlatform();
    this._platform = platform;
    this._isIPad = platform.isIPad;
    this._isTablet = platform.isTablet;
    this._isMobileDevice = platform.isMobile;
    const requestedQuality =
      typeof this._options.initialQuality === 'string'
        ? this._options.initialQuality.trim().toLowerCase()
        : '';
    this._qualityTier = QUALITY_PROFILES[requestedQuality]
      ? requestedQuality
      : detectQualityTier();
    this._qualityProfile = this._resolveEffectiveQualityProfile(QUALITY_PROFILES[this._qualityTier]);
    this._isMobileClient = this._qualityTier === 'mobile' || platform.isPhone;
    this._renderPrefs = loadRenderPrefs();
    this._shadowsEnabled = resolveEffectiveShadowsEnabled({
      tier: this._qualityTier,
      profile: this._qualityProfile,
      isMobileDevice: this._isMobileDevice,
      prefs: this._renderPrefs,
    });
    this._gpuRenderer = 'unknown';
    this._gpuVendor = 'unknown';
    this._isAppleGpu = false;
    this._appleGpuMsaaBypass = false;
    this._smaaPass = null;
    this._smaaEnabled = false;
    this._fxaaPass = null;
    this._fxaaEnabled = false;
    this._preRenderMobileEnforcer = null;
    this._skipRender = false;
    this._lastBackdropMs = null;
    this._detailFilters = new Set();
    this._afterRenderListeners = new Set();
    this._startedAtMs = null;
    this._lastTickPerfNow = 0;
    this._lastSimMs = 0;
    this._lastShadowMs = 0;
    this._lastRenderMs = 0;
    this._lastTailMs = 0;
    this._lastTotalWorkMs = 0;
    this._lastFrameIntervalMs = 0;
    this._lastMinimapMs = 0;
    this._minimapSampleSeq = 0;
    this._lastFrameStale = false;
    this._tabReturnedStale = false;
    this._onVisibilityChange = null;

    const initShaderTier = this._qualityProfile?.shaderQuality || this._qualityTier;
    // 手机/移动端启用混合高清 PBR（漫反射 512² + 凹凸 256² + 8× 各向异性），省下 ~50MB iOS IOSurface，PC 桌面保持 1024²/512²
    setUrbanPBRMobileHybrid(this._qualityTier === 'mobile' || Boolean(this._platform?.isPhone));
    this.materials = new ClayToonMaterialLibrary({ qualityTier: initShaderTier });

    this._timeOfDay = 'day';
    this._continuousAtmo = null;
    this._envBlendTarget = null;
    this._envBlendQuad = null;
    this._envBlendStep = -1;
    this._lastNightSyncVal = 0;
    this._lastWetness = -1;
    this._otherworldMix = 0;
    this._otherworldFogColor = new THREE.Color(0x11193d);
    this._otherworldBgColor = new THREE.Color(0x08102b);
    this._lastSunDirForShadow = new THREE.Vector3(...TIME_OF_DAY_PRESETS.day.sunDir).normalize();
    this._tmpPresetSunDir = new THREE.Vector3();
    // 倒影里看不出来的图层整层跳过：街道小道具、贴地路网、内陆小区/学校、高架桥细部、万象城/内陆雕像
    this._reflectionSkipLayers = [
      'StreetChunkStreamer',
      'RoadNetworkLayer',
      'UrbanDistrictsLayer',
      'ViaductAndCreekBridgeLayer',
      'PublicSchoolsLayer',
      'LiuzhouMixCLayer',
      'LiuZongyuanStatueLayer',
    ];
    this._reflectionSkipExtraCache = null;
    this._reflectionSkipExtraLayerCount = -1;
    this._timeOfDayListeners = new Set();
    this._contextListeners = new Set();
    this._envMaps = new Map();
    this._pmremGenerator = null;

    const initPostFxPref =
      this._renderPrefs && this._renderPrefs.postFxChosen === true
        ? Boolean(this._renderPrefs.postFx)
        : null;
    this._bloomEnabled =
      initPostFxPref !== null ? initPostFxPref : Boolean(this._qualityProfile.bloomEnabled);
    this._animeOutlineEnabled =
      initPostFxPref !== null ? initPostFxPref : Boolean(this._qualityProfile.animeOutlineEnabled);
    this._composer = null;
    this._renderPass = null;
    this._animeOutlinePass = null;
    this._bloomPass = null;
    this._outputPass = null;
    this._composerRenderTarget = null;
    this._composerMsaaSamplesUsed = null;
    this._postProcessingFailed = false;
    this._composerSize = new THREE.Vector2(0, 0);
    this._composerPixelRatio = 1;
    this._composerPhysicalSize = new THREE.Vector2(0, 0);
    this._tmpRendererSize = new THREE.Vector2();
    this._shadowFocusOverride = null;
    this._halfFloatRTSupported = null;
    this._fogCapNear = this._qualityTier === 'mobile' ? this._qualityProfile.fogNear : null;
    this._fogCapFar = this._qualityTier === 'mobile' ? this._qualityProfile.fogFar : null;

    // WebGL 上下文丢失/恢复与异常节流状态
    this._contextLost = false;
    this._wasRunningBeforeContextLost = false;
    this._contextOverlayEl = null;
    this._showContextLostOverlayEnabled = this._options.showContextLostOverlay !== false;
    this._disposed = false;
    this._tickErrorTimestamps = new Map();
    this._unsubModeChange = null;

    // 按需阴影更新追踪（避免静态/微动帧每帧重渲 2048×2048 阴影贴图）
    this._shadowLastTarget = new THREE.Vector3(Infinity, Infinity, Infinity);
    this._shadowLastDist = 0;
    this._shadowFrameCounter = 0;
    this._shadowDirty = true;
    this._shadowLastTime = -10;
    this._shadowFocusPrev = new THREE.Vector3();
    this._shadowFocusPrevTime = 0;
    this._shadowFocusSpeedEst = 0;
    this._drivingSpeedMps = 0;

    // GPU 径向速度模糊状态（仅在 Composer 激活档位运行，不中途开关 RT）
    this._speedBlurPass = null;
    this._speedBlurIntensity = 0;
    this._speedBlurCenterX = 0;
    this._speedBlurBoost = 0;

    // 帧时间滑动统计窗口（60 帧，用于 getStats 量化验收流畅度）
    this._frameTimes = new Float32Array(60);
    this._frameTimeIdx = 0;
    this._frameTimeCount = 0;
    this._lastFramePerfNow = 0;

    // 实时江面平面反射（Planar Reflection：仅 high 档默认开启，30Hz 隔帧 + 低空内陆视野门控）
    this._frameCount = 0;
    this._waterReflectionEnabled = Boolean(this._qualityProfile.waterReflectionEnabled);
    this._planarReflectionPaused = false;
    this._waterReflectionTargets = [];
    this._waterReflectionRT = null;
    this._waterReflectionRTSize = new THREE.Vector2(0, 0);
    this._waterReflectionCamera = new THREE.PerspectiveCamera();
    this._waterReflectionMatrix = new THREE.Matrix4();
    this._reflPlane = new THREE.Plane();
    this._reflNormal = new THREE.Vector3(0, 1, 0);
    this._reflOrigin = new THREE.Vector3(0, DEFAULT_WATER_Y, 0);
    this._reflCamWorldPos = new THREE.Vector3();
    this._reflRotMat = new THREE.Matrix4();
    this._reflLookAt = new THREE.Vector3();
    this._reflView = new THREE.Vector3();
    this._reflTarget = new THREE.Vector3();
    this._reflForward = new THREE.Vector3();
    this._reflClipPlane = new THREE.Vector4();
    this._reflQ = new THREE.Vector4();
    this._reflPrevNodes = [];
    this._reflPrevVis = [];
    this._reflLastUpdated = false;
    this._reflForceUpdate = true;
    this._reflSkippedByView = false;
    this._lastReflOtherworldMix = 0;
    this._cpuReleaseStats = createCpuReleaseStats();
    this._normalQuantizeStats = createNormalQuantizeStats();
    this._normalQuantizeCache = new WeakMap();

    this.scene = new THREE.Scene();
    const initDay = TIME_OF_DAY_PRESETS.day;
    const isClayInit = this.materials.mode === 'clay';
    const initPalette = this.materials.getPalette();
    this.scene.background = new THREE.Color(isClayInit ? initPalette.background : initDay.background);
    this.scene.fog = new THREE.Fog(
      isClayInit ? initPalette.fog : initDay.fogColor,
      isClayInit ? 5800 : initDay.fogNear,
      isClayInit ? 14500 : initDay.fogFar
    );

    // 独立图层总根节点
    this.staticMapMatrices = createStaticMapMatrices();
    this.mapRoot = new THREE.Group();
    this.mapRoot.name = 'LiuzhouMapRoot';
    this.scene.add(this.mapRoot);

    this.layers = new Map();

    // 渲染器构造带降级兜底：
    // 桌面端 WebGL2 后处理链使用离屏 MSAA RenderTarget，默认帧缓冲关闭 antialias 避免双份 MSAA 开销；
    // 手机/移动端与平板关闭默认帧缓冲 4× MSAA IOSurface（避免 iOS 1.75× DPR 下 ~90MB 三缓冲 MSAA IOSurface 触发 JetSam OOM）；
    // 失败时自动回退至保守参数（关 antialias / 默认功耗档），最大限度避免黑屏启动失败。
    const wantsComposer = this._animeOutlineEnabled || this._bloomEnabled;
    const canUseWebGL2Composer =
      wantsComposer && typeof WebGL2RenderingContext !== 'undefined';
    const primaryAntialias =
      !canUseWebGL2Composer &&
      !this._isTablet &&
      !this._platform?.isPhone &&
      this._qualityTier !== 'mobile';
    const primaryPowerPref = this._qualityTier === 'mobile' ? 'default' : 'high-performance';
    this.renderer = this._createWebGLRendererWithFallback({
      canvas: this.canvas,
      antialias: primaryAntialias,
      alpha: false,
      powerPreference: primaryPowerPref,
    });
    this.renderer.setOpaqueSort((a, b) => this.scene.overrideMaterial ? sortNormals(a, b) : sortOpaque(a, b));
    this._detectGpuCapabilities();
    const initMaxDpr = Number.isFinite(this._qualityProfile.maxDpr) ? this._qualityProfile.maxDpr : 1.5;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, initMaxDpr));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = isClayInit ? THREE.ACESFilmicToneMapping : THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = isClayInit
      ? CLAY_EXPOSURE
      : this._resolveEffectiveExposure(initDay.exposure, initDay.nightGlow || 0);
    this.renderer.shadowMap.enabled = this._shadowsEnabled;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = this._shadowsEnabled;
    if (
      typeof this.materials.applyMaxAnisotropy === 'function' &&
      this.renderer.capabilities &&
      typeof this.renderer.capabilities.getMaxAnisotropy === 'function'
    ) {
      const hwMaxAniso = this.renderer.capabilities.getMaxAnisotropy();
      this._hwMaxAnisotropy = hwMaxAniso;
      const tierAniso = Number.isFinite(this._qualityProfile.anisotropy) ? this._qualityProfile.anisotropy : 8;
      this.materials.applyMaxAnisotropy(Math.min(tierAniso, hwMaxAniso));
    } else {
      this._hwMaxAnisotropy = 8;
    }

    // 自由缩放相机（默认首帧落地滨江东路露天花街 binjiang_boulevard_walk，零遮挡）
    this.camera = new THREE.PerspectiveCamera(
      42,
      window.innerWidth / Math.max(1, window.innerHeight),
      1.0,
      24000
    );
    this.camera.position.set(-244.0, 8.2, 466.0);
    // 第一人称视角模型层（自己的车 / 手 / 身体）：独立近裁剪面叠加渲染，防穿模
    this.viewmodelPass = new ViewmodelPass(this.scene, this.camera);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.075;
    this.controls.enablePan = true;
    this.controls.screenSpacePanning = false;
    this.controls.minDistance = 1.5;
    this.controls.maxDistance = 4800;
    this._cityOverviewActive = false;
    this.controls.maxPolarAngle = Math.PI * 0.492;
    this.controls.zoomSpeed = 1.15;
    this.controls.rotateSpeed = 0.72;
    this.controls.panSpeed = 0.9;
    this.controls.target.set(-213.0, 1.5, 451.5);
    this.controls.update();

    this._sunDir = new THREE.Vector3(...initDay.sunDir).normalize();
    this._lastShadowFar = 0;
    this._setupLights(initPalette);
    // 移动端默认旁路 Composer：仅当描边或 Bloom 启用时才构建后处理 RT，避免闲置显存占用
    if (this._animeOutlineEnabled || this._bloomEnabled) {
      this._setupPostProcessing();
    }
    this._applyLightingAndAtmosphere();

    this._flight = null;
    this._clock = new THREE.Clock();
    this._lastRafMs = 0;
    this._elapsed = 0;
    this._tickListeners = new Set();
    this._rafId = null;
    this._paused = false;

    this._bindEvents();
    this._applyModeListener();
  }

  _resolveEffectiveQualityProfile(baseProfile) {
    return resolveEffectiveQualityProfile(baseProfile, {
      isPhone: Boolean(this._platform?.isPhone),
      isTablet: Boolean(this._isTablet),
    });
  }

  _createWebGLRendererWithFallback(primaryParams) {
    try {
      return new THREE.WebGLRenderer(primaryParams);
    } catch (primaryErr) {
      console.warn('[MapStudioEngine] Primary WebGLRenderer creation failed, retrying safe fallback:', primaryErr);
      try {
        // 回退低配模式，尽量避免 OOM / 驱动限制导致无法启动
        this._qualityTier = 'mobile';
        this._qualityProfile = QUALITY_PROFILES.mobile;
        this._isMobileClient = true;
        this._bloomEnabled = false;
        this._animeOutlineEnabled = false;
        this._waterReflectionEnabled = false;
        if (!this._renderPrefs?.shadowsChosen) {
          this._shadowsEnabled = false;
        }
        return new THREE.WebGLRenderer({
          canvas: primaryParams.canvas,
          antialias: false,
          alpha: false,
          powerPreference: 'default',
          failIfMajorPerformanceCaveat: false,
        });
      } catch (fallbackErr) {
        fallbackErr.webglFallbackFailed = true;
        throw fallbackErr;
      }
    }
  }

  _detectGpuCapabilities() {
    this._gpuRenderer = 'unknown';
    this._gpuVendor = 'unknown';
    this._isAppleGpu = false;
    const r = this.renderer;
    if (!r || typeof r.getContext !== 'function') return;
    try {
      const gl = r.getContext();
      if (!gl) return;
      let unmaskedRenderer = '';
      let unmaskedVendor = '';
      try {
        const dbg = gl.getExtension('WEBGL_debug_renderer_info');
        if (dbg) {
          unmaskedRenderer = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '');
          unmaskedVendor = String(gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) || '');
        }
      } catch {
        // WEBGL_debug_renderer_info may be blocked in privacy mode
      }
      const glRenderer = String(gl.getParameter(gl.RENDERER) || '');
      const glVendor = String(gl.getParameter(gl.VENDOR) || '');
      this._gpuRenderer = unmaskedRenderer || glRenderer || 'unknown';
      this._gpuVendor = unmaskedVendor || glVendor || 'unknown';

      const combined = `${unmaskedRenderer} ${unmaskedVendor} ${glRenderer} ${glVendor}`;
      const explicitApple = /Apple/i.test(combined);
      const isOtherVendor = /Intel|AMD|Radeon|NVIDIA|GeForce|SwiftShader|llvmpipe|Adreno|Mali|PowerVR/i.test(combined);
      const isMacPlatform =
        typeof navigator !== 'undefined' &&
        /Macintosh|Mac OS X/i.test(String(navigator.userAgent || ''));
      const isAngleMetal = /ANGLE.*Metal/i.test(combined);
      this._isAppleGpu = Boolean(
        explicitApple || (isAngleMetal && isMacPlatform && !isOtherVendor)
      );
    } catch {
      this._isAppleGpu = false;
    }
  }

  _resolveComposerConfig(profile = this._qualityProfile) {
    const dpr = typeof this.renderer?.getPixelRatio === 'function' ? this.renderer.getPixelRatio() : 1;
    const isWebGL2 = Boolean(this.renderer?.capabilities?.isWebGL2);
    const rtType = this._supportsHalfFloatRenderTarget() ? THREE.HalfFloatType : THREE.UnsignedByteType;
    if (this._platform?.isPhone) {
      // 手机端统一强制单采样 Composer（msaa=0、关闭 SMAA），启用轻量 FXAA 抗锯齿（0 额外 MSAA 显存）
      return {
        dpr,
        isWebGL2,
        rtType,
        rt1Samples: 0,
        appleGpuMsaaBypass: false,
        wantSmaa: false,
        wantFxaa: Boolean(typeof ShaderPass === 'function' && FXAAShader),
      };
    }
    const profileSamples = profile?.composerMsaaSamples;
    const defaultSamples = isWebGL2
      ? (typeof profileSamples === 'number' ? profileSamples : (dpr > 1.1 ? 2 : 4))
      : 0;
    const tier = profile?.id || this._qualityTier;
    // Apple Silicon (ANGLE Metal) 上 multisampled HalfFloat RT 存在 20–30ms/帧解析瓶颈：
    // high 档改为单采样 HDR + 后置 SMAA；非 Apple 桌面 GPU 100% 保持原 2×/4× MSAA
    const appleGpuMsaaBypass = Boolean(
      this._isAppleGpu &&
      isWebGL2 &&
      rtType === THREE.HalfFloatType &&
      tier === 'high' &&
      defaultSamples > 0
    );
    const rt1Samples = appleGpuMsaaBypass ? 0 : defaultSamples;
    const wantSmaa = Boolean(appleGpuMsaaBypass && typeof SMAAPass === 'function');
    return { dpr, isWebGL2, rtType, rt1Samples, appleGpuMsaaBypass, wantSmaa, wantFxaa: false };
  }

  _supportsHalfFloatRenderTarget() {
    if (this._halfFloatRTSupported !== null) return this._halfFloatRTSupported;
    const r = this.renderer;
    if (!r || typeof r.getContext !== 'function') {
      this._halfFloatRTSupported = false;
      return false;
    }
    try {
      const gl = r.getContext();
      if (!gl || typeof gl.getExtension !== 'function') {
        this._halfFloatRTSupported = false;
        return false;
      }
      const isWebGL2 = Boolean(r.capabilities && r.capabilities.isWebGL2);
      const hasHalfFloat = Boolean(gl.getExtension('EXT_color_buffer_half_float'));
      const hasFloat = isWebGL2 ? Boolean(gl.getExtension('EXT_color_buffer_float')) : false;
      this._halfFloatRTSupported = hasHalfFloat || hasFloat;
    } catch {
      this._halfFloatRTSupported = false;
    }
    return this._halfFloatRTSupported;
  }

  _computeComposerDimensions(w, h, dpr) {
    const rawMaxW = this._qualityProfile?.composerMaxWidth || DEFAULT_COMPOSER_MAX_W;
    const rawMaxH = this._qualityProfile?.composerMaxHeight || DEFAULT_COMPOSER_MAX_H;
    const maxW = this._platform?.isPhone ? Math.min(rawMaxW, 1440) : rawMaxW;
    const maxH = this._platform?.isPhone ? Math.min(rawMaxH, 1440) : rawMaxH;
    const rawW = Math.max(1, Math.floor(w * dpr));
    const rawH = Math.max(1, Math.floor(h * dpr));
    const scale = Math.min(1, maxW / rawW, maxH / rawH);
    const rtW = Math.max(1, Math.min(maxW, Math.floor(rawW * scale)));
    const rtH = Math.max(1, Math.min(maxH, Math.floor(rawH * scale)));
    const effectiveRatio = Math.max(0.25, Math.min(dpr, dpr * scale));
    const outlineW = Math.max(1, Math.min(w, rtW));
    const outlineH = Math.max(1, Math.min(h, rtH));
    return { rtW, rtH, effectiveRatio, outlineW, outlineH };
  }

  _setupLights(palette) {
    // 1. 半球天光：春日清透天蓝 × 薰衣草紫暖地反弹
    this.hemiLight = new THREE.HemisphereLight(
      palette.hemiSky,
      palette.hemiGround,
      palette.hemiIntensity
    );
    this.hemiLight.position.set(0, 1200, 0);
    this.scene.add(this.hemiLight);

    // 2. 主太阳光（按画质档位初始化阴影分辨率与柔和半径；PC high 保持 2048×2048 + radius 1.15）
    const initShadowSize = Math.min(
      this._qualityProfile?.shadowMapSize || 2048,
      this.renderer?.capabilities?.maxTextureSize || 4096
    );
    this.sunLight = new THREE.DirectionalLight(palette.sunColor, palette.sunIntensity);
    this.sunLight.castShadow = this._shadowsEnabled;
    this.sunLight.shadow.mapSize.set(initShadowSize, initShadowSize);
    this.sunLight.shadow.bias = -0.00028;
    this.sunLight.shadow.normalBias = 0.028;
    this.sunLight.shadow.radius = this._qualityProfile?.shadowRadius ?? 1.15;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // 3. 背侧自然天光轮廓补光
    this.rimLight = new THREE.DirectionalLight(palette.rimColor, palette.rimIntensity);
    this.rimLight.position.set(1800, 1250, -1650);
    this.scene.add(this.rimLight);

    this._updateDynamicShadowAndClip(true);
  }

  /**
   * 装配纯正日式三渲二后处理链：
   * EffectComposer(rt1=HDR MSAA+Depth, rt2=无MSAA无冗余深度) → RenderPass → AnimeOutlinePass(1×逻辑分辨率) → ViewmodelPass → UnrealBloomPass(半逻辑分辨率无Depth) → SpeedBlurPass → OutputPass
   * （纯白膜 'clay' 与移动端自动旁路直出并释放 RT）
   */
  _setupPostProcessing() {
    if (this._contextLost || !this.renderer || typeof this.renderer.getSize !== 'function') return;
    try {
      this.renderer.getSize(this._tmpRendererSize);
      const w = Math.max(1, Math.floor(this._tmpRendererSize.x));
      const h = Math.max(1, Math.floor(this._tmpRendererSize.y));
      const { dpr, rtType, rt1Samples, appleGpuMsaaBypass, wantSmaa, wantFxaa } = this._resolveComposerConfig(this._qualityProfile);

      const { rtW, rtH, effectiveRatio, outlineW, outlineH } = this._computeComposerDimensions(w, h, dpr);

      const rt1 = new THREE.WebGLRenderTarget(rtW, rtH, {
        type: rtType,
        samples: rt1Samples,
        depthBuffer: true,
        stencilBuffer: false,
      });
      rt1.texture.name = 'EffectComposer.rt1';

      const composer = new EffectComposer(this.renderer, rt1);
      // 销毁 EffectComposer 默认 clone 出来的冗余 MSAA+Depth renderTarget2，换为轻量化无 MSAA/无深度目标（直降 50% Composer 显存）
      if (composer.renderTarget2 && typeof composer.renderTarget2.dispose === 'function') {
        composer.renderTarget2.dispose();
      }
      const rt2 = new THREE.WebGLRenderTarget(rtW, rtH, {
        type: rtType,
        samples: 0,
        depthBuffer: false,
        stencilBuffer: false,
      });
      rt2.texture.name = 'EffectComposer.rt2';
      composer.renderTarget2 = rt2;
      composer.readBuffer = rt1;
      composer.writeBuffer = rt2;
      composer.setPixelRatio(effectiveRatio);
      composer.setSize(w, h);
      // 严控物理分辨率不因浮点击穿封顶上限
      rt1.setSize(rtW, rtH);
      rt2.setSize(rtW, rtH);

      const renderPass = new RenderPass(this.scene, this.camera);
      composer.addPass(renderPass);

      // AnimeOutlinePass 强制运行在 1× 逻辑 CSS 分辨率 (outlineW, outlineH)，省下 56–75% 填充像素
      const animeOutlinePass = new AnimeOutlinePass(this.scene, this.camera, outlineW, outlineH, rtType);
      animeOutlinePass.setLogicalSize(outlineW, outlineH);
      if (this._continuousAtmo) {
        animeOutlinePass.setAtmosphere(this._continuousAtmo);
      } else {
        animeOutlinePass.setTimeOfDay(this._timeOfDay);
      }
      animeOutlinePass.enabled = this._animeOutlineEnabled && this.materials.mode === 'toon';
      composer.addPass(animeOutlinePass);

      // 视角模型层：在世界与描边之后、泛光之前叠加（世界的描边线不会压到自己的手和车把上）
      composer.addPass(this.viewmodelPass);

      // Bloom 严格锁定半分辨率逻辑尺寸（修复 composer.addPass 覆写为 9× 全物理分辨率 Bug，并关闭全部 11 个内部 RT 的 depthBuffer）
      const bloomW = Math.max(1, Math.floor(outlineW * 0.5));
      const bloomH = Math.max(1, Math.floor(outlineH * 0.5));
      const dayBloom = (TIME_OF_DAY_PRESETS[this._timeOfDay] || TIME_OF_DAY_PRESETS.day).bloom;
      const bloomPass = new UnrealBloomPass(
        new THREE.Vector2(bloomW, bloomH),
        dayBloom.strength,
        dayBloom.radius,
        dayBloom.threshold
      );
      const stripBloomRTDepth = (target) => {
        if (!target) return;
        target.depthBuffer = false;
        target.stencilBuffer = false;
        if (target.texture && rtType !== THREE.HalfFloatType) {
          target.texture.type = rtType;
        }
      };
      stripBloomRTDepth(bloomPass.renderTargetBright);
      for (let i = 0; i < bloomPass.renderTargetsHorizontal.length; i++) {
        stripBloomRTDepth(bloomPass.renderTargetsHorizontal[i]);
      }
      for (let i = 0; i < bloomPass.renderTargetsVertical.length; i++) {
        stripBloomRTDepth(bloomPass.renderTargetsVertical[i]);
      }
      const origBloomSetSize = bloomPass.setSize.bind(bloomPass);
      bloomPass._setHalfLogicalSize = (logicalW, logicalH) => {
        origBloomSetSize(Math.max(1, Math.floor(logicalW * 0.5)), Math.max(1, Math.floor(logicalH * 0.5)));
      };
      // 阻止 EffectComposer.addPass() 与 composer.setSize() 乘 pixelRatio 放大 Bloom 金字塔
      bloomPass.setSize = () => {};
      bloomPass.enabled = this._isBloomActiveNow();
      composer.addPass(bloomPass);
      bloomPass._setHalfLogicalSize(outlineW, outlineH);

      // 径向速度模糊：位于 Bloom 之后、OutputPass 之前（uIntensity <= 0.004 自动旁路零开销）
      const speedBlurPass = new SpeedBlurPass();
      speedBlurPass.setParams(this._speedBlurIntensity, this._speedBlurCenterX, this._speedBlurBoost);
      composer.addPass(speedBlurPass);

      const outputPass = new OutputPass();
      composer.addPass(outputPass);

      let smaaPass = null;
      if (wantSmaa) {
        smaaPass = new SMAAPass(rtW, rtH);
        smaaPass.enabled = this.materials.mode === 'toon';
        composer.addPass(smaaPass);
        smaaPass.setSize(rtW, rtH);
      }

      let fxaaPass = null;
      if (!smaaPass && wantFxaa && typeof ShaderPass === 'function' && FXAAShader) {
        fxaaPass = new ShaderPass(FXAAShader);
        if (fxaaPass.uniforms?.resolution?.value) {
          fxaaPass.uniforms.resolution.value.set(1 / Math.max(1, rtW), 1 / Math.max(1, rtH));
        }
        fxaaPass.enabled = this.materials.mode === 'toon';
        composer.addPass(fxaaPass);
      }

      this._composerRenderTarget = rt1;
      this._composerMsaaSamplesUsed = rt1Samples;
      this._appleGpuMsaaBypass = appleGpuMsaaBypass;
      this._smaaPass = smaaPass;
      this._smaaEnabled = Boolean(smaaPass);
      this._fxaaPass = fxaaPass;
      this._fxaaEnabled = Boolean(fxaaPass);
      this._composer = composer;
      this._renderPass = renderPass;
      this._animeOutlinePass = animeOutlinePass;
      this._bloomPass = bloomPass;
      this._speedBlurPass = speedBlurPass;
      this._primeSpeedBlur = this._qualityTier !== 'mobile';
      this._outputPass = outputPass;
      this._composerSize.set(w, h);
      this._composerPixelRatio = dpr;
      this._composerPhysicalSize.set(rtW, rtH);
      this._applyOtherworldBloom();
    } catch (err) {
      console.warn('[MapStudioEngine] Post-processing setup skipped, using direct render:', err);
      this._postProcessingFailed = true;
      this._composer = null;
      this._animeOutlinePass = null;
      this._bloomPass = null;
      this._speedBlurPass = null;
      this._smaaPass = null;
      this._smaaEnabled = false;
      this._fxaaPass = null;
      this._fxaaEnabled = false;
      this._appleGpuMsaaBypass = false;
    }
  }

  _replaceComposerRt2(withDepth) {
    if (!this._composer || !this._composer.renderTarget1) return;
    const rt1 = this._composer.renderTarget1;
    const oldRt2 = this._composer.renderTarget2;
    if (oldRt2 && Boolean(oldRt2.depthBuffer) === Boolean(withDepth)) return;
    if (oldRt2 && typeof oldRt2.dispose === 'function') {
      oldRt2.dispose();
    }
    const nextRt2 = new THREE.WebGLRenderTarget(rt1.width, rt1.height, {
      type: rt1.texture ? rt1.texture.type : THREE.HalfFloatType,
      samples: 0,
      depthBuffer: Boolean(withDepth),
      stencilBuffer: false,
    });
    nextRt2.texture.name = 'EffectComposer.rt2';
    this._composer.renderTarget2 = nextRt2;
    this._composer.writeBuffer = nextRt2;
  }

  _ensurePostProcessing() {
    if (!this._composer && !this._postProcessingFailed && !this._contextLost) {
      this._setupPostProcessing();
    }
    return this._composer;
  }

  _syncComposerSize(force = false) {
    if (!this._composer || !this.renderer || typeof this.renderer.getSize !== 'function') return;
    this.renderer.getSize(this._tmpRendererSize);
    const w = Math.max(1, Math.floor(this._tmpRendererSize.x));
    const h = Math.max(1, Math.floor(this._tmpRendererSize.y));
    const dpr = typeof this.renderer.getPixelRatio === 'function' ? this.renderer.getPixelRatio() : 1;
    const { rtW, rtH, effectiveRatio, outlineW, outlineH } = this._computeComposerDimensions(w, h, dpr);

    if (
      force ||
      this._composerSize.x !== w ||
      this._composerSize.y !== h ||
      this._composerPhysicalSize.x !== rtW ||
      this._composerPhysicalSize.y !== rtH ||
      Math.abs(this._composerPixelRatio - dpr) > 0.001
    ) {
      this._composer.setPixelRatio(effectiveRatio);
      this._composer.setSize(w, h);
      if (this._composer.renderTarget1) this._composer.renderTarget1.setSize(rtW, rtH);
      if (this._composer.renderTarget2) this._composer.renderTarget2.setSize(rtW, rtH);
      if (this._animeOutlinePass) {
        // 严格锁定 1× 逻辑 CSS 分辨率（且不超封顶），防止 EffectComposer.setSize 按 pixelRatio 放大
        this._animeOutlinePass.setLogicalSize(outlineW, outlineH);
      }
      if (this._bloomPass) {
        // 锁定半分辨率逻辑尺寸，杜绝 EffectComposer 按 pixelRatio 放大 Bloom 金字塔
        if (typeof this._bloomPass._setHalfLogicalSize === 'function') {
          this._bloomPass._setHalfLogicalSize(outlineW, outlineH);
        } else {
          this._bloomPass.setSize(Math.max(1, Math.floor(outlineW * 0.5)), Math.max(1, Math.floor(outlineH * 0.5)));
        }
      }
      if (this._smaaPass) {
        this._smaaPass.setSize(rtW, rtH);
      }
      if (this._fxaaPass && this._fxaaPass.uniforms?.resolution?.value) {
        this._fxaaPass.uniforms.resolution.value.set(1 / Math.max(1, rtW), 1 / Math.max(1, rtH));
      }
      this._composerSize.set(w, h);
      this._composerPixelRatio = dpr;
      this._composerPhysicalSize.set(rtW, rtH);
    }
  }

  _isBloomActiveNow() {
    if (!this._bloomEnabled || this.materials.mode !== 'toon') return false;
    if (this._otherworldMix > 0.001) return true;
    if (this._continuousAtmo) {
      return this._continuousAtmo.bloomStrength > 0.001;
    }
    const preset = TIME_OF_DAY_PRESETS[this._timeOfDay] || TIME_OF_DAY_PRESETS.day;
    return Boolean(preset.bloom && preset.bloom.strength > 0.001);
  }

  _shouldUseComposer() {
    if (this.materials.mode !== 'toon') return false;
    const wantsComposer = this._animeOutlineEnabled || this._isBloomActiveNow();
    if (!wantsComposer) return false;
    if (!this._composer) this._ensurePostProcessing();
    return Boolean(this._composer);
  }

  setBloomEnabled(enabled) {
    this._bloomEnabled = Boolean(enabled);
    if (!this._bloomEnabled && !this._animeOutlineEnabled) {
      this.disposePostProcessing();
      return this._bloomEnabled;
    }
    if (this._bloomEnabled && !this._composer) {
      this._ensurePostProcessing();
    }
    if (this._bloomPass) {
      this._bloomPass.enabled = this._isBloomActiveNow();
    }
    return this._bloomEnabled;
  }

  isBloomEnabled() {
    return this._bloomEnabled;
  }

  setAnimeOutlineEnabled(enabled) {
    this._animeOutlineEnabled = Boolean(enabled);
    if (!this._bloomEnabled && !this._animeOutlineEnabled) {
      this.disposePostProcessing();
      return this._animeOutlineEnabled;
    }
    if (this._animeOutlineEnabled && !this._composer) {
      this._ensurePostProcessing();
    }
    if (this._animeOutlinePass) {
      this._animeOutlinePass.enabled = this._animeOutlineEnabled && this.materials.mode === 'toon';
    }
    return this._animeOutlineEnabled;
  }

  isAnimeOutlineEnabled() {
    return this._animeOutlineEnabled;
  }

  getPostFxEnabled() {
    return Boolean(this._animeOutlineEnabled || this._bloomEnabled);
  }

  /**
   * 联合开关「描边与泛光」（AnimeOutlinePass + UnrealBloomPass）：
   * - 开启时自动尊重当前平台与手机 <=1440px / msaa=0 安全 RT 封顶；
   * - 关闭时立刻释放 Composer RT 显存并直出默认帧缓冲；
   * - source === 'user' / 'manual' 或 userChosen === true 时持久化至 lz_render_prefs_v1。
   */
  _resolveEffectiveExposure(baseExposure, nightGlow = 0) {
    // 从街巷抬头进入连片白墙的高处，连续压低一点曝光。阴天和夜景保留原有暗部。
    const aerial = THREE.MathUtils.smoothstep(this.camera?.position.y ?? 0, 10, 83);
    const light = 1 - THREE.MathUtils.smoothstep(nightGlow, .06, .48);
    baseExposure *= 1 - .097 * aerial * light;
    if (
      this._qualityTier === 'mobile' &&
      this.materials?.mode === 'toon' &&
      !this._animeOutlineEnabled &&
      !this._isBloomActiveNow() &&
      nightGlow < 0.35
    ) {
      const dayWeight = 1 - Math.max(0, nightGlow) / 0.35;
      return baseExposure + 0.035 * dayWeight;
    }
    return baseExposure;
  }

  _syncDirectRenderExposure() {
    if (!this.renderer || !this.materials || this.materials.mode !== 'toon') return;
    const baseExp = this._continuousAtmo
      ? this._continuousAtmo.exposure
      : (TIME_OF_DAY_PRESETS[this._timeOfDay] || TIME_OF_DAY_PRESETS.day).exposure;
    const ng = this._continuousAtmo
      ? (Number(this._continuousAtmo.nightGlow) || 0)
      : ((TIME_OF_DAY_PRESETS[this._timeOfDay] || TIME_OF_DAY_PRESETS.day).nightGlow || 0);
    if (Number.isFinite(baseExp)) {
      this.renderer.toneMappingExposure = this._resolveEffectiveExposure(baseExp, ng);
    }
  }

  setPreRenderMobileEnforcer(fn) {
    this._preRenderMobileEnforcer = typeof fn === 'function' ? fn : null;
  }

  setPostFxEnabled(enabled, opts = {}) {
    const next = Boolean(enabled);
    const userChosen = Boolean(
      opts && (opts.userChosen === true || opts.source === 'user' || opts.source === 'manual')
    );
    if (userChosen) {
      this._renderPrefs = saveRenderPrefs({ postFxChosen: true, postFx: next });
    }
    this._animeOutlineEnabled = next;
    this._bloomEnabled = next;

    if (!next) {
      this.disposePostProcessing();
      this._smaaEnabled = false;
      this._fxaaEnabled = false;
      this._appleGpuMsaaBypass = false;
      this._syncDirectRenderExposure();
      return false;
    }

    const { rt1Samples: desiredSamples, appleGpuMsaaBypass, wantSmaa, wantFxaa } = this._resolveComposerConfig(this._qualityProfile);
    if (
      this._composer &&
      (this._composerMsaaSamplesUsed !== desiredSamples ||
        Boolean(this._smaaPass) !== wantSmaa ||
        Boolean(this._fxaaPass) !== wantFxaa)
    ) {
      this.disposePostProcessing();
    }
    if (!this._composer) {
      this._ensurePostProcessing();
    } else {
      this._appleGpuMsaaBypass = appleGpuMsaaBypass;
      this._smaaEnabled = Boolean(wantSmaa && this._smaaPass);
      this._fxaaEnabled = Boolean(wantFxaa && this._fxaaPass);
      this._syncComposerSize(true);
    }
    if (this._animeOutlinePass) {
      this._animeOutlinePass.enabled = this._animeOutlineEnabled && this.materials.mode === 'toon';
    }
    if (this._bloomPass) {
      this._bloomPass.enabled = this._isBloomActiveNow();
    }
    if (this._smaaPass) {
      this._smaaPass.enabled = this._smaaEnabled && this.materials.mode === 'toon';
    }
    if (this._fxaaPass) {
      this._fxaaPass.enabled = this._fxaaEnabled && this.materials.mode === 'toon';
    }
    this._syncDirectRenderExposure();
    return this.getPostFxEnabled();
  }

  /**
   * 统一接收画质档位配置（high / balanced / mobile），真正启停并 dispose 对应 RenderTarget、
   * 更新纹理各向异性、同步天空与材质轻量分支，彻底消除画质降级盲区。
   */
  applyQualityProfile(tierOrProfile, meta = {}) {
    const rawTier =
      typeof tierOrProfile === 'string'
        ? tierOrProfile.trim().toLowerCase()
        : (typeof tierOrProfile?.id === 'string' ? tierOrProfile.id.trim().toLowerCase() : this._qualityTier);
    const baseProfile = QUALITY_PROFILES[rawTier] || QUALITY_PROFILES.high;
    const nextProfile =
      tierOrProfile && typeof tierOrProfile === 'object'
        ? this._resolveEffectiveQualityProfile({ ...baseProfile, ...tierOrProfile })
        : this._resolveEffectiveQualityProfile(baseProfile);

    const isAutoDowngrade = Boolean(meta?.isAutoDowngrade || meta?.source === 'auto');
    const isExplicitQualityChoice = Boolean(
      meta?.userChosen === true || meta?.source === 'manual' || meta?.source === 'dev'
    );
    this._renderPrefs = isExplicitQualityChoice
      ? saveRenderPrefs({ qualityChosen: true })
      : loadRenderPrefs();

    this._qualityTier = nextProfile.id || rawTier || 'high';
    this._qualityProfile = nextProfile;
    this._isMobileClient = this._qualityTier === 'mobile' || this._platform.isPhone;

    // 1. 后处理链启停与 RT 释放/重建（自动降级模式严禁在盛典途中同步销毁/重建 Composer RT，防止卡顿冻结）
    const isInitApply = meta?.source === 'init';
    const honorPersistedPostFx = Boolean(isInitApply && this._renderPrefs?.postFxChosen === true);
    const wantBloom = honorPersistedPostFx
      ? Boolean(this._renderPrefs.postFx)
      : Boolean(nextProfile.bloomEnabled);
    const wantOutline = honorPersistedPostFx
      ? Boolean(this._renderPrefs.postFx)
      : Boolean(nextProfile.animeOutlineEnabled);
    if (isExplicitQualityChoice) {
      this._renderPrefs = saveRenderPrefs({
        qualityChosen: true,
        postFxChosen: false,
        postFx: Boolean(wantBloom || wantOutline),
      });
    }
    this._bloomEnabled = wantBloom;
    this._animeOutlineEnabled = wantOutline;

    if (!wantBloom && !wantOutline) {
      if (isAutoDowngrade) {
        if (this._animeOutlinePass) this._animeOutlinePass.enabled = false;
        if (this._bloomPass) this._bloomPass.enabled = false;
        if (this._smaaPass) this._smaaPass.enabled = false;
        if (this._fxaaPass) this._fxaaPass.enabled = false;
        this._smaaEnabled = false;
        this._fxaaEnabled = false;
        this._appleGpuMsaaBypass = false;
      } else {
        this.disposePostProcessing();
      }
    } else {
      const { rt1Samples: desiredSamples, appleGpuMsaaBypass, wantSmaa, wantFxaa } = this._resolveComposerConfig(nextProfile);
      if (
        !isAutoDowngrade &&
        this._composer &&
        (this._composerMsaaSamplesUsed !== desiredSamples ||
          Boolean(this._smaaPass) !== wantSmaa ||
          Boolean(this._fxaaPass) !== wantFxaa)
      ) {
        this.disposePostProcessing();
      }
      if (!this._composer) {
        this._ensurePostProcessing();
      } else {
        this._appleGpuMsaaBypass = appleGpuMsaaBypass;
        this._smaaEnabled = Boolean(wantSmaa && this._smaaPass);
        this._fxaaEnabled = Boolean(wantFxaa && this._fxaaPass);
        this._syncComposerSize(true);
      }
      if (this._animeOutlinePass) {
        this._animeOutlinePass.enabled = wantOutline && this.materials.mode === 'toon';
      }
      if (this._bloomPass) {
        this._bloomPass.enabled = this._isBloomActiveNow();
      }
      if (this._smaaPass) {
        this._smaaPass.enabled = this._smaaEnabled && this.materials.mode === 'toon';
      }
      if (this._fxaaPass) {
        this._fxaaPass.enabled = this._fxaaEnabled && this.materials.mode === 'toon';
      }
    }
    this._syncDirectRenderExposure();

    // 1B. 独立阴影偏好同步：用户显式切换过 shadowsChosen 时始终尊重，切画质档位绝不静默改回
    const wantShadows = resolveEffectiveShadowsEnabled({
      tier: this._qualityTier,
      profile: nextProfile,
      isMobileDevice: this._isMobileDevice,
      prefs: this._renderPrefs,
    });
    this.setShadowsEnabled(wantShadows, { source: 'profile', userChosen: false });

    // 2. 30Hz 平面水面反射启停与 RT 释放（保留已注册的水面目标以便切回 high 档时无缝恢复）
    const wantWaterRefl = Boolean(nextProfile.waterReflectionEnabled);
    this.setWaterReflectionEnabled(wantWaterRefl);

    // 3. 纹理各向异性过滤与 Shader 移动端分层降级（自动降级跳过同步全城着色器重编译与 PBR Canvas 重绘）
    if (this.materials) {
      const matTier = nextProfile.shaderQuality || this._qualityTier;
      if (typeof this.materials.setQualityTier === 'function') {
        this.materials.setQualityTier(matTier, this._hwMaxAnisotropy, { isAutoDowngrade });
      }
      if (
        !isAutoDowngrade &&
        typeof this.materials.applyMaxAnisotropy === 'function' &&
        Number.isFinite(nextProfile.anisotropy)
      ) {
        this.materials.applyMaxAnisotropy(Math.min(nextProfile.anisotropy, this._hwMaxAnisotropy || 8));
      }
    }
    const skyLayer = this.layers.get('GhibliSkyAndAtmosphere');
    if (skyLayer && skyLayer.userData && typeof skyLayer.userData.setQualityTier === 'function') {
      skyLayer.userData.setQualityTier(this._qualityTier, { isAutoDowngrade });
    }

    // 4. 统一雾距封顶（消除 PerformanceManager 与 _applyAtmosphericFog 的每帧覆写冲突）
    if (this._qualityTier === 'mobile') {
      this.setFogCap(nextProfile.fogNear, nextProfile.fogFar);
    } else {
      this.setFogCap(null, null);
    }
    return this._qualityTier;
  }

  setQualityTier(tier, meta = { source: 'manual' }) {
    return this.applyQualityProfile(tier, meta);
  }

  getQualityTier() {
    return this._qualityTier;
  }

  setFogCap(maxNear = null, maxFar = null) {
    const nextNear = Number.isFinite(maxNear) ? maxNear : null;
    const nextFar = Number.isFinite(maxFar) ? maxFar : null;
    if (this._fogCapNear === nextNear && this._fogCapFar === nextFar) return;
    this._fogCapNear = nextNear;
    this._fogCapFar = nextFar;
    this._applyAtmosphericFog();
  }

  /**
   * 设置加速径向速度模糊（仅在 Composer 已启用时运行 GPU Pass，不在低画质直出档强开 RT）
   */
  setSpeedBlur(intensity, centerXOffset = 0, boost = 0) {
    this._speedBlurIntensity = THREE.MathUtils.clamp(Number(intensity) || 0, 0, 1);
    this._speedBlurCenterX = THREE.MathUtils.clamp(Number(centerXOffset) || 0, -0.14, 0.14);
    this._speedBlurBoost = THREE.MathUtils.clamp(Number(boost) || 0, 0, 1);
    if (this._speedBlurPass) {
      this._speedBlurPass.setParams(this._speedBlurIntensity, this._speedBlurCenterX, this._speedBlurBoost);
    }
    return this._speedBlurIntensity;
  }

  getSpeedBlur() {
    return this._speedBlurIntensity;
  }

  /**
   * 通知引擎当前驾驶速度（m/s），用于自动放宽阴影刷新节流与江面倒影更新频率，彻底压平高速帧时抖动
   */
  setDrivingHint(speedMps) {
    const v = Number(speedMps);
    this._drivingSpeedMps = Number.isFinite(v) ? Math.max(0, v) : 0;
  }

  setWaterReflectionEnabled(enabled) {
    this._waterReflectionEnabled = Boolean(enabled);
    if (!this._waterReflectionEnabled) {
      this._notifyWaterReflectionCleared();
      this._disposeWaterReflectionRTOnly();
    } else if (this._waterReflectionTargets.length > 0 && !this._contextLost) {
      this._ensureWaterReflectionRT();
      this._reflForceUpdate = true;
    }
    return this._waterReflectionEnabled;
  }

  isWaterReflectionEnabled() {
    return this._waterReflectionEnabled;
  }

  /**
   * 临时暂停/恢复实时江面平面反射 Pass（封闭室内房间暂停时保留最后有效 RT 且零 GPU Pass，恢复时强制刷新）
   */
  setPlanarReflectionPaused(paused) {
    const next = Boolean(paused);
    if (this._planarReflectionPaused === next) return this._planarReflectionPaused;
    this._planarReflectionPaused = next;
    if (this._animeOutlinePass && typeof this._animeOutlinePass.setIndoorMode === 'function') {
      this._animeOutlinePass.setIndoorMode(next);
    }
    if (!next) {
      this._reflForceUpdate = true;
    }
    return this._planarReflectionPaused;
  }

  isPlanarReflectionPaused() {
    return this._planarReflectionPaused;
  }

  _disposeWaterReflectionRTOnly() {
    if (this._waterReflectionRT) {
      this._waterReflectionRT.dispose();
      this._waterReflectionRT = null;
    }
    this._waterReflectionRTSize.set(0, 0);
    this._reflLastUpdated = false;
  }

  /**
   * 注册柳江水面实时平面反射目标（Planar Reflection）
   * @param {THREE.Object3D | THREE.Object3D[]} waterMesh
   * @param {(texture: THREE.Texture | null, reflectionMatrix: THREE.Matrix4, strength: number) => void} [onUpdate]
   * @param {{ waterY?: number, clipBias?: number }} [opts]
   * @returns {() => void}
   */
  registerWaterReflectionTarget(waterMesh, onUpdate = null, opts = {}) {
    const meshes = Array.isArray(waterMesh)
      ? waterMesh.filter(Boolean)
      : (waterMesh ? [waterMesh] : []);
    const waterY = typeof opts.waterY === 'number' && Number.isFinite(opts.waterY)
      ? opts.waterY
      : DEFAULT_WATER_Y;
    const clipBias = typeof opts.clipBias === 'number' && Number.isFinite(opts.clipBias)
      ? opts.clipBias
      : 0.002;

    const entry = {
      meshes,
      onUpdate: typeof onUpdate === 'function' ? onUpdate : null,
      waterY,
      clipBias,
    };
    this._waterReflectionTargets.push(entry);
    if (this._waterReflectionEnabled && !this._contextLost) {
      this._ensureWaterReflectionRT();
    } else if (entry.onUpdate) {
      entry.onUpdate(null, this._waterReflectionMatrix, 0.0);
    }

    return () => {
      const idx = this._waterReflectionTargets.indexOf(entry);
      if (idx !== -1) this._waterReflectionTargets.splice(idx, 1);
    };
  }

  _ensureWaterReflectionRT() {
    if (this._contextLost || !this._waterReflectionEnabled || !this.renderer || typeof this.renderer.getSize !== 'function') {
      return null;
    }
    this.renderer.getSize(this._tmpRendererSize);
    const maxW = this._isMobileClient ? REFLECTION_MAX_W_MOBILE : REFLECTION_MAX_W_DESKTOP;
    const maxH = this._isMobileClient ? REFLECTION_MAX_H_MOBILE : REFLECTION_MAX_H_DESKTOP;
    const w = Math.min(maxW, Math.max(256, Math.floor(this._tmpRendererSize.x * 0.42)));
    const h = Math.min(maxH, Math.max(144, Math.floor(this._tmpRendererSize.y * 0.42)));

    if (!this._waterReflectionRT) {
      const rtType = this._supportsHalfFloatRenderTarget() ? THREE.HalfFloatType : THREE.UnsignedByteType;
      this._waterReflectionRT = new THREE.WebGLRenderTarget(w, h, {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        type: rtType,
        depthBuffer: true,
        stencilBuffer: false,
      });
      this._waterReflectionRT.texture.name = 'LiujiangPlanarReflection';
      this._waterReflectionRT.texture.generateMipmaps = false;
      this._waterReflectionRTSize.set(w, h);
    } else if (this._waterReflectionRTSize.x !== w || this._waterReflectionRTSize.y !== h) {
      this._waterReflectionRT.setSize(w, h);
      this._waterReflectionRTSize.set(w, h);
    }
    return this._waterReflectionRT;
  }

  _notifyWaterReflectionCleared() {
    this._reflLastUpdated = false;
    for (let i = 0; i < this._waterReflectionTargets.length; i++) {
      const entry = this._waterReflectionTargets[i];
      if (entry.onUpdate) {
        entry.onUpdate(null, this._waterReflectionMatrix, 0.0);
      }
    }
  }

  _isRiverLikelyOutOfView(camPos, waterY) {
    // 1. 低空仰视天空时水面必然位于视锥底边以下
    this._reflRotMat.extractRotation(this.camera.matrixWorld);
    this._reflForward.set(0, 0, -1).applyMatrix4(this._reflRotMat);
    if (camPos.y > waterY + 2.0 && this._reflForward.y > 0.42) {
      return true;
    }

    // 2. 低空身处城中半岛内陆核心街道（四周高楼密集遮挡柳江两岸），直接跳过整场反射 Pass
    if (camPos.y < 28.0) {
      const cx = camPos.x;
      const cz = camPos.z;
      const tx = this.controls && this.controls.target ? this.controls.target.x : cx;
      const tz = this.controls && this.controls.target ? this.controls.target.z : cz;
      const camInland = cx > -820 && cx < 60 && cz > -1850 && cz < 320;
      const targetInland = tx > -860 && tx < 100 && tz > -1920 && tz < 360;
      if (camInland && targetInland) {
        return true;
      }
    }
    return false;
  }

  _renderWaterReflectionPass() {
    if (
      this._contextLost ||
      !this._waterReflectionEnabled ||
      this._waterReflectionTargets.length === 0 ||
      this.materials.mode !== 'toon' ||
      !this.renderer ||
      typeof this.renderer.getRenderTarget !== 'function'
    ) {
      this._reflSkippedByView = false;
      if (this._reflLastUpdated) {
        this._notifyWaterReflectionCleared();
      }
      return;
    }

    // 封闭室内等暂停态：直接跳过整个平面反射 Pass（保留已有 RT 零 GPU 开销，恢复时立即强制刷新）
    if (this._planarReflectionPaused) {
      return;
    }

    const rt = this._ensureWaterReflectionRT();
    if (!rt) return;

    this.camera.updateMatrixWorld();
    const waterY = this._waterReflectionTargets[0].waterY;
    const clipBias = this._waterReflectionTargets[0].clipBias;

    this._reflCamWorldPos.setFromMatrixPosition(this.camera.matrixWorld);
    if (this._reflCamWorldPos.y <= waterY + 0.05) {
      this._reflSkippedByView = false;
      this._notifyWaterReflectionCleared();
      return;
    }

    // 视野门控：低空内陆街道/仰视天空明显不含江面时跳过反射 Pass
    if (this._isRiverLikelyOutOfView(this._reflCamWorldPos, waterY)) {
      this._reflSkippedByView = true;
      return;
    }
    this._reflSkippedByView = false;

    // 常规每 3 帧 1 次；高速驾驶（>10m/s）每 4 帧 1 次；高海拔山顶/航拍（camY > 110m，江面远距水波倒影变化极缓）每 6 帧 1 次，彻底消除 GPU 峰值抖动
    const reflSkipPeriod =
      this._reflCamWorldPos.y > 110.0 ? 6 : (this._drivingSpeedMps > 10.0 ? 4 : 3);
    if (!this._reflForceUpdate && this._reflLastUpdated && (this._frameCount % reflSkipPeriod) !== 0) {
      return;
    }
    this._reflForceUpdate = false;

    const normal = this._reflNormal.set(0, 1, 0);
    const origin = this._reflOrigin.set(0, waterY, 0);

    this._reflView.subVectors(origin, this._reflCamWorldPos);
    this._reflView.reflect(normal).negate().add(origin);

    this._reflRotMat.extractRotation(this.camera.matrixWorld);
    this._reflLookAt.set(0, 0, -1).applyMatrix4(this._reflRotMat).add(this._reflCamWorldPos);

    this._reflTarget.subVectors(origin, this._reflLookAt);
    this._reflTarget.reflect(normal).negate().add(origin);

    const vCam = this._waterReflectionCamera;
    vCam.fov = this.camera.fov;
    vCam.aspect = this.camera.aspect;
    vCam.near = this.camera.near;
    vCam.far = Math.min(this.camera.far, REFLECTION_MAX_FAR);
    vCam.position.copy(this._reflView);
    vCam.up.set(0, 1, 0).applyMatrix4(this._reflRotMat).reflect(normal);
    vCam.lookAt(this._reflTarget);
    vCam.updateMatrixWorld();
    vCam.updateProjectionMatrix();

    this._waterReflectionMatrix.set(
      0.5, 0.0, 0.0, 0.5,
      0.0, 0.5, 0.0, 0.5,
      0.0, 0.0, 0.5, 0.5,
      0.0, 0.0, 0.0, 1.0
    );
    this._waterReflectionMatrix.multiply(vCam.projectionMatrix);
    this._waterReflectionMatrix.multiply(vCam.matrixWorldInverse);

    // Lengyel 斜截近平面裁剪（剔除水面以下河床/桥墩）
    this._reflPlane.setFromNormalAndCoplanarPoint(normal, origin);
    this._reflPlane.applyMatrix4(vCam.matrixWorldInverse);
    this._reflClipPlane.set(
      this._reflPlane.normal.x,
      this._reflPlane.normal.y,
      this._reflPlane.normal.z,
      this._reflPlane.constant
    );

    const pm = vCam.projectionMatrix.elements;
    this._reflQ.set(
      (Math.sign(this._reflClipPlane.x) + pm[8]) / pm[0],
      (Math.sign(this._reflClipPlane.y) + pm[9]) / pm[5],
      -1.0,
      (1.0 + pm[10]) / pm[14]
    );
    const dotClipQ = this._reflClipPlane.dot(this._reflQ);
    if (Number.isFinite(dotClipQ) && Math.abs(dotClipQ) > 1e-6) {
      this._reflClipPlane.multiplyScalar(2.0 / dotClipQ);
      pm[2] = this._reflClipPlane.x;
      pm[6] = this._reflClipPlane.y;
      pm[10] = this._reflClipPlane.z + 1.0 - clipBias;
      pm[14] = this._reflClipPlane.w;
    }

    // 临时隐藏水面本身及细微街具图层（StreetChunkStreamer），复用 scratch 数组避免每 2 帧 GC 分配
    const prevNodes = this._reflPrevNodes;
    const prevVis = this._reflPrevVis;
    prevNodes.length = 0;
    prevVis.length = 0;
    for (let i = 0; i < this._waterReflectionTargets.length; i++) {
      const meshes = this._waterReflectionTargets[i].meshes;
      for (let j = 0; j < meshes.length; j++) {
        const m = meshes[j];
        prevNodes.push(m);
        prevVis.push(m.visible);
        m.visible = false;
      }
    }
    // 倒影里看不出来的图层整层跳过：街道小道具、贴地路网、内陆小区/学校、高架等
    for (let i = 0; i < this._reflectionSkipLayers.length; i++) {
      const layer = this.layers.get(this._reflectionSkipLayers[i]);
      if (layer && layer.visible) {
        prevNodes.push(layer);
        prevVis.push(true);
        layer.visible = false;
      }
    }
    // 缓存超高面数但在水波倒影中不可见的林冠/树干/内陆非滨江子群（仅图层变更时扫描一次，零每帧遍历开销）
    if (this._reflectionSkipExtraLayerCount !== this.layers.size || !this._reflectionSkipExtraCache) {
      const list = [];
      const walkReflSkip = (node) => {
        if (!node) return;
        const n = typeof node.name === 'string' ? node.name : '';
        if (n && REFLECTION_SKIP_SUBMESH_RE.test(n)) {
          list.push(node);
          return;
        }
        const ch = node.children;
        if (ch && ch.length > 0) {
          for (let k = 0; k < ch.length; k++) walkReflSkip(ch[k]);
        }
      };
      walkReflSkip(this.mapRoot);
      this._reflectionSkipExtraCache = list;
      this._reflectionSkipExtraLayerCount = this.layers.size;
    }
    for (let i = 0; i < this._reflectionSkipExtraCache.length; i++) {
      const extra = this._reflectionSkipExtraCache[i];
      if (extra && extra.visible) {
        prevNodes.push(extra);
        prevVis.push(true);
        extra.visible = false;
      }
    }
    // 按名称或 userData.skipPlanarReflection === true 轻量跳过顶层微场景及直系子组（保留百里柳江游船、烟花与异世界倒影！）
    const topChildren = this.scene.children;
    for (let i = 0; i < topChildren.length; i++) {
      const child = topChildren[i];
      if (!child || !child.visible) continue;
      if (child.userData?.skipPlanarReflection === true || REFLECTION_SKIP_TOP_ROOTS.has(child.name)) {
        prevNodes.push(child);
        prevVis.push(true);
        child.visible = false;
        continue;
      }
      const subChildren = child.children;
      if (subChildren && subChildren.length > 0 && subChildren.length <= 16) {
        for (let j = 0; j < subChildren.length; j++) {
          const sub = subChildren[j];
          if (sub && sub.visible && sub.userData?.skipPlanarReflection === true) {
            prevNodes.push(sub);
            prevVis.push(true);
            sub.visible = false;
          }
        }
      }
    }

    const prevTarget = this.renderer.getRenderTarget();
    const prevXr = this.renderer.xr ? this.renderer.xr.enabled : false;
    const prevShadowAutoUpdate = this.renderer.shadowMap.autoUpdate;
    const prevShadowNeedsUpdate = this.renderer.shadowMap.needsUpdate;
    const skyLayer = this.layers.get('GhibliSkyAndAtmosphere');
    const setSkyReflPass = skyLayer && skyLayer.userData && typeof skyLayer.userData.setInReflectionPass === 'function'
      ? skyLayer.userData.setInReflectionPass
      : null;

    try {
      if (setSkyReflPass) setSkyReflPass(true);
      if (this.renderer.xr) this.renderer.xr.enabled = false;
      this.renderer.shadowMap.autoUpdate = false;
      this.renderer.shadowMap.needsUpdate = false;
      this.renderer.setRenderTarget(rt);
      if (this.renderer.state && this.renderer.state.buffers && this.renderer.state.buffers.depth) {
        this.renderer.state.buffers.depth.setMask(true);
      }
      this.renderer.clear();
      this.renderer.render(this.scene, vCam);
      this._reflLastUpdated = true;
    } finally {
      if (setSkyReflPass) setSkyReflPass(false);
      if (this.renderer.xr) this.renderer.xr.enabled = prevXr;
      this.renderer.shadowMap.autoUpdate = prevShadowAutoUpdate;
      this.renderer.shadowMap.needsUpdate = prevShadowNeedsUpdate;
      this.renderer.setRenderTarget(prevTarget);
      for (let i = 0; i < prevNodes.length; i++) {
        prevNodes[i].visible = prevVis[i];
      }
      prevNodes.length = 0;
      prevVis.length = 0;
    }

    for (let i = 0; i < this._waterReflectionTargets.length; i++) {
      const entry = this._waterReflectionTargets[i];
      if (entry.onUpdate) {
        entry.onUpdate(rt.texture, this._waterReflectionMatrix, 1.0);
      }
    }
  }

  /**
   * 预编译着色器（异步、并行编译）。
   * 主画面经由后期合成器先渲染到离屏缓冲（无色调映射），着色器版本与直接画到屏幕时不同；
   * 这里临时切到合成器的渲染目标再编译，保证编出来的就是实际要用的版本。
   */
  compileForScene(object, submitOnly = false) {
    const r = this.renderer;
    if (this._contextLost || !r || typeof r.compileAsync !== 'function') return Promise.resolve();
    const prev = r.getRenderTarget();
    const useRT = Boolean(this._composerRenderTarget && this._shouldUseComposer());
    if (useRT) r.setRenderTarget(this._composerRenderTarget);
    let p;
    try {
      // 提前提交地图材质时只排队，等动态层也装好再统一等待 GPU。
      if (submitOnly) r.compile(object, this.camera, this.scene);
      else p = r.compileAsync(object, this.camera, this.scene);
    } finally {
      r.setRenderTarget(prev);
    }
    // 流式街景、车库预选和天气都会在开场后引入新变体。队列完成后只补查就绪程序，
    // 不在第一次驶入对应街区时向 GPU 同步索要未缓存的 uniform 位置。
    if (!p) return;
    return p.then((compiled) => {
      if (!this._contextLost && !this._disposed) primeReadyPrograms(r);
      return compiled;
    });
  }

  // 全场景着色器只按材质和布局组合提交一次，保持远景与夜景节点的可见性不变。
  async warmupSceneShaders(root = this.scene, opts = {}) {
    if (opts.skip || this._contextLost || !root || typeof this.renderer?.compileAsync !== 'function') return;
    const draws = collectWarmupDraws(root, opts.visibleOnly);
    await this.compileForScene(draws, opts.submitOnly);
  }

  quantizeStaticNormalsToInt8(root = this.mapRoot, opts = {}) {
    if (!this._normalQuantizeStats) {
      this._normalQuantizeStats = createNormalQuantizeStats();
    }
    if (!this._normalQuantizeCache) {
      this._normalQuantizeCache = new WeakMap();
    }
    return quantizeStaticNormalsToInt8(root, {
      ...opts,
      stats: this._normalQuantizeStats,
      cache: this._normalQuantizeCache,
    });
  }

  getNormalQuantizeStats() {
    return this._normalQuantizeStats
      ? { ...this._normalQuantizeStats }
      : createNormalQuantizeStats();
  }

  armStaticCpuBufferRelease(root = this.scene, opts = {}) {
    if (!this._cpuReleaseStats) {
      this._cpuReleaseStats = createCpuReleaseStats();
    }
    return armStaticCpuBufferRelease(root, {
      ...opts,
      stats: this._cpuReleaseStats,
    });
  }

  getCpuReleaseStats() {
    return this._cpuReleaseStats ? { ...this._cpuReleaseStats } : createCpuReleaseStats();
  }

  invalidateShadows() {
    if (!this._shadowsEnabled) {
      this._shadowDirty = false;
      if (this.renderer && this.renderer.shadowMap) {
        this.renderer.shadowMap.needsUpdate = false;
      }
      return;
    }
    this._shadowDirty = true;
    if (this.renderer && this.renderer.shadowMap) {
      this.renderer.shadowMap.needsUpdate = true;
    }
  }

  setShadowFocus(focusVec) {
    if (!focusVec) {
      this._shadowFocusOverride = null;
      this.invalidateShadows();
      return;
    }
    if (!this._shadowFocusOverride) this._shadowFocusOverride = new THREE.Vector3();
    if (Number.isFinite(focusVec.x) && Number.isFinite(focusVec.y) && Number.isFinite(focusVec.z)) {
      // 只更新焦点，不标记过期：由 _updateDynamicShadowAndClip 按移动距离决定何时重算
      // （旧版这里每帧 invalidate，导致阴影图每帧整张重算）
      this._shadowFocusOverride.set(focusVec.x, focusVec.y, focusVec.z);
    }
  }

  _buildEnvironmentMap(timeOfDay = this._timeOfDay) {
    const preset = TIME_OF_DAY_PRESETS[timeOfDay] || TIME_OF_DAY_PRESETS.day;
    if (this._envMaps.has(preset.id)) {
      return this._envMaps.get(preset.id);
    }

    if (!this.renderer || typeof this.renderer.getContext !== 'function') {
      return null;
    }

    try {
      if (!this._pmremGenerator) {
        this._pmremGenerator = new THREE.PMREMGenerator(this.renderer);
        this._pmremGenerator.compileCubemapShader();
      }

      const ibl = preset.ibl;
      const sunDir = new THREE.Vector3(...preset.sunDir).normalize();

      const iblScene = new THREE.Scene();
      const sphereGeo = new THREE.SphereGeometry(50, 32, 20);
      const sphereMat = new THREE.ShaderMaterial({
        vertexShader: IBL_SKY_VERTEX_SHADER,
        fragmentShader: IBL_SKY_FRAGMENT_SHADER,
        uniforms: {
          uZenith: { value: new THREE.Color(ibl.zenith) },
          uMidSky: { value: new THREE.Color(ibl.midSky) },
          uHorizon: { value: new THREE.Color(ibl.horizon) },
          uGround: { value: new THREE.Color(ibl.ground) },
          uSunDir: { value: sunDir },
          uSunColor: { value: new THREE.Color(ibl.sunColor) },
          uSunIntensity: { value: ibl.sunIntensity },
          uCloudTint: { value: new THREE.Color(ibl.cloudTint) },
          uCloudStrength: { value: ibl.cloudStrength },
          uCityGlow: { value: ibl.cityGlow },
          uCityGlowColor: { value: new THREE.Color(ibl.cityGlowColor) },
        },
        side: THREE.BackSide,
        depthWrite: false,
        toneMapped: false,
      });

      const skySphere = new THREE.Mesh(sphereGeo, sphereMat);
      iblScene.add(skySphere);

      const envRT = this._pmremGenerator.fromScene(iblScene, 0.035, 0.1, 100);

      sphereGeo.dispose();
      sphereMat.dispose();

      // 烘焙完成后立即释放 PMREMGenerator 及其内部 _pingPongRenderTarget（省 ~6.3MB HalfFloat 显存）
      if (this._pmremGenerator) {
        this._pmremGenerator.dispose();
        this._pmremGenerator = null;
      }

      this._envMaps.set(preset.id, envRT);
      return envRT;
    } catch (err) {
      console.warn('[MapStudioEngine] Failed to build PMREM environment map:', err);
      return null;
    }
  }

  _sampleEnvironment(palettePosition) {
    // 复用三套预过滤反射贴图，仅在混合权重跨过 1/128 时合成一次。
    const step = Math.round(THREE.MathUtils.clamp(palettePosition, 0, 2) * 128);
    const index = Math.floor(step / 128);
    const from = this._buildEnvironmentMap(TIME_OF_DAY_ORDER[index]);
    if (step % 128 === 0) return from?.texture ?? null;
    if (this._envBlendStep === step) return this._envBlendTarget.texture;
    const to = this._buildEnvironmentMap(TIME_OF_DAY_ORDER[index + 1]);
    if (!from || !to) return (from || to)?.texture ?? null;

    if (!this._envBlendTarget) {
      const target = from.clone();
      target.depthBuffer = false;
      target.scissorTest = false;
      target.viewport.set(0, 0, target.width, target.height);
      target.texture.name = 'CityAtmosphereReflection';
      this._envBlendTarget = target;
      this._envBlendQuad = new FullScreenQuad(new THREE.ShaderMaterial({
        uniforms: { uFrom: { value: null }, uTo: { value: null }, uWeight: { value: 0 } },
        vertexShader: `varying vec2 vUv;
          void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
        fragmentShader: `uniform sampler2D uFrom, uTo;
          uniform float uWeight;
          varying vec2 vUv;
          void main() { gl_FragColor = mix(texture2D(uFrom, vUv), texture2D(uTo, vUv), uWeight); }`,
        depthTest: false, depthWrite: false, toneMapped: false,
      }));
    }
    const uniforms = this._envBlendQuad.material.uniforms;
    uniforms.uFrom.value = from.texture;
    uniforms.uTo.value = to.texture;
    uniforms.uWeight.value = (step % 128) / 128;
    const previous = this.renderer.getRenderTarget();
    try {
      this.renderer.setRenderTarget(this._envBlendTarget);
      this._envBlendQuad.render(this.renderer);
      this._envBlendStep = step;
    } finally {
      this.renderer.setRenderTarget(previous);
    }
    return this._envBlendTarget.texture;
  }

  _applyAtmosphericFog() {
    const fog = this.scene && this.scene.fog;
    if (!fog || !fog.isFog) return;

    if (this.materials.mode === 'clay') {
      const clayPalette = this.materials.getPalette('clay');
      fog.color.setHex(clayPalette.fog);
      // 竖屏全图的取景距离可能超过原白模雾带，仍应看清两岸和底座。
      const range = cityFogRange(CLAY_FOG, this.camera?.position.y);
      fog.near = range.near;
      fog.far = range.far;
      return;
    }

    const src = this._continuousAtmo || TIME_OF_DAY_PRESETS[this._timeOfDay] || TIME_OF_DAY_PRESETS.day;
    fog.color.setHex(src.fogColor);
    if (this._otherworldMix > 0.001) {
      fog.color.lerp(this._otherworldFogColor, this._otherworldMix);
    }

    const camY = this.camera && this.camera.position ? this.camera.position.y : 0;
    const range = cityFogRange(src, camY, this._fogCapNear, this._fogCapFar);
    fog.near = range.near;
    fog.far = range.far;
  }

  _applyOtherworldBloom(baseThreshold, baseStrength, baseRadius) {
    if (!this._bloomPass || this.materials.mode !== 'toon') return;
    const preset = TIME_OF_DAY_PRESETS[this._timeOfDay] || TIME_OF_DAY_PRESETS.day;
    const srcT = Number.isFinite(baseThreshold)
      ? baseThreshold
      : (Number.isFinite(this._continuousAtmo?.bloomThreshold) ? this._continuousAtmo.bloomThreshold : preset.bloom.threshold);
    const srcS = Number.isFinite(baseStrength)
      ? baseStrength
      : (Number.isFinite(this._continuousAtmo?.bloomStrength) ? this._continuousAtmo.bloomStrength : preset.bloom.strength);
    const srcR = Number.isFinite(baseRadius)
      ? baseRadius
      : (Number.isFinite(this._continuousAtmo?.bloomRadius) ? this._continuousAtmo.bloomRadius : preset.bloom.radius);

    const ow = this._otherworldMix;
    this._bloomPass.enabled = this._isBloomActiveNow();
    if (ow > 0.001) {
      this._bloomPass.threshold = THREE.MathUtils.lerp(srcT, 0.70, ow);
      this._bloomPass.strength = THREE.MathUtils.lerp(srcS, 0.44, ow);
      this._bloomPass.radius = THREE.MathUtils.lerp(srcR, 0.62, ow);
    } else {
      this._bloomPass.threshold = srcT;
      this._bloomPass.strength = srcS;
      this._bloomPass.radius = srcR;
    }
  }

  setOtherworldMix(mix = 0) {
    const next = THREE.MathUtils.clamp(Number(mix) || 0, 0, 1);
    const prev = this._otherworldMix;
    this._otherworldMix = next;
    if (this.materials && this.materials.mode === 'toon' && Math.abs(next - prev) > 0.0005) {
      this._applyAtmosphericFog();
      this._applyOtherworldBloom();
      // 严禁在 3 秒平滑过渡的 180 帧里每帧置 _reflForceUpdate=true（否则会同时击穿 30Hz 隔帧与阴影错峰保护）；
      // 仅在端点切入/完成时刷新一次强制标志，中间过程自然跟随 30Hz 平面反射节奏平滑过渡
      const crossedOn = prev <= 0.001 && next > 0.001;
      const crossedOff = prev > 0.001 && next <= 0.001;
      const hitFull = prev < 0.999 && next >= 0.999;
      if (crossedOn || crossedOff || hitFull) {
        this._lastReflOtherworldMix = next;
        this._reflForceUpdate = true;
      }
    }
    return next;
  }

  getOtherworldMix() {
    return this._otherworldMix;
  }

  /**
   * 接收 WorldClockAndWeather 输出的连续 24h 大气与天气参数并平滑驱动灯光/雾/曝光/Bloom/材质
   * - 反射环境随天空混合，复用预过滤贴图。
   * - 保留白膜模式 100% 纯净棚拍质感
   */
  applyContinuousAtmosphere(atmo) {
    if (!atmo || this.materials.mode === 'clay') return;
    this._continuousAtmo = atmo;

    if (Array.isArray(atmo.sunDir) && atmo.sunDir.length >= 3) {
      this._sunDir.set(atmo.sunDir[0], atmo.sunDir[1], atmo.sunDir[2]).normalize();
    }

    this.scene.background.setHex(atmo.background);
    if (this._otherworldMix > 0.001) {
      this.scene.background.lerp(this._otherworldBgColor, this._otherworldMix);
    }
    this._applyAtmosphericFog();

    this.sunLight.color.setHex(atmo.sunColor);
    this.sunLight.intensity = atmo.sunIntensity;
    this.hemiLight.color.setHex(atmo.hemiSky);
    this.hemiLight.groundColor.setHex(atmo.hemiGround);
    this.hemiLight.intensity = atmo.hemiIntensity;
    this.rimLight.color.setHex(atmo.rimColor);
    this.rimLight.intensity = atmo.rimIntensity;
    this.rimLight.position.set(-this._sunDir.x * 2400, 1100, -this._sunDir.z * 2400);

    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = this._resolveEffectiveExposure(atmo.exposure, Number(atmo.nightGlow) || 0);

    const discreteTod = atmo.discreteTod || this._timeOfDay;
    if (this._animeOutlinePass) {
      this._animeOutlinePass.setAtmosphere(atmo);
      this._animeOutlinePass.enabled = this._animeOutlineEnabled;
    }

    if (this._bloomPass) {
      this._applyOtherworldBloom(atmo.bloomThreshold, atmo.bloomStrength, atmo.bloomRadius);
    }

    const cloud = THREE.MathUtils.clamp(Number(atmo.cloudCover) || 0, 0, 1);
    const rain = THREE.MathUtils.clamp(Number(atmo.rainIntensity) || 0, 0, 1);
    const envWeatherMul = (1.0 - cloud * 0.42) * (1.0 - rain * 0.45);
    this.scene.environment = this._sampleEnvironment(atmo.palettePosition);
    this.scene.environmentIntensity = this.scene.environment ? atmo.envIntensity * envWeatherMul : 0.0;

    // 材质着色参数平滑更新：每帧写 uniform，仅在 nightGlow 变化 >= 0.025 时触发整库夜灯回调，避免每帧 needsUpdate 抖动
    const ng = THREE.MathUtils.clamp(Number(atmo.nightGlow) || 0, 0, 1);
    if (this.materials.pbrUniforms) {
      this.materials.pbrUniforms.uNightFactor.value = ng;
      this.materials.pbrUniforms.uNightGlow.value = ng;
      if (this.materials.pbrUniforms.uRainIntensity) {
        this.materials.pbrUniforms.uRainIntensity.value = rain;
      }
    }
    if (Math.abs(ng - this._lastNightSyncVal) >= 0.025 || discreteTod !== this._timeOfDay) {
      this._lastNightSyncVal = ng;
      if (typeof this.materials.setNightGlow === 'function') {
        this.materials.setNightGlow(ng);
      }
    }
    if (typeof this.materials.setSunDir === 'function') {
      this.materials.setSunDir(this._sunDir);
    }
    if (typeof this.materials.setShadowTint === 'function') {
      this.materials.setShadowTint(atmo.shadowTint);
    }

    this._timeOfDay = discreteTod;

    // 太阳角度变化超过 ~1.5° 时才标记阴影重算，避免每帧重渲 2048 阴影贴图
    if (this._sunDir.dot(this._lastSunDirForShadow) < 0.99965) {
      this._lastSunDirForShadow.copy(this._sunDir);
      this.invalidateShadows();
    }
  }

  /**
   * 雨天路面/沥青湿滑反光调制（0..1，白膜模式自动跳过）
   */
  setRainWetness(wetness) {
    if (!this.materials || this.materials.mode === 'clay') return 0;
    const w = THREE.MathUtils.clamp(Number(wetness) || 0, 0, 1);
    if (Math.abs(w - this._lastWetness) < 0.015) return w;
    this._lastWetness = w;
    if (this.materials.pbrUniforms?.uRainWetness) {
      this.materials.pbrUniforms.uRainWetness.value = w;
    }

    const toonPalette = typeof this.materials.getPalette === 'function' ? this.materials.getPalette('toon') : null;
    const matMap = this.materials.materials;
    if (!matMap) return w;

    const ROAD_KEY_RE = /road|asphalt|bridge|pave|plaza|sidewalk|street/i;
    for (const [key, mat] of Object.entries(matMap)) {
      if (!mat || !ROAD_KEY_RE.test(key)) continue;
      if ('roughness' in mat && typeof mat.roughness === 'number') {
        const dryR =
          toonPalette?.materials?.[key]?.roughness ??
          (Number.isFinite(mat.userData.__dryRoughness) ? mat.userData.__dryRoughness : mat.roughness);
        if (!Number.isFinite(mat.userData.__dryRoughness)) mat.userData.__dryRoughness = dryR;
        mat.roughness = Math.max(0.38, dryR * (1 - w * 0.22));
      }
      if ('envMapIntensity' in mat && typeof mat.envMapIntensity === 'number') {
        const dryEnv = Number.isFinite(mat.userData.__dryEnvIntensity)
          ? mat.userData.__dryEnvIntensity
          : mat.envMapIntensity;
        if (!Number.isFinite(mat.userData.__dryEnvIntensity)) mat.userData.__dryEnvIntensity = dryEnv;
        mat.envMapIntensity = dryEnv * (1 - w * 0.18);
      }
    }
    return w;
  }

  _applyLightingAndAtmosphere() {
    const isClay = this.materials.mode === 'clay';

    if (isClay) {
      const palette = this.materials.getPalette('clay');
      this._sunDir.copy(CLAY_SUN_DIRECTION);

      this.scene.background.setHex(palette.background);
      this._applyAtmosphericFog();

      this.sunLight.color.setHex(palette.sunColor);
      this.sunLight.intensity = palette.sunIntensity;
      this.sunLight.shadow.radius = 2.0;
      this.hemiLight.color.setHex(palette.hemiSky);
      this.hemiLight.groundColor.setHex(palette.hemiGround);
      this.hemiLight.intensity = palette.hemiIntensity;
      this.rimLight.color.setHex(palette.rimColor);
      this.rimLight.intensity = palette.rimIntensity;
      this.rimLight.position.set(1800, 1250, -1650);

      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = CLAY_EXPOSURE;
      // 白膜模式清空环境贴图、描边、Bloom 与江面反射，保持 100% 棚拍纯白模质感
      this.scene.environment = null;
      this.scene.environmentIntensity = 0.0;
      if (this._animeOutlinePass) this._animeOutlinePass.enabled = false;
      if (this._bloomPass) this._bloomPass.enabled = false;
      if (this._smaaPass) this._smaaPass.enabled = false;
      if (this._fxaaPass) this._fxaaPass.enabled = false;
      this._notifyWaterReflectionCleared();

      if (typeof this.materials.setNightGlow === 'function') {
        this.materials.setNightGlow(0.0);
      }
      if (typeof this.materials.setNightFactor === 'function') {
        this.materials.setNightFactor(0.0);
      }
      if (this.materials.pbrUniforms?.uRainWetness) {
        this.materials.pbrUniforms.uRainWetness.value = 0.0;
      }
      if (this.materials.pbrUniforms?.uRainIntensity) {
        this.materials.pbrUniforms.uRainIntensity.value = 0.0;
      }
      this._lastWetness = -1;
      if (typeof this.materials.setSunDir === 'function') {
        this.materials.setSunDir(this._sunDir);
      }
    } else {
      const preset = TIME_OF_DAY_PRESETS[this._timeOfDay] || TIME_OF_DAY_PRESETS.day;
      this._sunDir.set(preset.sunDir[0], preset.sunDir[1], preset.sunDir[2]).normalize();

      this.scene.background.setHex(preset.background);
      if (this._otherworldMix > 0.001) {
        this.scene.background.lerp(this._otherworldBgColor, this._otherworldMix);
      }
      this._applyAtmosphericFog();

      this.sunLight.color.setHex(preset.sunColor);
      this.sunLight.intensity = preset.sunIntensity;
      this.sunLight.shadow.radius = this._qualityProfile?.shadowRadius ?? 1.15;
      this.hemiLight.color.setHex(preset.hemiSky);
      this.hemiLight.groundColor.setHex(preset.hemiGround);
      this.hemiLight.intensity = preset.hemiIntensity;
      this.rimLight.color.setHex(preset.rimColor);
      this.rimLight.intensity = preset.rimIntensity;
      this.rimLight.position.set(-this._sunDir.x * 2400, 1100, -this._sunDir.z * 2400);

      // NeutralToneMapping 保留明澈鲜活的日式三渲二色彩，不发灰
      this.renderer.toneMapping = THREE.NeutralToneMapping;
      this.renderer.toneMappingExposure = this._resolveEffectiveExposure(preset.exposure, preset.nightGlow || 0);

      if (this._animeOutlinePass) {
        this._animeOutlinePass.setTimeOfDay(preset.id);
        this._animeOutlinePass.enabled = this._animeOutlineEnabled;
      }
      if (this._bloomPass && preset.bloom) {
        this._applyOtherworldBloom(preset.bloom.threshold, preset.bloom.strength, preset.bloom.radius);
      }
      if (this._smaaPass) {
        this._smaaPass.enabled = Boolean(this._smaaEnabled && this._qualityTier === 'high');
      }
      if (this._fxaaPass) {
        this._fxaaPass.enabled = Boolean(this._fxaaEnabled);
      }

      const envRT = this._buildEnvironmentMap(preset.id);
      this.scene.environment = envRT ? envRT.texture : null;
      this.scene.environmentIntensity = envRT ? preset.envIntensity : 0.0;

      if (typeof this.materials.setNightGlow === 'function') {
        this.materials.setNightGlow(preset.nightGlow);
      }
      if (typeof this.materials.setNightFactor === 'function') {
        this.materials.setNightFactor(preset.nightGlow);
      }
      if (typeof this.materials.setSunDir === 'function') {
        this.materials.setSunDir(this._sunDir);
      }
      if (typeof this.materials.setShadowTint === 'function') {
        this.materials.setShadowTint(preset.shadowTint);
      }
      if (typeof this.materials.setTimeOfDay === 'function') {
        this.materials.setTimeOfDay(preset.id);
      }
    }

    this._reflForceUpdate = true;
    this.invalidateShadows();
    this._updateDynamicShadowAndClip(true);
  }

  _syncLayerTimeOfDay(layer, tod = this._timeOfDay) {
    if (!layer || !layer.userData) return;
    const preset = TIME_OF_DAY_PRESETS[tod] || TIME_OF_DAY_PRESETS.day;
    const presetSunDir = this._tmpPresetSunDir
      .set(preset.sunDir[0], preset.sunDir[1], preset.sunDir[2])
      .normalize();
    if (typeof layer.userData.setTimeOfDay === 'function') {
      layer.userData.setTimeOfDay(tod, presetSunDir);
    }
    if (typeof layer.userData.setWaterTimeOfDay === 'function') {
      layer.userData.setWaterTimeOfDay(tod, presetSunDir);
    }
  }

  _syncAllLayersTimeOfDay(tod = this._timeOfDay) {
    for (const layer of this.layers.values()) {
      this._syncLayerTimeOfDay(layer, tod);
    }
  }

  setTimeOfDay(tod) {
    const normalized = typeof tod === 'string' ? tod.trim().toLowerCase() : '';
    if (!TIME_OF_DAY_PRESETS[normalized]) {
      return this._timeOfDay;
    }

    this._continuousAtmo = null;
    this._timeOfDay = normalized;
    const preset = TIME_OF_DAY_PRESETS[normalized];
    this._lastNightSyncVal = preset.nightGlow;

    this._applyLightingAndAtmosphere();
    this._syncAllLayersTimeOfDay(normalized);

    const sunDirCopy = this._sunDir.clone();
    for (const cb of this._timeOfDayListeners) {
      try {
        cb(normalized, preset, sunDirCopy);
      } catch (err) {
        console.error('[MapStudioEngine] onTimeOfDayChange listener error:', err);
      }
    }

    return this._timeOfDay;
  }

  cycleTimeOfDay() {
    const idx = TIME_OF_DAY_ORDER.indexOf(this._timeOfDay);
    const next = TIME_OF_DAY_ORDER[(idx + 1) % TIME_OF_DAY_ORDER.length];
    return this.setTimeOfDay(next);
  }

  getTimeOfDay() {
    return this._timeOfDay;
  }

  getSunDirection(target) {
    return target ? target.copy(this._sunDir) : this._sunDir.clone();
  }

  onTimeOfDayChange(cb) {
    if (typeof cb === 'function') {
      this._timeOfDayListeners.add(cb);
    }
    return () => {
      this._timeOfDayListeners.delete(cb);
    };
  }

  _applyModeListener() {
    this._unsubModeChange = this.materials.onModeChange(() => {
      this._applyLightingAndAtmosphere();
    });
  }

  addLayer(name, group) {
    if (this.layers.has(name)) {
      const old = this.layers.get(name);
      this.staticMapMatrices.forget(old);
      this.mapRoot.remove(old);
    }
    group.name = name;
    this.layers.set(name, group);
    this.mapRoot.add(group);
    // 将覆盖全城 6.4km 的单一大高架网格（如 132k 三角面护栏、65k 箱梁）在物理注册前切分为 750m 瓦片，
    // 完整保留 userData 碰撞/可行走标记，让主画面、描边、阴影视锥裁剪立刻生效
    if (name === 'ViaductAndCreekBridgeLayer') {
      const toSplit = [];
      group.traverse((node) => {
        if (!node || !node.isMesh || node.isInstancedMesh || !node.geometry) return;
        const g = node.geometry;
        const triCount = g.index
          ? g.index.count / 3
          : (g.attributes && g.attributes.position ? g.attributes.position.count / 3 : 0);
        if (triCount >= 12000) {
          toSplit.push(node);
        }
      });
      for (let i = 0; i < toSplit.length; i++) {
        splitMeshIntoTiles(toSplit[i], 750);
      }
    }
    this._syncLayerTimeOfDay(group, this._timeOfDay);
    if (group.userData && typeof group.userData.setQualityTier === 'function') {
      group.userData.setQualityTier(this._qualityTier);
    }
    if (this._animeOutlinePass) this._animeOutlinePass.invalidateCache();
    this._reflectionSkipExtraCache = null;
    this.invalidateShadows();
    return group;
  }

  getLayer(name) {
    return this.layers.get(name);
  }

  setStudioControls(enabled) {
    this.controls.enabled = enabled;
    if (!enabled) this._cityOverviewActive = false;
  }

  // 同时支持预设和直接设置相机。竖屏全城视角可能超过原来的 4800m 轨道上限。
  _preparePose(position, target, flying = false) {
    this._cityOverviewActive = false;
    const distance = Math.hypot(position[0] - target[0], position[1] - target[1], position[2] - target[2]);
    const current = flying ? this.camera.position.distanceTo(this.controls.target) : 0;
    this.controls.maxDistance = Math.max(4800, 1.06 * distance, current);
  }

  setCameraImmediate(position, target, opts = {}) {
    this._preparePose(position, target);
    this._flight = null;
    this.camera.position.set(position[0], position[1], position[2]);
    this.controls.target.set(target[0], target[1], target[2]);
    this.controls.update();
    this.camera.updateMatrixWorld(true);
    this._reflForceUpdate = true;
    this.invalidateShadows();
    this._updateDynamicShadowAndClip(!opts?.skipRender);
    if (!opts?.skipRender) {
      this.renderOnce();
    }
  }

  flyTo(position, target, durationSec = 0.85) {
    this._preparePose(position, target, true);
    this._flight = {
      startPos: this.camera.position.clone(),
      endPos: new THREE.Vector3(...position),
      startTarget: this.controls.target.clone(),
      endTarget: new THREE.Vector3(...target),
      elapsed: 0,
      duration: Math.max(0.05, durationSec),
    };
  }

  getPresets() {
    return CAMERA_PRESETS.map((p) => p.id === 'overview-topdown' ? this.resolvePreset(p.id) : p);
  }

  resolvePreset(id) {
    const resolvedId = PRESET_ALIASES[id] || id;
    const preset = CAMERA_PRESETS.find((p) => p.id === resolvedId);
    return preset?.id === 'overview-topdown' ? { ...preset, ...fitCityOverview(this.camera) } : preset;
  }

  goToPreset(id, immediate = false, opts = {}) {
    const preset = this.resolvePreset(id);
    if (!preset) return false;
    const overview = preset.id === 'overview-topdown';
    if (immediate) {
      this.setCameraImmediate(preset.position, preset.target, opts);
    } else {
      this.flyTo(preset.position, preset.target);
    }
    this._cityOverviewActive = overview;
    return true;
  }

  _updateDynamicShadowAndClip(forceShadow = false) {
    const dist = this.camera.position.distanceTo(this.controls.target);
    const camY = this.camera.position.y;

    // 动态裁剪面：近景 0.25m 不裁街角建筑，远景收紧 near 彻底避免远距深度精度损失
    const desiredNear = THREE.MathUtils.clamp(dist * 0.012, 0.25, 18.0);
    // A downward tabletop view ends at the floor. Avoid streaming distant
    // roads, viaducts and districts on this one-frame camera cut.
    const desiredFar = this.camera.userData.closeupFar ?? Math.max(18000, dist * 6.5);
    if (
      Math.abs(this.camera.near - desiredNear) / this.camera.near > 0.08 ||
      Math.abs(this.camera.far - desiredFar) > 500
    ) {
      this.camera.near = desiredNear;
      this.camera.far = desiredFar;
      this.camera.updateProjectionMatrix();
    }

    if (!this._shadowsEnabled || !this.sunLight?.castShadow || !this.renderer?.shadowMap?.enabled) {
      this._shadowDirty = false;
      if (this.renderer && this.renderer.shadowMap) {
        this.renderer.shadowMap.needsUpdate = false;
      }
      return;
    }

    // 按需刷新 2048×2048 锐利动漫阴影：
    // 消除地面驾车时无效 distChanged 触发与 2~3Hz 周期性阴影尖峰
    const focus = this._shadowFocusOverride || this.controls.target;
    const nowSec = (typeof performance !== 'undefined' ? performance.now() : Date.now()) * 0.001;
    if (this._shadowFocusPrevTime > 0) {
      const fdt = nowSec - this._shadowFocusPrevTime;
      if (fdt > 0.004 && fdt < 0.5) {
        const instSpeed = focus.distanceTo(this._shadowFocusPrev) / fdt;
        this._shadowFocusSpeedEst += (instSpeed - this._shadowFocusSpeedEst) * 0.25;
      } else if (fdt >= 0.5) {
        this._shadowFocusSpeedEst = 0;
      }
    }
    this._shadowFocusPrev.copy(focus);
    this._shadowFocusPrevTime = nowSec;

    const isMobileTier = this._qualityTier === 'mobile';
    const halfSpan = camY < 85
      ? (isMobileTier ? 58 : 95)
      : THREE.MathUtils.clamp(dist * 0.88, 130, 3400);
    const sunDist = Math.max(1900, halfSpan * 1.8);
    const desiredShadowFar = sunDist * 2.6;
    const shadowCam = this.sunLight.shadow.camera;

    const activeSpeed = Math.max(this._drivingSpeedMps, this._shadowFocusSpeedEst);
    const fastGroundDrive = camY < 85 && activeSpeed > 6.0;
    // 地面常规移动 >12m 重算（mobile 58m 紧凑阴影视锥按 14m/24m + 0.45s/0.90s 更从容刷新，纹素锐利度提升 2.7×）；PC 桌面 100% 保持原 95m 盒
    const moveThreshold = isMobileTier && camY < 85
      ? (fastGroundDrive ? 24.0 : 14.0)
      : (fastGroundDrive ? 28.0 : Math.max(12.0, halfSpan * 0.06));
    const focusMoved = focus.distanceToSquared(this._shadowLastTarget) > moveThreshold * moveThreshold;
    // 仅高空（camY >= 85，halfSpan 随 dist 变化）才检查 distChanged；地面驾车镜头拉远/回弹不再触发无意义阴影重渲！
    const distChanged = camY >= 85 && Math.abs(dist - this._shadowLastDist) > Math.max(0.5, this._shadowLastDist * 0.08);
    const frustumChanged =
      Math.abs(shadowCam.right - halfSpan) > halfSpan * 0.03 ||
      Math.abs(this._lastShadowFar - desiredShadowFar) > 100;
    const periodicLimit = this._planarReflectionPaused ? 600 : (fastGroundDrive ? 240 : 180);
    const periodicDue = this._shadowFrameCounter >= periodicLimit;
    const minShadowInterval = isMobileTier && camY < 85
      ? (fastGroundDrive ? 0.90 : 0.45)
      : (fastGroundDrive ? 0.70 : 0);
    const driveIntervalBlocked =
      minShadowInterval > 0 &&
      !forceShadow &&
      !this._shadowDirty &&
      !frustumChanged &&
      nowSec - this._shadowLastTime < minShadowInterval;

    if (
      driveIntervalBlocked ||
      (!forceShadow && !this._shadowDirty && !focusMoved && !distChanged && !frustumChanged && !periodicDue)
    ) {
      this._shadowFrameCounter += 1;
      return;
    }

    const mapRes = (this.sunLight.shadow.mapSize && this.sunLight.shadow.mapSize.x) || 2048;
    const texelWorld = (halfSpan * 2) / mapRes;
    const snapX = Math.round(focus.x / texelWorld) * texelWorld;
    const snapZ = Math.round(focus.z / texelWorld) * texelWorld;
    const snapY = Math.round(focus.y / texelWorld) * texelWorld;

    this.sunLight.target.position.set(snapX, snapY, snapZ);
    this.sunLight.position.set(
      snapX + this._sunDir.x * sunDist,
      snapY + this._sunDir.y * sunDist,
      snapZ + this._sunDir.z * sunDist
    );

    if (frustumChanged || forceShadow) {
      shadowCam.left = -halfSpan;
      shadowCam.right = halfSpan;
      shadowCam.top = halfSpan;
      shadowCam.bottom = -halfSpan;
      shadowCam.near = 20;
      shadowCam.far = desiredShadowFar;
      shadowCam.updateProjectionMatrix();
      this._lastShadowFar = desiredShadowFar;
    }

    this.sunLight.shadow.normalBias = THREE.MathUtils.clamp(halfSpan * 0.00022, 0.018, 0.55);

    this._shadowLastTarget.copy(focus);
    this._shadowLastDist = dist;
    this._shadowFrameCounter = 0;
    this._shadowDirty = false;
    this._shadowLastTime = nowSec;
    if (this.renderer && this.renderer.shadowMap) {
      this.renderer.shadowMap.needsUpdate = true;
    }
  }

  _logThrottledError(key, label, err) {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const last = this._tickErrorTimestamps.get(key) || 0;
    if (now - last >= TICK_ERROR_LOG_INTERVAL_MS) {
      this._tickErrorTimestamps.set(key, now);
      console.error(`[MapStudioEngine] ${label}:`, err);
    }
  }

  _showContextLostOverlay() {
    if (!this._showContextLostOverlayEnabled || typeof document === 'undefined') return;
    if (this._contextOverlayEl) {
      this._contextOverlayEl.style.display = 'flex';
      return;
    }
    try {
      const overlay = document.createElement('div');
      overlay.id = 'lz-webgl-context-overlay';
      overlay.setAttribute('role', 'status');
      overlay.style.cssText =
        'position:fixed;inset:0;z-index:9999;display:flex;flex-direction:column;align-items:center;justify-content:center;' +
        'gap:14px;background:rgba(12,18,34,0.82);backdrop-filter:blur(6px);color:#eef4ff;' +
        'font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;text-align:center;padding:24px;';
      const title = document.createElement('div');
      title.style.cssText = 'font-size:16px;font-weight:600;letter-spacing:0.02em;';
      title.textContent = '图形上下文已暂停，正在自动恢复画面…';
      const sub = document.createElement('div');
      sub.style.cssText = 'font-size:13px;color:rgba(220,232,255,0.78);max-width:340px;line-height:1.5;';
      sub.textContent = '切回前台或释放显存后将自动重建 3D 场景，如长时间未恢复可点击下方按钮刷新。';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = '重新加载页面';
      btn.style.cssText =
        'margin-top:4px;padding:8px 18px;border-radius:999px;border:1px solid rgba(160,196,255,0.45);' +
        'background:rgba(56,118,220,0.85);color:#fff;font-size:13px;cursor:pointer;';
      btn.addEventListener('click', () => {
        if (typeof window !== 'undefined' && window.location) window.location.reload();
      });
      overlay.appendChild(title);
      overlay.appendChild(sub);
      overlay.appendChild(btn);
      (document.body || document.documentElement).appendChild(overlay);
      this._contextOverlayEl = overlay;
    } catch {
      /* ignore DOM failures in headless/non-DOM environments */
    }
  }

  _hideContextLostOverlay() {
    if (this._contextOverlayEl) {
      this._contextOverlayEl.style.display = 'none';
    }
  }

  _removeContextLostOverlay() {
    if (this._contextOverlayEl) {
      if (this._contextOverlayEl.parentNode) {
        this._contextOverlayEl.parentNode.removeChild(this._contextOverlayEl);
      }
      this._contextOverlayEl = null;
    }
  }

  isContextLost() {
    return this._contextLost;
  }

  onContextEvent(cb) {
    if (typeof cb === 'function') this._contextListeners.add(cb);
    return () => this._contextListeners.delete(cb);
  }

  _handleContextLost(event) {
    if (event && typeof event.preventDefault === 'function') {
      event.preventDefault();
    }
    if (this._contextLost) return;
    this._contextLost = true;
    this._wasRunningBeforeContextLost = this.isRunning;
    this.pause();
    this._showContextLostOverlay();
    console.warn('[MapStudioEngine] WebGL context lost; paused render loop awaiting restore.');
    if (typeof this._options.onContextLost === 'function') {
      try {
        this._options.onContextLost(event);
      } catch (err) {
        console.error('[MapStudioEngine] onContextLost callback error:', err);
      }
    }
    for (const cb of this._contextListeners) {
      try {
        cb('lost', event);
      } catch (err) {
        console.error('[MapStudioEngine] context listener error:', err);
      }
    }
  }

  _handleContextRestored(event) {
    if (this._disposed) return;
    this._contextLost = false;
    this._halfFloatRTSupported = null;
    this._detectGpuCapabilities();
    console.info('[MapStudioEngine] WebGL context restored; rebuilding GPU targets and resuming.');

    try {
      // 1. 清理失效的旧 GPU RenderTarget 与 PMREM（保留水面反射注册表以便自动恢复）
      this.disposePostProcessing();
      this.disposeEnvironmentMaps();
      this._disposeWaterReflectionRTOnly();

      if (this.sunLight && this.sunLight.shadow) {
        if (this.sunLight.shadow.map) {
          this.sunLight.shadow.map.dispose();
          this.sunLight.shadow.map = null;
        }
        if (this.sunLight.shadow.mapPass) {
          this.sunLight.shadow.mapPass.dispose();
          this.sunLight.shadow.mapPass = null;
        }
        this.sunLight.shadow.needsUpdate = true;
      }

      // 2. 重建被清理源 Canvas backing store 的程序化纹理
      if (this.materials && typeof this.materials.restoreAfterContextLoss === 'function') {
        this.materials.restoreAfterContextLoss();
      }

      // 3. 同步尺寸并按当前档位重建 Composer / 水面反射 RT / PMREM / 阴影
      if (typeof window !== 'undefined' && this.renderer) {
        const w = window.innerWidth;
        const h = Math.max(1, window.innerHeight);
        this.renderer.setSize(w, h, false);
      }
      if (this.renderer && this.renderer.shadowMap) {
        this.renderer.shadowMap.enabled = this._shadowsEnabled;
        this.renderer.shadowMap.needsUpdate = this._shadowsEnabled;
      }
      if (this.sunLight) {
        this.sunLight.castShadow = this._shadowsEnabled;
      }
      if (this._animeOutlineEnabled || this._bloomEnabled) {
        this._setupPostProcessing();
      }
      if (this._waterReflectionEnabled && this._waterReflectionTargets.length > 0) {
        this._ensureWaterReflectionRT();
        this._reflForceUpdate = true;
      }
      this._applyLightingAndAtmosphere();
      if (this._continuousAtmo) {
        this.applyContinuousAtmosphere(this._continuousAtmo);
      }
      this.invalidateShadows();
    } catch (err) {
      console.error('[MapStudioEngine] Failed to rebuild resources after context restore:', err);
    }

    // 若此前已释放静态网格 CPU 缓冲（用于移动 H5 控内存），WebGL 上下文丢失后底层 VBO 无法从空数组重传；
    // 自动平滑重载页面重建完整城市几何，杜绝玩家停留在空白世界
    const releasedAttrs = this._cpuReleaseStats?.releasedAttrs || 0;
    if (releasedAttrs > 0 && typeof window !== 'undefined' && typeof window.location?.reload === 'function') {
      console.warn(
        `[MapStudioEngine] ${releasedAttrs} static CPU geometry buffers were released prior to context loss; scheduling clean reload.`
      );
      setTimeout(() => {
        try {
          window.location.reload();
        } catch {}
      }, 600);
      return;
    }

    this._hideContextLostOverlay();
    if (typeof this._options.onContextRestored === 'function') {
      try {
        this._options.onContextRestored(event);
      } catch (err) {
        console.error('[MapStudioEngine] onContextRestored callback error:', err);
      }
    }
    for (const cb of this._contextListeners) {
      try {
        cb('restored', event);
      } catch (err) {
        console.error('[MapStudioEngine] context listener error:', err);
      }
    }

    if (this._wasRunningBeforeContextLost) {
      this._wasRunningBeforeContextLost = false;
      this.resume();
    } else {
      this.renderOnce();
    }
  }

  _bindEvents() {
    this._onWindowResize = () => {
      if (this._disposed) return;
      const w = window.innerWidth;
      const h = Math.max(1, window.innerHeight);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      if (this._cityOverviewActive && this.controls.enabled) {
        this.goToPreset('overview-topdown', true, { skipRender: true });
      }
      if (!this._contextLost && this.renderer) {
        this.renderer.setSize(w, h, false);
        this._syncComposerSize();
        if (this._waterReflectionRT && this._waterReflectionEnabled) {
          this._ensureWaterReflectionRT();
          this._reflForceUpdate = true;
        }
      }
    };
    window.addEventListener('resize', this._onWindowResize);

    this._onControlsStart = () => {
      this._cityOverviewActive = false;
      this._flight = null;
    };
    this.controls.addEventListener('start', this._onControlsStart);

    this._onContextLost = (e) => this._handleContextLost(e);
    this._onContextRestored = (e) => this._handleContextRestored(e);
    if (this.canvas && typeof this.canvas.addEventListener === 'function') {
      this.canvas.addEventListener('webglcontextlost', this._onContextLost, false);
      this.canvas.addEventListener('webglcontextrestored', this._onContextRestored, false);
    }

    this._onVisibilityChange = () => {
      this._tabReturnedStale = true;
      this._lastFrameStale = true;
      this._lastFramePerfNow = 0;
    };
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', this._onVisibilityChange, false);
    }
  }

  _recordFrameTime() {
    if (this._lastFrameStale || (typeof document !== 'undefined' && document.hidden)) {
      this._lastFramePerfNow = 0;
      return;
    }
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (this._lastFramePerfNow > 0) {
      const ms = now - this._lastFramePerfNow;
      // 忽略切后台恢复的极大间隔（> 500ms）
      if (ms > 0 && ms < STALE_TAB_GAP_MS) {
        this._frameTimes[this._frameTimeIdx] = ms;
        this._frameTimeIdx = (this._frameTimeIdx + 1) % this._frameTimes.length;
        if (this._frameTimeCount < this._frameTimes.length) this._frameTimeCount += 1;
      }
    }
    this._lastFramePerfNow = now;
  }

  _getFrameTimeStats() {
    const n = this._frameTimeCount;
    if (n === 0) return { avgFrameMs: 0, p95FrameMs: 0, maxFrameMs: 0 };
    const samples = Array.from(this._frameTimes.subarray(0, n)).sort((a, b) => a - b);
    let sum = 0;
    for (let i = 0; i < n; i++) sum += samples[i];
    const p95Idx = Math.min(n - 1, Math.floor(n * 0.95));
    return {
      avgFrameMs: Number((sum / n).toFixed(2)),
      p95FrameMs: Number(samples[p95Idx].toFixed(2)),
      maxFrameMs: Number(samples[n - 1].toFixed(2)),
    };
  }

  // 展厅全屏覆盖后只降低背后虚化城市的刷新频率。车辆、天气、联机和输入仍每帧更新。
  setStudioBackdrop(enabled) {
    this._lastBackdropMs = enabled ? performance.now() : null;
  }

  _renderFrame(skipBackdrop = false) {
    if (this._contextLost || this._disposed || !this.renderer) return;
    this._frameCount += 1;
    this._recordFrameTime();
    if (this._skipRender || skipBackdrop) {
      this._lastFrameCalls = 0;
      this._lastFrameTriangles = 0;
      this._lastRenderMs = 0;
      return;
    }
    const _tRenderStart = typeof performance !== 'undefined' ? performance.now() : 0;
    this._applyAtmosphericFog();
    // 整帧开始前统一刷新一次全场景与相机 matrixWorld，后续反射 / 主渲染 / 描边 / 第一人称视角模型共享矩阵结果，消除 3×8000 节点重复遍历
    if (this.staticMapMatrices) this.staticMapMatrices.update(this.scene, this.mapRoot);
    else this.scene.updateMatrixWorld(false);
    if (this.camera && this.camera.parent === null) this.camera.updateMatrixWorld();
    const prevSceneMatrixAutoUpdate = this.scene.matrixWorldAutoUpdate;
    this.scene.matrixWorldAutoUpdate = false;
    try {
      if (this._detailFilters.size) {
        const height = this.renderer.getSize(this._tmpRendererSize).y;
        for (const filter of this._detailFilters) {
          try {
            filter.apply(this.camera, height, this._qualityTier, _tRenderStart);
          } catch (err) {
            filter.restore();
            this._logThrottledError(filter, 'detail filter error', err);
          }
        }
      }
      this._renderScenePasses();
    } finally {
      this.scene.matrixWorldAutoUpdate = prevSceneMatrixAutoUpdate;
      for (const filter of this._detailFilters) filter.restore();
    }
    this._lastRenderMs = (typeof performance !== 'undefined' ? performance.now() : 0) - _tRenderStart;
  }

  _renderScenePasses() {
    // 错峰执行：本帧触发阴影重渲时，将柳江平面倒影顺延 1 帧，杜绝两重 Pass 同帧撞车造成 2× 尖峰！
    const shadowUpdatingThisFrame = Boolean(
      this._shadowsEnabled && this.renderer && this.renderer.shadowMap && this.renderer.shadowMap.needsUpdate
    );
    if (!shadowUpdatingThisFrame || this._reflForceUpdate) {
      this._renderWaterReflectionPass();
    }
    const _rInfo = this.renderer.info;
    const _prevAutoReset = _rInfo ? _rInfo.autoReset : true;
    if (_rInfo) {
      _rInfo.autoReset = false;
      _rInfo.reset();
    }
    try {
      if (this._qualityTier === 'mobile' && this._preRenderMobileEnforcer) {
        this._preRenderMobileEnforcer();
      }
      if (this._shouldUseComposer()) {
        this._syncComposerSize();
        if (this._animeOutlinePass) {
          this._animeOutlinePass.enabled = this._animeOutlineEnabled;
          if (typeof this._animeOutlinePass.setIndoorMode === 'function') {
            this._animeOutlinePass.setIndoorMode(this._planarReflectionPaused);
          }
        }
        if (this._bloomPass) {
          this._bloomPass.enabled = this._isBloomActiveNow();
        }
        if (this._speedBlurPass) {
          // 部分驱动首次绘制时才准备速度模糊管线。加载时让强度为零的首帧直通一次，
          // 避免首次按下油门时临时编译。后续帧仍然只在有速度效果时执行。
          this._speedBlurPass.enabled = this._primeSpeedBlur || this._speedBlurIntensity > 0.004;
        }
        if (this._smaaPass) {
          this._smaaPass.enabled = Boolean(this._smaaEnabled && this._qualityTier === 'high' && this.materials.mode === 'toon');
        }
        if (this._fxaaPass) {
          this._fxaaPass.enabled = Boolean(this._fxaaEnabled && this.materials.mode === 'toon');
        }
        // 仅在第一人称视角模型与描边同时启用时才为 rt2 挂载单采样深度缓冲；其余场景 rt2 严格保持 samples=0, depthBuffer=false
        const needRt2Depth = Boolean(this.viewmodelPass?.enabled && this._animeOutlinePass?.enabled);
        if (this._composer.renderTarget2 && Boolean(this._composer.renderTarget2.depthBuffer) !== needRt2Depth) {
          this._replaceComposerRt2(needRt2Depth);
        }
        // 每帧固定 RenderPass 写入带 MSAA+Depth 的 renderTarget1，后处理全屏 Pass 写入无 MSAA 的 renderTarget2
        this._composer.readBuffer = this._composer.renderTarget1;
        this._composer.writeBuffer = this._composer.renderTarget2;
        this._composer.render();
        if (this._primeSpeedBlur && this._speedBlurPass) {
          this._primeSpeedBlur = false;
          this._speedBlurPass.enabled = this._speedBlurIntensity > 0.004;
        }
      } else {
        this.renderer.render(this.scene, this.camera);
        if (this.viewmodelPass) this.viewmodelPass.renderDirect(this.renderer);
      }
    } finally {
      if (_rInfo) {
        this._lastFrameCalls = _rInfo.render.calls;
        this._lastFrameTriangles = _rInfo.render.triangles;
        _rInfo.autoReset = _prevAutoReset;
      }
    }
  }

  setSkipRender(on) {
    this._skipRender = Boolean(on);
    return this._skipRender;
  }

  isSkipRender() {
    return Boolean(this._skipRender);
  }

  isFrameStale() {
    const docHidden = typeof document !== 'undefined' && Boolean(document.hidden);
    return Boolean(docHidden || this._lastFrameStale);
  }

  reportMinimapMs(ms) {
    if (!Number.isFinite(ms) || ms < 0) return;
    this._lastMinimapMs = ms;
    this._minimapSampleSeq += 1;
  }

  setDebugTimingEnabled(on) {
    this._debugTimingEnabled = Boolean(on);
    if (!this._debugTimingEnabled) {
      this._lastMinimapMs = 0;
    }
  }

  getLastFrameTimings() {
    return {
      simMs: Number((this._lastSimMs || 0).toFixed(3)),
      shadowMs: Number((this._lastShadowMs || 0).toFixed(3)),
      renderMs: Number((this._lastRenderMs || 0).toFixed(3)),
      tailMs: Number((this._lastTailMs || 0).toFixed(3)),
      totalMs: Number((this._lastTotalWorkMs || 0).toFixed(3)),
      frameIntervalMs: Number((this._lastFrameIntervalMs || 0).toFixed(3)),
      minimapMs: Number((this._lastMinimapMs || 0).toFixed(3)),
      minimapSampleSeq: this._minimapSampleSeq || 0,
      stale: this.isFrameStale(),
      skipRender: Boolean(this._skipRender),
    };
  }

  _markSceneMaterialsForShadowChange() {
    if (!this.scene || typeof this.scene.traverse !== 'function') return;
    const seen = new Set();
    this.scene.traverse((obj) => {
      if (!obj || !obj.isMesh || !obj.material) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (let i = 0; i < mats.length; i++) {
        const m = mats[i];
        if (!m || seen.has(m)) continue;
        seen.add(m);
        if (
          m.isMeshStandardMaterial ||
          m.isMeshPhysicalMaterial ||
          m.isMeshToonMaterial ||
          m.isMeshLambertMaterial ||
          m.isMeshPhongMaterial
        ) {
          m.needsUpdate = true;
        }
      }
    });
  }

  setShadowsEnabled(on, opts = {}) {
    const next = Boolean(on);
    const prev = this.getShadowsEnabled();
    const userChosen = Boolean(
      opts && (opts.userChosen === true || opts.source === 'user' || opts.source === 'manual')
    );
    if (userChosen) {
      this._renderPrefs = saveRenderPrefs({ shadowsChosen: true, shadows: next });
    }
    this._shadowsEnabled = next;
    if (this.renderer && this.renderer.shadowMap) {
      this.renderer.shadowMap.enabled = next;
      if (!next) {
        this.renderer.shadowMap.needsUpdate = false;
      }
    }
    if (this.sunLight) {
      this.sunLight.castShadow = next;
      if (!next && this.sunLight.shadow) {
        if (this.sunLight.shadow.map) {
          this.sunLight.shadow.map.dispose();
          this.sunLight.shadow.map = null;
        }
        if (this.sunLight.shadow.mapPass) {
          this.sunLight.shadow.mapPass.dispose();
          this.sunLight.shadow.mapPass = null;
        }
      }
    }
    if (next !== prev) {
      this._markSceneMaterialsForShadowChange();
    }
    if (next) {
      this.invalidateShadows();
      this._updateDynamicShadowAndClip(true);
    }
    return next;
  }

  getShadowsEnabled() {
    return Boolean(this._shadowsEnabled && this.renderer?.shadowMap?.enabled && this.sunLight?.castShadow);
  }

  getShadowPrefs() {
    const persisted = loadRenderPrefs();
    this._renderPrefs = persisted;
    const active = this.getShadowsEnabled();
    return {
      storageKey: RENDER_PREFS_STORAGE_KEY,
      shadows: active,
      shadowsEnabled: active,
      shadowsChosen: Boolean(persisted.shadowsChosen),
      qualityChosen: Boolean(persisted.qualityChosen),
      persistedShadows: Boolean(persisted.shadows),
      qualityTier: this._qualityTier,
      isMobileDevice: Boolean(this._isMobileDevice),
    };
  }

  _uniformVectorSlotsForType(gl, type) {
    // Samplers occupy texture units, not uniform vector slots
    if (
      type === gl.SAMPLER_2D ||
      type === gl.SAMPLER_CUBE ||
      type === gl.SAMPLER_3D ||
      type === gl.SAMPLER_2D_SHADOW ||
      type === gl.SAMPLER_2D_ARRAY ||
      type === gl.SAMPLER_2D_ARRAY_SHADOW ||
      type === gl.SAMPLER_CUBE_SHADOW ||
      type === gl.INT_SAMPLER_2D ||
      type === gl.INT_SAMPLER_3D ||
      type === gl.INT_SAMPLER_CUBE ||
      type === gl.INT_SAMPLER_2D_ARRAY ||
      type === gl.UNSIGNED_INT_SAMPLER_2D ||
      type === gl.UNSIGNED_INT_SAMPLER_3D ||
      type === gl.UNSIGNED_INT_SAMPLER_CUBE ||
      type === gl.UNSIGNED_INT_SAMPLER_2D_ARRAY
    ) {
      return 0;
    }
    if (type === gl.FLOAT_MAT2 || type === gl.FLOAT_MAT2x3 || type === gl.FLOAT_MAT2x4) return 2;
    if (type === gl.FLOAT_MAT3 || type === gl.FLOAT_MAT3x2 || type === gl.FLOAT_MAT3x4) return 3;
    if (type === gl.FLOAT_MAT4 || type === gl.FLOAT_MAT4x2 || type === gl.FLOAT_MAT4x3) return 4;
    return 1;
  }

  /**
   * GLES3 着色器链接状态 (LINK_STATUS) 与 256 片元 Uniform 向量预算审计：
   * - 遍历 renderer.info.programs + live WebGL context，捕获静默 link 失败与超高片元 uniform 风险
   */
  auditWebGLPrograms() {
    const r = this.renderer;
    const gl = r && typeof r.getContext === 'function' ? r.getContext() : null;
    if (this._contextLost || !gl) {
      return {
        ok: false,
        reason: this._contextLost ? 'context_lost' : 'no_webgl_context',
        totalPrograms: 0,
        failedLinkCount: 0,
        failedPrograms: [],
        highUniformPrograms: [],
        maxFragUniformVectors: 0,
        maxVertUniformVectors: 0,
        maxObservedFragUniformVectors: 0,
        maxObservedTotalUniformVectors: 0,
        gpuRenderer: this._gpuRenderer || 'unknown',
        isAppleGpu: Boolean(this._isAppleGpu),
      };
    }

    const maxFragUniformVectors = Number(gl.getParameter(gl.MAX_FRAGMENT_UNIFORM_VECTORS)) || 0;
    const maxVertUniformVectors = Number(gl.getParameter(gl.MAX_VERTEX_UNIFORM_VECTORS)) || 0;
    const programs = Array.isArray(r.info?.programs) ? r.info.programs : [];
    const failedPrograms = [];
    const highUniformPrograms = [];
    let totalPrograms = 0;
    let maxObservedFragUniformVectors = 0;
    let maxObservedTotalUniformVectors = 0;

    for (let i = 0; i < programs.length; i++) {
      const entry = programs[i];
      const prog = entry && entry.program;
      if (!prog) continue;
      totalPrograms += 1;

      let linked = false;
      try {
        linked = Boolean(gl.getProgramParameter(prog, gl.LINK_STATUS));
      } catch {
        linked = false;
      }

      if (!linked) {
        let infoLog = '';
        try {
          infoLog = String(gl.getProgramInfoLog(prog) || '').trim();
          if (!infoLog && entry.fragmentShader) {
            infoLog = String(gl.getShaderInfoLog(entry.fragmentShader) || '').trim();
          }
          if (!infoLog && entry.vertexShader) {
            infoLog = String(gl.getShaderInfoLog(entry.vertexShader) || '').trim();
          }
        } catch {
          infoLog = 'unable to read program info log';
        }
        failedPrograms.push({
          id: entry.id ?? i,
          name: entry.name || 'unnamed',
          type: entry.type || 'unknown',
          infoLog: infoLog.slice(0, 400),
        });
        continue;
      }

      let activeCount = 0;
      try {
        activeCount = Number(gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS)) || 0;
      } catch {
        activeCount = 0;
      }

      let fragSrc = '';
      if (entry.fragmentShader && typeof gl.getShaderSource === 'function') {
        try {
          fragSrc = String(gl.getShaderSource(entry.fragmentShader) || '');
        } catch {
          fragSrc = '';
        }
      }

      let totalVecs = 0;
      let fragVecs = 0;
      for (let u = 0; u < activeCount; u++) {
        let uInfo = null;
        try {
          uInfo = gl.getActiveUniform(prog, u);
        } catch {
          uInfo = null;
        }
        if (!uInfo) continue;
        const slotsPerElem = this._uniformVectorSlotsForType(gl, uInfo.type);
        if (slotsPerElem <= 0) continue;
        const vecSlots = slotsPerElem * Math.max(1, Number(uInfo.size) || 1);
        totalVecs += vecSlots;

        const rootName = String(uInfo.name || '').replace(/\[0\]$/, '').split('.')[0];
        const inFrag = fragSrc
          ? (rootName.length > 0 && fragSrc.includes(rootName))
          : !VERTEX_ONLY_UNIFORM_NAMES.has(rootName);
        if (inFrag) {
          fragVecs += vecSlots;
        }
      }

      if (fragVecs > maxObservedFragUniformVectors) maxObservedFragUniformVectors = fragVecs;
      if (totalVecs > maxObservedTotalUniformVectors) maxObservedTotalUniformVectors = totalVecs;

      if (fragVecs > FRAG_UNIFORM_VECTOR_BUDGET) {
        highUniformPrograms.push({
          id: entry.id ?? i,
          name: entry.name || 'unnamed',
          type: entry.type || 'unknown',
          fragUniformVectors: fragVecs,
          totalUniformVectors: totalVecs,
          activeUniforms: activeCount,
          limit: FRAG_UNIFORM_VECTOR_BUDGET,
        });
      }
    }

    return {
      ok: failedPrograms.length === 0 && highUniformPrograms.length === 0,
      totalPrograms,
      failedLinkCount: failedPrograms.length,
      failedPrograms,
      highUniformPrograms,
      maxFragUniformVectors,
      maxVertUniformVectors,
      maxObservedFragUniformVectors,
      maxObservedTotalUniformVectors,
      gpuRenderer: this._gpuRenderer || 'unknown',
      isAppleGpu: Boolean(this._isAppleGpu),
    };
  }

  renderOnce(opts = {}) {
    if (this._contextLost || this._disposed || !this.renderer) return;
    const forceReflection = opts?.forceReflection !== false;
    const skipShadowPass = opts?.skipShadowPass === true;
    const forceShadow = skipShadowPass ? false : opts?.forceShadow !== false;
    if (forceReflection) this._reflForceUpdate = true;
    const sm = this.renderer.shadowMap;
    const prevNeedsUpdate = sm ? Boolean(sm.needsUpdate) : false;
    const prevShadowDirty = this._shadowDirty;
    if (skipShadowPass) {
      // 仅抑制本帧深度阴影 pass，不关闭 shadowMap.enabled / castShadow，避免 Wave 0–3 与 Wave 4 之间二次重编着色器
      if (sm) sm.needsUpdate = false;
      this._updateDynamicShadowAndClip(false);
      if (sm) sm.needsUpdate = false;
    } else {
      this._updateDynamicShadowAndClip(forceShadow);
    }
    try {
      this._renderFrame();
    } finally {
      if (skipShadowPass) {
        this._shadowDirty = prevShadowDirty || prevNeedsUpdate;
        if (sm && prevNeedsUpdate) sm.needsUpdate = true;
      }
    }
  }

  /**
   * 在 preserveDrawingBuffer=false 下安全截取当前画布（同步渲染一帧后立即读取像素，100% 等价于旧版截图）
   */
  // 仅照片墙副本使用。保留画幅，控制一整墙八张照片的云存档体积。
  // 同步在当前帧内缩小，避免在下一帧读取已被清除的 WebGL 缓冲。
  capturePostcard() {
    const dom = this.renderer?.domElement;
    if (this._disposed || this._contextLost || !dom?.width || !dom.height) return '';
    this._renderFrame();
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return '';
    const longest = Math.max(dom.width, dom.height);
    for (const [edge, quality] of [[1024,.865],[819,.809],[640,.761],[448,.705]]) {
      const factor = Math.min(1, edge/longest);
      canvas.width = Math.max(1, Math.round(dom.width*factor));
      canvas.height = Math.max(1, Math.round(dom.height*factor));
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(dom, 0, 0, canvas.width, canvas.height);
      const src = canvas.toDataURL('image/jpeg',quality);
      if (src.startsWith('data:image/jpeg,') || src.startsWith('data:image/jpeg;base64,')) {
        if (src.length <= 138000) return src;
      }
    }
    return '';
  }

  captureCanvasDataUrl(type = 'image/jpeg', quality = 0.92) {
    if (this._contextLost || this._disposed) return '';
    const dom = this.renderer && this.renderer.domElement;
    if (!dom || typeof dom.toDataURL !== 'function') return '';
    this._renderFrame();
    return type === 'image/png' ? dom.toDataURL(type) : dom.toDataURL(type, quality);
  }

  onTick(fn) {
    if (typeof fn === 'function') this._tickListeners.add(fn);
    return () => this.offTick(fn);
  }

  offTick(fn) {
    this._tickListeners.delete(fn);
  }

  registerDetailFilter(filter) {
    this._detailFilters.add(filter);
    return () => this._detailFilters.delete(filter);
  }

  onAfterRender(fn) {
    if (typeof fn === 'function') this._afterRenderListeners.add(fn);
    return () => this.offAfterRender(fn);
  }

  offAfterRender(fn) {
    this._afterRenderListeners.delete(fn);
  }

  get isRunning() {
    return this._rafId != null && !this._paused;
  }

  start() {
    if (this._rafId !== null || this._disposed || this._contextLost) return;
    this._paused = false;
    this._clock.start();
    this._lastRafMs = 0;
    this._lastTickPerfNow = 0;
    if (this._startedAtMs === null) {
      this._startedAtMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    }
    const tick = (nowMs) => {
      if (this._paused || this._disposed || this._contextLost) {
        this._rafId = null;
        return;
      }
      this._rafId = requestAnimationFrame(tick);
      const tTickStart = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const rawGapMs = this._lastTickPerfNow > 0 ? (tTickStart - this._lastTickPerfNow) : 0;
      this._lastTickPerfNow = tTickStart;

      // 优先使用浏览器合成器垂直同步时间戳 nowMs 计算帧间隔，消除 JS 主线程回调微抖动导致的平滑运动“抽帧感”
      let rawDt;
      if (typeof nowMs === 'number' && Number.isFinite(nowMs)) {
        if (this._lastRafMs > 0 && nowMs > this._lastRafMs) {
          rawDt = (nowMs - this._lastRafMs) * 0.001;
          this._clock.getDelta();
        } else {
          rawDt = this._clock.getDelta();
        }
        this._lastRafMs = nowMs;
      } else {
        rawDt = this._clock.getDelta();
      }

      // Stale-Tab Guard：后台标签页或 >500ms 暂停间隔不污染帧率与 DevProfiler
      const docHidden = typeof document !== 'undefined' && Boolean(document.hidden);
      const isStaleFrame = Boolean(docHidden || this._tabReturnedStale || rawGapMs > STALE_TAB_GAP_MS || (rawDt * 1000) > STALE_TAB_GAP_MS);
      this._lastFrameStale = isStaleFrame;
      if (!docHidden && this._tabReturnedStale && rawGapMs <= STALE_TAB_GAP_MS) {
        this._tabReturnedStale = false;
      }
      if (isStaleFrame) {
        this._lastFramePerfNow = 0;
      }
      this._lastFrameIntervalMs = !isStaleFrame && rawGapMs > 0 ? rawGapMs : 0;

      const dt = Math.min(Math.max(rawDt, 0), 0.05);
      this._elapsed += dt;
      if (this.materials?.pbrUniforms?.uWeatherTime) {
        this.materials.pbrUniforms.uWeatherTime.value = this._elapsed;
      }

      const tSimStart = typeof performance !== 'undefined' ? performance.now() : tTickStart;
      if (this._flight) {
        this._flight.elapsed += dt;
        const rawT = Math.min(1, this._flight.elapsed / this._flight.duration);
        const t = rawT < 0.5 ? 4 * rawT * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 3) / 2;
        this.camera.position.lerpVectors(this._flight.startPos, this._flight.endPos, t);
        this.controls.target.lerpVectors(this._flight.startTarget, this._flight.endTarget, t);
        if (rawT >= 1) this._flight = null;
      }

      if (this.controls && this.controls.enabled) {
        try {
          this.controls.update();
        } catch (err) {
          this._logThrottledError('controls.update', 'controls.update() error', err);
        }
      }
      for (const fn of this._tickListeners) {
        try {
          fn(dt, this._elapsed);
        } catch (err) {
          this._logThrottledError(fn, 'onTick listener error', err);
        }
      }
      const tSimEnd = typeof performance !== 'undefined' ? performance.now() : tSimStart;
      this._lastSimMs = tSimEnd - tSimStart;
      const backdrop = this._lastBackdropMs !== null;
      const skipBackdrop = backdrop && tSimEnd - this._lastBackdropMs < 1000 / 12;
      if (backdrop && !skipBackdrop) this._lastBackdropMs = tSimEnd;

      try {
        if (this._skipRender || skipBackdrop) {
          this._lastShadowMs = 0;
        } else {
          const tSh = typeof performance !== 'undefined' ? performance.now() : tSimEnd;
          this._updateDynamicShadowAndClip();
          this._lastShadowMs = (typeof performance !== 'undefined' ? performance.now() : tSh) - tSh;
        }
      } catch (err) {
        this._logThrottledError('_updateDynamicShadowAndClip', 'shadow/clip update error', err);
      }
      try {
        this._renderFrame(skipBackdrop);
      } catch (err) {
        this._logThrottledError('_renderFrame', 'renderFrame error', err);
      }

      const tTailStart = typeof performance !== 'undefined' ? performance.now() : tSimEnd;
      for (const fn of this._afterRenderListeners) {
        try {
          fn(dt, this._elapsed);
        } catch (err) {
          this._logThrottledError(fn, 'onAfterRender listener error', err);
        }
      }
      const tTailEnd = typeof performance !== 'undefined' ? performance.now() : tTailStart;
      this._lastTailMs = tTailEnd - tTailStart;
      this._lastTotalWorkMs = tTailEnd - tTickStart;
    };
    tick();
  }

  pause() {
    this._paused = true;
    this._lastRafMs = 0;
    if (this._rafId !== null) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
  }

  resume() {
    if (this._disposed || this._contextLost) return;
    this._paused = false;
    this._lastRafMs = 0;
    this._clock.getDelta();
    this.start();
  }

  stepExternal(dt = 1 / 30, opts = {}) {
    if (this._contextLost || this._disposed) return;
    const stepDt = Math.max(0, Number.isFinite(dt) ? dt : 1 / 30);
    this._elapsed += stepDt;
    if (this.materials?.pbrUniforms?.uWeatherTime) {
      this.materials.pbrUniforms.uWeatherTime.value = this._elapsed;
    }
    if (!opts.skipControls && this.controls && this.controls.enabled) {
      try {
        this.controls.update();
      } catch (err) {
        this._logThrottledError('controls.update', 'stepExternal controls.update error', err);
      }
    }
    for (const fn of this._tickListeners) {
      try {
        fn(stepDt, this._elapsed);
      } catch (err) {
        this._logThrottledError(fn, 'stepExternal onTick listener error', err);
      }
    }
    if (typeof opts.postTick === 'function') {
      try {
        opts.postTick(stepDt, this._elapsed);
      } catch (err) {
        this._logThrottledError('postTick', 'stepExternal postTick error', err);
      }
    }
    if (opts.forceReflection) this._reflForceUpdate = true;
    try {
      this._updateDynamicShadowAndClip(Boolean(opts.forceShadow));
    } catch (err) {
      this._logThrottledError('_updateDynamicShadowAndClip', 'stepExternal shadow/clip error', err);
    }
    try {
      this._renderFrame();
    } catch (err) {
      this._logThrottledError('_renderFrame', 'stepExternal renderFrame error', err);
    }
  }

  disposeEnvironmentMaps() {
    for (const rt of this._envMaps.values()) {
      if (rt && typeof rt.dispose === 'function') rt.dispose();
    }
    this._envMaps.clear();
    this._envBlendTarget?.dispose();
    this._envBlendQuad?.material.dispose();
    this._envBlendQuad?.dispose();
    this._envBlendTarget = null;
    this._envBlendQuad = null;
    this._envBlendStep = -1;
    if (this._pmremGenerator) {
      this._pmremGenerator.dispose();
      this._pmremGenerator = null;
    }
    this.scene.environment = null;
    this.scene.environmentIntensity = 0.0;
  }

  disposeWaterReflection() {
    if (this._waterReflectionRT) {
      this._waterReflectionRT.dispose();
      this._waterReflectionRT = null;
    }
    this._waterReflectionTargets.length = 0;
    this._reflLastUpdated = false;
  }

  disposePostProcessing() {
    if (this._animeOutlinePass && typeof this._animeOutlinePass.dispose === 'function') {
      this._animeOutlinePass.dispose();
    }
    if (this._bloomPass && typeof this._bloomPass.dispose === 'function') {
      this._bloomPass.dispose();
    }
    if (this._speedBlurPass && typeof this._speedBlurPass.dispose === 'function') {
      this._speedBlurPass.dispose();
    }
    if (this._outputPass && typeof this._outputPass.dispose === 'function') {
      this._outputPass.dispose();
    }
    if (this._smaaPass && typeof this._smaaPass.dispose === 'function') {
      this._smaaPass.dispose();
    }
    if (this._fxaaPass && typeof this._fxaaPass.dispose === 'function') {
      this._fxaaPass.dispose();
    }
    if (this._composer && typeof this._composer.dispose === 'function') {
      this._composer.dispose();
    }
    if (this._composerRenderTarget && typeof this._composerRenderTarget.dispose === 'function') {
      this._composerRenderTarget.dispose();
    }
    this._composer = null;
    this._renderPass = null;
    this._animeOutlinePass = null;
    this._bloomPass = null;
    this._speedBlurPass = null;
    this._outputPass = null;
    this._smaaPass = null;
    this._smaaEnabled = false;
    this._fxaaPass = null;
    this._fxaaEnabled = false;
    this._appleGpuMsaaBypass = false;
    this._composerRenderTarget = null;
    this._composerMsaaSamplesUsed = null;
    this._composerPhysicalSize.set(0, 0);
    this._postProcessingFailed = false;
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    this.pause();

    if (typeof window !== 'undefined' && this._onWindowResize) {
      window.removeEventListener('resize', this._onWindowResize);
      this._onWindowResize = null;
    }
    if (typeof document !== 'undefined' && this._onVisibilityChange && typeof document.removeEventListener === 'function') {
      document.removeEventListener('visibilitychange', this._onVisibilityChange, false);
      this._onVisibilityChange = null;
    }
    if (this.canvas && typeof this.canvas.removeEventListener === 'function') {
      if (this._onContextLost) this.canvas.removeEventListener('webglcontextlost', this._onContextLost, false);
      if (this._onContextRestored) this.canvas.removeEventListener('webglcontextrestored', this._onContextRestored, false);
      this._onContextLost = null;
      this._onContextRestored = null;
    }
    if (this.controls) {
      if (this._onControlsStart && typeof this.controls.removeEventListener === 'function') {
        this.controls.removeEventListener('start', this._onControlsStart);
      }
      if (typeof this.controls.dispose === 'function') {
        this.controls.dispose();
      }
      this._onControlsStart = null;
    }
    if (typeof this._unsubModeChange === 'function') {
      this._unsubModeChange();
      this._unsubModeChange = null;
    }

    this._removeContextLostOverlay();
    this._tickListeners.clear();
    for (const filter of this._detailFilters) filter.dispose?.();
    this._detailFilters.clear();
    this.staticMapMatrices.dispose();
    this._afterRenderListeners.clear();
    this._timeOfDayListeners.clear();
    this._contextListeners.clear();
    this._tickErrorTimestamps.clear();
    this._reflPrevNodes.length = 0;
    this._reflPrevVis.length = 0;

    this.disposePostProcessing();
    this.disposeWaterReflection();
    this.disposeEnvironmentMaps();

    if (this.sunLight && this.sunLight.shadow) {
      if (this.sunLight.shadow.map) {
        this.sunLight.shadow.map.dispose();
        this.sunLight.shadow.map = null;
      }
      if (this.sunLight.shadow.mapPass) {
        this.sunLight.shadow.mapPass.dispose();
        this.sunLight.shadow.mapPass = null;
      }
    }
    if (this.materials && typeof this.materials.dispose === 'function') {
      this.materials.dispose();
    }
    if (this.renderer && typeof this.renderer.dispose === 'function') {
      this.renderer.dispose();
    }
  }

  getRenderStats() {
    const info = this.renderer?.info;
    const composerReady = Boolean(
      this._composer &&
      this.materials?.mode === 'toon' &&
      (this._animeOutlineEnabled || this._isBloomActiveNow())
    );
    const smaaActive = Boolean(composerReady && this._smaaPass && this._smaaPass.enabled);
    const fxaaActive = Boolean(composerReady && this._fxaaPass && this._fxaaPass.enabled);
    return {
      calls: this._lastFrameCalls ?? info?.render?.calls ?? 0,
      triangles: this._lastFrameTriangles ?? info?.render?.triangles ?? 0,
      geometries: info?.memory?.geometries ?? 0,
      textures: info?.memory?.textures ?? 0,
      timeOfDay: this._timeOfDay,
      style: this.materials?.mode || 'toon',
      qualityTier: this._qualityTier,
      dpr: Number((typeof this.renderer?.getPixelRatio === 'function' ? this.renderer.getPixelRatio() : 1).toFixed(2)),
      anisotropy: this.materials?._maxAnisotropy ?? this._qualityProfile?.anisotropy ?? 8,
      gpuRenderer: this._gpuRenderer || 'unknown',
      isAppleGpu: Boolean(this._isAppleGpu),
      appleGpuMsaaBypass: Boolean(this._appleGpuMsaaBypass),
      composerMsaaSamples: this._composerMsaaSamplesUsed ?? 0,
      composerSize: [this._composerPhysicalSize.x, this._composerPhysicalSize.y],
      composerMaxWidth: this._qualityProfile?.composerMaxWidth ?? DEFAULT_COMPOSER_MAX_W,
      composerMaxHeight: this._qualityProfile?.composerMaxHeight ?? DEFAULT_COMPOSER_MAX_H,
      smaaEnabled: Boolean(this._smaaEnabled),
      smaaActive,
      fxaaEnabled: Boolean(this._fxaaEnabled),
      fxaaActive,
      shadowsEnabled: this.getShadowsEnabled(),
      shadowHalfSpan: this.sunLight?.shadow?.camera?.right ?? 0,
      shadowsChosen: Boolean(this._renderPrefs?.shadowsChosen),
      postFxEnabled: this.getPostFxEnabled(),
      postFxChosen: Boolean(this._renderPrefs?.postFxChosen),
      qualityChosen: Boolean(this._renderPrefs?.qualityChosen),
      skipRender: Boolean(this._skipRender),
      antialias: Boolean(this.renderer?.getContextAttributes?.()?.antialias),
      cpuRelease: this.getCpuReleaseStats(),
      normalQuantize: this.getNormalQuantizeStats(),
    };
  }

  getStats() {
    const info = this.renderer.info;
    const ft = this._getFrameTimeStats();
    return {
      mode: this.materials.mode,
      qualityTier: this._qualityTier,
      isMobileClient: this._isMobileClient,
      isMobileDevice: Boolean(this._isMobileDevice),
      isTablet: this._isTablet,
      isIPad: this._isIPad,
      contextLost: this._contextLost,
      gpuRenderer: this._gpuRenderer || 'unknown',
      isAppleGpu: Boolean(this._isAppleGpu),
      appleGpuMsaaBypass: Boolean(this._appleGpuMsaaBypass),
      smaaEnabled: Boolean(this._smaaEnabled),
      smaaActive: Boolean(this._shouldUseComposer() && this._smaaPass && this._smaaPass.enabled),
      fxaaEnabled: Boolean(this._fxaaEnabled),
      fxaaActive: Boolean(this._shouldUseComposer() && this._fxaaPass && this._fxaaPass.enabled),
      shadowsEnabled: this.getShadowsEnabled(),
      shadowHalfSpan: this.sunLight?.shadow?.camera?.right ?? 0,
      shadowsChosen: Boolean(this._renderPrefs?.shadowsChosen),
      postFxEnabled: this.getPostFxEnabled(),
      postFxChosen: Boolean(this._renderPrefs?.postFxChosen),
      qualityChosen: Boolean(this._renderPrefs?.qualityChosen),
      anisotropy: this.materials?._maxAnisotropy ?? this._qualityProfile?.anisotropy ?? 8,
      antialias: Boolean(this.renderer?.getContextAttributes?.()?.antialias),
      normalQuantize: this.getNormalQuantizeStats(),
      skipRender: Boolean(this._skipRender),
      timeOfDay: this._timeOfDay,
      toneMapping: this.renderer.toneMapping,
      pixelRatio: typeof this.renderer.getPixelRatio === 'function' ? this.renderer.getPixelRatio() : 1,
      composerSize: [this._composerPhysicalSize.x, this._composerPhysicalSize.y],
      composerMsaaSamples: this._composerMsaaSamplesUsed ?? 0,
      shadowMapSize: this.sunLight && this.sunLight.shadow ? this.sunLight.shadow.mapSize.x : 0,
      shadowAutoUpdate: Boolean(this.renderer.shadowMap && this.renderer.shadowMap.autoUpdate),
      hasEnvironmentMap: Boolean(this.scene.environment),
      environmentIntensity: this.scene.environmentIntensity,
      animeOutlineEnabled: this._animeOutlineEnabled,
      animeOutlineActive: Boolean(this._shouldUseComposer() && this._animeOutlineEnabled),
      animeOutlineSize: this._animeOutlinePass ? this._animeOutlinePass.getNormalTargetSize() : [0, 0],
      animeOutlineCulled: this._animeOutlinePass ? this._animeOutlinePass.getLastCulledCount() : 0,
      bloomEnabled: this._bloomEnabled,
      bloomActive: Boolean(this._shouldUseComposer() && this._isBloomActiveNow()),
      speedBlur: Number(this._speedBlurIntensity.toFixed(3)),
      speedBlurActive: Boolean(this._shouldUseComposer() && this._speedBlurPass && this._speedBlurPass.enabled),
      drivingSpeedMps: Number(this._drivingSpeedMps.toFixed(2)),
      avgFrameMs: ft.avgFrameMs,
      p95FrameMs: ft.p95FrameMs,
      maxFrameMs: ft.maxFrameMs,
      lastFrameTimings: this.getLastFrameTimings(),
      waterReflectionEnabled: this._waterReflectionEnabled,
      waterReflectionActive: this._reflLastUpdated && !this._reflSkippedByView,
      waterReflectionGated: this._reflSkippedByView,
      waterReflectionSize: [this._waterReflectionRTSize.x, this._waterReflectionRTSize.y],
      layers: [...this.layers.keys()],
      drawCalls: this._lastFrameCalls ?? info.render.calls,
      triangles: this._lastFrameTriangles ?? info.render.triangles,
      camera: {
        position: this.camera.position.toArray().map((n) => Number(n.toFixed(2))),
        target: this.controls.target.toArray().map((n) => Number(n.toFixed(2))),
      },
    };
  }
}
