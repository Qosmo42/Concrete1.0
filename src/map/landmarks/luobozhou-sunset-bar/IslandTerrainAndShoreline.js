import { addBench } from '../../RestSpots.js';
import { createLoungers } from './ShoreLounges.js';
import { createBeacon, createLightRig, createSpot, createPanelRoof } from './SignalFixtures.js';
import * as THREE from 'three';
import { createBauhiniaLights } from './BauhiniaLights.js';
import { strip } from './TerraceKit.js';
import { addPierLighting } from './ArrivalLights.js';
import { BOWL, lagoonOutline } from './ClubPlan.js';
import { Relief } from '../../../player/VehicleDetails.js';
import {
  ISLAND_FRAME,
  LUOBOZHOU_PALETTE,
  createLuobozhouBarMaterials,
  createTropicalHedgeBand,
  createInfinityPoolWaterMaterial,
  createStoneFireBowl,
  createBaliWaveRoof,
  createBauhiniaVineGarland,
  createSignBoardMesh,
  boxPart,
  cylPart,
  lathePart,
  torusPart,
  octaPart,
  mergePartsWithColors,
} from './LuobozhouBarKit.js';
import { createLandmarkVesselInstance } from '../../transit/BailiLiujiangFleet.js';
import { createWatercraftModel } from '../../../game/WatercraftSystem.js';
import { mountRealisticTreeGroves } from '../../urban/RealisticFoliageHelper.js';
import { safeDisposeInstance } from '../../../player/ProceduralAssetUtils.js';

/**
 * 萝卜洲地形、林带、接驳码头与入岛轴线。
 * 码头板面用 club.pier，登船口与岛内卡座共用信号灯和折板屋顶。
 * 登船通道、活动舷梯与船体共享原来的岛内坐标，改装饰时保留通行净空。
 */

const SAND_Y = ISLAND_FRAME.RESORT_SAND_Y; // +0.22 (world -1.98)
const WATER_Y = ISLAND_FRAME.WATER_LOCAL_Y; // -2.80 (world -5.00)
const PIER_DECK_Y = ISLAND_FRAME.ZONES.pier.deckY; // -0.50 (world -2.70)
const PIER_APPROACH_Y = 0.28;

// ---------------------------------------------------------------------------
// 通用几何与多边形判定工具
// ---------------------------------------------------------------------------
function seededRand(seed) {
  let s = (Math.floor(seed * 9301) + 49297) % 233280;
  if (s < 0) s += 233280;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

function pointInPoly2D(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0];
    const zi = poly[i][1];
    const xj = poly[j][0];
    const zj = poly[j][1];
    const hit = zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-12) + xi;
    if (hit) inside = !inside;
  }
  return inside;
}

function distToPolyEdge2D(x, z, poly) {
  let minD2 = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const abx = b[0] - a[0];
    const abz = b[1] - a[1];
    const len2 = abx * abx + abz * abz;
    const t = len2 > 1e-8 ? Math.max(0, Math.min(1, ((x - a[0]) * abx + (z - a[1]) * abz) / len2)) : 0;
    const px = a[0] + abx * t;
    const pz = a[1] + abz * t;
    const d2 = (x - px) * (x - px) + (z - pz) * (z - pz);
    if (d2 < minD2) minD2 = d2;
  }
  return Math.sqrt(minD2);
}

function sampleIslandPerimeter(poly, maxSegLen = 5.4) {
  let area2 = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    area2 += a[0] * b[1] - b[0] * a[1];
  }
  const ccw = area2 > 0;
  const samples = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz);
    const steps = Math.max(1, Math.ceil(len / maxSegLen));
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      samples.push({ x: a[0] + dx * t, z: a[1] + dz * t, nx: 0, nz: 0 });
    }
  }
  const N = samples.length;
  for (let i = 0; i < N; i++) {
    const prev = samples[(i - 1 + N) % N];
    const curr = samples[i];
    const next = samples[(i + 1) % N];
    const t1x = curr.x - prev.x;
    const t1z = curr.z - prev.z;
    const t2x = next.x - curr.x;
    const t2z = next.z - curr.z;
    const l1 = Math.hypot(t1x, t1z) || 1;
    const l2 = Math.hypot(t2x, t2z) || 1;
    const sign = ccw ? 1 : -1;
    let nx = (t1z / l1 + t2z / l2) * sign;
    let nz = (-t1x / l1 - t2x / l2) * sign;
    const nl = Math.hypot(nx, nz) || 1;
    nx /= nl;
    nz /= nl;
    if (pointInPoly2D(curr.x + nx * 1.5, curr.z + nz * 1.5, poly)) {
      nx = -nx;
      nz = -nz;
    }
    curr.nx = nx;
    curr.nz = nz;
  }
  return samples;
}

// ---------------------------------------------------------------------------
// 1. 整岛三层日光漂白巴厘岛度假台地（奶油白珊瑚沙 + 纯白洞石广场 + 翠绿草甸 + 蒂芙尼青浅滩）
// ---------------------------------------------------------------------------
function buildShorelineSkirtMesh(perimeter, mats) {
  const N = perimeter.length;
  const ringCount = 6;
  const positions = [];
  const colors = [];
  const indices = [];

  // 日光漂白巴厘奶油白沙滩色带 -> 蒂芙尼松石浅滩（彻底告别土褐暗橙！）
  const cDrySand = new THREE.Color(0xf8f0e0);
  const cMidSand = new THREE.Color(0xf2e4cc);
  const cWetSand = new THREE.Color(0xdecab0);
  const cSubShallow = new THREE.Color(0x5eece4);
  const cSubDeep = new THREE.Color(0x28b2be);

  const cNorthGrass = new THREE.Color(0x63ab58);
  const cNorthRock = new THREE.Color(0xebe4d8);
  const cNorthSlate = new THREE.Color(0xc2bbb0);
  const cSubRock = new THREE.Color(0x469da6);
  const cTmp = new THREE.Color();

  for (let i = 0; i <= N; i++) {
    const sp = perimeter[i % N];
    const inSouthHarbor = sp.z > 104 && sp.x > -26 && sp.x < 28;
    const northFactor = THREE.MathUtils.clamp((-sp.z - 125) / 48, 0, 1);
    const beachWidthScale = inSouthHarbor ? 0.40 : THREE.MathUtils.lerp(1.0, 0.56, northFactor);

    const profile = [
      { d: -1.4, y: SAND_Y, cSand: cDrySand, cNorth: cNorthGrass },
      { d: 0.35 * beachWidthScale, y: 0.08, cSand: cDrySand, cNorth: cNorthRock },
      { d: 2.5 * beachWidthScale, y: -1.25, cSand: cMidSand, cNorth: cNorthRock },
      { d: 4.4 * beachWidthScale, y: -2.42, cSand: cWetSand, cNorth: cNorthSlate },
      { d: 6.2 * beachWidthScale, y: WATER_Y - 0.06, cSand: cSubShallow, cNorth: cSubRock },
      { d: 10.6 * beachWidthScale, y: -3.48, cSand: cSubDeep, cNorth: cSubDeep },
    ];
    const organicWave = Math.sin(sp.z * 0.065 + sp.x * 0.08) * 0.35 * (inSouthHarbor ? 0.2 : 1.0);

    for (let r = 0; r < ringCount; r++) {
      const pr = profile[r];
      const dist = pr.d + (r >= 2 ? organicWave : 0);
      positions.push(sp.x + sp.nx * dist, pr.y, sp.z + sp.nz * dist);
      cTmp.copy(pr.cSand).lerp(pr.cNorth, northFactor);
      colors.push(cTmp.r, cTmp.g, cTmp.b);
    }
  }

  for (let i = 0; i < N; i++) {
    const baseA = i * ringCount;
    const baseB = (i + 1) * ringCount;
    for (let r = 0; r < ringCount - 1; r++) {
      const a = baseA + r;
      const b = baseA + r + 1;
      const c = baseB + r;
      const d = baseB + r + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const normAttr = geo.attributes.normal;
  let nySum = 0;
  for (let i = 0; i < normAttr.count; i++) nySum += normAttr.getY(i);
  if (nySum < 0) {
    for (let i = 0; i < indices.length; i += 3) {
      const tmp = indices[i + 1];
      indices[i + 1] = indices[i + 2];
      indices[i + 2] = tmp;
    }
    geo.setIndex(indices);
    geo.computeVertexNormals();
  }

  const mesh = new THREE.Mesh(geo, mats.club.shore);
  mesh.name = 'IslandShorelineSkirt';
  mesh.receiveShadow = true;
  mesh.userData.walkable = true;
  mesh.userData.obstacle = false; // collision-allow-passthrough: sloping bleached Bali beach apron
  mesh.userData.skipAnimeOutline = true;
  return mesh;
}

function buildSculptedResortTerraces(poly, mats) {
  const group = new THREE.Group();
  group.name = 'IslandThreeTierTerraces';

  // 1) 全岛日光漂白奶油珊瑚白沙底盘（ly = +0.22）
  const shape = new THREE.Shape();
  shape.moveTo(poly[0][0], -poly[0][1]);
  for (let i = 1; i < poly.length; i++) shape.lineTo(poly[i][0], -poly[i][1]);
  shape.closePath();

  const cut = (ring) => {
    const hole = new THREE.Path(ring.map(([x,z]) => new THREE.Vector2(x,-z)));
    hole.closePath();
    shape.holes.push(hole);
  };
  cut(Array.from({ length: 64 }, (_, j) => {
    const a = j * Math.PI / 32;
    return [BOWL.x+BOWL.radius*Math.cos(a), BOWL.z+BOWL.radius*Math.sin(a)];
  }));
  cut(lagoonOutline());
  const sandGeo = new THREE.ShapeGeometry(shape, 1);
  sandGeo.rotateX(-Math.PI * 0.5);
  const posAttr = sandGeo.attributes.position;
  const uvArr = new Float32Array(posAttr.count * 2);
  for (let i = 0; i < posAttr.count; i++) {
    posAttr.setY(i, SAND_Y);
    uvArr[i * 2] = posAttr.getX(i) / 9.2;
    uvArr[i * 2 + 1] = posAttr.getZ(i) / 9.2;
  }
  sandGeo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  sandGeo.computeVertexNormals();

  const sandMesh = new THREE.Mesh(sandGeo, mats.club.bank);
  sandMesh.name = 'ResortCoralSandBase';
  sandMesh.receiveShadow = true;
  sandMesh.userData.walkable = true;
  sandMesh.userData.obstacle = false; // collision-allow-passthrough: walkable bleached Bali coral-sand ground
  sandMesh.userData.skipAnimeOutline = true;
  group.add(sandMesh);

  // 2) 晴白高定巴厘岛洞石建筑广场铺装（严格零自叠、零切入南北篝火圆坛、北端严丝合缝承接悬崖大石阶杜绝沙地透色！）
  const travertinePlazas = [
    { x: -3.0, z: 96.0, w: 24.0, d: 9.0, y: PIER_APPROACH_Y },
    { x: -1.5, z: 4.85, w: 24.0, d: 10.1, y: SAND_Y + 0.042 },
    { x: 0.2, z: -75.6, w: 17.6, d: 49.4, y: SAND_Y + 0.044 },
    { x: 14.5, z: -28.0, w: 4.6, d: 78.0, y: SAND_Y + 0.046 },
    { x: 24.8, z: -12.0, w: 16.0, d: 6.2, y: SAND_Y + 0.054 },
  ];
  const travGroup = new THREE.Group();
  travGroup.name = 'TravertineResortPlazas';
  const plazaMat = mats.club.path;
  for (let i = 0; i < travertinePlazas.length; i++) {
    const p = travertinePlazas[i];
    const g = new THREE.BoxGeometry(p.w, 0.08, p.d);
    const uv = g.attributes.uv;
    for (let u = 0; u < uv.count; u++) {
      uv.setXY(u, uv.getX(u) * (p.w / 4.2), uv.getY(u) * (p.d / 4.2));
    }
    const underClub = i >= 1 && i <= 3;
    const m = new THREE.Mesh(g, underClub ? mats.club.paving : i === 0 ? mats.club.pier : plazaMat);
    if (underClub) g.translate(p.x, p.y - 0.04, p.z);
    else m.position.set(p.x, p.y - 0.04, p.z);
    m.receiveShadow = true;
    m.userData.walkable = true;
    m.userData.obstacle = false; // collision-allow-passthrough: flush sunlit white Bali travertine pavement
    m.userData.skipAnimeOutline = true;
    travGroup.add(m);
  }
  group.add(travGroup);

  // 3) 草坪上表面和压边使用不同的顶点色，便于在同一批次中分别着色。
  const lawnParts = [];
  const curbCol = LUOBOZHOU_PALETTE.whiteMarble || 0xfaf8f5;
  const addLawnPad = (x, z, w, d, col = 0x67b05c, curb = true) => {
    lawnParts.push(boxPart(w, 0.07, d, x, SAND_Y + 0.032, z, col));
    if (curb) {
      lawnParts.push(
        boxPart(w + 0.36, 0.11, 0.20, x, SAND_Y + 0.055, z + d * 0.5 + 0.08, curbCol),
        boxPart(w + 0.36, 0.11, 0.20, x, SAND_Y + 0.055, z - d * 0.5 - 0.08, curbCol),
        boxPart(0.20, 0.11, d - 0.04, x + w * 0.5 + 0.08, SAND_Y + 0.055, z, curbCol),
        boxPart(0.20, 0.11, d - 0.04, x - w * 0.5 - 0.08, SAND_Y + 0.055, z, curbCol)
      );
    }
  };
  addLawnPad(-19.5, 103.5, 11.0, 8.2, 0x6db560);
  addLawnPad(16.5, 102.5, 14.5, 9.0, 0x65ae5a);
  addLawnPad(-28.2, 83.5, 8.2, 14.5, 0x60a856);
  addLawnPad(28.2, 83.5, 9.2, 14.5, 0x6ab35e);
  // 无边泳池东西侧草坪在 lz ∈ [53.5, 63.5] 留空 10m 宽通道直通东西侧大阶梯（零挡道！）
  addLawnPad(-31.8, 48.0, 4.4, 9.5, 0x60a856);
  addLawnPad(-31.8, 69.0, 4.4, 9.5, 0x60a856);
  addLawnPad(31.8, 48.0, 4.8, 9.5, 0x6ab35e);
  addLawnPad(31.8, 69.0, 4.8, 9.5, 0x6ab35e);
  addLawnPad(-28.8, 4.8, 6.0, 9.2, 0x65ae5a);
  addLawnPad(-27.2, -19.2, 6.2, 4.8, 0x6db560);
  addLawnPad(-27.2, -53.2, 6.6, 5.6, 0x62aa57);
  addLawnPad(-21.0, -79.5, 11.5, 9.2, 0x6ab25d);
  addLawnPad(18.5, -86.0, 16.5, 20.0, 0x64ad58);
  addLawnPad(18.5, -106.0, 9.5, 11.0, 0x5fa754);
  addLawnPad(-21.5, -104.0, 9.5, 11.0, 0x66af5b);

  // 北端三叠翠绿热带半岛
  const meadowRing = [
    [-25.5, -154], [-25.2, -176], [-10.2, -318], [0.8, -380], [5.8, -384],
    [10.2, -380], [12.4, -236], [8.8, -176], [10.5, -172], [16.2, -154],
  ];
  const addNorthHillTier = (yBase, yTop, colHex, insetRatio) => {
    let cx = 0;
    let cz = 0;
    for (const p of meadowRing) {
      cx += p[0];
      cz += p[1];
    }
    cx /= meadowRing.length;
    cz /= meadowRing.length;
    const rScaled = meadowRing.map(([x, z]) => [cx + (x - cx) * insetRatio, cz + (z - cz) * insetRatio]);
    const sh = new THREE.Shape();
    sh.moveTo(rScaled[0][0], -rScaled[0][1]);
    for (let i = 1; i < rScaled.length; i++) sh.lineTo(rScaled[i][0], -rScaled[i][1]);
    sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, {
      depth: Math.max(0.14, yTop - yBase),
      bevelEnabled: true,
      bevelThickness: 0.16,
      bevelSize: 0.95,
      bevelSegments: 2,
      curveSegments: 1,
    });
    g.rotateX(-Math.PI * 0.5);
    g.translate(0, yBase, 0);
    lawnParts.push({ geo: g, color: colHex, disposeSource: true });
  };
  addNorthHillTier(SAND_Y - 0.10, SAND_Y + 0.45, 0x6bb45e, 0.96);
  addNorthHillTier(SAND_Y + 0.35, SAND_Y + 0.95, 0x5ea954, 0.72);
  addNorthHillTier(SAND_Y + 0.85, SAND_Y + 1.48, 0x529e4a, 0.44);

  const lawnsMesh = new THREE.Mesh(mergePartsWithColors(lawnParts, 'ResortGardenLawns'), mats.club.gardens);
  lawnsMesh.name = 'ResortGardenLawnsAndNorthHills';
  lawnsMesh.receiveShadow = true;
  lawnsMesh.userData.walkable = true;
  lawnsMesh.userData.obstacle = false; // collision-allow-passthrough: walkable resort garden lawns
  lawnsMesh.userData.skipAnimeOutline = true;
  group.add(lawnsMesh);

  return group;
}

function buildTurquoiseShorelineWaveRing(perimeter) {
  const N = perimeter.length;
  const positions = [];
  const uvs = [];
  const resortMaskArr = [];
  const indices = [];

  let accumS = 0;
  for (let i = 0; i <= N; i++) {
    const sp = perimeter[i % N];
    if (i > 0) {
      const prev = perimeter[(i - 1) % N];
      accumS += Math.hypot(sp.x - prev.x, sp.z - prev.z);
    }
    const inSouthHarbor = sp.z > 104 && sp.x > -26 && sp.x < 28;
    const northFade = 1.0 - THREE.MathUtils.clamp((-sp.z - 140) / 55, 0, 1);
    const wScale = inSouthHarbor ? 0.50 : THREE.MathUtils.lerp(0.55, 1.0, northFade);
    const dInner = 3.0 * wScale;
    const dOuter = 16.5 * wScale + northFade * 3.0;
    const yWave = WATER_Y + 0.048;

    positions.push(
      sp.x + sp.nx * dInner, yWave, sp.z + sp.nz * dInner,
      sp.x + sp.nx * dOuter, yWave, sp.z + sp.nz * dOuter
    );
    uvs.push(accumS * 0.14, 0.0, accumS * 0.14, 1.0);
    resortMaskArr.push(northFade, northFade);
  }
  for (let i = 0; i < N; i++) {
    const a = i * 2;
    indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('aResortMask', new THREE.Float32BufferAttribute(resortMaskArr, 1));
  geo.setIndex(indices);

  const uniforms = { uTime: { value: 0 }, uNightMix: { value: 0 }, uClayMix: { value: 0 } };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute float aResortMask;
      varying vec2 vUv;
      varying float vResortMask;
      void main() {
        vUv = uv;
        vResortMask = aResortMask;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uNightMix;
      uniform float uClayMix;
      varying vec2 vUv;
      varying float vResortMask;

      void main() {
        if (uClayMix > 0.99) discard;
        float dist = vUv.y;
        float along = vUv.x;

        // 澄澈巴厘岛蒂芙尼海蓝浅滩
        vec3 shallowDay = vec3(0.32, 0.94, 0.90);
        vec3 midDay = vec3(0.16, 0.74, 0.80);
        vec3 shallowSunset = vec3(0.96, 0.74, 0.64);
        vec3 midSunset = vec3(0.24, 0.68, 0.76);
        vec3 shallowNight = vec3(0.16, 0.56, 0.66);
        vec3 midNight = vec3(0.08, 0.28, 0.44);

        float sunsetWeight = sin(clamp(uNightMix, 0.0, 1.0) * 3.14159) * 0.66;
        vec3 shallowCol = mix(mix(shallowDay, shallowNight, uNightMix), shallowSunset, sunsetWeight);
        vec3 midCol = mix(mix(midDay, midNight, uNightMix), midSunset, sunsetWeight * 0.60);
        vec3 baseCol = mix(shallowCol, midCol, smoothstep(0.05, 0.72, dist));

        float wobble = sin(along * 2.1 + uTime * 0.8) * 0.05 + sin(along * 4.7 - uTime * 1.15) * 0.025;
        float wavePhase1 = fract(dist * 2.2 - uTime * 0.24 + wobble);
        float foam1 = smoothstep(0.18, 0.06, abs(wavePhase1 - 0.18)) * smoothstep(0.68, 0.08, dist);
        float shoreCrest = smoothstep(0.20, 0.02, dist + wobble * 0.55) * smoothstep(0.0, 0.045, dist);
        float sparkle = pow(max(0.0, sin(along * 9.0 + uTime * 1.8) * cos(dist * 18.0 - uTime * 1.4)), 4.0)
          * smoothstep(0.75, 0.15, dist) * 0.40;

        vec3 foamTint = mix(vec3(1.0, 1.0, 1.0), vec3(0.80, 0.94, 0.98), uNightMix * 0.60);
        foamTint = mix(foamTint, vec3(1.0, 0.94, 0.86), sunsetWeight * 0.65);

        float foamMask = clamp(shoreCrest * 0.90 + foam1 * 0.54 + sparkle, 0.0, 1.0);
        vec3 col = mix(baseCol, foamTint, foamMask);

        float innerFade = smoothstep(0.0, 0.06, dist);
        float outerFade = 1.0 - smoothstep(0.28, 0.98, dist);
        float resortBoost = mix(0.36, 0.86, vResortMask);
        float alpha = (outerFade * resortBoost + foamMask * 0.44 * outerFade) * innerFade * (1.0 - uClayMix);

        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.88));
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'TurquoiseShallowsWaveRing';
  mesh.renderOrder = 3;
  mesh.userData.obstacle = false; // collision-allow-passthrough: translucent water shoreline wave shader
  mesh.userData.skipAnimeOutline = true;
  mesh.userData.skipPlanarReflection = true;
  return { mesh, uniforms, mat };
}

// ---------------------------------------------------------------------------
// 2. 现代高定巴厘岛海滨小品：珍珠白快艇、复古冲浪板、纯白矮灯柱、浅橡木长椅
// ---------------------------------------------------------------------------
function createGhibliRiverCruiser(accentHex, mats) {
  const group = new THREE.Group();
  group.name = 'GhibliSportyRiverCruiser';
  const white = LUOBOZHOU_PALETTE.whiteMarble || 0xfaf8f5;
  const paleOak = LUOBOZHOU_PALETTE.teakLight || 0xeddab8;

  // Stations run from the swim platform to the stem. Both boats keep the
  // original berth and collision box. One continuous skin hides the cockpit
  // underbody and leaves a lower footwell between the seat cushions.
  const dark = 0x193749,
    brass = LUOBOZHOU_PALETTE.brass;
  const skin = new Relief(),
    glazing = new Relief();
  const sections = [
    [-3.62, 1.086, 0.876],
    [-2.763, 1.188, 0.982],
    [-0.13, 1.209, 1.048],
    [0.72, 1.184, 1.066],
    [2.04, 1.016, 1.144],
    [3.12, 0.721, 1.22],
    [4.05, 0.284, 1.29],
    [4.47, 0.031, 1.341],
  ];
  const at = (i, s, f, h) => {
    const [z, w, y] = sections[i];
    const rake = Math.max(0, z - 2.2) * Math.max(0, -h) * 0.45;
    return [w * s * f, y + h - rake * 0.23, z - rake];
  };
  for (const side of [-1, 1]) {
    const p = (x, y, z) => [side * x, y, z];
    for (let i = 1; i < sections.length; i++) {
      const strip = (w1, h1, w2, h2, col, axis, shade = 1) =>
        skin.face(
          [at(i - 1, side, w1, h1), at(i, side, w1, h1), at(i, side, w2, h2), at(i - 1, side, w2, h2)],
          col,
          axis,
          [shade, shade, 1, 1],
        );
      strip(0.854, -1.046, 0.97, -0.546, 0x195166, side, 0.33);
      strip(0.97, -0.546, 1, -0.161, accentHex, side, 0.51);
      strip(1, -0.161, 1, -0.119, white, side);
      strip(1, -0.119, 1, -0.076, dark, side);
      strip(1, -0.076, 0.982, 0, white, side);
      strip(0.982, 0, 0.858, 0, white, 2);
      if (i > 3) {
        strip(0.858, 0, 0, 0, 0xc78c54, 2, 0.79);
        for (const f of [0.148, 0.29, 0.435, 0.58, 0.725]) strip(f, 0.006, f + 0.014, 0.006, 0x7b4d36, 2);
        strip(0.02, 0.008, 0, 0.008, brass, 2);
      } else {
        strip(0.858, 0, 0.829, -0.59, 0xa78061, -side, 0.67);
        strip(0.829, -0.59, 0, -0.59, paleOak, 2);
      }
    }
    skin.face(
      [at(7, side, 0.854, -1.046), at(7, side, 1, -0.119), at(7, side, 0, 0), at(7, side, 0, -1.046)],
      accentHex,
      3,
    );
    skin.face(
      [p(0, -0.174, -3.62), p(0.928, -0.174, -3.62), p(1.083, 0.871, -3.62), p(0, 0.871, -3.62)],
      accentHex,
      -3,
      [0.3, 0.3, 1, 1],
    );
    skin.strip([p(0.13, 0.285, -3.906), p(0.952, 0.285, -3.906)], [0, 0, 0.041], brass, 2);
    // Cambered windscreen and the short side returns share one pane mesh.
    const a = p(0.009, 1.065, 0.704),
      b = p(1.042, 1.069, 0.537),
      c = p(0.936, 1.578, 0.228),
      d = p(0.009, 1.618, 0.343);
    const e = p(1.056, 1.039, -0.755),
      f = p(0.995, 1.186, -0.72);
    glazing.face([a, b, c, d], white, 3);
    glazing.face([b, e, f, c], white, side);
    skin.strip([d, c], [0, 0.038, 0], dark, 3);
    skin.strip([c, f], [0, 0.038, 0], dark, side);
    skin.strip([b, c], [side * 0.046, 0, 0], dark, 3);
    skin.strip([e, f], [0, 0, 0.039], brass, side);
    skin.strip([a, d], [side * 0.024, 0, 0], dark, 3);
    skin.strip([p(0.088, 1.097, 0.696), p(0.506, 1.338, 0.468)], [0, 0.019, 0], 0x384958, 3);
    for (const z of [-1.55, -1.31, -1.07, -0.83]) {
      skin.strip([p(0.636, 0.774, z), p(0.93, 0.774, z)], [0, 0, 0.024], 0xc49f73, 2);
    }
    for (let i = 0; i < 6; i++) {
      const x = 0.268 + i * 0.124;
      skin.strip([p(x, 1.105, -3.405), p(x, 1.105, -2.713)], [side * 0.014, 0, 0], 0xc7b8ac, 2);
    }
    skin.strip(
      [p(0.926, 1.092, 0.843), p(0.819, 1.156, 1.919), p(0.46, 1.251, 3.204)],
      [side * 0.023, 0.015, 0],
      brass,
      2,
    );
  }
  skin.turn(
    -3,
    0.414,
    1.013,
    -0.165,
    [
      [0.148, 0, dark],
      [0.119, 0.018, brass],
      [0.106, 0.02, 0x122a38],
      [0, 0.021, 0x539ca8],
    ],
    10,
  );
  skin.bezel(0, 0.589, -3.629, 0.9, 0.192, 0.045, dark, -1);
  skin.bezel(0, 0.59, -3.637, 0.823, 0.081, 0.027, brass, -1);
  const hullParts = [
    { geo: skin.geometry(), disposeSource: true },
    boxPart(2.12, 0.124, 0.41, 0, 0.207, -3.764, paleOak),
    boxPart(2.07, 0.204, 0.952, 0, 0.887, -3.073, 0x855b40),
    boxPart(1.994, 0.132, 0.898, 0, 1.032, -3.04, white),
    boxPart(1.78, 0.175, 0.656, 0, 0.674, -2.057, white),
    boxPart(1.796, 0.452, 0.157, 0, 0.88, -2.372, white, [-0.16, 0, 0]),
    boxPart(0.41, 0.299, 1.081, -0.8, 0.621, -1.178, white),
    boxPart(0.41, 0.299, 1.081, 0.8, 0.621, -1.178, white),
    boxPart(1.954, 0.626, 0.866, 0, 0.781, 0.269, 0x905331),
    boxPart(1.972, 0.036, 0.861, 0, 1.111, 0.269, dark),
    cylPart(0.034, 0.051, 0.226, 6, 0.417, 1.026, -0.231, dark, [Math.PI * 0.5 + 0.42, 0, 0]),
    torusPart(0.161, 0.027, 4, 10, 0.417, 1.072, -0.295, dark, [0.42, 0, 0]),
  ];
  const bodyMesh = new THREE.Mesh(mergePartsWithColors(hullParts, 'GhibliCruiserBody'), mats.toonVertexSolid);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  bodyMesh.userData.obstacle = true;
  group.add(bodyMesh);

  const windFront = new THREE.Mesh(glazing.geometry(), mats.glassClear);
  windFront.renderOrder = 3;
  windFront.userData.obstacle = false; // collision-allow-passthrough: transparent cruiser windshield
  windFront.userData.skipAnimeOutline = true;
  group.add(windFront);
  const navGlow = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.04, 0.08), mats.turquoiseGlow);
  navGlow.position.set(0, 0.82, -3.62);
  navGlow.userData.obstacle = false; // collision-allow-passthrough: cruiser stern accent strip
  navGlow.userData.skipAnimeOutline = true;
  group.add(navGlow);

  return group;
}

