import { BufferAttribute, BufferGeometry, Color, Vector3 } from 'three';
import { Rng } from '../core/random';
import { FACADE_TILE, LAYER } from '../gfx/textures';
import { CELL, STREET, WATER_Y, type Building, type CityLayout } from './cityLayout';

type V3 = readonly [number, number, number];
interface Skin { layer: number; tint: Color; lit: number; grid: number; glow?: number; uo?: number; vo?: number }

/** Indexed quad soup with the packed attributes used by the city material. */
class ChunkBuilder {
  private pos: number[] = [];
  private nor: number[] = [];
  private uv: number[] = [];
  private col: number[] = [];
  private data: number[] = [];
  private idx: number[] = [];

  quad(p: readonly [V3, V3, V3, V3], uv: readonly [number, number, number, number, number, number, number, number], s: Skin, normals?: readonly [V3, V3, V3, V3]): void {
    const b = this.pos.length / 3;
    const [a, c, d] = [p[0], p[1], p[3]];
    const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    for (let i = 0; i < 4; i++) {
      this.pos.push(...p[i]!);
      const n = normals?.[i];
      this.nor.push((n ? n[0] : nx) * 127, (n ? n[1] : ny) * 127, (n ? n[2] : nz) * 127, 0);
      this.uv.push(uv[i * 2]!, uv[i * 2 + 1]!);
      this.col.push(s.tint.r * 255, s.tint.g * 255, s.tint.b * 255, 255);
      this.data.push(s.layer, s.grid * 255, s.lit * 255, (s.glow ?? 0) * 255);
    }
    this.idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  wall(a: V3, b: V3, h: number, s: Skin): void {
    const L = Math.hypot(b[0] - a[0], b[2] - a[2]) / FACADE_TILE, H = h / FACADE_TILE, uo = s.uo ?? 0, vo = s.vo ?? 0;
    this.quad([a, b, [b[0], b[1] + h, b[2]], [a[0], a[1] + h, a[2]]], [uo, vo, uo + L, vo, uo + L, vo + H, uo, vo + H], s);
  }
  /** Upright box on y0; `rot` in radians about Y; no bottom face. */
  box(x: number, y0: number, z: number, w: number, h: number, d: number, s: Skin, top: Skin | null = s, rot = 0): void {
    const c = Math.cos(rot), n = Math.sin(rot);
    const P = (i: number, j: number): V3 => [x + i * w * 0.5 * c + j * d * 0.5 * n, y0, z - i * w * 0.5 * n + j * d * 0.5 * c];
    const a = P(-1, 1), b = P(1, 1), e = P(1, -1), f = P(-1, -1);
    this.wall(a, b, h, s); this.wall(b, e, h, s); this.wall(e, f, h, s); this.wall(f, a, h, s);
    if (top) {
      const up = (p: V3): V3 => [p[0], y0 + h, p[2]];
      const U = w / FACADE_TILE, V = d / FACADE_TILE;
      this.quad([up(a), up(b), up(e), up(f)], [0, 0, U, 0, U, V, 0, V], top);
    }
  }
  /** Smooth-sided frustum stack about a vertical axis: profile is [y, r]. */
  turned(x: number, z: number, profile: ReadonlyArray<readonly [number, number]>, seg: number, s: Skin): void {
    for (let k = 0; k < profile.length - 1; k++) {
      const [y0, r0] = profile[k]!, [y1, r1] = profile[k + 1]!;
      const l = Math.hypot(y1 - y0, r1 - r0) || 1, nr = (y1 - y0) / l, ny = -(r1 - r0) / l;
      const cu = Math.max(1, Math.round((2 * Math.PI * Math.max(r0, r1)) / FACADE_TILE * 4)) / 4;
      for (let i = 0; i < seg; i++) {
        const a = (i / seg) * Math.PI * 2, b = ((i + 1) / seg) * Math.PI * 2;
        const sa = Math.sin(a), ca = Math.cos(a), sb = Math.sin(b), cb = Math.cos(b);
        const na: V3 = [sa * nr, ny, ca * nr], nb: V3 = [sb * nr, ny, cb * nr];
        const v0 = y0 / FACADE_TILE, v1 = (y1 + Math.abs(r1 - r0)) / FACADE_TILE;
        this.quad(
          [[x + sa * r0, y0, z + ca * r0], [x + sb * r0, y0, z + cb * r0], [x + sb * r1, y1, z + cb * r1], [x + sa * r1, y1, z + ca * r1]],
          [(i / seg) * cu, v0, ((i + 1) / seg) * cu, v0, ((i + 1) / seg) * cu, v1, (i / seg) * cu, v1], s, [na, nb, nb, na],
        );
      }
    }
  }
  beam(a: V3, b: V3, w: number, s: Skin): void {
    const d = new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    const u = new Vector3(0, 1, 0);
    if (Math.abs(d.y) > 0.95) u.set(1, 0, 0);
    const r = new Vector3().crossVectors(d, u).normalize().multiplyScalar(w / 2);
    u.crossVectors(r, d).normalize().multiplyScalar(w / 2);
    const P = (p: V3, i: number, j: number): V3 => [p[0] + r.x * i + u.x * j, p[1] + r.y * i + u.y * j, p[2] + r.z * i + u.z * j];
    const k: ReadonlyArray<readonly [number, number]> = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let i = 0; i < 4; i++) {
      const [i0, j0] = k[i]!, [i1, j1] = k[(i + 1) % 4]!;
      this.quad([P(a, i0, j0), P(b, i0, j0), P(b, i1, j1), P(a, i1, j1)], [0, 0, 0.2, 0, 0.2, 0.01, 0, 0.01], s);
    }
  }

