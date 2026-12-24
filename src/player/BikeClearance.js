// 车体中心由角色通用移动逻辑处理。前后两端使用同一辆车的实际尺寸，
// 防止短轴距电动车在两个物理步之间越过矮墙。保留斜向擦墙和退出停车位的余量。
const DYNAMIC = Object.freeze({ ignoreDynamicId: 'player-bike', ignoreDynamicTag: 'npc', isVehicle: true });
const FRONT = 1;
const REAR = 2;

export function createBikeMove({ move, collision, obstacleGrid, groundAt }) {
  function blocked(x, y, z, r, height) {
    return (
      obstacleGrid?.blockedAt(x, z, r, y + 0.36, y + height) ||
      (y < groundAt(x, z) + 2.6 && collision?.isPointInsideAnyBuilding?.(x, z, r)) ||
      collision?.isPointBlockedByWallSegs?.(x, z, r, y) ||
      collision?.isDynamicBlocked?.(x, z, r, y, y + height, DYNAMIC)
    );
  }

  function contacts(x, y, z, yaw, r, offset, height) {
    const dx = Math.sin(yaw) * offset;
    const dz = Math.cos(yaw) * offset;
    let mask = 0;
    if (blocked(x + dx, y, z + dz, r, height)) mask |= FRONT;
    if (blocked(x - dx, y, z - dz, r, height)) mask |= REAR;
    return mask;
  }

  // 极少数车位会在上车前就压住车头或车尾。只允许从接触端退回，
  // 并验证同一段车体从被挡变为腾空，避免小步倒车卡死或穿过薄墙。
  function retreating(bike, next, yaw, end, r, offset, height) {
    const { x, y, z, heading } = bike;
    const sign = end === FRONT ? 1 : -1;
    const sx = sign * Math.sin(yaw);
    const sz = sign * Math.cos(yaw);
    const retreat = (x - next.x) * sx + (z - next.z) * sz;
    if (retreat < 1e-5 || Math.abs(next.y - y) > 0.12 || blocked(x, y, z, r, height)) return false;

    let clear = 0;
    let hit = offset;
    for (let i = 0; i < 16 && hit - clear > retreat * 0.25; i++) {
      const mid = (clear + hit) * 0.5;
      if (blocked(x + sx * mid, y, z + sz * mid, r, height)) hit = mid;
      else clear = mid;
    }
    return !blocked(next.x + sign * Math.sin(heading) * hit, next.y,
      next.z + sign * Math.cos(heading) * hit, r, height);
  }

  return function moveBike(bike, dims, previousHeading, tx, tz) {
    const { x, y, z, heading, grounded } = bike;
    const height = Math.max(1.55, dims.height + 0.35);
    const step = grounded ? 0.5 : 0.25;
    // 车身中央和路人采用动态碰撞的法线分离。车轮不再针对同一个行人重复刹停。
    const opts = { bodyH: height, guard: grounded, isVehicle: true, ignoreDynamicId: 'player-bike' };
    const next = move(x, y, z, tx, tz, dims.radius, step, opts);
    const dx = tx - x;
    const dz = tz - z;
    const distanceSq = dx * dx + dz * dz;
    if (distanceSq < 1e-8) return next;

    const r = Math.min(0.32, Math.max(0.22, dims.halfW * 0.78));
    const offset = Math.max(0.35, dims.halfL - r);
    const after = contacts(next.x, next.y, next.z, heading, r, offset, height);
    if (!after) return next;

    const before = contacts(x, y, z, previousHeading, r, offset, height);
    // 已有接触只允许减少。车前、车后互换障碍不算脱离。
    if (before && (after & before) === after) {
      if (before !== after) return next;
      if (before !== (FRONT | REAR) && retreating(bike, next, previousHeading, before, r, offset, height)) {
        return next;
      }
    }

    // 擦边时尝试沿墙滑动。每条候选路径都要通过原来的中心与前后轮检查。
    for (let i = 0; i < 2; i++) {
      const alongX = (Math.abs(dx) >= Math.abs(dz)) === (i === 0);
      const part = alongX ? dx : dz;
      if (part * part < distanceSq * 0.32) continue;
      const candidate = move(x, y, z, alongX ? tx : x, alongX ? z : tz, dims.radius, step, opts);
      const progress = (candidate.x - x) * dx + (candidate.z - z) * dz;
      if (progress < distanceSq * 0.32) continue;
      if (!contacts(candidate.x, candidate.y, candidate.z, heading, r, offset, height)) {
        candidate.blocked = true;
        return candidate;
      }
    }

    bike.heading = previousHeading;
    return { x, y, z, blocked: true };
  };
}
