import { REST_STOOL } from '../../../net/NetSyncFlags.js';
import { addSeat } from '../../RestSpots.js';
import { createLightRail, signalLamp } from './SignalFixtures.js';
import {
  boxPart,
  cylPart,
  createBauhiniaVineGarland,
  createBottleCluster,
  createSignBoardMesh,
} from './LuobozhouBarKit.js';
import { POOL_TABLES } from './ClubTables.js';
import { alloyGate } from './AlloyGate.js';
import { PAINT as P, beam, createTerraceKit, mix } from './TerraceKit.js';
import { arch, kitchenCounter, poolTable, riverMural, sofa, vinylWall } from './StreetFitout.js';

const Y = 0.295,
  half = Math.PI / 2;
const stucco = 0xf5dfba,
  berry = 0xaa4154,
  roofBlue = 0x346d72;

function flatRoof(kit, x, z, w, d, h, color, light) {
  const { details, glow } = kit;
  details.push(
    boxPart(w, 0.26, d, x, h, z, stucco),
    boxPart(w + 0.2, 0.112, d + 0.2, x, h - 0.12, z, P.teak),
    boxPart(w - 0.22, 0.24, d - 0.22, x, h + 0.18, z, color)
  );
  for (const dir of [-1, 1]) {
    details.push(
      boxPart(0.16, 0.32, d - 0.35, x + dir * (w / 2 - 0.1), h + 0.33, z, P.limestone),
      boxPart(w, 0.32, 0.15, x, h + 0.33, z + dir * (d / 2 - 0.1), P.limestone)
    );
    glow.push(
      boxPart(0.06, 0.065, d - 0.12, x + dir * (w / 2 - 0.03), h - 0.21, z, light),
      boxPart(w, 0.065, 0.06, x, h - 0.21, z + dir * (d / 2 - 0.03), light)
    );
  }
  // Slender channels under the sign and a small reveal below the coping.
  for (const side of [-1, 1]) {
    details.push(
      boxPart(w - 0.04, 0.076, 0.037, x, h + 0.063, z + (side * d) / 2, 0x1a2a4c),
      boxPart(0.036, 0.076, d - 0.045, x + (side * w) / 2, h + 0.063, z, 0x1a2a4c)
    );
    for (let j = 0; j < 3; j++) {
      const v = 0.13 * j;
      glow.push(
        boxPart(
          0.051,
          0.126,
          0.034,
          x + side * (w / 2 - 0.28 - v),
          h + 0.341,
          z + d / 2 - 0.018,
          light,
          [0, 0, -0.31]
        ),
        boxPart(
          0.036,
          0.126,
          0.051,
          x + side * (w / 2 - 0.017),
          h + 0.341,
          z + d / 2 - 0.28 - v,
          light,
          [0.31, 0, 0]
        )
      );
    }
  }
  for (let j = 0; j < Math.floor(d / 0.39); j++) {
    details.push(boxPart(w - 0.12, 0.09, 0.08, x, h - 0.21, z - d / 2 + 0.22 + j * 0.39, P.oak));
  }
}

function shopBlades(kit, mats) {
  // Projecting, double-sided lightboxes above the clear headroom of the lane.
  for (const [x, z, wall, y, title, palette, accent] of [
    [-1.73, -0.68, -2.67, 3.65, '黑胶', 'rose', 0xff4194],
    [2.75, -1.47, 3.85, 3.57, '嗦粉', 'orange', 0xff8156],
    [2.75, -8.92, 3.92, 3.98, '球房', 'mint', 0x52ebff],
  ]) {
    const board = createSignBoardMesh(
      {
        width: 0.84,
        height: 2.04,
        thickness: 0.18,
        signConfig: { style: 'river_' + palette, title, subtitle: '', width: 256, height: 624 },
      },
      mats
    );
    board.position.set(x, y, z);
    kit.group.add(board);
    for (const h of [-0.65, 0.69]) {
      kit.details.push(boxPart(Math.abs(wall - x), 0.112, 0.084, (x + wall) * 0.5, y + h, z, 0x596077));
    }
    kit.glow.push(boxPart(0.81, 0.027, 0.17, x, y - 1.128, z, accent));
  }
}

