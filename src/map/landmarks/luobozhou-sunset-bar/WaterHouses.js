import { addSeat, addBench } from '../../RestSpots.js';
import { createBeacon, signalLamp } from './SignalFixtures.js';
import {
  boxPart,
  cylPart,
  lathePart,
  torusPart,
  octaPart,
  createBauhiniaVineGarland,
  createCocktailGlass,
  createChampagneBucket,
} from './LuobozhouBarKit.js';
import { createGalleryRail, CLUB, RIVER } from './GalleryRail.js';
import { createClubDeck } from './ClubDeck.js';
import { alloyGate } from './AlloyGate.js';
import { PAINT as P, beam, createTerraceKit } from './TerraceKit.js';
import { sofa, riverMural } from './StreetFitout.js';

const half = Math.PI / 2;
const roofH = 3.44;
const tints = ['rose', 'sky', 'rose', 'mint', 'sky', 'sky'];
export function hasRoofDeck(no) {
  return no === '03' || no === '06';
}

function roundTable(k, x, y, z, r, height) {
  k.solids.push(
    cylPart(r * 0.33, r * 0.57, height - 0.04, 10, x, y + height * 0.5, z, P.travertine),
    cylPart(r, r * 0.98, 0.084, 16, x, y + height - 0.042, z, P.edge)
  );
  k.details.push(torusPart(r - 0.026, 0.017, 5, 16, x, y + height + 0.005, z, 0x708bae, [half, 0, 0]));
  k.blocker(x, z, r * 1.86, r * 1.86, y, y + height, 0, 'table');
}
function flowerRoom(k, mats) {
  sofa(k, 0, -2.47, 0, 0, 4.92, 0xff83ab);
  sofa(k, -1.64, 2.18, 0, Math.PI, 1.64, P.peach);
  sofa(k, 1.28, 2.18, 0, Math.PI, 1.64, P.celadon);
  roundTable(k, 0.04, 0, -1.34, 0.58, 0.48);
  const lamp = createBeacon({ height: 0.28, mats });
  lamp.position.set(0.22, 0.49, -1.32);
  k.group.add(lamp);
  for (const side of [-1, 1]) {
    k.group.add(
      createBauhiniaVineGarland([-3.31, 3.04, side * 2.91], [3.31, 3.04, side * 2.91], {
        sag: 0.39,
        clusterCount: 10,
        scale: 1.12,
        mats,
      })
    );
    for (let j = 0; j < 3; j++)
      signalLamp(k, -2.23 + j * 2.23, 3.05, side * 2.76, j % 2 ? 0xa18aff : P.pink, 0.145, 0.43 + j * 0.083);
    const x = side * 2.6;
    k.wall(x, 1.46, 0.52, 0.53, 0.01, 0.67, P.travertine, 0, 'urn');
    for (let j = 0; j < 7; j++) {
      const ax = x + Math.cos(j * 1.81) * 0.38,
        az = 1.46 + Math.sin(j * 1.81) * 0.33,
        ay = 1.08 + 0.27 * Math.sin(j * 2.8);
      k.details.push(
        beam([x, 0.54, 1.46], [ax, ay, az], 0.025, P.jade),
        octaPart(0.18, ax, ay, az, j % 2 ? P.pink : 0xffb0cd, [1.25, 0.8, 1])
      );
    }
  }
}
function teaHouse(k, mats) {
  k.wall(-0.38, 1.97, 4.35, 1.04, 0, 0.73, 0x273650, 0, 'tea_table');
  k.details.push(
    boxPart(4.57, 0.12, 1.18, -0.38, 0.78, 1.97, 0x476489),
    boxPart(3.23, 0.031, 0.6, -0.42, 0.85, 1.97, P.jade)
  );
  for (let i = 0; i < 5; i++) {
    const x = -1.78 + i * 0.67;
    k.details.push(
      cylPart(0.104, 0.061, 0.127, 12, x, 0.928, 1.82, P.edge),
      cylPart(0.089, 0.092, 0.014, 12, x, 0.993, 1.82, 0xa65115),
      cylPart(0.143, 0.143, 0.02, 12, x, 0.875, 1.82, 0xb19dff)
    );
  }
  for (const x of [-2.12, 1.42]) {
    const lamp = createBeacon({ height: 0.45, mats });
    lamp.position.set(x, 0.84, 2.02);
    k.group.add(lamp);
  }
  k.details.push(
    lathePart(
      [
        [0.11, 0],
        [0.22, 0.1],
        [0.183, 0.27],
        [0.11, 0.31],
        [0.04, 0.32],
      ],
      14,
      -0.62,
      0.89,
      2.04,
      0x914533
    ),
    beam([-0.46, 1.01, 2.04], [-0.28, 1.19, 2.04], 0.051, 0xa24c36),
    torusPart(0.145, 0.026, 5, 14, -0.64, 1.2, 2.04, 0x273650)
  );
  k.wall(-0.2, -2.96, 4.7, 0.14, 0, 2.82, P.ink, 0, 'tea_screen');
  riverMural(k, -0.2, 1.62, -2.86, 0, 4.38, 1.96);
  for (const x of [-1.52, -0.23, 1.06]) {
    k.solids.push(cylPart(0.372, 0.4, 0.33, 12, x, 0.165, -1.93, P.celadon));
    addSeat(k.group, x, 0.33, -1.93, 0, '茶室软墩');
    k.blocker(x, -1.93, 0.72, 0.72, 0, 0.37, 0, 'pouf');
  }
}
function jazzRoom(k) {
  sofa(k, 0.4, 2.51, 0, Math.PI, 4.26, P.jade);
  // A free-standing upright piano and stool, offset from the cross aisle.
  k.wall(-0.35, -2.46, 2.65, 0.74, 0, 1.71, P.ink, 0, 'upright_piano');
  k.wall(-0.35, -1.98, 2.62, 0.39, 0.69, 0.89, P.dark, 0, 'key_shelf');
  for (let j = 0; j < 32; j++) {
    const x = -1.48 + j * 0.074;
    k.details.push(boxPart(0.07, 0.056, 0.306, x, 0.913, -1.98, P.edge));
    if (j % 7 !== 2 && j % 7 !== 6 && j < 31)
      k.details.push(boxPart(0.034, 0.041, 0.18, x + 0.037, 0.963, -2.025, 0x192632));
  }
  k.wall(-0.35, -1.36, 1.38, 0.384, 0, 0.52, 0x273650, 0, 'bench');
  addBench(k.group, -0.35, 0.52, -1.36, Math.PI, 1.38, '琴凳');
  k.glow.push(boxPart(2.69, 0.029, 0.73, -0.35, 1.63, -2.45, 0xb19dff));
  for (const x of [-2.39, 1.7]) {
    k.wall(x, -2.28, 0.48, 0.59, 0, 1.5, P.dark, 0, 'amp');
    for (const y of [0.42, 1.1]) k.glow.push(cylPart(0.185, 0.185, 0.048, 12, x, y, -1.97, 0xb19dff, [half, 0, 0]));
    signalLamp(k, x, 3.11, -1.91, 0xb19dff, 0.18, 0.51);
  }
}
function pottery(k) {
  k.wall(0, 2.68, 4.64, 0.34, 0, 2.87, 0x273650, 0, 'china_hutch');
  for (let j = 0; j < 3; j++) {
    const h = 0.54 + 0.72 * j;
    k.details.push(boxPart(4.79, 0.08, 0.54, 0, h, 2.41, 0x6b82a7));
    k.glow.push(boxPart(4.67, 0.027, 0.036, 0, h - 0.02, 2.14, 0xb19dff));
    for (let i = 0; i < 7; i++) {
      const r = 0.154 + 0.062 * Math.sin(i * 5 + j);
      const col = [P.celadon, P.edge, P.peach, 0x14639f][(i + j) % 4];
      k.details.push(
        lathePart(
          [
            [r * 0.67, 0],
            [r, 0.19],
            [r * 0.71, 0.31],
            [r * 0.41, 0.34],
            [r * 0.49, 0.42],
            [r * 0.38, 0.42],
            [r * 0.33, 0.34],
          ],
          12,
          -1.95 + i * 0.65,
          h + 0.04,
          2.36,
          col
        )
      );
    }
  }
  for (const x of [-1.6, 1.23]) {
    roundTable(k, x, 0, -1.78, 0.77, 0.72);
    k.details.push(
      cylPart(0.488, 0.46, 0.077, 12, x, 0.774, -1.78, 0x273650),
      cylPart(0.388, 0.39, 0.056, 12, x, 0.824, -1.78, P.travertine),
      lathePart(
        [
          [0.166, 0],
          [0.24, 0.16],
          [0.167, 0.31],
          [0.156, 0.42],
          [0.136, 0.42],
          [0.114, 0.34],
        ],
        14,
        x,
        0.85,
        -1.78,
        0xbc724c
      )
    );
    signalLamp(k, x, 3, -1.78, 0xb19dff, 0.221, 0.35);
  }
}

