import { addSeat } from '../../RestSpots.js';
import { buildCabinet } from '../../billiards/BilliardTable.js';
import { boxPart, cylPart, octaPart } from './LuobozhouBarKit.js';
import { PAINT as P, TAU, beam, along } from './TerraceKit.js';

// Small fixed pieces used in the walk-through venues. Each large piece has
// its own footprint rather than an obstacle surrounding the whole room.
export function sofa(kit, x, z, base, yaw, w = 2.4, col = P.celadon) {
  const { solids, details, blocker } = kit;
  const u = Math.cos(yaw),
    v = Math.sin(yaw);
  const box = (a, b, d, px, y, pz, c, bucket = solids) => {
    bucket.push(boxPart(a, b, d, x + px * u + pz * v, base + y, z - px * v + pz * u, c, [0, yaw, 0]));
  };
  box(w - 0.1, 0.17, 0.88, 0, 0.095, 0, 0x202c45);
  box(w, 0.2, 1, 0, 0.26, 0, 0x455575);
  box(w - 0.19, 0.04, 0.043, 0, 0.152, 0.482, 0x8178ff, kit.glow);
  box(w, 0.61, 0.16, 0, 0.63, -0.42, 0x202c45);
  const n = Math.max(2, Math.round(w / 0.9));
  for (let j = 0; j < n; j++) {
    const a = (w - 0.26) / n,
      px = (j - (n - 1) / 2) * a;
    addSeat(kit.group, x + px * u + 0.2 * v, base + 0.52, z - px * v + 0.2 * u, yaw, '沙发', {
      front: true,
      range: 2.55,
    });
    box(a - 0.025, 0.18, 0.74, px, 0.43, 0.08, 0x8c98b6, details);
    box(a - 0.035, 0.51, 0.19, px, 0.77, -0.24, col, details);
  }
  for (const s of [-1, 1]) {
    box(0.14, 0.43, 1, s * (w / 2 - 0.07), 0.48, 0, 0x354668);
    box(0.31, 0.28, 0.32, s * (w / 2 - 0.33), 0.64, 0.026, s > 0 ? 0xa95aa1 : 0x259ea8, details);
  }
  blocker(x, z, w, 0.97, base, base + 1.01, yaw, 'booth');
}

export function vinylWall(kit, x, z, base, side = 1) {
  const { details, glow, wall } = kit;
  wall(x, z, 0.24, 5.18, base, base + 3.58, 0x143442, 0, 'record_wall');
  for (const s of [-1, 1]) {
    for (let k = 0; k < 7; k++) {
      const p = z + s * (1.52 + k * 0.14);
      details.push(boxPart(0.065, 3.21, 0.07, x + side * 0.156, base + 1.79, p, k % 2 === 1 ? P.teak : P.oak));
    }
    glow.push(boxPart(0.085, 3.2, 0.035, x + side * 0.16, base + 1.79, z + s * 1.39, P.honey));
  }
  const disk = (u, y, w, r, thickness, c, b = details) => {
    b.push(cylPart(r, r, thickness, 36, x + side * w, base + y, z + u, c, [0, 0, Math.PI / 2]));
  };
  disk(0, 2.05, 0.154, 1.24, 0.045, P.pink, glow);
  disk(0, 2.05, 0.2, 1.19, 0.081, 0x151a29);
  for (let j = 0; j < 6; j++) disk(0, 2.05, 0.247 + j * 0.007, 1.1 - j * 0.105, 0.01, j % 2 ? 0x141421 : 0x343946);
  disk(0, 2.05, 0.307, 0.474, 0.046, P.peach);
  disk(0, 2.05, 0.34, 0.31, 0.024, P.honey, glow);
  disk(0, 2.05, 0.362, 0.084, 0.033, P.dark);
  const toneX = x + side * 0.43;
  details.push(
    beam([toneX, base + 2.97, z - 1.17], [toneX, base + 1.78, z - 0.87], 0.036, P.brass),
    beam([toneX, base + 1.78, z - 0.87], [toneX, base + 1.68, z - 0.58], 0.036, P.brass)
  );
  disk(-1.16, 2.97, 0.39, 0.123, 0.11, P.brass);
  // Record sleeves below the platter, with individual coloured spines.
  wall(x + side * 0.29, z, 0.52, 4.9, base, base + 0.46, P.teak, 0, 'record_bin');
  for (let i = 0; i < 49; i++)
    details.push(
      boxPart(
        0.404,
        0.36 + 0.043 * Math.cos(i * 2),
        0.075,
        x + side * 0.32,
        base + 0.65,
        z - 2.28 + i * 0.095,
        [P.limestone, P.jade, P.peach, P.ink, P.oak][i % 5],
        [0.036, 0, 0]
      )
    );
  details.push(boxPart(0.55, 0.06, 4.92, x + side * 0.295, base + 0.934, z, P.rattan));
}

