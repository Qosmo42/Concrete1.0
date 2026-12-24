import { PASS_PRICE } from '../../game/TableRules.js';
import * as THREE from 'three';
import { buildVenueMicroPlazaSurround } from '../CityVenueMasterPlan.js';
import { crest } from './ClubDesigns.js';
import { fromWall } from './PoolPlan.js';
import {
  box,
  cyl,
  ring,
  ink,
  walnut,
  brass,
  cream,
  colors,
  prototypeFor,
  finish,
  mesh,
  join,
  surface,
  letter,
  disc,
  prints,
} from './PoolKit.js';

function sign(h) {
  const { dark, title, tint } = colors(h);
  return surface(1024, 512, (c) => {
    c.fillStyle = dark;
    c.fillRect(0, 0, 1024, 512);
    const gold = '#f1bf7d',
      ivory = '#fff2cd';
    // Enamel fascia with a hand-drawn river-and-hills monogram.
    c.fillStyle = tint;
    for (let i = 0; i < 6; i++) {
      c.fillRect(28, 48 + i * 12, 132 - 10 * i, 3);
      c.fillRect(995 - 132 + 10 * i, 48 + i * 12, 132 - 10 * i, 3);
    }
    for (const y of [10, 162]) {
      c.fillStyle = gold;
      c.fillRect(24, y, 976, 3);
    }
    letter(c, h.name.split('').join(' '), 512, 77, 101, ivory, 660);
    letter(c, title + '     /     B I L L I A R D S', 512, 137, 24, tint, 620);
    c.fillStyle = '#10252c';
    c.fillRect(0, 184, 1024, 328);
    letter(c, '台 球 俱 乐 部', 330, 226, 42, ivory, 540);
    letter(c, '进店观战免费    ·    20 张球桌', 330, 283, 34, tint, 560);
    letter(c, `五店通票     ${PASS_PRICE} 柳币  /  小时`, 330, 338, 34, gold, 570);
    c.fillStyle = dark;
    c.fillRect(0, 386, 650, 126);
    letter(c, h.road + '   /   台球室', 325, 447, 58, ivory, 610);
    disc(c, 855, 346, 162, '#f6c778');
    disc(c, 855, 346, 149, '#101923');
    disc(c, 855, 346, 108, ivory);
    letter(c, '8', 855, 357, 193, '#101923', 178);
  });
}