function buildAlley(kit, mats) {
  shopBlades(kit, mats);
  const { details, glow, floor, column, sign, group } = kit;
  floor(0.5, -2.94, 6.3, 13.2, Y - 0.012, 0.13, P.travertine);
  floor(1.94, -14.9, 2.74, 10.72, Y - 0.012, 0.14, P.travertine);
  // Course joints and colour spill are shaded into the walking surface.
  for (const x of [-2.41, 3.19]) {
    column(x, 3.35, 0.26, 4.46, 0.23, P.jade);
    column(x, 2.5, 0.26, 4.22, 0.147, P.oak);
    details.push(boxPart(0.52, 0.23, 1.52, x, 4.29, 2.97, P.teak));
    glow.push(boxPart(0.039, 0.037, 12.4, x, 0.293, -2.92, x < 0 ? 0xff489b : 0x4af2ff));
  }
  arch(kit, [-2.41, 3.35], [3.19, 3.35], 2.93, 1.41, P.oak, P.honey);
  details.push(boxPart(6.43, 0.32, 1.24, 0.39, 4.62, 3, 0x276863));
  for (const dir of [-1, 1]) {
    for (let i = 0; i < 16; i++) {
      details.push(boxPart(0.15, 0.12, 1.43, 0.39 + dir * (0.094 + i * 0.2), 4.86, 3, i % 2 ? roofBlue : P.jade));
    }
    signalLamp(kit, 0.39 + dir * 2.15, 4.39, 3.8, P.pink, 0.253, 0.31);
  }
  sign(0.39, 4.57, 3.83, 0, '夜航里', '穿街到舞池   ·   右转去水屋', 4.06, 1.33, 'rose');
  sign(0.39, 4.42, 2.28, Math.PI, '落日主吧', '沿路回码头   /   水帘洞吧 →', 3.78, 1.04);
  group.add(createBauhiniaVineGarland([-2.47, 4.75, 3.55], [3.26, 4.75, 3.55], { sag: 0.24, scale: 0.69, mats }));
  // Rigid, alternating light bars span the two facing shopfronts.
  for (const [za, zb, h] of [
    [1.8, 0.4, 4.44],
    [-2.45, -3.8, 4.33],
    [-6.6, -6, 4.28],
    [-9.7, -10.86, 4.09],
    [-14.1, -14.8, 6.32],
    [-17.24, -16.5, 7.48],
  ]) {
    const x0 = za < -9 ? -3.16 : -2.5;
    if (h > 5) {
      details.push(
        beam([x0, 4.16, za], [x0, h + 0.13, za], 0.055, P.teak),
        beam([3.92, 4.84, zb], [3.92, h + 0.13, zb], 0.055, P.teak)
      );
    }
    group.add(createLightRail([x0, h, za], [3.92, h, zb], { bays: 7, color: za < 0 ? 0xff5387 : 0x50e7fd, mats }));
    for (const u of [0.25, 0.75]) {
      signalLamp(kit, mix(x0, 3.92, u), h, mix(za, zb, u), u < 0.5 ? 0xa484ff : 0xff728c, 0.231, 0.2);
    }
  }
  for (let i = 0; i < 5; i++) {
    for (const s of [-1, 1])
      glow.push(
        beam([1.87 + s * 0.24, Y + 0.026, -10.94 - i * 2.08], [1.87, Y + 0.026, -11.19 - i * 2.08], 0.024, P.mint)
      );
  }
  // The overhead beam marks the choice between the stage and the stairs.
  alloyGate(kit, -1.26, -9.81, 0.26, 3.94, 3.37, { width: 0.223, header: 1.19, left: 0xff438a, right: 0x42e8ff });
  sign(-1.26, 3.31, -9.608, 0, '环廊南梯', '上楼看全场   ·   右侧到舞池', 3.1, 0.87, 'rose');
}

