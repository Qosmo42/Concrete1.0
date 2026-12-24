import * as THREE from 'three';

const identity = new THREE.Matrix4();
const cell = (v) => Math.floor(v / 6);
const key = (i, j) => i + ',' + j;

// 立鱼峰的三层山壳在造林时已固定，使用世界坐标的独立三角形。
// 只缩小待测三角形的集合。保留原材质、绕序和命中排序，交给 Three.js 完成相交测试。
function indexRock(mesh) {
  const g = mesh.geometry;
  const p = g.attributes.position;
  if (!mesh.matrixWorld.equals(identity) || g.index || g.morphAttributes.position || Array.isArray(mesh.material) ||
      !g.boundingSphere || !p || p.itemSize !== 3 || p.count % 3 || p.normalized || p.isInterleavedBufferAttribute ||
      !(p.array instanceof Float32Array) || g.drawRange.start || g.drawRange.count < p.count) return () => mesh;

  const cells = new Map();
  const a = p.array;
  for (let v = 0; v < p.count; v += 3) {
    const i = v * 3;
    const x0 = cell(Math.min(a[i], a[i + 3], a[i + 6]) - 1e-6);
    const x1 = cell(Math.max(a[i], a[i + 3], a[i + 6]) + 1e-6);
    const z0 = cell(Math.min(a[i + 2], a[i + 5], a[i + 8]) - 1e-6);
    const z1 = cell(Math.max(a[i + 2], a[i + 5], a[i + 8]) + 1e-6);
    if (![x0, x1, z0, z1].every(Number.isSafeInteger) ||
        (x1 - x0 + 1) * (z1 - z0 + 1) > 1024) return () => mesh;
    for (let x = x0; x <= x1; x++) {
      for (let z = z0; z <= z1; z++) {
        const id = key(x, z);
        let ids = cells.get(id);
        if (!ids) cells.set(id, (ids = []));
        ids.push(v, v + 1, v + 2);
      }
    }
  }
  // 临时网格只参与本轮同步采样，不加入场景，也不改动原网格的索引或裁剪范围。
  const region = new THREE.BufferGeometry().setAttribute('position', p);
  region.boundingSphere = g.boundingSphere;
  const proxy = new THREE.Mesh(region, mesh.material);
  proxy.name = mesh.name;
  proxy.layers.mask = mesh.layers.mask;
  return (id) => {
    const indices = cells.get(id);
    if (!indices) return null;
    region.setIndex(indices);
    if (Array.isArray(indices)) cells.set(id, region.index);
    return proxy;
  };
}

export function createPeakSurfaceQuery(rocks) {
  const lookup = rocks.map(indexRock);
  const ray = new THREE.Raycaster();
  ray.ray.direction.set(0, -1, 0);
  const candidates = [];
  return (x, z) => {
    const id = key(cell(x), cell(z));
    candidates.length = 0;
    for (const find of lookup) {
      const mesh = find(id);
      if (mesh) candidates.push(mesh);
    }
    ray.ray.origin.set(x, 128, z);
    const hit = ray.intersectObjects(candidates, false)[0];
    return hit ? { y: hit.point.y, meshName: hit.object.name, normalY: hit.face?.normal.y ?? 1 } : null;
  };
}
