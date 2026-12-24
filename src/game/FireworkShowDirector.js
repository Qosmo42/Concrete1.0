import * as THREE from 'three';
import { getSkyFormationPoints } from './FireworkTextAtlas.js';

/**
 * 网上柳州（LIUZHOU ONLINE）· 全服数据驱动城市级电影丝带烟花大秀引擎（FireworkShowDirector）
 *
 * 严格遵循 .agents/rules/collision-contract.md 与 docs/MULTIPLAYER_ASSET_SPEC.md：
 * - 0 动态光源（0 PointLight / SpotLight），全粒子、丝带拖尾、江面实时彩波倒影均走 HDR Additive Shader
 * - 所有 3D 渲染对象显式标记 obstacle = false / walkable = false / castShadow = false / receiveShadow = false / skipAnimeOutline = true
 * - 视觉架构全面升级为 AAA 连续曲率丝带流光体系：
 *   1) 单 DrawCall 2,800 根连续抛物线发光丝带池（屏幕自适应光学线宽 + 生命周期双色渐变 + 完美对接 UnrealBloom HDR 丝绒辉光，零发白刺眼）
 *   2) 伴生星钻火核池（每根丝带前端镶嵌十字衍射星芒 + 锦冠垂柳银钻闪烁爆裂微星）
 *   3) 文惠桥 450 米连续熔金丝幕瀑布（数百道连续垂落流金丝带直入柳江 + 水面飞溅金雾）
 *   4) 柳江实时多色水波倒影镜面 Shader（动态追踪至多 8 朵礼花真实色彩与文惠桥金瀑，在水面拉出粼粼彩波）
 *   5) 斐波那契完美对称 8 大大师级礼花弹型（变色双层大菊花、日本锦冠黄金垂柳、大丽花银钻闪烁、双环土星、双向巨型双心、子母连环爆、银河三臂螺旋、交错扇形排炮）
 */

const WENHUI_START_X = 114.58;
const WENHUI_START_Z = 294.07;
const WENHUI_END_X = 218.65;
const WENHUI_END_Z = 740.40;
const WENHUI_DECK_Y = 4.55;
const WENHUI_CAMBER = 1.55;
const WATER_Y = -4.4;

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

/** 经过实景夜空高对比度校准的 8 组大师级礼花宝石配色（主色 → 变色尾焰 + 内芯花蕊） */
const LUXURY_COMBOS = Object.freeze([
  Object.freeze({ head: '#ffe48f', tail: '#ff8a14', pistil: '#fff2c2', kind: 'kamuro' }), // 锦冠流金 → 熔金琥珀
  Object.freeze({ head: '#2e8cff', tail: '#ff2b90', pistil: '#ffd86b', kind: 'morph' }),  // 皇家电蓝 → 紫荆洋红 + 暖金芯
  Object.freeze({ head: '#ff3698', tail: '#9c3dff', pistil: '#ffe49e', kind: 'bauhinia' }), // 柳州紫荆粉 → 兰紫 + 珍珠金
  Object.freeze({ head: '#00f59b', tail: '#00d9ff', pistil: '#ffd34d', kind: 'emerald' }),  // 翡翠绿 → 冰川青 + 液态金
  Object.freeze({ head: '#ff2255', tail: '#ff7a29', pistil: '#ffe696', kind: 'ruby' }),     // 绯红宝石 → 烈焰珊瑚 + 香槟金
  Object.freeze({ head: '#22e8ff', tail: '#6d5cff', pistil: '#eef6ff', kind: 'glacier' }),  // 极光冰蓝 → 星云紫 + 银钻白
  Object.freeze({ head: '#ff7722', tail: '#ff267e', pistil: '#fff078', kind: 'sunset' }),   // 晚霞橙金 → 玫瑰绯红 + 柠檬金
  Object.freeze({ head: '#d0ff2e', tail: '#00eda0', pistil: '#ff4da6', kind: 'neon' }),     // 城主青柠 → 翡翠青 + 紫荆粉
]);

export const DEFAULT_FIREWORK_PAYLOAD = Object.freeze({
  runtime: {
    activeShowId: 'show_milestone_1000',
    mode: 'scheduled',
    playbackStartMs: 0,
    playbackOffsetSec: 0,
    pausedAtSec: 0,
  },
  effectiveStartAtMs: Date.parse('2026-12-06T21:00:00+08:00'),
  show: {
    id: 'show_milestone_1000',
    name: '千人龙城夜 · 开服破千烟花盛典',
    subtitle: '庆祝《网上柳州》注册市民突破 1,000 人 · 百里柳江四幕视听大秀',
    enabled: true,
    scheduleMode: 'once',
    startAt: Date.parse('2026-12-06T21:00:00+08:00'),
    durationSec: 600,
    script: {
      countdownSec: 10,
      preshowLeadMin: 15,
      autoNight: true,
      autoOtherworld: true,
      showBarges: true,
      bridgeWaterfall: true,
      bpm: 120,
      intensity: 1.35,
      scale: 1.32,
      heightMin: 92,
      heightMax: 192,
      soundEnabled: true,
      anchors: [
        { id: 'fengqing_river', name: '风情港江心主阵地', x: -420, y: -4.4, z: 650, enabled: true },
        { id: 'wenhui_bay', name: '文惠桥柳江湾阵地', x: -90, y: -4.4, z: 640, enabled: true },
        { id: 'yaobu_bend', name: '窑埠江湾远景阵地', x: 760, y: -4.4, z: 150, enabled: true },
      ],
      wordCenter: { x: -255, y: 142, z: 645, widthM: 96 },
      giftPromo: {
        enabled: true,
        buttonLabel: '领千人庆典礼',
        claimedLabel: '已领 · 龙城千人见证官',
      },
      acts: [
        {
          id: 'act_1',
          title: '第一幕 · 紫荆满城',
          subtitle: '洋紫荆粉与翡翠柳江三阵交错 · 文惠桥熔金瀑布倾泻入江',
          durationSec: 120,
          palette: ['#ff3698', '#2e8cff', '#00f59b', '#ffe48f', '#ff2255', '#22e8ff'],
          shellTypes: ['chrysanthemum', 'fan_sweep', 'ring', 'crossette', 'dahlia_strobe'],
          density: 1.15,
          waterfall: true,
          waterfallDelaySec: 26,
          triggerOtherworld: false,
          musicMood: 'festive',
          skyCues: [],
        },
        {
          id: 'act_2',
          title: '第二幕 · 千人共创狂欢',
          subtitle: '变色牡丹、漫天双心与子母连环爆交织百里柳江夜空',
          durationSec: 150,
          palette: ['#ffe48f', '#ff3698', '#2e8cff', '#00f59b', '#ff2255', '#d0ff2e'],
          shellTypes: ['chrysanthemum', 'willow', 'heart', 'fan_sweep', 'spiral', 'crossette', 'dahlia_strobe'],
          density: 1.4,
          waterfall: false,
          waterfallDelaySec: 0,
          triggerOtherworld: false,
          musicMood: 'carnival',
          skyCues: [],
        },
        {
          id: 'act_3',
          title: '第三幕 · 龙城高空字阵',
          subtitle: '南北两岸正向清晰 · 柳州专属巨幅点阵烟花与螺蛳粉图腾连发',
          durationSec: 120,
          palette: ['#ffe48f', '#ff3698', '#d0ff2e', '#00f59b', '#22e8ff'],
          shellTypes: ['chrysanthemum', 'ring', 'heart', 'crossette'],
          density: 0.95,
          waterfall: false,
          waterfallDelaySec: 0,
          triggerOtherworld: false,
          musicMood: 'emotional',
          skyCues: [
            { atSec: 5, text: '1000+', icon: 'star_ring', holdSec: 13, color: '#d0ff2e', accentColor: '#ffe48f', scale: 1.15 },
            { atSec: 24, text: '嗦粉!', icon: 'luosifen_bowl', holdSec: 14, color: '#ffe48f', accentColor: '#ff3660', scale: 1.15 },
            { atSec: 44, text: '柳州', icon: 'bauhinia', holdSec: 14, color: '#ff3698', accentColor: '#00f59b', scale: 1.18 },
            { atSec: 64, text: '谢谢你', icon: 'double_heart', holdSec: 14, color: '#ff3698', accentColor: '#ffe48f', scale: 1.14 },
            { atSec: 84, text: '今晚不睡', icon: 'star_ring', holdSec: 13, color: '#22e8ff', accentColor: '#d0ff2e', scale: 1.1 },
            { atSec: 102, text: '网上柳州', icon: 'bauhinia', holdSec: 15, color: '#d0ff2e', accentColor: '#ff3698', scale: 1.2 },
          ],
        },
        {
          id: 'act_4',
          title: '终幕 · 里世界降临 × 巨鲸跃火海',
          subtitle: '极光苍穹 · 600 盏天灯 · 120 米星海灵体巨鲸穿过漫天黄金锦冠烟花雨',
          durationSec: 210,
          palette: ['#ffe48f', '#ff9922', '#ff3698', '#22e8ff', '#d0ff2e'],
          shellTypes: ['willow', 'chrysanthemum', 'dahlia_strobe', 'fan_sweep', 'crossette', 'heart'],
          density: 1.75,
          waterfall: true,
          waterfallDelaySec: 4,
          triggerOtherworld: true,
          musicMood: 'epic',
          skyCues: [
            { atSec: 156, text: '1000+', icon: 'star_ring', holdSec: 16, color: '#ffe48f', accentColor: '#d0ff2e', scale: 1.2 },
            { atSec: 178, text: '网上柳州', icon: 'double_heart', holdSec: 24, color: '#d0ff2e', accentColor: '#ff3698', scale: 1.26 },
          ],
        },
      ],
    },
  },
});

function isMobileDevice() {
  if (typeof navigator === 'undefined' || typeof window === 'undefined') return false;
  if (/Mobi|Android|iPhone|iPad|iPod|HarmonyOS/i.test(navigator.userAgent || '')) return true;
  return (navigator.maxTouchPoints || 0) > 0 && window.innerWidth <= 900;
}

function hashFloat(seedA, seedB = 0, seedC = 0) {
  let h = (Math.imul(seedA | 0, 374761393) + Math.imul(seedB | 0, 668265263) + Math.imul(seedC | 0, 2147483647)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967296;
}

const _hslTmp = { h: 0, s: 0, l: 0 };
function hexToVividJewelInto(hex, targetColor, boostSat = true) {
  try {
    targetColor.set(hex || '#ffe48f');
  } catch {
    targetColor.setHex(0xffe48f);
  }
  if (boostSat) {
    targetColor.getHSL(_hslTmp);
    // 提纯礼花宝石饱和度，避免淡粉/淡黄在 Additive+Bloom 下混成灰白泥色
    const nextS = Math.min(1.0, Math.max(_hslTmp.s, 0.88));
    const nextL = Math.min(0.64, Math.max(0.46, _hslTmp.l));
    targetColor.setHSL(_hslTmp.h, nextS, nextL);
  }
  return targetColor;
}

function createRibbonMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: `
      attribute vec2 aRibbonUv;
      attribute float aAlpha;
      varying vec3 vColor;
      varying vec2 vUv;
      varying float vAlpha;
      void main() {
        vColor = color;
        vUv = aRibbonUv;
        vAlpha = aAlpha;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      varying vec2 vUv;
      varying float vAlpha;
      void main() {
        if (vAlpha <= 0.004) discard;
        float edge = abs(vUv.y);
        if (edge >= 1.0) discard;
        // 电影级光学丝带截面：炽烈高饱彩芯 + 丝绒光晕 + 整条拖尾绵长可见，完美触发 UnrealBloom 梦幻柔辉！
        float core = exp(-edge * edge * 6.2);
        float silk = pow(max(0.0, 1.0 - edge), 1.85) * 0.72;
        float headHot = smoothstep(0.24, 0.0, vUv.x);
        float tailFade = pow(max(0.0, 1.0 - vUv.x), 0.78);
        // 丝芯推入鲜明饱和 HDR，让 UnrealBloom 自动镀上一层梦幻彩色电影辉光，绝不发白糊块！
        vec3 jewel = vColor * (1.68 + 0.35 * headHot);
        vec3 col = mix(jewel, vec3(1.0, 0.96, 0.86) * 1.85, core * (0.16 + 0.48 * headHot));
        float lum = (core * 1.32 + silk) * (0.82 + 0.45 * headHot) * tailFade;
        float outA = clamp(vAlpha * tailFade * (core + silk * 0.92), 0.0, 1.0);
        gl_FragColor = vec4(col * lum * vAlpha, outA);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexColors: true,
  });
}

function createDiamondSparkMaterial(pixelRatio, sizeMul = 1.0, minPx = 2.0, maxPx = 20.0) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPixelScale: { value: Math.min(2.0, pixelRatio || 1.25) * sizeMul },
      uMinPx: { value: minPx },
      uMaxPx: { value: maxPx },
    },
    vertexShader: `
      attribute float aSize;
      attribute float aAlpha;
      attribute float aTwinkle;
      varying vec3 vColor;
      varying float vAlpha;
      varying float vTwinkle;
      uniform float uTime;
      uniform float uPixelScale;
      uniform float uMinPx;
      uniform float uMaxPx;
      void main() {
        vColor = color;
        vTwinkle = aTwinkle;
        // aTwinkle >= 1.0 代表高频银钻闪烁星爆（Strobe / Crackle）
        float strobe = aTwinkle >= 1.0
          ? (0.22 + 0.78 * pow(max(0.0, sin(uTime * 26.0 + aTwinkle * 97.0)), 4.0))
          : (0.86 + 0.14 * sin(uTime * 15.0 + aTwinkle * 47.0));
        vAlpha = aAlpha * strobe;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        float dist = max(18.0, -mvPosition.z);
        float ptSize = aSize * uPixelScale * (340.0 / dist);
        gl_PointSize = clamp(ptSize, uMinPx, uMaxPx);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      varying float vAlpha;
      varying float vTwinkle;
      void main() {
        if (vAlpha <= 0.008) discard;
        vec2 uv = gl_PointCoord - vec2(0.5);
        float r2 = dot(uv, uv);
        if (r2 > 0.25) discard;
        float r = sqrt(r2) * 2.0;
        float core = exp(-r * r * 14.0);
        float halo = pow(max(0.0, 1.0 - r), 2.7) * 0.56;
        // 精致星钻十字衍射星芒
        float rays = (exp(-abs(uv.x) * 28.0) * exp(-abs(uv.y) * 5.0)
                    + exp(-abs(uv.y) * 28.0) * exp(-abs(uv.x) * 5.0)) * 0.42;
        float intensity = core * 1.65 + halo + rays;
        vec3 col = mix(vColor * 1.18, vec3(1.0, 0.98, 0.93) * 1.45, core * 0.52);
        gl_FragColor = vec4(col * intensity * vAlpha, clamp(vAlpha * (core + halo * 0.75 + rays * 0.4), 0.0, 0.96));
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexColors: true,
  });
}

