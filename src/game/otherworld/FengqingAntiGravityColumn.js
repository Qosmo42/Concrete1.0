import * as THREE from 'three';

/**
 * 午夜里世界 · 风情港双反重力水光升空漩涡柱（FengqingAntiGravityColumn）
 *
 * - 双漩涡设计：
 *   1) 风情港滨江观景广场可步入起飞漩涡（默认 [-462, baseY, 450], r = 8.5m, h = 112m）
 *   2) 百里柳江江心音乐喷泉巨型水光柱（[-263.5, waterY, 535.0], r = 12.0m, h = 135m，倒映于江面）
 * - 5 Draw Calls：外层/内层反向双螺旋水光柱 + 底部扩散水波纹起飞光环盘 + 240 颗螺旋升腾水光晶滴 + 18 枚上升光环；
 * - 0 动态 PointLight / SpotLight、0 系统 Emoji、全非碰撞透传，提供 sampleUpdraftAt(x, y, z) 供 PlayerController 浮空。
 */

export const FENGQING_PLAZA_VORTEX_DEFAULT = Object.freeze({ x: -462.0, z: 450.0, radius: 8.5, height: 112.0 });
export const FENGQING_FOUNTAIN_VORTEX_DEFAULT = Object.freeze({ x: -263.5, z: 535.0, radius: 12.0, height: 135.0 });

const DROPLETS_PER_VORTEX = 120;
const RINGS_PER_VORTEX = 9;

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
 * 构建极具日漫张力的收腰-喇叭口水光漩涡几何体（底部 1.22× 飞溅水裙 -> 中腰 0.78× 疾旋束流 -> 顶部 1.38× 雾化张口）
 */
function buildFlaredVortexGeometry(radialSegs, heightSegs, radiusScale = 1.0) {
  const geo = new THREE.CylinderGeometry(1.0, 1.0, 1.0, radialSegs, heightSegs, true);
  geo.translate(0, 0.5, 0);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i); // 0..1
    const z = pos.getZ(i);
    // 底部水裙外展 (y=0 -> 1.22)，中腰优雅收紧 (y=0.45 -> 0.78)，顶部向极光夜空飘散舒展 (y=1.0 -> 1.38)
    const skirt = 0.44 * Math.pow(Math.max(0, 1.0 - y * 2.5), 2.0);
    const waist = 0.78 + 0.60 * Math.pow(Math.max(0, (y - 0.42) / 0.58), 1.75);
    const profileR = (waist + skirt) * radiusScale;
    pos.setXYZ(i, x * profileR, y, z * profileR);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

