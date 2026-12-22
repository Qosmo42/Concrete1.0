import * as THREE from 'three';
import {
  createRoadTextures,
  createCliffTextures,
  createGroundForestTexture,
  createRiverBedTexture,
  createWaterNormalTexture,
  createBarkTexture,
  createLeafClusterTexture,
  createFernTexture,
  createSakuraClusterTexture,
  createWoodRailTexture,
  createChevronTexture,
  createNeonSignTexture,
  createBuildingFacadeTexture
} from './textures.js';
import { createAnimal, createTeaCafe } from './props.js';

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const ROAD_HALF_WIDTH = 4.9;
export const RIVER_OFFSET_START = 6.0;
export const RIVER_WIDTH = 8.4;

export const MAPS = {
  bosco: {
    id: 'bosco',
    name: 'Bosco Verde',
    region: 'ITALIAN ALPS',
    fogColor: 0x626658,
    fogDensity: 0.0072,
    checkpoints: [
      { name: 'Bosco Verde', sector: 0, s: 0.0, subtitle: 'Start Pass' },
      { name: 'Ponte Antico', sector: 1, s: 0.25, subtitle: 'River Gorge' },
      { name: 'San Luca', sector: 2, s: 0.52, subtitle: 'Upper Canopy' },
      { name: 'Punta Stella', sector: 3, s: 0.78, subtitle: 'Ridge Hairpin' }
    ]
  },
  tokyo: {
    id: 'tokyo',
    name: 'Tokyo Shuto',
    region: 'SHIBUYA · JAPAN',
    fogColor: 0x181526,
    fogDensity: 0.0056,
    checkpoints: [
      { name: 'Shibuya Gate', sector: 0, s: 0.0, subtitle: 'Shuto Expressway' },
      { name: 'Wangan Canal', sector: 1, s: 0.25, subtitle: 'Bay Reflection' },
      { name: 'Shinjuku Pass', sector: 2, s: 0.52, subtitle: 'Neon District' },
      { name: 'Tokyo Tower', sector: 3, s: 0.78, subtitle: 'Midnight Loop' }
    ]
  }
};

export const CHECKPOINTS = MAPS.bosco.checkpoints;

