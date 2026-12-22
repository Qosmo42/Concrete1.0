// Procedural architecture. Turns one lot (a day) into a deterministic building
// made of boxes, shared by the SVG and the 3D page so both draw the same city.

import { FLOOR_H, GROUND_EXTRA, LOT } from './mapping.js';
import { MIX_KEYS } from './themes.js';
import { hashSeed } from './data/sample.js';

/** Activity type → architectural material. */
export const MATERIAL_FOR = { commits: 'glass', pullRequests: 'brick', issues: 'terracotta', reviews: 'stone' };
export const MATERIALS = ['glass', 'brick', 'terracotta', 'stone'];

/** Deterministic pseudo-random in [0, 1) from a string and a salt. */
export function rand01(key, salt = 0) {
  return (hashSeed(`${key}#${salt}`) % 100000) / 100000;
}

/**
 * Pick an activity type for a building so that, across the city, materials
 * appear in proportion to the year's totals. (The API has no per-day split.)
 */
export function mixKeyFor(date, mix) {
  if (!mix?.sum) return 'commits';
  const u = rand01(date, 'mix');
  let acc = 0;
  for (const k of MIX_KEYS) {
    acc += mix.shares[k];
    if (u < acc) return k;
  }
  return mix.dominant ?? 'commits';
}

/** low ≤ 4 storeys, mid ≤ 12, office ≤ 28, tower above. */
export function typologyFor(floors) {
  if (floors <= 0) return 'park';
  if (floors <= 4) return 'low';
  if (floors <= 12) return 'mid';
  if (floors <= 28) return 'office';
  return 'tower';
}

/**
 * Building spec for a tile. Parts are axis-aligned boxes:
 *   { x, y, z, w, h, d, kind, floor0 }
 * kind: 'facade' (has windows), 'solid' (roof plant, parapet), 'crown' (glass top),
 *       'trim' (cornice / belt course), 'awning' (storefront canopy)
 * floor0: the storey number at the part's base, so windows line up across parts.
 */
