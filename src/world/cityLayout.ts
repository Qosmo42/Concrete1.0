import { clamp01, smoothstep } from '../core/math';
import { Rng } from '../core/random';

/**
 * City plan as plain data. Rendering builds meshes from it and the simulation
 * uses its height field, so what you see is what rounds and drones collide with.
 */
export const CELL = 90;
export const STREET = 18;
export const LOT = CELL - STREET;
export const WATER_Y = -7;
export const CITY_RADIUS = 2750;

export type BuildingKind = 'tower' | 'spire' | 'slab' | 'factory' | 'tanks' | 'refinery' | 'cooling' | 'stacks' | 'crane';

export interface Building {
  kind: BuildingKind;
  x: number; z: number;
  w: number; d: number; h: number;
  seed: number;
  dist: number;
  /** Power-grid block, 0..1. Blocks above the current power level go dark. */
  grid: number;
}
export interface Cell { ix: number; iz: number; x: number; z: number; water: boolean; grid: number; yard: boolean }
export interface CityLayout {
  cells: Cell[];
  buildings: Building[];
  isWater(ix: number, iz: number): boolean;
  heightAt(x: number, z: number): number;
}

/** Runs toward the setting sun, then bends across the front of the base. */
const RIVER: ReadonlyArray<readonly [number, number, number]> = [
  [-2500, -3100, 300], [-1150, -1440, 230], [-560, -700, 170], [-120, -400, 150], [500, -430, 150], [1300, -260, 190], [3000, -120, 240],
];

function riverDistance(x: number, z: number): number {
  let best = Infinity;
  for (let i = 0; i < RIVER.length - 1; i++) {
    const [ax, az, aw] = RIVER[i]!, [bx, bz, bw] = RIVER[i + 1]!;
    const dx = bx - ax, dz = bz - az;
    const t = clamp01(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz));
    const d = Math.hypot(x - ax - dx * t, z - az - dz * t) - (aw + (bw - aw) * t) / 2;
    if (d < best) best = d;
  }
  return best;
}

const bump = (x: number, z: number, cx: number, cz: number, r: number): number =>
  Math.exp(-((x - cx) ** 2 + (z - cz) ** 2) / (r * r));

const GRID_RES = 10;
const GRID_HALF = 2900;
const GRID_N = (GRID_HALF * 2) / GRID_RES;

export function createCityLayout(seed = 20771): CityLayout {
  const rng = new Rng(seed);
  const cells: Cell[] = [];
  const buildings: Building[] = [];
  const water = new Set<number>();
  const key = (ix: number, iz: number): number => (ix + 500) * 1000 + iz + 500;
  const half = Math.ceil(CITY_RADIUS / CELL);

  for (let iz = -half; iz <= 12; iz++) {
    for (let ix = -half; ix <= half; ix++) {
      const x = ix * CELL, z = iz * CELL;
      const dist = Math.hypot(x, z);
      if (dist > CITY_RADIUS) continue;
      // The gunner can never look further than ~112° off axis.
      if (dist > 300 && Math.abs(Math.atan2(x, -z)) > 2.02) continue;
      const river = riverDistance(x, z);
      const isWater = river < 0;
      // Neighbouring cells share a power block so outages read as districts.
      const bx = Math.floor((ix + 200) / 4), bz = Math.floor((iz + 200) / 4);
      const grid = new Rng(bx * 7919 + bz * 104729).next();
      const cell: Cell = { ix, iz, x, z, water: isWater, grid, yard: false };
      cells.push(cell);
      if (isWater) { water.add(key(ix, iz)); continue; }
      if (dist < 190) { cell.yard = true; continue; }
      populate(cell, dist, river, rng, buildings);
    }
  }

  const heights = new Float32Array(GRID_N * GRID_N);
  const idx = (v: number): number => Math.floor((v + GRID_HALF) / GRID_RES);
  const fill = (x0: number, x1: number, z0: number, z1: number, h: number): void => {
    for (let j = Math.max(0, idx(z0)); j <= Math.min(GRID_N - 1, idx(z1 - 0.01)); j++)
      for (let i = Math.max(0, idx(x0)); i <= Math.min(GRID_N - 1, idx(x1 - 0.01)); i++)
        if (h < 0 || heights[j * GRID_N + i]! < h) heights[j * GRID_N + i] = h;
  };
  for (const c of cells) if (c.water) fill(c.x - CELL / 2, c.x + CELL / 2, c.z - CELL / 2, c.z + CELL / 2, WATER_Y);
  for (const b of buildings) {
    const open = b.kind === 'stacks' || b.kind === 'crane' ? 0.35 : b.kind === 'refinery' || b.kind === 'tanks' ? 0.6 : 1;
    fill(b.x - b.w / 2, b.x + b.w / 2, b.z - b.d / 2, b.z + b.d / 2, b.h * open);
  }
  fill(-50, 50, -60, 0, 57);
  fill(-20, 20, -20, 20, 70);

  return {
    cells, buildings,
    isWater: (ix, iz) => water.has(key(ix, iz)),
    heightAt: (x, z) => {
      const i = idx(x), j = idx(z);
      return i < 0 || j < 0 || i >= GRID_N || j >= GRID_N ? 0 : heights[j * GRID_N + i]!;
    },
  };
}

