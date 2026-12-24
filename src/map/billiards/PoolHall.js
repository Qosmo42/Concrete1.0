import * as THREE from 'three';
import { addBench, dropRestSpots } from '../RestSpots.js';
import { riverMural } from '../landmarks/luobozhou-sunset-bar/StreetFitout.js';
import { beam } from '../landmarks/luobozhou-sunset-bar/TerraceKit.js';
import { CLUB_Y } from './PoolPlan.js';
import { box, cyl, ink, brass, walnut, cream, colors, finish, mesh, prototypeFor, join } from './PoolKit.js';
import { installPrints, floorArt, signArt } from './HallPrints.js';
import { relief } from './ClubDesigns.js';
import { placeCabinets, cabinetShapes } from './BilliardTable.js';

const bays = [-12.2, -6.1, 0, 6.1, 12.2];
function seatsAndFixtures(h, visit) {
  for (const s of [-1, 1]) {
    for (const z of bays) visit('sofa', s * 12.12, z, 1.06, 3.52, s);
    for (const z of [-15.25, -9.15, -3.05, 3.05, 9.15, 15.25]) visit('cues', s * 12.617, z, 0.55, 2.265, s);
    for (const z of [-18, ...bays.map((y) => y - 2.006), 17.94]) visit('pier', s * 12.56, z, 0.676, 0.505, s);
    visit('counter', s * 3.5, 17.287, 3.12, 0.917, s);
  }
}

export function clubBounds(h) {
  const obstacles = [];
  function block(tag, x, z, w, d) {
    obstacles.push({
      tag,
      minX: h.bx + x - w / 2,
      maxX: h.bx + x + w / 2,
      minZ: h.bz + z - d / 2,
      maxZ: h.bz + z + d / 2,
    });
  }
  seatsAndFixtures(h, block);
  for (const t of h.tables) block(t.id, t.lx, t.lz, 1.84, 3.17);
  block('backwall', 0, -18.224, 25.8, 0.494);
  block('entrance', 0, 18.244, 25.8, 0.468);
  return {
    relaxedHands: true,
    minX: h.bx - 12.442,
    maxX: h.bx + 12.442,
    minZ: h.bz - 18.09,
    maxZ: h.bz + 18.09,
    minY: CLUB_Y,
    maxY: CLUB_Y + 5.8,
    obstacles,
  };
}

// The bottom of the lamps remains above the highest point of the shot camera.
function pendants(h, group) {
  const { main, light } = colors(h);
  const [frame, panels] = prototypeFor('pool:lamps:' + h.style, () => {
    const a = [],
      b = [];
    a.push(
      box(1.11, 0.137, 2.303, 0, 3.224, 0, main),
      box(1.175, 0.044, 2.377, 0, 3.136, 0, brass),
      box(0.943, 0.132, 2.181, 0, 3.358, 0, ink)
    );
    b.push(box(1.037, 0.048, 2.228, 0, 3.111, 0, 0xfff4cf));
    for (const s of [-1, 1]) {
      a.push(
        box(0.775, 0.467, 0.103, 0, 3.302, s * 1.15, brass),
        box(0.077, 0.428, 0.728, s * 0.55, 3.284, 0, brass),
        box(0.076, 0.061, 2.306, s * 0.551, 3.314, 0, ink)
      );
      b.push(box(0.018, 0.025, 2.31, s * 0.572, 3.22, 0, light));
      for (const t of [-1, 1]) {
        a.push(
          cyl(0.023, 0.023, 2.33, 5, s * 0.335, 4.57, t * 0.84, ink),
          cyl(0.085, 0.052, 0.151, 8, s * 0.335, 3.477, t * 0.84, brass)
        );
      }
    }
    return [join(a, 'LampFixture'), join(b, 'LampDiffuser')];
  });
  mesh(group, frame, finish('inside'), 'BilliardLights', false, h.tables);
  mesh(group, panels, finish('lamps'), 'BilliardDiffusers', false, h.tables);
}