// A stair is built onto the outside of the house. Its lower landing overlaps
// the original private branch, its upper one is flush with a solid roof slab.
function roofDeck(k, mats, stars, skin) {
  const { details, glow, rail, stairs, sign, column, blocker } = k;
  const side = stars ? -1 : 1,
    light = stars ? RIVER : CLUB;
  const z = 4.88 * side;
  const tint = stars ? 'sky' : 'rose';
  const theme = stars ? '观星台' : '落日天台';
  const deck = createClubDeck(k, mats.club.deck, k.group.name + '_Alloy');
  function slab(xa, xb, outer, inner, h, v0, v1, rows) {
    const section = (x, v, c = 1) => [[x, outer], [x, inner], v, c, 1];
    deck.run(rows ? rows.map((p) => section(...p)) : [section(xa, v0), section(xb, v1)], h, 0.24, 0x354966);
    k.registerFloor((xa + xb) / 2, (outer + inner) / 2, xb - xa, Math.abs(outer - inner), h);
  }
  slab(-4.13, 4.13, 3.65 * side, -3.65 * side, roofH, 0, 2, [
    [-4.13, 0],
    [1.73, 1.42],
    [1.99, 1.48, 0],
    [4.13, 2, 0],
  ]);
  slab(-6.52, -4.1, 5.98 * side, -1.14 * side, 0.018, -2 / 3, 0);
  slab(1.99, 4.13, 6.11 * side, 3.65 * side, roofH, 19 / 6, 23 / 6);
  stairs([-4.1, z], [1.99, z], 0.018, roofH, 2.36, deck.flight(skin, side));
  deck.finish();
  for (const [a, b] of [
    [
      [-4.05, 3.58 * side],
      [2, 3.58 * side],
    ],
    [
      [2, 6.03 * side],
      [4.06, 6.03 * side],
    ],
    [
      [4.06, 6.03 * side],
      [4.06, -3.58 * side],
    ],
    [
      [4.06, -3.58 * side],
      [-4.05, -3.58 * side],
    ],
    [
      [-4.05, -3.58 * side],
      [-4.05, 3.58 * side],
    ],
  ])
    rail(a, b, roofH, roofH, { skin, light });
  rail([-6.45, 1.32 * side], [-6.45, 5.92 * side], 0.018, 0.018, { skin, light });
  rail([-6.45, 5.92 * side], [-4.1, 5.92 * side], 0.018, 0.018, { skin, light });
  for (const x of [-6.12, -4.59, 2.21, 3.72]) {
    const a = x < 0 ? 0 : roofH - 0.24;
    details.push(cylPart(0.157, 0.18, 4 + a, 8, x, (a - 4) / 2, side * 5.65, P.dark));
  }
  alloyGate(k, -5.285, 3.45 * side, 0.018, 3.24, 2.11, {
    width: 0.218,
    header: 0.899,
    left: light,
    right: 0x9386ff,
  });
  sign(-5.285, 2.77, side * 3.248, -(1 - side) * half + Math.PI, theme, '沿楼梯上楼', 1.96, 0.658, tint);
  // A split open frame leaves the whole view above the telescopes clear.
  // The coral west wing has a wider louvre over its banquette.
  const high = roofH + 2.92;
  for (const x of [-3.71, 3.71]) {
    for (const v of [-2.92, 2.92]) column(x, v, roofH, high, 0.112, P.steel);
    details.push(boxPart(0.216, 0.186, 6.09, x, high, 0, 0x344867));
    glow.push(boxPart(0.082, 0.054, 5.2, x, high - 0.1, 0, light));
  }
  for (const v of [-2.92, 2.92]) {
    details.push(boxPart(7.69, 0.23, 0.196, 0, high, v, 0x455b76));
    for (const s of [-1, 1]) {
      glow.push(boxPart(6.96, 0.061, 0.036, 0, high + 0.01, v + s * 0.103, light));
      const a = [s * 3.71, high - 0.67, v],
        b = [s * 3.04, high, v];
      details.push(beam(a, b, 0.118, 0x566f94, 8));
      glow.push(beam([a[0], a[1] - 0.09, v], [b[0] - 0.09 * s, b[1], v], 0.032, 0xa179ff, 8));
    }
  }
  if (!stars) {
    for (let i = 0; i < 4; i++) {
      const v = -2.58 + 0.314 * i;
      details.push(boxPart(7.4, 0.146, 0.24, 0, high, v, 0x284268));
      if (i % 2) glow.push(boxPart(5.9, 0.044, 0.069, 0, high - 0.074, v, i === 1 ? light : 0x987aff));
    }
  }
  if (stars) {
    for (const x of [-1.62, 1.78]) {
      const z = 0.91;
      for (let j = 0; j < 3; j++) {
        const a = (j * 2 * Math.PI) / 3;
        details.push(
          beam([x + 0.59 * Math.cos(a), roofH, z + 0.59 * Math.sin(a)], [x, roofH + 1.3, z], 0.047, 0x708bae)
        );
      }
      details.push(beam([x - 0.72, roofH + 1.21, z + 0.32], [x + 0.66, roofH + 1.87, z - 0.3], 0.148, P.ink, 12));
      glow.push(beam([x + 0.66, roofH + 1.87, z - 0.3], [x + 0.69, roofH + 1.89, z - 0.32], 0.136, P.mint, 12));
      blocker(x, z, 1.43, 1.01, roofH, roofH + 1.95, 0, 'telescope');
    }
    sofa(k, 0.31, 2.72, roofH, Math.PI, 3.19, P.celadon);
    sofa(k, -0.48, 2.15, 0, Math.PI, 3.2, P.celadon);
    for (let j = 0; j < 7; j++)
      signalLamp(k, -2.3 + j * 0.72, 3.17, -2.31, j % 2 ? 0xb19dff : 0x91caff, 0.2, 0.28 + (j % 3) * 0.197);
  } else {
    sofa(k, 0.49, -2.45, roofH, 0, 4.2, P.peach);
    sofa(k, -3.03, -0.06, roofH, half, 3.54, P.peach);
    sofa(k, -0.81, 2.34, 0, Math.PI, 3.25, P.peach);
    roundTable(k, 0.29, roofH, -0.79, 0.85, 0.5);
    const bucket = createChampagneBucket({ mats });
    bucket.position.set(0.47, roofH + 0.503, -0.93);
    k.group.add(bucket);
    for (const side of [-1, 1]) {
      const drink = createCocktailGlass({ variant: side > 0 ? 'sunset' : 'bauhinia', mats });
      drink.position.set(side * 0.43 + 0.28, roofH + 0.503, -0.54);
      k.group.add(drink);
    }
  }
}

