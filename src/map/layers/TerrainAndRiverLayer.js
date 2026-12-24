import { emitOutsideClubFoundations } from '../landmarks/luobozhou-sunset-bar/ClubPlan.js';
import { emitOutsideWenchangRamps } from './WenchangUnderpass.js';
import { createPaletteSampler } from '../../engine/AtmospherePalette.js';
import { assetUrl } from '../../engine/AssetUrl.js';
import * as THREE from 'three';
import {
  PLINTH_BOUNDS,
  clipPolygonToRect,
  isInsidePlinth,
  pointInRing,
  pushUpwardTriangle,
} from '../MapBounds.js';
import { getLandmarkExclusionZone } from '../LandmarkExclusions.js';

/**
 * 阶段 1.3：地形底座 + 百里柳江水系 + 真 3D 立体石砌驳岸
 * 完全独立模块与独立 THREE.Group（零黏连，可单独隐藏、替换或上色）
 */

export function createTerrainAndRiverLayer(geometryData, mapCtx, materialLib) {
  const group = new THREE.Group();
  group.name = 'TerrainAndRiverLayer';

  const terrainGroup = buildSculptedTerrain(geometryData, mapCtx, materialLib);
  const plinthGroup = buildCollectorPlinth(mapCtx, materialLib);
  const parksGroup = buildFlatUrbanParks(geometryData, mapCtx, materialLib);
  const waterGroup = buildRiverAndPonds(geometryData, mapCtx, materialLib);
  const embankmentGroup = buildStoneEmbankments(geometryData, mapCtx, materialLib);

  group.add(terrainGroup, plinthGroup, parksGroup, waterGroup, embankmentGroup);

  const extraObstacleMeshes = [];
  group.traverse((o) => {
    if (o && o.isMesh && o.userData && o.userData.extraObstacle) {
      extraObstacleMeshes.push(o);
    }
  });
  group.userData.extraObstacleMeshes = extraObstacleMeshes;

  const waterCtrl = waterGroup.userData._waterController;
  if (waterCtrl) {
    group.userData.updateWater = waterCtrl.updateWater;
    group.userData.setWaterTimeOfDay = waterCtrl.setWaterTimeOfDay;
    group.userData.getWaterTimeOfDay = waterCtrl.getWaterTimeOfDay;
    group.userData.setPlanarReflection = waterCtrl.setPlanarReflection;
    group.userData.waterMesh = waterCtrl.waterMeshes.river;
    group.userData.waterY = waterCtrl.waterY;
    group.userData.waterMaterials = waterCtrl.waterMaterials;
    group.userData.waterMeshes = waterCtrl.waterMeshes;
    group.userData.disposeWater = waterCtrl.disposeWater;
  }

  return group;
}

/**
 * 新海诚 / 日式「三渲二」动态流动平面镜面反射百里柳江水体时间预设
 * - 晴昼：清澈饱和动漫碧蓝青 #0e5c82 → #1888a6 → #22a8bd + 湛蓝天云平面倒影 + 白色流动日照波纹与清晰岸线白浪带
 * - 黄昏：瑰丽紫金暮色天光 + 暖金倒影波光
 * - 蓝调夜景（1:1 复刻马鞍山实拍）：深蓝靛江面 #091a2e → #112a44 + 桥梁/地王/霓虹/喷泉实时水波拉伸倒影
 */
const WATER_TOD_PRESETS = Object.freeze({
  day: Object.freeze({
    sunDir: [-0.60, 0.56, 0.57],
    sunColor: 0xfff3de,
    sunIntensity: 1.18,
    skyZenith: 0x3b8ce4,
    skyMid: 0x8ccaf8,
    skyHorizon: 0xc4dcee,
    cityBounce: 0x8ec4d8,
    fogColor: 0xd4eafc,
    riverDeep: 0x0b5169,
    riverShallow: 0x198793,
    riverShore: 0x45b1ad,
    riverScatter: 0x4cd8dc,
    pondDeep: 0x147094,
    pondShallow: 0x26a4bc,
    pondShore: 0x40c6d0,
    pondScatter: 0x58e0da,
    specStrength: 1.24,
    nightFactor: 0.0,
  }),
  sunset: Object.freeze({
    sunDir: [-0.86, 0.20, 0.47],
    sunColor: 0xffc88c,
    sunIntensity: 1.32,
    skyZenith: 0x394b98,
    skyMid: 0xe68fa8,
    skyHorizon: 0xffc88a,
    cityBounce: 0xc28a9c,
    fogColor: 0xf4baa8,
    riverDeep: 0x1e3866,
    riverShallow: 0x345c84,
    riverShore: 0x52829c,
    riverScatter: 0x86a2b8,
    pondDeep: 0x22406e,
    pondShallow: 0x3c688e,
    pondShore: 0x5c8ea4,
    pondScatter: 0x8eaac0,
    specStrength: 1.56,
    nightFactor: 0.24,
  }),
  night: Object.freeze({
    sunDir: [0.42, 0.58, -0.70],
    sunColor: 0x9abcf4,
    sunIntensity: 0.36,
    skyZenith: 0x0b1634,
    skyMid: 0x1a2e58,
    skyHorizon: 0x3b4466,
    cityBounce: 0x2e3c5c,
    fogColor: 0x162444,
    riverDeep: 0x08182e,
    riverShallow: 0x102846,
    riverShore: 0x183a5c,
    riverScatter: 0x224c6e,
    pondDeep: 0x0a1e36,
    pondShallow: 0x143050,
    pondShore: 0x1d4468,
    pondScatter: 0x265476,
    specStrength: 0.34,
    nightFactor: 1.0,
  }),
});

let _cachedWaterNormalTex = null;
const _waterNormalWaiters = [];

function getSharedWaterNormalTexture(onLoaded) {
  if (_cachedWaterNormalTex) {
    if (_cachedWaterNormalTex.userData && _cachedWaterNormalTex.userData.loaded && onLoaded) {
      onLoaded(_cachedWaterNormalTex);
    } else if (onLoaded) {
      _waterNormalWaiters.push(onLoaded);
    }
    return _cachedWaterNormalTex;
  }

  // 1x1 中性线性法线占位纹理（Node 无头环境或纹理异步加载前无缝切换至 3 频解析波纹）
  const fallback = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1, THREE.RGBAFormat);
  fallback.wrapS = THREE.RepeatWrapping;
  fallback.wrapT = THREE.RepeatWrapping;
  fallback.colorSpace = THREE.NoColorSpace;
  fallback.needsUpdate = true;
  fallback.userData = { loaded: false };
  _cachedWaterNormalTex = fallback;
  if (onLoaded) _waterNormalWaiters.push(onLoaded);

  if (typeof window !== 'undefined' && typeof Image !== 'undefined') {
    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin('anonymous');
    loader.load(
      assetUrl('/public/textures/pbr/water-normal.webp'),
      (tex) => {
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.colorSpace = THREE.NoColorSpace;
        tex.anisotropy = 4;
        tex.needsUpdate = true;
        tex.userData = { loaded: true };
        _cachedWaterNormalTex = tex;
        while (_waterNormalWaiters.length > 0) {
          const cb = _waterNormalWaiters.shift();
          try { cb(tex); } catch { /* ignore */ }
        }
      },
      undefined,
      () => {
        // 加载失败时静默保持 3 频解析波纹兜底
      }
    );
  }
  return _cachedWaterNormalTex;
}

const SHORE_DIST_MAX_M = 48.0;

/**
 * 512×512 柳江+内湖岸线距离场 DataTexture（两遍 Chamfer 距离变换，< 5ms）
 * 供水面着色器零额外顶点、零额外 Draw Call 实现真实岸边水深渐变与靠岸浪高衰减
 */
