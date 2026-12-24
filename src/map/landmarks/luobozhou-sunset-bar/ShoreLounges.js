import { addSeat, addBed } from '../../RestSpots.js';
import * as THREE from 'three';
import { REST_RECLINE } from '../../../net/NetSyncFlags.js';
import {
  boxPart,
  cylPart,
  createCocktailGlass,
  createChampagneBucket,
  createChampagneTower,
  mergePartsWithColors,
} from './LuobozhouBarKit.js';
import { createBeacon } from './SignalFixtures.js';
import { createTerraceKit, beam, strip } from './TerraceKit.js';
import { createClubDeck } from './ClubDeck.js';
import { RIVER, CLUB } from './GalleryRail.js';

const base = 0.52;
const casing = 0x283853,
  edge = 0x7f96af,
  ink = 0x16223c,
  violet = 0xb579ff;

// The back shell is narrower than the river opening. Its bent corner seams and
// the luminous front lintel all sit above the entrance, well clear of the aisle.
function canopy(k, idx, tint) {
  const high = base + 3.2;
  const { solids, details, glow } = k;
  const north = [
    [-2.76, -2.22],
    [-2.13, -2.85],
    [2.35, -2.85],
    [2.94, -2.26],
  ];
  const south = north.map(([x, z]) => [x, -z]);
  const level = [high + 0.18, high + 0.18, high + 0.32, high + 0.58];
  details.push(strip(north, south, level, 0.224, casing));
  for (const line of [north, south]) {
    for (let j = 1; j < line.length; j++) {
      const [x, z] = line[j - 1],
        [u, v] = line[j];
      glow.push(beam([x, level[j - 1] - 0.096, z], [u, level[j] - 0.096, v], 0.051, j === 2 ? tint : RIVER, 8));
    }
  }
  for (const s of [-1, 1]) {
    const x = 2.21 * s;
    for (const side of [-1, 1]) {
      const z = side * 2.46;
      solids.push(boxPart(0.262, 3.32, 0.26, x, base + 1.66, z, casing));
      k.blocker(x, z, 0.4, 0.4, base, high, 0, 'cabana_post');
      details.push(
        boxPart(0.356, 0.39, 0.35, x, base + 0.2, z, ink),
        boxPart(0.338, 0.11, 0.338, x, base + 0.437, z, edge)
      );
      glow.push(boxPart(0.051, 2.28, 0.069, x + s * 0.129, base + 1.76, z, tint));
      const a = [x, high - 0.61, z],
        b = [x, high, z - side * 0.61];
      details.push(beam(a, b, 0.143, edge, 8));
      glow.push(beam([a[0] + s * 0.128, a[1], a[2]], [b[0] + s * 0.128, b[1], b[2]], 0.042, RIVER));
    }
    details.push(boxPart(0.376, 0.26, 5.22, x, high - 0.038, 0, ink));
    glow.push(boxPart(0.322, 0.041, 4.21, x, high - 0.176, 0, idx % 2 ? RIVER : CLUB));
    for (let i = 0; i < 3; i++) {
      const u = s * (0.28 + i * 0.64);
      details.push(boxPart(0.16, 0.282, 5.12, u, high + 0.002, 0, casing));
      glow.push(boxPart(0.081, 0.047, 3.03 + 0.54 * Math.cos(i + idx), u, high - 0.15, 0, i === 1 ? tint : violet));
    }
    // Split louvers shade the backrest and keep the sightline to the river.
    for (let i = 0; i < 3; i++) {
      const z = s * (2.18 - 0.156 * i);
      const h = 2.46 - 0.32 * i;
      details.push(boxPart(0.124, h, 0.115, -2.23, high - 0.12 - h * 0.5, z, ink));
      glow.push(boxPart(0.033, h * 0.61, 0.038, -2.294, high - 0.24 - h * 0.37, z, i === 1 ? RIVER : tint));
    }
  }
}