  get empty(): boolean { return this.idx.length === 0; }
  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Int8Array(this.nor), 4, true));
    g.setAttribute('aUv', new BufferAttribute(new Float32Array(this.uv), 2));
    g.setAttribute('color', new BufferAttribute(new Uint8Array(this.col.map((v) => Math.min(255, v))), 4, true));
    g.setAttribute('aData', new BufferAttribute(new Uint8Array(this.data.map((v) => Math.min(255, v))), 4, false));
    g.setIndex(new BufferAttribute(new Uint32Array(this.idx), 1));
    g.computeBoundingSphere();
    return g;
  }
}

export interface CityLight { pos: V3; color: V3; size: number; /** 0 steady, otherwise blink phase */ blink: number; grid: number }
export interface Street { a: V3; b: V3 }
export interface CityGeometry {
  chunks: BufferGeometry[];
  lights: CityLight[];
  plumes: Array<{ pos: V3; scale: number; steam: boolean }>;
  streets: Street[];
}

const SECTORS = 9;

/** Turns the layout into a handful of frustum-cullable merged meshes. */
export function buildCity(layout: CityLayout): CityGeometry {
  const sectors = Array.from({ length: SECTORS + 1 }, () => new ChunkBuilder());
  const chunkFor = (x: number, z: number): ChunkBuilder => {
    if (Math.hypot(x, z) < 320) return sectors[SECTORS]!;
    const a = Math.atan2(x, -z) / 4.2 + 0.5;
    return sectors[Math.max(0, Math.min(SECTORS - 1, Math.floor(a * SECTORS)))]!;
  };
  const out: CityGeometry = { chunks: [], lights: [], plumes: [], streets: [] };
  const white = new Color(1, 1, 1);

  for (const c of layout.cells) {
    const b = chunkFor(c.x, c.z), h = CELL / 2;
    if (c.water) continue;
    const s: Skin = { layer: c.yard ? LAYER.yard : LAYER.streets, tint: white, lit: 0.95, grid: c.grid };
    b.quad([[c.x - h, 0, c.z + h], [c.x + h, 0, c.z + h], [c.x + h, 0, c.z - h], [c.x - h, 0, c.z - h]], [0, 0, 1, 0, 1, 1, 0, 1], s);
    const quay: Skin = { layer: LAYER.concrete, tint: new Color(0.5, 0.5, 0.52), lit: 0, grid: c.grid, vo: 0.02 };
    const depth = -WATER_Y + 1;
    const edge = (dx: number, dz: number, p: V3, q: V3): void => {
      if (!layout.isWater(c.ix + dx, c.iz + dz)) return;
      b.wall(p, q, depth, quay);
      for (let i = 0; i < 3; i++) {
        const t = (i + 0.5) / 3;
        out.lights.push({ pos: [p[0] + (q[0] - p[0]) * t, 3.5, p[2] + (q[2] - p[2]) * t], color: [1, 0.62, 0.3], size: 2.1, blink: 0, grid: c.grid });
      }
    };
    const y = -depth;
    edge(0, 1, [c.x - h, y, c.z + h], [c.x + h, y, c.z + h]);
    edge(0, -1, [c.x + h, y, c.z - h], [c.x - h, y, c.z - h]);
    edge(1, 0, [c.x + h, y, c.z + h], [c.x + h, y, c.z - h]);
    edge(-1, 0, [c.x - h, y, c.z - h], [c.x - h, y, c.z + h]);
  }

  for (const bd of [...layout.buildings].sort((p, q) => p.dist - q.dist)) raise(chunkFor(bd.x, bd.z), bd, out);
  buildBridges(layout, chunkFor, out);
  buildOutskirts(chunkFor);
  collectStreets(layout, out);

  out.chunks = sectors.filter((s) => !s.empty).map((s) => s.build());
  return out;
}