function buildShoreDistanceTexture(geometryData) {
  const size = 512;
  const B = PLINTH_BOUNDS;
  const spanX = B.maxX - B.minX;
  const spanZ = B.maxZ - B.minZ;
  const cellM = Math.sqrt((spanX / size) * (spanZ / size));
  const diagM = cellM * 1.41421356;

  const dist = new Float32Array(size * size);
  dist.fill(SHORE_DIST_MAX_M);

  const isOnPlinthBorder = (x, z) =>
    Math.abs(x - B.minX) < 1.5 ||
    Math.abs(x - B.maxX) < 1.5 ||
    Math.abs(z - B.minZ) < 1.5 ||
    Math.abs(z - B.maxZ) < 1.5;

  function rasterizeSegment(ax, az, bx, bz) {
    if (isOnPlinthBorder(ax, az) && isOnPlinthBorder(bx, bz)) return;
    const u0 = ((ax - B.minX) / spanX) * (size - 1);
    const v0 = ((az - B.minZ) / spanZ) * (size - 1);
    const u1 = ((bx - B.minX) / spanX) * (size - 1);
    const v1 = ((bz - B.minZ) / spanZ) * (size - 1);
    const steps = Math.max(1, Math.ceil(Math.hypot(u1 - u0, v1 - v0) * 1.5));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const ix = Math.max(0, Math.min(size - 1, Math.round(u0 + (u1 - u0) * t)));
      const iz = Math.max(0, Math.min(size - 1, Math.round(v0 + (v1 - v0) * t)));
      dist[iz * size + ix] = 0.0;
    }
  }

  const waters = (geometryData && geometryData.waters) || [];
  for (let wi = 0; wi < waters.length; wi++) {
    const w = waters[wi];
    if (!w || !Array.isArray(w.rings)) continue;
    const ringCount = wi === 0 ? w.rings.length : Math.min(1, w.rings.length);
    for (let ri = 0; ri < ringCount; ri++) {
      const rawRing = w.rings[ri];
      if (!rawRing || rawRing.length < 3) continue;
      const ring = clipPolygonToRect(rawRing, B);
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i];
        const b = ring[(i + 1) % ring.length];
        rasterizeSegment(a[0], a[1], b[0], b[1]);
      }
    }
  }

  // Forward Chamfer pass
  for (let z = 0; z < size; z++) {
    const row = z * size;
    for (let x = 0; x < size; x++) {
      let d = dist[row + x];
      if (x > 0) {
        const cand = dist[row + x - 1] + cellM;
        if (cand < d) d = cand;
      }
      if (z > 0) {
        const prevRow = row - size;
        const cUp = dist[prevRow + x] + cellM;
        if (cUp < d) d = cUp;
        if (x > 0) {
          const cUL = dist[prevRow + x - 1] + diagM;
          if (cUL < d) d = cUL;
        }
        if (x + 1 < size) {
          const cUR = dist[prevRow + x + 1] + diagM;
          if (cUR < d) d = cUR;
        }
      }
      dist[row + x] = d;
    }
  }
  // Backward Chamfer pass
  for (let z = size - 1; z >= 0; z--) {
    const row = z * size;
    for (let x = size - 1; x >= 0; x--) {
      let d = dist[row + x];
      if (x + 1 < size) {
        const cand = dist[row + x + 1] + cellM;
        if (cand < d) d = cand;
      }
      if (z + 1 < size) {
        const nextRow = row + size;
        const cDn = dist[nextRow + x] + cellM;
        if (cDn < d) d = cDn;
        if (x + 1 < size) {
          const cDR = dist[nextRow + x + 1] + diagM;
          if (cDR < d) d = cDR;
        }
        if (x > 0) {
          const cDL = dist[nextRow + x - 1] + diagM;
          if (cDL < d) d = cDL;
        }
      }
      dist[row + x] = d;
    }
  }

  const rgba = new Uint8Array(size * size * 4);
  const invMax = 255 / SHORE_DIST_MAX_M;
  for (let i = 0; i < size * size; i++) {
    const v = Math.max(0, Math.min(255, Math.round(dist[i] * invMax)));
    const o = i * 4;
    rgba[o] = v;
    rgba[o + 1] = v;
    rgba[o + 2] = v;
    rgba[o + 3] = 255;
  }

  const tex = new THREE.DataTexture(rgba, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

const WATER_VERTEX_SHADER = /* glsl */ `
  uniform mat4 uReflectionMatrix;

  varying vec3 vWorldPos;
  varying float vFogDepth;
  varying vec4 vReflectCoord;

  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    vReflectCoord = uReflectionMatrix * worldPos;
    vec4 mvPos = viewMatrix * worldPos;
    vFogDepth = -mvPos.z;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const WATER_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform float uSunIntensity;
  uniform vec3 uSkyZenithColor;
  uniform vec3 uSkyMidColor;
  uniform vec3 uSkyHorizonColor;
  uniform vec3 uCityBounceColor;
  uniform vec3 uDeepColor;
  uniform vec3 uShallowColor;
  uniform vec3 uShoreColor;
  uniform vec3 uScatterColor;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;
  uniform float uWaveScale;
  uniform float uSpecStrength;
  uniform float uNightFactor;
  uniform float uRainMist;
  uniform float uRainIntensity;
  uniform float uRainbowIntensity;
  uniform float uBaseOpacity;
  uniform sampler2D uWaterNormal;
  uniform float uHasWaterNormal;
  uniform sampler2D uShoreDistMap;
  uniform float uHasShoreDistMap;
  uniform vec4 uShoreBounds;
  uniform sampler2D uReflectionMap;
  uniform float uHasReflection;
  uniform float uReflectionStrength;

  varying vec3 vWorldPos;
  varying float vFogDepth;
  varying vec4 vReflectCoord;

  const float TWO_PI = 6.28318530718;
  const float PI = 3.14159265359;

  float hash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 34.5);
    return fract(p.x * p.y);
  }

  float valueNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  // 真实 3 频方向滚动水波（波长 17.3m / 5.9m / 1.9m，与 Nanning NativeMaterials 同源物理参数）
  // 返回 vec3(slopeX, slopeZ, filteredVariance)
  vec3 evalRippleOctave(
    vec2 wp,
    float t,
    float footprint,
    float ampBase,
    float wavelength,
    float angleOff,
    float speed,
    float weight,
    float layerIdx
  ) {
    // 硬件导数精确抗锯齿（自动在远距/掠射角将亚像素波纹能量转化为 GGX 粗糙度，彻底杜绝莫尔条纹）
    float aaWeight = clamp((sqrt((wavelength / 3.0) / footprint) - 2.0) / 4.93, 0.0, 1.0);
    float amp = ampBase * weight;
    float residualVar = (amp * amp) * (1.0 - aaWeight);

    float theta = 0.59356 + angleOff; // atan(0.56, 0.83) + angleOff
    float ca = cos(theta);
    float sa = sin(theta);
    vec2 dir = vec2(ca, sa);
    vec2 perp = vec2(-sa, ca);

    vec2 slope;
    if (uHasWaterNormal > 0.5) {
      vec2 uv = vec2(dot(wp, dir), dot(wp, perp)) / wavelength + vec2(t * (speed / wavelength), layerIdx * 0.37);
      vec2 ns = (texture2D(uWaterNormal, uv).xy * 2.0 - 1.0) * 3.0;
      slope = vec2(ns.x * ca - ns.y * sa, ns.x * sa + ns.y * ca) * (amp * aaWeight);
    } else {
      float k = TWO_PI / wavelength;
      vec2 d2 = vec2(ca * 0.6 - sa * 0.8, sa * 0.6 + ca * 0.8);
      float p1 = fract((dot(wp, dir) - t * speed) / wavelength) * TWO_PI;
      float p2 = fract((dot(wp, d2) * 1.37 - t * speed * 1.1) / wavelength) * TWO_PI;
      slope = (dir * cos(p1) + d2 * cos(p2)) * (amp * 1.25 * aaWeight);
    }

    return vec3(slope, residualVar);
  }

  // 两层细胞同心雨滴涟漪（近中景清晰呈现《言叶之庭》式扩散水环，远景 45..175m 平滑消散零莫尔条纹）
  // 返回 vec3(slopeX, slopeZ, ringGlint)
  vec3 evalRainRippleLayer(vec2 wp, float t, float cellSize, float speed, float density, vec2 seedOff) {
    vec2 p = wp / cellSize + seedOff;
    vec2 cell = floor(p);
    vec2 f = fract(p);

    float h1 = hash21(cell + vec2(11.3, 47.9));
    float h2 = hash21(cell + vec2(73.1, 19.7));
    float h3 = hash21(cell + vec2(37.7, 91.3));
    float h4 = hash21(cell + vec2(59.3, 23.1));

    // 根据雨量动态激活单元格密度，小雨稀疏诗意、暴雨密布跳跃
    float dropMask = smoothstep(1.0 - density - 0.12, 1.0 - density + 0.06, h4);
    if (dropMask <= 0.001) return vec3(0.0);

    float phase = fract(t * speed + h3);
    vec2 center = vec2(0.24 + 0.52 * h1, 0.24 + 0.52 * h2);
    vec2 d = f - center;
    float r = length(d);

    float waveR = phase * 0.42;
    float distToWave = abs(r - waveR);
    float ringBand = exp(-distToWave * 22.0) * smoothstep(0.0, 0.08, phase) * (1.0 - smoothstep(0.42, 1.0, phase));
    float rippleWave = sin((r - waveR) * 38.0) * ringBand * dropMask;
    float ringCrest = (1.0 - smoothstep(0.0, 0.075, distToWave)) * smoothstep(0.02, 0.14, phase) * (1.0 - smoothstep(0.40, 0.96, phase)) * dropMask;

    vec2 radDir = d / max(r, 0.002);
    return vec3(radDir * rippleWave, ringCrest);
  }

  vec3 evalRainRipples(vec2 wp, float t, float viewDist) {
    if (uRainIntensity <= 0.04) return vec3(0.0);
    float distFade = 1.0 - smoothstep(45.0, 175.0, viewDist);
    if (distFade <= 0.001) return vec3(0.0);
    float glintFade = 1.0 - smoothstep(26.0, 92.0, viewDist);

    float density1 = clamp(0.26 + uRainIntensity * 0.68, 0.0, 0.96);
    float density2 = clamp(0.18 + uRainIntensity * 0.74, 0.0, 0.96);
    vec3 r1 = evalRainRippleLayer(wp, t, 2.55, 0.78, density1, vec2(0.0, 0.0));
    vec3 r2 = evalRainRippleLayer(wp, t, 1.38, 1.12, density2, vec2(17.4, 31.8));

    float amp = (0.048 + 0.072 * uRainIntensity) * distFade;
    vec2 ripSlope = (r1.xy * 0.62 + r2.xy * 0.44) * amp;
    float ripGlint = clamp((r1.z * 0.64 + r2.z * 0.48) * uRainIntensity * glintFade, 0.0, 1.0);
    return vec3(ripSlope, ripGlint);
  }

  // 真实大气天空 + 远岸城市地平线反射渐变
  vec3 sampleRealisticSkyReflection(vec3 reflDir, vec3 sunDir) {
    float h = clamp(reflDir.y, 0.0, 1.0);
    float lowBand = smoothstep(0.0, 0.28, h);
    float highBand = smoothstep(0.16, 0.85, pow(max(h, 0.0001), 0.76));
    vec3 sky = mix(uSkyHorizonColor, uSkyMidColor, lowBand);
    sky = mix(sky, uSkyZenithColor, highBand);

    // 低仰角混入自然城市/远山滨江环境反光，避免像孤立海面一样发空泛白
    float cityBand = 1.0 - smoothstep(0.0, 0.14, h);
    sky = mix(sky, uCityBounceColor, cityBand * 0.48);

    // 真实米氏大气太阳辉光反射
    float sunAlign = max(dot(reflDir, sunDir), 0.0);
    float mieBroad = pow(max(sunAlign, 0.0001), 6.0) * 0.16 * uSunIntensity * (1.0 - uNightFactor * 0.78);
    float mieTight = pow(max(sunAlign, 0.0001), 28.0) * 0.32 * uSunIntensity * (1.0 - uNightFactor * 0.82);
    sky += uSunColor * (mieBroad + mieTight);

    // 柔和写实高空积云倒影层次
    vec2 cloudUv = reflDir.xz / (h + 0.32) * 0.95 + vec2(uTime * 0.0022, -uTime * 0.0014);
    float cloudN = valueNoise(cloudUv) * 0.62 + valueNoise(cloudUv * 2.15 + vec2(4.7, 2.3)) * 0.38;
    float cloudMask = smoothstep(0.54, 0.84, cloudN) * smoothstep(0.05, 0.24, h) * (1.0 - smoothstep(0.60, 0.92, h));
    vec3 cloudTint = mix(uSkyHorizonColor * 1.05, uSunColor * 1.08, 0.26 * uSunIntensity);
    sky = mix(sky, cloudTint, cloudMask * 0.20 * (1.0 - uNightFactor * 0.82));

    return sky;
  }

  // GGX 微表面法线分布函数（阳光碎金闪烁核心）
  float D_GGX(float NdotH, float roughness) {
    float a = max(roughness * roughness, 0.0015);
    float a2 = a * a;
    float d = (NdotH * NdotH) * (a2 - 1.0) + 1.0;
    return a2 / (PI * d * d + 0.0001);
  }

  void main() {
    vec3 toCam = cameraPosition - vWorldPos;
    float viewDist = max(length(toCam), 0.001);
    vec3 V = toCam / viewDist;
    vec3 L = normalize(uSunDir);
    vec2 wp = vWorldPos.xz;
    float t = uTime;

    // 1. 硬件 dFdx/dFdy 像素世界足迹（精准驱动 3 频抗锯齿）
    vec2 dpx = dFdx(wp);
    vec2 dpy = dFdy(wp);
    float footprint = max(sqrt(length(dpx) * length(dpy)), 0.0005);

    // 2. 岸边距离场查询（实现靠岸水深渐变与微浪衰减）
    float shoreDist = 48.0;
    if (uHasShoreDistMap > 0.5) {
      vec2 shoreUv = clamp((wp - uShoreBounds.xy) / uShoreBounds.zw, 0.001, 0.999);
      shoreDist = texture2D(uShoreDistMap, shoreUv).r * 48.0;
    }
    float shoreCalm = smoothstep(0.0, 14.0, shoreDist) * 0.55 + 0.45;
    float shoreShallowMask = 1.0 - smoothstep(1.0, 24.0, shoreDist);

    // 3. 大尺度顺流阵风波带（明显可见沿河道流动的明暗水纹）
    vec2 gustUv = wp / 210.0 + vec2(0.83, 0.56) * (t * 0.016);
    float gustSample = uHasWaterNormal > 0.5
      ? texture2D(uWaterNormal, gustUv).b
      : (valueNoise(wp * 0.010 + vec2(t * 0.032, t * 0.022)) * 0.65 + 0.20);
    float gustMod = mix(0.55, 1.38, smoothstep(0.24, 0.76, gustSample));
    float rippleAmp = 0.068 * uWaveScale * gustMod * shoreCalm;

    // 4. 3 层明显顺流滚动的动态波纹法线（17.3m 主涌浪 / 5.9m 江风波 / 1.9m 细碎水波 + dFdx/dFdy 抗锯齿）
    vec3 oct0 = evalRippleOctave(wp, t, footprint, rippleAmp, 17.3, 0.0, 1.65, 0.65, 0.0);
    vec3 oct1 = evalRippleOctave(wp, t, footprint, rippleAmp, 5.9, 0.68, 1.15, 0.60, 1.0);
    vec3 oct2 = evalRippleOctave(wp, t, footprint, rippleAmp, 1.9, -0.88, 0.68, 0.52, 2.0);

    vec2 slope = oct0.xy + oct1.xy + oct2.xy;
    float filteredVar = oct0.z + oct1.z + oct2.z;

    // 4.5 雨滴同心圆涟漪微扰（同步扭曲天空反射、平面建筑倒影与高光）
    vec3 rainRip = evalRainRipples(wp, t, viewDist);
    slope += rainRip.xy;
    float rainRingGlint = rainRip.z;

    // 屏幕空间斜率微分防止远景高光闪烁噪点（Toksvig/LEAN AA）；烟雨天气柔化微表面粗糙度，雨后彩虹保持清澈锐利倒影
    float slopeDerivVar = min((dot(dFdx(slope), dFdx(slope)) + dot(dFdy(slope), dFdy(slope))) * 0.25, 0.024);
    float rainbowClear = smoothstep(0.1, 0.85, uRainbowIntensity);
    float baseRough = max(0.032, mix(0.048, 0.072, uNightFactor) + uRainMist * 0.045 - rainbowClear * 0.012);
    float effRoughness = clamp(pow(pow(baseRough, 4.0) + (filteredVar + slopeDerivVar + 0.0012 * gustMod) * 2.0, 0.25), 0.034, 0.42);

    vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));
    float NdotV = clamp(dot(N, V), 0.001, 1.0);
    float NdotL = max(dot(N, L), 0.0);

    // 5. 三渲二清澈 Fresnel（晴昼保留宝石蔚蓝碧玉水色，雨后彩虹略增镜面折射率让双彩虹倒影铺满江面，黄昏/夜景凸显彩桥光柱）
    float sunsetReflBoost = smoothstep(0.05, 0.35, uNightFactor) * (1.0 - smoothstep(0.55, 0.95, uNightFactor));
    float rainbowDayBoost = rainbowClear * (1.0 - uNightFactor * 0.72);
    float baseF0 = mix(0.067, 0.25, uNightFactor) + sunsetReflBoost * 0.055 + rainbowDayBoost * 0.042;
    float maxRefl = mix(0.66, 0.90, clamp(uNightFactor + sunsetReflBoost * 0.38 + rainbowDayBoost * 0.24 + max(uSpecStrength - 1.32, 0.0) * 0.55, 0.0, 1.0));
    float fresnel = clamp(baseF0 + (1.0 - baseF0) * pow(max(1.0 - NdotV, 0.0001), mix(3.7, 2.5, uNightFactor)), baseF0, maxRefl);

    // 6. 浓郁动漫蔚蓝碧玉江水（#0e5c82 → #22a8bd）+ 明显流动水流波纹亮度带
    float flowTone = valueNoise(wp * 0.0085 - vec2(0.83, 0.56) * (t * 0.065));
    float flowFine = valueNoise(wp * 0.024 - vec2(0.56, -0.83) * (t * 0.095) + slope * 1.4);
    float waveCrest = clamp(dot(slope, vec2(0.65, 0.76)) * 3.8 + 0.5, 0.0, 1.0);
    float bodyMix = clamp(flowTone * 0.54 + flowFine * 0.26 + waveCrest * 0.20, 0.0, 1.0);
    vec3 waterBody = mix(uDeepColor, uShallowColor, bodyMix);

    // 岸边浅滩青绿渐变（驳岸、江心洲、内湖岸边清透通明）
    waterBody = mix(waterBody, uShoreColor, shoreShallowMask * (0.45 + 0.45 * shoreShallowMask));

    // 晴昼明快动感光照调制 + 波脊清透次表面散射
    waterBody *= (0.86 + 0.26 * NdotL * uSunIntensity);
    float backScatter = pow(max(dot(V, -L), 0.0001), 2.6);
    float slopeCrest = clamp(length(slope) * 4.2, 0.0, 1.0);
    float sss = (0.16 + 0.44 * backScatter) * (0.35 + 0.65 * slopeCrest) * (1.0 - NdotV * 0.45) * uSunIntensity * (1.0 - uNightFactor * 0.85);
    waterBody += uScatterColor * sss * 0.48;

    // 阴雨天将过于明快的晴昼绿松石江水沉静为《言叶之庭》式深邃翡翠石板蓝，贴合雨幕天色
    waterBody = mix(waterBody, vec3(0.05, 0.15, 0.23), uRainMist * 0.44 * (1.0 - uNightFactor));

    // 7. 真实天空反射 + 真·实时平面江面倒影（动态波纹法线驱动横向微抖 + 纵向拉长光柱！）
    vec3 R = reflect(-V, N);
    R.y = max(R.y, 0.015);
    vec3 skyRefl = sampleRealisticSkyReflection(R, L);
    vec3 reflColor = skyRefl;

    if (uHasReflection > 0.5 && vReflectCoord.w > 0.001) {
      vec2 baseUv = vReflectCoord.xy / vReflectCoord.w;
      float distScale = mix(1.0, 0.42, smoothstep(140.0, 1600.0, viewDist));
      // 横向随波浪微抖，纵向拉长扰动，在夜江上拉出实拍级红桥/地王/金边高楼摇曳光柱
      vec2 perturb = vec2(slope.x * 0.16, slope.y * 0.42) * distScale;
      vec2 uvMain = clamp(baseUv + perturb, 0.003, 0.997);
      vec3 planarSample = texture2D(uReflectionMap, uvMain).rgb;

      if (uNightFactor > 0.04) {
        // 3 点纵向拉长采样：保留跨江彩桥红/粉/金与摩天楼亮柱的上下摇曳拉丝倒影
        float stretch = (0.009 + abs(slope.y) * 0.26) * distScale;
        vec2 uvUp = clamp(baseUv + vec2(perturb.x * 1.18, perturb.y + stretch), 0.003, 0.997);
        vec2 uvDn = clamp(baseUv + vec2(perturb.x * 0.82, perturb.y - stretch * 1.25), 0.003, 0.997);
        vec3 sUp = texture2D(uReflectionMap, uvUp).rgb;
        vec3 sDn = texture2D(uReflectionMap, uvDn).rgb;
        vec3 stretched = planarSample * 0.44 + max(sUp, sDn) * 0.36 + (sUp + sDn) * 0.10;
        planarSample = mix(planarSample, stretched, smoothstep(0.04, 0.45, uNightFactor));
        // 温和提亮夜景倒影彩度与流光感（夜雨时保持霓虹彩桥倒影在雨环中饱满流淌）
        float nightRainBoost = smoothstep(0.45, 0.90, uNightFactor) * smoothstep(0.05, 0.55, uRainIntensity);
        planarSample *= mix(1.0, 1.24 + nightRainBoost * 0.14, uNightFactor);
      }

      float edgeFade = smoothstep(0.0, 0.035, baseUv.x) * smoothstep(1.0, 0.965, baseUv.x)
        * smoothstep(0.0, 0.035, baseUv.y) * smoothstep(1.0, 0.965, baseUv.y);
      // 柳江缓弯处可见岸树和楼身。晴天保留其色相，压低直射天空的镜面亮度。
      planarSample *= mix(vec3(0.64,0.74,0.81),vec3(1.),smoothstep(0.,.32,uNightFactor));
      float basePlanarDay = min(0.96, 0.891 + rainbowDayBoost * 0.07);
      float planarMix = clamp(uReflectionStrength * edgeFade * mix(basePlanarDay, 0.96, clamp(uNightFactor + sunsetReflBoost * 0.32, 0.0, 1.0)), 0.0, 1.0);
      reflColor = mix(skyRefl, planarSample, planarMix);
    }

    vec3 color = mix(waterBody, reflColor, fresnel);

    // 7.2 雨滴扩散银环微光（白天清冷银青、夜雨映照霓虹微光，绝不发白泛灰）
    if (rainRingGlint > 0.005) {
      vec3 dayRingCol = mix(vec3(0.72, 0.85, 0.93), uSunColor * 0.88, 0.20);
      vec3 nightRingCol = mix(vec3(0.46, 0.68, 0.94), reflColor * 1.25 + vec3(0.18, 0.28, 0.42), 0.52);
      vec3 ringCol = mix(dayRingCol, nightRingCol, uNightFactor);
      color += ringCol * rainRingGlint * mix(0.16, 0.22, uNightFactor);
    }

    // 7.5 清晰动感的岸边三渲二白浪线（随水波呼吸引动，晴昼亮白清凉，夜景淡蓝微亮）
    if (uHasShoreDistMap > 0.5 && shoreDist < 7.5) {
      float foamDistFade = 1.0 - smoothstep(260.0, 1150.0, viewDist) * 0.72;
      float foamNoise = valueNoise(wp * 0.16 - vec2(0.83, 0.56) * (t * 0.22)) * 0.62
        + valueNoise(wp * 0.38 + vec2(t * 0.16, -t * 0.12)) * 0.38;
      float foamWave = 0.5 + 0.5 * sin(shoreDist * 1.55 - t * 2.25 + flowTone * 4.5);
      float innerLine = smoothstep(3.8, 0.3, shoreDist) * smoothstep(0.22, 0.64, foamNoise);
      float outerRippleLine = smoothstep(6.2, 1.8, shoreDist) * smoothstep(0.58, 0.90, foamWave) * smoothstep(0.30, 0.68, foamNoise);
      float foamAlpha = clamp((innerLine * 0.78 + outerRippleLine * 0.48) * foamDistFade, 0.0, 0.82);
      vec3 foamCol = mix(vec3(0.97, 1.0, 1.0), uSunColor * 1.04, 0.18);
      foamCol = mix(foamCol, vec3(0.24, 0.38, 0.54), uNightFactor * 0.78);
      color = mix(color, foamCol, foamAlpha);
    }

    // 8. 明显可见的流动亮白阳光波纹闪烁 + GGX 碎金高光
    vec3 H = normalize(L + V);
    float NdotH = clamp(dot(N, H), 0.0001, 1.0);
    float VdotH = clamp(dot(V, H), 0.0001, 1.0);
    float specFresnel = 0.028 + (1.0 - 0.028) * pow(max(1.0 - VdotH, 0.0001), 5.0);
    float sunVis = smoothstep(0.02, 0.16, L.y);

    float ggxD = D_GGX(NdotH, effRoughness);
    float ggxSpec = min(ggxD * specFresnel * 0.32, 3.6);
    float glitterFade = 1.0 - smoothstep(180.0, 960.0, viewDist) * 0.65;
    float fineGlitter = pow(NdotH, 340.0) * 1.95 * glitterFade * (1.0 - uNightFactor * 0.88);
    // 晴昼顺流闪动的细腻日光波纹（烟雨天气自动柔化，避免阴雨天江面冒出刺眼晴日高光）
    float flowSparkleNoise = valueNoise(wp * vec2(0.18, 0.42) - vec2(0.83, 0.56) * (t * 0.75) + slope * 3.2);
    float dayWaveHighlight = smoothstep(0.76, 0.90, flowSparkleNoise * 0.70 + slopeCrest * 0.45) * glitterFade * (1.0 - uNightFactor) * (1.0 - uRainMist * 0.78);

    vec3 solarSpec = uSunColor * (ggxSpec + fineGlitter) * uSpecStrength * sunVis;
    solarSpec += vec3(0.98, 1.02, 1.06) * dayWaveHighlight * 0.28 * sunVis;
    solarSpec = mix(solarSpec, min(solarSpec, vec3(0.22, 0.28, 0.42)), uNightFactor);
    color += solarSpec;

    // 9. 夜景补充岸边微弱水波光韵（当无平面倒影纹理时作为兜底，有真实倒影时仅轻柔润色防抢戏）
    if (uNightFactor > 0.005) {
      float fallbackWeight = mix(1.0, 0.24, step(0.5, uHasReflection) * uReflectionStrength);
      float nightNearShore = 0.45 + 0.55 * shoreShallowMask;
      vec2 wWarp = wp + slope * 18.0;
      float r1 = valueNoise(wWarp * vec2(0.014, 0.024) + vec2(t * 0.024, -t * 0.020));
      float r2 = valueNoise(wWarp * vec2(0.036, 0.048) - vec2(t * 0.036, t * 0.028));
      float shimmer = smoothstep(0.52, 0.90, r1 * 0.58 + r2 * 0.42);
      float nightDistFade = 1.0 - smoothstep(420.0, 1800.0, viewDist) * 0.72;

      float hueSel = valueNoise(wWarp * 0.008 + vec2(7.3, 2.9));
      vec3 warmGold = vec3(1.12, 0.74, 0.34);
      vec3 amberGlow = vec3(1.05, 0.52, 0.26);
      vec3 pierCyan = vec3(0.28, 0.74, 0.78);
      vec3 cityCol = mix(warmGold, amberGlow, smoothstep(0.35, 0.72, hueSel));
      cityCol = mix(cityCol, pierCyan, smoothstep(0.78, 0.95, hueSel) * 0.45);

      float glint = shimmer * (0.28 + 0.72 * fresnel) * nightDistFade * nightNearShore;
      color += cityCol * glint * (0.34 + 0.46 * shimmer * shimmer) * uNightFactor * fallbackWeight;
    }

    // 10. 与场景线性雾精确衔接的远距空气透视
    float safeFogFar = max(uFogFar, uFogNear + 1.0);
    float fogFactor = smoothstep(uFogNear, safeFogFar, vFogDepth);
    color = mix(color, uFogColor, fogFactor);

    // 岸边略清透可隐约映出石驳岸水下护脚，深水与掠射角平滑趋于实体反射
    float shoreAlpha = mix(uBaseOpacity, uBaseOpacity * 0.84, shoreShallowMask * (1.0 - fresnel));
    float alpha = clamp(mix(shoreAlpha, 0.99, fresnel * 0.85 + fogFactor * 0.35), 0.70, 1.0);

    gl_FragColor = vec4(color, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function setNormalizedSunDirUniform(targetVec3, rawSunDir, fallbackArr) {
  let x;
  let y;
  let z;
  if (rawSunDir) {
    if (Array.isArray(rawSunDir) && rawSunDir.length >= 3) {
      [x, y, z] = rawSunDir;
    } else if (typeof rawSunDir === 'object') {
      x = rawSunDir.x;
      y = rawSunDir.y;
      z = rawSunDir.z;
    }
  }
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
    [x, y, z] = fallbackArr;
  }
  const len = Math.hypot(x, y, z);
  if (len < 1e-5) {
    [x, y, z] = fallbackArr;
    const fbLen = Math.hypot(x, y, z) || 1;
    targetVec3.set(x / fbLen, y / fbLen, z / fbLen);
  } else {
    targetVec3.set(x / len, y / len, z / len);
  }
}

function applyColorUniform(targetColor, value) {
  if (value === undefined || value === null) return;
  if (value instanceof THREE.Color) {
    targetColor.copy(value);
  } else if (typeof value === 'number' || typeof value === 'string') {
    targetColor.set(value);
  }
}

/**
 * 构建实景 PBR 柳江 / 公园内湖动态水面 ShaderMaterial
 * - 3 频真实方向滚动涟漪（17.3m / 5.9m / 1.9m，结合 water-normal.webp 与硬件 dFdx/dFdy 抗锯齿）
 * - 物理 Schlick Fresnel (F0=0.02037) + 真实大气/城市反射 + GGX 阳光碎金闪烁 + 岸边水深渐变
 * - 支持 'day' | 'sunset' | 'night' 联动，'clay' 模式保持纯净白模水色
 */
export function createRealisticWaterMaterial(materialLib, opts = {}) {
  const variant = opts.variant === 'pond' ? 'pond' : 'river';
  const isPond = variant === 'pond';
  const initialTod = WATER_TOD_PRESETS[opts.timeOfDay] ? opts.timeOfDay : 'day';
  const preset = WATER_TOD_PRESETS[initialTod];
  const B = PLINTH_BOUNDS;

  const sunDir = new THREE.Vector3();
  setNormalizedSunDirUniform(sunDir, opts.sunDir, preset.sunDir);

  const shoreTex = opts.shoreDistTex || null;
  const fallbackShore = shoreTex || (() => {
    const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat);
    t.needsUpdate = true;
    return t;
  })();

  const fallbackReflTex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, THREE.RGBAFormat);
  fallbackReflTex.needsUpdate = true;

  const uniforms = {
    uTime: { value: 0.0 },
    uSunDir: { value: sunDir },
    uSunColor: { value: new THREE.Color(preset.sunColor) },
    uSunIntensity: { value: preset.sunIntensity },
    uSkyZenithColor: { value: new THREE.Color(preset.skyZenith) },
    uSkyMidColor: { value: new THREE.Color(preset.skyMid) },
    uSkyHorizonColor: { value: new THREE.Color(preset.skyHorizon) },
    uCityBounceColor: { value: new THREE.Color(preset.cityBounce) },
    uDeepColor: { value: new THREE.Color(isPond ? preset.pondDeep : preset.riverDeep) },
    uShallowColor: { value: new THREE.Color(isPond ? preset.pondShallow : preset.riverShallow) },
    uShoreColor: { value: new THREE.Color(isPond ? preset.pondShore : preset.riverShore) },
    uScatterColor: { value: new THREE.Color(isPond ? preset.pondScatter : preset.riverScatter) },
    uFogColor: { value: new THREE.Color(preset.fogColor) },
    uFogNear: { value: Number.isFinite(opts.fogNear) ? opts.fogNear : 340.0 },
    uFogFar: { value: Number.isFinite(opts.fogFar) ? opts.fogFar : 3200.0 },
    uWaveScale: { value: isPond ? 0.62 : 1.0 },
    uSpecStrength: { value: preset.specStrength * (isPond ? 0.82 : 1.0) },
    uNightFactor: { value: preset.nightFactor },
    uRainMist: { value: 0.0 },
    uRainIntensity: { value: 0.0 },
    uRainbowIntensity: { value: 0.0 },
    uBaseOpacity: { value: isPond ? 0.88 : 0.92 },
    uWaterNormal: { value: null },
    uHasWaterNormal: { value: 0.0 },
    uShoreDistMap: { value: fallbackShore },
    uHasShoreDistMap: { value: shoreTex ? 1.0 : 0.0 },
    uShoreBounds: { value: new THREE.Vector4(B.minX, B.minZ, B.maxX - B.minX, B.maxZ - B.minZ) },
    uReflectionMap: { value: fallbackReflTex },
    uReflectionMatrix: { value: new THREE.Matrix4() },
    uHasReflection: { value: 0.0 },
    uReflectionStrength: { value: 1.0 },
  };

  const normalTex = getSharedWaterNormalTexture((loadedTex) => {
    uniforms.uWaterNormal.value = loadedTex;
    uniforms.uHasWaterNormal.value = 1.0;
  });
  uniforms.uWaterNormal.value = normalTex;
  if (normalTex && normalTex.userData && normalTex.userData.loaded) {
    uniforms.uHasWaterNormal.value = 1.0;
  }

  const material = new THREE.ShaderMaterial({
    name: isPond ? 'RealisticPondWaterShader' : 'RealisticLiujiangWaterShader',
    vertexShader: WATER_VERTEX_SHADER,
    fragmentShader: WATER_FRAGMENT_SHADER,
    uniforms,
    transparent: true,
    depthWrite: true,
    side: THREE.FrontSide,
    polygonOffset: isPond,
    polygonOffsetFactor: isPond ? -1 : 0,
    polygonOffsetUnits: isPond ? -1 : 0,
  });

  let currentTod = initialTod;
  let elapsedAccum = 0;

  const waterType = isPond ? 'pond' : 'river';
  const samplePalette = createPaletteSampler(uniforms, WATER_TOD_PRESETS, {
    uSunColor: 'sunColor', uSunIntensity: 'sunIntensity', uSkyZenithColor: 'skyZenith',
    uSkyMidColor: 'skyMid', uSkyHorizonColor: 'skyHorizon', uCityBounceColor: 'cityBounce',
    uDeepColor: waterType + 'Deep', uShallowColor: waterType + 'Shallow',
    uShoreColor: waterType + 'Shore', uScatterColor: waterType + 'Scatter',
    uFogColor: 'fogColor', uSpecStrength: 'specStrength', uNightFactor: 'nightFactor',
  });

  const _tmpFogColor = new THREE.Color();
  const _nightRainZenith = new THREE.Color(0x050b18);
  const _nightRainMid = new THREE.Color(0x0e1b33);
  const _nightRainHorizon = new THREE.Color(0x1a2944);
  const _nightRainBounce = new THREE.Color(0x22304c);

  const setTimeOfDay = (tod, overrideSunDir) => {
    currentTod = WATER_TOD_PRESETS[tod] ? tod : 'day';
    setNormalizedSunDirUniform(uniforms.uSunDir.value, overrideSunDir, WATER_TOD_PRESETS[currentTod].sunDir);
    samplePalette(currentTod === 'night' ? 2 : currentTod === 'sunset' ? 1 : 0);
    if (isPond) uniforms.uSpecStrength.value *= 0.82;
    uniforms.uRainMist.value = 0.0;
    uniforms.uRainIntensity.value = 0.0;
    uniforms.uRainbowIntensity.value = 0.0;
    return currentTod;
  };

  const update = (dt, elapsed, updateOpts) => {
    if (typeof elapsed === 'number' && Number.isFinite(elapsed)) {
      elapsedAccum = elapsed;
    } else if (typeof dt === 'number' && Number.isFinite(dt)) {
      elapsedAccum += Math.max(0, Math.min(dt, 0.25));
    }
    uniforms.uTime.value = elapsedAccum;

    if (updateOpts && typeof updateOpts === 'object') {
      if (updateOpts.atmosphere) {
        const atmo = updateOpts.atmosphere;
        currentTod = atmo.discreteTod;
        samplePalette(atmo.palettePosition);
        const cloud = THREE.MathUtils.smoothstep(atmo.cloudCover, 0.08, 0.96);
        const rain = THREE.MathUtils.clamp(Number(atmo.rainIntensity) || 0, 0, 1);
        const mist = THREE.MathUtils.clamp(Number(atmo.mistIntensity) || 0, 0, 1);
        const rainbow = THREE.MathUtils.clamp(Number(atmo.rainbowIntensity) || 0, 0, 1);
        const rainMist = THREE.MathUtils.clamp(cloud * 0.55 + rain * 0.55, 0, 1);
        const effectiveMist = Math.max(rainMist, mist * 0.65);
        uniforms.uRainMist.value = rainbow > 0.1 ? effectiveMist * (1.0 - rainbow * 0.55) : effectiveMist;
        uniforms.uRainIntensity.value = rain;
        uniforms.uRainbowIntensity.value = rainbow;
        uniforms.uSunIntensity.value *= (1 - cloud * 0.62) * (1 - rain * 0.32) * (1 - mist * 0.16);
        const rainbowSpecBoost = rainbow > 0.1 ? 1.0 + rainbow * 0.18 : 1.0;
        uniforms.uSpecStrength.value *= (isPond ? 0.82 : 1) * (1 - cloud * 0.35) * (1 - rain * 0.65) * (1 - mist * 0.24) * rainbowSpecBoost;

        const nf = uniforms.uNightFactor.value;
        const nightRainMix = THREE.MathUtils.smoothstep(nf, 0.45, 0.92) * THREE.MathUtils.smoothstep(rain, 0.05, 0.45);
        const fogTint = updateOpts.fogColor || (Number.isFinite(atmo.fogColor) ? _tmpFogColor.setHex(atmo.fogColor) : null);
        if (nightRainMix > 0.01) {
          // 夜雨保持深邃丝绒靛蓝天穹倒影（绝不混成泥灰雾色！）
          uniforms.uSkyZenithColor.value.lerp(_nightRainZenith, nightRainMix * 0.72);
          uniforms.uSkyMidColor.value.lerp(_nightRainMid, nightRainMix * 0.68);
          uniforms.uSkyHorizonColor.value.lerp(_nightRainHorizon, nightRainMix * 0.62);
          uniforms.uCityBounceColor.value.lerp(_nightRainBounce, nightRainMix * 0.32);
        } else if (fogTint) {
          const dayFactor = 1.0 - THREE.MathUtils.smoothstep(nf, 0.45, 0.92);
          const mistBoost = mist * 0.40;
          const rainbowClearDamp = rainbow > 0.1 ? 1.0 - rainbow * 0.48 : 1.0;
          const zMix = Math.min(0.58, (cloud * 0.44 + rain * 0.16 + mistBoost * 0.65) * rainbowClearDamp) * (0.35 + 0.65 * dayFactor);
          const mMix = Math.min(0.68, (cloud * 0.52 + rain * 0.14 + mistBoost * 0.85) * rainbowClearDamp) * (0.35 + 0.65 * dayFactor);
          const hMix = Math.min(0.76, (cloud * 0.60 + rain * 0.12 + mistBoost) * rainbowClearDamp) * (0.40 + 0.60 * dayFactor);
          uniforms.uSkyZenithColor.value.lerp(fogTint, zMix);
          uniforms.uSkyMidColor.value.lerp(fogTint, mMix);
          uniforms.uSkyHorizonColor.value.lerp(fogTint, hMix);
          uniforms.uCityBounceColor.value.lerp(fogTint, Math.min(0.60, (cloud * 0.42 + rain * 0.18 + mistBoost * 0.8) * rainbowClearDamp) * dayFactor);
        }
        setNormalizedSunDirUniform(uniforms.uSunDir.value, atmo.sunDir, WATER_TOD_PRESETS[currentTod].sunDir);
      } else if (updateOpts.timeOfDay && updateOpts.timeOfDay !== currentTod) {
        setTimeOfDay(updateOpts.timeOfDay, updateOpts.sunDir);
      } else if (updateOpts.sunDir) {
        setNormalizedSunDirUniform(
          uniforms.uSunDir.value,
          updateOpts.sunDir,
          WATER_TOD_PRESETS[currentTod].sunDir
        );
      }
      if (updateOpts.sunColor !== undefined) {
        applyColorUniform(uniforms.uSunColor.value, updateOpts.sunColor);
      }
      if (updateOpts.fogColor !== undefined) {
        applyColorUniform(uniforms.uFogColor.value, updateOpts.fogColor);
      }
      if (typeof updateOpts.fogNear === 'number' && Number.isFinite(updateOpts.fogNear)) {
        uniforms.uFogNear.value = updateOpts.fogNear;
      }
      if (typeof updateOpts.fogFar === 'number' && Number.isFinite(updateOpts.fogFar)) {
        uniforms.uFogFar.value = Math.max(updateOpts.fogFar, uniforms.uFogNear.value + 1.0);
      }
    }
  };

  const setPlanarReflection = (tex, mat4, strength = 1.0) => {
    if (tex && mat4) {
      uniforms.uReflectionMap.value = tex;
      uniforms.uReflectionMatrix.value.copy(mat4);
      uniforms.uHasReflection.value = 1.0;
      uniforms.uReflectionStrength.value = Number.isFinite(strength) ? Math.max(0, Math.min(1.5, strength)) : 1.0;
    } else {
      uniforms.uReflectionMap.value = fallbackReflTex;
      uniforms.uHasReflection.value = 0.0;
      uniforms.uReflectionStrength.value = 0.0;
    }
  };

  material.userData = {
    variant,
    materialLibMode: materialLib ? materialLib.mode : 'toon',
    setTimeOfDay,
    setPlanarReflection,
    update,
    getTimeOfDay: () => currentTod,
  };

  return material;
}

/**
 * 1. 基于 terrain.heights + terrain.shore（submerged & partial 精确岸线裁切）构建平滑 3D 地形
 */
function buildSculptedTerrain(geometryData, mapCtx, materialLib) {
  const subGroup = new THREE.Group();
  subGroup.name = 'SculptedTerrain';

  const { terrain, parks } = geometryData;
  const { minX, minZ, step, nx, nz } = terrain;
  const cellsX = nx - 1;
  const cellsZ = nz - 1;
  const B = PLINTH_BOUNDS;

  // 建立 partial 岸线格快速索引
  const partialMap = new Map();
  for (const [cellIdx, coords] of terrain.shore.partial) {
    partialMap.set(cellIdx, coords);
  }

  // 收集山地公园包围盒用于温和喀斯特石膏顶色（不贴平片，避免山坡穿模）
  const hillParkRings = [];
  for (const park of parks || []) {
    if (!park.rings || !park.rings[0] || park.rings[0].length < 3) continue;
    const r = park.rings[0];
    let pMinX = Infinity, pMaxX = -Infinity, pMinZ = Infinity, pMaxZ = -Infinity;
    let hMin = Infinity, hMax = -Infinity;
    for (const [px, pz] of r) {
      if (px < pMinX) pMinX = px;
      if (px > pMaxX) pMaxX = px;
      if (pz < pMinZ) pMinZ = pz;
      if (pz > pMaxZ) pMaxZ = pz;
      const h = mapCtx.sampleHeight(px, pz);
      if (h < hMin) hMin = h;
      if (h > hMax) hMax = h;
    }
    if (pMaxX < B.minX || pMinX > B.maxX || pMaxZ < B.minZ || pMinZ > B.maxZ) continue;
    if (hMax - hMin >= 4.5 || hMax >= 12) {
      hillParkRings.push({ ring: r, minX: pMinX, maxX: pMaxX, minZ: pMinZ, maxZ: pMaxZ });
    }
  }

  const positions = [];
  const normals = [];
  const colors = [];

  const ixStart = Math.max(0, Math.floor((B.minX - minX) / step));
  const ixEnd = Math.min(cellsX - 1, Math.ceil((B.maxX - minX) / step) - 1);
  const izStart = Math.max(0, Math.floor((B.minZ - minZ) / step));
  const izEnd = Math.min(cellsZ - 1, Math.ceil((B.maxZ - minZ) / step) - 1);

  const colorLow = new THREE.Color(0xffffff);
  const colorSlope = new THREE.Color(0xf6f3ec);
  const colorPeak = new THREE.Color(0xede7db);
  const colorHillWood = new THREE.Color(0xeae7de);
  const tmpColor = new THREE.Color();

  function vertexColorFor(x, y, z) {
    // 柔和石膏高程层次：平地纯暖白、喀斯特山坡微暖灰，让马鞍山/鱼峰山/蟠龙山轮廓极为立体
    if (y > 6) {
      const t = Math.min(1, (y - 6) / 145);
      tmpColor.copy(colorSlope).lerp(colorPeak, t);
      for (let i = 0; i < hillParkRings.length; i++) {
        const hp = hillParkRings[i];
        if (x >= hp.minX && x <= hp.maxX && z >= hp.minZ && z <= hp.maxZ && pointInRing(x, z, hp.ring)) {
          tmpColor.lerp(colorHillWood, 0.45);
          break;
        }
      }
      return tmpColor;
    }
    return colorLow;
  }

  function emitTri(ax, az, bx, bz, cx, cz) {
    emitOutsideWenchangRamps(ax, az, bx, bz, cx, cz, emitAroundClub);
  }

  function emitAroundClub(ax, az, bx, bz, cx, cz) {
    emitOutsideClubFoundations(ax, az, bx, bz, cx, cz, emitTerrainTri);
  }

  function sampleBaseTerrainDisplayY(x, z) {
    const rawY = mapCtx.sampleHeight(x, z);
    // 仅压低马鞍山山体本身（rawY > 4.5m），100% 保留山脚平地/广场/屏山大道原生标高，彻底消除山脚与城市地图的断层缝隙！
    if (rawY <= 4.5) return rawY;
    const r = Math.hypot((x + 270) / 228, (z - 1415) / 198);
    if (r >= 1.0) return rawY;
    const floorY = 2.0;
    if (r <= 0.78) return floorY;
    const t = (r - 0.78) / 0.22;
    const smooth = t * t * (3 - 2 * t);
    return floorY * (1 - smooth) + rawY * smooth;
  }

  function emitTerrainTri(ax, az, bx, bz, cx, cz) {
    const ay = sampleBaseTerrainDisplayY(ax, az);
    const by = sampleBaseTerrainDisplayY(bx, bz);
    const cy = sampleBaseTerrainDisplayY(cx, cz);

    const crossY = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
    if (Math.abs(crossY) < 1e-4) return;

    const verts =
      crossY >= 0
        ? [
            [ax, ay, az],
            [bx, by, bz],
            [cx, cy, cz],
          ]
        : [
            [ax, ay, az],
            [cx, cy, cz],
            [bx, by, bz],
          ];

    for (const [vx, vy, vz] of verts) {
      positions.push(vx, vy, vz);
      const [nxv, nyv, nzv] = mapCtx.sampleNormal(vx, vz, 14);
      normals.push(nxv, nyv, nzv);
      const c = vertexColorFor(vx, vy, vz);
      colors.push(c.r, c.g, c.b);
    }
  }

  for (let iz = izStart; iz <= izEnd; iz++) {
    const z0 = minZ + iz * step;
    const z1 = z0 + step;
    for (let ix = ixStart; ix <= ixEnd; ix++) {
      const cellIdx = iz * cellsX + ix;
      if (mapCtx.submergedSet[cellIdx] === 1) continue;

      const partialCoords = partialMap.get(cellIdx);
      if (partialCoords) {
        // 使用 geometry.json 实测岸线精确三角网，杜绝 40m 网格锯齿
        for (let i = 0; i < partialCoords.length; i += 6) {
          const tri = [
            [partialCoords[i], partialCoords[i + 1]],
            [partialCoords[i + 2], partialCoords[i + 3]],
            [partialCoords[i + 4], partialCoords[i + 5]],
          ];
          const clipped = clipPolygonToRect(tri, B);
          for (let k = 1; k + 1 < clipped.length; k++) {
            emitTri(
              clipped[0][0], clipped[0][1],
              clipped[k][0], clipped[k][1],
              clipped[k + 1][0], clipped[k + 1][1]
            );
          }
        }
        continue;
      }

      const x0 = Math.max(B.minX, minX + ix * step);
      const x1 = Math.min(B.maxX, minX + (ix + 1) * step);
      const cz0 = Math.max(B.minZ, z0);
      const cz1 = Math.min(B.maxZ, z1);
      if (x1 - x0 < 0.05 || cz1 - cz0 < 0.05) continue;

      // 常规陆地单元按对角线曲率自适应剖分，山脊折线更自然
      const h00 = mapCtx.sampleHeight(x0, cz0);
      const h10 = mapCtx.sampleHeight(x1, cz0);
      const h01 = mapCtx.sampleHeight(x0, cz1);
      const h11 = mapCtx.sampleHeight(x1, cz1);
      if (Math.abs(h00 - h11) <= Math.abs(h10 - h01)) {
        emitTri(x0, cz0, x0, cz1, x1, cz1);
        emitTri(x0, cz0, x1, cz1, x1, cz0);
      } else {
        emitTri(x0, cz0, x0, cz1, x1, cz0);
        emitTri(x1, cz0, x0, cz1, x1, cz1);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));

  const mesh = new THREE.Mesh(geo, materialLib.get('terrainPrimary'));
  mesh.name = 'TerrainSurfaceMesh';
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  subGroup.add(mesh);

  // 为山体增加极柔和的等高线雕塑感（每 25m 淡淡的建筑模型等高线，仅高于 22m 的喀斯特山峰）
  const contourLines = buildKarstContourLines(mapCtx, materialLib);
  if (contourLines) subGroup.add(contourLines);

  return subGroup;
}

/**
 * 建筑沙盘风格等高线：为马鞍山、鱼峰山、蟠龙山等喀斯特峰群增加极细等高线，白膜下极具建筑模型质感
 */
function buildKarstContourLines(mapCtx, materialLib) {
  const { terrain } = mapCtx;
  const { minX, minZ, step, nx, nz } = terrain;
  const B = PLINTH_BOUNDS;
  const levels = [20, 40, 60, 80, 100, 120, 140, 160];
  const segs = [];

  const ixStart = Math.max(0, Math.floor((B.minX - minX) / step));
  const ixEnd = Math.min(nx - 2, Math.ceil((B.maxX - minX) / step) - 1);
  const izStart = Math.max(0, Math.floor((B.minZ - minZ) / step));
  const izEnd = Math.min(nz - 2, Math.ceil((B.maxZ - minZ) / step) - 1);

  for (let iz = izStart; iz <= izEnd; iz++) {
    const z0 = minZ + iz * step;
    const z1 = z0 + step;
    for (let ix = ixStart; ix <= ixEnd; ix++) {
      const x0 = minX + ix * step;
      const x1 = x0 + step;
      // 马鞍山重建为秋名山盘山赛道山体后，此处跳过旧粗网格等高线
      if (Math.hypot((x0 + 270) / 228, (z0 - 1415) / 198) < 0.96) continue;
      const h00 = mapCtx.sampleHeight(x0, z0);
      const h10 = mapCtx.sampleHeight(x1, z0);
      const h11 = mapCtx.sampleHeight(x1, z1);
      const h01 = mapCtx.sampleHeight(x0, z1);
      const maxH = Math.max(h00, h10, h11, h01);
      const minH = Math.min(h00, h10, h11, h01);
      if (maxH < 20) continue;

      for (const lv of levels) {
        if (lv <= minH || lv >= maxH) continue;
        const pts = [];
        const edges = [
          [x0, z0, h00, x1, z0, h10],
          [x1, z0, h10, x1, z1, h11],
          [x1, z1, h11, x0, z1, h01],
          [x0, z1, h01, x0, z0, h00],
        ];
        for (const [ax, az, ha, bx, bz, hb] of edges) {
          if ((ha < lv && hb >= lv) || (hb < lv && ha >= lv)) {
            const t = (lv - ha) / (hb - ha);
            pts.push([ax + t * (bx - ax), lv + 0.15, az + t * (bz - az)]);
          }
        }
        if (pts.length === 2) {
          segs.push(...pts[0], ...pts[1]);
        } else if (pts.length === 4) {
          segs.push(...pts[0], ...pts[1], ...pts[2], ...pts[3]);
        }
      }
    }
  }

  if (segs.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(segs, 3));
  const lines = new THREE.LineSegments(geo, materialLib.get('outlineSoft'));
  lines.name = 'KarstContourLines';
  return lines;
}

/**
 * 2. 规整建筑模型收藏级纯色底座收边（含四周切面、阶梯倒角托盘与水体断面）
 */
function buildCollectorPlinth(mapCtx, materialLib) {
  const subGroup = new THREE.Group();
  subGroup.name = 'CollectorPlinth';

  const B = PLINTH_BOUNDS;
  const step = 20;
  const wallPositions = [];

  function addSideWall(samples, outwardNormalX, outwardNormalZ) {
    for (let i = 0; i + 1 < samples.length; i++) {
      const a = samples[i];
      const b = samples[i + 1];
      const topA = mapCtx.isInRiver(a.x, a.z) ? B.riverBedY : mapCtx.sampleHeight(a.x, a.z);
      const topB = mapCtx.isInRiver(b.x, b.z) ? B.riverBedY : mapCtx.sampleHeight(b.x, b.z);
      const bot = B.bottomY;

      // 校验外法线方向，保证墙面始终朝外渲染
      const v0 = [a.x, topA, a.z];
      const v1 = [b.x, topB, b.z];
      const v2 = [b.x, bot, b.z];
      const v3 = [a.x, bot, a.z];

      const ux = v1[0] - v0[0], uy = v1[1] - v0[1], uz = v1[2] - v0[2];
      const vx = v2[0] - v0[0], vy = v2[1] - v0[1], vz = v2[2] - v0[2];
      const nx = uy * vz - uz * vy;
      const nz = ux * vy - uy * vx;
      const dot = nx * outwardNormalX + nz * outwardNormalZ;

      if (dot >= 0) {
        wallPositions.push(...v0, ...v1, ...v2, ...v0, ...v2, ...v3);
      } else {
        wallPositions.push(...v0, ...v2, ...v1, ...v0, ...v3, ...v2);
      }
    }
  }

  // 北边 (z = minZ, normal -Z)
  const northSamples = [];
  for (let x = B.minX; x <= B.maxX; x += step) northSamples.push({ x, z: B.minZ });
  addSideWall(northSamples, 0, -1);

  // 南边 (z = maxZ, normal +Z)
  const southSamples = [];
  for (let x = B.minX; x <= B.maxX; x += step) southSamples.push({ x, z: B.maxZ });
  addSideWall(southSamples, 0, 1);

  // 西边 (x = minX, normal -X)
  const westSamples = [];
  for (let z = B.minZ; z <= B.maxZ; z += step) westSamples.push({ x: B.minX, z });
  addSideWall(westSamples, -1, 0);

  // 东边 (x = maxX, normal +X)
  const eastSamples = [];
  for (let z = B.minZ; z <= B.maxZ; z += step) eastSamples.push({ x: B.maxX, z });
  addSideWall(eastSamples, 1, 0);

  const wallGeo = new THREE.BufferGeometry();
  wallGeo.setAttribute('position', new THREE.Float32BufferAttribute(wallPositions, 3));
  wallGeo.computeVertexNormals();
  const wallMesh = new THREE.Mesh(wallGeo, materialLib.get('plinthWall'));
  wallMesh.name = 'PlinthSkirtWall';
  wallMesh.receiveShadow = true;
  subGroup.add(wallMesh);

  // 收藏底座底部阶梯托台（略外扩 26m，营造博物馆建筑沙盘收边仪态）
  const width = B.maxX - B.minX;
  const depth = B.maxZ - B.minZ;
  const cx = (B.minX + B.maxX) * 0.5;
  const cz = (B.minZ + B.maxZ) * 0.5;

  const trayGeo = new THREE.BoxGeometry(width + 56, 22, depth + 56);
  const trayMesh = new THREE.Mesh(trayGeo, materialLib.get('plinthRim'));
  trayMesh.position.set(cx, B.bottomY - 11, cz);
  trayMesh.receiveShadow = true;
  trayMesh.name = 'PlinthTrayBase';
  subGroup.add(trayMesh);

  // 托台外框折痕线
  const trayEdges = new THREE.EdgesGeometry(trayGeo, 30);
  const trayOutline = new THREE.LineSegments(trayEdges, materialLib.get('outlineLine'));
  trayOutline.position.copy(trayMesh.position);
  subGroup.add(trayOutline);

  return subGroup;
}

/**
 * 3. 城市平地公园台地（严格按 40m 地形网格与对角线剖分共面贴合，+0.045m 微浮雕，绝对零跨谷桥接、零顶穿路面）
 */
function buildFlatUrbanParks(geometryData, mapCtx, materialLib) {
  const subGroup = new THREE.Group();
  subGroup.name = 'UrbanParkTerraces';
  const B = PLINTH_BOUNDS;
  const { terrain } = geometryData;
  const { minX, minZ, step, nx, nz } = terrain;
  const cellsX = nx - 1;
  const cellsZ = nz - 1;

  const partialMap = new Map();
  for (const [cellIdx, coords] of terrain.shore.partial) {
    partialMap.set(cellIdx, coords);
  }

  const positions = [];
  const parkLift = 0.045;

  function emitPlanarSubPoly(poly, evalPlaneY) {
    if (!poly || poly.length < 3) return;
    const contour = poly.map(([x, z]) => new THREE.Vector2(x, z));
    let tris;
    try {
      tris = THREE.ShapeUtils.triangulateShape(contour, []);
    } catch {
      return;
    }
    for (const [ia, ib, ic] of tris) {
      const a = poly[ia];
      const b = poly[ib];
      const c = poly[ic];
      const ya = evalPlaneY(a[0], a[1]) + parkLift;
      const yb = evalPlaneY(b[0], b[1]) + parkLift;
      const yc = evalPlaneY(c[0], c[1]) + parkLift;
      pushUpwardTriangle(positions, a[0], ya, a[1], b[0], yb, b[1], c[0], yc, c[1]);
    }
  }

  for (const park of geometryData.parks || []) {
    if (!park.rings || !park.rings[0] || park.rings[0].length < 3) continue;
    const clipped = clipPolygonToRect(park.rings[0], B);
    if (clipped.length < 3) continue;

    let minH = Infinity;
    let maxH = -Infinity;
    let pMinX = Infinity, pMaxX = -Infinity, pMinZ = Infinity, pMaxZ = -Infinity;
    for (const [x, z] of clipped) {
      const h = mapCtx.sampleHeight(x, z);
      if (h < minH) minH = h;
      if (h > maxH) maxH = h;
      if (x < pMinX) pMinX = x;
      if (x > pMaxX) pMaxX = x;
      if (z < pMinZ) pMinZ = z;
      if (z > pMaxZ) pMaxZ = z;
    }
    // 仅对高差小于 3.5m 的城区公园/广场做台地薄层，山地公园已融入地形顶点色
    if (maxH - minH > 3.5 || maxH > 10) continue;

    // 跳过已被阶段 4.2 PeoplesSquare 完全精雕接管的人民广场公园多边形（park#272），
    // 防止 parkTerrace 的 polygonOffset 在中远距视角下穿深吞没广场花岗岩台基与太阳纹拼花
    if (pMinX >= -640 && pMaxX <= -462 && pMinZ >= -716 && pMaxZ <= -330) continue;

    // 跳过已被 1:1 实景精雕校园/地标完整接管平地草坪与石材广场的公园多边形（如 GXUST 宗元广场 park#544、柳州铁一中等），
    // 防止 parkTerrace 的负 polygonOffset 在远中距视角下穿深覆盖精雕铺装与步道
    const parkZone = getLandmarkExclusionZone((pMinX + pMaxX) * 0.5, (pMinZ + pMaxZ) * 0.5, clipped);
    if (
      parkZone &&
      (parkZone.isCraftedSchool ||
        parkZone.id === 'liuzhou-mixc' ||
        parkZone.id === 'liu-zongyuan-statue')
    ) {
      continue;
    }

    const ix0 = Math.max(0, Math.floor((pMinX - minX) / step));
    const ix1 = Math.min(cellsX - 1, Math.floor((pMaxX - minX) / step));
    const iz0 = Math.max(0, Math.floor((pMinZ - minZ) / step));
    const iz1 = Math.min(cellsZ - 1, Math.floor((pMaxZ - minZ) / step));

    for (let iz = iz0; iz <= iz1; iz++) {
      const cz0 = Math.max(B.minZ, minZ + iz * step);
      const cz1 = Math.min(B.maxZ, minZ + (iz + 1) * step);
      if (cz1 - cz0 < 0.05) continue;

      for (let ix = ix0; ix <= ix1; ix++) {
        const cellIdx = iz * cellsX + ix;
        if (mapCtx.submergedSet[cellIdx] === 1) continue;

        const x0 = Math.max(B.minX, minX + ix * step);
        const x1 = Math.min(B.maxX, minX + (ix + 1) * step);
        if (x1 - x0 < 0.05) continue;

        const cellPoly = clipPolygonToRect(clipped, {
          minX: x0,
          maxX: x1,
          minZ: cz0,
          maxZ: cz1,
        });
        if (cellPoly.length < 3) continue;

        const partialCoords = partialMap.get(cellIdx);
        if (partialCoords) {
          for (let i = 0; i < partialCoords.length; i += 6) {
            const rawTri = [
              [partialCoords[i], partialCoords[i + 1]],
              [partialCoords[i + 2], partialCoords[i + 3]],
              [partialCoords[i + 4], partialCoords[i + 5]],
            ];
            const cTri = clipPolygonToRect(rawTri, B);
            for (let k = 1; k + 1 < cTri.length; k++) {
              const t0 = cTri[0], t1 = cTri[k], t2 = cTri[k + 1];
              const sub = clipPolygonToTriangle(cellPoly, t0, t1, t2);
              if (sub.length < 3) continue;
              const y0 = mapCtx.sampleHeight(t0[0], t0[1]);
              const y1 = mapCtx.sampleHeight(t1[0], t1[1]);
              const y2 = mapCtx.sampleHeight(t2[0], t2[1]);
              const det = (t1[1] - t2[1]) * (t0[0] - t2[0]) + (t2[0] - t1[0]) * (t0[1] - t2[1]);
              if (Math.abs(det) < 1e-6) continue;
              emitPlanarSubPoly(sub, (px, pz) => {
                const w0 = ((t1[1] - t2[1]) * (px - t2[0]) + (t2[0] - t1[0]) * (pz - t2[1])) / det;
                const w1 = ((t2[1] - t0[1]) * (px - t2[0]) + (t0[0] - t2[0]) * (pz - t2[1])) / det;
                return w0 * y0 + w1 * y1 + (1 - w0 - w1) * y2;
              });
            }
          }
          continue;
        }

        const h00 = mapCtx.sampleHeight(x0, cz0);
        const h10 = mapCtx.sampleHeight(x1, cz0);
        const h01 = mapCtx.sampleHeight(x0, cz1);
        const h11 = mapCtx.sampleHeight(x1, cz1);
        const invW = 1 / (x1 - x0);
        const invD = 1 / (cz1 - cz0);

        if (Math.abs(h00 - h11) <= Math.abs(h10 - h01)) {
          // 对角线 (x0,cz0)-(x1,cz1)：u = (x-x0)*invW, v = (z-cz0)*invD
          // 半平面 A: v - u >= 0；半平面 B: u - v >= 0
          const polyA = clipPolygonByHalfPlane(cellPoly, (x, z) => (z - cz0) * invD - (x - x0) * invW);
          emitPlanarSubPoly(polyA, (px, pz) => {
            const u = (px - x0) * invW;
            const v = (pz - cz0) * invD;
            return h00 + (h01 - h00) * v + (h11 - h01) * u;
          });
          const polyB = clipPolygonByHalfPlane(cellPoly, (x, z) => (x - x0) * invW - (z - cz0) * invD);
          emitPlanarSubPoly(polyB, (px, pz) => {
            const u = (px - x0) * invW;
            const v = (pz - cz0) * invD;
            return h00 + (h10 - h00) * u + (h11 - h10) * v;
          });
        } else {
          // 对角线 (x1,cz0)-(x0,cz1)：半平面 A: 1 - u - v >= 0；半平面 B: u + v - 1 >= 0
          const polyA = clipPolygonByHalfPlane(cellPoly, (x, z) => 1 - (x - x0) * invW - (z - cz0) * invD);
          emitPlanarSubPoly(polyA, (px, pz) => {
            const u = (px - x0) * invW;
            const v = (pz - cz0) * invD;
            return h00 + (h10 - h00) * u + (h01 - h00) * v;
          });
          const polyB = clipPolygonByHalfPlane(cellPoly, (x, z) => (x - x0) * invW + (z - cz0) * invD - 1);
          emitPlanarSubPoly(polyB, (px, pz) => {
            const u = (px - x0) * invW;
            const v = (pz - cz0) * invD;
            return h11 + (h01 - h11) * (1 - u) + (h10 - h11) * (1 - v);
          });
        }
      }
    }
  }

  if (positions.length > 0) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, materialLib.get('parkTerrace'));
    mesh.name = 'FlatUrbanParksMesh';
    mesh.receiveShadow = true;
    subGroup.add(mesh);
  }

  return subGroup;
}

function clipPolygonByHalfPlane(poly, evalFn) {
  if (!poly || poly.length < 3) return [];
  const out = [];
  const eps = -1e-7;
  let prev = poly[poly.length - 1];
  let prevVal = evalFn(prev[0], prev[1]);
  for (let i = 0; i < poly.length; i++) {
    const curr = poly[i];
    const currVal = evalFn(curr[0], curr[1]);
    const prevIn = prevVal >= eps;
    const currIn = currVal >= eps;
    if (currIn) {
      if (!prevIn) {
        const denom = prevVal - currVal;
        const t = Math.abs(denom) > 1e-12 ? prevVal / denom : 0;
        out.push([prev[0] + (curr[0] - prev[0]) * t, prev[1] + (curr[1] - prev[1]) * t]);
      }
      out.push(curr);
    } else if (prevIn) {
      const denom = prevVal - currVal;
      const t = Math.abs(denom) > 1e-12 ? prevVal / denom : 0;
      out.push([prev[0] + (curr[0] - prev[0]) * t, prev[1] + (curr[1] - prev[1]) * t]);
    }
    prev = curr;
    prevVal = currVal;
  }
  const deduped = [];
  for (const p of out) {
    const last = deduped[deduped.length - 1];
    if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > 0.03) {
      deduped.push(p);
    }
  }
  if (deduped.length > 1) {
    const f = deduped[0];
    const l = deduped[deduped.length - 1];
    if (Math.hypot(f[0] - l[0], f[1] - l[1]) < 0.03) deduped.pop();
  }
  return deduped;
}

function clipPolygonToTriangle(poly, a, b, c) {
  const cross = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  if (Math.abs(cross) < 1e-6) return [];
  const sign = cross > 0 ? 1 : -1;
  let res = clipPolygonByHalfPlane(
    poly,
    (x, z) => sign * ((b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0]))
  );
  if (res.length < 3) return [];
  res = clipPolygonByHalfPlane(
    res,
    (x, z) => sign * ((c[0] - b[0]) * (z - b[1]) - (c[1] - b[1]) * (x - b[0]))
  );
  if (res.length < 3) return [];
  res = clipPolygonByHalfPlane(
    res,
    (x, z) => sign * ((a[0] - c[0]) * (z - c[1]) - (a[1] - c[1]) * (x - c[0]))
  );
  return res;
}

/**
 * 4. 百里柳江水系（含河床底面、半透明水面、江心洲岛屿镂空）与 41 处内湖池塘（如小龙潭）
 */
function buildRiverAndPonds(geometryData, mapCtx, materialLib) {
  const subGroup = new THREE.Group();
  subGroup.name = 'BailiLiujiangWater';
  const B = PLINTH_BOUNDS;
  const waterY = mapCtx.waterY;

  // 4.1 河床托底板（置于 waterY - 5.5m，让半透明江面拥有温润建筑模型水深层次且绝不漏空）
  const width = B.maxX - B.minX;
  const depth = B.maxZ - B.minZ;
  const bedGeo = new THREE.PlaneGeometry(width, depth);
  bedGeo.rotateX(-Math.PI / 2);
  const bedMesh = new THREE.Mesh(bedGeo, materialLib.get('riverBed'));
  bedMesh.position.set((B.minX + B.maxX) * 0.5, B.riverBedY, (B.minZ + B.maxZ) * 0.5);
  bedMesh.receiveShadow = true;
  bedMesh.name = 'RiverBedPlate';
  subGroup.add(bedMesh);

  // 4.1.5 烘焙 512×512 全城岸线距离场并创建实景 PBR 柳江与内湖水面 ShaderMaterial（'toon' 启用，'clay' 切回纯白模水体）
  const shoreDistTex = buildShoreDistanceTexture(geometryData);
  const riverWaterMat = createRealisticWaterMaterial(materialLib, { variant: 'river', shoreDistTex });
  const pondWaterMat = createRealisticWaterMaterial(materialLib, { variant: 'pond', shoreDistTex });
  const clayRiverMat = materialLib.get('waterRiver');
  const clayPondMat = materialLib.get('waterPond');
  const isInitialToon = !materialLib || materialLib.mode === 'toon';

  let riverMesh = null;
  let pondMesh = null;

  // 4.2 主河道水面（waters[0]，保留江心洲等内孔岛屿）
  const mainRiver = geometryData.waters && geometryData.waters[0];
  if (mainRiver && mainRiver.rings && mainRiver.rings.length > 0) {
    const outerClipped = clipPolygonToRect(mainRiver.rings[0], B);
    if (outerClipped.length >= 3) {
      const contour = outerClipped.map(([x, z]) => new THREE.Vector2(x, z));
      const holes = [];
      for (let h = 1; h < mainRiver.rings.length; h++) {
        const holeClipped = clipPolygonToRect(mainRiver.rings[h], B);
        if (holeClipped.length >= 3) {
          holes.push(holeClipped.map(([x, z]) => new THREE.Vector2(x, z)));
        }
      }

      const allPts = [...contour];
      for (const hole of holes) allPts.push(...hole);

      const tris = THREE.ShapeUtils.triangulateShape(contour, holes);
      const riverPos = [];
      for (const [ia, ib, ic] of tris) {
        const a = allPts[ia];
        const b = allPts[ib];
        const c = allPts[ic];
        pushUpwardTriangle(riverPos, a.x, waterY, a.y, b.x, waterY, b.y, c.x, waterY, c.y);
      }

      const riverGeo = new THREE.BufferGeometry();
      riverGeo.setAttribute('position', new THREE.Float32BufferAttribute(riverPos, 3));
      riverGeo.computeVertexNormals();
      riverMesh = new THREE.Mesh(riverGeo, isInitialToon ? riverWaterMat : clayRiverMat);
      riverMesh.name = 'BailiLiujiangSurface';
      riverMesh.receiveShadow = true;
      subGroup.add(riverMesh);
    }
  }

  // 4.3 城区内湖与公园池塘（含鱼峰山小龙潭等，自动贴合周边地形并配细石池岸）
  const pondPos = [];
  const pondRimPos = [];
  for (let i = 1; i < (geometryData.waters || []).length; i++) {
    const w = geometryData.waters[i];
    if (!w.rings || !w.rings[0] || w.rings[0].length < 3) continue;
    const clipped = clipPolygonToRect(w.rings[0], B);
    if (clipped.length < 3) continue;

    // 计算池面高程：取几何实测 level 与周边地形最小高程的稳妥值，避免漂浮或埋死
    let minEdgeH = Infinity;
    for (const [px, pz] of clipped) {
      const h = mapCtx.sampleHeight(px, pz);
      if (h < minEdgeH) minEdgeH = h;
    }
    const level = typeof w.level === 'number' ? Math.max(w.level, minEdgeH + 0.06) : minEdgeH + 0.06;

    const contour = clipped.map(([x, z]) => new THREE.Vector2(x, z));
    let tris;
    try {
      tris = THREE.ShapeUtils.triangulateShape(contour, []);
    } catch {
      continue;
    }
    for (const [ia, ib, ic] of tris) {
      const a = clipped[ia];
      const b = clipped[ib];
      const c = clipped[ic];
      pushUpwardTriangle(pondPos, a[0], level, a[1], b[0], level, b[1], c[0], level, c[1]);
    }

    // 池塘细石驳岸微收边（0.45m 宽 × 0.35m 高）
    const rimW = 0.55;
    for (let k = 0; k < clipped.length; k++) {
      const a = clipped[k];
      const b = clipped[(k + 1) % clipped.length];
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const len = Math.hypot(dx, dz);
      if (len < 0.5) continue;
      const nx = -dz / len;
      const nz = dx / len;
      const yTop = level + 0.24;
      const yBot = level - 0.5;
      pushQuad(
        pondRimPos,
        a[0] - nx * rimW * 0.5, yTop, a[1] - nz * rimW * 0.5,
        b[0] - nx * rimW * 0.5, yTop, b[1] - nz * rimW * 0.5,
        b[0] + nx * rimW * 0.5, yTop, b[1] + nz * rimW * 0.5,
        a[0] + nx * rimW * 0.5, yTop, a[1] + nz * rimW * 0.5
      );
      pushQuad(
        pondRimPos,
        a[0] + nx * rimW * 0.5, yTop, a[1] + nz * rimW * 0.5,
        b[0] + nx * rimW * 0.5, yTop, b[1] + nz * rimW * 0.5,
        b[0] + nx * rimW * 0.5, yBot, b[1] + nz * rimW * 0.5,
        a[0] + nx * rimW * 0.5, yBot, a[1] + nz * rimW * 0.5
      );
    }
  }

  if (pondPos.length > 0) {
    const pondGeo = new THREE.BufferGeometry();
    pondGeo.setAttribute('position', new THREE.Float32BufferAttribute(pondPos, 3));
    pondGeo.computeVertexNormals();
    pondMesh = new THREE.Mesh(pondGeo, isInitialToon ? pondWaterMat : clayPondMat);
    pondMesh.name = 'InlandPondsSurface';
    pondMesh.receiveShadow = true;
    subGroup.add(pondMesh);
  }
  if (pondRimPos.length > 0) {
    const rimGeo = new THREE.BufferGeometry();
    rimGeo.setAttribute('position', new THREE.Float32BufferAttribute(pondRimPos, 3));
    rimGeo.computeVertexNormals();
    const rimMesh = new THREE.Mesh(rimGeo, materialLib.get('embankmentCoping'));
    rimMesh.name = 'InlandPondStoneRims';
    rimMesh.castShadow = false;
    rimMesh.receiveShadow = true;
    rimMesh.userData.obstacle = true;
    rimMesh.userData.isThinBarrier = true;
    rimMesh.userData.walkable = false;
    rimMesh.userData.extraObstacle = true;
    subGroup.add(rimMesh);
  }

  // 4.4 模式实时同步（'toon' 写实动态波纹水面 ↔ 'clay' 建筑素模哑光浅蓝水体）与统一动画/时段控制接口
  const syncWaterMode = (mode) => {
    const useRealistic = mode === 'toon';
    if (riverMesh) {
      riverMesh.material = useRealistic ? riverWaterMat : clayRiverMat;
    }
    if (pondMesh) {
      pondMesh.material = useRealistic ? pondWaterMat : clayPondMat;
    }
  };
  const unsubscribeMode =
    materialLib && typeof materialLib.onModeChange === 'function'
      ? materialLib.onModeChange(syncWaterMode)
      : () => {};

  const setWaterTimeOfDay = (tod, sunDir) => {
    const applied = riverWaterMat.userData.setTimeOfDay(tod, sunDir);
    pondWaterMat.userData.setTimeOfDay(tod, sunDir);
    return applied;
  };

  const updateWater = (dt, elapsed, opts) => {
    riverWaterMat.userData.update(dt, elapsed, opts);
    pondWaterMat.userData.update(dt, elapsed, opts);
  };

  const setPlanarReflection = (tex, mat4, strength = 1.0) => {
    riverWaterMat.userData.setPlanarReflection(tex, mat4, strength);
  };

  subGroup.userData._waterController = {
    updateWater,
    setWaterTimeOfDay,
    setPlanarReflection,
    waterY,
    getWaterTimeOfDay: () => riverWaterMat.userData.getTimeOfDay(),
    waterMaterials: {
      river: riverWaterMat,
      pond: pondWaterMat,
    },
    waterMeshes: {
      river: riverMesh,
      pond: pondMesh,
    },
    disposeWater: () => {
      unsubscribeMode();
      riverWaterMat.dispose();
      pondWaterMat.dispose();
      if (shoreDistTex) shoreDistTex.dispose();
    },
  };

  return subGroup;
}

/**
 * 5. 百里柳江真 3D 立体石砌驳岸系统：
 *    - 实体放坡石砌挡墙（自岸顶扎实插至河床 -10.5m，绝对不悬空、不漏黑缝）
 *    - 突出挑檐压顶石盖板（Coping Capstone，亮暖瓷白勾勒柳江 U 形黄金岸线）
 *    - 滨江平缓段（高程 < 8m）立体护栏压顶与每隔 14m 的石砌立柱垛
 *    - 建筑师级锐利岸线折痕描边
 */
function buildStoneEmbankments(geometryData, mapCtx, materialLib) {
  const subGroup = new THREE.Group();
  subGroup.name = 'StoneEmbankments';

  const mainRiver = geometryData.waters && geometryData.waters[0];
  if (!mainRiver || !mainRiver.rings) return subGroup;

  const B = PLINTH_BOUNDS;
  const wallPositions = [];
  const toePositions = [];
  const copingPositions = [];
  const railPositions = [];
  const outlineSegs = [];
  const postMatrices = [];

  const isOnPlinthBorder = (x, z) =>
    Math.abs(x - B.minX) < 1.0 ||
    Math.abs(x - B.maxX) < 1.0 ||
    Math.abs(z - B.minZ) < 1.0 ||
    Math.abs(z - B.maxZ) < 1.0;

  for (let rIdx = 0; rIdx < mainRiver.rings.length; rIdx++) {
    // 萝卜洲（rIdx === 2）由 luobozhou-sunset-bar 接管自然白沙滩、礁石岬角与亲水浅滩岸线，跳过市政混凝土驳岸与白护栏
    if (rIdx === 2) continue;
    const rawRing = mainRiver.rings[rIdx];
    if (rawRing.length < 4) continue;
    const ring = clipPolygonToRect(rawRing, B);
    if (ring.length < 3) continue;

    // 细分长直岸线段（<= 16m）以确保岸顶精准贴合地形起伏
    const subdivided = [];
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % ring.length];
      const onBorder = isOnPlinthBorder(a[0], a[1]) && isOnPlinthBorder(b[0], b[1]);
      if (onBorder) {
        subdivided.push({ x: a[0], z: a[1], skipNext: true });
        continue;
      }
      const dist = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const steps = Math.max(1, Math.ceil(dist / 16));
      for (let s = 0; s < steps; s++) {
        const t = s / steps;
        subdivided.push({
          x: a[0] + (b[0] - a[0]) * t,
          z: a[1] + (b[1] - a[1]) * t,
          skipNext: false,
        });
      }
    }

    let postAccum = 0;
    const dummy = new THREE.Object3D();

    for (let i = 0; i < subdivided.length; i++) {
      const p0 = subdivided[i];
      if (p0.skipNext) continue;
      const p1 = subdivided[(i + 1) % subdivided.length];
      if (!isInsidePlinth(p0.x, p0.z, 2) && !isInsidePlinth(p1.x, p1.z, 2)) continue;

      const dx = p1.x - p0.x;
      const dz = p1.z - p0.z;
      const len = Math.hypot(dx, dz);
      if (len < 0.25) continue;

      // 计算单位法向量，并用 isInRiver 实时校验“朝江面”方向（完全不依赖多边形绕序！）
      let wx = -dz / len;
      let wz = dx / len;
      const midX = (p0.x + p1.x) * 0.5;
      const midZ = (p0.z + p1.z) * 0.5;
      if (!mapCtx.isInRiver(midX + wx * 2.5, midZ + wz * 2.5)) {
        wx = -wx;
        wz = -wz;
      }
      // 陆地方向 = (-wx, -wz)
      const lx = -wx;
      const lz = -wz;

      // 岸顶高程（确保高于水面至少 2.75m，贴合周边陆地地形）
      const h0 = Math.max(mapCtx.sampleHeight(p0.x + lx * 1.8, p0.z + lz * 1.8), B.waterY + 2.75);
      const h1 = Math.max(mapCtx.sampleHeight(p1.x + lx * 1.8, p1.z + lz * 1.8), B.waterY + 2.75);

      // 1) 放坡石砌驳岸主墙：从岸顶向下放坡 1.25m 到水面下 -6.4m，再直落至河床 -10.5m
      const topW = 0.25;     // 墙顶略向江侧伸出以包覆岸线锯齿
      const midW = 1.45;     // 水面下方斜坡脚偏移
      const landBack = 1.65; // 压顶向陆地侧稳固咬合宽度（避免侵入紧贴江岸的滨江车行道）
      const yMid = B.waterY - 1.4;
      const yBot = B.riverBedY;

      // 岸壁放坡面（朝江侧）
      pushOrientedQuad(
        wallPositions,
        p0.x + wx * topW, h0, p0.z + wz * topW,
        p1.x + wx * topW, h1, p1.z + wz * topW,
        p1.x + wx * midW, yMid, p1.z + wz * midW,
        p0.x + wx * midW, yMid, p0.z + wz * midW,
        wx, wz
      );
      // 水下垂直石基护脚（直插河床，确保 100% 不悬空）
      pushOrientedQuad(
        toePositions,
        p0.x + wx * midW, yMid, p0.z + wz * midW,
        p1.x + wx * midW, yMid, p1.z + wz * midW,
        p1.x + wx * (midW + 0.55), yMid, p1.z + wz * (midW + 0.55),
        p0.x + wx * (midW + 0.55), yMid, p0.z + wz * (midW + 0.55),
        0, 0, true
      );
      pushOrientedQuad(
        toePositions,
        p0.x + wx * (midW + 0.55), yMid, p0.z + wz * (midW + 0.55),
        p1.x + wx * (midW + 0.55), yMid, p1.z + wz * (midW + 0.55),
        p1.x + wx * (midW + 0.55), yBot, p1.z + wz * (midW + 0.55),
        p0.x + wx * (midW + 0.55), yBot, p0.z + wz * (midW + 0.55),
        wx, wz
      );

      // 2) 立体压顶石盖板（Coping Capstone：+0.26m 厚，临江挑出 0.25m 投射明暗线）
      const copOut = topW + 0.28;
      const copTop0 = h0 + 0.26;
      const copTop1 = h1 + 0.26;
      // 顶面
      pushOrientedQuad(
        copingPositions,
        p0.x + lx * landBack, copTop0, p0.z + lz * landBack,
        p1.x + lx * landBack, copTop1, p1.z + lz * landBack,
        p1.x + wx * copOut, copTop1, p1.z + wz * copOut,
        p0.x + wx * copOut, copTop0, p0.z + wz * copOut,
        0, 0, true
      );
      // 临江立面
      pushOrientedQuad(
        copingPositions,
        p0.x + wx * copOut, copTop0, p0.z + wz * copOut,
        p1.x + wx * copOut, copTop1, p1.z + wz * copOut,
        p1.x + wx * copOut, h1, p1.z + wz * copOut,
        p0.x + wx * copOut, h0, p0.z + wz * copOut,
        wx, wz
      );
      // 陆侧收口立面（插进陆地防止边缘悬空）
      pushOrientedQuad(
        copingPositions,
        p0.x + lx * landBack, copTop0, p0.z + lz * landBack,
        p1.x + lx * landBack, copTop1, p1.z + lz * landBack,
        p1.x + lx * landBack, h1 - 0.6, p1.z + lz * landBack,
        p0.x + lx * landBack, h0 - 0.6, p0.z + lz * landBack,
        lx, lz
      );

      // 岸线顶部折痕线（从 4km 俯视到 2m 近看都干净锐利）
      outlineSegs.push(
        p0.x + wx * copOut, copTop0 + 0.03, p0.z + wz * copOut,
        p1.x + wx * copOut, copTop1 + 0.03, p1.z + wz * copOut
      );

      // 3) 滨江平缓亲水步道护栏与石砌望柱（限定在主城滨江段且高程 < 6.5m，避开荒坡山崖）
      // 阶段 4 全部滨江地标自有亲水挑台/石阶/沙滩/栏杆接管区间统一跳过 Stage-1 通用白栏杆与石望柱
      // （保留水下护脚与石砌驳岸基座，确保绝不穿刺地标长廊、大台阶或观景挑台）：
      //  - 风情港全线驳岸（西起柳江大桥 -580.5 东至东公园 -164.5）
      //  - 窑埠古镇东岸 501m（北 (1016.1,-677.0) 至南 (886.5,-199.0)）
      //  - 西来古寺半圆放生台与南北肩台（X∈[-1385,-1338], Z∈[-220,-140]）
      //  - 东门古渡口石阶码头（X∈[49,77], Z∈[320,343]）
      //  - 金沙角南北人工沙滩、波浪广场亲水石阶与北木栈桥（X∈[324,465], Z∈[-114,116]）
      //  - 市委东门高位滨江观景长廊与亲水大台阶（X∈[220,280], Z∈[-1552,-1372]）
      //  - 白沙白帆广场悬挑观江大挑台与南游船码头（X∈[655,705], Z∈[-3748,-3590]）
      const avgH = (h0 + h1) * 0.5;
      const inUrbanCore =
        midX > -2100 && midX < 1800 && midZ > -3850 && midZ < 1100 && avgH < 6.5;
      const inFengqingQuayTakeover =
        midX >= -580.5 && midX <= -164.5 && midZ > 450 && midZ < 555;
      const inYaobuQuayTakeover =
        midX >= 884 && midX <= 1020 && midZ >= -677.0 && midZ <= -199.0;
      const inXilaiQuayTakeover =
        midX >= -1385.0 && midX <= -1338.0 && midZ >= -220.0 && midZ <= -140.0;
      const inDongmenPierTakeover =
        midX >= 49.0 && midX <= 77.0 && midZ >= 320.0 && midZ <= 343.0;
      const inJinshajiaoQuayTakeover =
        midX >= 324.0 && midX <= 465.0 && midZ >= -114.0 && midZ <= 116.0;
      const inShiwuQuayTakeover =
        midX >= 220.0 && midX <= 280.0 && midZ >= -1552.0 && midZ <= -1372.0;
      const inLuobozhouTerminalQuayTakeover =
        midX >= 270.0 && midX <= 315.0 && midZ >= -1290.0 && midZ <= -1230.0;
      const inBaishaQuayTakeover =
        midX >= 655.0 && midX <= 705.0 && midZ >= -3748.0 && midZ <= -3590.0;
      const inLandmarkQuayTakeover =
        (midX>319 && midX<350 && midZ> -1091 && midZ< -1047) ||
        (midX>590 && midX<650 && [-3450,-3380,-3310,-3250,-3195].some(z => Math.min(p0.z,p1.z)-1.5<z && Math.max(p0.z,p1.z)+1.5>z)) ||
        inFengqingQuayTakeover ||
        inYaobuQuayTakeover ||
        inXilaiQuayTakeover ||
        inDongmenPierTakeover ||
        inJinshajiaoQuayTakeover ||
        inShiwuQuayTakeover ||
        inLuobozhouTerminalQuayTakeover ||
        inBaishaQuayTakeover;
      if (inUrbanCore && !inLandmarkQuayTakeover) {
        const railOff = topW - 0.08;
        const railH = 0.92;
        const railThick = 0.16;
        // 连续石扶手横梁
        pushOrientedQuad(
          railPositions,
          p0.x + wx * (railOff - railThick * 0.5), copTop0 + railH, p0.z + wz * (railOff - railThick * 0.5),
          p1.x + wx * (railOff - railThick * 0.5), copTop1 + railH, p1.z + wz * (railOff - railThick * 0.5),
          p1.x + wx * (railOff + railThick * 0.5), copTop1 + railH, p1.z + wz * (railOff + railThick * 0.5),
          p0.x + wx * (railOff + railThick * 0.5), copTop0 + railH, p0.z + wz * (railOff + railThick * 0.5),
          0, 0, true
        );
        pushOrientedQuad(
          railPositions,
          p0.x + wx * (railOff + railThick * 0.5), copTop0 + railH, p0.z + wz * (railOff + railThick * 0.5),
          p1.x + wx * (railOff + railThick * 0.5), copTop1 + railH, p1.z + wz * (railOff + railThick * 0.5),
          p1.x + wx * (railOff + railThick * 0.5), copTop1 + railH - 0.14, p1.z + wz * (railOff + railThick * 0.5),
          p0.x + wx * (railOff + railThick * 0.5), copTop0 + railH - 0.14, p0.z + wz * (railOff + railThick * 0.5),
          wx, wz
        );
        pushOrientedQuad(
          railPositions,
          p0.x + wx * (railOff - railThick * 0.5), copTop0 + railH, p0.z + wz * (railOff - railThick * 0.5),
          p1.x + wx * (railOff - railThick * 0.5), copTop1 + railH, p1.z + wz * (railOff - railThick * 0.5),
          p1.x + wx * (railOff - railThick * 0.5), copTop1 + railH - 0.14, p1.z + wz * (railOff - railThick * 0.5),
          p0.x + wx * (railOff - railThick * 0.5), copTop0 + railH - 0.14, p0.z + wz * (railOff - railThick * 0.5),
          lx, lz
        );

        // 每 10m 一根石望柱（InstancedMesh）
        postAccum += len;
        if (postAccum >= 10) {
          postAccum %= 10;
          const yaw = Math.atan2(dx, dz);
          dummy.position.set(
            midX + wx * railOff,
            (copTop0 + copTop1) * 0.5 + railH * 0.52,
            midZ + wz * railOff
          );
          dummy.rotation.set(0, yaw, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          postMatrices.push(dummy.matrix.clone());
        }
      }
    }
  }

  function addMesh(pos, matKey, name, opts = null) {
    if (pos.length === 0) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, materialLib.get(matKey));
    mesh.name = name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    if (opts) {
      if (typeof opts.obstacle === 'boolean') mesh.userData.obstacle = opts.obstacle;
      if (typeof opts.walkable === 'boolean') mesh.userData.walkable = opts.walkable;
      if (opts.isThinBarrier) mesh.userData.isThinBarrier = true;
      if (opts.extraObstacle) mesh.userData.extraObstacle = true;
    }
    subGroup.add(mesh);
    return mesh;
  }

  addMesh(wallPositions, 'embankmentWall', 'EmbankmentSlopedWall');
  addMesh(toePositions, 'embankmentBase', 'EmbankmentSubmergedToe');
  addMesh(copingPositions, 'embankmentCoping', 'EmbankmentCopingCap');
  addMesh(railPositions, 'embankmentRailing', 'EmbankmentHandrail', {
    obstacle: true,
    isThinBarrier: true,
    walkable: false,
    extraObstacle: true,
  });

  if (postMatrices.length > 0) {
    const postGeo = new THREE.BoxGeometry(0.28, 1.04, 0.28);
    const postInst = new THREE.InstancedMesh(
      postGeo,
      materialLib.get('embankmentCoping'),
      postMatrices.length
    );
    postInst.name = 'EmbankmentStonePosts';
    postInst.castShadow = false;
    postInst.receiveShadow = true;
    postInst.userData.obstacle = true;
    postInst.userData.walkable = false;
    postInst.userData.extraObstacle = true;
    for (let i = 0; i < postMatrices.length; i++) {
      postInst.setMatrixAt(i, postMatrices[i]);
    }
    postInst.instanceMatrix.needsUpdate = true;
    subGroup.add(postInst);
  }

  if (outlineSegs.length > 0) {
    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(outlineSegs, 3));
    const lines = new THREE.LineSegments(lineGeo, materialLib.get('outlineLine'));
    lines.name = 'EmbankmentShoreOutlines';
    subGroup.add(lines);
  }

  return subGroup;
}

function pushQuad(positions, ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz) {
  positions.push(ax, ay, az, bx, by, bz, cx, cy, cz);
  positions.push(ax, ay, az, cx, cy, cz, dx, dy, dz);
}

/**
 * 保证四边形朝向目标方向（forceUp 时法线朝 +Y，否则法线点积 (nx, nz) > 0）
 */
function pushOrientedQuad(
  positions,
  ax, ay, az,
  bx, by, bz,
  cx, cy, cz,
  dx, dy, dz,
  targetNx, targetNz,
  forceUp = false
) {
  const ux = bx - ax, uy = by - ay, uz = bz - az;
  const vx = cx - ax, vy = cy - ay, vz = cz - az;
  const nx = uy * vz - uz * vy;
  const ny = uz * vx - ux * vz;
  const nz = ux * vy - uy * vx;

  const ok = forceUp ? ny >= 0 : nx * targetNx + nz * targetNz >= 0;
  if (ok) {
    positions.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    positions.push(ax, ay, az, cx, cy, cz, dx, dy, dz);
  } else {
    positions.push(ax, ay, az, cx, cy, cz, bx, by, bz);
    positions.push(ax, ay, az, dx, dy, dz, cx, cy, cz);
  }
}