export function buildRiversideLounge(cfg, idx, mats, rects, boxes) {
  const { x, z, yaw, label, isVipCenter } = cfg;
  const tint = cfg.tint;
  const k = createTerraceKit('EastLounge' + (idx + 1), mats);
  const { group, solids, details, glow } = k;
  const deck = createClubDeck(k, mats.club.deck, group.name + '_Alloy');
  deck.run(
    [
      [[-2.45, -2.7], [2.45, -2.7], 0],
      [[-2.45, 2.7], [2.45, 2.7], 1.5],
    ],
    base,
    0.32,
    casing
  );
  deck.finish();
  k.registerFloor(0, 0, 4.9, 5.4, base);
  for (const s of [-1, 1]) {
    k.floor(s * 2.74, 0, 0.58, 2.3, 0.39, 0.22, edge);
    glow.push(boxPart(0.042, 0.046, 1.9, s * 3.024, 0.348, 0, tint));
  }
  canopy(k, idx, tint);
  k.sign(
    -2.53,
    base + 2.88,
    0,
    -Math.PI / 2,
    label,
    '东岸卡座    /    柳江夜场',
    2.67,
    0.68,
    idx % 2 ? 'rose' : 'sky'
  );
  // A deep continuous bench faces the water. Both paths around the table
  // keep the previous footprints of the five bays.
  k.wall(-0.88, 0, 1.92, 2.96, base, base + 0.32, ink, 0, 'cabana_furniture');
  solids.push(boxPart(0.24, 0.85, 2.94, -1.72, base + 0.64, 0, casing));
  glow.push(
    boxPart(0.041, 0.049, 2.79, 0.086, base + 0.203, 0, RIVER),
    boxPart(0.084, 0.052, 2.753, -1.817, base + 1.026, 0, tint)
  );
  for (let i = -1; i <= 1; i++) {
    addSeat(group, -0.247, base + 0.535, i * 0.96, Math.PI / 2, '东岸卡座', { front: true, range: 2.48 });
    details.push(
      boxPart(1.59, 0.229, 0.928, -0.788, base + 0.42, i * 0.96, 0x7891b6),
      boxPart(0.282, 0.501, 0.936, -1.451, base + 0.764, i * 0.96, i === 0 ? 0x566b9e : tint, [0, 0, 0.13])
    );
  }
  const y = base + 0.44;
  solids.push(
    cylPart(0.675, 0.63, 0.073, 12, 0.92, y - 0.0365, 0, casing),
    cylPart(0.182, 0.313, 0.39, 10, 0.92, base + 0.195, 0, edge)
  );
  glow.push(cylPart(0.669, 0.624, 0.033, 12, 0.92, y - 0.068, 0, tint));
  k.blocker(0.92, 0, 1.36, 1.36, base, y, 0, 'cabana_furniture');
  const drinks = ['sunset', 'mojito', 'bauhinia', 'champagne'];
  for (const [offset, dz] of [
    [0, -0.28],
    [2, 0.24],
  ]) {
    const drink = createCocktailGlass({ variant: drinks[(idx + offset) % 4], mats });
    drink.position.set(0.61, y, dz);
    group.add(drink);
  }
  const lamp = createBeacon({ height: 0.3, mats });
  lamp.position.set(1.29, y, 0.292);
  group.add(lamp);
  const centerpiece = isVipCenter
    ? createChampagneTower({ tiers: 3, scale: 0.72, mats })
    : createChampagneBucket({ mats });
  centerpiece.position.set(1.04, y, -0.078);
  group.add(centerpiece);
  const plan = k.finish(mats.club.metal, mats.club.metal);
  group.position.set(x, 0, z);
  group.rotation.y = yaw;
  const cos = Math.cos(yaw),
    sin = Math.sin(yaw);
  const at = (u, v) => [x + u * cos + v * sin, z - u * sin + v * cos];
  for (const [list, dest] of [
    [plan.walkableRects, rects],
    [plan.obstacleBoxes, boxes],
  ]) {
    for (const item of list) {
      const [lx, lz] = at(item.lx, item.lz);
      dest.push({ ...item, lx, lz, yaw: item.yaw + yaw });
    }
  }
  function socket(v) {
    const [u, w] = at(0.91, v);
    return [u, base + 3.23, w];
  }
  return { group, northHook: socket(-2.83), southHook: socket(2.83) };
}

