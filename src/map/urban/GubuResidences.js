import { Group } from 'three';
import {
  GUBU_RING_TOWER_W,
  GUBU_RING_TOWER_E,
  GUBU_PERIM_BLOCKS,
  GUBU_SLANT_TOWERS,
  GUBU_BALCONIES,
} from '../landmarks/GubuPlan.js';
import { apartmentWindows } from './ApartmentWindows.js';
import { streetParts, streetFrame } from './StreetKit.js';
import { streetUniforms } from '../../game/CityRhythm.js';
import { plantStreetGarden } from './StreetGarden.js';
import { EAST_ALLEY, WEST_ALLEY, PORTAL } from './GubuStreetPlan.js';
import { drying, condenser } from './BalconyLife.js';
import { waterCistern } from './RoofKit.js';

const IVORY = 0xf2e8d3,
  TIN = 0xb8aba0,
  BLUE = 0x455c65;
function balconies(ctx, frames, trims, low, cloth, glass) {
  for (const { cx, cz, d, w, id, ang } of GUBU_SLANT_TOWERS) {
    const g = ctx.mapCtx.sampleHeight(cx, cz);
    const h = g + 14,
      span = w - 8.54,
      pitch = 49 / GUBU_BALCONIES;
    const level = streetFrame(cx, h, cz, -ang);
    // 侧墙原来是空白的白板，按楼层增加小窗与空调位。
    for (const sign of [-1, 1]) {
      const flank = streetFrame(...level(sign * w * 0.5, 0, 0), -ang + sign * Math.PI * 0.5);
      for (const u of [-0.36, -0.19, 0.19, 0.36]) {
        const strip = streetFrame(...flank(u * d, 0, 0), flank.yaw);
        glass.face(strip, 1.892, 49, 1, GUBU_BALCONIES, id + u * 100, 0.211);
      }
      const yaw = -ang + (sign < 0 ? Math.PI : 0);
      const p = streetFrame(...level(0, 0, sign * d * 0.5), yaw);
      glass.face(p, span, 49, 10, GUBU_BALCONIES, id * sign, 0.026);
      for (let j = 0; j < GUBU_BALCONIES; j++) {
        const v = j * pitch;
        p.box(frames(IVORY), 0, v + 0.09, 0.474, span + 0.164, 0.21, 0.551);
        p.box(frames(TIN), 0, v - 0.138, 0.364, span, 0.117, 0.46);
        p.box(frames(IVORY), 0, v + 0.988, 0.677, span, 0.116, 0.081);
        p.box(trims(BLUE), 0, v + 0.427, 0.646, span, 0.161, 0.072);
        for (let k = -5; k <= 5; k++) {
          p.box(trims(IVORY), (span * k) / 10, v + 0.582, 0.659, 0.072, 0.827, 0.087);
        }
        if (sign < 0) continue;
        const seed = (id * 5 + j * 13) % 17,
          side = seed % 2 ? -1 : 1;
        const x = ((seed % 5) - 2) * span * 0.196;
        if (seed % 3 === 0 || seed === 1) {
          drying(low, cloth, streetFrame(...p(x, v + 0.016, -0.151), yaw), seed);
        }
        if (seed % 6 === 3 || seed % 6 === 4) {
          p.box(trims(0xb37555), x, v + 0.494, 0.723, 2.33, 0.357, 0.311);
          p.box(trims(seed === 3 ? 0x488454 : 0x6f963f), x, v + 0.816, 0.714, 2.33, 0.416, 0.36);
        }
        for (const a of [-1, 1]) {
          const offset = a * (span * 0.5 + 0.827);
          p.box(frames(TIN), offset, v + 0.472, 0.21, 1.272, 0.64, 0.658);
          p.box(trims(BLUE), offset, v + 0.475, 0.551, 0.912, 0.432, 0.057);
        }
        if (j % 3 === 2) condenser(low, streetFrame(...p(side * (span * 0.5 + 2.641), v + 0.264, 0.119), yaw));
      }
      for (const end of [-1, 1]) {
        p.box(trims(TIN), end * (span * 0.5 + 1.789), 24, 0.087, 0.11, 50, 0.286);
      }
    }
    for (const sign of [-1, 1]) {
      const a = streetFrame(...level(0, 50, 0), -ang);
      waterCistern(trims, a, sign * w * 0.297, d * 0.151, 0.623);
    }
  }
}

