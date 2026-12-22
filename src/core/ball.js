// Ball physics (own implementation, no physics library).
import { Vector3 } from "three";
import { BALL } from "../game/config.js";

const R = BALL.RADIUS;
const tmp = new Vector3();
const rollSpin = new Vector3();

export class Ball {
  constructor() {
    this.pos = new Vector3(0, R, 0);
    this.vel = new Vector3();
    this.spin = new Vector3(); // angular velocity, rad/s (world axes)
    this.prev = this.pos.clone(); // position at the start of the last step
    this.rain = false;
    this.held = null; // a keeper holding the ball
    this.events = []; // { type: "bounce" | "post" | "wall" | "net" | "player", speed, ... }
  }

  place(x, z, y = R) {
    this.pos.set(x, y, z);
    this.prev.copy(this.pos);
    this.vel.set(0, 0, 0);
    this.spin.set(0, 0, 0);
    this.held = null;
  }

  get airborne() {
    return this.pos.y > R + 0.005 || this.vel.y > 0.05;
  }

  horizontalSpeed() {
    return Math.hypot(this.vel.x, this.vel.z);
  }

  // Advance the ball through the air or along the grass by dt seconds.
  integrate(dt) {
    const p = this.pos;
    const v = this.vel;
    const w = this.spin;
    this.prev.copy(p);
    if (this.held) return;

    if (this.airborne) {
      v.y -= BALL.GRAVITY * dt;
      const s = v.length();
      v.addScaledVector(v, -BALL.DRAG_K * s * dt);
      tmp.crossVectors(w, v); // Magnus: spin x velocity
      v.addScaledVector(tmp, BALL.MAGNUS_K * dt);
      w.multiplyScalar(Math.max(0, 1 - BALL.SPIN_DECAY_AIR * dt));
    } else {
      // Rolling: constant rolling resistance plus air drag, no Magnus on the grass.
      v.y = 0;
      p.y = R;
      const sh = Math.hypot(v.x, v.z);
      if (sh > 0) {
        const decel = BALL.ROLL_DECEL * (this.rain ? BALL.ROLL_DECEL_RAIN_FACTOR : 1) + BALL.DRAG_K * sh * sh;
        const ns = Math.max(0, sh - decel * dt);
        const k = ns / sh;
        v.x *= k;
        v.z *= k;
      }
      // Spin moves toward pure rolling: w = up x v / R.
      rollSpin.set(v.z / R, 0, -v.x / R);
      const a = Math.min(1, BALL.ROLL_SPIN_ALIGN * dt);
      w.x += (rollSpin.x - w.x) * a;
      w.z += (rollSpin.z - w.z) * a;
      w.y *= Math.max(0, 1 - BALL.SPIN_DECAY_GROUND_Y * dt);
    }

    p.addScaledVector(v, dt);

    if (p.y < R) {
      p.y = R;
      if (v.y < 0) {
        const impact = -v.y;
        if (impact > BALL.SETTLE_SPEED) {
          v.y = impact * (this.rain ? BALL.RESTITUTION_RAIN : BALL.RESTITUTION_GRASS);
          v.x *= BALL.BOUNCE_KEEP_HORIZONTAL;
          v.z *= BALL.BOUNCE_KEEP_HORIZONTAL;
          this.events.push({ type: "bounce", speed: impact });
        } else {
          v.y = 0;
        }
      }
    }
  }

  // Copy for prediction (keeper AI). Events are not copied.
  clone() {
    const b = new Ball();
    b.pos.copy(this.pos);
    b.vel.copy(this.vel);
    b.spin.copy(this.spin);
    b.prev.copy(this.prev);
    b.rain = this.rain;
    return b;
  }
}
