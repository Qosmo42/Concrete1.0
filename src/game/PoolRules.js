// Local table coordinates are metres. Angle 0 points from the kitchen (+z)
// towards the rack. The server resolves every stroke; clients only replay it.
import { TABLE_TURN_MS } from './TableRules.js';
import { POOL_X, POOL_Z, POOL_R as R, POOL_POCKETS } from '../map/landmarks/luobozhou-sunset-bar/ClubTables.js';

const X = POOL_X - R,
  Z = POOL_Z - R,
  D = R * 2;
const HZ = 180,
  STEP = 1 / HZ,
  MAX_STEPS = HZ * 9;
export const POOL_FPS = 60;
export const POOL_WINDUP = 215;
export const POOL_TURN_MS = TABLE_TURN_MS;
export const poolGroup = (n) => (n > 0 && n < 8 ? 1 : n > 8 ? 2 : 0);
export const poolLabel = (g) => (g === 1 ? '全色' : g === 2 ? '花色' : '未分色');
export const poolColor = (n) =>
  [0xfff9ec, 0xffc135, 0x2354c8, 0xe6323a, 0x7a42d6, 0xf77624, 0x058660, 0x91214b][n % 8] || 0xffffff;
const dirAngle = (x, z) => Math.atan2(x, -z);
const pot = (x, z) => {
  if (Math.abs(x) < POOL_X - 0.12) return false;
  for (const p of POOL_POCKETS) {
    if ((p.x - x) ** 2 + (p.z - z) ** 2 < p.r * p.r) return true;
  }
  return false;
};
export function newPoolGame(turn = 0) {
  const balls = [{ x: 0, z: 0.78 }];
  const order = [1, 10, 3, 4, 8, 11, 12, 7, 14, 5, 6, 13, 2, 15, 9];
  let n = 0;
  for (let j = 0; j < 5; j++)
    for (let i = 0; i <= j; i++) {
      balls[order[n++]] = { x: (i - j * 0.5) * (D + 0.00055), z: -0.48 - j * (D + 0.00055) * Math.sqrt(0.75) };
    }
  return { balls, turn, groups: [0, 0], inHand: false, shots: 0, last: null, winner: -1 };
}

export function remaining(balls, g) {
  let count = 0;
  for (let i = 1; i < 16; i++) if (balls[i] && poolGroup(i) === g) count++;
  return count;
}

export function targetGroup(game) {
  const g = game.groups[game.turn];
  return g && !remaining(game.balls, g) ? 8 : g;
}

export function legalFirst(n, g) {
  if (!n) return false;
  if (g === 8) return n === 8;
  return n !== 8 && (!g || g === poolGroup(n));
}

export function freePoolPoint(balls, p, skip = 0) {
  if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.z) || Math.abs(p.x) > X || Math.abs(p.z) > Z || pot(p.x, p.z))
    return false;
  for (let i = 0; i < balls.length; i++) {
    const b = balls[i];
    if (b && i !== skip && (p.x - b.x) ** 2 + (p.z - b.z) ** 2 < (D + 0.0004) ** 2) return false;
  }
  return true;
}

function openPoint(balls, id, z) {
  for (let i = 0; i < 25; i++)
    for (let k = 0; k <= 16; k++) {
      const p = { x: (k % 2 ? -1 : 1) * Math.ceil(k / 2) * 0.083, z: z - Math.sign(z) * 0.083 * i };
      if (freePoolPoint(balls, p, id)) return p;
    }
  throw new Error('pool: no free spot');
}

// Whitelist only player inputs. Never accept client-provided positions for
// other balls, claimed pots, turn assignments or results.
export function poolStroke(game, req) {
  if (
    game.winner !== -1 ||
    !req ||
    !Number.isFinite(req.angle) ||
    Math.abs(req.angle) > 100 ||
    !Number.isFinite(req.power) ||
    req.power < 0.03 ||
    req.power > 1
  )
    return null;
  if (req.place != null && (!game.inHand || !freePoolPoint(game.balls, req.place))) return null;
  const cue = req.place || game.balls[0];
  return { angle: req.angle, power: req.power, place: { x: cue.x, z: cue.z } };
}