function createSurfboardMesh(colorPrimary, colorStripe, mats, height = 2.25) {
  const shape = new THREE.Shape();
  const hw = 0.28;
  shape.moveTo(0, -height * 0.5);
  shape.bezierCurveTo(hw * 0.72, -height * 0.44, hw, -height * 0.12, hw * 0.92, height * 0.16);
  shape.bezierCurveTo(hw * 0.78, height * 0.38, hw * 0.26, height * 0.48, 0, height * 0.5);
  shape.bezierCurveTo(-hw * 0.26, height * 0.48, -hw * 0.78, height * 0.38, -hw * 0.92, height * 0.16);
  shape.bezierCurveTo(-hw, -height * 0.12, -hw * 0.72, -height * 0.44, 0, -height * 0.5);

  const boardGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.052,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.016,
    bevelSegments: 2,
    curveSegments: 10,
  });
  boardGeo.center();

  const parts = [
    { geo: boardGeo, color: colorPrimary, disposeSource: true },
    boxPart(0.11, height * 0.86, 0.095, 0, 0, 0, colorStripe),
    boxPart(0.032, height * 0.82, 0.098, 0.095, 0, 0, LUOBOZHOU_PALETTE.linen),
    boxPart(0.032, height * 0.82, 0.098, -0.095, 0, 0, LUOBOZHOU_PALETTE.linen),
    boxPart(0.024, 0.22, 0.14, 0, -height * 0.32, -0.08, LUOBOZHOU_PALETTE.bambooHoney || LUOBOZHOU_PALETTE.teak, [0.32, 0, 0]),
  ];
  const mesh = new THREE.Mesh(mergePartsWithColors(parts, 'VintageSurfboard'), mats.toonVertexBright);
  mesh.castShadow = true;
  mesh.userData.obstacle = false; // collision-allow-passthrough: decorative coastal surfboard
  return mesh;
}

function createPathBollardLamp(mats) {
  const group = new THREE.Group();
  group.name = 'PathBollardLamp';
  const white = LUOBOZHOU_PALETTE.whiteMarble || 0xfaf8f5;
  const parts = [
    cylPart(0.11, 0.13, 0.12, 8, 0, 0.06, 0, white),
    cylPart(0.068, 0.082, 0.62, 8, 0, 0.42, 0, LUOBOZHOU_PALETTE.teakLight || 0xeddab8),
    cylPart(0.095, 0.095, 0.04, 8, 0, 0.74, 0, LUOBOZHOU_PALETTE.brass),
    cylPart(0.12, 0.12, 0.05, 8, 0, 0.96, 0, white),
  ];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    parts.push(cylPart(0.008, 0.008, 0.22, 5, Math.cos(a) * 0.072, 0.85, Math.sin(a) * 0.072, LUOBOZHOU_PALETTE.brass));
  }
  const body = new THREE.Mesh(mergePartsWithColors(parts, 'BollardLampBody'), mats.toonVertexSolid);
  body.userData.obstacle = true;
  body.userData.isThinBarrier = true;
  group.add(body);

  const core = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.054, 0.19, 8), mats.lanternCore);
  core.position.y = 0.85;
  core.userData.obstacle = false; // collision-allow-passthrough: bollard lamp warm core
  core.userData.skipAnimeOutline = true;
  group.add(core);

  const halo = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.72), mats.warmGlowHalo);
  halo.position.y = 0.86;
  halo.userData.obstacle = false; // collision-allow-passthrough: bollard lamp warm halo
  halo.userData.skipAnimeOutline = true;
  halo.userData.skipPlanarReflection = true;
  group.add(halo);
  const halo2 = halo.clone();
  halo2.rotation.y = Math.PI * 0.5;
  group.add(halo2);
  return group;
}

function createRiversideBench(mats) {
  const frame = 0x30415d;
  const slat = 0x60799a;
  const parts = [
    boxPart(0.24, 0.4, 0.48, -0.78, 0.2, 0, frame),
    boxPart(0.24, 0.4, 0.48, 0.78, 0.2, 0, frame),
    boxPart(2.15, 0.075, 0.16, 0, 0.44, -0.17, slat),
    boxPart(2.18, 0.075, 0.16, 0, 0.44, 0.0, slat),
    boxPart(2.14, 0.075, 0.16, 0, 0.44, 0.17, slat),
    boxPart(0.07, 0.46, 0.07, -0.76, 0.64, -0.24, frame, [-0.18, 0, 0]),
    boxPart(0.07, 0.46, 0.07, 0.76, 0.64, -0.24, frame, [-0.18, 0, 0]),
    boxPart(2.1, 0.12, 0.055, 0, 0.76, -0.28, slat, [-0.18, 0, 0]),
    boxPart(1.88, 0.09, 0.44, 0, 0.52, 0.01, 0x949abf),
    boxPart(0.32, 0.24, 0.14, -0.62, 0.66, -0.14, 0x319db8),
    boxPart(0.32, 0.24, 0.14, 0.62, 0.66, -0.14, 0xc54a88),
  ];
  const mesh = new THREE.Mesh(mergePartsWithColors(parts, 'RiversideBench'), mats.club.metal);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.userData.obstacle = true;
  mesh.userData.isThinBarrier = true;
  return mesh;
}