export function poolTable(kit, table) {
  buildCabinet(kit, table, true);
}

// Coloured ceramic relief of the Liujiang at sunset. The stepped ridgelines,
// bridge piers, sun and reflection are separate pieces with a real profile.
export function riverMural(kit, x, y, z, yaw, w, h, night = false) {
  const { details, glow } = kit;
  const u = Math.cos(yaw),
    v = Math.sin(yaw);
  function at(a, b, t) {
    return [x + u * a * w + v * t, y + b * h, z - v * a * w + u * t];
  }
  function tile(a, b, t, width, height, col, bucket = details) {
    bucket.push(boxPart(width * w, height * h, 0.031, ...at(a, b, t), col, [0, yaw, 0]));
  }
  tile(0, 0, 0, 1, 1, night ? 0x27385d : 0xf5a26a);
  for (const s of [-1, 1]) {
    tile(0, s * 0.493, 0.18, 1, 0.036, P.brass);
    tile(s * 0.492, 0, 0.18, 0.016, 1, P.brass);
  }
  const sun = at(-0.248, 0.182, 0.04),
    r = h * 0.185;
  glow.push(
    beam(
      [sun[0] - 0.022 * v, sun[1], sun[2] - 0.022 * u],
      [sun[0] + 0.022 * v, sun[1], sun[2] + 0.022 * u],
      r,
      night ? P.light : 0xff794f,
      36
    )
  );
  for (let i = 0; i < 42; i++) {
    const a = (i - 20.5) / 43;
    const low = 0.24 + 0.09 * Math.sin(21 * a) + 0.045 * Math.sin(34 * a);
    const high = 0.32 + 0.108 * Math.cos(16 * a) + 0.056 * Math.cos(42 * a) + 0.025 * Math.sin(62 * a);
    tile(a, high / 2 - 0.21, 0.078, 1 / 43 + 0.0001, high, night ? 0x794775 : 0xcc6751);
    tile(a, low / 2 - 0.21, 0.103, 1 / 43 + 0.0001, low, night ? 0x384a74 : 0x2c716e);
  }
  tile(0, -0.324, 0.13, 0.964, 0.315, night ? 0x17293f : 0x15737a);
  for (let i = 0; i < 11; i++) {
    const a = -0.451 + 0.089 * i;
    tile(a, -0.088, 0.153, 0.012, 0.201, P.ink);
    tile(a, -0.229, 0.15, 0.007, 0.07, night ? 0x7988b8 : P.celadon);
  }
  tile(0, 0.01, 0.155, 0.96, 0.038, P.ink);
  for (let i = 0; i < 27; i++) {
    const a = -0.446 + 0.034 * i;
    glow.push(beam(at(a, 0.037, 0.156), at(a, 0.061, 0.156), 0.016, P.light, 5));
    const b = 0.035 + 0.018 * Math.sin(i * 4);
    tile(Math.sin(i * 2.4) * 0.415, -0.201 - (i % 8) * 0.036, 0.159, b, 0.009, i % 2 ? P.celadon : P.honey);
  }
  for (let i = 0; i < 6; i++)
    tile(-0.235 - 0.017 * Math.cos(i * 4), -0.22 - i * 0.041, 0.175, 0.12 - 0.015 * i, 0.012, P.honey, glow);
}