const TINTS = [0xb9b2a8, 0x9aa0a8, 0x8c8782, 0xa89a8a, 0x7f8a94, 0xa7a9ab, 0x94857a].map((h) => new Color(h));

function raise(b: ChunkBuilder, bd: Building, out: CityGeometry): void {
  const r = new Rng(Math.floor(bd.seed * 1e9));
  const near = bd.dist < 1100;
  const tint = r.pick(TINTS).clone().multiplyScalar(r.range(0.6, 1.05));
  const skin = (layer: number, lit = 0.8, t = tint): Skin =>
    ({ layer, tint: t, lit: lit * r.range(0.6, 1), grid: bd.grid, uo: r.int(0, 15) / 16, vo: r.int(0, 15) / 16 });
  const roof: Skin = { layer: LAYER.roof, tint: new Color(0.75, 0.75, 0.78), lit: 0, grid: bd.grid };
  const dark: Skin = { layer: LAYER.steel, tint: new Color(0.32, 0.33, 0.36), lit: 0, grid: bd.grid };
  const steel: Skin = { layer: LAYER.steel, tint, lit: 0, grid: bd.grid };
  const { x, z, w, d, h } = bd;
  const beacon = (bx: number, by: number, bz: number, size = 3.2): void => {
    out.lights.push({ pos: [bx, by, bz], color: [1, 0.08, 0.04], size, blink: 0.2 + r.next() * 0.8, grid: bd.grid });
  };
  const lamp = (bx: number, by: number, bz: number): void => {
    out.lights.push({ pos: [bx, by, bz], color: r.chance(0.6) ? [1, 0.72, 0.42] : [0.72, 0.86, 1], size: r.range(1.2, 2.2), blink: 0, grid: bd.grid });
  };
  const clutter = (cx: number, cy: number, cz: number, cw: number, cd: number, n: number): void => {
    for (let i = 0; i < n; i++) {
      const ux = r.range(3, 8), uz = r.range(3, 8);
      b.box(cx + r.range(-0.5, 0.5) * Math.max(0, cw - ux - 2), cy, cz + r.range(-0.5, 0.5) * Math.max(0, cd - uz - 2), ux, r.range(1.6, 4.5), uz, r.chance(0.5) ? dark : steel, roof);
    }
    if (r.chance(0.45)) {
      const ax = cx + r.range(-0.3, 0.3) * cw, az = cz + r.range(-0.3, 0.3) * cd, ah = r.range(6, 18);
      b.beam([ax, cy, az], [ax, cy + ah, az], 0.6, dark);
    }
  };
  const parapet = (cx: number, cy: number, cz: number, cw: number, cd: number, s: Skin): void => {
    if (!near) return;
    for (const [ox, oz, pw, pd] of [[0, cd / 2, cw + 0.8, 0.8], [0, -cd / 2, cw + 0.8, 0.8], [cw / 2, 0, 0.8, cd], [-cw / 2, 0, 0.8, cd]] as const)
      b.box(cx + ox, cy - 0.6, cz + oz, pw, 1.9, pd, s);
  };

  switch (bd.kind) {
    case 'slab': {
      const s = skin(r.chance(0.55) ? LAYER.residential : r.chance(0.5) ? LAYER.concrete : LAYER.curtain);
      if (h > 34 && r.chance(0.5)) {
        const h1 = h * r.range(0.6, 0.8);
        b.box(x, 0, z, w, h1, d, s, roof);
        b.box(x + w * r.range(-0.1, 0.1), h1, z + d * r.range(-0.18, 0.18), w * 0.76, h - h1, d * 0.58, s, roof);
        clutter(x, h, z, w * 0.7, d * 0.5, near ? 3 : 1);
        parapet(x, h1, z, w, d, steel);
      } else {
        b.box(x, 0, z, w, h, d, s, roof);
        clutter(x, h, z, w, d, near ? 5 : 2);
        parapet(x, h, z, w, d, steel);
      }
      if (near) { // stair cores and service risers break the silhouette
        b.box(x + w / 2 + 1, 0, z + d * r.range(-0.3, 0.3), 3, h + 3.5, 6, skin(LAYER.concrete, 0.3), roof);
        b.box(x, 0, z, w + 1.4, 4.6, d + 1.4, dark);
      }
      if (h > 48) beacon(x, h + 5, z);
      break;
    }
    case 'tower': {
      const s = skin(r.chance(0.6) ? LAYER.curtain : LAYER.residential, 0.9);
      const tiers = r.int(2, 4);
      b.box(x, 0, z, Math.min(70, w * 1.25), 13, Math.min(70, d * 1.25), skin(LAYER.concrete, 0.6), roof);
      let y = 0, tw = w, td = d;
      for (let i = 0; i < tiers; i++) {
        const th = i === tiers - 1 ? h - y : (h - y) * r.range(0.42, 0.66);
        b.box(x, y, z, tw, th, td, s, roof);
        if (near || h > 150) for (const sx of [-1, 1]) for (const sz of [-1, 1]) // corner piers
          b.box(x + sx * tw * 0.5, y, z + sz * td * 0.5, 2.6, th + 2.2, 2.6, steel);
        y += th;
        if (i < tiers - 1) { tw *= r.range(0.7, 0.88); td *= r.range(0.7, 0.88); }
      }
      b.box(x, y, z, tw * 0.62, 7, td * 0.62, dark, roof);
      clutter(x, y, z, tw, td, 3);
      const mast = r.range(14, 40);
      b.beam([x, y + 7, z], [x, y + 7 + mast, z], 1.1, dark);
      beacon(x, y + 7 + mast, z, 4);
      beacon(x - tw / 2, y + 2, z + td / 2, 2.4);
      break;
    }
    case 'spire': {
      const s = skin(LAYER.spire, 1, new Color(0.62, 0.68, 0.76));
      const seg = r.pick([6, 8]);
      const R = w * 0.56;
      b.box(x, 0, z, 70, 16, 70, skin(LAYER.concrete, 0.8), roof);
      b.turned(x, z, [[0, R], [h * 0.45, R * 0.9], [h * 0.47, R * 0.78], [h * 0.8, R * 0.64], [h * 0.82, R * 0.5], [h, R * 0.34], [h + 0.1, 0]], seg, s);
      for (let i = 0; i < 4; i++) { // buttress fins with light blades
        const a = (i / 4) * Math.PI * 2 + 0.4, cx = Math.sin(a), cz = Math.cos(a);
        b.beam([x + cx * R * 1.25, 0, z + cz * R * 1.25], [x + cx * R * 0.5, h * 0.93, z + cz * R * 0.5], 3.4, dark);
        b.beam([x + cx * R * 1.32, 6, z + cz * R * 1.32], [x + cx * R * 0.57, h * 0.9, z + cz * R * 0.57], 0.9, { ...dark, tint: new Color(0.28, 0.6, 1), glow: 0.22 });
      }
      b.beam([x, h, z], [x, h + 62, z], 2, dark);
      beacon(x, h + 62, z, 5);
      beacon(x, h + 30, z, 3);
      break;
    }
    case 'factory': {
      const s = skin(LAYER.cladding, 1);
      b.box(x, 0, z, w, h, d, s, roof);
      const bays = r.int(4, 6), bw = w / bays, peak = 6.5;
      for (let i = 0; i < bays; i++) { // saw-tooth north lights
        const x0 = x - w / 2 + i * bw, x1 = x0 + bw, z0 = z + d / 2 - 1, z1 = z - d / 2 + 1;
        const lit: Skin = { layer: LAYER.cladding, tint: white(0.9), lit: r.range(0.1, 0.8), grid: bd.grid, vo: 0.055 };
        b.quad([[x0, h, z0], [x0, h, z1], [x0, h + peak, z1], [x0, h + peak, z0]].reverse() as never, [0, 0, 1, 0, 1, 0.1, 0, 0.1], lit);
        b.quad([[x1, h, z0], [x1, h, z1], [x0, h + peak, z1], [x0, h + peak, z0]], [0, 0, d / FACADE_TILE, 0, d / FACADE_TILE, 0.2, 0, 0.2], steel);
        b.quad([[x0, h, z0], [x1, h, z0], [x0, h + peak, z0], [x0, h + peak, z0]], [0, 0, 0.1, 0, 0, 0.1, 0, 0.1], steel);
      }
      b.box(x + w * 0.5, 0, z, 10, h * 0.6, d * 0.5, skin(LAYER.concrete), roof);
      const ch = h + r.range(14, 34), sx = x - w * 0.36, sz = z - d * 0.3;
      b.turned(sx, sz, [[0, 2.6], [ch, 1.9], [ch, 0]], 10, steel);
      beacon(sx, ch + 1, sz, 2.6);
      if (near) for (let i = 0; i < 5; i++) lamp(x - w / 2 + (i + 0.5) * (w / 5), 7, z + d / 2 + 1);
      if (r.chance(0.35)) out.plumes.push({ pos: [sx, ch, sz], scale: 0.6, steam: false });
      break;
    }
    case 'tanks': {
      const n = r.pick([2, 2, 3]), p = w / n, rad = p * 0.4;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        const tx = x + (i - (n - 1) / 2) * p, tz = z + (j - (n - 1) / 2) * p, th = h * r.range(0.7, 1);
        const t: Skin = { layer: LAYER.steel, tint: new Color(0.82, 0.8, 0.77).multiplyScalar(r.range(0.6, 1)), lit: 0, grid: bd.grid };
        b.turned(tx, tz, [[0, rad], [th, rad], [th + rad * 0.2, rad * 0.62], [th + rad * 0.27, 0]], near ? 20 : 12, t);
        if (near) b.turned(tx, tz, [[th * 0.5, rad + 0.1], [th * 0.5, rad + 0.6], [th * 0.5 + 0.8, rad + 0.6], [th * 0.5 + 0.8, rad + 0.1]], 20, dark);
        lamp(tx + rad, th + 1, tz);
      }
      b.beam([x - w / 2, 4, z], [x + w / 2, 4, z], 1.6, steel);
      b.beam([x, 5, z - d / 2], [x, 5, z + d / 2], 1.6, dark);
      break;
    }
    case 'refinery': {
      const n = near ? 6 : 4;
      for (let i = 0; i < n; i++) {
        const cx = x + ((i % 3) - 1) * w * 0.3 + r.range(-4, 4), cz = z + (i < 3 ? -1 : 1) * d * 0.22 + r.range(-4, 4);
        const ch = h * r.range(0.5, 1), cr = r.range(2.2, 4.8);
        b.turned(cx, cz, [[0, cr], [ch * 0.62, cr], [ch * 0.67, cr * 0.72], [ch, cr * 0.72], [ch + 2, 0]], near ? 14 : 8, steel);
        for (let k = 1; k < (near ? 5 : 3); k++) {
          const py = (ch * k) / 5;
          b.turned(cx, cz, [[py, cr], [py, cr + 1.6], [py + 0.5, cr + 1.6], [py + 0.5, cr]], near ? 10 : 6, dark);
          lamp(cx + cr + 1.4, py + 1.6, cz + r.range(-2, 2));
        }
        b.beam([cx + cr, 0, cz], [cx + cr, ch * 0.9, cz], 0.9, dark);
      }
      for (let k = 0; k < 3; k++) { // pipe racks
        const py = 7 + k * 6;
        for (const off of [-2.2, 0, 2.2]) b.beam([x - w * 0.46, py, z + off], [x + w * 0.46, py, z + off], 1, k % 2 ? steel : dark);
        for (let i = 0; i < 6; i++) b.beam([x - w * 0.45 + i * w * 0.18, py - 6, z], [x - w * 0.45 + i * w * 0.18, py + 1, z], 0.8, dark);
      }
      const fx = x + w * 0.42, fz = z - d * 0.4, fh = h * 1.35;
      b.beam([fx, 0, fz], [fx, fh, fz], 1.3, dark);
      for (let k = 0; k < 3; k++) b.beam([fx + (k - 1) * 9, 0, fz + (k === 1 ? 10 : -5)], [fx, fh * 0.7, fz], 0.5, dark);
      if (r.chance(0.4)) {
        out.lights.push({ pos: [fx, fh + 3, fz], color: [1, 0.5, 0.14], size: 11, blink: -1, grid: bd.grid });
        out.plumes.push({ pos: [fx, fh + 4, fz], scale: 0.7, steam: false });
      } else beacon(fx, fh + 1, fz);
      break;
    }
    case 'cooling': {
      const t: Skin = { layer: LAYER.concrete, tint: new Color(0.78, 0.76, 0.74), lit: 0, grid: bd.grid, vo: 0.03 };
      const plain: Skin = { ...t, layer: LAYER.steel };
      const R = 29, prof: Array<[number, number]> = [];
      for (let i = 0; i <= 12; i++) {
        const v = i / 12;
        prof.push([6 + v * (h - 6), R * Math.sqrt(0.36 + ((v - 0.74) ** 2) * 1.16)]);
      }
      const rim = prof[12]!;
      b.turned(x, z, [...prof, [rim[0], rim[1] - 1.5], [rim[0] - 16, rim[1] - 3.5]], 28, plain);
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        b.beam([x + Math.sin(a) * R * 1.06, 0, z + Math.cos(a) * R * 1.06], [x + Math.sin(a + 0.2) * R * 0.95, 7, z + Math.cos(a + 0.2) * R * 0.95], 1.2, dark);
      }
      for (let i = 0; i < 4; i++) beacon(x + Math.sin(i * 1.57) * rim[1], h + 1, z + Math.cos(i * 1.57) * rim[1], 2.6);
      out.plumes.push({ pos: [x, h - 4, z], scale: 2.1, steam: true });
      break;
    }
    case 'stacks': {
      b.box(x, 0, z, w, h * 0.22, d, skin(LAYER.cladding, 1), roof);
      b.box(x - w * 0.2, h * 0.22, z, w * 0.4, h * 0.14, d * 0.7, skin(LAYER.cladding, 0.8), roof);
      const n = r.int(2, 3);
      for (let i = 0; i < n; i++) {
        const sx = x + (i - (n - 1) / 2) * 17, sz = z - d * 0.3, sh = h * r.range(0.88, 1);
        b.turned(sx, sz, [[0, 4.4], [sh * 0.8, 2.9]], 14, steel);
        b.turned(sx, sz, [[sh * 0.8, 2.95], [sh * 0.9, 2.8]], 14, { ...steel, tint: new Color(0.62, 0.17, 0.11) });
        b.turned(sx, sz, [[sh * 0.9, 2.8], [sh, 2.6], [sh, 2], [sh - 5, 2]], 14, { ...steel, tint: new Color(0.85, 0.83, 0.8) });
        b.turned(sx, sz, [[sh * 0.79, 3], [sh * 0.79, 4.6], [sh * 0.79 + 0.6, 4.6], [sh * 0.79 + 0.6, 3]], 14, dark);
        beacon(sx + 3, sh, sz, 3.4);
        beacon(sx + 4.5, sh * 0.8, sz, 2.4);
        if (i === 0 || r.chance(0.4)) out.plumes.push({ pos: [sx, sh, sz], scale: 1.15, steam: false });
      }
      b.beam([x - w * 0.4, h * 0.3, z - d * 0.3], [x + w * 0.4, h * 0.3, z - d * 0.3], 3, dark);
      break;
    }
    case 'crane': {
      const c: Skin = { layer: LAYER.steel, tint: new Color(r.chance(0.5) ? 0xa84a22 : 0x9a8f7c), lit: 0, grid: bd.grid };
      for (const ox of [-14, 14]) {
        const top = h * 0.62;
        for (const oz of [-9, 9]) for (const s of [-1, 1]) b.beam([x + ox + s * 5, 0, z + oz], [x + ox + s * 3.4, top, z + oz], 1.5, c);
        for (const oz of [-9, 9]) { b.beam([x + ox - 5, top * 0.5, z + oz], [x + ox + 4, top, z + oz], 0.8, c); b.beam([x + ox + 5, top * 0.5, z + oz], [x + ox - 4, top, z + oz], 0.8, c); }
        b.beam([x + ox, top, z + 46], [x + ox, top, z - 46], 3, c);
        b.beam([x + ox, top, z], [x + ox, h, z], 2, c);
        b.beam([x + ox, h, z], [x + ox, top + 1, z - 44], 0.6, dark);
        b.beam([x + ox, h, z], [x + ox, top + 1, z + 40], 0.6, dark);
        b.box(x + ox, top - 5, z - 18, 4, 4, 5, dark);
        beacon(x + ox, h + 1, z, 3);
        lamp(x + ox, top - 3, z - 30); lamp(x + ox, top - 3, z + 30);
      }
      for (let i = 0; i < 12; i++) {
        const k: Skin = { layer: LAYER.cladding, tint: new Color(r.pick([0x8a3d2a, 0x2f5a68, 0x8d7536, 0x5c6369])), lit: 0, grid: bd.grid, vo: 0.17 };
        b.box(x - 30 + (i % 6) * 12, 0, z + (i < 6 ? 22 : 30), 11, 3 * r.int(1, 4), 5, k, dark);
      }
      break;
    }
  }
}
const white = (v: number): Color => new Color(v, v, v);

