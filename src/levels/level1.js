// Level 1: Street Start. Score 3 goals in 60 s into an empty goal.
import { LEVELS, RULES } from "../game/config.js";
import { starsByTime } from "../game/stars.js";

const C = LEVELS[1];

export function stars({ goals, seconds }) {
  return starsByTime(goals >= C.goals, seconds, C.star2, C.star3);
}

export default {
  id: 1,
  name: "Street Start",
  env: "street",
  weather: "day",
  objective: `Score ${C.goals} goals in ${C.time} seconds`,

  async setup(ctx) {
    this.ctx = ctx;
    this.s = { left: C.time, used: 0, goals: 0, done: false, won: false };
    this.player = await ctx.spawnPlayer({ team: "home", x: 0, z: C.startZ, facing: 0 });
    ctx.setHuman(this.player);
    this.kickoff();
    ctx.on("goal", (g) => {
      if (this.s.done) return;
      if (g.side === "away") {
        this.s.goals++;
        ctx.toast("GOAL!");
      } else ctx.toast("Own goal");
      ctx.after(RULES.GOAL_PAUSE, () => {
        if (!this.s.done) this.kickoff();
      });
    });
    ctx.hud.setObjective(this.name, this.objective);
    this.hud();
  },

  kickoff() {
    const x = this.ctx.rng.range(-C.kickoffX, C.kickoffX);
    this.ctx.resetBall(x, C.kickoffZ);
    this.player.place(x, C.kickoffZ - C.playerBehind, 0);
  },

  hud() {
    this.ctx.hud.setStat(`Goals ${this.s.goals}/${C.goals}`);
  },

  update(dt) {
    const s = this.s;
    if (s.done) return;
    s.left = Math.max(0, s.left - dt);
    s.used += dt;
    this.ctx.setClock(s.goals, 0, s.left);
    if (s.goals >= C.goals) {
      s.done = true;
      s.won = true;
    } else if (s.left <= 0) s.done = true;
    this.hud();
  },

  result() {
    const s = this.s;
    if (!s) return { done: false, won: false, stars: 0 };
    return {
      done: s.done,
      won: s.won,
      stars: s.done ? stars({ goals: s.goals, seconds: s.used }) : 0,
      summary: `${s.goals} goals · ${s.used.toFixed(1)} s`,
    };
  },
};
