import { REST_STOOL } from '../../../net/NetSyncFlags.js';
import { addSeat } from '../../RestSpots.js';
import { signalLamp } from './SignalFixtures.js';
import * as THREE from 'three';
import {
  boxPart,
  cylPart,
  octaPart,
  torusPart,
  createBottleCluster,
  createBauhiniaVineGarland,
  createInfinityPoolWaterMaterial,
} from './LuobozhouBarKit.js';
import { createWaterfallCurtainMaterial } from './InfinityPoolAndWaterVillas.js';
import { createClubDeck } from './ClubDeck.js';
import { createGalleryRail } from './GalleryRail.js';
import { arch } from './StreetFitout.js';
import { PAINT as P, beam, strip, segment, along, mix, createTerraceKit } from './TerraceKit.js';
import { LAGOON as L, GALLERY, JUMP, FLUME, SLIDE_LENGTH, flumeAt, flumeHeight } from './ClubPlan.js';

const middle = (L.throatL + L.right) / 2;
const top = GALLERY.height;
const stone = 0x486575,
  deep = 0x0e5570,
  blue = 0x107e91;

function makeBasin(kit, water) {
  const { group, plates, details, glow, wall } = kit;
  for (const [x0, x1, z0, z1] of [
    [L.left, L.right, L.front, L.end],
    [L.throatL, L.right, L.cave, L.front],
  ]) {
    const x = (x0 + x1) / 2,
      z = (z0 + z1) / 2,
      w = x1 - x0,
      d = z1 - z0;
    const surface = new THREE.Mesh(new THREE.PlaneGeometry(w, d, 18, 10).rotateX(-Math.PI / 2), water);
    surface.name = 'JadeLagoonWater';
    surface.position.set(x, L.water, z);
    surface.userData.obstacle = false; // collision-allow-passthrough: simulated water, physical sides below
    surface.userData.skipAnimeOutline = true;
    group.add(surface);
    plates.push(boxPart(w, 0.32, d, x, L.bed - 0.16, z, deep));
    // Jade mosaic inlaid in the bottom of the pool.
    const nx = Math.ceil(w / 0.76),
      nz = Math.ceil(d / 0.76);
    for (let j = 0; j < nx; j++)
      for (let k = 0; k < nz; k++) {
        const color = [0x10899a, 0x148994, 0x1e96a0, 0x359e9d, 0x23868c][(j * 17 + k * 31 + j * k) % 5];
        details.push(
          boxPart(
            w / nx - 0.018,
            0.03,
            d / nz - 0.018,
            x0 + ((j + 0.5) * w) / nx,
            L.bed + 0.012,
            z0 + ((k + 0.5) * d) / nz,
            color
          )
        );
      }
  }
  // All coping stones sit outside the pool. Their butt joints align with the
  // shore cut and leave a walkable stair at either end of the swimming route.
  function edge(a, b, side, cutStart = 0, cutEnd = 0) {
    const { x, z, length, yaw, nx, nz } = segment(a, b);
    const trim = (h, t, d, offset, color, bucket = details) => {
      bucket.push(boxPart(d, t, length, x + nx * offset * side, h, z + nz * offset * side, color, [0, yaw, 0]));
    };
    wall(x + nx * 0.13 * side, z + nz * 0.13 * side, 0.25, length, L.bed - 0.15, 0.18, blue, yaw, 'pool_rim');
    const [u, v] = along(a, b, 0.5 + (cutStart - cutEnd) / (2 * length));
    plates.push(
      boxPart(0.38, 0.18, length - cutStart - cutEnd, u + nx * 0.16 * side, 0.19, v + nz * 0.16 * side, P.edge, [
        0,
        yaw,
        0,
      ])
    );
    trim(0.286, 0.012, 0.047, 0.05, P.brass);
    trim(-0.23, 0.085, 0.04, 0, P.mint, glow);
    trim(-0.43, 0.16, 0.042, 0, deep);
    trim(-1.89, 0.12, 0.035, 0, P.jade);
    trim(-2.31, 0.05, 0.038, 0, P.mint, glow);
    const N = Math.ceil(length / 0.74);
    for (let i = 0; i < N; i++) {
      const [u, v] = along(a, b, i / N);
      details.push(boxPart(0.036, 2.98, 0.025, u, -1.73, v, deep, [0, yaw, 0]));
      if (i % 3 === 0) {
        details.push(boxPart(0.08, 0.25, 0.58, u, -1.32, v, P.brass, [0, yaw, 0]));
        glow.push(boxPart(0.092, 0.12, 0.42, u, -1.32, v, P.light, [0, yaw, 0]));
      }
    }
  }
  edge([L.left, L.front], [L.left, 37.6], -1);
  edge([L.left, 41.65], [L.left, L.end], -1);
  edge([L.left, L.end], [L.right, L.end], -1, 0.03, 0.03);
  edge([L.left, L.front], [L.throatL, L.front], 1, 0.03, 0.35);
  edge([L.throatL, L.cave], [L.throatL, L.front], -1);
  edge([L.right, L.cave], [L.right, L.end], 1);
  // Sightline after the jump. This is on the existing pool retaining wall,
  // parallel to the deck and entirely clear of the path at water level.
  kit.sign(-22.32, 1.05, L.end + 0.205, Math.PI, '水帘洞吧', '顺着池底灯带   ·   穿过蓝色水帘', 3.72, 0.93, 'mint');
  kit.blocker(-22.32, L.end + 0.235, 4.78, 0.18, L.lip, 1.62, 0, 'pool_rail');
  // The bend in the slide turns a rider west. Mark the dry exit in that
  // sightline without closing the stair or the route behind the sign.
  const exitX = L.left - 0.26;
  for (const z of [37.32, 41.93]) kit.column(exitX, z, 0.22, 3.67, 0.12, P.teak);
  details.push(boxPart(0.22, 0.16, 4.99, exitX, 3.62, 39.625, P.teak));
  glow.push(boxPart(0.24, 0.033, 4.95, exitX, 3.53, 39.625, P.mint));
  kit.sign(exitX + 0.08, 3, 39.625, Math.PI / 2, '水帘洞吧 →', '回头找蓝色水帘   /   直走上岸', 4.28, 1.09, 'mint');
  kit.sign(exitX - 0.08, 3, 39.625, -Math.PI / 2, '月落潭', '下水向左游   /   水帘通洞吧', 4.28, 1.09, 'sky');
  for (const x of [-24.68, -20.02]) {
    details.push(boxPart(0.13, 1.18, 0.13, x, 1.01, L.end + 0.24, P.teak));
    glow.push(boxPart(0.046, 0.95, 0.036, x, 1.01, L.end + 0.16, P.honey));
  }
  for (let i = 0; i < 5; i++) {
    const x = -19.47 + i * 0.72;
    for (const side of [-1, 1])
      glow.push(beam([x, 0.94 + side * 0.18, L.end + 0.217], [x + 0.25, 0.94, L.end + 0.217], 0.04, P.mint));
  }
  // White terraces descend under the surface. Tread heights are visually
  // stepped and collide with the analytic slope shared with the swim sampler.
  for (const [x, z, w, d, h, side] of [
    [middle, L.cave, L.right - L.throatL, 3.45, 0.605, 0],
    [L.left, 39.625, 4.05, 3.6, 0.59, 1],
  ]) {
    const n = 12;
    for (let i = 0; i < n; i++) {
      const u = (d * (i + 0.5)) / n,
        y = L.lip - u * h;
      const px = x + side * u,
        pz = z + (1 - side) * u;
      const rot = [0, (side * Math.PI) / 2, 0];
      plates.push(
        boxPart(
          w,
          y - L.bed + 0.02,
          d / n + 0.004,
          px,
          (y + L.bed - 0.02) / 2,
          pz,
          i % 2 ? P.limestone : P.travertine,
          rot
        )
      );
      glow.push(
        boxPart(
          w - 0.18,
          0.035,
          0.045,
          px + side * 0.14,
          y,
          pz + (1 - side) * 0.14,
          i % 3 === 0 ? 0x68fbee : 0x619ce6,
          rot
        )
      );
    }
  }
  // A fan of enamel scales covers the tall riser seen from below the arch.
  for (let j = 0; j < 3; j++) {
    for (let i = 0; i < 16; i++) {
      const x = middle + (i - 7.5) * 0.326,
        y = L.bed + 0.25 + j * 0.454;
      details.push(boxPart(0.311, 0.442, 0.026, x, y, L.cave + 3.469, j % 2 === i % 2 ? 0x2a8495 : 0x267380));
    }
  }
  for (const s of [-1, 1])
    for (let j = 0; j < 2; j++) {
      const a = -2.95 + j * 0.42;
      glow.push(beam([middle + s * 0.445, a, 30.341], [middle, a + 0.21, 30.341], 0.042, P.mint));
    }
  // Recessed direction markers read both from the diving board and below.
  for (let i = 0; i < 6; i++) {
    const x = -23.4 + i * 1.05;
    for (const dir of [-1, 1])
      glow.push(beam([x - 0.25, L.bed + 0.07, 39.7 + dir * 0.29], [x + 0.03, L.bed + 0.07, 39.7], 0.045, P.mint));
  }
  for (let i = 0; i < 7; i++) {
    const z = 39.35 - i * 1.44;
    for (const dir of [-1, 1])
      glow.push(beam([middle + dir * 0.35, L.bed + 0.07, z], [middle, L.bed + 0.07, z - 0.32], 0.045, P.light));
  }
}

