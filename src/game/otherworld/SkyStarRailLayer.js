import * as THREE from 'three';

/**
 * 午夜里世界 · 空中星轨光路与幽灵星光列车（SkyStarRailLayer）
 *
 * - 100% 纯代码三渲二发光特效（0 动态 PointLight / SpotLight、0 系统 Emoji、全非碰撞透传）；
 * - 闭合高空曲线（y = 78–98m）环绕帝王、风情港、东门/1802、文惠桥、金沙角、窑埠古镇天际线；
 * - 5 Draw Calls：1 条星光能量轨带 + 2 列流线型幽灵星光列车（车头/车厢各 1 InstancedMesh）+ 2 条弯曲星尘尾焰。
 */

export const SKY_STAR_RAIL_WAYPOINTS = Object.freeze([
  Object.freeze([-490, 96, -780]),  // 帝王大厦天际
  Object.freeze([-650, 82, 120]),   // 柳江西岸
  Object.freeze([-450, 78, 490]),   // 风情港上空
  Object.freeze([-40, 84, 440]),    // 1802 窗外 / 东门上空
  Object.freeze([200, 90, 500]),    // 文惠双红拱大桥上方
  Object.freeze([690, 86, 100]),    // 金沙角半岛
  Object.freeze([960, 92, -400]),   // 窑埠古镇天际
  Object.freeze([280, 98, -1080]),  // 柳江北环天际
]);

const RAIL_RIBBON_SEGMENTS = 360;
const RAIL_HALF_WIDTH = 2.95;
const TRAIN_COUNT = 3;
const TRAIN_SPEED_MPS = 38.0;
const CARRIAGE_COUNT = 3;
const CARRIAGE_SPACING_M = 14.8;
const WAKE_SEGMENTS = 34;
const WAKE_LENGTH_M = 118.0;

function buildTrackRibbonGeometry(curve, segments, halfWidth) {
  const vertCount = (segments + 1) * 2;
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices = new Uint32Array(segments * 6);

  const pt = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const right = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);

  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    curve.getPointAt(u % 1, pt);
    curve.getTangentAt(u % 1, tan).normalize();
    right.crossVectors(tan, up);
    if (right.lengthSq() < 1e-4) right.set(1, 0, 0);
    else right.normalize();

    const v0 = i * 2;
    const v1 = v0 + 1;
    positions[v0 * 3] = pt.x - right.x * halfWidth;
    positions[v0 * 3 + 1] = pt.y;
    positions[v0 * 3 + 2] = pt.z - right.z * halfWidth;

    positions[v1 * 3] = pt.x + right.x * halfWidth;
    positions[v1 * 3 + 1] = pt.y;
    positions[v1 * 3 + 2] = pt.z + right.z * halfWidth;

    uvs[v0 * 2] = u;
    uvs[v0 * 2 + 1] = 0;
    uvs[v1 * 2] = u;
    uvs[v1 * 2 + 1] = 1;

    if (i < segments) {
      const idx = i * 6;
      const a = v0;
      const b = v1;
      const c = v0 + 2;
      const d = v1 + 2;
      indices[idx] = a;
      indices[idx + 1] = c;
      indices[idx + 2] = b;
      indices[idx + 3] = b;
      indices[idx + 4] = c;
      indices[idx + 5] = d;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeBoundingSphere();
  return geo;
}

