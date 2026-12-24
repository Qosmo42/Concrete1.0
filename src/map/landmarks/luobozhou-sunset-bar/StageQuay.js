import { boxPart, cylPart } from './LuobozhouBarKit.js';
import { ISLAND_FRAME } from './IslandFrame.js';
import { PAINT as P, beam, createTerraceKit, strip } from './TerraceKit.js';
import { alloyGate } from './AlloyGate.js';
import { CLUB, RIVER, createGalleryRail } from './GalleryRail.js';
import { createClubDeck } from './ClubDeck.js';
import { sofa } from './StreetFitout.js';

const h = ISLAND_FRAME.ZONES.westDjStage.deckY;
const turn = Math.PI / 2;
const x0 = -33.15,
  z0 = -36,
  width = 6.3,
  run = 9.6;
const landing = 0.26,
  count = 9,
  step = 0.4,
  rise = (h - landing) / count;
const casing = 0x18243a,
  trim = 0x718ba8,
  steel = 0x334661,
  violet = 0x9576ff;

function flightCase(kit, x, z, w, d, height, y = h) {
  const { wall, details, glow } = kit;
  wall(x, z, w, d, y + 0.085, y + height, casing, 0, 'flight_case');
  for (const dir of [-1, 1]) {
    for (const side of [-1, 1]) {
      const a = x + (dir * w) / 2,
        b = z + (side * d) / 2;
      details.push(
        boxPart(0.054, height - 0.06, 0.054, a, y + height / 2 + 0.047, b, trim),
        cylPart(0.075, 0.075, 0.057, 8, a - dir * 0.106, y + 0.075, b - side * 0.11, casing, [turn, 0, 0])
      );
    }
    for (const v of [0.11, height * 0.76, height - 0.016]) {
      details.push(
        boxPart(w, 0.042, 0.038, x, y + v, z + (dir * d) / 2, trim),
        boxPart(0.038, 0.042, d, x + (dir * w) / 2, y + v, z, trim)
      );
    }
    const edge = x + (dir * w) / 2,
      mid = y + height * 0.46;
    details.push(
      boxPart(0.029, 0.183, 0.34, edge, mid, z, steel),
      boxPart(0.034, 0.049, 0.226, edge + dir * 0.026, mid, z, trim),
      boxPart(0.113, 0.152, 0.052, x, y + height * 0.74, z + (dir * d) / 2, trim)
    );
    for (let k = 0; k < 3; k++)
      glow.push(
        boxPart(
          0.042,
          0.106,
          0.016,
          x - 0.31 * w + k * 0.082,
          mid,
          z + dir * (d / 2 + 0.005),
          k === 0 ? CLUB : RIVER,
          [0, 0, -0.34]
        )
      );
    glow.push(boxPart(0.022, 0.044, 0.26, edge + dir * 0.004, y + height * 0.87, z, RIVER));
  }
}

function platform(kit, mats) {
  const deck = createClubDeck(kit, mats.club.quay, 'BackstageQuay_Alloy');
  const skin = createGalleryRail(kit, mats.club.guard);
  const guard = { skin, light: RIVER };
  const outer = x0 - width / 2,
    inner = x0 + width / 2;
  // Leave the magenta guide open at each entrance. Use the same panel run
  // on both flights, with the cold edge always facing the river.
  const rows = [-run, -7.7, -7.31, -4.85, -4.46, 4.46, 4.85, 7.31, 7.7, run].map((d) => [
    [outer, z0 + d],
    [inner, z0 + d],
    6 + d / 2.4,
    1,
    Math.abs(Math.abs(d) - 6.08) < 1.3 ? 0 : 1,
  ]);
  deck.run(rows, h, 0.34, steel);
  kit.registerFloor(x0, z0, width, 2 * run, h);
  kit.rail([-36.23, z0 - run], [-36.23, z0 + run], h, h, guard);
  for (const dir of [-1, 1]) {
    const rim = z0 + dir * run,
      end = rim + dir * step * count;
    kit.ramp([x0, rim], [x0, end], h, landing, width, 'stone_terrace');
    kit.rail([-36.23, rim], [-36.23, end], h, landing, guard);
    // The flat island provider stops at x=-31.5. Both stairs need a real
    // landing there, with space to turn inland before the river guard.
    const edge = end + dir * 1.6;
    deck.run(
      [
        [[outer, end], [inner, end], 0, 1, 1],
        [[outer, edge], [inner, edge], -2 / 3, 1, 0],
      ],
      landing,
      0.24,
      steel
    );
    kit.registerFloor(x0, (end + edge) / 2, width, 1.6, landing);
    kit.rail([-36.23, end], [-36.23, edge], landing, landing, guard);
    kit.rail([-36.23, edge], [-31.55, edge], landing, landing, guard);
    for (const x of [-35.87, -33.13]) {
      kit.details.push(cylPart(0.175, 0.21, 4.21, 8, x, -1.925, edge - dir * 0.34, steel));
    }
    const flight = deck.flight(skin, -dir);
    for (let i = 0; i < count; i++) {
      flight.tread([x0, end], [x0, rim], i, count, landing + (i + 0.5) * rise, width, 0.215);
    }
    const z = z0 + dir * 9.19;
    alloyGate(kit, -33.425, z, h, 4.72, 4.49, { header: 1.17 });
    kit.sign(
      -33.425,
      4.09,
      z + dir * 0.202,
      dir > 0 ? 0 : Math.PI,
      '沿江后台',
      dir < 0 ? '侧门上台    /    直行到南岸' : '侧门上台    /    直行到北岸',
      3.57,
      0.86,
      'sky'
    );
    kit.sign(
      -33.425,
      4.09,
      z - dir * 0.202,
      dir > 0 ? Math.PI : 0,
      dir > 0 ? '南岸出口' : '北岸出口',
      dir > 0 ? '环廊看台   /   西翼跳台' : '环廊西梯   /   舞台后巷',
      3.57,
      0.86,
      'mint'
    );
  }
  // Structural members sit just inside the slab, including under the two
  // shallow stair runs. Use the lowest tread touched by the full beam depth.
  for (let i = 0; i < 8; i++) {
    const distance = (i - 3.5) * 3.4,
      z = z0 + distance;
    const down = Math.max(0, Math.ceil((Math.abs(distance) + 0.13 - run) / step));
    const crown = down ? h - (down - 0.5) * rise - 0.18 : h - 0.31;
    for (const x of [-35.87, -33.13, -30.45]) {
      kit.details.push(cylPart(0.175, 0.21, crown + 4, 8, x, crown / 2 - 2.08, z, steel));
    }
    kit.details.push(boxPart(6.05, 0.19, 0.26, x0, crown - 0.095, z, steel));
  }
  deck.finish();
  skin.finish();
}

