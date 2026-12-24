import * as THREE from 'three';

/**
 * 轻量共享对象池彩色/白色胎烟系统（DriftSmokeSystem）
 * - 严格 1 个 InstancedMesh（1 Draw Call，poolSize = 44 颗柔边云团）
 * - 支持全车系彩色胎烟染色（经典白烟 / 洋紫荆樱粉 / 电光青柠 / 柳江冰蓝 / 金粉星尘）与星尘微闪，0 额外 Draw Call、0 动态光源
 * - 使用标准 PlaneGeometry + InstancedBufferAttribute('aAlpha')，完全兼容 Three.js InstancedMesh 与后处理管线
 * - 零每帧 GC（预分配所有 TypedArray 与暂存矩阵/向量）
 * - 静止/正常行驶且无存活烟团时 mesh.visible = false 且零更新（0 CPU/GPU 开销）
 * - depthWrite: false, castShadow: false, userData.skipAnimeOutline = true
 */

export const DRIFT_SMOKE_PRESETS = Object.freeze({
  white: Object.freeze({ id: 'white', label: '经典白烟', hex: '#f4f7fb', color: 0xf4f7fb, sparkle: 0, nightFloor: 0.66 }),
  stock: Object.freeze({ id: 'stock', label: '经典白烟', hex: '#f4f7fb', color: 0xf4f7fb, sparkle: 0, nightFloor: 0.66 }),
  bauhinia_pink: Object.freeze({ id: 'bauhinia_pink', label: '洋紫荆樱粉烟', hex: '#ff7eb6', color: 0xff7eb6, sparkle: 0.14, nightFloor: 0.78 }),
  pink: Object.freeze({ id: 'bauhinia_pink', label: '洋紫荆樱粉烟', hex: '#ff7eb6', color: 0xff7eb6, sparkle: 0.14, nightFloor: 0.78 }),
  electric_lime: Object.freeze({ id: 'electric_lime', label: '电光青柠烟', hex: '#ccf73a', color: 0xccf73a, sparkle: 0.16, nightFloor: 0.80 }),
  lime: Object.freeze({ id: 'electric_lime', label: '电光青柠烟', hex: '#ccf73a', color: 0xccf73a, sparkle: 0.16, nightFloor: 0.80 }),
  ice_cyan: Object.freeze({ id: 'ice_cyan', label: '柳江冰蓝烟', hex: '#38e8ff', color: 0x38e8ff, sparkle: 0.18, nightFloor: 0.80 }),
  cyan: Object.freeze({ id: 'ice_cyan', label: '柳江冰蓝烟', hex: '#38e8ff', color: 0x38e8ff, sparkle: 0.18, nightFloor: 0.80 }),
  golden_stardust: Object.freeze({ id: 'golden_stardust', label: '金粉星尘烟', hex: '#ffd147', color: 0xffd147, sparkle: 0.62, nightFloor: 0.86 }),
  gold: Object.freeze({ id: 'golden_stardust', label: '金粉星尘烟', hex: '#ffd147', color: 0xffd147, sparkle: 0.62, nightFloor: 0.86 }),
});

export function resolveDriftSmokePreset(smokeIdOrColor) {
  if (!smokeIdOrColor) return DRIFT_SMOKE_PRESETS.white;
  if (typeof smokeIdOrColor === 'string') {
    const key = smokeIdOrColor.trim().toLowerCase();
    if (Object.hasOwn(DRIFT_SMOKE_PRESETS, key)) return DRIFT_SMOKE_PRESETS[key];
    if (/^#?[0-9a-f]{6}$/i.test(key)) {
      const hex = key.startsWith('#') ? key : `#${key}`;
      return { id: hex, label: '定制彩烟', hex, color: parseInt(hex.slice(1), 16), sparkle: 0.12, nightFloor: 0.78 };
    }
  } else if (typeof smokeIdOrColor === 'number' && Number.isFinite(smokeIdOrColor)) {
    const hex = `#${(smokeIdOrColor >>> 0).toString(16).padStart(6, '0')}`;
    return { id: hex, label: '定制彩烟', hex, color: smokeIdOrColor, sparkle: 0.12, nightFloor: 0.78 };
  } else if (typeof smokeIdOrColor === 'object') {
    if (smokeIdOrColor.isColor) {
      return { id: 'custom', label: '定制彩烟', hex: `#${smokeIdOrColor.getHexString()}`, color: smokeIdOrColor.getHex(), sparkle: 0.12, nightFloor: 0.78 };
    }
    if (smokeIdOrColor.id || smokeIdOrColor.hex || smokeIdOrColor.color != null) {
      const byId = smokeIdOrColor.id ? DRIFT_SMOKE_PRESETS[String(smokeIdOrColor.id).toLowerCase()] : null;
      if (byId) return byId;
      const base = resolveDriftSmokePreset(smokeIdOrColor.hex ?? smokeIdOrColor.color);
      return {
        ...base,
        sparkle: Number.isFinite(Number(smokeIdOrColor.sparkle)) ? Number(smokeIdOrColor.sparkle) : base.sparkle,
      };
    }
  }
  return DRIFT_SMOKE_PRESETS.white;
}

