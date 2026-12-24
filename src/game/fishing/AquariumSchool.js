// 水族箱统一用柜面为参照。游动上限来自真实水面，为鱼鳍、转向及俯仰留出空间。
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
export function swimStart(index, count, halfX, low, high) {
  const cols = Math.ceil(Math.sqrt(count * 1.5));
  const rows = Math.ceil(count / cols);
  const slot = (index * 29) % count;
  const row = Math.floor(slot / cols);
  const n = Math.min(cols, count - row * cols);
  const x = ((slot % cols + .5) * 2 / n - 1) * halfX;
  const y = low + (high - low) * (row + .5) / rows;
  return { x, y, z: (index % 3 - 1) * .052, dir: row % 2 ? -1 : 1 };
}

// 同一层的鱼开始时结伴前进，到水草附近才转向，避免刚进房时两侧鱼群同时冲向正中。
function nextTarget(a, halfX, low, high) {
  const p = a.pos;
  const seed = a.slot * 5.1 + 1.7 + (a.turns || 0) * 1.23;
  a.turns = (a.turns || 0) + 1;
  const bottom = a.artType === 'snail';
  const lowSwimmer = a.artType === 'turtle' || a.artType === 'shrimp';
  let dir = a.heading || Math.sign(a.vel.x) || 1;
  if (dir * p.x > halfX - .22) dir *= -1;
  a.heading = dir;
  const x = dir * halfX * (.84 + .15 * Math.sin(seed * 5.4));
  const y = bottom ? low - .072 + Math.sin(4.3 * seed) * .018
    : lowSwimmer ? low + .11 + Math.sin(seed * 3.1) * .098
    : clamp(a.preferredY + Math.sin(seed * 9.7) * .087, low + .01, high - .01);
  a.target.set(x, y, .069 * Math.sin(seed * 7.4));
  a.retargetTimer = 2.6 + 1.3 * Math.cos(seed * 3.19);
}

export function swimStep(agents, index, dt, pellet, halfX, low, high) {
  const a = agents[index], p = a.pos, v = a.vel;
  const bottom = a.artType === 'snail';
  const min = bottom ? low - .087 : low;
  const max = bottom ? low - .023 : high;
  const feed = !!pellet;
  if (feed) {
    a.excitement = Math.min(1, a.excitement + dt * 2.2);
    a.retargetTimer = 0;
  } else {
    a.excitement = Math.max(0, a.excitement - dt * .55);
    a.retargetTimer -= dt;
    if (a.retargetTimer <= 0 || (a.target.x - p.x) * a.heading <= .07) nextTarget(a, halfX, low, high);
  }
  const target = pellet || a.target;
  const speed = a.cruiseSpeed * (feed ? 1.85 : 1 + a.excitement * .45);
  const dx = target.x - p.x, dy = clamp(target.y, min, max) - p.y, dz = target.z - p.z;
  const k = speed / Math.max(.04, Math.hypot(dx, dy, dz));
  let vx = dx * k, vy = dy * k, vz = dz * k;

  // 用短时预测优先避开前方鱼，在观赏方向留足上下错位，远近不同也不会长时间重合。
  const width = (halfX > .78 ? .32 : .28) * (feed ? .75 : 1);
  const height = feed ? .11 : .15;
  const look = feed ? .08 : .28;
  for (let j = 0; j < agents.length; j++) {
    if (j === index) continue;
    const b = agents[j];
    const x = (p.x - b.pos.x + look * (v.x - b.vel.x)) / width;
    if (Math.abs(x) >= 1) continue;
    let y = (p.y - b.pos.y + look * (v.y - b.vel.y)) / height;
    if (Math.abs(y) >= 1) continue;
    const z = (p.z - b.pos.z) / .55;
    const d2 = x*x + y*y + z*z;
    if (d2 >= 1) continue;
    if (Math.abs(y) < .16) y = p.y === b.pos.y ? Math.sign(index - j) * .16 : Math.sign(p.y - b.pos.y) * .16;
    const d = Math.max(.12, Math.sqrt(d2));
    const force = Math.min(1, .69 * (1 - d) / d);
    vx += x * force;
    vy += y * force * 1.3;
    vz += z * force * .18;
  }
  const steer = Math.min(1, dt * (feed ? 4.5 : 3.25));
  v.x += (vx - v.x) * steer;
  v.y += (vy - v.y) * steer;
  v.z += (vz - v.z) * steer;
  const scale = Math.min(1, speed * 1.28 / Math.max(.001, v.length()));
  v.multiplyScalar(scale);
  p.addScaledVector(v, dt);
  if (Math.abs(p.x) > halfX) {
    p.x = clamp(p.x, -halfX, halfX);
    v.x *= -.65;
    a.heading = -Math.sign(p.x);
    a.retargetTimer = 0;
  }
  if (p.y < min || p.y > max) {
    p.y = clamp(p.y, min, max);
    v.y *= -.45;
  }
  if (Math.abs(p.z) > .09) {
    p.z = clamp(p.z, -.09, .09);
    v.z *= -.5;
  }
}

