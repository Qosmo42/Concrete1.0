// The Three.js city. Everything repeated is an InstancedMesh; building
// facades (windows, storefronts, lit offices) are drawn procedurally in the
// shader, so there are no textures to load. The frame loop writes straight
// into preallocated typed arrays: no allocation per frame.

import * as THREE from 'three';
import { Pipeline } from './engine/pipeline.js';
import { Atmosphere } from './engine/atmosphere.js';
import { createFacadeMaterial, facadeUniforms } from './engine/facade.js';
import { createOcean, Harbour, createMainland } from './engine/scenery.js';
import { GOLDEN_HOUR, NIGHT } from '../src/sun.js';
import { BLOCK_W, BLOCK_D, CITY_COLS, LOT, STREET, FLOOR_H, GROUND_EXTRA, lotOffset } from '../src/mapping.js';
import { buildCity, MATERIALS, rand01 } from '../src/city.js';

const GROW_MS = 600;
const AWNINGS = ['#2f6f5e', '#9c2f2f', '#2c4a7a', '#c98a2b', '#3b3b3b', '#6b2f5e'];
const SEA_Y = -0.32;
const ISLAND_MARGIN = 1.7;


/** Write a translate+scale matrix into a Float32Array at offset o (column-major). */
function writeTS(a, o, x, y, z, sx, sy, sz) {
  a[o] = sx; a[o + 1] = 0; a[o + 2] = 0; a[o + 3] = 0;
  a[o + 4] = 0; a[o + 5] = sy; a[o + 6] = 0; a[o + 7] = 0;
  a[o + 8] = 0; a[o + 9] = 0; a[o + 10] = sz; a[o + 11] = 0;
  a[o + 12] = x; a[o + 13] = y; a[o + 14] = z; a[o + 15] = 1;
}

function roundedRectShape(hx, hz, r) {
  const s = new THREE.Shape();
  s.moveTo(-hx + r, -hz);
  s.lineTo(hx - r, -hz); s.quadraticCurveTo(hx, -hz, hx, -hz + r);
  s.lineTo(hx, hz - r); s.quadraticCurveTo(hx, hz, hx - r, hz);
  s.lineTo(-hx + r, hz); s.quadraticCurveTo(-hx, hz, -hx, hz - r);
  s.lineTo(-hx, -hz + r); s.quadraticCurveTo(-hx, -hz, -hx + r, -hz);
  return s;
}