function buildBridges(layout: CityLayout, chunkFor: (x: number, z: number) => ChunkBuilder, out: CityGeometry): void {
  const s: Skin = { layer: LAYER.steel, tint: new Color(0.5, 0.52, 0.56), lit: 0, grid: 0.3 };
  for (const ix of [-9, 1, 12, 20]) {
    let start: number | null = null;
    for (let iz = 12; iz >= -32; iz--) {
      const wet = layout.isWater(ix, iz) || layout.isWater(ix + 1, iz);
      if (wet && start === null) start = iz;
      if (wet || start === null) continue;
      const x = ix * CELL + CELL / 2, z0 = start * CELL + CELL / 2 + 24, z1 = iz * CELL + CELL / 2 - 24, zm = (z0 + z1) / 2;
      const b = chunkFor(x, zm), len = z0 - z1;
      b.box(x, 5, zm, STREET * 0.9, 2.4, len, s);
      for (const t of [0.22, 0.78]) {
        const pz = z0 - len * t;
        for (const sx of [-1, 1]) {
          b.beam([x + sx * 9, WATER_Y, pz], [x + sx * 6, 62, pz], 3.2, s);
          for (let k = 1; k <= 7; k++) for (const dir of [-1, 1]) {
            const cz = pz + dir * k * len * 0.04;
            b.beam([x + sx * 7.4, 7, cz], [x + sx * 6.2, 58 - (7 - k) * 3, pz], 0.35, s);
          }
        }
        b.beam([x - 6, 44, pz], [x + 6, 44, pz], 2.4, s);
        out.lights.push({ pos: [x, 64, pz], color: [1, 0.08, 0.04], size: 3.4, blink: 0.5, grid: 0.3 });
      }
      for (let z = z1; z < z0; z += 22) out.lights.push({ pos: [x + 8, 12, z], color: [1, 0.66, 0.34], size: 2, blink: 0, grid: 0.3 });
      out.streets.push({ a: [x - 3, 8.4, z0], b: [x - 3, 8.4, z1] }, { a: [x + 3, 8.4, z1], b: [x + 3, 8.4, z0] });
      break;
    }
  }
}

