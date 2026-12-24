const BRAKE_RATE = 14;

// 保留普通道路以及停车、驾驶和骑行时的前向距离与减速曲线。
export function computeYieldSpeed(s, tx, tz, extraHalfW, curTarget) {
  const dx = tx - s.x;
  const dz = tz - s.z;
  const dSq = dx * dx + dz * dz;
  if (dSq < 18 * 18) {
    const fwdDot = dx * s.fx + dz * s.fz;
    const latDist = Math.abs(dx * s.rx + dz * s.rz);
    if (fwdDot > 0 && fwdDot < 14.5 && latDist < s.spec.halfW + extraHalfW) {
      if (fwdDot <= 6.5) return 0;
      const frac = (fwdDot - 6.5) / 8.0;
      const lim = s.cruiseSpeed * frac * frac;
      return lim < curTarget ? lim : curTarget;
    }
  }
  return curTarget;
}

// 同一高度、同一路幅的车为行人预留整条斑马线。车头已通过行人时继续驶离，
// 跟车间距、红灯和玩家载具的限速仍在后面生效。这里从不改车的位置、碰撞体或可见性。
export function pedestrianYieldSpeed(s, person, crossing) {
  const dx = person.x - s.x,
    dz = person.z - s.z;
  const limit = s.cruiseSpeed;
  if (dx * dx + dz * dz > 48 * 48 || Math.abs(s.y - person.y) > 2.5) return limit;
  const ahead = dx * s.fx + dz * s.fz;
  if (ahead <= 0) return limit;
  const lateral = Math.abs(dx * s.rx + dz * s.rz);
  const { halfL, halfW } = s.spec;
  if (ahead <= halfL && lateral >= halfW) return limit;

  if (crossing && !s.run?.isBridge) {
    const { x, z, ux, uz, rx, rz } = crossing;
    const cos = s.fx * ux + s.fz * uz;
    const lane = Math.abs((s.x - x) * rx + (s.z - z) * rz);
    if (Math.abs(cos) >= 0.9 && lane <= crossing.halfW + halfW) {
      const center = ((x - s.x) * ux + (z - s.z) * uz) * Math.sign(cos);
      const nose = center - halfL * Math.abs(cos) - halfW * Math.abs(s.rx * ux + s.rz * uz);
      const line = crossing.isCustom ? Math.max(-crossing.uMin, crossing.uMax) : 2.55;
      // 留出车速平滑下降的余量。若行人正好从车侧走来而车头已越过停线，
      // 只有整条行人路线在车身前方时才制动，避免人车相互等候。
      // 按 easeTrafficSpeed 的指数减速曲线，当前速度除以衰减率是刹停距离的上界。
      if (nose > line || ahead - halfL > 0.45 + s.speed / BRAKE_RATE) {
        const gap = nose - line - 0.75;
        if (gap <= 0.05 || ahead <= 6.5) return 0;
        return computeYieldSpeed(s, person.x, person.z, 1.85, Math.min(limit, gap * 1.35));
      }
      if (lateral >= halfW + 0.32) return limit;
    }
  }
  return computeYieldSpeed(s, person.x, person.z, 1.85, limit);
}

export function easeTrafficSpeed(current, target, dt) {
  const factor = Math.min(1, dt * (target < current ? BRAKE_RATE : 4.5));
  const next = current + (target - current) * factor;
  return target === 0 && next < 0.04 ? 0 : next;
}
