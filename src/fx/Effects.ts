import { PointLight, Vector3 } from 'three';
import type { EventBus } from '../core/EventBus';
import { DRONES, EYE as GUNNER } from '../sim/balance';
import type { GameSim } from '../sim/GameSim';
import type { SimEvents, Surface } from '../sim/types';
import type { DroneView, Wreck } from '../view/DroneView';
import type { Beams } from './Beams';
import type { Debris } from './Debris';
import { Kind, type Particles } from './Particles';

const v = new Vector3(), w = new Vector3();
const rnd = (a: number, b: number): number => a + Math.random() * (b - a);

interface Fire { pos: Vector3; strength: number; tick: number }
export interface Blast { pos: Vector3; size: number }

/** Maps simulation events to particles, lights, wreckage and camera trauma. */
export class Effects {
  readonly lights: PointLight[];
  /** 0..1 accumulated camera trauma, consumed by the camera rig. */
  trauma = 0;
  onBlast: (b: Blast) => void = () => {};
  private muzzleLight = new PointLight(0xffa050, 0, 60, 1.6);
  private blastLights = [new PointLight(0xff8a3c, 0, 420, 1.7), new PointLight(0xff8a3c, 0, 420, 1.7)];
  private blastLevels = [0, 0];
  private nextLight = 0;
  private fires: Fire[] = [];
  private trailTick = 0;

  constructor(
    private p: Particles, private beams: Beams, private debris: Debris, private drones: DroneView,
    private heightAt: (x: number, z: number) => number,
  ) {
    this.lights = [this.muzzleLight, ...this.blastLights];
  }

  bind(bus: EventBus<SimEvents>): void {
    bus.on('shot', ({ pos }) => {
      this.muzzleLight.position.copy(pos);
      this.muzzleLight.intensity = rnd(55, 85);
      this.trauma = Math.min(0.28, this.trauma + 0.035);
      if (Math.random() < 0.35) this.p.emit(pos, { kind: Kind.Smoke, vx: rnd(-1, 1), vy: rnd(0.5, 1.5), vz: -5, life: 0.8, size0: 0.15, size1: 1.1, color: [0.5, 0.5, 0.5], alpha: 0.1, drag: 3 });
    });
    bus.on('impact', ({ pos, dir, surface }) => this.impact(pos, dir, surface));
    bus.on('droneKilled', ({ drone, byPlayer }) => {
      if (drone.type === 'wasp') {
        if (byPlayer || drone.state !== 'dive') this.explode(drone.pos, 3.6, drone.vel, 9);
        if (byPlayer && Math.random() < 0.4) this.drones.addWreck(drone);
      } else if (drone.type === 'lancer') {
        this.explode(drone.pos, 7, drone.vel, 14);
        this.drones.addWreck(drone).vel.multiplyScalar(0.7);
      } else {
        this.explode(drone.pos, 13, drone.vel, 22);
        this.drones.addWreck(drone);
        this.trauma = Math.min(1, this.trauma + 0.3);
      }
    });
    bus.on('missileKilled', ({ pos }) => this.explode(pos, 2.8, ZERO, 4));
    bus.on('boltFired', ({ pos }) => this.glow(pos, 3.4, 0.1, [4, 1.1, 0.25]));
    bus.on('missileLaunched', ({ missile }) => {
      for (let i = 0; i < 6; i++) this.p.emit(missile.pos, { kind: Kind.Smoke, vx: rnd(-6, 6), vy: rnd(-9, 2), vz: rnd(-6, 6), life: rnd(0.8, 1.6), size0: 1, size1: 5, color: [0.8, 0.8, 0.8], alpha: 0.5, drag: 2 });
      this.glow(missile.pos, 7, 0.22, [3, 1.5, 0.6]);
    });
    bus.on('baseHit', ({ pos, source, damage }) => {
      const big = source !== 'bolt';
      if (big) this.explode(pos, source === 'wasp' ? 3.4 : 4.2, ZERO, 10);
      else {
        this.glow(pos, 6, 0.16, [5, 1.7, 0.5]);
        this.flashLight(pos, 900);
        this.sparks(pos, UP, 16, 17, [5, 2, 0.6], 1);
        this.puff(pos, 3, 1.6, 4.5, 0.4);
      }
      this.trauma = Math.min(1, this.trauma + (big ? 0.5 : 0.15));
      if (damage > 0) this.ignite(pos, big ? 1 : 0.22);
    });
    bus.on('overheat', () => this.ventSteam());
  }