function createVortexCylinderMaterial(uniforms, opts) {
  const spinDir = opts.spinDir || 1.0;
  const twist = opts.twist || 5.5;
  const speed = opts.speed || 1.25;
  const opacityScale = opts.opacityScale || 0.56;

  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: uniforms.uTime,
      uMix: uniforms.uMix,
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mvPos = vec4(position, 1.0);
        vec3 n = normal;
        #ifdef USE_INSTANCING
          mvPos = instanceMatrix * mvPos;
          n = mat3(instanceMatrix) * n;
        #endif
        mvPos = modelViewMatrix * mvPos;
        vViewDir = normalize(-mvPos.xyz);
        vNormalView = normalize(normalMatrix * n);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uMix;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;

      void main() {
        float h = vUv.y;
        float theta = vUv.x * 6.2831853;

        // 清晰留白的双螺旋水光丝带（彻底杜绝实心白柱过曝，让暗夜天际透过螺旋缝隙！）
        float spiralA = sin(theta * 3.0 + h * ${(twist * 6.2831853).toFixed(3)} * ${spinDir.toFixed(1)} - uTime * ${(speed * 2.3).toFixed(2)});
        float spiralB = sin(theta * 5.0 - h * ${(twist * 3.8).toFixed(3)} * ${spinDir.toFixed(1)} - uTime * ${(speed * 1.65).toFixed(2)});
        float ribbonA = smoothstep(0.32, 0.96, spiralA * 0.5 + 0.5);
        ribbonA = pow(ribbonA, 2.4);
        float ribbonB = smoothstep(0.46, 0.98, spiralB * 0.5 + 0.5);
        ribbonB = pow(ribbonB, 3.0);
        // 纤细高光水丝芯线
        float filament = pow(clamp(spiralA * 0.5 + 0.5, 0.0, 1.0), 8.5) * 0.65;
        float stream = ribbonA * 0.78 + ribbonB * 0.48 + filament;

        // 顶部有机飘散羽化：中上段 0.05..0.78 保持饱满发光双螺旋水带，0.70..1.0 按丝带错落自然消融（严格递增 smoothstep，0 平切硬顶线！）
        float wispWave = 0.5 + 0.5 * sin(theta * 3.0 - uTime * 1.15 + h * 9.0) * cos(theta * 2.0 + uTime * 0.7);
        float topEdge = clamp(h - (wispWave - 0.5) * 0.16 * smoothstep(0.52, 0.98, h), 0.0, 1.0);
        float topFade = (1.0 - smoothstep(0.70, 1.0, topEdge)) * mix(0.66, 1.0, 1.0 - smoothstep(0.25, 0.95, h));
        float botFade = smoothstep(0.0, 0.07, h);
        float env = botFade * topFade;

        // 柔和边缘菲涅尔（强调轮廓立体感同时不拉白中心）
        float fresnel = pow(1.0 - clamp(abs(dot(normalize(vNormalView), normalize(vViewDir))), 0.0, 1.0), 1.45);

        // 翡翠青 #26f5dc -> 天青 #48ccff -> 梦幻丁香紫 #a478ff
        vec3 cEmerald = vec3(0.15, 0.96, 0.86);
        vec3 cAqua = vec3(0.28, 0.80, 1.0);
        vec3 cViolet = vec3(0.64, 0.47, 1.0);
        vec3 col = mix(cEmerald, cAqua, smoothstep(0.0, 0.48, h));
        col = mix(col, cViolet, smoothstep(0.42, 0.92, h));
        // 丝带中心略增亮度但保持饱满青紫色彩，绝不裁切成死白
        col = mix(col, vec3(0.76, 0.98, 1.0), filament * 0.42);

        float alpha = clamp(stream * (0.38 + fresnel * 0.78) * env * ${opacityScale.toFixed(2)} * uMix, 0.0, 0.84);
        if (alpha < 0.004) discard;
        gl_FragColor = vec4(col * alpha, alpha);
      }
    `,
  });
}

function createRippleDiscMaterial(uniforms) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: uniforms.uTime,
      uMix: uniforms.uMix,
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 mvPos = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          mvPos = instanceMatrix * mvPos;
        #endif
        gl_Position = projectionMatrix * modelViewMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uMix;
      varying vec2 vUv;

      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;

        float ang = atan(p.y, p.x);

        // 向外涟漪扩散的水光同心圆
        float wave = fract(r * 3.8 - uTime * 0.65);
        float rings = exp(-pow((wave - 0.5) / 0.14, 2.0)) * (1.0 - smoothstep(0.65, 1.0, r));

        // 内圈星轨罗盘刻度环（提示玩家可步入起飞！）
        float padRing = exp(-pow((r - 0.58) / 0.025, 2.0));
        float ticks = smoothstep(0.65, 0.95, cos(ang * 24.0 + uTime * 0.8)) * exp(-pow((r - 0.64) / 0.032, 2.0));
        float centerGlow = exp(-r * r * 5.2) * 0.72;

        vec3 cCyan = vec3(0.24, 0.97, 0.90);
        vec3 cBlue = vec3(0.48, 0.84, 1.0);
        vec3 cLavender = vec3(0.76, 0.60, 1.0);
        vec3 col = mix(cCyan, cBlue, r) + cLavender * padRing * 0.65;

        float intensity = (rings * 0.75 + padRing * 1.15 + ticks * 0.7 + centerGlow) * (1.0 - smoothstep(0.84, 1.0, r));
        float alpha = clamp(intensity * uMix, 0.0, 1.0);
        if (alpha < 0.005) discard;
        gl_FragColor = vec4(col * alpha * 1.15, alpha);
      }
    `,
  });
}

