import { addSeat, addBenchRow } from '../../RestSpots.js';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// All dimensions are metres. Parts are merged per material, then instanced per site.
const up = new THREE.Vector3(0, 1, 0);
function box(w, h, d, x, y, z, rx = 0) {
  const g = new RoundedBoxGeometry(w, h, d, 1, Math.min(0.012, h * 0.2, d * 0.15));
  g.rotateX(rx); g.translate(x, y, z);
  return g;
}
function tube(a, b, radius, topRadius = radius, sides = 10) {
  const start = new THREE.Vector3(...a), end = new THREE.Vector3(...b);
  const delta = end.clone().sub(start);
  const g = new THREE.CylinderGeometry(topRadius, radius, delta.length(), sides);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, delta.normalize()));
  g.translate(...start.add(end).multiplyScalar(0.5).toArray());
  return g;
}
function disc(radius, height, y, sides = 24) {
  return new THREE.CylinderGeometry(radius, radius, height, sides).translate(0, y, 0);
}
function merge(parts) {
  const result = mergeGeometries(parts.map(g => g.index ? g.toNonIndexed() : g));
  parts.forEach(g => g.dispose());
  result.computeBoundingBox(); result.computeBoundingSphere();
  return result;
}

export function createCafePrototypes() {
  const metal = [], wood = [], fabric = [], piping = [], glow = [];
  // Separate foot, socket and adjustment collar. The pole passes through the table.
  metal.push(box(0.45, 0.065, 0.45, 0, 0.0325, 0));
  metal.push(tube([0, 0.06, 0], [0, 2.75, 0], 0.026, 0.021, 12));
  metal.push(disc(0.049, 0.07, 0.79, 12), disc(0.045, 0.10, 1.72, 12));
  // A slatted round tabletop, with a steel apron and splayed pedestal feet.
  for (let row = 0; row < 9; row++) {
    const z = (row - 4) * 0.124;
    const length = Math.sqrt(Math.max(0, 0.59 ** 2 - z ** 2)) * 2;
    wood.push(box(length, 0.036, 0.113, 0, 0.754, z));
  }
  metal.push(disc(0.49, 0.025, 0.716), tube([0, 0.08, 0], [0, 0.715, 0], 0.045));
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2 + Math.PI / 4;
    metal.push(tube([0, 0.16, 0], [Math.cos(a) * 0.40, 0.03, Math.sin(a) * 0.40], 0.021));
  }
  // Curved eight-gore canopy, double-sided fabric with an explicit valance and ribs.
  const p = [], uv = [];
  const levels = [[0.035, 2.76], [0.52, 2.67], [1.02, 2.49], [1.44, 2.29]];
  const at = (angle, ring) => {
    const [r, y] = levels[ring];
    // Between the ribs the fabric sags slightly, rather than forming a rigid cone.
    const sag = Math.sin((angle % (Math.PI / 4)) * 4) * 0.024 * ring / 3;
    return [Math.cos(angle) * r, y - sag, Math.sin(angle) * r];
  };
  function quad(a, b, c, d, u0, u1, v0, v1) {
    p.push(...a, ...b, ...c, ...a, ...c, ...d);
    uv.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
  }
  for (let s = 0; s < 64; s++) {
    const a = s * Math.PI * 2 / 64, b = (s + 1) * Math.PI * 2 / 64;
    for (let r = 0; r < levels.length - 1; r++) {
      quad(at(a, r), at(b, r), at(b, r + 1), at(a, r + 1), s / 8, (s + 1) / 8, r / 3, (r + 1) / 3);
    }
    const e0 = at(a, 3), e1 = at(b, 3);
    quad(e0, e1, [e1[0], e1[1] - 0.105, e1[2]], [e0[0], e0[1] - 0.105, e0[2]], s / 8, (s + 1) / 8, 1, 1.1);
  }
  const cloth = new THREE.BufferGeometry();
  cloth.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  cloth.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  cloth.computeVertexNormals(); fabric.push(cloth);
  for (let k = 0; k < 8; k++) {
    const angle = k * Math.PI / 4;
    const points = levels.map(([r, y]) => [Math.cos(angle) * r, y - 0.025, Math.sin(angle) * r]);
    for (let j = 0; j < points.length - 1; j++) metal.push(tube(points[j], points[j + 1], 0.010, 0.007, 6));
    metal.push(tube([0, 1.96, 0], points[2], 0.008, 0.007, 6));
    const edge = at(angle, 3), next = at(angle + Math.PI / 4, 3);
    piping.push(tube([edge[0], edge[1] - 0.105, edge[2]], [next[0], next[1] - 0.105, next[2]], 0.005, 0.005, 5));
  }
  metal.push(disc(0.063, 0.11, 1.96, 12), disc(0.053, 0.04, 2.78, 12));
  // Small rechargeable table lamp, shade over a recessed warm diffuser.
  metal.push(disc(0.05, 0.012, 0.784).translate(0.33, 0, 0.18));
  metal.push(tube([0.33, 0.79, 0.18], [0.33, 0.89, 0.18], 0.010));
  metal.push(disc(0.073, 0.018, 0.918).translate(0.33, 0, 0.18));
  glow.push(disc(0.054, 0.027, 0.894).translate(0.33, 0, 0.18));
  return { metal: merge(metal), wood: merge(wood), fabric: merge(fabric), piping: merge(piping), glow: merge(glow) };
}