  // ---- building blocks ----
  private glow(pos: Vector3, size: number, life: number, color: readonly [number, number, number]): void {
    this.p.emit(pos, { kind: Kind.Glow, life, size0: size * 0.7, size1: size, color });
  }
  private puff(pos: Vector3, n: number, size0: number, size1: number, alpha: number): void {
    for (let i = 0; i < n; i++) this.p.emit(pos, { kind: Kind.Smoke, vx: rnd(-4, 4), vy: rnd(1, 6), vz: rnd(-4, 4), life: rnd(0.8, 1.8), size0, size1, color: [0.34, 0.33, 0.34], alpha, drag: 2, gravity: 1 });
  }
  private sparks(pos: Vector3, dir: Vector3, n: number, speed: number, color: readonly [number, number, number], spread: number): void {
    for (let i = 0; i < n; i++) {
      v.randomDirection().multiplyScalar(spread).add(dir).normalize().multiplyScalar(speed * rnd(0.3, 1.2));
      this.p.emit(pos, { kind: Kind.Spark, vx: v.x, vy: v.y, vz: v.z, life: rnd(0.2, 0.9), size0: 0.07, size1: 0.02, color, drag: 1.1, gravity: -13 });
    }
  }
  private flashLight(pos: Vector3, level: number): void {
    const i = this.nextLight++ % 2;
    this.blastLights[i]!.position.copy(pos);
    this.blastLevels[i] = Math.max(level, this.blastLevels[i]! * 0.4);
  }

  explode(pos: Vector3, size: number, vel: Vector3, chunks: number): void {
    const s = size;
    this.glow(pos, s * 4.6, 0.2, [7, 4, 1.9]);
    this.glow(pos, s * 9, 0.42, [0.9, 0.36, 0.11]);
    this.p.emit(pos, { kind: Kind.Ring, life: 0.42, size0: s * 0.6, size1: s * 4.4, color: [0.5, 0.3, 0.18] });
    const n = Math.round(9 + s * 1.2);
    for (let i = 0; i < n; i++) {
      v.randomDirection().multiplyScalar(s * 4.6 * (i < 4 ? 0.15 : Math.random())).addScaledVector(vel, 0.35);
      w.copy(pos).addScaledVector(v, 0.05);
      this.p.emit(w, { kind: Kind.Fire, vx: v.x, vy: v.y + s * 0.5, vz: v.z, life: rnd(0.45, 1.15) * (0.8 + s * 0.035), size0: s * rnd(0.35, 0.7), size1: s * rnd(1.1, 1.9), color: [1.15, 1, 0.9], drag: 3.2, gravity: 2 }, Math.random() * 0.06);
    }
    for (let i = 0; i < n * 0.9; i++) {
      v.randomDirection().multiplyScalar(s * rnd(0.5, 3)).addScaledVector(vel, 0.3);
      this.p.emit(pos, { kind: Kind.Smoke, vx: v.x, vy: v.y + s * 0.6, vz: v.z, life: rnd(1.7, 3.8), size0: s * 0.5, size1: s * rnd(1.8, 3.2), color: [0.2, 0.19, 0.2], alpha: 0.72, drag: 2, gravity: 1.3 }, rnd(0.08, 0.3));
    }
    this.sparks(pos, UP, Math.round(20 + s * 4), 14 + s * 4.5, [6, 2.6, 0.8], 2.2);
    this.debris.spawn(pos, vel, chunks, s * 0.26, 9 + s * 2.6);
    this.flashLight(pos, 1400 * s);
    const near = Math.max(0, 1 - pos.distanceTo(EYE) / 260);
    this.trauma = Math.min(1, this.trauma + near * s * 0.03);
    this.onBlast({ pos: pos.clone(), size });
  }

  private impact(pos: Vector3, dir: Vector3, surface: Surface): void {
    v.copy(dir).negate();
    const back = v.clone();
    if (surface === 'water') {
      for (let i = 0; i < 5; i++) this.p.emit(pos, { kind: Kind.Smoke, vx: rnd(-1.5, 1.5), vy: rnd(8, 17), vz: rnd(-1.5, 1.5), life: 0.9, size0: 0.5, size1: 2.4, color: [0.9, 0.9, 1], alpha: 0.5, drag: 1, gravity: -16 });
      return;
    }
    if (surface === 'city' || surface === 'ground' || surface === 'deck') {
      this.sparks(pos, back, surface === 'deck' ? 4 : 6, 13, [4, 1.9, 0.6], 1.2);
      this.puff(pos, 2, 0.5, surface === 'deck' ? 1.1 : 4, 0.5);
      return;
    }
    const weak = surface === 'weak', armour = surface === 'armor';
    this.glow(pos, weak ? 5 : 2.6, 0.09, weak ? [6, 2.2, 0.7] : [4, 2.6, 1.3]);
    this.sparks(pos, back, weak ? 16 : armour ? 6 : 9, armour ? 24 : 19, weak ? [7, 2.2, 0.5] : [5, 3, 1.4], armour ? 0.9 : 1.4);
    if (!armour) this.p.emit(pos, { kind: Kind.Smoke, vx: back.x * 3, vy: 1, vz: back.z * 3, life: 0.9, size0: 0.4, size1: 2, color: [0.2, 0.2, 0.2], alpha: 0.5, drag: 2 });
  }

