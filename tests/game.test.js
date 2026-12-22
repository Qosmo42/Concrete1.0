import { describe, expect, it } from "vitest";
import { PITCH_SIZE } from "../src/contracts/visual-api.js";
import { Ball } from "../src/core/ball.js";
import { createFixedStep } from "../src/core/loop.js";
import { createWorld } from "../src/core/world.js";
import { PHYSICS } from "../src/game/config.js";
import { stars as stars1 } from "../src/levels/level1.js";
import { crossedGate, gateLayout, stars as stars2 } from "../src/levels/level2.js";
import { stars as stars3 } from "../src/levels/level3.js";
import { penaltyBot, slalomBot, streetBot } from "./helpers/bots.js";
import { headlessMatch, run } from "./helpers/headless.js";

describe("stars", () => {
  it("level 1: 3 goals, faster than 40 s / 25 s for more stars", () => {
    expect(stars1({ goals: 3, seconds: 20 })).toBe(3);
    expect(stars1({ goals: 3, seconds: 25 })).toBe(2);
    expect(stars1({ goals: 3, seconds: 39.9 })).toBe(2);
    expect(stars1({ goals: 3, seconds: 55 })).toBe(1);
    expect(stars1({ goals: 2, seconds: 10 })).toBe(0);
  });
  it("level 2: finish, faster than 35 s / 25 s for more stars", () => {
    expect(stars2({ finished: true, seconds: 24 })).toBe(3);
    expect(stars2({ finished: true, seconds: 30 })).toBe(2);
    expect(stars2({ finished: true, seconds: 80 })).toBe(1);
    expect(stars2({ finished: false, seconds: 10 })).toBe(0);
  });
  it("level 3: 3 / 4 / 5 penalties", () => {
    expect(stars3({ goals: 5 })).toBe(3);
    expect(stars3({ goals: 4 })).toBe(2);
    expect(stars3({ goals: 3 })).toBe(1);
    expect(stars3({ goals: 2 })).toBe(0);
  });
  it("level 2 gates zig-zag and only count when crossed between the cones", () => {
    const gates = gateLayout();
    expect(gates).toHaveLength(8);
    const g = gates[0];
    expect(crossedGate({ x: g.x, z: g.z - 0.1 }, { x: g.x, z: g.z + 0.1 }, g)).toBe(true);
    expect(crossedGate({ x: g.x + 2, z: g.z - 0.1 }, { x: g.x + 2, z: g.z + 0.1 }, g)).toBe(false);
    expect(crossedGate({ x: g.x, z: g.z + 0.1 }, { x: g.x, z: g.z - 0.1 }, g)).toBe(false);
  });
});

describe("fixed-step loop", () => {
  // A curved shot that hits the post and bounces around, recorded after every physics step.
  function trajectory(frameDt, seconds = 3) {
    const S = PITCH_SIZE.training;
    const world = createWorld({
      pitch: { length: S.length, width: S.width },
      goals: [{ side: "away", center: { x: 0, y: 0, z: S.length / 2 }, ...S.goal }],
    });
    const ball = new Ball();
    ball.place(-3, 5);
    ball.vel.set(1.8, 4, 22);
    ball.spin.set(0, 7, 0);
    const out = [];
    const fixed = createFixedStep({
      update(dt) {
        ball.integrate(dt);
        world.collide(ball, [], null, dt);
        out.push([ball.pos.x, ball.pos.y, ball.pos.z]);
      },
    });
    for (let t = 0; t < seconds; t += frameDt) fixed.advance(frameDt);
    return out;
  }

  it("physics is identical at 30 fps and 144 fps render", () => {
    const a = trajectory(1 / 30);
    const b = trajectory(1 / 144);
    const n = Math.min(a.length, b.length);
    expect(n).toBeGreaterThan(300);
    for (let i = 0; i < n; i++) expect(a[i]).toEqual(b[i]);
  });

  it("caps the accumulator so one slow frame never explodes the physics", () => {
    let steps = 0;
    const fixed = createFixedStep({ update: () => steps++ });
    fixed.advance(5);
    expect(steps).toBeLessThanOrEqual(Math.round(PHYSICS.MAX_ACCUM / PHYSICS.STEP));
    expect(steps).toBeGreaterThanOrEqual(Math.round(PHYSICS.MAX_ACCUM / PHYSICS.STEP) - 1);
  });

  it("a long run stays stable: the ball comes to rest on the grass", () => {
    const a = trajectory(1 / 60, 20);
    const last = a[a.length - 1];
    expect(Number.isFinite(last[0] + last[1] + last[2])).toBe(true);
    expect(last[1]).toBeCloseTo(0.11, 3);
  });
});

describe("levels 1-3 play from start to result", () => {
  for (const fps of [30, 144]) {
    it(`level 1 can be won (${fps} fps)`, async () => {
      const h = await headlessMatch(1, { seed: 5 });
      run(h.match, 60, 1 / fps, streetBot(h.ctx));
      const r = h.match.state().result;
      expect(r.done).toBe(true);
      expect(r.won).toBe(true);
      expect(r.stars).toBeGreaterThan(0);
    });
  }

  it("level 1 is lost when the clock runs out", async () => {
    const h = await headlessMatch(1);
    run(h.match, 65, 1 / 60);
    expect(h.match.state().result).toMatchObject({ done: true, won: false, stars: 0 });
  });

  it("level 2 can be won", async () => {
    const h = await headlessMatch(2, { seed: 2 });
    run(h.match, 120, 1 / 60, slalomBot(h.ctx, h.level));
    expect(h.match.state().result).toMatchObject({ done: true, won: true });
  });

  it("level 2 is lost after the time limit", async () => {
    const h = await headlessMatch(2);
    run(h.match, 125, 1 / 30);
    expect(h.match.state().result).toMatchObject({ done: true, won: false, stars: 0 });
  });

  it("level 3: five penalties, the keeper saves some, and the level ends", async () => {
    const h = await headlessMatch(3, { seed: 3 });
    const difficulties = [];
    h.ctx.on("kick", () => difficulties.push(h.level.ai.difficulty));
    run(h.match, 80, 1 / 60, penaltyBot(h.ctx));
    const r = h.match.state().result;
    expect(r.done).toBe(true);
    expect(h.level.s.results).toHaveLength(5);
    expect(difficulties).toEqual([1, 2, 3, 4, 5]);
    expect(r.stars).toBe(stars3({ goals: h.level.s.goals }));
  });

  it("level 3 is lost if no penalty is taken", async () => {
    const h = await headlessMatch(3);
    run(h.match, 90, 1 / 60);
    expect(h.match.state().result).toMatchObject({ done: true, won: false, stars: 0 });
  });
});