function divingBoard(kit) {
  const { plates, details, glow, rail, sign, column } = kit;
  const { x, base, end, width } = JUMP;
  const z = (base + end) / 2,
    d = end - base;
  plates.push(boxPart(width, 0.235, d, x, top - 0.1175, z, P.jade));
  for (let j = 0; j < 10; j++)
    details.push(boxPart(width - 0.16, 0.016, 0.04, x, top + 0.008, base + 0.13 + 0.26 * j, P.celadon));
  for (const dir of [-1, 1]) {
    const u = x + dir * (width / 2 - 0.065);
    rail([u, base], [u, end - 0.34], top, top, { light: P.mint });
    details.push(beam([u, top - 1.94, base - 0.06], [u, top - 0.15, end - 0.16], 0.095, P.brass));
    glow.push(boxPart(0.085, 0.04, d, u, top - 0.01, z, P.mint));
    column(u, base - 0.22, top, top + 3.36, 0.105, P.jade);
    glow.push(beam([x + dir * 0.43, top + 0.042, z - 0.29], [x, top + 0.042, z + 0.18], 0.058, P.light));
  }
  details.push(boxPart(width, 0.23, 0.12, x, top - 0.13, end, P.brass));
  glow.push(boxPart(width, 0.06, 0.08, x, top - 0.008, end + 0.034, P.light));
  sign(x, top + 2.82, base - 0.33, Math.PI, '跃入深蓝', '跳水台   /   左侧水帘通洞吧', 3.62, 0.92);
}

