import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { EventBus } from '../../src/core/EventBus';
import { AIM, MISSION_SECONDS, WEAPON } from '../../src/sim/balance';
import { segmentSphere } from '../../src/sim/collision';
import { GameSim } from '../../src/sim/GameSim';
import { Scoreboard } from '../../src/sim/Scoreboard';
import type { SimEvents } from '../../src/sim/types';
import { Weapon } from '../../src/sim/Weapon';
import { createCityLayout } from '../../src/world/cityLayout';
import { playMission, SKILLS } from './bot';

const idle = { yawDelta: 0, pitchDelta: 0, firing: false };

describe('weapon', () => {
  it('fires at the rated cadence regardless of frame rate', () => {
    for (const fps of [30, 60, 144]) {
      const w = new Weapon();
      let n = 0;
      for (let i = 0; i < fps * 2; i++) n += w.step(1 / fps, true).shots;
      expect(Math.abs(n - WEAPON.roundsPerSecond * 2)).toBeLessThanOrEqual(1);
    }
  });
  it('overheats under sustained fire, locks, then recovers by itself', () => {
    const w = new Weapon();
    let t = 0;
    while (!w.overheated && t < 20) { w.step(1 / 60, true); t += 1 / 60; }
    expect(t).toBeGreaterThan(3);
    expect(t).toBeLessThan(7);
    expect(w.step(1 / 60, true).shots).toBe(0);
    let ready = false;
    for (let i = 0; i < 300 && !ready; i++) ready = w.step(1 / 60, false).ready;
    expect(ready).toBe(true);
  });
  it('does not bank shots while the trigger is released', () => {
    const w = new Weapon();
    for (let i = 0; i < 300; i++) w.step(1 / 60, false);
    expect(w.step(1 / 60, true).shots).toBe(1);
  });
});

describe('collision', () => {
  it('detects a sphere crossed entirely within one step', () => {
    expect(segmentSphere(new Vector3(0, 0, 0), new Vector3(0, 0, -20), 0, 0, -10, 1)).toBeCloseTo(0.45);
  });
  it('rejects near misses and spheres beyond the segment', () => {
    expect(segmentSphere(new Vector3(0, 0, 0), new Vector3(0, 0, -20), 1.01, 0, -10, 1)).toBe(-1);
    expect(segmentSphere(new Vector3(0, 0, 0), new Vector3(0, 0, -5), 0, 0, -10, 1)).toBe(-1);
  });
});

describe('score', () => {
  it('raises the multiplier with a streak and drops it on lapse', () => {
    const s = new Scoreboard();
    for (let i = 0; i < 3; i++) s.award(100);
    expect(s.score).toBe(400);
    s.step(10);
    expect(s.multiplier).toBe(1);
  });
  it('reports zero accuracy before the first shot', () => expect(new Scoreboard().accuracy).toBe(0));
});

describe('mission', () => {
  it('clamps aim to the mount limits', () => {
    const sim = new GameSim(new EventBus<SimEvents>(), () => 0, 1);
    sim.step(1 / 60, { ...idle, yawDelta: 99, pitchDelta: -99 });
    expect(sim.aim.yaw).toBeCloseTo(AIM.yawLimit);
    expect(sim.aim.pitch).toBeCloseTo(AIM.pitchMin);
  });
  it('is deterministic for a given seed', () => {
    const a = playMission(5, SKILLS.average), b = playMission(5, SKILLS.average);
    expect([a.score.score, a.integrity, a.time]).toEqual([b.score.score, b.integrity, b.time]);
  });
  it('ends exactly once and freezes the score', () => {
    const bus = new EventBus<SimEvents>();
    let ends = 0;
    bus.on('ended', () => ends++);
    const sim = new GameSim(bus, createCityLayout().heightAt, 3);
    for (let i = 0; i < 60 * 110; i++) sim.step(1 / 60, idle);
    expect(ends).toBe(1);
    expect(sim.score.score).toBe(0);
  });
  it('keeps every drone finite, above ground and in front of the gunner', () => {
    playMission(11, SKILLS.novice, (s) => {
      for (const d of s.drones.drones) {
        expect(Number.isFinite(d.pos.x + d.pos.y + d.pos.z + d.yaw + d.roll + d.pitch)).toBe(true);
        expect(d.pos.y).toBeGreaterThan(20);
        expect(Math.abs(Math.atan2(d.pos.x, -d.pos.z))).toBeLessThan(AIM.yawLimit + 0.35);
      }
    });
  });
});

describe('balance (bot matches)', () => {
  const seeds = Array.from({ length: 24 }, (_, i) => i + 1);
  const summarise = (skill: (typeof SKILLS)[keyof typeof SKILLS]) => {
    const runs = seeds.map((s) => playMission(s, skill));
    const mean = (f: (g: GameSim) => number) => runs.reduce((a, r) => a + f(r), 0) / runs.length;
    return {
      wins: mean((r) => (r.phase === 'victory' ? 1 : 0)), time: mean((r) => r.time), integrity: mean((r) => r.integrity),
      kills: mean((r) => r.score.totalKills), goliaths: mean((r) => r.score.kills.goliath), accuracy: mean((r) => r.score.accuracy), score: mean((r) => r.score.score),
    };
  };
  const table = Object.fromEntries(Object.entries(SKILLS).map(([k, v]) => [k, summarise(v)]));
  console.table(table);
  it('punishes inaction', () => {
    expect(table.idle!.wins).toBe(0);
    expect(table.idle!.time).toBeGreaterThan(25);
    expect(table.idle!.time).toBeLessThan(MISSION_SECONDS * 0.8);
  });
  it('is winnable but demanding for an average gunner', () => {
    expect(table.average!.wins).toBeGreaterThan(0.4);
    expect(table.average!.integrity).toBeLessThan(75);
  });
  it('rewards skill', () => {
    expect(table.expert!.wins).toBeGreaterThan(0.95);
    expect(table.novice!.wins).toBeLessThan(table.average!.wins);
    expect(table.expert!.score).toBeGreaterThan(table.average!.score);
  });
});