/** An irregular, leafy blob: a subdivided sphere with deterministic bumps, smooth-shaded. */
function canopyGeometry() {
  const g = new THREE.IcosahedronGeometry(1, 2);
  const p = g.attributes.position; const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = Math.sin(v.x * 5.1 + 1.3) * Math.sin(v.y * 4.3 + 0.7) * Math.sin(v.z * 5.7 + 2.1);
    const lobes = 0.12 * Math.sin(v.x * 2.1) * Math.cos(v.z * 2.3);
    v.multiplyScalar(1 + 0.16 * n + lobes);
    if (v.y < -0.35) v.y = -0.35 + (v.y + 0.35) * 0.4; // flatter underside
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

/** Blend two theme palettes (hex strings, nested objects, arrays) by k ∈ [0,1]. */
const _ca = new THREE.Color(); const _cb = new THREE.Color();
function blendTheme(a, b, k) {
  if (k <= 0) return a;
  if (k >= 1) return b;
  if (typeof a === 'string' && /^#[0-9a-f]{6}$/i.test(a) && typeof b === 'string') {
    return `#${_ca.set(a).lerp(_cb.set(b), k).getHexString()}`;
  }
  if (Array.isArray(a)) return a.map((v, i) => blendTheme(v, b[i] ?? v, k));
  if (a && typeof a === 'object') {
    const out = {};
    for (const key of Object.keys(a)) out[key] = blendTheme(a[key], b?.[key] ?? a[key], k);
    return out;
  }
  return k < 0.5 ? a : b;
}

export class CityScene {
  constructor(canvas, world, themes, { reducedMotion = false, tier = 'high', capture = false } = {}) {
    this.world = world;
    this.themes = themes; // { day, night }
    this.reducedMotion = reducedMotion;
    this.specs = buildCity(world);
    this.visibleWeeks = world.weeks;
    this.weekGrowth = new Float32Array(world.weeks).fill(1);
    this.weekGrowStart = new Float64Array(world.weeks);
    this.time = 0;
    this.hx = (CITY_COLS * BLOCK_W) / 2;
    this.hz = (world.rows * BLOCK_D) / 2;

    this.pipeline = new Pipeline(canvas, tier, { preserveDrawingBuffer: capture });
    this.renderer = this.pipeline.renderer;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(36, 1, 0.1, 900);
    this.scene.fog = new THREE.Fog(0xcfdbe6, 70, 300);
    this.atmosphere = new Atmosphere(this.scene, this.renderer, { shadowExtent: this.hx + 4 });
    this.atmosphere.setShadowMapSize(this.pipeline.tier.shadowMap);
    this.hourValue = GOLDEN_HOUR;
    this.nightFactor = 0;

    this.facadeUniforms = facadeUniforms();
    this.facadeUniforms.uInteriors.value = this.pipeline.tier.interiors ? 1 : 0;

    this.#buildGround();
    this.#buildBuildings();
    this.#buildTrees();
    this.#buildStreetLife();
    this.#buildDetails();
    this.#buildStreaks();
    this.#buildCursor();

    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.tmpV = new THREE.Vector3();
    // Instances grow, shrink and move, so cached bounds go stale: never frustum-cull them.
    this.scene.traverse((o) => { if (o.isInstancedMesh) o.frustumCulled = false; });
    this.pipeline.attach(this.scene, this.camera);
    this.setTimeOfDay(GOLDEN_HOUR);
    this.updateMatrices(0);
  }

  /** Switch quality tier at runtime (pixel ratio, shadows, post effects). */
  setTier(name) {
    const t = this.pipeline.setTier(name);
    this.atmosphere.setShadowMapSize(t.shadowMap);
    this.facadeUniforms.uInteriors.value = t.interiors ? 1 : 0;
    return t;
  }

  // ---------- construction ----------

  #buildGround() {
    const { hx, hz } = this;
    this.ocean = createOcean({ halfX: hx + ISLAND_MARGIN + 0.9, halfZ: hz + ISLAND_MARGIN + 0.8, radius: 2.6, seaY: SEA_Y });
    this.scene.add(this.ocean.mesh);
    this.harbour = new Harbour(this.scene, { halfX: hx + ISLAND_MARGIN, halfZ: hz + ISLAND_MARGIN + 0.8, seaY: SEA_Y });
    this.mainland = createMainland(this.scene, { seaY: SEA_Y });

    const mk = (ex, ez, rad, depth, y, mat) => {
      const g = new THREE.ExtrudeGeometry(roundedRectShape(ex, ez, rad), { depth, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.12, bevelSegments: 2, curveSegments: 8 });
      g.rotateX(Math.PI / 2);
      const m = new THREE.Mesh(g, mat);
      m.position.y = y; m.receiveShadow = true;
      this.scene.add(m);
      return m;
    };
    this.sandMat = new THREE.MeshStandardMaterial({ roughness: 1 });
    this.landMat = new THREE.MeshStandardMaterial({ roughness: 0.95 });
    mk(hx + ISLAND_MARGIN + 0.9, hz + ISLAND_MARGIN + 0.8, 2.6, 1.2, -0.22, this.sandMat);
    mk(hx + ISLAND_MARGIN, hz + ISLAND_MARGIN, 2, 1.4, -0.08, this.landMat);

    this.asphaltMat = new THREE.MeshStandardMaterial({ roughness: 0.92 });
    const ex = hx + STREET / 2; const ez = hz + STREET / 2;
    const road = new THREE.Mesh(new THREE.PlaneGeometry(ex * 2, ez * 2), this.asphaltMat);
    road.rotation.x = -Math.PI / 2; road.position.y = 0.002; road.receiveShadow = true;
    this.scene.add(road);

    const dashes = [];
    for (let k = 0; k <= this.world.rows; k++) {
      const z = -hz + k * BLOCK_D;
      for (let x = -ex + 0.3; x < ex - 0.3; x += 0.7) {
        const near = Math.abs(((x + hx) % BLOCK_W + BLOCK_W) % BLOCK_W - 0) < STREET * 0.75 || Math.abs(((x + hx) % BLOCK_W) - BLOCK_W) < STREET * 0.75;
        if (!near) dashes.push([x, z, 0.32, 0.04]);
      }
    }
    for (let k = 0; k <= CITY_COLS; k++) {
      const x = -hx + k * BLOCK_W;
      for (let z = -ez + 0.3; z < ez - 0.3; z += 0.7) {
        const m = ((z + hz) % BLOCK_D + BLOCK_D) % BLOCK_D;
        if (m > STREET * 0.75 && m < BLOCK_D - STREET * 0.75) dashes.push([x, z, 0.04, 0.32]);
      }
    }
    this.laneMat = new THREE.MeshStandardMaterial({ roughness: 0.6 });
    const dashMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), this.laneMat, dashes.length);
    const a = dashMesh.instanceMatrix.array;
    dashes.forEach(([x, z, w, d], i) => writeTS(a, i * 16, x, 0.006, z, w, 1, d));
    dashMesh.receiveShadow = true;
    this.scene.add(dashMesh);

    this.walkMat = new THREE.MeshStandardMaterial({ roughness: 0.9 });
    const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    const blocks = this.world.blocks;
    const walk = new THREE.InstancedMesh(box, this.walkMat, blocks.length);
    blocks.forEach((b, i) => writeTS(walk.instanceMatrix.array, i * 16, b.x, 0, b.z, 4 * LOT + 0.25, 0.04, 2 * LOT + 0.25));
    walk.receiveShadow = true;
    this.scene.add(walk);

    const tileAt = new Map(this.world.tiles.map((t, i) => [`${t.week}:${t.dow}`, i]));
    const greens = []; const plazas = [];
    for (const b of blocks) {
      for (let slot = 0; slot < 8; slot++) {
        const o = lotOffset(slot);
        const i = tileAt.get(`${b.week}:${slot}`);
        if (slot === 7) plazas.push([b.x + o.dx, b.z + o.dz]);
        else if (i === undefined || this.specs[i].typology === 'park') greens.push([b.x + o.dx, b.z + o.dz]);
      }
    }
    this.grassMat = new THREE.MeshStandardMaterial({ roughness: 1 });
    this.plazaMat = new THREE.MeshStandardMaterial({ roughness: 0.8 });
    const grass = new THREE.InstancedMesh(box, this.grassMat, Math.max(1, greens.length));
    grass.count = greens.length;
    greens.forEach(([x, z], i) => writeTS(grass.instanceMatrix.array, i * 16, x, 0.04, z, 0.92, 0.012, 0.92));
    grass.receiveShadow = true;
    const plaza = new THREE.InstancedMesh(box, this.plazaMat, plazas.length);
    plazas.forEach(([x, z], i) => writeTS(plaza.instanceMatrix.array, i * 16, x, 0.04, z, 0.92, 0.01, 0.92));
    plaza.receiveShadow = true;
    this.scene.add(grass, plaza);

    // Invisible lot boxes, used only for picking parks.
    this.lotPick = new THREE.InstancedMesh(box, new THREE.MeshBasicMaterial(), this.world.tiles.length);
    this.world.tiles.forEach((t, i) => writeTS(this.lotPick.instanceMatrix.array, i * 16, t.x, 0, t.z, 0.92, 0.3, 0.92));
    this.lotPick.visible = false;
    this.scene.add(this.lotPick);
  }

  #buildBuildings() {
    const parts = []; const owner = [];
    const spires = []; const aviation = [];
    this.specs.forEach((s, i) => {
      for (const p of s.parts) { parts.push(p); owner.push(i); }
      if (s.spire) spires.push({ ...s.spire, owner: i });
      for (const av of s.aviation) aviation.push({ ...av, owner: i });
    });
    this.parts = parts; this.partOwner = Int32Array.from(owner);
    const n = Math.max(1, parts.length);
    const geo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    const size = new Float32Array(n * 3); const params = new Float32Array(n * 4);
    parts.forEach((p, k) => {
      const s = this.specs[owner[k]];
      size.set([p.w, p.h, p.d], k * 3);
      const kind = { facade: 0, solid: 1, crown: 2, trim: 3, awning: 4 }[p.kind] ?? 1;
      params.set([MATERIALS.indexOf(s.material), kind, rand01(this.world.tiles[owner[k]].date, 'seed') * 97, p.y], k * 4);
    });
    geo.setAttribute('aSize', new THREE.InstancedBufferAttribute(size, 3));
    geo.setAttribute('aParams', new THREE.InstancedBufferAttribute(params, 4));
    this.facadeMat = createFacadeMaterial(this.facadeUniforms);
    this.buildings = new THREE.InstancedMesh(geo, this.facadeMat, n);
    this.buildings.count = parts.length;
    this.buildings.castShadow = true; this.buildings.receiveShadow = true;
    this.buildings.setColorAt(0, new THREE.Color());
    this.scene.add(this.buildings);

    this.spires = spires;
    this.spireMat = new THREE.MeshStandardMaterial({ metalness: 0.9, roughness: 0.25 });
    this.spireMesh = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 10).translate(0, 0.5, 0), this.spireMat, Math.max(1, spires.length));
    this.spireMesh.count = spires.length; this.spireMesh.castShadow = true;
    this.scene.add(this.spireMesh);

    this.aviation = aviation;
    this.aviationMat = new THREE.MeshBasicMaterial({ color: 0xff3b30, transparent: true });
    this.aviationMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.045, 8, 6), this.aviationMat, Math.max(1, aviation.length));
    this.aviationMesh.count = aviation.length;
    this.scene.add(this.aviationMesh);
  }

  #buildTrees() {
    const trees = [];
    this.specs.forEach((s, i) => s.trees.forEach((t) => trees.push({ ...t, owner: i })));
    // Lots with no day (the start of the first week, empty blocks at the end) are parks too.
    const used = new Set(this.world.tiles.map((t) => `${t.week}:${t.dow}`));
    for (const b of this.world.blocks) {
      for (let slot = 0; slot < 7; slot++) {
        if (used.has(`${b.week}:${slot}`)) continue;
        const o = lotOffset(slot);
        for (let k = 0; k < 3; k++) {
          trees.push({ x: b.x + o.dx + (rand01(`${b.week}a${slot}`, k) - 0.5) * 0.7, z: b.z + o.dz + (rand01(`${b.week}b${slot}`, k) - 0.5) * 0.7, s: 0.18 + rand01(`s${b.week}`, k + slot) * 0.1, owner: -1 });
        }
      }
    }
    this.trees = trees;
    const n = Math.max(1, trees.length);
    this.trunkMat = new THREE.MeshStandardMaterial({ roughness: 1 });
    this.canopyMat = new THREE.MeshStandardMaterial({ roughness: 0.95 });
    this.trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.12, 0.16, 1, 6).translate(0, 0.5, 0), this.trunkMat, n);
    this.canopies = new THREE.InstancedMesh(canopyGeometry(), this.canopyMat, n);
    this.trunks.count = this.canopies.count = trees.length;
    this.trunks.castShadow = this.canopies.castShadow = true;
    this.canopies.receiveShadow = true;
    this.canopies.setColorAt(0, new THREE.Color());
    this.scene.add(this.trunks, this.canopies);
  }

  #buildStreetLife() {
    const { hx, hz } = this;
    const ex = hx + STREET / 2; const ez = hz + STREET / 2;
    const cars = [];
    for (let k = 0; k <= this.world.rows; k++) {
      const z = -hz + k * BLOCK_D;
      for (const [lane, dir] of [[-0.2, 1], [0.2, -1]]) {
        for (let i = 0; i < 5; i++) cars.push({ axis: 0, line: z + lane, dir, speed: 0.0011 + rand01(`v${k}${lane}`, i) * 0.0012, phase: rand01(`p${k}${lane}`, i) * 2 * ex, len: 2 * ex });
      }
    }
    for (let k = 0; k <= CITY_COLS; k += 2) {
      const x = -hx + k * BLOCK_W;
      for (const [lane, dir] of [[-0.2, -1], [0.2, 1]]) {
        for (let i = 0; i < 2; i++) cars.push({ axis: 1, line: x + lane, dir, speed: 0.001 + rand01(`w${k}${lane}`, i) * 0.001, phase: rand01(`q${k}${lane}`, i) * 2 * ez, len: 2 * ez });
      }
    }
    this.cars = cars;
    this.carMat = new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.5 });
    this.carMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), this.carMat, cars.length);
    this.carMesh.castShadow = true;
    const palette = ['#d9dde2', '#2b2f36', '#b3261e', '#2f5fa8', '#e2b33c', '#8a9096', '#f2f2f0'];
    const c = new THREE.Color();
    cars.forEach((car, i) => this.carMesh.setColorAt(i, c.set(palette[Math.floor(rand01('car', i) * palette.length)])));
    this.cabinMat = new THREE.MeshStandardMaterial({ color: 0x1b2430, roughness: 0.05, metalness: 0.6 });
    this.cabins = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), this.cabinMat, cars.length);
    this.cabins.castShadow = true;
    this.headMat = new THREE.MeshBasicMaterial({ color: 0xfff2c4 });
    this.heads = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), this.headMat, cars.length);
    this.tailMat = new THREE.MeshBasicMaterial({ color: 0x5a0d0d });
    this.tails = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), this.tailMat, cars.length);
    this.scene.add(this.carMesh, this.cabins, this.heads, this.tails);
  }

  /** Street furniture and rooftop details (static, built once). */
  #buildDetails() {
    const { hx, hz } = this;
    const ex = hx + STREET / 2; const ez = hz + STREET / 2;
    const tmp = [];

    // Crosswalks: five stripes on each side of every intersection.
    for (let i = 0; i <= CITY_COLS; i++) {
      for (let k = 0; k <= this.world.rows; k++) {
        const x = -hx + i * BLOCK_W; const z = -hz + k * BLOCK_D;
        for (const side of [-1, 1]) {
          for (let s2 = -2; s2 <= 2; s2++) {
            tmp.push([x + side * (STREET / 2 + 0.12), z + s2 * 0.09, 0.16, 0.05]); // across the x-street
            tmp.push([x + s2 * 0.09, z + side * (STREET / 2 + 0.12), 0.05, 0.16]); // across the z-street
          }
        }
      }
    }
    const zebra = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), this.laneMat, tmp.length);
    tmp.forEach(([x, z, w, d], i) => writeTS(zebra.instanceMatrix.array, i * 16, x, 0.007, z, w, 1, d));
    zebra.receiveShadow = true;
    this.scene.add(zebra);

    // Street lights along every block edge (cool white at night).
    const lights = [];
    for (const b of this.world.blocks) {
      const w = 2 * LOT + 0.06; const d = LOT + 0.06;
      for (const fx of [-1, -0.33, 0.33, 1]) { lights.push([b.x + fx * w, b.z - d, 1]); lights.push([b.x + fx * w, b.z + d, -1]); }
    }
    this.streetLights = lights;
    const n = lights.length;
    this.lightPoleMat = new THREE.MeshStandardMaterial({ color: 0x2f343b, metalness: 0.7, roughness: 0.45 });
    const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.012, 0.016, 1, 5).translate(0, 0.5, 0), this.lightPoleMat, n);
    const arms = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), this.lightPoleMat, n);
    this.streetHeadMat = new THREE.MeshBasicMaterial({ color: 0xc9ced4 });
    const heads = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), this.streetHeadMat, n);
    lights.forEach(([x, z, dir], i) => {
      writeTS(poles.instanceMatrix.array, i * 16, x, 0.04, z, 1, 0.36, 1);
      writeTS(arms.instanceMatrix.array, i * 16, x, 0.4, z - dir * 0.05, 0.012, 0.012, 0.1);
      writeTS(heads.instanceMatrix.array, i * 16, x, 0.39, z - dir * 0.1, 0.035, 0.012, 0.05);
    });
    poles.castShadow = true;
    this.scene.add(poles, arms, heads);

    // Water towers and antennas on roofs.
    const tanks = []; const ants = [];
    this.specs.forEach((s, i) => { s.tanks.forEach((t) => tanks.push({ ...t, owner: i })); s.antennas.forEach((a) => ants.push({ ...a, owner: i })); });
    this.tanks = tanks; this.ants = ants;
    this.tankMat = new THREE.MeshStandardMaterial({ color: 0x6b5443, roughness: 0.9 });
    this.tankBody = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 12).translate(0, 0.5, 0), this.tankMat, Math.max(1, tanks.length));
    this.tankRoof = new THREE.InstancedMesh(new THREE.ConeGeometry(1.08, 1, 12).translate(0, 0.5, 0), this.tankMat, Math.max(1, tanks.length));
    this.antMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.008, 0.014, 1, 5).translate(0, 0.5, 0), this.lightPoleMat, Math.max(1, ants.length));
    this.tankBody.count = this.tankRoof.count = tanks.length;
    this.antMesh.count = ants.length;
    this.tankBody.castShadow = this.tankRoof.castShadow = this.antMesh.castShadow = true;
    this.scene.add(this.tankBody, this.tankRoof, this.antMesh);
  }

  #buildStreaks() {
    this.lampTiles = this.world.tiles.filter((t) => t.currentStreak);
    const n = Math.max(1, this.lampTiles.length);
    this.poleMat = new THREE.MeshStandardMaterial({ color: 0x3b4048, metalness: 0.6, roughness: 0.4 });
    this.lampHeadMat = new THREE.MeshBasicMaterial();
    this.poolMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    this.poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.018, 0.024, 1, 6).translate(0, 0.5, 0), this.poleMat, n);
    this.lampHeads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.06, 10, 8), this.lampHeadMat, n);
    this.pools = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2), this.poolMat, n);
    this.poles.count = this.lampHeads.count = this.pools.count = this.lampTiles.length;
    this.poles.castShadow = true;
    this.scene.add(this.poles, this.lampHeads, this.pools);

    const ls = this.world.tiles.filter((t) => t.longestStreak);
    this.rail = null;
    if (ls.length >= 2) {
      const pts = ls.map((t) => new THREE.Vector3(t.x, 0.62, t.z + 0.55));
      const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.2);
      this.railMat = new THREE.MeshStandardMaterial({ roughness: 0.3, metalness: 0.4 });
      this.rail = new THREE.Mesh(new THREE.TubeGeometry(curve, Math.max(24, ls.length * 10), 0.045, 8, false), this.railMat);
      this.rail.castShadow = true;
      this.rail.userData.lastWeek = ls.at(-1).week;
      this.scene.add(this.rail);
      this.pylons = new THREE.InstancedMesh(new THREE.BoxGeometry(0.05, 1, 0.05).translate(0, 0.5, 0), this.poleMat, ls.length);
      ls.forEach((t, i) => writeTS(this.pylons.instanceMatrix.array, i * 16, t.x, 0.04, t.z + 0.55, 1, 0.58, 1));
      this.pylons.castShadow = true;
      this.scene.add(this.pylons);
    }
  }

  #buildCursor() {
    const edges = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0));
    this.cursor = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true }));
    this.cursor.renderOrder = 10;
    this.cursor.visible = false;
    this.scene.add(this.cursor);
  }

  // ---------- state ----------

  /** Compatibility: day = golden hour, night = 22:30. */
  setMode(mode) {
    this.setTimeOfDay(mode === 'night' ? NIGHT : GOLDEN_HOUR);
  }

  /** Drive sun, sky, lights, palette and window lights from an hour (0–24). */
  setTimeOfDay(hour) {
    const st = this.atmosphere.setHour(hour, { fog: this.scene.fog });
    this.hourValue = st.hour;
    this.nightFactor = st.night;
    this.mode = st.night > 0.5 ? 'night' : 'day';
    this.pipeline.setNight(st.night);
    const th = blendTheme(this.themes.day, this.themes.night, st.night);

    const ou = this.ocean.uniforms;
    ou.uDeep.value.set('#0d3b52').lerp(_cb.set('#0b1a33'), st.night);
    ou.uShallow.value.set('#2c8c94').lerp(_cb.set('#12304a'), st.night);
    ou.uFoam.value.set('#e8f2f2').lerp(_cb.set('#3a4660'), st.night);
    this.mainland.hills.material.color.set('#5f7a5a').lerp(_cb.set('#121826'), st.night * 0.9);
    this.mainland.farMat.emissiveIntensity = 0.06 * st.night;
    this.mainland.farMat.color.set('#7d8a99').lerp(_cb.set('#1a2036'), st.night);
    this.sandMat.color.set(th.sand);
    this.landMat.color.set(th.ground);
    this.asphaltMat.color.set(th.asphalt);
    this.laneMat.color.set(th.lane);
    this.walkMat.color.set(th.sidewalk);
    this.grassMat.color.set(th.grass);
    this.plazaMat.color.set(th.sidewalk).lerp(new THREE.Color('#ffffff'), 0.2);
    this.trunkMat.color.set(th.trunk);
    this.spireMat.color.set(th.spire);

    const u = this.facadeUniforms;
    u.uNight.value = st.night;
    MATERIALS.forEach((m, i) => u.uWin.value[i].set(th.materials[m].win));
    u.uRoof.value.set(th.roof);
    u.uLit.value.set(th.litWindow);

    const c = new THREE.Color();
    this.parts.forEach((part, k) => {
      const s = this.specs[this.partOwner[k]];
      let col;
      if (part.kind === 'solid') col = th.plant;
      else if (part.kind === 'trim') col = th.materials[s.material].frame;
      else if (part.kind === 'awning') col = AWNINGS[Math.floor(rand01(`aw${this.partOwner[k]}`, 1) * AWNINGS.length)];
      else col = th.materials[part.kind === 'crown' ? 'glass' : s.material].wall;
      this.buildings.setColorAt(k, c.set(col));
    });
    if (this.buildings.instanceColor) this.buildings.instanceColor.needsUpdate = true;
    this.trees.forEach((t, i) => this.canopies.setColorAt(i, c.set(t.kind === 'conifer' ? th.trees[2] : th.trees[Math.floor(rand01('tree', i) * th.trees.length)]).multiplyScalar(t.kind === 'conifer' ? 0.8 : 1)));
    if (this.canopies.instanceColor) this.canopies.instanceColor.needsUpdate = true;

    const night = st.night > 0.5;
    this.lampHeadMat.color.set(night ? th.lamp : '#d9d4c3');
    this.poolMat.color.set(th.lamp);
    this.poolMat.opacity = night ? 0.45 : 0;
    this.headMat.color.set(night ? '#fff2c4' : '#c9ced4');
    this.tailMat.color.set(night ? '#ff2a1a' : '#5a0d0d');
    this.streetHeadMat.color.set(night ? '#fff6e0' : '#c9ced4');
    if (this.rail) {
      this.railMat.color.set(th.rail);
      this.railMat.emissive.set(th.rail);
      this.railMat.emissiveIntensity = night ? 0.7 : 0.1;
    }
    this.cursor.material.color.set(night ? '#ffffff' : '#10161f');
  }

  /** Show weeks [0, n). Newly revealed weeks grow in unless motion is reduced. */
  setVisibleWeeks(n, now = performance.now()) {
    const prev = this.visibleWeeks;
    this.visibleWeeks = n;
    for (let w = 0; w < this.weekGrowth.length; w++) {
      if (w >= n) this.weekGrowth[w] = 0;
      else if (w >= prev && !this.reducedMotion) { this.weekGrowth[w] = 0; this.weekGrowStart[w] = now + (w - prev) * 55; }
      else if (w >= prev) this.weekGrowth[w] = 1;
    }
    const tiles = this.world.tiles;
    const firstHidden = (list, weekOf) => { let k = 0; while (k < list.length && weekOf(list[k], k) < n) k++; return k; };
    this.buildings.count = firstHidden(this.parts, (_, k) => tiles[this.partOwner[k]].week);
    this.spireMesh.count = firstHidden(this.spires, (s) => tiles[s.owner].week);
    this.aviationMesh.count = firstHidden(this.aviation, (a) => tiles[a.owner].week);
    // Day trees come first (chronological); the filler parks show only with the full year.
    let tc = 0;
    while (tc < this.trees.length && (this.trees[tc].owner < 0 ? n >= this.world.weeks : tiles[this.trees[tc].owner].week < n)) tc++;
    this.trunks.count = this.canopies.count = tc;
    this.lotPick.count = firstHidden(tiles, (t) => t.week);
    this.tankBody.count = this.tankRoof.count = firstHidden(this.tanks, (q) => tiles[q.owner].week);
    this.antMesh.count = firstHidden(this.ants, (q) => tiles[q.owner].week);
    const lc = firstHidden(this.lampTiles, (t) => t.week);
    this.poles.count = this.lampHeads.count = this.pools.count = lc;
    if (this.rail) { this.rail.visible = this.rail.userData.lastWeek < n; this.pylons.visible = this.rail.visible; }
  }

  get growing() {
    for (let w = 0; w < this.visibleWeeks; w++) if (this.weekGrowth[w] < 1) return true;
    return false;
  }

  /** Update animated instances for time t (ms). Allocation-free. */
  updateMatrices(t) {
    const animate = !this.reducedMotion;
    const g = this.weekGrowth; const tiles = this.world.tiles;
    if (animate) {
      for (let w = 0; w < this.visibleWeeks; w++) {
        if (g[w] < 1 && t >= this.weekGrowStart[w]) g[w] = Math.min(1, (t - this.weekGrowStart[w]) / GROW_MS);
      }
    }
    const ease = (x) => 1 - (1 - x) ** 3;

    const ba = this.buildings.instanceMatrix.array;
    for (let k = 0; k < this.parts.length; k++) {
      const p = this.parts[k]; const e = ease(g[tiles[this.partOwner[k]].week]);
      writeTS(ba, k * 16, p.x, p.y * e, p.z, p.w, Math.max(0.0001, p.h * e), p.d);
    }
    this.buildings.instanceMatrix.needsUpdate = true;

    const sa = this.spireMesh.instanceMatrix.array;
    for (let k = 0; k < this.spires.length; k++) {
      const s = this.spires[k]; const e = ease(g[tiles[s.owner].week]);
      writeTS(sa, k * 16, s.x, s.y * e, s.z, s.r, Math.max(0.0001, s.h * e), s.r);
    }
    this.spireMesh.instanceMatrix.needsUpdate = true;

    const aa = this.aviationMesh.instanceMatrix.array;
    for (let k = 0; k < this.aviation.length; k++) {
      const av = this.aviation[k]; const e = ease(g[tiles[av.owner].week]);
      writeTS(aa, k * 16, av.x, av.y * e + 0.04, av.z, e, e, e);
    }
    this.aviationMesh.instanceMatrix.needsUpdate = true;
    const night = this.nightFactor > 0.5;
    this.aviationMat.opacity = animate ? (Math.sin(t * 0.004) > 0.6 ? 1 : (night ? 0.18 : 0.35)) : 1;

    const ta = this.trunks.instanceMatrix.array; const ca = this.canopies.instanceMatrix.array;
    for (let k = 0; k < this.trees.length; k++) {
      const tr = this.trees[k];
      const e = tr.owner < 0 ? 1 : ease(g[tiles[tr.owner].week]);
      const sway = animate ? Math.sin(t * 0.0012 + k) * 0.01 : 0;
      writeTS(ta, k * 16, tr.x, 0.05, tr.z, tr.s * 0.35, tr.s * 1.3 * e, tr.s * 0.35);
      if (tr.kind === 'conifer') writeTS(ca, k * 16, tr.x + sway, 0.05 + tr.s * 1.9 * e, tr.z, tr.s * 0.62 * e, tr.s * 1.9 * e, tr.s * 0.62 * e);
      else writeTS(ca, k * 16, tr.x + sway, 0.05 + tr.s * 1.6 * e, tr.z, tr.s * e, tr.s * 1.15 * e, tr.s * e);
    }
    this.trunks.instanceMatrix.needsUpdate = true;
    this.canopies.instanceMatrix.needsUpdate = true;

    const pa = this.poles.instanceMatrix.array; const la = this.lampHeads.instanceMatrix.array; const qa = this.pools.instanceMatrix.array;
    for (let k = 0; k < this.lampTiles.length; k++) {
      const tl = this.lampTiles[k]; const e = ease(g[tl.week]);
      const x = tl.x + 0.42; const z = tl.z + 0.5;
      writeTS(pa, k * 16, x, 0.04, z, 1, 0.46 * e, 1);
      writeTS(la, k * 16, x, 0.04 + 0.48 * e, z, e, e, e);
      writeTS(qa, k * 16, x, 0.047, z, 0.42 * e, 1, 0.42 * e);
    }
    this.poles.instanceMatrix.needsUpdate = true;
    this.lampHeads.instanceMatrix.needsUpdate = true;
    this.pools.instanceMatrix.needsUpdate = true;

    const cm = this.carMesh.instanceMatrix.array; const hm = this.heads.instanceMatrix.array;
    for (let k = 0; k < this.cars.length; k++) {
      const c = this.cars[k];
      const d = ((c.phase + (animate ? t * c.speed : 0)) % c.len) - c.len / 2;
      const along = d * c.dir;
      const x = c.axis === 0 ? along : c.line; const z = c.axis === 0 ? c.line : along;
      writeTS(cm, k * 16, x, 0.012, z, c.axis === 0 ? 0.3 : 0.15, 0.075, c.axis === 0 ? 0.15 : 0.3);
      const fx = c.axis === 0 ? x + c.dir * 0.152 : x; const fz = c.axis === 0 ? z : z + c.dir * 0.152;
      writeTS(hm, k * 16, fx, 0.06, fz, c.axis === 0 ? 0.01 : 0.11, 0.025, c.axis === 0 ? 0.11 : 0.01);
      const bx = c.axis === 0 ? x - c.dir * 0.152 : x; const bz = c.axis === 0 ? z : z - c.dir * 0.152;
      writeTS(this.tails.instanceMatrix.array, k * 16, bx, 0.065, bz, c.axis === 0 ? 0.01 : 0.11, 0.02, c.axis === 0 ? 0.11 : 0.01);
      const cx = c.axis === 0 ? x - c.dir * 0.02 : x; const cz = c.axis === 0 ? z : z - c.dir * 0.02;
      writeTS(this.cabins.instanceMatrix.array, k * 16, cx, 0.085, cz, c.axis === 0 ? 0.17 : 0.13, 0.055, c.axis === 0 ? 0.13 : 0.17);
    }
    this.tails.instanceMatrix.needsUpdate = true;
    this.cabins.instanceMatrix.needsUpdate = true;
    this.carMesh.instanceMatrix.needsUpdate = true;
    this.heads.instanceMatrix.needsUpdate = true;

    const tb = this.tankBody.instanceMatrix.array; const tr2 = this.tankRoof.instanceMatrix.array;
    for (let k = 0; k < this.tanks.length; k++) {
      const q = this.tanks[k]; const e = ease(g[tiles[q.owner].week]);
      writeTS(tb, k * 16, q.x, q.y * e, q.z, q.r * e, q.h * e, q.r * e);
      writeTS(tr2, k * 16, q.x, (q.y + q.h) * e, q.z, q.r * e, q.h * 0.45 * e, q.r * e);
    }
    this.tankBody.instanceMatrix.needsUpdate = true;
    this.tankRoof.instanceMatrix.needsUpdate = true;
    const am = this.antMesh.instanceMatrix.array;
    for (let k = 0; k < this.ants.length; k++) {
      const q = this.ants[k]; const e = ease(g[tiles[q.owner].week]);
      writeTS(am, k * 16, q.x, q.y * e, q.z, 1, q.h * e, 1);
    }
    this.antMesh.instanceMatrix.needsUpdate = true;

    if (animate) this.ocean.uniforms.uTime.value = t * 0.001;
    this.harbour.update(t, animate);
    if (this.rail && night && animate) this.railMat.emissiveIntensity = 0.65 + Math.sin(t * 0.002) * 0.15;
  }

  // ---------- interaction ----------

  /** Bounds of what a tile shows: the building, or the lot for parks. */
  boundsOf(tile) {
    const s = this.specs[tile.index];
    if (s.typology === 'park' || !s.footprint.w) return { x: tile.x, z: tile.z, w: 0.94, d: 0.94, h: 0.3 };
    return { x: s.footprint.x, z: s.footprint.z, w: s.footprint.w + 0.04, d: s.footprint.d + 0.04, h: s.height + 0.04 };
  }

  setCursor(tile) {
    this.cursorTile = tile;
    this.cursor.visible = Boolean(tile);
    if (tile) {
      const b = this.boundsOf(tile);
      this.cursor.position.set(b.x, 0, b.z);
      this.cursor.scale.set(b.w, b.h, b.d);
    }
  }

  pick(clientX, clientY) {
    const r = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    this.buildings.computeBoundingSphere();
    const hb = this.raycaster.intersectObject(this.buildings, false);
    this.lotPick.computeBoundingSphere();
    const hl = this.raycaster.intersectObject(this.lotPick, false);
    const b = hb[0]; const l = hl[0];
    if (b && (!l || b.distance <= l.distance + 0.5)) return this.world.tiles[this.partOwner[b.instanceId]];
    return l ? this.world.tiles[l.instanceId] : null;
  }

  screenOf(tile) {
    const r = this.renderer.domElement.getBoundingClientRect();
    const b = this.boundsOf(tile);
    this.tmpV.set(b.x, b.h + 0.15, b.z).project(this.camera);
    return { x: ((this.tmpV.x + 1) / 2) * r.width, y: ((1 - this.tmpV.y) / 2) * r.height };
  }

  resize(w, h) {
    this.pipeline.setSize(w, h);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
  }

  /** Home view that fits the city at a given extra yaw; portrait screens turn 90°. */
  fitView(yaw = 0) {
    const portrait = this.camera.aspect < 0.9;
    const theta = (portrait ? Math.PI / 2 : 0) + yaw;
    const hx = this.hx + ISLAND_MARGIN + 0.8; const hz = this.hz + ISLAND_MARGIN + 0.8;
    const c = Math.abs(Math.cos(theta)); const s = Math.abs(Math.sin(theta));
    const across = hx * c + hz * s; // half-width on screen
    const along = hx * s + hz * c; // half-depth (foreshortened)
    const vHalf = Math.tan((this.camera.fov * Math.PI) / 360);
    const hHalf = vHalf * this.camera.aspect;
    const radius = Math.max(across / hHalf, (along * 0.75) / vHalf) * 0.9;
    return { radius: Math.min(120, Math.max(20, radius)), theta };
  }

  render(t) {
    this.time = t;
    this.updateMatrices(t);
    if (!this.reducedMotion) this.atmosphere.tick(t);
    this.pipeline.render();
  }
}