function buildRecords(kit, mats) {
  const { wall, sign, column, details, glow, floor } = kit;
  const col = 0x33596c;
  wall(-5.32, 3.598, 5.19, 0.232, Y, 4.169, col);
  riverMural(kit, -5.27, 2.58, 3.449, Math.PI, 4.3, 1.76, true);
  floor(-5.37, -1.81, 5.51, 10.97, Y, 0.18, 0x965b42, 0, 'wood_deck');
  flatRoof(kit, -5.34, -1.69, 6.01, 11.01, 4.35, roofBlue, 0xff4b9c);
  vinylWall(kit, -7.965, -0.97, Y);
  wall(-7.98, 2.62, 0.28, 2.19, Y, 4.28, col);
  wall(-7.98, -4.05, 0.28, 1.19, Y, 4.28, col);
  // A wide notch towards the bonfire sits opposite the listening booth.
  wall(-7.04, -7.03, 2.04, 0.24, Y, 4.28, col);
  wall(-3.13, -6.52, 1.12, 1.26, Y, 4.27, P.jade);
  wall(-2.66, 0.96, 0.32, 3.65, Y, 4.28, col);
  for (const z of [3.52, -1.1, -5.94]) column(-2.67, z, Y, 4.17, 0.155);
  arch(kit, [-2.67, -1.1], [-2.67, -5.94], 2.89, 1.15, P.rattan, P.pink);
  for (let k = 0; k < 14; k++) details.push(boxPart(0.063, 3.42, 0.094, -2.472, 2.12, -0.75 + k * 0.258, P.oak));
  sign(-2.32, 2.67, 0.94, half, '一面黑胶', '唱片   /   听音室', 3.18, 1.06, 'rose');
  sign(-4.85, 3.38, -7.14, Math.PI, '唱片巷', '穿过小门去篝火', 3.27, 0.88, 'rose');
  sofa(kit, -5.04, 2.78, Y, Math.PI, 3.91, berry);
  sofa(kit, -3.54, 0.57, Y, -half, 2.49, P.jade);
  // Sideboard and turntable, speakers with recessed brass drivers.
  wall(-5.12, 1.22, 1.48, 0.8, Y, 0.77, P.teak, 0, 'player_cabinet');
  details.push(
    boxPart(1.42, 0.087, 0.77, -5.12, 0.813, 1.22, P.ink),
    cylPart(0.283, 0.283, 0.03, 22, -5.33, 0.875, 1.21, 0x181520),
    cylPart(0.103, 0.103, 0.021, 12, -5.33, 0.9, 1.21, P.peach),
    beam([-4.87, 0.907, 0.96], [-5.11, 0.907, 1.32], 0.015, P.brass)
  );
  for (const x of [-4.74, -4.54]) details.push(cylPart(0.042, 0.046, 0.074, 8, x, 0.89, 1.46, P.edge));
  for (const z of [-4.15, 2.13]) {
    wall(-7.41, z, 0.71, 0.67, Y, 1.68, P.ink, 0, 'monitor');
    for (const y of [0.72, 1.33]) {
      details.push(cylPart(0.245, 0.245, 0.07, 12, -7.04, y, z, P.dark, [0, 0, half]));
      glow.push(cylPart(0.197, 0.197, 0.08, 12, -7.02, y, z, P.honey, [0, 0, half]));
      details.push(cylPart(0.173, 0.11, 0.13, 12, -6.99, y, z, 0x152328, [0, 0, half]));
    }
  }
  for (const z of [0.4, -3.2, -5.55]) signalLamp(kit, -5.28, 4.06, z, P.honey, 0.292, 0.35);
  kit.group.add(
    createBauhiniaVineGarland([-2.42, 4.2, -0.45], [-2.42, 4.2, -6.95], { sag: 0.42, scale: 0.74, mats })
  );
}

function buildDiceCourtyard(kit) {
  const { column, details, glow, wall, sign } = kit;
  // Trellis around the existing live dice furniture; three ways out.
  for (const x of [-7.68, -3.26]) {
    for (const z of [-9.82, -17.04]) column(x, z, 0.22, 4.16, 0.137);
    details.push(boxPart(0.22, 0.26, 7.68, x, 4.15, -13.43, P.teak));
    glow.push(boxPart(0.18, 0.052, 7.67, x, 4.01, -13.43, P.light));
  }
  for (let i = 0; i < 19; i++) {
    const z = -9.83 - i * 0.4;
    details.push(boxPart(4.9, 0.117, 0.21, -5.45, 4.29, z, i % 2 ? P.rattan : P.teak));
  }
  wall(-6.13, -17.03, 3.25, 0.24, 0.22, 3.46, P.jade);
  for (let j = 0; j < 7; j++) details.push(boxPart(0.25, 2.67, 0.22, -7.39 + j * 0.414, 1.88, -16.901, P.oak));
  sign(-6.17, 2.49, -16.73, 0, '听骰亭', '往西去篝火', 2.72, 0.88, 'orange');
  for (const z of [-10.5, -13.48, -16.28]) signalLamp(kit, -6.72, 4.16, z, P.honey, 0.271, 0.7);
}

