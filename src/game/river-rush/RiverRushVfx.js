import * as THREE from 'three';
import {
  WATER_Y,
  hToY,
  CHECKPOINTS,
  STAGE3_CFG,
  FINISH_PODIUM,
  Z_CENTER,
  PALETTE,
} from './RiverRushConfig.js';

/**
 * 《男生女生向前冲》高冲击力零 GC 动态 VFX 系统 (v3)
 *
 * - 260 软边广告牌水花/巨型落水浪柱/泡沫粒子池（落水瞬间炸起 6 米高白浪柱！）
 * - 36 水面扩散双环涟漪池
 * - GPU THREE.Points 高压水炮双射流 + CP1 降温水雾 + 4 门终点胜利 22m 冲天礼炮喷泉
 * - 48 漫画撞击星芒 / Near-Miss 电弧环 / 拍钟黄金冲击波池
 * - 220 双面高光彩带池（终点狂欢 & 好友观战礼炮整活）
 * - 浮动 3D 领跑冠军皇冠（动态追踪全场第一名，单人/AI/联机好友共用！）
 */

const MAX_SPLASH = 260;
const MAX_RIPPLE = 36;
const MAX_STARS = 48;
const MAX_CONFETTI = 220;

const CONFETTI_COLORS = [
  PALETTE.wulingLime,
  PALETTE.sunYellow,
  PALETTE.coralRed,
  PALETTE.waterCyan,
  PALETTE.bauhiniaPink,
  0xffffff,
  PALETTE.goldBright,
];

const _m4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _euler = new THREE.Euler();
const _col = new THREE.Color();

