// All dimensions in ISLAND_FRAME (metres). The terrain, swimmers, club actors and
// floor provider share these cuts. No island meshes are imported by the terrain.
import { ISLAND_FRAME } from './IslandFrame.js';
import { clipPolygonToRect } from '../../MapBounds.js';

// Composed once in island space so the light field and the five entrances
// cannot drift apart. The 6 m passage centred at z=-12 stays open.
export const EAST_BAYS = Object.freeze(
  [
    { x: 23, z: 4, yaw: -0.06, label: '紫荆湾 01', tint: 0xdb6dc7 },
    { x: 23.5, z: -23, yaw: 0, label: '珊瑚湾 02', tint: 0xef5480, isVipCenter: true },
    { x: 23.5, z: -38.5, yaw: 0.04, label: '日落湾 03', tint: 0xfa7762 },
    { x: 22.8, z: -53.5, yaw: 0.08, label: '微风湾 04', tint: 0x49d8d0 },
    { x: 21.5, z: -67.5, yaw: 0.14, label: '星海湾 05', tint: 0x8f9dff },
  ].map(Object.freeze)
);

export const BOWL = Object.freeze({
  x: 0.5,
  z: -36,
  radius: 11.2,
  inner: 8,
  depth: 1.6,
  floor: -1.34,
  steps: 8,
  // Put the rig just inside the gallery instead of through its luminous lane.
  mast: 8.2,
});
export const GALLERY = Object.freeze({
  height: ISLAND_FRAME.ZONES.mainBar.f2Y,
  inner: 11.8,
  outer: 15.8,
  west: -22.6,
  width: 3.6,
});
export const LAGOON = Object.freeze({
  left: -28.6,
  right: -13.65,
  end: 44.05,
  front: 35.45,
  throatL: -19.1,
  throatR: -13.65,
  cave: 26.85,
  water: -0.02,
  bed: -3.32,
  lip: 0.26,
  archStart: 31.05,
  archEnd: 33.75,
});

export function bowlHeight(radius) {
  const t = Math.min(1, Math.max(0, (radius - BOWL.inner) / (BOWL.radius - BOWL.inner)));
  return BOWL.floor + BOWL.depth * t;
}

export const JUMP = Object.freeze({ x: GALLERY.west, base: 33.5, end: 36.18, width: 3 });
export const FLUME = Object.freeze({
  cx: -12.55,
  cz: 38,
  radius: 3.1,
  end: -17.85,
  width: 2.38,
  drop: 3.12,
});
export const SLIDE_BEND = Math.PI * 0.5 * FLUME.radius;
export const SLIDE_LENGTH = SLIDE_BEND + FLUME.cx - FLUME.end;
export const flumeHeight = (d) =>
  GALLERY.height - FLUME.drop * (0.5 - 0.5 * Math.cos((Math.PI * d) / SLIDE_LENGTH));

// Centreline, tangent and lateral offset are shared by the swept shell and the
// current. A swimmer can pass under the suspended tube without snapping up.
export function flumeAt(d, offset = 0) {
  const a = Math.min(SLIDE_BEND, d) / FLUME.radius;
  const r = FLUME.radius + offset;
  return [FLUME.cx + Math.cos(a) * r - Math.max(0, d - SLIDE_BEND), FLUME.cz + Math.sin(a) * r];
}

export function flumeSample(x, z) {
  if (x < FLUME.end || x > -8 || z < FLUME.cz || z > 42.5) return null;
  const dx = x - FLUME.cx,
    dz = z - FLUME.cz;
  const lateral = (dx > 0 ? Math.hypot(dx, dz) : dz) - FLUME.radius;
  if (Math.abs(lateral) > FLUME.width / 2) return null;
  const angle = dx > 0 ? Math.atan2(dz, dx) : Math.PI / 2;
  const d = dx > 0 ? angle * FLUME.radius : SLIDE_BEND - dx;
  const speed = 3.3 + 5.4 * Math.sin((d / SLIDE_LENGTH) * Math.PI * 0.5);
  const cs = Math.cos(angle),
    sn = Math.sin(angle);
  return { height: flumeHeight(d), vx: -speed * sn - 5 * lateral * cs, vz: speed * cs - 5 * lateral * sn };
}

export function inLagoon(x, z) {
  return (
    z >= LAGOON.cave &&
    z <= LAGOON.end &&
    x >= LAGOON.left &&
    x <= LAGOON.right &&
    (z >= LAGOON.front || x >= LAGOON.throatL)
  );
}

