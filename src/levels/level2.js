// Level 2: Cone Slalom. Dribble through 8 cone gates in order.
// Ball more than 3 m from the player = back to the last gate.
import { LEVELS } from "../game/config.js";
import { starsByTime } from "../game/stars.js";

const C = LEVELS[2];
const hdist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export function stars({ finished, seconds }) {
  return starsByTime(finished, seconds, C.star2, C.star3);
}

export function gateLayout() {
  return Array.from({ length: C.gates }, (_, i) => ({ x: (i % 2 ? 1 : -1) * C.offsetX, z: C.firstZ + i * C.gapZ }));
}

// Did the ball cross gate g between two positions, going toward +Z, between the cones?
export function crossedGate(prev, pos, g) {
  return prev.z < g.z && pos.z >= g.z && Math.abs(pos.x - g.x) < C.gateWidth / 2;
}

export default {
  id: 2,
  name: "Cone Slalom",
  env: "training",
  weather: "day",
  objective: `Dribble through the ${C.gates} gates in order`,

  async setup(ctx) {
    this.ctx = ctx;
    this.gates = gateLayout();
    this.s = { t: 0, next: 0, done: false, won: false, resets: 0 };
    for (const g of this.gates) {
      await ctx.spawnProp("cone", g.x - C.gateWidth / 2, g.z);
      await ctx.spawnProp("cone", g.x + C.gateWidth / 2, g.z);
    }
    this.player = await ctx.spawnPlayer({ team: "home", x: 0, z: C.firstZ - C.startBack, facing: 0 });
    ctx.setHuman(this.player);
    this.respawn();
    ctx.on("out", () => this.backToGate("Out of the pitch"));
    ctx.hud.setObjective(this.name, this.objective);
  },

  start() {
    return this.s.next > 0 ? { ...this.gates[this.s.next - 1], z: this.gates[this.s.next - 1].z + C.pastGate } : { x: 0, z: C.firstZ - C.startBack };
  },

  respawn() {
    const at = this.start();
    this.player.place(at.x, at.z, 0);
    this.ctx.resetBall(at.x, at.z + C.ballAhead);
  },

  backToGate(msg) {
    if (this.s.done) return;
    this.s.resets++;
    this.ctx.toast(this.s.next > 0 ? `${msg}: back to gate ${this.s.next}` : `${msg}: back to the start`);
    this.respawn();
  },

  update(dt) {
    const s = this.s;
    if (s.done) return;
    s.t += dt;
    const ball = this.ctx.ball;
    const g = this.gates[s.next];
    if (g && crossedGate(ball.prev, ball.pos, g)) {
      s.next++;
      if (s.next >= C.gates) {
        s.done = true;
        s.won = true;
        this.ctx.toast("Finished!");
      } else this.ctx.toast(`Gate ${s.next}/${C.gates}`);
    }
    if (!s.done && hdist(ball.pos, this.player.pos) > C.loseDistance) this.backToGate("Ball too far");
    if (!s.done && s.t >= C.timeLimit) s.done = true;
    this.ctx.setClock(s.next, C.gates, s.t);
    this.ctx.hud.setStat(`Gate ${s.next}/${C.gates}`);
  },

  result() {
    const s = this.s;
    if (!s) return { done: false, won: false, stars: 0 };
    return {
      done: s.done,
      won: s.won,
      stars: s.done ? stars({ finished: s.won, seconds: s.t }) : 0,
      summary: s.won ? `Finished in ${s.t.toFixed(1)} s` : `${s.next}/${C.gates} gates`,
    };
  },
};
