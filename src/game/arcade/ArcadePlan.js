// 地图入口、室内碰撞、服务端在场检查和存档共用。门廊贴着万象城北侧门厅的实体背墙。
const yaw = 0.0944;
const along = (u, v) => Object.freeze({
  x: 3461.1 + Math.cos(yaw) * u + Math.sin(yaw) * v,
  y: -2.12,
  z: -1040.5 - Math.sin(yaw) * u + Math.cos(yaw) * v,
});

export const ARCADE = Object.freeze({
  id: 'mixc-arcade', key: 'arcade:mixc', name: '龙城电玩城',
  street: along(-71, -43.2), door: along(-71, -37.72), wall: along(-71, -36.55),
  exit: along(-71, -39.5), yaw, x: 3390, y: 356, z: -1040,
});
export const ARCADE_MAP = Object.freeze({
  id: 'play-mixc-arcade', name: '万象城 · 龙城电玩城', shortLabel: ARCADE.name,
  ...ARCADE.street, yaw: ARCADE.yaw, isPlaySpot: true, isCraftedLandmark: true,
  playBadge: '电玩城', subLabel: '北门 · 双筐投篮、套圈、五子棋和翻翻暗棋',
  searchText: '龙城电玩城 万象城 北门 游玩 游戏 投篮 篮球 街机 套圈 套大鹅 对弈 下棋 五子棋 暗棋 棋桌 arcade',
});
export const HALL_KINDS = Object.freeze({
  hoops: '双筐投篮', rings: '套圈工坊', gomoku: '五子棋', darkchess: '翻翻暗棋',
});

export const world = (x, z, dy = 0) => ({ x: ARCADE.x + x, y: ARCADE.y + dy, z: ARCADE.z + z });
export const HOOP = Object.freeze({ spacing: 0.88, y: 2.48, z: -0.84, boardY: 2.75, boardZ: -1.24, radius: 0.246 });
function stations(kind, tag, xs, zs, w, d, front) {
  return zs.flatMap((lz, row) => xs.map((lx, i) => {
    const n = String(row * xs.length + i + 1).padStart(2, '0');
    const code = tag + n;
    return Object.freeze({
      ...world(lx, lz), lx, lz, code, id:'mixc_' + code, kind, yaw: 0, w, d, front,
      name: HALL_KINDS[kind] + ' · ' + code, shortName: HALL_KINDS[kind],
      line: Object.freeze(world(lx, lz + front)), isBoard: tag === 'C' || tag === 'D',
    });
  }));
}

export const HOOPS = Object.freeze(stations('hoops', 'A', [-6, -12, -18], [8, -4], 4.74, 3.7, 3.3));
export const RINGS = Object.freeze(stations('rings', 'B', [6, 12, 18], [8, -4], 4.7, 4.04, 3.3));
export const TABLES = Object.freeze([
  ...stations('gomoku', 'C', [-5.5, -13.5], [-13.2, -19.5], 1.56, 1.56, 1.68),
  ...stations('darkchess', 'D', [5.5, 13.5], [-13.2, -19.5], 1.68, 1.36, 1.68),
]);
export const MACHINES = Object.freeze([...HOOPS, ...RINGS, ...TABLES]);
export const stationById = id => MACHINES.find(s => s.id === id);

export function inArcade(p) {
  return !!p && Math.abs(p.y - ARCADE.y) < 1.8 && Math.abs(p.x - ARCADE.x) < 23.5 && Math.abs(p.z - ARCADE.z) < 24.5;
}

export function atStation(s, p, tolerance = 0) {
  if (!s || !inArcade(p)) return false;
  const dx = p.x - s.x, dz = p.z - s.z;
  return s.isBoard ? Math.hypot(dx, dz) <= 2.55 + tolerance :
    dz > s.d / 2 - 0.12 && Math.abs(dx) <= 2.32 + tolerance && dz <= 5.05 + tolerance;
}

export function nearestStation(pos, facing) {
  let best = null, rank = Infinity;
  for (const s of MACHINES) {
    if (!atStation(s, pos)) continue;
    const dx = s.x - pos.x, dz = s.z - pos.z;
    const distance = Math.hypot(dx, dz);
    const dot = Number.isFinite(facing) ? (dx * Math.sin(facing) + dz * Math.cos(facing)) / distance : 1;
    if (dot < -0.08) continue;
    const score = distance - 0.8 * dot;
    if (score < rank) { best = s; rank = score; }
  }
  return best;
}

export function arcadeStreetSave(s) {
  return inArcade(s) ? { ...s, ...ARCADE.street, yaw: ARCADE.yaw, mode: 'foot', vehicleId: null, veh: null } : s;
}

// 机壳、立柱和座椅的俯视边界由陈设与碰撞共用。留出中央通道和左右两条横过道。
export const PIERS = Object.freeze([-21, -15, -9, -3, 3, 9, 15, 21]);
export const BOOTHS = Object.freeze([-17.5, -12, -6.5, 6.5, 12, 17.5]);
export function arcadeBounds() {
  const obstacles = [];
  function block(tag, x, z, w, d) {
    const { x: cx, z: cz } = world(x, z);
    obstacles.push({ tag, minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2 });
  }
  for (const s of MACHINES) {
    block(s.id, s.lx, s.lz, s.w, s.d);
    if (s.isBoard) for (const side of [-1, 1]) block('seat', s.lx + 1.28 * side, s.lz, 0.67, 0.77);
  }
  for (const side of [-1,1]) {
    for (const z of PIERS) block('pier', side * 22.5, z, 0.86, 0.93);
    for (const z of [-18, -12, -6, 0, 6, 12, 18]) block('bench', 22.34 * side, z, 1.12, 3.8);
    block('divider', 13 * side, -8.55, 19.7, 0.54);
    block('portal', 3.1 * side, -8.55, 0.76, 1.04);
    block('foyer', 4.32 * side, 22.82, 1.8, 1.68);
  }
  for (const x of BOOTHS) block('showcase', x, 23.08, 4.2, 1.28);
  return {
    minX: ARCADE.x - 22.58, maxX: ARCADE.x + 22.58, minZ: ARCADE.z - 23.24, maxZ: ARCADE.z + 23.28,
    minY: ARCADE.y, maxY: ARCADE.y + 8.4, relaxedHands: true, obstacles,
  };
}