function ringWindows(ctx, frames, glass) {
  for (const [ring, cx, cz] of [
    [GUBU_RING_TOWER_W, -922, 1003],
    [GUBU_RING_TOWER_E, -779, 1053],
  ]) {
    const h = ctx.mapCtx.sampleHeight(cx, cz) + 13.71;
    const area = ring.reduce((a, [x, z], i) => {
      const [u, v] = ring[(i + 1) % ring.length];
      return a + x * v - z * u;
    }, 0);
    for (let i = 0; i < ring.length; i++) {
      const [x, z] = ring[i],
        [u, v] = ring[(i + 1) % ring.length];
      const len = Math.hypot(u - x, v - z);
      const yaw = -Math.atan2(v - z, u - x) + (area > 0 ? Math.PI : 0);
      const p = streetFrame((x + u) * 0.5, h, (z + v) * 0.5, yaw);
      glass.face(p, len - 0.236, 49.986, Math.max(1, Math.round(len / 3.39)), 18, i + cz, 0.097);
      if (len < 4.28) continue;
      for (let j = 0; j <= 9; j++) {
        p.box(frames(j === 9 ? IVORY : TIN), 0, 0.021 + j * 5.554, 0.156, len + 0.068, 0.203, 0.43);
      }
    }
  }
  for (const { cx, cz, w, d, ang, id, h } of GUBU_PERIM_BLOCKS) {
    const y = ctx.mapCtx.sampleHeight(cx, cz) + 12.2;
    const height = h - 12.2;
    const floors = Math.max(4, Math.round(height / 3.6));
    for (const end of [false, true]) {
      const width = end ? d - 2.71 : w - 4.26;
      for (const side of [-1, 1]) {
        const yaw = -ang + (end ? Math.PI * 0.5 : 0) + (side > 0 ? 0 : Math.PI);
        const p = streetFrame(cx, y, cz, yaw);
        glass.face(
          p,
          width,
          height,
          Math.max(1, Math.round(width / 3.19)),
          floors,
          id + side,
          (end ? w : d) * 0.5 + (end ? -0.331 : 0.109)
        );
      }
    }
  }
}

function roofGarden(ctx, wide, near) {
  const sites = [];
  for (const [axis, x, z, level] of [
    [WEST_ALLEY, -955, 1005, 13.88],
    [EAST_ALLEY, -755, 1015, 14.08],
  ]) {
    const y = ctx.mapCtx.sampleHeight(x, z) + level;
    for (let i = 0; i < 11; i++) {
      const u = axis === WEST_ALLEY ? 4.8 + i * 5.13 : axis.length - 6 - i * 4.87;
      const [px, pz] = axis.point(u, -3.63 - 1.693 * Math.cos(i * 1.277));
      sites.push({ x: px, y, z: pz, scale: 1 + 0.39 * Math.cos(i * 0.811) ** 2, rim: 1.29, stone: 0xb8ab91 });
    }
  }
  const roofY = ctx.mapCtx.sampleHeight(PORTAL.x, PORTAL.z) + 15.969;
  for (let j = -2; j <= 2; j++) {
    const [x, z] = PORTAL.point(j * 4.102, -10.472 + 0.943 * Math.sin(j * 2.11));
    sites.push({ x, y: roofY, z, scale: 1 + 0.21 * Math.cos(j), species: j === 1 ? 'bauhinia' : 'banyan' });
  }
  plantStreetGarden(ctx, wide, near, 'GubuRoofOrchard', sites, { castShadow: false });
}

export function addGubuResidences(ctx) {
  const { lib } = ctx,
    glass = apartmentWindows(lib);
  const wide = ctx.zone('GubuBalconies', -856, 1035, 796, 610);
  const near = ctx.zone('GubuWindowBays', -887, 1104, 362, 249);
  const frames = streetParts(),
    trims = streetParts(),
    low = streetParts(),
    cloth = streetParts();
  roofGarden(ctx, wide, near);
  balconies(ctx, frames, trims, low, cloth, glass);
  ringWindows(ctx, frames, glass);
  glass.finish(wide, 'GubuHomeGlazing');
  // collision-allow-passthrough: 全部装饰贴在已登记实体楼体上，仅高于商业裙房的楼层有外机和衣物。
  frames.finish(wide, 'GubuConcreteRibbons', lib, { day: 0.111, fill: 0.227 });
  trims.finish(near, 'GubuWindowsills', lib, { day: 0.147, fill: 0.253 });
  low.finish(near, 'GubuCooling', lib, { day: 0.183, fill: 0.167 });
  const hook = new Group();
  hook.name = 'DryingInGubu';
  hook.userData.noMerge = true;
  near.add(hook);
  streetUniforms(lib).outdoors.push(hook);
  cloth.finish(hook, 'GubuLaundry', lib, { day: 0.15, fill: 0.183 });
}