function buildFoodLane(kit, mats) {
  const { wall, sign, column, details, floor, glow, group } = kit;
  floor(7.64, -2.64, 8.06, 9.63, Y, 0.18, 0xf3d3a8);
  flatRoof(kit, 7.64, -2.6, 8.47, 10.08, 3.97, berry, 0xff945b);
  wall(7.67, -7.22, 7.75, 0.31, Y, 3.99, stucco);
  wall(3.85, 0.94, 0.33, 2.53, Y, 3.97, berry);
  wall(11.45, 0.52, 0.35, 3.18, Y, 3.97, P.teak);
  // The counter is freestanding. Walk around the end to get behind the pots,
  // then take the market's second opening towards the river.
  wall(9.99, -6.06, 0.33, 2.15, Y, 3.96, berry);
  for (const z of [-6.95, -0.34]) {
    column(3.85, z, Y, 3.85, 0.176);
    column(11.45, z, Y, 3.85, 0.176);
  }
  for (const z of [-4.33, -2.89, -1.45]) signalLamp(kit, 5.16, 3.76, z, 0xff8663, 0.219, 0.51);
  arch(kit, [3.85, 0.83], [3.85, -6.94], 2.56, 1.16, P.oak, P.light);
  column(7.65, 1.97, Y, 3.9, 0.176);
  for (const x of [5.72, 9.53]) {
    arch(kit, [x - 1.92, 1.99], [x + 1.92, 1.99], 2.64, 0.99, P.teak, P.honey);
  }
  sign(7.59, 4.27, 3.24, 0, '柳江夜宵档', '炒螺    ·    凉茶    ·    酸嘢', 4.47, 1.1, 'orange');
  for (const x of [5.85, 9.33]) {
    details.push(beam([x, 3.89, 2.08], [x, 4.54, 3.22], 0.079, P.teak));
  }
  sign(3.37, 3.49, -3.25, -half, '深夜嗦粉', '江风里   /   拾味铺', 3.75, 1.13, 'orange');
  kitchenCounter(kit, 7.49, -2.65, Y);
  // Scalloped orange-and-linen awning and a row of hanging menu slips.
  for (let k = 0; k < 16; k++) {
    const x = 4.1 + k * 0.475,
      col = k % 2 ? P.limestone : 0xe77543;
    details.push(
      boxPart(0.474, 0.11, 1.21, x, 3.82, 2.59, col, [0.28, 0, 0]),
      boxPart(0.474, 0.25, 0.073, x, 3.56, 3.16, col),
      cylPart(0.231, 0.231, 0.076, 12, x, 3.45, 3.16, col, [half, 0, 0])
    );
  }
  // Corner plaques are fixed to the rear serving wall.
  for (let k = 0; k < 3; k++) {
    const x = 5.09 + k * 2.18;
    sign(
      x,
      2.36,
      -7.015,
      0,
      ['老友粉', '鸭脚煲', '炒田螺'][k],
      ['酸笋  ·  番茄', '芋头  ·  酱香', '紫苏  ·  辣椒'][k],
      1.99,
      1.05,
      'orange'
    );
  }
  for (let i = 0; i < 3; i++) {
    const h = 0.88 + i * 0.46;
    details.push(boxPart(0.37, 0.059, 3.71, 11.12, h, 0.085 - 4.8, P.oak));
    const bottles = createBottleCluster({ width: 3.42, depth: 0.19, count: 14, seed: 68 + i, mats });
    bottles.rotation.y = half;
    bottles.position.set(11.12, h + 0.034, -4.71);
    group.add(bottles);
  }
  wall(11.45, -4.94, 0.35, 4.51, Y, 3.97, P.jade);
  riverMural(kit, 11.665, 2.11, -4.98, half, 3.98, 2.55);
  for (const z of [-3, -6.99]) signalLamp(kit, 11.96, 3.87, z, P.honey, 0.193, 0.24);
  for (const z of [-3.24, -2.06, -0.78]) {
    details.push(
      cylPart(0.29, 0.276, 0.135, 12, 6.19, 1, z, P.peach),
      cylPart(0.08, 0.24, 0.67, 9, 6.19, 0.63, z, P.brass)
    );
    addSeat(kit.group, 6.19, 1.068, z, half, '夜市吧椅', { rest: REST_STOOL });
    kit.blocker(6.19, z, 0.55, 0.55, Y, 1.12, 0, 'stool');
  }
  for (const z of [-6.6, 1.32]) glow.push(boxPart(7.43, 0.053, 0.11, 7.61, 3.706, z, P.light));
}

