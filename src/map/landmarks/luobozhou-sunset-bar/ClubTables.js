import { ISLAND_FRAME } from './IslandFrame.js';

// Shared pure data: server table IDs and the physical seats belong to the
// same floor. Coordinates are local to ISLAND_FRAME, in metres.
const dice = (n, name, zoneLabel, lx, ly, lz, yaw = 0) =>
  Object.freeze({ id: 'dice_table_' + n, name, zoneLabel, lx, ly, lz, yaw });

export const DICE_TABLE_SPECS = Object.freeze([
  dice(1, '东翼水廊', '主吧东侧', 18.2, 0.62, 24, -Math.PI / 2),
  dice(2, '听骰亭', '八号球房对面', -5.45, 0.26, -13.5, -Math.PI / 4),
  dice(3, '泳池中庭', '无边泳池中央水堤', 0, 1.84, 66.6),
  dice(4, '东岸舞池', '东岸卡座旁', 15.8, 0.26, -31, Math.PI / 2),
  dice(5, '天台西席', '主吧二层', -3.45, 4.22, 19.25),
  dice(6, '天台东席', '主吧二层', 3.45, 4.22, 19.25),
  dice(7, '临江夜场', '泳池东岸', 21, 0.26, 38),
  dice(8, '西岸夜市', '夜市西口', -15.5, 0.26, 5.3),
]);

// Dimensions refer to the inner rubber edges, not the outer rail or the OBB.
export const POOL_CLOTH = 0.91;
export const POOL_X = 0.75;
export const POOL_Z = 1.425;
export const POOL_R = 0.039;
export const POOL_POCKETS = Object.freeze(
  [-1, 1].flatMap((s) =>
    [-1, 0, 1].map((t) => Object.freeze({ x: s * (POOL_X - 0.014), z: t * (POOL_Z - 0.015), r: t ? 0.098 : 0.094 }))
  )
);

function billiards(n, name, lx) {
  const ly = 0.295,
    lz = -13.52;
  return Object.freeze({
    id: 'pool_' + n,
    name,
    lx,
    ly,
    lz,
    ...ISLAND_FRAME.localToWorld(lx, ly, lz),
    yaw: ISLAND_FRAME.ISLAND_YAW,
  });
}
export const POOL_TABLES = Object.freeze([
  billiards(1, '八号球房 · 一桌', 5.91),
  billiards(2, '八号球房 · 二桌', 9.49),
]);

export function poolRailDistance(t, p) {
  const c = Math.cos(t.yaw), s = Math.sin(t.yaw);
  if (Math.abs(t.y - p.y) > 1.05) return Infinity;
  const x = (p.x - t.x) * c - (p.z - t.z) * s,
    z = (p.x - t.x) * s + (p.z - t.z) * c;
  return Math.hypot(Math.max(0, Math.abs(x) - 0.92), Math.max(0, Math.abs(z) - 1.585));
}

export const DICE_SEAT_RADIUS = 1.24;
export const DICE_SEAT_HEIGHT = 0.66;
export const diceAngle = (seat) => Math.PI / 4 - (seat * Math.PI) / 2;