// Equal mass impact, inelastic rails, linear rolling drag and a small speed
// dependent loss. At the maximum break velocity a ball moves < one radius
// per step. There is no simulation tick between strokes.
export function rollPool(balls, shot, replay = false) {
  const bodies = balls.map((p, i) => {
    const b = i ? p : shot.place;
    return b ? { x: b.x, z: b.z, u: 0, v: 0 } : null;
  });
  const speed = 0.26 + 6.46 * shot.power;
  bodies[0].u = Math.sin(shot.angle) * speed;
  bodies[0].v = -Math.cos(shot.angle) * speed;
  let first = 0,
    rail = false,
    step = 0,
    lastClick = -12;
  const sunk = [],
    frames = [],
    sounds = [];
  const sample = () => {
    const a = new Float32Array(32);
    for (let i = 0; i < 16; i++) {
      const p = bodies[i];
      a[i * 2] = p ? p.x : NaN;
      a[i * 2 + 1] = p ? p.z : NaN;
    }
    frames.push(a);
  };
  const sound = (kind, v) => {
    if (!replay || (kind !== 'pot' && (step - lastClick < 9 || v < 0.13))) return;
    lastClick = step;
    sounds.push({ kind, at: (step * 1000) / HZ, gain: Math.min(1, 0.24 + Math.abs(v) * 0.35) });
  };
  if (replay) sample();
  while (step < MAX_STEPS) {
    step++;
    let moving = false;
    for (let i = 0; i < 16; i++) {
      const p = bodies[i];
      if (!p || (p.u === 0 && p.v === 0)) continue;
      moving = true;
      p.x += p.u * STEP;
      p.z += p.v * STEP;
      if (pot(p.x, p.z)) {
        sunk.push(i);
        bodies[i] = null;
        sound('pot', 1.8);
        continue;
      }
      if (Math.abs(p.x) > X) {
        sound('rail', Math.abs(p.u));
        p.x = Math.sign(p.x) * X;
        p.u = -Math.sign(p.x) * Math.abs(p.u) * 0.79;
        if (first) rail = true;
      }
      if (Math.abs(p.z) > Z) {
        sound('rail', Math.abs(p.v));
        p.z = Math.sign(p.z) * Z;
        p.v = -Math.sign(p.z) * Math.abs(p.v) * 0.79;
        if (first) rail = true;
      }
      const v = Math.sqrt(p.u * p.u + p.v * p.v),
        m = v > 0.017 ? Math.max(0, 1 - (0.52 / v + 0.24) * STEP) : 0;
      p.u *= m;
      p.v *= m;
    }
    if (!moving) break;
    for (let i = 0; i < 15; i++) {
      const p = bodies[i];
      if (!p) continue;
      for (let j = i + 1; j < 16; j++) {
        const q = bodies[j];
        if (!q) continue;
        const dx = q.x - p.x;
        if (dx > D || dx < -D) continue;
        const dz = q.z - p.z,
          d2 = dx * dx + dz * dz;
        if (d2 >= D * D || d2 === 0) continue;
        const dist = Math.sqrt(d2),
          x = dx / dist,
          z = dz / dist;
        const separation = (D - dist) * 0.5 + 0.000001;
        p.x -= x * separation;
        p.z -= z * separation;
        q.x += x * separation;
        q.z += z * separation;
        const approach = (p.u - q.u) * x + (p.v - q.v) * z;
        if (approach <= 0) continue;
        if (!i && !first) first = j;
        const impulse = approach * 0.974;
        p.u -= impulse * x;
        p.v -= impulse * z;
        q.u += impulse * x;
        q.v += impulse * z;
        sound('ball', approach);
      }
    }
    if (replay && step % 3 === 0) sample();
  }
  if (replay) sample();
  const end = bodies.map((b) => b && { x: Math.max(-X, Math.min(X, b.x)), z: Math.max(-Z, Math.min(Z, b.z)) });
  return { balls: end, first, rail, sunk, frames, sounds, duration: Math.ceil((step * 1000) / HZ) };
}

export function resolvePool(game, roll) {
  const { first, rail, sunk } = roll;
  const balls = roll.balls.slice();
  const who = game.turn,
    other = 1 - who,
    groups = game.groups.slice(),
    goal = targetGroup(game);
  const foul = !balls[0]
    ? '白球落袋'
    : !first
      ? '没碰到球'
      : !legalFirst(first, goal)
        ? '先碰错球'
        : !rail && !sunk.length
          ? '碰球后未碰库'
          : '';
  const firstPot = sunk.find((n) => poolGroup(n));
  const breaking = !game.shots;
  if (!foul && !groups[who] && firstPot) {
    groups[who] = poolGroup(firstPot);
    groups[other] = 3 - groups[who];
  }
  let winner = -1;
  if (!balls[8]) {
    if (breaking) balls[8] = openPoint(balls, 8, -0.69);
    else winner = !foul && goal === 8 ? who : other;
  }
  if (!balls[0]) balls[0] = openPoint(balls, 0, 0.78);
  const keep = !foul && sunk.some((n) => n !== 0 && n !== 8 && poolGroup(n) === groups[who]);
  return {
    balls,
    turn: keep ? who : other,
    groups,
    inHand: !!foul && winner < 0,
    winner,
    shots: game.shots + 1,
    last: { who, first, sunk, foul, keep, breakEight: breaking && sunk.includes(8) },
  };
}

