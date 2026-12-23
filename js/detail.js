// Ground detail built as instanced meshes: real pebbles on the gravel and pile tufts on the artificial turf.
// Density is scaled down on phones and tablets. These meshes are left out of the path traced scene.
import * as THREE from 'three';

function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
const area = rects => rects.reduce((a, r) => a + (r[2] - r[0]) * (r[3] - r[1]), 0);

export function buildGroundDetail(LANDSCAPE, fast) {
  const grp = new THREE.Group(); grp.name = 'groundDetail';
  const r = rng(91), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), p = new THREE.Vector3(), col = new THREE.Color();

  // ---- gravel: flattened, faceted stones in greys and limestone creams
  { const rects = LANDSCAPE.gravel, n = Math.round(area(rects) * (fast ? 55 : 190));
    const g = new THREE.IcosahedronGeometry(1, 0);
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.82, metalness: 0, flatShading: true });
    const im = new THREE.InstancedMesh(g, mat, n); im.receiveShadow = true; im.castShadow = false; im.userData.noPT = true;
    const tot = area(rects); let k = 0;
    for (const rc of rects) {
      const cnt = Math.round(n * area([rc]) / tot);
      for (let i = 0; i < cnt && k < n; i++, k++) {
        const s = 0.011 + r() * r() * 0.022;
        p.set(rc[0] + r() * (rc[2] - rc[0]), 0.03 + s * 0.12, rc[1] + r() * (rc[3] - rc[1]));
        e.set((r() - 0.5) * 0.5, r() * Math.PI * 2, (r() - 0.5) * 0.5); q.setFromEuler(e);
        sc.set(s * (0.9 + r() * 0.5), s * (0.45 + r() * 0.25), s * (0.8 + r() * 0.4));
        im.setMatrixAt(k, m4.compose(p, q, sc));
        const t = r(); col.setHSL(0.08 + r() * 0.05, 0.05 + r() * 0.08, t < 0.3 ? 0.24 + r() * 0.08 : 0.36 + r() * 0.14); im.setColorAt(k, col);
      }
    }
    im.count = k; im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; grp.add(im); }

  // ---- artificial turf: tufts of three blades, mostly mid greens with some lime and a little brown thatch
  { const rects = LANDSCAPE.turf, n = Math.round(area(rects) * (fast ? 650 : 2600));
    const pos = [];
    for (let b = 0; b < 3; b++) {   // one tuft: three thin curved blades fanning out
      const a = b * 2.1 + 0.3, lean = 0.35 + b * 0.12, w = 0.0028;
      const dx = Math.cos(a), dz = Math.sin(a), px = -dz * w, pz = dx * w;
      const h1 = 0.55, top = [dx * lean * 0.9, 1.0, dz * lean * 0.9], mid = [dx * lean * 0.35, h1, dz * lean * 0.35];
      pos.push(px, 0, pz, -px, 0, -pz, mid[0] - px * 0.6, mid[1], mid[2] - pz * 0.6);
      pos.push(px, 0, pz, mid[0] - px * 0.6, mid[1], mid[2] - pz * 0.6, mid[0] + px * 0.6, mid[1], mid[2] + pz * 0.6);
      pos.push(mid[0] + px * 0.6, mid[1], mid[2] + pz * 0.6, mid[0] - px * 0.6, mid[1], mid[2] - pz * 0.6, top[0], top[1], top[2]);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.72, metalness: 0, side: THREE.DoubleSide });
    const im = new THREE.InstancedMesh(g, mat, n); im.receiveShadow = true; im.castShadow = false; im.userData.noPT = true;
    const tot = area(rects); let k = 0;
    for (const rc of rects) {
      const cnt = Math.round(n * area([rc]) / tot);
      for (let i = 0; i < cnt && k < n; i++, k++) {
        const h = 0.028 + r() * 0.014;
        p.set(rc[0] + r() * (rc[2] - rc[0]), 0.032, rc[1] + r() * (rc[3] - rc[1]));
        e.set(0, r() * Math.PI * 2, 0); q.setFromEuler(e); sc.set(h, h, h);
        im.setMatrixAt(k, m4.compose(p, q, sc));
        const t = r(); if (t < 0.12) col.setHSL(0.11, 0.35, 0.32); else if (t < 0.3) col.setHSL(0.24, 0.55, 0.38); else col.setHSL(0.29 + r() * 0.03, 0.5, 0.26 + r() * 0.06);
        im.setColorAt(k, col);
      }
    }
    im.count = k; im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; grp.add(im); }
  return grp;
}