function createRiverReflectionMaterial() {
  const burstPositions = Array.from({ length: 8 }, () => new THREE.Vector4(0, 150, 0, 0));
  const burstColors = Array.from({ length: 8 }, () => new THREE.Vector3(1, 0.85, 0.4));
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uBurstPos: { value: burstPositions },   // xyz = world pos, w = intensity 0..1
      uBurstCol: { value: burstColors },      // rgb
      uWfIntensity: { value: 0 },
      uBridgeStart: { value: new THREE.Vector2(WENHUI_START_X, WENHUI_START_Z) },
      uBridgeEnd: { value: new THREE.Vector2(WENHUI_END_X, WENHUI_END_Z) },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec4 uBurstPos[8];
      uniform vec3 uBurstCol[8];
      uniform float uWfIntensity;
      uniform vec2 uBridgeStart;
      uniform vec2 uBridgeEnd;
      varying vec3 vWorldPos;

      void main() {
        vec2 p = vWorldPos.xz;
        // 双频自然柳江水波纹，把空中礼花色彩拉出粼粼碎金波光
        float wave1 = sin(p.x * 0.24 + p.y * 0.11 + uTime * 2.6);
        float wave2 = cos(p.x * 0.13 - p.y * 0.36 - uTime * 3.1);
        float ripple = 0.52 + 0.48 * clamp(wave1 * 0.55 + wave2 * 0.45 + 0.15, 0.0, 1.0);
        float glint = pow(max(0.0, sin(p.x * 0.52 - uTime * 3.8) * cos(p.y * 0.72 + uTime * 2.9)), 3.0);

        vec3 accum = vec3(0.0);
        for (int i = 0; i < 8; i++) {
          float energy = uBurstPos[i].w;
          if (energy <= 0.005) continue;
          vec2 d = p - uBurstPos[i].xz;
          // 沿南北视觉略作透视拉伸，贴合两岸望江波光柱
          float distSq = d.x * d.x * 1.15 + d.y * d.y * 0.58;
          float rad = 115.0 + uBurstPos[i].y * 0.55;
          float falloff = exp(-distSq / (rad * rad));
          accum += uBurstCol[i] * falloff * energy * (ripple * 0.26 + glint * 0.28);
        }

        // 文惠桥熔金瀑布专属水面金色碎波带（克制通透，绝不泛白刺眼）
        if (uWfIntensity > 0.005) {
          vec2 ab = uBridgeEnd - uBridgeStart;
          float t = clamp(dot(p - uBridgeStart, ab) / max(1.0, dot(ab, ab)), 0.0, 1.0);
          vec2 closest = uBridgeStart + ab * t;
          float bDist = length(p - closest);
          float strip = exp(-(bDist * bDist) / (28.0 * 28.0)) * smoothstep(0.0, 0.08, t) * smoothstep(1.0, 0.92, t);
          vec3 goldCol = vec3(1.0, 0.68, 0.18);
          accum += goldCol * strip * uWfIntensity * (ripple * 0.28 + glint * 0.36);
        }

        float peak = max(accum.r, max(accum.g, accum.b));
        if (peak <= 0.004) discard;
        // 严格限幅在低曝光柔波区间，保证水波缤纷但不抢空中主角、绝不刺眼
        accum = min(accum, vec3(0.46));
        gl_FragColor = vec4(accum, clamp(peak * 1.3, 0.0, 0.48));
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

function markPureVfx(obj) {
  obj.userData.obstacle = false;
  obj.userData.walkable = false;
  obj.userData.skipAnimeOutline = true;
  obj.castShadow = false;
  obj.receiveShadow = false;
  obj.frustumCulled = false;
  return obj;
}

export function createFireworkShowDirector({
  scene = null,
  camera = null,
  engine = null,
  sound = null,
  worldClock = null,
  otherworldDirector = null,
  maanshanScenic = null,
  nightLightsLayer = null,
  player = null,
} = {}) {
  const mobile = isMobileDevice();
  const MAX_RIBBONS = mobile ? 980 : 2500;
  const RIBBON_PTS = 14; // 13 段超绵长连续平滑抛物线丝带（1.0–1.5 秒长拖尾，绽放到垂落全程丝绸光弧！）
  const MAX_SPARKS = mobile ? 3600 : 9600;
  const MAX_WORD_PARTICLES = mobile ? 560 : 960;
  const MAX_ROCKETS = 64;
  const MAX_CROSSETTES = 64;
  const MAX_HALOS = 16;
  const MAX_BARGES = 8;
  const MAX_WATER_BURSTS = 8;

  const group = new THREE.Group();
  group.name = 'LiujiangFireworkShowGroup';
  markPureVfx(group);

  // 将重型高空粒子/丝带/光晕统一收拢到 skyVfxGroup 并标记 skipPlanarReflection=true，
  // 仅保留轻量 waterMirrorMesh 直挂 group 下（group.children.length === 2 <= 16），
  // 彻底消除马鞍山俯瞰柳江时对 65k 丝带与 9.6k 星尘的双倍平面倒影渲染，同时完整保留江面烟花彩波！
  const skyVfxGroup = new THREE.Group();
  skyVfxGroup.name = 'FireworkShow_SkyVfxGroup';
  markPureVfx(skyVfxGroup);
  skyVfxGroup.userData.skipPlanarReflection = true;
  group.add(skyVfxGroup);

  const dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1;

  // =========================================================================
  // 1. 电影级连续曲线发光丝带池（单 DrawCall，承载所有主礼花瓣、垂柳锦冠、升空彗星、江面排炮与文惠桥熔金瀑流！）
  // =========================================================================
  const rActive = new Uint8Array(MAX_RIBBONS);
  const rStyle = new Uint8Array(MAX_RIBBONS); // 0=礼花瓣 1=锦冠垂柳 2=闪烁星爆 3=升空彗星 4=文惠桥熔金瀑布
  const rAge = new Float32Array(MAX_RIBBONS);
  const rLife = new Float32Array(MAX_RIBBONS);
  const rDrag = new Float32Array(MAX_RIBBONS);
  const rGravity = new Float32Array(MAX_RIBBONS);
  const rWidth = new Float32Array(MAX_RIBBONS);
  const rAlphaScale = new Float32Array(MAX_RIBBONS);
  const rSampleInterval = new Float32Array(MAX_RIBBONS);
  const rSampleAccum = new Float32Array(MAX_RIBBONS);
  const rSparkAccum = new Float32Array(MAX_RIBBONS);
  const rPosX = new Float32Array(MAX_RIBBONS);
  const rPosY = new Float32Array(MAX_RIBBONS);
  const rPosZ = new Float32Array(MAX_RIBBONS);
  const rVelX = new Float32Array(MAX_RIBBONS);
  const rVelY = new Float32Array(MAX_RIBBONS);
  const rVelZ = new Float32Array(MAX_RIBBONS);
  const rColAR = new Float32Array(MAX_RIBBONS);
  const rColAG = new Float32Array(MAX_RIBBONS);
  const rColAB = new Float32Array(MAX_RIBBONS);
  const rColBR = new Float32Array(MAX_RIBBONS);
  const rColBG = new Float32Array(MAX_RIBBONS);
  const rColBB = new Float32Array(MAX_RIBBONS);
  const rHistX = new Float32Array(MAX_RIBBONS * RIBBON_PTS);
  const rHistY = new Float32Array(MAX_RIBBONS * RIBBON_PTS);
  const rHistZ = new Float32Array(MAX_RIBBONS * RIBBON_PTS);
  const rPhase = new Float32Array(MAX_RIBBONS);
  let ribbonCursor = 0;
  let ribbonFreeHint = 0;
  let ribbonHighWater = -1;
  let activeRibbonCount = 0;

  const vertsPerRibbon = RIBBON_PTS * 2;
  const totalRibbonVerts = MAX_RIBBONS * vertsPerRibbon;
  const rVertPos = new Float32Array(totalRibbonVerts * 3);
  const rVertCol = new Float32Array(totalRibbonVerts * 3);
  const rVertUv = new Float32Array(totalRibbonVerts * 2);
  const rVertAlpha = new Float32Array(totalRibbonVerts);

  // 预填静态 UV 与三角形索引（全周期零 GC）
  for (let i = 0; i < MAX_RIBBONS; i++) {
    const bv = i * vertsPerRibbon;
    for (let k = 0; k < RIBBON_PTS; k++) {
      const u = k / (RIBBON_PTS - 1);
      const vIdx0 = (bv + k * 2) * 2;
      rVertUv[vIdx0] = u;
      rVertUv[vIdx0 + 1] = 1.0;
      rVertUv[vIdx0 + 2] = u;
      rVertUv[vIdx0 + 3] = -1.0;
    }
  }
  const indicesPerRibbon = (RIBBON_PTS - 1) * 6;
  const rIndices = new Uint32Array(MAX_RIBBONS * indicesPerRibbon);
  for (let i = 0; i < MAX_RIBBONS; i++) {
    const bv = i * vertsPerRibbon;
    let idxOut = i * indicesPerRibbon;
    for (let s = 0; s < RIBBON_PTS - 1; s++) {
      const v0 = bv + s * 2;
      const v1 = v0 + 1;
      const v2 = v0 + 2;
      const v3 = v0 + 3;
      rIndices[idxOut++] = v0;
      rIndices[idxOut++] = v1;
      rIndices[idxOut++] = v2;
      rIndices[idxOut++] = v1;
      rIndices[idxOut++] = v3;
      rIndices[idxOut++] = v2;
    }
  }

  const ribbonGeo = new THREE.BufferGeometry();
  const rPosAttr = new THREE.BufferAttribute(rVertPos, 3);
  const rColAttr = new THREE.BufferAttribute(rVertCol, 3);
  const rAlphaAttr = new THREE.BufferAttribute(rVertAlpha, 1);
  rPosAttr.setUsage(THREE.DynamicDrawUsage);
  rColAttr.setUsage(THREE.DynamicDrawUsage);
  rAlphaAttr.setUsage(THREE.DynamicDrawUsage);
  ribbonGeo.setAttribute('position', rPosAttr);
  ribbonGeo.setAttribute('color', rColAttr);
  ribbonGeo.setAttribute('aRibbonUv', new THREE.BufferAttribute(rVertUv, 2));
  ribbonGeo.setAttribute('aAlpha', rAlphaAttr);
  ribbonGeo.setIndex(new THREE.BufferAttribute(rIndices, 1));
  const ribbonMat = createRibbonMaterial();
  const ribbonMesh = markPureVfx(new THREE.Mesh(ribbonGeo, ribbonMat));
  ribbonMesh.name = 'FireworkShow_SilkyRibbons';
  ribbonMesh.userData.skipPlanarReflection = true;
  ribbonMesh.renderOrder = 14;
  ribbonMesh.visible = false;
  skyVfxGroup.add(ribbonMesh);

  // =========================================================================
  // 2. 伴生星钻火核池（每根高空丝带尖端镶嵌璀璨星钻火头，单 DrawCall）
  // =========================================================================
  const headPos = new Float32Array(MAX_RIBBONS * 3);
  const headCol = new Float32Array(MAX_RIBBONS * 3);
  const headSize = new Float32Array(MAX_RIBBONS);
  const headAlpha = new Float32Array(MAX_RIBBONS);
  const headTwinkle = new Float32Array(MAX_RIBBONS);
  const headGeo = new THREE.BufferGeometry();
  const headPosAttr = new THREE.BufferAttribute(headPos, 3);
  const headColAttr = new THREE.BufferAttribute(headCol, 3);
  const headSizeAttr = new THREE.BufferAttribute(headSize, 1);
  const headAlphaAttr = new THREE.BufferAttribute(headAlpha, 1);
  const headTwinkleAttr = new THREE.BufferAttribute(headTwinkle, 1);
  headPosAttr.setUsage(THREE.DynamicDrawUsage);
  headColAttr.setUsage(THREE.DynamicDrawUsage);
  headSizeAttr.setUsage(THREE.DynamicDrawUsage);
  headAlphaAttr.setUsage(THREE.DynamicDrawUsage);
  headTwinkleAttr.setUsage(THREE.DynamicDrawUsage);
  headGeo.setAttribute('position', headPosAttr);
  headGeo.setAttribute('color', headColAttr);
  headGeo.setAttribute('aSize', headSizeAttr);
  headGeo.setAttribute('aAlpha', headAlphaAttr);
  headGeo.setAttribute('aTwinkle', headTwinkleAttr);
  const headMat = createDiamondSparkMaterial(dpr, 1.05, 2.8, 22.0);
  const headPoints = markPureVfx(new THREE.Points(headGeo, headMat));
  headPoints.name = 'FireworkShow_JewelHeads';
  headPoints.userData.skipPlanarReflection = true;
  headPoints.renderOrder = 15;
  headPoints.visible = false;
  skyVfxGroup.add(headPoints);

  // =========================================================================
  // 3. 闪烁银钻爆裂星尘 & 垂柳碎金 & 瀑布飞溅火花池（单 DrawCall）
  // =========================================================================
  const spPos = new Float32Array(MAX_SPARKS * 3);
  const spVel = new Float32Array(MAX_SPARKS * 3);
  const spCol = new Float32Array(MAX_SPARKS * 3);
  const spSize = new Float32Array(MAX_SPARKS);
  const spBaseSize = new Float32Array(MAX_SPARKS);
  const spAlpha = new Float32Array(MAX_SPARKS);
  const spTwinkle = new Float32Array(MAX_SPARKS);
  const spAge = new Float32Array(MAX_SPARKS);
  const spLife = new Float32Array(MAX_SPARKS);
  const spDrag = new Float32Array(MAX_SPARKS);
  const spGravity = new Float32Array(MAX_SPARKS);
  const spActive = new Uint8Array(MAX_SPARKS);
  let sparkCursor = 0;
  let sparkFreeHint = 0;
  let sparkHighWater = -1;
  let activeSparkCount = 0;

  const sparkGeo = new THREE.BufferGeometry();
  const spPosAttr = new THREE.BufferAttribute(spPos, 3);
  const spColAttr = new THREE.BufferAttribute(spCol, 3);
  const spSizeAttr = new THREE.BufferAttribute(spSize, 1);
  const spAlphaAttr = new THREE.BufferAttribute(spAlpha, 1);
  const spTwinkleAttr = new THREE.BufferAttribute(spTwinkle, 1);
  spPosAttr.setUsage(THREE.DynamicDrawUsage);
  spColAttr.setUsage(THREE.DynamicDrawUsage);
  spSizeAttr.setUsage(THREE.DynamicDrawUsage);
  spAlphaAttr.setUsage(THREE.DynamicDrawUsage);
  spTwinkleAttr.setUsage(THREE.DynamicDrawUsage);
  sparkGeo.setAttribute('position', spPosAttr);
  sparkGeo.setAttribute('color', spColAttr);
  sparkGeo.setAttribute('aSize', spSizeAttr);
  sparkGeo.setAttribute('aAlpha', spAlphaAttr);
  sparkGeo.setAttribute('aTwinkle', spTwinkleAttr);
  const sparkMat = createDiamondSparkMaterial(dpr, 0.92, 1.8, 15.0);
  const sparkPoints = markPureVfx(new THREE.Points(sparkGeo, sparkMat));
  sparkPoints.name = 'FireworkShow_DiamondSparks';
  sparkPoints.userData.skipPlanarReflection = true;
  sparkPoints.renderOrder = 14;
  sparkPoints.visible = false;
  skyVfxGroup.add(sparkPoints);

  // =========================================================================
  // 4. 极柔纯彩高空烟雾漫射晕（无白芯、极低透明度 <= 0.14，只给夜空染色绝不刺眼）
  // =========================================================================
  function createSoftSkyTintTexture() {
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 62);
    g.addColorStop(0.0, 'rgba(255, 255, 255, 0.34)');
    g.addColorStop(0.32, 'rgba(255, 255, 255, 0.16)');
    g.addColorStop(0.68, 'rgba(255, 255, 255, 0.04)');
    g.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }
  const softTintTex = createSoftSkyTintTexture();
  const haloGeo = new THREE.PlaneGeometry(1, 1);
  const haloPool = [];
  for (let i = 0; i < MAX_HALOS; i++) {
    const hMat = new THREE.MeshBasicMaterial({
      map: softTintTex,
      color: 0xff8ec4,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = markPureVfx(new THREE.Mesh(haloGeo, hMat));
    mesh.name = `FireworkShow_SkyTintHalo_${i}`;
    mesh.userData.skipPlanarReflection = true;
    mesh.visible = false;
    mesh.renderOrder = 12;
    skyVfxGroup.add(mesh);
    haloPool.push({ mesh, mat: hMat, active: false, age: 0, life: 0.7, maxScale: 120, peakAlpha: 0.14 });
  }
  let haloCursor = 0;

  // =========================================================================
  // 5. 柳江实时多色水波倒影镜面（深度测试自然裁切在江面以内，0 光源！）
  // =========================================================================
  const waterMirrorMat = createRiverReflectionMaterial();
  const waterMirrorMesh = markPureVfx(new THREE.Mesh(new THREE.PlaneGeometry(1220, 780), waterMirrorMat));
  waterMirrorMesh.name = 'FireworkShow_RiverRippleMirror';
  waterMirrorMesh.rotation.x = -Math.PI * 0.5;
  waterMirrorMesh.position.set(-140, WATER_Y + 0.14, 585);
  waterMirrorMesh.renderOrder = 6;
  waterMirrorMesh.visible = false;
  group.add(waterMirrorMesh);

  const waterBursts = Array.from({ length: MAX_WATER_BURSTS }, () => ({
    active: false,
    x: -260,
    y: 150,
    z: 640,
    r: 1,
    g: 0.8,
    b: 0.3,
    energy: 0,
    decay: 0.55,
  }));
  let waterBurstCursor = 0;

  function registerWaterReflection(x, y, z, colorObj, strength = 0.85, decay = 0.42) {
    const slot = waterBursts[waterBurstCursor];
    waterBurstCursor = (waterBurstCursor + 1) % MAX_WATER_BURSTS;
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.r = colorObj.r;
    slot.g = colorObj.g;
    slot.b = colorObj.b;
    slot.energy = Math.min(1.0, strength);
    slot.decay = decay;
  }

  function spawnSkyHalo(x, y, z, colorObj, maxScale = 115, life = 0.58, peakAlpha = 0.14) {
    const slot = haloPool[haloCursor];
    haloCursor = (haloCursor + 1) % MAX_HALOS;
    slot.active = true;
    slot.age = 0;
    slot.life = life;
    slot.maxScale = Math.min(165, maxScale);
    slot.peakAlpha = Math.min(0.16, peakAlpha);
    slot.mesh.position.set(x, y, z);
    slot.mesh.visible = true;
    slot.mat.color.copy(colorObj);
    slot.mat.opacity = slot.peakAlpha;
  }

  // =========================================================================
  // 6. 双向不反字巨幅高空字阵粒子池（南北岸均正向清晰）
  // =========================================================================
  const wordAnchorGroup = new THREE.Group();
  wordAnchorGroup.name = 'FireworkShow_SkyWordAnchor';
  markPureVfx(wordAnchorGroup);
  wordAnchorGroup.userData.skipPlanarReflection = true;
  skyVfxGroup.add(wordAnchorGroup);

  const wordPos = new Float32Array(MAX_WORD_PARTICLES * 3);
  const wordTarget = new Float32Array(MAX_WORD_PARTICLES * 3);
  const wordCol = new Float32Array(MAX_WORD_PARTICLES * 3);
  const wordSize = new Float32Array(MAX_WORD_PARTICLES);
  const wordAlpha = new Float32Array(MAX_WORD_PARTICLES);
  const wordTwinkle = new Float32Array(MAX_WORD_PARTICLES);
  const wordAge = new Float32Array(MAX_WORD_PARTICLES);
  const wordHold = new Float32Array(MAX_WORD_PARTICLES);
  const wordActive = new Uint8Array(MAX_WORD_PARTICLES);
  const wordDriftX = new Float32Array(MAX_WORD_PARTICLES);
  const wordDriftY = new Float32Array(MAX_WORD_PARTICLES);
  let wordHasActive = false;

  const wordGeo = new THREE.BufferGeometry();
  wordGeo.setAttribute('position', new THREE.BufferAttribute(wordPos, 3));
  wordGeo.setAttribute('color', new THREE.BufferAttribute(wordCol, 3));
  wordGeo.setAttribute('aSize', new THREE.BufferAttribute(wordSize, 1));
  wordGeo.setAttribute('aAlpha', new THREE.BufferAttribute(wordAlpha, 1));
  wordGeo.setAttribute('aTwinkle', new THREE.BufferAttribute(wordTwinkle, 1));
  const wordMat = createDiamondSparkMaterial(dpr, 0.96, 3.4, 19.0);
  const wordPoints = markPureVfx(new THREE.Points(wordGeo, wordMat));
  wordPoints.name = 'FireworkShow_SkyWordParticles';
  wordPoints.renderOrder = 16;
  wordPoints.visible = false;
  wordAnchorGroup.add(wordPoints);

  // =========================================================================
  // 7. 江面发光烟花浮台阵地
  // =========================================================================
  const bargeGeoDeck = new THREE.BoxGeometry(20, 1.2, 10.5);
  const bargeGeoTrim = new THREE.BoxGeometry(20.8, 0.42, 11.2);
  const bargeGeoBeacon = new THREE.CylinderGeometry(0.55, 0.8, 2.6, 8);
  const bargeDeckMat = new THREE.MeshBasicMaterial({ color: 0x161d2e });
  const bargeTrimMat = new THREE.MeshBasicMaterial({ color: 0xccf73a });
  const bargeBeaconMat = new THREE.MeshBasicMaterial({
    color: 0xff3698,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const bargeRafts = [];
  for (let i = 0; i < MAX_BARGES; i++) {
    const raft = new THREE.Group();
    raft.name = `FireworkShow_RiverRaft_${i}`;
    markPureVfx(raft);
    const deck = markPureVfx(new THREE.Mesh(bargeGeoDeck, bargeDeckMat));
    deck.position.y = 0.5;
    const trim = markPureVfx(new THREE.Mesh(bargeGeoTrim, bargeTrimMat));
    trim.position.y = 1.05;
    const beaconL = markPureVfx(new THREE.Mesh(bargeGeoBeacon, bargeBeaconMat));
    beaconL.position.set(-7.8, 2.2, 0);
    const beaconR = markPureVfx(new THREE.Mesh(bargeGeoBeacon, bargeBeaconMat));
    beaconR.position.set(7.8, 2.2, 0);
    raft.add(deck, trim, beaconL, beaconR);
    raft.visible = false;
    skyVfxGroup.add(raft);
    bargeRafts.push(raft);
  }

  // =========================================================================
  // 8. 飞行礼花弹（带实体连续流光彗星丝带）、二次爆裂子母弹、延迟扇形排炮与音效队列
  // =========================================================================
  const rockets = Array.from({ length: MAX_ROCKETS }, () => ({
    active: false,
    x: 0, y: 0, z: 0,
    vx: 0, vy: 0, vz: 0,
    age: 0, flightSec: 1.4,
    ribbonIdx: -1,
    shellType: 'chrysanthemum',
    colorHex: '#ffe48f',
    tailHex: '#ff8a14',
    accentHex: '#ff3698',
    scale: 1.25,
    seed: 1,
  }));
  let rocketCursor = 0;

  const crossettes = Array.from({ length: MAX_CROSSETTES }, () => ({
    active: false,
    x: 0, y: 0, z: 0,
    vx: 0, vy: 0, vz: 0,
    age: 0, fuseSec: 0.68,
    colorHex: '#ffe48f',
    tailHex: '#ff3698',
    scale: 1.25,
    ribbonIdx: -1,
  }));
  let crossetteCursor = 0;

  const delayedLaunches = [];
  const pendingSounds = [];

  const _colA = new THREE.Color();
  const _colB = new THREE.Color();
  const _colC = new THREE.Color();
  const _colGold = new THREE.Color(0xffdc78);
  const _colAmber = new THREE.Color(0xff8418);
  const _colSilver = new THREE.Color(0xeef6ff);

  // =========================================================================
  // 9. 服务端状态、时钟同步与运行态
  // =========================================================================
  let serverClockOffsetMs = 0;
  let currentPayload = JSON.parse(JSON.stringify(DEFAULT_FIREWORK_PAYLOAD));
  let simClockSec = 0;
  let lastBeatKey = '';
  let lastCountdownNum = -1;
  const firedSkyCueKeys = new Set();
  let lastPlaybackIdentity = '';

  let liveWaterfallUntilSec = 0;
  let liveWaterfallPalette = ['#ffe48f', '#ff9922', '#ffbe3b'];
  let liveOtherworldUntilSec = 0;
  let liveCueBannerText = '';
  let liveCueBannerUntilSec = 0;

  let waterfallEmitAccum = 0;
  let waterfallSoundAccum = 0;
  let waterfallGlowSmooth = 0;
  let smoothedFrameDt = 0.016;
  let liveDetailScale = mobile ? 0.52 : 1.0;
  let lastCamPosX = -260;
  let lastCamPosY = 24;
  let lastCamPosZ = 480;

  function setPartialUpload(attr, elementCount) {
    const safeCount = Math.max(0, Math.min(attr.array.length, Math.floor(elementCount)));
    if (typeof attr.clearUpdateRanges === 'function' && typeof attr.addUpdateRange === 'function') {
      attr.clearUpdateRanges();
      if (safeCount > 0) attr.addUpdateRange(0, safeCount);
    }
    attr.needsUpdate = true;
  }

  function refreshLiveDetailScale(rawDt) {
    const rawSafe = Math.min(0.25, Math.max(0.001, Number(rawDt) || 0.016));
    smoothedFrameDt = smoothedFrameDt * 0.92 + rawSafe * 0.08;
    const tier = typeof engine?.getQualityTier === 'function' ? engine.getQualityTier() : (mobile ? 'mobile' : 'high');
    const tierBase = mobile || tier === 'mobile' ? 0.50 : tier === 'balanced' ? 0.78 : 1.0;
    // FPS < 24 (dt > 0.042s) 时平滑缩减单发丝带/瀑布发射密度，防止低帧率下粒子池锁死在 100% 恶性循环
    const fpsMul = smoothedFrameDt > 0.042
      ? Math.max(0.42, Math.min(1.0, 1.0 - ((smoothedFrameDt - 0.042) / 0.055) * 0.52))
      : 1.0;
    liveDetailScale = Math.max(0.36, Math.min(1.0, tierBase * fpsMul));
    return liveDetailScale;
  }

  const cachedState = {
    active: false,
    inPreshow: false,
    phase: 'idle',
    showId: 'show_milestone_1000',
    showName: DEFAULT_FIREWORK_PAYLOAD.show.name,
    showSubtitle: DEFAULT_FIREWORK_PAYLOAD.show.subtitle,
    actIndex: -1,
    actTitle: '',
    actSubtitle: '',
    actCount: 4,
    elapsedSec: 0,
    durationSec: 600,
    countdownSec: 10,
    countdownDisplay: 0,
    effectiveStartAtMs: DEFAULT_FIREWORK_PAYLOAD.effectiveStartAtMs,
    secondsUntilStart: 0,
    mode: 'scheduled',
    wantsNight: false,
    wantsOtherworld: false,
    musicMood: 'off',
    bpm: 120,
    giftPromo: DEFAULT_FIREWORK_PAYLOAD.show.script.giftPromo,
    liveCueBanner: '',
  };

  function getServerNowMs() {
    return Date.now() + serverClockOffsetMs;
  }

  function getScript() {
    return currentPayload?.show?.script || DEFAULT_FIREWORK_PAYLOAD.show.script;
  }

  function getEnabledAnchors(filterIds = null) {
    const script = getScript();
    const list = Array.isArray(script.anchors) && script.anchors.length
      ? script.anchors
      : DEFAULT_FIREWORK_PAYLOAD.show.script.anchors;
    if (Array.isArray(filterIds) && filterIds.length) {
      const set = new Set(filterIds);
      const filtered = list.filter((a) => set.has(a.id));
      if (filtered.length) return filtered;
    }
    const enabled = list.filter((a) => a && a.enabled !== false);
    return enabled.length ? enabled : [list[0]];
  }

  function computePlayerDistance(x, y, z, refPos) {
    if (!refPos) return 260;
    return Math.hypot((refPos.x || 0) - x, (refPos.y || 0) - y, (refPos.z || 0) - z);
  }

  function scheduleDelayedBurstSound(x, y, z, style, refPos) {
    const script = getScript();
    if (script.soundEnabled === false || !sound?.playGrandFireworkBurst) return;
    const dist = computePlayerDistance(x, y, z, refPos);
    const delay = Math.max(0.03, Math.min(0.14, dist / 2800));
    if (pendingSounds.length < 32) {
      pendingSounds.push({ fireAtSec: simClockSec + delay, dist, style });
    }
  }

  // =========================================================================
  // 粒子与连续丝带分配器（低索引优先紧凑复用，大幅缩减每帧遍历与局部 VBO 上传体积）
  // =========================================================================
  function allocSparkSlot() {
    if (activeSparkCount < MAX_SPARKS) {
      for (let idx = sparkFreeHint; idx < MAX_SPARKS; idx++) {
        if (!spActive[idx]) {
          sparkFreeHint = idx + 1;
          activeSparkCount++;
          if (idx > sparkHighWater) sparkHighWater = idx;
          return idx;
        }
      }
      for (let idx = 0; idx < sparkFreeHint; idx++) {
        if (!spActive[idx]) {
          sparkFreeHint = idx + 1;
          activeSparkCount++;
          if (idx > sparkHighWater) sparkHighWater = idx;
          return idx;
        }
      }
    }
    const i = sparkCursor;
    sparkCursor = (sparkCursor + 1) % MAX_SPARKS;
    if (!spActive[i]) activeSparkCount++;
    if (i > sparkHighWater) sparkHighWater = i;
    return i;
  }

  function spawnSpark(x, y, z, vx, vy, vz, r, g, b, size, life, drag = 0.955, gravity = 9.5, isStrobe = false) {
    const i = allocSparkSlot();
    const i3 = i * 3;
    spPos[i3] = x;
    spPos[i3 + 1] = y;
    spPos[i3 + 2] = z;
    spVel[i3] = vx;
    spVel[i3 + 1] = vy;
    spVel[i3 + 2] = vz;
    spCol[i3] = r;
    spCol[i3 + 1] = g;
    spCol[i3 + 2] = b;
    spBaseSize[i] = size;
    spSize[i] = size;
    spAlpha[i] = 1.0;
    spTwinkle[i] = (isStrobe ? 1.0 : 0.0) + ((i * 0.6180339) % 0.99);
    spAge[i] = 0;
    spLife[i] = Math.max(0.22, life);
    spDrag[i] = drag;
    spGravity[i] = gravity;
    spActive[i] = 1;
  }

  function allocRibbonSlot() {
    if (activeRibbonCount < MAX_RIBBONS) {
      for (let idx = ribbonFreeHint; idx < MAX_RIBBONS; idx++) {
        if (!rActive[idx]) {
          ribbonFreeHint = idx + 1;
          activeRibbonCount++;
          if (idx > ribbonHighWater) ribbonHighWater = idx;
          return idx;
        }
      }
      for (let idx = 0; idx < ribbonFreeHint; idx++) {
        if (!rActive[idx]) {
          ribbonFreeHint = idx + 1;
          activeRibbonCount++;
          if (idx > ribbonHighWater) ribbonHighWater = idx;
          return idx;
        }
      }
    }
    const i = ribbonCursor;
    ribbonCursor = (ribbonCursor + 1) % MAX_RIBBONS;
    if (!rActive[i]) activeRibbonCount++;
    if (i > ribbonHighWater) ribbonHighWater = i;
    return i;
  }

  function spawnRibbon({
    x, y, z, vx, vy, vz,
    colA, colB,
    width = 0.55,
    life = 2.6,
    drag = 0.964,
    gravity = 12.5,
    sampleInterval = 0.038,
    alphaScale = 1.0,
    style = 0,
  }) {
    const i = allocRibbonSlot();
    rActive[i] = 1;
    rStyle[i] = style;
    rAge[i] = 0;
    rLife[i] = Math.max(0.28, life);
    rDrag[i] = drag;
    rGravity[i] = gravity;
    rWidth[i] = width;
    rAlphaScale[i] = alphaScale;
    rSampleInterval[i] = sampleInterval;
    rSampleAccum[i] = 0;
    rSparkAccum[i] = 0;
    rPosX[i] = x;
    rPosY[i] = y;
    rPosZ[i] = z;
    rVelX[i] = vx;
    rVelY[i] = vy;
    rVelZ[i] = vz;
    rColAR[i] = colA.r;
    rColAG[i] = colA.g;
    rColAB[i] = colA.b;
    const cb = colB || colA;
    rColBR[i] = cb.r;
    rColBG[i] = cb.g;
    rColBB[i] = cb.b;
    rPhase[i] = (i * 0.6180339) % 1;
    const base = i * RIBBON_PTS;
    for (let k = 0; k < RIBBON_PTS; k++) {
      rHistX[base + k] = x;
      rHistY[base + k] = y;
      rHistZ[base + k] = z;
    }
    return i;
  }

  // 江面低空黄金/彩色流光排炮扇（用丝带拉出瞬间霸屏的扇形光浪！）
  function spawnRiverMineFan(anchor, colorHex, accentHex, scale = 1.0, seed = 1) {
    const ax = Number(anchor?.x) || -420;
    const ay = (Number(anchor?.y) || WATER_Y) + 2.0;
    const az = Number(anchor?.z) || 650;
    hexToVividJewelInto(colorHex || '#ffe48f', _colA);
    hexToVividJewelInto(accentHex || '#ff8a14', _colB);
    const n = Math.max(8, Math.round(26 * liveDetailScale));
    for (let k = 0; k < n; k++) {
      const fan = (k / Math.max(1, n - 1) - 0.5) * 1.18;
      const spd = (56 + hashFloat(seed, k, 13) * 34) * scale;
      const vx = Math.sin(fan) * spd * 0.92 + (hashFloat(seed, k, 21) - 0.5) * 8;
      const vy = Math.cos(fan) * spd * 1.05;
      const vz = (hashFloat(seed, k, 33) - 0.5) * 18;
      spawnRibbon({
        x: ax, y: ay, z: az,
        vx, vy, vz,
        colA: k % 2 === 0 ? _colGold : _colA,
        colB: _colB,
        width: 0.42 * scale,
        life: 1.35 + hashFloat(seed, k, 41) * 0.45,
        drag: 0.962,
        gravity: 25.0,
        sampleInterval: 0.032,
        alphaScale: 0.92,
        style: 0,
      });
    }
    registerWaterReflection(ax, 38, az, _colA, 0.72, 0.85);
  }

  // =========================================================================
  // 8 大大师级斐波那契对称丝带烟花绽放引擎
  // =========================================================================
  function burstShell(x, y, z, shellType, colorHex, tailHex, accentHex, scale = 1.25, seed = 1, refPos = null) {
    hexToVividJewelInto(colorHex, _colA);
    hexToVividJewelInto(tailHex || colorHex, _colB);
    hexToVividJewelInto(accentHex || '#ffe48f', _colC);

    const sc = Math.max(0.75, Math.min(2.2, scale)) * 1.46;
    const q = liveDetailScale;

    // 极柔高空纯色漫射晕 + 实时柳江彩色水波倒影
    spawnSkyHalo(x, y, z, _colA, 128 * sc, shellType === 'willow' ? 1.1 : 0.72, 0.14);
    registerWaterReflection(x, y, z, _colA, 0.98, shellType === 'willow' ? 0.26 : 0.42);

    if (shellType === 'willow') {
      // 【日本锦冠垂柳 · Kamuro Crown】220m 完美对称黄金长丝瀑，1.4s 绵长金丝拖尾垂挂 5 秒 + 尾端银钻爆裂！
      const count = Math.round(98 * q);
      for (let k = 0; k < count; k++) {
        const yUnit = 1 - ((k + 0.5) / count) * 2;
        const radXZ = Math.sqrt(Math.max(0, 1 - yUnit * yUnit));
        const theta = k * GOLDEN_ANGLE + (seed % 61) * 0.11;
        const jitter = 0.91 + hashFloat(seed, k, 37) * 0.18;
        const spd = 92 * sc * jitter;
        const vx = Math.cos(theta) * radXZ * spd;
        const vy = yUnit * spd * 0.92 + 20.0;
        const vz = Math.sin(theta) * radXZ * spd;
        spawnRibbon({
          x, y, z, vx, vy, vz,
          colA: _colGold,
          colB: _colAmber,
          width: 0.82 * sc,
          life: 4.3 + hashFloat(seed, k, 53) * 1.4,
          drag: 0.955,
          gravity: 13.5,
          sampleInterval: 0.105,
          alphaScale: 1.0,
          style: 1, // 锦冠垂柳：1.35s 绵长金丝弧线 + 沿途洒下闪烁银金碎钻！
        });
      }
      // 内芯宝石紫荆/彩蕊点睛
      const coreN = Math.round(38 * q);
      for (let k = 0; k < coreN; k++) {
        const yUnit = 1 - ((k + 0.5) / coreN) * 2;
        const radXZ = Math.sqrt(Math.max(0, 1 - yUnit * yUnit));
        const theta = k * GOLDEN_ANGLE + seed * 0.3;
        const spd = 40 * sc;
        spawnRibbon({
          x, y, z,
          vx: Math.cos(theta) * radXZ * spd,
          vy: yUnit * spd + 9,
          vz: Math.sin(theta) * radXZ * spd,
          colA: _colA,
          colB: _colC,
          width: 0.62 * sc,
          life: 2.2 + hashFloat(seed, k, 71) * 0.45,
          drag: 0.959,
          gravity: 10.5,
          sampleInterval: 0.068,
          alphaScale: 0.96,
          style: 0,
        });
      }
      scheduleDelayedBurstSound(x, y, z, 'willow', refPos);
      return;
    }

    if (shellType === 'dahlia_strobe') {
      // 【大丽花闪烁星爆】高饱粗光枪绵长丝带 + 漫天高频银钻星空闪烁！
      const lanceN = Math.round(58 * q);
      for (let k = 0; k < lanceN; k++) {
        const yUnit = 1 - ((k + 0.5) / lanceN) * 2;
        const radXZ = Math.sqrt(Math.max(0, 1 - yUnit * yUnit));
        const theta = k * GOLDEN_ANGLE + seed * 0.17;
        const spd = (98 + hashFloat(seed, k, 19) * 16) * sc;
        spawnRibbon({
          x, y, z,
          vx: Math.cos(theta) * radXZ * spd,
          vy: yUnit * spd + 14,
          vz: Math.sin(theta) * radXZ * spd,
          colA: _colA,
          colB: _colB,
          width: 0.96 * sc,
          life: 2.95 + hashFloat(seed, k, 29) * 0.6,
          drag: 0.962,
          gravity: 12.6,
          sampleInterval: 0.082,
          alphaScale: 1.0,
          style: 2,
        });
      }
      const strobeN = Math.round(108 * q);
      for (let k = 0; k < strobeN; k++) {
        const yUnit = 1 - ((k + 0.5) / strobeN) * 2;
        const radXZ = Math.sqrt(Math.max(0, 1 - yUnit * yUnit));
        const theta = k * GOLDEN_ANGLE + seed * 0.53;
        const spd = (44 + hashFloat(seed, k, 61) * 60) * sc;
        const useSilver = k % 2 === 0;
        spawnSpark(
          x, y, z,
          Math.cos(theta) * radXZ * spd,
          yUnit * spd + 10,
          Math.sin(theta) * radXZ * spd,
          useSilver ? _colSilver.r : _colC.r,
          useSilver ? _colSilver.g : _colC.g,
          useSilver ? _colSilver.b : _colC.b,
          5.0 * sc,
          2.8 + hashFloat(seed, k, 73) * 1.1,
          0.952,
          7.2,
          true
        );
      }
      scheduleDelayedBurstSound(x, y, z, 'chrysanthemum', refPos);
      return;
    }

    if (shellType === 'heart') {
      // 【双向正向漫天巨型双心礼花】自动面向观察者，南北岸仰望均为饱满对称大爱心！
      const dxCam = lastCamPosX - x;
      const dzCam = lastCamPosZ - z;
      const yaw = Math.atan2(dxCam, dzCam);
      const rightX = Math.cos(yaw);
      const rightZ = -Math.sin(yaw);
      const outerN = Math.round(64 * q);
      for (let k = 0; k < outerN; k++) {
        const t = (k / outerN) * Math.PI * 2;
        const hx = 16 * Math.pow(Math.sin(t), 3);
        const hy = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
        const spd = 5.6 * sc;
        const vx = rightX * hx * spd;
        const vy = hy * spd + 12;
        const vz = rightZ * hx * spd;
        spawnRibbon({
          x, y, z, vx, vy, vz,
          colA: _colA,
          colB: _colB,
          width: 0.84 * sc,
          life: 3.1 + hashFloat(seed, k, 13) * 0.35,
          drag: 0.961,
          gravity: 8.8,
          sampleInterval: 0.078,
          alphaScale: 1.0,
          style: 2,
        });
      }
      const innerN = Math.round(34 * q);
      for (let k = 0; k < innerN; k++) {
        const t = (k / innerN) * Math.PI * 2;
        const hx = 16 * Math.pow(Math.sin(t), 3);
        const hy = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
        const spd = 2.9 * sc;
        spawnRibbon({
          x, y, z,
          vx: rightX * hx * spd,
          vy: hy * spd + 12,
          vz: rightZ * hx * spd,
          colA: _colGold,
          colB: _colC,
          width: 0.66 * sc,
          life: 2.6,
          drag: 0.96,
          gravity: 8.4,
          sampleInterval: 0.068,
          alphaScale: 0.98,
          style: 0,
        });
      }
      scheduleDelayedBurstSound(x, y, z, 'chrysanthemum', refPos);
      return;
    }

    if (shellType === 'ring') {
      // 【双环交叉土星光环 + 宝石莲芯】
      const ringN = Math.round(64 * q);
      const tiltX1 = 0.42 + (hashFloat(seed, 3, 1) - 0.5) * 0.45;
      const tiltZ1 = (hashFloat(seed, 5, 2) - 0.5) * 0.65;
      const cx1 = Math.cos(tiltX1), sx1 = Math.sin(tiltX1);
      const cz1 = Math.cos(tiltZ1), sz1 = Math.sin(tiltZ1);
      for (let k = 0; k < ringN; k++) {
        const a = (k / ringN) * Math.PI * 2;
        const spd = 94 * sc;
        const lx = Math.cos(a) * spd;
        const lz = Math.sin(a) * spd;
        const ry = -lz * sx1;
        const rz = lz * cx1;
        const fx = lx * cz1 - ry * sz1;
        const fy = lx * sz1 + ry * cz1 + 10;
        spawnRibbon({
          x, y, z, vx: fx, vy: fy, vz: rz,
          colA: _colA,
          colB: _colB,
          width: 0.84 * sc,
          life: 2.85,
          drag: 0.963,
          gravity: 10.5,
          sampleInterval: 0.078,
          alphaScale: 1.0,
          style: 0,
        });
      }
      const innerRingN = Math.round(38 * q);
      const tiltX2 = -tiltX1 * 0.9;
      const cx2 = Math.cos(tiltX2), sx2 = Math.sin(tiltX2);
      for (let k = 0; k < innerRingN; k++) {
        const a = (k / innerRingN) * Math.PI * 2;
        const spd = 58 * sc;
        const lx = Math.cos(a) * spd;
        const lz = Math.sin(a) * spd;
        spawnRibbon({
          x, y, z,
          vx: lx,
          vy: -lz * sx2 + 10,
          vz: lz * cx2,
          colA: _colGold,
          colB: _colC,
          width: 0.66 * sc,
          life: 2.5,
          drag: 0.962,
          gravity: 10.0,
          sampleInterval: 0.068,
          alphaScale: 0.98,
          style: 2,
        });
      }
      scheduleDelayedBurstSound(x, y, z, 'chrysanthemum', refPos);
      return;
    }

    if (shellType === 'spiral') {
      // 【银河三臂流光星璇】
      const count = Math.round(78 * q);
      for (let k = 0; k < count; k++) {
        const arm = k % 3;
        const t = k / count;
        const angle = t * Math.PI * 5.8 + (arm * Math.PI * 2) / 3;
        const rad = (24 + t * 88) * sc;
        const vx = Math.cos(angle) * rad;
        const vz = Math.sin(angle) * rad;
        const vy = (t - 0.42) * 66 * sc + 12;
        const c1 = arm === 0 ? _colA : arm === 1 ? _colB : _colGold;
        const c2 = arm === 0 ? _colB : arm === 1 ? _colC : _colAmber;
        spawnRibbon({
          x, y, z, vx, vy, vz,
          colA: c1,
          colB: c2,
          width: 0.78 * sc,
          life: 2.9 + t * 0.75,
          drag: 0.961,
          gravity: 11.2,
          sampleInterval: 0.082,
          alphaScale: 0.98,
          style: 0,
        });
      }
      scheduleDelayedBurstSound(x, y, z, 'chrysanthemum', refPos);
      return;
    }

    if (shellType === 'crossette') {
      // 【大师级多段子母连环爆】12 枚对称流光母星射出 65m 后同时二次开花，满空绽放星丛！
      const subCount = mobile ? 7 : 12;
      for (let k = 0; k < subCount; k++) {
        const yUnit = 1 - ((k + 0.5) / subCount) * 2;
        const radXZ = Math.sqrt(Math.max(0, 1 - yUnit * yUnit));
        const theta = k * GOLDEN_ANGLE + seed * 0.23;
        const spd = 76 * sc;
        const vx = Math.cos(theta) * radXZ * spd;
        const vy = yUnit * spd + 16;
        const vz = Math.sin(theta) * radXZ * spd;
        const c = crossettes[crossetteCursor];
        crossetteCursor = (crossetteCursor + 1) % MAX_CROSSETTES;
        c.active = true;
        c.x = x;
        c.y = y;
        c.z = z;
        c.vx = vx;
        c.vy = vy;
        c.vz = vz;
        c.age = 0;
        c.fuseSec = 0.62 + hashFloat(seed, k, 19) * 0.14;
        c.colorHex = k % 2 === 0 ? colorHex : (accentHex || colorHex);
        c.tailHex = tailHex || '#ffe48f';
        c.scale = sc;
        c.ribbonIdx = spawnRibbon({
          x, y, z, vx, vy, vz,
          colA: _colGold,
          colB: k % 2 === 0 ? _colA : _colC,
          width: 0.82 * sc,
          life: c.fuseSec + 0.2,
          drag: 0.972,
          gravity: 14.0,
          sampleInterval: 0.055,
          alphaScale: 1.0,
          style: 3,
        });
      }
      scheduleDelayedBurstSound(x, y, z, 'willow', refPos);
      return;
    }

    // 默认 'chrysanthemum'：【双层变色大菊花】斐波那契完美圆球 + 1.1s 绵长双色渐变丝绸长瓣 + 内层撞色宝石花蕊！
    const outerN = Math.round(98 * q);
    for (let k = 0; k < outerN; k++) {
      const yUnit = 1 - ((k + 0.5) / outerN) * 2;
      const radXZ = Math.sqrt(Math.max(0, 1 - yUnit * yUnit));
      const theta = k * GOLDEN_ANGLE + (seed % 47) * 0.13;
      const spd = (92 + hashFloat(seed, k, 29) * 16) * sc;
      spawnRibbon({
        x, y, z,
        vx: Math.cos(theta) * radXZ * spd,
        vy: yUnit * spd + 13,
        vz: Math.sin(theta) * radXZ * spd,
        colA: _colA,
        colB: _colB,
        width: 0.80 * sc,
        life: 3.1 + hashFloat(seed, k, 59) * 0.65,
        drag: 0.962,
        gravity: 13.4,
        sampleInterval: 0.088,
        alphaScale: 1.0,
        style: k % 3 === 0 ? 2 : 0,
      });
    }
    const innerN = Math.round(44 * q);
    for (let k = 0; k < innerN; k++) {
      const yUnit = 1 - ((k + 0.5) / innerN) * 2;
      const radXZ = Math.sqrt(Math.max(0, 1 - yUnit * yUnit));
      const theta = k * GOLDEN_ANGLE + seed * 0.41;
      const spd = (46 + hashFloat(seed, k, 83) * 10) * sc;
      spawnRibbon({
        x, y, z,
        vx: Math.cos(theta) * radXZ * spd,
        vy: yUnit * spd + 8,
        vz: Math.sin(theta) * radXZ * spd,
        colA: _colC,
        colB: _colGold,
        width: 0.64 * sc,
        life: 2.25 + hashFloat(seed, k, 91) * 0.35,
        drag: 0.958,
        gravity: 11.2,
        sampleInterval: 0.072,
        alphaScale: 0.98,
        style: 0,
      });
    }
    scheduleDelayedBurstSound(x, y, z, 'chrysanthemum', refPos);
  }

  function launchRocket({
    anchor,
    targetHeight = 165,
    spreadX = 0,
    spreadZ = 0,
    shellType = 'chrysanthemum',
    colorHex = '#ffe48f',
    tailHex = '#ff8a14',
    accentHex = '#ff3698',
    scale = 1.25,
    seed = 1,
    refPos = null,
    silentLaunch = false,
  }) {
    const r = rockets[rocketCursor];
    rocketCursor = (rocketCursor + 1) % MAX_ROCKETS;
    const ax = Number(anchor?.x) || -420;
    const ay = (Number(anchor?.y) || WATER_Y) + 1.8;
    const az = Number(anchor?.z) || 650;
    const flightSec = 1.28 + hashFloat(seed, 9, 2) * 0.28;
    const g = 28.0;
    const safeH = Math.max(96, targetHeight);
    r.active = true;
    r.x = ax;
    r.y = ay;
    r.z = az;
    r.vx = spreadX / flightSec;
    r.vz = spreadZ / flightSec;
    r.vy = (safeH - ay + 0.5 * g * flightSec * flightSec) / flightSec;
    r.age = 0;
    r.flightSec = flightSec;
    r.shellType = shellType;
    r.colorHex = colorHex;
    r.tailHex = tailHex || colorHex;
    r.accentHex = accentHex;
    r.scale = scale;
    r.seed = seed;

    // 绑定一根优雅炽热的香槟金升空彗星丝带，拉出真实升空弧线！
    r.ribbonIdx = spawnRibbon({
      x: ax, y: ay, z: az,
      vx: r.vx, vy: r.vy, vz: r.vz,
      colA: _colGold,
      colB: _colAmber,
      width: 0.44 * Math.min(1.4, scale),
      life: flightSec + 0.18,
      drag: 1.0,
      gravity: g,
      sampleInterval: 0.032,
      alphaScale: 0.92,
      style: 3,
    });

    if (!silentLaunch && getScript().soundEnabled !== false && sound?.playGrandFireworkLaunch) {
      const dist = computePlayerDistance(ax, ay, az, refPos);
      sound.playGrandFireworkLaunch(dist, Math.min(1.35, scale));
    }
  }

  // =========================================================================
  // 双向不反字巨幅高空字阵（配左右对称伴舞礼花与流金扇炮！）
  // =========================================================================
  function spawnSkyFormation({
    text = '',
    icon = 'none',
    color = '#d0ff2e',
    accentColor = '#ff3698',
    holdSec = 14,
    scale = 1.15,
    center = null,
    refPos = null,
    isCountdown = false,
  }) {
    const script = getScript();
    const wc = center || script.wordCenter || DEFAULT_FIREWORK_PAYLOAD.show.script.wordCenter;
    const cx = Number(wc.x) || -255;
    const cy = Math.max(122, Number(wc.y) || 142);
    const cz = Number(wc.z) || 645;
    const widthM = Math.max(88, (Number(wc.widthM) || 96) * 1.14) * Math.max(0.55, Math.min(2.0, scale));

    wordAnchorGroup.position.set(cx, cy, cz);

    const pts = getSkyFormationPoints({
      text,
      icon,
      maxPoints: isCountdown ? (mobile ? 220 : 340) : (mobile ? 440 : 720),
    });
    if (!pts.length) return;

    hexToVividJewelInto(color, _colA);
    hexToVividJewelInto(accentColor || '#ffe48f', _colB);

    const n = Math.min(pts.length, MAX_WORD_PARTICLES);
    for (let i = 0; i < MAX_WORD_PARTICLES; i++) {
      if (i < n) {
        const p = pts[i];
        const i3 = i * 3;
        const tx = p.x * (widthM * 0.5);
        const ty = p.y * (widthM * 0.5);
        const tz = (hashFloat(i, n, 7) - 0.5) * 4.0;
        wordTarget[i3] = tx;
        wordTarget[i3 + 1] = ty;
        wordTarget[i3 + 2] = tz;
        wordPos[i3] = tx * 0.08;
        wordPos[i3 + 1] = ty * 0.08;
        wordPos[i3 + 2] = tz * 0.08;
        const col = p.bucket === 1 ? _colB : p.bucket === 2 ? _colGold : _colA;
        wordCol[i3] = col.r;
        wordCol[i3 + 1] = col.g;
        wordCol[i3 + 2] = col.b;
        wordSize[i] = isCountdown ? 7.6 : 5.4 * Math.max(0.88, scale);
        wordAlpha[i] = 1.0;
        wordTwinkle[i] = (i * 0.381966) % 0.99;
        wordAge[i] = 0;
        wordHold[i] = Math.max(1.2, holdSec);
        wordDriftX[i] = (hashFloat(i, 17, 3) - 0.5) * 5.2;
        wordDriftY[i] = -4.0 - hashFloat(i, 29, 5) * 3.6;
        wordActive[i] = 1;
      } else {
        wordActive[i] = 0;
        wordAlpha[i] = 0;
      }
    }
    wordHasActive = true;
    spawnSkyHalo(cx, cy, cz, _colA, widthM * 1.1, 0.72, 0.12);
    registerWaterReflection(cx, cy, cz, _colA, 0.85, 0.25);

    if (!isCountdown) {
      burstShell(cx - widthM * 0.82, cy - 16, cz + 10, 'chrysanthemum', accentColor || '#ff3698', '#9c3dff', '#ffe48f', 1.12, 701, refPos);
      burstShell(cx + widthM * 0.82, cy - 16, cz - 10, 'ring', color || '#d0ff2e', '#00f59b', '#ffe48f', 1.12, 709, refPos);
      const anchors = getEnabledAnchors();
      for (let ai = 0; ai < Math.min(2, anchors.length); ai++) {
        spawnRiverMineFan(anchors[ai], accentColor || '#ffe48f', color || '#ff3698', 1.08, 811 + ai);
      }
    }

    scheduleDelayedBurstSound(cx, cy, cz, isCountdown ? 'countdown' : 'word', refPos);
  }

  // =========================================================================
  // 16 拍电影级节奏乐句编排（有波浪、有双生对称、有签字巨弹、有黄金锦冠终章呼吸感！）
  // =========================================================================
  function resolveActAtElapsed(script, elapsedSec) {
    const acts = Array.isArray(script?.acts) && script.acts.length
      ? script.acts
      : DEFAULT_FIREWORK_PAYLOAD.show.script.acts;
    let cursor = 0;
    for (let i = 0; i < acts.length; i++) {
      const dur = Math.max(15, Number(acts[i].durationSec) || 60);
      if (elapsedSec < cursor + dur) {
        return {
          actIndex: i,
          act: acts[i],
          actLocalSec: Math.max(0, elapsedSec - cursor),
          actStartSec: cursor,
          actDurationSec: dur,
          totalDurationSec: acts.reduce((acc, a) => acc + Math.max(15, Number(a.durationSec) || 60), 0),
        };
      }
      cursor += dur;
    }
    return {
      actIndex: acts.length - 1,
      act: acts[acts.length - 1],
      actLocalSec: 0,
      actStartSec: cursor,
      actDurationSec: 0,
      totalDurationSec: cursor,
      finished: true,
    };
  }

  function pickCombo(act, phraseIdx, offset = 0) {
    const palette = Array.isArray(act?.palette) && act.palette.length ? act.palette : null;
    const preset = LUXURY_COMBOS[(phraseIdx + offset) % LUXURY_COMBOS.length];
    if (!palette || palette.length < 2) return preset;
    // 兼顾后台自定义配色与大师级撞色层次
    const head = palette[(phraseIdx + offset) % palette.length] || preset.head;
    const tail = palette[(phraseIdx + offset + 2) % palette.length] || preset.tail;
    return { head, tail, pistil: preset.pistil };
  }

  function stepChoreographyBeat(actInfo, beatIndex, script, refPos) {
    const { act, actIndex, actLocalSec, actDurationSec } = actInfo;
    const anchors = getEnabledAnchors();
    const shellTypes = Array.isArray(act.shellTypes) && act.shellTypes.length ? act.shellTypes : ['chrysanthemum', 'willow'];
    const globalIntensity = Math.max(0.45, Math.min(2.2, Number(script.intensity) || 1.35));
    const actDensity = Math.max(0.3, Math.min(2.5, Number(act.density) || 1.15));
    const combinedDensity = globalIntensity * actDensity;
    const globalScale = Math.max(0.65, Math.min(2.0, Number(script.scale) || 1.28));
    const hMin = Math.max(96, Number(script.heightMin) || 112);
    const hMax = Math.max(hMin + 40, Number(script.heightMax) || 218);

    const isGrandFinale = actIndex === (script.acts?.length || 4) - 1 && actDurationSec > 35 && actLocalSec >= actDurationSec - 35;
    const phaseBeat = ((beatIndex % 16) + 16) % 16;
    const phraseIdx = Math.floor(beatIndex / 16) + actIndex * 7;

    // 终幕最后 35 秒：万炮齐鸣·满天锦冠金雨大结局！
    if (isGrandFinale) {
      if (beatIndex % 2 === 0) {
        for (let a = 0; a < Math.min(3, anchors.length); a++) {
          const combo = a === 1 ? LUXURY_COMBOS[0] : pickCombo(act, beatIndex, a);
          launchRocket({
            anchor: anchors[a],
            targetHeight: hMin + (hMax - hMin) * (0.45 + hashFloat(beatIndex, a, 17) * 0.55),
            spreadX: (hashFloat(beatIndex, a, 29) - 0.5) * 150,
            spreadZ: (hashFloat(beatIndex, a, 37) - 0.5) * 65,
            shellType: a === 1 || beatIndex % 4 === 0 ? 'willow' : 'dahlia_strobe',
            colorHex: combo.head,
            tailHex: combo.tail,
            accentHex: combo.pistil,
            scale: globalScale * (a === 1 ? 1.24 : 1.08),
            seed: beatIndex * 43 + a * 11,
            refPos,
            silentLaunch: a > 0,
          });
        }
      }
      if (beatIndex % 4 === 0) {
        spawnRiverMineFan(anchors[beatIndex % anchors.length], '#ffe48f', '#ff3698', globalScale * 1.12, beatIndex * 19);
      }
      return;
    }

    // 第 0 拍：百米江面顺序扫射扇形流光排炮（0.09s 逐发延迟拉出丝滑光浪！）
    if (phaseBeat === 0) {
      const mainAnchor = anchors[phraseIdx % Math.min(2, anchors.length)];
      const combo = pickCombo(act, phraseIdx, 0);
      spawnRiverMineFan(mainAnchor, combo.head, combo.tail, globalScale * 1.08, beatIndex * 17 + actIndex);
      const fanN = Math.max(3, Math.round(7 * liveDetailScale));
      for (let f = 0; f < fanN; f++) {
        if (delayedLaunches.length >= 24) break;
        const u = fanN > 1 ? f / (fanN - 1) - 0.5 : 0;
        const cFan = f % 2 === 0 ? combo : pickCombo(act, phraseIdx, 2);
        delayedLaunches.push({
          fireAtSec: simClockSec + f * 0.085,
          opts: {
            anchor: mainAnchor,
            targetHeight: hMin + (hMax - hMin) * (0.28 + (1 - Math.abs(u) * 1.4) * 0.42),
            spreadX: u * 210,
            spreadZ: (hashFloat(beatIndex, f, 51) - 0.5) * 36,
            shellType: f === Math.floor(fanN / 2) ? 'willow' : 'chrysanthemum',
            colorHex: cFan.head,
            tailHex: cFan.tail,
            accentHex: cFan.pistil,
            scale: globalScale * (f === Math.floor(fanN / 2) ? 1.15 : 0.96),
            seed: beatIndex * 31 + f * 7 + actIndex * 997,
            refPos,
            silentLaunch: f > 1,
          },
        });
      }
      return;
    }

    // 第 4 拍 & 第 6 拍：南北双阵地对称齐射（构图极致规整震撼！）
    if (phaseBeat === 4 || (phaseBeat === 6 && combinedDensity >= 1.2)) {
      const combo = pickCombo(act, phraseIdx, phaseBeat === 4 ? 1 : 3);
      const stPick = phaseBeat === 4
        ? (shellTypes.includes('ring') && phraseIdx % 2 === 0 ? 'ring' : 'chrysanthemum')
        : 'dahlia_strobe';
      const pairCount = Math.min(anchors.length, 2);
      const h = hMin + (hMax - hMin) * (phaseBeat === 4 ? 0.55 : 0.72);
      for (let s = 0; s < pairCount; s++) {
        launchRocket({
          anchor: anchors[s],
          targetHeight: h,
          spreadX: (s === 0 ? -1 : 1) * 42,
          spreadZ: 0,
          shellType: stPick,
          colorHex: combo.head,
          tailHex: combo.tail,
          accentHex: combo.pistil,
          scale: globalScale * 1.14,
          seed: beatIndex * 53 + s * 19 + actIndex * 1009,
          refPos,
          silentLaunch: s > 0,
        });
      }
      // 窑埠远景阵地补景形成纵深层次
      if (anchors.length >= 3 && phaseBeat === 4) {
        const farCombo = pickCombo(act, phraseIdx, 4);
        launchRocket({
          anchor: anchors[2],
          targetHeight: hMin + (hMax - hMin) * 0.62,
          spreadX: (hashFloat(beatIndex, 2, 7) - 0.5) * 90,
          spreadZ: 0,
          shellType: 'chrysanthemum',
          colorHex: farCombo.head,
          tailHex: farCombo.tail,
          accentHex: farCombo.pistil,
          scale: globalScale * 1.05,
          seed: beatIndex * 61 + 7,
          refPos,
          silentLaunch: true,
        });
      }
      return;
    }

    // 第 8 拍：签字造型主秀（轮换 巨型双心 / 子母连环爆 / 银河三臂螺旋 / 大丽花银钻！）
    if (phaseBeat === 8) {
      const signatureOrder = ['heart', 'crossette', 'dahlia_strobe', 'spiral'];
      const chosen = signatureOrder[phraseIdx % signatureOrder.length];
      const combo = chosen === 'heart' ? LUXURY_COMBOS[2] : pickCombo(act, phraseIdx, 2);
      const centerAnchor = anchors[phraseIdx % Math.min(2, anchors.length)];
      spawnRiverMineFan(centerAnchor, combo.head, combo.pistil, globalScale * 0.95, beatIndex * 23);
      launchRocket({
        anchor: centerAnchor,
        targetHeight: hMin + (hMax - hMin) * 0.66,
        spreadX: (hashFloat(beatIndex, 8, 11) - 0.5) * 60,
        spreadZ: 0,
        shellType: chosen,
        colorHex: combo.head,
        tailHex: combo.tail,
        accentHex: combo.pistil,
        scale: globalScale * 1.24,
        seed: beatIndex * 71 + actIndex * 313,
        refPos,
        silentLaunch: false,
      });
      return;
    }

    // 第 12 拍：压轴高空巨型日本锦冠黄金垂柳（210m 漫天金丝缓降 5 秒，留出高级呼吸感！）
    if (phaseBeat === 12) {
      const goldAnchorCount = combinedDensity >= 1.45 ? Math.min(anchors.length, 3) : Math.min(anchors.length, 2);
      for (let gIdx = 0; gIdx < goldAnchorCount; gIdx++) {
        const accentCombo = pickCombo(act, phraseIdx, gIdx);
        launchRocket({
          anchor: anchors[gIdx],
          targetHeight: hMin + (hMax - hMin) * (0.78 + hashFloat(beatIndex, gIdx, 31) * 0.22),
          spreadX: (hashFloat(beatIndex, gIdx, 41) - 0.5) * 110,
          spreadZ: (hashFloat(beatIndex, gIdx, 47) - 0.5) * 55,
          shellType: 'willow',
          colorHex: accentCombo.head,
          tailHex: '#ff8a14',
          accentHex: accentCombo.pistil,
          scale: globalScale * 1.28,
          seed: beatIndex * 89 + gIdx * 17,
          refPos,
          silentLaunch: gIdx > 0,
        });
      }
      return;
    }

    // 其余过渡拍：按密度错落点缀 1 枚中高空礼花，低帧率池饱和时主动跳过避免正反馈雪崩
    if (phaseBeat === 2 || phaseBeat === 10 || (combinedDensity >= 1.5 && phaseBeat === 14)) {
      if (activeRibbonCount >= MAX_RIBBONS * 0.85) return;
      const fireProb = Math.min(0.95, combinedDensity * 0.58 * Math.min(1, liveDetailScale + 0.15));
      if (hashFloat(beatIndex, actIndex + 11, 101) > fireProb) return;
      const anchor = anchors[(beatIndex + actIndex) % anchors.length];
      const combo = pickCombo(act, beatIndex, 1);
      const stPick = shellTypes[Math.floor(hashFloat(beatIndex, actIndex + 3, 19) * shellTypes.length) % shellTypes.length];
      launchRocket({
        anchor,
        targetHeight: hMin + hashFloat(beatIndex, 3, actIndex + 41) * (hMax - hMin),
        spreadX: (hashFloat(beatIndex, 5, 61) - 0.5) * 130,
        spreadZ: (hashFloat(beatIndex, 9, 73) - 0.5) * 75,
        shellType: stPick === 'fan_sweep' ? 'chrysanthemum' : stPick,
        colorHex: combo.head,
        tailHex: combo.tail,
        accentHex: combo.pistil,
        scale: globalScale * (0.96 + hashFloat(beatIndex, 1, 83) * 0.28),
        seed: beatIndex * 53 + actIndex * 1009,
        refPos,
        silentLaunch: false,
      });
    }
  }

  // =========================================================================
  // 后台状态水合 & 实时点放指令（Live DJ Trigger）
  // =========================================================================
  function applyServerPayload(payload, serverNowMs = 0) {
    if (!payload || typeof payload !== 'object') return;
    const srvNow = Number(serverNowMs || payload.serverNowMs || 0);
    if (srvNow > 1_600_000_000_000) {
      const est = srvNow - Date.now();
      serverClockOffsetMs = serverClockOffsetMs === 0 ? est : serverClockOffsetMs * 0.5 + est * 0.5;
    }

    const nextRuntime = payload.runtime && typeof payload.runtime === 'object'
      ? { ...DEFAULT_FIREWORK_PAYLOAD.runtime, ...payload.runtime }
      : { ...currentPayload.runtime };
    const nextShow = payload.show && typeof payload.show === 'object'
      ? payload.show
      : currentPayload.show;
    const nextStart = Number(payload.effectiveStartAtMs);

    const newIdentity = `${nextShow?.id || ''}|${nextRuntime.mode}|${nextRuntime.playbackStartMs}|${nextRuntime.playbackOffsetSec}`;
    if (newIdentity !== lastPlaybackIdentity) {
      lastPlaybackIdentity = newIdentity;
      lastBeatKey = '';
      lastCountdownNum = -1;
      firedSkyCueKeys.clear();
      delayedLaunches.length = 0;
    }

    currentPayload = {
      runtime: nextRuntime,
      show: nextShow,
      effectiveStartAtMs: Number.isFinite(nextStart) ? nextStart : (Number(nextShow?.startAt) || 0),
    };
  }

  function triggerLiveCue(cue, refPos = null) {
    if (!cue || typeof cue !== 'object') return false;
    const kind = String(cue.kind || 'salvo');
    const anchors = getEnabledAnchors(cue.anchorIds);
    const script = getScript();

    if (kind === 'sky_word') {
      const text = String(cue.text || '网上柳州').trim();
      spawnSkyFormation({
        text,
        icon: cue.icon || 'star_ring',
        color: cue.color || '#d0ff2e',
        accentColor: cue.accentColor || '#ff3698',
        holdSec: Number(cue.holdSec) || 14,
        scale: Number(cue.scale) || 1.18,
        center: {
          x: Number.isFinite(Number(cue.x)) ? Number(cue.x) : script.wordCenter.x,
          y: Number.isFinite(Number(cue.y)) ? Math.max(122, Number(cue.y)) : script.wordCenter.y,
          z: Number.isFinite(Number(cue.z)) ? Number(cue.z) : script.wordCenter.z,
          widthM: Math.max(88, script.wordCenter.widthM || 96),
        },
        refPos,
      });
      liveCueBannerText = text ? `城主实时点放 · 「${text}」` : '城主实时点放 · 专属高空图腾';
      liveCueBannerUntilSec = simClockSec + 6.5;
      return true;
    }

    if (kind === 'waterfall') {
      const dur = Math.max(5, Math.min(180, Number(cue.durationSec) || 30));
      liveWaterfallUntilSec = Math.max(liveWaterfallUntilSec, simClockSec + dur);
      if (Array.isArray(cue.palette) && cue.palette.length) {
        liveWaterfallPalette = cue.palette;
      }
      liveCueBannerText = `城主实时点放 · 文惠桥熔金瀑布 (${dur}s)`;
      liveCueBannerUntilSec = simClockSec + 6.0;
      return true;
    }

    if (kind === 'otherworld_pulse') {
      if (cue.enabled === false) {
        liveOtherworldUntilSec = 0;
        liveCueBannerText = '城主关闭了临时里世界联动';
      } else {
        const dur = Math.max(10, Math.min(300, Number(cue.durationSec) || 90));
        liveOtherworldUntilSec = simClockSec + dur;
        liveCueBannerText = `城主实时点放 · 里世界极光巨鲸降临 (${dur}s)`;
      }
      liveCueBannerUntilSec = simClockSec + 6.0;
      return true;
    }

    if (kind === 'grand_burst') {
      const x = Number.isFinite(Number(cue.x)) ? Number(cue.x) : -420;
      const y = Number.isFinite(Number(cue.y)) ? Math.max(115, Number(cue.y)) : 162;
      const z = Number.isFinite(Number(cue.z)) ? Number(cue.z) : 650;
      burstShell(
        x, y, z,
        cue.shellType || 'chrysanthemum',
        cue.color || '#ff3698',
        cue.accentColor || '#2e8cff',
        '#ffe48f',
        Number(cue.scale) || 1.4,
        Math.floor(Date.now() % 100000),
        refPos
      );
      liveCueBannerText = '城主实时点放 · 200 米巨型丝带礼花绽放';
      liveCueBannerUntilSec = simClockSec + 4.5;
      return true;
    }

    // salvo：错峰波浪式巨型齐射 + 江面流金排炮！
    const count = Math.max(1, Math.min(24, Math.round(Number(cue.count) || 12)));
    const palette = Array.isArray(cue.palette) && cue.palette.length
      ? cue.palette
      : ['#ff3698', '#ffe48f', '#2e8cff', '#00f59b', '#ff2255'];
    const hMin = Math.max(108, Number(cue.heightMin) || 118);
    const hMax = Math.max(hMin + 40, Number(cue.heightMax) || 218);
    const sc = Math.max(1.12, Number(cue.scale) || 1.28);
    const baseSeed = Math.floor(Date.now() % 100000);
    for (let a = 0; a < anchors.length; a++) {
      spawnRiverMineFan(anchors[a], palette[a % palette.length], '#ffe48f', 1.1, baseSeed + a * 7);
    }
    for (let i = 0; i < count; i++) {
      const anchor = anchors[i % anchors.length];
      const h = hMin + hashFloat(baseSeed, i, 17) * (hMax - hMin);
      const combo = LUXURY_COMBOS[i % LUXURY_COMBOS.length];
      const fireDelay = Math.floor(i / anchors.length) * 0.14;
      const opts = {
        anchor,
        targetHeight: h,
        spreadX: (hashFloat(baseSeed, i, 29) - 0.5) * 175,
        spreadZ: (hashFloat(baseSeed, i, 43) - 0.5) * 85,
        shellType: cue.shellType === 'fan_sweep' ? (i % 2 === 0 ? 'chrysanthemum' : 'willow') : (cue.shellType || 'chrysanthemum'),
        colorHex: palette[i % palette.length] || combo.head,
        tailHex: palette[(i + 2) % palette.length] || combo.tail,
        accentHex: combo.pistil,
        scale: sc,
        seed: baseSeed + i * 19,
        refPos,
        silentLaunch: i > 3,
      };
      if (fireDelay <= 0.01) {
        launchRocket(opts);
      } else if (delayedLaunches.length < 32) {
        delayedLaunches.push({ fireAtSec: simClockSec + fireDelay, opts });
      }
    }
    liveCueBannerText = `城主实时点放 · ${count} 发城市级丝带礼花齐射`;
    liveCueBannerUntilSec = simClockSec + 5.0;
    return true;
  }

  function triggerLocalPreview(offsetSec = -10) {
    const now = getServerNowMs();
    applyServerPayload({
      ...currentPayload,
      runtime: {
        ...currentPayload.runtime,
        mode: 'force_play',
        playbackStartMs: now,
        playbackOffsetSec: Number(offsetSec) || 0,
        pausedAtSec: 0,
      },
    });
    return getState();
  }

  // =========================================================================
  // 每帧更新（主丝带物理 + 星钻火头 + 闪烁碎星 + 文惠桥连续熔金瀑流 + 柳江实时彩波倒影）
  // =========================================================================
  function update(dtRaw, { playerPos = null, camera: activeCam = null } = {}) {
    refreshLiveDetailScale(dtRaw);
    const dt = Math.min(0.05, Math.max(0.001, Number(dtRaw) || 0.016));
    simClockSec += dt;
    ribbonMat.uniforms.uTime.value = simClockSec;
    headMat.uniforms.uTime.value = simClockSec;
    sparkMat.uniforms.uTime.value = simClockSec;
    wordMat.uniforms.uTime.value = simClockSec;
    waterMirrorMat.uniforms.uTime.value = simClockSec;

    const refPos = playerPos || player?.position || activeCam?.position || camera?.position || null;
    const camForBillboard = activeCam || camera;
    if (camForBillboard?.position) {
      lastCamPosX = camForBillboard.position.x;
      lastCamPosY = camForBillboard.position.y;
      lastCamPosZ = camForBillboard.position.z;
    }

    const show = currentPayload?.show || DEFAULT_FIREWORK_PAYLOAD.show;
    const script = getScript();
    const runtime = currentPayload?.runtime || DEFAULT_FIREWORK_PAYLOAD.runtime;
    const nowMs = getServerNowMs();

    const acts = Array.isArray(script.acts) && script.acts.length ? script.acts : DEFAULT_FIREWORK_PAYLOAD.show.script.acts;
    const totalDurationSec = acts.reduce((acc, a) => acc + Math.max(15, Number(a.durationSec) || 60), 0);
    const countdownSecCfg = Math.max(0, Math.min(30, Math.round(Number(script.countdownSec) ?? 10)));
    const preshowLeadSec = Math.max(60, Math.round((Number(script.preshowLeadMin) || 15) * 60));

    let phase = 'idle';
    let elapsedSec = -99999;
    let secondsUntilStart = 0;
    const effectiveStartMs = Number(currentPayload.effectiveStartAtMs) || 0;

    if (runtime.mode === 'force_off' || !show?.enabled) {
      phase = 'idle';
    } else if (runtime.mode === 'paused') {
      phase = 'paused';
      elapsedSec = Number(runtime.pausedAtSec) || 0;
    } else if (runtime.mode === 'force_play' && runtime.playbackStartMs > 0) {
      elapsedSec = (nowMs - runtime.playbackStartMs) / 1000 + (Number(runtime.playbackOffsetSec) || 0);
      if (elapsedSec < 0) {
        phase = elapsedSec >= -countdownSecCfg ? 'countdown' : 'preshow';
        secondsUntilStart = Math.max(0, -elapsedSec);
      } else if (elapsedSec < totalDurationSec) {
        phase = 'playing';
      } else if (elapsedSec < totalDurationSec + 18) {
        phase = 'afterglow';
      } else {
        phase = 'idle';
      }
    } else if (runtime.mode === 'scheduled' && effectiveStartMs > 0) {
      elapsedSec = (nowMs - effectiveStartMs) / 1000;
      if (elapsedSec < -preshowLeadSec) {
        phase = 'idle';
        secondsUntilStart = Math.max(0, -elapsedSec);
      } else if (elapsedSec < -countdownSecCfg) {
        phase = 'preshow';
        secondsUntilStart = Math.max(0, -elapsedSec);
      } else if (elapsedSec < 0) {
        phase = 'countdown';
        secondsUntilStart = Math.max(0, -elapsedSec);
      } else if (elapsedSec < totalDurationSec) {
        phase = 'playing';
      } else if (elapsedSec < totalDurationSec + 18) {
        phase = 'afterglow';
      } else {
        phase = 'idle';
        secondsUntilStart = 0;
      }
    }

    let actInfo = null;
    let waterfallActive = simClockSec < liveWaterfallUntilSec;
    let waterfallColors = liveWaterfallPalette;
    let wantsNight = false;
    let wantsOtherworld = simClockSec < liveOtherworldUntilSec;
    let musicMood = 'off';
    const bpm = Math.max(70, Math.min(160, Number(script.bpm) || 120));

    if (phase === 'countdown') {
      wantsNight = Boolean(script.autoNight);
      musicMood = 'ambient';
      const cdNum = Math.ceil(-elapsedSec);
      if (cdNum >= 1 && cdNum <= countdownSecCfg && cdNum !== lastCountdownNum) {
        lastCountdownNum = cdNum;
        spawnSkyFormation({
          text: String(cdNum),
          icon: 'none',
          color: cdNum <= 3 ? '#ff2255' : '#ffe48f',
          accentColor: '#d0ff2e',
          holdSec: 0.92,
          scale: cdNum <= 3 ? 1.22 : 1.0,
          refPos,
          isCountdown: true,
        });
        const anchors = getEnabledAnchors();
        const a0 = anchors[cdNum % anchors.length];
        spawnRiverMineFan(a0, cdNum <= 3 ? '#ff2255' : '#ffe48f', '#ff8a14', 1.05, cdNum * 31);
        launchRocket({
          anchor: a0,
          targetHeight: 142,
          spreadX: (cdNum % 2 === 0 ? -1 : 1) * 72,
          spreadZ: 0,
          shellType: 'ring',
          colorHex: cdNum <= 3 ? '#ff2255' : '#22e8ff',
          tailHex: '#ffe48f',
          accentHex: '#d0ff2e',
          scale: 1.14,
          seed: cdNum * 97,
          refPos,
        });
      }
    } else if (phase === 'preshow') {
      wantsNight = Boolean(script.autoNight) && secondsUntilStart <= 360;
      lastCountdownNum = -1;
    } else if (phase === 'playing') {
      wantsNight = Boolean(script.autoNight);
      actInfo = resolveActAtElapsed(script, elapsedSec);
      if (actInfo && !actInfo.finished && actInfo.act) {
        const act = actInfo.act;
        musicMood = act.musicMood || 'festive';
        if (script.autoOtherworld && act.triggerOtherworld) {
          wantsOtherworld = true;
        }
        if (script.bridgeWaterfall && act.waterfall && actInfo.actLocalSec >= (Number(act.waterfallDelaySec) || 0)) {
          waterfallActive = true;
          waterfallColors = Array.isArray(act.palette) && act.palette.length ? act.palette : ['#ffe48f', '#ff9922'];
        }

        const beatSec = 60 / bpm;
        const beatIndex = Math.floor(elapsedSec / beatSec);
        const beatKey = `${actInfo.actIndex}:${beatIndex}`;
        if (beatKey !== lastBeatKey) {
          lastBeatKey = beatKey;
          stepChoreographyBeat(actInfo, beatIndex, script, refPos);
        }

        if (Array.isArray(act.skyCues)) {
          for (let ci = 0; ci < act.skyCues.length; ci++) {
            const cue = act.skyCues[ci];
            const cueKey = `${actInfo.actIndex}:${ci}:${cue.atSec}:${cue.text}`;
            if (actInfo.actLocalSec >= cue.atSec && actInfo.actLocalSec < cue.atSec + 3.0 && !firedSkyCueKeys.has(cueKey)) {
              firedSkyCueKeys.add(cueKey);
              spawnSkyFormation({
                text: cue.text,
                icon: cue.icon,
                color: cue.color || '#d0ff2e',
                accentColor: cue.accentColor || '#ff3698',
                holdSec: Number(cue.holdSec) || 14,
                scale: Number(cue.scale) || 1.15,
                refPos,
              });
            }
          }
        }
      }
    } else if (phase === 'paused') {
      wantsNight = Boolean(script.autoNight);
      actInfo = resolveActAtElapsed(script, Math.max(0, elapsedSec));
      musicMood = 'off';
    } else if (phase === 'afterglow') {
      wantsNight = Boolean(script.autoNight);
      musicMood = 'ambient';
    }

    // 冲刷延迟扇形排炮队列
    for (let i = delayedLaunches.length - 1; i >= 0; i--) {
      if (simClockSec >= delayedLaunches[i].fireAtSec) {
        const item = delayedLaunches[i];
        delayedLaunches.splice(i, 1);
        launchRocket(item.opts);
      }
    }

    if (sound?.updateFireworkShowMusic) {
      const musicActive =
        script.soundEnabled !== false &&
        (phase === 'playing' || phase === 'countdown') &&
        musicMood !== 'off';
      sound.updateFireworkShowMusic(musicActive, Math.max(0, elapsedSec), musicMood, bpm);
    }

    // 江面发光驳船
    const showRafts = Boolean(script.showBarges) && (phase !== 'idle' || waterfallActive || wordHasActive);
    const enabledAnchors = getEnabledAnchors();
    for (let i = 0; i < MAX_BARGES; i++) {
      const raft = bargeRafts[i];
      const anchor = enabledAnchors[i];
      if (showRafts && anchor) {
        raft.visible = true;
        const bob = Math.sin(simClockSec * 1.9 + i * 1.4) * 0.14;
        raft.position.set(anchor.x, (Number(anchor.y) || WATER_Y) + bob, anchor.z);
        raft.rotation.z = Math.sin(simClockSec * 1.3 + i) * 0.025;
      } else {
        raft.visible = false;
      }
    }
    if (showRafts) {
      bargeBeaconMat.opacity = 0.55 + 0.35 * Math.abs(Math.sin(simClockSec * 3.8));
    }

    // 飞行礼花弹（升空轨迹 + 轻微金尘火星）
    for (let i = 0; i < MAX_ROCKETS; i++) {
      const r = rockets[i];
      if (!r.active) continue;
      r.age += dt;
      r.x += r.vx * dt;
      r.y += r.vy * dt;
      r.z += r.vz * dt;
      r.vy -= 28.0 * dt;
      if (Math.random() < 0.55) {
        spawnSpark(
          r.x + (Math.random() - 0.5) * 0.8,
          r.y,
          r.z + (Math.random() - 0.5) * 0.8,
          (Math.random() - 0.5) * 4.5,
          -4.5 - Math.random() * 3.5,
          (Math.random() - 0.5) * 4.5,
          1.0, 0.86, 0.45,
          3.0, 0.48, 0.94, 7.5, false
        );
      }
      if (r.age >= r.flightSec) {
        r.active = false;
        burstShell(r.x, r.y, r.z, r.shellType, r.colorHex, r.tailHex, r.accentHex, r.scale, r.seed, refPos);
      }
    }

    // 二次爆裂子母弹（到点同步裂变成 6 向对称流光小星花！）
    for (let i = 0; i < MAX_CROSSETTES; i++) {
      const c = crossettes[i];
      if (!c.active) continue;
      c.age += dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.z += c.vz * dt;
      c.vy -= 14.0 * dt;
      if (c.age >= c.fuseSec) {
        c.active = false;
        hexToVividJewelInto(c.colorHex, _colA);
        hexToVividJewelInto(c.tailHex || '#ffe48f', _colB);
        const subN = mobile ? 6 : 8;
        for (let k = 0; k < subN; k++) {
          const a = (k / subN) * Math.PI * 2;
          const elev = k % 2 === 0 ? 0.52 : -0.42;
          const spd = 34 * c.scale;
          spawnRibbon({
            x: c.x, y: c.y, z: c.z,
            vx: Math.cos(a) * Math.cos(elev) * spd,
            vy: Math.sin(elev) * spd + 4,
            vz: Math.sin(a) * Math.cos(elev) * spd,
            colA: _colA,
            colB: _colB,
            width: 0.44 * c.scale,
            life: 1.25 + (k % 3) * 0.14,
            drag: 0.952,
            gravity: 12.0,
            sampleInterval: 0.036,
            alphaScale: 0.96,
            style: 2,
          });
        }
      }
    }

    // 文惠桥 450m 连续熔金丝幕瀑布发射（沿双侧桥外沿垂流直抵江面，低帧率平滑自适应节流防粒子池打满！）
    if (waterfallActive) {
      waterfallEmitAccum += dt;
      const emitRate = Math.max(96, Math.round(320 * liveDetailScale));
      const maxBatch = Math.max(10, Math.round(34 * liveDetailScale));
      const toEmit = Math.min(maxBatch, Math.floor(waterfallEmitAccum * emitRate));
      if (toEmit > 0) {
        waterfallEmitAccum = Math.min(0.08, waterfallEmitAccum - toEmit / emitRate);
        for (let e = 0; e < toEmit; e++) {
          const u = 0.04 + Math.random() * 0.92;
          const sideSign = (e % 2 === 0 ? 1 : -1) * 7.4;
          const perpX = -(WENHUI_END_Z - WENHUI_START_Z) / 458.0;
          const perpZ = (WENHUI_END_X - WENHUI_START_X) / 458.0;
          const bx = WENHUI_START_X + (WENHUI_END_X - WENHUI_START_X) * u + perpX * sideSign + (Math.random() - 0.5) * 1.6;
          const bz = WENHUI_START_Z + (WENHUI_END_Z - WENHUI_START_Z) * u + perpZ * sideSign + (Math.random() - 0.5) * 1.6;
          const by = WENHUI_DECK_Y + Math.sin(u * Math.PI) * WENHUI_CAMBER + 0.35;
          spawnRibbon({
            x: bx, y: by, z: bz,
            vx: (Math.random() - 0.5) * 0.85,
            vy: -3.2 - Math.random() * 2.2,
            vz: (Math.random() - 0.5) * 0.85,
            colA: _colGold,
            colB: _colAmber,
            width: 0.44 + Math.random() * 0.16,
            life: 1.65 + Math.random() * 0.45,
            drag: 0.994,
            gravity: 7.2,
            sampleInterval: 0.095, // 1.2s 长丝幕：从桥面完整直挂水面！
            alphaScale: 0.82,
            style: 4,
          });
        }
      }
      waterfallSoundAccum += dt;
      if (waterfallSoundAccum >= 1.85) {
        waterfallSoundAccum = 0;
        scheduleDelayedBurstSound((WENHUI_START_X + WENHUI_END_X) * 0.5, 4, (WENHUI_START_Z + WENHUI_END_Z) * 0.5, 'waterfall', refPos);
      }
    }

    // 推进所有连续曲率丝带物理 + 实时挤出面向相机的光学丝带三角形与伴生星钻火核（仅扫描 0..ribbonHighWater 并局部上传！）
    let anyRibbonDirty = false;
    let maxActiveRibbon = -1;
    let dirtyHighRibbon = -1;
    const scanRibbonEnd = Math.min(MAX_RIBBONS - 1, ribbonHighWater);
    const dt60 = dt * 60;
    const cxCam = lastCamPosX;
    const cyCam = lastCamPosY;
    const czCam = lastCamPosZ;

    for (let i = 0; i <= scanRibbonEnd; i++) {
      const bv = i * vertsPerRibbon;
      if (!rActive[i]) {
        if (rVertAlpha[bv] !== 0) {
          for (let k = 0; k < vertsPerRibbon; k++) {
            rVertAlpha[bv + k] = 0;
            const p3 = (bv + k) * 3;
            rVertPos[p3] = 0;
            rVertPos[p3 + 1] = -9999;
            rVertPos[p3 + 2] = 0;
          }
          headAlpha[i] = 0;
          anyRibbonDirty = true;
          dirtyHighRibbon = i;
        }
        continue;
      }

      anyRibbonDirty = true;
      dirtyHighRibbon = i;
      const age = rAge[i] + dt;
      rAge[i] = age;
      const life = rLife[i];
      if (age >= life) {
        rActive[i] = 0;
        activeRibbonCount = Math.max(0, activeRibbonCount - 1);
        if (i < ribbonFreeHint) ribbonFreeHint = i;
        headAlpha[i] = 0;
        for (let k = 0; k < vertsPerRibbon; k++) {
          rVertAlpha[bv + k] = 0;
        }
        continue;
      }
      maxActiveRibbon = i;

      const style = rStyle[i];
      const dragPow = Math.pow(rDrag[i], dt60);
      let vx = rVelX[i] * dragPow;
      let vy = rVelY[i] * dragPow - rGravity[i] * dt;
      let vz = rVelZ[i] * dragPow;
      let px = rPosX[i] + vx * dt;
      let py = rPosY[i] + vy * dt;
      let pz = rPosZ[i] + vz * dt;

      // 文惠桥瀑布丝带触水瞬间飞溅璀璨碎金水雾！
      if (style === 4 && py <= WATER_Y + 0.12) {
        py = WATER_Y + 0.12;
        if (vy < -2.0 && Math.random() < 0.65) {
          spawnSpark(
            px, WATER_Y + 0.25, pz,
            (Math.random() - 0.5) * 6.5,
            2.2 + Math.random() * 4.0,
            (Math.random() - 0.5) * 6.5,
            1.0, 0.84, 0.42,
            2.8, 0.55 + Math.random() * 0.35, 0.94, 11.5, true
          );
        }
        vy = Math.abs(vy) * 0.16;
        vx *= 1.25;
        vz *= 1.25;
      }

      rVelX[i] = vx;
      rVelY[i] = vy;
      rVelZ[i] = vz;
      rPosX[i] = px;
      rPosY[i] = py;
      rPosZ[i] = pz;

      const lifeT = age / life;
      // 锦冠垂柳 & 闪烁星爆沿途剥落闪烁银金微星，低帧率适当拉大洒星间隔保护微星池
      if ((style === 1 && lifeT > 0.25 && lifeT < 0.92) || (style === 2 && lifeT > 0.58 && lifeT < 0.92)) {
        rSparkAccum[i] += dt;
        const invScale = 1.0 / Math.max(0.45, liveDetailScale);
        const gap = (style === 1 ? 0.13 : 0.16) * invScale;
        if (rSparkAccum[i] >= gap) {
          rSparkAccum[i] = 0;
          const silver = style === 2 || lifeT > 0.72;
          spawnSpark(
            px, py, pz,
            vx * 0.18 + (Math.random() - 0.5) * 6.0,
            vy * 0.18 - 2.5,
            vz * 0.18 + (Math.random() - 0.5) * 6.0,
            silver ? 0.96 : rColBR[i],
            silver ? 0.96 : rColBG[i],
            silver ? 1.0 : rColBB[i],
            style === 1 ? 3.2 : 3.8,
            0.72 + Math.random() * 0.55,
            0.94,
            7.5,
            true
          );
        }
      }

      // 更新丝带历史轨迹环（C0 连续平滑无跳变）
      const hBase = i * RIBBON_PTS;
      rSampleAccum[i] += dt;
      const sampleIv = rSampleInterval[i];
      if (rSampleAccum[i] >= sampleIv) {
        rSampleAccum[i] -= sampleIv;
        for (let k = RIBBON_PTS - 1; k >= 2; k--) {
          rHistX[hBase + k] = rHistX[hBase + k - 1];
          rHistY[hBase + k] = rHistY[hBase + k - 1];
          rHistZ[hBase + k] = rHistZ[hBase + k - 1];
        }
        rHistX[hBase + 1] = rHistX[hBase];
        rHistY[hBase + 1] = rHistY[hBase];
        rHistZ[hBase + 1] = rHistZ[hBase];
      }
      rHistX[hBase] = px;
      rHistY[hBase] = py;
      rHistZ[hBase] = pz;

      const tailFrac = Math.min(1, rSampleAccum[i] / sampleIv);

      // 生命周期颜色优雅渐变（如皇家电蓝 → 紫荆洋红 / 香槟金 → 琥珀金）
      const morph = Math.max(0, Math.min(1, (lifeT - 0.16) / 0.56));
      const headR = rColAR[i] + (rColBR[i] - rColAR[i]) * morph;
      const headG = rColAG[i] + (rColBG[i] - rColAG[i]) * morph;
      const headB = rColAB[i] + (rColBB[i] - rColAB[i]) * morph;

      let baseAlpha = lifeT < 0.06 ? lifeT / 0.06 : Math.pow(1 - lifeT, style === 1 ? 1.08 : 1.32);
      if (style === 2 && lifeT > 0.52) {
        baseAlpha *= 0.45 + 0.55 * Math.abs(Math.sin(simClockSec * 24.0 + rPhase[i] * 50.0));
      }
      baseAlpha *= rAlphaScale[i];

      const rawWidth = rWidth[i];
      // 屏幕距离自适应光学线宽：每根丝带仅算 1 次距离并用快速 sqrt 替代 Math.hypot，大幅降低巅峰帧 CPU 耗时！
      const angMul = style === 4 ? 0.0014 : 0.0029;
      const maxWidth = rawWidth * (style === 4 ? 3.2 : 6.4);
      const hVdx = cxCam - px;
      const hVdy = cyCam - py;
      const hVdz = czCam - pz;
      const headDist = Math.max(12.0, Math.sqrt(hVdx * hVdx + hVdy * hVdy + hVdz * hVdz));
      const baseHalfW = Math.min(maxWidth, rawWidth + headDist * angMul) * (1.0 - 0.22 * lifeT);
      const invPtsMinus1 = 1 / (RIBBON_PTS - 1);

      for (let k = 0; k < RIBBON_PTS; k++) {
        let kx = rHistX[hBase + k];
        let ky = rHistY[hBase + k];
        let kz = rHistZ[hBase + k];
        if (k === RIBBON_PTS - 1) {
          kx += (rHistX[hBase + k - 1] - kx) * tailFrac;
          ky += (rHistY[hBase + k - 1] - ky) * tailFrac;
          kz += (rHistZ[hBase + k - 1] - kz) * tailFrac;
        }

        // 计算切线方向
        let tx, ty, tz;
        if (k === 0) {
          tx = kx - rHistX[hBase + 1];
          ty = ky - rHistY[hBase + 1];
          tz = kz - rHistZ[hBase + 1];
        } else {
          tx = rHistX[hBase + k - 1] - kx;
          ty = rHistY[hBase + k - 1] - ky;
          tz = rHistZ[hBase + k - 1] - kz;
        }
        let tSq = tx * tx + ty * ty + tz * tz;
        if (tSq < 1e-8) {
          tx = vx;
          ty = vy;
          tz = vz;
          tSq = tx * tx + ty * ty + tz * tz;
          if (tSq < 1e-8) {
            tx = 0; ty = 1; tz = 0; tSq = 1;
          }
        }
        const invT = 1 / Math.sqrt(tSq);
        tx *= invT; ty *= invT; tz *= invT;

        // 面向相机法线挤出
        const vdx = cxCam - kx;
        const vdy = cyCam - ky;
        const vdz = czCam - kz;
        let sx = ty * vdz - tz * vdy;
        let sy = tz * vdx - tx * vdz;
        let sz = tx * vdy - ty * vdx;
        const sSq = sx * sx + sy * sy + sz * sz;
        if (sSq < 1e-8) {
          sx = 1; sy = 0; sz = 0;
        } else {
          const invS = 1 / Math.sqrt(sSq);
          sx *= invS; sy *= invS; sz *= invS;
        }

        const u = k * invPtsMinus1;
        const halfW = baseHalfW * (1.0 - 0.84 * u);

        // 沿丝带从头部向尾部微染副色，层次极其迷人
        const tailTint = Math.min(1, u * 0.72);
        const cr = headR + (rColBR[i] - headR) * tailTint;
        const cg = headG + (rColBG[i] - headG) * tailTint;
        const cb = headB + (rColBB[i] - headB) * tailTint;

        const vA = bv + k * 2;
        const vB = vA + 1;
        const pA = vA * 3;
        const pB = vB * 3;

        rVertPos[pA] = kx + sx * halfW;
        rVertPos[pA + 1] = ky + sy * halfW;
        rVertPos[pA + 2] = kz + sz * halfW;
        rVertPos[pB] = kx - sx * halfW;
        rVertPos[pB + 1] = ky - sy * halfW;
        rVertPos[pB + 2] = kz - sz * halfW;

        rVertCol[pA] = cr; rVertCol[pA + 1] = cg; rVertCol[pA + 2] = cb;
        rVertCol[pB] = cr; rVertCol[pB + 1] = cg; rVertCol[pB + 2] = cb;
        rVertAlpha[vA] = baseAlpha;
        rVertAlpha[vB] = baseAlpha;
      }

      // 写入伴生星钻火核（高空丝带与升空彗星尖端缀一颗耀眼星钻，瀑布走丝绸质感无需大圆头）
      const h3 = i * 3;
      if (style !== 4) {
        headPos[h3] = px;
        headPos[h3 + 1] = py;
        headPos[h3 + 2] = pz;
        headCol[h3] = headR;
        headCol[h3 + 1] = headG;
        headCol[h3 + 2] = headB;
        headSize[i] = (style === 3 ? 6.2 : 5.4) * Math.max(0.75, rawWidth / 0.55) * (1.0 - lifeT * 0.35);
        headAlpha[i] = baseAlpha * (lifeT < 0.78 ? 1.0 : (1 - lifeT) / 0.22);
        headTwinkle[i] = (style === 2 && lifeT > 0.45 ? 1.0 : 0.0) + rPhase[i];
      } else {
        headAlpha[i] = 0;
      }
    }

    ribbonHighWater = maxActiveRibbon;
    if (maxActiveRibbon < 0) ribbonFreeHint = 0;
    const hasLiveRibbons = maxActiveRibbon >= 0;
    ribbonMesh.visible = hasLiveRibbons;
    headPoints.visible = hasLiveRibbons;
    if (hasLiveRibbons) {
      ribbonGeo.setDrawRange(0, (maxActiveRibbon + 1) * indicesPerRibbon);
      headGeo.setDrawRange(0, maxActiveRibbon + 1);
    }
    if (anyRibbonDirty && dirtyHighRibbon >= 0) {
      const uploadRibbons = dirtyHighRibbon + 1;
      const uploadVerts = uploadRibbons * vertsPerRibbon;
      setPartialUpload(rPosAttr, uploadVerts * 3);
      setPartialUpload(rColAttr, uploadVerts * 3);
      setPartialUpload(rAlphaAttr, uploadVerts);
      setPartialUpload(headPosAttr, uploadRibbons * 3);
      setPartialUpload(headColAttr, uploadRibbons * 3);
      setPartialUpload(headSizeAttr, uploadRibbons);
      setPartialUpload(headAlphaAttr, uploadRibbons);
      setPartialUpload(headTwinkleAttr, uploadRibbons);
    }

    // 推进闪烁星钻与瀑布碎金微星池（仅扫描 0..sparkHighWater 并局部上传！）
    let anySparkDirty = false;
    let maxActiveSpark = -1;
    let dirtyHighSpark = -1;
    const scanSparkEnd = Math.min(MAX_SPARKS - 1, sparkHighWater);
    for (let i = 0; i <= scanSparkEnd; i++) {
      if (!spActive[i]) continue;
      anySparkDirty = true;
      dirtyHighSpark = i;
      const age = spAge[i] + dt;
      spAge[i] = age;
      const life = spLife[i];
      if (age >= life) {
        spActive[i] = 0;
        spAlpha[i] = 0;
        activeSparkCount = Math.max(0, activeSparkCount - 1);
        if (i < sparkFreeHint) sparkFreeHint = i;
        continue;
      }
      maxActiveSpark = i;
      const i3 = i * 3;
      const dragPow = Math.pow(spDrag[i], dt60);
      spVel[i3] *= dragPow;
      spVel[i3 + 1] = spVel[i3 + 1] * dragPow - spGravity[i] * dt;
      spVel[i3 + 2] *= dragPow;
      spPos[i3] += spVel[i3] * dt;
      spPos[i3 + 1] += spVel[i3 + 1] * dt;
      spPos[i3 + 2] += spVel[i3 + 2] * dt;
      const t = age / life;
      spAlpha[i] = t < 0.08 ? t / 0.08 : Math.pow(1 - t, 1.35);
      spSize[i] = spBaseSize[i] * (1.0 - t * 0.35);
    }
    sparkHighWater = maxActiveSpark;
    if (maxActiveSpark < 0) sparkFreeHint = 0;
    sparkPoints.visible = maxActiveSpark >= 0;
    if (maxActiveSpark >= 0) {
      sparkGeo.setDrawRange(0, maxActiveSpark + 1);
    }
    if (anySparkDirty && dirtyHighSpark >= 0) {
      const uploadSparks = dirtyHighSpark + 1;
      setPartialUpload(spPosAttr, uploadSparks * 3);
      setPartialUpload(spColAttr, uploadSparks * 3);
      setPartialUpload(spSizeAttr, uploadSparks);
      setPartialUpload(spAlphaAttr, uploadSparks);
      setPartialUpload(spTwinkleAttr, uploadSparks);
    }

    // 极柔高空纯彩烟雾漫射晕更新
    for (let i = 0; i < MAX_HALOS; i++) {
      const h = haloPool[i];
      if (!h.active) continue;
      h.age += dt;
      if (h.age >= h.life) {
        h.active = false;
        h.mesh.visible = false;
        continue;
      }
      const t = h.age / h.life;
      const expand = 0.32 + 0.68 * (1 - Math.pow(1 - t, 3));
      const sc = h.maxScale * expand;
      h.mesh.scale.set(sc, sc, 1);
      h.mat.opacity = Math.pow(1 - t, 1.85) * h.peakAlpha;
      if (camForBillboard) {
        h.mesh.quaternion.copy(camForBillboard.quaternion);
      }
    }

    // 更新柳江实时多色水波倒影镜面
    const targetWfGlow = waterfallActive ? 0.92 + 0.08 * Math.sin(simClockSec * 5.2) : 0;
    waterfallGlowSmooth += (targetWfGlow - waterfallGlowSmooth) * Math.min(1, dt * 3.8);
    waterMirrorMat.uniforms.uWfIntensity.value = waterfallGlowSmooth;

    let anyWaterGlow = waterfallGlowSmooth > 0.01;
    const uPosArr = waterMirrorMat.uniforms.uBurstPos.value;
    const uColArr = waterMirrorMat.uniforms.uBurstCol.value;
    for (let i = 0; i < MAX_WATER_BURSTS; i++) {
      const wb = waterBursts[i];
      if (wb.active) {
        wb.energy = Math.max(0, wb.energy - wb.decay * dt);
        if (wb.energy <= 0.005) {
          wb.active = false;
          wb.energy = 0;
        } else {
          anyWaterGlow = true;
        }
      }
      uPosArr[i].set(wb.x, wb.y, wb.z, wb.energy);
      uColArr[i].set(wb.r, wb.g, wb.b);
    }
    waterMirrorMesh.visible = anyWaterGlow;

    // 双向不反字高空字阵
    wordPoints.visible = wordHasActive;
    if (wordHasActive) {
      if (camForBillboard) {
        const dx = camForBillboard.position.x - wordAnchorGroup.position.x;
        const dz = camForBillboard.position.z - wordAnchorGroup.position.z;
        wordAnchorGroup.rotation.y = Math.atan2(dx, dz);
      }
      let aliveCount = 0;
      for (let i = 0; i < MAX_WORD_PARTICLES; i++) {
        if (!wordActive[i]) continue;
        const age = wordAge[i] + dt;
        wordAge[i] = age;
        const hold = wordHold[i];
        const total = hold + 2.4;
        if (age >= total) {
          wordActive[i] = 0;
          wordAlpha[i] = 0;
          continue;
        }
        aliveCount++;
        const i3 = i * 3;
        if (age < 0.72) {
          const p = 1 - Math.pow(1 - age / 0.72, 3);
          wordPos[i3] = wordTarget[i3] * p;
          wordPos[i3 + 1] = wordTarget[i3 + 1] * p;
          wordPos[i3 + 2] = wordTarget[i3 + 2] * p;
          wordAlpha[i] = Math.min(1.0, age / 0.22);
        } else if (age < hold) {
          const sway = Math.sin(simClockSec * 2.4 + i * 0.13) * 0.32;
          wordPos[i3] = wordTarget[i3];
          wordPos[i3 + 1] = wordTarget[i3 + 1] + sway;
          wordPos[i3 + 2] = wordTarget[i3 + 2];
          wordAlpha[i] = 0.94 + 0.06 * Math.sin(simClockSec * 7.0 + i);
        } else {
          const fadeT = (age - hold) / 2.4;
          wordPos[i3] += wordDriftX[i] * dt;
          wordPos[i3 + 1] += wordDriftY[i] * dt;
          wordAlpha[i] = Math.max(0, 1 - fadeT * fadeT);
        }
      }
      wordHasActive = aliveCount > 0;
      wordGeo.attributes.position.needsUpdate = true;
      wordGeo.attributes.color.needsUpdate = true;
      wordGeo.attributes.aSize.needsUpdate = true;
      wordGeo.attributes.aAlpha.needsUpdate = true;
    }

    // 声光同步队列冲刷
    for (let i = pendingSounds.length - 1; i >= 0; i--) {
      if (simClockSec >= pendingSounds[i].fireAtSec) {
        const s = pendingSounds[i];
        pendingSounds.splice(i, 1);
        sound?.playGrandFireworkBurst?.(s.dist, s.style);
      }
    }

    // 更新状态快照
    const activeAct = actInfo?.act || null;
    cachedState.active = phase === 'countdown' || phase === 'playing' || phase === 'afterglow' || waterfallActive || wordHasActive;
    cachedState.inPreshow = phase === 'preshow' || (phase === 'idle' && secondsUntilStart > 0 && secondsUntilStart <= 12 * 3600);
    cachedState.phase = phase;
    cachedState.showId = show?.id || 'show_milestone_1000';
    cachedState.showName = show?.name || '千人龙城夜 · 柳江烟花盛典';
    cachedState.showSubtitle = show?.subtitle || '';
    cachedState.actIndex = actInfo ? actInfo.actIndex : -1;
    cachedState.actTitle = activeAct?.title || (phase === 'countdown' ? '全城倒计时' : '');
    cachedState.actSubtitle = activeAct?.subtitle || '';
    cachedState.actCount = acts.length;
    cachedState.elapsedSec = Math.max(0, elapsedSec);
    cachedState.durationSec = totalDurationSec;
    cachedState.countdownSec = countdownSecCfg;
    cachedState.countdownDisplay = phase === 'countdown' ? Math.max(1, Math.ceil(-elapsedSec)) : 0;
    cachedState.effectiveStartAtMs = effectiveStartMs;
    cachedState.secondsUntilStart = secondsUntilStart;
    cachedState.mode = runtime.mode;
    cachedState.wantsNight = wantsNight;
    cachedState.wantsOtherworld = wantsOtherworld;
    cachedState.musicMood = musicMood;
    cachedState.bpm = bpm;
    cachedState.giftPromo = script.giftPromo || DEFAULT_FIREWORK_PAYLOAD.show.script.giftPromo;
    cachedState.liveCueBanner = simClockSec < liveCueBannerUntilSec ? liveCueBannerText : '';
  }

  function getState() {
    return cachedState;
  }

  function dispose() {
    sound?.stopFireworkShowMusic?.();
    ribbonGeo.dispose();
    ribbonMat.dispose();
    headGeo.dispose();
    headMat.dispose();
    sparkGeo.dispose();
    sparkMat.dispose();
    wordGeo.dispose();
    wordMat.dispose();
    haloGeo.dispose();
    for (const h of haloPool) h.mat.dispose();
    softTintTex?.dispose?.();
    waterMirrorMesh.geometry.dispose();
    waterMirrorMat.dispose();
    bargeGeoDeck.dispose();
    bargeGeoTrim.dispose();
    bargeGeoBeacon.dispose();
    bargeDeckMat.dispose();
    bargeTrimMat.dispose();
    bargeBeaconMat.dispose();
    if (group.parent) group.parent.remove(group);
  }

  return {
    group,
    applyServerPayload,
    triggerLiveCue,
    triggerLocalPreview,
    update,
    getState,
    dispose,
  };
}
