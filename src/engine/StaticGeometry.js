import * as THREE from 'three';
import { TrianglePositions } from './TrianglePositions.js';

// 紧密排列的静态顶点只求一次包围盒。以盒心到最远顶点的距离为半径，保持原有视锥裁剪边界。
export function setStaticBounds(geometry) {
  const pos = geometry.attributes.position;
  if (!pos || pos.itemSize !== 3 || pos.normalized || pos.isInterleavedBufferAttribute ||
      !(pos.array instanceof Float32Array) || pos.count * 3 !== pos.array.length || geometry.morphAttributes.position) {
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return;
  }
  const p = pos.array;
  const box = geometry.boundingBox ?? new THREE.Box3();
  const sphere = geometry.boundingSphere ?? new THREE.Sphere();
  box.setFromArray(p);
  const center = box.getCenter(sphere.center);
  let far = 0;
  for (let i = 0; i < p.length; i += 3) {
    const dx = center.x - p[i];
    const dy = center.y - p[i + 1];
    const dz = center.z - p[i + 2];
    far = Math.max(far, dx * dx + dy * dy + dz * dz);
  }
  sphere.radius = Math.sqrt(far);
  geometry.boundingBox = box;
  geometry.boundingSphere = sphere;
}

// 建筑收集器的每个三角形独占三个顶点。同面法线只需计算一次。
// 叉积先舍入到 Float32 再归一化，与 Three.js 写回 normal 属性的精度及退化面处理一致。
export function makeFlatTriangles(positions) {
  return makePackedFlatTriangles(
    positions instanceof TrianglePositions ? positions.toFloat32Array() : new Float32Array(positions)
  );
}

// 调用方已经按最终顺序独立分配好顶点，直接写入几何体。
export function makePackedFlatTriangles(positions) {
  const geometry = new THREE.BufferGeometry();
  const position = new THREE.BufferAttribute(positions, 3);
  geometry.setAttribute('position', position);
  const p = position.array;
  if (p.length % 9 !== 0) throw new RangeError('建筑收集器中存在不完整的三角形');
  const normals = new Float32Array(p.length);
  for (let i = 0; i < p.length; i += 9) {
    const ax = p[i] - p[i + 3], ay = p[i + 1] - p[i + 4], az = p[i + 2] - p[i + 5];
    const cx = p[i + 6] - p[i + 3], cy = p[i + 7] - p[i + 4], cz = p[i + 8] - p[i + 5];
    const x = Math.fround(cy * az - cz * ay);
    const y = Math.fround(cz * ax - cx * az);
    const z = Math.fround(cx * ay - cy * ax);
    const inv = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
    normals[i] = normals[i + 3] = normals[i + 6] = x * inv;
    normals[i + 1] = normals[i + 4] = normals[i + 7] = y * inv;
    normals[i + 2] = normals[i + 5] = normals[i + 8] = z * inv;
  }
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.attributes.normal.needsUpdate = true;
  setStaticBounds(geometry);
  return geometry;
}
