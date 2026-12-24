import * as THREE from 'three';

/**
 * 城市局部灯光场（CityLightField）
 *
 * 夜景的光来自城市本身：路灯、橱窗、店招。这里不用 three.js 的 PointLight
 * （每加一盏都会让全城材质重编译，而且夜间光照块会把直射光按月光角度重塑、染蓝），
 * 而是把离镜头最近的若干盏灯写进材质库共享的 uniform 数组，由着色器在月光处理之后
 * 单独叠加暖光，带日漫式分层光圈。
 *
 * - 灯源来自各模块登记的锚点（目前是流式街景的路边路灯、滨江路精雕路灯与店铺橱窗）
 * - 每 0.2s 重新挑选最近的 N 盏，选取边界处平滑淡出，避免灯光跳变
 * - 时段：晴昼 0、日落 0.5、夜景 1，切换时平滑过渡
 */

const TOD_LEVEL = Object.freeze({ day: 0.0, sunset: 0.5, night: 1.0 });

// 各类灯源的基础亮度（乘到颜色上，已含着色器里的漫反射系数）
const DEFAULT_PARAMS = {
  gain: { lamp: 0.52, window: 0.46 },
  radiusScale: 0.68,
  albedoDim: 0.3,
  nightFloor: 0.5,
  halo: 1.0,
};

