import * as THREE from 'three';

// Clockwise XZ footprints. Clip a given perimeter edge against each of the
// other boards, retaining only the intervals which can be seen from outside.
const side = ([x, z], [u, v], p) => (u - x) * (p[1] - z) - (v - z) * (p[0] - x);
const eps = 1e-8;
function occluded(a, b, poly, earlier) {
  let lo = 0,
    hi = 1;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i],
      q = poly[(i + 1) % poly.length];
    const u = side(p, q, a),
      v = side(p, q, b);
    if (u > eps && v > eps) return null;
    if (Math.abs(u - v) < eps) {
      // Consecutive collinear segments share a small part of the perimeter.
      const aligned = (q[0] - p[0]) * (b[0] - a[0]) + (q[1] - p[1]) * (b[1] - a[1]) > 0;
      if (!earlier && aligned && Math.abs(u) < eps) return null;
      continue;
    }
    const t = u / (u - v);
    if (u > v) lo = Math.max(lo, t);
    else hi = Math.min(hi, t);
    if (hi - lo < eps) return null;
  }
  return [lo, hi];
}

// The S-shaped walk, spur, viewing circle and branches form a connected tree.
// Use one continuous outline for the boards, and another for the wider footing.
// No T-vertices, internal faces or sub-millimetre biases at the forks.
export function jettyOutline(footprints) {
  const edges = [];
  for (const [i, poly] of footprints.entries()) {
    for (const [k, a] of poly.entries()) {
      const b = poly[(k + 1) % poly.length];
      const point = (t) => [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
      const blocked = [];
      for (const [j, other] of footprints.entries()) {
        if (j === i) continue;
        const cut = occluded(a, b, other, j < i);
        if (cut) blocked.push(cut);
      }
      let start = 0;
      for (const [lo, hi] of blocked.sort((l, r) => l[0] - r[0])) {
        if (lo - start > eps) edges.push([point(start), point(lo)]);
        start = Math.max(start, hi);
      }
      if (1 - start > eps) edges.push([point(start), b]);
    }
  }
  const loop = [];
  const near = ([x, z], [u, v]) => Math.abs(x - u) + Math.abs(z - v) < 1e-6;
  let next = edges[0][0];
  while (edges.length > 0) {
    const i = edges.findIndex(([p]) => near(next, p));
    if (i < 0) throw new Error('Disconnected water-house jetty');
    loop.push(next);
    next = edges.splice(i, 1)[0][1];
  }
  if (!near(next, loop[0])) throw new Error('Open water-house jetty');
  return loop;
}

export function jettySlab(outline, top, thickness, color) {
  const shape = new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, -z)));
  const geo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false });
  geo.rotateX(-Math.PI / 2).translate(0, top - thickness, 0);
  return { geo, color, disposeSource: true };
}
