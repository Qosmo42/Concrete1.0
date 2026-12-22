import { mover } from "./physics.js";

const RING = [1.3, 1.9];
const RING_DEPTH = 0.04;
const PINNED_DEPTH = 0.45;
const LANDMARK_COUNT = 478;

export function buildMesh(params, model, points, w, target) {
  const n = params.oval.length;
  let cx = 0, cy = 0;
  for (const k of params.oval) { cx += points[2 * k]; cy += points[2 * k + 1]; }
  cx /= n; cy /= n;
  const move = mover(model, points, w, target);
  const from = [], to = [], depth = [];
  const vertex = [];
  for (let k = 0; k < LANDMARK_COUNT; k++) {
    const p = [points[2 * k], points[2 * k + 1]];
    vertex.push([p, move(p[0], p[1], params.depth[k]), params.depth[k]]);
  }
  const rings = RING.map((factor, r) => params.oval.map((k) => {
    const p = [cx + factor * (points[2 * k] - cx), cy + factor * (points[2 * k + 1] - cy)];
    return r === 0 ? [p, move(p[0], p[1], params.depth[k] + RING_DEPTH), params.depth[k] + RING_DEPTH] : [p, p, PINNED_DEPTH];
  }));
  const push = (...corners) => corners.forEach(([source, moved, z]) => { from.push(...source); to.push(...moved); depth.push(z); });
  for (const [a, b, c] of params.triangles) push(vertex[a], vertex[b], vertex[c]);
  const inner = params.oval.map((k) => vertex[k]);
  for (const [a, b] of [[inner, rings[0]], rings]) {
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      push(a[i], a[j], b[i]);
      push(a[j], b[j], b[i]);
    }
  }
  return { from: new Float32Array(from), to: new Float32Array(to), depth: new Float32Array(depth) };
}