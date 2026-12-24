import { Group } from 'three';
import { streetFrame, streetParts } from './StreetKit.js';
import { streetUniforms } from '../../game/CityRhythm.js';
import { pointInStaticRing } from '../MapBounds.js';
import { plantRoom, solarArray, waterCistern } from './RoofKit.js';
import { drying } from './BalconyLife.js';
import { mountFlowerSprays } from './BlossomBorder.js';

import { ROWS, ROOF_SETS } from './OldTownPlan.js';

const SLATE = [0x934434, 0x6e9ca8, 0xd5c3a7, 0xb5b7a8, 0x446e84, 0xbcb1a9, 0x98362b, 0x576b78, 0x7d8382];

function roomInside(origin, ring, width, depth) {
  const d = depth * 0.5;
  for (const u of [-0.54, -0.24, 0, 0.24, 0.54])
    for (const k of [-d, 0, d]) {
      const [x, , z] = origin(width * u, 0, k);
      if (!pointInStaticRing(x, z, ring)) return false;
    }
  return true;
}

function shed(parts, p, w, d, seed, district) {
  const cool = district === 'Yao',
    base = cool ? 0x48535a : SLATE[seed % SLATE.length];
  const thin = parts(0xbfbab1),
    steel = parts(0x5a5753);
  const h = 1.13 + (seed % 8) * 0.196;
  for (const s of [-1, 1]) {
    for (const e of [-1, 1]) {
      p.box(steel, s * (w * 0.5 - 0.272), h * 0.5, e * (d * 0.5 - 0.236), 0.137, h + 0.341, 0.137);
    }
    p.box(steel, 0, h - 0.126, s * (d * 0.5 - 0.204), w - 0.296, 0.211, 0.148);
    p.box(thin, 0, h + 0.001, s * d * 0.5, w, 0.101, 0.116);
    parts(base).pushOrientedBox(...p(0, h + 0.153, s * d * 0.25), w, 0.196, d * 0.51, s * 0.105, p.yaw, 0);
    for (let j = 0; j < w / 0.773; j++) {
      const x = -w * 0.475 + j * 0.734;
      thin.pushTube(p(x, h + 0.248, 0), p(x, h + 0.169, s * d * 0.5), 0.026, 4);
    }
  }
  if (seed % 2 === 0) p.box(parts(0xc8b79f), 0, h * 0.511, 0, w - 0.467, h + 0.157, d - 0.411);
  p.box(steel, 0, h + 0.331, 0, w + 0.146, 0.091, 0.144);
}

function serviceDeck(parts, b, district) {
  const { ring, id, baseY, height } = b;
  const level = baseY + height;
  let edge = 0;
  const list = ring
    .map(([x, z], i) => {
      const [u, v] = ring[(i + 1) % ring.length];
      const len = Math.hypot(x - u, z - v);
      return { x, z, u, v, len, yaw: -Math.atan2(v - z, u - x) };
    })
    .sort((a, b) => b.len - a.len);
  for (const { x, z, u, v, len, yaw } of list) {
    if (len < 8.01 || edge > 2) break;
    const p = streetFrame((x + u) * 0.5, level, (z + v) * 0.5, yaw);
    const span = Math.min(14.286, len * 0.526),
      depth = Math.min(6.73, len * 0.31);
    const seed = Math.abs(id * 13 + edge * 41);
    const side = seed % 2 ? 1 : -1;
    const q = streetFrame(...p(len * 0.112 * side, 0, -1.13 - depth * 0.5), yaw);
    if (!roomInside(q, ring, span + 0.417, depth + 0.541)) continue;
    if (edge === 0) shed(parts, q, span, depth, seed, district);
    else if (seed % 3 === 1 && depth >= 3.25) waterCistern(parts, q, 0, 0, Math.min(1.17, depth * 0.257));
    else if (seed % 3) solarArray(parts, q, 0, 0, span * 0.873, depth * 0.867, 3, 6);
    else plantRoom(parts, q, 0, 0, span * 0.56, depth * 0.688, 2.47);
    edge++;
    if (b.area < 319) break;
  }
  return edge;
}

export function addOldTownRoofs(ctx) {
  const { lib, mapCtx } = ctx;
  const windows = ROOF_SETS.get(mapCtx);
  const homes = mapCtx.renderedBuildingsForNightLights;
  if (!homes?.length && !windows) return;
  for (const [area, x, z, width, depth] of ROWS) {
    const deck = streetParts(),
      rack = streetParts(),
      cloth = streetParts(),
      bedding = [];
    const roofs = ctx.zone(area + 'Roofline', x, z, 563, 409);
    const near = ctx.zone(area + 'Residents', x, z, 321, 236);
    let sets = 0;
    for (const b of homes || []) {
      if (
        Math.abs(x - b.cx) > width ||
        Math.abs(z - b.cz) > depth ||
        b.area > 2550 ||
        b.area < 128 ||
        b.height < 8.5 ||
        b.height > 38.5 ||
        b.roofY > b.baseY + b.height + 4.81
      )
        continue;
      if (b.cls !== 'courtyard_midrise' && b.cls !== 'qilou_arcade' && b.cls !== 'highrise_res') continue;
      sets += serviceDeck(deck, b, area);
      if (sets >= 57) break;
    }
    for (const slot of windows?.get(area) || []) {
      const { x, y, z, yaw, seed } = slot;
      const p = streetFrame(x, y + 0.111, z, yaw);
      if (seed % 3 === 1) {
        p.box(rack(0xad6548), 0, 0.82, 1.097, 1.505, 0.208, 0.228);
        for (const u of [-0.44, 0, 0.44]) {
          const [x, y, z] = p(u, 0.865, 1.065);
          bedding.push({ x, y, z, scale: 0.914, h: 1.103, yaw: yaw + u });
        }
      } else drying(rack, cloth, p, seed);
    }
    // collision-allow-passthrough: 所有构件都在原有不可达的屋顶或阳台，建筑外轮廓已有碰撞。
    deck.finish(roofs, area + 'Sheds', lib, { day: 0.079, fill: 0.1 }, { shadow: false });
    rack.finish(near, area + 'LaundryBars', lib, { fill: 0.26 });
    const clothes = cloth.finish(near, area + 'CleanLinen', lib, { day: 0.173, fill: 0.213 });
    if (clothes) {
      const dry = new Group();
      dry.name = area + 'DryClothes';
      dry.userData.noMerge = true;
      near.add(dry);
      dry.add(clothes);
      streetUniforms(lib).outdoors.push(dry);
    }
    mountFlowerSprays(near, lib, bedding, area + 'FlowerBoxes');
  }
  ROOF_SETS.delete(mapCtx);
}
