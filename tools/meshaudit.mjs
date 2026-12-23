// Model audit: node tools/meshaudit.mjs
//  1. doubled surfaces: two overlapping faces in (nearly) the same plane that you can actually see (they flicker)
//  2. gaps: rays from inside each room that leave the house without passing a window or door opening
import * as THREE from 'three';
import fs from 'node:fs';
import { MeshBVH } from 'three-mesh-bvh';
import { buildHouse, EXT_WALLS, ROOMS, H } from '../js/model.js';
const { groups, glassPanes } = buildHouse({}, { geometryOnly: true });
const src = fs.readFileSync(new URL('../js/materials.js', import.meta.url), 'utf8');
const dbl = new Set([...src.matchAll(/^\s*(\w+): .*DoubleSide.*$/gm)].map(m => m[1]));
const SOFT = new Set(['plant', 'plantGrey', 'hedge', 'sleeper', 'soil', 'fenceSlat', 'fence']);
const T = [];   // triangles
for (const [key, g] of Object.entries(groups)) g.geoms.forEach((geo, gi) => { const q = geo.index ? geo.toNonIndexed() : geo, p = q.attributes.position;
  for (let i = 0; i < p.count; i += 3) { const v = [0, 1, 2].map(k => new THREE.Vector3().fromBufferAttribute(p, i + k)); const n = new THREE.Vector3().subVectors(v[1], v[0]).cross(new THREE.Vector3().subVectors(v[2], v[0])); const a = n.length() / 2; if (a < 1e-6) continue; n.normalize(); T.push({ key, gi, v, n, a, dn: n }); } });
for (const pane of glassPanes) { }
const pos = new Float32Array(T.length * 9); T.forEach((t, i) => t.v.forEach((v, k) => v.toArray(pos, i * 9 + k * 3)));
const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); const bvh = new MeshBVH(bg, { indirect: true });
const ray = new THREE.Ray();
const cast = (o, d) => { ray.origin.copy(o); ray.direction.copy(d); return bvh.raycastFirst(ray, THREE.DoubleSide); };
const open = (p, n) => { let c = 0; const N = 24; const t = new THREE.Vector3(Math.abs(n.x) > .9 ? 0 : 1, Math.abs(n.x) > .9 ? 1 : 0, 0).cross(n).normalize(), b = new THREE.Vector3().crossVectors(n, t);
  for (let i = 0; i < N; i++) { const u = (i + .5) / N, f = i * 2.4, r = Math.sqrt(u) * .9, d = new THREE.Vector3().addScaledVector(t, r * Math.cos(f)).addScaledVector(b, r * Math.sin(f)).addScaledVector(n, Math.sqrt(1 - r * r)); const h = cast(p.clone().addScaledVector(n, .006), d); if (!h || h.distance > .35) c++; } return c / N; };
// 1. doubled surfaces
const planes = new Map(), Q = 0.004;
T.forEach((t, i) => { const n = t.n.clone(); if (n.x + n.y * 1.7 + n.z * 3.1 < 0) n.negate(); t.cn = n; t.d = n.dot(t.v[0]); const k = [n.x, n.y, n.z].map(x => Math.round(x * 50)).join() + '|'; for (const q of [Math.floor(t.d / Q), Math.floor(t.d / Q) + 1]) { const kk = k + q; (planes.get(kk) || planes.set(kk, []).get(kk)).push(i); } });
const clip = (A, B) => { let P = A; const s = Math.sign((B[1][0] - B[0][0]) * (B[2][1] - B[0][1]) - (B[1][1] - B[0][1]) * (B[2][0] - B[0][0])) || 1;
  for (let i = 0; i < 3 && P.length; i++) { const a = B[i], b = B[(i + 1) % 3], f = p => s * ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])); const O = [];
    for (let j = 0; j < P.length; j++) { const p = P[j], q = P[(j + 1) % P.length], fp = f(p), fq = f(q); if (fp >= 0) O.push(p); if (fp * fq < 0) { const t = fp / (fp - fq); O.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); } } P = O; } return P; };
