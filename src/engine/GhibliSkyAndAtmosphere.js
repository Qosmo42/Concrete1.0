import { createPaletteSampler } from './AtmospherePalette.js';
import * as THREE from 'three';

/**
 * 纯正日式春日三渲二天空穹顶 × 1:1 柳州马鞍山蓝调夜景天幕 (GhibliSkyAndAtmosphere)
 * - 晴昼天空采用明澈春日蓝（天顶 #4a9ce8 → 中天 #94cdf9 → 暖白地平线 #fff1e0）
 *   + 爽朗立体动漫大积云（亮白顶 #fffefb × 淡蓝中调 #e6f2ff × 靛蓝云底 #84aee0）
 * - 魔幻黄昏（皇家靛紫 #23236b → 绯红 #cf4c72 → 熔金 #ffaa4c）与 1:1 马鞍山实拍蓝调夜景（#0b1830 → #1c3254 → #464b5c）完整保留
 * - 仅 1 次 Draw Call (`GhibliSkyDome`)，自动同步白膜模式（'clay' 时隐藏，保持纯洁棚拍背景）
 */

export const SKY_TIME_OF_DAY_PRESETS = Object.freeze({
  day: Object.freeze({
    id: 'day',
    label: '明澈春日晴空',
    sunDir: Object.freeze([-0.60, 0.56, 0.57]),
    zenithColor: 0x3b8ce4,
    midSkyColor: 0x7bc7fa,
    horizonColor: 0xbddcef,
    belowHorizonColor: 0xb6daf8,
    sunColor: 0xfffef6,
    sunGlowColor: 0xffeed8,
    horizonSunTint: 0xffecd4,
    cloudSunColor: 0xfffef8,
    cloudMidColor: 0xe4f1ff,
    cloudShadowColor: 0x7da4da,
    cloudSilverColor: 0xfff6e4,
    cloudCoverage: 0.56,
    cloudOpacity: 0.95,
    cloudDensityScale: 1.16,
    cloudCrispness: 0.68,
    cirrusColor: 0xf8fbff,
    cirrusOpacity: 0.30,
    mieStrength: 1.02,
    sunDiscSize: 0.9980,
    sunDiscIntensity: 1.65,
    starIntensity: 0.0,
    cityGlowIntensity: 0.0,
    cityGlowColor: 0xffc896,
  }),
  sunset: Object.freeze({
    id: 'sunset',
    label: '魔幻黄昏',
    sunDir: Object.freeze([-0.86, 0.20, 0.47]),
    zenithColor: 0x394b98,
    midSkyColor: 0xe68fa8,
    horizonColor: 0xffc88a,
    belowHorizonColor: 0x8e6b82,
    sunColor: 0xfff0c8,
    sunGlowColor: 0xffa678,
    horizonSunTint: 0xffd29e,
    cloudSunColor: 0xffd996,
    cloudMidColor: 0xf48b92,
    cloudShadowColor: 0x6f5b9e,
    cloudSilverColor: 0xffd288,
    cloudCoverage: 0.54,
    cloudOpacity: 0.94,
    cloudDensityScale: 1.12,
    cloudCrispness: 0.66,
    cirrusColor: 0xffd0be,
    cirrusOpacity: 0.36,
    mieStrength: 1.45,
    sunDiscSize: 0.9954,
    sunDiscIntensity: 2.05,
    starIntensity: 0.18,
    cityGlowIntensity: 0.14,
    cityGlowColor: 0xffa878,
  }),
  night: Object.freeze({
    id: 'night',
    label: '柳州蓝调夜景',
    sunDir: Object.freeze([0.42, 0.58, -0.70]),
    zenithColor: 0x0b1634,
    midSkyColor: 0x1a2e58,
    horizonColor: 0x3b4466,
    belowHorizonColor: 0x121c34,
    sunColor: 0xeef4ff,
    sunGlowColor: 0x6288cc,
    horizonSunTint: 0x464e6c,
    cloudSunColor: 0x485c82,
    cloudMidColor: 0x2b3e60,
    cloudShadowColor: 0x172542,
    cloudSilverColor: 0x8aa8d8,
    cloudCoverage: 0.40,
    cloudOpacity: 0.38,
    cloudDensityScale: 0.86,
    cloudCrispness: 0.26,
    cirrusColor: 0x3f547c,
    cirrusOpacity: 0.18,
    mieStrength: 0.40,
    sunDiscSize: 0.9985,
    sunDiscIntensity: 1.35,
    starIntensity: 2.3,
    cityGlowIntensity: 0.44,
    cityGlowColor: 0xd4a47a,
  }),
});

const DEFAULT_DAY_SUN_DIR = new THREE.Vector3(...SKY_TIME_OF_DAY_PRESETS.day.sunDir).normalize();