// A quarter-turn open chute. The two sidewalls follow the same sweep as
// flumeSample, so a turning avatar stays in the physical channel at every fps.
function buildFlume(kit) {
  const { plates, solids, details, glow, blocker, column, sign } = kit;
  const n = 28,
    half = FLUME.width / 2;
  const curve = (offset) => Array.from({ length: n + 1 }, (_, j) => flumeAt((j * SLIDE_LENGTH) / n, offset));
  const heights = Array.from({ length: n + 1 }, (_, j) => flumeHeight((j * SLIDE_LENGTH) / n));
  const levels = (y) => heights.map((v) => v + y);
  plates.push(strip(curve(-half), curve(half), heights, 0.205, P.sea));
  details.push(strip(curve(-0.92), curve(0.92), levels(0.012), 0.024, 0x35c5cb));
  for (const dir of [-1, 1]) {
    const outer = curve(dir * half),
      inner = curve(dir * (half - 0.16)),
      lip = curve(dir * (half - 0.05));
    solids.push(strip(inner, outer, levels(0.57), 0.71, P.limestone));
    glow.push(
      strip(inner, outer, levels(0.59), 0.055, P.mint),
      strip(curve(dir * 0.87), curve(dir * 0.93), levels(0.03), 0.03, P.light)
    );
    for (let i = 0; i < n; i += 2) {
      const { x, z, length, yaw } = segment(lip[i], lip[i + 2]);
      blocker(x, z, 0.2, length + 0.025, heights[i + 2] - 0.17, heights[i] + 0.58, yaw, 'slide_edge');
    }
  }
  for (let j = 0; j < 5; j++) {
    const d = 0.22 + 1.89 * j;
    const y = flumeHeight(d);
    let last;
    for (let i = 0; i <= 14; i++) {
      const a = (Math.PI * i) / 14,
        [x, z] = flumeAt(d, 1.34 * Math.cos(a));
      const p = [x, y + 0.15 + 2.74 * Math.sin(a), z];
      if (last) glow.push(beam(last, p, 0.053, j % 2 ? 0xc488ff : 0x69efff));
      last = p;
    }
    for (const side of [-1, 1]) {
      const [x, z] = flumeAt(d, side * 1.24);
      details.push(cylPart(0.103, 0.119, 0.35, 8, x, y + 0.11, z, P.brass));
    }
  }
  for (const d of [3.3, 5.86]) {
    const [x, z] = flumeAt(d);
    column(x, z, 0.2, flumeHeight(d) - 0.12, 0.18);
  }
  sign(-9.45, top + 2.64, 37.91, Math.PI, '水滑道', '向前滑入深水池', 2.24, 0.67);
}