function createTrackRibbonMaterial(uniforms) {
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
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uMix;
      varying vec2 vUv;

      void main() {
        float v = vUv.y;
        float u = vUv.x;

        // 双侧纤细高光星轨（v ≈ 0.16 与 0.84）
        float railL = exp(-pow((v - 0.16) / 0.045, 2.0));
        float railR = exp(-pow((v - 0.84) / 0.045, 2.0));
        float rails = max(railL, railR);

        // 悬浮发光星轨枕木虚线
        float sleeperPhase = fract(u * 260.0 - uTime * 0.18);
        float sleeperDash = smoothstep(0.0, 0.08, sleeperPhase) * (1.0 - smoothstep(0.24, 0.34, sleeperPhase));
        float innerMask = smoothstep(0.14, 0.24, v) * (1.0 - smoothstep(0.76, 0.86, v));
        float sleepers = sleeperDash * innerMask * 0.55;

        // 沿轨道流动的青蓝 -> 紫罗兰星河能量波
        float flow = 0.5 + 0.5 * sin(u * 62.8318 - uTime * 1.85);
        float pulse = 0.72 + 0.28 * sin(u * 25.1327 + uTime * 1.2);
        vec3 cyanCol = vec3(0.32, 0.94, 1.0);
        vec3 violetCol = vec3(0.69, 0.47, 1.0);
        vec3 goldHint = vec3(1.0, 0.86, 0.56);

        vec3 baseCol = mix(cyanCol, violetCol, flow);
        vec3 col = baseCol * (rails * 1.45 + sleepers + innerMask * 0.14 * pulse);
        col += goldHint * rails * smoothstep(0.82, 0.99, sin(u * 113.0 - uTime * 3.4) * 0.5 + 0.5) * 0.55;

        // 轨道两侧边缘柔化
        float edgeFade = smoothstep(0.0, 0.12, v) * (1.0 - smoothstep(0.88, 1.0, v));
        float alpha = clamp((rails * 0.92 + sleepers * 0.65 + innerMask * 0.14) * edgeFade * uMix, 0.0, 1.0);
        if (alpha < 0.004) discard;
        gl_FragColor = vec4(col * uMix, alpha);
      }
    `,
  });
}

// A single skin for each transparent car. Intersecting cylinders showed
// through the old roof and left the headlamps suspended next to the nose.
// Keep the existing instance transforms and aWindow material channel.
function starCoach(lead) {
  const xyz=[], light=[], faces=[];
  function plate(vertices, signal=0, reverse=false){
    const start=light.length;
    for(const [x,y,z] of vertices){xyz.push(x,y,z);light.push(signal)}
    for(let i=1;i<vertices.length-1;i++){
      if(reverse) faces.push(start,start+i+1,start+i);
      else faces.push(start,start+i,start+i+1);
    }
  }
  const end = lead ? 1.83 : 5.6;
  const section = (z, w, h, y) => [
    [-0.74 * w, y, z],
    [0.74 * w, y, z],
    [w, y + h * 0.105, z],
    [w, y + h * 0.719, z],
    [0.886 * w, y + h * 0.887, z],
    [0.538 * w, y + h * 0.984, z],
    [0, y + h, z],
    [-0.538 * w, y + h * 0.984, z],
    [-0.886 * w, y + h * 0.887, z],
    [-w, y + h * 0.719, z],
    [-w, y + h * 0.105, z],
  ];
  const rings = [section(-5.6, 1.574, 4.024, 0.309), section(end, 1.574, 4.024, 0.309)];
  if (lead)
    rings.push(
      section(3.69, 1.479, 3.334, 0.326),
      section(5.48, 1.226, 2.054, 0.437),
      section(7.26, 0.813, 1.083, 0.659),
      section(7.8, 0.39, 0.57, 0.91),
    );
  for (let i = 1; i < rings.length; i++) {
    const a = rings[i - 1],
      b = rings[i];
    for (let k = 0; k < a.length; k++) {
      const n = (k + 1) % a.length;
      const canopy = lead && i >= 2 && i <= 3 && k >= 4 && k <= 7;
      const skirt = k === 1 || k === 9;
      plate([a[k], a[n], b[n], b[k]], canopy ? 0.13 : skirt ? 0.35 : 0);
    }
  }
  plate(rings[0], 0.13, true);
  plate(rings.at(-1), lead ? 0.35 : 0.13);
  for (const s of [-1, 1]) {
    const side = (y, z) => [s * 1.586, y, z];
    const count = lead ? 4 : 6;
    for (let i = 0; i < count; i++) {
      const a = -5.09 + i * 1.786,
        b = a + 1.264;
      plate(
        [
          side(1.674, a),
          side(1.562, a + 0.13),
          side(1.562, b - 0.13),
          side(1.674, b),
          side(2.463, b),
          side(2.64, b - 0.18),
          side(2.64, a + 0.18),
          side(2.463, a),
        ],
        1,
        s > 0,
      );
    }
    for (const y of [1.019, 2.861]) {
      plate(
        [side(y, -5.444), side(y, end - 0.086), side(y + 0.049, end - 0.257), side(y + 0.049, -5.444)],
        0.35,
        s > 0,
      );
    }
    if (!lead) continue;
    const skim = (i, k, t) => {
      const a = rings[i][k],
        b = rings[i][k + 1];
      return [s * (a[0] + (b[0] - a[0]) * t + 0.012), a[1] + (b[1] - a[1]) * t + 0.009, a[2]];
    };
    for (let i = 2; i <= 5; i++) {
      plate([skim(i - 1, 2, 0.18), skim(i, 2, 0.18), skim(i, 2, 0.24), skim(i - 1, 2, 0.24)], 0.35, s > 0);
      if (i === 2 || i === 3) {
        plate([skim(i - 1, 3, 0.82), skim(i, 3, 0.82), skim(i, 3, 1), skim(i - 1, 3, 1)], 0.35, s > 0);
      }
    }
    // A swept pair of headlights on the shoulder of the nose, with a
    // thin adjoining azure strip wrapping the end of the windscreen.
    plate([skim(3, 3, 0.26), skim(4, 3, 0.32), skim(4, 3, 0.96), skim(3, 3, 0.51)], 1, s > 0);
    for (const k of [4, 5]) {
      const a = skim(3, k, 0),
        b = skim(3, k, 1);
      plate([a, b, [b[0], b[1] - 0.031, b[2] + 0.106], [a[0], a[1] - 0.031, a[2] + 0.106]], 0.35, s < 0);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  geo.setAttribute('aWindow', new THREE.Float32BufferAttribute(light, 1));
  geo.setIndex(faces);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

function buildStarTrainNoseGeo() {
  return starCoach(true);
}

function buildStarTrainCarriageGeo() {
  return starCoach(false);
}

function createStarTrainMaterial(uniforms) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    uniforms: {
      uTime: uniforms.uTime,
      uMix: uniforms.uMix,
    },
    vertexShader: `
      attribute float aWindow;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      varying float vWindow;
      void main() {
        vWindow = aWindow;
        vec4 mvPos = vec4(position, 1.0);
        vec3 n = normal;
        #ifdef USE_INSTANCING
          mvPos = instanceMatrix * mvPos;
          n = mat3(instanceMatrix) * n;
        #endif
        mvPos = modelViewMatrix * mvPos;
        vViewPos = -mvPos.xyz;
        vNormalView = normalize(normalMatrix * n);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uMix;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      varying float vWindow;

      void main() {
        vec3 N = normalize(vNormalView);
        vec3 V = normalize(vViewPos);
        float fresnel = pow(1.0 - clamp(abs(dot(N, V)), 0.0, 1.0), 2.1);

        // 幽蓝半透明灵体车壳 + 亮青白菲涅尔星光轮廓（全景亦极具辨识度！）
        vec3 shellCore = vec3(0.11, 0.30, 0.66);
        vec3 rimCyan = vec3(0.66, 1.18, 1.35);
        vec3 rimViolet = vec3(0.84, 0.66, 1.18);
        vec3 shellCol = mix(shellCore, mix(rimCyan, rimViolet, 0.32), fresnel * 1.25);

        // 车窗炽暖金日漫列车灯光（HDR > 1.5 触发柔和星光光晕）
        float flicker = 0.95 + 0.05 * sin(uTime * 3.1);
        vec3 winGold = vec3(1.68, 1.30, 0.62) * flicker;
        vec3 skirtCyan = vec3(0.75, 1.28, 1.52);

        vec3 col = shellCol;
        float alpha = mix(0.62, 0.98, fresnel);
        if (vWindow > 0.7) {
          col = winGold;
          alpha = 1.0;
        } else if (vWindow > 0.2) {
          col = mix(shellCol, skirtCyan, 0.75);
          alpha = 0.92;
        } else if (vWindow > 0.08) {
          col = mix(vec3(0.025,0.082,0.24), rimViolet, fresnel * 0.59);
          alpha = 0.94;
        }

        alpha *= uMix;
        if (alpha < 0.005) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

function createWakeRibbonGeometry(segments) {
  const vertCount = (segments + 1) * 2;
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices = new Uint32Array(segments * 6);
  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    uvs[i * 4] = u;
    uvs[i * 4 + 1] = 0;
    uvs[i * 4 + 2] = u;
    uvs[i * 4 + 3] = 1;
    if (i < segments) {
      const idx = i * 6;
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices[idx] = a;
      indices[idx + 1] = c;
      indices[idx + 2] = b;
      indices[idx + 3] = b;
      indices[idx + 4] = c;
      indices[idx + 5] = d;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  return geo;
}

function createWakeRibbonMaterial(uniforms) {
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
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uMix;
      varying vec2 vUv;

      void main() {
        // u=0 为车尾，u=1 为尾焰末端
        float along = 1.0 - vUv.x;
        float across = 1.0 - abs(vUv.y * 2.0 - 1.0);
        float core = pow(max(across, 0.0), 1.65) * pow(max(along, 0.0), 1.35);

        float spark = smoothstep(0.62, 0.98, sin(vUv.x * 58.0 - uTime * 8.2 + sin(vUv.y * 18.0)) * 0.5 + 0.5);
        vec3 cCyan = vec3(0.48, 0.98, 1.15);
        vec3 cGold = vec3(1.35, 1.08, 0.58);
        vec3 cViolet = vec3(0.80, 0.54, 1.10);
        vec3 col = mix(cViolet, mix(cCyan, cGold, 0.38), along) * (1.05 + spark * 0.65) + cGold * spark * along * 0.65;

        float alpha = clamp(core * 0.92 * uMix, 0.0, 1.0);
        if (alpha < 0.004) discard;
        gl_FragColor = vec4(col * uMix, alpha);
      }
    `,
  });
}

export function createSkyStarRailLayer() {
  const group = new THREE.Group();
  group.name = 'SkyStarRailLayer';
  group.visible = false;

  const points = SKY_STAR_RAIL_WAYPOINTS.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
  const curve = new THREE.CatmullRomCurve3(points, true, 'centripetal', 0.5);
  const trackLength = curve.getLength();

  const uniforms = {
    uTime: { value: 0 },
    uMix: { value: 0 },
  };

  // 1) 空中发光星轨带（1 Draw Call）
  const trackGeo = buildTrackRibbonGeometry(curve, RAIL_RIBBON_SEGMENTS, RAIL_HALF_WIDTH);
  const trackMat = createTrackRibbonMaterial(uniforms);
  const railRibbon = new THREE.Mesh(trackGeo, trackMat);
  railRibbon.name = 'SkyStarRail_Ribbon';
  railRibbon.renderOrder = 10;
  railRibbon.frustumCulled = false;
  railRibbon.userData.skipAnimeOutline = true;
  railRibbon.userData.noOutline = true;
  railRibbon.userData.obstacle = false; // collision-allow-passthrough: translucent ethereal otherworld VFX
  group.add(railRibbon);

  // 2) 3 列星轨幽灵列车（等距分布 1/3 环线，车头 3 节 + 车厢 9 节，合计 2 Draw Calls）
  const noseGeo = buildStarTrainNoseGeo();
  noseGeo.scale(1.22, 1.22, 1.18);
  const carGeo = buildStarTrainCarriageGeo();
  carGeo.scale(1.22, 1.22, 1.18);
  const trainMat = createStarTrainMaterial(uniforms);

  const trainNoseInst = new THREE.InstancedMesh(noseGeo, trainMat, TRAIN_COUNT);
  trainNoseInst.name = 'SkyStarRail_TrainNoses';
  trainNoseInst.renderOrder = 11;
  trainNoseInst.frustumCulled = false;
  trainNoseInst.userData.skipAnimeOutline = true;
  trainNoseInst.userData.noOutline = true;
  trainNoseInst.userData.obstacle = false; // collision-allow-passthrough: translucent ethereal otherworld VFX
  group.add(trainNoseInst);

  const trainMesh = new THREE.InstancedMesh(carGeo, trainMat, TRAIN_COUNT * CARRIAGE_COUNT);
  trainMesh.name = 'SkyStarRail_TrainCarriages';
  trainMesh.renderOrder = 11;
  trainMesh.frustumCulled = false;
  trainMesh.userData.skipAnimeOutline = true;
  trainMesh.userData.noOutline = true;
  trainMesh.userData.obstacle = false; // collision-allow-passthrough: translucent ethereal otherworld VFX
  group.add(trainMesh);

  // 3) 3 条弯曲金青星尘尾焰（3 Draw Calls）
  const wakeMat = createWakeRibbonMaterial(uniforms);
  const wakeGeos = Array.from({ length: TRAIN_COUNT }, () => createWakeRibbonGeometry(WAKE_SEGMENTS));
  const wakeMeshes = wakeGeos.map((g, idx) => {
    if (g.attributes?.position) g.attributes.position.setUsage(THREE.DynamicDrawUsage);
    const wakeRibbon = new THREE.Mesh(g, wakeMat);
    wakeRibbon.name = `SkyStarRail_Wake_${idx}`;
    wakeRibbon.renderOrder = 10;
    wakeRibbon.frustumCulled = false;
    wakeRibbon.userData.skipAnimeOutline = true;
    wakeRibbon.userData.noOutline = true;
    wakeRibbon.userData.obstacle = false; // collision-allow-passthrough: translucent ethereal otherworld VFX
    group.add(wakeRibbon);
    return wakeRibbon;
  });

  const trainPhases = Array.from({ length: TRAIN_COUNT }, (_, t) => t / TRAIN_COUNT);
  const _pt = new THREE.Vector3();
  const _tan = new THREE.Vector3();
  const _right = new THREE.Vector3();
  const _up = new THREE.Vector3(0, 1, 0);
  const _lookTarget = new THREE.Vector3();
  const _dummy = new THREE.Object3D();

  const wrapU = (u) => ((u % 1) + 1) % 1;

  // 预采样 256 节点轨道弧长 LUT（O(1) 线性插值替代每帧 105 次 CatmullRomCurve3.getPointAt 二分采样）
  const LUT_SAMPLES = 256;
  const lutPts = new Float32Array(LUT_SAMPLES * 3);
  const lutTans = new Float32Array(LUT_SAMPLES * 3);
  for (let i = 0; i < LUT_SAMPLES; i++) {
    const u = i / LUT_SAMPLES;
    curve.getPointAt(u, _pt);
    curve.getTangentAt(u, _tan).normalize();
    const i3 = i * 3;
    lutPts[i3] = _pt.x;
    lutPts[i3 + 1] = _pt.y;
    lutPts[i3 + 2] = _pt.z;
    lutTans[i3] = _tan.x;
    lutTans[i3 + 1] = _tan.y;
    lutTans[i3 + 2] = _tan.z;
  }

  function sampleCurveLut(u, outPt, outTan) {
    const wu = wrapU(u);
    const f = wu * LUT_SAMPLES;
    const i0 = Math.floor(f) % LUT_SAMPLES;
    const i1 = (i0 + 1) % LUT_SAMPLES;
    const t = f - Math.floor(f);
    const a = i0 * 3;
    const b = i1 * 3;
    outPt.set(
      lutPts[a] + (lutPts[b] - lutPts[a]) * t,
      lutPts[a + 1] + (lutPts[b + 1] - lutPts[a + 1]) * t,
      lutPts[a + 2] + (lutPts[b + 2] - lutPts[a + 2]) * t
    );
    outTan
      .set(
        lutTans[a] + (lutTans[b] - lutTans[a]) * t,
        lutTans[a + 1] + (lutTans[b + 1] - lutTans[a + 1]) * t,
        lutTans[a + 2] + (lutTans[b + 2] - lutTans[a + 2]) * t
      )
      .normalize();
  }

  function placeUnitOnCurve(u, targetInst, idx) {
    sampleCurveLut(u, _pt, _tan);
    _dummy.position.copy(_pt);
    _dummy.position.y += 0.35;
    _lookTarget.copy(_dummy.position).add(_tan);
    _dummy.up.set(0, 1, 0);
    _dummy.lookAt(_lookTarget);
    _dummy.updateMatrix();
    targetInst.setMatrixAt(idx, _dummy.matrix);
  }

  function updateWake(trainIdx, tailU) {
    const geo = wakeGeos[trainIdx];
    const pos = geo.attributes.position;
    const wakeDu = WAKE_LENGTH_M / trackLength;
    for (let i = 0; i <= WAKE_SEGMENTS; i++) {
      const f = i / WAKE_SEGMENTS;
      sampleCurveLut(tailU - f * wakeDu, _pt, _tan);
      _right.crossVectors(_tan, _up);
      if (_right.lengthSq() < 1e-4) _right.set(1, 0, 0);
      else _right.normalize();
      const halfW = (2.35 - f * 1.65) * (1.0 + 0.14 * Math.sin(uniforms.uTime.value * 4.0 + f * 9.0));
      const yOff = 1.65 + Math.sin(f * 6.0 - uniforms.uTime.value * 2.5) * 0.65 * f;
      pos.setXYZ(i * 2, _pt.x - _right.x * halfW, _pt.y + yOff, _pt.z - _right.z * halfW);
      pos.setXYZ(i * 2 + 1, _pt.x + _right.x * halfW, _pt.y + yOff, _pt.z + _right.z * halfW);
    }
    pos.needsUpdate = true;
  }

  function syncTrains() {
    const stepU = CARRIAGE_SPACING_M / trackLength;
    let carIdx = 0;
    for (let t = 0; t < TRAIN_COUNT; t++) {
      const headU = trainPhases[t];
      placeUnitOnCurve(headU, trainNoseInst, t);
      for (let c = 1; c <= CARRIAGE_COUNT; c++) {
        placeUnitOnCurve(headU - c * stepU, trainMesh, carIdx++);
      }
      updateWake(t, headU - (CARRIAGE_COUNT + 0.45) * stepU);
    }
    trainNoseInst.instanceMatrix.needsUpdate = true;
    trainMesh.instanceMatrix.needsUpdate = true;
  }

  syncTrains();

  let currentMix = 0;

  function setMix(mix) {
    currentMix = THREE.MathUtils.clamp(Number.isFinite(Number(mix)) ? Number(mix) : 0, 0, 1);
    uniforms.uMix.value = currentMix;
    group.visible = currentMix > 0.002;
  }

  function setTrainPhase(u) {
    const base = Number.isFinite(Number(u)) ? wrapU(Number(u)) : 0;
    for (let t = 0; t < TRAIN_COUNT; t++) {
      trainPhases[t] = wrapU(base + t / TRAIN_COUNT);
    }
    syncTrains();
  }

  function update(dt = 0.016, elapsed = 0) {
    const safeDt = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), 0.1) : 0.016;
    uniforms.uTime.value = Number.isFinite(elapsed) ? elapsed : uniforms.uTime.value + safeDt;
    if (currentMix <= 0.002) return;
    const du = (TRAIN_SPEED_MPS * safeDt) / trackLength;
    for (let t = 0; t < TRAIN_COUNT; t++) {
      trainPhases[t] = wrapU(trainPhases[t] + du);
    }
    syncTrains();
  }

  function getStats() {
    return {
      mix: currentMix,
      visible: group.visible,
      trackLengthM: Math.round(trackLength),
      trains: TRAIN_COUNT,
      carriagesPerTrain: CARRIAGE_COUNT,
      phases: trainPhases.map((p) => Number(p.toFixed(4))),
      drawCalls: 3 + TRAIN_COUNT,
    };
  }

  function dispose() {
    trackGeo.dispose();
    trackMat.dispose();
    noseGeo.dispose();
    carGeo.dispose();
    trainMat.dispose();
    trainNoseInst.dispose();
    trainMesh.dispose();
    wakeMat.dispose();
    for (let i = 0; i < wakeGeos.length; i++) wakeGeos[i].dispose();
    for (let i = 0; i < wakeMeshes.length; i++) group.remove(wakeMeshes[i]);
    group.remove(railRibbon, trainNoseInst, trainMesh);
  }

  return { group, update, setMix, setTrainPhase, getStats, dispose };
}