function makeHall(h) {
  const { main, light } = colors(h);
  const detail = [],
    glow = [],
    frame = [];
  // Enclosed room shell with a recessed coffered ceiling, cornice and skirting.
  detail.push(box(26.4, 0.17, 37.44, 0, 5.88, 0, ink), box(26.4, 0.18, 37.44, 0, -0.103, 0, ink));
  for (const s of [-1, 1]) {
    frame.push(
      box(0.27, 5.89, 37.38, 13.08 * s, 2.916, 0, 0x293b46),
      box(26.3, 5.89, 0.26, 0, 2.916, s * 18.595, 0x24343b)
    );
    detail.push(
      box(0.169, 1.241, 36.97, 12.864 * s, 0.645, 0, walnut),
      box(0.232, 0.099, 36.96, 12.816 * s, 1.298, 0, brass),
      box(0.462, 0.298, 36.98, 12.707 * s, 5.173, 0, main),
      box(25.91, 0.114, 0.248, 0, 1.09, 18.341 * s, walnut)
    );
    for (const x of [1.73, 5.65, 10.673]) {
      detail.push(box(0.271, 0.412, 36.91, s * x, 5.572, 0, main), box(0.154, 0.084, 36.92, s * x, 5.318, 0, walnut));
      glow.push(box(0.062, 0.037, 36.88, s * x, 5.255, 0, light));
    }
    glow.push(box(0.12, 0.071, 36.928, 12.541 * s, 4.983, 0, cream));
  }
  for (const z of [-15.25, -9.15, -3.05, 3.05, 9.15, 15.25]) {
    detail.push(box(25.67, 0.253, 0.358, 0, 5.232, z, ink), box(25.62, 0.059, 0.274, 0, 5.082, z, walnut));
    for (const s of [-1, 1]) {
      detail.push(beam([s * 10.85, 5.152, z], [s * 12.652, 3.551, z], 0.082, brass, 8));
      glow.push(box(2.91, 0.035, 0.133, s * 5.53, 5.04, z, cream));
    }
  }
  for (const z of bays) {
    for (let i = -4; i <= 4; i++) detail.push(box(0.097, 0.125, 5.833, i * 0.328, 5.727, z, walnut));
    for (const s of [-1, 1]) relief(h, s, z, detail, glow);
  }
  for (const s of [-1, 1]) {
    // City reliefs, a brass-edged backlit wordmark and the exit portal.
    riverMural({ details: detail, glow }, s * 8.421, 2.97, -18.291, 7.28, 3.725, s < 0);
    detail.push(
      box(0.273, 4.523, 0.28, s * 4.532, 2.276, -18.213, walnut),
      box(1.338, 2.947, 0.238, s * 0.69, 1.475, 18.218, main),
      box(1.154, 2.476, 0.134, s * 0.697, 1.415, 18.154, ink),
      box(0.127, 3.644, 0.311, s * 1.417, 1.812, 18.218, walnut),
      cyl(0.043, 0.043, 0.964, 8, s * 0.204, 1.354, 18.02, brass),
      box(2.85, 1.324, 0.222, s * 3.5, 1.805, 18.234, brass)
    );
    for (const y of [0.946, 1.764]) detail.push(box(0.087, 0.073, 0.12, s * 0.204, y, 18.051, brass));
    for (let i = 0; i < 30; i++) detail.push(box(0.109, 4.306, 0.127, s * (0.11 + i * 0.145), 2.836, -18.327, walnut));
    glow.push(box(0.043, 2.831, 0.089, s * 1.407, 1.423, 18.048, light));
    for (let i = 0; i < 18; i++) {
      const x = s * (5.39 + i * 0.402);
      detail.push(box(0.145, 4.12, 0.167, x, 2.213, 18.329, i % 3 ? walnut : main));
    }
    riverMural({ details: detail, glow }, s * 8.838, 2.75, 18.213, Math.PI, 6.543, 2.84, s > 0);
  }
  detail.push(
    box(8.712, 1.927, 0.187, 0, 3.21, -18.156, brass),
    box(2.708, 0.657, 0.258, 0, 3.21, 18.224, brass),
    box(1.858, 0.465, 0.136, 0, 2.207, 18.14, brass)
  );

  seatsAndFixtures(h, (kind, x, z, w, d, s) => {
    if (kind === 'pier') {
      frame.push(box(w, 5.241, d, x, 2.62, z, main));
      detail.push(box(0.048, 4.168, 0.193, x - s * 0.352, 2.796, z, walnut));
      glow.push(box(0.018, 3.979, 0.055, x - s * 0.381, 2.796, z, cream));
    } else if (kind === 'sofa') {
      frame.push(box(0.965, 0.261, d, x, 0.208, z, ink), box(0.237, 0.716, d, x + s * 0.386, 0.7, z, walnut));
      for (const t of [-1, 1]) frame.push(box(w, 0.407, 0.153, x, 0.534, z + t * 1.68, main));
      for (let j = -1; j <= 1; j++) {
        const v = z + j * 1.063;
        detail.push(
          box(0.815, 0.216, 1.042, x - s * 0.118, 0.419, v, 0x965038),
          box(0.297, 0.625, 1.022, x + s * 0.201, 0.787, v, 0xaf623f, [0, 0, -s * 0.127])
        );
        for (const k of [-1, 0, 1]) {
          detail.push(cyl(0.028, 0.028, 0.058, 8, x + s * 0.053, 0.82, v + k * 0.284, brass, [0, 0, Math.PI / 2]));
        }
      }
      glow.push(box(0.024, 0.026, d - 0.12, x - s * 0.482, 0.183, z, light));
    } else if (kind === 'cues') {
      frame.push(box(w, 0.457, d, x, 0.259, z, walnut), box(0.139, 2.11, d, x + s * 0.175, 1.277, z, main));
      for (const y of [0.57, 1.827]) detail.push(box(0.394, 0.076, d, x, y, z, brass));
      for (let i = -4; i <= 4; i++) {
        const u = x - 0.105 * s;
        detail.push(
          cyl(0.016, 0.036, 1.57, 6, u, 1.31, z + i * 0.231, 0xeab071),
          cyl(0.037, 0.04, 0.47, 6, u, 0.833, z + i * 0.231, i % 2 ? ink : walnut)
        );
      }
      glow.push(box(0.334, 0.037, d, x, 2.265, z, cream));
    } else if (kind === 'counter') {
      frame.push(box(w - 0.08, 0.902, d - 0.112, x, 0.461, z, main), box(w, 0.131, d, x, 0.978, z, walnut));
      for (let j = -10; j <= 10; j++) detail.push(box(0.046, 0.718, 0.061, x + 0.142 * j, 0.468, z - 0.416, brass));
      glow.push(box(w - 0.11, 0.038, 0.037, x, 0.865, z - 0.427, light));
      // Physical rack triangles and a small stack of chalk.
      for (const k of [-1, 1]) {
        const u = x + k * 0.77;
        detail.push(box(0.516, 0.074, 0.047, u, 1.084, z + 0.21, brass));
        for (const q of [-1, 1])
          detail.push(box(0.047, 0.074, 0.517, u + q * 0.128, 1.085, z, brass, [0, q * 0.536, 0]));
      }
      for (let k = 0; k < 4; k++) detail.push(box(0.082, 0.078, 0.082, x + k * 0.097 - 0.142, 1.084, z, 0x388fa4));
    }
  });
  return [join(frame, 'ClubWallsAndSeats'), join(detail, 'ClubJoinery'), join(glow, 'ClubCove')];
}