function caveGate(kit, mats, fall) {
  const { group, wall, details, glow, sign } = kit;
  const width = L.right - L.throatL,
    z = (L.archEnd + L.archStart) / 2;
  // The soffit is submerged, so the upper and lower routes are physically
  // distinct. A continuous gap above the pool floor accommodates the swimmer.
  wall(middle, z, width + 0.18, L.archEnd - L.archStart, -0.32, 2.66, stone, 0, 'underwater_arch');
  for (let j = 0; j < 4; j++) {
    const bz = L.archStart + 0.2 + j * 0.75;
    for (const dir of [-1, 1]) {
      const x = middle + dir * (width / 2 - 0.18);
      details.push(beam([x, -0.92, bz], [x - dir * 0.61, -0.31, bz], 0.125, P.jade));
      glow.push(
        beam([x, -2.53, bz], [x, -0.98, bz], 0.035, P.mint),
        beam([x, -0.98, bz], [x - dir * 0.61, -0.375, bz], 0.035, P.mint)
      );
    }
    glow.push(beam([middle - 1.94, -0.383, bz], [middle + 1.94, -0.383, bz], 0.038, P.mint));
  }
  for (const dir of [-1, 1]) {
    const bz = z + dir * 1.39;
    for (let j = 0; j < 12; j++) {
      const a = ((j + 0.5) * Math.PI) / 12;
      const x = middle + Math.cos(a) * 2.5,
        y = Math.sin(a) * 2.5 - 0.08;
      details.push(boxPart(0.43, 0.645, 0.29, x, y, bz, j % 2 ? 0x70959b : 0x53707a, [0, 0, a]));
      glow.push(
        boxPart(0.081, 0.55, 0.3, middle + Math.cos(a) * 2.23, Math.sin(a) * 2.23 - 0.08, bz, P.mint, [0, 0, a])
      );
    }
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 2.42), fall);
    sheet.position.set(middle, 1.035, bz + dir * 0.16);
    sheet.name = 'WaterVeil';
    sheet.userData.obstacle = false; // collision-allow-passthrough: moving spray on face of physical arch
    sheet.userData.skipAnimeOutline = true;
    group.add(sheet);
    details.push(boxPart(5.94, 0.24, 0.61, middle, 2.42, bz, 0x375760));
    glow.push(boxPart(4.45, 0.12, 0.12, middle, 2.26, bz + dir * 0.23, P.light));
    sign(
      middle,
      2.99,
      bz + dir * 0.25,
      dir === 1 ? 0 : Math.PI,
      dir === 1 ? '水帘洞吧' : '月落潭',
      dir === 1 ? '游向水帘  ·  自动下潜' : '从水下原路返回',
      3.8,
      0.91
    );
    group.add(
      createBauhiniaVineGarland([middle - 2.9, 2.96, bz], [middle + 2.9, 2.96, bz], {
        sag: 0.5,
        clusterCount: 9,
        scale: 0.75,
        mats,
      })
    );
  }
  for (const dir of [-1, 1]) {
    const x = middle + dir * 2.42;
    for (let j = 0; j < 14; j++) {
      const r = 0.41 + 0.11 * Math.cos(j * 4);
      details.push(
        octaPart(
          r,
          x + 0.16 * Math.sin(j * 3.7),
          0.25 + (j % 5) * 0.49,
          z + Math.cos(j * 7) * 1.46,
          j % 2 ? 0x42626c : 0x617e85,
          [1.45, 1.4, 1.2],
          [0.13, j * 4.1, j * 0.19]
        )
      );
    }
    details.push(cylPart(0.15, 0.17, 2.96, 9, x, 1.42, z, 0x214846));
    for (let j = 0; j < 7; j++)
      details.push(
        octaPart(
          0.62,
          x,
          2.85,
          z + 0.32 * Math.sin(j * 7),
          j % 2 ? P.jade : 0x56ac6c,
          [0.36, 0.28, 1.3],
          [0.28, j, 0]
        )
      );
    // A dry edge to the water course preserves the passage to either stair.
    wall(x, z, 0.42, 3.03, -0.03, 2.75, stone, 0, 'karst');
  }
}