  private ignite(pos: Vector3, strength: number): void {
    const f = this.fires.find((x) => x.pos.distanceToSquared(pos) < 30);
    if (f) { f.strength = Math.min(1.5, f.strength + strength); return; }
    if (this.fires.length >= 7) this.fires.sort((a, b) => a.strength - b.strength).shift();
    this.fires.push({ pos: pos.clone(), strength, tick: 0 });
  }

  private ventSteam(): void {
    for (const s of [-1, 1]) for (let i = 0; i < 14; i++) {
      v.set(s * 0.62, GUNNER.y - 0.5, -1.1).applyAxisAngle(UP, -this.gunYaw);
      w.set(s * rnd(1, 3), rnd(0.6, 2.2), rnd(-1.6, 0.2)).applyAxisAngle(UP, -this.gunYaw);
      this.p.emit(v, { kind: Kind.Smoke, vx: w.x, vy: w.y, vz: w.z, life: rnd(0.7, 1.5), size0: 0.08, size1: 0.75, color: [0.85, 0.87, 0.9], alpha: 0.2, drag: 2.4, gravity: 1 }, i * 0.05);
    }
  }
  private gunYaw = 0;

  // ---- per-frame ----
  update(dt: number, sim: GameSim | null): void {
    this.trauma = Math.max(0, this.trauma - dt * 1.25);
    this.muzzleLight.intensity *= Math.exp(-dt * 34);
    if (this.muzzleLight.intensity < 0.3) this.muzzleLight.intensity = 0; // exactly zero skips its shading
    for (let i = 0; i < 2; i++) {
      this.blastLevels[i]! *= Math.exp(-dt * 6.5);
      this.blastLights[i]!.intensity = this.blastLevels[i]! < 2 ? 0 : this.blastLevels[i]!;
    }
    this.trailTick += dt;
    const emitTrail = this.trailTick > 0.034;
    if (emitTrail) this.trailTick = 0;

    this.beams.begin();
    if (sim) {
      this.gunYaw = sim.viewYaw;
      for (const b of sim.projectiles.bullets) {
        const len = Math.min(26, b.travelled + 1);
        v.copy(b.vel).normalize().multiplyScalar(-len).add(b.pos);
        this.beams.add(v, b.pos, 0.06, 4.2, 1, 0.52, 0.17);
      }
      for (const b of sim.projectiles.bolts) {
        v.copy(b.vel).normalize().multiplyScalar(-5.5).add(b.pos);
        this.beams.add(v, b.pos, 0.34, 2.6, 1, 0.2, 0.07, 1);
      }
      for (const k of sim.projectiles.missiles) {
        v.copy(k.vel).normalize().multiplyScalar(-4.8).add(k.pos);
        this.beams.add(v, w.copy(k.vel).normalize().multiplyScalar(-1.4).add(k.pos), 0.42, 3, 0.55, 0.68, 1, 0);
        if (emitTrail) this.p.emit(v, { kind: Kind.Smoke, vx: rnd(-1, 1), vy: rnd(-1, 1), vz: rnd(-1, 1), life: 2.1, size0: 0.5, size1: 2.6, color: [0.75, 0.75, 0.78], alpha: 0.42, drag: 1.5 });
      }
      if (emitTrail) for (const d of sim.drones.drones) {
        const health = d.hp / DRONES[d.type].hp;
        if (health < 0.55 && d.type !== 'wasp') {
          const big = d.type === 'goliath' ? 3 : 1;
          v.set(rnd(-1, 1) * big * 1.8, big, rnd(-1, 1) * big * 1.8).add(d.pos);
          this.p.emit(v, { kind: Kind.Smoke, vx: d.vel.x * 0.4, vy: 3, vz: d.vel.z * 0.4, life: 1.9, size0: big, size1: big * 4, color: [0.12, 0.12, 0.13], alpha: 0.55, drag: 1 });
          if (health < 0.3) this.p.emit(v, { kind: Kind.Fire, vx: d.vel.x * 0.7, vy: 3, vz: d.vel.z * 0.7, life: 0.5, size0: big * 0.5, size1: big * 1.5, color: [1, 1, 1], drag: 1 });
        }
      }
    }
    this.beams.end();

    this.updateWrecks(dt, emitTrail);
    this.updateFires(dt);
    this.debris.update(dt, (pos, heat, scale) => {
      if (!emitTrail) return;
      this.p.emit(pos, { kind: Kind.Smoke, vx: 0, vy: 0.5, vz: 0, life: 1.2, size0: scale * 0.4, size1: scale * 2, color: [0.14, 0.14, 0.15], alpha: 0.45, drag: 1 });
      if (heat > 0.6) this.p.emit(pos, { kind: Kind.Fire, life: 0.35, size0: scale * 0.5, size1: scale * 1.1, color: [1, 0.9, 0.8], drag: 1 });
    }, (pos, scale) => { if (scale > 0.8) this.sparks(pos, UP, 4, 9, [3, 1.4, 0.4], 1); });
    this.p.update(dt);
  }

