import { isInsidePlinth } from '../MapBounds.js';

// 两条路的中段相交时，路口处可能没有任何原始节点。只在互不连通的同类地面
// 支路之间补转向，保留已有路网的走法，避开桥、隧道、高架、斜切的匝道和水面。
function groundCrossing(a, b, padding) {
  if (a.kind !== b.kind || (a.kind !== 'residential' && a.kind !== 'service')) return null;
  if (a.bridge || b.bridge || a.tunnel || b.tunnel || a.layer !== 0 || b.layer !== 0) return null;
  const ax = a.bx - a.ax, az = a.bz - a.az;
  const bx = b.bx - b.ax, bz = b.bz - b.az;
  const det = ax * bz - az * bx;
  if (Math.abs(det) < 0.5 * a.len * b.len) return null;
  const dx = b.ax - a.ax, dz = b.az - a.az;
  const ta = (dx * bz - dz * bx) / det;
  const tb = (dx * az - dz * ax) / det;
  if (Math.min(ta, 1 - ta) * a.len <= padding || Math.min(tb, 1 - tb) * b.len <= padding) return null;
  const x = a.ax + ta * ax, z = a.az + ta * az;
  return isInsidePlinth(x, z) ? { x, z, ta, tb } : null;
}

export function connectGroundIntersections({ segments, grid, splits, nodeCount, padding, isWater, addNode }) {
  // 用已有端点与丁字口构建连通分量。复用路网索引，避免全城线段两两比较。
  const parent = new Int32Array(nodeCount);
  for (let i = 0; i < nodeCount; i++) parent[i] = i;
  function root(i) {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  }
  for (let i = 0; i < segments.length; i++) {
    const { u, v } = segments[i];
    parent[root(v)] = root(u);
    const cuts = splits.get(i);
    if (cuts) for (const cut of cuts) parent[root(cut.nodeId)] = root(u);
  }

  function cut(i, t, nodeId) {
    if (!splits.has(i)) splits.set(i, []);
    const list = splits.get(i);
    list.push({ t, nodeId });
    // 与邻接表共用同一份切分点。路口旁起步也能转弯，无需先走到原路段尽头。
    segments[i].accessCuts = list;
  }

  let count = 0;
  for (const ids of grid.values()) {
    for (let i = 0; i < ids.length; i++) {
      const a = segments[ids[i]];
      if (a.kind !== 'residential' && a.kind !== 'service') continue;
      for (let j = i + 1; j < ids.length; j++) {
        const b = segments[ids[j]];
        if (a.kind !== b.kind || root(a.u) === root(b.u)) continue;
        const p = groundCrossing(a, b, padding);
        if (!p || isWater(p.x, p.z)) continue;
        const id = addNode(p.x, p.z);
        cut(ids[i], p.ta, id);
        cut(ids[j], p.tb, id);
        parent[root(b.u)] = root(a.u);
        count++;
      }
    }
  }
  return count;
}

export function accessNodes({ seg, proj }) {
  let left = seg.u;
  if (seg.accessCuts) {
    for (const { t, nodeId } of seg.accessCuts) {
      if (proj.t <= t) return [left, nodeId];
      left = nodeId;
    }
  }
  return [left, seg.v];
}