function lounge(kit) {
  const { details, glow, blocker, column, sign } = kit;
  // Folded aluminium hood. Recessed transverse diffusers repeat the cut
  // corners of the entry frames, with a continuous reveal above the bench.
  for (const x of [-29.59, -32.22]) {
    for (const z of [-40.31, -31.69]) column(x, z, h, 4.17, 0.127, P.steel);
    details.push(boxPart(0.21, 0.21, 8.87, x, 4.19, z0, steel));
  }
  const near = [
    [-32.12, -40.61],
    [-32.67, -40.06],
    [-32.67, -31.94],
    [-32.12, -31.39],
  ];
  const back = near.map(([, z]) => [-29.285, z]);
  details.push(strip(near, back, 4.47, 0.25, casing));
  for (let i = 1; i < near.length; i++) {
    const [x, z] = near[i - 1],
      [u, v] = near[i];
    glow.push(beam([x, 4.34, z], [u, 4.34, v], 0.052, i === 2 ? violet : RIVER, 8));
  }
  for (let k = -3; k <= 3; k++) {
    const z = z0 + 1.045 * k;
    details.push(boxPart(2.68, 0.204, 0.242, -30.89, 4.15, z, steel));
    glow.push(boxPart(2.12, 0.044, 0.121, -30.91, 4.037, z, k === 0 ? 0xcbebff : k % 2 ? RIVER : violet));
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 9; i++) {
      const dz = side * (1.98 + i * 0.221),
        height = 0.38 + 1.34 * Math.sin(i * 0.87 + 0.21) ** 2;
      details.push(boxPart(0.11, 2.86, 0.159, -29.33, 2.6, z0 + dz, steel));
      glow.push(boxPart(0.03, height, 0.067, -29.392, 2.74, z0 + dz, i < 3 ? CLUB : i < 6 ? violet : RIVER));
    }
    glow.push(boxPart(0.06, 0.062, 3.42, -29.45, 1.952, z0 + side * 1.736, side > 0 ? CLUB : RIVER));
  }
  sofa(kit, -29.96, z0, h, -turn, 3.81, 0x6551af);
  sign(-29.43, 2.96, z0, -turn, '候场室', '星光码头   ·   紫荆舞台', 3.64, 1.11, 'sky');
  flightCase(kit, -30.22, -39.41, 1.23, 1.42, 1.06);
  flightCase(kit, -30.22, -39.41, 1.15, 1.38, 0.69, h + 1.01);
  flightCase(kit, -32.16, -33.1, 1.05, 1.48, 0.97);
  flightCase(kit, -35.56, -38.05, 1.1, 2.12, 0.98);
  for (const z of [-36.93, -35.07]) {
    const x = -34.89;
    details.push(
      cylPart(0.108, 0.238, 0.75, 8, x, h + 0.375, z, steel),
      cylPart(0.406, 0.332, 0.074, 12, x, h + 0.769, z, trim),
      cylPart(0.398, 0.414, 0.048, 12, x, h + 0.832, z, casing)
    );
    glow.push(cylPart(0.416, 0.403, 0.026, 12, x, h + 0.806, z, z < z0 ? RIVER : CLUB));
    blocker(x, z, 0.76, 0.76, h, h + 0.86, 0, 'table');
  }
}

export function createStageQuay({ mats }) {
  const kit = createTerraceKit('BackstageQuay', mats);
  platform(kit, mats);
  // The original side doors are open from the stage and from the river walk.
  kit.wall(-28.73, z0, 1.11, 9.33, h, 5.87, casing, 0, 'stage_back');
  for (const side of [-1, 1]) {
    const z = z0 + side * 6.08;
    alloyGate(kit, -29.71, z, h, 4.34, 2.772, { yaw: turn, width: 0.31, left: CLUB, right: CLUB, header: 0.98 });
    for (const dir of [-1, 1]) {
      kit.sign(
        -29.71 + dir * 0.202,
        3.79,
        z,
        dir * turn,
        dir === -1 ? '上台口' : '沿江后台',
        side > 0 ? '南门   /   S' : '北门   /   N',
        2.47,
        0.68,
        dir === -1 ? 'rose' : 'sky'
      );
    }
    flightCase(kit, -30.22, z0 + side * 8.19, 1.02, 1.43, 1.04);
  }
  lounge(kit);
  return kit.finish(mats.toonVertexSolid, mats.club.metal);
}