function createSplashBillboardMaterial() {
  const mat = new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      attribute float aAlpha;
      varying vec2 vUv;
      varying float vAlpha;
      varying vec3 vCol;
      void main() {
        vUv = uv;
        vAlpha = aAlpha;
        #ifdef USE_INSTANCING_COLOR
          vCol = instanceColor;
        #else
          vCol = vec3(0.92, 0.98, 1.0);
        #endif
        vec3 instPos = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        float sx = length(vec3(instanceMatrix[0][0], instanceMatrix[0][1], instanceMatrix[0][2]));
        float sy = length(vec3(instanceMatrix[1][0], instanceMatrix[1][1], instanceMatrix[1][2]));
        vec4 mvCenter = modelViewMatrix * vec4(instPos, 1.0);
        mvCenter.xy += position.xy * vec2(sx, sy);
        gl_Position = projectionMatrix * mvCenter;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying float vAlpha;
      varying vec3 vCol;
      void main() {
        if (vAlpha <= 0.004) discard;
        vec2 p = vUv * 2.0 - 1.0;
        float r2 = dot(p, p);
        if (r2 >= 1.0) discard;
        float soft = pow(max(1e-4, 1.0 - r2), 1.45);
        float core = smoothstep(0.68, 0.0, r2);
        vec3 col = mix(vCol, vec3(1.0), core * 0.55);
        gl_FragColor = vec4(col, soft * vAlpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  mat.userData.skipAnimeOutline = true;
  return mat;
}

function createRippleRingMaterial() {
  const mat = new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      attribute float aAlpha;
      varying vec2 vUv;
      varying float vAlpha;
      void main() {
        vUv = uv;
        vAlpha = aAlpha;
        vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying float vAlpha;
      void main() {
        if (vAlpha <= 0.004) discard;
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0 || r < 0.36) discard;
        float ring1 = smoothstep(0.99, 0.85, r) * smoothstep(0.66, 0.80, r);
        float ring2 = smoothstep(0.64, 0.52, r) * smoothstep(0.38, 0.48, r) * 0.72;
        float a = (ring1 + ring2) * vAlpha;
        if (a <= 0.004) discard;
        gl_FragColor = vec4(vec3(0.90, 0.98, 1.0), a);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  mat.userData.skipAnimeOutline = true;
  return mat;
}

function createHitStarAndWaveMaterial() {
  const mat = new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      attribute float aAlpha;
      attribute float aKind;
      varying vec2 vUv;
      varying float vAlpha;
      varying float vKind;
      varying vec3 vCol;
      void main() {
        vUv = uv;
        vAlpha = aAlpha;
        vKind = aKind;
        #ifdef USE_INSTANCING_COLOR
          vCol = instanceColor;
        #else
          vCol = vec3(1.0, 0.9, 0.25);
        #endif
        vec3 instPos = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        float s = length(vec3(instanceMatrix[0][0], instanceMatrix[0][1], instanceMatrix[0][2]));
        vec4 mvCenter = modelViewMatrix * vec4(instPos, 1.0);
        mvCenter.xy += position.xy * s;
        gl_Position = projectionMatrix * mvCenter;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying float vAlpha;
      varying float vKind;
      varying vec3 vCol;
      void main() {
        if (vAlpha <= 0.004) discard;
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;
        float shape = 0.0;
        if (vKind > 0.5) {
          float outer = smoothstep(1.0, 0.82, r) * smoothstep(0.58, 0.78, r);
          float inner = smoothstep(0.68, 0.52, r) * smoothstep(0.36, 0.48, r) * 0.65;
          shape = outer + inner;
        } else {
          float ang = (r > 1e-4) ? atan(p.y, p.x) : 0.0;
          float rays = 0.50 + 0.50 * cos(ang * 6.0);
          float star = smoothstep(rays, rays * 0.30, r);
          float core = smoothstep(0.36, 0.0, r);
          shape = clamp(star + core * 0.75, 0.0, 1.0);
        }
        float a = clamp(shape * vAlpha, 0.0, 1.0);
        if (!(a > 0.005)) discard;
        gl_FragColor = vec4(vCol * 1.75, a);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  mat.userData.skipAnimeOutline = true;
  return mat;
}

// ---------------------------------------------------------------------------
// GPU THREE.Points：Stage 3 双高压水炮 + CP1 水雾 + 终点 4 门 22m 冲天礼炮水柱
// ---------------------------------------------------------------------------
function createGpuWaterJetsSystem() {
  const perCannon = 100;
  const mistCount = 80;
  const pyroCount = 160; // 4 座胜利水幕炮 × 40 粒
  const total = perCannon * 2 + mistCount + pyroCount;

  const positions = new Float32Array(total * 3);
  const aPhase = new Float32Array(total);
  const aSpread = new Float32Array(total * 3);
  const aGroup = new Float32Array(total); // 0=c0, 1=c1, 2=cp1 mist, 3=victory pyro fountains

  let seed = 9021;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let c = 0; c < 2; c++) {
    const cn = STAGE3_CFG.cannons[c];
    for (let i = 0; i < perCannon; i++) {
      const idx = c * perCannon + i;
      positions[idx * 3] = cn.x;
      positions[idx * 3 + 1] = hToY(cn.nozzleH);
      positions[idx * 3 + 2] = cn.z;
      aPhase[idx] = i / perCannon;
      aSpread[idx * 3] = (rand() - 0.5) * 1.3;
      aSpread[idx * 3 + 1] = (rand() - 0.35) * 1.1;
      aSpread[idx * 3 + 2] = (rand() - 0.5) * 1.3;
      aGroup[idx] = c;
    }
  }

  const cp1 = CHECKPOINTS[0];
  for (let i = 0; i < mistCount; i++) {
    const idx = perCannon * 2 + i;
    positions[idx * 3] = cp1.centerX + (rand() - 0.5) * 2.2;
    positions[idx * 3 + 1] = hToY(cp1.h) + 4.4;
    positions[idx * 3 + 2] = Z_CENTER + (rand() - 0.5) * 8.6;
    aPhase[idx] = rand();
    aSpread[idx * 3] = (rand() - 0.5) * 0.9;
    aSpread[idx * 3 + 1] = 3.2 + rand() * 0.9;
    aSpread[idx * 3 + 2] = (rand() - 0.5) * 0.9;
    aGroup[idx] = 2.0;
  }

  // 终点 4 座冲天喷泉柱锚点（领奖台四角）
  const pyroAnchors = [
    { x: -186.5, z: Z_CENTER - 10.5 },
    { x: -186.5, z: Z_CENTER + 10.5 },
    { x: -169.5, z: Z_CENTER - 12.0 },
    { x: -169.5, z: Z_CENTER + 12.0 },
  ];
  for (let i = 0; i < pyroCount; i++) {
    const idx = perCannon * 2 + mistCount + i;
    const anc = pyroAnchors[i % pyroAnchors.length];
    positions[idx * 3] = anc.x;
    positions[idx * 3 + 1] = hToY(FINISH_PODIUM.h) + 0.4;
    positions[idx * 3 + 2] = anc.z;
    aPhase[idx] = (i / pyroCount) + rand() * 0.1;
    aSpread[idx * 3] = (rand() - 0.5) * 2.4;
    aSpread[idx * 3 + 1] = 15.0 + rand() * 7.5;
    aSpread[idx * 3 + 2] = (rand() - 0.5) * 2.4;
    aGroup[idx] = 3.0;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(aPhase, 1));
  geo.setAttribute('aSpread', new THREE.BufferAttribute(aSpread, 3));
  geo.setAttribute('aGroup', new THREE.BufferAttribute(aGroup, 1));

  const uTime = { value: 0 };
  const uCannon0Origin = { value: new THREE.Vector3(STAGE3_CFG.cannons[0].x, hToY(STAGE3_CFG.cannons[0].nozzleH), STAGE3_CFG.cannons[0].z) };
  const uCannon1Origin = { value: new THREE.Vector3(STAGE3_CFG.cannons[1].x, hToY(STAGE3_CFG.cannons[1].nozzleH), STAGE3_CFG.cannons[1].z) };
  const uCannon0Dir = { value: new THREE.Vector3(0, 0.08, 1).normalize() };
  const uCannon1Dir = { value: new THREE.Vector3(0, 0.08, -1).normalize() };
  const uCannonActive = { value: new THREE.Vector2(0, 0) };
  const uPyroIntensity = { value: 0.0 }; // 平时关闭不抢戏，拍钟夺冠时拉满 1.0 冲天礼炮！

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime,
      uCannon0Origin,
      uCannon1Origin,
      uCannon0Dir,
      uCannon1Dir,
      uCannonActive,
      uPyroIntensity,
    },
    vertexShader: /* glsl */ `
      attribute float aPhase;
      attribute vec3 aSpread;
      attribute float aGroup;
      uniform float uTime;
      uniform vec3 uCannon0Origin;
      uniform vec3 uCannon1Origin;
      uniform vec3 uCannon0Dir;
      uniform vec3 uCannon1Dir;
      uniform vec2 uCannonActive;
      uniform float uPyroIntensity;
      varying float vAlpha;
      varying float vKind;
      void main() {
        vec3 wp = position;
        float ptSize = 20.0;
        if (aGroup > 2.5) {
          if (uPyroIntensity < 0.01) {
            vAlpha = 0.0;
            vKind = 2.0;
            ptSize = 0.0;
          } else {
            float life = fract(aPhase + uTime * mix(0.65, 1.35, uPyroIntensity));
            float hMax = aSpread.y * mix(0.28, 1.0, uPyroIntensity);
            wp.x += aSpread.x * life * (0.4 + uPyroIntensity * 0.9);
            wp.z += aSpread.z * life * (0.4 + uPyroIntensity * 0.9);
            wp.y += hMax * (1.0 - (1.0 - life) * (1.0 - life)) - 4.2 * life * life * life;
            vAlpha = sin(life * 3.14159) * smoothstep(0.01, 0.20, uPyroIntensity) * mix(0.32, 0.92, uPyroIntensity);
            vKind = 2.0;
            ptSize = mix(14.0, 34.0, uPyroIntensity) * (0.65 + life * 0.85);
          }
        } else if (aGroup > 1.5) {
          float life = fract(aPhase + uTime * 0.45);
          wp.x += aSpread.x * life;
          wp.y -= aSpread.y * life;
          wp.z += aSpread.z * life;
          vAlpha = sin(life * 3.14159) * 0.36;
          vKind = 1.0;
          ptSize = 24.0 * (0.65 + life * 0.8);
        } else {
          float cannonOn = aGroup < 0.5 ? uCannonActive.x : uCannonActive.y;
          vec3 origin = aGroup < 0.5 ? uCannon0Origin : uCannon1Origin;
          vec3 dir = aGroup < 0.5 ? uCannon0Dir : uCannon1Dir;
          float life = fract(aPhase + uTime * 2.5);
          float travel = life * 13.5;
          wp = origin + dir * travel + aSpread * (life * life * 1.25);
          wp.y -= 2.2 * life * life;
          vAlpha = cannonOn * smoothstep(0.0, 0.08, life) * (1.0 - smoothstep(0.75, 1.0, life)) * 0.88;
          vKind = 0.0;
          ptSize = (22.0 + life * 28.0) * cannonOn;
        }
        vec4 mv = modelViewMatrix * vec4(wp, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(ptSize * (18.0 / max(1.5, -mv.z)), 2.0, 56.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vAlpha;
      varying float vKind;
      void main() {
        if (vAlpha <= 0.01) discard;
        vec2 p = gl_PointCoord * 2.0 - 1.0;
        float r2 = dot(p, p);
        if (r2 >= 1.0) discard;
        float soft = pow(max(1e-4, 1.0 - r2), 1.45);
        vec3 baseCol = vKind > 1.5 ? vec3(0.86, 0.97, 1.0) : vec3(0.66, 0.93, 1.0);
        vec3 col = mix(baseCol, vec3(1.0, 1.0, 1.0), (1.0 - r2) * 0.55);
        gl_FragColor = vec4(col, soft * vAlpha);
      }
    `,
    transparent: true,
    depthWrite: false,
  });
  mat.userData.skipAnimeOutline = true;

  const points = new THREE.Points(geo, mat);
  points.name = 'RiverRush_VfxWaterJetsAndPyro';
  points.frustumCulled = false;
  points.userData.obstacle = false;
  points.userData.skipAnimeOutline = true;

  return {
    points,
    uTime,
    uCannon0Origin,
    uCannon1Origin,
    uCannon0Dir,
    uCannon1Dir,
    uCannonActive,
    uPyroIntensity,
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}

// ---------------------------------------------------------------------------
// 浮动 3D 领跑冠军皇冠（追踪当前第 1 名选手头顶）
// ---------------------------------------------------------------------------
function createLeaderCrown() {
  const group = new THREE.Group();
  group.name = 'RiverRush_LeaderCrown';
  group.visible = false;
  group.userData.obstacle = false;

  const goldMat = new THREE.MeshBasicMaterial({ color: 0xfde047, toneMapped: false });
  goldMat.userData.skipAnimeOutline = true;
  const gemMat = new THREE.MeshBasicMaterial({ color: 0xff4757, toneMapped: false });
  gemMat.userData.skipAnimeOutline = true;

  const geos = [];
  const ringGeo = new THREE.TorusGeometry(0.24, 0.055, 6, 12);
  ringGeo.rotateX(Math.PI * 0.5);
  geos.push(ringGeo);
  const ring = new THREE.Mesh(ringGeo, goldMat);
  ring.userData.obstacle = false;
  ring.userData.skipAnimeOutline = true;
  group.add(ring);

  const spikeGeo = new THREE.ConeGeometry(0.08, 0.28, 4);
  geos.push(spikeGeo);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const sp = new THREE.Mesh(spikeGeo, goldMat);
    sp.position.set(Math.cos(a) * 0.22, 0.14, Math.sin(a) * 0.22);
    sp.userData.obstacle = false;
    sp.userData.skipAnimeOutline = true;
    group.add(sp);
  }
  const gemGeo = new THREE.OctahedronGeometry(0.09, 0);
  geos.push(gemGeo);
  const gem = new THREE.Mesh(gemGeo, gemMat);
  gem.position.set(0, 0.16, 0.25);
  gem.userData.obstacle = false;
  gem.userData.skipAnimeOutline = true;
  group.add(gem);

  return {
    group,
    dispose() {
      for (const g of geos) g.dispose();
      goldMat.dispose();
      gemMat.dispose();
    },
  };
}

// ---------------------------------------------------------------------------
// 主工厂：createVfx(materials)
// ---------------------------------------------------------------------------
export function createVfx(/* materials */) {
  const root = new THREE.Group();
  root.name = 'RiverRush_VfxRoot';
  root.userData.obstacle = false;

  // --- Pool 1: 260 软边广告牌巨浪水花/泡沫 ---
  const splashGeo = new THREE.PlaneGeometry(1, 1);
  const splashAlphas = new Float32Array(MAX_SPLASH);
  const splashAlphaAttr = new THREE.InstancedBufferAttribute(splashAlphas, 1);
  splashGeo.setAttribute('aAlpha', splashAlphaAttr);
  const splashMat = createSplashBillboardMaterial();
  const splashInst = new THREE.InstancedMesh(splashGeo, splashMat, MAX_SPLASH);
  splashInst.name = 'RiverRush_VfxSplash';
  splashInst.frustumCulled = false;
  splashInst.castShadow = false;
  splashInst.receiveShadow = false;
  splashInst.visible = false;
  splashInst.userData.obstacle = false;
  splashInst.userData.skipAnimeOutline = true;
  root.add(splashInst);

  const splashes = Array.from({ length: MAX_SPLASH }, () => ({
    alive: false,
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    age: 0,
    life: 0.7,
    size0: 0.5,
    size1: 1.6,
    gravity: 16.0,
  }));
  let splashCursor = 0;

  // --- Pool 2: 36 水面扩散涟漪圆环 ---
  const rippleGeo = new THREE.PlaneGeometry(1, 1);
  rippleGeo.rotateX(-Math.PI * 0.5);
  const rippleAlphas = new Float32Array(MAX_RIPPLE);
  const rippleAlphaAttr = new THREE.InstancedBufferAttribute(rippleAlphas, 1);
  rippleGeo.setAttribute('aAlpha', rippleAlphaAttr);
  const rippleMat = createRippleRingMaterial();
  const rippleInst = new THREE.InstancedMesh(rippleGeo, rippleMat, MAX_RIPPLE);
  rippleInst.name = 'RiverRush_VfxRipples';
  rippleInst.frustumCulled = false;
  rippleInst.castShadow = false;
  rippleInst.receiveShadow = false;
  rippleInst.visible = false;
  rippleInst.userData.obstacle = false;
  rippleInst.userData.skipAnimeOutline = true;
  root.add(rippleInst);

  const ripples = Array.from({ length: MAX_RIPPLE }, () => ({
    alive: false,
    x: 0,
    z: 0,
    age: 0,
    life: 1.3,
    r0: 0.9,
    r1: 6.2,
  }));
  let rippleCursor = 0;

  // --- Pool 3: GPU THREE.Points 水炮射流 + CP1 水雾 + 终点礼炮水柱 ---
  const gpuJets = createGpuWaterJetsSystem();
  root.add(gpuJets.points);

  // --- Pool 4: 48 漫画撞击星芒 / Near-Miss 能量环 / 拍钟黄金冲击波 ---
  const starGeo = new THREE.PlaneGeometry(1, 1);
  const starAlphas = new Float32Array(MAX_STARS);
  const starKinds = new Float32Array(MAX_STARS);
  const starAlphaAttr = new THREE.InstancedBufferAttribute(starAlphas, 1);
  const starKindAttr = new THREE.InstancedBufferAttribute(starKinds, 1);
  starGeo.setAttribute('aAlpha', starAlphaAttr);
  starGeo.setAttribute('aKind', starKindAttr);
  const starMat = createHitStarAndWaveMaterial();
  const starInst = new THREE.InstancedMesh(starGeo, starMat, MAX_STARS);
  starInst.name = 'RiverRush_VfxHitStarsAndWaves';
  starInst.frustumCulled = false;
  starInst.castShadow = false;
  starInst.receiveShadow = false;
  starInst.visible = false;
  starInst.userData.obstacle = false;
  starInst.userData.skipAnimeOutline = true;
  root.add(starInst);

  const stars = Array.from({ length: MAX_STARS }, () => ({
    alive: false,
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    age: 0,
    life: 0.5,
    s0: 0.6,
    s1: 2.8,
    kind: 0,
  }));
  let starCursor = 0;

  // --- Pool 5: 220 双面高光彩带 ---
  const confGeo = new THREE.PlaneGeometry(0.24, 0.46);
  const confMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.96,
    depthWrite: false,
    toneMapped: false,
  });
  confMat.userData.skipAnimeOutline = true;
  const confInst = new THREE.InstancedMesh(confGeo, confMat, MAX_CONFETTI);
  confInst.name = 'RiverRush_VfxConfetti';
  confInst.frustumCulled = false;
  confInst.castShadow = false;
  confInst.receiveShadow = false;
  confInst.visible = false;
  confInst.userData.obstacle = false;
  confInst.userData.skipAnimeOutline = true;
  root.add(confInst);

  const confetti = Array.from({ length: MAX_CONFETTI }, () => ({
    alive: false,
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    rx: 0,
    ry: 0,
    rz: 0,
    vrx: 0,
    vry: 0,
    vrz: 0,
    age: 0,
    life: 3.0,
  }));
  let confCursor = 0;

  // --- Leader Crown ---
  const leaderCrown = createLeaderCrown();
  root.add(leaderCrown.group);

  let pyroTimer = 0;

  // -------------------------------------------------------------------------
  // Public Spawn APIs（零 GC，视觉大幅升级）
  // -------------------------------------------------------------------------
  function spawnSplash(x, z, scale = 1.5) {
    const sc = Math.max(0.6, Math.min(3.2, Number(scale) || 1.5));
    // 1) 中央冲天 6m 高白浪水柱！
    const columnCount = Math.min(24, Math.round(14 * sc));
    for (let i = 0; i < columnCount; i++) {
      const p = splashes[splashCursor];
      const idx = splashCursor;
      splashCursor = (splashCursor + 1) % MAX_SPLASH;
      const ang = Math.random() * Math.PI * 2;
      const spd = (0.4 + Math.random() * 1.4) * sc;
      p.alive = true;
      p.x = x + Math.cos(ang) * 0.35 * sc;
      p.y = WATER_Y + 0.25;
      p.z = z + Math.sin(ang) * 0.35 * sc;
      p.vx = Math.cos(ang) * spd;
      p.vy = (7.2 + Math.random() * 5.8) * sc;
      p.vz = Math.sin(ang) * spd;
      p.age = 0;
      p.life = 0.68 + Math.random() * 0.42;
      p.size0 = 0.42 * sc;
      p.size1 = (1.15 + Math.random() * 0.55) * sc;
      p.gravity = 16.5;
      _col.setHex(i % 2 === 0 ? 0xffffff : 0xc2f2ff);
      splashInst.setColorAt(idx, _col);
    }

    // 2) 四周扇形炸裂大水花
    const burstCount = Math.min(28, Math.round(16 * sc));
    for (let i = 0; i < burstCount; i++) {
      const p = splashes[splashCursor];
      const idx = splashCursor;
      splashCursor = (splashCursor + 1) % MAX_SPLASH;
      const ang = (i / burstCount) * Math.PI * 2 + Math.random() * 0.35;
      const spd = (2.8 + Math.random() * 4.5) * sc;
      p.alive = true;
      p.x = x + Math.cos(ang) * 0.4 * sc;
      p.y = WATER_Y + 0.2;
      p.z = z + Math.sin(ang) * 0.4 * sc;
      p.vx = Math.cos(ang) * spd;
      p.vy = (4.8 + Math.random() * 4.2) * sc;
      p.vz = Math.sin(ang) * spd;
      p.age = 0;
      p.life = 0.62 + Math.random() * 0.38;
      p.size0 = 0.55 * sc;
      p.size1 = (1.55 + Math.random() * 0.75) * sc;
      p.gravity = 15.0;
      _col.setHex(i % 3 === 0 ? 0xffffff : 0x7dd3fc);
      splashInst.setColorAt(idx, _col);
    }
    if (splashInst.instanceColor) splashInst.instanceColor.needsUpdate = true;

    // 3) 3 圈巨幅水面扩散涟漪
    for (let r = 0; r < 3; r++) {
      const rp = ripples[rippleCursor];
      rippleCursor = (rippleCursor + 1) % MAX_RIPPLE;
      rp.alive = true;
      rp.x = x;
      rp.z = z;
      rp.age = r * -0.15;
      rp.life = 1.25 + r * 0.35;
      rp.r0 = 0.9 * sc;
      rp.r1 = (4.8 + r * 2.1) * sc;
    }
  }

  function spawnFoamSpray(x, y, z, vx = 0, vy = 2.4, vz = 0, count = 10) {
    const n = Math.max(1, Math.min(28, Math.round(count)));
    for (let i = 0; i < n; i++) {
      const p = splashes[splashCursor];
      const idx = splashCursor;
      splashCursor = (splashCursor + 1) % MAX_SPLASH;
      p.alive = true;
      p.x = x + (Math.random() - 0.5) * 0.5;
      p.y = y + (Math.random() - 0.5) * 0.3;
      p.z = z + (Math.random() - 0.5) * 0.5;
      p.vx = vx + (Math.random() - 0.5) * 2.8;
      p.vy = vy + Math.random() * 2.2;
      p.vz = vz + (Math.random() - 0.5) * 2.8;
      p.age = 0;
      p.life = 0.38 + Math.random() * 0.34;
      p.size0 = 0.34;
      p.size1 = 1.05 + Math.random() * 0.45;
      p.gravity = 10.5;
      _col.setHex(0xeaf9ff);
      splashInst.setColorAt(idx, _col);
    }
    if (splashInst.instanceColor) splashInst.instanceColor.needsUpdate = true;
  }

  function spawnHitBurst(x, y, z, color = PALETTE.hazardYellow) {
    const n = 7;
    for (let i = 0; i < n; i++) {
      const st = stars[starCursor];
      const idx = starCursor;
      starCursor = (starCursor + 1) % MAX_STARS;
      const ang = (i / n) * Math.PI * 2 + Math.random() * 0.4;
      const spd = i === 0 ? 0.0 : 3.0 + Math.random() * 3.2;
      st.alive = true;
      st.x = x;
      st.y = y;
      st.z = z;
      st.vx = Math.cos(ang) * spd;
      st.vy = i === 0 ? 0.25 : 1.4 + Math.random() * 2.4;
      st.vz = Math.sin(ang) * spd;
      st.age = 0;
      st.life = i === 0 ? 0.42 : 0.54;
      st.s0 = i === 0 ? 0.95 : 0.42;
      st.s1 = i === 0 ? 3.4 : 1.4;
      st.kind = 0.0;
      starKinds[idx] = 0.0;
      _col.setHex(i === 0 ? color : (i % 2 === 0 ? 0xffffff : PALETTE.coralRed));
      starInst.setColorAt(idx, _col);
    }
    starKindAttr.needsUpdate = true;
    if (starInst.instanceColor) starInst.instanceColor.needsUpdate = true;
  }

  function spawnNearMissBurst(x, y, z) {
    const st = stars[starCursor];
    const idx = starCursor;
    starCursor = (starCursor + 1) % MAX_STARS;
    st.alive = true;
    st.x = x;
    st.y = y;
    st.z = z;
    st.vx = 0;
    st.vy = 0.4;
    st.vz = 0;
    st.age = 0;
    st.life = 0.52;
    st.s0 = 0.7;
    st.s1 = 4.2;
    st.kind = 1.0;
    starKinds[idx] = 1.0;
    _col.setHex(PALETTE.wulingLime);
    starInst.setColorAt(idx, _col);
    starKindAttr.needsUpdate = true;
    if (starInst.instanceColor) starInst.instanceColor.needsUpdate = true;
  }

  function spawnBellShockwave(x, y, z) {
    pyroTimer = 9.0; // 引爆终点 4 座 22m 冲天礼炮水柱！
    for (let i = 0; i < 3; i++) {
      const st = stars[starCursor];
      const idx = starCursor;
      starCursor = (starCursor + 1) % MAX_STARS;
      st.alive = true;
      st.x = x;
      st.y = y;
      st.z = z;
      st.vx = 0;
      st.vy = 0;
      st.vz = 0;
      st.age = i * -0.12;
      st.life = 0.85 + i * 0.25;
      st.s0 = 1.2;
      st.s1 = 9.5 + i * 3.0;
      st.kind = 1.0;
      starKinds[idx] = 1.0;
      _col.setHex(i === 0 ? PALETTE.goldBright : (i === 1 ? PALETTE.wulingLime : 0xffffff));
      starInst.setColorAt(idx, _col);
    }
    starKindAttr.needsUpdate = true;
    if (starInst.instanceColor) starInst.instanceColor.needsUpdate = true;
    spawnHitBurst(x, y, z, PALETTE.bronzeGold);
  }

  function spawnConfetti(x, y, z, count = 110) {
    const n = Math.max(1, Math.min(MAX_CONFETTI, Math.round(count)));
    for (let i = 0; i < n; i++) {
      const cf = confetti[confCursor];
      const idx = confCursor;
      confCursor = (confCursor + 1) % MAX_CONFETTI;
      const ang = Math.random() * Math.PI * 2;
      const spd = 2.4 + Math.random() * 7.8;
      cf.alive = true;
      cf.x = x + (Math.random() - 0.5) * 2.2;
      cf.y = y + Math.random() * 1.2;
      cf.z = z + (Math.random() - 0.5) * 2.2;
      cf.vx = Math.cos(ang) * spd;
      cf.vy = 7.2 + Math.random() * 7.8;
      cf.vz = Math.sin(ang) * spd;
      cf.rx = Math.random() * Math.PI * 2;
      cf.ry = Math.random() * Math.PI * 2;
      cf.rz = Math.random() * Math.PI * 2;
      cf.vrx = (Math.random() - 0.5) * 12;
      cf.vry = (Math.random() - 0.5) * 12;
      cf.vrz = (Math.random() - 0.5) * 12;
      cf.age = 0;
      cf.life = 2.6 + Math.random() * 1.8;
      _col.setHex(CONFETTI_COLORS[i % CONFETTI_COLORS.length]);
      confInst.setColorAt(idx, _col);
    }
    if (confInst.instanceColor) confInst.instanceColor.needsUpdate = true;
  }

  function triggerPyroBurst(durationSec = 5.5) {
    pyroTimer = Math.max(pyroTimer, durationSec);
  }

  function setCannonActive(idx, active, origin = null, dir = null) {
    const i = idx === 1 ? 1 : 0;
    if (i === 0) {
      gpuJets.uCannonActive.value.x = active ? 1.0 : 0.0;
      if (origin) gpuJets.uCannon0Origin.value.set(origin.x, origin.y, origin.z);
      if (dir) gpuJets.uCannon0Dir.value.set(dir.x, dir.y, dir.z).normalize();
    } else {
      gpuJets.uCannonActive.value.y = active ? 1.0 : 0.0;
      if (origin) gpuJets.uCannon1Origin.value.set(origin.x, origin.y, origin.z);
      if (dir) gpuJets.uCannon1Dir.value.set(dir.x, dir.y, dir.z).normalize();
    }
  }

  function setLeaderPosition(x, y, z, visible = true) {
    leaderCrown.group.visible = Boolean(visible);
    if (visible) {
      leaderCrown.group.position.set(x, y, z);
    }
  }

  // -------------------------------------------------------------------------
  // Per-frame update
  // -------------------------------------------------------------------------
  function update(dt, t, isFarSleep = false) {
    if (isFarSleep) {
      gpuJets.points.visible = false;
      return;
    }
    gpuJets.points.visible = true;
    const safeDt = Math.min(0.08, Math.max(0, Number(dt) || 0));
    gpuJets.uTime.value = t;

    if (pyroTimer > 0) pyroTimer = Math.max(0, pyroTimer - safeDt);
    const targetPyro = pyroTimer > 0 ? 1.0 : 0.0;
    gpuJets.uPyroIntensity.value += (targetPyro - gpuJets.uPyroIntensity.value) * Math.min(1, safeDt * 4.5);

    if (leaderCrown.group.visible) {
      leaderCrown.group.rotation.y = t * 2.8;
      leaderCrown.group.position.y += Math.sin(t * 5.2) * 0.08;
    }

    // 1. Splash
    let activeSplash = 0;
    for (let i = 0; i < MAX_SPLASH; i++) {
      const p = splashes[i];
      if (!p.alive) {
        splashAlphas[i] = 0;
        continue;
      }
      p.age += safeDt;
      if (p.age >= p.life) {
        p.alive = false;
        splashAlphas[i] = 0;
        continue;
      }
      p.vy -= p.gravity * safeDt;
      p.x += p.vx * safeDt;
      p.y += p.vy * safeDt;
      p.z += p.vz * safeDt;

      const u = p.age / p.life;
      const sz = p.size0 + (p.size1 - p.size0) * u;
      splashAlphas[i] = Math.sin(u * Math.PI) * 0.90;
      _pos.set(p.x, p.y, p.z);
      _quat.identity();
      _scale.set(sz, sz, 1);
      _m4.compose(_pos, _quat, _scale);
      splashInst.setMatrixAt(i, _m4);
      activeSplash++;
    }
    splashInst.visible = activeSplash > 0;
    if (activeSplash > 0) {
      splashInst.instanceMatrix.needsUpdate = true;
      splashAlphaAttr.needsUpdate = true;
    }

    // 2. Ripples
    let activeRipple = 0;
    for (let i = 0; i < MAX_RIPPLE; i++) {
      const rp = ripples[i];
      if (!rp.alive) {
        rippleAlphas[i] = 0;
        continue;
      }
      rp.age += safeDt;
      if (rp.age >= rp.life) {
        rp.alive = false;
        rippleAlphas[i] = 0;
        continue;
      }
      if (rp.age < 0) {
        rippleAlphas[i] = 0;
        activeRipple++;
        continue;
      }
      const u = rp.age / rp.life;
      const diam = (rp.r0 + (rp.r1 - rp.r0) * Math.sqrt(u)) * 2.0;
      rippleAlphas[i] = (1.0 - u) * 0.78;
      _pos.set(rp.x, WATER_Y + 0.06, rp.z);
      _quat.identity();
      _scale.set(diam, 1, diam);
      _m4.compose(_pos, _quat, _scale);
      rippleInst.setMatrixAt(i, _m4);
      activeRipple++;
    }
    rippleInst.visible = activeRipple > 0;
    if (activeRipple > 0) {
      rippleInst.instanceMatrix.needsUpdate = true;
      rippleAlphaAttr.needsUpdate = true;
    }

    // 3. Stars & Shockwaves
    let activeStars = 0;
    for (let i = 0; i < MAX_STARS; i++) {
      const st = stars[i];
      if (!st.alive) {
        starAlphas[i] = 0;
        continue;
      }
      st.age += safeDt;
      if (st.age >= st.life) {
        st.alive = false;
        starAlphas[i] = 0;
        continue;
      }
      if (st.age < 0) {
        starAlphas[i] = 0;
        activeStars++;
        continue;
      }
      st.x += st.vx * safeDt;
      st.y += st.vy * safeDt;
      st.z += st.vz * safeDt;
      const u = st.age / st.life;
      const s = st.s0 + (st.s1 - st.s0) * Math.pow(u, 0.55);
      starAlphas[i] = (1.0 - u) * 0.98;
      _pos.set(st.x, st.y, st.z);
      _quat.identity();
      _scale.set(s, s, 1);
      _m4.compose(_pos, _quat, _scale);
      starInst.setMatrixAt(i, _m4);
      activeStars++;
    }
    starInst.visible = activeStars > 0;
    if (activeStars > 0) {
      starInst.instanceMatrix.needsUpdate = true;
      starAlphaAttr.needsUpdate = true;
    }

    // 4. Confetti
    let activeConf = 0;
    for (let i = 0; i < MAX_CONFETTI; i++) {
      const cf = confetti[i];
      if (!cf.alive) {
        _m4.makeScale(0, 0, 0);
        confInst.setMatrixAt(i, _m4);
        continue;
      }
      cf.age += safeDt;
      if (cf.age >= cf.life) {
        cf.alive = false;
        _m4.makeScale(0, 0, 0);
        confInst.setMatrixAt(i, _m4);
        continue;
      }
      cf.vy -= 5.8 * safeDt;
      cf.vx *= Math.exp(-1.1 * safeDt);
      cf.vz *= Math.exp(-1.1 * safeDt);
      cf.x += cf.vx * safeDt + Math.sin(t * 4.5 + i) * 0.8 * safeDt;
      cf.y += cf.vy * safeDt;
      cf.z += cf.vz * safeDt + Math.cos(t * 3.8 + i) * 0.8 * safeDt;
      cf.rx += cf.vrx * safeDt;
      cf.ry += cf.vry * safeDt;
      cf.rz += cf.vrz * safeDt;

      const fade = cf.age > cf.life * 0.72 ? Math.max(0, 1 - (cf.age - cf.life * 0.72) / (cf.life * 0.28)) : 1;
      _pos.set(cf.x, cf.y, cf.z);
      _euler.set(cf.rx, cf.ry, cf.rz);
      _quat.setFromEuler(_euler);
      _scale.setScalar(fade);
      _m4.compose(_pos, _quat, _scale);
      confInst.setMatrixAt(i, _m4);
      activeConf++;
    }
    confInst.visible = activeConf > 0;
    if (activeConf > 0) {
      confInst.instanceMatrix.needsUpdate = true;
    }
  }

  function dispose() {
    splashInst.dispose();
    rippleInst.dispose();
    starInst.dispose();
    confInst.dispose();
    splashGeo.dispose();
    splashMat.dispose();
    rippleGeo.dispose();
    rippleMat.dispose();
    gpuJets.dispose();
    starGeo.dispose();
    starMat.dispose();
    confGeo.dispose();
    confMat.dispose();
    leaderCrown.dispose();
  }

  return {
    root,
    spawnSplash,
    spawnFoamSpray,
    spawnHitBurst,
    spawnNearMissBurst,
    spawnBellShockwave,
    spawnConfetti,
    triggerPyroBurst,
    setCannonActive,
    setLeaderPosition,
    update,
    dispose,
  };
}
