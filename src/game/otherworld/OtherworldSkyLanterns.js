import * as THREE from 'three';

/**
 * 午夜里世界 · 600 盏中式孔明祈愿天灯 + 900 颗星尘萤火粒子（OtherworldSkyLanterns）
 *
 * - 仅 2 Draw Calls（600 盏孔明灯 1 InstancedMesh + 900 颗星尘 1 Points），全 GPU 环形包裹零 CPU 逐帧循环；
 * - 0 动态 PointLight / SpotLight、0 系统 Emoji、全非碰撞透传。
 */

const LANTERN_COUNT = 600;
const LANTERN_BOX_XZ = 1280.0;
const LANTERN_LOW_BOX_XZ = 520.0;
const LANTERN_LOW_MIN_Y = 14.0;
const LANTERN_LOW_MAX_Y = 76.0;
const LANTERN_MIN_Y = 18.0;
const LANTERN_MAX_Y = 195.0;

const STARDUST_COUNT = 900;
const STARDUST_BOX_XZ = 420.0;
const STARDUST_MIN_Y = 2.0;
const STARDUST_MAX_Y = 85.0;

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 8 棱中式孔明灯雕塑轮廓（底部窄口发光、中部微鼓、顶部柔和圆拱丝绢顶，绝非方块）
 */
function buildKongmingLanternGeometry() {
  const profile = [
    new THREE.Vector2(0.01, 0.04),
    new THREE.Vector2(0.24, 0.0),
    new THREE.Vector2(0.32, 0.24),
    new THREE.Vector2(0.45, 0.62),
    new THREE.Vector2(0.49, 0.94),
    new THREE.Vector2(0.40, 1.12),
    new THREE.Vector2(0.18, 1.22),
    new THREE.Vector2(0.01, 1.25),
  ];
  const lathe = new THREE.LatheGeometry(profile, 8);
  const geo = lathe.index ? lathe.toNonIndexed() : lathe.clone();
  lathe.dispose();
  geo.computeVertexNormals();

  const pos = geo.attributes.position;
  const hArr = new Float32Array(pos.count);
  const angArr = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    hArr[i] = THREE.MathUtils.clamp(y / 1.25, 0, 1);
    angArr[i] = Math.atan2(z, x);
  }
  geo.setAttribute('aLanternH', new THREE.BufferAttribute(hArr, 1));
  geo.setAttribute('aLanternAng', new THREE.BufferAttribute(angArr, 1));

  // 为 600 盏天灯写入只读 InstancedBufferAttribute（~42% 填充街区低空 y=14..76m 让老街步行视角满眼温暖天灯，~58% 铺满高空 18..195m）
  const rnd = mulberry32(20261204);
  const seedPos = new Float32Array(LANTERN_COUNT * 4);
  const seedMotion = new Float32Array(LANTERN_COUNT * 4);
  const lowTierCount = Math.floor(LANTERN_COUNT * 0.42);
  for (let i = 0; i < LANTERN_COUNT; i++) {
    const isLowTier = i < lowTierCount;
    const xzSpan = isLowTier ? LANTERN_LOW_BOX_XZ : LANTERN_BOX_XZ;
    const ySpan = isLowTier ? (LANTERN_LOW_MAX_Y - LANTERN_LOW_MIN_Y) : (LANTERN_MAX_Y - LANTERN_MIN_Y);

    seedPos[i * 4] = (rnd() - 0.5) * xzSpan;
    seedPos[i * 4 + 1] = rnd() * ySpan;
    seedPos[i * 4 + 2] = (rnd() - 0.5) * xzSpan;
    // 1.35× 饱满雕塑轮廓缩放（街区低空略致密精致，高空轮廓清晰可见）
    seedPos[i * 4 + 3] = isLowTier ? (1.12 + rnd() * 0.52) : (1.28 + rnd() * 0.78);

    seedMotion[i * 4] = isLowTier ? (0.65 + rnd() * 0.72) : (0.95 + rnd() * 1.15); // 上升速度 m/s
    seedMotion[i * 4 + 1] = rnd() * Math.PI * 2;                                   // 摆动相位
    seedMotion[i * 4 + 2] = isLowTier ? 1.0 : 0.0;                                 // 层级标记（1=街区低空，0=高空天幕）
    seedMotion[i * 4 + 3] = rnd();                                                 // 暖色温微差
  }
  geo.setAttribute('aSeedPos', new THREE.InstancedBufferAttribute(seedPos, 4));
  geo.setAttribute('aSeedMotion', new THREE.InstancedBufferAttribute(seedMotion, 4));
  geo.computeBoundingSphere();
  return geo;
}

