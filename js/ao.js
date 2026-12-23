import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';

// Baked ambient occlusion: computed once offline (tools/bakeao.mjs), stored in data/ao.bin,
// and shown per vertex at runtime. Devices only read the numbers; nothing is traced on the phone.
const OCC_SKIP = new Set(['glass', 'frosted', 'led', 'outLight', 'lampShade', 'glow', 'sky', 'ledDim', 'glassClear', 'frostFilm', 'tv']);
// baked (per-vertex) shading only on furniture and fittings; big flat surfaces get none (it looked splotchy there)
const SKIP = new Set([...OCC_SKIP, 'mirror', 'blackGlass', 'fenceSlat', 'fence', 'wbBoard', 'charBoard', 'charDark', 'cedarBoard', 'cedarDark', 'cedar', 'fascia', 'roof', 'soffit', 'slab',
  'plant', 'plantGrey', 'hedge', 'shedRoof', 'nicheShadow', 'wallInt', 'ceiling', 'floor', 'garageFloor', 'hexBlack', 'terrazzo', 'splash', 'whitePaint', 'deck', 'turf', 'gravel', 'aggregate',
  'concrete', 'driveway', 'sleeper', 'frame', 'soil', 'tileDark']);
const SPLIT = {};

export function aoMeshes(root) {
  return root.children.filter(o => o.isMesh && !SKIP.has(o.name) && o.geometry && !o.geometry.index).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}

// split triangles until no edge is longer than MAXE (deterministic, so baked values line up)
export function tessellate(geo, MAXE) {
  const P = geo.attributes.position.array, N = geo.attributes.normal.array, U = geo.attributes.uv ? geo.attributes.uv.array : null;
  const op = [], on = [], ou = [];
  const lerp = (a, b, k, t) => { const o = []; for (let i = 0; i < k; i++) o.push((a[i] + b[i]) * 0.5); return o; };
  const emit = (v) => { op.push(...v.p); on.push(...v.n); if (U) ou.push(...v.u); };
  const split = (a, b, c, depth) => {
    const d = (x, y) => Math.hypot(x.p[0] - y.p[0], x.p[1] - y.p[1], x.p[2] - y.p[2]);
    const ab = d(a, b), bc = d(b, c), ca = d(c, a), m = Math.max(ab, bc, ca);
    if (m <= MAXE || depth > 12) { emit(a); emit(b); emit(c); return; }
    const mid = (x, y) => ({ p: lerp(x.p, y.p, 3), n: lerp(x.n, y.n, 3), u: U ? lerp(x.u, y.u, 2) : null });
    if (m === ab) { const e = mid(a, b); split(a, e, c, depth + 1); split(e, b, c, depth + 1); }
    else if (m === bc) { const e = mid(b, c); split(a, b, e, depth + 1); split(a, e, c, depth + 1); }
    else { const e = mid(c, a); split(a, b, e, depth + 1); split(e, b, c, depth + 1); }
  };
  const V = i => ({ p: [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], n: [N[i * 3], N[i * 3 + 1], N[i * 3 + 2]], u: U ? [U[i * 2], U[i * 2 + 1]] : null });
  for (let i = 0; i < P.length / 3; i += 3) split(V(i), V(i + 1), V(i + 2), 0);
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(op, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(on, 3));
  if (U) out.setAttribute('uv', new THREE.Float32BufferAttribute(ou, 2));
  return out;
}

export function prepare(root) {
  const meshes = aoMeshes(root);
  for (const m of meshes) { const e = SPLIT[m.name]; if (!e) continue; const g = tessellate(m.geometry, e); m.geometry.dispose(); m.geometry = g; }
  return meshes;
}
export const signature = meshes => meshes.map(m => `${m.name}:${m.geometry.attributes.position.count}`).join('|');