export function createCityLightField({ materials, getSources, maxRange = 240 }) {
  const u = materials?.pbrUniforms;
  if (!u || !u.uCityLightPos) {
    return { update() {}, setTimeOfDay() {}, stats: { slots: 0 } };
  }

  const slots = u.uCityLightPos.value.length;
  const posW = u.uCityLightPos.value;
  const posV = u.uCityLightPosV.value;
  const col = u.uCityLightCol.value;

  // 可实时调节的参数（调试：window.__MAP_STUDIO__.cityLights.params）
  const params = {
    gain: { ...DEFAULT_PARAMS.gain },
    radiusScale: DEFAULT_PARAMS.radiusScale,
    albedoDim: DEFAULT_PARAMS.albedoDim,
    nightFloor: DEFAULT_PARAMS.nightFloor,
    halo: DEFAULT_PARAMS.halo,
  };

  // 灯头光晕：所有附近灯源一个 Points 合批（加色混合、不写深度）
  const HALO_MAX = 512;
  const haloPos = new Float32Array(HALO_MAX * 3);
  const haloCol = new Float32Array(HALO_MAX * 3);
  const haloGeo = new THREE.BufferGeometry();
  haloGeo.setAttribute('position', new THREE.BufferAttribute(haloPos, 3));
  haloGeo.setAttribute('color', new THREE.BufferAttribute(haloCol, 3));
  haloGeo.setDrawRange(0, 0);
  const haloMat = new THREE.ShaderMaterial({
    uniforms: { uLevel: { value: 0 }, uScale: { value: 1100 } },
    vertexShader: /* glsl */ `
      attribute vec3 color;
      uniform float uScale;
      varying vec3 vCol;
      void main() {
        vCol = color;
        vec4 mv = modelViewMatrix * vec4( position, 1.0 );
        float dist = max( -mv.z, 1.0 );
        float distant = smoothstep(6.0, 40.0, length(mv.xyz));
        vCol *= mix(0.18, 1.0, distant);
        gl_PointSize = clamp(uScale * mix(0.62, 2.6, distant) / dist, 2.0, 46.0);
        // 往镜头方向挪 0.9m，避免被灯泡球体本身遮住，仍保留深度测试让树/楼正常遮挡
        mv.xyz += normalize( -mv.xyz ) * min( 0.9, dist * 0.5 );
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uLevel;
      varying vec3 vCol;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float r = length( c ) * 2.0;
        if ( r > 1.0 ) discard;
        float core = (1.0 - smoothstep(0.0, 0.30, r)) * 1.4;
        float glow = pow( 1.0 - r, 2.0 ) * 0.9;
        gl_FragColor = vec4( vCol * ( core + glow ) * uLevel, 1.0 );
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const halo = new THREE.Points(haloGeo, haloMat);
  halo.name = 'CityLightHalos';
  halo.frustumCulled = false;
  halo.renderOrder = 5;
  halo.userData.skipAnimeOutline = true;
  halo.userData.noOutline = true;
  const _haloCol = new THREE.Color();


  let level = 0;
  let targetLevel = 0;
  let reselectTimer = 0;
  const sourceBuf = [];
  const candidates = [];
  let selected = [];
  let edgeDist = maxRange;
  const lastReselectCamPos = new THREE.Vector3(Infinity, Infinity, Infinity);
  let lastSourceCount = -1;
  let lastSourceSig = NaN;
  let hasSelectedOnce = false;

  const tmpV = new THREE.Vector3();
  const tmpCol = new THREE.Color();
  const camPos = new THREE.Vector3();

  const stats = { slots, sources: 0, active: 0, level: 0 };

  function setTimeOfDay(tod) {
    targetLevel = TOD_LEVEL[tod] ?? 0;
  }

  function computeSourcesSignature(list) {
    const len = list.length;
    if (len === 0) return 0;
    const first = list[0];
    const mid = list[len >> 1];
    const last = list[len - 1];
    return (
      len * 131071 +
      (first.x + first.z) * 17 +
      (mid.x + mid.z) * 31 +
      (last.x + last.z) * 53
    );
  }

  function reselect() {
    const list = getSources ? getSources(sourceBuf) : sourceBuf;
    const srcLen = list.length;
    const srcSig = computeSourcesSignature(list);
    stats.sources = srcLen;
    if (
      hasSelectedOnce &&
      srcLen === lastSourceCount &&
      srcSig === lastSourceSig &&
      camPos.distanceToSquared(lastReselectCamPos) <= 4.0
    ) {
      return;
    }
    lastReselectCamPos.copy(camPos);
    lastSourceCount = srcLen;
    lastSourceSig = srcSig;
    hasSelectedOnce = true;

    candidates.length = 0;
    const haloSq = 2400 * 2400;
    for (let i = 0; i < srcLen; i++) {
      const s = list[i];
      const dx = s.x - camPos.x;
      const dy = (s.y - camPos.y) * 0.6;
      const dz = s.z - camPos.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > haloSq) continue;
      candidates.push({ s, d: Math.sqrt(d2) });
    }
    candidates.sort((a, b) => a.d - b.d);
    // 光晕覆盖所有附近灯源（远处为小光点）；照亮地面的灯光只取 maxRange 内最近的 N 盏
    let nInRange = 0;
    while (nInRange < candidates.length && candidates[nInRange].d <= maxRange) nInRange++;
    const nh = Math.min(candidates.length, HALO_MAX);
    for (let i = 0; i < nh; i++) {
      const s = candidates[i].s;
      haloPos[i * 3] = s.x;
      haloPos[i * 3 + 1] = s.y + (s.kind === 'lamp' ? 0.1 : 0.0);
      haloPos[i * 3 + 2] = s.z;
      _haloCol.setHex(s.kind === 'lamp' ? 0xffc77a : 0xffe0b0).multiplyScalar(s.kind === 'lamp' ? 1.0 : 0.0);
      haloCol[i * 3] = _haloCol.r;
      haloCol[i * 3 + 1] = _haloCol.g;
      haloCol[i * 3 + 2] = _haloCol.b;
    }
    haloGeo.setDrawRange(0, nh);
    haloGeo.attributes.position.needsUpdate = true;
    haloGeo.attributes.color.needsUpdate = true;
    selected = candidates.slice(0, Math.min(slots, nInRange));
    // 若灯多于槽位，以第 N 盏的距离为边界做淡出；否则用最大范围
    edgeDist = nInRange > slots ? candidates[slots - 1].d : maxRange;
  }

  function update(dt, camera, nightGlow, floorGlow = null) {
    if (!camera) return;
    // 时段平滑过渡（约 1.2s）
    const k = 1 - Math.exp(-dt * 3.2);
    if (Number.isFinite(nightGlow)) {
      level = nightGlow;
    } else {
      level += (targetLevel - level) * k;
      if (Math.abs(targetLevel - level) < 0.002) level = targetLevel;
    }
    stats.level = level;
    // 夜间材质压暗仅随真实夜色 floorGlow 联动，令暴雨昼间街灯温暖点亮而不过度压暗白昼材质
    const floorLevel = Number.isFinite(floorGlow) ? floorGlow : level;
    if (u.uNightAlbedoDim) u.uNightAlbedoDim.value = params.albedoDim;
    if (u.uNightFloor) u.uNightFloor.value = 1.0 - (1.0 - params.nightFloor) * floorLevel;
    haloMat.uniforms.uLevel.value = level * params.halo * (materials.mode === 'clay' ? 0 : 1);
    halo.visible = level > 0.001 && materials.mode !== 'clay';
    u.uCityLightOn.value = level > 0.001 ? 1.0 : 0.0;
    if (level <= 0.001) {
      stats.active = 0;
      if (u.uNightFloor) u.uNightFloor.value = 1.0;
      halo.visible = false;
      return;
    }

    camera.getWorldPosition(camPos);
    reselectTimer -= dt;
    if (reselectTimer <= 0) {
      reselectTimer = 0.2;
      reselect();
    }

    const viewInv = camera.matrixWorldInverse;
    const fadeStart = edgeDist * 0.72;
    let n = 0;
    for (let i = 0; i < slots; i++) {
      const item = selected[i];
      if (!item) {
        posW[i].set(0, 0, 0, 0);
        posV[i].set(0, 0, 0, 0);
        col[i].set(0, 0, 0, 0);
        continue;
      }
      const s = item.s;
      const fade = 1 - THREE.MathUtils.smoothstep(item.d, fadeStart, edgeDist);
      const live = s.ref && Number.isFinite(s.ref.intensity) ? s.ref.intensity : 1.0;
      const gain = (params.gain[s.kind] ?? 1.0) * live * fade * level;
      const radius = s.radius * params.radiusScale;
      posW[i].set(s.x, s.y, s.z, gain > 0.0005 ? radius : 0);
      tmpV.set(s.x, s.y, s.z).applyMatrix4(viewInv);
      posV[i].set(tmpV.x, tmpV.y, tmpV.z, gain > 0.0005 ? radius : 0);
      tmpCol.setHex(s.color);
      col[i].set(tmpCol.r * gain, tmpCol.g * gain, tmpCol.b * gain, 0);
      if (gain > 0.0005) n++;
    }
    stats.active = n;
  }

  // Read only the lamp slots already selected by the city field. Windows do not cast snow cones.
  function copyLampField(positions, colors, limit) {
    let count = 0;
    for (let i = 0; i < selected.length && count < limit; i++) {
      if (selected[i].s.kind !== 'lamp' || posW[i].w <= 0) continue;
      positions[count].copy(posW[i]);
      colors[count++].copy(col[i]);
    }
    return count;
  }

  return { update, setTimeOfDay, stats, params, halo, copyLampField };
}
