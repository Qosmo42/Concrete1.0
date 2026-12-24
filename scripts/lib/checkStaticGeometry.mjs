import assert from 'node:assert/strict';
import * as THREE from 'three';
import { makeFlatTriangles, setStaticBounds } from '../../src/engine/StaticGeometry.js';
import { createRoadBuckets, createRoadMeshWriter } from '../../src/map/layers/RoadSurfaceMesh.js';
import { createPeakSurfaceQuery } from '../../src/map/landmarks/maanshan-yufeng/PeakSurface.js';

export function checkStaticGeometry() {
  let seed = 31;
  const sample = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const raw = Array.from({ length: 18000 }, () => (sample() - 0.5) * 8000);
  raw.fill(0, 0, 9);
  const ref = new THREE.BufferGeometry();
  ref.setAttribute('position', new THREE.Float32BufferAttribute(raw, 3));
  ref.computeVertexNormals();
  ref.computeBoundingBox();
  ref.computeBoundingSphere();
  const geo = makeFlatTriangles(raw);
  assert.deepEqual(geo.attributes.normal.array, ref.attributes.normal.array);
  assert.deepEqual(geo.boundingBox, ref.boundingBox);
  assert.deepEqual(geo.boundingSphere, ref.boundingSphere);
  // 变形目标需要保留 Three.js 对最大范围的估算。
  geo.morphAttributes.position = [new THREE.Float32BufferAttribute(raw.map((x) => x * 2), 3)];
  ref.morphAttributes.position = geo.morphAttributes.position;
  setStaticBounds(geo);
  ref.computeBoundingBox();
  ref.computeBoundingSphere();
  assert.deepEqual(geo.boundingBox, ref.boundingBox);
  assert.deepEqual(geo.boundingSphere, ref.boundingSphere);
}

export function checkRoadPages() {
  const mat = new THREE.MeshBasicMaterial();
  mat.map = new THREE.Texture();
  const root = new THREE.Group();
  const write = createRoadMeshWriter(root, { get: () => mat });
  const { curb } = createRoadBuckets();
  assert.throws(() => curb.push(0, 1, 2), RangeError);
  assert.equal(write(curb, 'curb', 'empty'), null);
  // 在相邻两页的交界处各写一半四边形。检验正反两种三角绕序、页边界及 32 位索引。
  for (const reversed of [false, true]) {
    curb.push(0, 1, 0, 1, 1, 0, 0, 1, 1);
    const page = curb.pages[0].length / 9;
    const prefix = 3 * page - 1;
    for (let i = 1; i < prefix; i++) curb.push(i, 1, 0, i + 1, 1, 0, i, 1, 1);
    const x = prefix;
    if (reversed) {
      curb.push(x, 0, 0, x + 1, 0, 1, x, 0, 1);
      curb.push(x, 0, 0, x + 1, 0, 0, x + 1, 0, 1);
    } else {
      curb.push(x, 0, 0, x, 0, 1, x + 1, 0, 1);
      curb.push(x, 0, 0, x + 1, 0, 1, x + 1, 0, 0);
    }
    const { geometry: g } = write(curb, 'curb', 'road');
    const v = prefix * 3;
    assert.equal(g.attributes.position.count, v + 4);
    assert.equal(g.attributes.uv.count, v + 4);
    assert.equal(g.attributes.normal.getY(v), reversed ? -1 : 1);
    assert.equal(g.attributes.position.getX(v + 3), x + 1);
    assert.equal(g.attributes.position.getZ(v + 3), 0);
    assert.ok(g.index.array instanceof Uint32Array);
    assert.deepEqual([...g.index.array.slice(-6)], [v, v + 1, v + 2, v, reversed ? v + 3 : v + 2, reversed ? v + 1 : v + 3]);
    assert.equal(curb.count, 0);
    assert.equal(curb.pages.length, 0);
  }
}

export function checkPeakSurface() {
  const square = (y) => makeFlatTriangles([
    -12, y, -12, -12, y, 12, 12, y + 1, 12,
    -12, y, -12, 12, y + 1, 12, 12, y, -12,
  ]);
  const rocks = [THREE.FrontSide, THREE.DoubleSide, THREE.BackSide].map((side, i) => {
    const mesh = new THREE.Mesh(square(2 * i), new THREE.MeshBasicMaterial({ side }));
    mesh.name = 'rock-' + i;
    return mesh;
  });
  const moved = new THREE.Mesh(square(1), new THREE.MeshBasicMaterial());
  moved.position.set(-10, 4, 6);
  moved.name = 'translated';
  moved.updateMatrixWorld(true);
  rocks.push(moved);
  const picker = createPeakSurfaceQuery(rocks);
  const ray = new THREE.Raycaster();
  ray.ray.direction.set(0, -1, 0);
  const coords = [-24, -18, -12.0001, -12, -10, -6, -3, -0.00001, 0, 0.1, 6, 11, 12, 12.0001, 18];
  for (const x of coords) {
    for (const z of coords) {
      ray.ray.origin.set(x, 128, z);
      const h = ray.intersectObjects(rocks, false)[0];
      assert.deepEqual(picker(x, z), h ? { y: h.point.y, meshName: h.object.name, normalY: h.face.normal.y } : null);
    }
  }
  assert.ok(rocks.every((rock) => !rock.geometry.index));
}