/** Beyond the modelled city: plain masses whose only job is an unbroken hazy skyline. */
function buildOutskirts(chunkFor: (x: number, z: number) => ChunkBuilder): void {
  const r = new Rng(404);
  for (let i = 0; i < 1300; i++) {
    const a = r.range(-2.05, 2.05), dist = 2780 + r.next() ** 1.4 * 3600;
    const x = Math.sin(a) * dist, z = -Math.cos(a) * dist;
    const cluster = 0.5 + 0.5 * Math.sin(a * 9 + dist * 0.0016) * Math.sin(a * 4.1 + 1);
    const h = 18 + r.next() ** 2 * 150 * cluster + r.range(0, 34);
    const s: Skin = { layer: r.pick([LAYER.residential, LAYER.concrete, LAYER.curtain]), tint: r.pick(TINTS), lit: 0.9, grid: r.next(), uo: r.int(0, 15) / 16, vo: r.int(0, 15) / 16 };
    const w = r.range(34, 90);
    chunkFor(x, z).box(x, -8, z, w, h + 8, r.range(34, 90), s);
    if (r.chance(0.3)) chunkFor(x, z).box(x + r.range(-10, 10), h, z, w * 0.4, h * r.range(0.15, 0.45), w * 0.4, s);
  }
}

/** Longest dry runs along each street line carry animated traffic. */
function collectStreets(layout: CityLayout, out: CityGeometry): void {
  for (let i = -24; i <= 24; i++) {
    for (const alongZ of [true, false]) {
      let run: number | null = null;
      const lo = alongZ ? -28 : -27, hi = alongZ ? 2 : 27;
      for (let k = lo; k <= hi + 1; k++) {
        const cx = alongZ ? i : k, cz = alongZ ? k : i - 20;
        const x = cx * CELL, z = cz * CELL;
        const wet = alongZ ? layout.isWater(cx, cz) || layout.isWater(cx + 1, cz) : layout.isWater(cx, cz) || layout.isWater(cx, cz + 1);
        const ok = k <= hi && !wet && Math.hypot(x, z) < 2500 && z < 250;
        if (ok && run === null) run = k;
        if (!ok && run !== null) {
          if (k - run >= 3) {
            const c = (alongZ ? i : i - 20) * CELL + CELL / 2, a = run * CELL - 40, b = (k - 1) * CELL + 40;
            for (const s of [-1, 1]) {
              const p: V3 = alongZ ? [c + s * 3.4, 1.4, a] : [a, 1.4, c + s * 3.4], q: V3 = alongZ ? [c + s * 3.4, 1.4, b] : [b, 1.4, c + s * 3.4];
              out.streets.push(s > 0 ? { a: p, b: q } : { a: q, b: p });
            }
          }
          run = null;
        }
      }
    }
  }
}
