// 远端角色的运动计算与播放时钟。时间戳以毫秒计，速度为米/秒，角度为弧度。
// 只依赖网络快照和传入的时间，便于离线重放同一组丢包、抖动和低帧率。
export const INTERP_DELAY_MS = 115;
const PRIORITY_HOST_INTERP_DELAY_MS = 85;
const MIN_RENDER_DELAY_MS = 85;
const MAX_RENDER_DELAY_MS = 280;
const PRIORITY_MIN_RENDER_DELAY_MS = 65;
const PRIORITY_MAX_RENDER_DELAY_MS = 220;
export const DEFAULT_TICK_INTERVAL_MS = 100;
const PRIORITY_TICK_INTERVAL_MS = 50;
export const MAX_EXTRAPOLATE_MS = 220;
export const MIN_SNAP_STEP_MS = 4;
const MAX_EXTRAPOLATE_OMEGA = 0.0055; // rad/ms (~5.5 rad/s max extrapolated yaw rate)
const TELEPORT_SNAP_DIST = 45;
export const TELEPORT_SNAP_DIST_SQ = TELEPORT_SNAP_DIST * TELEPORT_SNAP_DIST;
export const TELEPORT_SNAP_VERT_DIST = 18;
export const CRIT_DAMP_OMEGA = 13; // rad/s critically damped correction smoothing
export const PRIORITY_CRIT_DAMP_OMEGA = 18; // rad/s snappier critically damped smoothing for ride host
const FLOOR_TOLERANCE_M = 0.02;
const MAX_VERTICAL_SPEED = 25; // m/s 上下行切线与速度预测共用的限值
const MAX_FOOT_SPEED = 16; // m/s physical cap for foot/parkour tangents
const MAX_VEH_SPEED = 55; // m/s physical cap for vehicle tangents
const MAX_CONTIGUOUS_SNAP_GAP_MS = 480;