let cachedSmokeTex = null;

function getSoftSmokeTexture() {
  if (cachedSmokeTex) return cachedSmokeTex;
  if (typeof document === 'undefined') return null;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, size, size);
  const cx = size * 0.5;
  const cy = size * 0.5;

  // 底层柔影云基（微冷灰蓝，确保在强日光浅色石板广场上也能清晰托出白烟轮廓）
  const baseG = ctx.createRadialGradient(cx, cy + size * 0.05, size * 0.06, cx, cy + size * 0.03, size * 0.46);
  baseG.addColorStop(0.0, 'rgba(218, 224, 234, 0.88)');
  baseG.addColorStop(0.55, 'rgba(206, 214, 226, 0.56)');
  baseG.addColorStop(0.84, 'rgba(196, 206, 220, 0.16)');
  baseG.addColorStop(1.0, 'rgba(196, 206, 220, 0)');
  ctx.fillStyle = baseG;
  ctx.beginPath();
  ctx.arc(cx, cy + size * 0.03, size * 0.46, 0, Math.PI * 2);
  ctx.fill();

  // 多瓣明亮柔边白烟云团（无硬框，自然蓬松立体感）
  const puffs = [
    [0, -size * 0.03, size * 0.36, 0.92],
    [-size * 0.14, -size * 0.06, size * 0.27, 0.80],
    [size * 0.15, -size * 0.04, size * 0.26, 0.78],
    [-size * 0.07, size * 0.10, size * 0.26, 0.70],
    [size * 0.11, size * 0.09, size * 0.24, 0.66],
  ];
  for (let i = 0; i < puffs.length; i++) {
    const [ox, oy, r, peak] = puffs[i];
    const g = ctx.createRadialGradient(cx + ox, cy + oy, r * 0.08, cx + ox, cy + oy, r);
    g.addColorStop(0.0, `rgba(252,254,255,${peak})`);
    g.addColorStop(0.52, `rgba(238,243,250,${peak * 0.68})`);
    g.addColorStop(0.84, `rgba(222,230,240,${peak * 0.18})`);
    g.addColorStop(1.0, 'rgba(222,230,240,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx + ox, cy + oy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  cachedSmokeTex = tex;
  return tex;
}

export function createDriftSmokeSystem({ poolSize = 44 } = {}) {
  const N = Math.max(16, Math.min(64, Math.floor(poolSize)));

  // 标准 BufferGeometry（PlaneGeometry）直接挂 InstancedBufferAttribute，规避 InstancedBufferGeometry 与 InstancedMesh 冲突
  const geo = new THREE.PlaneGeometry(1, 1);
  const alphaArray = new Float32Array(N);
  const alphaAttr = new THREE.InstancedBufferAttribute(alphaArray, 1);
  alphaAttr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aAlpha', alphaAttr);

  const tex = getSoftSmokeTexture();
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: tex },
      uTint: { value: new THREE.Color(0xf4f7fb) },
      uSparkle: { value: 0.0 },
      uTime: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      attribute float aAlpha;
      varying vec2 vUv;
      varying float vAlpha;
      varying float vSeed;
      void main() {
        vUv = uv;
        vAlpha = aAlpha;
        vec4 mvPosition = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          vSeed = float(gl_InstanceID) * 0.371;
          mvPosition = instanceMatrix * mvPosition;
        #else
          vSeed = 0.0;
        #endif
        mvPosition = modelViewMatrix * mvPosition;
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform vec3 uTint;
      uniform float uSparkle;
      uniform float uTime;
      varying vec2 vUv;
      varying float vAlpha;
      varying float vSeed;
      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }
      void main() {
        // The sign selects a neutral wet tyre plume without contaminating a
        // custom drift tint. Both effects fit in the same particle budget.
        if (abs(vAlpha) <= 0.005) discard;
        vec4 texel = texture2D(uMap, vUv);
        float a = texel.a * abs(vAlpha);
        if (a <= 0.005) discard;
        vec3 col = texel.rgb * (vAlpha < 0.0 ? vec3(.63,.74,.79) : uTint);
        if (vAlpha > 0.0 && uSparkle > 0.01) {
          vec2 cell = floor(vUv * 12.0 + vec2(vSeed * 5.0, vSeed * 3.0));
          float h = hash21(cell);
          float pulse = 0.5 + 0.5 * sin(uTime * 11.0 + h * 18.0 + vSeed * 9.0);
          float star = step(0.86, h) * pulse * texel.a;
          col += vec3(1.15, 1.05, 0.72) * (star * uSparkle * 1.45);
        }
        gl_FragColor = vec4(col, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    forceSinglePass: true, // camera-facing billboards do not need separate back faces
  });

  const mesh = new THREE.InstancedMesh(geo, mat, N);
  mesh.name = 'VehicleDriftSmoke';
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.frustumCulled = false;
  mesh.renderOrder = 8;
  mesh.visible = false;
  mesh.userData.skipAnimeOutline = true;
  mesh.userData.obstacle = false; // collision-allow-passthrough: drift smoke particles
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.count = 0;

  // 粒子状态 SOA 数组（完全零每帧 GC）
  const active = new Uint8Array(N);
  const age = new Float32Array(N);
  const life = new Float32Array(N);
  const px = new Float32Array(N);
  const py = new Float32Array(N);
  const pz = new Float32Array(N);
  const vx = new Float32Array(N);
  const vy = new Float32Array(N);
  const vz = new Float32Array(N);
  const s0 = new Float32Array(N);
  const s1 = new Float32Array(N);
  const rot = new Float32Array(N);
  const rotV = new Float32Array(N);
  const peakA = new Float32Array(N);

  const _pos = new THREE.Vector3();
  const _quat = new THREE.Quaternion();
  const _spinQuat = new THREE.Quaternion();
  const _zAxis = new THREE.Vector3(0, 0, 1);
  const _scale = new THREE.Vector3();
  const _mat4 = new THREE.Matrix4();
  const _zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);

  for (let i = 0; i < N; i++) {
    mesh.setMatrixAt(i, _zeroMat);
    alphaArray[i] = 0;
  }
  mesh.instanceMatrix.needsUpdate = true;
  alphaAttr.needsUpdate = true;

  let cursor = 0;
  let activeCount = 0;
  let emitAccum = 0;
  let totalEmitted = 0;
  let elapsedTime = 0;
  let currentPreset = DRIFT_SMOKE_PRESETS.white;
  let lastSmokeArg = 'white';
  const _baseSmokeColor = new THREE.Color(DRIFT_SMOKE_PRESETS.white.color);

  function setSmokeColor(colorOrPresetId) {
    if (colorOrPresetId === lastSmokeArg) return currentPreset;
    lastSmokeArg = colorOrPresetId;
    currentPreset = resolveDriftSmokePreset(colorOrPresetId);
    _baseSmokeColor.setHex(currentPreset.color);
    mat.uniforms.uSparkle.value = currentPreset.sparkle || 0;
    return currentPreset;
  }

  function spawnPuff(x, y, z, dvx, dvy, dvz, intensity, spray = false) {
    let slot = -1;
    for (let k = 0; k < N; k++) {
      const idx = (cursor + k) % N;
      if (!active[idx]) {
        slot = idx;
        cursor = (idx + 1) % N;
        break;
      }
    }
    if (slot < 0) {
      slot = cursor;
      cursor = (cursor + 1) % N;
    } else {
      activeCount++;
    }

    const r1 = Math.random();
    const r2 = Math.random();
    active[slot] = 1;
    age[slot] = 0;
    life[slot] = 0.68 + r1 * 0.42;
    px[slot] = x + (Math.random() - 0.5) * 0.18;
    py[slot] = y + 0.08 + r2 * 0.10;
    pz[slot] = z + (Math.random() - 0.5) * 0.18;
    vx[slot] = dvx + (Math.random() - 0.5) * 0.9;
    vy[slot] = dvy + 0.55 + r1 * 0.42;
    vz[slot] = dvz + (Math.random() - 0.5) * 0.9;
    s0[slot] = 0.48 + intensity * 0.22 + r2 * 0.14;
    s1[slot] = 1.75 + intensity * 0.85 + r1 * 0.50;
    rot[slot] = Math.random() * Math.PI * 2;
    rotV[slot] = (Math.random() - 0.5) * 1.4;
    peakA[slot] = Math.min(0.76, 0.48 + intensity * 0.26);
    if (spray) {
      life[slot] = 0.188 + r1 * 0.107;
      rot[slot] = (r1 - 0.5) * 0.52;
      vy[slot] = 0.2 + r1 * 0.45;
      s0[slot] = 0.268 + r2 * 0.115;
      s1[slot] = 0.755 + r2 * 0.18 + intensity * 0.405;
      peakA[slot] = -(0.069 + intensity * 0.178);
    }
    totalEmitted++;
  }

  function clear() {
    emitAccum = 0;
    if (activeCount === 0 && !mesh.visible) return;
    active.fill(0);
    alphaArray.fill(0);
    for (let i = 0; i < N; i++) mesh.setMatrixAt(i, _zeroMat);
    mesh.instanceMatrix.needsUpdate = true;
    alphaAttr.needsUpdate = true;
    activeCount = 0;
    mesh.count = 0;
    mesh.visible = false;
  }

  /**
   * 每帧更新胎烟粒子池
   * @param {number} dt
   * @param {THREE.Camera} camera
   * @param {object} state - { active, x, y, z, heading, moveHeading, speed, intensity, rearAxleZ, halfTrack, nightFactor }
   */
  function update(dt, camera, state) {
    const emitting = Boolean(state && state.active);
    if (!emitting && activeCount === 0) {
      emitAccum = 0;
      if (mesh.visible) mesh.visible = false;
      return;
    }

    const step = Math.min(Math.max(dt || 0, 0), 0.05);

    if (emitting) {
      const intensity = Math.max(0.25, Math.min(1, Number(state.intensity) || 0.65));
      const spray = !!state.spray;
      const spd = Math.abs(state.speed || 0);
      const emitRate = spray ? Math.min(47, 12 + spd * 1.15) : 20 + intensity * 18;
      emitAccum += step * emitRate;
      const hx = Math.sin(state.heading);
      const hz = Math.cos(state.heading);
      const lx = hz;
      const lz = -hx;
      const rZ = Number.isFinite(state.rearAxleZ) ? state.rearAxleZ : -1.17;
      const hT = Number.isFinite(state.halfTrack) ? state.halfTrack : 0.70;
      const mh = Number.isFinite(state.moveHeading) ? state.moveHeading : state.heading;
      // 烟团相对世界略向实际滑行轨迹反方向轻飘
      const backVx = -Math.sin(mh) * Math.min(2.8, spd * 0.15);
      const backVz = -Math.cos(mh) * Math.min(2.8, spd * 0.15);
      const wheelY = state.y + (spray ? 0.02 : 0.24);

      let burstCap = 4;
      while (emitAccum >= 1 && burstCap > 0) {
        emitAccum -= 1;
        burstCap--;
        // Space a burst along the last tyre path when a frame spans more
        // than one emission. Keep drift emission on the axle as before.
        const wheelZ = spray ? rZ - spd * Math.min(step, emitAccum / emitRate) : rZ;
        const lxW = state.x + hx * wheelZ + lx * hT;
        const lzW = state.z + hz * wheelZ + lz * hT;
        const rxW = state.x + hx * wheelZ - lx * hT;
        const rzW = state.z + hz * wheelZ - lz * hT;
        const fan = spray && hT > 0 ? 0.4 + intensity * 1.35 : 0;
        spawnPuff(lxW, wheelY, lzW, backVx + lx * fan, 0.18, backVz + lz * fan, intensity, spray);
        if (hT > 0) spawnPuff(rxW, wheelY, rzW, backVx - lx * fan, 0.18, backVz - lz * fan, intensity, spray);
      }
      if (emitAccum > 2) emitAccum = 2;
    } else {
      emitAccum = 0;
    }

    if (activeCount === 0) {
      mesh.visible = false;
      return;
    }

    // 支持按载具改装实时切换彩烟（零每帧分配）
    if (state && (state.smokeId !== undefined || state.smokeColor !== undefined)) {
      setSmokeColor(state.smokeId ?? state.smokeColor);
    }

    // 夜间略压暗亮度，避免烟团在夜景中过曝发光，彩烟保留高饱和色彩辨识度
    elapsedTime += step;
    mat.uniforms.uTime.value = elapsedTime;
    const nf = state && Number.isFinite(state.nightFactor) ? state.nightFactor : 0;
    const minTone = currentPreset.nightFloor || 0.66;
    const tone = 0.96 - nf * (0.96 - minTone);
    mat.uniforms.uTint.value.setRGB(
      _baseSmokeColor.r * tone,
      _baseSmokeColor.g * tone,
      _baseSmokeColor.b * tone
    );

    const camQuat = camera ? camera.quaternion : null;
    const drag = Math.exp(-2.4 * step);
    const liftDrag = Math.exp(-step);
    // Sparkle phase uses gl_InstanceID. Keep stable slots for those
    // presets, otherwise submit just the live prefix of the existing pool.
    const compact = mat.uniforms.uSparkle.value <= 0.01;
    let alive = 0;

    for (let i = 0; i < N; i++) {
      if (!active[i]) {
        if (!compact) alphaArray[i] = 0;
        continue;
      }
      age[i] += step;
      const t = age[i] / life[i];
      if (t >= 1) {
        active[i] = 0;
        if (!compact) alphaArray[i] = 0;
        continue;
      }

      const output = compact ? alive : i;
      alive++;
      vx[i] *= drag;
      vz[i] *= drag;
      vy[i] = Math.max(0.12, vy[i] * liftDrag);
      px[i] += vx[i] * step;
      py[i] += vy[i] * step;
      pz[i] += vz[i] * step;
      rot[i] += rotV[i] * step;

      // 平滑淡入（前 12%）与柔曲线淡出（后 88%，中段保留饱满白烟观感）
      const fadeIn = t < 0.12 ? t / 0.12 : 1.0;
      const fadeOut = Math.pow(1.0 - t, 1.35);
      alphaArray[output] = peakA[i] * fadeIn * fadeOut * (peakA[i] < 0 ? 1 - 0.27 * nf : 1);

      // 随时间缓慢膨胀扩散
      const sc = s0[i] + (s1[i] - s0[i]) * (1 - Math.pow(1 - t, 1.7));
      _pos.set(px[i], py[i], pz[i]);
      if (camQuat) {
        _quat.copy(camQuat);
      } else {
        _quat.identity();
      }
      _spinQuat.setFromAxisAngle(_zAxis, rot[i]);
      _quat.multiply(_spinQuat);
      _scale.set(sc, peakA[i] < 0 ? sc * 0.62 : sc, 1);
      _mat4.compose(_pos, _quat, _scale);
      mesh.setMatrixAt(output, _mat4);
    }

    mesh.count = compact || !alive ? alive : N;
    activeCount = alive;
    mesh.visible = activeCount > 0;
    mesh.instanceMatrix.needsUpdate = true;
    alphaAttr.needsUpdate = true;
  }

  function dispose() {
    mesh.dispose();
    geo.dispose();
    mat.dispose();
  }

  return {
    mesh,
    update,
    clear,
    dispose,
    setSmokeColor,
    getSmokeColor: () => currentPreset.id,
    get activeCount() {
      return activeCount;
    },
    get totalEmitted() {
      return totalEmitted;
    },
    get poolSize() {
      return N;
    },
  };
}
