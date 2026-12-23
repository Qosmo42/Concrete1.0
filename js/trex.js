// A lofted, sculpted Tyrannosaurus rex (about 1 m nose to tail, 0.5 m tall) built from code:
// body from elliptical cross-sections along a curved spine, open jaws with teeth, muscular legs, small arms,
// pebbly scale skin (procedural colour + bump), dark-over-light countershading.
import * as THREE from 'three';

function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

function scaleTextures() {
  const N = 512, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d');
  const b = document.createElement('canvas'); b.width = b.height = N; const h = b.getContext('2d');
  const r = rng(3); g.fillStyle = '#6d6a5c'; g.fillRect(0, 0, N, N); h.fillStyle = '#202020'; h.fillRect(0, 0, N, N);
  for (let i = 0; i < 2600; i++) {   // pebbly scales, a few larger osteoderm-like bumps
    const x = r() * N, y = r() * N, rad = (r() < 0.06 ? 7 : 2.2) + r() * 3.2;
    for (const [ox, oy] of [[0, 0], [N, 0], [-N, 0], [0, N], [0, -N]]) {
      const v = 95 + r() * 40; g.fillStyle = `rgb(${v},${v * 0.97},${v * 0.82})`; g.beginPath(); g.ellipse(x + ox, y + oy, rad * 1.15, rad, r() * 3, 0, 7); g.fill();
      const gr = h.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, rad); gr.addColorStop(0, '#e8e8e8'); gr.addColorStop(1, '#303030');
      h.fillStyle = gr; h.beginPath(); h.ellipse(x + ox, y + oy, rad * 1.15, rad, 0, 0, 7); h.fill();
    }
  }
  const mk = (cv, srgb) => { const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(5, 3); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
  return { map: mk(c, true), bump: mk(b, false) };
}

// loft: stations {x, y, ry, rz, z?}, ring of M vertices, vertex colours by height around the ring
function loft(st, M, colTop, colBelly) {
  const pos = [], col = [], uv = [], idx = [];
  const ca = new THREE.Color(), cb = new THREE.Color(colBelly), ct = new THREE.Color(colTop);
  let len = 0; const L = [0]; for (let i = 1; i < st.length; i++) { len += Math.hypot(st[i].x - st[i - 1].x, st[i].y - st[i - 1].y); L.push(len); }
  st.forEach((s, i) => {
    for (let j = 0; j <= M; j++) {
      const a = j / M * Math.PI * 2, sa = Math.sin(a), cA = Math.cos(a);
      const sq = s.sq || 1;   // squareness of the section
      const yy = Math.sign(cA) * Math.pow(Math.abs(cA), 1 / sq), zz = Math.sign(sa) * Math.pow(Math.abs(sa), 1 / sq);
      pos.push(s.x, s.y + yy * s.ry + (yy < 0 ? (s.belly || 0) * yy * yy : 0), (s.z || 0) + zz * s.rz);
      const t = THREE.MathUtils.smoothstep(cA, -0.55, 0.45); ca.copy(cb).lerp(ct, t); col.push(ca.r, ca.g, ca.b);
      uv.push(L[i] / len * 3, j / M);
    }
  });
  for (let i = 0; i < st.length - 1; i++) for (let j = 0; j < M; j++) { const a = i * (M + 1) + j, b = a + M + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }   // wound so faces point outward
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

// a limb segment as a tapered loft between two 3D points
function limb(p0, p1, r0, r1, colTop, colBelly, bulge = 0) {
  const st = []; const n = 8;
  for (let i = 0; i <= n; i++) { const t = i / n, r = THREE.MathUtils.lerp(r0, r1, t) * (1 + bulge * Math.sin(Math.PI * t)); st.push({ x: 0, y: 0, ry: r, rz: r * 0.85, t }); }
  const g = loft(st.map((s, i) => ({ ...s, x: i / n })), 14, colTop, colBelly);
  // map x (0..1) onto the segment
  const a = new THREE.Vector3(...p0), b = new THREE.Vector3(...p1), d = b.clone().sub(a), Ln = d.length();
  g.scale(Ln, 1, 1); const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), d.normalize()); g.applyQuaternion(q); g.translate(a.x, a.y, a.z);
  return g;
}

