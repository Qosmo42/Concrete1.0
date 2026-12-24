import * as THREE from 'three';
import { liudongRainClip } from '../map/landmarks/liudong/LiudongPlan.js';
import { TIME_OF_DAY_PRESETS } from './MapStudioEngine.js';

import { WEATHER_ORDER, WEATHER_PRESETS, NATURAL_WEATHER, beginWeather, sampleWeather, isWeatherLine, isSnow } from './weather/WeatherTimeline.js';
export { WEATHER_ORDER, WEATHER_PRESETS };

// 昼夜独立推进。联机天气按环境时间线采样，开发预览和单机按 dt 推进。
const DAY_P = TIME_OF_DAY_PRESETS.day;
const SUNSET_P = TIME_OF_DAY_PRESETS.sunset;
const NIGHT_P = TIME_OF_DAY_PRESETS.night;

// 24 小时关键帧表（晴昼去粉白过曝、日落强化暖金光晕、夜景深邃蓝调）
const CLOCK_KEYFRAMES = [
  {
    h: 0.0,
    palettePosition: 2,
    sunDir: NIGHT_P.sunDir,
    sunColor: NIGHT_P.sunColor,
    sunIntensity: NIGHT_P.sunIntensity,
    hemiSky: NIGHT_P.hemiSky,
    hemiGround: NIGHT_P.hemiGround,
    hemiIntensity: NIGHT_P.hemiIntensity,
    rimColor: NIGHT_P.rimColor,
    rimIntensity: NIGHT_P.rimIntensity,
    shadowTint: NIGHT_P.shadowTint,
    background: NIGHT_P.background,
    fogColor: NIGHT_P.fogColor,
    fogNear: NIGHT_P.fogNear,
    fogFar: NIGHT_P.fogFar,
    exposure: NIGHT_P.exposure,
    envIntensity: NIGHT_P.envIntensity,
    nightGlow: 1.0,
    bloomThreshold: NIGHT_P.bloom.threshold,
    bloomStrength: NIGHT_P.bloom.strength,
    bloomRadius: NIGHT_P.bloom.radius,
  },
  {
    h: 5.2,
    palettePosition: 1.99,
    sunDir: [0.35, 0.42, -0.84],
    sunColor: 0x7a9cd8,
    sunIntensity: 0.38,
    hemiSky: 0x4c6290,
    hemiGround: 0x3b3848,
    hemiIntensity: 0.38,
    rimColor: 0x3e5fa2,
    rimIntensity: 0.18,
    shadowTint: 0x101c3d,
    background: 0x122244,
    fogColor: 0x1b2c4e,
    fogNear: 280,
    fogFar: 2950,
    exposure: 0.98,
    envIntensity: 0.14,
    nightGlow: 0.94,
    bloomThreshold: 0.84,
    bloomStrength: 0.30,
    bloomRadius: 0.58,
  },
  {
    h: 6.4, // 梦幻玫瑰金日出
    palettePosition: 0.85,
    sunDir: [0.84, 0.20, 0.50],
    sunColor: 0xffc092,
    sunIntensity: 2.25,
    hemiSky: 0x9aa6e2,
    hemiGround: 0xb08496,
    hemiIntensity: 0.70,
    rimColor: 0xffd2b0,
    rimIntensity: 0.52,
    shadowTint: 0x5c66a8,
    background: 0xefa2b0,
    fogColor: 0xf8c8ba,
    fogNear: 280,
    fogFar: 2700,
    exposure: 1.01,
    envIntensity: 0.76,
    nightGlow: 0.28,
    bloomThreshold: 0.78,
    bloomStrength: 0.30,
    bloomRadius: 0.72,
  },
  {
    h: 8.0, // 清晨明朗
    palettePosition: 0,
    sunDir: [0.55, 0.48, 0.68],
    sunColor: 0xfff3de,
    sunIntensity: 2.016,
    hemiSky: 0x86c8ff,
    hemiGround: 0xdcc8d6,
    hemiIntensity: 0.78,
    rimColor: 0xb0dcff,
    rimIntensity: DAY_P.rimIntensity,
    shadowTint: 0x5a74b6,
    background: 0x8dcaf8,
    fogColor: 0xa6c9e5,
    fogNear: 340,
    fogFar: 3200,
    exposure: DAY_P.exposure,
    envIntensity: DAY_P.envIntensity,
    nightGlow: 0.0,
    bloomThreshold: 0.86,
    bloomStrength: 0.22,
    bloomRadius: 0.68,
  },
  {
    h: 10.5, // 上午晴昼（人行道保留通透暖质感不泛粉白，轻盈空气感 Bloom）
    palettePosition: 0,
    sunDir: [0.27, 0.77, 0.57],
    sunColor: DAY_P.sunColor,
    sunIntensity: DAY_P.sunIntensity,
    hemiSky: DAY_P.hemiSky,
    hemiGround: DAY_P.hemiGround,
    hemiIntensity: 0.78,
    rimColor: DAY_P.rimColor,
    rimIntensity: DAY_P.rimIntensity,
    shadowTint: DAY_P.shadowTint,
    background: DAY_P.background,
    fogColor: DAY_P.fogColor,
    fogNear: DAY_P.fogNear,
    fogFar: DAY_P.fogFar,
    exposure: DAY_P.exposure,
    envIntensity: DAY_P.envIntensity,
    nightGlow: 0.0,
    bloomThreshold: 0.86,
    bloomStrength: 0.22,
    bloomRadius: 0.68,
  },
  {
    h: 13.5, // 正午高阳
    palettePosition: 0,
    sunDir: [-0.28, 0.78, 0.56],
    sunColor: 0xfff6e4,
    sunIntensity: 2.044,
    hemiSky: 0x82c4ff,
    hemiGround: 0xdecad8,
    hemiIntensity: 0.79,
    rimColor: 0xb8deff,
    rimIntensity: DAY_P.rimIntensity,
    shadowTint: 0x5a74b8,
    background: 0x88c6f8,
    fogColor: DAY_P.fogColor,
    fogNear: 350,
    fogFar: 3500,
    exposure: DAY_P.exposure,
    envIntensity: DAY_P.envIntensity,
    nightGlow: 0.0,
    bloomThreshold: 0.86,
    bloomStrength: 0.22,
    bloomRadius: 0.68,
  },
  {
    h: 16.2, // 暖金午后春光（斜阳柔影、通透澄澈，自然过渡至浪漫日落）
    palettePosition: 0.16,
    sunDir: [-0.72, 0.40, 0.56],
    sunColor: 0xffe4be,
    sunIntensity: 2.15,
    hemiSky: 0x8ebcf4,
    hemiGround: 0xd0b2c2,
    hemiIntensity: 0.76,
    rimColor: 0xffd4a8,
    rimIntensity: 0.52,
    shadowTint: 0x5a6cb0,
    background: 0xa4c4ec,
    fogColor: 0xbbc9e2,
    fogNear: 310,
    fogFar: 3230,
    exposure: 0.867,
    envIntensity: 0.759,
    nightGlow: 0.05,
    bloomThreshold: 0.83,
    bloomStrength: 0.25,
    bloomRadius: 0.70,
  },
  {
    h: 17.6, // 樱金日落（浓郁暖金晕影 Bloom）
    palettePosition: 1,
    sunDir: SUNSET_P.sunDir,
    sunColor: SUNSET_P.sunColor,
    sunIntensity: SUNSET_P.sunIntensity,
    hemiSky: SUNSET_P.hemiSky,
    hemiGround: SUNSET_P.hemiGround,
    hemiIntensity: SUNSET_P.hemiIntensity,
    rimColor: SUNSET_P.rimColor,
    rimIntensity: 0.58,
    shadowTint: SUNSET_P.shadowTint,
    background: SUNSET_P.background,
    fogColor: SUNSET_P.fogColor,
    fogNear: SUNSET_P.fogNear,
    fogFar: SUNSET_P.fogFar,
    exposure: SUNSET_P.exposure,
    envIntensity: SUNSET_P.envIntensity,
    nightGlow: SUNSET_P.nightGlow,
    bloomThreshold: 0.74,
    bloomStrength: 0.36,
    bloomRadius: 0.72,
  },
  {
    h: 18.4, // 粉金紫罗兰蓝调逢魔时刻（梦幻日落→夜景柔光桥梁）
    palettePosition: 1.48,
    sunDir: [-0.92, 0.12, 0.37],
    sunColor: 0xefa2b4,
    sunIntensity: 1.32,
    hemiSky: 0x6f7cb8,
    hemiGround: 0x6c5268,
    hemiIntensity: 0.52,
    rimColor: 0xdfa0bc,
    rimIntensity: 0.38,
    shadowTint: 0x36407a,
    background: 0x5c5284,
    fogColor: 0x7c688c,
    fogNear: 270,
    fogFar: 2800,
    exposure: 1.00,
    envIntensity: 0.42,
    nightGlow: 0.68,
    bloomThreshold: 0.76,
    bloomStrength: 0.34,
    bloomRadius: 0.66,
  },
  {
    h: 19.2, // 暮色蓝调入夜
    palettePosition: 1.96,
    sunDir: [-0.95, 0.09, 0.30],
    sunColor: 0x809ed8,
    sunIntensity: 0.52,
    hemiSky: 0x526896,
    hemiGround: 0x423d50,
    hemiIntensity: 0.40,
    rimColor: 0x4462a2,
    rimIntensity: 0.22,
    shadowTint: 0x142246,
    background: 0x162444,
    fogColor: 0x1e2e50,
    fogNear: 280,
    fogFar: 2950,
    exposure: 0.98,
    envIntensity: 0.16,
    nightGlow: 0.92,
    bloomThreshold: 0.78,
    bloomStrength: 0.34,
    bloomRadius: 0.58,
  },
  {
    h: 20.8, // 蓝调夜景（完全对齐 TIME_OF_DAY_PRESETS.night）
    palettePosition: 2,
    sunDir: NIGHT_P.sunDir,
    sunColor: NIGHT_P.sunColor,
    sunIntensity: NIGHT_P.sunIntensity,
    hemiSky: NIGHT_P.hemiSky,
    hemiGround: NIGHT_P.hemiGround,
    hemiIntensity: NIGHT_P.hemiIntensity,
    rimColor: NIGHT_P.rimColor,
    rimIntensity: NIGHT_P.rimIntensity,
    shadowTint: NIGHT_P.shadowTint,
    background: NIGHT_P.background,
    fogColor: NIGHT_P.fogColor,
    fogNear: NIGHT_P.fogNear,
    fogFar: NIGHT_P.fogFar,
    exposure: NIGHT_P.exposure,
    envIntensity: NIGHT_P.envIntensity,
    nightGlow: 1.0,
    bloomThreshold: NIGHT_P.bloom.threshold,
    bloomStrength: NIGHT_P.bloom.strength,
    bloomRadius: NIGHT_P.bloom.radius,
  },
  {
    h: 24.0,
    palettePosition: 2,
    sunDir: NIGHT_P.sunDir,
    sunColor: NIGHT_P.sunColor,
    sunIntensity: NIGHT_P.sunIntensity,
    hemiSky: NIGHT_P.hemiSky,
    hemiGround: NIGHT_P.hemiGround,
    hemiIntensity: NIGHT_P.hemiIntensity,
    rimColor: NIGHT_P.rimColor,
    rimIntensity: NIGHT_P.rimIntensity,
    shadowTint: NIGHT_P.shadowTint,
    background: NIGHT_P.background,
    fogColor: NIGHT_P.fogColor,
    fogNear: NIGHT_P.fogNear,
    fogFar: NIGHT_P.fogFar,
    exposure: NIGHT_P.exposure,
    envIntensity: NIGHT_P.envIntensity,
    nightGlow: 1.0,
    bloomThreshold: NIGHT_P.bloom.threshold,
    bloomStrength: NIGHT_P.bloom.strength,
    bloomRadius: NIGHT_P.bloom.radius,
  },
];