const found = new Map(), seen = new Set();
for (const L of planes.values()) { if (L.length < 2) continue; const n = T[L[0]].cn, u = new THREE.Vector3(Math.abs(n.y) > .9 ? 1 : 0, Math.abs(n.y) > .9 ? 0 : 1, 0).cross(n).normalize(), w = new THREE.Vector3().crossVectors(n, u);
  const pr = L.map(i => { const p = T[i].v.map(v => [v.dot(u), v.dot(w)]); return { i, p, x0: Math.min(...p.map(q => q[0])), x1: Math.max(...p.map(q => q[0])), y0: Math.min(...p.map(q => q[1])), y1: Math.max(...p.map(q => q[1])) }; }).sort((a, b) => a.x0 - b.x0);
  for (let a = 0; a < pr.length; a++) for (let b = a + 1; b < pr.length && pr[b].x0 < pr[a].x1 - 1e-4; b++) { const A = pr[a], B = pr[b]; if (A.y0 > B.y1 - 1e-4 || B.y0 > A.y1 - 1e-4) continue; const ta = T[A.i], tb = T[B.i];
    if (ta.key === tb.key && ta.gi === tb.gi) continue; if (SOFT.has(ta.key) && SOFT.has(tb.key)) continue; const id = A.i < B.i ? A.i * 1e7 + B.i : B.i * 1e7 + A.i; if (seen.has(id)) continue; seen.add(id); if (Math.abs(ta.d - tb.d) > .0022) continue;
    const same = ta.n.dot(tb.n) > 0; if (!same && !(dbl.has(ta.key) || dbl.has(tb.key))) continue; if (ta.key === tb.key && same) continue;
    const P = clip(A.p, B.p); if (P.length < 3) continue; let ar = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; ar += p[0] * q[1] - q[0] * p[1]; } ar = Math.abs(ar) / 2; if (ar < 2e-4) continue;
    const c = P.reduce((s, p) => [s[0] + p[0] / P.length, s[1] + p[1] / P.length], [0, 0]), C = u.clone().multiplyScalar(c[0]).addScaledVector(w, c[1]).addScaledVector(n, ta.d);
    if (Math.abs(n.y) > .9 && C.y < .01) continue; const vis = Math.max(...(same ? [ta.n] : [ta.n, tb.n]).map(q => open(C, q))); if (vis < .1) continue;
    const k = [ta.key, tb.key].sort().join(' / ') + (same ? '' : ' (back to back)'); const e = found.get(k) || found.set(k, { n: 0, area: 0, at: [] }).get(k); e.n++; e.area += ar; e.at.push([ar, C.toArray().map(x => +x.toFixed(2))]); } }
console.log('--- doubled visible surfaces'); let tot = 0;
for (const [k, e] of [...found].sort((a, b) => b[1].area - a[1].area)) { tot += e.area; e.at.sort((a, b) => b[0] - a[0]); console.log(k, 'x' + e.n, e.area.toFixed(3) + ' m2', e.at.slice(0, 4).map(a => a[1].join(',')).join('  ')); }
console.log('total', tot.toFixed(2), 'm2');
// 2 + 3. rays from the rooms
const OUT = new Set(['gravel', 'turf', 'deck', 'fenceSlat', 'fence', 'hedge', 'soil', 'roof', 'fascia', 'soffit', 'slab', 'wbBoard', 'charBoard', 'charDark', 'cedarBoard', 'cedarDark', 'aggregate', 'sleeper', 'shedDoor', 'cedar']);
const viaOpening = (o, d) => EXT_WALLS.some(w => { const den = d.x * w.n[0] + d.z * w.n[1]; if (Math.abs(den) < 1e-6) return false; for (const dep of [0, .04, .14, .2]) { const t = ((w.a[0] + w.n[0] * dep - o.x) * w.n[0] + (w.a[1] + w.n[1] * dep - o.z) * w.n[1]) / den; if (t < 0) continue; const L = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]), s = ((o.x + d.x * t - w.a[0]) * (w.b[0] - w.a[0]) + (o.z + d.z * t - w.a[1]) * (w.b[1] - w.a[1])) / L, y = o.y + d.y * t; if (w.openings.some(q => s > q.s - .02 && s < q.e + .02 && y > q.sill - .03 && y < q.head + .03)) return true; } return false; });
const leaks = new Map(), backs = new Map(); let sd = 3; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
for (const r of ROOMS) for (const R of r.rects) for (let i = 0; i < 40000; i++) { const o = new THREE.Vector3(R[0] + .1 + rnd() * (R[2] - R[0] - .2), H.ffl + .15 + rnd() * 2.2, R[1] + .1 + rnd() * (R[3] - R[1] - .2)); const z = rnd() * 2 - 1, f = rnd() * 6.2832, q = Math.sqrt(1 - z * z), d = new THREE.Vector3(q * Math.cos(f), z, q * Math.sin(f)); const h = cast(o, d); const t = h && T[h.faceIndex];
  if ((!h || OUT.has(t.key)) && !viaOpening(o, d)) { const k = r.id + ' -> ' + (t ? t.key : 'sky'); const e = leaks.get(k) || leaks.set(k, []).get(k); e.push(h ? h.point.toArray().map(x => x.toFixed(2)).join() : 'dir ' + d.toArray().map(x => x.toFixed(2)) + ' from ' + o.toArray().map(x => x.toFixed(2))); }
  else if (h && t.n.dot(d) > .02 && !dbl.has(t.key) && !OUT.has(t.key)) { const k = r.id + ' ' + t.key; const e = backs.get(k) || backs.set(k, []).get(k); e.push(h.point.toArray().map(x => x.toFixed(2)).join()); } }
console.log('--- gaps to outside'); for (const [k, e] of [...leaks].sort((a, b) => b[1].length - a[1].length)) console.log(k, e.length, e.slice(0, 3).join('  '));
console.log('triangles', T.length);
