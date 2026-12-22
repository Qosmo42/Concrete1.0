/**
 * 4-Diagonal Isometric Grid A* Pathfinding
 * Moves strictly along (+1,0)=SE, (0,+1)=SW, (0,-1)=NE, (-1,0)=NW
 * so character motion aligns 100% with the 4-row walk spritesheets.
 */
const DIRS = [
  [1, 0],
  [0, 1],
  [0, -1],
  [-1, 0],
];

export function findPath(gridW, gridH, isBlocked, start, goal) {
  const sx = Math.round(start.gx);
  const sy = Math.round(start.gy);
  const gx = Math.round(goal.gx);
  const gy = Math.round(goal.gy);

  if (sx === gx && sy === gy) {
    return Math.hypot(goal.gx - start.gx, goal.gy - start.gy) > 0.04
      ? [{ gx: goal.gx, gy: goal.gy }]
      : [];
  }
  if (gx < 0 || gy < 0 || gx >= gridW || gy >= gridH) return [];

  const key = (x, y) => `${x},${y}`;
  const open = [{ x: sx, y: sy, g: 0, f: Math.abs(gx - sx) + Math.abs(gy - sy) }];
  const cameFrom = new Map();
  const gScore = new Map([[key(sx, sy), 0]]);
  const closed = new Set();

  let guard = 0;
  while (open.length > 0 && guard++ < 600) {
    let bestIdx = 0;
    for (let i = 1; i < open.length; i++) {
      if (open[i].f < open[bestIdx].f) bestIdx = i;
    }
    const cur = open.splice(bestIdx, 1)[0];
    const ck = key(cur.x, cur.y);
    if (cur.x === gx && cur.y === gy) {
      const path = [];
      let p = ck;
      while (p && p !== key(sx, sy)) {
        const [px, py] = p.split(',').map(Number);
        path.push({ gx: px, gy: py });
        p = cameFrom.get(p);
      }
      path.reverse();
      if (path.length > 0) {
        path[path.length - 1] = { gx: goal.gx, gy: goal.gy };
      }
      return path;
    }
    closed.add(ck);

    for (const [dx, dy] of DIRS) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (nx < 0 || ny < 0 || nx >= gridW || ny >= gridH) continue;
      const nk = key(nx, ny);
      if (closed.has(nk)) continue;
      // Allow stepping onto the goal tile even if marked as a seat/station
      if ((nx !== gx || ny !== gy) && isBlocked(nx, ny)) continue;

      const tentativeG = cur.g + 1;
      if (tentativeG < (gScore.get(nk) ?? Infinity)) {
        cameFrom.set(nk, ck);
        gScore.set(nk, tentativeG);
        const h = Math.abs(gx - nx) + Math.abs(gy - ny);
        const existing = open.find((n) => n.x === nx && n.y === ny);
        if (existing) {
          existing.g = tentativeG;
          existing.f = tentativeG + h;
        } else {
          open.push({ x: nx, y: ny, g: tentativeG, f: tentativeG + h });
        }
      }
    }
  }
  return [];
}