export function createWorld(scene, renderer, quality = 'high', mapId = 'bosco') {
  const isTokyo = mapId === 'tokyo';
  const mapDef = MAPS[mapId] || MAPS.bosco;
  const rand = mulberry32(isTokyo ? 2026 : 1982);
  const checkpoints = mapDef.checkpoints;

  // Sweeping closed loop mountain/expressway spline (~2.6 km)
  const controlPts = [];
  const numCtrl = 28;
  for (let i = 0; i < numCtrl; i++) {
    const a = (i / numCtrl) * Math.PI * 2;
    const baseR = isTokyo ? 420 : 390;
    const r = isTokyo
      ? baseR + Math.sin(a * 2.0) * 68 + Math.cos(a * 4.0) * 36
      : baseR + Math.sin(a * 3.0) * 86 + Math.cos(a * 5.0 + 0.6) * 44 + Math.sin(a * 7.0 - 0.8) * 18;
    const y = isTokyo
      ? Math.sin(a * 2.0) * 1.4
      : Math.sin(a * 2.0 + 0.4) * 3.2 + Math.cos(a * 4.0) * 1.4;
    controlPts.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
  }

  const curve = new THREE.CatmullRomCurve3(controlPts, true, 'centripetal', 0.5);
  const trackLength = curve.getLength();

  const sampleCount = 360;
  const frames = [];
  const upVec = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < sampleCount; i++) {
    const t = i / sampleCount;
    const pos = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t).normalize();
    const right = new THREE.Vector3().crossVectors(tangent, upVec).normalize();
    const up = new THREE.Vector3().crossVectors(right, tangent).normalize();
    frames.push({ t, pos, tangent, right, up });
  }

  function sampleTrack(dist) {
    const wrapped = ((dist % trackLength) + trackLength) % trackLength;
    const fIdx = (wrapped / trackLength) * sampleCount;
    const i0 = Math.floor(fIdx) % sampleCount;
    const i1 = (i0 + 1) % sampleCount;
    const alpha = fIdx - Math.floor(fIdx);
    const a = frames[i0];
    const b = frames[i1];
    const pos = new THREE.Vector3().lerpVectors(a.pos, b.pos, alpha);
    const tangent = new THREE.Vector3().lerpVectors(a.tangent, b.tangent, alpha).normalize();
    const right = new THREE.Vector3().crossVectors(tangent, upVec).normalize();
    const up = new THREE.Vector3().crossVectors(right, tangent).normalize();
    const dot = THREE.MathUtils.clamp(a.tangent.dot(b.tangent), -1, 1);
    const crossY = a.tangent.clone().cross(b.tangent).y;
    const curv = Math.acos(dot) * Math.sign(crossY) * (sampleCount / trackLength);
    return { dist: wrapped, t: wrapped / trackLength, pos, tangent, right, up, curv };
  }

  function findClosestTrackPoint(worldPos, hintDist = null) {
    let bestDist = 0;
    let bestD2 = Infinity;
    if (hintDist !== null) {
      const window = 65;
      for (let d = hintDist - window; d <= hintDist + window; d += 1.0) {
        const s = sampleTrack(d);
        const dx = worldPos.x - s.pos.x;
        const dz = worldPos.z - s.pos.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < bestD2) { bestD2 = d2; bestDist = d; }
      }
      for (let d = bestDist - 1.5; d <= bestDist + 1.5; d += 0.25) {
        const s = sampleTrack(d);
        const dx = worldPos.x - s.pos.x;
        const dz = worldPos.z - s.pos.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < bestD2) { bestD2 = d2; bestDist = d; }
      }
    } else {
      for (let i = 0; i < sampleCount; i++) {
        const f = frames[i];
        const dx = worldPos.x - f.pos.x;
        const dz = worldPos.z - f.pos.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < bestD2) { bestD2 = d2; bestDist = f.t * trackLength; }
      }
    }
    const sample = sampleTrack(bestDist);
    const offset = worldPos.clone().sub(sample.pos).dot(sample.right);
    return { ...sample, lateralOffset: offset, distSq: bestD2 };
  }

  // Textures
  const roadTex = createRoadTextures();
  const cliffTex = createCliffTextures();
  const forestTex = createGroundForestTexture();
  const riverBedTex = createRiverBedTexture();
  const waterNormalTex = createWaterNormalTexture();
  const barkTex = createBarkTexture();
  const leafTex = createLeafClusterTexture(false);
  const pineTex = createLeafClusterTexture(true);
  const sakuraTex = isTokyo ? createSakuraClusterTexture() : null;
  const woodRailTex = createWoodRailTexture();
  const chevronTex = createChevronTexture();

  // Planar Reflection Target & Camera
  const reflScale = quality === 'high' ? 0.56 : quality === 'medium' ? 0.38 : quality === 'low' ? 0.28 : 0.15;
  const reflectionRT = new THREE.WebGLRenderTarget(
    Math.max(160, Math.floor(window.innerWidth * reflScale)),
    Math.max(90, Math.floor(window.innerHeight * reflScale)),
    { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat, type: THREE.UnsignedByteType, depthBuffer: true }
  );
  const reflectionCam = new THREE.PerspectiveCamera();
  const reflectionMatrix = new THREE.Matrix4();
  const clipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  const carLightUniforms = {
    uCarPos: { value: new THREE.Vector3() },
    uCarFwd: { value: new THREE.Vector3(0, 0, -1) },
    uCarRight: { value: new THREE.Vector3(1, 0, 0) },
    uBrake: { value: 0.0 },
    uHeadlights: { value: 1.0 }
  };

  function buildRibbon(crossProfile, uRepeatLen = 18, vScale = 1) {
    const segs = sampleCount;
    const cols = crossProfile.length;
    const positions = [];
    const normals = [];
    const uvs = [];
    const indices = [];

    for (let i = 0; i <= segs; i++) {
      const f = frames[i % sampleCount];
      const vCoord = ((i / segs) * trackLength) / uRepeatLen * vScale;
      for (let j = 0; j < cols; j++) {
        const [lat, dy, uCoord, nyBias = 1] = crossProfile[j];
        const p = f.pos.clone().addScaledVector(f.right, lat).add(new THREE.Vector3(0, dy, 0));
        positions.push(p.x, p.y, p.z);
        normals.push(0, nyBias, 0);
        uvs.push(uCoord, vCoord);
      }
    }
    for (let i = 0; i < segs; i++) {
      for (let j = 0; j < cols - 1; j++) {
        const a = i * cols + j;
        const b = (i + 1) * cols + j;
        const c = (i + 1) * cols + (j + 1);
        const d = i * cols + (j + 1);
        indices.push(a, d, b, b, d, c);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  // 1) WET REFLECTIVE ASPHALT ROAD (even crisper reflections in Tokyo rain!)
  const roadGeo = buildRibbon(
    [
      [-ROAD_HALF_WIDTH - 0.85, -0.09, -0.05],
      [-ROAD_HALF_WIDTH - 0.25, -0.015, 0.0],
      [-ROAD_HALF_WIDTH * 0.5, 0.02, 0.25],
      [0.0, 0.035, 0.5],
      [ROAD_HALF_WIDTH * 0.5, 0.02, 0.75],
      [ROAD_HALF_WIDTH + 0.25, -0.015, 1.0],
      [ROAD_HALF_WIDTH + 0.85, -0.09, 1.05]
    ],
    15,
    1
  );

  const roadMat = new THREE.ShaderMaterial({
    uniforms: {
      uAlbedo: { value: roadTex.map },
      uRough: { value: roadTex.roughnessMap },
      uPuddle: { value: roadTex.puddleMap },
      uBump: { value: roadTex.bumpMap },
      uReflMap: { value: reflectionRT.texture },
      uReflMatrix: { value: reflectionMatrix },
      uTime: { value: 0 },
      uRain: { value: 0.7 },
      uWetness: { value: 1.0 },
      uIsTokyo: { value: isTokyo ? 1.0 : 0.0 },
      uReflectionsEnabled: { value: 1.0 },
      uSunDir: { value: new THREE.Vector3(0.42, 0.34, -0.84).normalize() },
      uFogColor: { value: new THREE.Color(mapDef.fogColor) },
      uFogDensity: { value: mapDef.fogDensity },
      ...carLightUniforms
    },
    vertexShader: /* glsl */ `
      uniform mat4 uReflMatrix;
      varying vec3 vWorldPos;
      varying vec3 vNormal;
      varying vec2 vUv;
      varying vec4 vReflProj;
      varying float vFogDepth;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vNormal = normalize(mat3(modelMatrix) * normal);
        vUv = uv;
        vReflProj = uReflMatrix * wp;
        vec4 mv = viewMatrix * wp;
        vFogDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uAlbedo;
      uniform sampler2D uRough;
      uniform sampler2D uPuddle;
      uniform sampler2D uBump;
      uniform sampler2D uReflMap;
      uniform float uTime;
      uniform float uRain;
      uniform float uWetness;
      uniform float uIsTokyo;
      uniform float uReflectionsEnabled;
      uniform vec3 uSunDir;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform vec3 uCarPos;
      uniform vec3 uCarFwd;
      uniform vec3 uCarRight;
      uniform float uBrake;
      uniform float uHeadlights;

      varying vec3 vWorldPos;
      varying vec3 vNormal;
      varying vec2 vUv;
      varying vec4 vReflProj;
      varying float vFogDepth;

      float puddleRipple(vec2 p, float t) {
        vec2 cell = floor(p);
        vec2 f = fract(p) - 0.5;
        float rnd = fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453);
        float phase = fract(t * 0.9 + rnd);
        vec2 center = (vec2(fract(rnd * 13.7), fract(rnd * 7.3)) - 0.5) * 0.55;
        float d = length(f - center);
        float ring = sin((d - phase * 0.52) * 58.0) * exp(-abs(d - phase * 0.52) * 26.0);
        return ring * (1.0 - phase) * smoothstep(0.05, 0.25, phase);
      }

      void main() {
        vec3 baseCol = texture2D(uAlbedo, vUv).rgb;
        if (uIsTokyo > 0.5) {
          baseCol *= vec3(0.46, 0.48, 0.60); // dark wet night Tokyo expressway tarmac
        }
        float puddle = texture2D(uPuddle, vUv).r * uWetness;
        float bump = texture2D(uBump, vUv).r;

        vec3 N = normalize(vNormal);
        float rip1 = puddleRipple(vWorldPos.xz * 1.15, uTime);
        float rip2 = puddleRipple(vWorldPos.xz * 1.7 + vec2(3.7, 9.1), uTime * 1.18);
        float ripple = (rip1 + rip2) * 0.5 * puddle * uRain;

        vec2 grainN = (vec2(bump - 0.5, texture2D(uBump, vUv + vec2(0.01, 0.01)).r - 0.5)) * (1.0 - puddle * 0.88) * 0.25;
        N = normalize(N + vec3(grainN.x + ripple * 0.14, 0.0, grainN.y + ripple * 0.14));

        vec3 V = normalize(cameraPosition - vWorldPos);
        float ndotv = max(dot(N, V), 0.0);

        float ndotl = max(dot(N, uSunDir), 0.0);
        vec3 hemiSky = uIsTokyo > 0.5
          ? mix(vec3(0.08, 0.09, 0.14), vec3(0.22, 0.24, 0.36), N.y * 0.5 + 0.5)
          : mix(vec3(0.24, 0.27, 0.26), vec3(0.56, 0.60, 0.58), N.y * 0.5 + 0.5);
        vec3 sunCol = uIsTokyo > 0.5
          ? vec3(0.45, 0.62, 0.95) * ndotl * 0.38
          : vec3(1.0, 0.90, 0.72) * ndotl * 0.58;
        vec3 lit = baseCol * (hemiSky * 1.48 + sunCol);

        // Specular road sheen
        vec3 H = normalize(uSunDir + V);
        float specPow = mix(24.0, 280.0, puddle);
        float spec = pow(max(dot(N, H), 0.0), specPow) * mix(0.24, 1.25, puddle) * uWetness;
        lit += (uIsTokyo > 0.5 ? vec3(0.60, 0.82, 1.0) : vec3(0.95, 0.88, 0.76)) * spec;

        // Glistening wet asphalt sheen & golden mist puddle reflection (looks REAL even on Low preset!)
        vec3 R = reflect(-V, N);
        float skyGrad = smoothstep(-0.05, 0.55, R.y);
        float sunStreak = pow(max(dot(R, normalize(uSunDir)), 0.0), mix(18.0, 95.0, puddle));
        vec3 procRefl = uIsTokyo > 0.5
          ? mix(vec3(0.08, 0.14, 0.26), vec3(0.28, 0.18, 0.36), skyGrad) + vec3(0.35, 0.85, 1.0) * sunStreak * 0.7
          : mix(vec3(0.22, 0.26, 0.20), vec3(0.58, 0.58, 0.50), skyGrad) + vec3(1.0, 0.90, 0.68) * sunStreak * 1.15;

        float fresnel = pow(1.0 - ndotv, 2.7);
        float reflBase = uIsTokyo > 0.5 ? mix(0.28 * uWetness, 0.92, puddle) : mix(0.18 * uWetness, 0.86, puddle);
        float reflMask = clamp(reflBase * (0.35 + 0.65 * fresnel), 0.0, 0.88);

        vec3 reflCol = procRefl;
        if (uReflectionsEnabled > 0.5) {
          vec2 projUv = vReflProj.xy / max(0.001, vReflProj.w);
          vec2 distOffset = vec2(ripple * 0.018 + grainN.x * 0.012, ripple * 0.014 + grainN.y * 0.008);
          projUv = clamp(projUv + distOffset, 0.002, 0.998);
          reflCol = mix(procRefl, texture2D(uReflMap, projUv).rgb * (uIsTokyo > 0.5 ? 1.15 : 0.98), 0.82);
        }
        lit = mix(lit, reflCol, reflMask);

        // Crisp dynamic headlight projection cones ahead of player car
        vec3 rel = vWorldPos - uCarPos;
        float fwd = dot(rel, uCarFwd);
        float lat = dot(rel, uCarRight);
        if (fwd > 0.5 && fwd < 62.0 && uHeadlights > 0.01) {
          float coneL = exp(-pow((lat + 0.68) / (0.85 + fwd * 0.12), 2.0));
          float coneR = exp(-pow((lat - 0.68) / (0.85 + fwd * 0.12), 2.0));
          float falloff = exp(-fwd * 0.044) * smoothstep(0.5, 3.0, fwd);
          lit += vec3(1.0, 0.94, 0.80) * (coneL + coneR) * falloff * (0.42 + puddle * 0.45) * uHeadlights;
        }

        // Dynamic wet-asphalt red taillight pools behind player car!
        if (fwd < -1.1 && fwd > -24.0) {
          float backDist = -fwd - 1.1;
          float tailL = exp(-pow((lat + 0.62) / (0.46 + backDist * 0.08), 2.0));
          float tailR = exp(-pow((lat - 0.62) / (0.46 + backDist * 0.08), 2.0));
          float glow = exp(-backDist * 0.30) * (1.0 + uBrake * 1.2);
          lit += vec3(1.0, 0.15, 0.08) * (tailL + tailR) * glow * (0.32 + puddle * 0.58);
        }

        // Subtle ambient contact shadow under car
        float shadowDist = length(vec2(fwd / 2.55, lat / 1.18));
        lit *= mix(0.24, 1.0, smoothstep(0.45, 1.15, shadowDist));

        float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
        lit = mix(lit, uFogColor, clamp(fogFactor, 0.0, 1.0));
        gl_FragColor = vec4(lit, 1.0);
      }
    `
  });

  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  scene.add(roadMesh);

  // 2) RUSHING MOUNTAIN STREAM (Italy) / NEON TOKYO BAY CANAL (Japan)
  const riverBedGeo = buildRibbon(
    [
      [ROAD_HALF_WIDTH + 0.4, -0.15, 0.0],
      [RIVER_OFFSET_START - 0.4, -1.25, 0.18],
      [RIVER_OFFSET_START + RIVER_WIDTH * 0.45, -1.85, 0.52],
      [RIVER_OFFSET_START + RIVER_WIDTH - 0.6, -1.25, 0.85],
      [RIVER_OFFSET_START + RIVER_WIDTH + 0.9, -0.25, 1.0]
    ],
    18,
    1
  );
  scene.add(new THREE.Mesh(riverBedGeo, new THREE.MeshStandardMaterial({
    map: riverBedTex,
    roughness: 0.9,
    color: isTokyo ? 0x16222c : 0x355052
  })));

  const riverWaterGeo = buildRibbon(
    [
      [RIVER_OFFSET_START - 0.55, -0.44, 0.0],
      [RIVER_OFFSET_START + RIVER_WIDTH * 0.25, -0.44, 0.25],
      [RIVER_OFFSET_START + RIVER_WIDTH * 0.55, -0.44, 0.55],
      [RIVER_OFFSET_START + RIVER_WIDTH + 0.45, -0.44, 1.0]
    ],
    14,
    1
  );
  const riverMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uNormalMap: { value: waterNormalTex },
      uReflMap: { value: reflectionRT.texture },
      uReflMatrix: { value: reflectionMatrix },
      uTime: { value: 0 },
      uIsTokyo: { value: isTokyo ? 1.0 : 0.0 },
      uReflectionsEnabled: { value: 1.0 },
      uSunDir: { value: new THREE.Vector3(0.42, 0.34, -0.84).normalize() },
      uFogColor: { value: new THREE.Color(mapDef.fogColor) },
      uFogDensity: { value: mapDef.fogDensity }
    },
    vertexShader: /* glsl */ `
      uniform mat4 uReflMatrix;
      uniform float uTime;
      varying vec3 vWorldPos;
      varying vec2 vUv;
      varying vec4 vReflProj;
      varying float vFogDepth;
      void main() {
        vec3 p = position;
        p.y += sin(uv.y * 5.0 - uTime * 3.8 + uv.x * 6.0) * 0.045;
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vWorldPos = wp.xyz;
        vUv = uv;
        vReflProj = uReflMatrix * wp;
        vec4 mv = viewMatrix * wp;
        vFogDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uNormalMap;
      uniform sampler2D uReflMap;
      uniform float uTime;
      uniform float uIsTokyo;
      uniform float uReflectionsEnabled;
      uniform vec3 uSunDir;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      varying vec3 vWorldPos;
      varying vec2 vUv;
      varying vec4 vReflProj;
      varying float vFogDepth;
      void main() {
        vec2 uv1 = vec2(vUv.x * 1.4, vUv.y * 0.55 - uTime * (uIsTokyo > 0.5 ? 0.16 : 0.42));
        vec2 uv2 = vec2(vUv.x * 2.3 + 0.37, vUv.y * 0.9 - uTime * (uIsTokyo > 0.5 ? 0.24 : 0.62));
        vec3 n1 = texture2D(uNormalMap, uv1).rgb * 2.0 - 1.0;
        vec3 n2 = texture2D(uNormalMap, uv2).rgb * 2.0 - 1.0;
        vec3 N = normalize(vec3((n1.x + n2.x) * 0.48, 1.0, (n1.y + n2.y) * 0.48));
        vec3 V = normalize(cameraPosition - vWorldPos);
        float ndotv = max(dot(N, V), 0.0);
        float fresnel = pow(1.0 - ndotv, 2.6);

        float edgeDist = min(vUv.x, 1.0 - vUv.x);
        vec3 shallowCol = uIsTokyo > 0.5 ? vec3(0.05, 0.11, 0.18) : vec3(0.18, 0.34, 0.33);
        vec3 deepCol = uIsTokyo > 0.5 ? vec3(0.02, 0.05, 0.12) : vec3(0.08, 0.21, 0.25);
        vec3 waterCol = mix(shallowCol, deepCol, smoothstep(0.02, 0.32, edgeDist));

        // Fast procedural canopy/sky reflection fallback so water looks glossy on ALL presets!
        vec3 R = reflect(-V, N);
        float skyAmt = smoothstep(-0.08, 0.45, R.y);
        vec3 procWaterRefl = uIsTokyo > 0.5
          ? mix(vec3(0.06, 0.12, 0.24), vec3(0.32, 0.16, 0.34), skyAmt)
          : mix(vec3(0.18, 0.24, 0.18), vec3(0.56, 0.58, 0.48), skyAmt);

        vec3 reflCol = procWaterRefl;
        if (uReflectionsEnabled > 0.5) {
          vec2 reflUv = vReflProj.xy / max(0.001, vReflProj.w);
          reflUv += vec2(N.x, N.z) * 0.052;
          reflUv = clamp(reflUv, 0.002, 0.998);
          reflCol = mix(procWaterRefl, texture2D(uReflMap, reflUv).rgb * (uIsTokyo > 0.5 ? 1.25 : 0.96), 0.85);
        }
        vec3 col = mix(waterCol, reflCol, clamp(0.34 + 0.60 * fresnel, 0.12, 0.88));

        float bankFoam = smoothstep(0.20, 0.0, edgeDist) * (0.45 + 0.55 * sin(vUv.y * 12.0 - uTime * 4.5 + n1.x * 5.0));
        float crest = smoothstep(0.32, 0.70, abs(n1.x + n2.y)) * (uIsTokyo > 0.5 ? 0.10 : 0.28);
        col = mix(col, uIsTokyo > 0.5 ? vec3(0.42, 0.62, 0.80) : vec3(0.84, 0.90, 0.92), clamp(bankFoam * (uIsTokyo > 0.5 ? 0.35 : 0.85) + crest, 0.0, 0.9));

        vec3 H = normalize(uSunDir + V);
        float spec = pow(max(dot(N, H), 0.0), 120.0) * 1.15;
        col += (uIsTokyo > 0.5 ? vec3(0.45, 0.85, 1.0) : vec3(0.96, 0.94, 0.88)) * spec;

        float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
        col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));
        gl_FragColor = vec4(col, clamp(0.80 + fresnel * 0.18, 0.0, 0.98));
      }
    `
  });
  const riverMesh = new THREE.Mesh(riverWaterGeo, riverMat);
  scene.add(riverMesh);

  // 3) SCENERY BACKDROP — Cliff Wall (Italy) OR Canal Concrete Embankment + Neon Tokyo Skyline (Japan!)
  const cliffSegs = sampleCount;
  const cliffProfile = isTokyo
    ? [
        [RIVER_OFFSET_START + RIVER_WIDTH - 0.2, -2.5, 0.0],
        [RIVER_OFFSET_START + RIVER_WIDTH + 1.0, 1.8, 0.35],
        [RIVER_OFFSET_START + RIVER_WIDTH + 22.0, 1.8, 1.0]
      ]
    : [
        [RIVER_OFFSET_START + RIVER_WIDTH - 0.2, -2.5, 0.0],
        [RIVER_OFFSET_START + RIVER_WIDTH + 2.4, 2.2, 0.18],
        [RIVER_OFFSET_START + RIVER_WIDTH + 6.0, 7.8, 0.42],
        [RIVER_OFFSET_START + RIVER_WIDTH + 10.5, 16.5, 0.65],
        [RIVER_OFFSET_START + RIVER_WIDTH + 18.0, 29.0, 0.85],
        [RIVER_OFFSET_START + RIVER_WIDTH + 48.0, 44.0, 1.0]
      ];
  const cPos = []; const cUv = []; const cIdx = [];
  const cCols = cliffProfile.length;
  for (let i = 0; i <= cliffSegs; i++) {
    const f = frames[i % sampleCount];
    const sNorm = i / cliffSegs;
    for (let j = 0; j < cCols; j++) {
      let [lat, dy, u] = cliffProfile[j];
      if (!isTokyo && j >= 1 && j <= 4) {
        lat += Math.sin(sNorm * 85.0 + j * 1.9) * 1.45 + Math.cos(sNorm * 190.0 - j * 2.7) * 0.85;
        dy += Math.sin(sNorm * 110.0 + j * 3.1) * 1.1;
      }
      const p = f.pos.clone().addScaledVector(f.right, lat).add(new THREE.Vector3(0, dy, 0));
      cPos.push(p.x, p.y, p.z);
      cUv.push(u * 2.2, (sNorm * trackLength) / 28);
    }
  }
  for (let i = 0; i < cliffSegs; i++) {
    for (let j = 0; j < cCols - 1; j++) {
      const a = i * cCols + j;
      const b = (i + 1) * cCols + j;
      const c = (i + 1) * cCols + (j + 1);
      const d = i * cCols + (j + 1);
      cIdx.push(a, d, b, b, d, c);
    }
  }
  const cliffGeo = new THREE.BufferGeometry();
  cliffGeo.setAttribute('position', new THREE.Float32BufferAttribute(cPos, 3));
  cliffGeo.setAttribute('uv', new THREE.Float32BufferAttribute(cUv, 2));
  cliffGeo.setIndex(cIdx);
  cliffGeo.computeVertexNormals();
  const cliffMat = isTokyo
    ? new THREE.MeshStandardMaterial({ color: 0x262934, roughness: 0.72, metalness: 0.25, side: THREE.DoubleSide })
    : new THREE.MeshStandardMaterial({ map: cliffTex.map, bumpMap: cliffTex.bumpMap, bumpScale: 0.45, roughness: 0.88, color: 0xbcb8ab, side: THREE.DoubleSide });
  scene.add(new THREE.Mesh(cliffGeo, cliffMat));

  // Left embankment
  const leftGeo = buildRibbon(
    [
      [-72.0, isTokyo ? 0.0 : 8.5, 0.0],
      [-34.0, isTokyo ? 0.0 : 3.4, 0.25],
      [-15.5, isTokyo ? 0.1 : 1.4, 0.55],
      [-ROAD_HALF_WIDTH - 2.2, 0.18, 0.84],
      [-ROAD_HALF_WIDTH - 0.65, -0.09, 1.0]
    ],
    22,
    1
  );
  scene.add(new THREE.Mesh(leftGeo, new THREE.MeshStandardMaterial({
    map: isTokyo ? undefined : forestTex,
    color: isTokyo ? 0x1e212b : 0x7b8c6e,
    roughness: isTokyo ? 0.65 : 0.95
  })));

  const rightBankGeo = buildRibbon(
    [
      [ROAD_HALF_WIDTH + 0.6, -0.09, 0.0],
      [ROAD_HALF_WIDTH + 1.35, -0.14, 0.5],
      [RIVER_OFFSET_START - 0.1, -0.68, 1.0]
    ],
    18,
    1
  );
  scene.add(new THREE.Mesh(rightBankGeo, new THREE.MeshStandardMaterial({
    color: isTokyo ? 0x272a36 : 0x5c694d,
    roughness: 0.85
  })));

  const farFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(2400, 2400),
    new THREE.MeshBasicMaterial({ color: isTokyo ? 0x0f121b : 0x263128 })
  );
  farFloor.rotation.x = -Math.PI / 2;
  farFloor.position.y = -18;
  scene.add(farFloor);

  // 4) GUARDRAILS & GLOWING REFLECTOR POSTS
  const woodRailGeo = buildRibbon(
    [
      [ROAD_HALF_WIDTH + 0.88, 0.72, 0.0],
      [ROAD_HALF_WIDTH + 0.88, 0.50, 0.5],
      [ROAD_HALF_WIDTH + 0.98, 0.50, 0.75],
      [ROAD_HALF_WIDTH + 0.98, 0.72, 1.0]
    ],
    8,
    1
  );
  scene.add(new THREE.Mesh(woodRailGeo, new THREE.MeshStandardMaterial({
    map: isTokyo ? undefined : woodRailTex,
    color: isTokyo ? 0x626b78 : 0x9b704e,
    roughness: isTokyo ? 0.38 : 0.78,
    metalness: isTokyo ? 0.72 : 0.18,
    side: THREE.DoubleSide
  })));

  const steelRailGeo = buildRibbon(
    [
      [-ROAD_HALF_WIDTH - 0.92, 0.72, 0.0],
      [-ROAD_HALF_WIDTH - 0.82, 0.62, 0.3],
      [-ROAD_HALF_WIDTH - 0.90, 0.54, 0.6],
      [-ROAD_HALF_WIDTH - 0.82, 0.44, 1.0]
    ],
    8,
    1
  );
  scene.add(new THREE.Mesh(steelRailGeo, new THREE.MeshStandardMaterial({
    color: 0x677074, roughness: 0.46, metalness: 0.68, side: THREE.DoubleSide
  })));

  const dummy = new THREE.Object3D();
  const postStep = 4;
  const postCount = Math.floor(sampleCount / postStep);
  const rPosts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.14, 0.88, 0.14), new THREE.MeshStandardMaterial({ color: 0x3b352e, roughness: 0.85 }), postCount);
  const lPosts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.14, 0.88, 0.14), new THREE.MeshStandardMaterial({ color: 0x3b352e, roughness: 0.85 }), postCount);
  const redRefls = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.08, 0.19, 0.06),
    new THREE.MeshStandardMaterial({ color: isTokyo ? 0xff2876 : 0xff2b1c, emissive: isTokyo ? 0xff1e6b : 0xff2414, emissiveIntensity: 3.4, roughness: 0.2 }),
    postCount
  );
  const whiteRefls = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.08, 0.19, 0.06),
    new THREE.MeshStandardMaterial({ color: isTokyo ? 0x3ee8ff : 0xeaf0f5, emissive: isTokyo ? 0x1dd8ff : 0xcfe2f5, emissiveIntensity: isTokyo ? 3.2 : 1.5, roughness: 0.2 }),
    postCount
  );

  for (let i = 0; i < postCount; i++) {
    const f = frames[i * postStep];
    const yaw = Math.atan2(f.tangent.x, f.tangent.z);
    const rp = f.pos.clone().addScaledVector(f.right, ROAD_HALF_WIDTH + 0.96);
    dummy.position.set(rp.x, rp.y + 0.36, rp.z);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    rPosts.setMatrixAt(i, dummy.matrix);
    dummy.position.set(rp.x - f.right.x * 0.06, rp.y + 0.84, rp.z - f.right.z * 0.06);
    dummy.updateMatrix();
    redRefls.setMatrixAt(i, dummy.matrix);

    const lp = f.pos.clone().addScaledVector(f.right, -ROAD_HALF_WIDTH - 0.94);
    dummy.position.set(lp.x, lp.y + 0.34, lp.z);
    dummy.updateMatrix();
    lPosts.setMatrixAt(i, dummy.matrix);
    dummy.position.set(lp.x + f.right.x * 0.08, lp.y + 0.80, lp.z + f.right.z * 0.08);
    dummy.updateMatrix();
    whiteRefls.setMatrixAt(i, dummy.matrix);
  }
  scene.add(rPosts, lPosts, redRefls, whiteRefls);

  // 5) YELLOW/BLACK CHEVRON CURVE SIGNS
  const chevSignPositions = [];
  for (let i = 0; i < sampleCount; i += 5) {
    const a = frames[i];
    const b = frames[(i + 6) % sampleCount];
    const crossY = a.tangent.clone().cross(b.tangent).y;
    const turnAngle = Math.acos(THREE.MathUtils.clamp(a.tangent.dot(b.tangent), -1, 1));
    if (turnAngle > 0.07) chevSignPositions.push({ f: a, side: crossY > 0 ? 1 : -1 });
  }
  const sPoles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.05, 0.05, 1.9, 6), new THREE.MeshStandardMaterial({ color: 0x4b5154 }), chevSignPositions.length);
  const sBoards = new THREE.InstancedMesh(new THREE.BoxGeometry(0.76, 0.76, 0.06), new THREE.MeshStandardMaterial({ map: chevronTex, emissive: 0x4a3b08, emissiveIntensity: isTokyo ? 1.15 : 0.65 }), chevSignPositions.length);
  chevSignPositions.forEach((entry, idx) => {
    const { f, side } = entry;
    const lat = side > 0 ? ROAD_HALF_WIDTH + 1.4 : -ROAD_HALF_WIDTH - 1.35;
    const p = f.pos.clone().addScaledVector(f.right, lat);
    dummy.position.set(p.x, p.y + 0.9, p.z);
    dummy.rotation.set(0, Math.atan2(f.tangent.x, f.tangent.z), 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    sPoles.setMatrixAt(idx, dummy.matrix);
    dummy.position.set(p.x, p.y + 1.68, p.z);
    dummy.rotation.set(0, Math.atan2(-f.tangent.x, -f.tangent.z), side > 0 ? Math.PI : 0);
    dummy.updateMatrix();
    sBoards.setMatrixAt(idx, dummy.matrix);
  });
  scene.add(sPoles, sBoards);

  // 6) TREES (Lush Alpine Forest in Italy / Glowing Pink Sakura Cherry Blossoms in Tokyo!)
  const treeCount = isTokyo
    ? (quality === 'potato' ? 90 : quality === 'low' ? 140 : quality === 'medium' ? 200 : 260)
    : (quality === 'potato' ? 140 : quality === 'low' ? 240 : quality === 'medium' ? 380 : 560);
  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.36, 15.0, 7);
  trunkGeo.translate(0, 5.0, 0);
  const trunks = new THREE.InstancedMesh(
    trunkGeo,
    new THREE.MeshStandardMaterial({ map: barkTex, roughness: 0.92, color: isTokyo ? 0x453538 : 0x6f675b }),
    treeCount
  );

  const canopyCardGeo = new THREE.PlaneGeometry(9.6, 8.2);
  const leafCardMat = new THREE.MeshStandardMaterial({
    map: isTokyo ? sakuraTex : leafTex,
    alphaTest: 0.28,
    side: THREE.DoubleSide,
    roughness: 0.86,
    color: isTokyo ? 0xffb8d0 : 0x7b8d6e,
    emissive: isTokyo ? 0x3a1022 : 0x000000,
    emissiveIntensity: isTokyo ? 0.55 : 0.0
  });
  const pineCardMat = new THREE.MeshStandardMaterial({
    map: isTokyo ? sakuraTex : pineTex,
    alphaTest: 0.28,
    side: THREE.DoubleSide,
    roughness: 0.88,
    color: isTokyo ? 0xff9ec2 : 0x6e8468,
    emissive: isTokyo ? 0x2e0b1c : 0x000000,
    emissiveIntensity: isTokyo ? 0.45 : 0.0
  });

  const clusters = 6;
  const maxD = Math.ceil(treeCount * 0.65) * clusters;
  const maxP = Math.ceil(treeCount * 0.45) * clusters;
  const decidCanopy = new THREE.InstancedMesh(canopyCardGeo, leafCardMat, maxD);
  const pineCanopy = new THREE.InstancedMesh(canopyCardGeo, pineCardMat, maxP);
  let dIdx = 0; let pIdx = 0;
  const colorTmp = new THREE.Color();

  function sampleCliffY(lat) {
    if (isTokyo) return 1.8;
    const start = RIVER_OFFSET_START + RIVER_WIDTH;
    const pts = [
      [start - 0.2, -2.5], [start + 2.4, 2.2], [start + 6.0, 7.8],
      [start + 10.5, 16.5], [start + 18.0, 29.0], [start + 48.0, 44.0]
    ];
    for (let k = 0; k < pts.length - 1; k++) {
      if (lat >= pts[k][0] && lat <= pts[k + 1][0]) {
        return THREE.MathUtils.lerp(pts[k][1], pts[k + 1][1], (lat - pts[k][0]) / (pts[k + 1][0] - pts[k][0]));
      }
    }
    return 18.0;
  }
  function sampleLeftY(lat) {
    if (isTokyo) return 0.1;
    const pts = [[-72.0, 8.5], [-34.0, 3.4], [-15.5, 1.4], [-ROAD_HALF_WIDTH - 2.2, 0.18]];
    for (let k = 0; k < pts.length - 1; k++) {
      if (lat >= pts[k][0] && lat <= pts[k + 1][0]) {
        return THREE.MathUtils.lerp(pts[k][1], pts[k + 1][1], (lat - pts[k][0]) / (pts[k + 1][0] - pts[k][0]));
      }
    }
    return 0.2;
  }

  for (let i = 0; i < treeCount; i++) {
    const f = frames[Math.floor(rand() * sampleCount)];
    const onRight = rand() < 0.36;
    const lat = onRight
      ? (RIVER_OFFSET_START + RIVER_WIDTH + (isTokyo ? 2.5 + rand() * 8 : 3.2 + Math.pow(rand(), 1.15) * 20))
      : -(ROAD_HALF_WIDTH + 2.6 + Math.pow(rand(), 1.25) * (isTokyo ? 11 : 32));
    const dy = onRight ? sampleCliffY(lat) - 1.2 : sampleLeftY(lat) - 0.6;
    const isPine = !isTokyo && (onRight ? rand() < 0.72 : rand() < 0.25);

    const p = f.pos.clone().addScaledVector(f.right, lat).add(new THREE.Vector3(0, dy, 0));
    const scale = isTokyo ? (0.65 + rand() * 0.42) : (0.78 + rand() * 0.78);
    dummy.position.copy(p);
    dummy.rotation.set((rand() - 0.5) * 0.08, rand() * Math.PI * 2, 0);
    dummy.scale.set(scale, scale * (isTokyo ? 0.65 : 0.95), scale);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);

    const target = isPine ? pineCanopy : decidCanopy;
    const cap = isPine ? maxP : maxD;
    let cnt = isPine ? pIdx : dIdx;
    for (let c = 0; c < clusters; c++) {
      if (cnt >= cap) break;
      const frac = c / (clusters - 1);
      const h = (isTokyo ? 3.2 + frac * 3.8 : isPine ? 2.8 + frac * 8.6 : 4.4 + frac * 7.6) * scale;
      const cs = (isTokyo ? 1.15 : isPine ? 1.28 - frac * 0.62 : 0.95 + Math.sin(frac * Math.PI) * 0.52) * scale;
      dummy.position.set(p.x + (rand() - 0.5) * 2.0 * scale, p.y + h, p.z + (rand() - 0.5) * 2.0 * scale);
      dummy.rotation.set((rand() - 0.5) * 0.48, c * 1.15 + rand() * 0.7, (rand() - 0.5) * 0.30);
      dummy.scale.set(cs, cs * 0.9, cs);
      dummy.updateMatrix();
      target.setMatrixAt(cnt, dummy.matrix);
      const sh = 0.68 + frac * 0.34 + (rand() - 0.5) * 0.14;
      colorTmp.setRGB(sh, sh * (isTokyo ? 0.85 : 1.0), sh * (isTokyo ? 0.92 : 0.85));
      target.setColorAt(cnt, colorTmp);
      cnt++;
    }
    if (isPine) pIdx = cnt; else dIdx = cnt;
  }
  decidCanopy.count = dIdx;
  pineCanopy.count = pIdx;
  if (decidCanopy.instanceColor) decidCanopy.instanceColor.needsUpdate = true;
  if (pineCanopy.instanceColor) pineCanopy.instanceColor.needsUpdate = true;
  scene.add(trunks, decidCanopy, pineCanopy);

  // 7) TOKYO SKYSCRAPERS, NEON BILLBOARDS & HIGHWAY STREETLAMPS (or Italy boulders & wildflowers!)
  if (isTokyo) {
    const facadeTexs = [createBuildingFacadeTexture(1), createBuildingFacadeTexture(2), createBuildingFacadeTexture(3)];
    const neonDefs = [
      ['東京 · TOKYO', 'SHUTO EXPRESSWAY', '#00e5ff'],
      ['渋谷 · SHIBUYA', 'MIDNIGHT DRIVE', '#ff2d92'],
      ['湾岸 · WANGAN', 'STRADA GT CLUB', '#f4b631'],
      ['茶屋 · MATCHA', 'OPEN ALL NIGHT', '#ff6438'],
      ['深夜 · SPEED', 'AKASAKA LOOP', '#a45cff']
    ];
    const neonMats = neonDefs.map(([t, s, c]) => new THREE.MeshStandardMaterial({
      map: createNeonSignTexture(t, s, c),
      emissive: 0xffffff,
      emissiveMap: createNeonSignTexture(t, s, c),
      emissiveIntensity: 1.45,
      roughness: 0.25
    }));

    // Skyscrapers lining both sides behind canal and left avenue
    for (let i = 0; i < 64; i++) {
      const f = frames[Math.floor((i / 64) * sampleCount)];
      const onRight = i % 2 === 0;
      const lat = onRight ? (RIVER_OFFSET_START + RIVER_WIDTH + 14 + rand() * 18) : (-22 - rand() * 22);
      const bw = 12 + rand() * 14;
      const bh = 38 + rand() * 78;
      const bd = 12 + rand() * 14;
      const fTex = facadeTexs[i % facadeTexs.length];
      const bMesh = new THREE.Mesh(
        new THREE.BoxGeometry(bw, bh, bd),
        new THREE.MeshStandardMaterial({
          map: fTex,
          emissive: 0xffffff,
          emissiveMap: fTex,
          emissiveIntensity: 0.65,
          roughness: 0.4,
          metalness: 0.3
        })
      );
      const p = f.pos.clone().addScaledVector(f.right, lat);
      bMesh.position.set(p.x, p.y + bh * 0.5 - 2, p.z);
      bMesh.rotation.y = Math.atan2(f.tangent.x, f.tangent.z);
      scene.add(bMesh);

      // Vibrant glowing neon billboard on building face facing road!
      if (i % 2 === 0) {
        const sign = new THREE.Mesh(new THREE.BoxGeometry(11.5, 4.4, 0.35), neonMats[i % neonMats.length]);
        const inward = onRight ? -1 : 1;
        sign.position.set(
          p.x + f.right.x * inward * (bw * 0.52),
          p.y + 10 + rand() * 14,
          p.z + f.right.z * inward * (bw * 0.52)
        );
        sign.rotation.y = Math.atan2(f.tangent.x, f.tangent.z) + Math.PI / 2;
        scene.add(sign);
      }
    }

    // Sleek Tokyo expressway overhead streetlamps casting bright reflections on the wet asphalt!
    const lampPoleMat = new THREE.MeshStandardMaterial({ color: 0x353b46, metalness: 0.7, roughness: 0.35 });
    const lampBulbMat = new THREE.MeshStandardMaterial({ color: 0xe6f6ff, emissive: 0x99e0ff, emissiveIntensity: 4.0 });
    for (let i = 0; i < sampleCount; i += 10) {
      const f = frames[i];
      const lp = f.pos.clone().addScaledVector(f.right, -ROAD_HALF_WIDTH - 1.45);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 7.6, 8), lampPoleMat);
      pole.position.set(lp.x, lp.y + 3.8, lp.z);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.14, 0.14), lampPoleMat);
      arm.position.set(lp.x + f.right.x * 1.25, lp.y + 7.5, lp.z + f.right.z * 1.25);
      arm.rotation.y = Math.atan2(f.right.x, f.right.z);
      const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.14, 0.32), lampBulbMat);
      bulb.position.set(lp.x + f.right.x * 2.3, lp.y + 7.36, lp.z + f.right.z * 2.3);
      bulb.rotation.y = Math.atan2(f.right.x, f.right.z);
      scene.add(pole, arm, bulb);
    }
  } else {
    // Italy mossy river boulders & alpine wildflowers
    const rockGeo = new THREE.DodecahedronGeometry(1, 1);
    const rPos = rockGeo.attributes.position;
    for (let i = 0; i < rPos.count; i++) {
      const vx = rPos.getX(i), vy = rPos.getY(i), vz = rPos.getZ(i);
      const n = 0.82 + Math.sin(vx * 3.1 + vy * 2.4) * 0.18 + Math.cos(vz * 4.2) * 0.12;
      rPos.setXYZ(i, vx * n, vy * n * 0.72, vz * n);
    }
    rockGeo.computeVertexNormals();
    const boulders = new THREE.InstancedMesh(rockGeo, new THREE.MeshStandardMaterial({ map: cliffTex.map, roughness: 0.85, color: 0xa2a094 }), 260);
    for (let i = 0; i < 260; i++) {
      const f = frames[Math.floor(rand() * sampleCount)];
      const mode = rand();
      const lat = mode < 0.55 ? RIVER_OFFSET_START + 0.3 + rand() * (RIVER_WIDTH - 0.6) : mode < 0.88 ? RIVER_OFFSET_START + RIVER_WIDTH + rand() * 3.2 : -ROAD_HALF_WIDTH - 1.8 - rand() * 7;
      const dy = mode < 0.55 ? -0.68 + rand() * 0.45 : mode < 0.88 ? -0.2 + rand() * 2.4 : -0.2 + rand() * 0.4;
      const sc = mode < 0.55 ? 0.45 + rand() * 0.95 : 0.75 + rand() * 1.6;
      const p = f.pos.clone().addScaledVector(f.right, lat);
      dummy.position.set(p.x, p.y + dy, p.z);
      dummy.rotation.set(rand() * 3, rand() * 3, rand() * 3);
      dummy.scale.set(sc, sc * 0.6, sc);
      dummy.updateMatrix();
      boulders.setMatrixAt(i, dummy.matrix);
    }
    scene.add(boulders);

    const flowers = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.11, 0), new THREE.MeshStandardMaterial({ roughness: 0.65 }), 240);
    const flCol = new THREE.Color();
    for (let i = 0; i < 240; i++) {
      const f = frames[Math.floor(rand() * sampleCount)];
      const p = f.pos.clone().addScaledVector(f.right, ROAD_HALF_WIDTH + 1.05 + rand() * 1.05);
      dummy.position.set(p.x, p.y + 0.14 + rand() * 0.35, p.z);
      dummy.rotation.set(rand() * 3, rand() * 3, rand() * 3);
      const sc = 0.65 + rand() * 0.7;
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      flowers.setMatrixAt(i, dummy.matrix);
      flCol.setHex(rand() < 0.7 ? 0xc98ca2 : 0xc8b878);
      flowers.setColorAt(i, flCol);
    }
    if (flowers.instanceColor) flowers.instanceColor.needsUpdate = true;
    scene.add(flowers);

    // Dense lush alpine FERN & shrub clusters bridging the wooden guardrail -> river bank & clinging to cliff ledges!
    const fernTex = createFernTexture();
    const fernGeo = new THREE.PlaneGeometry(1.75, 1.35);
    fernGeo.translate(0, 0.58, 0);
    const fernMat = new THREE.MeshStandardMaterial({
      map: fernTex,
      alphaTest: 0.30,
      side: THREE.DoubleSide,
      roughness: 0.88,
      color: 0x7a9162
    });
    const fernCount = quality === 'potato' ? 220 : 420;
    const ferns = new THREE.InstancedMesh(fernGeo, fernMat, fernCount);
    for (let i = 0; i < fernCount; i++) {
      const f = frames[Math.floor(rand() * sampleCount)];
      const band = rand();
      let lat, dy;
      if (band < 0.56) {
        // Right riverbank lush brush directly behind wooden rail (signature look from Screenshot 1!)
        lat = ROAD_HALF_WIDTH + 1.0 + rand() * 1.45;
        dy = -0.35 + rand() * 0.25;
      } else if (band < 0.82) {
        // Clinging to mossy lower limestone cliff ledges
        lat = RIVER_OFFSET_START + RIVER_WIDTH + rand() * 4.5;
        dy = sampleCliffY(lat) - 0.5;
      } else {
        // Left forest floor underbrush eliminating bare dirt gaps behind Armco!
        lat = -ROAD_HALF_WIDTH - 1.3 - rand() * 6.5;
        dy = -0.15;
      }
      const p = f.pos.clone().addScaledVector(f.right, lat);
      const sc = 0.72 + rand() * 0.85;
      dummy.position.set(p.x, p.y + dy, p.z);
      dummy.rotation.set((rand() - 0.5) * 0.25, rand() * Math.PI * 2, (rand() - 0.5) * 0.22);
      dummy.scale.set(sc, sc * (0.85 + rand() * 0.4), sc);
      dummy.updateMatrix();
      ferns.setMatrixAt(i, dummy.matrix);
    }
    scene.add(ferns);
  }

  // 8) VOLUMETRIC GOD RAYS (warm sunlit fog in Italy / soft cyan-magenta mist shafts in Tokyo!)
  const godRayGeo = new THREE.PlaneGeometry(14, 34);
  const godRayMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(isTokyo ? 0x6280ff : 0xffdfa8) } },
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec2 vUv; uniform float uTime; uniform vec3 uColor;
      void main() {
        float beamX = exp(-pow((vUv.x - 0.5) * 3.1, 2.0));
        float fadeY = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.55, vUv.y);
        float alpha = beamX * fadeY * ${isTokyo ? '0.032' : '0.055'} * (0.85 + 0.15 * sin(uTime * 0.7 + vUv.x * 5.0));
        gl_FragColor = vec4(uColor * alpha, alpha);
      }`
  });
  for (let i = 0; i < 24; i++) {
    const f = frames[Math.floor((i / 24) * sampleCount)];
    const ray = new THREE.Mesh(godRayGeo, godRayMat);
    ray.position.set(f.pos.x + f.right.x * 2.5, f.pos.y + 11.5, f.pos.z + f.right.z * 2.5);
    ray.rotation.set(0, Math.atan2(f.tangent.x, f.tangent.z) + 0.4, 0.38);
    scene.add(ray);
  }

  // 9) CHECKPOINT OVERHEAD ARCHES
  const archPillarMat = new THREE.MeshStandardMaterial({ color: isTokyo ? 0x222630 : 0x3a2e25, roughness: 0.75 });
  const makeArchBanner = (label, sub) => {
    const c = document.createElement('canvas'); c.width = 512; c.height = 96;
    const ctx = c.getContext('2d');
    ctx.fillStyle = isTokyo ? '#0e1424' : '#181a1c'; ctx.fillRect(0, 0, 512, 96);
    ctx.fillStyle = isTokyo ? '#00e5ff' : '#f4b631'; ctx.fillRect(0, 0, 512, 6); ctx.fillRect(0, 90, 512, 6);
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 42px "Barlow Condensed", sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(label.toUpperCase(), 256, 52);
    ctx.fillStyle = isTokyo ? '#ff55aa' : '#f4b631'; ctx.font = '600 18px Inter, sans-serif';
    ctx.fillText(sub.toUpperCase(), 256, 78);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshStandardMaterial({ map: tex, emissive: isTokyo ? 0x162448 : 0x2a2415, emissiveIntensity: isTokyo ? 1.2 : 0.4 });
  };
  checkpoints.forEach((cp) => {
    const f = sampleTrack(cp.s * trackLength);
    const grp = new THREE.Group();
    grp.position.copy(f.pos);
    grp.rotation.y = Math.atan2(f.tangent.x, f.tangent.z);
    const pL = new THREE.Mesh(new THREE.BoxGeometry(0.42, 6.2, 0.42), archPillarMat); pL.position.set(-ROAD_HALF_WIDTH - 1.15, 3.0, 0);
    const pR = new THREE.Mesh(new THREE.BoxGeometry(0.42, 6.2, 0.42), archPillarMat); pR.position.set(ROAD_HALF_WIDTH + 1.15, 3.0, 0);
    const beam = new THREE.Mesh(new THREE.BoxGeometry(ROAD_HALF_WIDTH * 2 + 2.9, 0.45, 0.45), archPillarMat); beam.position.set(0, 6.0, 0);
    const banner = new THREE.Mesh(new THREE.BoxGeometry(7.2, 1.35, 0.14), makeArchBanner(cp.name, cp.subtitle)); banner.position.set(0, 5.85, 0);
    grp.add(pL, pR, beam, banner);
    scene.add(grp);
  });

  // 10) DYNAMIC MILESTONE SPAWNER — Animals & Tea Cafés at 20m, 50m, and every 100m!
  const spawnedProps = [];
  const animalPool = isTokyo ? ['shiba', 'deer', 'crane'] : ['deer', 'fox'];
  const milestoneGroup = new THREE.Group();
  scene.add(milestoneGroup);

  function spawnMilestoneProp(trackDist, label = '') {
    const s = sampleTrack(trackDist);
    // Cozy glowing roadside Tea Café on the LEFT scenic shoulder facing the road (uses zero-cost glow pool!)
    const cafe = createTeaCafe(isTokyo, false);
    const cp = s.pos.clone().addScaledVector(s.right, -ROAD_HALF_WIDTH - 3.9);
    cafe.position.set(cp.x, cp.y, cp.z);
    cafe.rotation.y = Math.atan2(s.right.x, s.right.z);
    milestoneGroup.add(cafe);

    // Animated Wildlife Animal right near the cafe/guardrail!
    const aType = animalPool[spawnedProps.length % animalPool.length];
    const animal = createAnimal(aType);
    const ap = s.pos.clone().addScaledVector(s.right, -ROAD_HALF_WIDTH - 1.9).addScaledVector(s.tangent, 5.5);
    animal.grp.position.set(ap.x, ap.y + 0.05, ap.z);
    animal.grp.rotation.y = Math.atan2(s.right.x, s.right.z) + (Math.random() - 0.5) * 0.6;
    milestoneGroup.add(animal.grp);

    spawnedProps.push({ cafe, animal, trackDist, label });
    // Cap active dynamic props to keep framerate silky on low-end PCs
    if (spawnedProps.length > 8) {
      const oldest = spawnedProps.shift();
      milestoneGroup.remove(oldest.cafe);
      milestoneGroup.remove(oldest.animal.grp);
    }
    return { animalType: aType, label };
  }

  // Pre-seed scenic Tea Café & Animal right ahead of start so players immediately see them!
  spawnMilestoneProp(48, '20m');
  spawnMilestoneProp(95, '50m');

  // Falling pink Sakura petals in Tokyo!
  let sakuraPetals = null;
  if (isTokyo) {
    const pCount = 260;
    const pArr = new Float32Array(pCount * 3);
    for (let i = 0; i < pCount; i++) {
      pArr[i * 3] = (Math.random() - 0.5) * 52;
      pArr[i * 3 + 1] = Math.random() * 20;
      pArr[i * 3 + 2] = (Math.random() - 0.5) * 52;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(pArr, 3));
    sakuraPetals = new THREE.Points(
      pGeo,
      new THREE.PointsMaterial({ color: 0xffb3cf, size: 0.28, transparent: true, opacity: 0.85, depthWrite: false })
    );
    sakuraPetals.frustumCulled = false;
    scene.add(sakuraPetals);
  }

  // Planar Reflection Render Pass
  const virtualCamPos = new THREE.Vector3();
  const viewDir = new THREE.Vector3();
  const targetPos = new THREE.Vector3();
  const biasMatrix = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

  function renderPlanarReflections(mainCamera, planeY, hideList = []) {
    if (roadMat.uniforms.uReflectionsEnabled.value < 0.01) return;
    reflectionCam.fov = mainCamera.fov;
    reflectionCam.aspect = mainCamera.aspect;
    reflectionCam.near = mainCamera.near;
    reflectionCam.far = mainCamera.far;
    reflectionCam.updateProjectionMatrix();

    mainCamera.getWorldPosition(virtualCamPos);
    virtualCamPos.y = 2 * planeY - virtualCamPos.y;
    reflectionCam.position.copy(virtualCamPos);

    mainCamera.getWorldDirection(viewDir);
    targetPos.copy(mainCamera.position).add(viewDir);
    targetPos.y = 2 * planeY - targetPos.y;
    reflectionCam.up.set(0, -1, 0);
    reflectionCam.lookAt(targetPos);
    reflectionCam.updateMatrixWorld(true);

    reflectionMatrix.copy(biasMatrix);
    reflectionMatrix.multiply(reflectionCam.projectionMatrix);
    reflectionMatrix.multiply(reflectionCam.matrixWorldInverse);

    const prevRoad = roadMesh.visible;
    const prevRiver = riverMesh.visible;
    const prevH = hideList.map((o) => o.visible);
    roadMesh.visible = false; riverMesh.visible = false;
    hideList.forEach((o) => { o.visible = false; });

    clipPlane.set(new THREE.Vector3(0, 1, 0), -planeY + 0.08);
    const prevClip = renderer.clippingPlanes;
    const prevRT = renderer.getRenderTarget();
    renderer.clippingPlanes = [clipPlane];
    renderer.setRenderTarget(reflectionRT);
    renderer.clear();
    renderer.render(scene, reflectionCam);
    renderer.setRenderTarget(prevRT);
    renderer.clippingPlanes = prevClip;

    roadMesh.visible = prevRoad; riverMesh.visible = prevRiver;
    hideList.forEach((o, i) => { o.visible = prevH[i]; });
  }

  function setQuality(q) {
    const scale = q === 'high' ? 0.56 : q === 'medium' ? 0.38 : q === 'low' ? 0.28 : 0.15;
    reflectionRT.setSize(
      Math.max(160, Math.floor(window.innerWidth * scale)),
      Math.max(90, Math.floor(window.innerHeight * scale))
    );
  }

  function update(time, rainIntensity, carState, reflectionsEnabled, camPos) {
    roadMat.uniforms.uTime.value = time;
    roadMat.uniforms.uRain.value = rainIntensity;
    roadMat.uniforms.uReflectionsEnabled.value = reflectionsEnabled ? 1.0 : 0.0;
    riverMat.uniforms.uTime.value = time;
    riverMat.uniforms.uReflectionsEnabled.value = reflectionsEnabled ? 1.0 : 0.0;
    godRayMat.uniforms.uTime.value = time;

    // Animate wildlife idling/looking around
    spawnedProps.forEach((sp) => sp.animal.update(time));

    // Gently drift Sakura petals in Tokyo!
    if (sakuraPetals && camPos) {
      const arr = sakuraPetals.geometry.attributes.position.array;
      for (let i = 0; i < arr.length / 3; i++) {
        arr[i * 3] += Math.sin(time + i) * 0.015;
        arr[i * 3 + 1] -= 0.035;
        if (arr[i * 3 + 1] < camPos.y - 3) {
          arr[i * 3] = camPos.x + (Math.random() - 0.5) * 48;
          arr[i * 3 + 1] = camPos.y + 8 + Math.random() * 14;
          arr[i * 3 + 2] = camPos.z + (Math.random() - 0.5) * 48;
        }
      }
      sakuraPetals.geometry.attributes.position.needsUpdate = true;
    }

    if (carState) {
      carLightUniforms.uCarPos.value.copy(carState.pos);
      carLightUniforms.uCarFwd.value.copy(carState.forward);
      carLightUniforms.uCarRight.value.copy(carState.right);
      carLightUniforms.uBrake.value = carState.braking ? 1.0 : 0.0;
      carLightUniforms.uHeadlights.value = carState.headlights ? 1.0 : 0.0;
    }
  }

  return {
    mapId,
    mapDef,
    curve,
    trackLength,
    frames,
    sampleTrack,
    findClosestTrackPoint,
    spawnMilestoneProp,
    renderPlanarReflections,
    setQuality,
    update,
    dispose: () => reflectionRT.dispose(),
    roadMesh,
    riverMesh,
    roadMat,
    riverMat,
    roadTex,
    checkpoints,
    handleResize: () => setQuality(quality)
  };
}