function buildDropletsGeometry(vortices) {
  const total = vortices.length * DROPLETS_PER_VORTEX;
  const oct = new THREE.OctahedronGeometry(0.28, 0);
  oct.scale(0.62, 1.85, 0.62);
  const geo = oct.index ? oct.toNonIndexed() : oct.clone();
  oct.dispose();

  const rnd = mulberry32(991042);
  const aOrigin = new Float32Array(total * 4); // x, baseY, z, height
  const aSpiral = new Float32Array(total * 4); // angle0, radius, speed, phase

  let idx = 0;
  for (let v = 0; v < vortices.length; v++) {
    const vx = vortices[v];
    for (let i = 0; i < DROPLETS_PER_VORTEX; i++) {
      aOrigin[idx * 4] = vx.x;
      aOrigin[idx * 4 + 1] = vx.baseY;
      aOrigin[idx * 4 + 2] = vx.z;
      aOrigin[idx * 4 + 3] = vx.height;

      aSpiral[idx * 4] = rnd() * Math.PI * 2;
      aSpiral[idx * 4 + 1] = vx.radius * (0.28 + rnd() * 0.88);
      aSpiral[idx * 4 + 2] = 0.075 + rnd() * 0.085; // 规范化上升速率
      aSpiral[idx * 4 + 3] = rnd();
      idx++;
    }
  }
  geo.setAttribute('aOrigin', new THREE.InstancedBufferAttribute(aOrigin, 4));
  geo.setAttribute('aSpiral', new THREE.InstancedBufferAttribute(aSpiral, 4));
  geo.computeBoundingSphere();
  return geo;
}

function createDropletsMaterial(uniforms) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: uniforms.uTime,
      uMix: uniforms.uMix,
    },
    vertexShader: `
      attribute vec4 aOrigin;
      attribute vec4 aSpiral;

      uniform float uTime;
      varying float vH;
      varying float vPhase;

      void main() {
        float hFrac = fract(aSpiral.w + uTime * aSpiral.z);
        vH = hFrac;
        vPhase = aSpiral.x;

        float ang = aSpiral.x + hFrac * 15.70796 + uTime * 0.85;
        float rad = aSpiral.y * (0.88 + hFrac * 0.32);
        vec3 center = vec3(
          aOrigin.x + cos(ang) * rad,
          aOrigin.y + hFrac * aOrigin.w,
          aOrigin.z + sin(ang) * rad
        );
        float sc = (0.65 + 0.55 * sin(hFrac * 3.14159));
        vec3 worldPos = center + position * sc;
        gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uMix;
      varying float vH;
      varying float vPhase;

      void main() {
        float fade = smoothstep(0.0, 0.08, vH) * (1.0 - smoothstep(0.80, 1.0, vH));
        vec3 cCyan = vec3(0.38, 1.0, 0.94);
        vec3 cLav = vec3(0.80, 0.65, 1.0);
        vec3 cGold = vec3(1.0, 0.92, 0.68);
        vec3 col = mix(cCyan, cLav, vH);
        if (fract(vPhase * 3.7) > 0.78) col = mix(col, cGold, 0.65);

        float alpha = clamp(fade * 0.92 * uMix, 0.0, 1.0);
        if (alpha < 0.005) discard;
        gl_FragColor = vec4(col * 1.25 * alpha, alpha);
      }
    `,
  });
}

function buildHaloRingsGeometry(vortices) {
  const total = vortices.length * RINGS_PER_VORTEX;
  const torus = new THREE.TorusGeometry(1.0, 0.018, 6, 36);
  torus.rotateX(Math.PI * 0.5);
  const geo = torus.index ? torus.toNonIndexed() : torus.clone();
  torus.dispose();

  const aOrigin = new Float32Array(total * 4);
  const aRingSpec = new Float32Array(total * 4); // radius, speed, phase, tilt
  let idx = 0;
  for (let v = 0; v < vortices.length; v++) {
    const vx = vortices[v];
    for (let i = 0; i < RINGS_PER_VORTEX; i++) {
      aOrigin[idx * 4] = vx.x;
      aOrigin[idx * 4 + 1] = vx.baseY;
      aOrigin[idx * 4 + 2] = vx.z;
      aOrigin[idx * 4 + 3] = vx.height;

      aRingSpec[idx * 4] = vx.radius * 0.92;
      aRingSpec[idx * 4 + 1] = 0.085;
      aRingSpec[idx * 4 + 2] = i / RINGS_PER_VORTEX;
      aRingSpec[idx * 4 + 3] = (i % 2 === 0 ? 1 : -1) * 0.07;
      idx++;
    }
  }
  geo.setAttribute('aOrigin', new THREE.InstancedBufferAttribute(aOrigin, 4));
  geo.setAttribute('aRingSpec', new THREE.InstancedBufferAttribute(aRingSpec, 4));
  geo.computeBoundingSphere();
  return geo;
}