// Prepare the expensive room-specific meshes and maps in separate frames
// on approach. There is only one live interior, even on a five-club tour.
export function prepareHall(h) {
  const assets = { h };
  const work = [
    () => {
      assets.floor = floorArt(h);
    },
    () => {
      assets.walls = makeHall(h);
    },
    () => {
      assets.signs = signArt(h);
    },
    cabinetShapes,
  ];
  return {
    h,
    step() {
      if (work.length) work.shift()();
      return work.length > 0;
    },
    enter(parent) {
      for (const task of work) task();
      work.length = 0;
      return makeHallInterior(h, parent, assets);
    },
    dispose() {
      for (const geo of assets.walls || []) geo.dispose();
      for (const mat of [assets.floor, assets.signs]) {
        mat?.map?.dispose();
        mat?.dispose();
      }
    },
  };
}

function makeHallInterior(h, parent, assets) {
  const group = new THREE.Group();
  group.name = 'PoolHall_' + h.slug;
  group.position.set(h.bx, CLUB_Y, h.bz);
  const [solid, details, lit] = assets.walls;
  mesh(group, solid, finish('inside'), 'PoolFurniture', true);
  mesh(group, details, finish('inside'), 'CarvedTimber');
  mesh(group, lit, finish('lamps'), 'ClubCoveLights');
  installPrints(group, h, assets.signs);
  const floor = mesh(
    group,
    prototypeFor('club:deck', () => new THREE.PlaneGeometry(26, 37).rotateX(-Math.PI / 2)),
    assets.floor,
    'BilliardHallFloor'
  );
  floor.userData.walkable = true;
  placeCabinets(group, h);
  pendants(h, group);
  seatsAndFixtures(h, (kind, x, z, w, d, s) => {
    if (kind === 'sofa')
      addBench(group, x - s * 0.222, 0.528, z, (-s * Math.PI) / 2, d - 0.41, '球房沙发', {
        front: true,
        range: 2.15,
        zone: h.id,
        count: 3,
      });
  });
  parent.add(group);
  group.updateWorldMatrix(true, true);
  return {
    group,
    dispose() {
      dropRestSpots(group);
      group.traverse((m) => {
        if (m.isInstancedMesh) m.dispose();
      });
      group.removeFromParent();
    },
  };
}
