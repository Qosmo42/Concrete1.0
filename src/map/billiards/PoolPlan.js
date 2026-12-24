// No renderer or database dependencies. These coordinates also define presence,
// permitted table IDs and the safe street return point in saved games.
export const CLUB_Y = 330;

export function fromWall(h, u, v) {
  const s = Math.sin(h.wallYaw),
    c = Math.cos(h.wallYaw);
  return { x: h.bx + u * c + v * s, y: h.y, z: h.bz - u * s + v * c };
}

function club(slug, name, road, district, bx, bz, y, wallYaw, style) {
  const id = 'pool_' + slug;
  const site = { id, key: 'pool:' + slug, name, road, district, bx, bz, y, wallYaw, style, slug };
  const street = fromWall(site, 0, 6.4);
  const tables = Array.from({ length: 20 }, (_, i) => {
    const n = String(i + 1).padStart(2, '0');
    const lx = [-8.2, -3.1, 3.1, 8.2][i % 4],
      lz = (2 - Math.floor(i / 4)) * 6.1;
    return Object.freeze({
      id: id + '_' + n,
      hall: id,
      n,
      name: name + ' · ' + n + ' 号桌',
      lx,
      lz,
      x: bx + lx,
      y: CLUB_Y,
      z: bz + lz,
      yaw: 0,
    });
  });
  return Object.freeze({
    ...site,
    ...street,
    yaw: wallYaw + Math.PI,
    shortLabel: name,
    zoneId: 'billiard_clubs',
    door: fromWall(site, 0, 1.13),
    exit: fromWall(site, 0, 3.1),
    teleportPos: street,
    teleportYaw: wallYaw + Math.PI,
    tables: Object.freeze(tables),
  });
}

export const POOL_HALLS = Object.freeze([
  club('qingyun', '青云球社', '中山中路', '青云片区', -656.3982, 210.4366, -2.2, 3.1092, 'arcade'),
  club('nanfeng', '南风球社', '鱼峰路', '谷埠片区', -666.55, 1158.4, -0.44971, -1.8715, 'fan'),
  club('baizhou', '白昼台球', '德润路', '文昌片区', 2988.4, -849.95, -2.2, 1.5708, 'steel'),
  club('beichen', '北辰台球', '三中路', '城北片区', -115.5, -1484.65, -2.17978, -1.4659, 'deco'),
  club('xidi', '西堤球社', '西堤路', '西堤片区', -1699.6498, 313.3421, -2.2, 2.1277, 'wave'),
]);
export const clubByKey = (key) => (key ? POOL_HALLS.find((h) => h.key === key) : null);
export function insideClub(h, p, margin = 0.6) {
  return (
    !!h &&
    !!p &&
    Math.abs(p.y - CLUB_Y) < 1.2 &&
    Math.abs(p.x - h.bx) <= 13 + margin &&
    Math.abs(p.z - h.bz) <= 18.5 + margin
  );
}

// An upstairs club is a live zone, never a new free-flight spawn location.
// Persist the public street door, keeping the in-room network pose intact.
export function clubStreetSave(state) {
  if (!state || !(Math.abs(Number(state.y) - CLUB_Y) < 1.2)) return state;
  const h = POOL_HALLS.find((site) => insideClub(site, state));
  return h ? { ...state, ...h.teleportPos, yaw: h.yaw, vehicleId: null, veh: null, mode: 'foot' } : state;
}
