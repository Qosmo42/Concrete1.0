// Goalkeeper AI. Difficulty 1 (easy) .. 5 (hard): faster reaction, smaller dive error.
import { KEEPER, MOVE } from "../game/config.js";
import { clamp } from "../core/math.js";

export function createKeeperAI(keeper, goal, { difficulty = 1, rng } = {}) {
  const out = goal.center.z < 0 ? -1 : 1; // +1: goal at +Z, keeper faces -Z
  const homeFacing = out > 0 ? Math.PI : 0;
  let level = clamp(Math.round(difficulty), 1, 5);
  let shot = null; // { t, decided }
  let holdT = 0;

  const lineZ = () => goal.center.z - out * KEEPER.LINE_OFFSET;
  // Keeper's own left as a world X sign (facing +Z: own left is +X).
  const ownLeftX = () => Math.cos(keeper.facing);

  function reset() {
    shot = null;
    holdT = 0;
    keeper.holding = false;
    keeper.place(goal.center.x, lineZ(), homeFacing);
  }

  function predictCrossing(ball, planeZ) {
    const b = ball.clone();
    const dt = 1 / 120;
    for (let t = 0; t < KEEPER.PREDICT_TIME; t += dt) {
      b.integrate(dt);
      if ((b.pos.z - planeZ) * out >= 0) return { x: b.pos.x, y: b.pos.y, t };
    }
    return null;
  }

  function decide(ctx) {
    const hit = predictCrossing(ctx.ball, keeper.pos.z);
    if (!hit) return;
    const err = (rng ? rng.gauss() : 0) * KEEPER.AIM_ERROR[level - 1];
    const px = hit.x + err;
    const dx = px - keeper.pos.x;
    if (Math.abs(dx) < KEEPER.STAND_REACH && hit.y < KEEPER.STAND_HEIGHT) {
      keeper.startAction("keeper_catch");
      return;
    }
    const side = Math.sign(dx) || 1;
    const name = side * ownLeftX() > 0 ? "keeper_dive_left" : "keeper_dive_right";
    const slide = side * clamp(Math.abs(dx) - KEEPER.ARM_REACH * KEEPER.DIVE_REACH_SHARE, 0, KEEPER.DIVE_MAX);
    keeper.startAction(name, { slide, slideStart: KEEPER.DIVE_START, slideEnd: KEEPER.DIVE_END });
    keeper.diveSide = side;
  }

  // Does the keeper reach the ball as it passes 0.5 m in front of him?
  function checkSave(ctx) {
    const ball = ctx.ball;
    if (ball.held) return;
    const planeZ = keeper.pos.z - out * KEEPER.SAVE_PLANE;
    const before = (ball.prev.z - planeZ) * out;
    const after = (ball.pos.z - planeZ) * out;
    if (!(before < 0 && after >= 0)) return;
    const bx = ball.pos.x;
    const by = ball.pos.y;
    const kx = keeper.pos.x;
    const a = keeper.action;
    let reached;
    if (a && a.name.startsWith("keeper_dive") && a.t >= KEEPER.DIVE_START) {
      const s = keeper.diveSide || 1;
      const back = kx - s * KEEPER.DIVE_BODY_BACK;
      const front = kx + s * (KEEPER.ARM_REACH + KEEPER.DIVE_BODY);
      const lo = Math.min(back, front);
      const hi = Math.max(back, front);
      reached = bx >= lo && bx <= hi && by < KEEPER.DIVE_HEIGHT;
    } else {
      reached = Math.abs(bx - kx) < KEEPER.STAND_REACH && by < KEEPER.STAND_HEIGHT;
    }
    if (!reached) return;
    const speed = ball.vel.length();
    if (speed < KEEPER.CATCH_SPEED) {
      ball.vel.set(0, 0, 0);
      ball.spin.set(0, 0, 0);
      ball.held = keeper;
      keeper.holding = true;
      holdT = 0;
      if (!keeper.action) keeper.startAction("keeper_catch");
      ctx.emit("save", { keeper, caught: true, speed });
    } else {
      const s = Math.sign(bx - kx) || keeper.diveSide || 1;
      ball.vel.z = -ball.vel.z * KEEPER.PARRY_KEEP;
      ball.vel.x += s * KEEPER.PARRY_SIDE;
      ball.vel.y = Math.abs(ball.vel.y) * KEEPER.PARRY_UP_KEEP + KEEPER.PARRY_UP;
      ball.pos.z = planeZ - out * 0.02;
      ctx.emit("save", { keeper, caught: false, speed });
    }
    ctx.touch(keeper);
    shot = null;
  }

  function update(dt, ctx) {
    const ball = ctx.ball;
    if (keeper.holding) {
      holdT += dt;
      ball.pos.set(keeper.pos.x + Math.sin(keeper.facing) * KEEPER.HOLD_AHEAD, KEEPER.HOLD_HEIGHT, keeper.pos.z + Math.cos(keeper.facing) * KEEPER.HOLD_AHEAD);
      ball.prev.copy(ball.pos);
      keeper.move(dt, { x: 0, z: 0, keepFacing: true });
      return;
    }
    const towardGoal = ball.vel.z * out;
    const incoming = !ball.held && !ctx.owner && towardGoal > KEEPER.SHOT_MIN_SPEED;
    if (incoming && !shot) shot = { t: 0, decided: false };
    if (!incoming && shot && !keeper.action) shot = null;

    let intent = { x: 0, z: 0, keepFacing: true };
    if (shot) {
      shot.t += dt;
      if (!shot.decided && shot.t >= KEEPER.REACTION[level - 1]) {
        shot.decided = true;
        if (!keeper.action) decide(ctx);
      }
    } else if (!keeper.action) {
      // Stand on the line between the ball and the goal center.
      const gz = goal.center.z;
      const dz = ball.pos.z - gz;
      const t = Math.abs(dz) > KEEPER.MIN_BALL_DEPTH ? (lineZ() - gz) / dz : 0;
      const tx = clamp(goal.center.x + (ball.pos.x - goal.center.x) * t, goal.center.x - goal.width / 2 + 0.5, goal.center.x + goal.width / 2 - 0.5);
      const dx = tx - keeper.pos.x;
      const dzLine = lineZ() - keeper.pos.z;
      const k = KEEPER.MOVE_SPEED / MOVE.JOG;
      intent = { x: clamp(dx * KEEPER.STEP_GAIN, -1, 1) * k, z: clamp(dzLine * KEEPER.STEP_GAIN, -1, 1) * k, keepFacing: true };
      keeper.facing = homeFacing;
    }
    keeper.move(dt, intent);
    checkSave(ctx);
  }

  return {
    keeper,
    goal,
    get difficulty() {
      return level;
    },
    setDifficulty(n) {
      level = clamp(Math.round(n), 1, 5);
    },
    reset,
    update,
  };
}
