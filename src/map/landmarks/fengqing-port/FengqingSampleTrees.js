import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function randomGenerator(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

function branch(a, b, base, tip, detail = 10) {
  const start = new THREE.Vector3(...a), end = new THREE.Vector3(...b);
  const delta = end.clone().sub(start);
  const geometry = new THREE.CylinderGeometry(tip, base, delta.length(), detail, 3);
  const positions = geometry.attributes.position;
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i), z = positions.getZ(i);
    const angle = Math.atan2(z, x);
    const furrow = 1 + Math.sin(angle * 7 + positions.getY(i) * 0.4) * 0.065;
    positions.setX(i, x * furrow); positions.setZ(i, z * furrow);
  }
  geometry.computeVertexNormals();
  geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize()));
  geometry.translate(...start.add(end).multiplyScalar(0.5).toArray());
  return geometry;
}

function makeTreeStructure() {
  const branches = [], lobes = [];
  const fork = [0.06, 1.85, -0.03];
  branches.push(branch([0, 0, 0], fork, 0.16, 0.105, 16));
  const leader = [0.18, 3.45, 0.12];
  branches.push(branch(fork, leader, 0.095, 0.044, 12));
  branches.push(branch(leader, [-0.16, 4.75, 0.05], 0.044, 0.009, 8));
  // A flared root collar gives the trunk an actual meeting with the planting bed.
  for (let k = 0; k < 5; k++) {
    const a = k * Math.PI * 2 / 5;
    branches.push(branch([Math.cos(a) * 0.28, 0.03, Math.sin(a) * 0.28], [0, 0.36, 0], 0.042, 0.07, 7));
  }
  for (let k = 0; k < 8; k++) {
    const angle = k * 2.39996;
    const reach = 0.85 + (k % 3) * 0.19;
    const origin = [0.06 + (k % 3) * 0.035, 1.78 + (k % 4) * 0.38, -0.03 + (k % 2) * 0.04];
    const end = [Math.cos(angle) * reach, 2.85 + (k % 4) * 0.34, Math.sin(angle) * reach];
    branches.push(branch(origin, end, 0.072, 0.035, 9));
    for (const sign of [-1, 1]) {
      const a = angle + sign * 0.42;
      const tip = [end[0] + Math.cos(a) * 0.78, end[1] + 0.48 + (k % 2) * 0.20, end[2] + Math.sin(a) * 0.78];
      branches.push(branch(end, tip, 0.031, 0.010, 7));
      lobes.push({ center: tip, radius: 0.66 + (k % 3) * 0.09 });
      const twig = [tip[0] + Math.cos(a + 0.7) * 0.28, tip[1] + 0.40, tip[2] + Math.sin(a + 0.7) * 0.28];
      branches.push(branch(tip, twig, 0.010, 0.003, 5));
    }
  }
  lobes.push({ center: [-0.16, 4.8, 0.05], radius: 0.80 });
  const pieces = branches.map(g => g.toNonIndexed());
  const trunk = mergeGeometries(pieces);
  [...branches, ...pieces].forEach(g => g.dispose());
  return { trunk, lobes };
}