export function createChairPrototypes(barHeight = false) {
  const metal = [], wood = [];
  const seat = barHeight ? 0.68 : 0.455;
  for (const x of [-0.19, 0.19]) {
    for (const z of [-0.18, 0.18]) {
      metal.push(tube([x * 1.12, 0.018, z * 1.15], [x, seat - 0.035, z], 0.015, 0.012));
    }
    metal.push(tube([x, seat - 0.04, -0.22], [x, seat - 0.04, 0.22], 0.014));
    if (!barHeight) {
      metal.push(tube([x, seat - 0.03, 0.18], [x, 0.86, 0.265], 0.013));
      // Curved arm/support rather than a solid barrel stool.
      metal.push(tube([x * 1.20, seat + 0.15, -0.12], [x * 1.20, seat + 0.15, 0.20], 0.012));
      metal.push(tube([x, seat - 0.02, -0.12], [x * 1.20, seat + 0.15, -0.12], 0.011));
    }
  }
  for (let i = 0; i < 5; i++) wood.push(box(0.445, 0.027, 0.071, 0, seat, (i - 2) * 0.081));
  if (!barHeight) {
    for (let i = 0; i < 3; i++) wood.push(box(0.44, 0.068, 0.022, 0, 0.66 + i * 0.087, 0.22 + i * 0.018, 0.20));
  } else {
    for (const z of [-0.19, 0.19]) metal.push(tube([-0.19, 0.25, z], [0.19, 0.25, z], 0.012));
    for (const x of [-0.19, 0.19]) metal.push(tube([x, 0.25, -0.19], [x, 0.25, 0.19], 0.012));
  }
  return { metal: merge(metal), wood: merge(wood) };
}

export function createBenchPrototypes() {
  const metal = [], wood = [];
  // Local X is the seat depth, local Z follows the existing promenade.
  for (const z of [-0.78, 0.78]) {
    for (const x of [-0.21, 0.21]) {
      metal.push(tube([x, 0.025, z], [x * 0.85, 0.435, z], 0.028, 0.022));
      metal.push(box(0.14, 0.025, 0.14, x, 0.0125, z));
    }
    metal.push(tube([-0.23, 0.41, z], [0.23, 0.41, z], 0.022));
    metal.push(tube([-0.22, 0.41, z], [-0.29, 0.86, z], 0.020));
  }
  for (let i = 0; i < 5; i++) wood.push(box(0.087, 0.034, 2.18, (i - 2) * 0.099, 0.46, 0));
  for (let i = 0; i < 3; i++) wood.push(box(0.034, 0.085, 2.18, -0.245 - i * 0.014, 0.64 + i * 0.094, 0));
  return { metal: merge(metal), wood: merge(wood) };
}

export function createBollardPrototypes() {
  const metal = [disc(0.102, 0.028, 0.014, 16), disc(0.074, 0.73, 0.393, 16)];
  metal.push(disc(0.085, 0.025, 0.77, 16), disc(0.096, 0.035, 0.895, 16));
  for (let i = 0; i < 3; i++) metal.push(disc(0.088, 0.012, 0.802 + i * 0.031, 16));
  for (const angle of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
    metal.push(disc(0.008, 0.012, 0.032, 6).translate(Math.cos(angle) * 0.077, 0, Math.sin(angle) * 0.077));
  }
  return { metal: merge(metal), glow: disc(0.067, 0.10, 0.832, 16) };
}

function instanced(geometry, material, placements, name, group, colorFn) {
  if (!placements.length) { geometry.dispose(); return null; }
  const mesh = new THREE.InstancedMesh(geometry, material, placements.length);
  mesh.name = name;
  const object = new THREE.Object3D(), color = new THREE.Color();
  placements.forEach((p, i) => {
    object.position.set(p.x, p.y, p.z); object.rotation.set(0, p.rotY || 0, 0);
    object.updateMatrix(); mesh.setMatrixAt(i, object.matrix);
    if (colorFn) mesh.setColorAt(i, color.setHex(colorFn(p, i)));
  });
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.computeBoundingSphere(); mesh.computeBoundingBox(); group.add(mesh);
  return mesh;
}

