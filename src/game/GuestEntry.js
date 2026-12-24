// 门口是主人默认回家点。访客沿玄关找可由门口直走抵达的落脚点，避开门边穿衣凳、楼梯和动态家具。
function clear(x, y, z, room) {
  if (x < room.minX || x > room.maxX || z < room.minZ || z > room.maxZ) return false;
  for (const b of room.obstacles || []) {
    if (b.yMax <= y + 0.1 || b.yMin >= y + 1.62) continue;
    if (x > b.minX - 0.338 && x < b.maxX + 0.338 && z > b.minZ - 0.338 && z < b.maxZ + 0.338) return false;
  }
  for (const t of room.stairs || []) {
    if (x > t.minX - 0.1 && x < t.maxX + 0.1 && z > t.minZ - 0.1 && z < t.maxZ + 0.1) return false;
  }
  return true;
}
function reachable(x, y, z, dx, dz, bounds) {
  for (let i = 1; i <= 12; i++) if (!clear(x + (i * dx) / 12, y, z + (i * dz) / 12, bounds)) return false;
  return true;
}

export function guestEntry(interior, homeKey, peers = [], visitor = '') {
  const origin = interior?.entrySpawnPos,
    room = interior?.roomBounds;
  if (!origin || !room) return origin || null;
  const [x, y, z] = origin;
  let hash = 0;
  for (const char of visitor) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  const start = hash % 3;
  const here = peers.filter((p) => p.homeKey === homeKey && Math.abs(p.y - y) < 1.7);
  for (const radius of [1.16, 1.67, 0.89, 2.04]) {
    for (let i = 0; i < 16; i++) {
      const angle = ((i + start - 2) * Math.PI) / 8;
      const dx = Math.sin(angle) * radius,
        dz = Math.cos(angle) * radius;
      if (!reachable(x, y, z, dx, dz, room)) continue;
      if (here.some((p) => (p.x - x - dx) ** 2 + (p.z - z - dz) ** 2 < 0.88 ** 2)) continue;
      return [x + dx, y, z + dz];
    }
  }
  return origin;
}