  private updateWrecks(dt: number, emit: boolean): void {
    const list = this.drones.wrecks;
    for (let i = list.length - 1; i >= 0; i--) {
      const k = list[i]!;
      const goliath = k.type === 'goliath';
      k.age += dt;
      k.vel.y -= (goliath ? Math.min(9, 1.5 + k.age * 3) : 13) * dt;
      k.vel.x *= Math.exp(-0.25 * dt);
      k.vel.z *= Math.exp(-0.25 * dt);
      k.pos.addScaledVector(k.vel, dt);
      k.pitch += k.spin.x * dt;
      k.yaw += k.spin.y * dt;
      k.roll += k.spin.z * dt * (goliath ? Math.min(2.5, k.age) : 1);
      if (emit) this.burn(k);
      if (goliath && k.age > k.nextBurst) {
        k.nextBurst = k.age + rnd(0.18, 0.5);
        this.explode(v.set(rnd(-10, 10), rnd(-2, 3), rnd(-7, 7)).add(k.pos).clone(), rnd(3.5, 6.5), k.vel, 5);
      }
      const ground = this.heightAt(k.pos.x, k.pos.z);
      if (k.pos.y <= ground + 1 || k.age > 9) {
        const size = goliath ? 22 : k.type === 'lancer' ? 8 : 3;
        k.pos.y = Math.max(k.pos.y, ground + size * 0.2);
        this.explode(k.pos, size, ZERO, goliath ? 26 : 6);
        if (goliath) this.trauma = Math.min(1, this.trauma + 0.45);
        list.splice(i, 1);
      }
    }
  }
  private burn(k: Wreck): void {
    const s = k.type === 'goliath' ? 5 : k.type === 'lancer' ? 2 : 0.9;
    for (let i = 0; i < (k.type === 'goliath' ? 3 : 1); i++) {
      v.randomDirection().multiplyScalar(s * 1.2).add(k.pos);
      this.p.emit(v, { kind: Kind.Fire, vx: k.vel.x * 0.5, vy: k.vel.y * 0.5, vz: k.vel.z * 0.5, life: rnd(0.4, 0.8), size0: s * 0.6, size1: s * 1.5, color: [1, 0.95, 0.9], drag: 1.4 });
      this.p.emit(v, { kind: Kind.Smoke, vx: k.vel.x * 0.25, vy: k.vel.y * 0.2, vz: k.vel.z * 0.25, life: rnd(1.8, 3.2), size0: s * 0.7, size1: s * 2.8, color: [0.1, 0.1, 0.11], alpha: 0.65, drag: 1.2, gravity: 0.6 }, 0.05);
    }
  }
  private updateFires(dt: number): void {
    for (let i = this.fires.length - 1; i >= 0; i--) {
      const f = this.fires[i]!;
      f.strength -= dt * 0.055;
      f.tick -= dt;
      if (f.strength <= 0.04) { this.fires.splice(i, 1); continue; }
      if (f.tick > 0) continue;
      f.tick = 0.1;
      const s = 0.5 + f.strength;
      v.set(rnd(-0.8, 0.8) * s, 0, rnd(-0.8, 0.8) * s).add(f.pos);
      this.p.emit(v, { kind: Kind.Fire, vx: rnd(-0.5, 0.5), vy: rnd(2, 4.5), vz: 0, life: rnd(0.45, 0.9), size0: 0.5 * s, size1: 1.15 * s, color: [1, 0.95, 0.85], drag: 0.8 });
      if (Math.random() < 0.42) this.p.emit(v, { kind: Kind.Smoke, vx: rnd(0, 1.5), vy: rnd(3, 5.5), vz: rnd(-0.5, 0.5), life: rnd(1.6, 2.9), size0: 0.6 * s, size1: 2.9 * s, color: [0.1, 0.1, 0.11], alpha: 0.32, drag: 0.5, gravity: 0.5 }, 0.2);
      if (Math.random() < 0.25) this.sparks(v.clone(), UP, 1, 6, [4, 1.5, 0.3], 0.6);
    }
  }

  clear(): void {
    this.fires.length = 0;
    this.trauma = 0;
    this.blastLevels = [0, 0];
    this.debris.clear();
    this.drones.clear();
    this.p.clear();
  }
}

const ZERO = new Vector3(), UP = new Vector3(0, 1, 0), EYE = new Vector3(GUNNER.x, GUNNER.y, GUNNER.z);
