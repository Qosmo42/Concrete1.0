import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { PITCH_SIZE } from "../src/contracts/visual-api.js";
import { Ball } from "../src/core/ball.js";
import { createWorld, isGoal } from "../src/core/world.js";
import { BALL, SHOT } from "../src/game/config.js";

const R = BALL.RADIUS;
const DT = 1 / 120;
const T = PITCH_SIZE.training;
const env = (size) => ({
  pitch: { length: size.length, width: size.width },
  goals: [
    { side: "home", center: { x: 0, y: 0, z: -size.length / 2 }, ...size.goal },
    { side: "away", center: { x: 0, y: 0, z: size.length / 2 }, ...size.goal },
  ],
});
const away = env(T).goals[1];
const home = env(T).goals[0];

function simulate(ball, seconds, world, players = []) {
  for (let t = 0; t < seconds; t += DT) {
    ball.integrate(DT);
    if (world) world.collide(ball, players, null, DT);
  }
}

describe("goal-line rule", () => {
  it("counts only when the whole ball is past the line", () => {
    const line = away.center.z;
    expect(isGoal({ x: 0, y: 1, z: line }, away)).toBe(false);
    expect(isGoal({ x: 0, y: 1, z: line + R - 0.001 }, away)).toBe(false);
    expect(isGoal({ x: 0, y: 1, z: line + R + 0.001 }, away)).toBe(true);
  });
  it("needs the ball between the posts and under the bar", () => {
    const z = away.center.z + 0.5;
    expect(isGoal({ x: 3.5, y: 1, z }, away)).toBe(true);
    expect(isGoal({ x: 3.7, y: 1, z }, away)).toBe(false);
    expect(isGoal({ x: 0, y: 2.5, z }, away)).toBe(false);
  });
  it("works the same for the home goal at -Z", () => {
    expect(isGoal({ x: 0, y: 0.5, z: home.center.z - R - 0.001 }, home)).toBe(true);
    expect(isGoal({ x: 0, y: 0.5, z: home.center.z - R + 0.001 }, home)).toBe(false);
  });
});

describe("Magnus curve", () => {
  const shoot = (spinY) => {
    const b = new Ball();
    const a = (8 * Math.PI) / 180;
    b.vel.set(0, 25 * Math.sin(a), 25 * Math.cos(a));
    b.spin.set(0, spinY, 0);
    while (b.pos.z < 25) b.integrate(DT);
    return b.pos.x;
  };
  it("side spin +Y bends a +Z shot toward +X (the kicker's left), -Y toward -X", () => {
    expect(shoot(SHOT.CURVE_SPIN)).toBeGreaterThan(0.5);
    expect(shoot(-SHOT.CURVE_SPIN)).toBeLessThan(-0.5);
    expect(Math.abs(shoot(0))).toBeLessThan(1e-9);
  });
  it("a curved shot bends 1-3 m over 25 m", () => {
    const x = shoot(SHOT.CURVE_SPIN);
    expect(x).toBeGreaterThan(1);
    expect(x).toBeLessThan(3);
  });
});

describe("rolling, bouncing and air", () => {
  const passDistance = (rain) => {
    const b = new Ball();
    b.rain = rain;
    b.vel.set(0, 0, 10);
    let t = 0;
    while (b.horizontalSpeed() > 0.01 && t < 60) {
      b.integrate(DT);
      t += DT;
    }
    return b.pos.z;
  };
  it("a 10 m/s ground pass stops after about 25-30 m", () => {
    const d = passDistance(false);
    expect(d).toBeGreaterThan(25);
    expect(d).toBeLessThan(30);
  });
  it("rain lowers rolling friction, so the ball runs further", () => {
    expect(passDistance(true)).toBeGreaterThan(passDistance(false));
  });
  it("a dropped ball bounces with restitution 0.55 on grass and 0.45 in rain", () => {
    for (const [rain, e] of [
      [false, BALL.RESTITUTION_GRASS],
      [true, BALL.RESTITUTION_RAIN],
    ]) {
      const b = new Ball();
      b.rain = rain;
      b.place(0, 0, 2);
      let peak = 0;
      let bounced = false;
      for (let t = 0; t < 3; t += DT) {
        b.integrate(DT);
        if (b.events.some((ev) => ev.type === "bounce")) bounced = true;
        b.events.length = 0;
        if (bounced) peak = Math.max(peak, b.pos.y);
      }
      // Height scales with e^2 (drag takes a little more).
      expect(peak - R).toBeLessThan((2 - R) * e * e * 1.02);
      expect(peak - R).toBeGreaterThan((2 - R) * e * e * 0.85);
    }
  });
});

describe("posts, net, players and walls", () => {
  it("a shot at the post bounces back", () => {
    const world = createWorld(env(T));
    const b = new Ball();
    b.place(away.width / 2, away.center.z - 3, 1);
    b.vel.set(0, 0, 20);
    simulate(b, 0.4, world);
    expect(b.vel.z).toBeLessThan(0);
    expect(world.goalScored(b)).toBe(null);
  });
  it("the crossbar stops a shot just under its height", () => {
    const world = createWorld(env(T));
    const b = new Ball();
    b.place(0, away.center.z - 3, away.height + 0.05);
    b.vel.set(0, 0, 20);
    let hit = false;
    for (let t = 0; t < 0.4; t += DT) {
      b.integrate(DT);
      world.collide(b, [], null, DT);
      if (b.events.some((e) => e.type === "post")) hit = true;
    }
    expect(hit).toBe(true);
  });
  it("the net soaks up a shot and keeps the ball inside", () => {
    const world = createWorld(env(T));
    const b = new Ball();
    b.place(0, away.center.z - 5, 1);
    b.vel.set(0, 2, 25);
    simulate(b, 2, world);
    expect(world.goalScored(b)?.side).toBe("away");
    expect(b.vel.length()).toBeLessThan(1);
    expect(b.pos.z).toBeLessThan(away.center.z + away.depth);
  });
  it("the ball bounces off a player", () => {
    const world = createWorld(env(T));
    const player = { pos: new Vector3(0, 0, 2), vel: new Vector3() };
    const b = new Ball();
    b.place(0, 0, 1);
    b.vel.set(0, 0, 8);
    simulate(b, 0.3, world, [player]);
    expect(b.vel.z).toBeLessThan(0);
  });
  it("street walls keep the ball in", () => {
    const S = PITCH_SIZE.street;
    const world = createWorld(env(S), { street: true });
    const b = new Ball();
    b.place(0, 0);
    b.vel.set(25, 0, 0);
    simulate(b, 1, world);
    expect(Math.abs(b.pos.x)).toBeLessThan(S.width / 2 + 0.5);
  });
});