export function poolTimeout(game) {
  return {
    ...game,
    turn: 1 - game.turn,
    inHand: true,
    shots: game.shots + 1,
    last: { who: game.turn, first: 0, sunk: [], foul: '出杆超时', keep: false },
  };
}

// Swept centre of the white ball to the first tangent. Used for the on-cloth
// ghost ball and by the sparring partner, never as a substitute for physics.
export function poolAim(balls, cue, angle) {
  const dx = Math.sin(angle),
    dz = -Math.cos(angle);
  let d = Math.min(dx ? (Math.sign(dx) * X - cue.x) / dx : Infinity, dz ? (Math.sign(dz) * Z - cue.z) / dz : Infinity);
  let id = 0;
  for (let i = 1; i < balls.length; i++) {
    const b = balls[i];
    if (!b) continue;
    const x = b.x - cue.x,
      z = b.z - cue.z;
    const dot = dx * x + dz * z,
      across = x * dz - z * dx;
    if (dot <= 0 || Math.abs(across) >= D) continue;
    const hit = Math.max(0, dot - Math.sqrt(D * D - across * across));
    if (hit < d) {
      d = hit;
      id = i;
    }
  }
  const x = cue.x + dx * d,
    z = cue.z + dz * d;
  const nx = id ? (balls[id].x - x) / D : 0,
    nz = id ? (balls[id].z - z) / D : 0;
  return { id, d, x, z, dx, dz, nx, nz };
}

function clearPath(balls, id, p) {
  const b = balls[id],
    x = p.x - b.x,
    z = p.z - b.z,
    d = x * x + z * z;
  for (let k = 1; k < balls.length; k++) {
    const q = balls[k];
    if (!q || k === id) continue;
    const u = Math.min(1, Math.max(0, ((q.x - b.x) * x + (q.z - b.z) * z) / d));
    if ((q.x - b.x - x * u) ** 2 + (q.z - b.z - z * u) ** 2 < D * D) return false;
  }
  return true;
}

// Choose a visible ball and the contact point opposite an open pocket.
// This partner makes ordinary geometric cuts, has no access to future rolls.
export function planPoolStroke(game, cue = game.balls[0]) {
  if (!game.shots) return { angle: 0, power: 0.92, id: 1 };
  const goal = targetGroup(game),
    balls = game.balls;
  let best = null,
    score = Infinity;
  for (let id = 1; id < 16; id++) {
    const b = balls[id];
    if (!b || !legalFirst(id, goal)) continue;
    const direct = dirAngle(b.x - cue.x, b.z - cue.z);
    const attempt = poolAim(balls, cue, direct);
    const cost = attempt.d + (attempt.id === id ? 8 : 14);
    if (cost < score) {
      score = cost;
      best = { angle: direct, power: 0.48, id };
    }
    for (const pocket of POOL_POCKETS) {
      if (!clearPath(balls, id, pocket)) continue;
      const dx = pocket.x - b.x,
        dz = pocket.z - b.z,
        len = Math.hypot(dx, dz);
      const ax = b.x - (D * dx) / len - cue.x,
        az = b.z - (D * dz) / len - cue.z,
        dist = Math.hypot(ax, az);
      if (dist < 0.01) continue;
      const cosine = (ax * dx + az * dz) / (dist * len);
      if (cosine < 0.48) continue;
      const angle = dirAngle(ax, az),
        hit = poolAim(balls, cue, angle);
      if (hit.id !== id) continue;
      const cost = dist * 0.78 + len * 0.9 + (1 - cosine) * 2.8;
      if (cost >= score) continue;
      score = cost;
      const speed = Math.sqrt(1.55 * dist + (1.58 * len + 0.6) / (cosine * cosine));
      best = { angle, power: Math.max(0.17, Math.min(0.8, (speed - 0.26) / 6.46)), id };
    }
  }
  return best || { angle: 0, power: 0.4, id: 0 };
}
