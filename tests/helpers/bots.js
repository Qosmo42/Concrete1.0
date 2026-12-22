// Simple bots that play the M1 levels through the same input the player uses.
import { steer } from "./headless.js";

const hdist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// Hold the shoot button for `hold` seconds, then release.
function shooter(ctx) {
  let until = -1;
  return {
    get active() {
      return until >= 0;
    },
    start(hold) {
      until = ctx.time + hold;
      ctx.input.setVirtual({ shoot: true });
    },
    tick() {
      if (until >= 0 && ctx.time >= until) {
        ctx.input.setVirtual({ shoot: false });
        until = -1;
      }
    },
  };
}

// Level 1: run to the ball, dribble to the away goal, shoot from close range.
export function streetBot(ctx) {
  const shot = shooter(ctx);
  const goal = ctx.world.goals.find((g) => g.side === "away");
  return () => {
    shot.tick();
    if (shot.active) return;
    const h = ctx.human;
    const b = ctx.ball.pos;
    if (h.hasBall) {
      steer(ctx, goal.center.x - h.pos.x, goal.center.z - h.pos.z, true);
      if (hdist(h.pos, goal.center) < 8) shot.start(0.3);
    } else {
      // Come at the ball from behind (from the side away from the goal).
      const tx = b.x;
      const tz = b.z - 0.6;
      const behind = h.pos.z < b.z;
      steer(ctx, (behind ? b.x : tx + 1.2) - h.pos.x, (behind ? b.z : tz) - h.pos.z, true);
    }
  };
}

// Level 2: steer so the BALL goes through each gate: approach below it, exit above it.
export function slalomBot(ctx, level) {
  return () => {
    const g = level.gates[level.s.next];
    if (!g) return steer(ctx, 0, 0);
    const b = ctx.ball.pos;
    let tx = g.x;
    let tz;
    if (b.z < g.z - 1.0) tz = Math.abs(b.x - g.x) < 0.5 ? g.z + 1.5 : g.z - 2.0;
    else if (b.z < g.z + 0.5 && Math.abs(b.x - g.x) < 0.7) tz = g.z + 1.5;
    else tz = g.z - 3; // went past it on the wrong side: come back below the gate
    steer(ctx, tx - b.x, tz - b.z, false);
  };
}

// Level 3: line up behind the ball toward a corner, run in and strike.
export function penaltyBot(ctx, { corners = [2.6, -2.6, 2.4, -2.8, 2.7], hold = 0.55 } = {}) {
  const shot = shooter(ctx);
  const goal = ctx.world.goals.find((g) => g.side === "away");
  let kicks = 0;
  let lastKick = -9;
  return () => {
    shot.tick();
    if (shot.active) return;
    const h = ctx.human;
    const b = ctx.ball.pos;
    if (ctx.ball.held || ctx.ball.vel.length() > 0.5 || ctx.time - lastKick < 1.2) return steer(ctx, 0, 0);
    const tx = goal.center.x + corners[kicks % corners.length];
    const dx = tx - b.x;
    const dz = goal.center.z - b.z;
    const m = Math.hypot(dx, dz);
    const ax = b.x - (dx / m) * 1.0; // run-up spot behind the ball
    const az = b.z - (dz / m) * 1.0;
    const aimFacing = Math.atan2(dx, dz);
    const facingErr = Math.abs(Math.atan2(Math.sin(h.facing - aimFacing), Math.cos(h.facing - aimFacing)));
    if (hdist(h.pos, { x: ax, z: az }) > 0.25 && hdist(h.pos, b) > 0.95) steer(ctx, ax - h.pos.x, az - h.pos.z);
    else if (facingErr > 0.05 || hdist(h.pos, b) > 0.95) steer(ctx, dx * 0.4, dz * 0.4);
    else {
      steer(ctx, dx, dz);
      shot.start(hold);
      kicks++;
      lastKick = ctx.time;
    }
  };
}
