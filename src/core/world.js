// Static colliders around the ball: posts, crossbar, net, street walls, players.
// Goal rule: the WHOLE ball is past the goal line, between the posts, under the bar.
import { Vector3 } from "three";
import { STREET_WALL_MARGIN } from "../contracts/visual-api.js";
import { BALL, PLAYER } from "../game/config.js";

const R = BALL.RADIUS;
const PR = BALL.POST_RADIUS;
const q = new Vector3();
const n = new Vector3();

const outOf = (goal) => (goal.center.z < 0 ? -1 : 1);

export function isGoal(pos, goal) {
  const past = (pos.z - goal.center.z) * outOf(goal);
  return past > R && Math.abs(pos.x - goal.center.x) < goal.width / 2 && pos.y < goal.height;
}

function bounceOff(ball, normal, restitution, type, extra) {
  const vn = ball.vel.dot(normal);
  if (vn < 0) {
    ball.vel.addScaledVector(normal, -(1 + restitution) * vn);
    ball.events.push({ type, speed: -vn, ...extra });
  }
}

function collidePost(ball, x, z, height) {
  const p = ball.pos;
  if (p.y > height + R) return;
  const dx = p.x - x;
  const dz = p.z - z;
  const d = Math.hypot(dx, dz);
  const min = R + PR;
  if (d >= min || d < 1e-9) return;
  n.set(dx / d, 0, dz / d);
  p.x = x + n.x * min;
  p.z = z + n.z * min;
  bounceOff(ball, n, BALL.RESTITUTION_POST, "post");
}

function collideBar(ball, goal) {
  const p = ball.pos;
  if (Math.abs(p.x - goal.center.x) > goal.width / 2) return;
  const dy = p.y - goal.height;
  const dz = p.z - goal.center.z;
  const d = Math.hypot(dy, dz);
  const min = R + PR;
  if (d >= min || d < 1e-9) return;
  n.set(0, dy / d, dz / d);
  p.y = goal.height + n.y * min;
  p.z = goal.center.z + n.z * min;
  bounceOff(ball, n, BALL.RESTITUTION_POST, "post");
}

function collideNet(ball, goal, dt) {
  const p = ball.pos;
  const out = outOf(goal);
  const halfW = goal.width / 2;
  const zIn = (p.z - goal.center.z) * out;
  const inside = zIn > 0 && zIn < goal.depth + R && Math.abs(p.x - goal.center.x) < halfW && p.y < goal.height;
  if (!inside) return;
  const prevIn = (ball.prev.z - goal.center.z) * out;
  const prevInside = prevIn > 0 && Math.abs(ball.prev.x - goal.center.x) < halfW && ball.prev.y < goal.height;
  if (!prevInside && prevIn > 0) {
    // Came in through the side, top or back netting: keep it out.
    if (Math.abs(ball.prev.x - goal.center.x) >= halfW) {
      p.x = ball.prev.x;
      ball.vel.x *= -BALL.NET_SIDE_RESTITUTION;
    } else if (ball.prev.y >= goal.height) {
      p.y = ball.prev.y;
      ball.vel.y *= -BALL.NET_SIDE_RESTITUTION;
    } else {
      p.z = ball.prev.z;
      ball.vel.z *= -BALL.NET_SIDE_RESTITUTION;
    }
    ball.events.push({ type: "net", outside: true });
    return;
  }
  // Inside the net: it soaks up the speed and the ball drops.
  const k = Math.exp(-BALL.NET_DAMPING * dt);
  ball.vel.x *= k;
  ball.vel.z *= k;
  if (ball.vel.y > 0) ball.vel.y *= k;
  ball.spin.multiplyScalar(k);
  if (zIn > goal.depth - R) {
    p.z = goal.center.z + out * (goal.depth - R);
    if (ball.vel.z * out > 0) {
      ball.events.push({ type: "net", speed: Math.abs(ball.vel.z), side: goal.side });
      ball.vel.z *= -BALL.NET_BACK_RESTITUTION;
    }
  }
  const lim = halfW - R;
  if (Math.abs(p.x - goal.center.x) > lim) {
    const s = Math.sign(p.x - goal.center.x);
    p.x = goal.center.x + s * lim;
    if (ball.vel.x * s > 0) ball.vel.x *= -BALL.NET_SIDE_RESTITUTION;
  }
  if (p.y > goal.height - R) {
    p.y = goal.height - R;
    if (ball.vel.y > 0) ball.vel.y = 0;
  }
}

export function createWorld(env, { street = false } = {}) {
  const L = env.pitch.length;
  const W = env.pitch.width;
  const goals = env.goals.map((g) => ({ ...g, center: { ...g.center } }));
  const wallX = W / 2 + STREET_WALL_MARGIN;
  const wallZ = L / 2 + STREET_WALL_MARGIN;

  const inGoalMouth = (p) => goals.some((g) => Math.abs(p.x - g.center.x) < g.width / 2 - R && p.y < g.height && p.z * outOf(g) > 0);

  function collideWalls(ball) {
    const p = ball.pos;
    if (Math.abs(p.x) > wallX - R) {
      const s = Math.sign(p.x);
      p.x = s * (wallX - R);
      n.set(-s, 0, 0);
      bounceOff(ball, n, BALL.RESTITUTION_WALL, "wall");
    }
    if (Math.abs(p.z) > wallZ - R && !inGoalMouth(p)) {
      const s = Math.sign(p.z);
      p.z = s * (wallZ - R);
      n.set(0, 0, -s);
      bounceOff(ball, n, BALL.RESTITUTION_WALL, "wall");
    }
  }

  function collidePlayers(ball, players, ignore) {
    const p = ball.pos;
    const lo = PLAYER.RADIUS;
    const hi = PLAYER.HEIGHT - PLAYER.RADIUS;
    const min = R + PLAYER.RADIUS;
    for (const pl of players) {
      if (ignore && ignore.has(pl)) continue;
      q.set(pl.pos.x, Math.min(hi, Math.max(lo, p.y)), pl.pos.z);
      n.subVectors(p, q);
      const d = n.length();
      if (d >= min || d < 1e-9) continue;
      n.divideScalar(d);
      p.copy(q).addScaledVector(n, min);
      const vr = ball.vel.clone().sub(pl.vel);
      const vn = vr.dot(n);
      if (vn < 0) {
        ball.vel.addScaledVector(n, -(1 + BALL.RESTITUTION_PLAYER) * vn);
        ball.events.push({ type: "player", speed: -vn, player: pl });
      }
    }
  }

  return {
    length: L,
    width: W,
    goals,
    street,
    // Run after ball.integrate(dt).
    collide(ball, players = [], ignore = null, dt = 0) {
      if (ball.held) return;
      for (const g of goals) {
        collidePost(ball, g.center.x - g.width / 2, g.center.z, g.height);
        collidePost(ball, g.center.x + g.width / 2, g.center.z, g.height);
        collideBar(ball, g);
        collideNet(ball, g, dt);
      }
      if (street) collideWalls(ball);
      collidePlayers(ball, players, ignore);
    },
    goalScored(ball) {
      return goals.find((g) => isGoal(ball.pos, g)) || null;
    },
    // Training and stadium: the whole ball left the pitch and it is not a goal.
    isOut(ball) {
      if (street) return false;
      const p = ball.pos;
      const outside = Math.abs(p.x) - R > W / 2 || Math.abs(p.z) - R > L / 2;
      return outside && !this.goalScored(ball) && !goals.some((g) => (p.z - g.center.z) * outOf(g) > 0 && Math.abs(p.x - g.center.x) < g.width / 2 && p.y < g.height);
    },
  };
}
