import { EventBus } from '../../src/core/EventBus';
import { clamp, wrapAngle } from '../../src/core/math';
import { Rng } from '../../src/core/random';
import { EYE, WEAPON } from '../../src/sim/balance';
import { GameSim } from '../../src/sim/GameSim';
import type { Drone, Missile, SimEvents } from '../../src/sim/types';
import { createCityLayout } from '../../src/world/cityLayout';

const layout = createCityLayout();

export interface BotSkill { turnRate: number; jitter: number; reaction: number; heatDiscipline: boolean; cone: number; triage: boolean }
export const SKILLS = {
  idle: null,
  novice: { turnRate: 1.1, jitter: 0.02, reaction: 0.5, heatDiscipline: false, cone: 0.05, triage: false },
  average: { turnRate: 2, jitter: 0.011, reaction: 0.32, heatDiscipline: true, cone: 0.03, triage: false },
  expert: { turnRate: 4, jitter: 0.004, reaction: 0.16, heatDiscipline: true, cone: 0.018, triage: true },
} satisfies Record<string, BotSkill | null>;

/** Plays a whole mission as a human-like gunner: limited turn rate, aim wander, reaction delay. */
export function playMission(seed: number, skill: BotSkill | null, onStep?: (s: GameSim) => void): GameSim {
  const sim = new GameSim(new EventBus<SimEvents>(), layout.heightAt, seed);
  const rng = new Rng(seed + 99);
  const dt = 1 / 60;
  let target: Drone | Missile | null = null;
  let react = 0, jx = 0, jy = 0, resting = false;
  while (sim.phase === 'running') {
    let yawDelta = 0, pitchDelta = 0, firing = false;
    if (skill) {
      const pool: Array<Drone | Missile> = [...sim.drones.drones.filter((d) => d.pos.length() < 330), ...sim.projectiles.missiles.filter((m) => m.age > 1)];
      if (!target || !pool.includes(target)) {
        target = pool.sort((a, b) => a.pos.lengthSq() - b.pos.lengthSq())[0] ?? null;
        react = skill.reaction;
      }
      if (skill.triage) {
        // Break off for anything about to strike.
        const urgent = pool.filter((t) => (!('type' in t) || t.state === 'dive') && t.pos.length() < 130)
          .sort((a, b) => a.pos.lengthSq() - b.pos.lengthSq())[0];
        if (urgent && urgent !== target && target!.pos.length() > urgent.pos.length() + 25) { target = urgent; react = skill.reaction; }
      }
      react -= dt;
      jx += rng.range(-1, 1) * skill.jitter * 0.35 - jx * 0.06;
      jy += rng.range(-1, 1) * skill.jitter * 0.35 - jy * 0.06;
      if (target && react <= 0) {
        const dist = target.pos.length();
        const p = target.pos.clone().addScaledVector(target.vel, dist / WEAPON.muzzleVelocity);
        if (skill.triage && 'type' in target && target.type === 'goliath') { p.y -= 3.2; p.multiplyScalar(1 - 7 / dist); }
        const dx = p.x - EYE.x, dy = p.y - EYE.y, dz = p.z - EYE.z;
        const ey = wrapAngle(Math.atan2(dx, -dz) + jx - sim.aim.yaw);
        const ep = Math.atan2(dy, Math.hypot(dx, dz)) + jy - sim.aim.pitch;
        const m = skill.turnRate * dt;
        yawDelta = clamp(ey * 0.25, -m, m);
        pitchDelta = clamp(ep * 0.25, -m, m);
        firing = Math.hypot(ey, ep) < Math.max(skill.cone, 1.5 / dist);
      }
      if (skill.heatDiscipline) {
        if (sim.weapon.heat > 0.9) resting = true;
        if (sim.weapon.heat < 0.45) resting = false;
        if (resting) firing = false;
      }
    }
    sim.step(dt, { yawDelta, pitchDelta, firing });
    onStep?.(sim);
  }
  return sim;
}