export const HERMITE_DEFAULTS = Object.freeze({
  INTERP_DELAY_MS,
  PRIORITY_HOST_INTERP_DELAY_MS,
  MIN_RENDER_DELAY_MS,
  MAX_RENDER_DELAY_MS,
  PRIORITY_MIN_RENDER_DELAY_MS,
  PRIORITY_MAX_RENDER_DELAY_MS,
  DEFAULT_TICK_INTERVAL_MS,
  PRIORITY_TICK_INTERVAL_MS,
  MAX_EXTRAPOLATE_MS,
  TELEPORT_SNAP_DIST,
  TELEPORT_SNAP_VERT_DIST,
  CRIT_DAMP_OMEGA,
  PRIORITY_CRIT_DAMP_OMEGA,
  FLOOR_TOLERANCE_M,
  MAX_FOOT_SPEED,
  MAX_VEH_SPEED,
  MAX_CONTIGUOUS_SNAP_GAP_MS,
});
export function shortestAngleDiff(from, to) {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function lerpAngle(a, b, t) {
  return a + shortestAngleDiff(a, b) * t;
}

// 平滑阻尼外推曲线：t=0 时斜率严格为 1（与插值段 C1 速度衔接），在 maxExtrapolateMs 处平缓减速至 0，彻底消除硬断崖顿挫
export function dampExtrapolateMs(extraMs, maxExtrapolateMs = MAX_EXTRAPOLATE_MS) {
  if (extraMs <= 0 || maxExtrapolateMs <= 0) return 0;
  const u = Math.min(1, extraMs / maxExtrapolateMs);
  return maxExtrapolateMs * (u - 0.5 * u * u);
}

function isContiguousPair(p0, p1) {
  if (!p0 || !p1) return false;
  const dt = p1.t - p0.t;
  if (dt < 8 || dt > MAX_CONTIGUOUS_SNAP_GAP_MS) return false;
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  const dz = p1.z - p0.z;
  if (dx * dx + dz * dz > TELEPORT_SNAP_DIST_SQ || Math.abs(dy) > TELEPORT_SNAP_VERT_DIST) {
    return false;
  }
  return true;
}

const _tangentScratch = {
  dtSec: 0.1,
  v0x: 0,
  v0y: 0,
  v0z: 0,
  w0: 0,
  v1x: 0,
  v1y: 0,
  v1z: 0,
  w1: 0,
  y0: 0,
  y1: 0,
  grounded: true,
  aAir: false,
  bAir: false,
  yFloor: 0,
};

/**
 * 计算快照段 [a, b] 两端的物理限速 C1 埃尔米特速度切线（含非均匀 Catmull-Rom 差分、防反折鞭甩、grounded 垂直单调性限幅与展开角速度）。
 */
export function computeHermiteTangents(prev, a, b, next, out = null) {
  const res = out || {
    dtSec: 0.1,
    v0x: 0,
    v0y: 0,
    v0z: 0,
    w0: 0,
    v1x: 0,
    v1y: 0,
    v1z: 0,
    w1: 0,
    y0: 0,
    y1: 0,
    grounded: true,
    aAir: false,
    bAir: false,
    yFloor: 0,
  };

  const dtMs = Math.max(1, (b.t || 0) - (a.t || 0));
  const dtSec = dtMs * 0.001;
  const safeDtSec = Math.max(0.015, dtSec);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;
  const sx = dx / safeDtSec;
  const sy = dy / safeDtSec;
  const sz = dz / safeDtSec;
  const chordHorizSpd = Math.hypot(sx, sz);

  const yaw0 = Number.isFinite(a.yaw) ? a.yaw : 0;
  const dYaw = shortestAngleDiff(yaw0, Number.isFinite(b.yaw) ? b.yaw : yaw0);
  const yaw1 = yaw0 + dYaw;
  const sYaw = dYaw / safeDtSec;

  const isVehicle = Boolean(a.veh || b.veh);
  const maxHorizSpd = isVehicle ? MAX_VEH_SPEED : MAX_FOOT_SPEED;
  const maxYawRate = isVehicle ? 5.5 : 8.5;

  const aVy = Number.isFinite(a.vy) ? a.vy : 0;
  const bVy = Number.isFinite(b.vy) ? b.vy : 0;
  const aAir = a.act === 'jump' || Math.abs(aVy) >= 0.6;
  const bAir = b.act === 'jump' || Math.abs(bVy) >= 0.6;
  const grounded = !aAir && !bAir;

  const idleGap = dtMs > MAX_CONTIGUOUS_SNAP_GAP_MS;
  const hasPrev = !idleGap && isContiguousPair(prev, a);
  const hasNext = !idleGap && isContiguousPair(b, next);

  let dtL = safeDtSec;
  let sLx = sx;
  let sLy = sy;
  let sLz = sz;
  let sYawL = sYaw;
  if (hasPrev) {
    dtL = Math.max(0.015, (a.t - prev.t) * 0.001);
    sLx = (a.x - prev.x) / dtL;
    sLy = (a.y - prev.y) / dtL;
    sLz = (a.z - prev.z) / dtL;
    sYawL = shortestAngleDiff(Number.isFinite(prev.yaw) ? prev.yaw : yaw0, yaw0) / dtL;
  }

  let dtR = safeDtSec;
  let sRx = sx;
  let sRy = sy;
  let sRz = sz;
  let sYawR = sYaw;
  if (hasNext) {
    dtR = Math.max(0.015, (next.t - b.t) * 0.001);
    sRx = (next.x - b.x) / dtR;
    sRy = (next.y - b.y) / dtR;
    sRz = (next.z - b.z) / dtR;
    sYawR = shortestAngleDiff(yaw1, Number.isFinite(next.yaw) ? next.yaw : yaw1) / dtR;
  }

  // 非均匀 Catmull-Rom 中心差分：精确还原任意不规则时间间隔下的抛物线/圆弧切线
  let v0x;
  let v0y;
  let v0z;
  let w0;
  if (hasPrev) {
    const wSum = dtL + safeDtSec;
    v0x = (safeDtSec * sLx + dtL * sx) / wSum;
    v0y = (safeDtSec * sLy + dtL * sy) / wSum;
    v0z = (safeDtSec * sLz + dtL * sz) / wSum;
    w0 = (safeDtSec * sYawL + dtL * sYaw) / wSum;
  } else if (hasNext) {
    const wEnd = 0.5 * (safeDtSec / (safeDtSec + dtR));
    v0x = sx - wEnd * (sRx - sx);
    v0y = sy - wEnd * (sRy - sy);
    v0z = sz - wEnd * (sRz - sz);
    w0 = sYaw - wEnd * (sYawR - sYaw);
  } else {
    v0x = sx;
    v0y = sy;
    v0z = sz;
    w0 = sYaw;
  }

  let v1x;
  let v1y;
  let v1z;
  let w1;
  if (hasNext) {
    const wSum = safeDtSec + dtR;
    v1x = (dtR * sx + safeDtSec * sRx) / wSum;
    v1y = (dtR * sy + safeDtSec * sRy) / wSum;
    v1z = (dtR * sz + safeDtSec * sRz) / wSum;
    w1 = (dtR * sYaw + safeDtSec * sYawR) / wSum;
  } else if ((b.spd || 0) < 0.08 && b.act === 'idle') {
    v1x = 0;
    v1y = 0;
    v1z = 0;
    w1 = 0;
  } else if (hasPrev) {
    const wEnd = 0.5 * (safeDtSec / (dtL + safeDtSec));
    v1x = sx + wEnd * (sx - sLx);
    v1y = sy + wEnd * (sy - sLy);
    v1z = sz + wEnd * (sz - sLz);
    w1 = sYaw + wEnd * (sYaw - sYawL);
  } else {
    v1x = sx;
    v1y = sy;
    v1z = sz;
    w1 = sYaw;
  }

  // 水平物理限速 + 停步/急折防鞭甩过冲保护
  if (idleGap || chordHorizSpd < 0.04) {
    if (chordHorizSpd < 0.04) {
      v0x = 0;
      v0z = 0;
      v1x = 0;
      v1z = 0;
    } else {
      v0x = sx;
      v0z = sz;
      v1x = sx;
      v1z = sz;
    }
  } else {
    const refSpd = Math.max(a.spd || 0, b.spd || 0);
    const segCap = Math.min(maxHorizSpd, Math.max(chordHorizSpd * 1.45, refSpd * 1.35 + 1.5));

    const v0Mag = Math.hypot(v0x, v0z);
    if (v0Mag > segCap && v0Mag > 1e-6) {
      const k = segCap / v0Mag;
      v0x *= k;
      v0z *= k;
    }
    const v1Mag = Math.hypot(v1x, v1z);
    if (v1Mag > segCap && v1Mag > 1e-6) {
      const k = segCap / v1Mag;
      v1x *= k;
      v1z *= k;
    }

    // 急折/反弹（切线与弦向夹角 > ~105°）阻尼防环绕甩尾
    const v0Mag2 = Math.hypot(v0x, v0z);
    if (v0Mag2 > 0.05 && v0x * sx + v0z * sz < -0.25 * chordHorizSpd * v0Mag2) {
      v0x *= 0.25;
      v0z *= 0.25;
    }
    const v1Mag2 = Math.hypot(v1x, v1z);
    if (v1Mag2 > 0.05 && v1x * sx + v1z * sz < -0.25 * chordHorizSpd * v1Mag2) {
      v1x *= 0.25;
      v1z *= 0.25;
    }
  }

  // 垂直切线：空中跳跃优先使用快照显式 vy，着地段使用 Fritsch-Carlson 单调限幅杜绝路面/桥面下陷
  if (aAir && Math.abs(aVy) >= 0.05) {
    v0y = Math.max(-MAX_VERTICAL_SPEED, Math.min(MAX_VERTICAL_SPEED, aVy));
  } else {
    v0y = Math.max(-MAX_VERTICAL_SPEED, Math.min(MAX_VERTICAL_SPEED, v0y));
  }
  if (bAir && Math.abs(bVy) >= 0.05) {
    v1y = Math.max(-MAX_VERTICAL_SPEED, Math.min(MAX_VERTICAL_SPEED, bVy));
  } else {
    v1y = Math.max(-MAX_VERTICAL_SPEED, Math.min(MAX_VERTICAL_SPEED, v1y));
  }

  if (grounded) {
    if (Math.abs(dy) < 0.005 || idleGap) {
      v0y = 0;
      v1y = 0;
    } else {
      if (v0y * sy < 0) v0y = 0;
      if (v1y * sy < 0) v1y = 0;
      const alpha = v0y / sy;
      const beta = v1y / sy;
      const rSq = alpha * alpha + beta * beta;
      if (rSq > 9) {
        const tau = 3 / Math.sqrt(rSq);
        v0y *= tau;
        v1y *= tau;
      }
    }
  }

  // 角速度限幅与平直朝向去抖
  w0 = Math.max(-maxYawRate, Math.min(maxYawRate, w0));
  w1 = Math.max(-maxYawRate, Math.min(maxYawRate, w1));
  if (idleGap || (Math.abs(dYaw) < 0.002 && Math.abs(w0) < 0.15 && Math.abs(w1) < 0.15)) {
    w0 = sYaw;
    w1 = sYaw;
    if (Math.abs(dYaw) < 0.002) {
      w0 = 0;
      w1 = 0;
    }
  }

  res.dtSec = dtSec;
  res.v0x = v0x;
  res.v0y = v0y;
  res.v0z = v0z;
  res.w0 = w0;
  res.v1x = v1x;
  res.v1y = v1y;
  res.v1z = v1z;
  res.w1 = w1;
  res.y0 = yaw0;
  res.y1 = yaw1;
  res.grounded = grounded;
  res.aAir = aAir;
  res.bAir = bAir;
  res.yFloor = Math.min(a.y, b.y) - FLOOR_TOLERANCE_M;
  return res;
}

// 10 Hz 广播有时把两次位移合在一帧。用相邻竖直速度积分推进，再以 100 ms 半衰期吸收高度误差。
// 只平滑连续升降。跳跃转向、落地、旧包（没有速度）、时钟重置和瞬移直接沿用原轨迹。
export function smoothAirborneHeight(previousY, targetY, previousVy, vy, dt, motionScale = 1) {
  if (!(previousVy * vy > 0) || dt <= 0 ||
      Math.abs(previousVy) > MAX_VERTICAL_SPEED || Math.abs(vy) > MAX_VERTICAL_SPEED) return targetY;
  const prediction = previousY + (previousVy + vy) * 0.5 * dt * motionScale;
  return targetY + (prediction - targetY) * Math.pow(0.5, dt / 0.1);
}

/**
 * 在快照段 [a, b] 上求值 C1 三次埃尔米特样条（含位置、速度、平滑偏航角与着地防下陷保护）。
 */
export function evalHermiteSegment(prev, a, b, next, uRaw, out = null) {
  const res = out || {
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    omega: 0,
    grounded: true,
    yFloor: 0,
    floorClamped: false,
  };
  const u = Math.max(0, Math.min(1, Number(uRaw) || 0));
  const tan = computeHermiteTangents(prev, a, b, next, _tangentScratch);
  const dt = tan.dtSec;

  const u2 = u * u;
  const u3 = u2 * u;
  const h00 = 2 * u3 - 3 * u2 + 1;
  const h10 = u3 - 2 * u2 + u;
  const h01 = -2 * u3 + 3 * u2;
  const h11 = u3 - u2;

  const dh00 = 6 * u2 - 6 * u;
  const dh10 = 3 * u2 - 4 * u + 1;
  const dh01 = -6 * u2 + 6 * u;
  const dh11 = 3 * u2 - 2 * u;

  const m0x = tan.v0x * dt;
  const m1x = tan.v1x * dt;
  const m0y = tan.v0y * dt;
  const m1y = tan.v1y * dt;
  const m0z = tan.v0z * dt;
  const m1z = tan.v1z * dt;
  const m0w = tan.w0 * dt;
  const m1w = tan.w1 * dt;

  const x = h00 * a.x + h10 * m0x + h01 * b.x + h11 * m1x;
  let y = h00 * a.y + h10 * m0y + h01 * b.y + h11 * m1y;
  const z = h00 * a.z + h10 * m0z + h01 * b.z + h11 * m1z;
  const yaw = h00 * tan.y0 + h10 * m0w + h01 * tan.y1 + h11 * m1w;

  const invDt = dt > 1e-4 ? 1 / dt : 0;
  let vy = (dh00 * a.y + dh10 * m0y + dh01 * b.y + dh11 * m1y) * invDt;
  // 久站后起跳，或末个降落包延迟。速度切线过陡时，将升降压在靠近空中端的
  // 二次曲线上。连接地面时速率为零，空中端保持实测速率，等候期间停在地面。
  const dy = b.y - a.y;
  if (!tan.aAir && tan.bAir && dy > 0 && m1y > 2 * dy) {
    const f = Math.max(0, 1 - (1 - u) * m1y / (2 * dy));
    y = a.y + dy * f * f;
    vy = tan.v1y * f;
  } else if (tan.aAir && !tan.bAir && dy < 0 && m0y < 2 * dy) {
    const f = Math.max(0, 1 - u * m0y / (2 * dy));
    y = b.y - dy * f * f;
    vy = tan.v0y * f;
  }
  res.hasFloor = !tan.aAir || !tan.bAir;
  let floorClamped = false;
  if (res.hasFloor && y < tan.yFloor) {
    y = tan.yFloor;
    floorClamped = true;
  }

  res.x = x;
  res.y = y;
  res.z = z;
  res.yaw = yaw;
  res.vx = (dh00 * a.x + dh10 * m0x + dh01 * b.x + dh11 * m1x) * invDt;
  res.vy = floorClamped ? 0 : vy;
  res.vz = (dh00 * a.z + dh10 * m0z + dh01 * b.z + dh11 * m1z) * invDt;
  res.omega = (dh00 * tan.y0 + dh10 * m0w + dh01 * tan.y1 + dh11 * m1w) * invDt;
  res.grounded = tan.grounded;
  res.yFloor = tan.yFloor;
  res.floorClamped = floorClamped;
  return res;
}

/**
 * 有界弹道外推（与末段 Hermite 终点速度 C1 衔接，在 maxExtrapolateMs 处阻尼归零并保持静止）。
 */
export function evalExtrapolatedPose(prev2, prev, latest, extraMs, maxExtrapolateMs = MAX_EXTRAPOLATE_MS, out = null) {
  const res = out || {
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    omega: 0,
    grounded: true,
    yFloor: 0,
    floorClamped: false,
  };
  const tan = computeHermiteTangents(prev2, prev, latest, null, _tangentScratch);
  const effMs = dampExtrapolateMs(extraMs, maxExtrapolateMs);
  const effSec = effMs * 0.001;
  const decaySlope = extraMs <= 0 ? 1 : Math.max(0, 1 - extraMs / Math.max(1, maxExtrapolateMs));

  const latestStopped = (latest.spd || 0) < 0.08 && latest.act === 'idle';
  const vx = latestStopped ? 0 : tan.v1x;
  const vz = latestStopped ? 0 : tan.v1z;
  const vy = latestStopped ? 0 : tan.v1y;
  const maxOmegaRadSec = MAX_EXTRAPOLATE_OMEGA * 1000;
  const omega = latestStopped ? 0 : Math.max(-maxOmegaRadSec, Math.min(maxOmegaRadSec, tan.w1));

  const x = latest.x + vx * effSec;
  const z = latest.z + vz * effSec;
  let y;
  let floorClamped = false;
  const latestAir = latest.act === 'jump' || Math.abs(latest.vy || 0) >= 0.6;
  const yFloor = latest.y - FLOOR_TOLERANCE_M;
  if (latestAir) {
    y = latest.y + vy * effSec - 0.5 * 9.8 * effSec * effSec;
    if (y < latest.y - 3.0) y = latest.y - 3.0;
  } else {
    y = latest.y + vy * effSec;
    if (y < yFloor) {
      y = yFloor;
      floorClamped = true;
    }
  }
  const yaw = (Number.isFinite(latest.yaw) ? latest.yaw : 0) + omega * effSec;

  res.x = x;
  res.y = y;
  res.z = z;
  res.yaw = yaw;
  res.vx = vx * decaySlope;
  res.vy = vy * decaySlope;
  res.vz = vz * decaySlope;
  res.omega = omega * decaySlope;
  res.hasFloor = !latestAir;
  res.grounded = !latestAir;
  res.yFloor = yFloor;
  res.floorClamped = floorClamped;
  return res;
}

/**
 * 解析临界阻尼误差平滑（ω = 13 rad/s，帧率无关、严格零过冲、C1 起步无顿挫）。
 * 对应精确 ODE 解：e(t) = (e0 + (v0 + ω*e0)*t) * exp(-ω*t)。
 */
export function decayCriticallyDampedOffset(offset, vel, dt, omega = CRIT_DAMP_OMEGA, out = null) {
  const res = out || { offset: 0, vel: 0 };
  const d = Math.max(0, Number(dt) || 0);
  const w = Math.max(0.1, Number(omega) || CRIT_DAMP_OMEGA);
  if (d === 0 || (Math.abs(offset) < 1e-6 && Math.abs(vel) < 1e-5)) {
    res.offset = Math.abs(offset) < 1e-6 ? 0 : offset;
    res.vel = Math.abs(vel) < 1e-5 ? 0 : vel;
    return res;
  }
  const f = Math.exp(-w * d);
  const c = vel + w * offset;
  let nextOffset = (offset + c * d) * f;
  let nextVel = (vel - c * w * d) * f;
  if (Math.abs(nextOffset) < 1e-5 && Math.abs(nextVel) < 1e-4) {
    nextOffset = 0;
    nextVel = 0;
  }
  res.offset = nextOffset;
  res.vel = nextVel;
  return res;
}

/**
 * 注入新的平滑修正偏移量，并将速度约束在数学零过冲不变带内，确保连续修正也绝不回弹震荡。
 */
export function injectCriticallyDampedCorrection(curOffset, curVel, delta, omega = CRIT_DAMP_OMEGA, out = null) {
  const res = out || { offset: 0, vel: 0 };
  const w = Math.max(0.1, Number(omega) || CRIT_DAMP_OMEGA);
  const nextOffset = curOffset + delta;
  let nextVel = curVel;
  if (Math.abs(nextOffset) < 1e-6) {
    res.offset = 0;
    res.vel = 0;
    return res;
  }
  // 零过冲充要条件：e > 0 => v ∈ [-ω*e, 0]；e < 0 => v ∈ [0, -ω*e]
  if (nextOffset > 0) {
    if (nextVel > 0) nextVel = 0;
    const minV = -w * nextOffset;
    if (nextVel < minV) nextVel = minV;
  } else {
    if (nextVel < 0) nextVel = 0;
    const maxV = -w * nextOffset;
    if (nextVel > maxV) nextVel = maxV;
  }
  res.offset = nextOffset;
  res.vel = nextVel;
  return res;
}

export function createAdaptiveClockState({
  arrivalNowMs = 0,
  serverStMs = null,
  isPriorityHost = false,
} = {}) {
  const hasSt = Number.isFinite(serverStMs) && serverStMs > 0;
  const initDelay = isPriorityHost ? PRIORITY_HOST_INTERP_DELAY_MS : INTERP_DELAY_MS;
  const initTick = isPriorityHost ? PRIORITY_TICK_INTERVAL_MS : DEFAULT_TICK_INTERVAL_MS;
  const clockOffsetMs = hasSt ? arrivalNowMs - serverStMs : 0;
  const snapTime = hasSt ? serverStMs : arrivalNowMs;
  return {
    usesServerTime: hasSt,
    clockOffsetMs,
    prevSampleOffsetMs: hasSt ? clockOffsetMs : null,
    lastArrivalMs: arrivalNowMs,
    lastServerStMs: hasSt ? serverStMs : null,
    tickIntervalMs: initTick,
    jitterMs: 0,
    renderDelayMs: initDelay,
    playClockMs: snapTime - initDelay,
    playClockInitialized: true,
    lastRate: 1,
    lastHeadroomMs: initDelay,
  };
}

export function resetAdaptiveClockState(clock, { arrivalNowMs = 0, serverStMs = null, isPriorityHost = false } = {}) {
  const hasSt = Number.isFinite(serverStMs) && serverStMs > 0;
  const initDelay = isPriorityHost ? PRIORITY_HOST_INTERP_DELAY_MS : INTERP_DELAY_MS;
  const initTick = isPriorityHost ? PRIORITY_TICK_INTERVAL_MS : DEFAULT_TICK_INTERVAL_MS;
  const clockOffsetMs = hasSt ? arrivalNowMs - serverStMs : 0;
  const snapTime = hasSt ? serverStMs : arrivalNowMs;
  clock.usesServerTime = hasSt;
  clock.clockOffsetMs = clockOffsetMs;
  clock.prevSampleOffsetMs = hasSt ? clockOffsetMs : null;
  clock.lastArrivalMs = arrivalNowMs;
  clock.lastServerStMs = hasSt ? serverStMs : null;
  clock.tickIntervalMs = initTick;
  clock.jitterMs = 0;
  clock.renderDelayMs = initDelay;
  clock.playClockMs = snapTime - initDelay;
  clock.playClockInitialized = true;
  clock.lastRate = 1;
  clock.lastHeadroomMs = initDelay;
  return clock;
}

/**
 * 收到远端快照时更新最快包时钟下界（clockOffsetMs，缓慢上漂吸收时钟漂移）与单人网络抖动 EMA。
 * 返回 { snapTime, rebaseDeltaMs, reanchored }。
 */
export function updateAdaptiveClockOnPacket(clock, arrivalNowMs, serverStMs, isPriorityHost = false) {
  const hasSt = Number.isFinite(serverStMs) && serverStMs > 0;
  let rebaseDeltaMs = 0;
  let reanchored = false;
  let snapTime = arrivalNowMs;

  if (hasSt) {
    const sampleOffset = arrivalNowMs - serverStMs;
    if (!clock.usesServerTime) {
      // 从无 st 的初始 join 快照平滑切换到真实服务端时间轴
      rebaseDeltaMs = -sampleOffset;
      clock.usesServerTime = true;
      clock.clockOffsetMs = sampleOffset;
      clock.prevSampleOffsetMs = sampleOffset;
      clock.lastServerStMs = serverStMs;
      clock.lastArrivalMs = arrivalNowMs;
      return { snapTime: serverStMs, rebaseDeltaMs, reanchored: false };
    }

    const dServer = clock.lastServerStMs !== null ? serverStMs - clock.lastServerStMs : 0;
    const dArrival = arrivalNowMs - clock.lastArrivalMs;

    if (dServer >= 15 && dServer <= 320) {
      clock.tickIntervalMs += (dServer - clock.tickIntervalMs) * 0.14;
    }

    // RFC 3550 传输抖动：|sampleOffset_i - sampleOffset_{i-1}| == |dArrival - dServer|
    if (clock.prevSampleOffsetMs !== null && dServer > 0 && dServer <= 1200) {
      const instJitter = Math.min(350, Math.abs(sampleOffset - clock.prevSampleOffsetMs));
      const jAlpha = instJitter > clock.jitterMs ? 0.25 : 0.08;
      clock.jitterMs += (instJitter - clock.jitterMs) * jAlpha;
    }

    const diff = sampleOffset - clock.clockOffsetMs;
    if (Math.abs(diff) > 1500) {
      // 切后台恢复等剧烈时钟跳变：直接重锚定
      clock.clockOffsetMs = sampleOffset;
      reanchored = true;
    } else if (diff < 0) {
      // 最快包下界：快速贴近最小网络延迟基准
      clock.clockOffsetMs += diff * 0.5;
    } else {
      // 缓慢上漂吸收本机/服务端时钟漂移或链路基准抬升（~5-10ms/s 上限）
      const creepCap = Math.max(0.25, Math.min(1.5, Math.max(16, dArrival) * 0.008));
      clock.clockOffsetMs += Math.min(creepCap, diff * 0.015);
    }

    clock.prevSampleOffsetMs = sampleOffset;
    clock.lastServerStMs = serverStMs;
    clock.lastArrivalMs = arrivalNowMs;
    snapTime = serverStMs;
  } else {
    const dArrival = arrivalNowMs - clock.lastArrivalMs;
    if (dArrival >= 15 && dArrival <= 350) {
      const instJitter = Math.min(250, Math.abs(dArrival - clock.tickIntervalMs));
      const jAlpha = instJitter > clock.jitterMs ? 0.22 : 0.08;
      clock.jitterMs += (instJitter - clock.jitterMs) * jAlpha;
      clock.tickIntervalMs += (dArrival - clock.tickIntervalMs) * 0.1;
    }
    clock.lastArrivalMs = arrivalNowMs;
    snapTime = clock.usesServerTime ? arrivalNowMs - clock.clockOffsetMs : arrivalNowMs;
  }

  // 立即更新目标延迟估算下界（供单帧调试或高频查询参考；平滑过渡仍在每帧 advance 中完成）
  const minDelay = isPriorityHost ? PRIORITY_MIN_RENDER_DELAY_MS : MIN_RENDER_DELAY_MS;
  const maxDelay = isPriorityHost ? PRIORITY_MAX_RENDER_DELAY_MS : MAX_RENDER_DELAY_MS;
  const targetDelay = Math.max(minDelay, Math.min(maxDelay, clock.tickIntervalMs + 2.5 * clock.jitterMs));
  if (targetDelay > clock.renderDelayMs) {
    clock.renderDelayMs += (targetDelay - clock.renderDelayMs) * 0.18;
  }

  return { snapTime, rebaseDeltaMs, reanchored };
}

/**
 * 按本地帧 dt 推进单人播放时钟：
 * - 自适应渲染延迟 targetDelay = clamp(tickInterval + 2.5 * jitter, 85..280ms) 平滑过渡
 * - 以 ±22%~+25% 速率平缓纠偏贴近 now - offset - delay
 * - 临近最新样本时平滑减速至 0.35× 形成防饿死缓冲垫，避免耗尽样本卡顿
 */
export function advanceAdaptivePlaybackClock(
  clock,
  nowMs,
  dtSec,
  latestSnapTimeMs,
  snapCount,
  isPriorityHost = false
) {
  const dt = Math.max(0.001, Math.min(0.1, Number(dtSec) || 0.016));
  const minDelay = isPriorityHost ? PRIORITY_MIN_RENDER_DELAY_MS : MIN_RENDER_DELAY_MS;
  const maxDelay = isPriorityHost ? PRIORITY_MAX_RENDER_DELAY_MS : MAX_RENDER_DELAY_MS;
  const targetDelay = Math.max(minDelay, Math.min(maxDelay, clock.tickIntervalMs + 2.5 * clock.jitterMs));
  const delayRate = targetDelay > clock.renderDelayMs ? 6.0 : 1.5;
  clock.renderDelayMs += (targetDelay - clock.renderDelayMs) * (1 - Math.exp(-delayRate * dt));

  const targetPlayClock = nowMs - clock.clockOffsetMs - clock.renderDelayMs;
  if (!clock.playClockInitialized || !Number.isFinite(clock.playClockMs)) {
    clock.playClockMs = targetPlayClock;
    clock.playClockInitialized = true;
    clock.lastRate = 1;
    clock.lastHeadroomMs = Number.isFinite(latestSnapTimeMs) ? latestSnapTimeMs - clock.playClockMs : 0;
    return { snapped: false, rate: 1, clockErr: 0, headroomMs: clock.lastHeadroomMs };
  }

  const clockErr = targetPlayClock - clock.playClockMs;
  if (Math.abs(clockErr) > 750) {
    clock.playClockMs = targetPlayClock;
    clock.lastRate = 1;
    clock.lastHeadroomMs = Number.isFinite(latestSnapTimeMs) ? latestSnapTimeMs - clock.playClockMs : 0;
    return { snapped: true, rate: 1, clockErr, headroomMs: clock.lastHeadroomMs };
  }

  let rate = 1.0 + Math.max(-0.22, Math.min(0.25, clockErr / 180));
  const headroomMs = Number.isFinite(latestSnapTimeMs) ? latestSnapTimeMs - clock.playClockMs : 1000;
  if (snapCount >= 2) {
    const cushionMs = Math.max(28, Math.min(80, clock.tickIntervalMs * 0.45));
    if (headroomMs > 0 && headroomMs < cushionMs) {
      // 临近最新样本时平滑减速至 0.35×，为抖动迟到包争取缓冲窗口
      const frac = headroomMs / cushionMs;
      const maxRate = 0.35 + 0.65 * frac;
      if (rate > maxRate) rate = maxRate;
    } else if (headroomMs <= 0 && headroomMs > -MAX_EXTRAPOLATE_MS) {
      // 刚进入外推窗口维持 0.35× 连续衔接，随后平滑恢复让外推阻尼自然停稳
      const extraFrac = Math.min(1, -headroomMs / Math.max(1, MAX_EXTRAPOLATE_MS));
      const maxRate = 0.35 + 0.65 * extraFrac;
      if (rate > maxRate) rate = maxRate;
    }
  }

  clock.playClockMs += dt * 1000 * rate;
  clock.lastRate = rate;
  clock.lastHeadroomMs = Number.isFinite(latestSnapTimeMs) ? latestSnapTimeMs - clock.playClockMs : 0;
  return { snapped: false, rate, clockErr, headroomMs: clock.lastHeadroomMs };
}

// 静止时不会一直发包。旧姿态已经播完，首个新包只需保留当前网络缓冲。
// 物理帧有时长上限，切换场景或首帧较慢时积累的时差不能带到下一次起跳。
export function resumeAfterIdle(peer, last, sample) {
  if (!last || last.act !== 'idle' || last.spd >= 0.08 || Math.abs(last.vy) >= 0.6 || last.veh || peer.riding) return;
  const clock = peer.clock;
  if (sample.t - last.t <= MAX_CONTIGUOUS_SNAP_GAP_MS || clock.playClockMs < last.t + MAX_EXTRAPOLATE_MS) return;
  clock.playClockMs = Math.max(clock.playClockMs, sample.t - clock.renderDelayMs);
}

// 原地跳时，延迟送达的落地包会让下降外推越过脚下已有的平台。
// 仅对同一点的连续跳跃记住起跳面。水平离开、登车或收到更低的真实高度即放开。
export function stationaryJumpFloor(last, sample) {
  if (!last || sample.act !== 'jump' || sample.veh || last.veh || sample.x !== last.x || sample.z !== last.z) return null;
  if (last.act === 'jump') {
    return Number.isFinite(last.takeoffY) && sample.y >= last.takeoffY ? last.takeoffY : null;
  }
  return sample.vy > 0 && Math.abs(last.vy) < 0.6 && sample.y >= last.y ? last.y : null;
}

export function evaluatePeerPathAt(peer, evalTimeMs, out) {
  out.hasFloor = false;
  const snaps = peer.snapshots;
  const len = snaps.length;
  if (len === 0) {
    out.x = peer.x;
    out.y = peer.y;
    out.z = peer.z;
    out.yaw = peer.yaw;
    out.vx = 0;
    out.vy = 0;
    out.vz = 0;
    out.omega = 0;
    out.grounded = true;
    out.yFloor = peer.y - FLOOR_TOLERANCE_M;
    out.floorClamped = false;
    out.extrapolating = false;
    out.extraMs = 0;
    out.snapVy = peer.vy || 0;
    out.spd = peer.spd || 0;
    out.act = peer.act || 'idle';
    out.veh = peer.desiredVehId ?? peer.vehId ?? null;
    out.f = peer.flags || 0;
    return out;
  }

  const startIdx = Math.max(0, Math.min(peer.snapHead, len - 1));
  if (len - startIdx <= 1 || evalTimeMs <= snaps[startIdx].t) {
    const s = snaps[startIdx];
    out.x = s.x;
    out.y = s.y;
    out.z = s.z;
    out.yaw = s.yaw;
    out.vx = 0;
    out.vy = 0;
    out.vz = 0;
    out.omega = 0;
    out.grounded = s.act !== 'jump' && Math.abs(s.vy || 0) < 0.6;
    out.yFloor = s.y - FLOOR_TOLERANCE_M;
    out.floorClamped = false;
    out.extrapolating = false;
    out.extraMs = 0;
    out.snapVy = s.vy;
    out.spd = s.spd;
    out.act = s.act;
    out.veh = s.veh;
    out.f = s.f || 0;
    return out;
  }

  const latest = snaps[len - 1];
  if (evalTimeMs >= latest.t) {
    const prev = snaps[len - 2];
    const prev2 = len >= 3 ? snaps[len - 3] : null;
    const extra = Math.max(0, evalTimeMs - latest.t);
    evalExtrapolatedPose(prev2, prev, latest, extra, MAX_EXTRAPOLATE_MS, out);
    out.extrapolating = extra > 1;
    out.extraMs = extra;
    if (Number.isFinite(latest.takeoffY)) {
      out.hasFloor = true;
      out.yFloor = latest.takeoffY;
      out.y = Math.max(out.y, out.yFloor);
    }
    out.snapVy = latest.vy;
    out.spd = latest.spd;
    out.act = latest.act;
    out.veh = latest.veh;
    out.f = latest.f || 0;
    return out;
  }

  let idx = startIdx;
  while (idx + 2 < len && snaps[idx + 1].t <= evalTimeMs) {
    idx++;
  }
  while (idx > 0 && snaps[idx].t > evalTimeMs) {
    idx--;
  }
  const prev = idx > 0 ? snaps[idx - 1] : null;
  const a = snaps[idx];
  const b = snaps[idx + 1];
  const next = idx + 2 < len ? snaps[idx + 2] : null;
  const span = Math.max(1, b.t - a.t);
  const u = Math.max(0, Math.min(1, (evalTimeMs - a.t) / span));
  evalHermiteSegment(prev, a, b, next, u, out);
  out.extrapolating = false;
  out.extraMs = 0;
  // 起跳与着地时，速度和高度必须取自同一段曲线，避免在等候期间预先抬脚。
  out.snapVy = out.hasFloor && !out.grounded ? out.vy : a.vy + (b.vy - a.vy) * u;
  out.spd = a.spd + (b.spd - a.spd) * u;
  if (Number.isFinite(b.takeoffY)) {
    out.hasFloor = true;
    out.yFloor = b.takeoffY;
  }
  out.act = b.act;
  out.veh = b.veh;
  out.f = b.f || 0;
  return out;
}