function createDirectionalSignpost(mats) {
  const group = new THREE.Group();
  group.name = 'ResortDirectionalSignpost';
  const white = LUOBOZHOU_PALETTE.whiteMarble || 0xfaf8f5;
  const postParts = [
    cylPart(0.24, 0.28, 0.28, 8, 0, 0.14, 0, white),
    cylPart(0.095, 0.115, 2.85, 8, 0, 1.56, 0, white),
    octaPart(0.14, 0, 3.04, 0, LUOBOZHOU_PALETTE.brass),
  ];
  const postMesh = new THREE.Mesh(mergePartsWithColors(postParts, 'SignpostPole'), mats.toonVertexSolid);
  postMesh.userData.obstacle = true;
  postMesh.userData.isThinBarrier = true;
  group.add(postMesh);

  const blades = [
    [2.80,0.06,'无边泳池','落日主吧','mint'],
    [2.32,-1.36,'江上水屋','水屋栈桥','sky'],
    [1.84,1.46,'紫荆舞台','环廊看台','rose'],
    [1.36,0.28,'北岬灯塔','江畔秋千','mint'],
  ];
  for (const [y,yaw,title,subtitle,tint] of blades) {
    const blade=createSignBoardMesh({width:1.53,height:.276,thickness:.08,
      signConfig:{style:'river_'+tint,title,subtitle}},mats);
    blade.position.set(.72*Math.cos(yaw),y,-.72*Math.sin(yaw));
    blade.rotation.y=yaw;
    group.add(blade);
  }
  return group;
}

// ---------------------------------------------------------------------------
// 2B. 萝卜洲 VIP 游艇返程电子时刻表牌（动态 Canvas 2D + 纯白洞石香槟金高定立柱，0 Emoji）
// ---------------------------------------------------------------------------
function createIslandDepartureBoardTotem(mats) {
  const group = new THREE.Group();
  group.name = 'IslandReturnDepartureBoard';

  const white = LUOBOZHOU_PALETTE.whiteMarble || 0xfaf8f5;
  const ivory = LUOBOZHOU_PALETTE.stoneLight || 0xf7f4ee;
  const honeyBamboo = LUOBOZHOU_PALETTE.bambooHoney || 0xd9b882;
  const brass = LUOBOZHOU_PALETTE.brass || 0xe4bc6a;

  const boardW = 2.68;
  const boardH = 1.50;
  const boardCenterY = 1.64;

  // 1) 纯白洞石阶梯底座 + 双侧拉丝黄铜立柱 + 顶部 Alila 浅蜜金格栅遮阳挑檐
  const frameParts = [
    boxPart(boardW + 0.62, 0.24, 0.72, 0, 0.12, 0, white),
    boxPart(boardW + 0.42, 0.16, 0.54, 0, 0.32, 0, ivory),
    boxPart(0.18, 2.28, 0.26, -(boardW * 0.5 + 0.14), 1.46, 0, white),
    boxPart(0.18, 2.28, 0.26, boardW * 0.5 + 0.14, 1.46, 0, white),
    boxPart(0.05, 2.12, 0.30, -(boardW * 0.5 + 0.04), 1.46, 0, brass),
    boxPart(0.05, 2.12, 0.30, boardW * 0.5 + 0.04, 1.46, 0, brass),
    // 主屏幕背板与四周香槟金收口框
    boxPart(boardW + 0.16, boardH + 0.16, 0.16, 0, boardCenterY, 0, white),
    boxPart(boardW + 0.22, 0.06, 0.22, 0, boardCenterY + boardH * 0.5 + 0.08, 0, brass),
    boxPart(boardW + 0.22, 0.06, 0.22, 0, boardCenterY - boardH * 0.5 - 0.08, 0, brass),
    // 顶部极简现代白色挑檐 + 7 根浅蜜金橡木格栅条
    boxPart(boardW + 0.76, 0.14, 0.86, 0, 2.64, 0.06, white),
    boxPart(boardW + 0.78, 0.04, 0.88, 0, 2.73, 0.06, brass),
    ...Array.from({ length: 7 }, (_, k) =>
      boxPart(0.09, 0.06, 0.74, -1.26 + k * 0.42, 2.55, 0.06, honeyBamboo)
    ),
  ];
  const frameMesh = new THREE.Mesh(mergePartsWithColors(frameParts, 'IslandDepartureBoardFrame'), mats.toonVertexSolid);
  frameMesh.castShadow = true;
  frameMesh.receiveShadow = true;
  frameMesh.userData.obstacle = true;
  frameMesh.userData.isThinBarrier = true;
  group.add(frameMesh);

  // 2) 动态高分辨率 Canvas 2D 时刻表屏幕（单材质不合批，实时 1s 更新零闪烁！）
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 576;
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;

  const screenMat = new THREE.MeshBasicMaterial({ map: tex, color: 0xffffff });
  screenMat.userData.skipAnimeOutline = true;

  const frontScreen = new THREE.Mesh(new THREE.PlaneGeometry(boardW, boardH), screenMat);
  frontScreen.name = 'IslandDepartureBoardScreenFront';
  frontScreen.position.set(0, boardCenterY, 0.092);
  frontScreen.userData.obstacle = false; // collision-allow-passthrough: departure board screen surface
  frontScreen.userData.skipAnimeOutline = true;
  group.add(frontScreen);

  const backScreen = new THREE.Mesh(new THREE.PlaneGeometry(boardW, boardH), screenMat);
  backScreen.name = 'IslandDepartureBoardScreenBack';
  backScreen.position.set(0, boardCenterY, -0.092);
  backScreen.rotation.y = Math.PI;
  backScreen.userData.obstacle = false; // collision-allow-passthrough: departure board rear screen surface
  backScreen.userData.skipAnimeOutline = true;
  group.add(backScreen);

  const glowBar = new THREE.Mesh(new THREE.BoxGeometry(boardW + 0.10, 0.04, 0.06), mats.turquoiseGlow);
  glowBar.position.set(0, 2.52, 0.36);
  glowBar.userData.obstacle = false; // collision-allow-passthrough: departure board top LED wash strip
  glowBar.userData.skipAnimeOutline = true;
  group.add(glowBar);

  let lastDrawKey = '';

  function drawBoard(info = {}) {
    if (!ctx) return;
    const vesselName = String(info.vesselName || '落日星海号');
    const statusText = String(info.statusText || '即将靠岸 · APPROACHING');
    const countdownText = String(info.countdownText || '00:20');
    const destText = String(info.destText || '返程前往 市区滨江 VIP 水上航站楼');
    const nextBoatText = String(info.nextBoatText || '下一班：紫荆星海号 · 轮班往返');
    const passengerCount = Number.isFinite(info.passengerCount) ? info.passengerCount : 0;
    const isDocked =
      info.isDocked !== undefined
        ? Boolean(info.isDocked)
        : /登船|靠岸|BOARDING|DOCKED/i.test(statusText);

    const drawKey = `${vesselName}|${statusText}|${countdownText}|${destText}|${nextBoatText}|${passengerCount}|${isDocked ? 1 : 0}`;
    if (drawKey === lastDrawKey) return;
    lastDrawKey = drawKey;

    ctx.fillStyle = '#f4f6f9';
    ctx.fillRect(0, 0, 1024, 576);

    ctx.fillStyle = '#14181f';
    ctx.fillRect(0, 0, 1024, 104);
    ctx.fillStyle = '#38d2cf';
    ctx.fillRect(0, 96, 1024, 8);

    ctx.strokeStyle = '#ccf73a';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(42, 58);
    ctx.quadraticCurveTo(60, 34, 78, 58);
    ctx.quadraticCurveTo(96, 82, 114, 58);
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 34px "PingFang SC", "Noto Sans SC", sans-serif';
    ctx.fillText('萝卜洲 VIP 游艇返程时刻表', 136, 40);
    ctx.fillStyle = '#9be7e5';
    ctx.font = '700 18px "Helvetica Neue", Arial, sans-serif';
    ctx.fillText('萝卜洲 · 柳江夜场    /    RETURN SHUTTLE', 136, 74);

    ctx.fillStyle = '#e4bc6a';
    ctx.fillRect(808, 26, 184, 48);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#14181f';
    ctx.font = '900 22px "PingFang SC", "Noto Sans SC", sans-serif';
    ctx.fillText('VIP 免费接驳', 900, 50);

    ctx.fillStyle = '#14181f';
    ctx.fillRect(42, 134, 948, 304);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(34, 126, 948, 304);
    ctx.strokeStyle = '#14181f';
    ctx.lineWidth = 5;
    ctx.strokeRect(34, 126, 948, 304);

    ctx.fillStyle = isDocked ? '#ccf73a' : '#f59e0b';
    ctx.fillRect(62, 154, 340, 54);
    ctx.strokeStyle = '#14181f';
    ctx.lineWidth = 4;
    ctx.strokeRect(62, 154, 340, 54);
    ctx.fillStyle = '#14181f';
    ctx.textAlign = 'center';
    ctx.font = '900 26px "PingFang SC", "Noto Sans SC", sans-serif';
    ctx.fillText(statusText, 232, 182);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#14181f';
    ctx.font = '900 62px "PingFang SC", "Noto Sans SC", sans-serif';
    ctx.fillText(vesselName, 62, 272);

    ctx.fillStyle = '#1b5a64';
    ctx.font = '800 28px "PingFang SC", "Noto Sans SC", sans-serif';
    ctx.fillText(destText, 62, 344);

    ctx.fillStyle = '#5c6674';
    ctx.font = '700 22px "PingFang SC", "Noto Sans SC", sans-serif';
    ctx.fillText(
      passengerCount > 0 ? `${nextBoatText}  |  当前登船 ${passengerCount} 人` : nextBoatText,
      62,
      394
    );

    ctx.fillStyle = '#14181f';
    ctx.fillRect(674, 154, 280, 246);
    ctx.fillStyle = isDocked ? '#ccf73a' : '#38d2cf';
    ctx.textAlign = 'center';
    ctx.font = '800 22px "PingFang SC", "Noto Sans SC", sans-serif';
    ctx.fillText(isDocked ? '启航倒计时' : '预计靠岸', 814, 198);

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 78px "Helvetica Neue", "Arial", monospace';
    ctx.fillText(countdownText, 814, 294);

    ctx.fillStyle = '#a9b4c4';
    ctx.font = '700 20px "PingFang SC", "Noto Sans SC", sans-serif';
    ctx.fillText('西泊位 · BERTH W1', 814, 366);

    ctx.fillStyle = '#14181f';
    ctx.fillRect(34, 458, 948, 86);
    ctx.fillStyle = isDocked ? '#ccf73a' : '#ffffff';
    ctx.textAlign = 'center';
    ctx.font = '900 30px "PingFang SC", "Noto Sans SC", sans-serif';
    ctx.fillText(
      isDocked
        ? '游艇已靠泊 · 请移步纯白登船廊桥按 [F] 登船启航'
        : '游艇正全速驶向萝卜洲西码头 · 请在纯白格栅候船亭稍候',
      508,
      502
    );

    tex.needsUpdate = true;
  }

  drawBoard();

  return {
    group,
    updateBoard: drawBoard,
    dispose: () => {
      tex.dispose();
      screenMat.dispose();
    },
  };
}