const SKY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vSkyDir;

  void main() {
    vSkyDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uZenithColor;
  uniform vec3 uMidSkyColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uBelowHorizonColor;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uSunGlowColor;
  uniform vec3 uHorizonSunTint;
  uniform vec3 uCloudSunColor;
  uniform vec3 uCloudMidColor;
  uniform vec3 uCloudShadowColor;
  uniform vec3 uCloudSilverColor;
  uniform float uCloudCoverage;
  uniform float uCloudOpacity;
  uniform float uCloudDensityScale;
  uniform float uCloudCrispness;
  uniform vec3 uCirrusColor;
  uniform float uCirrusOpacity;
  uniform float uMieStrength;
  uniform float uSunDiscSize;
  uniform float uSunDiscIntensity;
  uniform float uDiscVisibility;
  uniform float uStarIntensity;
  uniform float uCityGlowIntensity;
  uniform vec3 uCityGlowColor;
  uniform float uCloudCover;
  uniform float uRainIntensity;
  uniform float uStormLightning;
  uniform float uNightGlow;
  uniform float uMistIntensity;
  uniform float uRainbowIntensity;
  uniform float uOtherworldMix;
  uniform float uTime;
  uniform float uInReflectionPass;
  uniform float uLowQuality;

  varying vec3 vSkyDir;

  float hash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 34.5);
    return fract(p.x * p.y);
  }

  vec2 hash22(vec2 p) {
    float n = sin(dot(p, vec2(41.0, 289.0)));
    return fract(vec2(262144.0, 32768.0) * n);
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

  const mat2 ROT_OCT = mat2(0.80, -0.60, 0.60, 0.80);

  float animeCumulusFbm(vec2 p) {
    float v = 0.0;
    float amp = 0.52;
    #ifdef LZ_LOW_QUALITY
    for (int i = 0; i < 3; i++) {
    #else
    for (int i = 0; i < 5; i++) {
    #endif
      float n = valueNoise(p);
      float rounded = smoothstep(0.14, 0.88, n);
      v += amp * mix(n, rounded, 0.38);
      p = ROT_OCT * p * 2.04 + vec2(17.3, 9.1);
      amp *= 0.49;
    }
    return v;
  }

  float cirrusFbm(vec2 p) {
    float v = 0.0;
    float amp = 0.54;
    #ifdef LZ_LOW_QUALITY
    for (int i = 0; i < 2; i++) {
    #else
    for (int i = 0; i < 4; i++) {
    #endif
      v += amp * valueNoise(p);
      p = ROT_OCT * p * 2.06 + vec2(11.7, 6.3);
      amp *= 0.48;
    }
    return v;
  }

  float phaseHG(float cosTheta, float g) {
    float g2 = g * g;
    float denom = max(1.0 + g2 - 2.0 * g * cosTheta, 0.04);
    return (1.0 - g2) / (4.0 * 3.14159265 * pow(denom, 1.5));
  }

  float sampleAnimeCumulus(vec2 uv) {
    #ifdef LZ_LOW_QUALITY
    vec2 warp = vec2(
      valueNoise(uv * 0.56 + vec2(3.1, 7.4)) - 0.5,
      valueNoise(uv * 0.56 + vec2(9.2, 2.7)) - 0.5
    ) * 0.72;
    vec2 bankUv = uv * vec2(0.86, 1.14) + warp * 0.55;
    float cluster = valueNoise(bankUv * 0.58 + vec2(1.7, 4.9));
    float fbm = animeCumulusFbm(bankUv * 1.38 + warp * 0.36);

    float raw = fbm * 0.68 + cluster * 0.32;
    float threshold = 1.02 - uCloudCoverage * 0.90;

    float edgeHalf = mix(0.15, 0.062, uCloudCrispness);
    float d = smoothstep(threshold - edgeHalf * 0.65, threshold + edgeHalf * 1.35, raw);
    return clamp(d, 0.0, 1.0) * uCloudDensityScale;
    #else
    vec2 warp = vec2(
      valueNoise(uv * 0.56 + vec2(3.1, 7.4)) - 0.5,
      valueNoise(uv * 0.56 + vec2(9.2, 2.7)) - 0.5
    ) * 0.72 + vec2(
      valueNoise(uv * 1.35 + vec2(5.7, 1.9)) - 0.5,
      valueNoise(uv * 1.35 + vec2(1.4, 8.6)) - 0.5
    ) * 0.24;
    vec2 bankUv = uv * vec2(0.86, 1.14) + warp * 0.55;
    float cluster = valueNoise(bankUv * 0.58 + vec2(1.7, 4.9));
    float fbm = animeCumulusFbm(bankUv * 1.38 + warp * 0.36);
    float billowTop = smoothstep(0.24, 0.86, valueNoise(bankUv * 2.45 - warp * 0.28 + vec2(6.3, 2.1)));

    float raw = fbm * 0.58 + cluster * 0.28 + billowTop * 0.14;
    float threshold = 1.02 - uCloudCoverage * 0.90;

    float edgeHalf = mix(0.15, 0.062, uCloudCrispness);
    float d = smoothstep(threshold - edgeHalf * 0.65, threshold + edgeHalf * 1.35, raw);
    float wisp = valueNoise(bankUv * 3.8 + warp * 0.7);
    d = clamp(d - (1.0 - wisp) * 0.14 * (1.0 - d * 0.85), 0.0, 1.0);
    return d * uCloudDensityScale;
    #endif
  }

  vec3 computeNightStars(vec3 dir, float sunCos, float ow) {
    float effStar = max(uStarIntensity, ow * 2.55) * (1.0 + ow * 0.25);
    if (effStar <= 0.005 || dir.y <= 0.04) return vec3(0.0);

    vec2 projUv = dir.xz / (dir.y + 0.34);
    float elevMask = smoothstep(0.05, 0.34, dir.y);
    float moonGlare = 1.0 - smoothstep(0.88, 0.992, sunCos) * (0.85 * (1.0 - ow * 0.65));
    vec3 starSum = vec3(0.0);

    vec2 g1 = projUv * 96.0;
    vec2 id1 = floor(g1);
    vec2 gv1 = fract(g1) - 0.5;
    vec2 rnd1 = hash22(id1);
    float pick1 = hash21(id1 + vec2(17.3, 41.9));
    float thresh1 = mix(0.970, 0.954, ow);
    if (pick1 > thresh1) {
      vec2 offset1 = (rnd1 - 0.5) * 0.66;
      float d1 = length(gv1 - offset1);
      float core1 = smoothstep(0.105, 0.012, d1);
      float twinkle1 = 0.72 + 0.28 * sin(uTime * (1.4 + rnd1.x * 2.6) + rnd1.y * 62.83);
      float mag1 = smoothstep(thresh1, 0.998, pick1);
      vec3 tint1 = mix(vec3(0.76, 0.92, 1.0), vec3(1.0, 0.94, 0.84), rnd1.x);
      starSum += tint1 * core1 * twinkle1 * (0.34 + 0.64 * mag1);
    }

    vec2 g2 = projUv * 172.0 + vec2(37.2, 19.8);
    vec2 id2 = floor(g2);
    vec2 gv2 = fract(g2) - 0.5;
    vec2 rnd2 = hash22(id2);
    float pick2 = hash21(id2 + vec2(9.1, 53.7));
    float thresh2 = mix(0.966, 0.946, ow);
    if (pick2 > thresh2) {
      vec2 offset2 = (rnd2 - 0.5) * 0.62;
      float d2 = length(gv2 - offset2);
      float core2 = smoothstep(0.085, 0.010, d2);
      float twinkle2 = 0.76 + 0.24 * sin(uTime * (1.0 + rnd2.y * 2.2) + rnd2.x * 51.4);
      starSum += vec3(0.84, 0.91, 1.0) * core2 * twinkle2 * (0.36 + ow * 0.14);
    }

    vec3 result = starSum * elevMask * moonGlare * effStar;

    // 午夜里世界专属：动漫星芒 4 向十字星与淡紫青银河星尘带
    if (ow > 0.004) {
      vec2 g3 = projUv * 44.0 + vec2(11.4, 29.7);
      vec2 id3 = floor(g3);
      vec2 gv3 = fract(g3) - 0.5;
      vec2 rnd3 = hash22(id3 + vec2(7.1, 3.9));
      float pick3 = hash21(id3 + vec2(61.3, 13.7));
      if (pick3 > 0.958) {
        vec2 dp = gv3 - (rnd3 - 0.5) * 0.58;
        float dist3 = length(dp);
        float dotCore = smoothstep(0.072, 0.008, dist3);
        float crossH = exp(-abs(dp.y) * 44.0) * exp(-abs(dp.x) * 8.5);
        float crossV = exp(-abs(dp.x) * 44.0) * exp(-abs(dp.y) * 8.5);
        float sparkle = dotCore * 1.15 + (crossH + crossV) * 0.58;
        float tw3 = 0.62 + 0.38 * sin(uTime * (1.8 + rnd3.x * 2.5) + rnd3.y * 48.0);
        vec3 heroTint = rnd3.y < 0.34
          ? vec3(0.62, 0.98, 1.0)
          : (rnd3.y < 0.68 ? vec3(0.92, 0.80, 1.0) : vec3(1.0, 0.92, 0.76));
        result += heroTint * sparkle * tw3 * elevMask * ow * 0.92;
      }

      // 细腻斜向银河星尘带（对角横贯天幕，基于球面连续切平面投影，零 360° 接缝）
      vec3 mwAxis = normalize(vec3(0.56, 0.42, -0.71));
      float mwCoord = dot(dir, mwAxis);
      float mwBand = exp(-mwCoord * mwCoord * 19.0) * smoothstep(0.05, 0.26, dir.y);
      if (mwBand > 0.005) {
        vec3 mwU = normalize(cross(mwAxis, vec3(0.0, 1.0, 0.0)));
        vec3 mwV = cross(mwAxis, mwU);
        vec2 mwUv = vec2(dot(dir, mwU) * 4.2, dot(dir, mwV) * 4.2);
        float dust1 = cirrusFbm(mwUv * 1.4 + vec2(2.1, 4.7));
        float dust2 = valueNoise(mwUv * 4.2 - vec2(1.3, 6.2));
        float rift = smoothstep(0.32, 0.74, dust1) * (0.55 + 0.45 * dust2);
        vec3 mwCol = mix(vec3(0.04, 0.11, 0.28), vec3(0.20, 0.14, 0.40), dust2);
        result += mwCol * mwBand * rift * ow * 0.48;
      }
    }

    return result;
  }

  vec3 sampleAuroraCurtain(vec2 uDir, float az, float h, float baseElev, float spanH, float waveInt, float speed, float seed, vec3 rayIntK) {
    float t = uTime;
    // 全 360° 严格周期连续正弦缎带弧线（waveInt 与 +1/+2 均为整数谐波，-π/+π 处零跳变）
    float arc = baseElev
      + sin(az * waveInt + seed + t * speed) * 0.068
      + sin(az * (waveInt + 1.0) - seed * 1.37 - t * speed * 0.68) * 0.042
      + cos(az * 2.0 + seed * 0.6 + t * speed * 0.42) * 0.028;

    float v = (h - arc) / spanH;
    if (v < -0.05 || v > 1.08) return vec3(0.0);

    // 锐利发光底缘 + 向上飘逸柔和指数衰减
    float bottomEdge = smoothstep(-0.04, 0.055, v);
    float verticalBody = exp(-max(v, 0.0) * 2.75) * (1.0 - smoothstep(0.76, 1.06, v));
    float lowerFilament = exp(-abs(v - 0.048) * 24.0);

    // 100% 360° 无缝单位圆旋转坐标供 valueNoise 采样（绝不向 valueNoise 传入不连续 atan 角度！）
    float driftA = t * speed * 0.45 + seed;
    float ca = cos(driftA);
    float sa = sin(driftA);
    vec2 rotU = vec2(uDir.x * ca - uDir.y * sa, uDir.x * sa + uDir.y * ca);
    float waveJitter = valueNoise(rotU * 2.6 + vec2(seed * 1.7, t * 0.08)) * 3.4;

    // 清晰竖向极光褶皱光柱：全部采用严格整数方位角谐波 rayIntK (11/23/39 等)，满球零竖缝
    float foldMod = sin(az * 2.0 + seed + t * speed * 1.25) * 1.15;
    float ray1 = 0.5 + 0.5 * sin(az * rayIntK.x + foldMod + waveJitter - t * speed * 2.4 + v * 0.55);
    float ray2 = 0.5 + 0.5 * sin(az * rayIntK.y - t * 0.48 + waveJitter * 0.65 - v * 0.85);
    float ray3 = 0.5 + 0.5 * sin(az * rayIntK.z + t * 0.32 + seed);
    float crispRays = pow(ray1, 2.0) * 0.62 + pow(ray2, 2.8) * 0.36 + pow(ray3, 3.6) * 0.18;

    // 宏观缎带明暗呼吸起伏（同样基于连续单位圆坐标 rotU，零接缝）
    float macroBreath = smoothstep(0.16, 0.86, valueNoise(rotU * 1.85 + vec2(seed * 2.3, v * 0.35)));
    float curtainDensity = bottomEdge * verticalBody * (0.26 + 0.96 * crispRays) * (0.42 + 0.72 * macroBreath);

    // 新海诚 × 大鱼海棠三段色带：翡翠青底缘 (#32f5cc → #44d9ff) → 梦幻薰衣草紫 (#9b72ff) → 柳州紫荆粉 (#ee6cc2)
    vec3 colEmerald = vec3(0.04, 0.92, 0.64);
    vec3 colAqua    = vec3(0.08, 0.72, 1.00);
    vec3 colViolet  = vec3(0.36, 0.19, 1.00);
    vec3 colRose    = vec3(0.88, 0.18, 0.58);

    float lowMix = smoothstep(0.0, 0.24, v);
    float midMix = smoothstep(0.18, 0.54, v);
    float topMix = smoothstep(0.48, 0.88, v);
    vec3 gradCol = mix(colEmerald, colAqua, lowMix);
    gradCol = mix(gradCol, colViolet, midMix);
    gradCol = mix(gradCol, colRose, topMix);

    // 底部极光边缘叠加柔亮青白微光（适度 HDR 能量触发梦幻 Bloom 而不刺眼泛白）
    vec3 rimGlow = mix(colEmerald, vec3(0.55, 1.0, 0.94), 0.42) * lowerFilament * (0.38 + 0.72 * crispRays) * (0.50 + 0.50 * macroBreath);
    return gradCol * curtainDensity * 0.82 + rimGlow * 0.65;
  }

  vec3 rainbowSpectrum(float t) {
    // 顺滑新海诚水彩彩虹光谱：t=0 靛紫 -> 青 -> 翠绿 -> 暖金 -> 琥珀 -> t=1 绯红
    float x = clamp(t, 0.0, 1.0);
    vec3 c0 = vec3(0.42, 0.32, 0.94); // indigo-violet
    vec3 c1 = vec3(0.20, 0.72, 0.98); // cyan
    vec3 c2 = vec3(0.32, 0.86, 0.54); // emerald
    vec3 c3 = vec3(0.98, 0.88, 0.32); // gold
    vec3 c4 = vec3(0.98, 0.58, 0.24); // amber
    vec3 c5 = vec3(0.94, 0.28, 0.36); // crimson
    vec3 col = mix(c0, c1, smoothstep(0.00, 0.22, x));
    col = mix(col, c2, smoothstep(0.18, 0.42, x));
    col = mix(col, c3, smoothstep(0.38, 0.62, x));
    col = mix(col, c4, smoothstep(0.58, 0.80, x));
    col = mix(col, c5, smoothstep(0.76, 1.00, x));
    return col;
  }

  vec3 computeOtherworldAurora(vec3 dir, float ow) {
    if (ow <= 0.004 || dir.y <= 0.02) return vec3(0.0);
    float az = atan(dir.z, dir.x);
    vec2 uDir = normalize(dir.xz + vec2(1e-6));
    float h = dir.y;
    float horizonFade = smoothstep(0.02, 0.11, h) * (1.0 - smoothstep(0.84, 0.98, h));

    // 三层交错飘舞的动漫极光帘幕（移动端/自动降级/水面倒影 Pass 降为双层以省片元噪声，无需重编译 Shader）
    vec3 layer0 = sampleAuroraCurtain(uDir, az, h, 0.14, 0.34, 2.0, 0.13, 0.40, vec3(11.0, 23.0, 41.0));
    vec3 layer1 = sampleAuroraCurtain(uDir, az, h, 0.26, 0.36, 3.0, -0.10, 2.55, vec3(14.0, 29.0, 47.0));
    #ifdef LZ_LOW_QUALITY
    vec3 aurora = (layer0 * 1.12 + layer1 * 0.84) * horizonFade * ow;
    #else
    vec3 aurora;
    if (uLowQuality > 0.5 || uInReflectionPass > 0.5) {
      aurora = (layer0 * 1.12 + layer1 * 0.84) * horizonFade * ow;
    } else {
      vec3 layer2 = sampleAuroraCurtain(uDir, az, h, 0.40, 0.32, 2.0, 0.08, 4.70, vec3(9.0, 19.0, 35.0)) * vec3(0.85, 0.72, 1.08);
      aurora = (layer0 * 1.05 + layer1 * 0.78 + layer2 * 0.52) * horizonFade * ow;
    }
    #endif
    return aurora;
  }

  void main() {
    vec3 dir = normalize(vSkyDir);
    vec3 sunDir = normalize(uSunDir);
    float h = dir.y;
    float ow = clamp(uOtherworldMix, 0.0, 1.0);

    // 1. 明澈春日三渲二垂直天空渐变（午夜里世界平滑沉入深邃星海丝绒靛紫 #060c26 → #101c48 → #222050）
    vec3 effZenith = mix(uZenithColor, vec3(0.0022, 0.0052, 0.022), ow);
    vec3 effMidSky = mix(uMidSkyColor, vec3(0.0056, 0.0135, 0.066), ow);
    vec3 effHorizon = mix(uHorizonColor, vec3(0.0168, 0.0144, 0.080), ow);
    vec3 effBelow = mix(uBelowHorizonColor, vec3(0.0042, 0.0085, 0.032), ow);

    vec3 skyColor;
    if (h >= 0.0) {
      float lowBand = smoothstep(0.0, 0.25, h);
      float highBand = smoothstep(0.18, 0.84, pow(clamp(h, 0.0, 1.0), 0.65));
      skyColor = mix(effHorizon, effMidSky, lowBand);
      skyColor = mix(skyColor, effZenith, highBand);

      float airmassHaze = exp(-h * 8.6);
      skyColor = mix(skyColor, effHorizon, airmassHaze * 0.30);
    } else {
      float belowT = smoothstep(0.0, -0.28, h);
      skyColor = mix(effHorizon, effBelow, belowT);
    }

    // 2. 向阳方位角地平线霞光散射（里世界柔化日光霞斑，让极光成为主角）
    float sunCos = max(dot(dir, sunDir), 0.0);
    vec2 horizDir = normalize(dir.xz + vec2(1e-5));
    vec2 sunHoriz = normalize(sunDir.xz + vec2(1e-5));
    float azimAlign = max(dot(horizDir, sunHoriz), 0.0);
    float horizonBand = exp(-abs(h) * 5.8);
    float solarHorizonGlow = horizonBand * (0.14 + 0.52 * pow(azimAlign, 2.2)) * clamp(uMieStrength, 0.0, 1.6) * (1.0 - ow * 0.72);
    skyColor = mix(skyColor, uHorizonSunTint, clamp(solarHorizonGlow * 0.48, 0.0, 0.65));

    // 3. 蓝调夜景城市天际线暖灰蓝光晕
    if (uCityGlowIntensity > 0.005 || ow > 0.004) {
      float cityBand = exp(-max(h, 0.0) * 10.5) * smoothstep(-0.16, 0.03, h);
      float urbanWave = 0.86 + 0.14 * sin(atan(dir.z, dir.x) * 3.0 + 0.6);
      vec3 cityCol = mix(uCityGlowColor, vec3(0.32, 0.28, 0.56), ow * 0.55);
      float cityInt = max(uCityGlowIntensity, ow * 0.42);
      skyColor += cityCol * cityBand * urbanWave * cityInt * 0.24;
    }

    // 4. 太阳/月轮盘面与柔和空气光晕
    float aboveHorizonMask = smoothstep(-0.06, 0.03, h);
    float effMie = uMieStrength * (1.0 - ow * 0.62);
    float broadMie = pow(sunCos, 5.0) * 0.20 * effMie;
    float midMie = pow(sunCos, 28.0) * 0.34 * effMie;
    float tightCorona = pow(sunCos, 140.0) * 0.46 * effMie;
    skyColor += uSunGlowColor * (broadMie + midMie + tightCorona) * aboveHorizonMask;

    float disc = smoothstep(uSunDiscSize - 0.0014, uSunDiscSize + 0.0004, sunCos) * aboveHorizonMask;
    skyColor = mix(skyColor, uSunColor * uSunDiscIntensity, clamp(disc * uDiscVisibility * (1.0 - ow * 0.45), 0.0, 1.0));

    // 5. 高空春日飘逸卷云丝（里世界淡化以凸显星海极光）
    float effCirrusOpacity = uCirrusOpacity * (1.0 - ow * 0.72);
    if (h > 0.08 && effCirrusOpacity > 0.005) {
      vec2 cirrusUv = dir.xz / (h + 0.25) * 1.44 + vec2(uTime * 0.0032, -uTime * 0.0016);
      cirrusUv.x *= 0.48;
      float warp = valueNoise(cirrusUv * 0.80 + vec2(2.3, 5.1));
      float wisp = cirrusFbm(cirrusUv + vec2(warp * 0.44, -warp * 0.24));
      float wispMask = smoothstep(0.52, 0.82, wisp)
        * smoothstep(0.08, 0.24, h)
        * (1.0 - smoothstep(0.58, 0.92, h));
      vec3 litCirrus = mix(uCirrusColor, uSunColor, pow(sunCos, 3.0) * 0.42);
      skyColor = mix(skyColor, litCirrus, wispMask * effCirrusOpacity);
    }

    // 6. 璀璨星点 + 里世界 4 向星芒与银河星尘 + 三层动态动漫极光帘幕
    skyColor += computeNightStars(dir, sunCos, ow);
    skyColor += computeOtherworldAurora(dir, ow);

    // 7. 剧场级新海诚/天气之子立体动漫积云（修复日落紫洞轮廓环 + 多云银边云海 + 雨云深靛腹 + 雨夜城光泛红 + 云内远闪电；里世界保持 100% 透亮）
    float effCloudOpacity = uCloudOpacity * (1.0 - ow * 0.78);
    float weatherCloud = clamp(uCloudCover, 0.0, 1.0);
    float weatherRain = clamp(uRainIntensity, 0.0, 1.0);
    float weatherNight = clamp(uNightGlow, 0.0, 1.0);
    float stormDepth = smoothstep(0.06, 0.90, weatherRain);
    float cloudyDrama = smoothstep(0.22, 0.62, weatherCloud);
    vec2 uDir = normalize(dir.xz + vec2(1e-6));

    float cloudAlphaMask = 0.0;
    if (h > 0.012 && effCloudOpacity > 0.005) {
      float projDenom = h + 0.21;
      vec2 windDrift = vec2(uTime * (0.0078 + weatherRain * 0.0065), -uTime * (0.0035 + weatherRain * 0.0028));
      vec2 cloudUv = (dir.xz / projDenom) * 1.24 + windDrift;

      float density = sampleAnimeCumulus(cloudUv);
      // 晴昼地平线轻盈积云带，勾勒新海诚式远景天际云峰
      float horizonBank = smoothstep(0.02, 0.12, h) * (1.0 - smoothstep(0.14, 0.30, h)) * (1.0 - stormDepth * 0.65);
      if (horizonBank > 0.01) {
        float bankNoise = valueNoise(cloudUv * 0.92 + vec2(11.3, 4.7));
        density = max(density, smoothstep(0.46, 0.86, bankNoise) * horizonBank * 0.52 * uCloudDensityScale);
      }

      if (density > 0.004) {
        float occ1;
        float opticalDepth;
        if (uInReflectionPass > 0.5) {
          // 平面水反 Pass 跳过昂贵的 3 次云自阴影步进采样，省下 75% 反射天空片元开销
          occ1 = density * 0.72;
          opticalDepth = density * 0.62;
        } else {
          vec2 sunStep = normalize(sunDir.xz + vec2(1e-5)) * 0.14;
          occ1 = sampleAnimeCumulus(cloudUv + sunStep * 0.48);
          #ifdef LZ_LOW_QUALITY
          // 移动端仅保留 1 次向阳自阴影采样，砍掉 occ2/occ3 降 67% 云影噪声
          opticalDepth = occ1;
          #else
          float occ2 = sampleAnimeCumulus(cloudUv + sunStep * 1.22);
          float occ3 = sampleAnimeCumulus(cloudUv + sunStep * 2.15);
          opticalDepth = occ1 * 0.52 + occ2 * 0.31 + occ3 * 0.17;
          #endif
        }

        // 双重散射动漫云体光照：云冠与向阳厚体保持饱满亮核（熔金/樱红/象牙白），背阳云腹平滑沉入皇家紫/靛蓝，彻底杜绝“紫洞白环”反转
        float beer = exp(-opticalDepth * (1.38 + stormDepth * 0.45));
        float multiScatter = exp(-opticalDepth * 0.42) * (0.48 - stormDepth * 0.14);
        float powder = 1.0 - exp(-density * 2.3);
        float sunFacing = clamp((density - occ1) * 0.55, -0.22, 0.42);
        float billowCrown = smoothstep(0.22, 0.88, density) * (0.28 - stormDepth * 0.10);

        // 多云与雨天叠加中尺度翻涌云腹起伏，避免厚云变成单色灰墙
        float stormRelief = valueNoise(cloudUv * 2.15 - windDrift * 0.45 + vec2(4.2, 8.7));
        float reliefBias = (stormRelief - 0.46) * (0.26 * cloudyDrama + 0.20 * stormDepth);

        float rawLit = clamp(
          beer * (0.58 + 0.34 * powder) + multiScatter * 0.52 + billowCrown + sunFacing * 0.36 + reliefBias,
          0.0,
          1.0
        );

        // 云隙处（密度略薄的边缘与高光裂隙）在多云/雨天呈现出戏剧性银边透光感
        float breakRim = (1.0 - smoothstep(0.28, 0.92, density)) * smoothstep(0.03, 0.24, density);
        rawLit = clamp(rawLit + breakRim * (0.14 * cloudyDrama + 0.16 * stormDepth) * (1.0 - weatherNight * 0.55), 0.0, 1.0);

        float smoothLit = smoothstep(0.08, 0.88, rawLit);
        float animeBand1 = smoothstep(0.18, 0.44, rawLit);
        float animeBand2 = smoothstep(0.50, 0.78, rawLit);
        float midMix = mix(smoothstep(0.08, 0.58, smoothLit), animeBand1, uCloudCrispness * 0.58);
        float topMix = mix(smoothstep(0.36, 0.90, smoothLit), animeBand2, uCloudCrispness * 0.58);

        vec3 baseBody = mix(uCloudShadowColor, uCloudMidColor, midMix);
        vec3 cloudCol = mix(baseBody, uCloudSunColor, topMix);

        // 克制的新海诚式前向散射金/银边高光（严格压制在薄云透光缘，不盖过实心云核）
        float hg = phaseHG(sunCos, 0.62);
        float thinEdge = breakRim * (1.0 - topMix * 0.52);
        float silverBase = clamp((hg * 0.30 + pow(sunCos, 6.0) * 0.22) * (0.22 + 0.78 * thinEdge), 0.0, 0.38);
        float cloudySilverBoost = breakRim * cloudyDrama * (1.0 - stormDepth * 0.55) * (0.18 + 0.34 * pow(sunCos, 3.0)) * (1.0 - weatherNight * 0.65);
        cloudCol += uCloudSilverColor * (silverBase * clamp(effMie, 0.16, 0.96) * 0.46 + cloudySilverBoost * 0.42);

        // 雨夜低空云腹柔和承接柳州城市丝绒靛紫-玫瑰琥珀漫反射（偏低地平线，上空保持纯正深邃雨夜靛蓝；里世界关闭）
        float nightStormBounce = smoothstep(0.36, 0.88, weatherNight) * smoothstep(0.05, 0.75, weatherRain) * (1.0 - ow);
        if (nightStormBounce > 0.005) {
          float lowBellyMask = smoothstep(0.015, 0.085, h) * exp(-h * 3.8) * (1.0 - smoothstep(0.20, 0.38, h));
          float bellyWeight = (1.0 - topMix * 0.72) * smoothstep(0.10, 0.68, density);
          float urbanPatch = 0.65 + 0.35 * valueNoise(uDir * 3.8 + vec2(1.7, 4.2));
          float warmVar = valueNoise(uDir * 5.2 + vec2(8.1, 2.4));
          vec3 cityBounceCol = mix(vec3(0.42, 0.26, 0.46), vec3(0.74, 0.46, 0.34), 0.30 + 0.24 * warmVar);
          cloudCol += cityBounceCol * lowBellyMask * bellyWeight * urbanPatch * nightStormBounce * 0.32;
        }

        // 阵雨高空局域云内片状远闪电（仅点亮单一高空云团内部，绝不整屏爆闪）
        if (uStormLightning > 0.005 && ow < 0.95) {
          float boltEpoch = floor(uTime * 0.08 + 0.5);
          float boltAz = hash21(vec2(boltEpoch, 3.7)) * 6.2831853;
          float boltElev = 0.28 + hash21(vec2(boltEpoch, 9.1)) * 0.24;
          vec3 boltCenter = normalize(vec3(cos(boltAz) * cos(boltElev), sin(boltElev), sin(boltAz) * cos(boltElev)));
          float boltAlign = max(dot(dir, boltCenter), 0.0);
          float boltPatch = pow(boltAlign, 18.0);
          float boltCore = pow(boltAlign, 72.0);
          float cloudConfinement = smoothstep(0.12, 0.62, density) * (0.48 + 0.52 * (1.0 - topMix * 0.42));
          cloudCol += vec3(0.42, 0.64, 1.0) * uStormLightning * 0.55 * (boltPatch * 0.85 + boltCore * 0.65) * cloudConfinement * (1.0 - ow);
        }

        float horizonBlend = smoothstep(0.015, 0.16, h);
        cloudCol = mix(effHorizon, cloudCol, mix(0.34, 1.0, horizonBlend));

        float alpha = clamp(density * 1.18, 0.0, 1.0) * horizonBlend * effCloudOpacity;
        cloudAlphaMask = alpha;
        skyColor = mix(skyColor, cloudCol, alpha);
      }
    }

    // 8. 多云体积丁达尔云隙光柱（耶稣光，自太阳方位角穿云斜射，晴天与纯黑夜自动收敛，里世界关闭）
    float tyndallWeight = smoothstep(0.24, 0.56, weatherCloud)
      * (1.0 - smoothstep(0.15, 0.80, weatherRain))
      * (1.0 - smoothstep(0.55, 0.92, weatherNight))
      * (1.0 - ow);
    if (tyndallWeight > 0.005 && h > -0.02 && h < 0.70) {
      vec2 sunRight = vec2(-sunHoriz.y, sunHoriz.x);
      float azFront = dot(horizDir, sunHoriz);
      float azSide = dot(horizDir, sunRight);
      float frontMask = smoothstep(0.12, 0.82, azFront);
      if (frontMask > 0.005) {
        float rayAngle = atan(azSide, max(sunDir.y - h + 0.24, 0.08));
        float r1 = smoothstep(0.18, 0.86, 0.5 + 0.5 * sin(rayAngle * 14.0 + uTime * 0.055));
        float r2 = smoothstep(0.24, 0.88, 0.5 + 0.5 * sin(rayAngle * 23.0 - uTime * 0.042 + 1.7));
        float r3 = smoothstep(0.30, 0.88, valueNoise(vec2(rayAngle * 5.2 + uTime * 0.022, 1.4)));
        float shafts = (r1 * 0.46 + r2 * 0.30 + r3 * 0.40) * frontMask;
        float shaftVert = smoothstep(-0.02, 0.09, h) * (1.0 - smoothstep(0.28, 0.68, h));
        float belowCloudBias = mix(1.0, 0.52, smoothstep(0.22, 0.52, h) * cloudAlphaMask);
        vec3 shaftCol = mix(vec3(0.92, 0.96, 1.0), uSunGlowColor, 0.44);
        skyColor += shaftCol * shafts * shaftVert * belowCloudBias * tyndallWeight * 0.26;
      }
    }

    // 9. 雨天远景山川/柳江斜飘雨幕帘（h ∈ [-0.02, 0.25]，全 360° 连续单位圆无缝采样，里世界关闭）
    float rainCurtainWeight = smoothstep(0.08, 0.85, weatherRain) * (1.0 - ow);
    if (rainCurtainWeight > 0.005 && h > -0.02 && h < 0.25) {
      float windShear = h * (0.42 + weatherRain * 0.36);
      float angDrift = uTime * 0.018;
      float cs = cos(angDrift);
      float sn = sin(angDrift);
      vec2 rotU = vec2(uDir.x * cs - uDir.y * sn, uDir.x * sn + uDir.y * cs);
      float wsC = cos(windShear);
      float wsS = sin(windShear);
      vec2 shearU = vec2(rotU.x * wsC - rotU.y * wsS, rotU.x * wsS + rotU.y * wsC);

      float broadSheet = smoothstep(0.22, 0.82, valueNoise(shearU * 5.5 + vec2(2.3, h * 1.8 + uTime * 0.12)));
      float fineStreaks = smoothstep(0.30, 0.86, valueNoise(shearU * 19.0 + vec2(h * 2.6, uTime * 0.34)));
      float curtainVert = smoothstep(-0.02, 0.045, h) * (1.0 - smoothstep(0.11, 0.25, h));
      float curtainMask = curtainVert * (0.34 + 0.66 * broadSheet) * (0.54 + 0.46 * fineStreaks);

      vec3 dayCurtainCol = mix(effHorizon, vec3(0.46, 0.59, 0.72), 0.52);
      vec3 nightCurtainCol = vec3(0.06, 0.11, 0.22);
      vec3 curtainCol = mix(dayCurtainCol, nightCurtainCol, weatherNight);
      float curtainAlpha = clamp(curtainMask * rainCurtainWeight * (0.36 + 0.16 * weatherRain), 0.0, 0.52);
      skyColor = mix(skyColor, curtainCol, curtainAlpha);
    }

    // 10. 柳江喀斯特晨雾（morning_mist：h ∈ [-0.04, 0.24] 翡翠玉白/玫瑰金水平飘逸雾带 + 朦胧日光晕；里世界关闭）
    float mistW = clamp(uMistIntensity, 0.0, 1.0) * (1.0 - ow);
    if (mistW > 0.005) {
      if (h > -0.04 && h < 0.28) {
        float mAng = uTime * 0.012;
        float mC = cos(mAng);
        float mS = sin(mAng);
        vec2 mRotU = vec2(uDir.x * mC - uDir.y * mS, uDir.x * mS + uDir.y * mC);
        float ribbon1 = smoothstep(0.18, 0.84, valueNoise(mRotU * 4.2 + vec2(h * 18.0, uTime * 0.028)));
        float ribbon2 = smoothstep(0.24, 0.86, valueNoise(mRotU * 8.5 + vec2(-h * 26.0 + 3.7, uTime * 0.020)));
        float strata = 0.56 + 0.28 * ribbon1 + 0.16 * ribbon2;
        float mistBank = smoothstep(-0.04, 0.025, h) * (1.0 - smoothstep(0.055, 0.24, h));
        float lowVeil = exp(-max(h, 0.0) * 11.5) * smoothstep(-0.04, 0.01, h);

        vec3 colJadeMist = mix(vec3(0.76, 0.88, 0.86), vec3(0.11, 0.18, 0.32), weatherNight);
        vec3 colWarmPearl = mix(vec3(0.98, 0.91, 0.84), vec3(0.22, 0.30, 0.48), weatherNight);
        vec3 mistCol = mix(colJadeMist, colWarmPearl, azimAlign * 0.55);

        float mistAlpha = clamp((mistBank * 0.62 * strata + lowVeil * 0.38) * mistW, 0.0, 0.82);
        skyColor = mix(skyColor, mistCol, mistAlpha);
      }

      // 雾中柔和光晕日轮/月晕
      float mistHalo = (pow(sunCos, 6.0) * 0.22 + pow(sunCos, 24.0) * 0.34 + pow(sunCos, 96.0) * 0.28)
        * smoothstep(-0.04, 0.06, h) * mistW;
      vec3 haloCol = mix(vec3(1.0, 0.94, 0.84), vec3(0.55, 0.72, 0.96), weatherNight);
      skyColor += haloCol * mistHalo * (1.0 - weatherNight * 0.52);
    }

    // 11. 天气之子雨后通透双彩虹拱（rainbow：背阳方位 42° 主虹 + 51° 反转副虹 + 亚历山大暗带，自动倒映百里柳江；里世界关闭）
    float rbW = clamp(uRainbowIntensity, 0.0, 1.0) * (1.0 - ow);
    if (rbW > 0.005 && h > 0.01) {
      // 保持精确背阳方位角，同时温和钳制背阳俯角确保正午/下午也能凌空拱跨柳江天幕
      vec2 antiHoriz = normalize(-sunDir.xz + vec2(1e-5));
      float antiElev = clamp(-sunDir.y, -0.34, 0.06);
      float cosAnti = sqrt(max(0.001, 1.0 - antiElev * antiElev));
      vec3 antiDir = normalize(vec3(antiHoriz.x * cosAnti, antiElev, antiHoriz.y * cosAnti));

      float antiCos = dot(dir, antiDir);
      float angle = acos(clamp(antiCos, -1.0, 1.0));

      float rbHorizonFade = smoothstep(0.015, 0.08, h);
      float cloudVeil = 1.0 - cloudAlphaMask * 0.54;
      float nightBowScale = mix(1.0, 0.36, weatherNight);
      float rbMask = rbW * rbHorizonFade * cloudVeil * nightBowScale;

      // 亚历山大暗带：主虹(0.733 rad / 42°)与副虹(0.890 rad / 51°)之间轻微压暗 -5%
      float alexBand = smoothstep(0.758, 0.790, angle) * (1.0 - smoothstep(0.835, 0.868, angle));
      skyColor *= 1.0 - alexBand * 0.05 * rbMask;

      // 主虹：中心 0.733 rad (42°)，半宽 ~0.042 rad，内紫外红，峰值半透 0.42
      float pT = (angle - 0.691) / 0.084;
      float pIn = step(0.0, pT) * step(pT, 1.0);
      float pEnv = pow(max(sin(clamp(pT, 0.0, 1.0) * 3.14159265), 0.0), 1.35) * pIn;
      vec3 pCol = rainbowSpectrum(pT);
      pCol = mix(pCol, vec3(0.76, 0.86, 1.0), weatherNight * 0.62);

      // 副虹：中心 0.890 rad (51°)，半宽 ~0.052 rad，光谱反转（内红外紫），峰值半透 0.15
      float sT = 1.0 - (angle - 0.838) / 0.104;
      float sIn = step(0.0, sT) * step(sT, 1.0);
      float sEnv = pow(max(sin(clamp(sT, 0.0, 1.0) * 3.14159265), 0.0), 1.45) * sIn;
      vec3 sCol = rainbowSpectrum(sT);
      sCol = mix(sCol, vec3(0.72, 0.84, 1.0), weatherNight * 0.68);

      float pAlpha = clamp(pEnv * 0.42 * rbMask, 0.0, 0.44);
      float sAlpha = clamp(sEnv * 0.15 * rbMask, 0.0, 0.18);
      skyColor = mix(skyColor, max(skyColor, pCol * 1.12), pAlpha * 0.65) + pCol * pAlpha * 0.42;
      skyColor = mix(skyColor, max(skyColor, sCol * 1.08), sAlpha * 0.55) + sCol * sAlpha * 0.38;
    }

    // 两重喀斯特山线。在天空的窄小仰角带内取样，天空及江面倒影共用方位。
    // 远层起伏平缓，近层石峰顶部有凹口、山脚没入河谷雾。随拍摄高度下移，沙盘俯视时隐去。
    float altitude = max(0.,cameraPosition.y);
    float ridgeY = h + altitude * .000127;
    if (ridgeY > -.115 && ridgeY < .139 && ow < .998 && altitude < 885.) {
      vec2 az = normalize(dir.xz);
      float columns = valueNoise(az*18.7 + vec2(12.,4.));
      float layers = valueNoise(az*8.7 - vec2(8.,16.));
      float peaks = valueNoise(az*41.3);
      float farCrest = .022 + layers*.058 + peaks*.013;
      float nearCrest = .002 + columns*.039 + smoothstep(.24,.77,peaks)*.019;
      if (uLowQuality < .5) {
        float rock = valueNoise(az*109. + vec2(28.,11.)) - .5;
        farCrest += rock*.006;
        nearCrest += rock*.009;
      }
      float farHill = 1. - smoothstep(farCrest-.0023,farCrest+.0033,ridgeY);
      float nearHill = 1. - smoothstep(nearCrest-.0014,nearCrest+.0022,ridgeY);
      float evening = smoothstep(.09,.33,uNightGlow) * (1.-smoothstep(.55,.90,uNightGlow));
      vec3 mineral = mix(vec3(.28,.51,.764),vec3(.574,.338,.62),evening);
      vec3 mountain = effHorizon * mineral;
      mountain = mix(mountain, vec3(.008,.016,.044),smoothstep(.53,.96,uNightGlow));
      float veil = smoothstep(-.041,.033,ridgeY) * (1.-smoothstep(245.,885.,altitude));
      veil *= (1.-ow)*(1.-clamp(uMistIntensity+uRainIntensity*.78,0.,1.));
      skyColor = mix(skyColor, mountain, (.314*farHill + .254*nearHill)*veil);
    }
    gl_FragColor = vec4(skyColor, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function countGeometryNaNs(geometry) {
  const pos = geometry && geometry.attributes && geometry.attributes.position;
  if (!pos) return 0;
  let nans = 0;
  const arr = pos.array;
  for (let i = 0; i < arr.length; i++) {
    if (!Number.isFinite(arr[i])) nans++;
  }
  return nans;
}

function countGeometryTriangles(geometry) {
  if (!geometry) return 0;
  if (geometry.index) return Math.floor(geometry.index.count / 3);
  const pos = geometry.attributes && geometry.attributes.position;
  return pos ? Math.floor(pos.count / 3) : 0;
}

function assignNormalizedVec3(target, src) {
  if (!src) return false;
  if (Array.isArray(src) && src.length >= 3) {
    if (Number.isFinite(src[0]) && Number.isFinite(src[1]) && Number.isFinite(src[2])) {
      target.set(src[0], src[1], src[2]).normalize();
      return true;
    }
    return false;
  }
  if (typeof src === 'object' && Number.isFinite(src.x) && Number.isFinite(src.y) && Number.isFinite(src.z)) {
    target.set(src.x, src.y, src.z).normalize();
    return true;
  }
  return false;
}

/**
 * 创建纯正日式春日三渲二天空穹顶 × 柳州蓝调夜景独立图层（支持 day / sunset / night 三时段）
 * @param {import('./ClayToonMaterials.js').ClayToonMaterialLibrary} [materialLib]
 * @returns {THREE.Group}
 */
export function createGhibliSkyLayer(materialLib) {
  const group = new THREE.Group();
  group.name = 'GhibliSkyAndAtmosphere';

  let currentTimeOfDay = 'day';
  const initPreset = SKY_TIME_OF_DAY_PRESETS.day;

  const skyGeo = new THREE.SphereGeometry(13500, 48, 32);
  const skyUniforms = {
    uZenithColor: { value: new THREE.Color(initPreset.zenithColor) },
    uMidSkyColor: { value: new THREE.Color(initPreset.midSkyColor) },
    uHorizonColor: { value: new THREE.Color(initPreset.horizonColor) },
    uBelowHorizonColor: { value: new THREE.Color(initPreset.belowHorizonColor) },
    uSunDir: { value: DEFAULT_DAY_SUN_DIR.clone() },
    uSunColor: { value: new THREE.Color(initPreset.sunColor) },
    uSunGlowColor: { value: new THREE.Color(initPreset.sunGlowColor) },
    uHorizonSunTint: { value: new THREE.Color(initPreset.horizonSunTint) },
    uCloudSunColor: { value: new THREE.Color(initPreset.cloudSunColor) },
    uCloudMidColor: { value: new THREE.Color(initPreset.cloudMidColor) },
    uCloudShadowColor: { value: new THREE.Color(initPreset.cloudShadowColor) },
    uCloudSilverColor: { value: new THREE.Color(initPreset.cloudSilverColor) },
    uCloudCoverage: { value: initPreset.cloudCoverage },
    uCloudOpacity: { value: initPreset.cloudOpacity },
    uCloudDensityScale: { value: initPreset.cloudDensityScale },
    uCloudCrispness: { value: initPreset.cloudCrispness },
    uCirrusColor: { value: new THREE.Color(initPreset.cirrusColor) },
    uCirrusOpacity: { value: initPreset.cirrusOpacity },
    uMieStrength: { value: initPreset.mieStrength },
    uSunDiscSize: { value: initPreset.sunDiscSize },
    uSunDiscIntensity: { value: initPreset.sunDiscIntensity },
    uDiscVisibility: { value: 1 },
    uStarIntensity: { value: initPreset.starIntensity },
    uCityGlowIntensity: { value: initPreset.cityGlowIntensity },
    uCityGlowColor: { value: new THREE.Color(initPreset.cityGlowColor) },
    uCloudCover: { value: 0.08 },
    uRainIntensity: { value: 0.0 },
    uStormLightning: { value: 0.0 },
    uNightGlow: { value: 0.0 },
    uMistIntensity: { value: 0.0 },
    uRainbowIntensity: { value: 0.0 },
    uOtherworldMix: { value: 0 },
    uTime: { value: 0 },
    uInReflectionPass: { value: 0 },
    uLowQuality: { value: 0 },
  };

  let currentQualityTier =
    materialLib && materialLib.qualityTier === 'mobile'
      ? 'mobile'
      : materialLib && materialLib.qualityTier === 'balanced'
        ? 'balanced'
        : 'high';
  skyUniforms.uLowQuality.value = currentQualityTier === 'mobile' ? 1.0 : 0.0;

  const skyMat = new THREE.ShaderMaterial({
    vertexShader: SKY_VERTEX_SHADER,
    fragmentShader: SKY_FRAGMENT_SHADER,
    uniforms: skyUniforms,
    defines: currentQualityTier === 'mobile' ? { LZ_LOW_QUALITY: 1 } : {},
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });

  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  skyDome.name = 'GhibliSkyDome';
  skyDome.renderOrder = -10;
  skyDome.frustumCulled = false;
  skyDome.castShadow = false;
  skyDome.receiveShadow = false;
  skyDome.raycast = () => {};
  group.add(skyDome);

  const bindings = {};
  for (const property of Object.keys(initPreset)) {
    if (typeof initPreset[property] === 'number') {
      bindings['u' + property[0].toUpperCase() + property.slice(1)] = property;
    }
  }
  const samplePalette = createPaletteSampler(skyUniforms, SKY_TIME_OF_DAY_PRESETS, bindings);

  // 多层次剧场级天气天幕色板（彻底消除单色灰墙：多云银边云海 / 昼暮深靛青瓷风暴云 / 雨夜丝绒靛蓝天幕）
  const PAL = {
    cloudyDay: {
      zenith: new THREE.Color(0x3e6799),
      mid: new THREE.Color(0x6d95bd),
      horizon: new THREE.Color(0xbfd4e6),
      below: new THREE.Color(0x6f89a4),
      horizonSun: new THREE.Color(0xe8eef6),
      cloudSun: new THREE.Color(0xedf5ff),
      cloudMid: new THREE.Color(0x95b0cc),
      cloudShadow: new THREE.Color(0x496284),
      cloudSilver: new THREE.Color(0xf6fbff),
    },
    cloudySunset: {
      zenith: new THREE.Color(0x2e376d),
      mid: new THREE.Color(0x8a6188),
      horizon: new THREE.Color(0xe69c7e),
      below: new THREE.Color(0x5a4b68),
      horizonSun: new THREE.Color(0xf7b788),
      cloudSun: new THREE.Color(0xffdcb0),
      cloudMid: new THREE.Color(0xb5798e),
      cloudShadow: new THREE.Color(0x48416e),
      cloudSilver: new THREE.Color(0xffe1a6),
    },
    cloudyNight: {
      zenith: new THREE.Color(0x081228),
      mid: new THREE.Color(0x132344),
      horizon: new THREE.Color(0x243456),
      below: new THREE.Color(0x0b1428),
      horizonSun: new THREE.Color(0x2d3d60),
      cloudSun: new THREE.Color(0x486088),
      cloudMid: new THREE.Color(0x243658),
      cloudShadow: new THREE.Color(0x101b34),
      cloudSilver: new THREE.Color(0x7ea2d4),
    },
    rainDay: {
      zenith: new THREE.Color(0x23354f),
      mid: new THREE.Color(0x435c79),
      horizon: new THREE.Color(0x7792ac),
      below: new THREE.Color(0x3b4f68),
      horizonSun: new THREE.Color(0x98b2ca),
      cloudSun: new THREE.Color(0x9bb4cc),
      cloudMid: new THREE.Color(0x4c647e),
      cloudShadow: new THREE.Color(0x2c405c),
      cloudSilver: new THREE.Color(0xb8d0e4),
    },
    rainHeavyDay: {
      zenith: new THREE.Color(0x1a2940),
      mid: new THREE.Color(0x344a64),
      horizon: new THREE.Color(0x627b96),
      below: new THREE.Color(0x2e4057),
      horizonSun: new THREE.Color(0x829cb5),
      cloudSun: new THREE.Color(0x88a3bd),
      cloudMid: new THREE.Color(0x3f556e),
      cloudShadow: new THREE.Color(0x1e2f48),
      cloudSilver: new THREE.Color(0xa6c2db),
    },
    rainSunset: {
      zenith: new THREE.Color(0x1c2246),
      mid: new THREE.Color(0x3d3a62),
      horizon: new THREE.Color(0x6c5878),
      below: new THREE.Color(0x2a2844),
      horizonSun: new THREE.Color(0xc6887e),
      cloudSun: new THREE.Color(0xb896a4),
      cloudMid: new THREE.Color(0x544b72),
      cloudShadow: new THREE.Color(0x272546),
      cloudSilver: new THREE.Color(0xdfb2a2),
    },
    rainNight: {
      zenith: new THREE.Color(0x050b18),
      mid: new THREE.Color(0x0e1b33),
      horizon: new THREE.Color(0x1a2944),
      below: new THREE.Color(0x070f20),
      horizonSun: new THREE.Color(0x1e2e4a),
      cloudSun: new THREE.Color(0x294066),
      cloudMid: new THREE.Color(0x162542),
      cloudShadow: new THREE.Color(0x091326),
      cloudSilver: new THREE.Color(0x587cb0),
    },
  };
  const _tCloudy = new THREE.Color();
  const _tRain = new THREE.Color();
  const _tDayRain = new THREE.Color();
  const _tCityGlow = new THREE.Color(0xb47e90);
  const _tMistZenithDay = new THREE.Color(0x6ea8d6);
  const _tMistMidDay = new THREE.Color(0xb6d6e2);
  const _tMistHorizonDay = new THREE.Color(0xe9f2ee);
  const _tMistHorizonSunset = new THREE.Color(0xf4d5c6);
  const _tMistZenithNight = new THREE.Color(0x0d1a33);
  const _tMistMidNight = new THREE.Color(0x1a2d4e);
  const _tMistHorizonNight = new THREE.Color(0x283e60);
  const _tTmpSky = new THREE.Color();
  const blendWeatherColor = (uniformColor, key, dayW, sunsetW, nightW, cloudyMix, stormMix, heavyMix) => {
    const cd = PAL.cloudyDay[key];
    const cs = PAL.cloudySunset[key];
    const cn = PAL.cloudyNight[key];
    _tCloudy.setRGB(
      cd.r * dayW + cs.r * sunsetW + cn.r * nightW,
      cd.g * dayW + cs.g * sunsetW + cn.g * nightW,
      cd.b * dayW + cs.b * sunsetW + cn.b * nightW
    );

    _tDayRain.copy(PAL.rainDay[key]).lerp(PAL.rainHeavyDay[key], heavyMix);
    const rs = PAL.rainSunset[key];
    const rn = PAL.rainNight[key];
    _tRain.setRGB(
      _tDayRain.r * dayW + rs.r * sunsetW + rn.r * nightW,
      _tDayRain.g * dayW + rs.g * sunsetW + rn.g * nightW,
      _tDayRain.b * dayW + rs.b * sunsetW + rn.b * nightW
    );

    if (cloudyMix > 0.001) {
      uniformColor.lerp(_tCloudy, cloudyMix);
    }
    if (stormMix > 0.001) {
      uniformColor.lerp(_tRain, stormMix);
    }
  };

  group.userData.setAtmosphere = (atmo) => {
    samplePalette(atmo.palettePosition);
    assignNormalizedVec3(skyUniforms.uSunDir.value, atmo.sunDir);

    const cloudCover = THREE.MathUtils.clamp(Number(atmo.cloudCover) || 0, 0, 1);
    const rainIntensity = THREE.MathUtils.clamp(Number(atmo.rainIntensity) || 0, 0, 1);
    const stormLightning = THREE.MathUtils.clamp(Number(atmo.stormLightning) || 0, 0, 1);
    const nightGlow = THREE.MathUtils.clamp(Number(atmo.nightGlow) || 0, 0, 1);
    const mistIntensity = THREE.MathUtils.clamp(Number(atmo.mistIntensity) || 0, 0, 1);
    const rainbowIntensity = THREE.MathUtils.clamp(Number(atmo.rainbowIntensity) || 0, 0, 1);

    skyUniforms.uCloudCover.value = cloudCover;
    skyUniforms.uRainIntensity.value = rainIntensity;
    skyUniforms.uStormLightning.value = stormLightning;
    skyUniforms.uNightGlow.value = nightGlow;
    skyUniforms.uMistIntensity.value = mistIntensity;
    skyUniforms.uRainbowIntensity.value = rainbowIntensity;

    const smooth = THREE.MathUtils.smoothstep;
    const palPos = Number.isFinite(atmo.palettePosition) ? atmo.palettePosition : 0;
    const rawSunset = Math.max(0, 1 - Math.abs(palPos - 1)) * (1 - smooth(nightGlow, 0.65, 0.96));
    const nightW = nightGlow;
    const sunsetW = rawSunset * (1 - nightW * 0.65);
    const dayW = Math.max(0, 1 - nightW - sunsetW);
    const wSum = dayW + sunsetW + nightW || 1;
    const dW = dayW / wSum;
    const sW = sunsetW / wSum;
    const nW = nightW / wSum;

    // 雨后彩虹与晨雾保留清澈/朦胧天际色彩，不被多云灰蓝压暗
    const cloudyMix = smooth(cloudCover, 0.14, 0.60) * (1 - rainbowIntensity * 0.68) * (1 - mistIntensity * 0.55);
    const stormMix = smooth(rainIntensity, 0.04, 0.85);
    const heavyMix = smooth(rainIntensity, 0.55, 1.0);

    // 按晴 -> 多云银边云海 -> 小雨/阵雨深靛云瀑平滑切换，保留云顶/云中/云腹强体积反差
    blendWeatherColor(skyUniforms.uZenithColor.value, 'zenith', dW, sW, nW, cloudyMix * 0.86, stormMix * 0.95, heavyMix);
    blendWeatherColor(skyUniforms.uMidSkyColor.value, 'mid', dW, sW, nW, cloudyMix * 0.88, stormMix * 0.96, heavyMix);
    blendWeatherColor(skyUniforms.uHorizonColor.value, 'horizon', dW, sW, nW, cloudyMix * 0.88, stormMix * 0.96, heavyMix);
    blendWeatherColor(skyUniforms.uBelowHorizonColor.value, 'below', dW, sW, nW, cloudyMix * 0.85, stormMix * 0.94, heavyMix);
    blendWeatherColor(skyUniforms.uHorizonSunTint.value, 'horizonSun', dW, sW, nW, cloudyMix * 0.78, stormMix * 0.92, heavyMix);

    blendWeatherColor(skyUniforms.uCloudSunColor.value, 'cloudSun', dW, sW, nW, cloudyMix * 0.92, stormMix * 0.96, heavyMix);
    blendWeatherColor(skyUniforms.uCloudMidColor.value, 'cloudMid', dW, sW, nW, cloudyMix * 0.92, stormMix * 0.96, heavyMix);
    blendWeatherColor(skyUniforms.uCloudShadowColor.value, 'cloudShadow', dW, sW, nW, cloudyMix * 0.92, stormMix * 0.96, heavyMix);
    blendWeatherColor(skyUniforms.uCloudSilverColor.value, 'cloudSilver', dW, sW, nW, cloudyMix * 0.88, stormMix * 0.94, heavyMix);

    // 保留云隙透光与厚云体积：cloudy ~0.68 / light_rain ~0.80 / heavy_rain ~0.88（杜绝 1.08 实心灰幕）
    const targetCoverage = THREE.MathUtils.lerp(
      skyUniforms.uCloudCoverage.value,
      THREE.MathUtils.lerp(0.68, 0.80 + heavyMix * 0.08, stormMix),
      Math.max(cloudyMix, stormMix)
    );
    skyUniforms.uCloudCoverage.value = THREE.MathUtils.clamp(targetCoverage, 0.35, 0.88);
    skyUniforms.uCloudCrispness.value *= 1 - cloudyMix * 0.22 - stormMix * 0.16;
    const minStormOpacity = THREE.MathUtils.lerp(0.95, 0.84, nW);
    skyUniforms.uCloudOpacity.value = THREE.MathUtils.lerp(
      skyUniforms.uCloudOpacity.value,
      minStormOpacity,
      Math.max(cloudyMix * 0.75, stormMix)
    );
    skyUniforms.uCirrusOpacity.value *= 1 - cloudyMix * 0.55 - stormMix * 0.40;
    skyUniforms.uStarIntensity.value *= 1 - smooth(cloudCover, 0.16, 0.72);
    const snow = smooth(atmo.snowIntensity || 0, 0, 1);
    if (snow > 0) {
      _tTmpSky.setHex(atmo.background);
      skyUniforms.uZenithColor.value.lerp(_tTmpSky, .70 * snow);
      skyUniforms.uMidSkyColor.value.lerp(_tTmpSky, .78 * snow);
      _tTmpSky.setHex(atmo.fogColor);
      skyUniforms.uHorizonColor.value.lerp(_tTmpSky, .90 * snow);
      skyUniforms.uCloudShadowColor.value.lerp(_tTmpSky, .42 * snow);
      skyUniforms.uCloudCoverage.value += (.88 - skyUniforms.uCloudCoverage.value) * snow;
    }

    // 柳江晨雾柔和翡翠玉白/玫瑰珍珠地平线浸润（夜间温和转为月雾深靛）
    if (mistIntensity > 0.005) {
      const mLerp = mistIntensity * 0.64;
      _tTmpSky.copy(_tMistZenithDay).lerp(_tMistZenithNight, nW);
      skyUniforms.uZenithColor.value.lerp(_tTmpSky, mLerp * 0.65);
      _tTmpSky.copy(_tMistMidDay).lerp(_tMistMidNight, nW);
      skyUniforms.uMidSkyColor.value.lerp(_tTmpSky, mLerp * 0.80);
      _tTmpSky.copy(_tMistHorizonDay).lerp(_tMistHorizonSunset, sW * 0.85).lerp(_tMistHorizonNight, nW);
      skyUniforms.uHorizonColor.value.lerp(_tTmpSky, mLerp * 0.92);
      skyUniforms.uCloudCrispness.value *= 1 - mistIntensity * 0.28;
    }

    // 雨夜轻微强化天际城市丝绒玫瑰-琥珀微光带，保持中上空纯正湿润深靛
    if (nW > 0.35 && stormMix > 0.02) {
      skyUniforms.uCityGlowIntensity.value = Math.max(
        skyUniforms.uCityGlowIntensity.value,
        THREE.MathUtils.lerp(0.44, 0.56, stormMix) * nW
      );
      skyUniforms.uCityGlowColor.value.lerp(_tCityGlow, stormMix * 0.45);
    }

    // 天光主方向在日月交接时转向，隐去这段交接中的光轮。
    const h = atmo.timeHours;
    const disc = h < 12 ? 1 - smooth(h, 4.95, 5.25) + smooth(h, 5.95, 6.4)
      : 1 - smooth(h, 17.8, 19.1) + smooth(h, 20.1, 20.8);
    skyUniforms.uDiscVisibility.value = disc * (1 - cloudyMix * 0.78) * (1 - stormMix * 0.96);
    skyUniforms.uMieStrength.value *= (0.25 + 0.75 * disc) * (1 - cloudyMix * 0.42) * (1 - stormMix * 0.72);
    currentTimeOfDay = atmo.discreteTod;
    group.userData.stats.timeOfDay = currentTimeOfDay;
  };

  const setTimeOfDay = (presetName, sunDirOverride = null) => {
    const key = typeof presetName === 'string' ? presetName.trim().toLowerCase() : '';
    const preset = SKY_TIME_OF_DAY_PRESETS[key];
    if (!preset) return currentTimeOfDay;

    currentTimeOfDay = preset.id;

    samplePalette(key === 'night' ? 2 : key === 'sunset' ? 1 : 0);
    skyUniforms.uDiscVisibility.value = 1;
    skyUniforms.uCloudCover.value = 0.08;
    skyUniforms.uRainIntensity.value = 0.0;
    skyUniforms.uStormLightning.value = 0.0;
    skyUniforms.uNightGlow.value = key === 'night' ? 1.0 : key === 'sunset' ? 0.25 : 0.0;
    skyUniforms.uMistIntensity.value = 0.0;
    skyUniforms.uRainbowIntensity.value = 0.0;

    if (!assignNormalizedVec3(skyUniforms.uSunDir.value, sunDirOverride)) {
      assignNormalizedVec3(skyUniforms.uSunDir.value, preset.sunDir);
    }

    if (group.userData.stats) {
      group.userData.stats.timeOfDay = currentTimeOfDay;
    }
    return currentTimeOfDay;
  };

  group.userData.setTimeOfDay = setTimeOfDay;
  group.userData.getTimeOfDay = () => currentTimeOfDay;
  group.userData.setQualityTier = (tier, opts = {}) => {
    const next = tier === 'mobile' ? 'mobile' : tier === 'balanced' ? 'balanced' : 'high';
    const isAutoDowngrade = Boolean(opts?.isAutoDowngrade || opts?.skipRecompile);
    const prevLow = currentQualityTier === 'mobile';
    const nextLow = next === 'mobile';
    currentQualityTier = next;
    // 零编译成本动态开关极光三层 -> 双层分支
    skyUniforms.uLowQuality.value = nextLow ? 1.0 : 0.0;
    // 自动降级时严禁改 defines / skyMat.needsUpdate=true 引发主线程着色器同步重编译卡顿
    if (!isAutoDowngrade && prevLow !== nextLow) {
      if (nextLow) {
        skyMat.defines = { ...(skyMat.defines || {}), LZ_LOW_QUALITY: 1 };
      } else if (skyMat.defines && 'LZ_LOW_QUALITY' in skyMat.defines) {
        delete skyMat.defines.LZ_LOW_QUALITY;
      }
      skyMat.needsUpdate = true;
    }
    return currentQualityTier;
  };
  group.userData.getQualityTier = () => currentQualityTier;
  group.userData.setInReflectionPass = (flag) => {
    skyUniforms.uInReflectionPass.value = flag ? 1.0 : 0.0;
  };
  group.userData.setOtherworldMix = (mix = 0) => {
    const clamped = THREE.MathUtils.clamp(Number(mix) || 0, 0, 1);
    skyUniforms.uOtherworldMix.value = clamped;
    return clamped;
  };
  group.userData.getOtherworldMix = () => skyUniforms.uOtherworldMix.value;

  const syncVisibility = (mode) => {
    group.visible = mode === 'toon';
  };
  syncVisibility(materialLib ? materialLib.mode : 'toon');

  let unsubscribeMode = null;
  if (materialLib && typeof materialLib.onModeChange === 'function') {
    unsubscribeMode = materialLib.onModeChange((mode) => {
      syncVisibility(mode);
    });
  }

  let internalElapsed = 0;
  group.userData.update = (dt = 0, elapsed = null) => {
    if (typeof elapsed === 'number' && Number.isFinite(elapsed)) {
      internalElapsed = elapsed;
    } else if (typeof dt === 'number' && Number.isFinite(dt)) {
      internalElapsed += dt;
    }
    skyUniforms.uTime.value = internalElapsed;
  };

  const nanVertices = countGeometryNaNs(skyGeo);
  const skyTriangles = countGeometryTriangles(skyGeo);

  group.userData.stats = {
    timeOfDay: currentTimeOfDay,
    cloudStyle: 'spring-anime-cumulus-and-bluehour-dome',
    cloudCount: 0,
    puffCount: 0,
    skyTriangles,
    cloudTriangles: 0,
    triangles: skyTriangles,
    drawCalls: 1,
    nanVertices,
  };

  group.userData.uniforms = {
    sky: skyUniforms,
  };

  group.userData.dispose = () => {
    if (unsubscribeMode) unsubscribeMode();
    skyGeo.dispose();
    skyMat.dispose();
  };

  return group;
}