function createHaloRingsMaterial(uniforms) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: uniforms.uTime,
      uMix: uniforms.uMix,
    },
    vertexShader: `
      attribute vec4 aOrigin;
      attribute vec4 aRingSpec;

      uniform float uTime;
      varying float vH;

      void main() {
        float hFrac = fract(aRingSpec.z + uTime * aRingSpec.y);
        vH = hFrac;
        float rad = aRingSpec.x * (0.78 + hFrac * 0.48);
        vec3 p = position * vec3(rad, 1.0, rad);
        float tilt = aRingSpec.w * sin(uTime * 1.4 + aRingSpec.z * 6.2831);
        p.y += p.x * tilt;
        vec3 worldPos = vec3(aOrigin.x, aOrigin.y + hFrac * aOrigin.w, aOrigin.z) + p;
        gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uMix;
      varying float vH;
      void main() {
        float fade = smoothstep(0.0, 0.10, vH) * (1.0 - smoothstep(0.75, 1.0, vH));
        vec3 col = mix(vec3(0.28, 0.98, 0.90), vec3(0.76, 0.58, 1.0), vH);
        float alpha = clamp(fade * 0.75 * uMix, 0.0, 1.0);
        if (alpha < 0.005) discard;
        gl_FragColor = vec4(col * 1.2 * alpha, alpha);
      }
    `,
  });
}