export function buildingFor(tile, mix) {
  const typology = typologyFor(tile.floors);
  const key = mixKeyFor(tile.date, mix);
  const material = MATERIAL_FOR[key];
  const spec = {
    typology, material, mixKey: key, parts: [], spire: null, aviation: [],
    trees: [], tanks: [], antennas: [], height: 0, footprint: { w: 0, d: 0 },
  };
  const r = (salt) => rand01(tile.date, salt);

  if (typology === 'park') {
    const n = 1 + Math.floor(r('trees') * 3);
    for (let i = 0; i < n; i++) {
      spec.trees.push({
        x: tile.x + (r(`tx${i}`) - 0.5) * 0.7,
        z: tile.z + (r(`tz${i}`) - 0.5) * 0.7,
        s: 0.16 + r(`ts${i}`) * 0.1,
        kind: r(`tk${i}`) < 0.3 ? 'conifer' : 'round',
      });
    }
    return spec;
  }

  const floors = tile.floors;
  const W = (0.66 + r('w') * 0.2) * LOT;
  const D = (0.66 + r('d') * 0.2) * LOT;
  const ox = tile.x + (r('ox') - 0.5) * (LOT - W) * 0.6;
  const oz = tile.z + (r('oz') - 0.5) * (LOT - D) * 0.6;
  const hOf = (n) => n * FLOOR_H;
  const add = (w, d, f0, nFloors, kind = 'facade', extra = 0) => {
    const y = f0 === 0 ? 0 : GROUND_EXTRA + hOf(f0);
    const h = (f0 === 0 ? GROUND_EXTRA : 0) + hOf(nFloors) + extra;
    spec.parts.push({ x: ox, y, z: oz, w, d, h, kind, floor0: f0 });
    return y + h;
  };
  let top;

  if (typology === 'low') {
    top = add(W, D, 0, floors);
    spec.parts.push({ x: ox, y: top, z: oz, w: W * 1.02, d: D * 1.02, h: 0.03, kind: 'solid', floor0: floors });
    spec.parts.push({ x: ox + W * 0.2, y: top + 0.03, z: oz - D * 0.15, w: W * 0.25, d: D * 0.2, h: 0.06, kind: 'solid', floor0: floors });
    top += 0.03;
  } else if (typology === 'mid') {
    top = add(W, D, 0, floors);
    spec.parts.push({ x: ox, y: top, z: oz, w: W * 1.02, d: D * 1.02, h: 0.04, kind: 'solid', floor0: floors });
    spec.parts.push({ x: ox - W * 0.18, y: top, z: oz, w: W * 0.3, d: D * 0.3, h: 0.16, kind: 'solid', floor0: floors }); // stair/lift core
    spec.tanks.push({ x: ox + W * 0.25, y: top + 0.04, z: oz + D * 0.2, r: W * 0.09, h: 0.13 }); // timber water tower
    top += 0.04;
  } else if (typology === 'office') {
    const podium = 3;
    add(W, D, 0, podium);
    const sw = W * 0.82; const sd = D * 0.82;
    top = add(sw, sd, podium, floors - podium);
    spec.parts.push({ x: ox, y: top, z: oz, w: sw * 0.7, d: sd * 0.7, h: 0.22, kind: 'solid', floor0: floors });
    top += 0.22;
  } else {
    const podium = 4;
    const lower = Math.round((floors - podium) * 0.6);
    add(W, D, 0, podium);
    const sw = W * 0.8; const sd = D * 0.8;
    add(sw, sd, podium, lower);
    const uw = sw * 0.78; const ud = sd * 0.78;
    top = add(uw, ud, podium + lower, floors - podium - lower);
    spec.parts.push({ x: ox, y: top, z: oz, w: uw * 0.9, d: ud * 0.9, h: 0.35, kind: 'crown', floor0: floors });
    top += 0.35;
    spec.aviation.push({ x: ox + uw * 0.4, y: top, z: oz + ud * 0.4 }, { x: ox - uw * 0.4, y: top, z: oz - ud * 0.4 });
  }

  // Street-facing side of the lot: back-row lots face the street behind the block.
  const face = tile.dow < 4 ? -1 : 1;
  const solidMaterial = material !== 'glass';

  // Cornices on masonry buildings (top of every facade part) and a belt course above the shopfronts.
  if (solidMaterial) {
    for (const p of spec.parts.filter((q) => q.kind === 'facade')) {
      spec.parts.push({ x: p.x, y: p.y + p.h - 0.02, z: p.z, w: p.w + 0.03, d: p.d + 0.03, h: 0.03, kind: 'trim', floor0: p.floor0 });
    }
    if (floors > 2) spec.parts.push({ x: ox, y: GROUND_EXTRA + FLOOR_H - 0.012, z: oz, w: W + 0.02, d: D + 0.02, h: 0.018, kind: 'trim', floor0: 1 });
  }

  // Storefront awning over the sidewalk (kept inside the lot).
  if (typology !== 'tower' && r('awning') < 0.75) {
    const edge = oz + face * (D / 2);
    const room = Math.max(0, tile.z + face * 0.5 - edge) * face;
    const depth = Math.min(0.07, room - 0.005);
    if (depth > 0.02) {
      spec.parts.push({ x: ox, y: GROUND_EXTRA + FLOOR_H * 0.72, z: edge + face * depth / 2, w: W * 0.82, d: depth, h: 0.012, kind: 'awning', floor0: 0 });
    }
  }

  // Rooftop plant: AC units on flat roofs below towers.
  if (typology !== 'tower' && !tile.landmark) {
    const roof = spec.parts.filter((q) => q.kind === 'facade').at(-1);
    const n = 1 + Math.floor(r('ac') * 3);
    for (let i = 0; i < n; i++) {
      const w = roof.w * 0.14; const d = roof.d * 0.1;
      spec.parts.push({
        x: roof.x + (r(`acx${i}`) - 0.5) * (roof.w - w) * 0.8,
        y: roof.y + roof.h,
        z: roof.z + (r(`acz${i}`) - 0.5) * (roof.d - d) * 0.8,
        w, d, h: 0.035, kind: 'solid', floor0: floors,
      });
    }
  }
  if (typology === 'tower' && !tile.landmark) spec.antennas.push({ x: ox + W * 0.1, y: top, z: oz - D * 0.1, h: 0.45 + r('ant') * 0.35 });

  if (tile.landmark) {
    const spireH = Math.max(0.9, top * 0.22);
    spec.spire = { x: ox, y: top, z: oz, h: spireH, r: Math.min(W, D) * 0.12 };
    spec.aviation = [{ x: ox, y: top + spireH, z: oz }];
    top += spireH;
  }
  spec.height = top;
  spec.footprint = { w: W, d: D, x: ox, z: oz };
  return spec;
}

/** Specs for the whole city, index-aligned with world.tiles. */
export function buildCity(world) {
  return world.tiles.map((t) => buildingFor(t, world.mix));
}