// ---------------------------------------------------------------------------
// 3. 浅蜜金超艇港湾 + 萝卜洲西侧 VIP 接驳游艇专泊码头 + 10m 现代巴厘白石叠水与竹浪飘带迎宾门楼 + 双蒂芙尼青荷花镜面水景大道
// ---------------------------------------------------------------------------
function buildBillionaireMarinaAndGatehouse(
  mats,
  materialLib,
  walkableRects,
  walkableRamps,
  obstacleBoxes,
  animatedVessels,
  animatedFireBowls,
  animatedPoolMats,
  animatedFountains
) {
  const group = new THREE.Group();
  group.name = 'Zone1_BillionaireMarinaAndLotusBoulevard';

  const white = LUOBOZHOU_PALETTE.whiteMarble || 0xfaf8f5;
  const ivory = LUOBOZHOU_PALETTE.stoneLight || 0xf7f4ee;
  const paleOak = LUOBOZHOU_PALETTE.teakLight || 0xeddab8;
  const honeyBamboo = LUOBOZHOU_PALETTE.bambooHoney || 0xd9b882;

  // (A) 登船平台沿用传送点 (-4, -0.50, +124) 和原通行面。
  const mainPierW = 7.0;
  const mainPierDeck = new THREE.Mesh(new THREE.BoxGeometry(mainPierW, 0.22, 19.0), mats.club.pier);
  mainPierDeck.name = 'ArrivalPierMainDeck';
  mainPierDeck.position.set(-4.0, PIER_DECK_Y - 0.11, 132.5);
  mainPierDeck.receiveShadow = true;
  mainPierDeck.userData.walkable = true;
  mainPierDeck.userData.obstacle = false; // collision-allow-passthrough: walkable arrival pier deck
  group.add(mainPierDeck);

  walkableRects.push({
    id: 'lbz_pier_main',
    lx: -4.0,
    lz: 132.5,
    halfW: 3.5,
    halfL: 9.5,
    yaw: 0,
    y: PIER_DECK_Y,
    surfaceType: 'wood_pier',
    clampEdges: false,
  });

  const ramp = strip(
    [[-7.5, 118], [-7.5, 123]], [[-0.5, 118], [-0.5, 123]],
    [PIER_APPROACH_Y, PIER_DECK_Y], 0.2, paleOak
  );
  const rampDeck = new THREE.Mesh(ramp.geo, mats.club.pier);
  rampDeck.receiveShadow = true;
  rampDeck.userData.walkable = true;
  rampDeck.userData.obstacle = false; // collision-allow-passthrough: walkable arrival pier ramp
  group.add(rampDeck);

  walkableRamps.push({
    id: 'lbz_pier_ramp',
    lx: -4.0,
    lz: 120.5,
    halfW: 3.5,
    halfL: 2.55,
    yaw: 0,
    yStart: PIER_APPROACH_Y,
    yEnd: PIER_DECK_Y,
    surfaceType: 'wood_pier',
    axis: 'z',
  });

  // Stop at the plaza's south edge (96 + 9 / 2), aligned to the same elevation.
  const approachDeck = new THREE.Mesh(new THREE.BoxGeometry(mainPierW, 0.20, 17.5), mats.club.pier);
  approachDeck.position.set(-4.0, PIER_APPROACH_Y - 0.10, 109.25);
  approachDeck.receiveShadow = true;
  approachDeck.userData.walkable = true;
  approachDeck.userData.obstacle = false; // collision-allow-passthrough: walkable pier approach boardwalk
  group.add(approachDeck);

  walkableRects.push({
    id: 'lbz_pier_approach',
    lx: -4.0,
    lz: 109.25,
    halfW: 3.5,
    halfL: 8.75,
    yaw: 0,
    y: PIER_APPROACH_Y,
    surfaceType: 'wood_pier',
    clampEdges: false,
  });

  const ferryFinger = new THREE.Mesh(new THREE.BoxGeometry(6.7, 0.22, 16.0), mats.club.pier);
  ferryFinger.name = 'ShuttleReceptionPierDeck';
  ferryFinger.position.set(-10.85, PIER_DECK_Y - 0.11, 132.0);
  ferryFinger.receiveShadow = true;
  ferryFinger.userData.walkable = true;
  ferryFinger.userData.obstacle = false; // collision-allow-passthrough: walkable VIP shuttle yacht reception pier
  group.add(ferryFinger);

  const eastMarinaDeck = new THREE.Mesh(new THREE.BoxGeometry(18.0, 0.20, 3.0), mats.club.pier);
  eastMarinaDeck.position.set(8.5, PIER_DECK_Y - 0.10, 137.5);
  eastMarinaDeck.receiveShadow = true;
  eastMarinaDeck.userData.walkable = true;
  eastMarinaDeck.userData.obstacle = false; // collision-allow-passthrough: walkable superyacht marina promenade
  group.add(eastMarinaDeck);

  const finger1 = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.20, 2.2), mats.club.pier);
  finger1.position.set(1.4, PIER_DECK_Y - 0.10, 123.8);
  finger1.receiveShadow = true;
  finger1.userData.walkable = true;
  finger1.userData.obstacle = false; // collision-allow-passthrough: yacht mooring finger 1
  group.add(finger1);

  const finger2 = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.20, 7.9), mats.club.pier);
  finger2.position.set(15.2, PIER_DECK_Y - 0.10, 132.05);
  finger2.receiveShadow = true;
  finger2.userData.walkable = true;
  finger2.userData.obstacle = false; // collision-allow-passthrough: yacht mooring finger 2
  group.add(finger2);

  for (const deck of ISLAND_FRAME.ZONES.pier.branches) {
    walkableRects.push({ ...deck, yaw: 0, y: PIER_DECK_Y, surfaceType: 'wood_pier', clampEdges: false });
  }

  // 桩顶埋在甲板下方 0.18 m，西泊位另设海事护舷。
  const underParts = [];
  for (let pz = 101; pz <= 141.5; pz += 4.0) {
    const deckY = pz <= 118 ? PIER_APPROACH_Y : pz >= 123 ? PIER_DECK_Y : THREE.MathUtils.lerp(PIER_APPROACH_Y, PIER_DECK_Y, (pz - 118) / 5);
    const pilH = deckY - 0.18 - (-4.5);
    for (const px of [-7.35, -4.0, -0.65]) {
      underParts.push(cylPart(0.19, 0.22, pilH, 8, px, -4.5 + pilH * 0.5, pz, LUOBOZHOU_PALETTE.cedarDeep));
    }
    underParts.push(boxPart(7.25, 0.22, 0.24, -4.0, deckY - 0.28, pz, white));
  }
  for (const [px, pz] of [
    [-13.65, 124.8], [-13.65, 128.4], [-13.65, 132.0], [-13.65, 135.6], [-13.65, 139.2],
    [-10.85, 124.8], [-10.85, 128.4], [-10.85, 132.0], [-10.85, 135.6], [-10.85, 139.2],
    [3.1, 123.0], [3.1, 124.6],
    [3.5, 136.2], [3.5, 138.8], [9.5, 136.2], [9.5, 138.8], [16.8, 136.2], [16.8, 138.8],
    [14.2, 128.5], [16.2, 128.5], [14.2, 133.0], [16.2, 133.0],
  ]) {
    const h = PIER_DECK_Y - 0.18 - (-4.5);
    underParts.push(cylPart(0.18, 0.21, h, 8, px, -4.5 + h * 0.5, pz, LUOBOZHOU_PALETTE.cedarDeep));
  }
  // 西侧 VIP 接驳专泊码头底部白石承台横梁 + 6 组白黑双色重型船用缓冲橡胶护舷（沿 lx = -14.28）
  for (const rz of [124.8, 128.4, 132.0, 135.6, 139.2]) {
    underParts.push(boxPart(6.5, 0.22, 0.24, -10.85, PIER_DECK_Y - 0.28, rz, white));
  }
  underParts.push(
    boxPart(0.18, 0.26, 16.05, -14.12, PIER_DECK_Y - 0.11, 132.0, white),
    boxPart(6.72, 0.26, 0.18, -10.85, PIER_DECK_Y - 0.11, 124.06, white),
    boxPart(6.72, 0.26, 0.18, -10.85, PIER_DECK_Y - 0.11, 139.94, white)
  );
  for (const fz of [125.4, 127.8, 130.0, 134.0, 136.2, 138.6]) {
    underParts.push(
      cylPart(0.15, 0.15, 0.92, 8, -14.28, PIER_DECK_Y - 0.44, fz, 0x262d36),
      torusPart(0.155, 0.032, 6, 10, -14.28, PIER_DECK_Y - 0.16, fz, white, [Math.PI * 0.5, 0, 0]),
      torusPart(0.155, 0.032, 6, 10, -14.28, PIER_DECK_Y - 0.70, fz, white, [Math.PI * 0.5, 0, 0]),
      boxPart(0.12, 0.12, 0.34, -13.92, PIER_DECK_Y + 0.08, fz, LUOBOZHOU_PALETTE.brass)
    );
  }
  for (const [rx, ry, rz] of [
    [-13.45, PIER_DECK_Y + 0.04, 125.6], [-13.45, PIER_DECK_Y + 0.04, 138.4],
    [2.4, PIER_DECK_Y + 0.04, 123.8], [15.2, PIER_DECK_Y + 0.04, 129.0], [-1.1, PIER_DECK_Y + 0.04, 140.8],
  ]) {
    underParts.push(
      torusPart(0.28, 0.055, 6, 12, rx, ry, rz, ivory, [Math.PI * 0.5, 0, 0]),
      torusPart(0.18, 0.05, 6, 10, rx, ry + 0.05, rz, paleOak, [Math.PI * 0.5, 0, 0])
    );
  }
  const underMesh = new THREE.Mesh(mergePartsWithColors(underParts, 'MarinaSubstructure'), mats.toonVertexSolid);
  underMesh.userData.obstacle = false; // collision-allow-passthrough: below-deck marina pilings and fenders
  group.add(underMesh);

  // 西泊位蒂芙尼青发光停泊引导灯带（夜间一眼辨识 VIP 游艇专泊码头！）
  const berthGlowStrip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.03, 15.6), mats.turquoiseGlow);
  berthGlowStrip.position.set(-14.12, PIER_DECK_Y + 0.015, 132.0);
  berthGlowStrip.userData.obstacle = false; // collision-allow-passthrough: flush luminous turquoise berth guide strip
  berthGlowStrip.userData.skipAnimeOutline = true;
  group.add(berthGlowStrip);

  // 西侧 VIP 接驳码头四周通透玻璃与浅蜜金扶手安全护栏（在 lz ∈ [130.2, 133.8] 留出 3.6m 宽登船口！）
  const recRailParts = [];
  const recGlassSpecs = [
    { x: -10.80, z: 124.15, w: 6.45, d: 0.05, id: 'lbz_shuttle_pier_rail_n', hw: 3.22, hl: 0.16 },
    { x: -10.80, z: 139.85, w: 6.45, d: 0.05, id: 'lbz_shuttle_pier_rail_s', hw: 3.22, hl: 0.16 },
    { x: -14.05, z: 127.18, w: 0.05, d: 6.02, id: 'lbz_shuttle_pier_rail_wn', hw: 0.16, hl: 3.01 },
    { x: -14.05, z: 136.82, w: 0.05, d: 6.02, id: 'lbz_shuttle_pier_rail_ws', hw: 0.16, hl: 3.01 },
  ];
  for (const rs of recGlassSpecs) {
    const gPane = new THREE.Mesh(new THREE.BoxGeometry(rs.w, 0.96, rs.d), mats.club.guard);
    gPane.position.set(rs.x, PIER_DECK_Y + 0.54, rs.z);
    gPane.renderOrder = 3;
    gPane.userData.obstacle = true;
    gPane.userData.isThinBarrier = true;
    gPane.userData.skipAnimeOutline = true;
    group.add(gPane);

    recRailParts.push(
      boxPart(rs.w > 0.2 ? rs.w + 0.10 : 0.11, 0.08, rs.d > 0.2 ? rs.d + 0.10 : 0.11, rs.x, PIER_DECK_Y + 1.06, rs.z, 0x6384a3),
      boxPart(rs.w > 0.2 ? rs.w + 0.10 : 0.12, 0.08, rs.d > 0.2 ? rs.d + 0.10 : 0.12, rs.x, PIER_DECK_Y + 0.06, rs.z, 0x314563)
    );
    obstacleBoxes.push({
      id: rs.id,
      lx: rs.x,
      lz: rs.z,
      halfW: rs.hw,
      halfL: rs.hl,
      yaw: 0,
      yMin: PIER_DECK_Y,
      yMax: PIER_DECK_Y + 1.35,
      tag: 'pier_rail',
    });
  }
  for (const [px, pz] of [
    [-14.05, 124.15], [-11.9, 124.15], [-9.7, 124.15], [-7.58, 124.15],
    [-14.05, 139.85], [-11.9, 139.85], [-9.7, 139.85], [-7.58, 139.85],
    [-14.05, 127.15], [-14.05, 130.22], [-14.05, 133.78], [-14.05, 136.85],
  ]) {
    recRailParts.push(
      cylPart(0.055, 0.065, 1.08, 6, px, PIER_DECK_Y + 0.54, pz, 0x314563),
      cylPart(0.072, 0.072, 0.05, 6, px, PIER_DECK_Y + 1.09, pz, 0x7ec4e1)
    );
  }
  const recRailMesh = new THREE.Mesh(
    mergePartsWithColors(recRailParts, 'ShuttleReceptionGlassRailFrame'),
    mats.club.metal
  );
  recRailMesh.castShadow = true;
  recRailMesh.userData.obstacle = true;
  recRailMesh.userData.isThinBarrier = true;
  group.add(recRailMesh);

  // =========================================================================
  // (A2) The return gate retains the boarding axis and all four column bases.
  const shuttleGatePavilion = createPanelRoof({ width: 4.4, depth: 7.4, height: 3.45, cantilever: 0.85, mats });
  const legs = [],
    markers = [];
  for (const x of [-2.2, 2.2]) {
    for (const z of [-3.7, 3.7]) {
      legs.push(
        boxPart(0.314, 3.36, 0.314, x, 1.68, z, 0x3c4d68),
        boxPart(0.41, 0.44, 0.41, x, 0.212, z, 0x152543)
      );
      markers.push(boxPart(0.04, 2.49, 0.074, x + Math.sign(x) * 0.157, 1.869, z, z < 0 ? 0x52e9ff : 0xff4797));
    }
  }
  // Suspend the double-sided sign under the fascia so its two rows stay readable.
  for (const side of [-1, 1]) {
    legs.push(boxPart(0.196, 0.238, 0.128, 3.036, 3.286, side * 1.94, 0x445e80));
  }
  const columns = new THREE.Mesh(mergePartsWithColors(legs, 'GateLegs'), mats.club.metal);
  columns.userData.obstacle = true;
  const strips = new THREE.Mesh(mergePartsWithColors(markers, 'GateLenses'), mats.glowVertexBasic);
  strips.userData.obstacle = false; // collision-allow-passthrough: strips recessed into the boarding gate uprights
  strips.userData.skipAnimeOutline = true;
  shuttleGatePavilion.add(columns, strips);
  shuttleGatePavilion.name = 'IslandReturnBoardingGatePavilion';
  shuttleGatePavilion.position.set(-11.2, PIER_DECK_Y, 132.0);
  group.add(shuttleGatePavilion);

  for (const [cxOff, czOff] of [[-2.2, -3.7], [2.2, -3.7], [-2.2, 3.7], [2.2, 3.7]]) {
    obstacleBoxes.push({
      id: `lbz_shuttle_gate_col_${cxOff > 0 ? 'e' : 'w'}${czOff > 0 ? 's' : 'n'}`,
      lx: -11.2 + cxOff,
      lz: 132.0 + czOff,
      halfW: 0.24,
      halfL: 0.24,
      yaw: 0,
      yMin: PIER_DECK_Y,
      yMax: PIER_DECK_Y + 3.5,
      tag: 'boarding_gate_col',
    });
  }
  for (const rz of [130.0, 134.0]) {
    const gateLantern = createSpot({ radius: 0.26, height: 0.38, cordLength: 0.64, color: 0x5fddff, mats });
    gateLantern.position.set(-11.2, PIER_DECK_Y + 2.60, rz);
    group.add(gateLantern);
  }

  const gateHeaderSign = createSignBoardMesh(
    {
      width: 4.9,
      height: 0.88,
      thickness: 0.09,
      doubleSided: true,
      signConfig: {
        cacheKey: 'lbz_island_return_gate_sign_v4',
        width: 1024,
        height: 200,
        style: 'river_sky',
        title: '返程登船口',
        subtitle: '滨江东路   /   W1',
      },
    },
    mats
  );
  gateHeaderSign.position.set(-8.10, PIER_DECK_Y + 2.75, 132.0);
  gateHeaderSign.rotation.y = Math.PI * 0.5;
  group.add(gateHeaderSign);

  const waitBench = createRiversideBench(mats);
  waitBench.position.set(-10.8, PIER_DECK_Y + 0.02, 138.65);
  waitBench.rotation.y = Math.PI;
  group.add(waitBench);
  obstacleBoxes.push({
    id: 'lbz_shuttle_wait_bench',
    lx: -10.8,
    lz: 138.65,
    halfW: 1.12,
    halfL: 0.36,
    yaw: Math.PI,
    yMin: PIER_DECK_Y,
    yMax: PIER_DECK_Y + 0.95,
    tag: 'bench',
  });

  const departureBoard = createIslandDepartureBoardTotem(mats);
  departureBoard.group.position.set(-10.65, PIER_DECK_Y, 125.45);
  departureBoard.group.rotation.y = 0.08;
  group.add(departureBoard.group);
  obstacleBoxes.push({
    id: 'lbz_island_departure_board',
    lx: -10.65,
    lz: 125.45,
    halfW: 1.68,
    halfL: 0.42,
    yaw: 0.08,
    yMin: PIER_DECK_Y,
    yMax: PIER_DECK_Y + 2.8,
    tag: 'signpost',
  });

  // 电动伸缩登船廊桥 + 双翼自动启闭登船闸门（由 setIslandGangwayOpen(bool) 丝滑驱动，离岸时上收 70° 零刮蹭！）
  const gangwayRoot = new THREE.Group();
  gangwayRoot.name = 'IslandAnimatedBoardingGangway';
  gangwayRoot.position.set(-14.08, PIER_DECK_Y + 0.05, 132.0);

  const gangwayPiers = new THREE.Mesh(
    mergePartsWithColors(
      [
        boxPart(0.32, 1.18, 0.32, 0.06, 0.56, -1.42, white),
        boxPart(0.36, 0.08, 0.36, 0.06, 1.18, -1.42, LUOBOZHOU_PALETTE.brass),
        boxPart(0.32, 1.18, 0.32, 0.06, 0.56, 1.42, white),
        boxPart(0.36, 0.08, 0.36, 0.06, 1.18, 1.42, LUOBOZHOU_PALETTE.brass),
      ],
      'IslandGangwayHingePiers'
    ),
    mats.toonVertexSolid
  );
  gangwayPiers.userData.obstacle = true;
  gangwayPiers.userData.isThinBarrier = true;
  gangwayRoot.add(gangwayPiers);
  obstacleBoxes.push(
    { id: 'lbz_gangway_pier_n', lx: -14.02, lz: 130.58, halfW: 0.22, halfL: 0.22, yaw: 0, yMin: PIER_DECK_Y, yMax: PIER_DECK_Y + 1.3, tag: 'pier_rail' },
    { id: 'lbz_gangway_pier_s', lx: -14.02, lz: 133.42, halfW: 0.22, halfL: 0.22, yaw: 0, yMin: PIER_DECK_Y, yMax: PIER_DECK_Y + 1.3, tag: 'pier_rail' }
  );

  const gangwayPivot = new THREE.Group();
  gangwayPivot.name = 'IslandGangwayRampPivot';
  const rampLen = 1.48;
  const rampW = 2.38;
  const rampParts = [
    boxPart(rampLen, 0.10, rampW, -rampLen * 0.5, 0.02, 0, paleOak),
    boxPart(rampLen + 0.04, 0.14, 0.08, -rampLen * 0.5, 0.06, -rampW * 0.5, white),
    boxPart(rampLen + 0.04, 0.14, 0.08, -rampLen * 0.5, 0.06, rampW * 0.5, white),
    ...Array.from({ length: 6 }, (_, k) =>
      boxPart(0.05, 0.02, rampW - 0.18, -0.18 - k * 0.22, 0.08, 0, LUOBOZHOU_PALETTE.brass)
    ),
    boxPart(rampLen, 0.06, 0.06, -rampLen * 0.5, 0.94, -rampW * 0.5, LUOBOZHOU_PALETTE.brass),
    boxPart(rampLen, 0.06, 0.06, -rampLen * 0.5, 0.94, rampW * 0.5, LUOBOZHOU_PALETTE.brass),
    cylPart(0.032, 0.036, 0.90, 6, -0.18, 0.48, -rampW * 0.5, white),
    cylPart(0.032, 0.036, 0.90, 6, -rampLen + 0.14, 0.48, -rampW * 0.5, white),
    cylPart(0.032, 0.036, 0.90, 6, -0.18, 0.48, rampW * 0.5, white),
    cylPart(0.032, 0.036, 0.90, 6, -rampLen + 0.14, 0.48, rampW * 0.5, white),
  ];
  const gangwayRampMesh = new THREE.Mesh(mergePartsWithColors(rampParts, 'IslandGangwayRampMesh'), mats.toonVertexSolid);
  gangwayRampMesh.castShadow = true;
  gangwayRampMesh.userData.obstacle = false; // collision-allow-passthrough: animated yacht boarding gangway
  gangwayPivot.add(gangwayRampMesh);

  const gangwayLedN = new THREE.Mesh(new THREE.BoxGeometry(rampLen - 0.08, 0.03, 0.04), mats.turquoiseGlow);
  gangwayLedN.position.set(-rampLen * 0.5, 0.10, -rampW * 0.5 + 0.06);
  gangwayLedN.userData.obstacle = false; // collision-allow-passthrough: animated gangway LED guide
  gangwayLedN.userData.skipAnimeOutline = true;
  const gangwayLedS = gangwayLedN.clone();
  gangwayLedS.position.z = rampW * 0.5 - 0.06;
  gangwayPivot.add(gangwayLedN, gangwayLedS);
  gangwayPivot.rotation.z = -1.46;
  gangwayRoot.add(gangwayPivot);

  const buildGateLeaf = (dirZ) => {
    const leafPivot = new THREE.Group();
    const leafParts = [
      boxPart(0.06, 0.06, 1.24, 0, 0.88, dirZ * 0.62, LUOBOZHOU_PALETTE.brass),
      boxPart(0.05, 0.05, 1.24, 0, 0.44, dirZ * 0.62, white),
      boxPart(0.05, 0.78, 0.06, 0, 0.52, dirZ * 1.18, white),
    ];
    const leafMesh = new THREE.Mesh(mergePartsWithColors(leafParts, `IslandGateLeaf_${dirZ > 0 ? 'n' : 's'}`), mats.toonVertexSolid);
    leafMesh.userData.obstacle = false; // collision-allow-passthrough: animated boarding barrier leaf
    leafPivot.add(leafMesh);
    return leafPivot;
  };
  const gateLeafN = buildGateLeaf(1);
  gateLeafN.position.set(0.10, 0.04, -1.30);
  const gateLeafS = buildGateLeaf(-1);
  gateLeafS.position.set(0.10, 0.04, 1.30);
  gangwayRoot.add(gateLeafN, gateLeafS);
  group.add(gangwayRoot);

  // 登船口两侧系缆柱与悬臂灯，保留上下船通道。
  const bollardParts = [];
  const addPierRailRow = (sideX, isWest) => {
    const zStops = [102, 106, 110, 114, 118, 122, 125, 128.5, 132, 135.5, 139.2, 141.6];
    let prevPt = null;
    for (let i = 0; i < zStops.length; i++) {
      const pz = zStops[i];
      const skip =
        (isWest && pz > 123.5 && pz < 140.5) ||
        (!isWest && ((pz > 122.4 && pz < 125.1) || (pz > 135.6 && pz < 139.4)));
      if (skip) {
        prevPt = null;
        continue;
      }
      const deckY = pz <= 118 ? PIER_APPROACH_Y : pz >= 123 ? PIER_DECK_Y : THREE.MathUtils.lerp(PIER_APPROACH_Y, PIER_DECK_Y, (pz - 118) / 5);
      // z=102 (i=0) 用低矮 1.12m 海岸灯桩，彻底移出 10m 迎宾大门主招牌正前视距遮挡！
      const isTall = i === 2 || i === 5 || i === 8 || i === zStops.length - 1;
      const postH = isTall ? (pz <= 118 ? 4.82 : 4.15) : 1.12;
      bollardParts.push(
        cylPart(0.105, 0.125, postH, 8, sideX, deckY + postH * 0.5, pz, 0x394d66),
        cylPart(0.125, 0.125, 0.08, 8, sideX, deckY + postH + 0.03, pz, 0x8cbada)
      );
      if (!isTall) {
        const core = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.18, 8), mats.edisonBulb);
        core.position.set(sideX, deckY + postH + 0.14, pz);
        core.userData.obstacle = false; // collision-allow-passthrough: pier lamp bulb
        core.userData.skipAnimeOutline = true;
        group.add(core);
        const halo = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 0.85), mats.warmGlowHalo);
        halo.position.set(sideX, deckY + postH + 0.14, pz);
        halo.userData.obstacle = false; // collision-allow-passthrough: pier lamp halo
        halo.userData.skipAnimeOutline = true;
        halo.userData.skipPlanarReflection = true;
        group.add(halo);
      } else {
        const armDir = isWest ? 1 : -1;
        bollardParts.push(boxPart(0.75, 0.09, 0.09, sideX + armDir * 0.34, deckY + postH - 0.14, pz, 0x566e90));
        const rLantern = createSpot({ radius: 0.22, height: 0.34, cordLength: 0.45, color: 0x5fddff, mats });
        rLantern.position.set(sideX + armDir * 0.62, deckY + postH - 0.82, pz);
        group.add(rLantern);
      }
      const curPt = new THREE.Vector3(sideX, deckY + 0.92, pz);
      if (prevPt) {
        const rPts = [];
        for (let k = 0; k <= 6; k++) {
          const t = k / 6;
          const p = new THREE.Vector3().lerpVectors(prevPt, curPt, t);
          p.y -= 0.20 * 4 * t * (1 - t);
          rPts.push(p);
        }
        const rope = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rPts), 6, 0.026, 5, false), mats.whiteCanvas || mats.linen);
        rope.userData.obstacle = true;
        rope.userData.isThinBarrier = true;
        group.add(rope);
      }
      prevPt = curPt;
    }
  };
  addPierRailRow(-7.28, true);
  addPierRailRow(-0.72, false);
  for (const ex of [3.5, 8.5, 13.5, 17.2]) {
    bollardParts.push(
      cylPart(0.09, 0.11, 1.05, 8, ex, PIER_DECK_Y + 0.52, 138.8, 0x394d66),
      cylPart(0.11, 0.11, 0.06, 8, ex, PIER_DECK_Y + 1.08, 138.8, 0x8cbada)
    );
  }
  const bollardsMesh = new THREE.Mesh(mergePartsWithColors(bollardParts, 'MarinaBollards'), mats.club.metal);
  bollardsMesh.castShadow = true;
  bollardsMesh.userData.obstacle = true;
  bollardsMesh.userData.isThinBarrier = true;
  group.add(bollardsMesh);
  addPierLighting(group, mats, PIER_APPROACH_Y);

  obstacleBoxes.push(
    { id: 'lbz_pier_rail_w1', lx: -7.35, lz: 112.4, halfW: 0.22, halfL: 11.1, yaw: 0, yMin: -0.6, yMax: 2.2, tag: 'pier_rail' },
    { id: 'lbz_pier_rail_w2', lx: -7.35, lz: 140.9, halfW: 0.22, halfL: 0.9, yaw: 0, yMin: -0.6, yMax: 2.2, tag: 'pier_rail' },
    { id: 'lbz_pier_rail_e1', lx: -0.65, lz: 111.0, halfW: 0.22, halfL: 11.2, yaw: 0, yMin: -0.6, yMax: 2.2, tag: 'pier_rail' },
    { id: 'lbz_pier_rail_e2', lx: -0.65, lz: 130.2, halfW: 0.22, halfL: 4.8, yaw: 0, yMin: -0.6, yMax: 2.2, tag: 'pier_rail' }
  );

  const pierCanopy1 = createLightRig({ width: 6.6, depth: 13.68, spans: 3, mats });
  pierCanopy1.position.set(-4.0, PIER_APPROACH_Y + 4.78, 112.35);
  group.add(pierCanopy1);
  const pierCanopy2 = createLightRig({ width: 6.6, depth: 18.0, spans: 4, mats });
  pierCanopy2.position.set(-4.0, PIER_DECK_Y + 4.05, 132.0);
  group.add(pierCanopy2);

  // (B) 东侧亿级游艇港湾舰队（彻底清空西泊位航道 lx <= -14.3, lz ∈ [118..162] 专供 22m 真实航行接驳游艇「落日星海号」「紫荆星海号」丝滑靠离！）
  const superYacht1 = createLandmarkVesselInstance('feifanYacht', materialLib || null, { includeWake: false });
  superYacht1.group.name = 'MooredSuperyacht1';
  superYacht1.group.scale.setScalar(0.58);
  superYacht1.group.position.set(8.2, WATER_Y + 0.04, 127.5);
  superYacht1.group.rotation.y = 0.08;
  superYacht1.group.traverse((o) => {
    if (!o || !o.isMesh) return;
    if (o.name?.endsWith('_Body')) o.userData.obstacle = true;
    else if (o.userData.obstacle === undefined) o.userData.obstacle = false; // collision-allow-passthrough: moored yacht lettering/lamps
  });
  group.add(superYacht1.group);
  animatedVessels.push({ inst: superYacht1, baseY: WATER_Y + 0.04, phase: 1.8, amp: 0.055 });
  obstacleBoxes.push({ id: 'lbz_moored_superyacht_1', lx: 8.2, lz: 127.5, halfW: 2.2, halfL: 7.8, yaw: 0.08, yMin: WATER_Y, yMax: WATER_Y + 4.8, tag: 'vessel' });

  const partyYacht = createWatercraftModel('party_yacht', { includeWake: false, nightMix: 0 });
  partyYacht.group.name = 'MooredPartySuperyacht2';
  partyYacht.group.scale.setScalar(0.66);
  partyYacht.group.position.set(22.4, WATER_Y + 0.06, 130.5);
  partyYacht.group.rotation.y = -0.18;
  partyYacht.group.traverse((o) => {
    if (!o || !o.isMesh) return;
    if (!o.material?.transparent) o.userData.obstacle = true;
    else if (o.userData.obstacle === undefined) o.userData.obstacle = false; // collision-allow-passthrough: yacht transparent glazing
  });
  group.add(partyYacht.group);
  animatedVessels.push({ inst: partyYacht, baseY: WATER_Y + 0.06, phase: 3.4, amp: 0.06, isWatercraft: true });
  obstacleBoxes.push({ id: 'lbz_moored_superyacht_2', lx: 22.4, lz: 130.5, halfW: 2.5, halfL: 8.2, yaw: -0.18, yMin: WATER_Y, yMax: WATER_Y + 4.8, tag: 'vessel' });

  const cruiser1 = createGhibliRiverCruiser(white, mats);
  cruiser1.position.set(14.5, WATER_Y + 0.02, 156.0);
  cruiser1.rotation.y = -0.34;
  group.add(cruiser1);
  animatedVessels.push({ rawGroup: cruiser1, baseY: WATER_Y + 0.02, phase: 4.9, amp: 0.075 });
  obstacleBoxes.push({ id: 'lbz_moored_cruiser_1', lx: 14.5, lz: 156.0, halfW: 1.55, halfL: 4.15, yaw: -0.34, yMin: WATER_Y, yMax: WATER_Y + 2.4, tag: 'vessel' });

  const cruiser2 = createGhibliRiverCruiser(LUOBOZHOU_PALETTE.turquoise, mats);
  cruiser2.position.set(4.8, WATER_Y + 0.02, 146.5);
  cruiser2.rotation.y = -0.26;
  group.add(cruiser2);
  animatedVessels.push({ rawGroup: cruiser2, baseY: WATER_Y + 0.02, phase: 2.6, amp: 0.075 });
  obstacleBoxes.push({ id: 'lbz_moored_cruiser_2', lx: 4.8, lz: 146.5, halfW: 1.55, halfL: 4.15, yaw: -0.26, yMin: WATER_Y, yMax: WATER_Y + 2.4, tag: 'vessel' });

  // =========================================================================
  // (C) 现代高定巴厘岛「纯白洞石水幕与浅蜜金竹浪飘带迎宾门楼」（lx∈[-11,+5], lz∈[+92,+100]）
  // 彻底拆除重色柬埔寨寺庙叠顶 -> Alila Uluwatu 白石流水幕墙 + Finns 双跨轻盈白帆竹浪天幕！
  // =========================================================================
  const gateX = -3.0;
  const gateZ = 96.0;
  const gateGroup = new THREE.Group();
  gateGroup.name = 'Monumental10mArrivalGatehouse';
  gateGroup.position.set(gateX, PIER_APPROACH_Y, gateZ);

  const portalWaterMat = createInfinityPoolWaterMaterial();
  animatedPoolMats.push(portalWaterMat);

  const gateParts = [];
  for (const sx of [-1, 1]) {
    const px = sx * 6.4;
    // 现代极简纯净白色巴厘洞石单块巨墙（带内凹跌水幕墙槽 + 浅蜜金竖格栅装饰 + 底部接水潭）
    gateParts.push(
      boxPart(3.0, 0.45, 4.7, px, 0.22, 0, white),
      boxPart(2.55, 5.75, 4.0, px, 3.10, 0, white),
      // 顶檐拉丝香槟金收口与纯白建筑冠梁
      boxPart(2.85, 0.26, 4.35, px, 6.08, 0, white),
      boxPart(2.92, 0.08, 4.42, px, 6.24, 0, LUOBOZHOU_PALETTE.brass),
      // 外侧浅蜜金垂直巴厘木格栅装饰带
      ...[-1.5, -0.9, -0.3, 0.3, 0.9, 1.5].map((gz) =>
        boxPart(0.10, 5.2, 0.14, px + sx * 1.30, 3.10, gz, honeyBamboo)
      ),
      // 正/背面叠水幕墙下方白色石雕接水池壁
      boxPart(2.25, 0.42, 0.92, px, 0.44, 2.28, ivory),
      boxPart(2.25, 0.42, 0.92, px, 0.44, -2.28, ivory),
      // 内侧面柔和黄铜竖条装饰
      boxPart(0.06, 5.1, 0.06, px - sx * 1.29, 3.10, 1.6, LUOBOZHOU_PALETTE.brass),
      boxPart(0.06, 5.1, 0.06, px - sx * 1.29, 3.10, -1.6, LUOBOZHOU_PALETTE.brass)
    );

    // 巨墙正背面倾泻而下的蒂芙尼青发光水幕（现代巴厘五星度假村标配水景大门！）
    for (const sz of [-1, 1]) {
      const waterWall = new THREE.Mesh(new THREE.PlaneGeometry(1.85, 4.85, 4, 8), portalWaterMat);
      waterWall.position.set(px, 3.05, sz * 2.04);
      if (sz < 0) waterWall.rotation.y = Math.PI;
      waterWall.renderOrder = 2;
      waterWall.userData.obstacle = false; // collision-allow-passthrough: cascading decorative entrance water wall
      waterWall.userData.skipAnimeOutline = true;
      gateGroup.add(waterWall);

      const splashPool = new THREE.Mesh(new THREE.PlaneGeometry(2.05, 0.72), portalWaterMat);
      splashPool.rotation.x = -Math.PI * 0.5;
      splashPool.position.set(px, 0.62, sz * 2.28);
      splashPool.userData.obstacle = false; // collision-allow-passthrough: water wall splash basin
      splashPool.userData.skipAnimeOutline = true;
      gateGroup.add(splashPool);
    }

    obstacleBoxes.push({
      id: `lbz_gatehouse_tower_${sx > 0 ? 'e' : 'w'}`,
      lx: gateX + px,
      lz: gateZ,
      halfW: 1.55,
      halfL: 2.40,
      yaw: 0,
      yMin: SAND_Y,
      yMax: 7.5,
      tag: 'gatehouse',
    });
  }

  // 顶部凌空轻盈双跨「纯白海浪风帆竹穹天幕」（Finns Beach Club 现代雕塑曲壳，零寺庙叠顶！）
  const gateWaveCanopy = createBaliWaveRoof({
    nightClub: true,
    width: 16.2,
    depth: 5.2,
    archHeight: 2.15,
    waveCount: 2,
    wingLift: 0.85,
    thickness: 0.18,
    style: 'white_sail',
    mats,
    addRibs: true,
    addGlowRibs: true,
  });
  gateWaveCanopy.position.y = 6.32;
  const getCanopyY = (lx, lz) =>
    gateWaveCanopy.position.y +
    (typeof gateWaveCanopy.userData.getUndersideY === 'function' ? gateWaveCanopy.userData.getUndersideY(lx, lz) : 0.35);

  // 双侧石墙顶端（居中于 px = ±6.4 洞石巨墙顶帽！）「巴厘现代白柱 × 浅蜜金扇形竹撑」严丝合缝承托波浪穹顶底面（零悬空！）
  for (const sx of [-1, 1]) {
    const px = sx * 6.4;
    for (const sz of [-1.55, 0, 1.55]) {
      const capTopY = 6.24;
      const underY = getCanopyY(px, sz);
      const colH = Math.max(0.35, underY - capTopY + 0.06);
      gateParts.push(
        cylPart(0.11, 0.14, colH, 8, px, capTopY + colH * 0.5, sz, ivory),
        cylPart(0.16, 0.16, 0.08, 8, px, capTopY + 0.04, sz, LUOBOZHOU_PALETTE.brass)
      );
      // 向内外展开的浅蜜金斜撑竹扇，视觉优雅衔接双波峰与挑檐
      for (const dx of [-1.15, 1.15]) {
        const tx = px + dx;
        const ty = getCanopyY(tx, sz) + 0.04;
        const dy = ty - capTopY;
        const len = Math.hypot(dx, dy);
        const ang = Math.atan2(dy, dx);
        gateParts.push(
          boxPart(len, 0.13, 0.11, px + dx * 0.5, capTopY + dy * 0.5, sz, honeyBamboo, [0, 0, ang])
        );
      }
    }
  }

  // 5 道顺应波浪穹顶底面曲率的浅蜜金层压竹肋（100% 紧贴穹顶内弧，零反相穿顶！）
  const ribZs = [-1.85, -0.92, 0, 0.92, 1.85];
  for (let ri = 0; ri < ribZs.length; ri++) {
    const az = ribZs[ri];
    const segs = 16;
    for (let i = 0; i < segs; i++) {
      const x0 = -7.2 + (i / segs) * 14.4;
      const x1 = -7.2 + ((i + 1) / segs) * 14.4;
      const y0 = getCanopyY(x0, az) - 0.11;
      const y1 = getCanopyY(x1, az) - 0.11;
      const len = Math.hypot(x1 - x0, y1 - y0) + 0.06;
      const ang = Math.atan2(y1 - y0, x1 - x0);
      gateParts.push(
        boxPart(len, 0.16, 0.12, (x0 + x1) * 0.5, (y0 + y1) * 0.5, az, ri % 2 === 0 ? honeyBamboo : paleOak, [0, 0, ang])
      );
    }
  }
  const gateStructMesh = new THREE.Mesh(mergePartsWithColors(gateParts, 'BaliModernPortalStruct'), mats.club.metal);
  gateStructMesh.castShadow = true;
  gateStructMesh.receiveShadow = true;
  gateStructMesh.userData.obstacle = true;
  gateStructMesh.userData.extraObstacle = true;
  gateGroup.add(gateStructMesh);
  gateGroup.add(gateWaveCanopy);

  // 门楼沿用紫荆舞台的灯箱饰边。
  const gateSign = createSignBoardMesh(
    {
      width: 7.4,
      height: 1.56,
      thickness: 0.14,
      doubleSided: true,
      signConfig: {
        width: 1024,
        height: 240,
        style: 'river_rose',
        title: '萝卜洲 · 柳江夜场',
        subtitle: '落日主吧   /   夜航里   /   紫荆舞台',
      },
    },
    mats
  );
  gateSign.position.set(0, 4.95, 2.18);
  gateGroup.add(gateSign);

  const signTopY = 4.95 + 1.56 * 0.5;
  const hangerParts = [];
  for (const hx of [-2.95, 2.95]) {
    const roofAttachY = getCanopyY(hx, 2.18) + 0.02;
    const hLen = Math.max(0.45, roofAttachY - signTopY);
    hangerParts.push(cylPart(0.032, 0.032, hLen, 6, hx, signTopY + hLen * 0.5, 2.18, LUOBOZHOU_PALETTE.brass));
  }
  const hangerMesh = new THREE.Mesh(mergePartsWithColors(hangerParts, 'GateSignHangers'), mats.club.metal);
  hangerMesh.userData.obstacle = false; // collision-allow-passthrough: high overhead portal sign hanger rods
  gateGroup.add(hangerMesh);

  // 5 盏浅藤编暖灯笼（每根吊绳精准上抵波浪天幕底面，零悬空、零穿顶）+ 满天星垂帘 + 双侧外角鸡蛋花/洋紫荆花饰
  for (const lx of [-4.2, -2.1, 0, 2.1, 4.2]) {
    const lanternY = 5.25;
    const lanternH = 0.42;
    const attachY = getCanopyY(lx, 0) + 0.02;
    const cordLen = Math.max(0.35, attachY - (lanternY + lanternH * 0.5));
    const lantern = createSpot({ radius: 0.28, height: lanternH, cordLength: cordLen, color: 0x5fddff, mats });
    lantern.position.set(lx, lanternY, 0);
    gateGroup.add(lantern);
  }
  const gateCurtainLights = createLightRig({
    width: 10.6,
    depth: 3.2,
    spans: 2,
    mats,
  });
  gateCurtainLights.position.set(0, 6.18, -0.25);
  gateGroup.add(gateCurtainLights);

  gateGroup.add(createBauhiniaVineGarland([-7.6, 6.26, 2.38], [-4.05, 6.26, 2.38], { sag: 0.24, clusterCount: 6, scale: 0.78, mats }));
  gateGroup.add(createBauhiniaVineGarland([4.05, 6.26, 2.38], [7.6, 6.26, 2.38], { sag: 0.24, clusterCount: 6, scale: 0.78, mats }));
  gateGroup.add(createBauhiniaVineGarland([-7.6, 6.26, -2.38], [-4.05, 6.26, -2.38], { sag: 0.24, clusterCount: 6, scale: 0.78, mats }));
  gateGroup.add(createBauhiniaVineGarland([4.05, 6.26, -2.38], [7.6, 6.26, -2.38], { sag: 0.24, clusterCount: 6, scale: 0.78, mats }));

  // 4 座火盆正对双侧接水池南北端外侧（±6.4, ±3.45），与石墙/水池壁零穿模、让出 10m 宽畅通中轴大门！
  for (const [fx, fz] of [[-6.4, 3.45], [6.4, 3.45], [-6.4, -3.45], [6.4, -3.45]]) {
    const fb = createStoneFireBowl({ radius: 0.56, pedestalHeight: 0.62, mats });
    fb.group.position.set(fx, 0, fz);
    gateGroup.add(fb.group);
    animatedFireBowls.push(fb);
    obstacleBoxes.push({ id: `lbz_gate_firebowl_${fx}_${fz}`, lx: gateX + fx, lz: gateZ + fz, halfW: 0.60, halfL: 0.60, yaw: 0, yMin: SAND_Y, yMax: 1.8, tag: 'fire_bowl' });
  }
  const surfSpecs = [
    { x: -8.55, z: 1.65, ry: 0.34, rz: 0.14, h: 2.35, c1: LUOBOZHOU_PALETTE.turquoise, c2: LUOBOZHOU_PALETTE.linen },
    { x: -9.05, z: 0.65, ry: 0.12, rz: 0.22, h: 2.15, c1: LUOBOZHOU_PALETTE.coral, c2: LUOBOZHOU_PALETTE.linen },
    { x: -8.55, z: -1.45, ry: -0.25, rz: -0.10, h: 2.05, c1: LUOBOZHOU_PALETTE.linen, c2: LUOBOZHOU_PALETTE.turquoiseBright },
    { x: 8.55, z: 1.65, ry: -0.34, rz: -0.14, h: 2.35, c1: LUOBOZHOU_PALETTE.turquoiseBright, c2: LUOBOZHOU_PALETTE.coral },
    { x: 9.05, z: 0.65, ry: -0.12, rz: -0.22, h: 2.15, c1: LUOBOZHOU_PALETTE.linen, c2: LUOBOZHOU_PALETTE.coral },
    { x: 8.55, z: -1.45, ry: 0.25, rz: 0.10, h: 2.05, c1: LUOBOZHOU_PALETTE.bauhinia, c2: LUOBOZHOU_PALETTE.linen },
  ];
  for (const sb of surfSpecs) {
    const board = createSurfboardMesh(sb.c1, sb.c2, mats, sb.h);
    board.position.set(sb.x, sb.h * 0.44, sb.z);
    board.rotation.set(0.06, sb.ry, sb.rz);
    gateGroup.add(board);
  }
  group.add(gateGroup);

  // (D) 晴白大理石 × 蒂芙尼青双荷花镜面水景迎宾大道（lx ∈ [-4.5, +4.5], lz ∈ [76.0, 91.5]，与门楼广场 lz=91.5 严丝合缝对接、零 Z-fighting！）
  const blvdGroup = new THREE.Group();
  blvdGroup.name = 'CeremonialLotusReflectingBoulevard';

  const blvdDeck = new THREE.Mesh(new THREE.BoxGeometry(9.0, 0.12, 15.5), mats.club.pier);
  blvdDeck.position.set(0, PIER_APPROACH_Y - 0.06, 83.75);
  blvdDeck.receiveShadow = true;
  blvdDeck.userData.walkable = true;
  blvdDeck.userData.obstacle = false; // collision-allow-passthrough: walkable sunlit white lotus boulevard
  blvdGroup.add(blvdDeck);

  // 浅蜜金橡木与香槟金拉丝中轴镶边（纯净高级感，零泥橙色！）
  const blvdInlay = new THREE.Mesh(
    mergePartsWithColors(
      [
        boxPart(4.6, 0.03, 15.2, 0, PIER_APPROACH_Y + 0.014, 83.75, paleOak),
        boxPart(0.18, 0.04, 15.2, -4.4, PIER_APPROACH_Y + 0.018, 83.75, LUOBOZHOU_PALETTE.brass),
        boxPart(0.18, 0.04, 15.2, 4.4, PIER_APPROACH_Y + 0.018, 83.75, LUOBOZHOU_PALETTE.brass),
      ],
      'BlvdInlay'
    ),
    mats.club.pier
  );
  blvdInlay.userData.walkable = true;
  blvdInlay.userData.obstacle = false; // collision-allow-passthrough: flush bleached-oak boulevard inlay
  blvdGroup.add(blvdInlay);

  walkableRects.push({
    id: 'lbz_lotus_boulevard',
    lx: 0,
    lz: 83.75,
    halfW: 4.8,
    halfL: 8.1,
    yaw: 0,
    y: PIER_APPROACH_Y,
    surfaceType: 'stone_plaza',
    clampEdges: false,
  });

  const blvdCanopy = createLightRig({ width: 9.2, depth: 14.0, spans: 4, mats });
  blvdCanopy.position.set(0, 4.45, 84.0);
  blvdGroup.add(blvdCanopy);

  const blvdMastParts = [];
  for (const bz of [78.0, 84.0, 90.0]) {
    for (const sx of [-1, 1]) {
      const mx = sx * 4.85;
      blvdMastParts.push(
        cylPart(0.085, 0.105, 4.45, 7, mx, PIER_APPROACH_Y + 2.22, bz, white),
        octaPart(0.11, mx, PIER_APPROACH_Y + 4.50, bz, LUOBOZHOU_PALETTE.brass)
      );
      obstacleBoxes.push({
        id: `lbz_blvd_mast_${sx > 0 ? 'e' : 'w'}_${bz}`,
        lx: mx,
        lz: bz,
        halfW: 0.16,
        halfL: 0.16,
        yaw: 0,
        yMin: PIER_APPROACH_Y,
        yMax: PIER_APPROACH_Y + 4.5,
        tag: 'blvd_mast',
      });
      // 4 座大道火盆移置于东西荷花池石质池角墩顶（±6.15, 77.7/90.3），零侵占大道步行道、零穿池壁！
      if (bz !== 84.0) {
        const fzCorner = bz < 84 ? 77.7 : 90.3;
        const fxCorner = sx * 6.15;
        const fb = createStoneFireBowl({ radius: 0.46, pedestalHeight: 0.34, mats });
        fb.group.position.set(fxCorner, SAND_Y + 0.44, fzCorner);
        blvdGroup.add(fb.group);
        animatedFireBowls.push(fb);
        obstacleBoxes.push({
          id: `lbz_blvd_firebowl_${sx > 0 ? 'e' : 'w'}_${bz}`,
          lx: fxCorner,
          lz: fzCorner,
          halfW: 0.52,
          halfL: 0.52,
          yaw: 0,
          yMin: SAND_Y,
          yMax: SAND_Y + 1.5,
          tag: 'fire_bowl',
        });
      }
    }
  }
  const blvdMastMesh = new THREE.Mesh(mergePartsWithColors(blvdMastParts, 'BlvdLightMasts'), mats.club.metal);
  blvdMastMesh.userData.obstacle = true;
  blvdMastMesh.userData.isThinBarrier = true;
  blvdGroup.add(blvdMastMesh);

  // 东西对称双座「纯白洞石 × 蒂芙尼青荷花镜面喷泉池」
  const lotusWaterMat = createInfinityPoolWaterMaterial();
  animatedPoolMats.push(lotusWaterMat);

  for (const side of [-1, 1]) {
    const px = side * 13.5;
    const pz = 84.0;
    const pw = 15.6;
    const pd = 12.6;
    const poolParts = [
      boxPart(pw - 0.6, 0.12, pd - 0.6, px, SAND_Y + 0.06, pz, 0x1ea6b5),
      boxPart(pw, 0.44, 0.56, px, SAND_Y + 0.22, pz + pd * 0.5, white),
      boxPart(pw, 0.44, 0.56, px, SAND_Y + 0.22, pz - pd * 0.5, white),
      boxPart(0.56, 0.44, pd, px - pw * 0.5, SAND_Y + 0.22, pz, white),
      boxPart(0.56, 0.44, pd, px + pw * 0.5, SAND_Y + 0.22, pz, white),
      // 纯白大理石三层现代莲花叠水喷泉
      cylPart(1.65, 1.95, 0.42, 14, px, SAND_Y + 0.36, pz, white),
      cylPart(0.42, 0.52, 0.85, 10, px, SAND_Y + 0.92, pz, ivory),
      lathePart([[0.25, 0], [1.18, 0.18], [1.28, 0.34], [1.12, 0.34], [0.22, 0.14]], 14, px, SAND_Y + 1.25, pz, white),
      cylPart(0.26, 0.32, 0.65, 10, px, SAND_Y + 1.75, pz, ivory),
      lathePart([[0.16, 0], [0.72, 0.14], [0.78, 0.26], [0.66, 0.26], [0.14, 0.10]], 12, px, SAND_Y + 2.02, pz, white),
      octaPart(0.22, px, SAND_Y + 2.48, pz, LUOBOZHOU_PALETTE.brass),
    ];

    const rndL = seededRand(side > 0 ? 701 : 702);
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2 + rndL() * 0.3;
      const rx = (2.8 + rndL() * 3.8) * Math.cos(a);
      const rz = (2.4 + rndL() * 3.0) * Math.sin(a);
      const padR = 0.34 + rndL() * 0.22;
      poolParts.push(cylPart(padR, padR, 0.03, 9, px + rx, SAND_Y + 0.43, pz + rz, k % 2 === 0 ? 0x3b9c54 : 0x4fb462));
      if (k % 2 === 0) {
        // 纯白鸡蛋花与粉白莲花点缀水面
        poolParts.push(
          octaPart(0.14, px + rx, SAND_Y + 0.52, pz + rz, k % 4 === 0 ? (LUOBOZHOU_PALETTE.frangipaniWhite || 0xfffef8) : LUOBOZHOU_PALETTE.bauhiniaSoft, [1.2, 0.72, 1.2]),
          octaPart(0.06, px + rx, SAND_Y + 0.58, pz + rz, LUOBOZHOU_PALETTE.frangipaniGold || 0xffd24c)
        );
      }
    }

    const poolMesh = new THREE.Mesh(mergePartsWithColors(poolParts, `LotusPool_${side > 0 ? 'E' : 'W'}`), mats.toonVertexSolid);
    poolMesh.castShadow = true;
    poolMesh.receiveShadow = true;
    poolMesh.userData.obstacle = true;
    poolMesh.userData.isThinBarrier = true;
    blvdGroup.add(poolMesh);

    const waterPlane = new THREE.Mesh(new THREE.PlaneGeometry(pw - 0.7, pd - 0.7, 16, 12), lotusWaterMat);
    waterPlane.rotation.x = -Math.PI * 0.5;
    waterPlane.position.set(px, SAND_Y + 0.40, pz);
    waterPlane.renderOrder = 2;
    waterPlane.userData.obstacle = false; // collision-allow-passthrough: lotus reflecting pool water surface
    waterPlane.userData.skipAnimeOutline = true;
    blvdGroup.add(waterPlane);

    const rimGlow = new THREE.Mesh(
      mergePartsWithColors(
        [
          boxPart(pw - 0.7, 0.05, 0.05, px, SAND_Y + 0.36, pz + pd * 0.5 - 0.32, LUOBOZHOU_PALETTE.turquoiseBright),
          boxPart(pw - 0.7, 0.05, 0.05, px, SAND_Y + 0.36, pz - pd * 0.5 + 0.32, LUOBOZHOU_PALETTE.turquoiseBright),
        ],
        'LotusPoolRimGlow'
      ),
      mats.glowVertexBasic
    );
    rimGlow.userData.obstacle = false; // collision-allow-passthrough: underwater pool accent glow
    rimGlow.userData.skipAnimeOutline = true;
    blvdGroup.add(rimGlow);

    const jetGroup = new THREE.Group();
    jetGroup.position.set(px, SAND_Y + 2.48, pz);
    const jetCore = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.22, 1.35, 8), mats.turquoiseGlow);
    jetCore.position.y = 0.65;
    jetCore.userData.obstacle = false; // collision-allow-passthrough: lotus fountain water jet
    jetCore.userData.skipAnimeOutline = true;
    jetGroup.add(jetCore);
    for (let j = 0; j < 4; j++) {
      const ja = (j / 4) * Math.PI * 2 + 0.4;
      const arcPts = [
        new THREE.Vector3(0, 0.1, 0),
        new THREE.Vector3(Math.cos(ja) * 1.15, 0.92, Math.sin(ja) * 1.15),
        new THREE.Vector3(Math.cos(ja) * 2.15, -1.95, Math.sin(ja) * 2.15),
      ];
      const arcMesh = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(arcPts), 10, 0.036, 5, false), mats.glassClear);
      arcMesh.userData.obstacle = false; // collision-allow-passthrough: lotus fountain spray arc
      arcMesh.userData.skipAnimeOutline = true;
      jetGroup.add(arcMesh);
    }
    blvdGroup.add(jetGroup);
    animatedFountains.push({ group: jetGroup, core: jetCore, phase: side > 0 ? 0 : 1.7 });

    obstacleBoxes.push({
      id: `lbz_lotus_pool_${side > 0 ? 'e' : 'w'}`,
      lx: px,
      lz: pz,
      halfW: pw * 0.5,
      halfL: pd * 0.5,
      yaw: 0,
      yMin: SAND_Y,
      yMax: SAND_Y + 1.2,
      tag: 'lotus_pool',
    });
  }

  group.add(blvdGroup);
  return {
    group,
    departureBoard,
    gangwayPivot,
    gateLeafN,
    gateLeafS,
  };
}