function makeFoliage(lobes, leavesPerLobe, blossom) {
  const random = randomGenerator(5124);
  const positions = [], colors = [];
  const center = new THREE.Vector3(), point = new THREE.Vector3(), direction = new THREE.Vector3();
  const quaternion = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  const color = new THREE.Color();
  for (const lobe of lobes) {
    for (let i = 0; i < leavesPerLobe; i++) {
      const angle = random() * Math.PI * 2, y = random() * 2 - 1;
      const rim = Math.sqrt(1 - y * y), radius = lobe.radius * (0.38 + random() * 0.62);
      center.set(lobe.center[0] + Math.cos(angle) * rim * radius,
        lobe.center[1] + y * radius * 0.72, lobe.center[2] + Math.sin(angle) * rim * radius);
      direction.set(Math.cos(angle) * 0.60, random() * 0.9 + 0.12, Math.sin(angle) * 0.60).normalize();
      quaternion.setFromUnitVectors(up, direction);
      // Far foliage uses fewer, wider leaf sprays. Both levels retain open silhouettes.
      const size = leavesPerLobe < 100 ? 0.16 + random() * 0.11 : 0.065 + random() * 0.075;
      const w = size * 0.47, l = size;
      const edge = [[0, 0, -l], [-w * 0.85, 0, -l * 0.38], [-w, 0.005, l * 0.24],
        [0, 0.012, l], [w, 0.005, l * 0.24], [w * 0.85, 0, -l * 0.38]];
      const vertices = edge.flatMap((v, j) => [v, edge[(j + 1) % edge.length], [0, size * 0.12, 0]]);
      const pigment = random();
      color.setHex(blossom && pigment < 0.12 ? 0xb57e94 : pigment < 0.38 ? 0x486344 : pigment < 0.76 ? 0x617447 : 0x7d8951);
      color.multiplyScalar(0.77 + random() * 0.30 + (y + 1) * 0.06);
      for (const vertex of vertices) {
        point.set(...vertex).applyQuaternion(quaternion).add(center);
        positions.push(point.x, point.y, point.z); colors.push(color.r, color.g, color.b);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals(); geometry.computeBoundingSphere(); geometry.computeBoundingBox();
  return geometry;
}

/** A small local grove with two leaf-density levels, sharing geometry and draw calls. */
export function createSampleTrees(placements, materialLib, name = 'FengqingSampleTrees') {
  const group = new THREE.Group(); group.name = name;
  if (!placements.length) return group;
  const structure = makeTreeStructure();
  const bark = new THREE.MeshStandardMaterial({ color: 0x756856, roughness: 0.94, metalness: 0 });
  const leaves = new THREE.MeshStandardMaterial({ vertexColors: true, color: 0xffffff, roughness: 0.93, side: THREE.DoubleSide });
  const center = placements.reduce((a, p) => a.add(new THREE.Vector3(p.x, p.y, p.z)), new THREE.Vector3()).multiplyScalar(1 / placements.length);
  group.position.copy(center);
  const meshes = [];
  const lowQuality = typeof window !== 'undefined' && /mobile/i.test(window.location.search + navigator.userAgent);
  const object = new THREE.Object3D();
  function mesh(geometry, material, meshName) {
    const result = new THREE.InstancedMesh(geometry, material, placements.length);
    result.name = meshName;
    placements.forEach((p, i) => {
      object.position.set(p.x - center.x, p.y - center.y, p.z - center.z);
      object.rotation.set(0, p.rotY ?? i * 1.79, 0);
      const scale = p.scale ?? 1;
      object.scale.set(scale, scale, scale); object.updateMatrix(); result.setMatrixAt(i, object.matrix);
    });
    result.castShadow = result.receiveShadow = true;
    result.computeBoundingSphere(); result.computeBoundingBox(); meshes.push(result);
    return result;
  }
  group.add(mesh(structure.trunk, bark, `${name}Branches`));
  const lod = new THREE.LOD(); lod.name = `${name}LeafLOD`;
  lod.addLevel(mesh(makeFoliage(structure.lobes, 200, false), leaves, `${name}LeavesNear`), 0);
  lod.addLevel(mesh(makeFoliage(structure.lobes, 48, false), leaves, `${name}LeavesFar`), lowQuality ? 18 : 55, 0.12);
  group.add(lod);
  const sync = mode => {
    const clay = mode === 'clay';
    bark.color.setHex(clay ? 0xc5bfb3 : 0x756856);
    leaves.color.setHex(clay ? 0xd9ddd0 : 0xffffff); leaves.vertexColors = !clay; leaves.needsUpdate = true;
  };
  sync(materialLib.mode);
  const off = materialLib.onModeChange(sync);
  group.userData.sampleTrees = placements.map(p => ({ ...p }));
  group.userData.dispose = () => {
    off(); meshes.forEach(m => m.geometry.dispose()); bark.dispose(); leaves.dispose();
  };
  return group;
}