// The lounge is screened from the main road. A dry side arch remains
// between the pool wall and the foot of the neighbouring upper gallery.
function grotto(kit) {
  const { details, glow, wall, sign, column } = kit;
  const z0 = 22.98,
    z1 = 26.8,
    cx = -13.54,
    cz = (z0 + z1) / 2,
    cy = 1.99;
  wall(cx, cz, 0.32, z1 - z0, 0.26, 3.94, 0x293f50, 0, 'grotto_wall');
  column(cx, 20.28, 0.26, 3.8, 0.126, P.jade);
  column(cx, 22.92, 0.26, 3.8, 0.126, P.jade);
  arch(kit, [cx, 20.28], [cx, 22.92], 2.78, 0.965, stone, P.mint);
  details.push(boxPart(0.45, 0.18, 6.78, cx, 3.826, 23.48, P.teak));
  sign(-13.245, 2.32, 24.84, Math.PI / 2, '水帘洞吧', '侧门进洞   ·   沿水梯下潜', 2.9, 0.79);
  for (const side of [-1, 1]) {
    details.push(boxPart(0.23, 0.09, 0.14, -13.34, 2.32, 24.84 + side * 1.19, P.brass));
  }
  // Stepped local stone, with an inset circular river scene facing the stools.
  for (let j = 0; j < 8; j++) {
    for (let i = 0; i < 6; i++) {
      const px = cx - (j % 2) * 0.012 - 0.164;
      const h = 0.44 + 0.01 * Math.cos(i * j);
      const depth = 0.14 + 0.065 * Math.sin(i * 3 + j * 4);
      details.push(
        boxPart(
          depth,
          h,
          0.616,
          px,
          0.493 + j * 0.46,
          z0 + 0.34 + i * 0.634,
          [0x486470, 0x406376, 0x456b6f][(i * 13 + j) % 3]
        )
      );
    }
  }
  for (let i = 0; i < 15; i++) {
    const z = z0 + 0.13 + 0.245 * i,
      h = 0.23 + 0.39 * Math.cos(i * 4) ** 2;
    for (const dir of [-1, 1]) {
      details.push(
        octaPart(
          0.51,
          cx + dir * 0.138,
          3.759,
          z,
          i % 2 ? stone : 0x466e78,
          [0.55, h * 2, 0.84],
          [0.34, 0, 0.115 * i]
        )
      );
    }
    if (i % 3 === 2) details.push(octaPart(0.25, cx + 0.227, 0.36, z, P.jade, [1.12, 1.5, 1.55]));
  }
  const face = -13.86;
  const disc = (x, y, z, r, col, bucket = details) =>
    bucket.push(beam([x - 0.019, y, z], [x + 0.016, y, z], r, col, 40));
  disc(face, cy, cz, 1.19, 0x102c43);
  const bezel = (r, tube, col, bucket) =>
    bucket.push(torusPart(r, tube, 6, 40, face - 0.07, cy, cz, col, [0, Math.PI / 2, 0]));
  bezel(1.23, 0.061, P.brass, details);
  bezel(1.13, 0.034, P.mint, glow);
  disc(face - 0.051, cy + 0.19, cz, 0.49, P.honey, glow);
  disc(face - 0.093, cy + 0.32, cz + 0.159, 0.43, 0x102c43);
  // Fine horizontal ripples under a crescent and two layered river banks.
  for (let i = 0; i < 6; i++) {
    const q = 0.758 - 0.069 * i;
    glow.push(
      boxPart(
        0.019,
        0.021,
        q,
        face - 0.143,
        cy - 0.33 - i * 0.104,
        cz + 0.124 * Math.sin(i * 4),
        i % 2 ? P.mint : P.light
      )
    );
  }
  for (const s of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const size = 0.29 + i * 0.094 + 0.22 * Math.sin(3 * i + s);
      details.push(
        octaPart(
          0.27,
          face - 0.111,
          cy - 0.218,
          cz + s * (0.38 + 0.106 * i),
          i % 2 ? 0x287986 : P.jade,
          [0.23, size * 1.71, 0.91],
          [0.14, 0, 0]
        )
      );
    }
    for (let i = 0; i < 5; i++)
      disc(
        face - 0.064,
        cy + 0.34 + 0.29 * Math.sin(7 * i),
        cz + s * (0.58 + i * 0.073),
        i % 3 ? 0.016 : 0.038,
        P.light,
        glow
      );
    signalLamp(kit, -14, 3.63, cz + s * 1.58, P.honey, 0.158, 0.56);
  }
  for (let j = 0; j < 12; j++) {
    const z = 21.62 + 0.42 * j,
      h = 0.25 + 0.14 * (j % 4);
    details.push(
      octaPart(0.418, -18.36, 3.74, z, j % 2 ? stone : 0x3c6970, [1.72, 1.35 * h, 0.86], [0.1, j * 0.33, 0])
    );
  }
}

