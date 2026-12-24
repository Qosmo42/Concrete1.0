import { addSeat } from '../../RestSpots.js';
import { createLoungers } from './ShoreLounges.js';
import { createBeacon, createLightRail, createLightRig, createPanelRoof, createSpot } from './SignalFixtures.js';
import { VILLA_SPECS, MAIN_JETTY_SPINE, SOUTH_SPUR_SPINE } from './RiverPlan.js';
import * as THREE from 'three';
import { createBauhiniaLights } from './BauhiniaLights.js';
import { hasRoofDeck, fitWaterHouse } from './WaterHouses.js';
import { band, strip } from './TerraceKit.js';
import { jettySlab, jettyOutline } from './JettyDeck.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  LUOBOZHOU_PALETTE,
  createBaliWaveRoof,
  createSignBoardMesh,
  createCocktailGlass,
  createChampagneBucket,
  createBottleCluster,
  createTropicalHedgeBand,
  createInfinityPoolWaterMaterial,
  createChampagneTower,
  createStoneFireBowl,
  boxPart,
  cylPart,
  lathePart,
  torusPart,
  mergePartsWithColors,
} from './LuobozhouBarKit.js';

/**
 * 萝卜洲双层无边泳池、临江支桥和六间水屋。
 * POOL_FLOOR_Y = +0.34，高于 +0.22 的沙滩。四组入水阶梯使用连续的行走坡面。
 * 水屋室内和 03、06 号天台在 WaterHouses 内装配，再变换到岛内坐标。
 * 泳池焦散、瀑布和水花使用材质动画，无动态灯光。
 */

const DECK_Y = 1.84;        // 抬升巴厘白洞石无边泳池露台标高（相对岛面 ly=0，即世界 -0.36m）
const POOL_WATER_Y = 1.72;  // 上层蓝宝石主泳池水面标高（水深 1.38m，真可下水畅游！）
const LOWER_WATER_Y = 1.42; // 下层跌水无边泳池水面标高（0.30m 叠水瀑布落差，水深 1.08m！）
const POOL_FLOOR_Y = 0.34;  // 泳池白瓷松石池底标高（高于珊瑚沙 +0.22 与原生岛面 0.00，0 地形穿模！）
const SAND_Y = 0.22;        // 岛屿日光珊瑚白沙滩标高
const WATER_Y = -2.80;      // 百里柳江水面局部标高（世界 -5.00m）
export const JETTY_Y = -0.35;      // 马尔代夫水上栈桥标高（高于江面 2.45m）
const VILLA_Y = -0.25;      // 6 座临江水上 VIP 别墅甲板标高

// 3 座水中沉降圆形 VIP 卡座几何参数（与干区排除判定 1:1 共享单一真相源！）
const SUNKEN_PITS = Object.freeze([
  Object.freeze({
    id: 'center',
    cx: 0.0,
    cz: 54.4,
    radius: 3.20,
    openAngle: 0,
    isGrandCenter: true,
    stepRect: Object.freeze({ minX: -1.18, maxX: 1.18, minZ: 57.3, maxZ: 62.3 }),
    exitPt: Object.freeze({ lx: 0.0, ly: 1.82, lz: 58.9 }),
  }),
  Object.freeze({
    id: 'west',
    cx: -11.6,
    cz: 54.8,
    radius: 2.85,
    openAngle: -Math.PI * 0.5,
    isGrandCenter: false,
    stepRect: Object.freeze({ minX: -16.9, maxX: -14.2, minZ: 53.75, maxZ: 55.85 }),
    exitPt: Object.freeze({ lx: -15.6, ly: 1.82, lz: 54.8 }),
  }),
  Object.freeze({
    id: 'east',
    cx: 11.6,
    cz: 54.8,
    radius: 2.85,
    openAngle: Math.PI * 0.5,
    isGrandCenter: false,
    stepRect: Object.freeze({ minX: 14.2, maxX: 16.9, minZ: 53.75, maxZ: 55.85 }),
    exitPt: Object.freeze({ lx: 15.6, ly: 1.82, lz: 54.8 }),
  }),
]);

// 4 组宽幅水下入池缓步石梯（与 walkableRamps 及 samplePoolSwimAt 1:1 共享单一真相源！）
const SWIM_STAIR_SPECS = Object.freeze([
  Object.freeze({
    id: 'upper_w',
    basinId: 'upper_main',
    minX: -16.8,
    maxX: -14.0,
    minZ: 58.2,
    maxZ: 61.2,
    axis: 'x',
    yStart: DECK_Y,
    yEnd: POOL_FLOOR_Y,
    exitLocal: Object.freeze({ lx: -17.45, ly: DECK_Y, lz: 59.7 }),
  }),
  Object.freeze({
    id: 'upper_e',
    basinId: 'upper_main',
    minX: 14.0,
    maxX: 16.8,
    minZ: 58.2,
    maxZ: 61.2,
    axis: 'x',
    yStart: POOL_FLOOR_Y,
    yEnd: DECK_Y,
    exitLocal: Object.freeze({ lx: 17.45, ly: DECK_Y, lz: 59.7 }),
  }),
  Object.freeze({
    id: 'lower_w',
    basinId: 'lower_west',
    minX: -11.5,
    maxX: -8.5,
    minZ: 67.1,
    maxZ: 69.5,
    axis: 'z',
    yStart: POOL_FLOOR_Y,
    yEnd: DECK_Y,
    exitLocal: Object.freeze({ lx: -10.0, ly: DECK_Y, lz: 70.15 }),
  }),
  Object.freeze({
    id: 'lower_e',
    basinId: 'lower_east',
    minX: 8.5,
    maxX: 11.5,
    minZ: 67.1,
    maxZ: 69.5,
    axis: 'z',
    yStart: POOL_FLOOR_Y,
    yEnd: DECK_Y,
    exitLocal: Object.freeze({ lx: 10.0, ly: DECK_Y, lz: 70.15 }),
  }),
]);

// 可游泳水域定义（导出供 index.js / PlayerController 查阅）
const SWIMMABLE_ZONES = Object.freeze([
  Object.freeze({
    basinId: 'upper_main',
    minX: -16.8,
    maxX: 16.8,
    minZ: 47.5,
    maxZ: 62.2,
    waterLy: POOL_WATER_Y,
    floorLy: POOL_FLOOR_Y,
    deckLy: DECK_Y,
  }),
  Object.freeze({
    basinId: 'lower_west',
    minX: -16.8,
    maxX: -3.2,
    minZ: 63.6,
    maxZ: 69.5,
    waterLy: LOWER_WATER_Y,
    floorLy: POOL_FLOOR_Y,
    deckLy: DECK_Y,
  }),
  Object.freeze({
    basinId: 'lower_east',
    minX: 3.2,
    maxX: 16.8,
    minZ: 63.6,
    maxZ: 69.5,
    waterLy: LOWER_WATER_Y,
    floorLy: POOL_FLOOR_Y,
    deckLy: DECK_Y,
  }),
]);

// 栈桥分叉口坐标表（用于确保主栈道灯杆/矮灯柱绝不挡在任何支桥入口！）
const JETTY_JUNCTIONS = Object.freeze([
  [37.5, -12.0],
  [44.0, -11.5],
  [48.5, 1.5],
  [50.5, -13.8],
  [57.8, -27.0],
  [55.0, -44.0],
  [52.6, -56.5],
  [58.0, -66.5],
]);

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * 精确判定岛内局部坐标 (lx, lz, refLy) 是否位于可游泳巴厘无边泳池水域内。
 * 严格遵循 #109 协议：
 * - 在干区（3 座沉降圆形 VIP 卡座、踏步步道、池外露台、或 refLy > waterLy + 0.35 拱桥上空）返回 null；
 * - 在水域内返回 { inPool: true, basinId, waterLy, floorLy, deckLy, basinFloorLy, onSwimStairs, nearEdge, exitLocal }。
 */
export function samplePoolSwimAt(lx, lz, refLy = NaN) {
  let zone = null;
  for (let i = 0; i < SWIMMABLE_ZONES.length; i++) {
    const z = SWIMMABLE_ZONES[i];
    if (lx >= z.minX && lx <= z.maxX && lz >= z.minZ && lz <= z.maxZ) {
      zone = z;
      break;
    }
  }
  if (!zone) return null;

  // 高空保护：走在 2 座跨池拱桥或高出水面 > 0.35m 的踏步上时，绝不误触发落水游泳！
  if (Number.isFinite(refLy) && refLy > zone.waterLy + 0.35) {
    return null;
  }

  // 上层主池干区排除：3 座防水沉降 VIP 圆卡座 + 3 条干区踏步通道
  if (zone.basinId === 'upper_main') {
    for (let i = 0; i < SUNKEN_PITS.length; i++) {
      const pit = SUNKEN_PITS[i];
      const d = Math.hypot(lx - pit.cx, lz - pit.cz);
      if (d <= pit.radius + 0.08) return null;
      const sr = pit.stepRect;
      if (lx >= sr.minX && lx <= sr.maxX && lz >= sr.minZ && lz <= sr.maxZ) {
        return null;
      }
    }
  }

  // 检查是否处于 4 组水下入池缓步石梯上方，计算精确水下梯面高程 floorLy
  let floorLy = zone.floorLy;
  let onSwimStairs = false;
  let bestExitDist = Infinity;
  let bestExit = null;

  const considerExit = (dist, ex, ey, ez) => {
    if (dist < bestExitDist) {
      bestExitDist = dist;
      bestExit = { lx: ex, ly: ey, lz: ez };
    }
  };

  for (let i = 0; i < SWIM_STAIR_SPECS.length; i++) {
    const st = SWIM_STAIR_SPECS[i];
    if (st.basinId !== zone.basinId) continue;
    if (lx >= st.minX && lx <= st.maxX && lz >= st.minZ && lz <= st.maxZ) {
      const t =
        st.axis === 'x'
          ? clamp((lx - st.minX) / Math.max(1e-4, st.maxX - st.minX), 0, 1)
          : clamp((lz - st.minZ) / Math.max(1e-4, st.maxZ - st.minZ), 0, 1);
      floorLy = Math.max(zone.floorLy, st.yStart + (st.yEnd - st.yStart) * t);
      onSwimStairs = true;
      // 在水下梯面上按 Space 可直接顺梯口上岸
      const dTop =
        st.axis === 'x'
          ? Math.abs(lx - (st.yStart > st.yEnd ? st.minX : st.maxX))
          : Math.abs(lz - (st.yStart > st.yEnd ? st.minZ : st.maxZ));
      considerExit(Math.min(dTop, 1.15), st.exitLocal.lx, st.exitLocal.ly, st.exitLocal.lz);
    }
  }

  // 计算到最近干净无遮挡干区岸边（含上/下池四边与沉降卡座踏步入口）的距离与上岸落点
  if (zone.basinId === 'upper_main') {
    // 西池岸（避开西卡座踏步段时仍可直上西露台）
    considerExit(Math.abs(lx - zone.minX), zone.minX - 0.65, DECK_Y, clamp(lz, 48.2, 61.5));
    // 东池岸
    considerExit(Math.abs(zone.maxX - lx), zone.maxX + 0.65, DECK_Y, clamp(lz, 48.2, 61.5));
    // 南跌水观景堤（避开拱桥口时优先落在平坦观景堤上）
    const southExitX =
      Math.abs(lx + 5.8) < 1.35
        ? lx < -5.8
          ? -7.35
          : -4.25
        : Math.abs(lx - 5.8) < 1.35
          ? lx < 5.8
            ? 4.25
            : 7.35
          : clamp(lx, -16.2, 16.2);
    considerExit(Math.abs(zone.maxZ - lz), southExitX, DECK_Y, 62.9);
    // 北露台（避开中央水中游吧台 |lx| <= 3.9 与拱桥口 |lx ± 5.8| < 1.35！）
    if (Math.abs(lx) > 3.9) {
      const northExitX =
        Math.abs(lx + 5.8) < 1.35
          ? lx < -5.8
            ? -7.35
            : -4.25
          : Math.abs(lx - 5.8) < 1.35
            ? lx < 5.8
              ? 4.25
              : 7.35
            : clamp(lx, -16.2, 16.2);
      considerExit(Math.abs(lz - zone.minZ), northExitX, DECK_Y, 46.85);
    } else {
      // 游在水中吧台正前方按 Space 时，引导至吧台左右两侧干净北露台（绝不卡进吧台！）
      const sideX = lx < 0 ? -4.35 : 4.35;
      considerExit(Math.hypot(lx - sideX, lz - zone.minZ), sideX, DECK_Y, 46.85);
    }
    // 3 座水中卡座踏步侧边（游近踏步可一键跃上干区踏步通道！）
    for (let i = 0; i < SUNKEN_PITS.length; i++) {
      const pit = SUNKEN_PITS[i];
      const sr = pit.stepRect;
      const cxStep = clamp(lx, sr.minX, sr.maxX);
      const czStep = clamp(lz, sr.minZ, sr.maxZ);
      const dStep = Math.hypot(lx - cxStep, lz - czStep);
      considerExit(dStep, pit.exitPt.lx, pit.exitPt.ly, pit.exitPt.lz);
    }
  } else if (zone.basinId === 'lower_west') {
    considerExit(Math.abs(lx - zone.minX), zone.minX - 0.65, DECK_Y, clamp(lz, 64.2, 69.0));
    considerExit(Math.abs(zone.maxX - lx), -2.35, DECK_Y, clamp(lz, 64.2, 69.0));
    considerExit(Math.abs(zone.maxZ - lz), clamp(lx, -16.2, -3.8), DECK_Y, 70.15);
    considerExit(Math.abs(lz - zone.minZ), clamp(lx, -16.2, -3.8), DECK_Y, 62.9);
  } else {
    considerExit(Math.abs(zone.maxX - lx), zone.maxX + 0.65, DECK_Y, clamp(lz, 64.2, 69.0));
    considerExit(Math.abs(lx - zone.minX), 2.35, DECK_Y, clamp(lz, 64.2, 69.0));
    considerExit(Math.abs(zone.maxZ - lz), clamp(lx, 3.8, 16.2), DECK_Y, 70.15);
    considerExit(Math.abs(lz - zone.minZ), clamp(lx, 3.8, 16.2), DECK_Y, 62.9);
  }

  const nearEdge = onSwimStairs || bestExitDist <= 1.55;
  return {
    inPool: true,
    basinId: zone.basinId,
    waterLy: zone.waterLy,
    floorLy,
    basinFloorLy: zone.floorLy,
    deckLy: zone.deckLy,
    onSwimStairs,
    nearEdge,
    exitLocal: nearEdge ? bestExit : null,
  };
}

/**
 * 动态叠水瀑布帘 GLSL 着色器（上层泳池溢流倾泻入下层无边泳池，0 动态光源！）
 */