export function createFengqingAntiGravityColumn({ collision = null, mapCtx = null, waterY = -5.0, plazaPos = null } = {}) {
  const group = new THREE.Group();
  group.name = 'FengqingAntiGravityColumn';
  group.visible = false;

  const px = plazaPos && Number.isFinite(plazaPos.x) ? plazaPos.x : Array.isArray(plazaPos) ? plazaPos[0] : FENGQING_PLAZA_VORTEX_DEFAULT.x;
  const pz = plazaPos && Number.isFinite(plazaPos.z) ? plazaPos.z : Array.isArray(plazaPos) ? plazaPos[2] : FENGQING_PLAZA_VORTEX_DEFAULT.z;
  const sampledPlazaY =
    (collision && typeof collision.sampleGround === 'function' && collision.sampleGround(px, pz)?.y) ??
    (mapCtx && typeof mapCtx.sampleHeight === 'function' ? mapCtx.sampleHeight(px, pz) : null);
  const plazaBaseY = Number.isFinite(sampledPlazaY) ? sampledPlazaY : 7.8;

  const vortices = [
    {
      id: 'fengqing-plaza',
      x: px,
      baseY: plazaBaseY,
      z: pz,
      radius: FENGQING_PLAZA_VORTEX_DEFAULT.radius,
      height: FENGQING_PLAZA_VORTEX_DEFAULT.height,
      targetCruiseY: plazaBaseY + 86.0,
      maxY: plazaBaseY + 104.0,
      discYOffset: 0.08,
    },
    {
      id: 'fengqing-fountain',
      x: FENGQING_FOUNTAIN_VORTEX_DEFAULT.x,
      baseY: waterY,
      z: FENGQING_FOUNTAIN_VORTEX_DEFAULT.z,
      radius: FENGQING_FOUNTAIN_VORTEX_DEFAULT.radius,
      height: FENGQING_FOUNTAIN_VORTEX_DEFAULT.height,
      targetCruiseY: waterY + 95.0,
      maxY: waterY + 118.0,
      discYOffset: 0.12,
    },
  ];

  const uniforms = {
    uTime: { value: 0 },
    uMix: { value: 0 },
  };

  // 1) 外层收腰外展反向螺旋水光漩涡（InstancedMesh × 2 = 1 Draw Call）
  const outerGeo = buildFlaredVortexGeometry(40, 28, 1.0);
  const outerMat = createVortexCylinderMaterial(uniforms, { spinDir: 1.0, twist: 4.8, speed: 1.25, opacityScale: 0.68 });
  const vortexShell = new THREE.InstancedMesh(outerGeo, outerMat, vortices.length);
  vortexShell.name = 'AntiGravity_OuterVortexShell';
  vortexShell.renderOrder = 11;
  vortexShell.frustumCulled = false;
  vortexShell.userData.skipAnimeOutline = true;
  vortexShell.userData.noOutline = true;
  vortexShell.userData.obstacle = false; // collision-allow-passthrough: translucent ethereal otherworld VFX

  // 2) 内层收腰反向螺旋水光芯流（InstancedMesh × 2 = 1 Draw Call）
  const innerGeo = buildFlaredVortexGeometry(32, 24, 0.56);
  const innerMat = createVortexCylinderMaterial(uniforms, { spinDir: -1.0, twist: 6.8, speed: 1.75, opacityScale: 0.50 });
  const spireCore = new THREE.InstancedMesh(innerGeo, innerMat, vortices.length);
  spireCore.name = 'AntiGravity_InnerSpireCore';
  spireCore.renderOrder = 12;
  spireCore.frustumCulled = false;
  spireCore.userData.skipAnimeOutline = true;
  spireCore.userData.noOutline = true;
  spireCore.userData.obstacle = false; // collision-allow-passthrough: translucent ethereal otherworld VFX

  // 3) 底部水波纹起飞光环盘（InstancedMesh × 2 = 1 Draw Call）
  const discGeo = new THREE.PlaneGeometry(2.0, 2.0);
  discGeo.rotateX(-Math.PI * 0.5);
  const discMat = createRippleDiscMaterial(uniforms);
  const rippleDisc = new THREE.InstancedMesh(discGeo, discMat, vortices.length);
  rippleDisc.name = 'AntiGravity_LaunchRippleDiscs';
  rippleDisc.renderOrder = 10;
  rippleDisc.frustumCulled = false;
  rippleDisc.userData.skipAnimeOutline = true;
  rippleDisc.userData.noOutline = true;
  rippleDisc.userData.obstacle = false; // collision-allow-passthrough: translucent ethereal otherworld VFX

  const dummy = new THREE.Object3D();
  for (let i = 0; i < vortices.length; i++) {
    const v = vortices[i];
    dummy.position.set(v.x, v.baseY, v.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(v.radius, v.height, v.radius);
    dummy.updateMatrix();
    vortexShell.setMatrixAt(i, dummy.matrix);
    spireCore.setMatrixAt(i, dummy.matrix);

    const discR = v.radius * 1.65;
    dummy.position.set(v.x, v.baseY + v.discYOffset, v.z);
    dummy.scale.set(discR, 1.0, discR);
    dummy.updateMatrix();
    rippleDisc.setMatrixAt(i, dummy.matrix);
  }
  vortexShell.instanceMatrix.needsUpdate = true;
  spireCore.instanceMatrix.needsUpdate = true;
  rippleDisc.instanceMatrix.needsUpdate = true;
  group.add(vortexShell, spireCore, rippleDisc);

  // 4) 240 颗发光螺旋上升水光晶滴（1 Draw Call）
  const dropGeo = buildDropletsGeometry(vortices);
  const dropMat = createDropletsMaterial(uniforms);
  const dropletInst = new THREE.InstancedMesh(dropGeo, dropMat, vortices.length * DROPLETS_PER_VORTEX);
  dropletInst.name = 'AntiGravity_RisingDroplets';
  dropletInst.renderOrder = 12;
  dropletInst.frustumCulled = false;
  dropletInst.userData.skipAnimeOutline = true;
  dropletInst.userData.noOutline = true;
  dropletInst.userData.obstacle = false; // collision-allow-passthrough: translucent ethereal otherworld VFX
  const ident = new THREE.Matrix4();
  for (let i = 0; i < vortices.length * DROPLETS_PER_VORTEX; i++) dropletInst.setMatrixAt(i, ident);
  dropletInst.instanceMatrix.needsUpdate = true;
  group.add(dropletInst);

  // 5) 18 枚上升发光能量光环（1 Draw Call）
  const ringGeo = buildHaloRingsGeometry(vortices);
  const ringMat = createHaloRingsMaterial(uniforms);
  const haloRingInst = new THREE.InstancedMesh(ringGeo, ringMat, vortices.length * RINGS_PER_VORTEX);
  haloRingInst.name = 'AntiGravity_HaloRings';
  haloRingInst.renderOrder = 12;
  haloRingInst.frustumCulled = false;
  haloRingInst.userData.skipAnimeOutline = true;
  haloRingInst.userData.noOutline = true;
  haloRingInst.userData.obstacle = false; // collision-allow-passthrough: translucent ethereal otherworld VFX
  for (let i = 0; i < vortices.length * RINGS_PER_VORTEX; i++) haloRingInst.setMatrixAt(i, ident);
  haloRingInst.instanceMatrix.needsUpdate = true;
  group.add(haloRingInst);

  let currentMix = 0;

  function setMix(mix) {
    currentMix = THREE.MathUtils.clamp(Number.isFinite(Number(mix)) ? Number(mix) : 0, 0, 1);
    uniforms.uMix.value = currentMix;
    group.visible = currentMix > 0.002;
  }

  function update(dt = 0.016, elapsed = 0) {
    const safeDt = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), 0.1) : 0.016;
    uniforms.uTime.value = Number.isFinite(elapsed) ? elapsed : uniforms.uTime.value + safeDt;
  }

  function sampleUpdraftAt(x, y, z) {
    if (currentMix < 0.25) return null;
    for (let i = 0; i < vortices.length; i++) {
      const v = vortices[i];
      const dx = x - v.x;
      const dz = z - v.z;
      const dist = Math.hypot(dx, dz);
      const outerR = v.radius * 1.15;
      if (dist <= outerR && y >= v.baseY - 2.0 && y <= v.maxY + 6.0) {
        const radialFactor = THREE.MathUtils.clamp(1.0 - dist / (outerR * 1.08), 0.18, 1.0);
        const strength = radialFactor * THREE.MathUtils.clamp((currentMix - 0.2) / 0.8, 0.25, 1.0);
        const pullMag = dist > 0.25 ? Math.min(dist / v.radius, 1.0) * 3.4 * strength : 0;
        const radialPullX = dist > 0.25 ? (-dx / dist) * pullMag : 0;
        const radialPullZ = dist > 0.25 ? (-dz / dist) * pullMag : 0;
        return {
          active: true,
          id: v.id,
          strength,
          centerX: v.x,
          centerZ: v.z,
          dist,
          radius: v.radius,
          baseY: v.baseY,
          topY: v.baseY + v.height,
          targetCruiseY: v.targetCruiseY,
          maxY: v.maxY,
          radialPullX,
          radialPullZ,
        };
      }
    }
    return null;
  }

  function getPlazaCenter() {
    const v = vortices[0];
    return { x: v.x, y: v.baseY, z: v.z, radius: v.radius, height: v.height, targetCruiseY: v.targetCruiseY, maxY: v.maxY };
  }

  function getFountainCenter() {
    const v = vortices[1];
    return { x: v.x, y: v.baseY, z: v.z, radius: v.radius, height: v.height, targetCruiseY: v.targetCruiseY, maxY: v.maxY };
  }

  function getStats() {
    return {
      mix: currentMix,
      visible: group.visible,
      vortices: vortices.length,
      droplets: vortices.length * DROPLETS_PER_VORTEX,
      haloRings: vortices.length * RINGS_PER_VORTEX,
      plazaCenter: getPlazaCenter(),
      fountainCenter: getFountainCenter(),
      drawCalls: 5,
    };
  }

  function dispose() {
    outerGeo.dispose();
    outerMat.dispose();
    innerGeo.dispose();
    innerMat.dispose();
    discGeo.dispose();
    discMat.dispose();
    dropGeo.dispose();
    dropMat.dispose();
    ringGeo.dispose();
    ringMat.dispose();
    vortexShell.dispose();
    spireCore.dispose();
    rippleDisc.dispose();
    dropletInst.dispose();
    haloRingInst.dispose();
    group.remove(vortexShell, spireCore, rippleDisc, dropletInst, haloRingInst);
  }

  return {
    group,
    update,
    setMix,
    sampleUpdraftAt,
    getPlazaCenter,
    getFountainCenter,
    getStats,
    dispose,
  };
}