export function createSampleFurnitureMaterials(materialLib) {
  const metal = new THREE.MeshStandardMaterial({ color: 0x343b38, roughness: 0.66, metalness: 0.30 });
  function localWood(axis) {
    const material = materialLib.createSurfaceMaterial('wood', { color: 0x9b7957, roughness: 0.77, metalness: 0 });
    const compile = material.onBeforeCompile;
    material.onBeforeCompile = (shader, renderer) => {
      compile(shader, renderer);
      shader.vertexShader = shader.vertexShader
        .replace('vPbrWorldPos = pbrWp.xyz;', `vPbrWorldPos = transformed.${axis};`)
        .replace('vPbrWorldNormal = inverseTransformDirection( transformedNormal, viewMatrix );', `vPbrWorldNormal = normalize( objectNormal.${axis} );`);
    };
    material.customProgramCacheKey = () => `fengqing_local_wood_${axis}_v1`;
    return material;
  }
  const wood = localWood('xyz'), benchWood = localWood('zxy');
  const weaveData = new Uint8Array(64 * 64 * 4);
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      const i = (y * 64 + x) * 4;
      const over = ((x >> 2) + (y >> 2)) % 2;
      const fibre = 174 + 23 * Math.cos((over ? x : y) * Math.PI / 2);
      weaveData[i] = fibre;
      weaveData[i + 1] = 236 + (fibre - 174) * 0.15;
      weaveData[i + 2] = fibre; weaveData[i + 3] = 255;
    }
  }
  const weave = new THREE.DataTexture(weaveData, 64, 64, THREE.RGBAFormat);
  weave.wrapS = weave.wrapT = THREE.RepeatWrapping;
  weave.repeat.set(28, 12); weave.generateMipmaps = true;
  weave.minFilter = THREE.LinearMipmapLinearFilter; weave.needsUpdate = true;
  const fabric = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.98, roughnessMap: weave,
    bumpMap: weave, bumpScale: 0.001, metalness: 0, side: THREE.DoubleSide });
  const trim = new THREE.MeshStandardMaterial({ color: 0xc9c0a8, roughness: 0.95, side: THREE.DoubleSide });
  const sync = mode => {
    const clay = mode === 'clay';
    metal.color.setHex(clay ? 0x99948a : 0x343b38);
    wood.color.setHex(clay ? 0xd8d0c2 : 0x9b7957);
    benchWood.color.copy(wood.color);
    trim.color.setHex(clay ? 0xe6e0d5 : 0xc9c0a8);
  };
  sync(materialLib.mode);
  const off = materialLib.onModeChange(sync);
  return { metal, wood, benchWood, fabric, trim, dispose() { off(); weave.dispose(); [metal, wood, benchWood, fabric, trim].forEach(m => m.dispose()); } };
}

export function createSampleDining(spots, pack, glowMaterial) {
  const group = new THREE.Group(); group.name = 'FengqingSampleDining';
  const prototype = createCafePrototypes(), chairs = createChairPrototypes();
  const tables = spots.map((p, i) => ({ ...p, rotY: i * 0.55 }));
  const seats = tables.flatMap((p, i) => Array.from({ length: 3 }, (_, k) => {
    const angle = i * 0.6 + k * Math.PI * 2 / 3;
    return { x: p.x + Math.cos(angle) * 1.0, y: p.y, z: p.z + Math.sin(angle) * 1.0, rotY: Math.PI / 2 - angle };
  }));
  instanced(prototype.metal, pack.metal, tables, 'SampleCafeFrames', group);
  instanced(prototype.wood, pack.wood, tables, 'SampleSlattedTabletops', group);
  // Restrained pigments: clay red / unbleached linen / grey sage.
  const palette = [0xa66f54, 0xd7cdb4, 0x748574];
  instanced(prototype.fabric, pack.fabric, tables, 'SampleFabricCanopies', group, (_, i) => palette[i % 3]);
  instanced(prototype.piping, pack.trim, tables, 'SampleUmbrellaPiping', group);
  const lamp = instanced(prototype.glow, glowMaterial, tables, 'SampleCafeDiffusers', group);
  if (lamp) lamp.castShadow = false;
  for (const p of seats) addSeat(group, p.x, p.y + 0.477, p.z, p.rotY + Math.PI, '露台餐椅');
  instanced(chairs.metal, pack.metal, seats, 'SampleChairFrames', group);
  instanced(chairs.wood, pack.wood, seats, 'SampleChairSlats', group);
  group.userData.counts = { tables: tables.length, chairs: seats.length };
  group.userData.dispose = () => group.traverse(o => { if (o.isMesh) o.geometry.dispose(); });
  return group;
}

export function createSampleBenches(placements, pack) {
  const group = new THREE.Group(); group.name = 'FengqingSampleBenches';
  const prototype = createBenchPrototypes();
  addBenchRow(group, placements, 0.477, 2.18, '风情港长椅', Math.PI / 2);
  instanced(prototype.metal, pack.metal, placements, 'SampleBenchFrames', group);
  instanced(prototype.wood, pack.benchWood, placements, 'SampleBenchSlats', group);
  return group;
}

export function createSampleBollards(placements, pack, glowMaterial) {
  const group = new THREE.Group(); group.name = 'FengqingSampleBollards';
  const prototype = createBollardPrototypes();
  instanced(prototype.metal, pack.metal, placements, 'SampleBollardHousings', group);
  const glow = instanced(prototype.glow, glowMaterial, placements, 'SampleBollardDiffusers', group);
  if (glow) glow.castShadow = false;
  return group;
}