// ---------------------------------------------------------------------------
// 4. 紫荆光冠、洋紫荆与榕树、庭院绿篱及临江座椅
// ---------------------------------------------------------------------------
function buildBillionaireTropicalJungleAndWalkways(
  mats,
  materialLib,
  poly,
  obstacleBoxes,
  animatedFireBowls
) {
  const group = new THREE.Group();
  group.name = 'BillionaireTropicalJungleAndGardens';

  const isReservedFootprint = (x, z, pad = 1.2) => {
    if (x >= -11.5 - pad && x <= 5.5 + pad && z >= 91.0 - pad && z <= 142.0) return true;
    if (x >= -22.5 - pad && x <= 22.5 + pad && z >= 75.5 - pad && z <= 92.5 + pad) return true;
    if (x >= -28.5 - pad && x <= 28.5 + pad && z >= 41.5 - pad && z <= 76.5 + pad) return true;
    if (x >= -31.5 - pad && x <= 41.5 + pad && z >= 9.5 - pad && z <= 40.5 + pad) return true;
    if (x >= -9.0 - pad && x <= 9.0 + pad && z >= 0.0 - pad && z <= 8.5 + pad) return true;
    if (x >= 14.0 - pad && x <= 36.0 && z >= -73.0 - pad && z <= 10.5 + pad) return true;
    if (x >= -31.5 - pad && x <= 12.5 + pad && z >= -48.5 - pad && z <= -23.5 + pad) return true;
    if (Math.hypot(x - (-17.0), z - (-9.0)) < 9.2 + pad) return true;
    if (Math.hypot(x - (-16.5), z - (-64.0)) < 8.8 + pad) return true;
    if (x <= -14.0 && z >= -95.0 - pad && z <= -85.0 + pad) return true;
    if (x >= -32.0 - pad && x <= 15.0 + pad && z >= -153.0 - pad && z <= -113.0 + pad) return true;
    if (x >= -9.0 - pad && x <= 3.0 + pad && z >= -114.5 - pad && z <= -99.0 + pad) return true;
    if (z >= -100 && z <= 10 && Math.abs(x - 0.5) < 3.6) return true;
    return false;
  };

  // 沿用原种植穴位置，灯架的每根支脚都有对应碰撞。
  const clusterSpecs = [
    { x: -24.5, z: 105.5, n: 4, h: 10.4, sp: 2.2 },
    { x: -28.0, z: 96.5, n: 4, h: 10.8, sp: 2.2 },
    { x: -21.8, z: 101.2, n: 3, h: 9.2, sp: 1.7 },
    { x: 11.4, z: 108.2, n: 4, h: 10.4, sp: 1.9 },
    { x: 23.0, z: 100.0, n: 4, h: 11.2, sp: 2.2 },
    { x: 29.0, z: 91.0, n: 4, h: 9.8, sp: 2.0 },
    { x: -29.2, z: 84.0, n: 4, h: 10.6, sp: 2.0 },
    { x: -32.2, z: 76.5, n: 3, h: 9.6, sp: 1.8 },
    { x: 29.5, z: 81.5, n: 4, h: 10.2, sp: 2.0 },
    { x: 33.2, z: 74.5, n: 3, h: 9.8, sp: 1.6 },
    { x: -33.2, z: 66.5, n: 3, h: 10.2, sp: 1.7 },
    { x: -33.2, z: 48.0, n: 3, h: 9.8, sp: 1.7 },
    { x: 33.2, z: 66.0, n: 3, h: 10.4, sp: 1.7 },
    { x: 33.6, z: 42.5, n: 3, h: 9.6, sp: 1.6 },
    { x: -31.8, z: 3.0, n: 3, h: 10.2, sp: 1.7 },
    { x: -31.5, z: -17.5, n: 3, h: 9.6, sp: 1.7 },
    { x: 13.4, z: -.7, n: 3, h: 9.2, sp: 1.8 },
    { x: 13.95, z: -19.4, n: 3, h: 10.0, sp: 1.8 },
    { x: -31.2, z: -55.0, n: 3, h: 10.4, sp: 1.7 },
    { x: 8.8, z: -56.0, n: 3, h: 9.8, sp: 1.8 },
    { x: 9.2, z: -69.5, n: 3, h: 10.2, sp: 1.9 },
    { x: 25.5, z: -83.5, n: 4, h: 10.8, sp: 2.2 },
    { x: 14.5, z: -86.5, n: 4, h: 9.8, sp: 2.0 },
    { x: 24.0, z: -97.0, n: 4, h: 10.4, sp: 2.1 },
    { x: 14.0, z: -102.0, n: 3, h: 9.2, sp: 1.9 },
    { x: 23.0, z: -105.0, n: 4, h: 10.6, sp: 2.0 },
    { x: -24.0, z: -77.5, n: 4, h: 10.2, sp: 2.0 },
    { x: -13.5, z: -79.5, n: 3, h: 9.0, sp: 1.8 },
    { x: -24.8, z: -101.5, n: 4, h: 10.4, sp: 2.0 },
    { x: -16.8, z: -104.5, n: 3, h: 9.4, sp: 1.7 },
    { x: -15.5, z: -166.0, n: 4, h: 10.6, sp: 2.6 },
    { x: 5.5, z: -168.0, n: 4, h: 10.2, sp: 2.6 },
    { x: -12.0, z: -194.0, n: 4, h: 11.0, sp: 2.6 },
    { x: 4.5, z: -208.0, n: 4, h: 10.4, sp: 2.4 },
    { x: -8.5, z: -238.0, n: 4, h: 10.8, sp: 2.6 },
    { x: 2.0, z: -274.0, n: 4, h: 10.2, sp: 2.4 },
    { x: -2.0, z: -316.0, n: 3, h: 9.8, sp: 2.2 },
    { x: 4.0, z: -356.0, n: 3, h: 9.2, sp: 2.0 },
  ];

  for (let i = 0; i < clusterSpecs.length; i++) {
    const cs = clusterSpecs[i];
    if (!pointInPoly2D(cs.x, cs.z, poly)) continue;
    if (distToPolyEdge2D(cs.x, cs.z, poly) < 1.6) continue;
    if (cs.z > -155 && isReservedFootprint(cs.x, cs.z, 0.6)) continue;

    const cluster = createBauhiniaLights({
      count: cs.n,
      spread: cs.sp,
      baseHeight: cs.h,
      seed: i + 1,
      mats,
      withUndergrowth: true,
      withBoulders: true,
    });
    const baseY = cs.z < -158 ? SAND_Y + 0.42 : SAND_Y;
    cluster.group.position.set(cs.x, baseY, cs.z);
    group.add(cluster.group);

    // 沿用碰撞标识和支脚半径，避免改变通道净宽。
    for (let k = 0; k < cluster.obstacleCircles.length; k++) {
      const oc = cluster.obstacleCircles[k];
      obstacleBoxes.push({
        id: `lbz_palm_cluster_${i}_${k}`,
        lx: cs.x + oc.lx,
        lz: cs.z + oc.lz,
        halfW: oc.r,
        halfL: oc.r,
        yaw: 0,
        yMin: baseY,
        yMax: baseY + 3.2,
        tag: 'palm_trunk',
      });
    }
  }

  const treeSpecs = [
    { x: -16.5, y: SAND_Y, z: 109.5, scale: 1.22, species: 'bauhinia' },
    { x: 18.5, y: SAND_Y, z: 108.5, scale: 1.24, species: 'bauhinia' },
    { x: -26.8, y: SAND_Y, z: 90.0, scale: 1.15, species: 'bauhinia' },
    { x: 26.8, y: SAND_Y, z: 89.5, scale: 1.18, species: 'bauhinia' },
    { x: -32.2, y: SAND_Y, z: 72.5, scale: 1.10, species: 'bauhinia' },
    { x: 32.2, y: SAND_Y, z: 70.5, scale: 1.12, species: 'bauhinia' },
    { x: 10.5, y: SAND_Y, z: 4.5, scale: 1.12, species: 'bauhinia' },
    { x: -29.2, y: SAND_Y, z: 5.5, scale: 1.14, species: 'bauhinia' },
    { x: 10.2, y: SAND_Y, z: -21.0, scale: 1.10, species: 'bauhinia' },
    { x: -27.5, y: SAND_Y, z: -17.0, scale: 1.08, species: 'golden' },
    { x: 10.2, y: SAND_Y, z: -50.5, scale: 1.14, species: 'bauhinia' },
    { x: -27.5, y: SAND_Y, z: -56.5, scale: 1.12, species: 'bauhinia' },
    { x: 16.5, y: SAND_Y, z: -76.0, scale: 1.18, species: 'bauhinia' },
    { x: -18.5, y: SAND_Y, z: -83.0, scale: 1.16, species: 'bauhinia' },
    { x: 20.5, y: SAND_Y, z: -91.0, scale: 1.18, species: 'golden' },
    { x: 16.5, y: SAND_Y, z: -109.0, scale: 1.14, species: 'bauhinia' },
    { x: -20.5, y: SAND_Y, z: -109.0, scale: 1.16, species: 'bauhinia' },
    { x: 21.5, y: SAND_Y, z: -120.5, scale: 1.12, species: 'banyan' },
    { x: -19.5, y: SAND_Y + 0.45, z: -158.0, scale: 1.38, species: 'banyan' },
    { x: 10.0, y: SAND_Y + 0.45, z: -158.0, scale: 1.34, species: 'bauhinia' },
    { x: -8.5, y: SAND_Y + 1.05, z: -176.0, scale: 1.42, species: 'camphor' },
    { x: 6.5, y: SAND_Y + 0.85, z: -182.0, scale: 1.32, species: 'bauhinia' },
    { x: -14.5, y: SAND_Y + 0.78, z: -200.0, scale: 1.38, species: 'banyan' },
    { x: 2.0, y: SAND_Y + 1.45, z: -216.0, scale: 1.36, species: 'bauhinia' },
    { x: -10.5, y: SAND_Y + 1.10, z: -232.0, scale: 1.40, species: 'green' },
    { x: 7.5, y: SAND_Y + 0.75, z: -242.0, scale: 1.30, species: 'golden' },
    { x: -6.5, y: SAND_Y + 1.38, z: -262.0, scale: 1.36, species: 'bauhinia' },
    { x: 5.5, y: SAND_Y + 0.85, z: -278.0, scale: 1.32, species: 'camphor' },
    { x: -4.5, y: SAND_Y + 1.20, z: -298.0, scale: 1.38, species: 'banyan' },
    { x: 4.5, y: SAND_Y + 0.85, z: -316.0, scale: 1.28, species: 'bauhinia' },
    { x: -2.0, y: SAND_Y + 0.92, z: -336.0, scale: 1.26, species: 'camphor' },
    { x: 5.0, y: SAND_Y + 0.65, z: -352.0, scale: 1.22, species: 'bauhinia' },
    { x: 2.5, y: SAND_Y + 0.45, z: -370.0, scale: 1.14, species: 'green' },
    { x: 6.2, y: SAND_Y + 0.42, z: -376.0, scale: 1.08, species: 'bauhinia' },
  ];

  const validTrees = treeSpecs.filter(
    (t) => pointInPoly2D(t.x, t.z, poly) && !isReservedFootprint(t.x, t.z, 0.5)
  );
  mountRealisticTreeGroves(group, validTrees, {
    prefix: 'LuobozhouBaliBauhiniaGrove',
    materialLib: materialLib || null,
    trunkObstacle: true,
    trunkExtraObstacle: true,
  });
  for (let i = 0; i < validTrees.length; i++) {
    const t = validTrees[i];
    obstacleBoxes.push({
      id: `lbz_bauhinia_trunk_${i}`,
      lx: t.x,
      lz: t.z,
      halfW: 0.42 * (t.scale || 1),
      halfL: 0.42 * (t.scale || 1),
      yaw: 0,
      yMin: t.y,
      yMax: t.y + 3.2,
      tag: 'tree_trunk',
    });
  }

  // 热带绿篱带（严格避让大门通道、无边泳池东西双侧阶梯 lz∈[53.5,63.5]、主吧、东岸卡座、大舞池、悬崖石阶与岩体！）
  const hedgeSpecs = [
    { x: -19.8, z: 97.6, len: 5.8, yaw: 0.08, h: 1.55 },
    { x: 13.8, z: 97.6, len: 6.4, yaw: -0.08, h: 1.55 },
    { x: -24.0, z: 84.0, len: 10.5, yaw: Math.PI * 0.5, h: 1.65 },
    { x: 24.0, z: 84.0, len: 10.5, yaw: Math.PI * 0.5, h: 1.65 },
    { x: -17.2, z: 92.2, len: 6.2, yaw: 0, h: 1.35 },
    { x: 16.2, z: 92.2, len: 6.2, yaw: 0, h: 1.35 },
    // 无边泳池东西两侧拆分为南北 4 段，彻底打开 lz ∈ [53.5, 63.5] 宽 10m 泳池东西大阶梯入口！
    { x: -30.5, z: 48.0, len: 6.5, yaw: Math.PI * 0.5, h: 1.50 },
    { x: -30.5, z: 69.2, len: 6.5, yaw: Math.PI * 0.5, h: 1.50 },
    { x: 30.5, z: 48.0, len: 6.5, yaw: Math.PI * 0.5, h: 1.50 },
    { x: 30.5, z: 69.2, len: 6.5, yaw: Math.PI * 0.5, h: 1.50 },
    { x: -10.45, z: 7.4, len: 4.4, yaw: 0, h: 1.40 },
    { x: 11.4, z: 7.4, len: 5.2, yaw: 0, h: 1.40 },
    { x: 16.6, z: -2.0, len: 8.2, yaw: Math.PI * 0.5, h: 1.45 },
    { x: 16.6, z: -23.0, len: 8.2, yaw: Math.PI * 0.5, h: 1.45 },
    { x: 16.6, z: -44.0, len: 9.5, yaw: Math.PI * 0.5, h: 1.45 },
    { x: 15.8, z: -64.0, len: 8.5, yaw: Math.PI * 0.5, h: 1.45 },
    { x: -24.5, z: -20.0, len: 5.2, yaw: 0, h: 1.45 },
    { x: -24.5, z: -52.5, len: 5.2, yaw: 0, h: 1.45 },
    { x: -9.8, z: -76.0, len: 6.8, yaw: 0.30, h: 1.45 },
    { x: 7.6, z: -76.0, len: 6.8, yaw: -0.30, h: 1.45 },
    { x: -14.8, z: -96.5, len: 6.8, yaw: 0.16, h: 1.45 },
    { x: 9.6, z: -96.5, len: 7.2, yaw: -0.16, h: 1.45 },
    { x: 17.8, z: -105.0, len: 6.8, yaw: 1.22, h: 1.50 },
    { x: -19.2, z: -109.5, len: 5.5, yaw: -1.22, h: 1.50 },
  ];
  for (let i = 0; i < hedgeSpecs.length; i++) {
    const hs = hedgeSpecs[i];
    const hb = createTropicalHedgeBand({
      length: hs.len,
      depth: 1.25,
      height: hs.h,
      withCurb: true,
      withBougainvillea: true,
      seed: 200 + i,
      mats,
    });
    hb.group.position.set(hs.x, SAND_Y, hs.z);
    hb.group.rotation.y = hs.yaw;
    // 确保花坛台基与灌木全员 obstacle = true（严禁玩家或 NPC 穿入抬升花坛！）
    hb.group.traverse((o) => {
      if (o && o.isMesh) {
        o.userData.obstacle = true;
        o.userData.extraObstacle = true;
      }
    });
    group.add(hb.group);
    obstacleBoxes.push({
      id: `lbz_hedge_band_${i}`,
      lx: hs.x,
      lz: hs.z,
      halfW: hs.len * 0.5 + 0.12,
      halfL: 0.78,
      yaw: hs.yaw,
      yMin: SAND_Y - 0.1,
      yMax: SAND_Y + hs.h + 0.35,
      tag: 'tropical_hedge',
    });
  }

  // 5 组开阔白沙滩口袋躺椅伞座（与全部椰树簇/紫荆树/绿篱净距 >= 4.2m，0 穿模！）
  const pocketDaybeds = [
    { x: -15.5, z: 103.5, yaw: 0.45, col: LUOBOZHOU_PALETTE.turquoise },
    { x: 15.2, z: 102.6, yaw: -0.45, col: LUOBOZHOU_PALETTE.coral },
    { x: 20.5, z: -78.5, yaw: -1.35, col: LUOBOZHOU_PALETTE.turquoise },
    { x: 18.2, z: -92.5, yaw: -1.45, col: LUOBOZHOU_PALETTE.coral },
    { x: -16.8, z: -74.5, yaw: 1.35, col: LUOBOZHOU_PALETTE.turquoise },
  ];
  for (let i = 0; i < pocketDaybeds.length; i++) {
    const db = pocketDaybeds[i];
    const set = createLoungers({ width: 2.15, depth: 2.25, withParasol: true, accentColor: db.col, mats });
    set.position.set(db.x, SAND_Y + 0.05, db.z);
    set.rotation.y = db.yaw;
    group.add(set);
    obstacleBoxes.push({ id: `lbz_garden_daybed_${i}`, lx: db.x, lz: db.z, halfW: 1.25, halfL: 1.25, yaw: db.yaw, yMin: SAND_Y, yMax: SAND_Y + 1.15, tag: 'daybed' });
  }

  const signpost = createDirectionalSignpost(mats);
  signpost.position.set(7.4, SAND_Y + 0.04, 6.2);
  signpost.rotation.y = -0.35;
  group.add(signpost);
  obstacleBoxes.push({ id: 'lbz_signpost', lx: 7.4, lz: 6.2, halfW: 0.34, halfL: 0.34, yaw: 0, yMin: SAND_Y, yMax: SAND_Y + 3.1, tag: 'signpost' });

  // The two markers below the north flight live in the shore group, not on
  // the stairs. Keep their original contact area, clear of the access path.
  for (const x of [-10.2, 4.2]) {
    const z = -97.8;
    const tint = x < ISLAND_FRAME.ZONES.northLighthouse.cx ? 0xff579f : 0x56e9ff;
    const base = new THREE.Mesh(
      mergePartsWithColors(
        [
          cylPart(0.43, 0.51, 0.148, 8, 0, 0.07, 0, 0x354f79),
          cylPart(0.324, 0.388, 0.34, 8, 0, 0.296, 0, 0x1c304e),
          cylPart(0.34, 0.39, 0.11, 8, 0, 0.508, 0, 0x87a7d2),
        ],
        'NorthApproachFoot'
      ),
      mats.club.metal
    );
    base.position.set(x, SAND_Y + 0.04, z);
    base.userData.obstacle = true;
    base.userData.isThinBarrier = true;
    const lens = createBeacon({ height: 0.82, mats, tint });
    lens.position.set(x, SAND_Y + 0.595, z);
    group.add(base, lens);
    obstacleBoxes.push({
      id: `lbz_garden_firebowl_${x}_${z}`,
      lx: x,
      lz: z,
      halfW: 0.56,
      halfL: 0.56,
      yaw: 0,
      yMin: SAND_Y,
      yMax: SAND_Y + 1.4,
      tag: 'north_guide',
    });
  }
  for (const [fx, fz] of [[15.2, -8.8], [15.2, -15.2]]) {
    const fb = createStoneFireBowl({ radius: 0.50, pedestalHeight: 0.54, mats });
    fb.group.position.set(fx, SAND_Y + 0.04, fz);
    group.add(fb.group);
    animatedFireBowls.push(fb);
    obstacleBoxes.push({ id: `lbz_garden_firebowl_${fx}_${fz}`, lx: fx, lz: fz, halfW: 0.56, halfL: 0.56, yaw: 0, yMin: SAND_Y, yMax: SAND_Y + 1.4, tag: 'fire_bowl' });
  }

  const villaGatewayCanopy = createLightRig({ width: 16.0, depth: 5.4, spans: 2, mats });
  villaGatewayCanopy.position.set(22.5, 4.15, -12.0);
  group.add(villaGatewayCanopy);

  const northTrailCanopy = createLightRig({ width: 8.6, depth: 20.0, spans: 3, mats });
  northTrailCanopy.position.set(-2.5, 4.25, -86.0);
  group.add(northTrailCanopy);

  const stoneParts = [];
  const whiteStone = LUOBOZHOU_PALETTE.whiteMarble || 0xfaf8f5;
  const ivoryStone = LUOBOZHOU_PALETTE.stoneLight || 0xf7f4ee;
  const isInsideOccupiedPad = (px, pz) => {
    // 严格跳过篝火圆坛、大舞池圆盘、秋千引桥、记忆墙、北侧/中轴大理石广场，杜绝汀步石共面 Z-fighting！
    if (Math.hypot(px - 0.5, pz - (-36.0)) < 12.2) return true;
    if (Math.hypot(px - (-17.0), pz - (-9.0)) < 8.4) return true;
    if (Math.hypot(px - (-16.5), pz - (-64.0)) < 8.2) return true;
    if (px < -26.8 && pz > -92.2 && pz < -87.8) return true;
    if (px > -10.8 && px < 11.9 && pz > -20.8 && pz < 5.6) return true;
    return false;
  };
  const addSteppingPath = (pts, spacing = 1.6, scale = 1.15, seedBase = 1) => {
    const rnd = seededRand(seedBase * 41);
    const curve = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, SAND_Y + 0.068, z)));
    const n = Math.max(4, Math.round(curve.getLength() / spacing));
    for (let i = 0; i <= n; i++) {
      const p = curve.getPoint(i / n);
      if (isInsideOccupiedPad(p.x, p.z)) continue;
      const tan = curve.getTangent(i / n);
      const rx = (0.72 + rnd() * 0.32) * scale;
      const rz = (0.54 + rnd() * 0.22) * scale;
      const g = new THREE.CylinderGeometry(rx, rx * 1.05, 0.06, 7);
      g.scale(1.0, 1.0, rz / rx);
      stoneParts.push({
        geo: g,
        pos: [p.x, SAND_Y + 0.068, p.z],
        rot: [0, Math.atan2(tan.x, tan.z), 0],
        color: i % 2 === 0 ? whiteStone : ivoryStone,
        disposeSource: true,
      });
    }
  };
  addSteppingPath([[-13.2, -88.2], [-19.5, -89.4], [-26.2, -90.0]], 1.65, 1.08, 301);
  addSteppingPath([[1.5, -2.5], [1.5, -13.0], [1.5, -23.0]], 1.75, 1.18, 303);

  const stonesMesh = new THREE.Mesh(mergePartsWithColors(stoneParts, 'ResortSteppingStones'), mats.toonVertexSolid);
  stonesMesh.receiveShadow = true;
  stonesMesh.userData.walkable = true;
  stonesMesh.userData.obstacle = false; // collision-allow-passthrough: flush white Bali stepping stones
  group.add(stonesMesh);

  // 全部庭院地灯桩严格退让步行道/大舞池/门楼/别墅入口外缘，并 100% 注册实体碰撞盒！
  const bollardCoords = [
    [-9.6, 91.6], [5.0, 91.6],
    [12.0, 4.0], [12.0, -18.0], [12.8, -42.0], [12.0, -64.0],
    [-6.8, -18.0], [-6.8, -52.0],
    [-6.6, -74.0], [2.2, -74.0], [-6.6, -90.0], [2.2, -90.0],
    [-14.5, -87.0], [-23.5, -87.5],
    [18.5, -15.8], [27.5, -15.8],
  ];
  for (let i = 0; i < bollardCoords.length; i++) {
    const [lx, lz] = bollardCoords[i];
    const lamp = createPathBollardLamp(mats);
    lamp.position.set(lx, SAND_Y + 0.04, lz);
    group.add(lamp);
    obstacleBoxes.push({
      id: `lbz_path_bollard_${i}`,
      lx,
      lz,
      halfW: 0.20,
      halfL: 0.20,
      yaw: 0,
      yMin: SAND_Y,
      yMax: SAND_Y + 1.15,
      tag: 'bollard_lamp',
    });
  }

  for (let i = 0; i < 6; i++) {
    const b = [
      { x: -11.5, z: 105.0, yaw: 0.35 },
      { x: 7.2, z: 105.5, yaw: -0.35 },
      { x: 13.9, z: -13.9, yaw: -1.52 },
      { x: -6.2, z: -60.0, yaw: 1.52 },
      { x: 7.2, z: -84.0, yaw: -1.45 },
      { x: -10.5, z: -93.0, yaw: 1.15 },
    ][i];
    const bench = createRiversideBench(mats);
    bench.position.set(b.x, SAND_Y + 0.04, b.z);
    bench.rotation.y = b.yaw;
    group.add(bench);
    addBench(group,b.x+.087*Math.sin(b.yaw),SAND_Y+.605,b.z+.087*Math.cos(b.yaw),b.yaw,1.92,'滨江长椅');
    obstacleBoxes.push({ id: `lbz_driftwood_bench_${i}`, lx: b.x, lz: b.z, halfW: 1.12, halfL: 0.36, yaw: b.yaw, yMin: SAND_Y, yMax: SAND_Y + 0.95, tag: 'bench' });
  }

  // 日光暖白海岸礁石群（明快巴厘岛海岸珊瑚岩质感，避开全部树干与步阶！）
  const boulderParts = [];
  const boulderClusters = [
    { cx: -13.2, cz: 111.5, r: 1.55, n: 4, seed: 1 },
    { cx: 5.8, cz: 110.5, r: 1.45, n: 4, seed: 2 },
    { cx: -34.2, cz: 62.5, r: 1.65, n: 5, seed: 3 },
    { cx: 34.8, cz: 62.5, r: 1.65, n: 5, seed: 4 },
    { cx: 31.8, cz: -75.0, r: 1.75, n: 5, seed: 5 },
    { cx: -28.0, cz: -108.0, r: 1.95, n: 5, seed: 6 },
    { cx: 22.5, cz: -128.0, r: 2.05, n: 5, seed: 7 },
  ];
  const rockCols = [0xebe5da, 0xddd6ca, 0xcfc8bc, 0xf3eee6];
  for (let ci = 0; ci < boulderClusters.length; ci++) {
    const cl = boulderClusters[ci];
    const rnd = seededRand(cl.seed * 73);
    for (let k = 0; k < cl.n; k++) {
      const ang = (k / cl.n) * Math.PI * 2 + rnd() * 0.6;
      const dist = k === 0 ? 0 : cl.r * (0.45 + rnd() * 0.65);
      const rad = cl.r * (k === 0 ? 0.85 : 0.45 + rnd() * 0.38);
      const geo = new THREE.OctahedronGeometry(rad, 1);
      geo.scale(1.18 + rnd() * 0.35, 0.58 + rnd() * 0.28, 0.95 + rnd() * 0.32);
      boulderParts.push({
        geo,
        pos: [cl.cx + Math.cos(ang) * dist, SAND_Y + rad * 0.16, cl.cz + Math.sin(ang) * dist],
        rot: [rnd() * 0.35, rnd() * Math.PI * 2, rnd() * 0.35],
        color: rockCols[(ci + k) % rockCols.length],
        disposeSource: true,
      });
    }
    obstacleBoxes.push({ id: `lbz_coastal_boulder_${ci}`, lx: cl.cx, lz: cl.cz, halfW: cl.r * 1.05, halfL: cl.r * 1.05, yaw: 0, yMin: SAND_Y - 0.5, yMax: SAND_Y + cl.r * 0.9, tag: 'coastal_boulder' });
  }
  const bouldersMesh = new THREE.Mesh(mergePartsWithColors(boulderParts, 'CoastalBoulders'), mats.toonVertexSolid);
  bouldersMesh.castShadow = true;
  bouldersMesh.receiveShadow = true;
  bouldersMesh.userData.obstacle = true;
  bouldersMesh.userData.extraObstacle = true;
  group.add(bouldersMesh);

  return group;
}