export function buildTRex() {
  const grp = new THREE.Group(); grp.name = 'trex';
  const tex = scaleTextures();
  const skin = new THREE.MeshPhysicalMaterial({ vertexColors: true, map: tex.map, bumpMap: tex.bump, bumpScale: 3.2, roughness: 0.62, sheen: 0.4, sheenRoughness: 0.6, sheenColor: new THREE.Color('#8a8570'), side: THREE.DoubleSide });   // solid from every angle
  const TOP = '#3f3b2c', BELLY = '#b6a98a';
  // spine: tail tip at -0.5, snout at +0.5 (x), feet on y = 0
  const body = [
    { x: -0.50, y: 0.300, ry: 0.003, rz: 0.003 }, { x: -0.42, y: 0.308, ry: 0.013, rz: 0.011 }, { x: -0.32, y: 0.318, ry: 0.025, rz: 0.021 },
    { x: -0.20, y: 0.330, ry: 0.043, rz: 0.035 }, { x: -0.10, y: 0.338, ry: 0.066, rz: 0.054 }, { x: -0.02, y: 0.342, ry: 0.088, rz: 0.072, sq: 1.15 },
    { x: 0.06, y: 0.336, ry: 0.108, rz: 0.088, sq: 1.15, belly: 0.02 }, { x: 0.13, y: 0.330, ry: 0.112, rz: 0.090, sq: 1.15, belly: 0.025 },
    { x: 0.19, y: 0.338, ry: 0.098, rz: 0.080, belly: 0.015 }, { x: 0.24, y: 0.356, ry: 0.074, rz: 0.062 }, { x: 0.28, y: 0.380, ry: 0.062, rz: 0.054 },
    { x: 0.315, y: 0.405, ry: 0.066, rz: 0.058, sq: 1.25 },   // back of the skull (wide)
    { x: 0.35, y: 0.415, ry: 0.066, rz: 0.056, sq: 1.35 }, { x: 0.39, y: 0.418, ry: 0.056, rz: 0.044, sq: 1.35 },
    { x: 0.43, y: 0.416, ry: 0.044, rz: 0.034, sq: 1.3 }, { x: 0.465, y: 0.412, ry: 0.033, rz: 0.026, sq: 1.25 }, { x: 0.49, y: 0.407, ry: 0.022, rz: 0.019 }, { x: 0.50, y: 0.404, ry: 0.004, rz: 0.004 },
  ];
  const parts = [loft(body, 40, TOP, BELLY)];
  // lower jaw, dropped open a little
  const jaw = loft([
    { x: 0.30, y: 0.368, ry: 0.03, rz: 0.048 }, { x: 0.35, y: 0.362, ry: 0.026, rz: 0.042 }, { x: 0.40, y: 0.356, ry: 0.021, rz: 0.033 },
    { x: 0.45, y: 0.352, ry: 0.017, rz: 0.025 }, { x: 0.485, y: 0.351, ry: 0.012, rz: 0.017 }, { x: 0.495, y: 0.351, ry: 0.003, rz: 0.003 }], 24, TOP, BELLY);
  parts.push(jaw);
  // brow ridges and the hornlets over the eyes
  for (const s of [-1, 1]) { const b = new THREE.SphereGeometry(1, 14, 10); b.scale(0.03, 0.012, 0.013); b.translate(0.375, 0.468, s * 0.036); parts.push(b); }
  // legs: big thigh, shin, long metatarsus, three forward toes; left foot a step ahead
  for (const [s, fx] of [[-1, 0.05], [1, -0.04]]) {
    const hip = [0.02, 0.32, s * 0.07], knee = [0.07 + fx * 0.3, 0.17, s * 0.085], ankle = [0.0 + fx, 0.065, s * 0.08], foot = [0.03 + fx, 0.012, s * 0.08];
    const th = new THREE.SphereGeometry(1, 20, 14); th.scale(0.085, 0.11, 0.045); th.rotateZ(-0.35); th.translate(0.04, 0.25, s * 0.078);
    const thc = th.toNonIndexed ? th : th; const tc = []; for (let i = 0; i < th.attributes.position.count; i++) { const y = th.attributes.position.getY(i); const c = new THREE.Color(BELLY).lerp(new THREE.Color(TOP), THREE.MathUtils.smoothstep(y, 0.18, 0.3)); tc.push(c.r, c.g, c.b); }
    th.setAttribute('color', new THREE.Float32BufferAttribute(tc, 3)); parts.push(thc);
    parts.push(limb(hip, knee, 0.05, 0.034, TOP, BELLY, 0.15), limb(knee, ankle, 0.03, 0.018, TOP, BELLY, 0.1), limb(ankle, foot, 0.017, 0.012, TOP, BELLY));
    for (const a of [-0.35, 0, 0.35]) { const toe = limb(foot, [foot[0] + Math.cos(a) * 0.05, 0.006, foot[2] + Math.sin(a) * 0.05 * 0.9], 0.011, 0.004, TOP, BELLY); parts.push(toe); }
  }
  // the famously small arms, two fingers each
  for (const s of [-1, 1]) {
    const sh = [0.2, 0.3, s * 0.065], el = [0.235, 0.255, s * 0.07], wr = [0.265, 0.25, s * 0.06];
    parts.push(limb(sh, el, 0.011, 0.008, TOP, BELLY), limb(el, wr, 0.007, 0.005, TOP, BELLY));
    for (const d of [-0.008, 0.008]) parts.push(limb(wr, [wr[0] + 0.022, wr[1] - 0.01, wr[2] + d], 0.003, 0.001, TOP, BELLY));
  }
  // give every part colour and uv so they merge
  for (const g of parts) { if (!g.attributes.color) { const c = new THREE.Color(TOP), a = []; for (let i = 0; i < g.attributes.position.count; i++) a.push(c.r, c.g, c.b); g.setAttribute('color', new THREE.Float32BufferAttribute(a, 3)); }
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); }
  for (const g of parts) { const m = new THREE.Mesh(g, skin); m.castShadow = m.receiveShadow = true; grp.add(m); }
  // mouth interior, teeth, eyes, nostrils
  const mouth = new THREE.MeshStandardMaterial({ color: 0x5a1f1c, roughness: 0.45 });
  { const g = new THREE.BoxGeometry(0.17, 0.016, 0.05); g.translate(0.405, 0.372, 0); const m = new THREE.Mesh(g, mouth); grp.add(m); }
  const toothM = new THREE.MeshPhysicalMaterial({ color: 0xe7dcc0, roughness: 0.35, clearcoat: 0.3 }), r = rng(9);
  for (const s of [-1, 1]) for (let i = 0; i < 9; i++) {
    const x = 0.32 + i * 0.019, up = new THREE.ConeGeometry(0.0045 - i * 0.0002, 0.018 + r() * 0.008, 6); up.rotateX(Math.PI); up.translate(x, 0.372, s * (0.042 - i * 0.0028)); grp.add(new THREE.Mesh(up, toothM));
    if (i < 8) { const lo = new THREE.ConeGeometry(0.0038, 0.013 + r() * 0.005, 6); lo.translate(x + 0.008, 0.375, s * (0.037 - i * 0.0026)); grp.add(new THREE.Mesh(lo, toothM)); }
  }
  const eyeM = new THREE.MeshPhysicalMaterial({ color: 0xb8860b, roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.02 }), pupil = new THREE.MeshBasicMaterial({ color: 0x050505 });
  for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.0085, 16, 12), eyeM); e.position.set(0.37, 0.448, s * 0.045); grp.add(e);
    const p = new THREE.Mesh(new THREE.SphereGeometry(0.0042, 10, 8), pupil); p.scale.set(0.5, 1, 1); p.position.set(0.372, 0.448, s * 0.0525); grp.add(p);
    const n = new THREE.Mesh(new THREE.SphereGeometry(0.004, 8, 6), pupil); n.position.set(0.485, 0.415, s * 0.012); grp.add(n); }
  grp.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return grp;
}
