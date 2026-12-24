import { addSeat } from '../RestSpots.js';
import { streetFrame, streetParts } from './StreetKit.js';
import { shadePatches } from './StreetGarden.js';
import { showDuring } from '../../game/CityRhythm.js';

export function supperTable(ctx, parent, sites, name, hours = { start: 17, end: 2 }) {
  const seats = streetParts(),
    buffet = streetParts(),
    shadows = [];
  const steel = seats(0x708687),
    rim = seats(0x42362c);
  for (const { x, y, z, yaw } of sites) {
    const p = streetFrame(x, y, z, yaw);
    shadows.push({ x, y: y + 0.049, z, r: 1.98, depth: 1.25, alpha: 0.49, yaw });
    p.box(seats(0xc89264), 0, 0.723, 0, 1.232, 0.079, 1.086);
    p.box(rim, 0, 0.651, 0, 1.213, 0.081, 1.086);
    for (const s of [-1, 1]) {
      for (const a of [-1, 1]) {
        steel.pushTube(p(0.494 * a, -0.026, s * 0.416), p(-0.395 * a, 0.671, s * 0.416), 0.041, 6);
      }
      const x = s * 1.113;
      addSeat(parent, ...p(x, 0.426, 0), yaw - (s * Math.PI) / 2, '夜宵摊小凳', { desk: true });
      const stool = seats(s < 0 ? 0xb3261a : 0xcb422b);
      for (const a of [-1, 1])
        for (const b of [-1, 1]) {
          stool.pushTube(p(x + 0.183 * a, 0.002, 0.182 * b), p(x + 0.139 * a, 0.42, 0.139 * b), 0.042, 6);
          if (b === 1) p.box(stool, x, 0.137, 0.152 * a, 0.332, 0.055, 0.049);
        }
      p.box(stool, x, 0.391, 0, 0.401, 0.069, 0.404);
      const u = s * 0.413;
      buffet(0xecddbd).pushCylinder(...p(u, 0.765, 0.044), 0.102, 0.157, 0.126, 12);
      buffet(0xb45226).pushCylinder(...p(u, 0.891, 0.044), 0.14, 0.143, 0.009, 12);
      for (let i = 0; i < 5; i++) {
        buffet(i % 2 ? 0x66951d : 0xf5be69).pushBox(
          ...p(u - 0.07 + 0.044 * i, 0.91, 0.041 + 0.046 * Math.cos(i * 1.7)),
          0.053,
          0.021,
          0.067,
          i
        );
      }
      for (const o of [-0.02, 0.02])
        buffet(0x6b321a).pushTube(p(u - 0.139, 0.896, -0.011 + o), p(u + 0.199, 0.932, 0.139 + o), 0.01, 5);
      const cup = buffet;
      cup(s > 0 ? 0xe58a2c : 0x1a8e95).pushCylinder(...p(u, 0.761, -0.316), 0.059, 0.073, 0.187, 10);
      cup(0xfff0d1).pushCylinder(...p(u, 0.949, -0.316), 0.077, 0.077, 0.018, 10);
      cup(0xbf3725).pushTube(p(u, 0.961, -0.316), p(u + 0.069, 1.087, -0.316), 0.012, 5);
    }
    buffet(0xdcccb3).pushCylinder(...p(0, 0.762, 0.19), 0.153, 0.177, 0.044, 10);
    for (let j = -1; j <= 1; j++) {
      buffet(0x78432b).pushTube(p(0.036 * j, 0.827, 0.411), p(0.036 * j, 0.827, -0.054), 0.007, 4);
      for (let k = 0; k < 4; k++)
        p.box(
          buffet(k === 3 ? 0x5d851f : 0xad4a19),
          0.041 * j,
          0.836,
          0.103 + k * 0.063,
          0.039,
          0.048,
          0.053,
          0.13 * j
        );
    }
  }
  seats.finish(
    parent,
    name + 'Seats',
    ctx.lib,
    { day: 0.15, fill: 0.245 },
    { obstacle: true, thin: true, shadow: true }
  );
  const food = buffet.finish(parent, name + 'Food', ctx.lib, { day: 0.18, fill: 0.731 });
  showDuring(ctx.lib, food, hours);
  shadePatches(parent, ctx.lib, shadows, name + 'Shade');
}