// offline bake: cosine-weighted hemisphere rays against everything in the house
export function bake(root, meshes, rays = 64, R = 0.45) {
  const all = []; root.traverse(o => { if (o.isMesh && o.geometry && !OCC_SKIP.has(o.name)) { const g = o.geometry.clone(); o.updateWorldMatrix(true, false); g.applyMatrix4(o.matrix.clone()); all.push(g.index ? g.toNonIndexed() : g); } });
  let n = 0; all.forEach(g => n += g.attributes.position.count);
  const pos = new Float32Array(n * 3); let o = 0; for (const g of all) { pos.set(g.attributes.position.array, o * 3); o += g.attributes.position.count; }
  const big = new THREE.BufferGeometry(); big.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const bvh = new MeshBVH(big);
  const dirs = []; for (let i = 0; i < rays; i++) { const u = (i + 0.5) / rays, phi = i * 2.399963; const r = Math.sqrt(u); dirs.push([r * Math.cos(phi), r * Math.sin(phi), Math.sqrt(1 - u)]); }
  const ray = new THREE.Ray(), t = new THREE.Vector3(), b = new THREE.Vector3(), nn = new THREE.Vector3(), cache = new Map();
  const total = meshes.reduce((s, m) => s + m.geometry.attributes.position.count, 0), out = new Uint8Array(total), keys = new Array(total); let k = 0;
  for (const m of meshes) {
    const P = m.geometry.attributes.position.array, N = m.geometry.attributes.normal.array;
    for (let i = 0; i < P.length / 3; i++, k++) {
      const key = `${Math.round(P[i * 3] * 200)},${Math.round(P[i * 3 + 1] * 200)},${Math.round(P[i * 3 + 2] * 200)},${Math.round(N[i * 3] * 4)},${Math.round(N[i * 3 + 1] * 4)},${Math.round(N[i * 3 + 2] * 4)}`;
      let v = cache.get(key);
      if (v === undefined) {
        nn.set(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]).normalize();
        t.set(Math.abs(nn.x) > 0.9 ? 0 : 1, Math.abs(nn.x) > 0.9 ? 1 : 0, 0).cross(nn).normalize(); b.crossVectors(nn, t);
        let occ = 0;
        for (const [x, y, z] of dirs) {
          ray.origin.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]).addScaledVector(nn, 0.012);
          ray.direction.set(t.x * x + b.x * y + nn.x * z, t.y * x + b.y * y + nn.y * z, t.z * x + b.z * y + nn.z * z);
          const h = bvh.raycastFirst(ray, THREE.FrontSide);   // back faces mean the ray started inside overlapping pieces: ignore them
          if (h && h.distance < R) occ += 1 - h.distance / R;
        }
        v = { a: Math.max(0.3, 1 - 1.15 * occ / rays), x: P[i * 3], y: P[i * 3 + 1], z: P[i * 3 + 2], nx: nn.x, ny: nn.y, nz: nn.z }; cache.set(key, v);
      }
      keys[k] = v;
    }
  }
  // smooth across each surface (same facing, within 0.25 m) so the shading fades instead of showing triangle streaks
  const C = 0.25, grid = new Map(), cell = (x, y, z) => `${Math.floor(x / C)},${Math.floor(y / C)},${Math.floor(z / C)}`;
  for (const v of cache.values()) { const c = cell(v.x, v.y, v.z); (grid.get(c) || grid.set(c, []).get(c)).push(v); }
  for (const v of cache.values()) {
    let sw = 0, sa = 0; const cx = Math.floor(v.x / C), cy = Math.floor(v.y / C), cz = Math.floor(v.z / C);
    for (let a = -1; a <= 1; a++) for (let b2 = -1; b2 <= 1; b2++) for (let c = -1; c <= 1; c++) for (const u of grid.get(`${cx + a},${cy + b2},${cz + c}`) || []) {
      if (u.nx * v.nx + u.ny * v.ny + u.nz * v.nz < 0.9) continue;
      if (Math.abs((u.x - v.x) * v.nx + (u.y - v.y) * v.ny + (u.z - v.z) * v.nz) > 0.008) continue;   // same surface plane only (not hidden faces inside the wall)
      const d = Math.hypot(u.x - v.x, u.y - v.y, u.z - v.z); if (d > C) continue; const w = 1 - d / C; sw += w; sa += w * u.a;
    }
    v.s = sw ? sa / sw : v.a;
  }
  // keep only real contact shading: faint values on open walls become clean white, corners and edges keep a soft fade
  const clean = a => { const t = Math.min(1, Math.max(0, (a - 0.55) / (0.9 - 0.55))); return 0.6 + 0.4 * t * t * (3 - 2 * t); };
  for (let i = 0; i < total; i++) out[i] = Math.round(255 * clean(keys[i].s));
  return out;
}

export function apply(meshes, data) {
  let k = 0;
  for (const m of meshes) {
    const n = m.geometry.attributes.position.count;
    m.geometry.setAttribute('aoV', new THREE.BufferAttribute(data.subarray(k, k + n), 1, true)); k += n;
    const mat = /aodebug/.test(location.search) ? new THREE.MeshBasicMaterial({ color: 0xffffff, side: m.material.side }) : m.material.clone();
    mat.onBeforeCompile = sh => {
      sh.vertexShader = 'attribute float aoV;\nvarying float vAOv;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvAOv = aoV;');
      sh.fragmentShader = 'varying float vAOv;\n' + sh.fragmentShader.replace('#include <aomap_fragment>', `#include <aomap_fragment>
        reflectedLight.indirectDiffuse *= vAOv;
        reflectedLight.indirectSpecular *= mix(1.0, vAOv, 0.7);
        reflectedLight.directDiffuse *= mix(1.0, vAOv, 0.2);`);
    };
    mat.customProgramCacheKey = () => 'bakedAO';
    m.material = mat;
  }
}

// clean, exact shading where walls meet floor and ceiling (computed from height, no baking, no noise)
export function wallEdges(root, F, C) {
  for (const name of ['wallInt', 'hexBlack']) {
    const m = root.children.find(o => o.isMesh && o.name === name); if (!m) continue;
    const mat = m.material.clone();
    mat.onBeforeCompile = sh => {
      sh.uniforms.uF = { value: F }; sh.uniforms.uC = { value: C };
      sh.vertexShader = 'varying float vWY;\n' + sh.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWY = (modelMatrix * vec4(transformed, 1.0)).y;');
      sh.fragmentShader = 'varying float vWY;\nuniform float uF, uC;\n' + sh.fragmentShader.replace('#include <aomap_fragment>', `#include <aomap_fragment>
        float eAO = 1.0 - 0.22 * exp(-max(vWY - uF, 0.0) / 0.10) - 0.20 * exp(-max(uC - vWY, 0.0) / 0.22);
        eAO = clamp(eAO, 0.55, 1.0);
        reflectedLight.indirectDiffuse *= eAO; reflectedLight.directDiffuse *= mix(1.0, eAO, 0.3);`);
    };
    mat.customProgramCacheKey = () => 'wallEdgeAO';
    m.material = mat;
  }
}
