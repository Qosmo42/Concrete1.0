// 公寓门口的交车、生活指南和出门取景使用同一个坐标系。前方朝向步行广场。
export function starterBikePad([x, y, z], yaw = 0) {
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  return {
    x: x + fx * 3.2 + fz * 2.6,
    y,
    z: z + fz * 3.2 - fx * 2.6,
    yaw: yaw - Math.PI * .36,
  };
}

export function deliveryBuddyPosition(pad, heading, out = {}) {
  const side = heading + Math.PI / 2;
  out.x = pad.x + Math.sin(side) * 1.38;
  out.z = pad.z + Math.cos(side) * 1.38;
  return out;
}

// 首次出门时在车旁的扇形区域分散玩家。留出看车的距离，仍在阿龙打招呼的六米范围内。
// 只设置这次出门的初始朝向。玩家马上就能转身，也不改变再次出门时的自由视角。
function frameHandover(spawnPos, pad, { width, height, touch, fov = 62 }) {
  const buddy = deliveryBuddyPosition(pad, pad.yaw);
  const dx = (pad.x + buddy.x) / 2 - spawnPos[0];
  const dz = (pad.z + buddy.z) / 2 - spawnPos[2];
  // 正常窗口给左侧任务栏和中间的角色各留一段空间。窄桌面窗口改在人物右侧取景。
  const ratio = width / Math.max(height, 1);
  const horizontal = ratio * Math.tan(fov * Math.PI / 360);
  const offset = Math.max(-.05, Math.min(.62, .7 * horizontal - .12));
  const left = horizontal >= .76 && (touch || width >= 1180);
  return {
    spawnPos,
    spawnYaw: Math.atan2(dx, dz) - (left ? offset : -offset - .16),
    spawnPitch: touch && height < 360 ? .074 : .13,
  };
}

export function apartmentExitPose(apt, collision, obstacleGrid, firstView = null, random = Math.random) {
  const base = apt?.lobbySpawnPos;
  const yaw = Number(apt?.lobbySpawnYaw) || 0;
  if (!Array.isArray(base)) return { spawnPos: base, spawnYaw: yaw };
  const [bx, by, bz] = base;
  const pad = firstView ? starterBikePad(base, yaw) : null;
  const pose = pos => pad ? frameHandover(pos, pad, firstView) : { spawnPos: pos, spawnYaw: yaw };

  for (let attempt = 0; attempt < 4; attempt++) {
    let x, z;
    if (pad) {
      const heading = yaw + .30 + random() * .75;
      const distance = 3.6 + random() * 1.8;
      x = pad.x - Math.sin(heading) * distance;
      z = pad.z - Math.cos(heading) * distance;
    } else {
      x = bx + (random() * 2 - 1) * 2.5;
      z = bz + (random() * 2 - 1) * 2.5;
    }
    const safe = collision.getSafeSpawnPoint(x, z, by);
    const y = Number.isFinite(safe?.y) ? safe.y : by;
    if (!Number.isFinite(safe?.x) || !Number.isFinite(safe?.z) ||
        Math.hypot(safe.x - bx, safe.z - bz) > 4 || Math.abs(y - by) > 1.2) continue;
    if (pad) {
      const d = Math.hypot(safe.x - pad.x, safe.z - pad.z);
      if (d < 3.4 || d > 5.8) continue;
    }
    if (!obstacleGrid.blockedAt(safe.x, safe.z, .45, y + .35, y + 1.65)) {
      return pose([safe.x, y, safe.z]);
    }
  }
  const fallback = collision.getSafeSpawnPoint(bx, bz, by);
  if (Number.isFinite(fallback?.x) && Number.isFinite(fallback?.z)) {
    return pose([fallback.x, Number.isFinite(fallback.y) ? fallback.y : by, fallback.z]);
  }
  return pose(base);
}
