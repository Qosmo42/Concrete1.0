// A player on the pitch: movement, stamina, actions timed to the animation contact.
import { Vector3 } from "three";
import { ANIMATION_SPEC } from "../contracts/visual-api.js";
import { DRIBBLE, MOVE } from "./config.js";
import { approachAngle, facingX, facingZ } from "../core/math.js";

let nextId = 1;

export class Player {
  constructor({ team = "home", role = "field", name = "", kit = "home_blue", boots = "basic" } = {}) {
    this.id = nextId++;
    this.team = team;
    this.role = role;
    this.name = name;
    this.kit = kit;
    this.boots = boots;
    this.pos = new Vector3();
    this.prev = new Vector3();
    this.vel = new Vector3();
    this.facing = 0; // rotation around Y, 0 = facing +Z
    this.stamina = 1;
    this.exhausted = false;
    this.action = null; // { name, t, contact, duration, fired, onContact, onDone, lunge, side, slide }
    this.cooldowns = { tackle: 0, control: 0 };
    this.hasBall = false;
    this.controlled = false;
    this.anim = { name: "idle", speed: 1 };
    this.visual = null;
  }

  place(x, z, facing = 0) {
    this.pos.set(x, 0, z);
    this.prev.copy(this.pos);
    this.vel.set(0, 0, 0);
    this.facing = facing;
    this.action = null;
  }

  get fx() {
    return facingX(this.facing);
  }

  get fz() {
    return facingZ(this.facing);
  }

  speed() {
    return Math.hypot(this.vel.x, this.vel.z);
  }

  busy() {
    return !!this.action;
  }

  // Start an animation-driven action. onContact runs exactly at the spec contact time.
  startAction(name, { onContact, onDone, lunge = 0, slide = 0, slideStart = 0, slideEnd = 0 } = {}) {
    const spec = ANIMATION_SPEC[name];
    this.action = {
      name,
      t: 0,
      contact: spec.contact ?? -1,
      duration: spec.duration,
      fired: false,
      onContact,
      onDone,
      lunge,
      slide, // keeper dive: sideways root move (meters, signed along world X)
      slideStart,
      slideEnd,
    };
  }

  // intent: { x, z } wished direction on the ground (length 0..1), sprint: bool
  move(dt, intent) {
    this.prev.copy(this.pos);
    for (const k in this.cooldowns) this.cooldowns[k] = Math.max(0, this.cooldowns[k] - dt);

    const mag = Math.min(1, Math.hypot(intent.x, intent.z));
    const wantsSprint = intent.sprint && mag > MOVE.TURN_INPUT;
    if (this.exhausted && this.stamina >= MOVE.STAMINA_RESTART) this.exhausted = false;
    const sprinting = wantsSprint && !this.exhausted && this.stamina > 0;
    if (sprinting) {
      this.stamina = Math.max(0, this.stamina - dt / MOVE.STAMINA_DRAIN_TIME);
      if (this.stamina === 0) this.exhausted = true;
    } else {
      this.stamina = Math.min(1, this.stamina + dt / MOVE.STAMINA_REFILL_TIME);
    }

    let top = this.hasBall ? (sprinting ? MOVE.DRIBBLE_SPRINT : MOVE.DRIBBLE_JOG) : sprinting ? MOVE.SPRINT : MOVE.JOG;
    if (this.action) top *= MOVE.ACTION_SLOW;
    const tx = mag > MOVE.MIN_INPUT ? (intent.x / mag) * top * mag : 0;
    const tz = mag > MOVE.MIN_INPUT ? (intent.z / mag) * top * mag : 0;
    const dvx = tx - this.vel.x;
    const dvz = tz - this.vel.z;
    const dv = Math.hypot(dvx, dvz);
    const rate = (mag > MOVE.MIN_INPUT ? MOVE.ACCEL : MOVE.DECEL) * dt;
    if (dv <= rate) {
      this.vel.x = tx;
      this.vel.z = tz;
    } else {
      this.vel.x += (dvx / dv) * rate;
      this.vel.z += (dvz / dv) * rate;
    }
    if (mag > MOVE.TURN_INPUT && !this.action && !intent.keepFacing) {
      const turn = (this.hasBall ? MOVE.TURN_RATE_BALL : MOVE.TURN_RATE) * dt;
      this.facing = approachAngle(this.facing, Math.atan2(intent.x, intent.z), turn);
    }
    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;
    this.sprinting = sprinting;
    this.stepAction(dt);
  }

  stepAction(dt) {
    const a = this.action;
    if (!a) return;
    const t0 = a.t;
    a.t += dt;
    if (a.lunge) {
      const share = dt / a.duration;
      this.pos.x += this.fx * a.lunge * share;
      this.pos.z += this.fz * a.lunge * share;
    }
    if (a.slide) {
      // Keeper dives move the root sideways between DIVE_START and DIVE_END only.
      const span = a.slideEnd - a.slideStart;
      const from = Math.min(Math.max(t0, a.slideStart), a.slideEnd);
      const to = Math.min(Math.max(a.t, a.slideStart), a.slideEnd);
      if (to > from) this.pos.x += a.slide * ((to - from) / span);
    }
    if (!a.fired && a.contact >= 0 && a.t >= a.contact) {
      a.fired = true;
      if (a.onContact) a.onContact(this);
    }
    if (a.t >= a.duration) {
      this.action = null;
      if (a.onDone) a.onDone(this);
    }
  }

  // Animation name and playback speed for the visual (speed = actualSpeed / refSpeed).
  pickAnimation() {
    if (this.action) return { name: this.action.name, speed: 1 };
    if (this.celebrating) return { name: "celebrate", speed: 1 };
    const s = this.speed();
    if (this.role === "keeper") {
      if (s > MOVE.KEEPER_JOG_SPEED) return { name: "jog", speed: Math.max(DRIBBLE.ANIM_SPEED_MIN, s / ANIMATION_SPEC.jog.refSpeed) };
      return { name: "keeper_ready", speed: 1 };
    }
    if (s < MOVE.IDLE_SPEED) return { name: "idle", speed: 1 };
    if (this.hasBall) return { name: "dribble", speed: Math.max(DRIBBLE.ANIM_SPEED_MIN, s / ANIMATION_SPEC.dribble.refSpeed) };
    if (s > (MOVE.JOG + MOVE.SPRINT) / 2) return { name: "sprint", speed: s / ANIMATION_SPEC.sprint.refSpeed };
    return { name: "jog", speed: Math.max(DRIBBLE.ANIM_SPEED_MIN, s / ANIMATION_SPEC.jog.refSpeed) };
  }
}