// Two upholstered recliners with a folded sunshade. The table and support
// keep their authored offsets, shared by the pool's collision provider.
export function createLoungers({ width: w, depth: d, withParasol = true, accentColor, mats }) {
  const group = new THREE.Group();
  group.name = 'ShoreLoungers';
  const tint = accentColor >> 16 > 165 ? CLUB : RIVER;
  const shelf = w / 2 + 0.38;
  const panels = [
    boxPart(w - 0.14, 0.18, d - 0.15, 0, 0.09, 0, ink),
    boxPart(w, 0.15, d, 0, 0.244, 0, casing),
    cylPart(0.124, 0.23, 0.45, 10, shelf, 0.225, -0.25, casing),
    cylPart(0.301, 0.28, 0.063, 12, shelf, 0.477, -0.25, edge),
  ];
  const trim = [
    boxPart(w - 0.18, 0.035, 0.04, 0, 0.154, d / 2 - 0.072, tint),
    cylPart(0.3, 0.278, 0.036, 12, shelf, 0.446, -0.25, tint),
  ];
  for (const side of [-1, 1]) {
    const x = side * w * 0.238;
    addBed(group, x, 0.499, 0.043, 0, '双人躺椅', {
      rest: REST_RECLINE,
      range: 2.24,
      halfWidth: w * 0.229,
      halfLength: (d - 0.112) / 2,
      padOffset: 0.043,
    });
    panels.push(
      boxPart(w * 0.458, 0.193, d - 0.112, x, 0.402, 0, 0x7886a7),
      boxPart(w * 0.443, 0.197, 0.893, x, 0.669, -d * 0.28, 0x53608d, [0.51, 0, 0]),
      boxPart(w * 0.34, 0.16, 0.263, x, 0.869, -d * 0.338, accentColor, [0.51, 0, 0])
    );
    trim.push(boxPart(0.041, 0.055, d - 0.28, side * (w / 2 - 0.017), 0.303, 0, tint));
  }
  const overhead = [];
  if (withParasol) {
    const x = -w / 2 - 0.3,
      z = -d * 0.26;
    panels.push(cylPart(0.186, 0.24, 0.18, 8, x, 0.09, z, casing), boxPart(0.147, 2.39, 0.143, x, 1.266, z, ink));
    const hood = [
      [-1.48, -1.09],
      [-1.21, -1.36],
      [0.82, -1.36],
      [1.21, -0.97],
    ];
    const lip = hood.map(([u, v]) => [u, -v - 0.51]);
    overhead.push(
      strip(hood, lip, [2.52, 2.52, 2.82, 2.82], 0.127, casing),
      beam([x, 2.03, z], [x + 0.592, 2.476, z], 0.077, edge, 6)
    );
    trim.push(boxPart(0.052, 1.93, 0.042, x, 1.29, z + 0.07, tint));
    for (const line of [hood, lip]) {
      const height = [2.456, 2.456, 2.756, 2.756];
      for (let j = 1; j < line.length; j++) {
        const [u, v] = line[j - 1],
          [a, b] = line[j];
        trim.push(beam([u, height[j - 1], v], [a, height[j], b], 0.031, tint));
      }
    }
    for (let i = 0; i < 3; i++) {
      trim.push(
        beam([-0.82, 2.442, -0.91 + i * 0.51], [0.51, 2.638, -0.91 + i * 0.51], 0.024, i === 1 ? 0xb6baff : tint)
      );
    }
  }
  const baseMesh = new THREE.Mesh(mergePartsWithColors(panels, 'ShoreSeat'), mats.club.metal);
  baseMesh.userData.obstacle = true;
  baseMesh.userData.extraObstacle = true;
  baseMesh.userData.isThinBarrier = true;
  group.add(baseMesh);
  for (const [parts, mat] of [
    [trim, mats.glowVertexBasic],
    [overhead, mats.club.metal],
  ]) {
    if (!parts.length) continue;
    const mesh = new THREE.Mesh(mergePartsWithColors(parts, 'Shade'), mat);
    mesh.userData.obstacle = false; // collision-allow-passthrough: overhead shade and light inserts within the seat profile
    mesh.userData.skipAnimeOutline = true;
    group.add(mesh);
  }
  const cup = createCocktailGlass({ variant: 'sunset', mats });
  cup.position.set(shelf - 0.087, 0.509, -0.185);
  const lamp = createBeacon({ height: 0.22, mats });
  lamp.position.set(shelf + 0.091, 0.509, -0.338);
  group.add(cup, lamp);
  return group;
}