// The air coming up in the side channels provides a depth cue under water.
// One point draw, time in the existing pool clock, no CPU particle updates.
function aerate(kit) {
  const seeds = [];
  for (let side of [-1, 1])
    for (let i = 0; i < 50; i++) {
      seeds.push(
        middle + side * (1.39 + 0.36 * Math.cos(i * 4.1)),
        (i * 0.618034) % 1,
        30.74 + 3.48 * ((i * 0.723) % 1)
      );
    }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(seeds, 3));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(middle, -1.8, 32.35), 4.2);
  const material = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uNightMix: { value: 0 }, uClayMode: { value: 0 } },
    vertexShader: `
      uniform float uTime;
      varying float k;
      void main() {
        vec3 p = position;
        float t = fract(p.y + uTime*(.21+.115*fract(p.z*4.20)));
        p.x += .07*sin(uTime*3.0+p.y*14.0);
        p.y = mix(-3.13,-.45,t);
        vec4 mv = modelViewMatrix * vec4(p,1.);
        k = smoothstep(0.,.14,t)*(1.-smoothstep(.83,1.,t))*smoothstep(.18,1.,-mv.z);
        gl_PointSize=clamp((15.+24.*fract(p.z*7.2))/max(.1,-mv.z),1.,22.);
        gl_Position=projectionMatrix*mv;
      }
    `,
    fragmentShader: `
      varying float k;
      uniform float uNightMix, uClayMode;
      void main() {
        vec2 p=gl_PointCoord*2.-1.;
        float r=length(p);
        float ring=smoothstep(.46,.81,r)*(1.-smoothstep(.81,1.,r));
        float dotLight=1.-smoothstep(.04,.25,length(p+vec2(.31,.38)));
        float a=(.5*ring+dotLight+.1*(1.-smoothstep(.1,1.,r)))*k;
        if (a<.015||uClayMode>.5) discard;
        gl_FragColor=vec4(mix(vec3(.73,.97,1.),vec3(.51,.93,1.),uNightMix),a);
      }
    `,
    transparent: true,
    depthWrite: false,
  });
  const points = new THREE.Points(geometry, material);
  points.name = 'GrottoBubbles';
  points.userData.obstacle = false; // collision-allow-passthrough: submerged aeration
  points.userData.skipAnimeOutline = true;
  kit.group.add(points);
  return material;
}