function buildBilliards(kit) {
  const { column, details, glow, sign, wall, floor } = kit;
  floor(7.68, -13.3, 8.1, 9.33, Y, 0.15, 0xb7764d, 0, 'wood_deck');
  flatRoof(kit, 7.68, -13.24, 8.48, 9.89, 4.71, roofBlue, 0x50e2ff);
  for (const x of [3.92, 11.43]) {
    for (const z of [-8.92, -17.61]) column(x, z, Y, 4.61, 0.19, P.jade);
  }
  // Two arcade windows and a solid elbow turn the east route into a lane.
  wall(3.91, -11.15, 0.31, 4.4, Y, 4.53, stucco);
  wall(6.71, -8.94, 5.81, 0.28, Y, 4.53, P.jade);
  wall(9.38, -17.61, 4.13, 0.28, Y, 4.53, P.jade);
  wall(11.43, -15.74, 0.29, 3.8, Y, 4.53, stucco);
  for (let j = 0; j < 10; j++) {
    const z = -9.22 - j * 0.43;
    details.push(boxPart(0.1, 3.66, 0.103, 3.71, 2.35, z, j % 2 ? P.jade : P.ink));
  }
  arch(kit, [3.92, -17.61], [3.92, -13.36], 2.85, 1.37, P.oak, P.mint);
  arch(kit, [11.43, -13.85], [11.43, -8.92], 2.85, 1.37, P.oak, P.mint);
  sign(3.57, 2.9, -11.11, -half, '八号球房', '穿堂去江边', 3.75, 1.17, 'mint');
  sign(11.77, 3.98, -11.39, half, '八号球房', '← 夜市    /    舞池 →', 3.52, 1.03, 'mint');
  // Keep an unobstructed view between the pool lights, even from directly overhead.
  for (const table of POOL_TABLES) {
    poolTable(kit, table);
    for (const sign of [-1, 1]) {
      const z = table.lz + sign * 0.88;
      details.push(
        cylPart(0.02, 0.023, 0.92, 6, table.lx, 4.095, z, P.ink),
        cylPart(0.096, 0.344, 0.245, 16, table.lx, 3.533, z, 0x283857)
      );
      glow.push(cylPart(0.32, 0.33, 0.029, 16, table.lx, 3.402, z, 0xc3f9ff));
    }
  }
  sofa(kit, 6.37, -9.65, Y, Math.PI, 3.91, P.jade);
  riverMural(kit, 6.93, 2.84, -9.117, Math.PI, 4.77, 2.18, true);
  for (let j = 0; j < 10; j++) {
    const x = 8.09 + j * 0.294;
    details.push(cylPart(0.016, 0.033, 1.78, 6, x, 1.4, -17.3, j % 2 ? P.teak : P.oak));
  }
  for (const y of [0.59, 2]) details.push(boxPart(3.21, 0.078, 0.178, 9.43, y, -17.32, P.brass));
  sign(9.4, 3.22, -17.42, 0, '北门', '← 紫荆舞台', 2.74, 0.78, 'mint');
}

export function createNightStreet({ mats }) {
  const kit = createTerraceKit('NightLane', mats);
  buildAlley(kit, mats);
  buildRecords(kit, mats);
  buildDiceCourtyard(kit);
  buildFoodLane(kit, mats);
  buildBilliards(kit);
  return kit.finish(mats.club.paving, mats.club.facades);
}
