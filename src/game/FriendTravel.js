import { isInsidePlinth } from '../map/MapBounds.js';
import { inLiudong } from '../map/landmarks/liudong/LiudongPlan.js';

function onMap(x, z) {
  return isInsidePlinth(x, z, -0.5) || inLiudong(x, z, -0.5);
}

export function outdoorFriend(f) {
  return Boolean(f?.online && !f.homeKey && Number.isFinite(f.x) && Number.isFinite(f.z) && onMap(f.x, f.z));
}

export function findFriendLanding(friend, collision, obstacles) {
  if (!outdoorFriend(friend) || !Number.isFinite(friend.y)) return null;
  const { x: fx, y: fy, z: fz } = friend;
  obstacles.warmAround(fx, fz, 100);
  // 从朋友身边开始向外找同层踏面。水域、悬空边缘、建筑和静态/动态碰撞都检查。
  for (const radius of [2, 1.24, 3.4, 5]) {
    for (let i = 0; i < 12; i++) {
      const angle = (i * Math.PI) / 6,
        x = fx + Math.cos(angle) * radius,
        z = fz + Math.sin(angle) * radius;
      if (!onMap(x, z)) continue;
      const floor = collision.sampleWalkableY(x, z, fy, { stepUp: 1.45 });
      if (
        !Number.isFinite(floor?.y) ||
        Math.abs(floor.y - fy) > 1.8 ||
        floor.inWaterBlocked ||
        floor.surfaceType === 'water'
      )
        continue;
      const { y } = floor,
        bottom = y + 0.27,
        top = y + 1.78;
      if (
        obstacles.blockedAt(x, z, 0.37, bottom, top) ||
        collision.isPointInsideAnyBuilding(x, z, 0.38) ||
        collision.isPointBlockedByWallSegs(x, z, 0.37, y) ||
        collision.isDynamicBlocked(x, z, 0.37, bottom, top)
      )
        continue;
      if (!supported(x, y, z, collision)) continue;
      return { x, y, z, yaw: Math.atan2(fx - x, fz - z) };
    }
  }
  return null;
}

function supported(x, y, z, collision) {
  for (const [dx, dz] of [
    [-0.31, 0],
    [0.31, 0],
    [0, -0.31],
    [0, 0.31],
  ]) {
    const p = collision.sampleWalkableY(x + dx, z + dz, y, { stepUp: 0.5 });
    if (!Number.isFinite(p?.y) || Math.abs(p.y - y) > 0.48 || p.inWaterBlocked || p.surfaceType === 'water')
      return false;
  }
  return true;
}