function entrance(h) {
  const { main, light } = colors(h);
  const frame = [],
    lit = [],
    glass = [],
    shell = [],
    decal = prints(1024, 512);
  const depth = 1.1;
  shell.push(box(7.04, 3.27, 0.17, 0, 1.61, 0.17, ink), box(7.36, 0.32, 1.33, 0, 0.145, 0.72, main));
  frame.push(
    box(7.4, 0.135, 1.39, 0, 0.077, 0.71, ink),
    box(7.43, 1.27, 1.57, 0, 3.86, 0.92, main),
    box(7.57, 0.112, 1.61, 0, 4.54, 0.94, ink),
    box(7.6, 0.067, 1.64, 0, 4.621, 0.945, brass),
    box(7.62, 0.135, 1.95, 0, 3.19, 1.12, ink),
    box(7.68, 0.06, 1.98, 0, 3.279, 1.12, brass),
    box(6.69, 1.095, 0.13, 0, 3.909, 1.74, ink)
  );
  lit.push(box(7.58, 0.038, 0.052, 0, 3.14, 2.09, light));
  decal.panel(0, 1, 1024, 175, 0, 3.91, 1.809, 6.58, 1.025);
  for (let i = -17; i <= 17; i++) frame.push(box(0.111, 0.052, 0.77, i * 0.21, 3.108, 1.662, walnut));
  for (let i = -2; i <= 2; i++) {
    frame.push(cyl(0.118, 0.12, 0.065, 12, i * 1.58, 3.078, 1.78, ink));
    lit.push(cyl(0.09, 0.09, 0.014, 12, i * 1.58, 3.039, 1.78, cream));
  }

  for (const s of [-1, 1]) {
    const x = s * 2.31;
    shell.push(
      box(0.345, 3.19, 1.47, s * 3.554, 1.55, 0.799, main),
      box(0.132, 3.12, 1.25, s * 1.244, 1.56, 0.71, ink),
      box(2.16, 0.69, 1.22, x, 0.396, 0.746, main)
    );
    frame.push(
      box(0.38, 0.48, 1.52, s * 3.55, 0.29, 0.8, ink),
      box(0.379, 0.078, 1.55, s * 3.55, 0.59, 0.8, brass),
      box(0.376, 0.114, 1.55, s * 3.55, 2.975, 0.8, brass),
      box(2.216, 0.074, 1.302, x, 0.785, 0.747, walnut),
      box(2.133, 0.068, 0.107, x, 2.675, 1.337, main),
      box(0.05, 2.32, 0.094, x, 1.94, 1.315, main)
    );
    for (let i = -1; i <= 1; i++) {
      frame.push(box(0.034, 2.256, 0.074, s * 3.55 + i * 0.087, 1.773, 1.544, walnut));
      frame.push(box(0.063, 0.494, 0.043, x + i * 0.886, 0.447, 1.377, brass));
    }
    lit.push(box(0.025, 2.06, 0.036, s * 3.55, 1.776, 1.587, light));
    // Behind the glazing: a cue rack and three suspended brass shades.
    glass.push(box(2.11, 2.265, 0.03, x, 1.945, 1.286, 0xffffff));
    for (let j = 0; j < 9; j++) {
      const u = x + (j - 4) * 0.197;
      frame.push(
        cyl(0.019, 0.04, 1.627, 6, u, 1.65, 0.679, j % 2 ? 0xd29a55 : cream),
        cyl(0.043, 0.041, 0.522, 6, u, 1.12, 0.679, j % 3 ? main : walnut)
      );
    }
    for (const y of [0.966, 1.895]) frame.push(box(1.982, 0.079, 0.21, x, y, 0.695, walnut));
    for (const j of [-1, 0, 1]) {
      const u = x + j * 0.575;
      frame.push(cyl(0.013, 0.013, 0.63, 6, u, 2.817, 0.947, brass), cyl(0.074, 0.23, 0.22, 12, u, 2.538, 0.947, main));
      lit.push(cyl(0.224, 0.212, 0.043, 12, u, 2.415, 0.947, cream));
    }
    // Recessed double doors with brass push bars, pivots and a transom.
    shell.push(box(1.181, 2.996, 0.111, s * 0.59, 1.621, depth, 0x162d31));
    frame.push(
      box(0.09, 2.943, 0.118, s * 0.057, 1.615, 1.211, main),
      box(1.185, 0.18, 0.124, s * 0.59, 0.25, 1.217, walnut),
      box(1.185, 0.179, 0.124, s * 0.59, 2.675, 1.217, main),
      box(1.18, 0.042, 0.114, s * 0.59, 0.812, 1.221, brass),
      cyl(0.027, 0.027, 0.76, 10, s * 0.198, 1.288, 1.42, brass)
    );
    glass.push(box(1.107, 2.247, 0.027, s * 0.624, 1.465, 1.182, 0xffffff));
    for (const y of [0.982, 1.601])
      frame.push(cyl(0.029, 0.029, 0.19, 8, s * 0.198, y, 1.341, brass, [Math.PI / 2, 0, 0]));
    for (const y of [0.651, 2.32]) frame.push(cyl(0.035, 0.035, 0.223, 8, s * 1.16, y, 1.291, brass));
  }
  frame.push(box(1.91, 0.568, 0.103, 0, 2.103, 1.276, brass), box(2.264, 0.375, 0.104, 0, 2.913, 1.283, brass));
  decal.panel(6, 185, 649, 193, 0, 2.103, 1.331, 1.873, 0.522);
  decal.panel(3, 390, 644, 120, 0, 2.913, 1.339, 2.209, 0.342);
  // Projecting black-eight sign readable from both directions of the road.
  const sx = -3.416,
    sy = 3.422,
    sz = 2.53;
  frame.push(
    box(0.118, 0.106, 1.315, sx, 4.183, 2.309, ink),
    cyl(0.568, 0.568, 0.19, 32, sx, sy, sz, ink, [0, 0, Math.PI / 2]),
    ring(0.571, 0.039, 6, 36, sx, sy, sz, brass, [0, Math.PI / 2, 0])
  );
  for (const s of [-1, 1]) {
    frame.push(box(0.045, 0.383, 0.046, sx, 3.989, sz + s * 0.228, brass));
    decal.panel(741, 232, 228, 228, sx + s * 0.104, sy, sz, 0.74, 0.74, (s * Math.PI) / 2);
  }
  crest(h, frame, lit);
  return [
    join(shell, 'PoolDoor'),
    join(frame, 'PoolCornice'),
    join(lit, 'PoolDownlights'),
    join(glass, 'PoolGlazing'),
    decal.build(),
  ];
}

export function makePoolFront(h, { engine, collision, obstacleGrid }) {
  const root = new THREE.Group();
  root.name = 'ClubFront_' + h.slug;
  root.position.set(h.bx, h.y, h.bz);
  root.rotation.y = h.wallYaw;
  const forecourt = buildVenueMicroPlazaSurround({
    width: 9.6,
    depth: 4.4,
    includeBackScreen: false,
    materialLib: engine.materials,
  });
  forecourt.group.position.z = 3.4;
  root.add(forecourt.group);
  const [shell, details, lamps, glass, enamel] = prototypeFor('face:' + h.style, () => entrance(h));
  mesh(root, shell, finish('outside'), 'PoolDoorAndPiers', true);
  mesh(root, details, finish('outside'), 'PoolEntranceTrim');
  mesh(root, lamps, finish('lamps'), 'PoolFasciaLights');
  mesh(root, glass, finish('glass'), 'PoolGlass');
  mesh(
    root,
    enamel,
    prototypeFor('sign:' + h.id, () => sign(h)),
    'PoolLetters'
  );
  engine.scene.add(root);
  root.updateMatrixWorld(true);
  obstacleGrid.addDynamicSource(h.id, root);
  collision.registerWalkableLayer(forecourt.walkableMesh, 'landmark');
  const blocks = [
    ...forecourt.obstacleBoxes.map((p) => ({ ...p, lz: p.lz + 3.4 })),
    { lx: 0, lz: 0.727, halfW: 3.38, halfL: 0.652, height: 4.62 },
    ...[-1, 1].map((s) => ({ lx: 3.554 * s, lz: 0.798, halfW: 0.18, halfL: 0.752, height: 3.26 })),
  ];
  blocks.forEach(({ lx, lz, halfW, halfL, height }, i) => {
    const { x, z } = fromWall(h, lx, lz);
    collision.setDynamicOBB(h.id + ':' + i, {
      cx: x,
      cz: z,
      yaw: h.wallYaw,
      halfW,
      halfL,
      yMin: h.y - 0.1,
      yMax: h.y + height,
      tag: h.id,
    });
  });
  return { root, forecourt };
}