// Compose in villa coordinates once, then convert every collider and height
// into the island frame, including the two roof stairs on rotated foundations.
export function fitWaterHouse({
  spec,
  vGroup,
  mats,
  toIsland,
  deckY,
  walkableRects,
  walkableRamps,
  obstacleBoxes,
}) {
  const n = Number(spec.no),
    { theme: title, name: subtitle } = spec;
  const tint = tints[n - 1];
  const k = createTerraceKit('WaterHouse' + spec.no, mats, tint);
  const skin = createGalleryRail(k, mats.club.guard);
  if (n === 1) flowerRoom(k, mats);
  if (n === 2) teaHouse(k, mats);
  if (n === 4) jazzRoom(k);
  if (n === 5) pottery(k);
  if (hasRoofDeck(spec.no)) roofDeck(k, mats, n === 6, skin);
  const hint =
    n === 3 ? '右转上楼  ·  直行到江边' : n === 6 ? '左转上楼  ·  直行到江边' : subtitle + '  ·  穿屋到江边';
  k.sign(-3.51, 2.685, 0, -half, title, hint, 2.84, 0.73);
  // Mount the rear nameplate on the outer column, away from the river view.
  k.sign(3.56, 1.98, -2.64, half, title, '穿屋回主栈道', 1.38, 0.52);
  for (const v of [-1.04, 1.04]) k.details.push(boxPart(0.047, 0.25, 0.06, -3.44, 3.04, v, 0x708bae));
  for (const s of [-1, 1]) {
    k.details.push(boxPart(0.137, 0.102, 6.28, 3.35 * s, 3.07, 0, 0x273650));
    k.rail([4.08, s * 1.68], [6.22, s * 1.68], -0.034, -0.034, { skin, light: s > 0 ? CLUB : RIVER });
    k.glow.push(boxPart(7.51, 0.017, 0.05, 0.12, 0.034, s * 0.85, s > 0 ? CLUB : RIVER));
  }
  skin.finish();
  const room = k.finish(mats.club.metal, mats.club.metal);
  vGroup.add(room.group);
  function place(q) {
    const result = { ...q, ...toIsland(q.lx, q.lz), yaw: q.yaw + spec.yaw };
    for (const key of ['y', 'yMin', 'yMax', 'yStart', 'yEnd'])
      if (Number.isFinite(q[key])) result[key] = q[key] + deckY;
    return result;
  }
  walkableRects.push(...room.walkableRects.map(place));
  walkableRamps.push(...room.walkableRamps.map(place));
  obstacleBoxes.push(...room.obstacleBoxes.map(place));
}
