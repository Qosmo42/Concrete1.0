import * as THREE from 'three';

// 定点坐标只用于判定重合。线段始终读原浮点坐标，避免白膜模式下轮廓出现缝隙。
// 散列表只记录代表顶点的索引，发生哈希冲突时逐轴核对，等价于 4 位小数字符串键。
function weldVertices(position) {
  const count = position.length / 3;
  const size = 2 ** Math.ceil(Math.log2(count * 2));
  const mask = size - 1;
  const slots = new Int32Array(size).fill(-1);
  const ids = new Int32Array(count);
  for (let i = 0; i < count; i++) {
    const x = Math.round(position[3 * i] * 10000);
    const y = Math.round(position[3 * i + 1] * 10000);
    const z = Math.round(position[3 * i + 2] * 10000);
    const hash = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791);
    let slot = (hash ^ (hash >>> 16)) & mask;
    while (slots[slot] !== -1) {
      const idx = slots[slot] * 3;
      if (Math.round(position[idx] * 10000) === x &&
          Math.round(position[idx + 1] * 10000) === y &&
          Math.round(position[idx + 2] * 10000) === z) break;
      slot = (slot + 1) & mask;
    }
    if (slots[slot] < 0) slots[slot] = i;
    ids[i] = slots[slot];
  }
  return ids;
}

const nextCorner = (edge) => edge % 3 === 2 ? edge - 2 : edge + 1;

/**
 * 批量地标折痕线。按三角形遍历顺序记录有向边的邻接表，保留反向边配对、
 * 同向边去重、未配对边收尾及原始线段顺序。非常规缓冲仍交给 Three.js。
 */
export function createCreaseEdges(geometry, thresholdAngle = 24) {
  const pos = geometry?.attributes?.position;
  const index = geometry?.index;
  const count = index?.count ?? pos?.count ?? 0;
  if (!pos || pos.itemSize !== 3 || pos.isInterleavedBufferAttribute || pos.normalized ||
      !(pos.array instanceof Float32Array) || pos.isFloat16BufferAttribute ||
      index?.isInterleavedBufferAttribute || index?.normalized || count < 36 || count % 3 !== 0) {
    return new THREE.EdgesGeometry(geometry, thresholdAngle);
  }

  const coords = pos.array;
  const ids = weldVertices(coords);
  const idx = index?.array;
  const vertex = (i) => idx ? idx[i] : i;
  const heads = new Int32Array(pos.count).fill(-1);
  const next = new Int32Array(count);
  const state = new Uint8Array(count); // 0 忽略，1 边界，2 已配对
  const normals = new Float64Array(count);
  const keep = new Uint32Array(count);
  const limit = Math.cos(THREE.MathUtils.DEG2RAD * thresholdAngle);
  const tri = new THREE.Triangle();
  const normal = new THREE.Vector3();
  let length = 0;

  function find(from, to) {
    for (let e = heads[from]; e !== -1; e = next[e]) {
      if (ids[vertex(nextCorner(e))] === to) return e;
    }
    return -1;
  }

  for (let t = 0; t < count; t += 3) {
    const a = vertex(t), b = vertex(t + 1), c = vertex(t + 2);
    if (ids[a] === ids[b] || ids[b] === ids[c] || ids[c] === ids[a]) continue;
    tri.a.fromArray(coords, 3 * a);
    tri.b.fromArray(coords, 3 * b);
    tri.c.fromArray(coords, 3 * c);
    tri.getNormal(normal);
    normals[t] = normal.x;
    normals[t + 1] = normal.y;
    normals[t + 2] = normal.z;
    for (let e = t; e < t + 3; e++) {
      const from = ids[vertex(e)], to = ids[vertex(nextCorner(e))];
      const opposite = find(to, from);
      if (opposite !== -1 && state[opposite] === 1) {
        const offset = opposite - opposite % 3;
        const dot = normal.x * normals[offset] + normal.y * normals[offset + 1] + normal.z * normals[offset + 2];
        if (dot <= limit) keep[length++] = e;
        state[opposite] = 2;
      } else if (find(from, to) === -1) {
        next[e] = heads[from];
        heads[from] = e;
        state[e] = 1;
      }
    }
  }
  for (let e = 0; e < count; e++) {
    if (state[e] === 1) keep[length++] = e;
  }

  const data = new Float32Array(6 * length);
  for (let i = 0; i < length; i++) {
    const e = keep[i];
    const a = 3 * vertex(e), b = 3 * vertex(nextCorner(e));
    data[6 * i] = coords[a];
    data[6 * i + 1] = coords[a + 1];
    data[6 * i + 2] = coords[a + 2];
    data[6 * i + 3] = coords[b];
    data[6 * i + 4] = coords[b + 1];
    data[6 * i + 5] = coords[b + 2];
  }
  const edges = new THREE.EdgesGeometry(null, thresholdAngle);
  edges.parameters.geometry = geometry;
  edges.setAttribute('position', new THREE.BufferAttribute(data, 3));
  return edges;
}