function createLanternMaterial(uniforms) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: uniforms.uTime,
      uMix: uniforms.uMix,
      uAnchor: uniforms.uAnchor,
    },
    vertexShader: `
      attribute float aLanternH;
      attribute float aLanternAng;
      attribute vec4 aSeedPos;
      attribute vec4 aSeedMotion;

      uniform float uTime;
      uniform vec3 uAnchor;

      varying float vH;
      varying float vAng;
      varying float vPhase;
      varying float vWarmth;
      varying float vHeightAlpha;
      varying float vFresnel;

      void main() {
        vH = aLanternH;
        vAng = aLanternAng;
        vPhase = aSeedMotion.y;
        vWarmth = aSeedMotion.w;

        bool isLowTier = aSeedMotion.z > 0.5;
        float boxXZ = isLowTier ? ${LANTERN_LOW_BOX_XZ.toFixed(1)} : ${LANTERN_BOX_XZ.toFixed(1)};
        float halfXZ = boxXZ * 0.5;
        float minY = isLowTier ? ${LANTERN_LOW_MIN_Y.toFixed(1)} : ${LANTERN_MIN_Y.toFixed(1)};
        float maxY = isLowTier ? ${LANTERN_LOW_MAX_Y.toFixed(1)} : ${LANTERN_MAX_Y.toFixed(1)};
        float spanY = maxY - minY;

        // 围绕玩家/相机无缝环形包裹（低空街区 520m 致密暖灯 + 高空 1280m 满天星河天灯）
        float wx = uAnchor.x + mod(aSeedPos.x - uAnchor.x + halfXZ, boxXZ) - halfXZ;
        float wz = uAnchor.z + mod(aSeedPos.z - uAnchor.z + halfXZ, boxXZ) - halfXZ;
        float wy = minY + mod(aSeedPos.y + uTime * aSeedMotion.x, spanY);

        // 轻风缓慢飘移与微倾摆动
        float tSway = uTime * 0.65 + aSeedMotion.y;
        float swayAmp = isLowTier ? 1.45 : 2.55;
        wx += sin(tSway) * swayAmp;
        wz += cos(tSway * 0.83) * swayAmp;

        // 底部平滑淡入 + 顶部平滑淡出（0 突兀跳变）
        float fadeBot = smoothstep(minY, minY + (isLowTier ? 6.0 : 14.0), wy);
        float fadeTop = 1.0 - smoothstep(maxY - (isLowTier ? 12.0 : 26.0), maxY, wy);
        vHeightAlpha = fadeBot * fadeTop;

        // 轻微随风摇曳倾斜
        float tiltX = sin(tSway * 1.15) * 0.11;
        float tiltZ = cos(tSway * 0.95) * 0.11;
        vec3 p = position * aSeedPos.w;
        p.x += p.y * tiltZ;
        p.z += p.y * tiltX;

        vec3 worldPos = vec3(wx, wy, wz) + p;
        vec4 mvPos = viewMatrix * vec4(worldPos, 1.0);
        vec3 vN = normalize(mat3(viewMatrix) * normal);
        vec3 vV = normalize(-mvPos.xyz);
        vFresnel = pow(1.0 - clamp(abs(dot(vN, vV)), 0.0, 1.0), 1.8);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uMix;

      varying float vH;
      varying float vAng;
      varying float vPhase;
      varying float vWarmth;
      varying float vHeightAlpha;
      varying float vFresnel;

      void main() {
        // 温柔烛火闪烁
        float flicker = 0.91 + 0.09 * sin(uTime * 3.8 + vPhase * 5.0) * cos(uTime * 2.1 + vPhase);

        // 炽暖金焰内芯 -> 蜜桃琥珀丝绢 -> 顶部柔朱红光晕 + 柔和暖金边缘 Bloom 辉光
        vec3 flameCore = vec3(1.78, 1.40, 0.64);
        vec3 warmSilk = mix(vec3(1.32, 0.68, 0.34), vec3(1.42, 0.86, 0.40), vWarmth);
        vec3 upperCap = vec3(0.96, 0.38, 0.25);

        vec3 col = mix(flameCore, warmSilk, smoothstep(0.06, 0.48, vH));
        col = mix(col, upperCap, smoothstep(0.66, 1.0, vH));
        col += vec3(0.55, 0.34, 0.12) * vFresnel * (1.0 - vH * 0.45);

        // 8 条精致隐约竹骨纹理
        float rib = 0.91 + 0.09 * cos(vAng * 8.0);
        col *= rib * flicker;

        float alpha = clamp(mix(0.98, 0.84, vH) * vHeightAlpha * uMix, 0.0, 1.0);
        if (alpha < 0.005) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

function buildStardustGeometry() {
  const rnd = mulberry32(884219);
  const positions = new Float32Array(STARDUST_COUNT * 3);
  const seeds = new Float32Array(STARDUST_COUNT * 4);
  const colors = new Float32Array(STARDUST_COUNT * 3);

  const palette = [
    new THREE.Color(0x52f0ff), // 星海青蓝
    new THREE.Color(0xb892ff), // 紫罗兰星云
    new THREE.Color(0xffe28a), // 暖金萤火
  ];

  for (let i = 0; i < STARDUST_COUNT; i++) {
    positions[i * 3] = (rnd() - 0.5) * STARDUST_BOX_XZ;
    positions[i * 3 + 1] = rnd() * (STARDUST_MAX_Y - STARDUST_MIN_Y);
    positions[i * 3 + 2] = (rnd() - 0.5) * STARDUST_BOX_XZ;

    seeds[i * 4] = 0.45 + rnd() * 1.15;     // 上浮速度
    seeds[i * 4 + 1] = rnd() * Math.PI * 2; // 闪烁相位
    seeds[i * 4 + 2] = 0.7 + rnd() * 1.5;   // 点大小权重
    seeds[i * 4 + 3] = 0.8 + rnd() * 1.6;   // 螺旋飘移半径

    const c = palette[Math.floor(rnd() * palette.length) % palette.length];
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeBoundingSphere();
  return geo;
}

function createStardustMaterial(uniforms) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: uniforms.uTime,
      uMix: uniforms.uMix,
      uAnchor: uniforms.uAnchor,
    },
    vertexShader: `
      attribute vec4 aSeed;
      attribute vec3 color;

      uniform float uTime;
      uniform float uMix;
      uniform vec3 uAnchor;

      varying vec3 vColor;
      varying float vTwinkle;

      void main() {
        vColor = color;
        float boxXZ = ${STARDUST_BOX_XZ.toFixed(1)};
        float halfXZ = boxXZ * 0.5;
        float spanY = ${(STARDUST_MAX_Y - STARDUST_MIN_Y).toFixed(1)};

        float wx = uAnchor.x + mod(position.x - uAnchor.x + halfXZ, boxXZ) - halfXZ;
        float wz = uAnchor.z + mod(position.z - uAnchor.z + halfXZ, boxXZ) - halfXZ;
        float wy = ${STARDUST_MIN_Y.toFixed(1)} + mod(position.y + uTime * aSeed.x, spanY);

        float ang = uTime * 0.75 + aSeed.y;
        wx += sin(ang) * aSeed.w;
        wz += cos(ang * 0.85) * aSeed.w;

        float fadeY = smoothstep(${STARDUST_MIN_Y.toFixed(1)}, ${(STARDUST_MIN_Y + 6.0).toFixed(1)}, wy)
                    * (1.0 - smoothstep(${(STARDUST_MAX_Y - 12.0).toFixed(1)}, ${STARDUST_MAX_Y.toFixed(1)}, wy));
        float spark = 0.55 + 0.45 * sin(uTime * 2.8 + aSeed.y * 3.0);
        vTwinkle = fadeY * spark * uMix;

        vec4 mvPos = viewMatrix * vec4(wx, wy, wz, 1.0);
        gl_Position = projectionMatrix * mvPos;
        float dist = max(12.0, -mvPos.z);
        gl_PointSize = clamp((240.0 * aSeed.z) / dist, 3.0, 22.0);
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      varying float vTwinkle;

      void main() {
        // 丝滑圆形荧光星核 + 纤细四角日漫星芒（彻底杜绝方块颗粒！）
        vec2 p = gl_PointCoord - vec2(0.5);
        float d = length(p);
        if (d > 0.5) discard;

        float core = exp(-d * d * 26.0);
        float halo = smoothstep(0.5, 0.0, d) * 0.42;
        float crossX = exp(-abs(p.y) * 28.0) * smoothstep(0.46, 0.0, abs(p.x));
        float crossY = exp(-abs(p.x) * 28.0) * smoothstep(0.46, 0.0, abs(p.y));
        float sparkle = (crossX + crossY) * 0.42;

        float intensity = (core * 1.35 + halo + sparkle) * vTwinkle;
        if (intensity < 0.005) discard;
        vec3 col = mix(vColor, vec3(1.0), core * 0.55);
        gl_FragColor = vec4(col * intensity, clamp(intensity, 0.0, 1.0));
      }
    `,
  });
}

export function createOtherworldSkyLanterns() {
  const group = new THREE.Group();
  group.name = 'OtherworldSkyLanterns';
  group.visible = false;

  const uniforms = {
    uTime: { value: 0 },
    uMix: { value: 0 },
    uAnchor: { value: new THREE.Vector3(-80, 0, 360) },
  };

  // 1) 600 盏中式孔明祈愿天灯（1 Draw Call）
  const lanternGeo = buildKongmingLanternGeometry();
  const lanternMat = createLanternMaterial(uniforms);
  const lanternInst = new THREE.InstancedMesh(lanternGeo, lanternMat, LANTERN_COUNT);
  lanternInst.name = 'Otherworld_KongmingLanterns';
  lanternInst.renderOrder = 9;
  lanternInst.frustumCulled = false;
  lanternInst.userData.skipAnimeOutline = true;
  lanternInst.userData.noOutline = true;
  lanternInst.userData.obstacle = false; // collision-allow-passthrough: translucent ethereal otherworld VFX
  const ident = new THREE.Matrix4();
  for (let i = 0; i < LANTERN_COUNT; i++) lanternInst.setMatrixAt(i, ident);
  lanternInst.instanceMatrix.needsUpdate = true;
  group.add(lanternInst);

  // 2) 900 颗星尘荧光粒子（1 Draw Call）
  const dustGeo = buildStardustGeometry();
  const dustMat = createStardustMaterial(uniforms);
  const stardustPts = new THREE.Points(dustGeo, dustMat);
  stardustPts.name = 'Otherworld_StardustMotes';
  stardustPts.renderOrder = 10;
  stardustPts.frustumCulled = false;
  stardustPts.userData.skipAnimeOutline = true;
  stardustPts.userData.noOutline = true;
  stardustPts.userData.obstacle = false; // collision-allow-passthrough: translucent ethereal otherworld VFX
  group.add(stardustPts);

  let currentMix = 0;

  function setMix(mix) {
    currentMix = THREE.MathUtils.clamp(Number.isFinite(Number(mix)) ? Number(mix) : 0, 0, 1);
    uniforms.uMix.value = currentMix;
    group.visible = currentMix > 0.002;
  }

  function update(dt = 0.016, elapsed = 0, anchorPos = null) {
    const safeDt = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), 0.1) : 0.016;
    uniforms.uTime.value = Number.isFinite(elapsed) ? elapsed : uniforms.uTime.value + safeDt;
    if (anchorPos) {
      const ax = Number.isFinite(anchorPos.x) ? anchorPos.x : Array.isArray(anchorPos) ? anchorPos[0] : -80;
      const ay = Number.isFinite(anchorPos.y) ? anchorPos.y : Array.isArray(anchorPos) ? anchorPos[1] : 0;
      const az = Number.isFinite(anchorPos.z) ? anchorPos.z : Array.isArray(anchorPos) ? anchorPos[2] : 360;
      uniforms.uAnchor.value.set(ax, ay, az);
    }
  }

  function getStats() {
    return {
      mix: currentMix,
      visible: group.visible,
      lanterns: LANTERN_COUNT,
      stardust: STARDUST_COUNT,
      drawCalls: 2,
    };
  }

  function dispose() {
    lanternGeo.dispose();
    lanternMat.dispose();
    lanternInst.dispose();
    dustGeo.dispose();
    dustMat.dispose();
    group.remove(lanternInst, stardustPts);
  }

  return { group, update, setMix, getStats, dispose };
}
