import { readFileSync } from "node:fs";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import * as contract from "../src/contracts/visual-api.js";
import * as visual from "../src/visual/index.js";

const FUNCTIONS = ["createRenderer", "loadEnvironment", "createPlayer", "createBall", "createProp", "spawnEffect"];

describe("visual contract", () => {
  it("src/visual/index.js exports every contract function", () => {
    for (const f of FUNCTIONS) expect(typeof visual[f], f).toBe("function");
  });

  it("environments match PITCH_SIZE and put the home goal at -Z", async () => {
    for (const id of contract.ENVIRONMENTS) {
      const scene = new THREE.Scene();
      const env = await visual.loadEnvironment(scene, id);
      const size = contract.PITCH_SIZE[id];
      expect(env.pitch).toEqual({ length: size.length, width: size.width });
      const home = env.goals.find((g) => g.side === "home");
      const away = env.goals.find((g) => g.side === "away");
      expect(home.center).toEqual({ x: 0, y: 0, z: -size.length / 2 });
      expect(away.center).toEqual({ x: 0, y: 0, z: size.length / 2 });
      expect(home.width).toBe(size.goal.width);
      for (const mode of contract.WEATHER) env.setWeather(mode);
      env.dispose();
      expect(scene.children.length).toBe(0);
    }
  });

  it("players accept every animation and finish one-shots after their duration", async () => {
    const p = await visual.createPlayer({ role: "field", kit: "home_blue", boots: "basic" });
    for (const name of Object.keys(contract.ANIMATION_SPEC)) p.setAnimation(name);
    let done = 0;
    p.setAnimation("kick", { onFinish: () => done++ });
    for (let i = 0; i < 50; i++) p.update(0.01); // 0.5 s
    expect(done).toBe(0);
    for (let i = 0; i < 20; i++) p.update(0.01); // 0.7 s > 0.6 s
    expect(done).toBe(1);
    for (const k of contract.KITS) p.setKit(k);
    for (const b of contract.BOOTS) p.setBoots(b);
    p.dispose();
  });

  it("the ball rolls from setSpin and every prop and effect works", async () => {
    for (const id of contract.BALLS) {
      const ball = await visual.createBall({ ballId: id });
      const before = ball.object3d.children[0].quaternion.clone();
      ball.setSpin(10, 0, 0);
      ball.update(0.1);
      expect(ball.object3d.children[0].quaternion.angleTo(before)).toBeCloseTo(1, 5);
      expect(ball.object3d.position.length()).toBe(0);
      ball.dispose();
    }
    for (const type of contract.PROPS) (await visual.createProp(type, {})).dispose();
    for (const type of contract.EFFECTS) visual.spawnEffect(type, { x: 0, y: 0, z: 0 }, { side: "home" });
  });

  it("src/visual/index.js is still the one-line placeholder or Codex's real file", () => {
    const src = readFileSync(new URL("../src/visual/index.js", import.meta.url), "utf8");
    expect(src.length).toBeGreaterThan(0);
  });
});