function caveLounge(kit, mats) {
  const { floor, stairs, sign, wall, column, details, glow, group, blocker } = kit;
  floor(-16.53, 21.875, 5.89, 9.95, 0.276, 0.24, 0x5e9294);
  floor(-16.52, 12.6, 5.85, 8.6, 0.277, 0.16, P.travertine);
  const deck = createClubDeck(kit, mats.club.deck, 'MoonTide_Flight');
  const skin = createGalleryRail(kit, mats.club.guard);
  stairs([-16.95, 11.2], [-16.95, 21.4], 0.277, top, 2.6, deck.flight(skin));
  deck.finish();
  skin.finish();
  sign(-16.98, 3.26, 21.68, 0, '洞吧后巷', '沿右边到夜街   /   楼梯回二楼', 3.47, 0.89);
  sign(-16.95, top + 2.93, 21.2, 0, '水帘洞吧', '下楼沿灯带折返', 2.74, 0.69);
  for (const x of [-18.17, -15.73]) column(x, 21.18, top, top + 3.26, 0.09, P.teak);
  grotto(kit);
  // The counter backs onto the west wing.
  wall(-19.31, 24, 0.35, 5.6, 0.26, 3.91, deep);
  wall(-18.35, 24, 0.84, 4.27, 0.26, 1.24, P.jade, 0, 'counter');
  details.push(
    boxPart(1.07, 0.12, 4.51, -18.35, 1.3, 24, P.edge),
    boxPart(0.72, 0.16, 5.53, -18.9, 3.45, 24, P.rattan)
  );
  for (let j = 0; j < 22; j++) details.push(boxPart(0.051, 0.79, 0.064, -17.91, 0.805, 22 + j * 0.19, P.brass));
  glow.push(
    boxPart(0.07, 0.05, 4.33, -17.89, 1.165, 24, 0xfe62cb),
    boxPart(0.05, 0.06, 4.31, -17.89, 0.39, 24, P.mint)
  );
  for (let j = 0; j < 3; j++) {
    const h = 1.49 + j * 0.52;
    details.push(boxPart(0.39, 0.067, 4.52, -19, h, 24, P.teak));
    glow.push(boxPart(0.036, 0.03, 4.51, -18.81, h + 0.032, 24, [0x36dcff, 0xb88aff, 0xff74d6][j]));
    const bottles = createBottleCluster({ width: 4.28, depth: 0.18, count: 18, seed: 512 + j, mats });
    bottles.position.set(-18.96, h + 0.039, 24);
    bottles.rotation.y = Math.PI / 2;
    group.add(bottles);
    const z = 22.73 + 1.3 * j;
    const x = -17.39;
    details.push(
      cylPart(0.169, 0.218, 0.06, 16, x, 0.301, z, 0x394762),
      cylPart(0.068, 0.085, 0.622, 12, x, 0.621, z, 0x869cb9),
      torusPart(0.186, 0.019, 5, 20, x, 0.548, z, 0x93acc9, [Math.PI / 2, 0, 0]),
      boxPart(0.354, 0.022, 0.033, x, 0.548, z, 0x889cbc),
      cylPart(0.29, 0.22, 0.095, 20, x, 0.957, z, 0x4e587b),
      cylPart(0.277, 0.287, 0.091, 20, x, 1.065, z, 0x9c4888),
      cylPart(0.236, 0.277, 0.026, 20, x, 1.121, z, 0xcb70a5)
    );
    glow.push(cylPart(0.283, 0.29, 0.016, 20, x, 1.012, z, 0xc487ff));
    addSeat(kit.group, x, 1.134, z, -Math.PI / 2, '水帘吧椅', { rest: REST_STOOL });
    blocker(-17.39, z, 0.55, 0.55, 0.26, 1.13, 0, 'stool');
  }
  sign(-18.91, 3.06, 24, Math.PI / 2, '水帘', '柳江   /   洞吧', 2.8, 0.65);
  // The ribs tie into the two longitudinal beams, spanning the open side
  // door at the same level as its lintel. Diffusers sit in the lower lip.
  details.push(
    boxPart(0.32, 0.27, 5.77, -13.603, 2.682, 24.03, 0x40527b),
    boxPart(0.17, 0.24, 5.77, -19.115, 2.66, 24.03, 0x40527b)
  );
  const inner = ([x, y, pz]) => [-16.348 + (x + 16.348) * 0.961, y - 0.104, pz];
  for (let i = 0; i <= 5; i++) {
    const z = 21.41 + i * 1.045;
    let prev;
    for (let j = 0; j <= 12; j++) {
      const a = (j * Math.PI) / 12;
      const q = [-16.348 + 2.805 * Math.cos(a), 2.66 + 1.19 * Math.sin(a), z];
      if (prev) {
        details.push(beam(prev, q, 0.122, 0x425679));
        glow.push(beam(inner(prev), inner(q), 0.036, i % 2 ? 0x60ebff : 0xba81fe));
      }
      prev = q;
    }
  }
}

