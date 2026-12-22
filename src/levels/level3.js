// Level 3: Penalties. 5 penalties, the keeper gets harder each shot (difficulty 1 -> 5).
import { createKeeperAI } from "../ai/keeper.js";
import { KEEPER, LEVELS } from "../game/config.js";
import { starsByCount } from "../game/stars.js";

const C = LEVELS[3];
const hdist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export function stars({ goals }) {
  return starsByCount(goals, C.star1, C.star2, C.star3);
}

export default {
  id: 3,
  name: "Penalties",
  env: "training",
  weather: "day",
  objective: `Score at least ${C.star1} of ${C.kicks} penalties`,

  async setup(ctx) {
    this.ctx = ctx;
    this.goal = ctx.world.goals.find((g) => g.side === "away");
    this.spot = { x: 0, z: this.goal.center.z - C.spot };
    this.s = { kick: 0, goals: 0, results: [], phase: "ready", t: 0, done: false, won: false };
    this.player = await ctx.spawnPlayer({ team: "home", x: 0, z: this.spot.z - C.runUp, facing: 0 });
    ctx.setHuman(this.player);
    this.keeper = await ctx.spawnPlayer({ team: "away", role: "keeper", x: 0, z: this.goal.center.z - KEEPER.LINE_OFFSET, facing: Math.PI });
    this.ai = createKeeperAI(this.keeper, this.goal, { difficulty: 1, rng: ctx.rng });
    ctx.addAI(this.ai);
    ctx.setRules({ dribble: false }); // the ball stays on the spot until it is struck
    const live = () => this.s.phase === "flight" || this.s.phase === "saved";
    ctx.on("kick", (e) => {
      if (this.s.phase === "ready" && e.player === this.player) {
        this.s.phase = "flight";
        this.s.t = 0;
      }
    });
    ctx.on("goal", (g) => {
      if (g.side === "away" && live()) this.resolve("goal");
    });
    ctx.on("save", () => {
      if (this.s.phase === "flight") {
        this.s.phase = "saved";
        this.s.t = 0;
      }
    });
    ctx.on("out", () => {
      if (live()) this.resolve(this.s.phase === "saved" ? "saved" : "miss");
    });
    ctx.hud.setObjective(this.name, this.objective);
    this.setupKick();
  },

  setupKick() {
    const s = this.s;
    s.phase = "ready";
    s.t = 0;
    this.ai.setDifficulty(s.kick + 1);
    this.ai.reset();
    this.ctx.resetBall(this.spot.x, this.spot.z);
    this.player.place(this.spot.x, this.spot.z - C.runUp, 0);
    this.hud();
  },

  resolve(outcome) {
    const s = this.s;
    if (!(s.phase === "flight" || s.phase === "saved")) return;
    s.phase = "over";
    s.results.push(outcome);
    if (outcome === "goal") s.goals++;
    this.ctx.toast(outcome === "goal" ? "GOAL!" : outcome === "saved" ? "Saved!" : "Missed!");
    s.kick++;
    this.hud();
    this.ctx.after(C.restPause, () => {
      if (s.kick >= C.kicks) {
        s.done = true;
        s.won = s.goals >= C.star1;
      } else this.setupKick();
    });
  },

  hud() {
    const marks = this.s.results.map((r) => (r === "goal" ? "●" : "○")).join(" ");
    this.ctx.hud.setStat(`Penalty ${Math.min(this.s.kick + 1, C.kicks)}/${C.kicks}  ${marks}`);
  },

  update(dt) {
    const s = this.s;
    if (s.done) return;
    const ball = this.ctx.ball;
    if (s.phase === "ready") {
      s.t += dt;
      if (hdist(ball.pos, this.spot) > C.offSpot) {
        s.phase = "flight"; // pushed off the spot without a kick: that is the attempt
        s.t = 0;
      } else if (s.t > C.takeTime) {
        s.phase = "flight"; // took too long: counts as a miss
        this.resolve("miss");
      }
    }
    if (s.phase === "flight" || s.phase === "saved") {
      s.t += dt;
      const still = ball.held || ball.vel.length() < C.stillSpeed;
      if (s.phase === "saved" && s.t > C.savedWait) this.resolve("saved");
      else if (s.phase === "flight" && ((s.t > C.settleTime && still) || s.t > C.kickTimeout)) this.resolve("miss");
    }
    this.ctx.setClock(s.goals, s.kick - s.goals, null);
  },

  result() {
    const s = this.s;
    if (!s) return { done: false, won: false, stars: 0 };
    return {
      done: s.done,
      won: s.won,
      stars: s.done ? stars({ goals: s.goals }) : 0,
      summary: `${s.goals}/${C.kicks} penalties scored`,
    };
  },
};