function populate(cell: Cell, dist: number, river: number, rng: Rng, out: Building[]): void {
  const { x, z, grid } = cell;
  const add = (kind: BuildingKind, dx: number, dz: number, w: number, d: number, h: number): void => {
    const cap = dist < 420 ? 42 : dist < 620 ? 62 : 400; // keep the immediate skyline open
    out.push({ kind, x: x + dx, z: z + dz, w, d, h: Math.min(h, cap), seed: rng.next(), dist, grid });
  };
  const core = bump(x, z, 760, -1500, 520) + bump(x, z, -760, -2250, 420) * 0.75 + bump(x, z, -1750, -900, 300) * 0.6 + bump(x, z, 2000, -700, 380) * 0.6;
  const industrial = 1 - smoothstep(60, 420, river);
  const roll = rng.next();

  if (rng.chance(0.035)) { cell.yard = true; return; }

  if (core > 0.28 && roll < 0.92) {
    const h = 60 + core * rng.range(110, 250);
    if (core > 0.62 && rng.chance(0.4)) add('spire', 0, 0, rng.range(40, 56), rng.range(40, 56), h * 1.22);
    else if (rng.chance(0.55)) add('tower', 0, 0, rng.range(38, 62), rng.range(38, 62), h);
    else {
      add('tower', -19, rng.range(-12, 12), 30, rng.range(34, 46), h * rng.range(0.6, 1));
      add('slab', 19, rng.range(-12, 12), 28, rng.range(36, 60), h * rng.range(0.35, 0.6));
    }
    return;
  }

  if (rng.chance(industrial * 0.85)) {
    if (river < 70 && rng.chance(0.3)) { add('crane', 0, 0, 60, 34, rng.range(58, 76)); return; }
    if (roll < 0.2) add('tanks', 0, 0, 66, 66, rng.range(16, 24));
    else if (roll < 0.46) add('refinery', 0, 0, 66, 62, rng.range(38, 66));
    else if (roll < 0.58 && dist > 500) add('cooling', 0, 0, 64, 64, rng.range(80, 104));
    else if (roll < 0.74) add('stacks', 0, 0, 58, 40, rng.range(90, 138));
    else add('factory', 0, 0, rng.range(56, 70), rng.range(48, 68), rng.range(18, 32));
    return;
  }

  if (roll < 0.2) add('factory', 0, 0, rng.range(54, 70), rng.range(44, 68), rng.range(16, 30));
  else if (roll < 0.26 && dist > 550) add('stacks', 0, 0, 50, 36, rng.range(80, 120));
  else if (roll < 0.58) {
    add('slab', -19, 0, rng.range(22, 30), rng.range(46, 70), rng.range(22, 64));
    add('slab', 19, 0, rng.range(22, 30), rng.range(46, 70), rng.range(18, 52));
  } else if (roll < 0.86) {
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const)
      if (rng.chance(0.88)) add('slab', sx * 19, sz * 19, rng.range(22, 33), rng.range(22, 33), rng.range(16, 58));
  } else add('tower', 0, 0, rng.range(34, 50), rng.range(34, 50), rng.range(62, 112));
}