export function kitchenCounter(kit, x, z, y) {
  const { wall, details, glow } = kit;
  wall(x, z, 1.01, 4.68, y, y + 1.02, P.teak, 0, 'kitchen');
  details.push(boxPart(1.18, 0.12, 4.79, x, y + 1.08, z, P.limestone));
  for (let i = 0; i < 26; i++)
    details.push(boxPart(0.06, 0.86, 0.1, x - 0.53, y + 0.5, z - 2.18 + i * 0.174, P.oak));
  glow.push(boxPart(0.05, 0.04, 4.64, x - 0.569, y + 0.961, z, P.honey));
  for (const u of [-1.54, -0.68]) {
    const h = y + 1.15,
      metal = 0x9cb3b9;
    details.push(
      cylPart(0.364, 0.31, 0.43, 16, x, h + 0.216, z + u, metal),
      cylPart(0.389, 0.387, 0.058, 16, x, h + 0.45, z + u, P.ink),
      cylPart(0.34, 0.34, 0.039, 16, x, h + 0.477, z + u, 0xb94123)
    );
    for (const s of [-1, 1]) {
      details.push(boxPart(0.1, 0.066, 0.17, x + s * 0.41, h + 0.375, z + u, P.dark));
    }
    for (let i = 0; i < 7; i++)
      details.push(
        octaPart(
          0.068,
          x + 0.21 * Math.cos((i * TAU) / 7),
          h + 0.489,
          z + u + 0.21 * Math.sin((i * TAU) / 7),
          i % 2 ? P.rattan : P.jade,
          [1, 0.48, 1]
        )
      );
    details.push(beam([x + 0.12, h + 0.43, z + u], [x - 0.06, h + 1.04, z + u + 0.23], 0.027, P.teak));
  }
  for (let j = 0; j < 3; j++) {
    for (let i = 0; i < j + 3; i++)
      details.push(
        cylPart(
          0.189,
          0.097,
          0.152,
          12,
          x - 0.17,
          y + 1.225 + i * 0.074,
          z + 0.316 + j * 0.58,
          i % 2 ? P.celadon : P.edge
        )
      );
    details.push(cylPart(0.182, 0.182, 0.15, 12, x + 0.21, y + 1.22, z + 0.37 + j * 0.58, P.jade));
  }
  details.push(cylPart(0.119, 0.1, 0.25, 10, x - 0.21, y + 1.265, z + 2.05, P.peach));
  for (let j = 0; j < 8; j++)
    details.push(
      beam(
        [x - 0.21, y + 1.19, z + 2.05],
        [x - 0.21 + Math.cos(j * 2) * 0.12, y + 1.69 + 0.025 * Math.sin(j), z + 2.05 + Math.sin(j * 2) * 0.12],
        0.014,
        P.teak
      )
    );
}

// Barrel vault between elevated spring points; all clear openings are above
// head height. Supports are placed individually by the caller at either foot.
export function arch(kit, a, b, spring, rise, color = P.limestone, accent = P.light) {
  let prev;
  for (let j = 0; j <= 12; j++) {
    const t = (Math.PI * j) / 12;
    const pt = along(a, b, 0.5 - 0.5 * Math.cos(t)),
      y = spring + Math.sin(t) * rise;
    const cur = [pt[0], y, pt[1]];
    if (prev) {
      kit.details.push(beam(prev, cur, 0.164, color, 8));
      kit.glow.push(beam([prev[0], prev[1] - 0.14, prev[2]], [cur[0], cur[1] - 0.14, cur[2]], 0.048, accent));
    }
    prev = cur;
  }
}