export function createWaterfallCurtainMaterial() {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uNightMix: { value: 0 },
      uClayMode: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform float uTime;
      uniform float uNightMix;
      uniform float uClayMode;
      void main() {
        if (uClayMode > 0.5) {
          gl_FragColor = vec4(0.88, 0.91, 0.93, 0.72);
          return;
        }
        float flow = vUv.y * 5.0 + uTime * 3.4;
        float streak1 = sin(vUv.x * 46.0 + sin(flow * 1.4) * 0.6) * 0.5 + 0.5;
        float streak2 = sin(vUv.x * 78.0 - flow * 2.1) * 0.5 + 0.5;
        float foam = smoothstep(0.55, 0.95, streak1 * 0.6 + streak2 * 0.4);
        float lipFoam = smoothstep(0.82, 1.0, vUv.y);
        float splashFoam = smoothstep(0.24, 0.0, vUv.y);

        vec3 dayAqua = vec3(0.24, 0.85, 0.86);
        vec3 nightAqua = vec3(0.32, 0.94, 0.96);
        vec3 base = mix(dayAqua, nightAqua, uNightMix);
        vec3 col = mix(base, vec3(0.98, 1.0, 1.0), clamp(foam * 0.58 + lipFoam * 0.88 + splashFoam * 0.92, 0.0, 1.0));
        col += vec3(0.10, 0.36, 0.38) * uNightMix;
        gl_FragColor = vec4(col, 0.88);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  mat.userData.skipAnimeOutline = true;
  return mat;
}

/**
 * 水上别墅下方江面暖金+翠青浅滩波光柔晕着色器（夜晚水面如碎金流淌，0 动态光源！）
 */
function createLagoonGlowWaterMaterial() {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uNightMix: { value: 0 },
      uClayMode: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform float uTime;
      uniform float uNightMix;
      uniform float uClayMode;
      void main() {
        if (uClayMode > 0.5) discard;
        vec2 c = vUv - 0.5;
        float dist = length(c) * 2.0;
        float radial = 1.0 - smoothstep(0.18, 1.0, dist);
        if (radial <= 0.01) discard;
        float rip = sin(dist * 14.0 - uTime * 2.0) * 0.5 + 0.5;
        vec3 dayTurq = vec3(0.22, 0.86, 0.85);
        vec3 nightGold = vec3(1.0, 0.82, 0.48);
        vec3 nightCyan = vec3(0.34, 0.95, 0.94);
        vec3 col = mix(dayTurq, mix(nightCyan, nightGold, smoothstep(0.65, 0.15, dist)), uNightMix);
        float alpha = radial * mix(0.38, 0.62, uNightMix) * (0.82 + rip * 0.18);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  mat.userData.skipAnimeOutline = true;
  return mat;
}

/**
 * 零 GC 对象池泳池水花与扩散涟漪 VFX 系统（支持本地与联机多位玩家同时在泳池嬉水，0 动态光源！）
 */
function createPoolSwimFxController() {
  const vfxGroup = new THREE.Group();
  vfxGroup.name = 'InfinityPoolSwimVfx';
  vfxGroup.userData.obstacle = false; // collision-allow-passthrough: pooled pool swim ripple & splash vfx

  const ringGeo = new THREE.RingGeometry(0.20, 0.31, 24);
  ringGeo.rotateX(-Math.PI * 0.5);
  const dropGeo = new THREE.OctahedronGeometry(0.062, 0);
  const dropMat = new THREE.MeshBasicMaterial({
    color: 0xf4ffff,
    transparent: true,
    opacity: 0.86,
    depthWrite: false,
  });
  dropMat.userData.skipAnimeOutline = true;

  const rings = [];
  const ringMats = [];
  for (let i = 0; i < 28; i++) {
    const rMat = new THREE.MeshBasicMaterial({
      color: i % 3 === 0 ? 0xa6fcf8 : 0xf4ffff,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    rMat.userData.skipAnimeOutline = true;
    ringMats.push(rMat);
    const m = new THREE.Mesh(ringGeo, rMat);
    m.visible = false;
    m.userData.obstacle = false; // collision-allow-passthrough: animated swim surface ripple ring
    m.userData.skipAnimeOutline = true;
    m.userData.skipPlanarReflection = true;
    m.userData.dynamicVfx = true;
    vfxGroup.add(m);
    rings.push({
      mesh: m,
      mat: rMat,
      active: false,
      age: 0,
      life: 1.2,
      startScale: 0.45,
      endScale: 3.4,
      baseOpacity: 0.72,
    });
  }

  const droplets = [];
  for (let i = 0; i < 40; i++) {
    const m = new THREE.Mesh(dropGeo, dropMat);
    m.visible = false;
    m.userData.obstacle = false; // collision-allow-passthrough: animated swim splash droplet
    m.userData.skipAnimeOutline = true;
    m.userData.skipPlanarReflection = true;
    m.userData.dynamicVfx = true;
    vfxGroup.add(m);
    droplets.push({
      mesh: m,
      active: false,
      age: 0,
      life: 0.6,
      vx: 0,
      vy: 0,
      vz: 0,
      baseY: POOL_WATER_Y,
      baseScale: 1.0,
    });
  }

  let ringCursor = 0;
  let dropCursor = 0;
  let rngState = 13579;
  const nextRand = () => {
    rngState = (rngState * 1664525 + 1013904223) >>> 0;
    return rngState / 4294967296;
  };

  const spawnRing = (lx, waterLy, lz, startScale, endScale, life, baseOpacity) => {
    const r = rings[ringCursor];
    ringCursor = (ringCursor + 1) % rings.length;
    r.active = true;
    r.age = 0;
    r.life = life;
    r.startScale = startScale;
    r.endScale = endScale;
    r.baseOpacity = baseOpacity;
    r.mesh.position.set(lx, waterLy + 0.025, lz);
    r.mesh.scale.setScalar(startScale);
    r.mat.opacity = baseOpacity;
    r.mesh.visible = true;
  };

  const spawnDroplets = (lx, waterLy, lz, count, speedScale = 1.0) => {
    for (let i = 0; i < count; i++) {
      const d = droplets[dropCursor];
      dropCursor = (dropCursor + 1) % droplets.length;
      const ang = nextRand() * Math.PI * 2;
      const horiz = (0.45 + nextRand() * 1.15) * speedScale;
      d.active = true;
      d.age = 0;
      d.life = 0.36 + nextRand() * 0.30;
      d.vx = Math.cos(ang) * horiz;
      d.vy = (1.35 + nextRand() * 1.65) * speedScale;
      d.vz = Math.sin(ang) * horiz;
      d.baseY = waterLy;
      d.baseScale = (0.75 + nextRand() * 0.75) * Math.min(1.35, speedScale);
      d.mesh.position.set(lx + Math.cos(ang) * 0.22, waterLy + 0.06, lz + Math.sin(ang) * 0.22);
      d.mesh.scale.setScalar(d.baseScale);
      d.mesh.visible = true;
    }
  };

  const actorTimers = new Map();

  function updateSwimRipple(actorId, lx, lz, waterLy = POOL_WATER_Y, speed = 0, isSprinting = false, triggerSplash = false, dt = 0.016) {
    if (!Number.isFinite(lx) || !Number.isFinite(lz)) return;
    const key = actorId || 'local';
    if (actorTimers.size > 64 && !actorTimers.has(key)) actorTimers.clear();
    let st = actorTimers.get(key);
    if (!st) {
      st = { ringCd: 0, dropCd: 0 };
      actorTimers.set(key, st);
    }

    const safeDt = clamp(Number(dt) || 0.016, 0, 0.1);
    const spd = Math.max(0, Number(speed) || 0);
    st.ringCd -= safeDt;
    st.dropCd -= safeDt;

    if (triggerSplash) {
      spawnRing(lx, waterLy, lz, 0.55, 5.2, 1.35, 0.88);
      spawnRing(lx, waterLy, lz, 0.25, 3.6, 1.05, 0.76);
      spawnDroplets(lx, waterLy, lz, 12, 1.25);
      st.ringCd = 0.22;
      st.dropCd = 0.22;
      return;
    }

    const ringInterval = isSprinting ? 0.16 : spd >= 0.35 ? 0.28 : 0.68;
    if (st.ringCd <= 0) {
      st.ringCd = ringInterval;
      if (isSprinting) {
        spawnRing(lx, waterLy, lz, 0.50, 4.4, 1.15, 0.78);
      } else if (spd >= 0.35) {
        spawnRing(lx, waterLy, lz, 0.45, 3.6, 1.25, 0.68);
      } else {
        spawnRing(lx, waterLy, lz, 0.38, 2.7, 1.45, 0.54);
      }
    }

    if ((spd >= 0.35 || isSprinting) && st.dropCd <= 0) {
      st.dropCd = isSprinting ? 0.14 : 0.28;
      spawnDroplets(lx, waterLy, lz, isSprinting ? 4 : 2, isSprinting ? 1.05 : 0.72);
    }
  }

  function tick(dt = 0.016) {
    const step = clamp(Number(dt) || 0.016, 0, 0.06);
    for (let i = 0; i < rings.length; i++) {
      const r = rings[i];
      if (!r.active) continue;
      r.age += step;
      if (r.age >= r.life) {
        r.active = false;
        r.mesh.visible = false;
        continue;
      }
      const u = r.age / r.life;
      const ease = 1 - Math.pow(1 - u, 2.1);
      r.mesh.scale.setScalar(r.startScale + (r.endScale - r.startScale) * ease);
      r.mat.opacity = r.baseOpacity * (1 - u) * (1 - u * 0.4);
    }

    for (let i = 0; i < droplets.length; i++) {
      const d = droplets[i];
      if (!d.active) continue;
      d.age += step;
      if (d.age >= d.life) {
        d.active = false;
        d.mesh.visible = false;
        continue;
      }
      d.vy -= 9.2 * step;
      d.mesh.position.x += d.vx * step;
      d.mesh.position.y += d.vy * step;
      d.mesh.position.z += d.vz * step;
      if (d.mesh.position.y < d.baseY - 0.06) {
        d.active = false;
        d.mesh.visible = false;
        continue;
      }
      const u = d.age / d.life;
      d.mesh.scale.setScalar(Math.max(0.05, d.baseScale * (1 - u * 0.75)));
      d.mesh.rotation.x += 5.5 * step;
      d.mesh.rotation.y += 4.2 * step;
    }
  }

  function dispose() {
    ringGeo.dispose();
    dropGeo.dispose();
    dropMat.dispose();
    for (let i = 0; i < ringMats.length; i++) ringMats[i].dispose();
  }

  return { group: vfxGroup, updateSwimRipple, tick, dispose };
}

function makeTravertineBox(w, h, d, x, y, z, mats, { walkable = true, obstacle = false, name = 'PoolSlab' } = {}) {
  const geo = new THREE.BoxGeometry(w, h, d);
  // 按真实米制重映射六面 UV（每 2.4m 重复一幅 512px 洞石板拼砖），彻底杜绝 55m 大平台贴图拉伸！
  const tileM = 2.4;
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const pz = pos.getZ(i);
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    if (ny > 0.5) {
      uv.setXY(i, (px + x) / tileM, (pz + z) / tileM);
    } else if (nx > 0.5) {
      uv.setXY(i, (pz + z) / tileM, (py + y) / tileM);
    } else {
      uv.setXY(i, (px + x) / tileM, (py + y) / tileM);
    }
  }
  uv.needsUpdate = true;
  const mesh = new THREE.Mesh(geo, mats.club.path);
  mesh.name = name;
  mesh.position.set(x, y, z);
  mesh.receiveShadow = true;
  mesh.castShadow = !walkable;
  mesh.userData.walkable = Boolean(walkable);
  if (obstacle) {
    mesh.userData.obstacle = true;
    mesh.userData.extraObstacle = true;
  } else {
    mesh.userData.obstacle = false; // collision-allow-passthrough: walkable travertine resort terrace slab
  }
  return mesh;
}

/**
 * 构建单个水中沉降圆形 VIP 卡座（白色大理石防水深墙直达池底 + 下沉浅橡木地板 + 弧形纯白沙发 + 精准弧墙 OBB）
 * 严格拆分 walkableParts（踏面/地板/入口台阶）与 solidObstacleParts（弧形防水围墙/沙发/圆桌），杜绝入口空气墙！
 */
function buildSunkenPoolPit({
  pit,
  mats,
  walkableParts,
  solidParts,
  glowParts,
  group,
  walkableRects,
  walkableRamps,
  obstacleBoxes,
}) {
  const { id, cx, cz, radius, openAngle, isGrandCenter } = pit;
  const pitFloorY = 1.44; // 坐入卡座后视线齐平 1.72m 蓝宝石泳池水面！
  const rimTopY = 1.92;   // 高出 1.72m 水面 20cm 的防水纯白大理石围沿
  const wallBottomY = POOL_FLOOR_Y - 0.04;
  const wallH = rimTopY - wallBottomY;
  const wallMidY = (rimTopY + wallBottomY) * 0.5;
  const segCount = 16;
  const stepAng = (Math.PI * 2) / segCount;

  // 下沉实心防水基座（直插池底 POOL_FLOOR_Y，游泳时水下观感完整厚实不悬空！）
  const pitFloorTopY = pitFloorY + 0.024;
  const baseH = pitFloorY - wallBottomY;
  walkableParts.push(
    cylPart(radius - 0.24, radius - 0.14, baseH, 20, cx, wallBottomY + baseH * 0.5, cz, LUOBOZHOU_PALETTE.teakLight),
    cylPart(radius - 0.42, radius - 0.42, 0.025, 20, cx, pitFloorY + 0.012, cz, LUOBOZHOU_PALETTE.whiteMarble)
  );
  // 中心圆形可行走区（使用精确半径贴合弧形沙发内沿，零方角侵入沙发、零陷脚！）
  const innerWalkR = Math.max(1.2, radius - 0.88);
  walkableRects.push({
    id: `lbz_pit_floor_${id}`,
    lx: cx,
    lz: cz,
    radius: innerWalkR,
    halfW: innerWalkR * 0.86,
    halfL: innerWalkR * 0.86,
    yaw: 0,
    y: pitFloorTopY,
    surfaceType: 'wood_deck',
  });

  // 入口平滑下沉缓坡（精确匹配 3 级径向踏步：外沿 r = radius+0.06 @ 1.82m -> 内沿 r = radius-0.90 @ 1.464m！）
  const entryDirX = Math.sin(openAngle);
  const entryDirZ = Math.cos(openAngle);
  const entryRun = 0.96;
  const entryOuterR = radius + 0.06;
  const entryMidR = entryOuterR - entryRun * 0.5;
  const entryCenterX = cx + entryDirX * entryMidR;
  const entryCenterZ = cz + entryDirZ * entryMidR;
  walkableRamps.push({
    id: `lbz_pit_entry_ramp_${id}`,
    lx: entryCenterX,
    lz: entryCenterZ,
    halfW: Math.abs(entryDirX) > 0.5 ? entryRun * 0.5 : 0.95,
    halfL: Math.abs(entryDirX) > 0.5 ? 0.95 : entryRun * 0.5,
    yaw: 0,
    yStart:
      Math.abs(entryDirX) > 0.5
        ? entryDirX < 0
          ? 1.82
          : pitFloorTopY
        : pitFloorTopY,
    yEnd:
      Math.abs(entryDirX) > 0.5
        ? entryDirX < 0
          ? pitFloorTopY
          : 1.82
        : 1.82,
    surfaceType: 'wood_deck',
    axis: Math.abs(entryDirX) > 0.5 ? 'x' : 'z',
  });

  // 外圈弧形防水白大理石围壁 + 浅橡木压顶 + 内部环绕纯白沙发 + 精准弧墙 OBB（跳过入口开口！）
  for (let i = 0; i < segCount; i++) {
    const a = i * stepAng;
    const diff = Math.atan2(Math.sin(a - openAngle), Math.cos(a - openAngle));
    const isEntry = Math.abs(diff) < 0.46;

    const sx = cx + Math.sin(a) * (radius - 0.16);
    const sz = cz + Math.cos(a) * (radius - 0.16);
    const arcLen = 2 * radius * Math.sin(stepAng * 0.5) + 0.08;

    if (isEntry) {
      // 入口 3 级等距径向防水下沉踏步（严格居中于 entryRamp 线性坡面，0 陷脚、0 浮空、0 空气墙！）
      const entrySteps = 3;
      const stepRadDepth = entryRun / entrySteps;
      for (let k = 0; k < entrySteps; k++) {
        const f = (k + 0.5) / entrySteps;
        const rStep = entryOuterR - f * entryRun;
        const yStep = THREE.MathUtils.lerp(1.82, pitFloorTopY, f);
        const stepBot = k === 0 ? wallBottomY : pitFloorY;
        const stepH = Math.max(0.06, yStep - stepBot);
        // Radial cuts meet on the same ray, including at the three entry sectors.
        const center = Math.PI * 0.5 - a;
        walkableParts.push(band(
          cx, cz, rStep - stepRadDepth * 0.5, rStep + stepRadDepth * 0.5, yStep, stepH,
          k % 2 === 0 ? LUOBOZHOU_PALETTE.whiteMarble : LUOBOZHOU_PALETTE.teakLight,
          center - stepAng * 0.5, center + stepAng * 0.5, 3
        ));
      }
      continue;
    }

    // 纯白巴厘大理石防水围墙（直插池底！）+ 浅蜜金橡木压顶
    solidParts.push(
      boxPart(arcLen, wallH, 0.34, sx, wallMidY, sz, LUOBOZHOU_PALETTE.whiteMarble, [0, a, 0]),
      boxPart(arcLen + 0.04, 0.065, 0.40, sx, rimTopY + 0.03, sz, LUOBOZHOU_PALETTE.teakLight, [0, a, 0])
    );

    // 1:1 弧形防水围墙与沙发合并精准 OBB（每隔 1 段全包覆，游泳者与步行者均无法穿墙！）
    const wallObbX = cx + Math.sin(a) * (radius - 0.44);
    const wallObbZ = cz + Math.cos(a) * (radius - 0.44);
    obstacleBoxes.push({
      id: `lbz_pit_${id}_wall_${i}`,
      lx: wallObbX,
      lz: wallObbZ,
      halfW: arcLen * 0.46,
      halfL: 0.42,
      yaw: a,
      yMin: POOL_FLOOR_Y,
      yMax: rimTopY + 0.25,
      tag: 'pool_pit_wall',
    });

    // 弧形水下柔和蒂芙尼青发光带（贴外壁水面下）
    glowParts.push(
      boxPart(
        arcLen,
        0.08,
        0.06,
        cx + Math.sin(a) * (radius + 0.02),
        POOL_WATER_Y - 0.08,
        cz + Math.cos(a) * (radius + 0.02),
        LUOBOZHOU_PALETTE.turquoiseBright,
        [0, a, 0]
      )
    );

    // 内部弧形纯白亚麻沙发座垫与靠背
    const seatR = radius - 0.68;
    const bx = cx + Math.sin(a) * seatR;
    const bz = cz + Math.cos(a) * seatR;
    const seatW = 2 * seatR * Math.sin(stepAng * 0.5) + 0.05;
    addSeat(group, bx - 0.094 * Math.sin(a), pitFloorY + 0.48, bz - 0.094 * Math.cos(a), a + Math.PI, '泳池卡座', {
      front: true,
    });
    solidParts.push(
      boxPart(seatW, 0.34, 0.64, bx, pitFloorY + 0.17, bz, LUOBOZHOU_PALETTE.teakLight, [0, a, 0]),
      boxPart(seatW, 0.14, 0.60, bx, pitFloorY + 0.41, bz, LUOBOZHOU_PALETTE.linen, [0, a, 0]),
      boxPart(
        seatW,
        0.34,
        0.16,
        cx + Math.sin(a) * (radius - 0.42),
        pitFloorY + 0.60,
        cz + Math.cos(a) * (radius - 0.42),
        LUOBOZHOU_PALETTE.linen,
        [0, a, 0]
      )
    );
    if (i % 2 === 0) {
      const pCol =
        i % 6 === 0
          ? LUOBOZHOU_PALETTE.coral
          : i % 4 === 0
            ? LUOBOZHOU_PALETTE.turquoise
            : LUOBOZHOU_PALETTE.turquoiseBright;
      solidParts.push(
        boxPart(
          0.36,
          0.22,
          0.14,
          cx + Math.sin(a) * (radius - 0.58),
          pitFloorY + 0.58,
          cz + Math.cos(a) * (radius - 0.58),
          pCol,
          [-0.18, a, 0]
        )
      );
    }
  }

  // 卡座中央低矮纯白圆形大理石酒桌
  const tableR = isGrandCenter ? 1.08 : 0.86;
  const tableTopY = pitFloorY + 0.52;
  solidParts.push(
    cylPart(tableR * 0.52, tableR * 0.64, 0.46, 14, cx, pitFloorY + 0.23, cz, LUOBOZHOU_PALETTE.travertine),
    cylPart(tableR, tableR * 0.96, 0.07, 18, cx, tableTopY - 0.035, cz, LUOBOZHOU_PALETTE.whiteMarble),
    torusPart(tableR, 0.025, 6, 20, cx, tableTopY - 0.01, cz, LUOBOZHOU_PALETTE.brass, [Math.PI * 0.5, 0, 0])
  );
  obstacleBoxes.push({
    id: `lbz_pit_table_${id}`,
    lx: cx,
    lz: cz,
    halfW: tableR * 0.82,
    halfL: tableR * 0.82,
    yaw: 0,
    yMin: pitFloorY,
    yMax: tableTopY + 0.9,
    tag: 'pool_pit_table',
  });

  // 桌上奢华陈设（中央坑：4 层发光晶莹香槟塔；左右坑：冰桶香槟 + 鸡尾酒 + 暖光桌灯）
  if (isGrandCenter) {
    const tower = createChampagneTower({ tiers: 4, scale: 1.15, mats });
    tower.position.set(cx, tableTopY, cz);
    group.add(tower);
    const tl1 = createBeacon({ height: 0.26, mats });
    tl1.position.set(cx - 0.68, tableTopY, cz + 0.40);
    const tl2 = createBeacon({ height: 0.26, mats });
    tl2.position.set(cx + 0.68, tableTopY, cz - 0.34);
    const cg1 = createCocktailGlass({ variant: 'sunset', mats });
    cg1.position.set(cx + 0.58, tableTopY, cz + 0.48);
    const cg2 = createCocktailGlass({ variant: 'bauhinia', mats });
    cg2.position.set(cx - 0.58, tableTopY, cz - 0.46);
    group.add(tl1, tl2, cg1, cg2);
  } else {
    const bucket = createChampagneBucket({ mats });
    bucket.position.set(cx, tableTopY, cz);
    const tl = createBeacon({ height: 0.24, mats });
    tl.position.set(cx + 0.45, tableTopY, cz + 0.20);
    const cg1 = createCocktailGlass({ variant: 'mojito', mats });
    cg1.position.set(cx - 0.45, tableTopY, cz + 0.24);
    const cg2 = createCocktailGlass({ variant: 'sunset', mats });
    cg2.position.set(cx - 0.16, tableTopY, cz - 0.46);
    group.add(bucket, tl, cg1, cg2);
  }
}

/**
 * 构建跨越蓝宝石无边泳池的优雅弧形浅竹白柱人行拱桥（上方 100% 畅走，下方 +0.86m 净空可畅游穿过！）
 */
function buildArchedPoolBridge({
  id,
  cx,
  zNorth = 47.4,
  zSouth = 62.3,
  width = 2.2,
  crownY = 2.86,
  mats,
  walkableParts,
  solidParts,
  thinRailParts,
  glowParts,
  walkableRects,
  walkableRamps,
  obstacleBoxes,
}) {
  const span = zSouth - zNorth;
  const hw = width * 0.5;
  const rampLen = 5.1;
  const zCrownN = zNorth + rampLen;
  const zCrownS = zSouth - rampLen;

  // 3 段平滑可行走坡面与桥顶平台（精确对齐 sampleBridgeY，零斜率拉偏！）
  walkableRamps.push(
    {
      id: `lbz_bridge_${id}_ramp_n`,
      lx: cx,
      lz: (zNorth + zCrownN) * 0.5,
      halfW: hw,
      halfL: rampLen * 0.5,
      yaw: 0,
      yStart: DECK_Y,
      yEnd: crownY,
      surfaceType: 'wood_deck',
      axis: 'z',
    },
    {
      id: `lbz_bridge_${id}_ramp_s`,
      lx: cx,
      lz: (zCrownS + zSouth) * 0.5,
      halfW: hw,
      halfL: rampLen * 0.5,
      yaw: 0,
      yStart: crownY,
      yEnd: DECK_Y,
      surfaceType: 'wood_deck',
      axis: 'z',
    }
  );
  walkableRects.push({
    id: `lbz_bridge_${id}_crown`,
    lx: cx,
    lz: (zCrownN + zCrownS) * 0.5,
    halfW: hw,
    halfL: (zCrownS - zCrownN) * 0.5 + 0.04,
    yaw: 0,
    y: crownY,
    surfaceType: 'wood_deck',
    clampEdges: true,
  });

  const sampleBridgeY = (z) => {
    if (z <= zNorth) return DECK_Y;
    if (z >= zSouth) return DECK_Y;
    if (z < zCrownN) return DECK_Y + ((z - zNorth) / rampLen) * (crownY - DECK_Y);
    if (z > zCrownS) return DECK_Y + ((zSouth - z) / rampLen) * (crownY - DECK_Y);
    return crownY;
  };

  // 拱桥踏板与弓形大梁放入 walkableParts（walkable=true, obstacle=false），彻底杜绝爬桥空气墙！
  const plankCount = 34;
  for (let i = 0; i < plankCount; i++) {
    const t = (i + 0.5) / plankCount;
    const z = zNorth + t * span;
    const y = sampleBridgeY(z);
    // Shared end sections keep the ramps flush with the flat crown.
    const from = zNorth + (i / plankCount) * span;
    const to = zNorth + ((i + 1) / plankCount) * span;
    const cuts = [from, ...[zCrownN, zCrownS].filter((v) => v > from && v < to), to];
    const line = (x) => cuts.map((v) => [x, v]);
    const finish = i % 2 === 0 ? LUOBOZHOU_PALETTE.teakLight : LUOBOZHOU_PALETTE.teak;
    walkableParts.push(strip(line(cx - hw), line(cx + hw), cuts.map(sampleBridgeY), 0.08, finish));
    if (i % 3 === 1) {
      glowParts.push(
        boxPart(0.06, 0.05, (span / plankCount) * 1.4, cx - hw - 0.02, y - 0.13, z, LUOBOZHOU_PALETTE.edison),
        boxPart(0.06, 0.05, (span / plankCount) * 1.4, cx + hw + 0.02, y - 0.13, z, LUOBOZHOU_PALETTE.edison)
      );
    }
  }

  for (const side of [-1, 1]) {
    const x = cx + side * (hw - 0.06);
    const stations = [zNorth, zCrownN, zCrownS, zSouth];
    const path = (dx) => stations.map((z) => [x + dx, z]);
    walkableParts.push(strip(
      path(-0.07), path(0.07), stations.map((z) => sampleBridgeY(z) - 0.04),
      0.22, LUOBOZHOU_PALETTE.bambooHoney
    ));
  }
  // 桥下水中支墩立柱（直落池底 POOL_FLOOR_Y = 0.34，4 根细圆墩精准 OBB，桥下中央 4.8m 宽水域畅游无阻！）
  for (const [pIdx, pz] of [
    [0, zCrownN - 0.5],
    [1, zCrownS + 0.5],
  ]) {
    const py = sampleBridgeY(pz) - 0.22;
    const colH = Math.max(0.4, py - POOL_FLOOR_Y);
    for (const side of [-1, 1]) {
      const px = cx + side * (hw - 0.12);
      solidParts.push(
        cylPart(0.12, 0.14, colH, 10, px, POOL_FLOOR_Y + colH * 0.5, pz, LUOBOZHOU_PALETTE.whiteMarble),
        cylPart(0.16, 0.18, 0.12, 10, px, POOL_FLOOR_Y + 0.06, pz, LUOBOZHOU_PALETTE.travertine)
      );
      obstacleBoxes.push({
        id: `lbz_bridge_${id}_pier_${pIdx}_${side < 0 ? 'w' : 'e'}`,
        lx: px,
        lz: pz,
        halfW: 0.18,
        halfL: 0.18,
        yaw: 0,
        yMin: POOL_FLOOR_Y,
        yMax: Math.min(DECK_Y + 0.02, py),
        tag: 'pool_bridge_pier',
      });
    }
  }

  // 两侧纯白建筑立柱 + 香槟黄铜顶帽 + 浅橡木扶手与纯白航海绳索 + 暖光柱头灯
  const postCount = 9;
  for (let i = 0; i < postCount; i++) {
    const t = i / (postCount - 1);
    const z = zNorth + 0.25 + t * (span - 0.50);
    const y = sampleBridgeY(z);
    for (const side of [-1, 1]) {
      const px = cx + side * (hw - 0.06);
      thinRailParts.push(
        boxPart(0.10, 0.96, 0.10, px, y + 0.48, z, LUOBOZHOU_PALETTE.whiteMarble),
        boxPart(0.14, 0.05, 0.14, px, y + 0.98, z, LUOBOZHOU_PALETTE.brass)
      );
      if (i === 0 || i === 4 || i === postCount - 1) {
        glowParts.push(boxPart(0.11, 0.16, 0.11, px, y + 1.08, z, LUOBOZHOU_PALETTE.edison));
        thinRailParts.push(boxPart(0.16, 0.04, 0.16, px, y + 1.18, z, LUOBOZHOU_PALETTE.whiteMarble));
      }
      if (i < postCount - 1) {
        const zNext = zNorth + 0.25 + ((i + 1) / (postCount - 1)) * (span - 0.50);
        const yNext = sampleBridgeY(zNext);
        const segLen = Math.hypot(zNext - z, yNext - y);
        const slope = Math.atan2(yNext - y, zNext - z);
        const mz = (z + zNext) * 0.5;
        const my = (y + yNext) * 0.5;
        thinRailParts.push(
          boxPart(0.08, 0.06, segLen + 0.04, px, my + 0.92, mz, LUOBOZHOU_PALETTE.teakLight, [-slope, 0, 0]),
          cylPart(0.026, 0.026, segLen + 0.02, 6, px, my + 0.54, mz, LUOBOZHOU_PALETTE.linen, [Math.PI * 0.5 - slope, 0, 0])
        );
      }
    }
  }

  // 左右护栏分 3 段随拱高贴合碰撞 OBB（中跨桥顶 yMin = crownY - 0.14 = 2.72m，高出 1.72m 水面整整 1.00m 净空，泳客畅游穿桥零阻挡！）
  const railSegs = [
    {
      suffix: 'n',
      z0: zNorth + 0.15,
      z1: zCrownN - 0.02,
      yMin: DECK_Y + 0.08,
      yMax: crownY + 1.15,
    },
    {
      suffix: 'mid',
      z0: zCrownN,
      z1: zCrownS,
      yMin: crownY - 0.14,
      yMax: crownY + 1.15,
    },
    {
      suffix: 's',
      z0: zCrownS + 0.02,
      z1: zSouth - 0.15,
      yMin: DECK_Y + 0.08,
      yMax: crownY + 1.15,
    },
  ];
  for (const side of [-1, 1]) {
    const sTag = side < 0 ? 'w' : 'e';
    for (const seg of railSegs) {
      obstacleBoxes.push({
        id: `lbz_bridge_${id}_rail_${sTag}_${seg.suffix}`,
        lx: cx + side * (hw + 0.04),
        lz: (seg.z0 + seg.z1) * 0.5,
        halfW: 0.12,
        halfL: Math.max(0.1, (seg.z1 - seg.z0) * 0.5),
        yaw: 0,
        yMin: seg.yMin,
        yMax: seg.yMax,
        tag: 'pool_bridge_rail',
      });
    }
  }
}

/**
 * 构建 1 座马尔代夫水上 VIP 酒吧别墅（局部坐标：-X 为栈道入口，+X 为悬挑临江双体船吊床网）
 * 1:1 零穿模、全家具（U型主沙发 + 南北贵妃翼 + 圆桌 + 立柱 + 屏风 + 护栏）精准碰撞！
 */
function buildOverWaterVilla({
  spec,
  mats,
  group,
  walkableRects,
  walkableRamps,
  obstacleBoxes,
  lagoonGlowGeos,
}) {
  const vGroup = new THREE.Group();
  vGroup.name = `OverWaterVilla_${spec.no}`;
  vGroup.position.set(spec.x, VILLA_Y, spec.z);
  vGroup.rotation.y = spec.yaw;
  group.add(vGroup);

  const cosY = Math.cos(spec.yaw);
  const sinY = Math.sin(spec.yaw);
  const toIsland = (vx, vz) => ({
    lx: spec.x + vx * cosY + vz * sinY,
    lz: spec.z - vx * sinY + vz * cosY,
  });

  const deckW = 8.2;
  const deckD = 7.2;
  const hw = deckW * 0.5;
  const hd = deckD * 0.5;
  const roofEaveY = 3.25;

  // 1) 日晒漂白浅橡木甲板 + 纯白大理石嵌边 + 悬挑临江双体船吊床网（全部 walkable=true, obstacle=false！）
  const deckParts = [
    boxPart(deckW, 0.24, deckD, 0, -0.12, 0, LUOBOZHOU_PALETTE.teakLight),
    boxPart(deckW + 0.18, 0.12, deckD + 0.18, 0, -0.24, 0, LUOBOZHOU_PALETTE.whiteMarble),
    boxPart(2.09, 0.14, 0.16, hw + 1.045, -0.09, -1.72, LUOBOZHOU_PALETTE.whiteMarble),
    boxPart(2.09, 0.14, 0.16, hw + 1.045, -0.09, 1.72, LUOBOZHOU_PALETTE.whiteMarble),
    boxPart(0.18, 0.14, 3.60, hw + 2.18, -0.09, 0, LUOBOZHOU_PALETTE.whiteMarble),
    // 亲水下河浅橡木泳梯（外挂在南缘外侧 +0.20m，绝不与护栏穿模！）
    boxPart(0.08, 2.55, 0.08, hw - 1.2, -1.35, hd + 0.18, LUOBOZHOU_PALETTE.teak),
    boxPart(0.08, 2.55, 0.08, hw - 0.5, -1.35, hd + 0.18, LUOBOZHOU_PALETTE.teak),
    boxPart(0.74, 0.05, 0.12, hw - 0.85, -0.55, hd + 0.18, LUOBOZHOU_PALETTE.teakLight),
    boxPart(0.74, 0.05, 0.12, hw - 0.85, -1.05, hd + 0.18, LUOBOZHOU_PALETTE.teakLight),
    boxPart(0.74, 0.05, 0.12, hw - 0.85, -1.55, hd + 0.18, LUOBOZHOU_PALETTE.teakLight),
    boxPart(0.74, 0.05, 0.12, hw - 0.85, -2.05, hd + 0.18, LUOBOZHOU_PALETTE.teakLight),
  ];

  // 双体船编织纯白航海绳网纵横格栅
  for (let ix = 0; ix < 7; ix++) {
    const nx = hw + 0.24 + ix * 0.30;
    deckParts.push(cylPart(0.016, 0.016, 3.36, 5, nx, -0.04, 0, LUOBOZHOU_PALETTE.linen, [Math.PI * 0.5, 0, 0]));
  }
  for (let iz = 0; iz < 10; iz++) {
    const nz = -1.52 + iz * 0.34;
    deckParts.push(cylPart(0.016, 0.016, 2.10, 5, hw + 1.10, -0.04, nz, LUOBOZHOU_PALETTE.linen, [0, 0, Math.PI * 0.5]));
  }

  // 8 根海滨浅橡木水中桩柱（桩顶嵌入甲板 12 厘米，配香槟拉丝铜装饰环）
  const pileH = 4.05;
  const pileCoords = [
    [-hw + 0.45, -hd + 0.45],
    [0, -hd + 0.45],
    [hw - 0.45, -hd + 0.45],
    [-hw + 0.45, hd - 0.45],
    [0, hd - 0.45],
    [hw - 0.45, hd - 0.45],
    [hw + 1.95, -1.60],
    [hw + 1.95, 1.60],
  ];
  for (const [px, pz] of pileCoords) {
    deckParts.push(
      cylPart(0.16, 0.19, pileH, 8, px, -pileH * 0.5 - 0.12, pz, LUOBOZHOU_PALETTE.cedar),
      torusPart(0.19, 0.032, 5, 12, px, -0.42, pz, LUOBOZHOU_PALETTE.brass, [Math.PI * 0.5, 0, 0])
    );
  }
  // 别墅中央浅米编织地毯（放在 walkable deckParts 中，绝对不能放进 obstacle=true solidParts 导致地板空气圈！）
  deckParts.push(cylPart(2.35, 2.40, 0.024, 20, 0.15, 0.012, 0, LUOBOZHOU_PALETTE.stoneLight));

  const deckMesh = new THREE.Mesh(mergePartsWithColors(deckParts, `VillaDeck_${spec.no}`), mats.club.bridges);
  deckMesh.receiveShadow = true;
  deckMesh.castShadow = true;
  deckMesh.userData.walkable = true;
  deckMesh.userData.obstacle = false; // collision-allow-passthrough: walkable over-water villa teak deck & hammock net
  vGroup.add(deckMesh);

  // 注册主甲板与悬挑吊床网可行走区
  walkableRects.push(
    {
      id: `lbz_villa_${spec.no}_deck`,
      lx: spec.x,
      lz: spec.z,
      halfW: hw,
      halfL: hd,
      yaw: spec.yaw,
      y: VILLA_Y,
      surfaceType: 'wood_deck',
      clampEdges: false,
    },
    {
      id: `lbz_villa_${spec.no}_hammock`,
      ...toIsland(hw + 1.10, 0),
      halfW: 1.15,
      halfL: 1.72,
      yaw: spec.yaw,
      y: VILLA_Y - 0.03,
      surfaceType: 'wood_deck',
      clampEdges: true,
    }
  );

  // 2) 四角纯净白大理石立柱 + Alila 入口格栅屏风 + 纯白奢华 VIP 卡座（1:1 精准无重叠 OBB！）
  const solidParts = [];
  const colPositions = [
    [-3.35, -2.85],
    [3.35, -2.85],
    [-3.35, 2.85],
    [3.35, 2.85],
  ];
  for (const [cx, cz] of colPositions) {
    solidParts.push(
      boxPart(0.36, 0.16, 0.36, cx, 0.08, cz, LUOBOZHOU_PALETTE.travertine),
      boxPart(0.24, roofEaveY, 0.24, cx, roofEaveY * 0.5, cz, LUOBOZHOU_PALETTE.whiteMarble),
      boxPart(0.28, 0.06, 0.28, cx, 0.22, cz, LUOBOZHOU_PALETTE.brass),
      boxPart(0.28, 0.06, 0.28, cx, roofEaveY - 0.18, cz, LUOBOZHOU_PALETTE.brass)
    );
    obstacleBoxes.push({
      id: `lbz_villa_${spec.no}_col_${cx > 0 ? 'e' : 'w'}_${cz > 0 ? 's' : 'n'}`,
      ...toIsland(cx, cz),
      halfW: 0.18,
      halfL: 0.18,
      yaw: spec.yaw,
      yMin: VILLA_Y,
      yMax: VILLA_Y + roofEaveY,
      tag: 'villa_column',
    });
  }

  // 极简白色檐口圈梁（仅浪翼顶别墅需独立圈梁；Alila 格栅顶自带挑檐内框，避免重面闪烁！）
  const villaNum = Number(spec.no) || 1;
  const isWaveRoof = villaNum % 2 === 1;
  if (isWaveRoof) {
    solidParts.push(
      boxPart(6.95, 0.18, 0.18, 0, roofEaveY - 0.08, -2.85, LUOBOZHOU_PALETTE.whiteMarble),
      boxPart(6.95, 0.18, 0.18, 0, roofEaveY - 0.08, 2.85, LUOBOZHOU_PALETTE.whiteMarble),
      boxPart(0.18, 0.18, 5.95, -3.35, roofEaveY - 0.08, 0, LUOBOZHOU_PALETTE.whiteMarble),
      boxPart(0.18, 0.18, 5.95, 3.35, roofEaveY - 0.08, 0, LUOBOZHOU_PALETTE.whiteMarble)
    );
  }

  // 入口两侧 Alila 浅橡木竖向格栅屏风（左右留出 2.6m 宽敞无阻入口！）
  for (const side of [-1, 1]) {
    const zStart = side * 1.48;
    for (let s = 0; s < 5; s++) {
      const sz = zStart + side * (s * 0.27);
      solidParts.push(boxPart(0.055, 2.25, 0.085, -3.35, 1.12, sz, LUOBOZHOU_PALETTE.bambooHoney));
    }
    solidParts.push(boxPart(0.12, 0.08, 1.24, -3.35, 2.26, side * 2.02, LUOBOZHOU_PALETTE.whiteMarble));
    obstacleBoxes.push({
      id: `lbz_villa_${spec.no}_screen_${side < 0 ? 'n' : 's'}`,
      ...toIsland(-3.35, side * 2.02),
      halfW: 0.14,
      halfL: 0.62,
      yaw: spec.yaw,
      yMin: VILLA_Y,
      yMax: VILLA_Y + 2.3,
      tag: 'villa_screen',
    });
  }

  fitWaterHouse({spec,vGroup,mats,toIsland,deckY:VILLA_Y,walkableRects,walkableRamps,obstacleBoxes});

  // 南北两侧极简白框玻璃+浅橡木护栏（紧贴甲板边缘 rz = ±3.46，零柱体重叠！）
  const thinParts = [];
  for (const side of [-1, 1]) {
    const rz = side * (hd - 0.14);
    thinParts.push(
      boxPart(deckW - 0.6, 0.07, 0.09, 0, 0.94, rz, LUOBOZHOU_PALETTE.teakLight),
      boxPart(deckW - 0.6, 0.05, 0.07, 0, 0.16, rz, LUOBOZHOU_PALETTE.whiteMarble)
    );
    for (let p = -3.6; p <= 3.61; p += 1.8) {
      thinParts.push(boxPart(0.08, 0.94, 0.08, p, 0.47, rz, LUOBOZHOU_PALETTE.whiteMarble));
    }
    obstacleBoxes.push({
      id: `lbz_villa_${spec.no}_rail_${side < 0 ? 'n' : 's'}`,
      ...toIsland(0, rz),
      halfW: hw - 0.25,
      halfL: 0.11,
      yaw: spec.yaw,
      yMin: VILLA_Y,
      yMax: VILLA_Y + 1.05,
      tag: 'villa_rail',
    });
  }

  const solidMesh = new THREE.Mesh(mergePartsWithColors(solidParts, `VillaSolid_${spec.no}`), mats.club.metal);
  solidMesh.castShadow = true;
  solidMesh.receiveShadow = true;
  solidMesh.userData.obstacle = true;
  solidMesh.userData.extraObstacle = true;
  vGroup.add(solidMesh);

  const thinMesh = new THREE.Mesh(mergePartsWithColors(thinParts, `VillaRails_${spec.no}`), mats.club.metal);
  thinMesh.userData.obstacle = true;
  thinMesh.userData.extraObstacle = true;
  thinMesh.userData.isThinBarrier = true;
  vGroup.add(thinMesh);

  // 低透明度江景玻璃护栏板（合批为单次 Draw Call）
  const glassGeos = [];
  for (const side of [-1, 1]) {
    const g = new THREE.BoxGeometry(deckW - 0.8, 0.72, 0.03);
    g.translate(0, 0.55, side * (hd - 0.14));
    glassGeos.push(g);
  }
  const mergedGlass = mergeGeometries(glassGeos, false);
  for (const g of glassGeos) g.dispose();
  if (mergedGlass) {
    const gm = new THREE.Mesh(mergedGlass, mats.club.guard);
    gm.userData.obstacle = true;
    gm.userData.isThinBarrier = true;
    vGroup.add(gm);
  }

  // 3) 双层天台、曲面帆顶与金属折板顶。
  let ceilingCenterY = roofEaveY + 0.10;
  if (hasRoofDeck(spec.no)) {
    ceilingCenterY = 3.2;
  } else if (isWaveRoof) {
    const waveRoof = createBaliWaveRoof({
      nightClub: true,
      width: 9.0,
      depth: 7.8,
      archHeight: villaNum === 3 ? 1.85 : 1.55,
      waveCount: 1,
      wingLift: 0.62,
      thickness: 0.18,
      style: villaNum === 3 ? 'butterfly' : 'white_sail',
      mats,
      addRibs: true,
      addGlowRibs: true,
    });
    const waveBaseY = villaNum === 3 ? roofEaveY + 0.16 : roofEaveY + 0.04;
    waveRoof.position.y = waveBaseY;
    vGroup.add(waveRoof);

    // 4 根精密接驳立柱支托：从四角柱头无缝延伸至曲面浪翼屋顶内底，杜绝屋顶悬空！
    const strutParts = [];
    for (const [cx, cz] of colPositions) {
      const underY = waveBaseY + (waveRoof.userData.getUndersideY?.(cx, cz) ?? 0.35);
      const strutH = Math.max(0.08, underY - roofEaveY + 0.06);
      strutParts.push(
        cylPart(0.085, 0.105, strutH, 8, cx, roofEaveY - 0.02 + strutH * 0.5, cz, LUOBOZHOU_PALETTE.bambooHoney),
        cylPart(0.125, 0.125, 0.05, 8, cx, underY - 0.02, cz, LUOBOZHOU_PALETTE.brass)
      );
    }
    const strutMesh = new THREE.Mesh(
      mergePartsWithColors(strutParts, `VillaRoofStruts_${spec.no}`),
      mats.club.metal
    );
    strutMesh.userData.obstacle = false; // collision-allow-passthrough: overhead roof-to-column bamboo connector struts
    vGroup.add(strutMesh);

    ceilingCenterY = waveBaseY + (waveRoof.userData.getUndersideY?.(0.52, 0) ?? 0.35);
  } else {
    const canopyY = roofEaveY + 0.14;
    vGroup.add(createPanelRoof({ width: 6.95, depth: 5.95, height: canopyY, cantilever: 1.05, mats }));
    ceilingCenterY = canopyY - 0.16;
  }

  // The lens sits below the actual soffit on all three roof profiles.
  const spot = createSpot({
    radius: 0.321,
    height: 0.44,
    cordLength: Math.max(0.18, ceilingCenterY - 2.86),
    color: villaNum % 2 ? 0xf06abe : 0x6bdeff,
    mats,
  });
  spot.position.set(0.52, 2.64, 0);
  vGroup.add(spot);
  const fins = [],
    lights = [];
  for (const [cx, cz] of colPositions) {
    const s = Math.sign(cx),
      f = Math.sign(cz);
    const x = cx - 0.143 * s,
      z = cz - 0.06 * f;
    fins.push(boxPart(0.17, roofEaveY - 0.16, 0.091, x, roofEaveY / 2, z, 0x344762));
    for (let j = 0; j < 3; j++) {
      lights.push(boxPart(0.034, 0.61, 0.044, x - s * 0.082, 0.72 + j * 0.89, z, s * f > 0 ? 0x46ddff : 0xff548c));
    }
  }
  for (const [parts, mat] of [
    [fins, mats.club.metal],
    [lights, mats.glowVertexBasic],
  ]) {
    const fin = new THREE.Mesh(mergePartsWithColors(parts, 'RoomFins'), mat);
    fin.userData.obstacle = false; // collision-allow-passthrough: lenses and trims flush with existing corner columns
    fin.userData.skipAnimeOutline = true;
    vGroup.add(fin);
  }

  // 5) 别墅入口现代巴厘白大理石×香槟金铭牌
  const plaque = createSignBoardMesh(
    {
      width: 1.02,
      height: 0.42,
      thickness: 0.05,
      doubleSided: false,
      signConfig: {
        cacheKey: `lbz_water_villa_plaque_${spec.no}_bali_v2`,
        width: 512,
        height: 204,
        style: 'river_sky',
        title: spec.name,
        subtitle: `${spec.no}   /   ${spec.theme}`,
      },
    },
    mats
  );
  plaque.position.set(-3.45, 1.92, -2.02);
  plaque.rotation.y = -Math.PI * 0.5;
  plaque.userData.obstacle = false; // collision-allow-passthrough: mounted villa brass nameplate
  vGroup.add(plaque);

  // 6) 甲板底部暖金反光灯带 + 别墅下方江面柔光倒影圆盘
  const underGlowParts = [
    boxPart(deckW - 0.8, 0.07, 0.07, 0, -0.32, -hd + 0.14, LUOBOZHOU_PALETTE.edison),
    boxPart(deckW - 0.8, 0.07, 0.07, 0, -0.32, hd - 0.14, LUOBOZHOU_PALETTE.edison),
    boxPart(0.07, 0.07, deckD - 0.8, hw - 0.14, -0.32, 0, LUOBOZHOU_PALETTE.edison),
  ];
  const underGlowMesh = new THREE.Mesh(
    mergePartsWithColors(underGlowParts, `VillaUnderGlow_${spec.no}`),
    mats.glowVertexBasic
  );
  underGlowMesh.userData.obstacle = false; // collision-allow-passthrough: villa under-deck ambient glow strip
  underGlowMesh.userData.skipAnimeOutline = true;
  vGroup.add(underGlowMesh);

  const wp = toIsland(1.2, 0);
  const wPadGeo = new THREE.PlaneGeometry(15.5, 13.5);
  wPadGeo.rotateX(-Math.PI * 0.5);
  wPadGeo.rotateY(spec.yaw);
  wPadGeo.translate(wp.lx, WATER_Y + 0.045, wp.lz);
  lagoonGlowGeos.push(wPadGeo);
}

/**
 * 构建抬升白洞石双层蓝宝石可游泳无边泳池俱乐部 + 马尔代夫 S 型 65m 临江水上 VIP 别墅群
 */
export function createInfinityPoolAndWaterVillas({ mats } = {}) {
  const group = new THREE.Group();
  group.name = 'LuobozhouInfinityPoolAndWaterVillas';

  const walkableRects = [];
  const walkableRamps = [];
  const obstacleBoxes = [];
  const animatedFireBowls = [];
  const animatedFloats = [];
  const ownedDisposables = [];

  const poolWaterMat = createInfinityPoolWaterMaterial();
  const waterfallMat = createWaterfallCurtainMaterial();
  const lagoonGlowMat = createLagoonGlowWaterMaterial();
  ownedDisposables.push(poolWaterMat, waterfallMat, lagoonGlowMat);

  const swimFx = createPoolSwimFxController();
  ownedDisposables.push(swimFx);

  // =========================================================================
  // PART A: 抬升白洞石双层蓝宝石可游泳无边泳池俱乐部 (lx ∈ [-28, +28], lz ∈ [+42, +76])
  // =========================================================================
  const poolGroup = new THREE.Group();
  poolGroup.name = 'SapphireInfinityPoolClub';
  group.add(poolGroup);
  poolGroup.add(swimFx.group);

  const slabBaseY = 0.16; // 扎实嵌进 SAND_Y(0.22) 以下 6cm，绝不悬空漏缝！
  const slabH = DECK_Y - slabBaseY;
  const slabMidY = (DECK_Y + slabBaseY) * 0.5;

  // 1) 六块严丝合缝零重面抬升洞石主露台（精准留出 33.6×14.7m 上泳池与 2×13.6×5.9m 下叠水泳池！）
  const deckSlabSpecs = [
    // 北侧泳池吧台与主阁衔接平台 (lx ∈ [-25.4, +25.4], lz ∈ [44.6, 47.5])
    { id: 'pool_deck_n', x: 0, z: 46.05, w: 50.8, d: 2.9 },
    // 南侧迎宾入场平台 (lx ∈ [-25.4, +25.4], lz ∈ [69.5, 73.4])
    { id: 'pool_deck_s', x: 0, z: 71.45, w: 50.8, d: 3.9 },
    // 西侧奢华日光浴卧榻主平台 (lx ∈ [-25.4, -16.8], lz ∈ [47.5, 69.5])
    { id: 'pool_deck_w', x: -21.1, z: 58.5, w: 8.6, d: 22.0 },
    // 东侧奢华日光浴卧榻主平台 (lx ∈ [+16.8, +25.4], lz ∈ [47.5, 69.5])
    { id: 'pool_deck_e', x: 21.1, z: 58.5, w: 8.6, d: 22.0 },
    // 中段横贯跌水溢流观景堤 (lx ∈ [-16.8, +16.8], lz ∈ [62.2, 63.6])
    { id: 'pool_weir_walk', x: 0, z: 62.9, w: 33.6, d: 1.4 },
    // 中央跨下层泳池迎宾石堤 (lx ∈ [-3.2, +3.2], lz ∈ [63.6, 69.5])
    { id: 'pool_center_causeway', x: 0, z: 66.55, w: 6.4, d: 5.9 },
  ];
  for (const s of deckSlabSpecs) {
    const m = makeTravertineBox(s.w, slabH, s.d, s.x, slabMidY, s.z, mats, {
      walkable: true,
      obstacle: false,
      name: `PoolSlab_${s.id}`,
    });
    poolGroup.add(m);
    walkableRects.push({
      id: `lbz_${s.id}`,
      lx: s.x,
      lz: s.z,
      halfW: s.w * 0.5,
      halfL: s.d * 0.5,
      yaw: 0,
      y: DECK_Y,
      surfaceType: 'stone_terrace',
    });
  }

  // 注册全部 3 个可游泳池底为 walkableRects (y = POOL_FLOOR_Y = +0.34，高于珊瑚沙 0.22 与岛面 0.00！)
  for (let i = 0; i < SWIMMABLE_ZONES.length; i++) {
    const z = SWIMMABLE_ZONES[i];
    walkableRects.push({
      id: `lbz_pool_floor_${z.basinId}`,
      lx: (z.minX + z.maxX) * 0.5,
      lz: (z.minZ + z.maxZ) * 0.5,
      halfW: (z.maxX - z.minX) * 0.5,
      halfL: (z.maxZ - z.minZ) * 0.5,
      yaw: 0,
      y: z.floorLy,
      surfaceType: 'pool_floor',
    });
  }

  // 严格分离：可行走踏面组 vs 垂直实体障碍组 vs 薄栏杆组 vs 发光槽组！
  const poolWalkableParts = [];
  const poolSolidParts = [];
  const poolThinRailParts = [];
  const poolGlowParts = [];

  // 2) 四向宽幅纯白巴厘大理石大台阶（SAND_Y 0.22 -> DECK_Y 1.84，11 级精细缓阶 rise=14.7cm，中点零误差、全部在 poolWalkableParts 零空气墙！）
  const stairSteps = 11;
  const stairRise = (DECK_Y - SAND_Y) / stairSteps;

  // 南侧 13.2m 宽白大理石大台阶 (lz ∈ [73.4, 76.0]) + 两侧白大理石护墙
  const southRun = 2.6;
  for (let s = 0; s < stairSteps; s++) {
    const topY = DECK_Y - (s + 0.5) * stairRise;
    const h = topY - slabBaseY;
    const sz = 73.4 + (s + 0.5) * (southRun / stairSteps);
    poolWalkableParts.push(
      boxPart(
        13.2,
        h,
        southRun / stairSteps + 0.03,
        0,
        slabBaseY + h * 0.5,
        sz,
        s % 2 === 0 ? LUOBOZHOU_PALETTE.whiteMarble : LUOBOZHOU_PALETTE.travertine
      )
    );
    if (s % 2 === 0) {
      poolGlowParts.push(
        boxPart(12.8, 0.035, 0.04, 0, topY - 0.02, sz + (southRun / stairSteps) * 0.5 + 0.01, LUOBOZHOU_PALETTE.edison)
      );
    }
  }
  for (const side of [-1, 1]) {
    poolSolidParts.push(
      boxPart(0.36, 1.15, southRun + 0.16, side * 6.78, SAND_Y + 0.575, 74.7, LUOBOZHOU_PALETTE.whiteMarble)
    );
    obstacleBoxes.push({
      id: `lbz_pool_stair_s_cheek_${side < 0 ? 'w' : 'e'}`,
      lx: side * 6.78,
      lz: 74.84,
      halfW: 0.22,
      halfL: 1.16,
      yaw: 0,
      yMin: SAND_Y,
      yMax: DECK_Y + 0.1,
      tag: 'pool_stair_cheek',
    });
  }
  walkableRamps.push({
    id: 'lbz_pool_stair_south',
    lx: 0,
    lz: 74.7,
    halfW: 6.55,
    halfL: southRun * 0.5,
    yaw: 0,
    yStart: DECK_Y,
    yEnd: SAND_Y,
    surfaceType: 'stone_terrace',
    axis: 'z',
  });

  // 北侧 13.2m 宽白大理石大台阶 (lz ∈ [42.0, 44.6])
  const northRun = 2.6;
  for (let s = 0; s < stairSteps; s++) {
    const topY = SAND_Y + (s + 0.5) * stairRise;
    const h = topY - slabBaseY;
    const sz = 42.0 + (s + 0.5) * (northRun / stairSteps);
    poolWalkableParts.push(
      boxPart(
        13.2,
        h,
        northRun / stairSteps + 0.03,
        0,
        slabBaseY + h * 0.5,
        sz,
        s % 2 === 0 ? LUOBOZHOU_PALETTE.whiteMarble : LUOBOZHOU_PALETTE.travertine
      )
    );
    if (s % 2 === 0) {
      poolGlowParts.push(
        boxPart(12.8, 0.035, 0.04, 0, topY - 0.02, sz - (northRun / stairSteps) * 0.5 - 0.01, LUOBOZHOU_PALETTE.edison)
      );
    }
  }
  for (const side of [-1, 1]) {
    poolSolidParts.push(
      boxPart(0.36, 1.15, northRun + 0.16, side * 6.78, SAND_Y + 0.575, 43.3, LUOBOZHOU_PALETTE.whiteMarble)
    );
    obstacleBoxes.push({
      id: `lbz_pool_stair_n_cheek_${side < 0 ? 'w' : 'e'}`,
      lx: side * 6.78,
      lz: 43.16,
      halfW: 0.22,
      halfL: 1.16,
      yaw: 0,
      yMin: SAND_Y,
      yMax: DECK_Y + 0.1,
      tag: 'pool_stair_cheek',
    });
  }
  walkableRamps.push({
    id: 'lbz_pool_stair_north',
    lx: 0,
    lz: 43.3,
    halfW: 6.55,
    halfL: northRun * 0.5,
    yaw: 0,
    yStart: SAND_Y,
    yEnd: DECK_Y,
    surfaceType: 'stone_terrace',
    axis: 'z',
  });

  // 东西两侧 4.6m 宽白大理石步梯（严格内收至 lx ∈ [±25.4, ±28.0]，11 级精确对齐零陷脚！）
  const sideRun = 2.6;
  for (const side of [-1, 1]) {
    for (let s = 0; s < stairSteps; s++) {
      const topY = DECK_Y - (s + 0.5) * stairRise;
      const h = topY - slabBaseY;
      const sx = side * (25.4 + (s + 0.5) * (sideRun / stairSteps));
      poolWalkableParts.push(
        boxPart(
          sideRun / stairSteps + 0.03,
          h,
          4.6,
          sx,
          slabBaseY + h * 0.5,
          58.5,
          s % 2 === 0 ? LUOBOZHOU_PALETTE.whiteMarble : LUOBOZHOU_PALETTE.travertine
        )
      );
      if (s % 2 === 0) {
        poolGlowParts.push(
          boxPart(0.04, 0.035, 4.3, sx + side * ((sideRun / stairSteps) * 0.5 + 0.01), topY - 0.02, 58.5, LUOBOZHOU_PALETTE.edison)
        );
      }
    }
    walkableRamps.push({
      id: `lbz_pool_stair_${side < 0 ? 'west' : 'east'}`,
      lx: side * 26.7,
      lz: 58.5,
      halfW: sideRun * 0.5,
      halfL: 2.25,
      yaw: 0,
      yStart: side < 0 ? SAND_Y : DECK_Y,
      yEnd: side < 0 ? DECK_Y : SAND_Y,
      surfaceType: 'stone_terrace',
      axis: 'x',
    });
  }

  // 抬升平台四周外墙实心挡壁碰撞 OBB（四面留出 4 座大台阶开口，确保外侧无法穿墙进入抬升台地、台上不误坠！）
  const podiumWallSpecs = [
    // 西外墙（避开西梯 z ∈ [56.0, 61.0]）
    { id: 'w_n', lx: -25.42, lz: 50.3, hw: 0.22, hl: 5.7 },
    { id: 'w_s', lx: -25.42, lz: 67.2, hw: 0.22, hl: 6.2 },
    // 东外墙（避开东梯 z ∈ [56.0, 61.0]）
    { id: 'e_n', lx: 25.42, lz: 50.3, hw: 0.22, hl: 5.7 },
    { id: 'e_s', lx: 25.42, lz: 67.2, hw: 0.22, hl: 6.2 },
    // 南外墙（避开南大梯 x ∈ [-6.8, +6.8]）
    { id: 's_w', lx: -16.1, lz: 73.42, hw: 9.3, hl: 0.22 },
    { id: 's_e', lx: 16.1, lz: 73.42, hw: 9.3, hl: 0.22 },
    // 北外墙（避开北大梯 x ∈ [-6.8, +6.8]）
    { id: 'n_w', lx: -16.1, lz: 44.58, hw: 9.3, hl: 0.22 },
    { id: 'n_e', lx: 16.1, lz: 44.58, hw: 9.3, hl: 0.22 },
  ];
  for (const pw of podiumWallSpecs) {
    obstacleBoxes.push({
      id: `lbz_pool_podium_${pw.id}`,
      lx: pw.lx,
      lz: pw.lz,
      halfW: pw.hw,
      halfL: pw.hl,
      yaw: 0,
      yMin: SAND_Y,
      yMax: DECK_Y + 0.95,
      tag: 'pool_podium_wall',
    });
    // 抬升台地底部温暖建筑洗墙灯带
    poolGlowParts.push(
      boxPart(
        pw.hw > pw.hl ? pw.hw * 1.92 : 0.06,
        0.07,
        pw.hl > pw.hw ? pw.hl * 1.92 : 0.06,
        pw.lx + (pw.id.startsWith('w') ? -0.14 : pw.id.startsWith('e') ? 0.14 : 0),
        SAND_Y + 0.14,
        pw.lz + (pw.id.startsWith('s') ? 0.14 : pw.id.startsWith('n') ? -0.14 : 0),
        LUOBOZHOU_PALETTE.amberGlow
      )
    );
  }

  // 3) 上下双层深水蓝宝石泳池瓷砖底床（y = 0.34）+ 纯白池沿压顶（避开拱桥口与入水梯口！）+ 水下蒂芙尼青发光槽 + 4 组水下入池缓步石梯！
  poolWalkableParts.push(
    // 上下双层池底瓷砖板（顶面精确 y = POOL_FLOOR_Y = 0.34，高于珊瑚沙 0.22，0 穿底！）
    boxPart(33.8, 0.18, 14.9, 0, POOL_FLOOR_Y - 0.09, 54.85, 0x2bc3c9),
    boxPart(13.8, 0.18, 6.1, -10.0, POOL_FLOOR_Y - 0.09, 66.55, 0x35cfd2),
    boxPart(13.8, 0.18, 6.1, 10.0, POOL_FLOOR_Y - 0.09, 66.55, 0x35cfd2),
    // 上泳池底精致浅白泳道水下拼缝装饰线
    boxPart(32.0, 0.015, 0.12, 0, POOL_FLOOR_Y + 0.008, 50.2, LUOBOZHOU_PALETTE.turquoiseBright),
    boxPart(32.0, 0.015, 0.12, 0, POOL_FLOOR_Y + 0.008, 59.5, LUOBOZHOU_PALETTE.turquoiseBright),
    // 纯白大理石池沿微抬压顶（按桥口与入水梯口精准分段，0 重面闪烁、0 空气墙！）
    // 北池沿：分 3 段避开 x = -5.8 与 +5.8 拱桥口
    boxPart(9.8, 0.06, 0.34, -11.9, DECK_Y + 0.02, 47.42, LUOBOZHOU_PALETTE.whiteMarble),
    boxPart(9.2, 0.06, 0.34, 0.0, DECK_Y + 0.02, 47.42, LUOBOZHOU_PALETTE.whiteMarble),
    boxPart(9.8, 0.06, 0.34, 11.9, DECK_Y + 0.02, 47.42, LUOBOZHOU_PALETTE.whiteMarble),
    // 西/东池沿（上泳池）：避开 z ∈ [58.2, 61.2] 入水梯口与 z ∈ [53.8, 55.8] 卡座踏步口
    boxPart(0.34, 0.06, 6.11, -16.88, DECK_Y + 0.02, 50.645, LUOBOZHOU_PALETTE.whiteMarble),
    boxPart(0.34, 0.06, 2.3, -16.88, DECK_Y + 0.02, 57.0, LUOBOZHOU_PALETTE.whiteMarble),
    boxPart(0.34, 0.06, 1.0, -16.88, DECK_Y + 0.02, 61.7, LUOBOZHOU_PALETTE.whiteMarble),
    boxPart(0.34, 0.06, 6.11, 16.88, DECK_Y + 0.02, 50.645, LUOBOZHOU_PALETTE.whiteMarble),
    boxPart(0.34, 0.06, 2.3, 16.88, DECK_Y + 0.02, 57.0, LUOBOZHOU_PALETTE.whiteMarble),
    boxPart(0.34, 0.06, 1.0, 16.88, DECK_Y + 0.02, 61.7, LUOBOZHOU_PALETTE.whiteMarble),
    // 下层池瀑布跌水溢流纯白大理石堰口唇边（贴在 weir 南外缘 z=63.64 杜绝与 weir 重面！）
    boxPart(12.8, 0.14, 0.14, -10.0, POOL_WATER_Y - 0.02, 63.62, LUOBOZHOU_PALETTE.whiteMarble),
    boxPart(12.8, 0.14, 0.14, 10.0, POOL_WATER_Y - 0.02, 63.62, LUOBOZHOU_PALETTE.whiteMarble)
  );

  // 4 组宽幅水下白大理石入池缓步阶梯（10 级 rise=15cm 精确中点齐平，零陷脚！）+ 水下亮青防滑踏边灯带 + 香槟金双侧入水扶手！
  for (let i = 0; i < SWIM_STAIR_SPECS.length; i++) {
    const st = SWIM_STAIR_SPECS[i];
    const spanW = st.maxX - st.minX;
    const spanD = st.maxZ - st.minZ;
    const cx = (st.minX + st.maxX) * 0.5;
    const cz = (st.minZ + st.maxZ) * 0.5;
    const nSteps = 10;
    for (let k = 0; k < nSteps; k++) {
      const t = (k + 0.5) / nSteps;
      const topY = st.yStart + (st.yEnd - st.yStart) * t;
      const h = Math.max(0.08, topY - POOL_FLOOR_Y);
      const col = k % 2 === 0 ? LUOBOZHOU_PALETTE.whiteMarble : LUOBOZHOU_PALETTE.travertine;
      if (st.axis === 'x') {
        const sx = st.minX + t * spanW;
        const stepLen = spanW / nSteps + 0.025;
        poolWalkableParts.push(boxPart(stepLen, h, spanD, sx, POOL_FLOOR_Y + h * 0.5, cz, col));
        if (k % 2 === 0) {
          poolGlowParts.push(
            boxPart(0.035, 0.03, spanD - 0.16, sx + (st.yStart > st.yEnd ? stepLen * 0.5 : -stepLen * 0.5), topY - 0.02, cz, LUOBOZHOU_PALETTE.turquoiseBright)
          );
        }
      } else {
        const sz = st.minZ + t * spanD;
        const stepLen = spanD / nSteps + 0.025;
        poolWalkableParts.push(boxPart(spanW, h, stepLen, cx, POOL_FLOOR_Y + h * 0.5, sz, col));
        if (k % 2 === 0) {
          poolGlowParts.push(
            boxPart(spanW - 0.16, 0.03, 0.035, cx, topY - 0.02, sz + (st.yStart > st.yEnd ? stepLen * 0.5 : -stepLen * 0.5), LUOBOZHOU_PALETTE.turquoiseBright)
          );
        }
      }
    }
    // 两侧优雅香槟拉丝铜入水小扶手（标明“可下水入池”视觉引导！）
    if (st.axis === 'x') {
      const topX = st.yStart > st.yEnd ? st.minX - 0.18 : st.maxX + 0.18;
      const midX = st.yStart > st.yEnd ? st.minX + 0.95 : st.maxX - 0.95;
      for (const rz of [st.minZ + 0.08, st.maxZ - 0.08]) {
        poolThinRailParts.push(
          cylPart(0.024, 0.024, 0.92, 6, topX, DECK_Y + 0.46, rz, LUOBOZHOU_PALETTE.brass),
          cylPart(0.024, 0.024, 0.95, 6, midX, POOL_WATER_Y + 0.12, rz, LUOBOZHOU_PALETTE.brass),
          boxPart(1.18, 0.042, 0.042, (topX + midX) * 0.5, DECK_Y + 0.68, rz, LUOBOZHOU_PALETTE.brass, [0, 0, st.yStart > st.yEnd ? -0.34 : 0.34])
        );
      }
    } else {
      const topZ = st.maxZ + 0.18;
      const midZ = st.maxZ - 0.85;
      for (const rx of [st.minX + 0.08, st.maxX - 0.08]) {
        poolThinRailParts.push(
          cylPart(0.024, 0.024, 0.92, 6, rx, DECK_Y + 0.46, topZ, LUOBOZHOU_PALETTE.brass),
          cylPart(0.024, 0.024, 0.90, 6, rx, LOWER_WATER_Y + 0.15, midZ, LUOBOZHOU_PALETTE.brass),
          boxPart(0.042, 0.042, 1.08, rx, DECK_Y + 0.66, (topZ + midZ) * 0.5, LUOBOZHOU_PALETTE.brass, [0.36, 0, 0])
        );
      }
    }
    walkableRamps.push({
      id: `lbz_pool_swim_stair_${st.id}`,
      lx: cx,
      lz: cz,
      halfW: spanW * 0.5,
      halfL: spanD * 0.5,
      yaw: 0,
      yStart: st.yStart,
      yEnd: st.yEnd,
      surfaceType: 'pool_stairs',
      axis: st.axis,
    });
  }

  // 泳池四周水下蒂芙尼青光 LED 发光凹槽
  poolGlowParts.push(
    boxPart(33.4, 0.08, 0.08, 0, POOL_WATER_Y - 0.12, 47.56, 0x7ef5f2),
    boxPart(33.4, 0.08, 0.08, 0, POOL_WATER_Y - 0.12, 62.14, 0x7ef5f2),
    boxPart(0.08, 0.08, 14.4, -16.74, POOL_WATER_Y - 0.12, 54.85, 0x7ef5f2),
    boxPart(0.08, 0.08, 14.4, 16.74, POOL_WATER_Y - 0.12, 54.85, 0x7ef5f2),
    boxPart(13.2, 0.07, 0.07, -10.0, LOWER_WATER_Y - 0.10, 69.44, 0x7ef5f2),
    boxPart(13.2, 0.07, 0.07, 10.0, LOWER_WATER_Y - 0.10, 69.44, 0x7ef5f2),
    boxPart(13.2, 0.07, 0.07, -10.0, LOWER_WATER_Y - 0.10, 63.66, 0x7ef5f2),
    boxPart(13.2, 0.07, 0.07, 10.0, LOWER_WATER_Y - 0.10, 63.66, 0x7ef5f2)
  );

  // 上层 33.6m × 14.7m 蓝宝石动态焦散可游泳池水面（精准抠出 3 座水中沉降干区圆形 VIP 卡座孔洞，100% 杜绝池水灌入下沉沙发坑！）
  const poolW = 33.6;
  const poolD = 14.7;
  const poolCz = 54.85;
  const upperWaterShape = new THREE.Shape();
  upperWaterShape.moveTo(-poolW * 0.5, -poolD * 0.5);
  upperWaterShape.lineTo(poolW * 0.5, -poolD * 0.5);
  upperWaterShape.lineTo(poolW * 0.5, poolD * 0.5);
  upperWaterShape.lineTo(-poolW * 0.5, poolD * 0.5);
  upperWaterShape.closePath();
  for (let i = 0; i < SUNKEN_PITS.length; i++) {
    const pit = SUNKEN_PITS[i];
    // After rotation.x = -PI/2 & translate(0, POOL_WATER_Y, poolCz): worldZ = poolCz - shapeY => shapeY = poolCz - pit.cz
    const hole = new THREE.Path();
    hole.absarc(pit.cx, poolCz - pit.cz, pit.radius - 0.14, 0, Math.PI * 2, true);
    upperWaterShape.holes.push(hole);
  }
  const upperWaterGeo = new THREE.ShapeGeometry(upperWaterShape, 24);
  // Normalize UVs to [0..1] x [0..1] so GLSL rim foam & turquoise edge glow match the full pool rectangle identically
  const uwPos = upperWaterGeo.attributes.position;
  const uwUv = upperWaterGeo.attributes.uv;
  if (uwPos && uwUv) {
    for (let vi = 0; vi < uwPos.count; vi++) {
      uwUv.setXY(vi, (uwPos.getX(vi) + poolW * 0.5) / poolW, (uwPos.getY(vi) + poolD * 0.5) / poolD);
    }
    uwUv.needsUpdate = true;
  }
  const upperWater = new THREE.Mesh(upperWaterGeo, poolWaterMat);
  upperWater.name = 'InfinityPoolUpperWater';
  upperWater.rotation.x = -Math.PI * 0.5;
  upperWater.position.set(0, POOL_WATER_Y, poolCz);
  upperWater.userData.obstacle = false; // collision-allow-passthrough: swimmable sapphire infinity pool water surface
  upperWater.userData.skipAnimeOutline = true;
  poolGroup.add(upperWater);

  // 下层左右两翼可游泳无边池水面 + 叠水瀑布帘 + 靠边雕塑莲花铜钵（腾出宽阔下层游泳区！）
  for (const side of [-1, 1]) {
    const lWater = new THREE.Mesh(new THREE.PlaneGeometry(13.6, 5.9, 16, 8), poolWaterMat);
    lWater.rotation.x = -Math.PI * 0.5;
    lWater.position.set(side * 10.0, LOWER_WATER_Y, 66.55);
    lWater.userData.obstacle = false; // collision-allow-passthrough: swimmable lower infinity pool water surface
    lWater.userData.skipAnimeOutline = true;
    poolGroup.add(lWater);

    // 瀑布跌水幕布（从上层 1.72m 溢流堰倾泻而下至下层 1.42m 泳池水面！）
    const wf = new THREE.Mesh(new THREE.PlaneGeometry(12.6, 0.42), waterfallMat);
    wf.position.set(side * 10.0, (POOL_WATER_Y + LOWER_WATER_Y) * 0.5 + 0.02, 63.70);
    wf.rotation.x = -0.16;
    wf.userData.obstacle = false; // collision-allow-passthrough: cascading infinity pool waterfall curtain
    wf.userData.skipAnimeOutline = true;
    poolGroup.add(wf);

    // 雕塑纯白大理石+香槟铜莲花水钵（立于中央石堤两侧水边装饰墩上，绝不挡泳道！）
    const bx = side * 3.85;
    const bz = 64.55;
    const pedH = DECK_Y - POOL_FLOOR_Y + 0.16;
    poolSolidParts.push(
      cylPart(0.36, 0.44, pedH, 12, bx, POOL_FLOOR_Y + pedH * 0.5, bz, LUOBOZHOU_PALETTE.whiteMarble),
      lathePart(
        [
          [0.22, 0.0],
          [0.58, 0.14],
          [0.64, 0.26],
          [0.52, 0.26],
          [0.14, 0.12],
        ],
        14,
        bx,
        DECK_Y + 0.14,
        bz,
        LUOBOZHOU_PALETTE.brass
      )
    );
    poolGlowParts.push(cylPart(0.32, 0.18, 0.11, 10, bx, DECK_Y + 0.34, bz, LUOBOZHOU_PALETTE.edison));
    obstacleBoxes.push({
      id: `lbz_pool_urn_${side < 0 ? 'w' : 'e'}`,
      lx: bx,
      lz: bz,
      halfW: 0.58,
      halfL: 0.58,
      yaw: 0,
      yMin: POOL_FLOOR_Y,
      yMax: DECK_Y + 0.75,
      tag: 'pool_lotus_urn',
    });
  }

  // 4) 3 座水中沉降圆形 VIP 卡座 + 浮水洞石踏步连接步道（踏步全部放入 poolWalkableParts，水下配实心大理石墩柱不悬空！）
  for (let i = 0; i < SUNKEN_PITS.length; i++) {
    buildSunkenPoolPit({
      pit: SUNKEN_PITS[i],
      mats,
      walkableParts: poolWalkableParts,
      solidParts: poolSolidParts,
      glowParts: poolGlowParts,
      group: poolGroup,
      walkableRects,
      walkableRamps,
      obstacleBoxes,
    });
  }

  const stepTopY = 1.82;
  const stepPierH = stepTopY - 0.12 - POOL_FLOOR_Y;
  // 中央卡座南向浮水踏步（lz ∈ [57.6, 62.2]）
  for (let i = 0; i < 4; i++) {
    const sz = 58.1 + i * 1.12;
    poolWalkableParts.push(
      boxPart(2.1, 0.14, 0.88, 0, stepTopY - 0.07, sz, LUOBOZHOU_PALETTE.whiteMarble),
      boxPart(1.65, stepPierH, 0.64, 0, POOL_FLOOR_Y + stepPierH * 0.5, sz, LUOBOZHOU_PALETTE.travertine)
    );
    poolGlowParts.push(boxPart(1.96, 0.05, 0.80, 0, POOL_WATER_Y - 0.04, sz, LUOBOZHOU_PALETTE.turquoiseBright));
  }
  walkableRects.push({
    id: 'lbz_pit_center_steps',
    lx: 0,
    lz: 59.95,
    halfW: 1.12,
    halfL: 2.55,
    yaw: 0,
    y: stepTopY,
    surfaceType: 'stone_terrace',
  });

  // 西侧水中沉降卡座踏步（lx ∈ [-16.8, -14.3], lz = 54.8）
  for (let i = 0; i < 3; i++) {
    const sx = -16.45 + i * 0.94;
    poolWalkableParts.push(
      boxPart(0.76, 0.14, 1.85, sx, stepTopY - 0.07, 54.8, LUOBOZHOU_PALETTE.whiteMarble),
      boxPart(0.56, stepPierH, 1.45, sx, POOL_FLOOR_Y + stepPierH * 0.5, 54.8, LUOBOZHOU_PALETTE.travertine)
    );
    poolGlowParts.push(boxPart(0.70, 0.05, 1.72, sx, POOL_WATER_Y - 0.04, 54.8, LUOBOZHOU_PALETTE.turquoiseBright));
  }
  walkableRects.push({
    id: 'lbz_pit_west_steps',
    lx: -15.55,
    lz: 54.8,
    halfW: 1.55,
    halfL: 1.02,
    yaw: 0,
    y: stepTopY,
    surfaceType: 'stone_terrace',
  });

  // 东侧水中沉降卡座踏步（lx ∈ [+14.3, +16.8], lz = 54.8）
  for (let i = 0; i < 3; i++) {
    const sx = 16.45 - i * 0.94;
    poolWalkableParts.push(
      boxPart(0.76, 0.14, 1.85, sx, stepTopY - 0.07, 54.8, LUOBOZHOU_PALETTE.whiteMarble),
      boxPart(0.56, stepPierH, 1.45, sx, POOL_FLOOR_Y + stepPierH * 0.5, 54.8, LUOBOZHOU_PALETTE.travertine)
    );
    poolGlowParts.push(boxPart(0.70, 0.05, 1.72, sx, POOL_WATER_Y - 0.04, 54.8, LUOBOZHOU_PALETTE.turquoiseBright));
  }
  walkableRects.push({
    id: 'lbz_pit_east_steps',
    lx: 15.55,
    lz: 54.8,
    halfW: 1.55,
    halfL: 1.02,
    yaw: 0,
    y: stepTopY,
    surfaceType: 'stone_terrace',
  });

  // 5) 2 座优雅跨池拱桥 (lx = -5.8 与 +5.8，桥顶 2.86m，桥上 100% 畅走、桥下泳客畅游穿行！)
  buildArchedPoolBridge({
    id: 'west',
    cx: -5.8,
    zNorth: 47.4,
    zSouth: 62.3,
    width: 2.2,
    crownY: 2.86,
    mats,
    walkableParts: poolWalkableParts,
    solidParts: poolSolidParts,
    thinRailParts: poolThinRailParts,
    glowParts: poolGlowParts,
    walkableRects,
    walkableRamps,
    obstacleBoxes,
  });
  buildArchedPoolBridge({
    id: 'east',
    cx: 5.8,
    zNorth: 47.4,
    zSouth: 62.3,
    width: 2.2,
    crownY: 2.86,
    mats,
    walkableParts: poolWalkableParts,
    solidParts: poolSolidParts,
    thinRailParts: poolThinRailParts,
    glowParts: poolGlowParts,
    walkableRects,
    walkableRamps,
    obstacleBoxes,
  });

  // 6) 泳池北缘现代巴厘白大理石水中游吧台（Swim-Up Cabana Bar, cx=0, cz=46.78，背后留 1.55m 宽走道！）
  const barZ = 46.78;
  poolSolidParts.push(
    boxPart(6.8, 1.06, 1.12, 0, DECK_Y + 0.53, barZ, LUOBOZHOU_PALETTE.whiteMarble),
    boxPart(6.6, 0.88, 0.08, 0, DECK_Y + 0.48, barZ + 0.55, LUOBOZHOU_PALETTE.bambooHoney),
    boxPart(7.1, 0.10, 1.36, 0, DECK_Y + 1.10, barZ + 0.04, LUOBOZHOU_PALETTE.whiteMarble),
    boxPart(6.6, 0.12, 0.12, 0, DECK_Y + 0.10, barZ + 0.59, LUOBOZHOU_PALETTE.brass),
    // 4 根极简纯白大理石方柱托起现代海浪帆顶
    boxPart(0.20, 3.15, 0.20, -3.25, DECK_Y + 1.58, barZ - 0.44, LUOBOZHOU_PALETTE.whiteMarble),
    boxPart(0.20, 3.15, 0.20, 3.25, DECK_Y + 1.58, barZ - 0.44, LUOBOZHOU_PALETTE.whiteMarble),
    boxPart(0.20, 3.15, 0.20, -3.25, DECK_Y + 1.58, barZ + 0.44, LUOBOZHOU_PALETTE.whiteMarble),
    boxPart(0.20, 3.15, 0.20, 3.25, DECK_Y + 1.58, barZ + 0.44, LUOBOZHOU_PALETTE.whiteMarble)
  );
  poolGlowParts.push(
    boxPart(6.7, 0.06, 0.05, 0, DECK_Y + 1.01, barZ + 0.61, LUOBOZHOU_PALETTE.turquoiseBright),
    boxPart(6.7, 0.06, 0.05, 0, DECK_Y + 0.22, barZ + 0.61, LUOBOZHOU_PALETTE.edison)
  );
  // 6 张水中纯白大理石泳池高脚吧凳（底座直落 0.34m 池底 + 1:1 精准 OBB 杜绝穿凳，1.0m 间距仍可畅游近台！）
  const stoolH = 1.60 - POOL_FLOOR_Y;
  for (let i = 0; i < 6; i++) {
    const sx = -2.5 + i * 1.0;
    poolSolidParts.push(
      cylPart(0.11, 0.15, stoolH, 10, sx, POOL_FLOOR_Y + stoolH * 0.5, 48.08, LUOBOZHOU_PALETTE.whiteMarble),
      cylPart(0.24, 0.22, 0.08, 12, sx, 1.62, 48.08, LUOBOZHOU_PALETTE.linen)
    );
    obstacleBoxes.push({
      id: `lbz_swimup_stool_${i}`,
      lx: sx,
      lz: 48.08,
      halfW: 0.24,
      halfL: 0.24,
      yaw: 0,
      yMin: POOL_FLOOR_Y,
      yMax: 1.78,
      tag: 'swimup_stool',
    });
  }
  obstacleBoxes.push({
    id: 'lbz_swimup_bar_counter',
    lx: 0,
    lz: barZ,
    halfW: 3.55,
    halfL: 0.68,
    yaw: 0,
    yMin: POOL_FLOOR_Y,
    yMax: DECK_Y + 2.8,
    tag: 'swimup_bar',
  });

  // 游吧台现代巴厘纯白弧形海浪帆顶 + 接驳支托 + 酒瓶阵 + 藤编吊灯 + 白大理石香槟金泳池吧牌匾
  const barRoofBaseY = DECK_Y + 3.05;
  const barRoof = createBaliWaveRoof({
    nightClub: true,
    width: 8.2,
    depth: 3.4,
    archHeight: 1.05,
    waveCount: 1,
    wingLift: 0.44,
    thickness: 0.16,
    style: 'white_sail',
    mats,
    addRibs: true,
    addGlowRibs: true,
  });
  barRoof.position.set(0, barRoofBaseY, barZ);
  poolGroup.add(barRoof);

  for (const cx of [-3.25, 3.25]) {
    for (const dz of [-0.44, 0.44]) {
      const underY = barRoofBaseY + (barRoof.userData.getUndersideY?.(cx, dz) ?? 0.28);
      const colTop = DECK_Y + 3.15;
      if (underY > colTop) {
        const sh = underY - colTop + 0.05;
        poolSolidParts.push(
          cylPart(0.075, 0.09, sh, 8, cx, colTop + sh * 0.5 - 0.02, barZ + dz, LUOBOZHOU_PALETTE.bambooHoney)
        );
      }
    }
  }

  const barBottles = createBottleCluster({ width: 2.8, depth: 0.22, count: 16, seed: 19, mats });
  barBottles.position.set(0, DECK_Y + 1.16, barZ - 0.20);
  poolGroup.add(barBottles);

  for (const bx of [-2.0, 0.0, 2.0]) {
    const underY = barRoofBaseY + (barRoof.userData.getUndersideY?.(bx, 0.42) ?? 0.60);
    const lanternY = DECK_Y + 2.46;
    const cordLen = Math.max(0.24, underY - lanternY - 0.13);
    const rl = createSpot({ radius: 0.16, height: 0.26, cordLength: cordLen, color: 0x5fddff, mats });
    rl.position.set(bx, lanternY, barZ + 0.42);
    poolGroup.add(rl);
  }
  const swimSign = createSignBoardMesh(
    {
      width: 2.35,
      height: 0.58,
      thickness: 0.06,
      doubleSided: true,
      signConfig: {
        cacheKey: 'lbz_swimup_pool_bar_sign_bali_v3',
        width: 768,
        height: 204,
        style: 'river_mint',
        title: '水中吧',
        subtitle: '江畔 · 无边泳池',
      },
    },
    mats
  );
  swimSign.position.set(0, DECK_Y + 2.74, barZ + 0.62);
  swimSign.userData.obstacle = false; // collision-allow-passthrough: overhead swim-up bar header sign
  poolGroup.add(swimSign);

  // 7) 10 座巴厘岛 Finns 同款奢华泳池双人日光卧榻 + 纯白弧形太阳伞（4.2m 宽裕间距，0 伞顶/茶几/火盆/树篱穿模！）
  const daybedLayout = [
    // 西露台 4 座（x = -21.2，朝东望泳池，中间 z ∈ [55.2, 61.8] 完整留给西大梯与下水缓阶！）
    { x: -21.2, z: 49.4, ry: Math.PI * 0.5, col: LUOBOZHOU_PALETTE.turquoise },
    { x: -21.2, z: 53.6, ry: Math.PI * 0.5, col: LUOBOZHOU_PALETTE.coral },
    { x: -21.2, z: 63.4, ry: Math.PI * 0.5, col: LUOBOZHOU_PALETTE.bauhinia },
    { x: -21.2, z: 67.6, ry: Math.PI * 0.5, col: LUOBOZHOU_PALETTE.turquoise },
    // 东露台 4 座（x = +21.2，朝西望泳池）
    { x: 21.2, z: 49.4, ry: -Math.PI * 0.5, col: LUOBOZHOU_PALETTE.coral },
    { x: 21.2, z: 53.6, ry: -Math.PI * 0.5, col: LUOBOZHOU_PALETTE.turquoise },
    { x: 21.2, z: 63.4, ry: -Math.PI * 0.5, col: LUOBOZHOU_PALETTE.amberGlow },
    { x: 21.2, z: 67.6, ry: -Math.PI * 0.5, col: LUOBOZHOU_PALETTE.bauhinia },
    // 南露台 2 座阳光全晒双人卧榻（z = 70.68, depth = 1.95，距南树篱内沿 +0.86m、距南池边 +0.20m，0 穿模！）
    { x: -12.6, z: 70.68, ry: Math.PI, col: LUOBOZHOU_PALETTE.turquoise, parasol: false, depth: 1.95 },
    { x: 12.6, z: 70.68, ry: Math.PI, col: LUOBOZHOU_PALETTE.coral, parasol: false, depth: 1.95 },
  ];
  for (let i = 0; i < daybedLayout.length; i++) {
    const d = daybedLayout[i];
    const bedW = 2.05;
    const bedD = d.depth || 2.15;
    const hasParasol = d.parasol !== false;
    const set = createLoungers({
      width: bedW,
      depth: bedD,
      withParasol: hasParasol,
      accentColor: d.col,
      mats,
    });
    set.position.set(d.x, DECK_Y, d.z);
    set.rotation.y = d.ry;
    poolGroup.add(set);

    const cosD = Math.cos(d.ry);
    const sinD = Math.sin(d.ry);
    const bedLocalToIsland = (bx, bz) => ({
      lx: d.x + bx * cosD + bz * sinD,
      lz: d.z - bx * sinD + bz * cosD,
    });
    // 1:1 卧榻主体 + 圆形鸡尾酒边几 + 太阳伞大理石底座精准实体 OBB（yMax = DECK_Y + 1.25 彻底杜绝人物穿卧榻！）
    obstacleBoxes.push(
      {
        id: `lbz_pool_daybed_${i}`,
        lx: d.x,
        lz: d.z,
        halfW: bedW * 0.5 + 0.04,
        halfL: bedD * 0.5 + 0.04,
        yaw: d.ry,
        yMin: DECK_Y - 0.12,
        yMax: DECK_Y + 1.25,
        tag: 'pool_daybed',
      },
      {
        id: `lbz_pool_daybed_table_${i}`,
        ...bedLocalToIsland(bedW * 0.5 + 0.38, -0.25),
        halfW: 0.30,
        halfL: 0.30,
        yaw: d.ry,
        yMin: DECK_Y - 0.12,
        yMax: DECK_Y + 1.20,
        tag: 'pool_daybed_table',
      }
    );
    if (hasParasol) {
      obstacleBoxes.push({
        id: `lbz_pool_daybed_parasol_${i}`,
        ...bedLocalToIsland(-bedW * 0.5 - 0.30, -bedD * 0.26),
        halfW: 0.26,
        halfL: 0.26,
        yaw: d.ry,
        yMin: DECK_Y - 0.12,
        yMax: DECK_Y + 2.40,
        tag: 'pool_daybed_parasol',
      });
    }
  }

  // 8) 两侧泳池上方的轨道灯与支撑立柱。
  for (const side of [-1, 1]) {
    const canopy = createLightRig({
      width: 6.4,
      depth: 21.0,
      spans: 3,
      mats,
    });
    canopy.position.set(side * 20.9, DECK_Y + 3.95, 58.5);
    poolGroup.add(canopy);
    for (const mz of [48.0, 55.6, 61.4, 69.0]) {
      for (const mx of [side * 17.8, side * 24.0]) {
        poolThinRailParts.push(
          cylPart(0.062, 0.080, 4.10, 8, mx, DECK_Y + 2.05, mz, LUOBOZHOU_PALETTE.whiteMarble)
        );
        obstacleBoxes.push({
          id: `lbz_pool_mast_${side < 0 ? 'w' : 'e'}_${Math.round(Math.abs(mx) * 10)}_${Math.round(mz)}`,
          lx: mx,
          lz: mz,
          halfW: 0.14,
          halfL: 0.14,
          yaw: 0,
          yMin: DECK_Y,
          yMax: DECK_Y + 4.0,
          tag: 'pool_light_mast',
        });
      }
    }
  }

  // 9) 6 座雕花洞石海岸火盆（精确避开全部卧榻与台阶！）
  const fireBowlCoords = [
    [-7.8, 72.3],
    [7.8, 72.3],
    [-7.8, 45.6],
    [7.8, 45.6],
    [-17.8, 70.6],
    [17.8, 70.6],
  ];
  for (let i = 0; i < fireBowlCoords.length; i++) {
    const [fx, fz] = fireBowlCoords[i];
    const fb = createStoneFireBowl({ radius: 0.60, pedestalHeight: 0.64, mats });
    fb.group.position.set(fx, DECK_Y, fz);
    poolGroup.add(fb.group);
    animatedFireBowls.push(fb);
    obstacleBoxes.push({
      id: `lbz_pool_firebowl_${i}`,
      lx: fx,
      lz: fz,
      halfW: 0.64,
      halfL: 0.64,
      yaw: 0,
      yMin: DECK_Y,
      yMax: DECK_Y + 1.5,
      tag: 'pool_firebowl',
    });
  }

  // 10) 池岸绿篱与四角花坛的紫荆光冠。
  const hedgeSpecs = [
    // 西外缘（留出西梯口 z ∈ [55.4, 61.6] 与四角棕榈花坛！）
    { x: -24.85, z: 51.8, len: 6.4, ry: Math.PI * 0.5, seed: 101 },
    { x: -24.85, z: 65.2, len: 6.4, ry: Math.PI * 0.5, seed: 102 },
    // 东外缘
    { x: 24.85, z: 51.8, len: 6.4, ry: Math.PI * 0.5, seed: 103 },
    { x: 24.85, z: 65.2, len: 6.4, ry: Math.PI * 0.5, seed: 104 },
    // 南外缘两翼（留出南大梯 [-6.8, +6.8] 与四角棕榈花坛！）
    { x: -15.2, z: 72.95, len: 12.0, ry: 0, seed: 105 },
    { x: 15.2, z: 72.95, len: 12.0, ry: 0, seed: 106 },
    // 北外缘两翼
    { x: -15.2, z: 45.05, len: 12.0, ry: 0, seed: 107 },
    { x: 15.2, z: 45.05, len: 12.0, ry: 0, seed: 108 },
  ];
  for (let i = 0; i < hedgeSpecs.length; i++) {
    const h = hedgeSpecs[i];
    const hb = createTropicalHedgeBand({
      length: h.len,
      depth: 0.88,
      height: 1.38,
      withCurb: true,
      withBougainvillea: true,
      seed: h.seed,
      mats,
    });
    hb.group.position.set(h.x, DECK_Y, h.z);
    hb.group.rotation.y = h.ry;
    poolGroup.add(hb.group);
    obstacleBoxes.push({
      id: `lbz_pool_hedge_${i}`,
      lx: h.x,
      lz: h.z,
      halfW: h.len * 0.5,
      halfL: 0.48,
      yaw: h.ry,
      yMin: DECK_Y,
      yMax: DECK_Y + 1.25,
      tag: 'pool_hedge',
    });
  }

  // 抬升平台四角无树篱段补齐现代巴厘纯白+通透玻璃观景护栏（使外墙 OBB 与 3D 栏杆 1:1 严丝合缝，0 空气墙！）
  const cornerGlassGeos = [];
  const cornerRailRuns = [
    // 四角南北向短段 (x = ±25.26, z ∈ [44.8, 48.4] & [68.6, 73.2])
    { x: -25.26, z: 46.6, len: 3.6, axis: 'z' },
    { x: 25.26, z: 46.6, len: 3.6, axis: 'z' },
    { x: -25.26, z: 70.9, len: 4.6, axis: 'z' },
    { x: 25.26, z: 70.9, len: 4.6, axis: 'z' },
    // 四角东西向短段 (z = 44.74 / 73.26, |x| ∈ [21.4, 25.2])
    { x: -23.3, z: 44.74, len: 3.8, axis: 'x' },
    { x: 23.3, z: 44.74, len: 3.8, axis: 'x' },
    { x: -23.3, z: 73.26, len: 3.8, axis: 'x' },
    { x: 23.3, z: 73.26, len: 3.8, axis: 'x' },
    // 南北大门火盆外侧至树篱的短栏 (|x| ∈ [7.0, 9.1], z = 44.74 / 73.26)
    { x: -8.05, z: 44.74, len: 2.1, axis: 'x' },
    { x: 8.05, z: 44.74, len: 2.1, axis: 'x' },
    { x: -8.05, z: 73.26, len: 2.1, axis: 'x' },
    { x: 8.05, z: 73.26, len: 2.1, axis: 'x' },
  ];
  for (const cr of cornerRailRuns) {
    const isX = cr.axis === 'x';
    poolThinRailParts.push(
      boxPart(isX ? cr.len : 0.08, 0.07, isX ? 0.08 : cr.len, cr.x, DECK_Y + 0.94, cr.z, LUOBOZHOU_PALETTE.teakLight),
      boxPart(isX ? cr.len : 0.06, 0.06, isX ? 0.06 : cr.len, cr.x, DECK_Y + 0.06, cr.z, LUOBOZHOU_PALETTE.whiteMarble)
    );
    const posts = Math.max(2, Math.round(cr.len / 1.8) + 1);
    for (let p = 0; p < posts; p++) {
      const off = -cr.len * 0.5 + (p / (posts - 1)) * cr.len;
      poolThinRailParts.push(
        boxPart(0.08, 0.94, 0.08, cr.x + (isX ? off : 0), DECK_Y + 0.47, cr.z + (isX ? 0 : off), LUOBOZHOU_PALETTE.whiteMarble)
      );
    }
    const g = new THREE.BoxGeometry(isX ? cr.len - 0.08 : 0.03, 0.80, isX ? 0.03 : cr.len - 0.08);
    g.translate(cr.x, DECK_Y + 0.50, cr.z);
    cornerGlassGeos.push(g);
  }
  const mergedCornerGlass = mergeGeometries(cornerGlassGeos, false);
  for (const g of cornerGlassGeos) g.dispose();
  if (mergedCornerGlass) {
    const cgm = new THREE.Mesh(mergedCornerGlass, mats.club.guard);
    cgm.name = 'InfinityPoolPerimeterGlass';
    cgm.userData.obstacle = true;
    cgm.userData.isThinBarrier = true;
    poolGroup.add(cgm);
  }

  // 4 角外缘台下独立白沙棕榈花林（坐落于泳池抬升台地四角外侧白沙滩 SAND_Y=0.22，严格在红线 [-28,+28] 内，树干与灌木 100% 不碰树篱/卧榻/火盆，9.5m 羽状椰冠凌空俯瞰蓝宝石泳池！）
  const poolCornerLights = [
    { x: -26.7, z: 45.4, seed: 201 },
    { x: 26.7, z: 45.4, seed: 202 },
    { x: -26.7, z: 72.6, seed: 203 },
    { x: 26.7, z: 72.6, seed: 204 },
  ];
  for (let i = 0; i < poolCornerLights.length; i++) {
    const cp = poolCornerLights[i];
    const cluster = createBauhiniaLights({
      count: 2,
      spread: 0.72,
      baseHeight: 9.8,
      seed: cp.seed,
      mats,
      withUndergrowth: true,
      withBoulders: false,
    });
    cluster.group.position.set(cp.x, SAND_Y, cp.z);
    poolGroup.add(cluster.group);
    obstacleBoxes.push({
      id: `lbz_pool_palm_grove_${i}`,
      lx: cp.x,
      lz: cp.z,
      halfW: 0.92,
      halfL: 0.92,
      yaw: 0,
      yMin: SAND_Y,
      yMax: SAND_Y + 3.2,
      tag: 'pool_palm_trunk',
    });
  }

  // 11) 6 只随池水轻轻起伏的精致度假漂浮火烈鸟/泳圈与水床（置于空阔泳道，避开入水梯与卡座！）
  const floatSpecs = [
    { x: -8.8, z: 50.2, kind: 'flamingo', col: 0xff6e9c, ph: 0.2 },
    { x: 8.8, z: 50.2, kind: 'ring', col: LUOBOZHOU_PALETTE.bauhinia, ph: 1.5 },
    { x: -11.5, z: 60.0, kind: 'mat', col: LUOBOZHOU_PALETTE.turquoiseBright, ph: 2.7 },
    { x: 11.5, z: 60.0, kind: 'mat', col: LUOBOZHOU_PALETTE.coral, ph: 4.1 },
    { x: -2.4, z: 50.0, kind: 'ring', col: LUOBOZHOU_PALETTE.amberGlow, ph: 5.0 },
    { x: 2.6, z: 59.8, kind: 'ring', col: LUOBOZHOU_PALETTE.linen, ph: 3.3 },
  ];
  for (let i = 0; i < floatSpecs.length; i++) {
    const fl = floatSpecs[i];
    const fp =
      fl.kind === 'flamingo'
        ? [
            // 网红巨型粉色火烈鸟漂浮泳圈（100% 动漫三渲二折面雕塑：环身 + 双折翼 + S 形修长鹅颈 + 珊瑚黑尖喙！）
            torusPart(0.68, 0.22, 10, 22, 0, 0, 0, fl.col, [Math.PI * 0.5, 0, 0]),
            torusPart(0.68, 0.05, 6, 18, 0, 0.16, 0, 0xff9ec2, [Math.PI * 0.5, 0, 0]),
            // 两侧翘翼与尾羽
            boxPart(0.16, 0.26, 0.68, -0.68, 0.22, -0.04, 0xff5a8e, [0.12, 0, 0.28]),
            boxPart(0.16, 0.26, 0.68, 0.68, 0.22, -0.04, 0xff5a8e, [0.12, 0, -0.28]),
            boxPart(0.32, 0.22, 0.28, 0, 0.24, -0.76, 0xff5a8e, [-0.45, 0, 0]),
            // 修长 S 曲线脖颈与高昂鸟首
            cylPart(0.10, 0.14, 0.52, 10, 0, 0.38, 0.68, fl.col, [-0.18, 0, 0]),
            cylPart(0.085, 0.10, 0.44, 10, 0, 0.80, 0.62, fl.col, [0.14, 0, 0]),
            boxPart(0.22, 0.20, 0.26, 0, 1.04, 0.70, fl.col),
            // 标志性白底黑尖弯喙
            boxPart(0.12, 0.11, 0.18, 0, 1.01, 0.88, 0xfff8f0, [0.22, 0, 0]),
            boxPart(0.09, 0.12, 0.12, 0, 0.94, 0.96, 0x181c24, [0.58, 0, 0]),
          ]
        : fl.kind === 'ring'
          ? [
              torusPart(0.54, 0.17, 10, 20, 0, 0, 0, fl.col, [Math.PI * 0.5, 0, 0]),
              torusPart(0.54, 0.04, 6, 16, 0, 0.14, 0, LUOBOZHOU_PALETTE.linen, [Math.PI * 0.5, 0, 0]),
            ]
          : [
              boxPart(1.65, 0.14, 0.88, 0, 0, 0, fl.col),
              boxPart(0.32, 0.18, 0.82, -0.62, 0.06, 0, LUOBOZHOU_PALETTE.linen),
              boxPart(1.10, 0.04, 0.72, 0.16, 0.08, 0, LUOBOZHOU_PALETTE.linen),
            ];
    const fm = new THREE.Mesh(mergePartsWithColors(fp, `PoolFloat_${i}`), mats.toonVertexBright);
    fm.position.set(fl.x, POOL_WATER_Y + 0.05, fl.z);
    fm.rotation.y = fl.ph;
    fm.userData.obstacle = false; // collision-allow-passthrough: floating decorative pool ring
    poolGroup.add(fm);
    animatedFloats.push({ mesh: fm, baseY: POOL_WATER_Y + 0.05, baseRot: fl.ph, phase: fl.ph });
  }

  // 合批泳池区：1) 可行走踏面 (walkable=true, obstacle=false)  2) 实心障碍 (obstacle=true)  3) 薄栏杆 (isThinBarrier=true)  4) 发光槽
  const poolWalkableMesh = new THREE.Mesh(
    mergePartsWithColors(poolWalkableParts, 'InfinityPoolWalkable'),
    mats.club.pool
  );
  poolWalkableMesh.receiveShadow = true;
  poolWalkableMesh.castShadow = true;
  poolWalkableMesh.userData.walkable = true;
  poolWalkableMesh.userData.obstacle = false; // collision-allow-passthrough: walkable pool stairs, swim steps, pool floor, bridge decks & pit floors
  poolGroup.add(poolWalkableMesh);

  const poolSolidMesh = new THREE.Mesh(
    mergePartsWithColors(poolSolidParts, 'InfinityPoolSolid'),
    mats.club.metal
  );
  poolSolidMesh.castShadow = true;
  poolSolidMesh.receiveShadow = true;
  poolSolidMesh.userData.obstacle = true;
  poolSolidMesh.userData.extraObstacle = true;
  poolGroup.add(poolSolidMesh);

  const poolThinMesh = new THREE.Mesh(
    mergePartsWithColors(poolThinRailParts, 'InfinityPoolRails'),
    mats.club.metal
  );
  poolThinMesh.castShadow = true;
  poolThinMesh.userData.obstacle = true;
  poolThinMesh.userData.extraObstacle = true;
  poolThinMesh.userData.isThinBarrier = true;
  poolGroup.add(poolThinMesh);

  const poolGlowMesh = new THREE.Mesh(
    mergePartsWithColors(poolGlowParts, 'InfinityPoolGlow'),
    mats.glowVertexBasic
  );
  poolGlowMesh.userData.obstacle = false; // collision-allow-passthrough: pool underwater & step warm LED glow strips
  poolGlowMesh.userData.skipAnimeOutline = true;
  poolGroup.add(poolGlowMesh);

  // =========================================================================
  // PART B: 马尔代夫 S 型 65m 临江水上 VIP 别墅项链 (lx ∈ [+33, +78], lz ∈ [-76, +10])
  // =========================================================================
  const villasGroup = new THREE.Group();
  villasGroup.name = 'MaldivesOverWaterVillaNecklace';
  group.add(villasGroup);

  const jettyDeckParts = [];
  const jettySolidParts = [];
  const jettyThinParts = [];
  const jettyGlowParts = [];
  const lagoonGlowGeos = [];

  // 1) 东岸衔接登录坡道 (lx +33.0..+37.5, lz -13.6..-10.4, ly +0.28 -> -0.35) + 现代巴厘白色海浪迎宾拱门
  const rampLenX = 4.5;
  const rampSteps = 12;
  for (let i = 0; i < rampSteps; i++) {
    const cuts = [i / rampSteps, (i + 1) / rampSteps];
    const edge = (z) => cuts.map((t) => [33 + t * rampLenX, z]);
    jettyDeckParts.push(strip(
      edge(-13.6), edge(-10.4), cuts.map((t) => 0.28 + t * (JETTY_Y - 0.28)), 0.14,
      i % 2 === 0 ? LUOBOZHOU_PALETTE.teakLight : LUOBOZHOU_PALETTE.teak
    ));
  }
  walkableRamps.push({
    id: 'lbz_water_villa_land_ramp',
    lx: 35.25,
    lz: -12.0,
    halfW: 2.25,
    halfL: 1.65,
    yaw: 0,
    yStart: 0.28,
    yEnd: JETTY_Y,
    surfaceType: 'wood_deck',
    axis: 'x',
  });

  // 临江水上别墅现代巴厘纯白门柱 + 横跨通道展翼的纯白海浪帆顶（lx = 33.8, lz = -12.0）
  const gateRoofBaseY = 0.22 + 4.02;
  const gateRoof = createBaliWaveRoof({
    nightClub: true,
    width: 5.8,
    depth: 2.8,
    archHeight: 1.05,
    waveCount: 1,
    wingLift: 0.44,
    thickness: 0.16,
    style: 'white_sail',
    mats,
    addRibs: true,
    addGlowRibs: true,
  });
  gateRoof.position.set(33.8, gateRoofBaseY, -12.0);
  gateRoof.rotation.y = Math.PI * 0.5;
  villasGroup.add(gateRoof);

  const gatePostUnderY = gateRoofBaseY + (gateRoof.userData.getUndersideY?.(2.0, 0) ?? 0.38);
  const gatePostH = Math.max(4.1, gatePostUnderY - 0.22 + 0.05);
  jettySolidParts.push(
    boxPart(0.28, gatePostH, 0.28, 33.8, 0.22 + gatePostH * 0.5, -14.0, LUOBOZHOU_PALETTE.whiteMarble),
    boxPart(0.28, gatePostH, 0.28, 33.8, 0.22 + gatePostH * 0.5, -10.0, LUOBOZHOU_PALETTE.whiteMarble),
    boxPart(0.24, 0.20, 4.35, 33.8, 0.22 + 4.10, -12.0, LUOBOZHOU_PALETTE.whiteMarble)
  );
  obstacleBoxes.push(
    { id: 'lbz_villa_gate_post_n', lx: 33.8, lz: -14.0, halfW: 0.20, halfL: 0.20, yaw: 0, yMin: 0.1, yMax: 4.5, tag: 'villa_gate_post' },
    { id: 'lbz_villa_gate_post_s', lx: 33.8, lz: -10.0, halfW: 0.20, halfL: 0.20, yaw: 0, yMin: 0.1, yMax: 4.5, tag: 'villa_gate_post' }
  );

  // 牌匾宽 2.48m（z ∈ [-13.24, -10.76]），左右双灯笼挂于 -13.60 / -10.40，留出 +18cm 洁净净距零穿模！
  const gateSign = createSignBoardMesh(
    {
      width: 2.48,
      height: 0.72,
      thickness: 0.08,
      doubleSided: true,
      signConfig: {
        cacheKey: 'lbz_maldives_villa_gate_bali_v3',
        width: 896,
        height: 248,
        style: 'river_sky',
        title: '六间江上水屋',
        subtitle: '03 落日天台   /   06 观星台   /   月弯桥回岛',
      },
    },
    mats
  );
  gateSign.position.set(33.8, 0.22 + 3.52, -12.0);
  gateSign.rotation.y = -Math.PI * 0.5;
  gateSign.userData.obstacle = false; // collision-allow-passthrough: overhead water-villa entrance sign
  villasGroup.add(gateSign);

  for (const gz of [-13.60, -10.40]) {
    const gl = createSpot({ radius: 0.17, height: 0.26, cordLength: 0.44, color: 0x5fddff, mats });
    gl.position.set(33.8, 0.22 + 3.50, gz);
    villasGroup.add(gl);
  }

  // 2) 辅助函数：沿任意两点生成完整水中木栈桥段（灯柱与串灯自动避开全部支桥交叉口，零堵路！）
  const isNearJunction = (px, pz, minDist = 2.45) => {
    for (let j = 0; j < JETTY_JUNCTIONS.length; j++) {
      if (Math.hypot(px - JETTY_JUNCTIONS[j][0], pz - JETTY_JUNCTIONS[j][1]) < minDist) return true;
    }
    return false;
  };

  const pileBottomY = -4.3;
  // 桩顶严格收于栈桥底面以下 -0.18m，100% 杜绝棕色木桩圆帽穿出漂白橡木甲板！
  const jettyPileH = (JETTY_Y - 0.18) - pileBottomY;
  const hub = (r) => Array.from({ length: 16 }, (_, i) => {
    const a = i * Math.PI / 8;
    return [58 + r * Math.sin(a), -66.5 + r * Math.cos(a)];
  });
  const oak = [hub(2.8)], foundation = [hub(2.9)];
  const addJettySegment = (id, pA, pB, width = 3.2, { addLanterns = true, addStringLight = true } = {}) => {
    const dx = pB[0] - pA[0];
    const dz = pB[1] - pA[1];
    const len = Math.hypot(dx, dz);
    if (len < 0.1) return;
    const mx = (pA[0] + pB[0]) * 0.5;
    const mz = (pA[1] + pB[1]) * 0.5;
    const yaw = Math.atan2(dx, dz);
    const cosA = Math.cos(yaw);
    const sinA = Math.sin(yaw);
    const toSegWorld = (sx, sz) => [mx + sx * cosA + sz * sinA, mz - sx * sinA + sz * cosA];

    // 主栈桥、转台和每一座水屋的岔路共用一个等高顶面。
    const footprint = (w, l) => [
      toSegWorld(-w, -l), toSegWorld(-w, l), toSegWorld(w, l), toSegWorld(w, -l),
    ];
    oak.push(footprint(width / 2, (len + 0.55) / 2));
    foundation.push(footprint(width / 2 + 0.08, (len + 0.63) / 2));

    walkableRects.push({
      id: `lbz_jetty_${id}`,
      lx: mx,
      lz: mz,
      halfW: width * 0.5 + 0.12,
      halfL: len * 0.5 + 0.62,
      yaw,
      y: JETTY_Y,
      surfaceType: 'wood_deck',
    });

    // 先判定本段是否在中点放置高杆串灯（若放置高杆则跳过同位置矮灯柱，彻底杜绝灯柱穿灯杆！）
    let hasMidMast = false;
    if (addStringLight && len >= 4.2) {
      const [p0x, p0z] = toSegWorld(-width * 0.48, 0);
      const [p1x, p1z] = toSegWorld(width * 0.48, 0);
      if (!isNearJunction(p0x, p0z, 2.3) && !isNearJunction(p1x, p1z, 2.3)) {
        hasMidMast = true;
        jettyThinParts.push(
          cylPart(0.055, 0.07, 3.65, 6, p0x, JETTY_Y + 1.82, p0z, LUOBOZHOU_PALETTE.whiteMarble),
          cylPart(0.055, 0.07, 3.65, 6, p1x, JETTY_Y + 1.82, p1z, LUOBOZHOU_PALETTE.whiteMarble)
        );
        obstacleBoxes.push(
          {
            id: `lbz_jetty_mast_${id}_l`,
            lx: p0x,
            lz: p0z,
            halfW: 0.12,
            halfL: 0.12,
            yaw,
            yMin: JETTY_Y,
            yMax: JETTY_Y + 3.6,
            tag: 'jetty_mast',
          },
          {
            id: `lbz_jetty_mast_${id}_r`,
            lx: p1x,
            lz: p1z,
            halfW: 0.12,
            halfL: 0.12,
            yaw,
            yMin: JETTY_Y,
            yMax: JETTY_Y + 3.6,
            tag: 'jetty_mast',
          }
        );
        const gar = createLightRail(
          new THREE.Vector3(p0x, JETTY_Y + 3.55, p0z),
          new THREE.Vector3(p1x, JETTY_Y + 3.55, p1z),
          { bays: 5, mats }
        );
        villasGroup.add(gar);
      }
    }

    const stations = Math.max(2, Math.round(len / 4.2) + 1);
    for (let s = 0; s < stations; s++) {
      const sz = -len * 0.5 + (s / (stations - 1)) * len;
      for (const side of [-1, 1]) {
        const [px, pz] = toSegWorld(side * (width * 0.5 - 0.14), sz);
        jettySolidParts.push(
          cylPart(0.13, 0.15, jettyPileH, 8, px, pileBottomY + jettyPileH * 0.5, pz, LUOBOZHOU_PALETTE.cedar)
        );
        if (!addLanterns && !isNearJunction(px, pz, 1.85)) {
          // Keep the short villa branches clear when crossing diagonally.
          jettyDeckParts.push(boxPart(.175,.016,.28,px,JETTY_Y+.003,pz,LUOBOZHOU_PALETTE.brass,[0,yaw,0]));
          jettyGlowParts.push(boxPart(.103,.018,.20,px,JETTY_Y+.007,pz,LUOBOZHOU_PALETTE.edison,[0,yaw,0]));
        }
        if (addLanterns && !hasMidMast && s === Math.floor(stations * 0.5) && len >= 2.8 && !isNearJunction(px, pz, 2.2)) {
          jettyThinParts.push(
            boxPart(0.14, 0.72, 0.14, px, JETTY_Y + 0.36, pz, LUOBOZHOU_PALETTE.whiteMarble),
            boxPart(0.20, 0.05, 0.20, px, JETTY_Y + 0.88, pz, LUOBOZHOU_PALETTE.brass)
          );
          jettyGlowParts.push(boxPart(0.12, 0.16, 0.12, px, JETTY_Y + 0.78, pz, LUOBOZHOU_PALETTE.edison));
          obstacleBoxes.push({
            id: `lbz_jetty_bollard_${id}_${side < 0 ? 'l' : 'r'}`,
            lx: px,
            lz: pz,
            halfW: 0.14,
            halfL: 0.14,
            yaw,
            yMin: JETTY_Y,
            yMax: JETTY_Y + 1.25,
            tag: 'jetty_bollard',
          });
        }
      }
    }

    // 栈桥底部双侧暖金水面反光灯带
    for (const side of [-1, 1]) {
      const [gx, gz] = toSegWorld(side * (width * 0.5 + 0.02), 0);
      jettyGlowParts.push(
        boxPart(0.05, 0.06, len * 0.92, gx, JETTY_Y - 0.16, gz, LUOBOZHOU_PALETTE.amberGlow, [0, yaw, 0])
      );
    }

    const jPadGeo = new THREE.PlaneGeometry(width + 6.5, len + 4.0);
    jPadGeo.rotateX(-Math.PI * 0.5);
    jPadGeo.rotateY(yaw);
    jPadGeo.translate(mx, WATER_Y + 0.04, mz);
    lagoonGlowGeos.push(jPadGeo);
  };

  // 构建 65m 主 S 型栈道 + 南分支栈道
  for (let i = 0; i < MAIN_JETTY_SPINE.length - 1; i++) {
    addJettySegment(`main_${i}`, MAIN_JETTY_SPINE[i], MAIN_JETTY_SPINE[i + 1], 3.2, {
      addLanterns: true,
      addStringLight: i % 2 === 0,
    });
  }
  for (let i = 0; i < SOUTH_SPUR_SPINE.length - 1; i++) {
    addJettySegment(`south_${i}`, SOUTH_SPUR_SPINE[i], SOUTH_SPUR_SPINE[i + 1], 3.0, {
      addLanterns: true,
      addStringLight: i === 0,
    });
  }

  // 主栈道北端折点 (+58.0, -66.5) 浅橡木+纯白大理石水中观景小转台
  jettyDeckParts.push(
    cylPart(2.3, 2.3, 0.03, 16, 58.0, JETTY_Y + 0.015, -66.5, LUOBOZHOU_PALETTE.whiteMarble)
  );
  walkableRects.push({
    id: 'lbz_jetty_north_hub',
    lx: 58.0,
    lz: -66.5,
    radius: 2.75,
    halfW: 2.5,
    halfL: 2.5,
    yaw: 0,
    y: JETTY_Y,
    surfaceType: 'wood_deck',
  });

  // 3) 构建 6 座临江水上 VIP 酒吧别墅 + 各自私属支线登岛木桥（全部面向宽阔东江面，零碰岸坡、零碰串灯！）
  for (let i = 0; i < VILLA_SPECS.length; i++) {
    const spec = VILLA_SPECS[i];
    const cosY = Math.cos(spec.yaw);
    const sinY = Math.sin(spec.yaw);
    const entryPt = [spec.x - 4.05 * cosY, spec.z + 4.05 * sinY];
    addJettySegment(`branch_v${spec.no}`, spec.branchFrom, entryPt, 2.4, {
      addLanterns: false,
      addStringLight: false,
    });

    buildOverWaterVilla({
      spec,
      mats,
      group: villasGroup,
      walkableRects,
      walkableRamps,
      obstacleBoxes,
      lagoonGlowGeos,
    });
  }

  // 合批全部水上栈桥与 6 座别墅江面波光柔晕为单次 Draw Call
  if (lagoonGlowGeos.length > 0) {
    const mergedLagoonGlow = mergeGeometries(lagoonGlowGeos, false);
    for (const g of lagoonGlowGeos) g.dispose();
    if (mergedLagoonGlow) {
      const lgm = new THREE.Mesh(mergedLagoonGlow, lagoonGlowMat);
      lgm.name = 'MaldivesLagoonWaterGlow';
      lgm.userData.obstacle = false; // collision-allow-passthrough: batched water surface reflection glow beneath jetty & villas
      lgm.userData.skipAnimeOutline = true;
      lgm.userData.skipPlanarReflection = true;
      villasGroup.add(lgm);
    }
  }

  // 合批水上栈桥构件
  const outline = jettyOutline(oak);
  jettyDeckParts.push(
    jettySlab(outline, JETTY_Y, 0.18, LUOBOZHOU_PALETTE.teakLight),
    jettySlab(jettyOutline(foundation), JETTY_Y - 0.16, 0.08, LUOBOZHOU_PALETTE.whiteMarble)
  );
  mats.club.fitJetty(outline);
  const jettyDeckMesh = new THREE.Mesh(mergePartsWithColors(jettyDeckParts, 'MaldivesJettyDeck'), mats.club.jetty);
  jettyDeckMesh.receiveShadow = true;
  jettyDeckMesh.castShadow = true;
  jettyDeckMesh.userData.walkable = true;
  jettyDeckMesh.userData.obstacle = false; // collision-allow-passthrough: walkable Maldives S-curve teak jetty deck
  villasGroup.add(jettyDeckMesh);

  const jettySolidMesh = new THREE.Mesh(mergePartsWithColors(jettySolidParts, 'MaldivesJettyPilings'), mats.club.metal);
  jettySolidMesh.castShadow = true;
  jettySolidMesh.userData.obstacle = true;
  jettySolidMesh.userData.extraObstacle = true;
  villasGroup.add(jettySolidMesh);

  const jettyThinMesh = new THREE.Mesh(mergePartsWithColors(jettyThinParts, 'MaldivesJettyLanternPosts'), mats.club.metal);
  jettyThinMesh.userData.obstacle = true;
  jettyThinMesh.userData.extraObstacle = true;
  jettyThinMesh.userData.isThinBarrier = true;
  villasGroup.add(jettyThinMesh);

  const jettyGlowMesh = new THREE.Mesh(mergePartsWithColors(jettyGlowParts, 'MaldivesJettyGlow'), mats.glowVertexBasic);
  jettyGlowMesh.userData.obstacle = false; // collision-allow-passthrough: jetty warm dock lantern & under-deck glow
  jettyGlowMesh.userData.skipAnimeOutline = true;
  villasGroup.add(jettyGlowMesh);

  // =========================================================================
  // 动画、昼夜与白膜同步接口
  // =========================================================================
  let currentNightMix = 0;

  function setNightMix(nightMix = 0) {
    currentNightMix = clamp(Number(nightMix) || 0, 0, 1);
    poolWaterMat.setNightMix(currentNightMix);
    waterfallMat.uniforms.uNightMix.value = currentNightMix;
    lagoonGlowMat.uniforms.uNightMix.value = currentNightMix;
  }

  function setClayMode(isClay = false) {
    const clay = Boolean(isClay);
    poolWaterMat.setClayMode(clay);
    waterfallMat.uniforms.uClayMode.value = clay ? 1.0 : 0.0;
    lagoonGlowMat.uniforms.uClayMode.value = clay ? 1.0 : 0.0;
  }

  function update(dt = 0.016, elapsed = 0, nightMix = currentNightMix) {
    poolWaterMat.setTime(elapsed);
    waterfallMat.uniforms.uTime.value = elapsed;
    lagoonGlowMat.uniforms.uTime.value = elapsed;
    if (Math.abs(nightMix - currentNightMix) > 0.005) {
      setNightMix(nightMix);
    }

    swimFx.tick(dt);

    for (let i = 0; i < animatedFireBowls.length; i++) {
      animatedFireBowls[i].update(elapsed);
    }
    for (let i = 0; i < animatedFloats.length; i++) {
      const f = animatedFloats[i];
      f.mesh.position.y = f.baseY + Math.sin(elapsed * 1.45 + f.phase) * 0.032;
      f.mesh.rotation.y = f.baseRot + Math.sin(elapsed * 0.42 + f.phase) * 0.16;
      f.mesh.rotation.z = Math.cos(elapsed * 1.15 + f.phase) * 0.045;
    }

  }

  function dispose() {
    for (const d of ownedDisposables) {
      try {
        d.dispose?.();
      } catch {}
    }
    group.traverse((obj) => {
      if (obj.isMesh && obj.geometry && !obj.geometry.userData?.shared) {
        try {
          obj.geometry.dispose();
        } catch {}
      }
    });
  }

  return {
    group,
    walkableRects,
    walkableRamps,
    obstacleBoxes,
    swimmableZones: SWIMMABLE_ZONES,
    samplePoolSwimAt,
    updateSwimRipple: swimFx.updateSwimRipple,
    update,
    setNightMix,
    setClayMode,
    dispose,
  };
}

export default createInfinityPoolAndWaterVillas;