// Carry the two dry approaches across the narrow, lower swimming basins.
// At midspan a swimmer has a clear metre above the waterline under the arch.
function arrivalBridges(kit) {
  const { plates, details, glow, ramp, rail, column, sign } = kit;
  const z0 = 63.6,
    z1 = 69.5,
    base = 1.84,
    rise = 0.98;
  for (const x of [-5.8, 5.8]) {
    const points = (side) => Array.from({ length: 17 }, (_, j) => [x + side * 1.15, mix(z0, z1, j / 16)]);
    const left = points(-1),
      right = points(1);
    const y = left.map((_, j) => base + rise * Math.sin((Math.PI * j) / 16));
    plates.push(strip(left, right, y, 0.165, P.oak));
    ramp([x, z0], [x, z1], base, base, 2.3, 'wood_deck').archRise = rise;
    for (let j = 1; j < 16; j++) {
      details.push(boxPart(2.13, 0.018, 0.035, x, y[j] + 0.006, left[j][1], P.teak));
    }
    for (const line of [left, right]) {
      for (let j = 0; j < 16; j += 4) rail(line[j], line[j + 4], y[j], y[j + 4], { light: P.mint, deck: j === 12 });
      const u = line[0][0];
      column(u, 69.56, 1.84, 5.09, 0.118, P.teak);
      glow.push(boxPart(0.092, 0.045, 2.8, u, 1.85, 71.02, P.honey));
    }
    sign(
      x,
      4.68,
      69.62,
      0,
      x < 0 ? '水帘洞吧' : '水屋夜游',
      x < 0 ? '过桥进主吧  ·  西侧上楼' : '过桥往右  ·  东岸栈道',
      2.84,
      0.77,
      x < 0 ? 'mint' : 'sky'
    );
  }
}

export function createTidePool({ mats }) {
  const kit = createTerraceKit('MoonTide', mats);
  const water = createInfinityPoolWaterMaterial(),
    fall = createWaterfallCurtainMaterial();
  arrivalBridges(kit);
  makeBasin(kit, water);
  divingBoard(kit);
  buildFlume(kit);
  caveGate(kit, mats, fall);
  caveLounge(kit, mats);
  const shaders = [water, fall, aerate(kit)];
  return {
    ...kit.finish(mats.club.tide, mats.club.tide),
    setNightMix(v) {
      for (const m of shaders) m.uniforms.uNightMix.value = v;
    },
    setClayMode(v) {
      for (const m of shaders) m.uniforms.uClayMode.value = v ? 1 : 0;
    },
    update(dt, time) {
      for (const m of shaders) m.uniforms.uTime.value = time;
    },
  };
}