function wrap24(h) {
  const n = Number(h);
  if (!Number.isFinite(n)) return 15.6;
  return ((n % 24) + 24) % 24;
}

function smoothstep01(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(1e-5, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function phaseFromHours(h) {
  if (h >= 5.5 && h < 7.5) return 'sunrise';
  if (h >= 7.5 && h < 16.5) return 'day';
  if (h >= 16.5 && h < 19.2) return 'sunset';
  return 'night';
}

function discreteTodFromHours(h) {
  if (h >= 7.2 && h < 16.5) return 'day';
  if ((h >= 5.5 && h < 7.2) || (h >= 16.5 && h < 19.2)) return 'sunset';
  return 'night';
}

const PHASE_LABELS = Object.freeze({
  sunrise: '日出',
  day: '晴昼',
  sunset: '日落',
  night: '蓝调夜景',
});

function pickWeightedWeather(excludeId = null) {
  // 雨后自动轮转优先过渡到「雨后彩虹」（55% 权重），增强天气叙事连贯性
  if ((excludeId === 'light_rain' || excludeId === 'heavy_rain') && Math.random() < 0.55) {
    return 'rainbow';
  }
  let total = 0;
  for (const id of NATURAL_WEATHER) {
    if (id === excludeId) continue;
    total += WEATHER_PRESETS[id].weight;
  }
  let r = Math.random() * total;
  for (const id of NATURAL_WEATHER) {
    if (id === excludeId) continue;
    r -= WEATHER_PRESETS[id].weight;
    if (r <= 0) return id;
  }
  return 'clear';
}

/**
 * 2 Draw Call 全 GPU 剧场级天气粒子系统（0 每帧 CPU 粒子循环，0 动态光源，白膜自动隐藏）：
 * 1) LiuzhouRainStreaks：1,600 条 GPU 环绕丝绸斜雨（34m×24m×34m 世界空间模卷绕 + 强制 3.2–6.8m 近镜淡出 + 室内剔除）
 * 2) LiuzhouAtmosphericMotes：220 粒双态软光尘（雨天低空雾气水霭 / 晴日慢飘暖金浮尘）
 */
function createWeatherParticlesSystem(rainCount = 1600, moteCount = 220) {
  const N_RAIN = Math.max(600, Math.min(2400, Math.floor(rainCount) || 1600));
  const N_MOTE = Math.max(80, Math.min(400, Math.floor(moteCount) || 220));

  const rainGroup = new THREE.Group();
  rainGroup.name = 'LiuzhouWeatherParticles';
  rainGroup.userData.obstacle = false; // collision-allow-passthrough: atmospheric weather particle group
  rainGroup.userData.skipAnimeOutline = true;
  rainGroup.userData.skipPlanarReflection = true;

  // 确定性伪随机，保证粒子分布均匀无成团
  let seed = 20261205;
  const rnd = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // ---------- 1) LiuzhouRainStreaks (1,600 GPU instanced tapered diamond streaks) ----------
  const baseQuad = new THREE.PlaneGeometry(1, 1);
  const rainGeo = new THREE.InstancedBufferGeometry();
  rainGeo.index = baseQuad.index;
  rainGeo.attributes.position = baseQuad.attributes.position;
  rainGeo.attributes.uv = baseQuad.attributes.uv;
  rainGeo.instanceCount = N_RAIN;

  const rainSeeds = new Float32Array(N_RAIN * 4);
  const rainParams = new Float32Array(N_RAIN * 3); // fallSpeed, lenScale, warmGlint
  for (let i = 0; i < N_RAIN; i++) {
    rainSeeds[i * 4] = rnd() * 34.0;
    rainSeeds[i * 4 + 1] = rnd() * 24.0;
    rainSeeds[i * 4 + 2] = rnd() * 34.0;
    rainSeeds[i * 4 + 3] = rnd(); // density threshold
    rainParams[i * 3] = 17.5 + rnd() * 9.5;
    rainParams[i * 3 + 1] = 0.72 + rnd() * 0.66;
    rainParams[i * 3 + 2] = rnd() < 0.22 ? 1.0 : 0.0; // 约 22% 雨丝在夜间折射暖色街灯光斑
  }
  rainGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(rainSeeds, 4));
  rainGeo.setAttribute('aParams', new THREE.InstancedBufferAttribute(rainParams, 3));

  const rainUniforms = {
    uTime: { value: 0.0 },
    uCamPos: { value: new THREE.Vector3() },
    uRainIntensity: { value: 0.0 },
    uNightGlow: { value: 0.0 },
    uIndoor: { value: 0.0 },
    uStormLightning: { value: 0.0 },
  };

  const rainMat = new THREE.ShaderMaterial({
    name: 'LiuzhouRainStreaksShader',
    uniforms: rainUniforms,
    vertexShader: /* glsl */ `
      attribute vec4 aSeed;
      attribute vec3 aParams;

      uniform float uTime;
      uniform vec3 uCamPos;
      uniform float uRainIntensity;
      uniform float uNightGlow;
      uniform float uIndoor;

      varying vec2 vUv;
      varying float vAlpha;
      varying float vWarmGlint;

      void main() {
        vUv = uv;
        vWarmGlint = aParams.z;

        float activeCut = mix(0.28, 1.0, uRainIntensity);
        if (uRainIntensity < 0.015 || aSeed.w > activeCut) {
          vAlpha = 0.0;
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          return;
        }

        vec3 boxSize = vec3(34.0, 24.0, 34.0);
        vec3 halfBox = boxSize * 0.5;
        float windX = 1.65 + uRainIntensity * 2.55;
        float windZ = 0.72 + uRainIntensity * 1.08;
        float fallSpd = aParams.x * (0.86 + uRainIntensity * 0.34);

        vec3 drift = vec3(windX * uTime, -fallSpd * uTime, windZ * uTime);
        vec3 rel = mod(aSeed.xyz + drift - uCamPos + halfBox, boxSize) - halfBox;
        vec3 worldCenter = uCamPos + rel;

        float distToCam = length(rel);
        float horizDist = length(rel.xz);

        // 强制近镜头淡出（3.2m–6.8m），彻底杜绝贴脸粗白棍穿镜头
        float nearFade = smoothstep(3.2, 6.8, distToCam);
        float boxFade =
          (1.0 - smoothstep(13.2, 16.8, abs(rel.x))) *
          (1.0 - smoothstep(13.2, 16.8, abs(rel.z))) *
          (1.0 - smoothstep(8.8, 11.8, abs(rel.y)));
        // 室内观景屏蔽 5.4m 内雨丝，确保屋内无穿墙雨滴而窗外雨幕诗意可见
        float indoorFade = mix(1.0, smoothstep(5.4, 7.6, horizDist), uIndoor);
        ${liudongRainClip}

        float baseOp = mix(0.20, 0.42, uRainIntensity) * mix(1.0, 0.78, uIndoor);
        vAlpha = baseOp * nearFade * boxFade * indoorFade;
        if (vAlpha < 0.004) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          return;
        }

        // 沿雨丝下落速度矢量展开，横向正交相机视线（水平布告板），纤细丝绸感
        vec3 fallDir = normalize(vec3(windX, -fallSpd, windZ));
        vec3 toCam = normalize(uCamPos - worldCenter + vec3(0.0001));
        vec3 sideDir = cross(toCam, fallDir);
        float sideLen = length(sideDir);
        sideDir = sideLen > 0.001 ? (sideDir / sideLen) : vec3(1.0, 0.0, 0.0);

        float streakW = (0.015 + 0.008 * uRainIntensity) * mix(0.84, 1.22, aParams.y);
        float streakL = (0.98 + 0.72 * uRainIntensity) * aParams.y;

        vec3 wp = worldCenter + sideDir * (position.x * streakW) + fallDir * (position.y * streakL);
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uNightGlow;
      uniform float uStormLightning;

      varying vec2 vUv;
      varying float vAlpha;
      varying float vWarmGlint;

      void main() {
        if (vAlpha <= 0.003) discard;

        // 丝绸菱形渐隐：两端与两侧柔和归零，中段纤细晶莹
        float ax = max(0.0, 1.0 - abs(vUv.x * 2.0 - 1.0));
        float ay = max(0.0, sin(vUv.y * 3.14159265));
        float diamond = pow(ax, 1.35) * pow(ay, 1.25);
        float alpha = diamond * vAlpha;
        if (alpha <= 0.004) discard;

        vec3 dayTint = vec3(0.76, 0.87, 0.96);
        vec3 nightCool = vec3(0.58, 0.79, 0.98);
        vec3 nightWarm = vec3(0.98, 0.78, 0.52);
        vec3 nightTint = mix(nightCool, nightWarm, vWarmGlint * 0.58);
        vec3 col = mix(dayTint, nightTint, uNightGlow);
        col += vec3(0.20, 0.30, 0.48) * uStormLightning;

        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
  });

  const rainStreaksMesh = new THREE.Mesh(rainGeo, rainMat);
  rainStreaksMesh.name = 'LiuzhouRainStreaks';
  rainStreaksMesh.castShadow = false;
  rainStreaksMesh.receiveShadow = false;
  rainStreaksMesh.frustumCulled = false;
  rainStreaksMesh.renderOrder = 9;
  rainStreaksMesh.visible = false;
  rainStreaksMesh.userData.obstacle = false; // collision-allow-passthrough: atmospheric rain streaks
  rainStreaksMesh.userData.skipAnimeOutline = true;
  rainGroup.add(rainStreaksMesh);

  // ---------- 2) LiuzhouAtmosphericMotes (220 dual-mode soft radial sprites: rain mist / sunlit golden motes) ----------
  const moteGeo = new THREE.InstancedBufferGeometry();
  moteGeo.index = baseQuad.index;
  moteGeo.attributes.position = baseQuad.attributes.position;
  moteGeo.attributes.uv = baseQuad.attributes.uv;
  moteGeo.instanceCount = N_MOTE;

  const moteSeeds = new Float32Array(N_MOTE * 4);
  const moteParams = new Float32Array(N_MOTE * 3); // sizeScale, phase, driftSpeed
  for (let i = 0; i < N_MOTE; i++) {
    moteSeeds[i * 4] = rnd() * 38.0;
    moteSeeds[i * 4 + 1] = rnd() * 14.0;
    moteSeeds[i * 4 + 2] = rnd() * 38.0;
    moteSeeds[i * 4 + 3] = rnd();
    moteParams[i * 3] = 0.65 + rnd() * 0.85;
    moteParams[i * 3 + 1] = rnd() * Math.PI * 2;
    moteParams[i * 3 + 2] = 0.35 + rnd() * 0.75;
  }
  moteGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(moteSeeds, 4));
  moteGeo.setAttribute('aParams', new THREE.InstancedBufferAttribute(moteParams, 3));

  const moteUniforms = {
    uTime: { value: 0.0 },
    uCamPos: { value: new THREE.Vector3() },
    uRainMistMix: { value: 0.0 },
    uValleyMistMix: { value: 0.0 },
    uSunMoteMix: { value: 0.0 },
    uNightGlow: { value: 0.0 },
    uSunsetWeight: { value: 0.0 },
    uIndoor: { value: 0.0 },
  };

  const moteMat = new THREE.ShaderMaterial({
    name: 'LiuzhouAtmosphericMotesShader',
    uniforms: moteUniforms,
    vertexShader: /* glsl */ `
      attribute vec4 aSeed;
      attribute vec3 aParams;

      uniform float uTime;
      uniform vec3 uCamPos;
      uniform float uRainMistMix;
      uniform float uSunMoteMix;
      uniform float uIndoor;

      varying vec2 vUv;
      varying float vAlpha;
      varying float vModeMist;

      void main() {
        vUv = uv;
        float mistW = uRainMistMix;
        float sunW = uSunMoteMix;
        float totalW = max(mistW, sunW);
        vModeMist = mistW >= sunW ? 1.0 : 0.0;

        if (totalW < 0.01) {
          vAlpha = 0.0;
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          return;
        }

        vec3 boxSize = vec3(38.0, 14.0, 38.0);
        vec3 halfBox = boxSize * 0.5;
        float ph = aParams.y;
        float spd = aParams.z;

        vec3 mistDrift = vec3(1.15 * spd * uTime, sin(uTime * 0.45 + ph) * 0.45, 0.55 * spd * uTime);
        vec3 sunDrift = vec3(
          sin(uTime * 0.28 * spd + ph) * 1.4,
          0.18 * spd * uTime + cos(uTime * 0.35 + ph) * 0.5,
          cos(uTime * 0.24 * spd + ph * 1.3) * 1.4
        );
        vec3 drift = mix(sunDrift, mistDrift, vModeMist);

        // 雨雾偏低空（围绕视野下方），晴日浮尘遍布中低空
        vec3 anchorPos = uCamPos - vec3(0.0, mix(0.5, 2.8, vModeMist), 0.0);
        vec3 rel = mod(aSeed.xyz + drift - anchorPos + halfBox, boxSize) - halfBox;
        vec3 worldCenter = anchorPos + rel;

        vec3 camDelta = worldCenter - uCamPos;
        float distToCam = length(camDelta);
        float horizDist = length(camDelta.xz);

        float nearFade = smoothstep(mix(2.6, 5.2, vModeMist), mix(5.8, 10.5, vModeMist), distToCam);
        float boxFade =
          (1.0 - smoothstep(14.5, 18.8, abs(rel.x))) *
          (1.0 - smoothstep(14.5, 18.8, abs(rel.z))) *
          (1.0 - smoothstep(5.0, 6.9, abs(rel.y)));
        float indoorFade = mix(1.0, smoothstep(6.2, 8.8, horizDist), uIndoor);
        ${liudongRainClip}
        float twinkle = mix(0.72 + 0.28 * sin(uTime * 1.6 + ph * 2.1), 1.0, vModeMist);

        float mistOp = mix(0.05, 0.125, mistW);
        float sunOp = mix(0.14, 0.23, sunW) * twinkle;
        vAlpha = mix(sunOp * sunW, mistOp, vModeMist) * nearFade * boxFade * indoorFade;
        if (vAlpha < 0.003) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          return;
        }

        // 面向镜头软圆精灵
        vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        float spriteSize = mix(0.105, 2.35, vModeMist) * aParams.x;

        vec3 wp = worldCenter + camRight * (position.x * spriteSize) + camUp * (position.y * spriteSize);
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uNightGlow;
      uniform float uSunsetWeight;
      uniform float uValleyMistMix;

      varying vec2 vUv;
      varying float vAlpha;
      varying float vModeMist;

      void main() {
        if (vAlpha <= 0.003) discard;
        vec2 c = vUv * 2.0 - 1.0;
        float r2 = dot(c, c);
        if (r2 >= 1.0) discard;
        float radial = pow(1.0 - r2, mix(2.2, 1.85, vModeMist));
        float alpha = radial * vAlpha;
        if (alpha <= 0.003) discard;

        // 雨天柔和冷银青雾霭 / 柳江晨雾珠玉青白烟霭 vs 晴昼/日落/雨后彩虹暖金象牙空气光尘
        vec3 rainMistCol = mix(vec3(0.68, 0.79, 0.89), vec3(0.24, 0.36, 0.56), uNightGlow);
        vec3 valleyMistCol = mix(
          mix(vec3(0.84, 0.93, 0.91), vec3(0.95, 0.86, 0.84), uSunsetWeight),
          vec3(0.32, 0.44, 0.62),
          uNightGlow
        );
        vec3 mistCol = mix(rainMistCol, valleyMistCol, uValleyMistMix);
        vec3 sunDayCol = vec3(1.0, 0.96, 0.84);
        vec3 sunGoldCol = vec3(1.0, 0.84, 0.62);
        vec3 sunCol = mix(sunDayCol, sunGoldCol, uSunsetWeight);
        vec3 col = mix(sunCol, mistCol, vModeMist);

        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
  });

  const motesMesh = new THREE.Mesh(moteGeo, moteMat);
  motesMesh.name = 'LiuzhouAtmosphericMotes';
  motesMesh.castShadow = false;
  motesMesh.receiveShadow = false;
  motesMesh.frustumCulled = false;
  motesMesh.renderOrder = 8;
  motesMesh.visible = false;
  motesMesh.userData.obstacle = false; // collision-allow-passthrough: atmospheric dust and rain mist sprites
  motesMesh.userData.skipAnimeOutline = true;
  rainGroup.add(motesMesh);

  let elapsedSec = 0;

  return {
    mesh: rainGroup,
    rainStreaksMesh,
    motesMesh,
    update(dt, cameraPos, rainIntensity, cloudCover, indoorOrSheltered, nightFactor, sunsetWeight, stormLightning, mistIntensity = 0, rainbowIntensity = 0) {
      elapsedSec += Math.max(0, Math.min(0.1, Number(dt) || 0));
      if (!cameraPos) {
        rainStreaksMesh.visible = false;
        motesMesh.visible = false;
        return;
      }

      const rain = Math.max(0, Math.min(1, Number(rainIntensity) || 0));
      const cloud = Math.max(0, Math.min(1, Number(cloudCover) || 0));
      const mist = Math.max(0, Math.min(1, Number(mistIntensity) || 0));
      const rainbow = Math.max(0, Math.min(1, Number(rainbowIntensity) || 0));
      const night = Math.max(0, Math.min(1, Number(nightFactor) || 0));
      const sunset = Math.max(0, Math.min(1, Number(sunsetWeight) || 0));
      const ind = indoorOrSheltered ? 1.0 : 0.0;

      // 1) 雨丝层
      const showRain = rain >= 0.02;
      rainStreaksMesh.visible = showRain;
      if (showRain) {
        rainUniforms.uTime.value = elapsedSec;
        rainUniforms.uCamPos.value.copy(cameraPos);
        rainUniforms.uRainIntensity.value = rain;
        rainUniforms.uNightGlow.value = night;
        rainUniforms.uIndoor.value = ind;
        rainUniforms.uStormLightning.value = Math.max(0, Math.min(1, Number(stormLightning) || 0));
      }

      // 2) 多态空气光尘/雨雾/柳江晨雾层
      const valleyMistMix = smoothstep01(0.08, 0.72, mist);
      const rainMistMix = Math.max(smoothstep01(0.08, 0.72, rain), valleyMistMix * 0.92);
      const clearSunMote =
        (1.0 - smoothstep01(0.01, 0.05, rain)) *
        (1.0 - smoothstep01(0.32, 0.45, cloud)) *
        (1.0 - smoothstep01(0.15, 0.45, mist)) *
        (1.0 - smoothstep01(0.40, 0.55, night));
      const rainbowMote = smoothstep01(0.10, 0.65, rainbow) * (1.0 - night * 0.85) * 0.95;
      const sunMoteMix = Math.max(clearSunMote, rainbowMote);
      const showMotes = rainMistMix > 0.01 || sunMoteMix > 0.01;
      motesMesh.visible = showMotes;
      if (showMotes) {
        moteUniforms.uTime.value = elapsedSec;
        moteUniforms.uCamPos.value.copy(cameraPos);
        moteUniforms.uRainMistMix.value = rainMistMix;
        moteUniforms.uValleyMistMix.value = valleyMistMix;
        moteUniforms.uSunMoteMix.value = sunMoteMix;
        moteUniforms.uNightGlow.value = night;
        moteUniforms.uSunsetWeight.value = sunset;
        moteUniforms.uIndoor.value = ind;
      }
    },
    dispose() {
      baseQuad.dispose();
      rainGeo.dispose();
      rainMat.dispose();
      moteGeo.dispose();
      moteMat.dispose();
    },
  };
}

export function createWorldClockAndWeather({
  engine = null,
  sound = null,
  initialHours = 15.6,
  cycleDurationSec = 48 * 60,
  initialWeather = 'clear',
  rainCount = 1600,
} = {}) {
  let timeHours = wrap24(initialHours);
  const defaultCycleSec = Math.max(60, Number(cycleDurationSec) || 48 * 60);
  let cycleSec = defaultCycleSec;
  let timePaused = false;
  let indoorView = false;
  let shelteredView = false;

  let targetWeatherId = WEATHER_ORDER.includes(initialWeather) ? initialWeather : 'clear';
  let weatherTime = 0;
  let line = beginWeather(null, targetWeatherId, weatherTime);
  const conditions = sampleWeather(line, weatherTime);
  let remote = false, serverOffset = 0, serverClock = null, lastRevision = -1;
  let lastSnapshotMs = 0, snowEnabled = true;
  let curRainIntensity, curCloudCover, curWetness, curMistIntensity, curRainbowIntensity;
  function evaluateWeather() {
    sampleWeather(line, weatherTime, conditions);
    conditions.time = weatherTime * .001;
    conditions.petalScale = 1 - smoothstep01(.01, .22, Math.max(conditions.snowIntensity,conditions.residue));
    curRainIntensity = conditions.rainIntensity;
    curCloudCover = conditions.cloudCover;
    curWetness = conditions.wetness;
    curMistIntensity = conditions.mistIntensity;
    curRainbowIntensity = conditions.rainbowIntensity;
  }
  evaluateWeather();
  let weatherLocked = false;
  let nextWeatherTimer = 900 + Math.random() * 600; // 15–25 分钟

  // 阵雨高空柔和云内闪电脉冲状态机（仅 heavy_rain > 0.75 时偶发，每 10–15s 一次，0.28s 柔和双脉衰减）
  let lightningCooldown = 9.5 + Math.random() * 5.0;
  let lightningAge = 99.0;
  let curStormLightning = 0.0;

  let lastDiscreteTod = discreteTodFromHours(timeHours);
  let lastWeatherEventId = targetWeatherId;

  const todListeners = new Set();
  const weatherListeners = new Set();
  const thunderListeners = new Set();

  const rainSys = createWeatherParticlesSystem(rainCount, 220);

  // 预分配暂存颜色与输出大气包（每帧零分配）
  const _cA = new THREE.Color();
  const _cB = new THREE.Color();
  const _cC = new THREE.Color();
  const _cOut = new THREE.Color();

  const atmo = {
    timeHours,
    discreteTod: lastDiscreteTod,
    palettePosition: 0,
    sunDir: [DAY_P.sunDir[0], DAY_P.sunDir[1], DAY_P.sunDir[2]],
    sunColor: DAY_P.sunColor,
    sunIntensity: DAY_P.sunIntensity,
    hemiSky: DAY_P.hemiSky,
    hemiGround: DAY_P.hemiGround,
    hemiIntensity: DAY_P.hemiIntensity,
    rimColor: DAY_P.rimColor,
    rimIntensity: DAY_P.rimIntensity,
    shadowTint: DAY_P.shadowTint,
    background: DAY_P.background,
    fogColor: DAY_P.fogColor,
    fogNear: DAY_P.fogNear,
    fogFar: DAY_P.fogFar,
    exposure: DAY_P.exposure,
    envIntensity: DAY_P.envIntensity,
    nightGlow: 0.0,
    stormWarmGlow: 0.0,
    cityLightGlow: 0.0,
    stormLightning: 0.0,
    bloomThreshold: DAY_P.bloom.threshold,
    bloomStrength: DAY_P.bloom.strength,
    bloomRadius: DAY_P.bloom.radius,
    cloudCover: curCloudCover,
    rainIntensity: curRainIntensity,
    wetness: curWetness,
    mistIntensity: curMistIntensity,
    rainbowIntensity: curRainbowIntensity,
  };

  function lerpHex(hexA, hexB, t) {
    _cA.setHex(hexA);
    _cB.setHex(hexB);
    return _cOut.copy(_cA).lerp(_cB, Math.max(0, Math.min(1, t))).getHex();
  }

  function blendTriHex(hexDay, hexSunset, hexNight, wDay, wSunset, wNight) {
    _cA.setHex(hexDay);
    _cB.setHex(hexSunset);
    _cC.setHex(hexNight);
    _cOut.setRGB(
      _cA.r * wDay + _cB.r * wSunset + _cC.r * wNight,
      _cA.g * wDay + _cB.g * wSunset + _cC.g * wNight,
      _cA.b * wDay + _cB.b * wSunset + _cC.b * wNight
    );
    return _cOut.getHex();
  }

  function updateStormLightning(step) {
    if (curRainIntensity <= 0.75) {
      curStormLightning = 0.0;
      lightningAge = 99.0;
      return;
    }
    if (step <= 0) return;

    if (lightningAge < 0.32) {
      lightningAge += step;
      if (lightningAge >= 0.28) {
        curStormLightning = 0.0;
      } else {
        // 有机双峰云内散射脉冲（柔和 0.28s 衰减，绝不全屏刺眼白闪）
        const p1 = Math.exp(-lightningAge * 18.0) * 0.82;
        const d2 = lightningAge - 0.105;
        const p2 = Math.exp(-(d2 * d2) / 0.0014) * 1.0;
        const tail = 1.0 - smoothstep01(0.20, 0.28, lightningAge);
        curStormLightning = Math.min(1.0, Math.max(0.0, (p1 + p2) * tail));
      }
      return;
    }

    curStormLightning = 0.0;
    lightningCooldown -= step;
    if (lightningCooldown <= 0) {
      lightningAge = 0.0;
      lightningCooldown = 10.0 + Math.random() * 5.0;
      curStormLightning = 0.82;
      const thunderEvt = { intensity: 0.72 + Math.random() * 0.28, delaySec: 1.4 + Math.random() * 1.3 };
      for (const fn of thunderListeners) {
        try {
          fn(thunderEvt);
        } catch {
          /* ignore */
        }
      }
    }
  }

  function sampleAtmosphere() {
    const h = timeHours;
    let k0 = CLOCK_KEYFRAMES[0];
    let k1 = CLOCK_KEYFRAMES[CLOCK_KEYFRAMES.length - 1];
    for (let i = 0; i < CLOCK_KEYFRAMES.length - 1; i++) {
      if (h >= CLOCK_KEYFRAMES[i].h && h <= CLOCK_KEYFRAMES[i + 1].h) {
        k0 = CLOCK_KEYFRAMES[i];
        k1 = CLOCK_KEYFRAMES[i + 1];
        break;
      }
    }
    const span = Math.max(0.0001, k1.h - k0.h);
    const rawT = Math.max(0, Math.min(1, (h - k0.h) / span));
    const t = rawT * rawT * (3 - 2 * rawT);

    // 太阳方向平滑球面近似插值并归一化
    const sx = THREE.MathUtils.lerp(k0.sunDir[0], k1.sunDir[0], t);
    const sy = THREE.MathUtils.lerp(k0.sunDir[1], k1.sunDir[1], t);
    const sz = THREE.MathUtils.lerp(k0.sunDir[2], k1.sunDir[2], t);
    const sl = Math.hypot(sx, sy, sz) || 1;
    atmo.sunDir[0] = sx / sl;
    atmo.sunDir[1] = sy / sl;
    atmo.sunDir[2] = sz / sl;

    const cloud = curCloudCover;
    const rain = curRainIntensity;
    const mist = curMistIntensity;
    const rainbow = curRainbowIntensity;
    const nightGlow = THREE.MathUtils.lerp(k0.nightGlow, k1.nightGlow, t);
    const pPos = THREE.MathUtils.lerp(k0.palettePosition, k1.palettePosition, t);
    const wDay = Math.max(0, 1.0 - pPos);
    const wNight = Math.max(0, pPos - 1.0);
    const wSunset = Math.max(0, 1.0 - wDay - wNight);

    // 分段平滑天气权重：晴(0) -> 多云(cloudT) -> 小雨(rainLow) -> 阵雨(rainHigh)（晨雾/彩虹独立调制）
    const cloudEffective = Math.max(0, cloud * (1.0 - mist * 0.55) * (1.0 - rainbow * 0.65));
    const cloudT = smoothstep01(0.10, 0.58, cloudEffective);
    const rainLow = smoothstep01(0.0, 0.58, rain);
    const rainHigh = smoothstep01(0.58, 1.0, rain);
    const mistT = smoothstep01(0.0, 1.0, mist);
    const rainbowT = smoothstep01(0.0, 1.0, rainbow);
    const lightning = curStormLightning;

    // 1) 基础晴空插值值
    const baseSunColor = lerpHex(k0.sunColor, k1.sunColor, t);
    const baseSunInt = THREE.MathUtils.lerp(k0.sunIntensity, k1.sunIntensity, t);
    const baseHemiSky = lerpHex(k0.hemiSky, k1.hemiSky, t);
    const baseHemiGnd = lerpHex(k0.hemiGround, k1.hemiGround, t);
    const baseHemiInt = THREE.MathUtils.lerp(k0.hemiIntensity, k1.hemiIntensity, t);
    const baseRimCol = lerpHex(k0.rimColor, k1.rimColor, t);
    const baseRimInt = THREE.MathUtils.lerp(k0.rimIntensity, k1.rimIntensity, t);
    const baseShadowTint = lerpHex(k0.shadowTint, k1.shadowTint, t);
    const baseBg = lerpHex(k0.background, k1.background, t);
    const baseFog = lerpHex(k0.fogColor, k1.fogColor, t);
    const baseBloomTh = THREE.MathUtils.lerp(k0.bloomThreshold, k1.bloomThreshold, t);
    const baseBloomStr = THREE.MathUtils.lerp(k0.bloomStrength, k1.bloomStrength, t);
    const baseBloomRad = THREE.MathUtils.lerp(k0.bloomRadius, k1.bloomRadius, t);

    // 2) 多云 & 降雨主光/半球光/轮廓光比（严禁抬高雨天 hemiIntensity，保留立体方向光与 KeyO 式青银轮廓光）
    const sunCloudy = wDay * 1.22 + wSunset * 1.12 + wNight * 0.34;
    const sunLightRain = wDay * 0.76 + wSunset * 0.62 + wNight * 0.30;
    const sunHeavyRain = wDay * 0.54 + wSunset * 0.42 + wNight * 0.28;
    let sunIntensity = THREE.MathUtils.lerp(baseSunInt, sunCloudy, cloudT);
    sunIntensity = THREE.MathUtils.lerp(sunIntensity, sunLightRain, rainLow);
    sunIntensity = THREE.MathUtils.lerp(sunIntensity, sunHeavyRain, rainHigh);

    const sunColorCloudy = blendTriHex(0xedf4ff, 0xe8b8a8, 0x6f8ec8, wDay, wSunset, wNight);
    const sunColorRain = blendTriHex(0xb8d0ea, 0xb8a6c8, 0x5c80be, wDay, wSunset, wNight);
    let sunColor = lerpHex(baseSunColor, sunColorCloudy, cloudT * 0.72);
    sunColor = lerpHex(sunColor, sunColorRain, rainLow * 0.85);

    const hemiCloudy = wDay * 0.68 + wSunset * 0.54 + wNight * 0.36;
    const hemiLightRain = wDay * 0.60 + wSunset * 0.43 + wNight * 0.34;
    const hemiHeavyRain = wDay * 0.54 + wSunset * 0.38 + wNight * 0.33;
    let hemiIntensity = THREE.MathUtils.lerp(baseHemiInt, hemiCloudy, cloudT);
    hemiIntensity = THREE.MathUtils.lerp(hemiIntensity, hemiLightRain, rainLow);
    hemiIntensity = THREE.MathUtils.lerp(hemiIntensity, hemiHeavyRain, rainHigh);

    const hemiSkyCloudy = blendTriHex(0x88aacc, 0x747ca2, 0x354b78, wDay, wSunset, wNight);
    const hemiSkyRain = blendTriHex(0x6d8aa8, 0x505a7d, 0x1c2f54, wDay, wSunset, wNight);
    let hemiSky = lerpHex(baseHemiSky, hemiSkyCloudy, cloudT * 0.85);
    hemiSky = lerpHex(hemiSky, hemiSkyRain, rainLow * 0.90);

    const hemiGndCloudy = blendTriHex(0x5c687a, 0x584d62, 0x262a3c, wDay, wSunset, wNight);
    const hemiGndRain = blendTriHex(0x445266, 0x3a364c, 0x171f32, wDay, wSunset, wNight);
    let hemiGround = lerpHex(baseHemiGnd, hemiGndCloudy, cloudT * 0.80);
    hemiGround = lerpHex(hemiGround, hemiGndRain, rainLow * 0.88);

    const rimCloudy = wDay * 0.44 + wSunset * 0.44 + wNight * 0.22;
    const rimLightRain = wDay * 0.39 + wSunset * 0.40 + wNight * 0.38;
    const rimHeavyRain = wDay * 0.44 + wSunset * 0.44 + wNight * 0.42;
    let rimIntensity = THREE.MathUtils.lerp(baseRimInt, rimCloudy, cloudT);
    rimIntensity = THREE.MathUtils.lerp(rimIntensity, rimLightRain, rainLow);
    rimIntensity = THREE.MathUtils.lerp(rimIntensity, rimHeavyRain, rainHigh);
    rimIntensity += lightning * 0.32;

    const rimColCloudy = blendTriHex(0xc4ddf6, 0xd8bed0, 0x5274b6, wDay, wSunset, wNight);
    const rimColRain = blendTriHex(0x8ac6f6, 0x8ac6f6, 0x74b4f0, wDay, wSunset, wNight);
    let rimColor = lerpHex(baseRimCol, rimColCloudy, cloudT * 0.78);
    rimColor = lerpHex(rimColor, rimColRain, rainLow * 0.92);

    const shadowCloudy = blendTriHex(0x3a527c, 0x393c6c, 0x0d1836, wDay, wSunset, wNight);
    const shadowRain = blendTriHex(0x1d3054, 0x1b2448, 0x081126, wDay, wSunset, wNight);
    let shadowTint = lerpHex(baseShadowTint, shadowCloudy, cloudT * 0.75);
    shadowTint = lerpHex(shadowTint, shadowRain, rainLow * 0.92);

    // 3) 诗意背景与远雾（彻底修复夜雨灰雾 #404a54 与白昼死白雾 #b8cede）
    const bgCloudy = blendTriHex(0x7c9cb8, 0x72648c, 0x091326, wDay, wSunset, wNight);
    const bgLightRain = blendTriHex(0x5b7490, 0x414564, 0x060e1f, wDay, wSunset, wNight);
    const bgHeavyRain = blendTriHex(0x47607c, 0x353956, 0x050b1a, wDay, wSunset, wNight);
    let background = lerpHex(baseBg, bgCloudy, cloudT * 0.82);
    background = lerpHex(background, bgLightRain, rainLow * 0.92);
    background = lerpHex(background, bgHeavyRain, rainHigh * 0.85);

    const fogCloudy = blendTriHex(0x9fb6ca, 0x867494, 0x0e1b34, wDay, wSunset, wNight);
    const fogLightRain = blendTriHex(0x728ba4, 0x4b4e6d, 0x0b162c, wDay, wSunset, wNight);
    const fogHeavyRain = blendTriHex(0x627c96, 0x3f4362, 0x091326, wDay, wSunset, wNight);
    let fogColor = lerpHex(baseFog, fogCloudy, cloudT * 0.80);
    fogColor = lerpHex(fogColor, fogLightRain, rainLow * 0.94);
    fogColor = lerpHex(fogColor, fogHeavyRain, rainHigh * 0.86);

    // 4) 湿润晕影 Bloom（新海诚式雨夜霓虹与阴雨柔光）
    const bloomThCloudy = THREE.MathUtils.lerp(0.82, 0.76, wNight);
    const bloomStrCloudy = THREE.MathUtils.lerp(0.24, 0.36, wNight);
    let bloomThreshold = THREE.MathUtils.lerp(baseBloomTh, bloomThCloudy, cloudT);
    let bloomStrength = THREE.MathUtils.lerp(baseBloomStr, bloomStrCloudy, cloudT);
    let bloomRadius = THREE.MathUtils.lerp(baseBloomRad, 0.66, cloudT * 0.6);

    bloomThreshold = THREE.MathUtils.lerp(bloomThreshold, 0.78, rainLow);
    bloomStrength = THREE.MathUtils.lerp(bloomStrength, 0.35, rainLow);
    bloomRadius = THREE.MathUtils.lerp(bloomRadius, 0.66, rainLow);

    bloomThreshold = THREE.MathUtils.lerp(bloomThreshold, 0.74, rainHigh);
    bloomStrength = THREE.MathUtils.lerp(bloomStrength, 0.42, rainHigh) + lightning * 0.08;
    bloomRadius = THREE.MathUtils.lerp(bloomRadius, 0.68, rainHigh);

    // 5) 暴雨冷暖对比：阴暗午后/黄昏暴雨柔亮路灯、1F 橱窗、车灯与游船暖舱（天气之子冷雨暖光魔法）
    const warmCloudy = wDay * 0.16 + wSunset * 0.28 + wNight * 1.0;
    const warmLightRain = wDay * 0.44 + wSunset * 0.68 + wNight * 1.0;
    const warmHeavyRain = wDay * 0.62 + wSunset * 0.78 + wNight * 1.0;
    let stormWarmGlow = THREE.MathUtils.lerp(0.0, warmCloudy, cloudT);
    stormWarmGlow = THREE.MathUtils.lerp(stormWarmGlow, warmLightRain, rainLow);
    stormWarmGlow = THREE.MathUtils.lerp(stormWarmGlow, warmHeavyRain, rainHigh);
    stormWarmGlow = Math.max(0.0, Math.min(1.0, stormWarmGlow));

    const fogTightenNear = Math.max(0.38, 1.0 - cloudT * 0.22 - rain * 0.40);
    const fogTightenFar = Math.max(0.46, 1.0 - cloudT * 0.18 - rain * 0.34);
    let fogNear = THREE.MathUtils.lerp(k0.fogNear, k1.fogNear, t) * fogTightenNear;
    let fogFar = THREE.MathUtils.lerp(k0.fogFar, k1.fogFar, t) * fogTightenFar;

    // 6) 柳江晨雾（morning_mist）：低空清润喀斯特谷雾（珠玉青白/玫瑰珍珠/月雾）、柔光日盘与梦幻 Bloom
    if (mistT > 0.001) {
      const mistBg = blendTriHex(0xc8dfde, 0xe8cdd2, 0x14223a, wDay, wSunset, wNight);
      const mistFog = blendTriHex(0xdcece9, 0xf2dcd6, 0x1c2e4a, wDay, wSunset, wNight);
      const mistHemiSky = blendTriHex(0xb8d8dc, 0xdcbcc8, 0x364d74, wDay, wSunset, wNight);
      const mistHemiGnd = blendTriHex(0x889da2, 0x8f7a88, 0x243044, wDay, wSunset, wNight);
      const mistHemiInt = wDay * 0.72 + wSunset * 0.62 + wNight * 0.40;
      const mistWarm = wDay * 0.08 + wSunset * 0.22 + wNight * 1.0;

      sunIntensity = THREE.MathUtils.lerp(sunIntensity, baseSunInt * 0.78, mistT);
      hemiIntensity = THREE.MathUtils.lerp(hemiIntensity, mistHemiInt, mistT);
      hemiSky = lerpHex(hemiSky, mistHemiSky, mistT * 0.75);
      hemiGround = lerpHex(hemiGround, mistHemiGnd, mistT * 0.65);
      background = lerpHex(background, mistBg, mistT * 0.88);
      fogColor = lerpHex(fogColor, mistFog, mistT * 0.92);
      fogNear = THREE.MathUtils.lerp(fogNear, 95, mistT);
      fogFar = THREE.MathUtils.lerp(fogFar, 1350, mistT);
      bloomThreshold = THREE.MathUtils.lerp(bloomThreshold, 0.78, mistT);
      bloomStrength = THREE.MathUtils.lerp(bloomStrength, 0.30, mistT);
      bloomRadius = THREE.MathUtils.lerp(bloomRadius, 0.72, mistT);
      stormWarmGlow = Math.max(stormWarmGlow, mistWarm * mistT);
    }

    // 7) 雨后彩虹（rainbow）：澄澈雨洗暖阳、晶莹湿街与高透远景雾
    if (rainbowT > 0.001) {
      sunIntensity = THREE.MathUtils.lerp(sunIntensity, baseSunInt * 1.04, rainbowT);
      rimIntensity = THREE.MathUtils.lerp(rimIntensity, Math.max(baseRimInt, 0.54), rainbowT);
      bloomThreshold = THREE.MathUtils.lerp(bloomThreshold, 0.80, rainbowT);
      bloomStrength = THREE.MathUtils.lerp(bloomStrength, 0.28, rainbowT);
      bloomRadius = THREE.MathUtils.lerp(bloomRadius, 0.68, rainbowT);
      fogNear = THREE.MathUtils.lerp(fogNear, THREE.MathUtils.lerp(k0.fogNear, k1.fogNear, t) * 1.06, rainbowT);
      fogFar = THREE.MathUtils.lerp(fogFar, THREE.MathUtils.lerp(k0.fogFar, k1.fogFar, t) * 1.08, rainbowT);
    }

    const snow = conditions.snowIntensity;
    if (snow > .001) {
      const veil = smoothstep01(0,.95,snow);
      const squall = smoothstep01(.83,1,snow);
      const winterSky = blendTriHex(0xc1d2df, 0xe3c8c7, 0x182e4c, wDay,wSunset,wNight);
      const riverHaze = blendTriHex(0xc6d8e4,0xc4b8c8,0x223c5a,wDay,wSunset,wNight);
      background = lerpHex(background, winterSky, veil*.88);
      fogColor = lerpHex(fogColor, riverHaze, veil*.93);
      fogNear = THREE.MathUtils.lerp(fogNear, 53 - squall*31, veil);
      fogFar = THREE.MathUtils.lerp(fogFar, 1000 - squall*465, veil);
      hemiSky = lerpHex(hemiSky, winterSky, veil*.74);
      hemiGround = lerpHex(hemiGround, riverHaze, veil*.62);
      hemiIntensity += .13 * veil;
      sunIntensity *= 1-.16*veil;
      shadowTint = lerpHex(shadowTint,blendTriHex(0x8298b7,0x766582,0x233a60,wDay,wSunset,wNight),veil*.64);
      stormWarmGlow = Math.max(stormWarmGlow,(.27*wDay+.56*wSunset+wNight)*veil);
      bloomStrength = THREE.MathUtils.lerp(bloomStrength,.22+.10*wNight,veil);
    }
    atmo.snowIntensity = snow;
    atmo.timeHours = h;
    atmo.discreteTod = discreteTodFromHours(h);
    atmo.palettePosition = pPos;
    atmo.sunColor = sunColor;
    atmo.sunIntensity = sunIntensity;
    atmo.hemiSky = hemiSky;
    atmo.hemiGround = hemiGround;
    atmo.hemiIntensity = hemiIntensity;
    atmo.rimColor = rimColor;
    atmo.rimIntensity = rimIntensity;
    atmo.shadowTint = shadowTint;
    atmo.background = background;
    atmo.fogColor = fogColor;
    atmo.fogNear = fogNear;
    atmo.fogFar = fogFar;
    atmo.exposure = THREE.MathUtils.lerp(k0.exposure, k1.exposure, t) * (1.0 - rain * 0.04);
    atmo.envIntensity = THREE.MathUtils.lerp(k0.envIntensity, k1.envIntensity, t);
    atmo.nightGlow = nightGlow;
    atmo.stormWarmGlow = stormWarmGlow;
    atmo.cityLightGlow = Math.max(nightGlow, stormWarmGlow);
    atmo.stormLightning = lightning;
    atmo.bloomThreshold = bloomThreshold;
    atmo.bloomStrength = bloomStrength;
    atmo.bloomRadius = bloomRadius;
    atmo.cloudCover = cloud;
    atmo.rainIntensity = rain;
    atmo.wetness = curWetness;
    atmo.mistIntensity = mist;
    atmo.rainbowIntensity = rainbow;
    return atmo;
  }

  const _weatherScratch = {
    id: 'clear',
    label: WEATHER_PRESETS.clear.label,
    rainIntensity: 0,
    cloudCover: 0,
    wetness: 0,
    mistIntensity: 0,
    rainbowIntensity: 0,
    gripMultiplier: 1,
    taxiSurgeMultiplier: 1,
  };

  function getWeather() {
    const preset = WEATHER_PRESETS[targetWeatherId] || WEATHER_PRESETS.clear;
    const isRaining = targetWeatherId === 'light_rain' || targetWeatherId === 'heavy_rain' || curRainIntensity >= 0.25;
    _weatherScratch.id = targetWeatherId;
    _weatherScratch.label = preset.label;
    _weatherScratch.snowIntensity = conditions.snowIntensity;
    _weatherScratch.snowCover = conditions.snowCover;
    _weatherScratch.thawWetness = conditions.thawWetness;
    _weatherScratch.windX = conditions.windX;
    _weatherScratch.windZ = conditions.windZ;
    _weatherScratch.rainIntensity = Math.round(curRainIntensity * 1000) * 0.001;
    _weatherScratch.cloudCover = Math.round(curCloudCover * 1000) * 0.001;
    _weatherScratch.wetness = Math.round(curWetness * 1000) * 0.001;
    _weatherScratch.mistIntensity = Math.round(curMistIntensity * 1000) * 0.001;
    _weatherScratch.rainbowIntensity = Math.round(curRainbowIntensity * 1000) * 0.001;
    _weatherScratch.gripMultiplier = Math.round((1.0 - curRainIntensity * 0.12) * 10000) * 0.0001;
    _weatherScratch.taxiSurgeMultiplier = isRaining ? 1.5 : 1.0;
    return _weatherScratch;
  }

  function emitDiscreteTod(tod) {
    for (const fn of todListeners) {
      try {
        fn(tod, timeHours);
      } catch {
        /* ignore */
      }
    }
  }

  function emitWeatherChange() {
    const snap = { ...getWeather(), snowCover: conditions.snowCover.slice() };
    for (const fn of weatherListeners) {
      try {
        fn(snap);
      } catch {
        /* ignore */
      }
    }
  }

  function setWeather(id, { lock = false, immediate = false, elapsedSec = 0, clearSnow = false, deg, speed } = {}) {
    const nextId = WEATHER_ORDER.includes(id) ? id : 'clear';
    if (!snowEnabled && isSnow(nextId)) return null;
    const next = beginWeather(line, nextId, weatherTime, {
      immediate, clearSnow, deg, speed, night: discreteTodFromHours(timeHours)==='night',
    });
    if (!isWeatherLine(next)) return getWeather();
    weatherLocked = Boolean(lock);
    nextWeatherTimer = 900 + Math.random() * 600;
    remote = false;
    targetWeatherId = nextId;
    line = next;
    if (Number.isFinite(elapsedSec)) weatherTime += Math.max(0, elapsedSec) * 1000;
    evaluateWeather();

    if (curRainIntensity <= 0.75) {
      curStormLightning = 0.0;
      lightningAge = 99.0;
    }

    if (lastWeatherEventId !== targetWeatherId || immediate) {
      lastWeatherEventId = targetWeatherId;
      emitWeatherChange();
    }
    sound?.setWeather?.(targetWeatherId, curRainIntensity);
    return getWeather();
  }

  function cycleWeather() {
    const order = snowEnabled ? WEATHER_ORDER : NATURAL_WEATHER;
    const idx = order.indexOf(targetWeatherId);
    const nextId = order[(idx + 1) % order.length];
    return setWeather(nextId, { lock: false });
  }

  function getTimeHours() {
    return timeHours;
  }

  function setTimeHours(h) {
    timeHours = wrap24(h);
    const nextTod = discreteTodFromHours(timeHours);
    if (nextTod !== lastDiscreteTod) {
      lastDiscreteTod = nextTod;
      emitDiscreteTod(nextTod);
    }
    const sampled = sampleAtmosphere();
    engine?.applyContinuousAtmosphere?.(sampled);
    return timeHours;
  }

  function getFormattedTime() {
    const totalMins = Math.floor(timeHours * 60) % (24 * 60);
    const hh = String(Math.floor(totalMins / 60)).padStart(2, '0');
    const mm = String(totalMins % 60).padStart(2, '0');
    return `${hh}:${mm}`;
  }

  function getPhase() {
    return phaseFromHours(timeHours);
  }

  function getPhaseLabel() {
    return PHASE_LABELS[getPhase()] || '晴昼';
  }

  function getDiscreteTimeOfDay() {
    return discreteTodFromHours(timeHours);
  }

  function setDiscreteTimeOfDay(tod) {
    const key = tod === 'night' ? 'night' : tod === 'sunset' ? 'sunset' : 'day';
    const targetH = key === 'night' ? 20.8 : key === 'sunset' ? 17.6 : 10.5;
    return setTimeHours(targetH);
  }

  function setTimePaused(on) {
    timePaused = Boolean(on);
    return timePaused;
  }

  function isTimePaused() {
    return timePaused;
  }

  function setCycleDuration(sec) {
    const s = Number(sec);
    if (Number.isFinite(s) && s >= 10) cycleSec = s;
    return cycleSec;
  }

  function setIndoorView(on) {
    indoorView = Boolean(on);
    return indoorView;
  }

  function setSheltered(on) {
    shelteredView = Boolean(on);
    return shelteredView;
  }

  function syncFromServer({
    timeHours: serverH,
    weatherId: serverWeather,
    weatherLocked: serverWeatherLocked,
    weatherLine, serverTimeMs, getServerNowMs, snowEnabled: allowSnow,
    timePaused: serverTimePaused,
    cycleDurationSec: serverCycleSec,
  } = {}) {
    if (weatherLine && (!isWeatherLine(weatherLine) || weatherLine.id !== serverWeather ||
      weatherLine.rev < lastRevision || (weatherLine.rev === lastRevision && serverTimeMs < lastSnapshotMs))) return;
    if (serverCycleSec !== undefined) {
      if (serverCycleSec === null || serverCycleSec === 0) {
        cycleSec = defaultCycleSec;
      } else {
        const s = Number(serverCycleSec);
        if (Number.isFinite(s) && s >= 10) cycleSec = s;
      }
    }
    if (serverTimePaused !== undefined) {
      timePaused = Boolean(serverTimePaused);
    }
    if (serverH !== undefined && serverH !== null && serverH !== '' && Number.isFinite(Number(serverH))) {
      const targetH = wrap24(Number(serverH));
      // 暂停时做精确对齐，流逝中仅在偏差 > 0.04h (~2.4min) 时平滑对齐，避免微抖动
      const diff = Math.abs(((targetH - timeHours + 12) % 24 + 24) % 24 - 12);
      if (timePaused ? diff > 0.002 : diff > 0.04) {
        setTimeHours(targetH);
      }
    }
    const hasLockParam = serverWeatherLocked !== undefined;
    const nextLock = hasLockParam ? Boolean(serverWeatherLocked) : weatherLocked;
    if (weatherLine) {
      if (typeof allowSnow === 'boolean') snowEnabled = allowSnow;
      lastSnapshotMs = Number.isFinite(serverTimeMs) ? serverTimeMs : 0;
      serverOffset = Number.isFinite(serverTimeMs) ? serverTimeMs-Date.now() : 0;
      serverClock = typeof getServerNowMs==='function' ? getServerNowMs : null;
      weatherLocked = nextLock;
      if (remote && weatherLine.rev === lastRevision) return;
      line = weatherLine;
      lastRevision = line.rev;
      weatherTime = serverClock ? serverClock() : Date.now()+serverOffset;
      remote = true;
      targetWeatherId = line.id;
      evaluateWeather();
      if (lastWeatherEventId !== targetWeatherId) {
        lastWeatherEventId = targetWeatherId;
        emitWeatherChange();
      }
    } else if (typeof serverWeather === 'string' && WEATHER_ORDER.includes(serverWeather)) {
      if (serverWeather !== targetWeatherId) {
        setWeather(serverWeather, { lock: nextLock, immediate: false });
      } else if (hasLockParam) {
        weatherLocked = nextLock;
      }
    } else if (hasLockParam) {
      weatherLocked = nextLock;
    }
  }

  function update(dt, cameraPos = null) {
    const step = Math.min(Math.max(Number.isFinite(dt) ? dt : 0, 0), 0.1);

    // 1. 连续 24 小时时钟推进
    if (!timePaused && step > 0) {
      timeHours = wrap24(timeHours + (step / cycleSec) * 24);
      const nextTod = discreteTodFromHours(timeHours);
      if (nextTod !== lastDiscreteTod) {
        lastDiscreteTod = nextTod;
        emitDiscreteTod(nextTod);
      }
    }

    // 2. 动态天气 15–25 分钟自动轮转 + 6s 平滑过渡
    if (!remote && !weatherLocked && step > 0) {
      nextWeatherTimer -= step;
      if (nextWeatherTimer <= 0) {
        setWeather(pickWeightedWeather(targetWeatherId), { lock: false });
      }
    }

    weatherTime = remote ? (serverClock ? serverClock() : Date.now() + serverOffset) : weatherTime + step*1000;
    evaluateWeather();

    // 3. 阵雨偶发高空云内闪电脉冲
    updateStormLightning(step);

    // 4. 同步连续大气、路面湿滑、音频雨声与 2 Draw Call GPU 天气粒子
    const sampled = sampleAtmosphere();
    engine?.applyContinuousAtmosphere?.(sampled);
    engine?.setRainWetness?.(curWetness);
    sound?.setWeather?.(targetWeatherId, curRainIntensity);

    const wDay = Math.max(0, 1.0 - sampled.palettePosition);
    const wNight = Math.max(0, sampled.palettePosition - 1.0);
    const wSunset = Math.max(0, 1.0 - wDay - wNight);

    const camP = cameraPos || engine?.camera?.position || null;
    rainSys.update(
      step,
      camP,
      curRainIntensity,
      curCloudCover,
      indoorView || shelteredView,
      sampled.nightGlow,
      wSunset,
      sampled.stormLightning,
      curMistIntensity,
      curRainbowIntensity
    );

    if (conditions.petalScale <= .001 && curRainIntensity < .02 && curMistIntensity < .02) {
      rainSys.motesMesh.visible = false;
    }
    return sampled;
  }

  function onDiscreteTodChange(fn) {
    if (typeof fn === 'function') todListeners.add(fn);
    return () => todListeners.delete(fn);
  }

  function onWeatherChange(fn) {
    if (typeof fn === 'function') weatherListeners.add(fn);
    return () => weatherListeners.delete(fn);
  }

  function onThunder(fn) {
    if (typeof fn === 'function') thunderListeners.add(fn);
    return () => thunderListeners.delete(fn);
  }

  function dispose() {
    todListeners.clear();
    weatherListeners.clear();
    thunderListeners.clear();
    rainSys.dispose();
  }

  return {
    rainMesh: rainSys.mesh,
    getConditions: () => conditions,
    getWeatherRevision: () => remote ? lastRevision : null,
    sampleAtmosphere,
    update,
    getTimeHours,
    setTimeHours,
    getFormattedTime,
    getPhase,
    getPhaseLabel,
    getDiscreteTimeOfDay,
    setDiscreteTimeOfDay,
    setTimePaused,
    isTimePaused,
    setCycleDuration,
    getCycleDuration: () => cycleSec,
    isWeatherLocked: () => weatherLocked,
    isSnowEnabled: () => snowEnabled,
    setWeather,
    cycleWeather,
    getWeather,
    setIndoorView,
    setSheltered,
    syncFromServer,
    onDiscreteTodChange,
    onWeatherChange,
    onThunder,
    dispose,
  };
}