export function lagoonFloor(x, z) {
  if (z < LAGOON.cave + 3.45) return LAGOON.lip - (z - LAGOON.cave) * 0.605;
  if (x < LAGOON.left + 3.6 && z > 37.6 && z < 41.65) return LAGOON.lip - (x - LAGOON.left) * 0.59;
  return LAGOON.bed;
}

export function lagoonSwimAt(x, z) {
  if (!inLagoon(x, z)) return null;
  const floorLy = lagoonFloor(x, z);
  const onSwimStairs = floorLy > LAGOON.bed;
  const dy = Math.max(LAGOON.archStart - z, z - LAGOON.archEnd, 0);
  const autoDive = x < LAGOON.throatL ? 0 : Math.min(1, Math.max(0, (2.28 - dy) / 1.66));
  const nearEdge =
    !autoDive &&
    !onSwimStairs &&
    (x < LAGOON.left + 1.1 || x > LAGOON.right - 1.1 || (x < LAGOON.throatL && z < LAGOON.front + 1.1));
  return {
    inPool: true,
    basinId: 'tide_pool',
    waterLy: LAGOON.water,
    deckLy: LAGOON.lip,
    floorLy,
    onSwimStairs,
    nearEdge,
    canDive: true,
    autoDive,
  };
}

export function lagoonOutline() {
  const { left, right, end, front, throatL, cave } = LAGOON;
  return [
    [left, front],
    [throatL, front],
    [throatL, cave],
    [right, cave],
    [right, end],
    [left, end],
  ];
}

// The coarse city height mesh runs underneath the finer sand. Trim just the
// covered foundations so neither layer remains visible above the lower floors.
const footings = [
  [BOWL.x - BOWL.radius, BOWL.x + BOWL.radius, BOWL.z - BOWL.radius, BOWL.z + BOWL.radius],
  [LAGOON.left, LAGOON.right, LAGOON.cave, LAGOON.end],
].map(([x0, x1, z0, z1]) => {
  const corners = [
    [x0, z0],
    [x1, z0],
    [x1, z1],
    [x0, z1],
  ].map(([x, z]) => ISLAND_FRAME.localToWorld(x, 0, z));
  const minX = Math.min(...corners.map((p) => p.x)),
    maxX = Math.max(...corners.map((p) => p.x));
  const minZ = Math.min(...corners.map((p) => p.z)),
    maxZ = Math.max(...corners.map((p) => p.z));
  // Disjoint strips cover the complement of the cut in the island frame.
  const sides = [
    { minX: -Infinity, maxX: x0, minZ: -Infinity, maxZ: Infinity },
    { minX: x1, maxX: Infinity, minZ: -Infinity, maxZ: Infinity },
    { minX: x0, maxX: x1, minZ: -Infinity, maxZ: z0 },
    { minX: x0, maxX: x1, minZ: z1, maxZ: Infinity },
  ];
  return { minX, maxX, minZ, maxZ, sides };
});

export function emitOutsideClubFoundations(ax, az, bx, bz, cx, cz, emit) {
  const minX = Math.min(ax, bx, cx),
    maxX = Math.max(ax, bx, cx);
  const minZ = Math.min(az, bz, cz),
    maxZ = Math.max(az, bz, cz);
  let fragments;
  for (const cut of footings) {
    if (minX >= cut.maxX || maxX <= cut.minX || minZ >= cut.maxZ || maxZ <= cut.minZ) continue;
    if (!fragments) {
      fragments = [
        [
          [ax, az],
          [bx, bz],
          [cx, cz],
        ].map(([x, z]) => {
          const point = ISLAND_FRAME.worldToLocal(x, 0, z);
          return [point.lx, point.lz];
        }),
      ];
    }
    const next = [];
    for (const tri of fragments) {
      for (const side of cut.sides) {
        const piece = clipPolygonToRect(tri, side);
        if (piece.length >= 3) next.push(piece);
      }
    }
    fragments = next;
  }
  if (!fragments) return emit(ax, az, bx, bz, cx, cz);
  for (const poly of fragments) {
    const points = poly.map(([x, z]) => ISLAND_FRAME.localToWorld(x, 0, z));
    const a = points[0];
    for (let j = 2; j < points.length; j++) {
      const b = points[j - 1],
        c = points[j];
      emit(a.x, a.z, b.x, b.z, c.x, c.z);
    }
  }
}