// ---------------------------------------------------------------------------
// 5. 导出工厂：createIslandTerrainAndShoreline
// ---------------------------------------------------------------------------
export function createIslandTerrainAndShoreline({ mats: sharedMats = null, materialLib = null } = {}) {
  const ownsMats = !sharedMats;
  const mats = sharedMats || createLuobozhouBarMaterials();

  const group = new THREE.Group();
  group.name = 'LuobozhouIslandTerrainAndShoreline';

  const walkableRects = [];
  const walkableRamps = [];
  const obstacleBoxes = [];
  const animatedVessels = [];
  const animatedFireBowls = [];
  const animatedPoolMats = [];
  const animatedFountains = [];

  const poly = ISLAND_FRAME.LOCAL_POLYGON;
  const perimeter = sampleIslandPerimeter(poly, 5.4);

  const terracesGroup = buildSculptedResortTerraces(poly, mats);
  const skirtMesh = buildShorelineSkirtMesh(perimeter, mats);
  const waveRing = buildTurquoiseShorelineWaveRing(perimeter);
  group.add(terracesGroup, skirtMesh, waveRing.mesh);

  walkableRects.push(
    { id: 'lbz_sand_plateau_south', lx: 0.5, lz: 15.0, halfW: 32.0, halfL: 83.0, yaw: 0, y: SAND_Y + 0.04, surfaceType: 'coral_sand', clampEdges: false },
    { id: 'lbz_sand_plateau_north', lx: -0.5, lz: -93.0, halfW: 28.5, halfL: 25.0, yaw: 0, y: SAND_Y + 0.04, surfaceType: 'coral_sand', clampEdges: false },
    { id: 'lbz_sand_plateau_south_flank_w', lx: -15.5, lz: 104.5, halfW: 8.0, halfL: 6.5, yaw: 0, y: SAND_Y + 0.04, surfaceType: 'coral_sand', clampEdges: false },
    { id: 'lbz_sand_plateau_south_flank_e', lx: 11.5, lz: 104.5, halfW: 12.0, halfL: 6.5, yaw: 0, y: SAND_Y + 0.04, surfaceType: 'coral_sand', clampEdges: false },
    { id: 'lbz_sand_plateau_north_neck', lx: -3.5, lz: -135.0, halfW: 22.0, halfL: 24.0, yaw: 0, y: SAND_Y + 0.04, surfaceType: 'coral_sand', clampEdges: false },
    { id: 'lbz_gatehouse_plaza', lx: -3.0, lz: 96.0, halfW: 5.5, halfL: 4.5, yaw: 0, y: PIER_APPROACH_Y, surfaceType: 'stone_plaza', clampEdges: false }
  );

  const marinaRes = buildBillionaireMarinaAndGatehouse(
    mats,
    materialLib,
    walkableRects,
    walkableRamps,
    obstacleBoxes,
    animatedVessels,
    animatedFireBowls,
    animatedPoolMats,
    animatedFountains
  );
  group.add(marinaRes.group);

  const islandBoardingZone = {
    lx: -10.8,
    ly: PIER_DECK_Y,
    lz: 132.0,
    radius: 6.5,
  };

  let gangwayTarget = 0; // 0 = 收起关闭, 1 = 展开登船
  let gangwayBlend = 0;

  function setIslandGangwayOpen(open = false) {
    gangwayTarget = open ? 1 : 0;
  }

  function updateIslandDepartureBoard(info = {}) {
    marinaRes.departureBoard.updateBoard(info);
  }

  const jungleGroup = buildBillionaireTropicalJungleAndWalkways(
    mats,
    materialLib,
    poly,
    obstacleBoxes,
    animatedFireBowls
  );
  group.add(jungleGroup);

  let curNightMix = 0;
  let curClayMode = false;

  function setNightMix(nightMix = 0) {
    curNightMix = THREE.MathUtils.clamp(Number(nightMix) || 0, 0, 1);
    if (ownsMats) mats.setNightMix(curNightMix);
    waveRing.uniforms.uNightMix.value = curNightMix;
    for (let i = 0; i < animatedPoolMats.length; i++) animatedPoolMats[i].setNightMix(curNightMix);
    for (let i = 0; i < animatedVessels.length; i++) {
      const v = animatedVessels[i];
      if (v.inst && typeof v.inst.update === 'function') {
        if (v.isWatercraft) v.inst.update(0, { nightMix: curNightMix });
        else v.inst.update(0, { nightFactor: curNightMix });
      }
    }
  }

  function setClayMode(isClay = false) {
    curClayMode = Boolean(isClay);
    if (ownsMats) mats.setClayMode(curClayMode);
    waveRing.uniforms.uClayMix.value = curClayMode ? 1.0 : 0.0;
    waveRing.mesh.visible = !curClayMode;
    for (let i = 0; i < animatedPoolMats.length; i++) animatedPoolMats[i].setClayMode(curClayMode);
    for (let i = 0; i < animatedVessels.length; i++) {
      const v = animatedVessels[i];
      if (v.inst && typeof v.inst.setClayMode === 'function') v.inst.setClayMode(curClayMode);
    }
  }

  function update(dt = 0.016, elapsed = 0, nightMix = curNightMix) {
    const safeDt = Math.max(0, Math.min(0.1, Number(dt) || 0));
    const nm = THREE.MathUtils.clamp(Number(nightMix ?? curNightMix) || 0, 0, 1);
    if (Math.abs(nm - curNightMix) > 0.002) setNightMix(nm);

    waveRing.uniforms.uTime.value = elapsed;
    for (let i = 0; i < animatedPoolMats.length; i++) animatedPoolMats[i].setTime(elapsed);
    for (let i = 0; i < animatedFireBowls.length; i++) animatedFireBowls[i].update(elapsed);
    for (let i = 0; i < animatedFountains.length; i++) {
      const f = animatedFountains[i];
      f.core.scale.y = 0.88 + Math.sin(elapsed * 4.5 + f.phase) * 0.16;
      f.group.rotation.y = elapsed * 0.35 + f.phase;
    }
    // 电动伸缩登船廊桥与双翼自动闸门平滑插值（附 0.0025 rad 极微海浪律动确保空间合批器自动识别为动态节点！）
    const lerpRate = Math.min(1, safeDt * 4.2);
    gangwayBlend += (gangwayTarget - gangwayBlend) * lerpRate;
    const microSway = Math.sin(elapsed * 1.45) * 0.0025;
    marinaRes.gangwayPivot.rotation.z = THREE.MathUtils.lerp(-1.46, 0.10, gangwayBlend) + microSway;
    marinaRes.gateLeafN.rotation.y = THREE.MathUtils.lerp(0, 1.38, gangwayBlend) + microSway * 0.8;
    marinaRes.gateLeafS.rotation.y = THREE.MathUtils.lerp(0, -1.38, gangwayBlend) - microSway * 0.8;

    for (let i = 0; i < animatedVessels.length; i++) {
      const v = animatedVessels[i];
      const target = v.rawGroup || v.inst.group;
      target.position.y = v.baseY + Math.sin(elapsed * 1.35 + v.phase) * v.amp;
      target.rotation.z = Math.sin(elapsed * 1.05 + v.phase + 0.7) * 0.018;
      target.rotation.x = Math.cos(elapsed * 0.92 + v.phase) * 0.010;
      if (v.inst && typeof v.inst.update === 'function') {
        if (v.isWatercraft) v.inst.update(safeDt, { nightMix: curNightMix });
        else v.inst.update(safeDt, { nightFactor: curNightMix });
      }
    }
  }

  function dispose() {
    marinaRes.departureBoard.dispose();
    for (let i = 0; i < animatedVessels.length; i++) {
      const v = animatedVessels[i];
      if (v.inst && typeof v.inst.dispose === 'function') v.inst.dispose();
    }
    for (let i = 0; i < animatedPoolMats.length; i++) animatedPoolMats[i].dispose();
    waveRing.mat.dispose();
    if (ownsMats) mats.dispose();
    safeDisposeInstance(group);
  }

  setNightMix(0);

  return {
    group,
    walkableRects,
    walkableRamps,
    obstacleBoxes,
    islandBoardingZone,
    updateIslandDepartureBoard,
    setIslandGangwayOpen,
    update,
    setNightMix,
    setClayMode,
    dispose,
  };
}
